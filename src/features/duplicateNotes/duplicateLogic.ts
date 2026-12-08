// Duplicate notes: find notes whose names are the same apart from a number at the
// end ("Note to self 1", "Note to self 2"), case or punctuation, or are nearly the
// same (a typo or two), in any folder. No Obsidian imports, so it can be unit-tested.

export interface NoteName {
	path: string;
	/** The file name without extension. */
	name: string;
}

export type DuplicateReason = 'same-name' | 'numbered' | 'similar';

export interface DuplicateGroup {
	reason: DuplicateReason;
	/** The shared name, for display. */
	label: string;
	notes: NoteName[];
	/** Stable while the group has the same notes; used to ignore a group. */
	key: string;
}

/** Copy markers at the end of a name: " 2", "-2", "_2", " (2)", " copy", " copy 2". */
const COPY_SUFFIX = /(?:\s*\(\d+\)|[\s_-]+\d+|\s+copy(?:\s+\d+)?|\s*\(copy\))$/;

/**
 * The name with case, accents, punctuation and copy markers at the end taken
 * away, or null for names without letters (like daily notes, "2026-12-08"),
 * which would otherwise all match each other.
 */
export function stemOf(name: string): string | null {
	let stem = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
	if (!/\p{L}/u.test(stem)) return null;
	for (let previous = ''; previous !== stem;) {
		previous = stem;
		const stripped = stem.replace(COPY_SUFFIX, '').trim();
		// Keep at least one letter: "Q 3" stays "q".
		if (/\p{L}/u.test(stripped)) stem = stripped;
	}
	return stem.replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim() || null;
}

/** How many letters may differ for two names of this length to count as nearly the same. */
export function allowedDistance(length: number): number {
	if (length < 6) return 0;
	if (length < 12) return 1;
	if (length < 25) return 2;
	return 3;
}

/** Edit distance between a and b, or limit + 1 as soon as it's known to be more than `limit`. */
export function boundedDistance(a: string, b: string, limit: number): number {
	if (Math.abs(a.length - b.length) > limit) return limit + 1;
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		let best = i;
		for (let j = 1; j <= b.length; j++) {
			const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			current.push(value);
			if (value < best) best = value;
		}
		if (best > limit) return limit + 1;
		previous = current;
	}
	return previous[b.length];
}

/** Names that differ only in their numbers are a series ("Week 12 review", "Week 13 review"), not duplicates. */
const withoutDigits = (stem: string) => stem.replace(/\d+/g, '#');

/** Groups of notes with the same or nearly the same name, biggest first. */
export function findDuplicateGroups(notes: NoteName[]): DuplicateGroup[] {
	const byStem = new Map<string, NoteName[]>();
	for (const note of notes) {
		const stem = stemOf(note.name);
		if (!stem) continue;
		const list = byStem.get(stem);
		if (list) list.push(note);
		else byStem.set(stem, [note]);
	}

	// Join nearly identical stems (union-find).
	const stems = [...byStem.keys()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
	const parent = new Map(stems.map(s => [s, s]));
	const find = (s: string): string => {
		let root = s;
		while (parent.get(root) !== root) root = parent.get(root)!;
		parent.set(s, root);
		return root;
	};
	for (let i = 0; i < stems.length; i++) {
		const a = stems[i];
		for (let j = i + 1; j < stems.length; j++) {
			const b = stems[j];
			const limit = allowedDistance(Math.min(a.length, b.length));
			if (b.length - a.length > 3) break;
			if (limit === 0 || withoutDigits(a) === withoutDigits(b)) continue;
			if (boundedDistance(a, b, limit) <= limit) parent.set(find(a), find(b));
		}
	}

	const clusters = new Map<string, string[]>();
	for (const stem of stems) {
		const root = find(stem);
		const list = clusters.get(root);
		if (list) list.push(stem);
		else clusters.set(root, [stem]);
	}

	const groups: DuplicateGroup[] = [];
	for (const members of clusters.values()) {
		const groupNotes = members.flatMap(stem => byStem.get(stem) ?? []);
		if (groupNotes.length < 2) continue;
		groupNotes.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
		const names = new Set(groupNotes.map(n => n.name.toLowerCase()));
		const reason: DuplicateReason = members.length > 1 ? 'similar' : names.size === 1 ? 'same-name' : 'numbered';
		groups.push({
			reason,
			label: groupNotes[0].name,
			notes: groupNotes,
			key: groupKey(groupNotes),
		});
	}
	return groups.sort((a, b) => b.notes.length - a.notes.length || a.label.localeCompare(b.label));
}

/** A group's identity: its notes' paths. A note joining or leaving makes it a new group. */
export function groupKey(notes: NoteName[]): string {
	return notes.map(n => n.path).sort().join('|');
}

export const REASON_LABELS: Record<DuplicateReason, string> = {
	'same-name': 'Same name in different folders',
	numbered: 'Same name apart from a number, case or punctuation',
	similar: 'Nearly the same name',
};

// Broken links: grouping broken links by target. No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { isNoteTarget, splitLinktext, stripMdExtension, targetKey } from './parse';

/** A link as Obsidian's cache gives it. */
export interface RawLink {
	/** The link's target, with its section if any (`Axel#Section`). */
	link: string;
	/** The link as written in the note. */
	original: string;
	/** Where it is in the note's text. Missing for links in properties. */
	position?: { start: number; end: number; line?: number };
	/** The property holding the link, if it's in the note's properties. */
	frontmatterKey?: string;
}

export interface SourceLinks {
	/** Path of the note holding the links. */
	path: string;
	links: RawLink[];
}

/** A link in a particular note. */
export interface LinkOccurrence extends RawLink {
	sourcePath: string;
}

/** Every link to one target that has no note. */
export interface BrokenTarget {
	/** Grouping key (the target in lower case, without `.md`). */
	key: string;
	/** The target as it's most often written, without `.md`. */
	name: string;
	occurrences: LinkOccurrence[];
	/** Notes it appears in, sorted by path. */
	sourcePaths: string[];
}

/**
 * Group by target the links that lead to no note. `resolves` says whether a target exists,
 * seen from the note that links to it. Links to sections of the same note and to attachments
 * are left out.
 */
export function collectBrokenTargets(sources: SourceLinks[], resolves: (linkpath: string, sourcePath: string) => boolean): BrokenTarget[] {
	const groups = new Map<string, { spellings: Map<string, number>; occurrences: LinkOccurrence[] }>();
	for (const source of sources) {
		for (const link of source.links) {
			const { path } = splitLinktext(link.link);
			if (!path || !isNoteTarget(path) || resolves(path, source.path)) continue;
			const key = targetKey(path);
			if (!key) continue;
			let group = groups.get(key);
			if (!group) {
				group = { spellings: new Map(), occurrences: [] };
				groups.set(key, group);
			}
			const spelling = stripMdExtension(path);
			group.spellings.set(spelling, (group.spellings.get(spelling) ?? 0) + 1);
			group.occurrences.push({ ...link, sourcePath: source.path });
		}
	}

	const targets: BrokenTarget[] = [];
	for (const [key, group] of groups) {
		let name = '';
		let most = 0;
		for (const [spelling, count] of group.spellings) {
			if (count > most) {
				name = spelling;
				most = count;
			}
		}
		const sourcePaths = [...new Set(group.occurrences.map(o => o.sourcePath))].sort((a, b) => a.localeCompare(b));
		targets.push({ key, name, occurrences: group.occurrences, sourcePaths });
	}
	return targets.sort((a, b) => a.name.localeCompare(b.name));
}

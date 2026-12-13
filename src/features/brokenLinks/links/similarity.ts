// Broken links: how close a broken link's name is to existing notes.
// No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

/** Notes at most this many letters off are always suggested. */
export const NEAR_DISTANCE = 2;
/** At least this many suggestions are shown when there are reasonably similar notes. */
export const MIN_SUGGESTIONS = 5;

export interface NoteCandidate {
	path: string;
	/** The note's name, without extension. */
	name: string;
	/** Aliases from its `aliases` property. */
	aliases: string[];
	/**
	 * True if the note doesn't exist yet: it's another broken target, linked from some note.
	 * Then `path` is the target as written in the links, without `.md`.
	 */
	missing?: boolean;
}

export interface Suggestion {
	candidate: NoteCandidate;
	/** Letters off from the closest name or alias. */
	distance: number;
	/** The note's text it was compared with: its name or one of its aliases. */
	matched: string;
	/** True if it matched an alias rather than the name. */
	byAlias: boolean;
	/** True if it's so close the broken link is probably a typo of this note: one or two letters off, or one name inside the other. */
	likely: boolean;
}

interface PreparedText {
	text: string;
	letters: Uint8Array;
}

const LETTER_BINS = 32;

/** How often each letter appears, spread over a fixed number of bins. */
function countLetters(text: string): Uint8Array {
	const letters = new Uint8Array(LETTER_BINS);
	for (let i = 0; i < text.length; i++) letters[text.charCodeAt(i) % LETTER_BINS]++;
	return letters;
}

/**
 * A lower bound of the letters off, much cheaper than working them out: two texts can't be
 * closer than the number of letters one has more of than the other.
 */
function minimumDistance(a: Uint8Array, b: Uint8Array): number {
	let extraA = 0;
	let extraB = 0;
	for (let i = 0; i < LETTER_BINS; i++) {
		const difference = a[i] - b[i];
		if (difference > 0) extraA += difference;
		else extraB -= difference;
	}
	return Math.max(extraA, extraB);
}

function prepareText(text: string): PreparedText {
	const normalized = normalizeName(text);
	return { text: normalized, letters: countLetters(normalized) };
}

/** Each note's prepared texts, so they aren't worked out again for every comparison. */
const preparedTexts = new WeakMap<NoteCandidate, PreparedText[]>();

function textsOf(candidate: NoteCandidate): PreparedText[] {
	let texts = preparedTexts.get(candidate);
	if (!texts) {
		texts = [candidate.name, ...candidate.aliases].map(prepareText);
		preparedTexts.set(candidate, texts);
	}
	return texts;
}

/** Lower case, without accents, with spaces evened out. */
export function normalizeName(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

let rows = [new Int32Array(64), new Int32Array(64), new Int32Array(64)];

/**
 * Letters off between two texts: each insertion, deletion or substitution counts one, and so
 * does swapping two neighbouring letters (`Alxe`/`Alex`). With `limit`, stops as soon as it's
 * over and returns `limit + 1`.
 */
export function editDistance(a: string, b: string, limit = Infinity): number {
	if (a === b) return 0;
	if (!a.length) return b.length;
	if (!b.length) return a.length;
	if (Math.abs(a.length - b.length) > limit) return limit + 1;

	// Three rows reused between calls: this runs millions of times.
	const width = b.length + 1;
	if (rows[0].length < width) rows = [new Int32Array(width * 2), new Int32Array(width * 2), new Int32Array(width * 2)];
	let [previous2, previous, current] = rows;
	for (let j = 0; j < width; j++) previous[j] = j;

	for (let i = 1; i <= a.length; i++) {
		const charA = a.charCodeAt(i - 1);
		current[0] = i;
		let rowMinimum = i;
		for (let j = 1; j <= b.length; j++) {
			const charB = b.charCodeAt(j - 1);
			let value = previous[j - 1] + (charA === charB ? 0 : 1);
			if (previous[j] + 1 < value) value = previous[j] + 1;
			if (current[j - 1] + 1 < value) value = current[j - 1] + 1;
			if (i > 1 && j > 1 && charA === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === charB && previous2[j - 2] + 1 < value) {
				value = previous2[j - 2] + 1;
			}
			current[j] = value;
			if (value < rowMinimum) rowMinimum = value;
		}
		// If the whole row is over the limit, so is the result.
		if (rowMinimum > limit) return limit + 1;
		const recycled = previous2;
		previous2 = previous;
		previous = current;
		current = recycled;
	}
	return previous[b.length];
}

/**
 * Notes suggested for a broken name, closest first. Everything one or two letters off is
 * always in; if that's fewer than five, the next closest fill up to five, without taking
 * notes that have nothing to do with it. `skip` is a candidate not to compare (the target itself).
 */
export function rankCandidates(brokenName: string, candidates: NoteCandidate[], skip?: NoteCandidate): Suggestion[] {
	const broken = normalizeName(brokenName);
	if (!broken) return [];
	const brokenLetters = countLetters(broken);
	const near: Suggestion[] = [];
	const rest: Array<Suggestion & { score: number }> = [];

	for (const candidate of candidates) {
		if (candidate === skip) continue;
		// Of the note's texts (name and aliases), keep the closest.
		let best: (Suggestion & { score: number; near: boolean }) | null = null;
		const texts = textsOf(candidate);
		for (let index = 0; index < texts.length; index++) {
			const normalized = texts[index].text;
			if (!normalized) continue;
			const shortest = Math.min(broken.length, normalized.length);
			const longest = Math.max(broken.length, normalized.length);
			// One name inside the other (`Alex` in `Lord Alex`) is a good match even if many letters differ.
			const contained = shortest >= 3 && (broken.includes(normalized) || normalized.includes(broken));
			// If the difference in length rules it out, there's no need to compare letter by letter.
			const lengthGap = longest - shortest;
			if (!contained && lengthGap > NEAR_DISTANCE && lengthGap > longest / 2) continue;
			// Beyond half the letters the exact figure doesn't matter, unless one contains the other.
			const limit = contained ? Infinity : Math.max(NEAR_DISTANCE, Math.floor(longest / 2));
			if (minimumDistance(brokenLetters, texts[index].letters) > limit) continue;
			const distance = editDistance(broken, normalized, limit);
			const isNear = distance <= NEAR_DISTANCE && distance < shortest;
			if (!isNear && !contained && distance > longest / 2) continue;
			const score = isNear ? distance : contained ? NEAR_DISTANCE + 0.5 : distance;
			if (!best || score < best.score) {
				best = {
					candidate,
					distance,
					matched: index === 0 ? candidate.name : candidate.aliases[index - 1],
					byAlias: index > 0,
					likely: isNear || contained,
					score,
					near: isNear,
				};
			}
		}
		if (!best) continue;
		const { score, near: isNear, ...suggestion } = best;
		if (isNear) near.push(suggestion);
		else rest.push({ ...suggestion, score });
	}

	// Equally close: notes that exist before ones not created yet.
	const byName = (a: Suggestion, b: Suggestion) =>
		Number(a.candidate.missing ?? false) - Number(b.candidate.missing ?? false) || a.candidate.name.localeCompare(b.candidate.name);
	near.sort((a, b) => a.distance - b.distance || byName(a, b));
	rest.sort((a, b) => a.score - b.score || byName(a, b));
	const fill = rest.slice(0, Math.max(0, MIN_SUGGESTIONS - near.length)).map(({ score: _score, ...suggestion }) => suggestion);
	return [...near, ...fill];
}

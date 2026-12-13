// Broken links: the text around a link, for previews. No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

export interface Snippet {
	before: string;
	match: string;
	after: string;
}

/** The text around a link on its own line, cut to `radius` characters each side (with "…" where cut). */
export function snippetAround(text: string, start: number, end: number, radius = 120): Snippet {
	const lineStart = text.lastIndexOf('\n', start - 1) + 1;
	const nextBreak = text.indexOf('\n', end);
	const lineEnd = nextBreak < 0 ? text.length : nextBreak;
	const from = Math.max(lineStart, start - radius);
	const to = Math.min(lineEnd, end + radius);
	const before = text.slice(from, start).replace(/^\s+/, '');
	const after = text.slice(end, to).replace(/\s+$/, '');
	return {
		before: (from > lineStart ? '…' : '') + before,
		match: text.slice(start, end),
		after: after + (to < lineEnd ? '…' : ''),
	};
}

/** A note's name from its path: without folders or `.md`. */
export function noteNameFromPath(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
}

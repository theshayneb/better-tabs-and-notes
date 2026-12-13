// Broken links: what was ignored. Two synced lists in the settings (merged item by item between
// devices): broken targets never shown as likely mistakes, and pairs of a broken target and a
// suggested note not to suggest for it, each stored as "target key\nnote path".
// No Obsidian imports, so it can be unit-tested.

export function pairKey(targetKey: string, notePath: string): string {
	return `${targetKey}\n${notePath}`;
}

export function splitPair(pair: string): { targetKey: string; notePath: string } {
	const cut = pair.indexOf('\n');
	return cut < 0 ? { targetKey: pair, notePath: '' } : { targetKey: pair.slice(0, cut), notePath: pair.slice(cut + 1) };
}

/** The pairs after a note was renamed or moved, or null if none mention it. */
export function renamedPairs(pairs: string[], oldPath: string, newPath: string): string[] | null {
	let changed = false;
	const next = pairs.map(pair => {
		const { targetKey, notePath } = splitPair(pair);
		if (notePath !== oldPath) return pair;
		changed = true;
		return pairKey(targetKey, newPath);
	});
	return changed ? [...new Set(next)] : null;
}

/** A list read from the settings: strings only, no repeats. */
export function cleanList(raw: unknown): string[] {
	return Array.isArray(raw) ? [...new Set(raw.filter((item): item is string => typeof item === 'string' && item !== ''))] : [];
}

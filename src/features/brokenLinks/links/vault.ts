// Broken links: reading links and notes from Obsidian's cache.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { parseFrontMatterAliases, type App } from 'obsidian';
import { collectBrokenTargets, type BrokenTarget, type RawLink, type SourceLinks } from './scan';
import type { NoteCandidate } from './similarity';

/** Broken links in the whole vault, grouped by target. */
export function scanBrokenTargets(app: App): BrokenTarget[] {
	const { metadataCache, vault } = app;
	const sources: SourceLinks[] = [];
	// Obsidian already knows which notes have unresolved links: only those are read.
	for (const [path, unresolved] of Object.entries(metadataCache.unresolvedLinks)) {
		if (!Object.keys(unresolved).length) continue;
		const file = vault.getFileByPath(path);
		if (!file || file.extension !== 'md') continue;
		const cache = metadataCache.getFileCache(file);
		if (!cache) continue;
		const links: RawLink[] = [];
		for (const reference of [...(cache.links ?? []), ...(cache.embeds ?? [])]) {
			links.push({
				link: reference.link,
				original: reference.original,
				position: { start: reference.position.start.offset, end: reference.position.end.offset, line: reference.position.start.line },
			});
		}
		for (const reference of cache.frontmatterLinks ?? []) {
			links.push({ link: reference.link, original: reference.original, frontmatterKey: reference.key });
		}
		if (links.length) sources.push({ path, links });
	}
	return collectBrokenTargets(sources, (linkpath, sourcePath) => metadataCache.getFirstLinkpathDest(linkpath, sourcePath) !== null);
}

/** Every note in the vault, with its name and the aliases in its property. */
export function listNoteCandidates(app: App): NoteCandidate[] {
	return app.vault.getMarkdownFiles().map(file => ({
		path: file.path,
		name: file.basename,
		aliases: parseFrontMatterAliases(app.metadataCache.getFileCache(file)?.frontmatter ?? null) ?? [],
	}));
}

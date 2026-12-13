// Broken links: reading and writing a note's aliases.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { getLinkpath, parseFrontMatterAliases, type App, type TFile } from 'obsidian';
import { rewriteOccurrences, type RewriteResult } from '../links/apply';
import { linkDisplayText, rewriteLinkDisplay, withAlias } from '../links/rewrite';
import { buildAliasEntries, type AliasEntry, type AliasUse } from './entries';

/** Links in the vault that point to the note and have their own text. */
export function collectAliasUses(app: App, file: TFile): AliasUse[] {
	const { metadataCache, vault } = app;
	const uses: AliasUse[] = [];
	for (const [sourcePath, targets] of Object.entries(metadataCache.resolvedLinks)) {
		if (!targets[file.path]) continue;
		const source = vault.getFileByPath(sourcePath);
		const cache = source ? metadataCache.getFileCache(source) : null;
		if (!cache) continue;
		const pointsHere = (link: string) => metadataCache.getFirstLinkpathDest(getLinkpath(link), sourcePath)?.path === file.path;
		// Embeds don't count: what follows their bar is a size, not a text.
		for (const reference of cache.links ?? []) {
			const text = linkDisplayText(reference.original);
			if (text === null || !pointsHere(reference.link)) continue;
			uses.push({
				sourcePath, text, link: reference.link, original: reference.original,
				position: { start: reference.position.start.offset, end: reference.position.end.offset, line: reference.position.start.line },
			});
		}
		for (const reference of cache.frontmatterLinks ?? []) {
			const text = linkDisplayText(reference.original);
			if (text === null || !pointsHere(reference.link)) continue;
			uses.push({ sourcePath, text, link: reference.link, original: reference.original, frontmatterKey: reference.key });
		}
	}
	return uses;
}

/** The aliases in the note's `aliases` property. */
export function propertyAliases(app: App, file: TFile): string[] {
	return parseFrontMatterAliases(app.metadataCache.getFileCache(file)?.frontmatter ?? null) ?? [];
}

/** The note's aliases: in the property and used in links. */
export function aliasEntriesFor(app: App, file: TFile): AliasEntry[] {
	return buildAliasEntries(file.basename, propertyAliases(app, file), collectAliasUses(app, file));
}

/** Every note with aliases, in the property or in links. Goes through the vault's links once. */
export function allAliasEntries(app: App): Array<{ file: TFile; entries: AliasEntry[] }> {
	const { metadataCache, vault } = app;
	const usesByNote = new Map<string, AliasUse[]>();
	for (const source of vault.getMarkdownFiles()) {
		const cache = metadataCache.getFileCache(source);
		if (!cache) continue;
		const add = (use: AliasUse) => {
			const destination = metadataCache.getFirstLinkpathDest(getLinkpath(use.link), source.path);
			if (!destination || destination.extension !== 'md') return;
			const list = usesByNote.get(destination.path) ?? [];
			list.push(use);
			usesByNote.set(destination.path, list);
		};
		for (const reference of cache.links ?? []) {
			const text = linkDisplayText(reference.original);
			if (text === null) continue;
			add({
				sourcePath: source.path, text, link: reference.link, original: reference.original,
				position: { start: reference.position.start.offset, end: reference.position.end.offset, line: reference.position.start.line },
			});
		}
		for (const reference of cache.frontmatterLinks ?? []) {
			const text = linkDisplayText(reference.original);
			if (text === null) continue;
			add({ sourcePath: source.path, text, link: reference.link, original: reference.original, frontmatterKey: reference.key });
		}
	}
	const result: Array<{ file: TFile; entries: AliasEntry[] }> = [];
	for (const file of vault.getMarkdownFiles()) {
		const entries = buildAliasEntries(file.basename, propertyAliases(app, file), usesByNote.get(file.path) ?? []);
		if (entries.length) result.push({ file, entries });
	}
	return result;
}

/** Add aliases to the note's property. Returns how many were added. */
export async function addAliases(app: App, file: TFile, aliases: string[]): Promise<number> {
	let added = 0;
	await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
		for (const alias of aliases) {
			const next = withAlias(frontmatter.aliases, alias);
			if (!next) continue;
			frontmatter.aliases = next;
			added++;
		}
	});
	return added;
}

/** Rewrite those links' visible text with the alias's right spelling. */
export function rewriteAliasText(app: App, uses: AliasUse[], text: string): Promise<RewriteResult> {
	return rewriteOccurrences(app, uses, () => original => rewriteLinkDisplay(original, text));
}

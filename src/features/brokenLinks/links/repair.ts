// Broken links: pointing every link to a broken target at another note.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import type { App, TFile } from 'obsidian';
import { targetName } from './parse';
import { rewriteOccurrences, type RewriteResult } from './apply';
import { rewriteLinkTarget, targetFromGeneratedLink, withAlias, type NewTarget } from './rewrite';
import type { BrokenTarget } from './scan';

/** Where the links should point: a note that exists, or the name of one not created yet. */
export type RepairDestination = { file: TFile } | { missingName: string };

export interface RepairOptions {
	/** Add the broken name to the destination note's `aliases` property (only if it exists). */
	addAlias: boolean;
	/** Keep the broken name as the links' visible text. */
	keepText: boolean;
}

export interface RepairResult extends RewriteResult {
	/** True if the alias was added to the destination note. */
	aliasAdded: boolean;
}

/** How the destination is written from one note, as Obsidian's link settings say. */
function newTargetFor(app: App, where: RepairDestination, sourcePath: string): NewTarget {
	if ('missingName' in where) {
		// The note doesn't exist: link to the name as it is, like any link to a note not written yet.
		const name = where.missingName.replace(/\.md$/i, '');
		return { wiki: name, markdown: `${name}.md` };
	}
	const generated = app.fileManager.generateMarkdownLink(where.file, sourcePath);
	const parsed = targetFromGeneratedLink(generated.replace(/^!/, ''));
	if (parsed) return parsed;
	const linktext = app.metadataCache.fileToLinktext(where.file, sourcePath, true);
	return { wiki: linktext, markdown: `${linktext}.md` };
}

/** Change the links to `target` all over the vault to point to `destination`. */
export async function repairTarget(app: App, target: BrokenTarget, destination: RepairDestination, options: RepairOptions): Promise<RepairResult> {
	const rewritten = await rewriteOccurrences(app, target.occurrences, sourcePath => {
		const newTarget = newTargetFor(app, destination, sourcePath);
		return (original, { inTable }) => rewriteLinkTarget(original, newTarget, { keepText: options.keepText, escapePipe: inTable });
	});
	const result: RepairResult = { ...rewritten, aliasAdded: false };
	if (options.addAlias && 'file' in destination) {
		await app.fileManager.processFrontMatter(destination.file, (frontmatter: Record<string, unknown>) => {
			const aliases = withAlias(frontmatter.aliases, targetName(target.name));
			if (!aliases) return;
			frontmatter.aliases = aliases;
			result.aliasAdded = true;
		});
	}
	return result;
}

// Broken links: applying a rewrite to links spread over the vault. Used by repairs and by
// fixing the case of aliases. Only ever runs on something you confirmed.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import type { App } from 'obsidian';
import { applyEdits, replaceInValue, type TextEdit } from './rewrite';
import type { LinkOccurrence } from './scan';

/** The rewritten link, or null if it shouldn't or can't be changed. */
export type LinkRewrite = (original: string, context: { inTable: boolean }) => string | null;

export interface RewriteResult {
	/** Links changed. */
	applied: number;
	/** Links not changed because their note changed or is gone. */
	skipped: number;
	/** Notes changed. */
	files: number;
}

/**
 * Rewrite each link in its note. `rewriteFor` gives the rewrite for one note's links, as the
 * result can depend on where it's linked from.
 */
export async function rewriteOccurrences(app: App, occurrences: LinkOccurrence[], rewriteFor: (sourcePath: string) => LinkRewrite): Promise<RewriteResult> {
	const result: RewriteResult = { applied: 0, skipped: 0, files: 0 };
	const bySource = new Map<string, LinkOccurrence[]>();
	for (const occurrence of occurrences) {
		const list = bySource.get(occurrence.sourcePath) ?? [];
		list.push(occurrence);
		bySource.set(occurrence.sourcePath, list);
	}

	for (const [sourcePath, list] of bySource) {
		const file = app.vault.getFileByPath(sourcePath);
		if (!file) {
			result.skipped += list.length;
			continue;
		}
		const rewrite = rewriteFor(sourcePath);
		let changed = 0;

		// Links in the note's text: by position, checking the text is still there.
		const inText = list.filter(occurrence => occurrence.position);
		if (inText.length) {
			let applied = 0;
			await app.vault.process(file, data => {
				const edits: TextEdit[] = [];
				for (const occurrence of inText) {
					const { start, end } = occurrence.position!;
					// In a table, the text's bar must be escaped.
					const line = data.slice(data.lastIndexOf('\n', start - 1) + 1, start);
					const replacement = rewrite(occurrence.original, { inTable: line.trimStart().startsWith('|') });
					if (replacement !== null) edits.push({ start, end, expected: occurrence.original, replacement });
				}
				const edited = applyEdits(data, edits);
				applied = edited.applied;
				return edited.text;
			});
			changed += applied;
			result.skipped += inText.length - applied;
		}

		// Links in properties: the link's text is replaced inside its property.
		const inProperties = list.filter(occurrence => !occurrence.position);
		if (inProperties.length) {
			let applied = 0;
			await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
				// Several equal links in the same property are changed at once.
				const pending = new Map<string, { key: string; original: string; count: number }>();
				for (const occurrence of inProperties) {
					const key = occurrence.frontmatterKey ?? '';
					const id = `${key}\n${occurrence.original}`;
					const entry = pending.get(id) ?? { key, original: occurrence.original, count: 0 };
					entry.count++;
					pending.set(id, entry);
				}
				for (const { key, original, count } of pending.values()) {
					const replacement = rewrite(original, { inTable: false });
					if (replacement === null || !(key in frontmatter)) continue;
					const replaced = replaceInValue(frontmatter[key], original, replacement);
					if (!replaced.count) continue;
					frontmatter[key] = replaced.value;
					applied += Math.min(count, replaced.count);
				}
			});
			changed += applied;
			result.skipped += inProperties.length - applied;
		}

		result.applied += changed;
		if (changed) result.files++;
	}
	return result;
}

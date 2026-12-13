// Broken links: previews of a set of links, grouped by the note holding them, looking like
// Obsidian's backlinks panel. Shared by the broken links view and the aliases views.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { Keymap, type App } from 'obsidian';
import type { LinkOccurrence } from '../links/scan';
import { noteNameFromPath, snippetAround } from '../links/snippet';

export interface PreviewOptions {
	/** True if the view is a tab in the main area: notes then open in another tab, not over the view. */
	openInNewTab: boolean;
}

/** Open the note, at the line if it's known. */
async function openSource(app: App, path: string, line: number | undefined, event: MouseEvent, options: PreviewOptions): Promise<void> {
	const file = app.vault.getFileByPath(path);
	if (!file) return;
	const leaf = app.workspace.getLeaf(Keymap.isModEvent(event) || (options.openInNewTab ? 'tab' : false));
	await leaf.openFile(file, line === undefined ? undefined : { eState: { line } });
}

/** The text around each link in a note, with the link highlighted. */
async function renderMatches(app: App, container: HTMLElement, path: string, occurrences: LinkOccurrence[], options: PreviewOptions): Promise<void> {
	const file = app.vault.getFileByPath(path);
	if (!file) return;
	const text = await app.vault.cachedRead(file);
	if (!container.isConnected) return;
	for (const occurrence of occurrences) {
		const match = container.createDiv('search-result-file-match tappable');
		const position = occurrence.position;
		if (position && text.slice(position.start, position.end) === occurrence.original) {
			const snippet = snippetAround(text, position.start, position.end);
			match.appendText(snippet.before);
			match.createSpan({ cls: 'search-result-file-matched-text', text: snippet.match });
			match.appendText(snippet.after);
		} else {
			// A link in a property, or a note that changed since it was read: just the link.
			if (occurrence.frontmatterKey) match.appendText(`${occurrence.frontmatterKey}: `);
			match.createSpan({ cls: 'search-result-file-matched-text', text: occurrence.original });
		}
		match.addEventListener('click', event => void openSource(app, path, position?.line, event, options));
	}
}

/** Draw the notes holding these links in `parent`, each with a preview of every link. Returns the container. */
export function renderLinkPreviews(app: App, parent: HTMLElement, occurrences: LinkOccurrence[], options: PreviewOptions): HTMLElement {
	const children = parent.createDiv('tree-item-children btn-blr-previews');
	const bySource = new Map<string, LinkOccurrence[]>();
	for (const occurrence of occurrences) {
		const list = bySource.get(occurrence.sourcePath) ?? [];
		list.push(occurrence);
		bySource.set(occurrence.sourcePath, list);
	}
	for (const path of [...bySource.keys()].sort((a, b) => a.localeCompare(b))) {
		const list = bySource.get(path) ?? [];
		const item = children.createDiv('tree-item search-result');
		const self = item.createDiv('tree-item-self search-result-file-title is-clickable');
		self.createDiv({ cls: 'tree-item-inner', text: noteNameFromPath(path), attr: { 'aria-label': path } });
		self.createDiv('tree-item-flair-outer').createSpan({ cls: 'tree-item-flair', text: String(list.length) });
		self.addEventListener('click', event => {
			const line = list.find(occurrence => occurrence.position?.line !== undefined)?.position?.line;
			void openSource(app, path, line, event, options);
		});
		void renderMatches(app, item.createDiv('search-result-file-matches'), path, list, options);
	}
	return children;
}

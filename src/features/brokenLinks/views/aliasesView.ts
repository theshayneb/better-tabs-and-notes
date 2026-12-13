// Broken links: the "Aliases" side panel: the active note's aliases, from its property and from
// the links pointing to it.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { ItemView, debounce, setIcon, type TFile, type WorkspaceLeaf } from 'obsidian';
import { missingAliases } from '../aliases/entries';
import { aliasEntriesFor } from '../aliases/vault';
import { addAliasesAndNotify, renderAliasEntry } from './aliasList';
import { OFF_MESSAGE, type BrokenLinksHost } from './host';

export const ALIASES_VIEW = 'btn-aliases';
export const ALIASES_ICON = 'at-sign';

export class AliasesView extends ItemView {
	/** The note whose aliases are shown: the last active note. */
	private file: TFile | null = null;
	/** Aliases with their links shown. Cleared when the note changes. */
	private expanded = new Set<string>();

	constructor(leaf: WorkspaceLeaf, private readonly host: BrokenLinksHost) {
		super(leaf);
	}

	getViewType(): string {
		return ALIASES_VIEW;
	}

	getDisplayText(): string {
		return 'Aliases';
	}

	override getIcon(): string {
		return ALIASES_ICON;
	}

	override async onOpen(): Promise<void> {
		this.contentEl.addClass('btn-blr-aliases');
		const refresh = debounce(() => this.render(), 300, true);
		this.registerEvent(this.app.workspace.on('file-open', file => this.setFile(file)));
		this.registerEvent(this.app.metadataCache.on('resolved', refresh));
		this.registerEvent(this.app.metadataCache.on('changed', file => {
			if (file === this.file) refresh();
		}));
		this.setFile(this.app.workspace.getActiveFile());
		await Promise.resolve();
	}

	override async onClose(): Promise<void> {
		this.contentEl.empty();
		await Promise.resolve();
	}

	/** On a tab that isn't a note, the panel keeps showing the last note. */
	private setFile(file: TFile | null): void {
		if (file && file.extension === 'md' && file !== this.file) {
			this.file = file;
			this.expanded.clear();
		}
		this.render();
	}

	render(): void {
		const root = this.contentEl;
		root.empty();
		if (!this.host.isLoaded) {
			root.createDiv({ cls: 'pane-empty', text: OFF_MESSAGE });
			return;
		}
		const header = root.createDiv('btn-blr-aliases-header');
		const title = header.createDiv('btn-blr-aliases-title');
		const actions = header.createDiv('btn-blr-aliases-actions');
		const openAll = actions.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': 'Open all aliases' } });
		setIcon(openAll, 'list');
		openAll.addEventListener('click', () => void this.host.openAllAliases());

		const file = this.file;
		if (!file || !this.app.vault.getFileByPath(file.path)) {
			this.file = null;
			root.createDiv({ cls: 'pane-empty', text: 'Open a note to see its aliases.' });
			return;
		}
		title.setText(file.basename);
		const entries = aliasEntriesFor(this.app, file);
		const missing = missingAliases(entries);
		const onChange = () => this.render();
		if (missing.length) {
			const addAll = actions.createEl('button', {
				cls: 'btn-blr-row-button',
				text: `Add all (${missing.length})`,
				attr: { 'aria-label': 'Add every alias used in links to the aliases property' },
			});
			actions.prepend(addAll);
			addAll.addEventListener('click', () => void addAliasesAndNotify(this.app, file, missing.map(entry => entry.label)).then(onChange));
		}
		if (!entries.length) {
			root.createDiv({ cls: 'pane-empty', text: 'No aliases yet.' });
			return;
		}
		const list = root.createDiv('btn-blr-aliases-list');
		for (const entry of entries) renderAliasEntry(this.app, list, file, entry, { openInNewTab: false, expanded: this.expanded, onChange });
	}
}

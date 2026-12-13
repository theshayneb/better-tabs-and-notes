// Broken links: the "All aliases" view: every note with aliases, each with its own.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { ItemView, Keymap, SearchComponent, ToggleComponent, debounce, setIcon, type TFile, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import { missingAliases, type AliasEntry } from '../aliases/entries';
import { allAliasEntries } from '../aliases/vault';
import { normalizeName } from '../links/similarity';
import { addAliasesAndNotify, renderAliasEntry } from './aliasList';
import { ALIASES_ICON } from './aliasesView';
import { OFF_MESSAGE, type BrokenLinksHost } from './host';

export const ALL_ALIASES_VIEW = 'btn-all-aliases';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

interface NoteAliases {
	file: TFile;
	entries: AliasEntry[];
	missing: AliasEntry[];
}

export class AllAliasesView extends ItemView {
	private notes: NoteAliases[] = [];
	private query = '';
	/** Only notes with aliases that aren't in their property. */
	private missingOnly = false;
	private missingToggle: ToggleComponent | null = null;
	/** Paths of the folded notes (they start unfolded). */
	private collapsed = new Set<string>();
	/** Aliases with their links shown. */
	private expanded = new Set<string>();
	private summaryEl!: HTMLElement;
	private listEl!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private readonly host: BrokenLinksHost) {
		super(leaf);
	}

	getViewType(): string {
		return ALL_ALIASES_VIEW;
	}

	getDisplayText(): string {
		return 'All aliases';
	}

	override getIcon(): string {
		return ALIASES_ICON;
	}

	override async onOpen(): Promise<void> {
		const root = this.contentEl;
		root.empty();
		root.addClass('btn-blr-view');
		if (!this.host.isLoaded) {
			root.createDiv({ cls: 'pane-empty', text: OFF_MESSAGE });
			return;
		}
		const header = root.createDiv('btn-blr-header');
		new SearchComponent(header).setPlaceholder('Search notes...').onChange(value => {
			this.query = value;
			this.renderList();
		});
		const filter = header.createEl('label', {
			cls: 'btn-blr-filter',
			attr: { 'aria-label': 'Show only notes linked with aliases that are not in their aliases property' },
		});
		this.missingToggle = new ToggleComponent(filter).setValue(this.missingOnly).onChange(value => {
			this.missingOnly = value;
			this.app.workspace.requestSaveLayout();
			this.renderList();
		});
		filter.createSpan({ text: 'Only notes with aliases missing from the property' });
		this.summaryEl = header.createDiv('btn-blr-summary');
		this.listEl = root.createDiv('btn-blr-list');
		this.registerEvent(this.app.metadataCache.on('resolved', debounce(() => this.refresh(), 500, true)));
		this.refresh();
		await Promise.resolve();
	}

	override async onClose(): Promise<void> {
		this.contentEl.empty();
		await Promise.resolve();
	}

	override getState(): Record<string, unknown> {
		return { ...super.getState(), missingOnly: this.missingOnly };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const missingOnly = (state as { missingOnly?: unknown } | null)?.missingOnly;
		if (typeof missingOnly === 'boolean' && missingOnly !== this.missingOnly) {
			this.missingOnly = missingOnly;
			this.missingToggle?.setValue(missingOnly);
		}
		await super.setState(state, result);
	}

	/** Read every note's aliases again and redraw. */
	refresh(): void {
		if (!this.listEl) return;
		this.notes = allAliasEntries(this.app)
			.map(({ file, entries }) => ({ file, entries, missing: missingAliases(entries) }))
			.sort((a, b) => a.file.basename.localeCompare(b.file.basename) || a.file.path.localeCompare(b.file.path));
		this.renderList();
	}

	private renderList(): void {
		const query = normalizeName(this.query);
		const shown = this.notes.filter(note => (!this.missingOnly || note.missing.length > 0) && (!query || normalizeName(note.file.basename).includes(query)));
		const missing = shown.reduce((sum, note) => sum + note.missing.length, 0);
		this.summaryEl.setText(`${plural(shown.length, 'note', 'notes')} · ${plural(missing, 'alias', 'aliases')} missing from the property`);
		this.listEl.empty();
		if (!shown.length) {
			let text = 'No notes with aliases found.';
			if (this.notes.length) text = this.query ? 'No notes match your search.' : 'Every alias used in links is already in its note\'s property.';
			this.listEl.createDiv({ cls: 'pane-empty', text });
			return;
		}
		for (const note of shown) this.renderNote(note);
	}

	private renderNote(note: NoteAliases): void {
		const { file } = note;
		const item = this.listEl.createDiv('tree-item btn-blr-note');
		const self = item.createDiv('tree-item-self is-clickable mod-collapsible');
		const collapse = self.createDiv('tree-item-icon collapse-icon');
		setIcon(collapse, 'right-triangle');
		const inner = self.createDiv('tree-item-inner');
		const name = inner.createSpan({ cls: 'btn-blr-note-name', text: file.basename, attr: { 'aria-label': `Open ${file.path}` } });
		name.addEventListener('click', event => {
			event.stopPropagation();
			void this.app.workspace.getLeaf(Keymap.isModEvent(event) || 'tab').openFile(file);
		});
		self.createDiv('tree-item-flair-outer').createSpan({
			cls: 'tree-item-flair',
			text: String(note.entries.length),
			attr: { 'aria-label': plural(note.entries.length, 'alias', 'aliases') },
		});
		const onChange = () => this.refresh();
		if (note.missing.length) {
			const addAll = self.createEl('button', {
				cls: 'btn-blr-row-button',
				text: `Add all (${note.missing.length})`,
				attr: { 'aria-label': 'Add every alias used in links to the aliases property' },
			});
			addAll.addEventListener('click', event => {
				event.stopPropagation();
				void addAliasesAndNotify(this.app, file, note.missing.map(entry => entry.label)).then(onChange);
			});
		}
		let children: HTMLElement | null = null;
		const setCollapsed = (collapsed: boolean) => {
			item.toggleClass('is-collapsed', collapsed);
			collapse.toggleClass('is-collapsed', collapsed);
			children?.remove();
			children = null;
			if (collapsed) {
				this.collapsed.add(file.path);
				return;
			}
			this.collapsed.delete(file.path);
			children = item.createDiv('tree-item-children');
			for (const entry of note.entries) renderAliasEntry(this.app, children, file, entry, { openInNewTab: true, expanded: this.expanded, onChange });
		};
		setCollapsed(this.collapsed.has(file.path));
		self.addEventListener('click', () => setCollapsed(!this.collapsed.has(file.path)));
	}
}

// Duplicate notes: a dashboard of notes with the same or nearly the same name,
// and the same as a view type for Bases ("Duplicate names"), which looks only at
// the notes the base finds. Read only: it never changes a note.

import { BasesView, ItemView, Keymap, TFile, debounce, setIcon, type Command, type QueryController, type WorkspaceLeaf } from 'obsidian';
import { Feature } from '../../feature';
import type { DuplicateNotesSettings } from '../../settings';
import { REASON_LABELS, findDuplicateGroups, type DuplicateGroup, type NoteName } from './duplicateLogic';

export const DUPLICATES_VIEW = 'btn-duplicate-notes';
export const DUPLICATES_BASES_VIEW = 'btn-duplicate-names';

export class DuplicateNotesFeature extends Feature {
	readonly id = 'duplicateNotes';
	readonly name = 'Duplicate notes';

	get settings(): DuplicateNotesSettings {
		return this.plugin.settings.duplicateNotes;
	}

	/** Views can only be registered by the plugin; they show a message while the feature is off. */
	registerPluginParts(): void {
		this.plugin.registerView(DUPLICATES_VIEW, leaf => new DuplicateNotesView(leaf, this));
		// Bases views need Obsidian 1.10 or later.
		if (typeof (this.plugin as { registerBasesView?: unknown }).registerBasesView === 'function') {
			this.plugin.registerBasesView(DUPLICATES_BASES_VIEW, {
				name: 'Duplicate names',
				icon: 'copy',
				factory: (controller, containerEl) => new DuplicateNamesBasesView(controller, containerEl, this),
			});
		}
	}

	override onSettingsChange(): void {
		this.redrawViews();
	}

	override onunload(): void {
		this.redrawViews();
	}

	override onload(): void {
		const later = debounce(() => this.redrawViews(), 1000, true);
		this.registerEvent(this.app.vault.on('create', later));
		this.registerEvent(this.app.vault.on('delete', later));
		this.registerEvent(this.app.vault.on('rename', later));
		this.redrawViews();
	}

	override commands(): Command[] {
		return [{ id: 'show-duplicate-notes', name: 'Show duplicate notes', icon: 'copy', callback: () => void this.openDashboard() }];
	}

	async openDashboard(): Promise<void> {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(DUPLICATES_VIEW)[0] ?? workspace.getLeaf('tab');
		if (leaf.view.getViewType() !== DUPLICATES_VIEW) await leaf.setViewState({ type: DUPLICATES_VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}

	/** "Duplicate names" views open in bases; they only redraw by themselves when the base's data changes. */
	readonly basesViews = new Set<DuplicateNamesBasesView>();

	private redrawViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(DUPLICATES_VIEW)) {
			if (leaf.view instanceof DuplicateNotesView) leaf.view.render();
		}
		for (const view of this.basesViews) view.onDataUpdated();
	}

	async setIgnored(key: string, ignored: boolean): Promise<void> {
		const list = this.settings.ignored.filter(k => k !== key);
		if (ignored) list.push(key);
		this.settings.ignored = list;
		await this.plugin.saveSettings('duplicateNotes');
	}

	/** Draw the groups found among `files`, with links, folders, dates and Ignore buttons. */
	renderGroups(el: HTMLElement, files: TFile[], intro: string): void {
		// Ignore and Show again redraw this list straight away, wherever it is (a base, the dashboard).
		const redraw = () => this.renderGroups(el, files, intro);
		el.empty();
		el.addClass('btn-dup');
		if (!this.isLoaded) {
			el.createDiv({ cls: 'btn-dup-empty', text: 'Turn on duplicate notes in the Better Tabs and Notes settings to see this.' });
			return;
		}
		const notes: NoteName[] = files.filter(f => f.extension === 'md').map(f => ({ path: f.path, name: f.basename }));
		const all = findDuplicateGroups(notes);
		const ignored = new Set(this.settings.ignored);
		const shown = all.filter(g => !ignored.has(g.key));
		const hidden = all.filter(g => ignored.has(g.key));

		el.createDiv({
			cls: 'btn-dup-summary',
			text: `${intro} ${shown.length ? `${shown.length} group${shown.length === 1 ? '' : 's'} of notes with the same or nearly the same name.` : 'No duplicate names found.'}`,
		});
		for (const group of shown) this.renderGroup(el, group, false, redraw);
		if (hidden.length) {
			const details = el.createEl('details', { cls: 'btn-dup-ignored' });
			details.createEl('summary', { text: `${hidden.length} ignored group${hidden.length === 1 ? '' : 's'}` });
			for (const group of hidden) this.renderGroup(details, group, true, redraw);
		}
	}

	private renderGroup(parent: HTMLElement, group: DuplicateGroup, ignored: boolean, redraw: () => void): void {
		const box = parent.createDiv({ cls: 'btn-dup-group' });
		const header = box.createDiv({ cls: 'btn-dup-header' });
		header.createSpan({ cls: 'btn-dup-label', text: group.label });
		header.createSpan({ cls: 'btn-dup-reason', text: REASON_LABELS[group.reason] });
		const button = header.createEl('button', { text: ignored ? 'Show again' : 'Ignore' });
		button.setAttr('aria-label', ignored ? 'Show this group again' : 'Not duplicates: hide this group');
		button.addEventListener('click', evt => {
			evt.preventDefault();
			evt.stopPropagation();
			button.disabled = true;
			void this.setIgnored(group.key, !ignored).then(redraw, e => {
				button.disabled = false;
				console.error('Better Tabs and Notes: couldn\'t save the ignored group', e);
			});
		});
		const list = box.createEl('ul', { cls: 'btn-dup-notes' });
		for (const note of group.notes) {
			const row = list.createEl('li');
			const link = row.createEl('a', { cls: 'internal-link', text: note.name, href: note.path });
			link.addEventListener('click', evt => {
				evt.preventDefault();
				void this.app.workspace.openLinkText(note.path, '', evt.button === 1 ? 'tab' : Keymap.isModEvent(evt));
			});
			const folder = note.path.includes('/') ? note.path.slice(0, note.path.lastIndexOf('/')) : '(vault root)';
			row.createSpan({ cls: 'btn-dup-folder', text: folder });
			const file = this.app.vault.getFileByPath(note.path);
			if (file) {
				row.createSpan({
					cls: 'btn-dup-meta',
					text: `${window.moment(file.stat.mtime).format('YYYY-MM-DD')} · ${Math.max(1, Math.round(file.stat.size / 1024))} KB`,
					attr: { title: 'Last changed · size' },
				});
			}
		}
	}
}

/** The dashboard: every note in the vault. */
class DuplicateNotesView extends ItemView {
	constructor(leaf: WorkspaceLeaf, private feature: DuplicateNotesFeature) {
		super(leaf);
	}

	getViewType(): string {
		return DUPLICATES_VIEW;
	}

	getDisplayText(): string {
		return 'Duplicate notes';
	}

	override getIcon(): string {
		return 'copy';
	}

	override async onOpen(): Promise<void> {
		const refresh = this.addAction('refresh-cw', 'Look again', () => this.render());
		setIcon(refresh, 'refresh-cw');
		this.render();
		await Promise.resolve();
	}

	render(): void {
		this.feature.renderGroups(this.contentEl, this.app.vault.getMarkdownFiles(), 'All notes in the vault:');
	}
}

/** "Duplicate names" in a base: only the notes the base finds (its filters apply). */
class DuplicateNamesBasesView extends BasesView {
	readonly type = DUPLICATES_BASES_VIEW;

	constructor(controller: QueryController, private pwEl: HTMLElement, private pwFeature: DuplicateNotesFeature) {
		super(controller);
		pwFeature.basesViews.add(this);
	}

	override onunload(): void {
		this.pwFeature.basesViews.delete(this);
	}

	onDataUpdated(): void {
		// Not drawn yet: the base hasn't given it data.
		if (!this.data) return;
		const files = this.data.data.map(entry => entry.file).filter((f): f is TFile => f instanceof TFile);
		this.pwFeature.renderGroups(this.pwEl, files, `Among the ${files.length} notes in this base:`);
	}
}

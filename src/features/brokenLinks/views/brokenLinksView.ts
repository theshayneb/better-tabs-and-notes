// Broken links: the "Broken links" view: links in the vault to notes that don't exist, grouped
// by target, with the most similar existing notes and a Repair button.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { ItemView, Notice, SearchComponent, ToggleComponent, debounce, normalizePath, setIcon, type ViewStateResult, type WorkspaceLeaf } from 'obsidian';
import { newNotePath, targetName } from '../links/parse';
import type { BrokenTarget } from '../links/scan';
import { normalizeName, rankCandidates, type NoteCandidate, type Suggestion } from '../links/similarity';
import { listNoteCandidates, scanBrokenTargets } from '../links/vault';
import { OFF_MESSAGE, type BrokenLinksHost } from './host';
import { IgnoredModal } from './ignoredModal';
import { renderLinkPreviews } from './linkPreviews';
import { RepairModal, type RepairChoice } from './repairModal';

export const BROKEN_LINKS_VIEW = 'btn-broken-links';
export const BROKEN_LINKS_ICON = 'unlink';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export class BrokenLinksView extends ItemView {
	private targets: BrokenTarget[] = [];
	/** Suggestions for each broken target, by key. */
	private suggestions = new Map<string, Suggestion[]>();
	/** The notes' names and aliases the suggestions were worked out with. */
	private candidatesSignature = '';
	private query = '';
	/** Only targets that look like an existing note. */
	private likelyOnly = true;
	private likelyToggle: ToggleComponent | null = null;
	/** Whether notes not created yet (other broken targets) count as suggestions. */
	private suggestMissing = true;
	private missingToggle: ToggleComponent | null = null;
	/** Keys of the unfolded targets, kept between refreshes. */
	private expanded = new Set<string>();
	private ignoredButton!: HTMLButtonElement;
	private summaryEl!: HTMLElement;
	private listEl!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private readonly host: BrokenLinksHost) {
		super(leaf);
	}

	getViewType(): string {
		return BROKEN_LINKS_VIEW;
	}

	getDisplayText(): string {
		return 'Broken links';
	}

	override getIcon(): string {
		return BROKEN_LINKS_ICON;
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
		new SearchComponent(header).setPlaceholder('Search missing notes...').onChange(value => {
			this.query = value;
			this.renderList();
		});
		const options = header.createDiv('btn-blr-options');
		const filters = options.createDiv('btn-blr-filters');
		this.likelyToggle = this.addFilter(filters, 'Likely mistakes only', 'Show only missing notes whose name is close to an existing note', this.likelyOnly, value => { this.likelyOnly = value; });
		this.missingToggle = this.addFilter(filters, 'Suggest notes not created yet', 'Also suggest notes that are linked but have not been created yet', this.suggestMissing, value => { this.suggestMissing = value; });
		this.ignoredButton = options.createEl('button', { cls: 'btn-blr-row-button' });
		this.ignoredButton.addEventListener('click', () => this.openIgnored());
		this.summaryEl = header.createDiv('btn-blr-summary');
		this.listEl = root.createDiv('btn-blr-list');
		// Obsidian says when it has finished resolving links after any change.
		this.registerEvent(this.app.metadataCache.on('resolved', debounce(() => this.refresh(), 500, true)));
		this.refresh();
		await Promise.resolve();
	}

	override async onClose(): Promise<void> {
		this.contentEl.empty();
		await Promise.resolve();
	}

	/** A switch with its label in the filters row. */
	private addFilter(parent: HTMLElement, text: string, hint: string, value: boolean, set: (value: boolean) => void): ToggleComponent {
		const label = parent.createEl('label', { cls: 'btn-blr-filter', attr: { 'aria-label': hint } });
		const toggle = new ToggleComponent(label).setValue(value).onChange(next => {
			set(next);
			this.app.workspace.requestSaveLayout();
			this.renderList();
		});
		label.createSpan({ text });
		return toggle;
	}

	override getState(): Record<string, unknown> {
		return { ...super.getState(), likelyOnly: this.likelyOnly, suggestMissing: this.suggestMissing };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const saved = (state ?? {}) as { likelyOnly?: unknown; suggestMissing?: unknown };
		if (typeof saved.likelyOnly === 'boolean' && saved.likelyOnly !== this.likelyOnly) {
			this.likelyOnly = saved.likelyOnly;
			this.likelyToggle?.setValue(saved.likelyOnly);
		}
		if (typeof saved.suggestMissing === 'boolean' && saved.suggestMissing !== this.suggestMissing) {
			this.suggestMissing = saved.suggestMissing;
			this.missingToggle?.setValue(saved.suggestMissing);
		}
		await super.setState(state, result);
	}

	/** Read the broken links again and redraw. */
	refresh(): void {
		if (!this.listEl) return;
		this.targets = scanBrokenTargets(this.app);
		// Candidates: existing notes, and the other broken targets (notes not created yet).
		const missing = new Map<string, NoteCandidate>(this.targets.map(target => [
			target.key, { path: target.name, name: targetName(target.name), aliases: [], missing: true },
		]));
		const candidates = [...listNoteCandidates(this.app), ...missing.values()];
		// Comparing every target with every note is the costly part: while note names and aliases
		// don't change, each target's earlier result is reused.
		const signature = candidates.map(c => `${c.missing ? '?' : ''}${c.path}\n${c.aliases.join('\n')}`).join('\n\n');
		const reusable = signature === this.candidatesSignature;
		this.candidatesSignature = signature;
		const keys = new Set(this.targets.map(target => target.key));
		for (const key of [...this.suggestions.keys()]) if (!keys.has(key)) this.suggestions.delete(key);
		for (const key of [...this.expanded]) if (!keys.has(key)) this.expanded.delete(key);
		for (const target of this.targets) {
			const previous = reusable ? this.suggestions.get(target.key) : undefined;
			this.suggestions.set(target.key, previous ?? rankCandidates(targetName(target.name), candidates, missing.get(target.key)));
		}
		this.renderList();
	}

	private openIgnored(): void {
		const names = new Map(this.targets.map(target => [target.key, target.name]));
		const suggestionName = (key: string, path: string) => this.suggestions.get(key)?.find(s => s.candidate.path === path)?.candidate.name;
		new IgnoredModal(this.app, this.host, key => names.get(key) ?? key, suggestionName, () => this.renderList()).open();
	}

	renderList(): void {
		if (!this.listEl) return;
		const query = normalizeName(this.query);
		const matching = query ? this.targets.filter(target => normalizeName(target.name).includes(query)) : this.targets;
		const shown = this.likelyOnly ? matching.filter(target => this.likelyNote(target)) : matching;
		const hidden = matching.length - shown.length;
		const links = shown.reduce((sum, target) => sum + target.occurrences.length, 0);
		let summary = `${plural(links, 'broken link', 'broken links')} to ${plural(shown.length, 'missing note', 'missing notes')}`;
		if (hidden) summary += ` · ${hidden} more hidden by the filter`;
		this.summaryEl.setText(summary);
		const ignored = this.host.ignoredCount();
		this.ignoredButton.setText(`Ignored (${ignored})`);
		this.ignoredButton.toggle(ignored > 0);

		this.listEl.empty();
		if (!shown.length) {
			let text = 'No broken links found.';
			if (hidden) text = 'No likely mistakes found. Turn off "Likely mistakes only" to see every missing note.';
			else if (this.targets.length) text = 'No missing notes match your search.';
			this.listEl.createDiv({ cls: 'pane-empty', text });
			return;
		}
		for (const target of shown) this.renderTarget(target);
	}

	/** The target's suggestions, without those ignored for it. */
	private suggestionsFor(target: BrokenTarget): Suggestion[] {
		return (this.suggestions.get(target.key) ?? [])
			.filter(suggestion => this.suggestMissing || !suggestion.candidate.missing)
			.filter(suggestion => !this.host.isSuggestionIgnored(target.key, suggestion.candidate.path));
	}

	/** The note this target is probably a typo of, if any. */
	private likelyNote(target: BrokenTarget): Suggestion | undefined {
		if (this.host.isTargetIgnored(target.key)) return undefined;
		return this.suggestionsFor(target).find(suggestion => suggestion.likely);
	}

	/** Everything the Repair dialog's search offers: existing notes and the other broken targets. */
	private choices(target: BrokenTarget): RepairChoice[] {
		return [
			...this.app.vault.getMarkdownFiles().map((file): RepairChoice => ({ id: file.path, name: file.basename, kind: 'existing' })),
			...this.targets.filter(other => other !== target).map((other): RepairChoice => ({ id: other.name, name: targetName(other.name), kind: 'missing' })),
		];
	}

	/**
	 * Create the missing note (empty), where clicking the link in Obsidian would: in the
	 * folder for new notes, or the link's own folder if it has one. Then open it in a new tab.
	 * The links to it then work, so it leaves the list.
	 */
	private async createNote(target: BrokenTarget): Promise<void> {
		const { vault, fileManager, workspace } = this.app;
		const parent = fileManager.getNewFileParent(target.sourcePaths[0] ?? '', `${targetName(target.name)}.md`);
		const path = normalizePath(newNotePath(target.name, parent.path));
		try {
			let file = vault.getFileByPath(path);
			if (!file) {
				const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
				if (folder && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
				file = await vault.create(path, '');
				new Notice(`Created ${path}.`);
			}
			await workspace.getLeaf('tab').openFile(file);
		} catch (error) {
			console.error('Better Tabs and Notes: couldn\'t create the note', error);
			new Notice(`Couldn't create ${path}. ${error instanceof Error ? error.message : ''}`);
		}
	}

	private renderTarget(target: BrokenTarget): void {
		const item = this.listEl.createDiv('tree-item');
		const self = item.createDiv('tree-item-self is-clickable mod-collapsible');
		const collapse = self.createDiv('tree-item-icon collapse-icon');
		setIcon(collapse, 'right-triangle');
		const inner = self.createDiv('tree-item-inner');
		inner.appendText(target.name);
		const likely = this.likelyNote(target);
		if (likely) inner.createSpan({ cls: 'btn-blr-likely', text: ` → ${likely.candidate.name}${likely.candidate.missing ? ' (not created)' : ''}` });
		self.createDiv('tree-item-flair-outer').createSpan({
			cls: 'tree-item-flair',
			text: String(target.occurrences.length),
			attr: { 'aria-label': `${plural(target.occurrences.length, 'link', 'links')} in ${plural(target.sourcePaths.length, 'note', 'notes')}` },
		});
		const button = (text: string, label: string, run: () => void) => {
			const el = self.createEl('button', { cls: 'btn-blr-row-button', text, attr: label ? { 'aria-label': label } : {} });
			el.addEventListener('click', event => {
				event.stopPropagation();
				run();
			});
		};
		button('Create', `Create the note "${target.name}" and open it`, () => void this.createNote(target));
		if (likely) {
			button('Ignore note', `${target.name} is not a mistake: never show it as one`, () => void this.host.ignoreTarget(target.key).then(() => this.renderList()));
			button('Ignore suggestion', `Stop suggesting ${likely.candidate.name} for ${target.name}`, () => void this.host.ignoreSuggestion(target.key, likely.candidate.path).then(() => this.renderList()));
		}
		button('Repair', '', () => new RepairModal(this.app, target, this.suggestionsFor(target), this.choices(target)).open());

		let children: HTMLElement | null = null;
		const setExpanded = (expanded: boolean) => {
			item.toggleClass('is-collapsed', !expanded);
			collapse.toggleClass('is-collapsed', !expanded);
			children?.remove();
			children = expanded ? renderLinkPreviews(this.app, item, target.occurrences, { openInNewTab: true }) : null;
			if (expanded) this.expanded.add(target.key);
			else this.expanded.delete(target.key);
		};
		setExpanded(this.expanded.has(target.key));
		self.addEventListener('click', () => setExpanded(!this.expanded.has(target.key)));
	}
}

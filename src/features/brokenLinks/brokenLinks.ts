// Broken links: find links to notes that don't exist and point them all at the right note in one
// step, and see every alias a note is linked with. Ported from Broken Link Repair by Strakes99
// (MIT); see NOTICE.md. Its API for other plugins' link types isn't included.
//
// Notes only change when you confirm a repair or an alias change. The ignored lists are synced
// settings, merged item by item between devices.

import { type Command, type WorkspaceLeaf } from 'obsidian';
import { Feature } from '../../feature';
import type { BrokenLinksSettings } from '../../settings';
import { runsBackgroundTasks } from '../../shared/deviceMemory';
import { pairKey, renamedPairs, splitPair } from './ignored';
import { ALIASES_VIEW, AliasesView } from './views/aliasesView';
import { ALL_ALIASES_VIEW, AllAliasesView } from './views/allAliasesView';
import { BROKEN_LINKS_ICON, BROKEN_LINKS_VIEW, BrokenLinksView } from './views/brokenLinksView';
import type { BrokenLinksHost } from './views/host';

export const BROKEN_LINKS_RIBBON_TITLE = 'Open broken links';
const VIEWS = [BROKEN_LINKS_VIEW, ALIASES_VIEW, ALL_ALIASES_VIEW];

export class BrokenLinksFeature extends Feature implements BrokenLinksHost {
	readonly id = 'brokenLinks';
	readonly name = 'Broken links';

	private ribbonEl: HTMLElement | null = null;
	private pendingRenames: [string, string][] = [];
	private renameWait: Promise<void> | null = null;

	get settings(): BrokenLinksSettings {
		return this.plugin.settings.brokenLinks;
	}

	/** Views can only be registered by the plugin; they show a message while the feature is off. */
	registerPluginParts(): void {
		this.plugin.registerView(BROKEN_LINKS_VIEW, leaf => new BrokenLinksView(leaf, this));
		this.plugin.registerView(ALIASES_VIEW, leaf => new AliasesView(leaf, this));
		this.plugin.registerView(ALL_ALIASES_VIEW, leaf => new AllAliasesView(leaf, this));
	}

	override onload(): void {
		this.ribbonEl = this.plugin.addRibbonIcon(BROKEN_LINKS_ICON, BROKEN_LINKS_RIBBON_TITLE, () => void this.openMainView(BROKEN_LINKS_VIEW));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => void this.onRename(oldPath, file.path)));
		this.app.workspace.onLayoutReady(() => {
			void this.rebuildViews();
			// With the setting on, the panel is in the right sidebar even if it was never opened.
			if (this.settings.showAliasesPanel) void this.addAliasesPanel();
		});
	}

	override onunload(): void {
		this.ribbonEl?.remove();
		this.ribbonEl = null;
		void this.rebuildViews();
	}

	override onSettingsChange(): void {
		// The panel setting can also arrive from another device.
		if (this.settings.showAliasesPanel) void this.addAliasesPanel();
		else this.app.workspace.detachLeavesOfType(ALIASES_VIEW);
		for (const leaf of this.app.workspace.getLeavesOfType(BROKEN_LINKS_VIEW)) {
			if (leaf.view instanceof BrokenLinksView) leaf.view.renderList();
		}
	}

	override commands(): Command[] {
		return [
			{ id: 'open-broken-links', name: 'Open broken links', icon: BROKEN_LINKS_ICON, callback: () => void this.openMainView(BROKEN_LINKS_VIEW) },
			{ id: 'open-all-aliases', name: 'Open all aliases', icon: 'at-sign', callback: () => void this.openAllAliases() },
			{
				id: 'open-aliases-panel',
				name: 'Open aliases panel',
				icon: 'at-sign',
				callback: () => void this.app.workspace.ensureSideLeaf(ALIASES_VIEW, 'right', { reveal: true }),
			},
		];
	}

	/** Open views are drawn again when the feature is turned on or off (they show a message while off). */
	private async rebuildViews(): Promise<void> {
		const leaves: WorkspaceLeaf[] = VIEWS.flatMap(type => this.app.workspace.getLeavesOfType(type));
		for (const leaf of leaves) {
			const state = leaf.getViewState();
			await leaf.setViewState({ type: 'empty' });
			await leaf.setViewState(state);
		}
	}

	/** Add the panel to the right sidebar, without opening the sidebar or taking focus from the note. */
	private async addAliasesPanel(): Promise<void> {
		if (this.app.workspace.getLeavesOfType(ALIASES_VIEW).length) return;
		await this.app.workspace.ensureSideLeaf(ALIASES_VIEW, 'right', { reveal: false, active: false });
	}

	showAliasesPanel(): boolean {
		return this.settings.showAliasesPanel;
	}

	openAllAliases(): Promise<void> {
		return this.openMainView(ALL_ALIASES_VIEW);
	}

	/** Show a main-area view: the one already open, or a new tab. */
	private async openMainView(type: string): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(type)[0];
		const leaf = existing ?? workspace.getLeaf('tab');
		if (!existing) await leaf.setViewState({ type, active: true });
		await workspace.revealLeaf(leaf);
	}

	// -----------------------------------------------------------------------
	// Ignored
	// -----------------------------------------------------------------------

	private save(): Promise<void> {
		return this.plugin.saveSettings('brokenLinks');
	}

	isSuggestionIgnored(targetKey: string, notePath: string): boolean {
		return this.settings.ignoredSuggestions.includes(pairKey(targetKey, notePath));
	}

	isTargetIgnored(targetKey: string): boolean {
		return this.settings.ignoredTargets.includes(targetKey);
	}

	async ignoreSuggestion(targetKey: string, notePath: string): Promise<void> {
		if (this.isSuggestionIgnored(targetKey, notePath)) return;
		this.settings.ignoredSuggestions = [...this.settings.ignoredSuggestions, pairKey(targetKey, notePath)];
		await this.save();
	}

	async ignoreTarget(targetKey: string): Promise<void> {
		if (this.isTargetIgnored(targetKey)) return;
		this.settings.ignoredTargets = [...this.settings.ignoredTargets, targetKey];
		await this.save();
	}

	async restoreSuggestion(targetKey: string, notePath: string): Promise<void> {
		const pair = pairKey(targetKey, notePath);
		this.settings.ignoredSuggestions = this.settings.ignoredSuggestions.filter(p => p !== pair);
		await this.save();
	}

	async restoreTarget(targetKey: string): Promise<void> {
		this.settings.ignoredTargets = this.settings.ignoredTargets.filter(t => t !== targetKey);
		await this.save();
	}

	async restoreAll(): Promise<void> {
		this.settings.ignoredTargets = [];
		this.settings.ignoredSuggestions = [];
		await this.save();
	}

	listIgnored(): { targets: string[]; suggestions: Array<{ targetKey: string; notePath: string }> } {
		return {
			targets: [...this.settings.ignoredTargets].sort((a, b) => a.localeCompare(b)),
			suggestions: this.settings.ignoredSuggestions.map(splitPair),
		};
	}

	ignoredCount(): number {
		return this.settings.ignoredTargets.length + this.settings.ignoredSuggestions.length;
	}

	/**
	 * Ignored suggestions remember the suggested note's path, so they follow it when it's
	 * renamed or moved. Sync replays renames on every device, so this is automatic work: only on
	 * the device that runs background tasks, once Sync has settled, and only if still needed.
	 */
	async onRename(oldPath: string, newPath: string): Promise<void> {
		if (!renamedPairs(this.settings.ignoredSuggestions, oldPath, newPath) || !runsBackgroundTasks(this.app)) return;
		this.pendingRenames.push([oldPath, newPath]);
		this.renameWait ??= this.applyRenamesWhenSettled().finally(() => { this.renameWait = null; });
		await this.renameWait;
	}

	private async applyRenamesWhenSettled(): Promise<void> {
		await this.plugin.syncWatcher.waitUntilSettled();
		let pairs = this.settings.ignoredSuggestions;
		let changed = false;
		for (const [oldPath, newPath] of this.pendingRenames.splice(0)) {
			if (this.app.vault.getAbstractFileByPath(oldPath) || !this.app.vault.getAbstractFileByPath(newPath)) continue;
			const next = renamedPairs(pairs, oldPath, newPath);
			if (!next) continue;
			pairs = next;
			changed = true;
		}
		if (!changed) return;
		this.settings.ignoredSuggestions = pairs;
		await this.save();
	}
}

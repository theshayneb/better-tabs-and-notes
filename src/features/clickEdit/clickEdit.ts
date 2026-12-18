// Click to edit: double-click a note in reading view to edit it, with the cursor
// near where you clicked; optionally triple-click for source mode; Escape goes
// back to reading view.
// Ported from ClickEdit by Paul Denni (MIT); see NOTICE.md.

import { MarkdownView, type Command, type MarkdownPostProcessorContext, type WorkspaceLeaf } from 'obsidian';
import { Feature } from '../../feature';
import type { ClickEditSettings } from '../../settings';
import { foldPropertiesInReading } from '../../shared/foldProperties';
import { clickedLines, escapeSwitchesToReading, findAnchorPosition, normalizeText, type TextAnchor } from './clickLogic';

export class ClickEditFeature extends Feature {
	readonly id = 'clickEdit';
	readonly name = 'Click to edit';

	/** Note containers that have the listeners, while the feature is on. */
	private attached = new WeakSet<HTMLElement>();
	/** When a suggestion list last closed, per window (the main one and pop-outs). */
	private popupClosedAt = new WeakMap<Document, number>();
	private watchedDocuments = new WeakSet<Document>();
	/**
	 * The render context of each reading view block, so a click can be traced back
	 * to its line in the note. Filled by a post processor the plugin registers.
	 */
	private sectionContexts = new WeakMap<HTMLElement, MarkdownPostProcessorContext>();

	get settings(): ClickEditSettings {
		return this.plugin.settings.clickEdit;
	}

	/** The post processor can only be registered by the plugin; it only remembers each block's context. */
	registerPluginParts(): void {
		this.plugin.registerMarkdownPostProcessor((el, ctx) => {
			this.sectionContexts.set(el, ctx);
		});
	}

	override onload(): void {
		this.attached = new WeakSet();
		this.watchedDocuments = new WeakSet();
		this.registerEvent(this.app.workspace.on('layout-change', () => this.attachToLeaves()));
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.attachToLeaves()));
		this.app.workspace.onLayoutReady(() => {
			// Notes already in reading view were drawn before the post processor knew them: draw them again.
			this.app.workspace.iterateAllLeaves(leaf => {
				if (leaf.view instanceof MarkdownView && leaf.view.getMode() === 'preview') leaf.view.previewMode.rerender(true);
			});
			this.attachToLeaves();
		});
	}

	override commands(): Command[] {
		return [{
			id: 'toggle-reading-and-editing',
			name: 'Toggle reading view and editing',
			icon: 'book-open',
			checkCallback: checking => {
				const leaf = this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf;
				if (!leaf) return false;
				if (!checking) void (this.isReading(leaf) ? this.enterEditMode(leaf, null) : this.enterReading(leaf));
				return true;
			},
		}];
	}

	private attachToLeaves(): void {
		this.app.workspace.iterateAllLeaves(leaf => {
			if (!(leaf.view instanceof MarkdownView)) return;
			const container = leaf.view.containerEl;
			if (this.attached.has(container)) return;
			this.attached.add(container);
			this.watchPopups(container.ownerDocument);

			// A double-click counts only if its first click was in reading view.
			let startedInReading = false;
			this.registerDomEvent(container, 'click', (event: MouseEvent) => {
				if (event.detail === 1) startedInReading = this.isReading(leaf);
				if (!startedInReading || this.shouldIgnore(event)) return;
				if (event.detail === 3 && this.settings.tripleClickToSource) void this.enterEditMode(leaf, event, true);
				else if (event.detail === 2 && this.settings.doubleClickToEdit) void this.enterEditMode(leaf, event);
			});
			this.registerDomEvent(container, 'keydown', (event: KeyboardEvent) => {
				if (!this.settings.escapeToReading || event.key !== 'Escape' || !this.isEditing(leaf)) return;
				if (this.escapeHasAnotherJob(event, container)) return;
				void this.enterReading(leaf).then(() => {
					if (this.settings.escapeFoldsProperties && leaf.view instanceof MarkdownView) foldPropertiesInReading(leaf.view);
				});
			});
		});
	}

	/** Escape also closes suggestion lists and leaves Vim's insert mode: then it doesn't switch to reading view. */
	private escapeHasAnotherJob(event: KeyboardEvent, container: HTMLElement): boolean {
		const doc = container.ownerDocument;
		const popup = doc.querySelector<HTMLElement>('.suggestion-container');
		return !escapeSwitchesToReading({
			isComposing: event.isComposing,
			vimMode: this.app.vault.getConfig('vimMode') === true,
			popupVisible: !!popup && popup.isConnected && popup.offsetParent !== null,
			msSincePopupClosed: Date.now() - (this.popupClosedAt.get(doc) ?? 0),
		});
	}

	/** Note when a suggestion list closes: by the time Escape reaches the note, Obsidian has closed it already. */
	private watchPopups(doc: Document): void {
		if (this.watchedDocuments.has(doc) || typeof MutationObserver !== 'function' || !doc.body) return;
		this.watchedDocuments.add(doc);
		const isPopup = (node: Node) => node instanceof HTMLElement
			&& (node.classList.contains('suggestion-container') || node.querySelector('.suggestion-container') !== null);
		const observer = new MutationObserver(records => {
			if (records.some(record => Array.from(record.removedNodes).some(isPopup))) this.popupClosedAt.set(doc, Date.now());
		});
		observer.observe(doc.body, { childList: true, subtree: true });
		this.register(() => observer.disconnect());
	}

	private isReading(leaf: WorkspaceLeaf): boolean {
		return leaf.getViewState().state?.mode === 'preview';
	}

	private isEditing(leaf: WorkspaceLeaf): boolean {
		return leaf.getViewState().state?.mode === 'source';
	}

	/** Links and checkboxes keep their own double-click; code and controls if set. */
	private shouldIgnore(event: MouseEvent): boolean {
		const target = event.target instanceof Element ? event.target : null;
		if (!target) return false;
		if (target.closest('a, .internal-link, .external-link, .cm-hmd-internal-link, .cm-link, input[type="checkbox"]')) return true;
		if (this.settings.ignoreCodeBlocks && target.closest('pre, code')) return true;
		if (this.settings.ignoreInteractiveElements) {
			const input = target.closest('input');
			if (input && input.getAttribute('type') !== 'checkbox') return true;
			if (target.closest('button, select, textarea, .collapse-indicator, .callout-fold, .tree-item-icon')) return true;
		}
		return false;
	}

	/** Switch to editing; after a click, put the cursor as near as it can to where you clicked. */
	private async enterEditMode(leaf: WorkspaceLeaf, event: MouseEvent | null, forceSource = false): Promise<void> {
		// Read where the click was before the reading view is replaced by the editor.
		const anchor = event ? this.anchorFromClick(event) : null;
		const state = leaf.getViewState();
		state.state = { ...state.state, mode: 'source', source: forceSource || this.settings.editMode === 'source' };
		await leaf.setViewState(state);
		window.requestAnimationFrame(() => {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) return;
			view.editor.focus();
			const position = anchor ? findAnchorPosition(view.editor, anchor) : null;
			if (!position) return;
			view.editor.setCursor(position);
			try {
				view.editor.scrollIntoView({ from: position, to: position }, true);
			} catch {
				// The cursor is placed even if scrolling to it isn't possible.
			}
		});
	}

	private async enterReading(leaf: WorkspaceLeaf): Promise<void> {
		const state = leaf.getViewState();
		state.state = { ...state.state, mode: 'preview' };
		await leaf.setViewState(state);
	}

	private anchorFromClick(event: MouseEvent): TextAnchor {
		const target = event.target instanceof HTMLElement ? event.target : null;
		const selected = target?.ownerDocument.getSelection()?.toString().trim() ?? '';
		const block = target?.closest<HTMLElement>('[data-line], p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th');
		const blockText = block?.textContent?.trim() ?? target?.textContent?.trim() ?? '';

		// The block's lines in the note, from its section's render context.
		let section: HTMLElement | null = target;
		while (section && !this.sectionContexts.has(section)) section = section.parentElement;
		const info = section ? this.sectionContexts.get(section)?.getSectionInfo(section) ?? null : null;
		const lineEl = target?.closest('[data-line]');
		const dataLine = lineEl && section?.contains(lineEl) ? lineEl.getAttribute('data-line') : null;

		return { ...clickedLines(info, dataLine), blockText: normalizeText(blockText), selectedText: normalizeText(selected) };
	}
}

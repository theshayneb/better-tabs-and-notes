// Broken links: the "Ignored" dialog: what was ignored in the broken links view, to restore it.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { Modal, Setting, type App } from 'obsidian';
import { noteNameFromPath } from '../links/snippet';
import type { BrokenLinksHost } from './host';

export class IgnoredModal extends Modal {
	constructor(
		app: App,
		private readonly host: BrokenLinksHost,
		/** A broken target's name, from its key. */
		private readonly targetLabel: (targetKey: string) => string,
		/** A suggestion's name, if the view knows it; otherwise from its path. */
		private readonly suggestionLabel: (targetKey: string, notePath: string) => string | undefined,
		private readonly onChange: () => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle('Ignored');
		this.render();
	}

	override onClose(): void {
		this.contentEl.empty();
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		const { targets, suggestions } = this.host.listIgnored();
		if (!targets.length && !suggestions.length) {
			contentEl.createEl('p', { cls: 'btn-blr-muted', text: 'Nothing is ignored.' });
			return;
		}
		if (targets.length) {
			new Setting(contentEl).setName('Ignored notes').setHeading();
			for (const targetKey of targets) {
				new Setting(contentEl).setName(this.targetLabel(targetKey)).setDesc('Never shown as a likely mistake.')
					.addButton(button => button.setButtonText('Restore').onClick(() => void this.host.restoreTarget(targetKey).then(() => this.changed())));
			}
		}
		if (suggestions.length) {
			new Setting(contentEl).setName('Ignored suggestions').setHeading();
			for (const { targetKey, notePath } of suggestions) {
				const row = new Setting(contentEl)
					.setName(`${this.targetLabel(targetKey)} → ${this.suggestionLabel(targetKey, notePath) ?? noteNameFromPath(notePath)}`)
					.addButton(button => button.setButtonText('Restore').onClick(() => void this.host.restoreSuggestion(targetKey, notePath).then(() => this.changed())));
				if (notePath.includes('/')) row.setDesc(notePath.replace(/\.md$/i, ''));
			}
		}
		new Setting(contentEl).addButton(button => button.setButtonText('Restore all').setWarning().onClick(() => void this.host.restoreAll().then(() => this.changed())));
	}

	private changed(): void {
		this.onChange();
		this.render();
	}
}

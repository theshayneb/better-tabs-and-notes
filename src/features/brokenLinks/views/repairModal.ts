// Broken links: the "Repair" dialog: choose where a broken target should point, then change
// every link to it.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { Modal, Notice, Setting, SuggestModal, prepareFuzzySearch, type App, type ButtonComponent, type ToggleComponent } from 'obsidian';
import { targetName } from '../links/parse';
import { repairTarget } from '../links/repair';
import type { BrokenTarget } from '../links/scan';
import { normalizeName, type Suggestion } from '../links/similarity';
import { noteNameFromPath } from '../links/snippet';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Something to point the links at: a note that exists, one linked but not created yet, or a new name. */
export interface RepairChoice {
	/** The note's path if it exists; otherwise the name it will be linked by. */
	id: string;
	name: string;
	kind: 'existing' | 'missing' | 'new';
}

const KIND_LABEL: Record<RepairChoice['kind'], string> = { existing: '', missing: 'not created', new: 'new name' };

/** A choice's folder, to tell two notes with the same name apart. */
function folderOf(choice: RepairChoice): string {
	return choice.kind === 'existing' && choice.id.includes('/') ? choice.id.slice(0, choice.id.lastIndexOf('/')) : '';
}

/** Pick any note: those that exist, those linked but not created, or a new name. */
class ChoicePickerModal extends SuggestModal<RepairChoice> {
	constructor(app: App, private readonly choices: RepairChoice[], private readonly onPick: (choice: RepairChoice) => void) {
		super(app);
		this.setPlaceholder('Choose a note, or type the name of one you haven\'t created yet...');
	}

	getSuggestions(query: string): RepairChoice[] {
		const typed = query.trim();
		if (!typed) return this.choices.slice(0, 50);
		const search = prepareFuzzySearch(typed);
		const matches = this.choices
			.map(choice => ({ choice, result: search(`${folderOf(choice) ? `${folderOf(choice)}/` : ''}${choice.name}`) }))
			.filter(entry => entry.result !== null)
			.sort((a, b) => (b.result?.score ?? 0) - (a.result?.score ?? 0))
			.slice(0, 50)
			.map(entry => entry.choice);
		// What's typed can be used as a new name if nothing has it yet.
		const wanted = normalizeName(typed);
		if (!this.choices.some(choice => normalizeName(choice.name) === wanted)) matches.push({ id: typed, name: typed, kind: 'new' });
		return matches;
	}

	renderSuggestion(choice: RepairChoice, el: HTMLElement): void {
		el.addClass('btn-blr-pick');
		el.createSpan({ text: choice.name });
		const extra = [KIND_LABEL[choice.kind], folderOf(choice)].filter(Boolean).join(' · ');
		if (extra) el.createSpan({ cls: 'btn-blr-choice-extra', text: extra });
	}

	onChooseSuggestion(choice: RepairChoice): void {
		this.onPick(choice);
	}
}

export class RepairModal extends Modal {
	private selected: RepairChoice | null = null;
	private addAlias = false;
	private keepText = false;
	/** True once you touched "keep the text": it stops being set for you. */
	private keepTextTouched = false;
	private choicesEl!: HTMLElement;
	private repairButton!: ButtonComponent;
	private aliasToggle!: ToggleComponent;
	private keepTextToggle!: ToggleComponent;
	private readonly brokenName: string;

	constructor(
		app: App,
		private readonly target: BrokenTarget,
		private readonly suggestions: Suggestion[],
		/** Everything that can be picked: existing notes and other broken targets. */
		private readonly choices: RepairChoice[],
	) {
		super(app);
		this.brokenName = targetName(target.name);
	}

	override onOpen(): void {
		const { contentEl, target, brokenName } = this;
		this.setTitle(`Repair links to "${target.name}"`);
		contentEl.addClass('btn-blr-repair');
		contentEl.createEl('p', {
			text: `${plural(target.occurrences.length, 'link', 'links')} in ${plural(target.sourcePaths.length, 'note', 'notes')} will point to the note you choose.`,
		});
		contentEl.createDiv({ cls: 'btn-blr-section-title', text: 'Similar notes' });
		this.choicesEl = contentEl.createDiv('btn-blr-choices');

		new Setting(contentEl).setName('Another note').setDesc('Pick any note, including one you haven\'t created yet.')
			.addButton(button => button.setButtonText('Choose note...').onClick(() => {
				new ChoicePickerModal(this.app, this.choices, choice => this.select(choice)).open();
			}));
		new Setting(contentEl).setName(`Keep "${brokenName}" as the link text`)
			.setDesc('Links without their own text will still read the same. Links that already have text keep it.')
			.addToggle(toggle => {
				this.keepTextToggle = toggle.setValue(this.keepText).onChange(value => {
					this.keepText = value;
					this.keepTextTouched = true;
				});
			});
		new Setting(contentEl).setName(`Add "${brokenName}" as an alias`)
			.setDesc('Adds the old name to the aliases property of the chosen note. Not available for notes that don\'t exist yet.')
			.addToggle(toggle => {
				this.aliasToggle = toggle.setValue(this.addAlias).onChange(value => { this.addAlias = value; });
			});

		const details = contentEl.createEl('details', { cls: 'btn-blr-changes' });
		details.createEl('summary', { text: 'Notes that will change' });
		const counts = new Map<string, number>();
		for (const occurrence of target.occurrences) counts.set(occurrence.sourcePath, (counts.get(occurrence.sourcePath) ?? 0) + 1);
		for (const path of target.sourcePaths) {
			const row = details.createDiv('btn-blr-change');
			row.createSpan({ text: noteNameFromPath(path), attr: { 'aria-label': path } });
			row.createSpan({ cls: 'btn-blr-muted', text: String(counts.get(path) ?? 0) });
		}

		new Setting(contentEl)
			.addButton(button => {
				this.repairButton = button.setButtonText('Repair').setCta().setDisabled(true).onClick(() => void this.repair());
			})
			.addButton(button => button.setButtonText('Cancel').onClick(() => this.close()));

		// With just one clearly similar suggestion, it's chosen already.
		const likely = this.suggestions.filter(suggestion => suggestion.likely);
		if (likely.length === 1) this.select(this.choiceOf(likely[0]));
		else this.renderChoices();
	}

	override onClose(): void {
		this.contentEl.empty();
	}

	private choiceOf(suggestion: Suggestion): RepairChoice {
		const { candidate } = suggestion;
		return { id: candidate.path, name: candidate.name, kind: candidate.missing ? 'missing' : 'existing' };
	}

	private select(choice: RepairChoice): void {
		this.selected = choice;
		this.repairButton.setDisabled(false);
		// The alias goes into the destination note: without a note there's nowhere to put it.
		const exists = choice.kind === 'existing';
		if (!exists) {
			this.addAlias = false;
			this.aliasToggle.setValue(false);
		}
		this.aliasToggle.setDisabled(!exists);
		// If the broken name is part of the chosen one (`Barov` in `Barov von Zarovich`), it's
		// almost always a short name used on purpose: keep it as the text.
		if (!this.keepTextTouched) {
			const broken = normalizeName(this.brokenName);
			const chosen = normalizeName(choice.name);
			this.keepText = broken !== chosen && chosen.includes(broken);
			this.keepTextToggle.setValue(this.keepText);
			this.keepTextTouched = false;
		}
		this.renderChoices();
	}

	/** The suggestions, plus what was picked with the search if it isn't one of them. */
	private renderChoices(): void {
		this.choicesEl.empty();
		const selected = this.selected;
		const listed = this.suggestions.map(suggestion => ({
			choice: this.choiceOf(suggestion),
			note: suggestion.byAlias ? `alias: ${suggestion.matched}` : '',
		}));
		if (selected && !listed.some(entry => entry.choice.id === selected.id && entry.choice.kind === selected.kind)) {
			listed.unshift({ choice: selected, note: '' });
		}
		if (!listed.length) {
			this.choicesEl.createDiv({ cls: 'btn-blr-muted', text: 'No similar notes found.' });
			return;
		}
		for (const { choice, note } of listed) {
			const row = this.choicesEl.createDiv({ cls: 'btn-blr-choice' });
			row.toggleClass('is-selected', choice.id === selected?.id && choice.kind === selected?.kind);
			row.createSpan({ cls: 'btn-blr-choice-name', text: choice.name });
			const extra = [KIND_LABEL[choice.kind], note, folderOf(choice)].filter(Boolean).join(' · ');
			if (extra) row.createSpan({ cls: 'btn-blr-choice-extra', text: extra });
			row.addEventListener('click', () => this.select(choice));
		}
	}

	private async repair(): Promise<void> {
		const choice = this.selected;
		if (!choice) return;
		this.repairButton.setDisabled(true);
		try {
			let destination: { file: NonNullable<ReturnType<App['vault']['getFileByPath']>> } | { missingName: string };
			if (choice.kind === 'existing') {
				const file = this.app.vault.getFileByPath(choice.id);
				if (!file) throw new Error(`The note "${choice.id}" no longer exists`);
				destination = { file };
			} else {
				destination = { missingName: choice.id };
			}
			const result = await repairTarget(this.app, this.target, destination, { addAlias: this.addAlias, keepText: this.keepText });
			let message = `Repaired ${plural(result.applied, 'link', 'links')} in ${plural(result.files, 'note', 'notes')}.`;
			if (result.aliasAdded) message += ` Added "${this.brokenName}" as an alias of ${choice.name}.`;
			if (result.skipped) message += ` ${plural(result.skipped, 'link was', 'links were')} not changed because the note changed. They are still in the list.`;
			new Notice(message, result.skipped ? 10000 : 5000);
			this.close();
		} catch (error) {
			console.error('Better Tabs and Notes: repairing links failed', error);
			new Notice('Couldn\'t repair the links. See the developer console for details.');
			this.repairButton.setDisabled(false);
		}
	}
}

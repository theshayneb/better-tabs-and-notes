// Broken links: drawing a note's aliases (property mark, add button, case variants and their
// links). Shared by the aliases panel and the all aliases view.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { Notice, setIcon, type App, type TFile } from 'obsidian';
import { mismatchedVariants, type AliasEntry, type AliasVariant } from '../aliases/entries';
import { addAliases, rewriteAliasText } from '../aliases/vault';
import { renderLinkPreviews } from './linkPreviews';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export interface AliasListOptions {
	/** True if the view is a tab in the main area (notes open in another tab). */
	openInNewTab: boolean;
	/** Keys of the aliases whose links are shown; the view keeps them between redraws. */
	expanded: Set<string>;
	/** Called after adding an alias or rewriting links, so the view redraws. */
	onChange: () => void;
}

/** Add aliases to the note's property and say how it went. */
export async function addAliasesAndNotify(app: App, file: TFile, aliases: string[]): Promise<void> {
	try {
		const added = await addAliases(app, file, aliases);
		new Notice(`Added ${plural(added, 'alias', 'aliases')} to ${file.basename}.`);
	} catch (error) {
		console.error('Better Tabs and Notes: couldn\'t add the aliases', error);
		new Notice('Couldn\'t add the aliases. See the developer console for details.');
	}
}

/** Rewrite the links of these spellings with the right text and say how it went. */
async function rewriteAndNotify(app: App, variants: AliasVariant[], text: string): Promise<void> {
	try {
		const result = await rewriteAliasText(app, variants.flatMap(variant => variant.uses), text);
		let message = `Updated ${plural(result.applied, 'link', 'links')} in ${plural(result.files, 'note', 'notes')}.`;
		if (result.skipped) message += ` ${plural(result.skipped, 'link was', 'links were')} not changed because the note changed.`;
		new Notice(message);
	} catch (error) {
		console.error('Better Tabs and Notes: couldn\'t rewrite the links', error);
		new Notice('Couldn\'t update the links. See the developer console for details.');
	}
}

function variantButton(row: HTMLElement, text: string, label: string, action: () => Promise<void>): void {
	const button = row.createEl('button', { cls: 'btn-blr-row-button', text, attr: { 'aria-label': label } });
	button.addEventListener('click', event => {
		event.stopPropagation();
		button.disabled = true;
		void action();
	});
}

/** Draw one alias of `file` in `list`. */
export function renderAliasEntry(app: App, list: HTMLElement, file: TFile, entry: AliasEntry, options: AliasListOptions): void {
	const item = list.createDiv('tree-item');
	const self = item.createDiv('tree-item-self btn-blr-alias');
	self.toggleClass('is-property', entry.inProperty);
	// The links are folded: an alias can have dozens.
	const collapse = self.createDiv('tree-item-icon collapse-icon');
	if (entry.count) {
		setIcon(collapse, 'right-triangle');
		self.addClasses(['is-clickable', 'mod-collapsible']);
	}
	if (entry.inProperty) {
		const mark = self.createDiv({ cls: 'btn-blr-alias-icon btn-blr-alias-mark', attr: { 'aria-label': 'In the aliases property' } });
		setIcon(mark, 'check');
	} else {
		const add = self.createDiv({ cls: 'btn-blr-alias-icon clickable-icon btn-blr-alias-add', attr: { 'aria-label': 'Add to the aliases property' } });
		setIcon(add, 'plus');
		add.addEventListener('click', event => {
			event.stopPropagation();
			void addAliasesAndNotify(app, file, [entry.label]).then(options.onChange);
		});
	}
	self.createDiv({ cls: 'tree-item-inner', text: entry.label });
	self.createDiv('tree-item-flair-outer').createSpan({
		cls: 'tree-item-flair',
		text: String(entry.count),
		attr: { 'aria-label': plural(entry.count, 'link uses this alias', 'links use this alias') },
	});

	// Spellings with other capitals: if the alias is in the property, that one is right;
	// if not, you choose which of the spellings in use is right.
	const variants = entry.inProperty ? mismatchedVariants(entry) : entry.variants.length > 1 ? entry.variants : [];
	const children = variants.length ? item.createDiv('tree-item-children') : null;
	for (const variant of variants) {
		if (!children) break;
		const row = children.createDiv('tree-item').createDiv('tree-item-self btn-blr-alias-variant');
		row.createDiv({ cls: 'tree-item-inner', text: variant.text });
		row.createDiv('tree-item-flair-outer').createSpan({ cls: 'tree-item-flair', text: String(variant.uses.length) });
		if (entry.inProperty) {
			variantButton(row, 'Fix', `Rewrite ${plural(variant.uses.length, 'link', 'links')} as "${entry.label}"`, () =>
				rewriteAndNotify(app, [variant], entry.label).then(options.onChange));
		} else {
			const others = entry.variants.filter(other => other !== variant);
			const links = others.reduce((sum, other) => sum + other.uses.length, 0);
			variantButton(row, 'Use this', `Rewrite ${plural(links, 'other link', 'other links')} as "${variant.text}"`, () =>
				rewriteAndNotify(app, others, variant.text).then(options.onChange));
		}
	}

	if (!entry.count) return;
	// The key includes the note, as the all aliases view shows many notes at once.
	const expandKey = `${file.path}\n${entry.key}`;
	const uses = entry.variants.flatMap(variant => variant.uses);
	let previews: HTMLElement | null = null;
	const setExpanded = (expanded: boolean) => {
		item.toggleClass('is-collapsed', !expanded);
		collapse.toggleClass('is-collapsed', !expanded);
		previews?.remove();
		previews = expanded ? renderLinkPreviews(app, item, uses, { openInNewTab: options.openInNewTab }) : null;
		if (expanded) options.expanded.add(expandKey);
		else options.expanded.delete(expandKey);
	};
	setExpanded(options.expanded.has(expandKey));
	self.addEventListener('click', () => setExpanded(!options.expanded.has(expandKey)));
}

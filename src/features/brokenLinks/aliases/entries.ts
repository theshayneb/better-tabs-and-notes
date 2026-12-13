// Broken links: a note's aliases, from its `aliases` property and the texts used in links to it.
// No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import type { LinkOccurrence } from '../links/scan';

/** A link to the note with its own text (`[[Alex|the smith]]`). */
export interface AliasUse extends LinkOccurrence {
	/** The link's visible text. */
	text: string;
}

/** One way of writing an alias, with the links using it. */
export interface AliasVariant {
	text: string;
	uses: AliasUse[];
}

export interface AliasEntry {
	/** Grouping key: the alias ignoring case and extra spaces. */
	key: string;
	/** As shown: the property's spelling if it's there, else the one most used in links. */
	label: string;
	/** True if the alias is in the note's `aliases` property. */
	inProperty: boolean;
	/** How it's written in links, most used first. */
	variants: AliasVariant[];
	/** Links using the alias, in any spelling. */
	count: number;
}

/** An alias's key: ignoring case and extra spaces. */
export function aliasKey(text: string): string {
	return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** A note's aliases, without repeats; a link text equal to the note's name doesn't count. Most used first. */
export function buildAliasEntries(noteName: string, propertyAliases: string[], uses: AliasUse[]): AliasEntry[] {
	const nameKey = aliasKey(noteName);
	const entries = new Map<string, AliasEntry>();
	for (const alias of propertyAliases) {
		const key = aliasKey(alias);
		if (!key || entries.has(key)) continue;
		entries.set(key, { key, label: alias.trim(), inProperty: true, variants: [], count: 0 });
	}
	for (const use of uses) {
		const text = use.text.trim();
		const key = aliasKey(text);
		if (!key || key === nameKey) continue;
		let entry = entries.get(key);
		if (!entry) {
			entry = { key, label: text, inProperty: false, variants: [], count: 0 };
			entries.set(key, entry);
		}
		let variant = entry.variants.find(candidate => candidate.text === text);
		if (!variant) {
			variant = { text, uses: [] };
			entry.variants.push(variant);
		}
		variant.uses.push(use);
		entry.count++;
	}
	for (const entry of entries.values()) {
		entry.variants.sort((a, b) => b.uses.length - a.uses.length || a.text.localeCompare(b.text));
		if (!entry.inProperty && entry.variants.length) entry.label = entry.variants[0].text;
	}
	return [...entries.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Spellings that differ from the right one (`Lord alex` when the property says `Lord Alex`). */
export function mismatchedVariants(entry: AliasEntry): AliasVariant[] {
	return entry.variants.filter(variant => variant.text !== entry.label);
}

/** Aliases used in links but not in the property. */
export function missingAliases(entries: AliasEntry[]): AliasEntry[] {
	return entries.filter(entry => !entry.inProperty);
}

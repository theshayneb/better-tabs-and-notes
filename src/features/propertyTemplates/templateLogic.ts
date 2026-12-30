// Property templates: which properties a note should have, in which order, and
// the values a property offers. No Obsidian imports so it can be unit-tested.
// Inspired by Fileclass by mdelobelle (MIT); see NOTICE.md.

import type { RuleType } from '../../settings';
import { ruleMatches, type FileInfo } from '../pinnedIcons/rules';

export interface TemplateProperty {
	name: string;
	/** Value for a newly inserted property; empty leaves it empty. */
	value: string;
	/** Values to pick from in notes the rule matches, separated by commas. */
	options?: string;
	/** Hide the property in the Properties panel of notes the rule matches. */
	hidden?: boolean;
}

export interface TemplateRule {
	/** Stable id, so edits on different devices merge per rule (see shared/editLog.ts). */
	id?: string;
	type: RuleType;
	match: string;
	properties: TemplateProperty[];
}

export interface PropertyChoices {
	id?: string;
	property: string;
	/** The values offered, separated by commas. */
	options: string;
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * The properties a note should have, from every rule that matches it: the
 * first rule's properties first, then any new ones from later rules.
 */
export function templateFor(rules: TemplateRule[], file: FileInfo): TemplateProperty[] {
	return combinedTemplate(rules.filter(rule => ruleMatches({ type: rule.type, match: rule.match, icon: '' }, file)));
}

/** One rule's properties as a template, whatever notes it matches (for applying it to a folder by hand). */
export function templateOfRule(rule: TemplateRule): TemplateProperty[] {
	return combinedTemplate([rule]);
}

function combinedTemplate(rules: TemplateRule[]): TemplateProperty[] {
	const seen = new Set<string>();
	const result: TemplateProperty[] = [];
	for (const rule of rules) {
		for (const property of rule.properties) {
			const name = property.name.trim();
			if (!name) continue;
			const options = property.options?.trim() ? property.options : undefined;
			if (seen.has(key(name))) {
				const earlier = result.find(p => key(p.name) === key(name))!;
				// Any matching rule that hides a property hides it; the first rule with values gives them.
				if (property.hidden) earlier.hidden = true;
				if (options && !earlier.options) earlier.options = options;
				continue;
			}
			seen.add(key(name));
			const entry: TemplateProperty = { name, value: property.value };
			if (options) entry.options = options;
			if (property.hidden) entry.hidden = true;
			result.push(entry);
		}
	}
	return result;
}

/** The (lowercase) names of the template's hidden properties. */
export function hiddenNames(template: TemplateProperty[]): Set<string> {
	return new Set(template.filter(p => p.hidden).map(p => key(p.name)));
}

/** The note's actual key for a property name (properties match regardless of case), or undefined. */
function findKey(frontmatter: Record<string, unknown>, name: string): string | undefined {
	return Object.keys(frontmatter).find(k => key(k) === key(name));
}

/** Template properties the note doesn't have yet (an empty one counts as present). */
export function missingProperties(frontmatter: Record<string, unknown> | undefined, template: TemplateProperty[]): TemplateProperty[] {
	const fm = frontmatter ?? {};
	return template.filter(p => findKey(fm, p.name) === undefined);
}

/** Replace the frontmatter's keys with the same values in a new order (mutates it, keeping the object). */
function reorder(frontmatter: Record<string, unknown>, order: string[]): void {
	const values = new Map(order.map(k => [k, frontmatter[k]]));
	for (const k of Object.keys(frontmatter)) delete frontmatter[k];
	for (const [k, v] of values) frontmatter[k] = v;
}

/**
 * Add the missing template properties (never changing existing ones). Each goes
 * right after the template property before it that the note has, so existing
 * properties keep their order and new ones land where the template puts them.
 * Returns how many were added.
 */
export function insertMissing(
	frontmatter: Record<string, unknown>,
	template: TemplateProperty[],
	toValue: (property: TemplateProperty) => unknown,
): number {
	const missing = missingProperties(frontmatter, template);
	if (missing.length === 0) return 0;
	const order = Object.keys(frontmatter);
	const values = new Map<string, unknown>();
	for (const property of missing) {
		const index = template.findIndex(p => key(p.name) === key(property.name));
		// The nearest earlier template property already in the note...
		let at = -1;
		for (let i = index - 1; i >= 0 && at === -1; i--) {
			const existing = order.findIndex(k => key(k) === key(template[i].name));
			if (existing !== -1) at = existing + 1;
		}
		// ...or else just before the nearest later one, or else at the end.
		if (at === -1) {
			for (let i = index + 1; i < template.length && at === -1; i++) {
				const existing = order.findIndex(k => key(k) === key(template[i].name));
				if (existing !== -1) at = existing;
			}
		}
		if (at === -1) at = order.length;
		order.splice(at, 0, property.name);
		values.set(property.name, toValue(property));
	}
	for (const [k, v] of values) frontmatter[k] = v;
	reorder(frontmatter, order);
	return missing.length;
}

/** The note's keys in template order: template properties first, then the rest as they are. */
function sortedOrder(frontmatter: Record<string, unknown>, template: TemplateProperty[]): string[] {
	const keys = Object.keys(frontmatter);
	const first = template.map(p => findKey(frontmatter, p.name)).filter((k): k is string => k !== undefined);
	const firstSet = new Set(first);
	return [...first, ...keys.filter(k => !firstSet.has(k))];
}

/** Whether the note's properties are already in template order. */
export function isSorted(frontmatter: Record<string, unknown> | undefined, template: TemplateProperty[]): boolean {
	const fm = frontmatter ?? {};
	const keys = Object.keys(fm).filter(k => k !== 'position');
	const sorted = sortedOrder(Object.fromEntries(keys.map(k => [k, fm[k]])), template);
	return sorted.every((k, i) => k === keys[i]);
}

/** Put the note's properties in template order (mutates it). Returns whether anything moved. */
export function sortProperties(frontmatter: Record<string, unknown>, template: TemplateProperty[]): boolean {
	if (isSorted(frontmatter, template)) return false;
	reorder(frontmatter, sortedOrder(frontmatter, template));
	return true;
}

const splitOptions = (options: string) => [...new Set(options.split(',').map(o => o.trim()).filter(Boolean))];

/** The values offered for a property in every note, if any. */
export function choicesFor(choices: PropertyChoices[], property: string): string[] {
	const entry = choices.find(c => key(c.property) === key(property));
	return entry ? splitOptions(entry.options) : [];
}

/**
 * The values offered for a property in a note: from the note's template (its
 * matching rules), or else the ones for every note.
 */
export function optionsFor(template: TemplateProperty[], choices: PropertyChoices[], property: string): string[] {
	const own = template.find(p => key(p.name) === key(property))?.options;
	return own ? splitOptions(own) : choicesFor(choices, property);
}

/**
 * Move vault-wide values into the rules that list the property (each rule gets
 * a copy, unless it has its own already). Returns the vault-wide values left:
 * those for properties no rule lists.
 */
export function moveChoicesIntoRules(rules: TemplateRule[], choices: PropertyChoices[]): PropertyChoices[] {
	const listed = new Set<string>();
	for (const rule of rules) {
		for (const property of Array.isArray(rule.properties) ? rule.properties : []) {
			if (!property.name?.trim()) continue;
			listed.add(key(property.name));
			const options = choicesFor(choices, property.name).join(', ');
			if (options && !property.options?.trim()) property.options = options;
		}
	}
	return choices.filter(c => !listed.has(key(c.property)));
}

/** Property types (as Obsidian names them) whose value is a list. */
const LIST_TYPES = new Set(['multitext', 'tags', 'aliases']);

/** A list property's items. Obsidian also reads text as tags (split on commas and spaces) or aliases (commas). */
function listItems(current: unknown, type: string | undefined): string[] {
	if (Array.isArray(current)) return current.filter(i => i != null && i !== '').map(String);
	if (typeof current === 'number' || typeof current === 'boolean') return [String(current)];
	if (typeof current !== 'string' || !current.trim()) return [];
	if (type === 'tags') return current.split(/[\s,]+/).filter(Boolean);
	if (type === 'aliases') return current.split(',').map(s => s.trim()).filter(Boolean);
	return [current];
}

/** The values to pick from that a property has now. */
export function pickedValues(current: unknown, type: string | undefined): Set<string> {
	if (Array.isArray(current) || LIST_TYPES.has(type ?? '')) return new Set(listItems(current, type));
	return new Set(typeof current === 'string' ? [current] : []);
}

/**
 * The property's value after picking an option: added to or taken out of a
 * list, or in place of a single value. A blank property of a list type
 * becomes a list, so picking a value never changes a property's type.
 */
export function pickValue(current: unknown, option: string, type: string | undefined): string | string[] {
	if (!Array.isArray(current) && !LIST_TYPES.has(type ?? '')) return option;
	const items = listItems(current, type);
	return items.includes(option) ? items.filter(i => i !== option) : [...items, option];
}

/**
 * Turn a template's default value into a property value for the property's
 * type (as Obsidian has it registered): lists split on commas, numbers and
 * checkboxes are converted, and an empty value stays empty.
 */
export function templateValue(raw: string, type: string | undefined): unknown {
	const text = raw.trim();
	switch (type) {
		case 'multitext':
		case 'tags':
		case 'aliases': {
			const items = text.split(',').map(s => s.trim()).filter(Boolean);
			return items.length ? items : null;
		}
		case 'number': {
			if (!text) return null;
			const n = Number(text);
			return Number.isFinite(n) ? n : text;
		}
		case 'checkbox':
			return text === '' ? false : /^(true|yes|1)$/i.test(text);
		default:
			return text === '' ? null : text;
	}
}

/**
 * A rule's properties taken from a note's frontmatter: the note's property names, in the note's order.
 * Properties the rule already lists keep their starting value, values to pick from and hiding; values in the
 * note aren't copied (it may be a real note, whose values belong to it). Properties only in the rule are kept
 * after the note's, so nothing set up is lost; `kept` names them.
 */
export function propertiesFromNote(
	existing: TemplateProperty[], frontmatter: Record<string, unknown> | null | undefined,
): { properties: TemplateProperty[]; kept: string[] } {
	const byKey = new Map<string, TemplateProperty>();
	for (const property of existing) {
		if (property.name.trim() && !byKey.has(key(property.name))) byKey.set(key(property.name), property);
	}
	const properties: TemplateProperty[] = [];
	const used = new Set<string>();
	for (const name of Object.keys(frontmatter ?? {})) {
		// Obsidian's metadata cache adds the frontmatter's place in the file as `position`.
		if (name === 'position' || !name.trim() || used.has(key(name))) continue;
		used.add(key(name));
		const current = byKey.get(key(name));
		properties.push(current ? { ...current, name } : { name, value: '' });
	}
	const kept: string[] = [];
	for (const property of existing) {
		if (!property.name.trim() || used.has(key(property.name))) continue;
		used.add(key(property.name));
		properties.push(property);
		kept.push(property.name);
	}
	return { properties, kept };
}

/**
 * Add the template's missing properties and put the note's properties in its order (mutates it).
 * Existing values are never changed. Returns how many were added and whether anything moved.
 */
export function applyTemplate(
	frontmatter: Record<string, unknown>,
	template: TemplateProperty[],
	toValue: (property: TemplateProperty) => unknown,
): { added: number; moved: boolean } {
	const added = insertMissing(frontmatter, template, toValue);
	const moved = sortProperties(frontmatter, template);
	return { added, moved };
}

/** Whether applying the template would change the note at all (so unchanged notes aren't rewritten). */
export function templateApplies(frontmatter: Record<string, unknown> | undefined, template: TemplateProperty[]): boolean {
	return missingProperties(frontmatter, template).length > 0 || !isSorted(frontmatter, template);
}

/** A rule as a short label for picking it: "Tag: book (8 properties)". */
export function ruleLabel(rule: TemplateRule, typeLabel: string, index: number): string {
	const count = rule.properties.filter(p => p.name.trim()).length;
	const match = rule.match.trim();
	return `${match ? `${typeLabel}: ${match}` : `Rule ${index + 1}`} (${count} propert${count === 1 ? 'y' : 'ies'})`;
}

import { describe, expect, it } from 'vitest';
import {
	choicesFor, hiddenNames, insertMissing, moveChoicesIntoRules, optionsFor, isSorted, pickedValues, pickValue, propertiesFromNote, applyTemplate, templateApplies, templateOfRule, ruleLabel, missingProperties, sortProperties, templateFor, templateValue,
	type TemplateRule,
} from '../src/features/propertyTemplates/templateLogic';
import { mergeSettings } from '../src/settings';

const book = { basename: 'Dune', path: 'Books/Dune.md', tags: ['scifi'] };
const rules: TemplateRule[] = [
	{ type: 'folder', match: 'Books', properties: [{ name: 'author', value: '' }, { name: 'status', value: 'to read' }, { name: 'rating', value: '' }] },
	{ type: 'tag', match: 'scifi', properties: [{ name: 'Status', value: 'x' }, { name: 'subgenre', value: 'space' }] },
	{ type: 'folder', match: 'Projects', properties: [{ name: 'due', value: '' }] },
];
const names = (fm: Record<string, unknown>) => Object.keys(fm);

describe('property templates: rules', () => {
	it('combines matching rules, first rule first, without duplicates', () => {
		expect(templateFor(rules, book)).toEqual([
			{ name: 'author', value: '' }, { name: 'status', value: 'to read' }, { name: 'rating', value: '' }, { name: 'subgenre', value: 'space' },
		]);
		expect(templateFor(rules, { basename: 'x', path: 'Other/x.md', tags: [] })).toEqual([]);
	});

	it('hides a property when any matching rule hides it', () => {
		const hiding: TemplateRule[] = [
			{ type: 'folder', match: 'Books', properties: [{ name: 'status', value: '' }, { name: 'cover', value: '', hidden: true }] },
			{ type: 'tag', match: 'scifi', properties: [{ name: 'Status', value: '', hidden: true }] },
			{ type: 'tag', match: 'other', properties: [{ name: 'author', value: '', hidden: true }] },
		];
		expect(templateFor(hiding, book)).toEqual([
			{ name: 'status', value: '', hidden: true }, { name: 'cover', value: '', hidden: true },
		]);
		expect([...hiddenNames(templateFor(hiding, book))]).toEqual(['status', 'cover']);
		// The rule objects themselves are left alone.
		expect(hiding[0].properties[0].hidden).toBeUndefined();
	});
});

describe('property templates: inserting', () => {
	const template = templateFor(rules, book);
	const value = (p: { value: string }) => p.value || null;

	it('adds missing properties in template order, never touching existing ones', () => {
		const fm: Record<string, unknown> = { title: 'Dune', Status: '', rating: 5 };
		expect(missingProperties(fm, template).map(p => p.name)).toEqual(['author', 'subgenre']);
		expect(insertMissing(fm, template, value)).toBe(2);
		// author goes before Status (the next template property the note has); subgenre after rating.
		expect(names(fm)).toEqual(['title', 'author', 'Status', 'rating', 'subgenre']);
		expect(fm).toMatchObject({ title: 'Dune', author: null, Status: '', rating: 5, subgenre: 'space' });
		expect(insertMissing(fm, template, value)).toBe(0);
	});

	it('fills an empty note in template order', () => {
		const fm: Record<string, unknown> = {};
		insertMissing(fm, template, value);
		expect(names(fm)).toEqual(['author', 'status', 'rating', 'subgenre']);
		expect(fm.status).toBe('to read');
	});
});

describe('property templates: sorting', () => {
	const template = templateFor(rules, book);

	it('puts template properties first and keeps the rest in their order', () => {
		const fm: Record<string, unknown> = { title: 'Dune', rating: 5, tags: ['a'], author: 'Herbert', cover: 'x.png' };
		expect(isSorted(fm, template)).toBe(false);
		expect(sortProperties(fm, template)).toBe(true);
		expect(names(fm)).toEqual(['author', 'rating', 'title', 'tags', 'cover']);
		expect(fm.author).toBe('Herbert');
		expect(isSorted(fm, template)).toBe(true);
		expect(sortProperties(fm, template)).toBe(false);
	});

	it('ignores Obsidian\'s position entry', () => {
		expect(isSorted({ author: 'a', status: 'b', position: {} }, template)).toBe(true);
	});
});

describe('property templates: values', () => {
	it('lists the choices for a property, regardless of case', () => {
		const choices = [{ property: 'Status', options: 'to read, reading, done, , reading' }];
		expect(choicesFor(choices, 'status')).toEqual(['to read', 'reading', 'done']);
		expect(choicesFor(choices, 'other')).toEqual([]);
	});

	it('converts default values for the property type', () => {
		expect(templateValue('', 'text')).toBeNull();
		expect(templateValue('to read', 'text')).toBe('to read');
		expect(templateValue('a, b', 'text')).toBe('a, b');
		expect(templateValue('a, b', 'multitext')).toEqual(['a', 'b']);
		expect(templateValue('', 'tags')).toBeNull();
		expect(templateValue('4', 'number')).toBe(4);
		expect(templateValue('yes', 'checkbox')).toBe(true);
		expect(templateValue('', 'checkbox')).toBe(false);
	});
});

describe('property templates: values per rule', () => {
	const perRule: TemplateRule[] = [
		{ type: 'folder', match: 'Books', properties: [{ name: 'genre', value: '', options: 'scifi, fantasy' }, { name: 'status', value: '' }] },
		{ type: 'folder', match: 'Films', properties: [{ name: 'Genre', value: '', options: 'drama, comedy' }] },
		{ type: 'tag', match: 'scifi', properties: [{ name: 'genre', value: '', options: 'space opera' }, { name: 'status', value: '', options: 'to read, done' }] },
	];
	const everyNote = [{ property: 'genre', options: 'other' }, { property: 'mood', options: 'happy, sad' }];
	const film = { basename: 'Heat', path: 'Films/Heat.md', tags: [] };

	it('offers the values of the note\'s first matching rule that has some', () => {
		const t = templateFor(perRule, book);
		expect(optionsFor(t, everyNote, 'Genre')).toEqual(['scifi', 'fantasy']);
		expect(optionsFor(t, everyNote, 'status')).toEqual(['to read', 'done']);
		expect(optionsFor(templateFor(perRule, film), everyNote, 'genre')).toEqual(['drama', 'comedy']);
	});

	it('falls back to the values for every note', () => {
		expect(optionsFor(templateFor(perRule, book), everyNote, 'mood')).toEqual(['happy', 'sad']);
		expect(optionsFor([], everyNote, 'genre')).toEqual(['other']);
		expect(optionsFor([], everyNote, 'nothing')).toEqual([]);
	});

	it('moves older vault-wide values into the rules that list the property', () => {
		const rules: TemplateRule[] = [
			{ type: 'folder', match: 'Books', properties: [{ name: 'Rating', value: '' }, { name: 'genre', value: '', options: 'own' }] },
			{ type: 'tag', match: 'x', properties: [{ name: 'rating', value: '' }] },
		];
		const left = moveChoicesIntoRules(rules, [{ property: 'rating', options: '⭐, ⭐⭐' }, { property: 'genre', options: 'a' }, { property: 'mood', options: 'ok' }]);
		expect(rules[0].properties.map(p => p.options)).toEqual(['⭐, ⭐⭐', 'own']);
		expect(rules[1].properties[0].options).toBe('⭐, ⭐⭐');
		expect(left).toEqual([{ property: 'mood', options: 'ok' }]);
	});

	it('moves them once, when loading older settings', () => {
		const old = { propertyTemplates: { rules: [{ type: 'folder', match: 'B', properties: [{ name: 'status', value: '' }] }], choices: [{ property: 'status', options: 'a, b' }], showButtons: true } };
		const s = mergeSettings(old);
		expect(s.propertyTemplates.rules[0].properties[0].options).toBe('a, b');
		expect(s.propertyTemplates.choices).toEqual([]);
		expect(s.propertyTemplates.optionsInRules).toBe(true);
		// Newer settings are left as they are.
		const kept = mergeSettings({ propertyTemplates: { ...old.propertyTemplates, optionsInRules: true } });
		expect(kept.propertyTemplates.choices).toEqual([{ property: 'status', options: 'a, b' }]);
	});
});

describe('fill a rule from a note', () => {
	it('takes the note\'s property names in its order, without its values', () => {
		const { properties, kept } = propertiesFromNote([], { title: 'Dune', author: ['Herbert'], tags: ['book'], position: {} });
		expect(properties).toEqual([
			{ name: 'title', value: '' }, { name: 'author', value: '' }, { name: 'tags', value: '' },
		]);
		expect(kept).toEqual([]);
	});

	it('keeps what the rule already has for a property, and the ones not in the note after them', () => {
		const existing = [
			{ name: 'Status', value: 'to read', options: 'to read, reading, done' },
			{ name: 'rating', value: '', hidden: true },
			{ name: '', value: '' },
		];
		const { properties, kept } = propertiesFromNote(existing, { author: 'x', status: 'done' });
		expect(properties).toEqual([
			{ name: 'author', value: '' },
			{ name: 'status', value: 'to read', options: 'to read, reading, done' },
			{ name: 'rating', value: '', hidden: true },
		]);
		expect(kept).toEqual(['rating']);
	});

	it('a note without properties gives the rule\'s own list back', () => {
		const existing = [{ name: 'a', value: '1' }];
		expect(propertiesFromNote(existing, undefined)).toEqual({ properties: existing, kept: ['a'] });
	});
});

describe('apply one template to a folder', () => {
	const rule: TemplateRule = {
		type: 'tag', match: 'book',
		properties: [{ name: 'title', value: '' }, { name: 'author', value: '' }, { name: 'status', value: 'to read' }, { name: ' ', value: '' }],
	};
	const toValue = (p: { value: string }) => p.value || null;

	it('uses the rule\'s properties whether or not it matches the note', () => {
		expect(templateOfRule(rule).map(p => p.name)).toEqual(['title', 'author', 'status']);
	});

	it('adds the missing ones and sorts, keeping values and extra properties', () => {
		const fm: Record<string, unknown> = { rating: 4, author: 'Herbert', title: 'Dune' };
		const result = applyTemplate(fm, templateOfRule(rule), toValue);
		expect(result).toEqual({ added: 1, moved: true });
		expect(Object.keys(fm)).toEqual(['title', 'author', 'status', 'rating']);
		expect(fm).toEqual({ title: 'Dune', author: 'Herbert', status: 'to read', rating: 4 });
	});

	it('knows when a note needs nothing, so it isn\'t rewritten', () => {
		const template = templateOfRule(rule);
		expect(templateApplies({ title: 'a', author: 'b', status: 'c', other: 1 }, template)).toBe(false);
		expect(templateApplies({ author: 'b', title: 'a', status: 'c' }, template)).toBe(true);
		expect(templateApplies(undefined, template)).toBe(true);
	});

	it('labels rules for the picker', () => {
		expect(ruleLabel(rule, 'Tag', 0)).toBe('Tag: book (3 properties)');
		expect(ruleLabel({ type: 'folder', match: '', properties: [{ name: 'a', value: '' }] }, 'Folder', 2)).toBe('Rule 3 (1 property)');
	});
});

describe('property templates: picking a value', () => {
	it('makes a blank list property a list', () => {
		for (const type of ['multitext', 'tags', 'aliases']) {
			for (const blank of [undefined, null, '', []]) expect(pickValue(blank, 'idea', type)).toEqual(['idea']);
		}
	});

	it('adds to and takes out of a list, whatever its type', () => {
		expect(pickValue(['a'], 'b', 'tags')).toEqual(['a', 'b']);
		expect(pickValue(['a', 'b'], 'b', undefined)).toEqual(['a']);
		expect(pickValue(['a'], 'b', 'text')).toEqual(['a', 'b']);
	});

	it('keeps tags and aliases stored as text', () => {
		expect(pickValue('a, b c', 'd', 'tags')).toEqual(['a', 'b', 'c', 'd']);
		expect(pickValue('One name, Two', 'Three', 'aliases')).toEqual(['One name', 'Two', 'Three']);
		expect(pickValue('10,000 Maniacs', 'X', 'multitext')).toEqual(['10,000 Maniacs', 'X']);
		expect(pickedValues('a, b', 'tags')).toEqual(new Set(['a', 'b']));
	});

	it('replaces a single value', () => {
		expect(pickValue('pending', 'started', 'text')).toBe('started');
		expect(pickValue(null, 'started', undefined)).toBe('started');
		expect(pickedValues('pending', 'text')).toEqual(new Set(['pending']));
	});
});

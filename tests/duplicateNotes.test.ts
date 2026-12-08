import { describe, expect, it } from 'vitest';
import { boundedDistance, findDuplicateGroups, stemOf, type NoteName } from '../src/features/duplicateNotes/duplicateLogic';

const note = (path: string): NoteName => ({ path, name: path.split('/').pop()!.replace(/\.md$/, '') });
const groups = (paths: string[]) => findDuplicateGroups(paths.map(note)).map(g => `${g.reason}: ${g.notes.map(n => n.path).join(', ')}`);

describe('duplicate notes: names', () => {
	it('takes copy numbers, case, accents and punctuation away', () => {
		for (const name of ['Note To Self 1', 'Note to Self 2', 'note to self (3)', 'Note to self-4', 'Note to Self copy', 'Note to Self copy 2', 'Note to Self_5', 'Note to Sélf', 'Note-to-Self']) {
			expect(stemOf(name)).toBe('note to self');
		}
		expect(stemOf('2026-12-08')).toBeNull();
		expect(stemOf('Q 3')).toBe('q');
		expect(stemOf('Chapter 10')).toBe('chapter');
	});

	it('measures edit distance, stopping early', () => {
		expect(boundedDistance('meeting notes', 'meeting ntoes', 2)).toBe(2);
		expect(boundedDistance('kitten', 'sitting', 1)).toBe(2);
		expect(boundedDistance('a', 'abcdef', 2)).toBe(3);
	});
});

describe('duplicate notes: groups', () => {
	it('finds numbered copies in any folder (the example)', () => {
		expect(groups(['Notes/Note To Self 1.md', 'Inbox/Note to Self 2.md', 'Other.md'])).toEqual([
			'numbered: Notes/Note To Self 1.md, Inbox/Note to Self 2.md',
		]);
	});

	it('finds the same name in different folders', () => {
		expect(groups(['A/Recipes.md', 'B/Recipes.md'])).toEqual(['same-name: A/Recipes.md, B/Recipes.md']);
	});

	it('finds nearly the same names, joining them with numbered copies', () => {
		expect(groups(['Meeting notes.md', 'Meeting ntoes.md', 'Meeting notes 2.md', 'Meetings.md'])).toEqual([
			'similar: Meeting notes.md, Meeting notes 2.md, Meeting ntoes.md',
		]);
	});

	it('leaves alone short names, daily notes, series and unrelated names', () => {
		expect(groups([
			'Cats.md', 'Bats.md', // short: a one-letter difference is a different word
			'2026-12-08.md', '2026-12-09.md', // daily notes
			'Week 12 review.md', 'Week 13 review.md', // a series
			'Shopping list.md', 'Reading list.md',
		])).toEqual([]);
	});

	it('gives each group a stable key and puts the biggest first', () => {
		const result = findDuplicateGroups(['x/Plan.md', 'y/Plan.md', 'Idea 1.md', 'Idea 2.md', 'Idea 3.md'].map(note));
		expect(result.map(g => g.label)).toEqual(['Idea 1', 'Plan']);
		expect(result[1].key).toBe('x/Plan.md|y/Plan.md');
	});

	it('stays quick on a large vault', () => {
		const paths = Array.from({ length: 5000 }, (_, i) => `Folder ${i % 50}/Some note about topic number ${i * 7919 % 100003}.md`);
		const start = Date.now();
		findDuplicateGroups(paths.map(note));
		expect(Date.now() - start).toBeLessThan(3000);
	});
});

describe('duplicate notes: ignored groups', () => {
	it('keep their keys (with / and |) through saving, loading and merging', async () => {
		const { DEFAULT_SETTINGS, mergeSettings } = await import('../src/settings');
		const { applyLog, diffSettings } = await import('../src/shared/editLog');
		const before = mergeSettings(structuredClone(DEFAULT_SETTINGS));
		const after = structuredClone(before);
		after.duplicateNotes.ignored = ['Inbox/Note to Self 2.md|Notes/Note To Self 1.md'];
		const log = diffSettings(before as never, after as never, 100);
		// Another device's older copy without it: the edit log puts it back.
		const loaded = mergeSettings(JSON.parse(JSON.stringify(before)));
		applyLog(loaded as never, log);
		expect(loaded.duplicateNotes.ignored).toEqual(['Inbox/Note to Self 2.md|Notes/Note To Self 1.md']);
	});
});

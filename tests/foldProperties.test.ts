import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => ({}));
const { foldPropertiesInReading } = await import('../src/shared/foldProperties');

/** A reading view with a properties block whose heading folds it when clicked. */
function view(options: { folded?: boolean; mode?: string } = {}) {
	const classes = new Set<string>(options.folded ? ['is-collapsed'] : []);
	let clicks = 0;
	const heading = {
		tagName: 'DIV', classList: [], children: [],
		hasClass: (c: string) => classes.has(c),
		click: () => { clicks++; if (classes.has('is-collapsed')) classes.delete('is-collapsed'); else classes.add('is-collapsed'); },
	};
	const container = {
		hasClass: () => false,
		querySelector: (s: string) => s === '.metadata-properties-heading' ? heading : null,
	};
	const v = {
		leaf: { getViewState: () => ({ state: { file: 'Books/Dune.md' } }) },
		getState: () => ({ mode: options.mode ?? 'preview' }),
		containerEl: { querySelector: () => container },
	};
	return { v, clicks: () => clicks, folded: () => classes.has('is-collapsed') };
}

describe('fold properties in reading view', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		(globalThis as { window?: unknown }).window = globalThis;
	});
	afterEach(() => vi.useRealTimers());

	it('clicks the heading once the reading view has rendered', () => {
		const t = view();
		foldPropertiesInReading(t.v as never);
		expect(t.clicks()).toBe(0);
		vi.advanceTimersByTime(200);
		expect(t.folded()).toBe(true);
	});

	it('two callers at once (Escape and "fold in reading view") fold it once, not fold and unfold', () => {
		const t = view();
		foldPropertiesInReading(t.v as never);
		foldPropertiesInReading(t.v as never);
		vi.advanceTimersByTime(200);
		expect(t.clicks()).toBe(1);
		expect(t.folded()).toBe(true);
	});

	it('leaves it alone when already folded, or when no longer in reading view', () => {
		const folded = view({ folded: true });
		const results: string[] = [];
		foldPropertiesInReading(folded.v as never, r => results.push(r));
		vi.advanceTimersByTime(200);
		expect(folded.clicks()).toBe(0);
		expect(results).toEqual(['already folded']);

		const editing = view({ mode: 'source' });
		foldPropertiesInReading(editing.v as never);
		vi.advanceTimersByTime(2000);
		expect(editing.clicks()).toBe(0);
	});
});

import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => {
	class Component {
		registerEvent(): void {}
		register(): void {}
		registerDomEvent(el: { listen(type: string, fn: (e: unknown) => void): void }, type: string, fn: (e: unknown) => void): void {
			el.listen(type, fn);
		}
	}
	class MarkdownView {}
	return { Component, MarkdownView };
});
const { MarkdownView } = await import('obsidian') as unknown as { MarkdownView: new () => object };
const { ClickEditFeature } = await import('../src/features/clickEdit/clickEdit');
const { DEFAULT_SETTINGS } = await import('../src/settings');

// No browser here: just enough of an element for the click checks.
class FakeElement {
	constructor(private inside: string[]) {}
	closest(selector: string) { return selector.split(',').some(s => this.inside.includes(s.trim())) ? {} : null; }
	getAttribute() { return null; }
}
Object.assign(globalThis, { Element: FakeElement, HTMLElement: class {} });
/** An element that knows which selectors it is inside of. */
const element = (inside: string[] = []) => new FakeElement(inside);

function setup(options: { vim?: boolean; popup?: boolean } = {}) {
	const listeners: Record<string, (e: unknown) => void> = {};
	let state = { mode: 'preview', source: false };
	const states: string[] = [];
	const container = {
		listen: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
		ownerDocument: { querySelector: () => options.popup ? { isConnected: true, offsetParent: {} } : null, body: null },
	};
	const view = Object.assign(Object.create(MarkdownView.prototype), { containerEl: container });
	const leaf = {
		view,
		getViewState: () => ({ type: 'markdown', state: { ...state } }),
		setViewState: async (s: { state: typeof state }) => { state = s.state; states.push(s.state.mode + (s.state.source ? '/source' : '')); },
	};
	view.leaf = leaf;
	const settings = structuredClone(DEFAULT_SETTINGS);
	const app = {
		vault: { getConfig: (k: string) => k === 'vimMode' ? options.vim === true : null },
		workspace: { iterateAllLeaves: (fn: (l: unknown) => void) => fn(leaf), on: () => ({}), onLayoutReady: () => {} },
	};
	const feature = new ClickEditFeature({ app, settings } as never);
	(feature as unknown as { attachToLeaves(): void }).attachToLeaves();
	// Folding the properties waits for the reading view with a timer; there's nothing to fold here.
	const foldTimer = vi.fn(() => 0);
	globalThis.window = { requestAnimationFrame: () => 0, setTimeout: foldTimer } as never;
	const click = (detail: number, target = element()) => listeners.click({ detail, target });
	// Obsidian marks every Escape in the editor as handled (defaultPrevented), as here.
	const key = (key: string) => listeners.keydown({ key, defaultPrevented: true, isComposing: false });
	return { click, key, states, settings, foldTimer, setMode: (mode: string) => { state = { mode, source: false }; } };
}
const tick = () => new Promise(r => setTimeout(r, 0));

describe('click to edit', () => {
	it('a double-click in reading view starts editing in live preview', async () => {
		const t = setup();
		t.click(1); t.click(2);
		await tick();
		expect(t.states).toEqual(['source']);
	});

	it('triple-click goes to source mode when turned on', async () => {
		const t = setup();
		t.settings.clickEdit.tripleClickToSource = true;
		t.click(1); t.click(2); t.click(3);
		await tick();
		expect(t.states).toEqual(['source', 'source/source']);
	});

	it('leaves links, checkboxes and code alone', async () => {
		const t = setup();
		for (const inside of [['a'], ['input[type="checkbox"]'], ['pre']]) {
			t.click(1, element(inside)); t.click(2, element(inside));
		}
		await tick();
		expect(t.states).toEqual([]);
	});

	it('a double-click that started in editing does nothing', async () => {
		const t = setup();
		t.setMode('source');
		t.click(1); t.setMode('preview'); t.click(2);
		await tick();
		expect(t.states).toEqual([]);
	});

	it('Escape goes back to reading view even though Obsidian marked it as handled; not while a popup is open or with Vim keys', async () => {
		for (const [options, expected] of [[{}, ['preview']], [{ popup: true }, []], [{ vim: true }, []]] as const) {
			const t = setup(options);
			t.setMode('source');
			t.key('Escape');
			await tick();
			expect(t.states).toEqual(expected);
			// Back in reading view, it goes on to fold the properties.
			expect(t.foldTimer).toHaveBeenCalledTimes(expected.length);
		}
	});
});

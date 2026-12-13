import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => {
	class Component { register(): void {} registerEvent(): void {} registerDomEvent(): void {} }
	class Base {}
	return {
		Component, ItemView: Base, Modal: Base, SuggestModal: Base, Notice: Base, SearchComponent: Base, ToggleComponent: Base, Setting: Base,
		Keymap: { isModEvent: () => false }, Platform: { isDesktopApp: false },
		debounce: (f: unknown) => f, setIcon: () => {}, prepareFuzzySearch: () => () => null, parseFrontMatterAliases: () => [], getLinkpath: (s: string) => s,
	};
});
const { BrokenLinksFeature } = await import('../src/features/brokenLinks/brokenLinks');
const { DEFAULT_SETTINGS } = await import('../src/settings');

function setup(background: boolean, files: string[]) {
	const events: string[] = [];
	let settle: (() => void) | null = null;
	const settings = structuredClone(DEFAULT_SETTINGS);
	settings.brokenLinks.ignoredSuggestions = ['atraxia\nAtaxia.md', 'zed\nOther.md'];
	const app = {
		loadLocalStorage: (k: string) => k === 'better-tabs-and-notes:background-tasks' ? background : null,
		vault: { getAbstractFileByPath: (p: string) => files.includes(p) ? {} : null },
	};
	const plugin = {
		app, settings,
		saveSettings: async () => { events.push('save'); },
		syncWatcher: { waitUntilSettled: () => { events.push('wait'); return new Promise<void>(r => { settle = r; }); } },
	};
	const feature = new BrokenLinksFeature(plugin as never);
	return { feature, settings, events, settle: async () => { settle?.(); await new Promise(r => setTimeout(r, 0)); } };
}

describe('broken links: ignored suggestions follow renamed notes', () => {
	it('only on the background device, after Sync settles', async () => {
		const phone = setup(false, ['Old/Ataxia.md']);
		await phone.feature.onRename('Ataxia.md', 'Old/Ataxia.md');
		expect(phone.events).toEqual([]);

		const desktop = setup(true, ['Old/Ataxia.md']);
		const done = desktop.feature.onRename('Ataxia.md', 'Old/Ataxia.md');
		await new Promise(r => setTimeout(r, 0));
		expect(desktop.events).toEqual(['wait']);
		await desktop.settle();
		await done;
		expect(desktop.settings.brokenLinks.ignoredSuggestions).toEqual(['atraxia\nOld/Ataxia.md', 'zed\nOther.md']);
		expect(desktop.events).toEqual(['wait', 'save']);
	});

	it('writes nothing if the note was renamed back while waiting, or nothing mentions it', async () => {
		const t = setup(true, ['Ataxia.md']);
		const done = t.feature.onRename('Ataxia.md', 'Old/Ataxia.md');
		await t.settle();
		await done;
		expect(t.events).toEqual(['wait']);
		const u = setup(true, []);
		await u.feature.onRename('Unrelated.md', 'Else.md');
		expect(u.events).toEqual([]);
	});
});

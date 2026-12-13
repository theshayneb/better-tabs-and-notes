import { describe, expect, it, vi } from 'vitest';

const notices: string[] = vi.hoisted(() => []);
vi.mock('obsidian', () => {
	class Component { register(): void {} registerEvent(): void {} registerDomEvent(): void {} }
	class Base {}
	return {
		Component, ItemView: Base, Modal: Base, normalizePath: (p: string) => p, SuggestModal: Base,
		Notice: class { constructor(m: string) { notices.push(m); } }, SearchComponent: Base, ToggleComponent: Base, Setting: Base,
		Keymap: { isModEvent: () => false }, Platform: { isDesktopApp: false },
		debounce: (f: unknown) => f, setIcon: () => {}, prepareFuzzySearch: () => () => null, parseFrontMatterAliases: () => [], getLinkpath: (s: string) => s,
	};
});
const { BrokenLinksFeature } = await import('../src/features/brokenLinks/brokenLinks');
const { BrokenLinksView } = await import('../src/features/brokenLinks/views/brokenLinksView');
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

describe('broken links: Create', () => {
	function view(existing: string[], newNotesFolder: string, refuse = false) {
		notices.length = 0;
		const files = new Map(existing.map(p => [p, { path: p }]));
		const made: string[] = [];
		const opened: string[] = [];
		const app = {
			vault: {
				getFileByPath: (p: string) => files.get(p) ?? null,
				getAbstractFileByPath: (p: string) => files.get(p) ?? null,
				createFolder: async (p: string) => { made.push(`folder ${p}`); files.set(p, { path: p }); },
				create: async (p: string, text: string) => {
					if (refuse) throw new Error('File name cannot contain any of the following characters');
					made.push(`note ${p} (${text.length} chars)`);
					const file = { path: p };
					files.set(p, file);
					return file;
				},
			},
			fileManager: { getNewFileParent: () => ({ path: newNotesFolder }) },
			workspace: { getLeaf: () => ({ openFile: async (f: { path: string }) => { opened.push(f.path); } }) },
		};
		const v = Object.assign(Object.create(BrokenLinksView.prototype), { app }) as { createNote(t: unknown): Promise<void> };
		const target = (name: string) => ({ key: name.toLowerCase(), name, occurrences: [], sourcePaths: ['Some note.md'] });
		return { create: (name: string) => v.createNote(target(name)), made, opened };
	}

	it('creates the missing note, empty, in the folder for new notes, and opens it', async () => {
		const t = view([], 'Inbox');
		await t.create('Texas');
		expect(t.made).toEqual(['folder Inbox', 'note Inbox/Texas.md (0 chars)']);
		expect(t.opened).toEqual(['Inbox/Texas.md']);
		expect(notices).toEqual(['Created Inbox/Texas.md.']);
	});

	it('uses the link\'s own folder, and only opens a note that already exists', async () => {
		const t = view(['Projects', 'Projects/Texas.md'], 'Inbox');
		await t.create('Projects/Texas');
		expect(t.made).toEqual([]);
		expect(t.opened).toEqual(['Projects/Texas.md']);
	});

	it('says so when Obsidian refuses the name', async () => {
		const t = view([], '/', true);
		await t.create('What?');
		expect(t.opened).toEqual([]);
		expect(notices[0]).toContain('Couldn\'t create What?.md');
	});
});

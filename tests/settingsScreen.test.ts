// @vitest-environment jsdom
import './dom';
import { describe, expect, it } from 'vitest';
import { visibleText } from './dom';

const { controls } = await import('./obsidianSettings');
const { BetterTabsSettingTab, FEATURE_GROUPS } = await import('../src/settingsTab');
const { DEFAULT_SETTINGS, FEATURE_IDS } = await import('../src/settings');
type Settings = typeof DEFAULT_SETTINGS;

(globalThis as Record<string, unknown>).createFragment = () => document.createDocumentFragment();
window.requestAnimationFrame = () => 0;

function setup(change: (s: Settings) => void = () => {}, plugins: string[] = []) {
	const settings = structuredClone(DEFAULT_SETTINGS);
	for (const id of FEATURE_IDS) settings.features[id] = true;
	change(settings);
	const local = new Map<string, unknown>();
	const app = {
		loadLocalStorage: (k: string) => local.get(k) ?? null,
		// Like Obsidian's: a falsy value clears the entry.
		saveLocalStorage: (k: string, v: unknown) => { if (v) local.set(k, v); else local.delete(k); },
		plugins: { enabledPlugins: new Set<string>(), getPlugin: (id: string) => plugins.includes(id) ? {} : null },
		vault: { getConfig: () => true, getMarkdownFiles: () => [] },
		metadataCache: {},
	};
	const device: { disabled: Set<string>; startup: Record<string, unknown>; tabs: Record<string, unknown> } = { disabled: new Set(), startup: {}, tabs: {} };
	const saved: (string | undefined)[] = [];
	const plugin = {
		app, settings, settingsOpen: false,
		isDisabledOnDevice: (id: string) => device.disabled.has(id),
		setDisabledOnDevice: (id: string, v: boolean) => { if (v) device.disabled.add(id); else device.disabled.delete(id); },
		isFeatureActive: (id: keyof Settings['features']) => settings.features[id] && !device.disabled.has(id),
		getDeviceStartup: () => device.startup,
		setDeviceStartup: (v: Record<string, unknown>) => { device.startup = v; },
		getDeviceTabSettings: () => device.tabs,
		setDeviceTabSettings: (v: Record<string, unknown>) => { device.tabs = v; },
		saveSettings: (id?: string) => { saved.push(id); return Promise.resolve(); },
		syncFeatures: () => {},
		features: {
			tabs: { updateSettings: (c: object) => { Object.assign(settings.tabs, c); return Promise.resolve(); } },
			hideCommands: { allCommands: () => [{ id: 'a:b', name: 'A: B' }], scope: 'palette', problem: '', isHidden: () => false },
			emptyTrash: { describe: () => Promise.resolve('nothing') },
			floatingNote: { available: true, currentShortcut: () => 'Alt+P', settingsSnapshot: () => ({}) },
			pinnedNotes: { resolveNote: () => null },
			pinnedIcons: { fileInfo: () => ({}) },
			duplicateNotes: {},
		},
	};
	const tab = new BetterTabsSettingTab(app as never, plugin as never);
	document.body.replaceChildren(tab.containerEl);
	tab.display();
	return { tab, el: tab.containerEl, settings, device, saved, local };
}

const nameOf = (row: Element) => row.querySelector('.setting-item-name')?.textContent ?? '';
const headingsOf = (el: Element) => [...el.querySelectorAll<HTMLElement>('.setting-item-heading')];
const heading = (el: Element, name: string) => headingsOf(el).find(h => nameOf(h) === name)!;
const bodyOf = (h: Element) => h.nextElementSibling as HTMLElement;
const button = (h: Element) => h.querySelector<HTMLElement>('.setting-item-info')!;
const expanded = (h: Element) => button(h).getAttribute('aria-expanded') === 'true';
const names = (el: Element) => [...el.querySelectorAll('.setting-item:not(.setting-item-heading)')].map(nameOf).filter(Boolean);
const row = (el: Element, name: string) => [...el.querySelectorAll('.setting-item')].find(r => nameOf(r) === name)!;
const control = (el: Element, name: string) => controls.get(row(el, name))![0];

/** Everything on, and every choice made that shows more settings. */
const everything = (s: Settings) => {
	s.homeTab.openOnStart = true;
	s.homeTab.showRecentFiles = true;
	s.homeTab.font = 'custom';
	s.homeTab.logoType = 'icon';
	s.tabs.closeLateDuplicates = true;
	s.editMode.buttonPlace = 'extra';
	s.editMode.includeReadingMode = true;
	s.taskSweeper.scope = 'selective';
	s.frontmatterCleaner.recordLocation = 'heading';
	s.pinnedIcons.shrinkPinnedTabs = true;
	s.pinnedIcons.showDefaultIcon = true;
	s.pinnedIcons.readFrontmatter = true;
	s.pinnedNotes.showMenuButton = true;
};

describe('settings screen', () => {
	it('has every feature in one group', () => {
		expect(FEATURE_GROUPS.flatMap(g => g.ids).sort()).toEqual([...FEATURE_IDS].sort());
	});

	it('has every setting, each under its heading', () => {
		const { el, tab, device } = setup(everything, ['omnisearch', 'surfing']);
		device.startup = { page: 'note' };
		tab.display();
		const under = (name: string) => names(bodyOf(heading(el, name)));
		/** A feature's own rows, then those under its "More". */
		const feature = (name: string) => {
			const body = bodyOf(heading(el, name));
			const moreHeading = headingsOf(body).find(h => nameOf(h) === 'More');
			const more = moreHeading ? names(bodyOf(moreHeading)) : [];
			return [names(body).slice(0, names(body).length - more.length), more];
		};
		expect(under('This device')).toEqual([
			'Run background tasks on this device', 'Start page on this device', 'Note to open', 'Close other tabs',
			'Switch to new tabs', 'New tab position', 'New tab position when split',
			'Tab behaviour', 'Home tab', 'Pinned tab icons', 'Pinned daily note', 'Pinned notes', 'Floating note', 'Click to edit',
			'Edit mode switch', 'Scroll buttons', 'Link icons', 'Property templates', 'Nested properties', 'Links in properties',
			'Frontmatter cleaner', 'Bulk properties', 'Task sweeper', 'Broken links', 'Duplicate notes', 'Tag renaming', 'Empty trash', 'Hide commands',
		]);
		expect(under('When Obsidian opens')).toEqual(['Start page', 'Close other tabs on start']);
		expect(feature('Tab behaviour')).toEqual([
			['Always open in new tab', 'Preview tabs', 'Prevent duplicate tabs', 'Prevent duplicates in other splits too', 'New tab position', 'Ctrl/cmd/middle click opens links...'],
			['New tab position when split', 'Close duplicates that slip through', 'Delay before closing'],
		]);
		expect(feature('Home tab')).toEqual([
			['Replace new tabs with the home tab', 'Use Omnisearch', 'Only search notes', 'Show notes that don\'t exist yet', 'Number of results',
				'Show bookmarks', 'Show recent files', 'Columns', 'Number of recent files'],
			['Show Omnisearch excerpts', 'Show folder', 'Show keyboard shortcuts', 'Web search address', 'Remember recent files between sessions',
				'Logo', 'Logo icon', 'Logo color', 'Logo size', 'Title', 'Title font', 'Custom font', 'Title size', 'Title weight', 'Title color', 'Accent color for the selected result'],
		]);
		expect(feature('Pinned tab icons')).toEqual([
			['Shrink pinned tabs'],
			['Pinned tab width', 'Icon for tabs without a rule', 'Default icon', 'Read the icon from frontmatter', 'Frontmatter property'],
		]);
		expect(feature('Pinned daily note')).toEqual([['Daily notes settings from', 'Where to pin a new daily note tab', 'Move to the new day at midnight'], []]);
		expect(feature('Pinned notes')).toEqual([['Pinned notes and dividers', 'Show notes in the ribbon'], []]);
		expect(feature('Floating note')).toEqual([['Shortcut', 'Show the note you\'re on', 'Minimize Obsidian when sending a note', 'Show on all desktops', 'Tray icon'], []]);
		expect(feature('Click to edit')).toEqual([
			['Double-click to edit', 'Edit in', 'Triple-click for source mode', 'Escape to reading view'],
			['Escape also folds properties', 'Ignore code', 'Ignore buttons and other controls'],
		]);
		expect(feature('Edit mode switch')).toEqual([['Switch button', 'Include reading view', 'One button per mode', 'Show the next mode\'s icon', 'Fold properties in reading view', 'Live preview', 'Source mode', 'Reading view'], []]);
		expect(feature('Scroll buttons')).toEqual([
			['Scroll to top', 'Scroll to bottom', 'Scroll to cursor', 'Position', 'Also on web pages'],
			['Show tooltips', 'Button size', 'Distance from the bottom', 'Distance from the side'],
		]);
		expect(feature('Property templates')).toEqual([['Show the buttons under properties'], []]);
		expect(feature('Nested properties')).toEqual([['Levels shown open'], []]);
		expect(feature('Frontmatter cleaner')).toEqual([['Keep a record by default'], ['Record format', 'Record location', 'Heading text', 'Heading level']]);
		expect(feature('Bulk properties')).toEqual([['If a note already has the property', 'Include subfolders'], ['List separator']]);
		expect(feature('Task sweeper')).toEqual([['Auto sweep completed tasks', 'Notes to sweep', 'Selected files', 'Selected folders'], []]);
		expect(feature('Broken links')).toEqual([['Show the aliases panel'], []]);
		expect(feature('Duplicate notes')).toEqual([['Duplicate notes dashboard'], []]);
		expect(feature('Empty trash')).toEqual([['Trash folder'], []]);
		expect(feature('Hide commands')).toEqual([['Where to hide them'], []]);
		expect(under('Ribbon buttons')).toEqual(['Daily note', 'Frontmatter cleaner', 'Pinned notes menu', 'Menu button icon']);
		expect(under('Advanced')).toEqual(['Import from the original plugins', 'Import from Pinned Notes Menu', 'Import from Pinned Notes and Ribbon Divider']);
	});

	it('every heading folds, by click and keyboard, and is remembered on this device', () => {
		const { el, tab } = setup(everything);
		for (const h of headingsOf(el)) {
			const was = expanded(h);
			expect(bodyOf(h).classList.contains('btn-settings-body'), nameOf(h)).toBe(true);
			expect(bodyOf(h).style.display === 'none').toBe(!was);
			button(h).click();
			expect(expanded(h)).toBe(!was);
			expect(bodyOf(h).style.display === 'none').toBe(was);
			button(h).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
			expect(expanded(h)).toBe(was);
		}
		button(heading(el, 'Tab behaviour')).click();
		button(heading(el, 'This device')).click();
		tab.display();
		expect(expanded(heading(el, 'Tab behaviour'))).toBe(true);
		expect(expanded(heading(el, 'This device'))).toBe(false);
	});

	it('starts with the features closed and in view, and expands and collapses all', () => {
		const { el } = setup();
		const text = visibleText(el);
		expect(text).toContain('Frontmatter cleaner');
		expect(text).toContain('Start page');
		expect(text).not.toContain('Always open in new tab');
		const [expand, collapse] = [...el.querySelectorAll<HTMLElement>('.btn-settings-buttons button')];
		expand.click();
		expect(headingsOf(el).every(expanded)).toBe(true);
		collapse.click();
		expect(headingsOf(el).some(expanded)).toBe(false);
	});

	it('switches a feature in its heading without folding it, here or everywhere', async () => {
		const { el, settings, device } = setup();
		await control(el, 'Task sweeper').use(true);
		// The first match is this device's list; switching off there leaves the synced switch on.
		await control(bodyOf(heading(el, 'Features on this device')), 'Task sweeper').use(false);
		expect([...device.disabled]).toEqual(['taskSweeper']);
		expect(settings.features.taskSweeper).toBe(true);
		expect(heading(el, 'Task sweeper').textContent).toContain('Off on this device');
		await control(bodyOf(heading(el, 'Task sweeper')), 'Off on this device').use();
		expect(device.disabled.size).toBe(0);

		await controls.get(heading(el, 'Task sweeper'))![0].use(false);
		expect(settings.features.taskSweeper).toBe(false);
		expect(expanded(heading(el, 'Task sweeper'))).toBe(false);
		expect(names(bodyOf(heading(el, 'Task sweeper')))).toEqual([]);
		expect(control(bodyOf(heading(el, 'Features on this device')), 'Task sweeper').disabled).toBe(true);
	});

	it('one start page sets the home tab\'s and the daily note\'s "open on start"', async () => {
		const { el, settings, saved } = setup();
		const page = () => control(bodyOf(heading(el, 'When Obsidian opens')), 'Start page');
		const both = () => [settings.homeTab.openOnStart, settings.dailyNote.openOnStart];
		expect(page().value).toBe('nothing');
		expect(Object.keys(page().options)).toEqual(['nothing', 'home', 'daily']);
		await page().use('home');
		expect(both()).toEqual([true, false]);
		await page().use('daily');
		expect(both()).toEqual([false, true]);
		expect(page().value).toBe('daily');
		await page().use('nothing');
		expect(both()).toEqual([false, false]);
		expect(saved).toHaveLength(3);
	});

	it('keeps both start pages from an older version until another is picked', async () => {
		const { el, settings, saved } = setup(s => { s.homeTab.openOnStart = true; s.dailyNote.openOnStart = true; s.features.homeTab = false; });
		const page = () => control(bodyOf(heading(el, 'When Obsidian opens')), 'Start page');
		expect(page().value).toBe('both');
		expect(saved).toEqual([]);
		expect(row(el, 'Start page').textContent).toContain('Home tab is off here');
		await page().use('daily');
		expect(settings.homeTab.openOnStart).toBe(false);
		expect(page().options).not.toHaveProperty('both');
	});
});

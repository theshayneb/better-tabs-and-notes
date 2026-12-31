import { App, Notice, Platform, PluginSettingTab, Setting, setIcon } from 'obsidian';
import type BetterTabsPlugin from './main';
import {
	DEFAULT_SETTINGS, MOD_CLICK_BEHAVIORS, NEW_TAB_GROUP_PLACEMENTS, NEW_TAB_PLACEMENTS,
	type ColorChoice, type EditMode, type FeatureId, type FontChoice, type LogoType, type PluginSettings, type TabSettings,
} from './settings';
import { LEGACY_PLUGINS, importLegacySettings } from './legacyImport';
import { BULK_MODE_KEY, CLEANER_RECORD_KEY, FOLDED_SETTINGS_KEY, recentIcons, rememberIcon, runsBackgroundTasks, setRunsBackgroundTasks } from './shared/deviceMemory';
import { FOCUS_NEW_TABS, START_PAGES, type DeviceStartupSettings, type DeviceTabSettings } from './shared/deviceSettings';
import { FilePickerModal, FolderPickerModal, IconPickerModal, PatternEditorModal, TagPickerModal } from './features/pinnedIcons/modals';
import { DEFAULT_LINK_ICON_RULES, cleanRules } from './features/linkIcons/linkIconRules';
import { RULE_TYPE_LABELS, findConflicts, ruleMatches } from './features/pinnedIcons/rules';
import { propertiesFromNote } from './features/propertyTemplates/templateLogic';
import { renderIcon } from './features/pinnedIcons/pinnedIcons';
import { DEFAULT_MENU_ICON, DEFAULT_NOTE_ICON, createDivider, createNote, displayTitle, moveItem, type PinnedNote } from './features/pinnedNotes/pinnedNotesLogic';
import { fromPicker, isUnknownIconName, renderNoteIcon } from './features/pinnedNotes/pinnedNotesIcons';
import { FileSuggest, IconSuggest } from './features/pinnedNotes/pinnedNotesModals';
import { parsePathList } from './features/taskSweeper/sweepLogic';
import { cleanIds, describeHidden, matchNames, searchCommands, type CommandFilter } from './features/hideCommands/hideLogic';

/** How many commands the "All commands" list shows at once. */
const MAX_COMMANDS_SHOWN = 50;

/** `short` is what the closed heading shows when `desc` is too long for it; `desc` is then shown inside. */
const FEATURE_INFO: Record<FeatureId, { name: string; desc: string; short?: string }> = {
	homeTab: {
		name: 'Home tab',
		desc: 'A start page with a search bar, bookmarks and recent files that replaces empty new tabs.',
	},
	tabs: {
		name: 'Tab behaviour',
		desc: 'Open files in new tabs, switch to a file that is already open instead of duplicating it, and choose where new tabs go.',
	},
	editMode: {
		name: 'Edit mode switch',
		desc: 'A button in the note header for switching between live preview, source mode and reading view.',
	},
	dailyNote: {
		name: 'Pinned daily note',
		desc: "A command and ribbon button that show today's daily note in one pinned tab.",
	},
	pinnedIcons: {
		name: 'Pinned tab icons',
		desc: 'Shrink pinned tabs to an icon, chosen per file, folder, name pattern, tag or frontmatter property.',
	},
	scrollButtons: {
		name: 'Scroll buttons',
		desc: 'Small buttons in the corner of each note to jump to the top, the bottom, or back to the cursor.',
	},
	frontmatterCleaner: {
		name: 'Frontmatter cleaner',
		desc: 'Review the current note\'s properties in a list and delete the ones you pick, or all the empty ones at once.',
	},
	bulkProperties: {
		name: 'Bulk properties',
		desc: 'Add, change or remove properties in every note of a folder, or in the notes selected in the file explorer.',
	},
	tagRename: {
		name: 'Tag renaming',
		desc: 'Rename a tag, or merge it into another, in every note at once.',
	},
	frontmatterLinks: {
		name: 'Links in properties',
		short: 'Make every link in a property work, and count it as a backlink.',
		desc: 'When a property holds several links, or a link with other text, show each link separately and make it work, and count it as a backlink.',
	},
	nestedProperties: {
		name: 'Nested properties',
		short: 'Show properties inside other properties as a collapsible tree.',
		desc: 'Show properties that contain other properties or lists as a collapsible tree in the properties panel, and edit them there.',
	},
	hideCommands: {
		name: 'Hide commands',
		short: 'Hide commands from the command palette.',
		desc: 'Hide commands from the command palette. Hidden commands still run from hotkeys, buttons, macros and other plugins.',
	},
	linkIcons: {
		name: 'Link icons',
		short: 'An icon before links to PDFs, images, audio and other files.',
		desc: 'Show an icon before links to files that aren\'t notes, like PDFs, images or audio, chosen by the file type.',
	},
	propertyTemplates: {
		name: 'Property templates',
		short: 'Sets of properties for notes in a folder, with a tag or with a matching name.',
		desc: 'Give notes in a folder, with a tag or with a matching name a set of properties in a set order, and give properties a list of values to pick from.',
	},
	pinnedNotes: {
		name: 'Pinned notes',
		desc: 'Pin notes to the ribbon, each as its own icon with dividers between them, or to one menu button.',
	},
	taskSweeper: {
		name: 'Task sweeper',
		short: 'Move completed tasks to the bottom of the note.',
		desc: 'Move completed tasks, with their subtasks, to a "Done" section at the bottom of the note, dated. Run "Sweep completed tasks to bottom of note", or sweep automatically when you check a task off.',
	},
	floatingNote: {
		name: 'Floating note',
		short: 'One note in a small window that floats over other apps. Desktop only.',
		desc: 'One note in its own small window that floats over other apps. A shortcut that works from any app (Alt+P) shows and hides it; pin it on top, fade it, or pick another note. Desktop only.',
	},
	splitGroups: {
		name: 'Split list groups',
		short: 'In a base grouped by a list property, one group per item in the list.',
		desc: 'In a base grouped by a list property, put a note in one group for each item in its list (a note with "Finance, Business" shows under Finance and under Business) instead of one group for the whole list. Turn it on per view with "One group per list item" in the base\'s Group menu.',
	},
	emptyTrash: {
		name: 'Empty trash',
		short: 'Permanently delete everything in Obsidian\'s .trash folder. It always asks first.',
		desc: 'Permanently delete everything in Obsidian\'s .trash folder, with the button below or the command "Empty the .trash folder". It always asks first.',
	},
	duplicateNotes: {
		name: 'Duplicate notes',
		short: 'Find notes with the same or nearly the same name.',
		desc: 'Find notes with the same name apart from a number at the end ("Note to self 1", "Note to self 2"), case or punctuation, or nearly the same name, in any folder. Run "Show duplicate notes", or add a "Duplicate names" view to a base to look only at the notes it finds.',
	},
	clickEdit: {
		name: 'Click to edit',
		short: 'Double-click a note in reading view to edit it, and press Escape to go back.',
		desc: 'Double-click a note in reading view to edit it, with the cursor near where you clicked, and press Escape to go back to reading view.',
	},
	brokenLinks: {
		name: 'Broken links',
		short: 'Find links to notes that don\'t exist and fix them.',
		desc: 'Find links to notes that don\'t exist and point all of them to the right note in one step, and see every alias a note is linked with. Use the ribbon button or "Open broken links".',
	},
};

/** The features on the settings page, in the groups they're shown in. */
export const FEATURE_GROUPS: { name: string; ids: FeatureId[] }[] = [
	{ name: 'Tabs', ids: ['tabs', 'homeTab', 'pinnedIcons'] },
	{ name: 'Notes within reach', ids: ['dailyNote', 'pinnedNotes', 'floatingNote'] },
	{ name: 'Reading and editing', ids: ['clickEdit', 'editMode', 'scrollButtons', 'linkIcons'] },
	{ name: 'Properties', ids: ['propertyTemplates', 'nestedProperties', 'frontmatterLinks', 'frontmatterCleaner', 'bulkProperties', 'splitGroups'] },
	{ name: 'Tidying up', ids: ['taskSweeper', 'brokenLinks', 'duplicateNotes', 'tagRename', 'emptyTrash'] },
	{ name: 'Commands', ids: ['hideCommands'] },
];

/** The start page for every device, from the home tab's and the daily note's "open on start" settings. */
type SharedStartPage = 'nothing' | 'home' | 'daily' | 'both';

const COLOR_OPTIONS: Record<ColorChoice, string> = { default: 'Theme default', accent: 'Accent color', custom: 'Custom' };

/** Features, their "More" and the groups used once in a while start closed; everything else open. */
function startsClosed(key: string): boolean {
	return /^feature\/[^/]+(\/more)?$/.test(key) || ['device/tabs', 'device/features', 'ribbon', 'imports'].includes(key);
}

export class BetterTabsSettingTab extends PluginSettingTab {
	// Hide commands: kept across redraws.
	private commandQuery = '';
	private commandFilter: CommandFilter = 'all';
	private bulkText = '';
	private bulkReport = '';
	/** Folds or unfolds every heading now on the page. */
	private pwHeadings: { key: string; show: (open: boolean) => void }[] = [];

	constructor(app: App, private plugin: BetterTabsPlugin) {
		super(app, plugin);
	}

	override hide(): void {
		super.hide();
		this.plugin.onSettingsClosed();
	}

	override display(): void {
		this.plugin.settingsOpen = true;
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('btn-settings');

		const stillOn = LEGACY_PLUGINS
			.filter(([id]) => this.app.plugins.enabledPlugins.has(id))
			.map(([, name]) => name);
		if (stillOn.length > 0) {
			containerEl.createDiv({
				cls: 'btn-settings-warning',
				text: `Still turned on: ${stillOn.join(', ')}. Import their settings under "Import from older plugins" at the bottom, then turn them off in Community plugins; running both versions makes them fight over the same tabs.`,
			});
		}

		this.pwHeadings = [];
		const buttons = containerEl.createDiv({ cls: 'btn-settings-buttons' });
		buttons.createEl('button', { text: 'Expand all' }).addEventListener('click', () => this.setAllOpen(true));
		buttons.createEl('button', { text: 'Collapse all' }).addEventListener('click', () => this.setAllOpen(false));

		this.renderThisDevice(this.heading(containerEl, 'device', 'This device', { desc: 'Not synced, so each device can be set differently.' }));
		this.renderSharedStartup(this.heading(containerEl, 'startup', 'When Obsidian opens'));

		const render: Record<FeatureId, (el: HTMLElement, more: HTMLElement) => void> = {
			homeTab: (el, more) => this.renderHomeTab(el, more),
			tabs: (el, more) => this.renderTabs(el, more),
			editMode: el => this.renderEditMode(el),
			dailyNote: el => this.renderDailyNote(el),
			pinnedIcons: (el, more) => this.renderPinnedIcons(el, more),
			scrollButtons: (el, more) => this.renderScrollButtons(el, more),
			frontmatterCleaner: (el, more) => this.renderFrontmatterCleaner(el, more),
			bulkProperties: (el, more) => this.renderBulkProperties(el, more),
			tagRename: el => this.note(el, 'Right-click a tag in the tags view, in reading view or in the editor and choose "Rename" or "Merge into another tag", or use the commands "Rename a tag" and "Merge a tag into another". Subtags are renamed too, in note text and in the tags property.'),
			frontmatterLinks: el => this.note(el, 'Click a link to open it (ctrl/cmd-click or middle-click for a new tab), hover it to preview, and click the text around the links to edit the value.'),
			nestedProperties: el => this.renderNestedProperties(el),
			hideCommands: el => this.renderHideCommands(el),
			linkIcons: el => this.renderLinkIcons(el),
			propertyTemplates: el => this.renderPropertyTemplates(el),
			pinnedNotes: el => this.renderPinnedNotes(el),
			taskSweeper: el => this.renderTaskSweeper(el),
			floatingNote: el => this.renderFloatingNote(el),
			clickEdit: (el, more) => this.renderClickEdit(el, more),
			brokenLinks: el => this.renderBrokenLinks(el),
			emptyTrash: el => this.renderEmptyTrash(el),
			splitGroups: el => this.note(el, this.plugin.features.splitGroups.originalPluginOn() ? 'Bases Split Groups is on, so this does nothing: turn that plugin off in Community plugins and reopen Obsidian to use this instead (your views keep their switches).' : 'Open a base grouped by a property of type List, open its Group menu and turn on "One group per list item". The switch is kept per view, in the .base file. It works in table, cards, list and kanban views and needs Obsidian 1.15 or later. If the switch is missing, set the property\'s type to List.'),
			duplicateNotes: el => this.renderDuplicateNotes(el),
		};
		for (const group of FEATURE_GROUPS) {
			const body = this.heading(containerEl, `group/${group.name}`, group.name);
			for (const id of group.ids) this.section(body, id, render[id]);
			if (group.name === 'Commands') {
				this.renderRibbonButtons(this.heading(body, 'ribbon', 'Ribbon buttons', { level: 2, desc: 'Which buttons this plugin adds to the ribbon.' }));
			}
		}

		const advanced = this.heading(containerEl, 'advanced', 'Advanced');
		this.renderImports(this.heading(advanced, 'imports', 'Import from older plugins', { level: 2, desc: 'One-time jobs, for moving over from the plugins this one replaces.' }));
	}

	/** A line of explanation. */
	private note(el: HTMLElement, text: string): void {
		el.createDiv({ cls: 'setting-item-description btn-settings-note', text });
	}

	/** What's set for this device only: background tasks, start page, tab choices and features. */
	private renderThisDevice(el: HTMLElement): void {
		new Setting(el).setName('Run background tasks on this device')
			.setDesc('Creates today\'s daily note on its own (at midnight and at startup) and repairs synced settings that another device rolled back, after Obsidian Sync has settled. Leave it on for the one device that is always on and syncing. Elsewhere today\'s note is only created when you ask for it. Default: on for desktop, off for phones and tablets.')
			.addToggle(t => t.setValue(runsBackgroundTasks(this.app)).onChange(v => setRunsBackgroundTasks(this.app, v)));
		this.renderDeviceStartup(el);

		const tabsEl = this.heading(el, 'device/tabs', 'Tabs on this device', { level: 2, desc: 'Only if this device should differ from the others.' });
		if (this.plugin.isFeatureActive('tabs')) this.renderDeviceTabSettings(tabsEl);
		else this.note(tabsEl, 'These need tab behaviour, which is off.');

		const { plugin } = this;
		const featuresEl = this.heading(el, 'device/features', 'Features on this device', { level: 2, desc: 'Turn a feature off here and keep it on your other devices.' });
		for (const id of FEATURE_GROUPS.flatMap(group => group.ids)) {
			const on = plugin.settings.features[id];
			const setting = new Setting(featuresEl).setName(FEATURE_INFO[id].name)
				.setDisabled(!on)
				.addToggle(t => t.setValue(plugin.isFeatureActive(id)).setDisabled(!on).onChange(value => {
					plugin.setDisabledOnDevice(id, !value);
					this.redraw();
				}));
			if (!on) setting.setDesc('Off on every device.');
		}
	}

	/** The start page for this device only, overriding the shared one. */
	private renderDeviceStartup(el: HTMLElement): void {
		const startup = this.plugin.getDeviceStartup();
		const SHARED = '';
		const set = (changes: Partial<DeviceStartupSettings>) => {
			this.plugin.setDeviceStartup({ ...startup, ...changes });
			this.redraw();
		};

		new Setting(el).setName('Start page on this device')
			.setDesc('What opens when Obsidian starts. Leave on "same as other devices" to use the start page below.')
			.addDropdown(dd => dd
				.addOptions({ [SHARED]: 'Same as other devices', ...START_PAGES })
				.setValue(startup.page ?? SHARED)
				.onChange(v => set({ page: (v || undefined) as DeviceStartupSettings['page'] })));
		if (startup.page === 'note') {
			new Setting(el).setName('Note to open')
				.setDesc(startup.notePath ?? 'None chosen yet.')
				.addButton(b => b.setButtonText('Choose...').onClick(() => {
					new FilePickerModal(this.app, file => set({ notePath: file.path })).open();
				}));
		}
		if (startup.page && startup.page !== 'nothing') {
			new Setting(el).setName('Close other tabs')
				.setDesc('Leave only the start page and pinned tabs open.')
				.addToggle(t => t.setValue(!!startup.closeOthers).onChange(v => set({ closeOthers: v })));
		}
	}

	/**
	 * The start page for every device without its own. Stored as before, as the home tab's and the daily
	 * note's "open on start", so devices on an older version keep working.
	 */
	private renderSharedStartup(el: HTMLElement): void {
		const { homeTab, dailyNote } = this.plugin.settings;
		const page: SharedStartPage = homeTab.openOnStart
			? dailyNote.openOnStart ? 'both' : 'home'
			: dailyNote.openOnStart ? 'daily' : 'nothing';
		const options: Partial<Record<SharedStartPage, string>> = { nothing: START_PAGES.nothing, home: START_PAGES.home, daily: START_PAGES.daily };
		// Only from the two separate switches of older versions.
		if (page === 'both') options.both = 'Home tab, then the daily note';

		const off = (['homeTab', 'dailyNote'] as const)
			.filter(id => this.plugin.settings[id].openOnStart && !this.plugin.isFeatureActive(id))
			.map(id => `${FEATURE_INFO[id].name} is off here, so it won't open.`);
		new Setting(el).setName('Start page')
			.setDesc(['For every device, unless a device has its own above.', ...off].join(' '))
			.addDropdown(dd => dd.addOptions(options).setValue(page).onChange(async v => {
				homeTab.openOnStart = v === 'home' || v === 'both';
				dailyNote.openOnStart = v === 'daily' || v === 'both';
				await this.plugin.saveSettings();
				this.redraw();
			}));
		if (homeTab.openOnStart) {
			new Setting(el).setName('Close other tabs on start')
				.setDesc('Leaves only the home tab and pinned tabs open.')
				.addToggle(t => t.setValue(homeTab.closePreviousSessionTabs).onChange(v => { homeTab.closePreviousSessionTabs = v; void this.save('homeTab'); }));
		}
	}

	/** The ribbon buttons of the features that are on. */
	private renderRibbonButtons(el: HTMLElement): void {
		const { dailyNote, frontmatterCleaner, pinnedNotes } = this.plugin.settings;
		if (this.plugin.isFeatureActive('dailyNote')) {
			new Setting(el).setName('Daily note')
				.addToggle(t => t.setValue(dailyNote.showRibbonIcon).onChange(v => { dailyNote.showRibbonIcon = v; void this.save('dailyNote'); }));
		}
		if (this.plugin.isFeatureActive('frontmatterCleaner')) {
			new Setting(el).setName('Frontmatter cleaner')
				.addToggle(t => t.setValue(frontmatterCleaner.showRibbonIcon).onChange(v => { frontmatterCleaner.showRibbonIcon = v; void this.save('frontmatterCleaner'); }));
		}
		if (this.plugin.isFeatureActive('pinnedNotes')) this.renderPinnedNotesButton(el, pinnedNotes);
		if (!el.childElementCount) this.note(el, 'The features with a ribbon button you can hide are off.');
	}

	private renderPinnedNotesButton(el: HTMLElement, s: PluginSettings['pinnedNotes']): void {
		new Setting(el).setName('Pinned notes menu')
			.setDesc('One ribbon button that opens a menu of all pinned notes, with dividers as separators.')
			.addToggle(t => t.setValue(s.showMenuButton).onChange(v => { s.showMenuButton = v; void this.save('pinnedNotes', true); }));
		if (s.showMenuButton) {
			const menuIcon = new Setting(el).setName('Menu button icon').setDesc('Any icon name from lucide.dev that Obsidian includes.');
			const preview = menuIcon.controlEl.createSpan({ cls: 'btn-pn-icon-preview' });
			const setMenuIcon = (value: string) => {
				s.menuIcon = value.trim() || DEFAULT_MENU_ICON;
				renderNoteIcon(preview, s.menuIcon);
				void this.save('pinnedNotes');
			};
			renderNoteIcon(preview, s.menuIcon);
			menuIcon.addText(t => {
				t.setPlaceholder(DEFAULT_MENU_ICON).setValue(s.menuIcon).onChange(setMenuIcon);
				new IconSuggest(this.app, t.inputEl, setMenuIcon);
			});
		}
	}

	/** One-time imports from the plugins this one replaces. */
	private renderImports(el: HTMLElement): void {
		new Setting(el)
			.setName('Import from the original plugins')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
			.setDesc('Copy settings from Home tab, Open Tab Settings, Mononote, Edit mode switch, Pinned Daily Notes, Pinned Tabs Customizer, Scroll to Top, Frontmatter Cleaner, Multi Properties and Nested Properties if they are still installed. Turn the originals off afterwards so they don\'t fight with this plugin.')
			.addButton(btn => btn.setButtonText('Import').onClick(async () => {
				const imported = await importLegacySettings(this.app, this.plugin.settings);
				if (imported.length === 0) {
					new Notice('No settings from the original plugins were found.');
					return;
				}
				await this.plugin.saveSettings();
				for (const feature of Object.values(this.plugin.features)) {
					if (feature.isLoaded) feature.onSettingsChange();
				}
				new Notice(`Imported settings from: ${imported.join(', ')}.`);
				this.redraw();
			}));
		if (!this.plugin.isFeatureActive('pinnedNotes')) return;
		const feature = this.plugin.features.pinnedNotes;
		// eslint-disable-next-line obsidianmd/ui/sentence-case -- plugin names are proper nouns
		new Setting(el).setName('Import from Pinned Notes Menu')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- plugin names are proper nouns
			.setDesc('Copy the pinned notes, dividers and ribbon settings of Pinned Notes Menu, which this feature replaces. The device that runs background tasks does this once by itself. Notes already pinned are skipped. Turn Pinned Notes Menu off afterwards, or every icon shows twice.')
			.addButton(b => b.setButtonText('Import').onClick(async () => {
				await feature.importPinnedNotesMenu();
				this.redraw();
			}));
		// eslint-disable-next-line obsidianmd/ui/sentence-case -- plugin names are proper nouns
		new Setting(el).setName('Import from Pinned Notes and Ribbon Divider')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- plugin names are proper nouns
			.setDesc('Copy notes from the original Pinned Notes plugin and dividers from Ribbon Divider. Notes already pinned are skipped; dividers are only added to a list without any, after the notes.')
			.addButton(b => b.setButtonText('Import').onClick(async () => {
				await feature.importOriginalPlugins();
				this.redraw();
			}));
	}

	private renderBrokenLinks(el: HTMLElement): void {
		const s = this.plugin.settings.brokenLinks;
		new Setting(el).setName('Show the aliases panel')
			.setDesc('A panel in the right sidebar with the active note\'s aliases: the ones in its aliases property and the ones used in links to it.')
			.addToggle(t => t.setValue(s.showAliasesPanel).onChange(v => { s.showAliasesPanel = v; void this.save('brokenLinks'); }));
		const ignored = s.ignoredTargets.length + s.ignoredSuggestions.length;
		if (ignored) this.note(el, `${ignored} ignored in the broken links view (restore them with its "Ignored" button).`);
	}

	private renderDuplicateNotes(el: HTMLElement): void {
		const ignored = this.plugin.settings.duplicateNotes.ignored.length;
		new Setting(el).setName('Duplicate notes dashboard')
			.setDesc(ignored ? `${ignored} group${ignored === 1 ? '' : 's'} marked as not duplicates.` : 'Opens in a new tab.')
			.addButton(b => b.setButtonText('Open').onClick(() => void this.plugin.features.duplicateNotes.openDashboard()));
	}

	/**
	 * A heading that folds what's under it; returns the element to draw that in. `key` is what the
	 * folded state is remembered under, on this device (local storage, never data.json).
	 */
	private heading(
		parent: HTMLElement, key: string, name: string,
		options: { level?: 1 | 2 | 3; desc?: string; control?: (setting: Setting) => void } = {},
	): HTMLElement {
		const { level = 1, desc, control } = options;
		const setting = new Setting(parent).setName(name).setHeading().setClass('btn-settings-heading');
		if (level > 1) setting.setClass('is-nested');
		if (desc) setting.setDesc(desc);
		control?.(setting);
		const chevron = createSpan({ cls: 'btn-settings-chevron' });
		setIcon(chevron, 'chevron-down');
		setting.nameEl.prepend(chevron);
		const body = parent.createDiv({ cls: 'btn-settings-body' });

		// The name and description are the button, so a switch at the end of the heading stays separate.
		const button = setting.infoEl;
		button.setAttr('role', 'button');
		button.setAttr('tabindex', '0');
		let open = true;
		const show = (value: boolean) => {
			open = value;
			body.toggle(open);
			setting.settingEl.toggleClass('is-collapsed', !open);
			button.setAttr('aria-expanded', String(open));
		};
		show(!(this.folded()[key] ?? startsClosed(key)));
		const flip = () => {
			show(!open);
			this.app.saveLocalStorage(FOLDED_SETTINGS_KEY, { ...this.folded(), [key]: !open });
		};
		button.addEventListener('click', flip);
		button.addEventListener('keydown', e => {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			flip();
		});
		this.pwHeadings.push({ key, show });
		return body;
	}

	/** Which headings were folded (true) or unfolded (false) on this device. */
	private folded(): Record<string, boolean> {
		const stored: unknown = this.app.loadLocalStorage(FOLDED_SETTINGS_KEY);
		return stored && typeof stored === 'object' ? stored as Record<string, boolean> : {};
	}

	private setAllOpen(open: boolean): void {
		const folded = { ...this.folded() };
		for (const { key, show } of this.pwHeadings) {
			show(open);
			folded[key] = !open;
		}
		this.app.saveLocalStorage(FOLDED_SETTINGS_KEY, folded);
	}

	/** A feature: a heading with its on/off switch, and its settings folded under it. */
	private section(parent: HTMLElement, id: FeatureId, render: (el: HTMLElement, more: HTMLElement) => void): void {
		const info = FEATURE_INFO[id];
		const { plugin } = this;
		const on = plugin.settings.features[id];
		const offHere = on && plugin.isDisabledOnDevice(id);
		const body = this.heading(parent, `feature/${id}`, info.name, {
			level: 2,
			desc: info.short ?? info.desc,
			control: setting => {
				if (offHere) setting.controlEl.createSpan({ cls: 'btn-settings-state', text: 'Off on this device' });
				setting.addToggle(t => {
					t.toggleEl.setAttr('aria-label', `Use ${info.name.toLowerCase()}`);
					t.setValue(on).onChange(async value => {
						plugin.settings.features[id] = value;
						await plugin.saveSettings();
						plugin.syncFeatures();
						this.redraw();
					});
				});
			},
		});
		if (info.short) this.note(body, info.desc);
		if (!on) {
			this.note(body, 'Turn it on to see its settings.');
			return;
		}
		if (offHere) {
			new Setting(body).setName('Off on this device')
				.setDesc('It stays on for your other devices.')
				.addButton(b => b.setButtonText('Turn on here').onClick(() => {
					plugin.setDisabledOnDevice(id, false);
					this.redraw();
				}));
			return;
		}
		const el = body.createDiv();
		const more = this.heading(body, `feature/${id}/more`, 'More', { level: 3 });
		render(el, more);
		if (more.childElementCount) return;
		more.previousElementSibling?.remove();
		more.remove();
		this.pwHeadings = this.pwHeadings.filter(h => h.key !== `feature/${id}/more`);
	}

	/**
	 * Rebuild the page after a setting that shows or hides other settings,
	 * keeping the scroll position instead of jumping back to the top.
	 */
	private redraw(): void {
		const scrollers = [this.containerEl, this.containerEl.parentElement].filter((el): el is HTMLElement => !!el);
		const positions = scrollers.map(el => el.scrollTop);
		this.display();
		const restore = () => scrollers.forEach((el, i) => { el.scrollTop = positions[i]; });
		restore();
		// Some controls finish laying out a frame later; restore again then.
		window.requestAnimationFrame(restore);
	}

	private save(id: FeatureId, redraw = false): Promise<void> {
		return this.plugin.saveSettings(id).then(() => {
			if (redraw) this.redraw();
		});
	}

	// -----------------------------------------------------------------------

	private renderHomeTab(el: HTMLElement, more: HTMLElement): void {
		const s = this.plugin.settings.homeTab;
		const save = (redraw = false) => this.save('homeTab', redraw);

		new Setting(el).setName('Replace new tabs with the home tab')
			.addToggle(t => t.setValue(s.replaceNewTabs).onChange(v => { s.replaceNewTabs = v; void save(); }));
		if (this.app.plugins.getPlugin('omnisearch')) {
			new Setting(el)
				// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
				.setName('Use Omnisearch')
				// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
				.setDesc('Search note contents with Omnisearch instead of matching file names.')
				.addToggle(t => t.setValue(s.useOmnisearch).onChange(v => { s.useOmnisearch = v; void save(true); }));
			new Setting(more)
				// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
				.setName('Show Omnisearch excerpts')
				.addToggle(t => t.setValue(s.showOmnisearchExcerpt).onChange(v => { s.showOmnisearchExcerpt = v; void save(); }));
		}
		new Setting(el).setName('Only search notes')
			.setDesc('Leave out attachments unless you filter for them. Type a file type or extension and press tab to filter.')
			.addToggle(t => t.setValue(s.markdownOnly).onChange(v => { s.markdownOnly = v; void save(); }));
		new Setting(el).setName('Show notes that don\'t exist yet')
			.setDesc('Include unresolved links in the results.')
			.addToggle(t => t.setValue(s.showUnresolved).onChange(v => { s.showUnresolved = v; void save(); }));
		new Setting(more).setName('Show folder')
			.addToggle(t => t.setValue(s.showPath).onChange(v => { s.showPath = v; void save(); }));
		new Setting(more).setName('Show keyboard shortcuts')
			.addToggle(t => t.setValue(s.showShortcuts).onChange(v => { s.showShortcuts = v; void save(); }));
		new Setting(el).setName('Number of results')
			.addSlider(sl => sl.setLimits(1, 25, 1).setValue(s.maxResults).setDynamicTooltip()
				.onChange(v => { s.maxResults = v; void save(); }));
		new Setting(more).setName('Web search address')
			.setDesc('Used after typing "web" and pressing tab. %s is replaced by the search.')
			.addText(t => t.setValue(s.webSearchUrl).onChange(v => {
				s.webSearchUrl = v.includes('%s') ? v : DEFAULT_SETTINGS.homeTab.webSearchUrl;
				void save();
			}));

		new Setting(el).setName('Show bookmarks')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
			.setDesc('Needs the Bookmarks core plugin.')
			.addToggle(t => t.setValue(s.showBookmarks).onChange(v => { s.showBookmarks = v; void save(); }));
		new Setting(el).setName('Show recent files')
			.addToggle(t => t.setValue(s.showRecentFiles).onChange(v => { s.showRecentFiles = v; void save(true); }));
		new Setting(el).setName('Columns')
			.setDesc('For the bookmarks and recent files. Narrow screens, like phones, always use one.')
			.addDropdown(dd => dd
				.addOptions({ 1: 'One', 2: 'Two', 3: 'Three' })
				.setValue(String(s.listColumns)).onChange(v => { s.listColumns = Number(v); void save(); }));
		if (s.showRecentFiles) {
			new Setting(more).setName('Remember recent files between sessions')
				.setDesc('Each device keeps its own list.')
				.addToggle(t => t.setValue(s.storeRecentFiles).onChange(v => {
					s.storeRecentFiles = v;
					void save();
				}));
			new Setting(el).setName('Number of recent files')
				.addSlider(sl => sl.setLimits(1, 25, 1).setValue(s.maxRecentFiles).setDynamicTooltip()
					.onChange(v => { s.maxRecentFiles = v; void save(); }));
		}

		const logoTypes: Record<LogoType, string> = {
			obsidian: 'Obsidian logo', icon: 'Icon', imagePath: 'Image in vault', imageLink: 'Image link', none: 'None',
		};
		new Setting(more).setName('Logo')
			.addDropdown(dd => dd.addOptions(logoTypes).setValue(s.logoType)
				.onChange(v => { s.logoType = v as LogoType; void save(true); }));
		if (s.logoType === 'icon') {
			new Setting(more).setName('Logo icon')
				.setDesc('The name of any icon, such as home, star or book-open.')
				.addText(t => t.setValue(s.logoIcon).onChange(v => { s.logoIcon = v.trim(); void save(); }));
			this.colorSetting(more, 'Logo color', s.logoColorType, s.logoColor, (type, color) => {
				s.logoColorType = type;
				s.logoColor = color;
			}, 'homeTab');
		} else if (s.logoType === 'imagePath') {
			new Setting(more).setName('Image path')
				.setDesc('Path of an image in the vault, e.g. attachments/logo.png.')
				.addText(t => t.setValue(s.logoImagePath).onChange(v => { s.logoImagePath = v.trim(); void save(); }));
		} else if (s.logoType === 'imageLink') {
			new Setting(more).setName('Image link')
				.addText(t => t.setValue(s.logoImageLink).onChange(v => { s.logoImageLink = v.trim(); void save(); }));
		}
		if (s.logoType !== 'none') {
			new Setting(more).setName('Logo size')
				.setDesc('Relative to the title size.')
				.addSlider(sl => sl.setLimits(0.3, 3, 0.1).setValue(s.logoScale).setDynamicTooltip()
					.onChange(v => { s.logoScale = v; void save(); }));
		}
		new Setting(more).setName('Title')
			.addText(t => t.setValue(s.title).onChange(v => { s.title = v; void save(); }));
		const fonts: Record<FontChoice, string> = { interface: 'Interface font', text: 'Text font', monospace: 'Monospace font', custom: 'Custom' };
		new Setting(more).setName('Title font')
			.addDropdown(dd => dd.addOptions(fonts).setValue(s.font).onChange(v => { s.font = v as FontChoice; void save(true); }));
		if (s.font === 'custom') {
			new Setting(more).setName('Custom font')
				.setDesc('Name of an installed font.')
				.addText(t => t.setValue(s.customFont).onChange(v => { s.customFont = v; void save(); }));
		}
		new Setting(more).setName('Title size')
			.setDesc('Any CSS size, e.g. 4em or 48px.')
			.addText(t => t.setValue(s.fontSize).onChange(v => {
				if (CSS.supports('font-size', v)) { s.fontSize = v; void save(); }
			}));
		new Setting(more).setName('Title weight')
			.addSlider(sl => sl.setLimits(100, 900, 100).setValue(s.fontWeight).setDynamicTooltip()
				.onChange(v => { s.fontWeight = v; void save(); }));
		this.colorSetting(more, 'Title color', s.fontColorType, s.fontColor, (type, color) => {
			s.fontColorType = type;
			s.fontColor = color;
		}, 'homeTab');
		new Setting(more).setName('Accent color for the selected result')
			.addToggle(t => t.setValue(s.accentSelection).onChange(v => { s.accentSelection = v; void save(); }));
	}

	private colorSetting(
		el: HTMLElement, name: string, type: ColorChoice, color: string,
		set: (type: ColorChoice, color: string) => void, id: FeatureId,
	): void {
		const setting = new Setting(el).setName(name);
		if (type === 'custom') {
			setting.addColorPicker(cp => cp.setValue(color).onChange(v => { set(type, v); void this.save(id); }));
		}
		setting.addDropdown(dd => dd.addOptions(COLOR_OPTIONS).setValue(type).onChange(v => {
			set(v as ColorChoice, color);
			void this.save(id, true);
		}));
	}

	// -----------------------------------------------------------------------

	private renderTabs(el: HTMLElement, more: HTMLElement): void {
		const tabs = this.plugin.features.tabs;
		const s = this.plugin.settings.tabs;
		const update = async (changes: Partial<TabSettings>) => {
			await tabs.updateSettings(changes);
			this.redraw();
		};

		new Setting(el).setName('Always open in new tab')
			.setDesc('Open files in a new tab by default, from links, the file explorer, search and so on.')
			.addToggle(t => t.setValue(s.openInNewTab).onChange(v => void update({ openInNewTab: v })));
		new Setting(el).setName('Preview tabs')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
			.setDesc('Like VS Code: new tabs open as an italic preview that the next file replaces, until you edit it or double-click its tab. Needs "Always open in new tab".')
			.setDisabled(!s.openInNewTab)
			.addToggle(t => t.setValue(s.previewTabs).setDisabled(!s.openInNewTab).onChange(v => void update({ previewTabs: v })));
		new Setting(el).setName('Prevent duplicate tabs')
			.setDesc('If a file is already open, switch to its tab instead of opening it again.')
			.addToggle(t => t.setValue(s.deduplicateTabs).onChange(v => void update({ deduplicateTabs: v })));
		new Setting(el).setName('Prevent duplicates in other splits too')
			.setDesc('Switch to the open file even when it\'s in another split or a popout window.')
			.setDisabled(!s.deduplicateTabs)
			.addToggle(t => t.setValue(s.deduplicateAcrossTabGroups).setDisabled(!s.deduplicateTabs)
				.onChange(v => void update({ deduplicateAcrossTabGroups: v })));
		new Setting(el).setName('New tab position')
			.addDropdown(dd => dd.addOptions(NEW_TAB_PLACEMENTS).setValue(s.newTabPlacement)
				.onChange(v => void update({ newTabPlacement: v as TabSettings['newTabPlacement'] })));
		new Setting(more).setName('New tab position when split')
			.addDropdown(dd => dd.addOptions(NEW_TAB_GROUP_PLACEMENTS).setValue(s.newTabTabGroupPlacement)
				.onChange(v => void update({ newTabTabGroupPlacement: v as TabSettings['newTabTabGroupPlacement'] })));

		const modOptions: Partial<Record<TabSettings['modClickBehavior'], string>> = { tab: MOD_CLICK_BEHAVIORS.tab };
		if (s.openInNewTab) modOptions.same = MOD_CLICK_BEHAVIORS.same;
		if (s.deduplicateTabs) modOptions.allowDuplicate = MOD_CLICK_BEHAVIORS.allowDuplicate;
		modOptions.opposite = MOD_CLICK_BEHAVIORS.opposite;
		if (s.previewTabs) modOptions.noPreview = MOD_CLICK_BEHAVIORS.noPreview;
		if (s.newTabPlacement !== 'afterActive') modOptions.placeAfterActive = MOD_CLICK_BEHAVIORS.placeAfterActive;
		if (s.newTabPlacement !== 'beginning') modOptions.placeAtBeginning = MOD_CLICK_BEHAVIORS.placeAtBeginning;
		if (s.newTabPlacement !== 'end') modOptions.placeAtEnd = MOD_CLICK_BEHAVIORS.placeAtEnd;
		new Setting(el).setName('Ctrl/cmd/middle click opens links...')
			.addDropdown(dd => dd.addOptions(modOptions).setValue(s.modClickBehavior)
				.onChange(v => void update({ modClickBehavior: v as TabSettings['modClickBehavior'] })));

		new Setting(more).setName('Close duplicates that slip through')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
			.setDesc('Mononote\'s approach: if a file still ends up open twice in the same split (e.g. opened by another plugin), go back in the new tab or close it, and switch to the existing one.')
			.addToggle(t => t.setValue(s.closeLateDuplicates).onChange(v => void update({ closeLateDuplicates: v })));
		if (s.closeLateDuplicates) {
			new Setting(more).setName('Delay before closing')
				.setDesc('Increase this if a tab switches and then immediately switches back.')
				.addDropdown(dd => {
					for (const ms of [100, 150, 200, 300, 500]) dd.addOption(String(ms), `${ms} ms`);
					dd.setValue(String(s.lateDuplicateDelayMs)).onChange(v => void update({ lateDuplicateDelayMs: Number(v) }));
				});
		}
	}

	/** Tab choices stored on this device only, overriding the shared ones. */
	private renderDeviceTabSettings(el: HTMLElement): void {
		const device = this.plugin.getDeviceTabSettings();
		const SHARED = '';
		const set = (changes: Partial<DeviceTabSettings>) => {
			this.plugin.setDeviceTabSettings({ ...device, ...changes });
			this.redraw();
		};

		new Setting(el).setName('Switch to new tabs')
			.setDesc('Whether a newly opened tab comes to the front.')
			.addDropdown(dd => dd
				.addOptions({ [SHARED]: 'Same as other devices', ...FOCUS_NEW_TABS })
				.setValue(device.focusNewTabs ?? SHARED)
				.onChange(v => set({ focusNewTabs: (v || undefined) as DeviceTabSettings['focusNewTabs'] })));
		new Setting(el).setName('New tab position')
			.addDropdown(dd => dd
				.addOptions({ [SHARED]: 'Same as other devices', ...NEW_TAB_PLACEMENTS })
				.setValue(device.newTabPlacement ?? SHARED)
				.onChange(v => set({ newTabPlacement: (v || undefined) as DeviceTabSettings['newTabPlacement'] })));
		new Setting(el).setName('New tab position when split')
			.addDropdown(dd => dd
				.addOptions({ [SHARED]: 'Same as other devices', ...NEW_TAB_GROUP_PLACEMENTS })
				.setValue(device.newTabTabGroupPlacement ?? SHARED)
				.onChange(v => set({ newTabTabGroupPlacement: (v || undefined) as DeviceTabSettings['newTabTabGroupPlacement'] })));
	}

	// -----------------------------------------------------------------------

	private renderEditMode(el: HTMLElement): void {
		const s = this.plugin.settings.editMode;
		const save = (redraw = false) => this.save('editMode', redraw);

		if (this.app.vault.getConfig('livePreview') === false) {
			el.createDiv({ cls: 'btn-settings-warning', text: 'Live preview is turned off in Obsidian\'s editor settings, so switching to it won\'t work.' });
		}

		new Setting(el).setName('Switch button')
			.setDesc('Taking over Obsidian\'s reading/editing button adds nothing to the note header, so other plugins\' header buttons (like Commander\'s) keep their place. With no button, use the commands instead, e.g. as Commander buttons: "Switch to next editing mode", "Switch to live preview", "Switch to source mode" and "Switch to reading view".')
			.addDropdown(dd => dd
				.addOptions({
					replace: 'Take over Obsidian\'s reading/editing button',
					extra: 'Add a separate button',
					none: 'No button (commands only)',
				})
				.setValue(s.buttonPlace)
				.onChange(v => { s.buttonPlace = v as typeof s.buttonPlace; void save(true); }));

		if (s.buttonPlace !== 'replace') {
			new Setting(el).setName('Include reading view')
				.setDesc('Cycle through reading view too, in the order below.')
				.addToggle(t => t.setValue(s.includeReadingMode).onChange(v => { s.includeReadingMode = v; void save(true); }));
		}
		if (s.buttonPlace === 'extra') {
			new Setting(el).setName('One button per mode')
				.setDesc('Show a button for every mode, with the current one highlighted, instead of one button that cycles.')
				.addToggle(t => t.setValue(s.oneButtonPerMode).onChange(v => { s.oneButtonPerMode = v; void save(true); }));
		}
		if (!s.oneButtonPerMode || s.buttonPlace !== 'extra') {
			new Setting(el).setName('Show the next mode\'s icon')
				// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
				.setDesc('Show the icon of the mode a click switches to, instead of the current mode. Also applies to a Commander button for "Switch to next editing mode".')
				.addToggle(t => t.setValue(s.showNextModeIcon).onChange(v => { s.showNextModeIcon = v; void save(); }));
		}
		new Setting(el).setName('Fold properties in reading view')
			.setDesc('Collapse the properties block whenever a note switches into reading view. Click its heading to unfold it.')
			.addToggle(t => t.setValue(s.collapsePropertiesInReading).onChange(v => { s.collapsePropertiesInReading = v; void save(); }));

		if (s.includeReadingMode || s.buttonPlace === 'replace') {
			const orderEl = this.heading(el, 'feature/editMode/order', 'Order', { level: 3 });
			const labels: Record<EditMode, string> = { live: 'Live preview', source: 'Source mode', preview: 'Reading view' };
			const order = [...new Set([...s.order, 'live', 'source', 'preview'] as EditMode[])];
			order.forEach((mode, i) => {
				new Setting(orderEl).setName(labels[mode])
					.addExtraButton(b => b.setIcon('chevron-up').setTooltip('Move up').setDisabled(i === 0).onClick(() => {
						[order[i - 1], order[i]] = [order[i], order[i - 1]];
						s.order = order;
						void save(true);
					}))
					.addExtraButton(b => b.setIcon('chevron-down').setTooltip('Move down').setDisabled(i === order.length - 1).onClick(() => {
						[order[i + 1], order[i]] = [order[i], order[i + 1]];
						s.order = order;
						void save(true);
					}));
			});
		}
	}

	// -----------------------------------------------------------------------

	private renderDailyNote(el: HTMLElement): void {
		const s = this.plugin.settings.dailyNote;
		const save = (redraw = false) => this.save('dailyNote', redraw);

		new Setting(el).setName('Daily notes settings from')
			.setDesc('Where the folder, date format and template come from.')
			.addDropdown(dd => dd
				.addOptions({ 'daily-notes': 'Daily notes (core plugin)', 'periodic-notes': 'Periodic Notes (community plugin)' })
				.setValue(s.source).onChange(v => { s.source = v as typeof s.source; void save(); }));
		new Setting(el).setName('Where to pin a new daily note tab')
			.setDesc('Only used when there is no pinned daily note tab yet. Move the tab anywhere afterwards and it stays there.')
			.addDropdown(dd => dd
				.addOptions({ editor: 'Editor', left: 'Left sidebar', right: 'Right sidebar' })
				.setValue(s.pinLocation).onChange(v => { s.pinLocation = v as typeof s.pinLocation; void save(); }));
		new Setting(el).setName('Move to the new day at midnight')
			.setDesc('If Obsidian is open past midnight, switch the pinned tab to the new daily note (creating it if needed).')
			.addToggle(t => t.setValue(s.rollOver).onChange(v => { s.rollOver = v; void save(); }));
	}

	// -----------------------------------------------------------------------

	private renderPropertyTemplates(el: HTMLElement): void {
		const s = this.plugin.settings.propertyTemplates;
		if (!Array.isArray(s.rules)) s.rules = [];
		if (!Array.isArray(s.choices)) s.choices = [];
		const save = (redraw = false) => this.save('propertyTemplates', redraw);
		const move = <T>(list: T[], i: number, by: number) => {
			const j = i + by;
			if (j < 0 || j >= list.length) return;
			[list[i], list[j]] = [list[j], list[i]];
			void save(true);
		};

		// Property names Obsidian knows, offered while typing.
		const datalistId = 'btn-pt-property-names';
		const datalist = el.createEl('datalist', { attr: { id: datalistId } });
		for (const info of Object.values(this.app.metadataCache.getAllPropertyInfos?.() ?? {})) {
			datalist.createEl('option', { attr: { value: info.name } });
		}
		const nameInput = (input: HTMLInputElement) => input.setAttr('list', datalistId);

		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'To set up a rule from a note that already has the properties you want, use its "fill from a note" button: it takes the note\'s property names in the note\'s order (not its values). Under a note\'s properties, "Insert missing properties" adds the ones its rules list that it doesn\'t have yet (existing ones are never changed) and "Reorder properties" puts them in the rules\' order, leaving any others after them. Every rule that matches a note counts, the first rule first. Right-click a folder to do either for all its notes, or choose "Apply a property template to all notes" there to pick one rule and apply it to every note in the folder (missing properties added, then sorted in its order), whether the rule matches them or not.',
		});
		new Setting(el).setName('Show the buttons under properties')
			.addToggle(t => t.setValue(s.showButtons).onChange(v => { s.showButtons = v; void save(); }));

		const rulesEl = this.heading(el, 'feature/propertyTemplates/rules', 'Rules', { level: 3 });
		if (s.rules.length === 0) rulesEl.createDiv({ cls: 'btn-hc-empty', text: 'No rules yet.' });
		s.rules.forEach((rule, i) => {
			if (!Array.isArray(rule.properties)) rule.properties = [];
			const card = rulesEl.createDiv({ cls: 'btn-pt-rule' });
			new Setting(card).setName(`Rule ${i + 1}`)
				.addDropdown(dd => dd.addOptions(RULE_TYPE_LABELS).setValue(rule.type)
					.onChange(v => { rule.type = v as typeof rule.type; void save(); }))
				.addText(t => t.setPlaceholder(rule.type === 'folder' ? 'Folder/path' : rule.type === 'tag' ? 'Tag' : 'Name or pattern')
					.setValue(rule.match).onChange(v => { rule.match = v.trim(); void save(); }))
				.addExtraButton(b => b.setIcon('folder').setTooltip('Choose a folder or tag').onClick(() => {
					const done = (match: string) => { rule.match = match; void save(true); };
					if (rule.type === 'tag') new TagPickerModal(this.app, done).open();
					else new FolderPickerModal(this.app, f => { rule.type = 'folder'; done(f.path); }).open();
				}))
				.addExtraButton(b => b.setIcon('file-input').setTooltip('Fill from a note: use its properties, in its order').onClick(() => {
					new FilePickerModal(this.app, file => {
						const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
						if (!frontmatter || !Object.keys(frontmatter).some(k => k !== 'position')) {
							new Notice(`${file.basename} has no properties.`);
							return;
						}
						const { properties, kept } = propertiesFromNote(rule.properties, frontmatter);
						rule.properties = properties;
						void save(true);
						new Notice(kept.length
							? `Properties from ${file.basename}, in its order. Kept after them, as they aren't in that note: ${kept.join(', ')}.`
							: `Properties from ${file.basename}, in its order.`);
					}).open();
				}))
				.addExtraButton(b => b.setIcon('arrow-up').setTooltip('Move up').onClick(() => move(s.rules, i, -1)))
				.addExtraButton(b => b.setIcon('arrow-down').setTooltip('Move down').onClick(() => move(s.rules, i, 1)))
				.addExtraButton(b => b.setIcon('trash').setTooltip('Remove rule').onClick(() => { s.rules.splice(i, 1); void save(true); }));
			if (rule.properties.length) {
				card.createDiv({
					cls: 'setting-item-description btn-pt-columns',
					text: 'For each property: its name, the value a note gets when it\'s inserted (optional), the values to pick from in the dropdown in these notes (optional), and whether to hide it in these notes (a button under the properties shows it again).',
				});
			}
			rule.properties.forEach((property, j) => {
				new Setting(card).setClass('btn-pt-property')
					.addText(t => {
						t.setPlaceholder('Property').setValue(property.name).onChange(v => { property.name = v; void save(); });
						nameInput(t.inputEl);
					})
					.addText(t => t.setPlaceholder('Starting value').setValue(property.value)
						.onChange(v => { property.value = v; void save(); }))
					.addText(t => {
						t.setPlaceholder('Values to pick from: a, b, c')
							.setValue(property.options ?? '')
							.onChange(v => {
								if (v.trim()) property.options = v;
								else delete property.options;
								void save();
							});
						t.inputEl.addClass('btn-pt-choices-input');
					})
					.addToggle(t => t.setTooltip('Hide this property in notes this rule matches')
						.setValue(property.hidden === true)
						.onChange(v => {
							if (v) property.hidden = true;
							else delete property.hidden;
							void save();
						}))
					.addExtraButton(b => b.setIcon('arrow-up').setTooltip('Move up').onClick(() => move(rule.properties, j, -1)))
					.addExtraButton(b => b.setIcon('arrow-down').setTooltip('Move down').onClick(() => move(rule.properties, j, 1)))
					.addExtraButton(b => b.setIcon('x').setTooltip('Remove').onClick(() => { rule.properties.splice(j, 1); void save(true); }));
			});
			new Setting(card).addButton(b => b.setButtonText('Add property').onClick(() => {
				rule.properties.push({ name: '', value: '' });
				void save(true);
			}));
		});
		new Setting(rulesEl).addButton(b => b.setButtonText('Add rule').setCta().onClick(() => {
			s.rules.push({ type: 'folder', match: '', properties: [] });
			void save(true);
		}));

		const choicesEl = this.heading(el, 'feature/propertyTemplates/choices', 'Values to pick from in every note', { level: 3 });
		this.note(choicesEl, 'A dropdown button next to these properties offers the values, separated by commas, in any note. You can still type anything else. For list properties, picking a value adds or removes it. Values given in a matching rule above take their place.');
		s.choices.forEach((choice, i) => {
			new Setting(choicesEl).setClass('btn-pt-property')
				.addText(t => {
					t.setPlaceholder('Property').setValue(choice.property).onChange(v => { choice.property = v; void save(); });
					nameInput(t.inputEl);
				})
				.addText(t => t.setPlaceholder('To read, reading, done').setValue(choice.options)
					.onChange(v => { choice.options = v; void save(); }))
				.addExtraButton(b => b.setIcon('x').setTooltip('Remove').onClick(() => { s.choices.splice(i, 1); void save(true); }));
		});
		new Setting(choicesEl).addButton(b => b.setButtonText('Add a property with values').onClick(() => {
			s.choices.push({ property: '', options: '' });
			void save(true);
		}));
	}

	private renderPinnedNotes(el: HTMLElement): void {
		const s = this.plugin.settings.pinnedNotes;
		const feature = this.plugin.features.pinnedNotes;
		const save = (redraw = false) => this.save('pinnedNotes', redraw);

		new Setting(el).setName('Pinned notes and dividers')
			.setDesc('They appear in the ribbon and the menu in this order. Leave the title empty to use the file name. You can also pin a file from its right-click menu, and drag the icons around in the ribbon.');
		if (s.items.length === 0) el.createDiv({ cls: 'btn-hc-empty', text: 'No pinned notes yet.' });
		s.items.forEach((item, index) => {
			const setting = new Setting(el);
			if (item.type === 'note') {
				setting.setClass('btn-pn-note-row');
				const iconEl = setting.nameEl.createSpan({ cls: 'btn-pn-icon-preview' });
				const titleEl = setting.nameEl.createSpan();
				const refresh = () => {
					renderNoteIcon(iconEl, item.icon);
					titleEl.setText(displayTitle(item));
					const problems: string[] = [];
					if (!item.path.trim()) problems.push('Choose a note.');
					else if (!feature.resolveNote(item)) problems.push('Note not found.');
					if (isUnknownIconName(item.icon)) problems.push(`Unknown icon "${item.icon.trim()}".`);
					setting.setDesc(problems.join(' '));
					setting.descEl.toggleClass('btn-pn-warning', problems.length > 0);
				};
				refresh();
				const update = (change: Partial<Pick<PinnedNote, 'title' | 'path' | 'icon'>>) => {
					Object.assign(item, change);
					refresh();
					void save();
				};
				setting
					.addText(t => t.setPlaceholder('Title').setValue(item.title).onChange(v => update({ title: v })))
					.addText(t => {
						t.setPlaceholder('Path').setValue(item.path).onChange(v => update({ path: v }));
						t.inputEl.addClass('btn-pn-path-input');
						new FileSuggest(this.app, t.inputEl, file => update({ path: file.path }));
					})
					.addText(t => {
						t.setPlaceholder(`Icon (${DEFAULT_NOTE_ICON})`).setValue(item.icon).onChange(v => update({ icon: v.trim() }));
						t.inputEl.addClass('btn-pn-icon-input');
						new IconSuggest(this.app, t.inputEl, icon => update({ icon }));
					})
					.addExtraButton(b => b.setIcon('smile-plus').setTooltip('Choose an icon').onClick(() => {
						new IconPickerModal(this.app, recentIcons(this.app), icon => {
							rememberIcon(this.app, icon);
							item.icon = fromPicker(icon);
							void save(true);
						}).open();
					}));
			} else {
				setting.setClass('btn-pn-divider-row').setName('Divider');
			}
			// The buttons act on the item's id, so a list changed by a sync can't move or remove the wrong one.
			const id = item.id;
			setting
				.addExtraButton(b => b.setIcon('arrow-up').setTooltip('Move up').setDisabled(index === 0)
					.onClick(() => { s.items = moveItem(s.items, id, -1); void save(true); }))
				.addExtraButton(b => b.setIcon('arrow-down').setTooltip('Move down').setDisabled(index === s.items.length - 1)
					.onClick(() => { s.items = moveItem(s.items, id, 1); void save(true); }))
				.addExtraButton(b => b.setIcon('trash-2').setTooltip('Remove')
					.onClick(() => { s.items = s.items.filter(i => i.id !== id); void save(true); }));
		});
		new Setting(el)
			.addButton(b => b.setButtonText('Add note').setCta().onClick(() => { s.items.push(createNote('')); void save(true); }))
			.addButton(b => b.setButtonText('Add divider').onClick(() => { s.items.push(createDivider()); void save(true); }));

		new Setting(el).setName('Show notes in the ribbon')
			.setDesc('Each pinned note and divider as its own ribbon icon. Dividers aren\'t shown on phones.')
			.addToggle(t => t.setValue(s.showRibbonIcons).onChange(v => { s.showRibbonIcons = v; void save(); }));
	}

	private renderClickEdit(el: HTMLElement, more: HTMLElement): void {
		const s = this.plugin.settings.clickEdit;
		const save = () => void this.save('clickEdit');
		const toggle = (parent: HTMLElement, name: string, desc: string, key: 'doubleClickToEdit' | 'tripleClickToSource' | 'escapeToReading' | 'escapeFoldsProperties' | 'ignoreCodeBlocks' | 'ignoreInteractiveElements') =>
			new Setting(parent).setName(name).setDesc(desc).addToggle(t => t.setValue(s[key]).onChange(v => { s[key] = v; save(); }));
		toggle(el, 'Double-click to edit', 'Double-click a note in reading view to edit it. Double-clicking a link or a checkbox still does what it always did.', 'doubleClickToEdit');
		new Setting(el).setName('Edit in')
			.addDropdown(d => d.addOptions({ live: 'Live preview', source: 'Source mode' }).setValue(s.editMode)
				.onChange(v => { s.editMode = v === 'source' ? 'source' : 'live'; save(); }));
		toggle(el, 'Triple-click for source mode', 'Triple-click a note in reading view to go straight to source mode.', 'tripleClickToSource');
		toggle(el, 'Escape to reading view', 'Press Escape while editing to go back to reading view (not while a suggestion list is open, or with Vim key bindings).', 'escapeToReading');
		toggle(more, 'Escape also folds properties', 'When Escape goes back to reading view, collapse the properties block. Click its heading to unfold it.', 'escapeFoldsProperties');
		toggle(more, 'Ignore code', 'Double-clicking inline code or a code block doesn\'t start editing (so you can select a word in it).', 'ignoreCodeBlocks');
		toggle(more, 'Ignore buttons and other controls', 'Double-clicking buttons, fields, fold arrows and similar controls doesn\'t start editing.', 'ignoreInteractiveElements');
	}

	private renderEmptyTrash(el: HTMLElement): void {
		const feature = this.plugin.features.emptyTrash;
		const setting = new Setting(el).setName('Trash folder')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of Obsidian's own settings
			.setDesc('Files only go there when "Deleted files" (Settings, Files and links) is set to "Move to Obsidian trash". Counting…');
		const refresh = () => void feature.describe().then(what => {
			setting.setDesc(`Files only go there when "Deleted files" (Settings, Files and links) is set to "Move to Obsidian trash". It holds ${what}. Only this device's trash: Obsidian Sync doesn't sync it.`);
		});
		setting.addButton(b => b.setButtonText('Empty trash').setWarning().onClick(async () => {
			await feature.emptyTrash();
			refresh();
		}));
		refresh();
	}

	private renderFloatingNote(el: HTMLElement): void {
		const feature = this.plugin.features.floatingNote;
		if (!feature.available) {
			el.createDiv({ cls: 'setting-item-description btn-settings-note', text: 'Only on desktop; it does nothing on this device.' });
			return;
		}
		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'Press the shortcut to show the note you\'re on in a floating window, and again to hide it. The "⋯" button in its tab strip picks another note, pins it on top or changes its opacity. The settings below, the note, and the window\'s size and position are remembered on this computer only.',
		});
		let accelerator = feature.currentShortcut();
		new Setting(el).setName('Shortcut')
			.setDesc('Works from any app while Obsidian is running, so Alt+P does nothing else anywhere then. Write it without spaces, like Alt+P or Ctrl+Alt+P; use Super for the Windows key and Command on a Mac. A refused shortcut keeps the previous one.')
			.addText(t => t.setValue(accelerator).onChange(v => { accelerator = v; }))
			.addButton(b => b.setButtonText('Apply').onClick(() => feature.applyShortcut(accelerator)));
		const current = feature.settingsSnapshot();
		new Setting(el).setName('Show the note you\'re on')
			.setDesc('Each time the shortcut brings the window up, it shows the note you were on in Obsidian. Turn off to keep showing the note it showed last (pick it with the "⋯" button), like a checklist that stays put.')
			.addToggle(t => t.setValue(current.followActive).onChange(v => feature.setFollowActive(v)));
		new Setting(el).setName('Minimize Obsidian when sending a note')
			.setDesc('The command to show the current note in the floating note brings the window up with that note and minimizes the main Obsidian window, leaving just the floating note on screen. Turn off to keep Obsidian where it is.')
			.addToggle(t => t.setValue(current.minimizeMain).onChange(v => feature.setMinimizeMain(v)));
		new Setting(el).setName('Show on all desktops')
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- key names
			.setDesc('Spaces on a Mac and similar. Applies the next time the window opens.')
			.addToggle(t => t.setValue(current.allSpaces).onChange(v => feature.setAllSpaces(v)));
		new Setting(el).setName('Tray icon')
			.setDesc('A tray or menu bar icon: click it to show or hide the window, right-click for pin, opacity and recent notes. Some Linux desktops have no tray.')
			.addToggle(t => t.setValue(current.tray).onChange(v => {
				if (!feature.setTray(v)) t.setValue(!v);
			}));
		if (Platform.isWin) {
			el.createDiv({
				cls: 'setting-item-description btn-settings-note',
				text: 'Windows: if the window was left on another virtual desktop, the shortcut or tray icon brings it to the one you\'re on. To keep one window on every desktop instead, press Win+Tab, right-click it, then choose "Show this window on all desktops".',
			});
		}
	}

	private renderTaskSweeper(el: HTMLElement): void {
		const s = this.plugin.settings.taskSweeper;
		const save = (redraw = false) => this.save('taskSweeper', redraw);

		new Setting(el).setName('Auto sweep completed tasks')
			.setDesc('Sweep the note right after you check off a top-level task in it. Undo puts the tasks back.')
			.addToggle(t => t.setValue(s.autoSweep).onChange(v => { s.autoSweep = v; void save(); }));
		new Setting(el).setName('Notes to sweep')
			.setDesc('Every note, or only the files and folders listed below. The command to add the current file to the task sweeper scope adds a note to the list.')
			.addDropdown(dd => dd.addOptions({ global: 'Every note', selective: 'Selected files and folders' }).setValue(s.scope)
				.onChange(v => { s.scope = v === 'selective' ? 'selective' : 'global'; void save(true); }));
		if (s.scope !== 'selective') return;
		// Saved when leaving the box, so half-typed paths aren't stored (and synced) along the way.
		const pathList = (name: string, desc: string, placeholder: string, get: () => string[], set: (paths: string[]) => void) => {
			new Setting(el).setName(name).setDesc(desc).setClass('btn-ts-paths').addTextArea(t => {
				t.setPlaceholder(placeholder).setValue(get().join('\n'));
				t.inputEl.rows = 5;
				t.inputEl.addEventListener('blur', () => {
					const paths = parsePathList(t.getValue());
					t.setValue(paths.join('\n'));
					if (JSON.stringify(paths) === JSON.stringify(get())) return;
					set(paths);
					void save();
				});
			});
		};
		pathList('Selected files', 'One note path per line, like projects/to-do.md.', 'projects/to-do.md',
			() => s.includedFiles, paths => { s.includedFiles = paths; });
		pathList('Selected folders', 'One folder path per line. Every note inside is swept, subfolders included.', 'projects',
			() => s.includedFolders, paths => { s.includedFolders = paths; });
	}

	private renderLinkIcons(el: HTMLElement): void {
		const s = this.plugin.settings.linkIcons;
		s.rules = cleanRules(s.rules);
		const save = (redraw = false) => this.save('linkIcons', redraw);

		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'Shown in reading view and live preview, before links like [[Paper.pdf]] (not embeds, which show the file itself). List file extensions separated by commas; the first rule listing a type wins.',
		});
		s.rules.forEach((rule, i) => {
			const setting = new Setting(el).setClass('btn-link-icon-rule');
			const iconButton = setting.controlEl.createEl('button', { cls: 'btn-link-icon-choose', attr: { 'aria-label': 'Choose icon' } });
			renderIcon(iconButton, rule.icon || 'lucide:circle-help');
			iconButton.addEventListener('click', () => {
				new IconPickerModal(this.app, recentIcons(this.app), icon => {
					rememberIcon(this.app, icon);
					rule.icon = icon;
					void save(true);
				}).open();
			});
			// eslint-disable-next-line obsidianmd/ui/sentence-case -- file extensions are typed in lower case
			setting.addText(t => t.setPlaceholder('pdf, epub').setValue(rule.extensions)
				.onChange(v => { rule.extensions = v; void save(); }));
			setting.addExtraButton(b => b.setIcon('trash').setTooltip('Remove')
				.onClick(() => { s.rules.splice(i, 1); void save(true); }));
		});
		new Setting(el)
			.addButton(b => b.setButtonText('Add a file type').onClick(() => {
				s.rules.push({ extensions: '', icon: 'lucide:file' });
				void save(true);
			}))
			.addButton(b => b.setButtonText('Reset to defaults').onClick(() => {
				s.rules = structuredClone(DEFAULT_LINK_ICON_RULES);
				void save(true);
			}));
	}

	private renderHideCommands(el: HTMLElement): void {
		const feature = this.plugin.features.hideCommands;
		const s = this.plugin.settings.hideCommands;
		const commands = feature.allCommands();

		if (feature.problem) el.createDiv({ cls: 'btn-settings-warning', text: feature.problem });

		new Setting(el).setName('Where to hide them')
			.setDesc('Choosing everywhere also hides them from the hotkeys page and other plugins\' command pickers. Use it only if hiding from the command palette alone doesn\'t work.')
			.addDropdown(dd => dd
				.addOptions({ palette: 'Command palette only (recommended)', everywhere: 'Everywhere' })
				.setValue(feature.scope)
				.onChange(v => { s.scope = v as typeof s.scope; void this.save('hideCommands', true); }));

		// Hidden commands
		const hidden = describeHidden(cleanIds(s.hiddenIds), commands);
		const hiddenBody = this.heading(el, 'feature/hideCommands/hidden', `Hidden commands (${hidden.length})`, { level: 3 });
		const hiddenEl = hiddenBody.createDiv({ cls: 'btn-hc-list' });
		if (hidden.length === 0) hiddenEl.createDiv({ cls: 'btn-hc-empty', text: 'No commands are hidden yet.' });
		for (const entry of hidden) {
			this.renderCommandRow(hiddenEl, entry.name ?? entry.id, entry.id, entry.name === null, true);
		}

		// Hide several at once
		const bulkEl = this.heading(el, 'feature/hideCommands/several', 'Hide several at once', { level: 3 });
		this.note(bulkEl, 'Paste one command per line, as the command palette shows it, e.g. "RSS Reader: Refresh feeds". Command IDs work too.');
		const textarea = bulkEl.createEl('textarea', { cls: 'btn-hc-bulk', attr: { rows: '6', spellcheck: 'false' } });
		textarea.value = this.bulkText;
		textarea.addEventListener('input', () => { this.bulkText = textarea.value; });
		new Setting(bulkEl)
			.setDesc(this.bulkReport)
			.addButton(b => b.setButtonText('Hide these').setCta().onClick(async () => {
				const { ids, notFound } = matchNames(textarea.value, commands);
				const already = ids.filter(id => feature.isHidden(id)).length;
				if (ids.length) await feature.hide(ids);
				const parts = [`Hid ${ids.length - already} command${ids.length - already === 1 ? '' : 's'}${already ? ` (${already} already hidden)` : ''}.`];
				if (notFound.length) parts.push(`Not found, so left in the box above to check the spelling: ${notFound.length}.`);
				this.bulkReport = parts.join(' ');
				this.bulkText = notFound.join('\n');
				this.redraw();
			}));

		// All commands
		const allEl = this.heading(el, 'feature/hideCommands/all', `All commands (${commands.length})`, { level: 3 });
		const listEl = createDiv({ cls: 'btn-hc-list' });
		const renderList = () => {
			listEl.empty();
			const matches = searchCommands(commands, this.commandQuery, new Set(cleanIds(s.hiddenIds)), this.commandFilter);
			if (matches.length === 0) listEl.createDiv({ cls: 'btn-hc-empty', text: 'No matching commands.' });
			for (const command of matches.slice(0, MAX_COMMANDS_SHOWN)) {
				this.renderCommandRow(listEl, command.name, command.id, false, feature.isHidden(command.id));
			}
			if (matches.length > MAX_COMMANDS_SHOWN) {
				listEl.createDiv({ cls: 'btn-hc-empty', text: `Showing ${MAX_COMMANDS_SHOWN} of ${matches.length}. Type to narrow it down.` });
			}
		};
		new Setting(allEl)
			.addSearch(search => search.setPlaceholder('Search commands or plugins...').setValue(this.commandQuery)
				.onChange(v => { this.commandQuery = v; renderList(); }))
			.addDropdown(dd => dd
				.addOptions({ all: 'All', visible: 'Shown', hidden: 'Hidden' })
				.setValue(this.commandFilter)
				.onChange(v => { this.commandFilter = v as CommandFilter; renderList(); }));
		allEl.appendChild(listEl);
		renderList();
	}

	/** One command with its ID and a hide/unhide (or remove) button. */
	private renderCommandRow(parent: HTMLElement, name: string, id: string, notLoaded: boolean, isHidden: boolean): void {
		const feature = this.plugin.features.hideCommands;
		const row = parent.createDiv({ cls: 'btn-hc-row' });
		row.toggleClass('is-hidden-command', isHidden);
		const text = row.createDiv({ cls: 'btn-hc-text' });
		const nameEl = text.createDiv({ cls: 'btn-hc-name', text: name });
		if (notLoaded) nameEl.createSpan({ cls: 'btn-hc-badge', text: 'Not loaded' });
		if (!notLoaded) text.createDiv({ cls: 'btn-hc-id', text: id });
		const label = notLoaded ? 'Remove' : isHidden ? 'Unhide' : 'Hide';
		row.createEl('button', { text: label }).addEventListener('click', () => {
			void (isHidden ? feature.unhide(id) : feature.hide([id])).then(() => this.redraw());
		});
	}

	private renderNestedProperties(el: HTMLElement): void {
		const s = this.plugin.settings.nestedProperties;
		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'Click the triangle or the grey summary to open a nested property. Right-click an entry, or click its icon, to change its type, cut, copy, paste or remove it.',
		});
		new Setting(el).setName('Levels shown open')
			.setDesc('How many levels of a nested property are open when a note is shown.')
			.addDropdown(dd => {
				dd.addOption('0', 'None (all collapsed)');
				for (let level = 1; level <= 5; level++) dd.addOption(String(level), String(level));
				dd.setValue(String(s.expandLevel)).onChange(v => { s.expandLevel = Number(v); void this.save('nestedProperties'); });
			});
	}

	private renderBulkProperties(el: HTMLElement, more: HTMLElement): void {
		const s = this.plugin.settings.bulkProperties;
		const save = () => this.save('bulkProperties');

		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'Right-click a folder, or select several notes in the file explorer and right-click them, then choose "Add or change properties" or "Remove properties".',
		});
		new Setting(el).setName('If a note already has the property')
			.setDesc('The default when adding properties; you can change it in the form each time.')
			.addDropdown(dd => dd
				.addOptions({ ignore: 'Leave it as it is', overwrite: 'Replace its value', append: 'Add to its list of values' })
				.setValue(s.existingMode).onChange(v => {
					s.existingMode = v as typeof s.existingMode;
					this.app.saveLocalStorage(BULK_MODE_KEY, null);
					void save();
				}));
		new Setting(el).setName('Include subfolders')
			.setDesc('When working on a folder, also change the notes in the folders inside it.')
			.addToggle(t => t.setValue(s.includeSubfolders).onChange(v => { s.includeSubfolders = v; void save(); }));
		new Setting(more).setName('List separator')
			.setDesc('Typing this between values in a text property makes it a list.')
			.addText(t => t.setPlaceholder(',').setValue(s.delimiter).onChange(v => {
				s.delimiter = v || DEFAULT_SETTINGS.bulkProperties.delimiter;
				void save();
			}));
	}

	private renderFrontmatterCleaner(el: HTMLElement, more: HTMLElement): void {
		const s = this.plugin.settings.frontmatterCleaner;
		const save = (redraw = false) => this.save('frontmatterCleaner', redraw);

		el.createDiv({
			cls: 'setting-item-description btn-settings-note',
			text: 'Commands: "Clean properties of current file" opens the list; "Delete empty properties of current file" removes blank ones without asking.',
		});
		new Setting(el).setName('Keep a record by default')
			.setDesc('Pre-check "keep a record" when the list opens: deleted properties are written into the note\'s text instead of discarded.')
			.addToggle(t => t.setValue(s.keepRecordByDefault).onChange(v => { s.keepRecordByDefault = v; void save(); }));
		new Setting(more).setName('Record format')
			.addDropdown(dd => dd
				.addOptions({ table: 'Markdown table', colon: 'property: value', dataview: 'property:: value' })
				.setValue(s.recordFormat).onChange(v => {
					s.recordFormat = v as typeof s.recordFormat;
					this.app.saveLocalStorage(CLEANER_RECORD_KEY, null);
					void save();
				}));
		new Setting(more).setName('Record location')
			.addDropdown(dd => dd
				.addOptions({ top: 'Top of note', bottom: 'Bottom of note', heading: 'Under a heading' })
				.setValue(s.recordLocation).onChange(v => {
					s.recordLocation = v as typeof s.recordLocation;
					this.app.saveLocalStorage(CLEANER_RECORD_KEY, null);
					void save(true);
				}));
		if (s.recordLocation === 'heading') {
			new Setting(more).setName('Heading text')
				.setDesc('Created if the note doesn\'t have it yet.')
				.addText(t => t.setValue(s.headingText).onChange(v => {
					s.headingText = v.trim() || DEFAULT_SETTINGS.frontmatterCleaner.headingText;
					void save();
				}));
			new Setting(more).setName('Heading level')
				.addDropdown(dd => {
					for (let level = 1; level <= 6; level++) dd.addOption(String(level), `H${level}`);
					dd.setValue(String(s.headingLevel)).onChange(v => { s.headingLevel = Number(v); void save(); });
				});
		}
	}

	private renderScrollButtons(el: HTMLElement, more: HTMLElement): void {
		const s = this.plugin.settings.scrollButtons;
		const save = (redraw = false) => this.save('scrollButtons', redraw);
		const iconSetting = (name: string, desc: string, on: boolean, setOn: (v: boolean) => void, icon: string, setIcon: (v: string) => void, fallback: string) => {
			new Setting(el).setName(name).setDesc(desc)
				.addText(t => t.setPlaceholder(fallback).setValue(icon).onChange(v => { setIcon(v.trim() || fallback); void save(); }))
				.addToggle(t => t.setValue(on).onChange(v => { setOn(v); void save(); }));
		};
		const d = DEFAULT_SETTINGS.scrollButtons;
		iconSetting('Scroll to top', 'Icon name, and whether to show the button.', s.showTop, v => { s.showTop = v; }, s.iconTop, v => { s.iconTop = v; }, d.iconTop);
		iconSetting('Scroll to bottom', 'Icon name, and whether to show the button.', s.showBottom, v => { s.showBottom = v; }, s.iconBottom, v => { s.iconBottom = v; }, d.iconBottom);
		iconSetting('Scroll to cursor', 'Only shown while editing.', s.showCursor, v => { s.showCursor = v; }, s.iconCursor, v => { s.iconCursor = v; }, d.iconCursor);
		new Setting(more).setName('Show tooltips')
			.addToggle(t => t.setValue(s.showTooltips).onChange(v => { s.showTooltips = v; void save(); }));
		new Setting(more).setName('Button size')
			.addSlider(sl => sl.setLimits(0.6, 2, 0.1).setValue(s.size).setDynamicTooltip()
				.onChange(v => { s.size = v; void save(); }))
			.addExtraButton(b => b.setIcon('reset').setTooltip('Reset').onClick(() => { s.size = d.size; void save(true); }));
		new Setting(el).setName('Position')
			.setDesc('Which side of the note the buttons sit on.')
			.addDropdown(dd => dd
				.addOptions({ right: 'Bottom right', left: 'Bottom left' })
				.setValue(s.side).onChange(v => { s.side = v as typeof s.side; void save(); }));
		new Setting(more).setName('Distance from the bottom')
			.setDesc('In pixels. Raise it if the buttons overlap the status bar.')
			.addSlider(sl => sl.setLimits(0, 200, 2).setValue(s.offsetBottom).setDynamicTooltip()
				.onChange(v => { s.offsetBottom = v; void save(); }))
			.addExtraButton(b => b.setIcon('reset').setTooltip('Reset').onClick(() => { s.offsetBottom = d.offsetBottom; void save(true); }));
		new Setting(more).setName('Distance from the side')
			.setDesc('In pixels.')
			.addSlider(sl => sl.setLimits(0, 200, 2).setValue(s.offsetSide).setDynamicTooltip()
				.onChange(v => { s.offsetSide = v; void save(); }))
			.addExtraButton(b => b.setIcon('reset').setTooltip('Reset').onClick(() => { s.offsetSide = d.offsetSide; void save(true); }));
		if (this.app.plugins.getPlugin('surfing')) {
			new Setting(el).setName('Also on web pages')
				// eslint-disable-next-line obsidianmd/ui/sentence-case -- names of other plugins and apps are proper nouns
				.setDesc('Show the top and bottom buttons on web pages opened with the Surfing plugin.')
				.addToggle(t => t.setValue(s.includeWebPages).onChange(v => { s.includeWebPages = v; void save(); }));
		}
	}

	private renderPinnedIcons(el: HTMLElement, more: HTMLElement): void {
		const feature = this.plugin.features.pinnedIcons;
		const s = this.plugin.settings.pinnedIcons;
		const save = (redraw = false) => this.save('pinnedIcons', redraw);

		new Setting(el).setName('Shrink pinned tabs')
			.setDesc('Show pinned tabs as just an icon. The icon rules below only apply while this is on.')
			.addToggle(t => t.setValue(s.shrinkPinnedTabs).onChange(v => { s.shrinkPinnedTabs = v; void save(true); }));
		if (!s.shrinkPinnedTabs) return;

		new Setting(more).setName('Pinned tab width')
			.setDesc('In pixels. 40 fits just the icon.')
			.addSlider(sl => sl.setLimits(32, 200, 4).setValue(s.pinnedTabWidth).setDynamicTooltip()
				.onChange(v => { s.pinnedTabWidth = v; void save(); }))
			.addExtraButton(b => b.setIcon('reset').setTooltip('Reset').onClick(() => {
				s.pinnedTabWidth = DEFAULT_SETTINGS.pinnedIcons.pinnedTabWidth;
				void save(true);
			}));
		new Setting(more).setName('Icon for tabs without a rule')
			.addToggle(t => t.setValue(s.showDefaultIcon).onChange(v => { s.showDefaultIcon = v; void save(true); }));
		if (s.showDefaultIcon) {
			const setting = new Setting(more).setName('Default icon')
				.setDesc('Leave empty for the pin icon.')
				.addText(t => t.setPlaceholder('📌').setValue(s.defaultIcon).onChange(v => { s.defaultIcon = v.trim(); void save(); }))
				.addExtraButton(b => b.setIcon('smile').setTooltip('Pick icon').onClick(() => {
					feature.openIconPicker(icon => { s.defaultIcon = icon; void save(true); });
				}));
			setting.controlEl.addClass('btn-settings-inline');
		}
		new Setting(more).setName('Read the icon from frontmatter')
			.setDesc('A frontmatter property overrides every rule.')
			.addToggle(t => t.setValue(s.readFrontmatter).onChange(v => { s.readFrontmatter = v; void save(true); }));
		if (s.readFrontmatter) {
			new Setting(more).setName('Frontmatter property')
				.addText(t => t.setValue(s.frontmatterProperty).onChange(v => {
					s.frontmatterProperty = v.trim() || DEFAULT_SETTINGS.pinnedIcons.frontmatterProperty;
					void save();
				}));
		}

		const rulesEl = this.heading(el, 'feature/pinnedIcons/rules', 'Icon rules', { level: 3, desc: 'The first matching rule wins.' });
		const add = (type: Parameters<typeof s.rules.unshift>[0]['type'], match: string, icon: string) => {
			s.rules.unshift({ type, match, icon });
			void save(true);
		};
		new Setting(rulesEl)
			.addButton(b => b.setButtonText('File').onClick(() => new FilePickerModal(this.app, f => add('exact', f.basename, '📌')).open()))
			.addButton(b => b.setButtonText('Folder').onClick(() => new FolderPickerModal(this.app, f => add('folder', f.path, '📁')).open()))
			.addButton(b => b.setButtonText('Pattern').onClick(() => new PatternEditorModal(this.app, 'starts-with', '', (type, p) => add(type, p, '📝')).open()))
			.addButton(b => b.setButtonText('Tag').onClick(() => new TagPickerModal(this.app, tag => add('tag', tag, '🏷️')).open()));

		if (s.rules.length === 0) {
			rulesEl.createDiv({ cls: 'btn-muted btn-settings-empty', text: 'No rules yet.' });
			return;
		}

		const files = this.app.vault.getMarkdownFiles().map(f => feature.fileInfo(f));
		const list = rulesEl.createDiv({ cls: 'btn-rule-list' });
		s.rules.forEach((rule, i) => {
			const item = list.createDiv({ cls: 'btn-rule' });
			const setting = new Setting(item);
			const name = createFragment();
			renderIcon(name.createSpan({ cls: 'btn-rule-icon' }), rule.icon);
			name.createSpan({ cls: rule.type === 'regex' ? 'btn-rule-match is-regex' : 'btn-rule-match', text: rule.match || '(empty)' });
			name.createSpan({ cls: 'btn-rule-type', text: RULE_TYPE_LABELS[rule.type] });
			setting.setName(name);

			const matching = files.filter(f => ruleMatches(rule, f)).length;
			const conflicts = findConflicts(s.rules, i, files);
			const desc = createFragment();
			desc.appendText(`Matches ${matching} file${matching === 1 ? '' : 's'}`);
			if (conflicts.length > 0) {
				const warn = desc.createSpan({ cls: 'btn-rule-conflict' });
				setIcon(warn.createSpan(), 'alert-triangle');
				const winners = [...new Set(conflicts.map(c => c.winner + 1))].map(n => `#${n}`).join(', ');
				warn.appendText(` ${conflicts.length} matched by earlier rule ${winners}`);
			}
			setting.setDesc(desc);

			setting
				.addExtraButton(b => b.setIcon('smile').setTooltip('Change icon').onClick(() => {
					feature.openIconPicker(icon => { rule.icon = icon; void save(true); });
				}))
				.addExtraButton(b => b.setIcon('pencil').setTooltip('Edit').onClick(() => {
					const done = (match: string) => { rule.match = match; void save(true); };
					if (rule.type === 'folder') new FolderPickerModal(this.app, f => done(f.path)).open();
					else if (rule.type === 'tag') new TagPickerModal(this.app, done).open();
					else new PatternEditorModal(this.app, rule.type, rule.match, (type, p) => { rule.type = type; done(p); }).open();
				}))
				.addExtraButton(b => b.setIcon('chevron-up').setTooltip('Move up').setDisabled(i === 0).onClick(() => {
					[s.rules[i - 1], s.rules[i]] = [s.rules[i], s.rules[i - 1]];
					void save(true);
				}))
				.addExtraButton(b => b.setIcon('chevron-down').setTooltip('Move down').setDisabled(i === s.rules.length - 1).onClick(() => {
					[s.rules[i + 1], s.rules[i]] = [s.rules[i], s.rules[i + 1]];
					void save(true);
				}))
				.addExtraButton(b => b.setIcon('trash').setTooltip('Delete').onClick(() => {
					s.rules.splice(i, 1);
					void save(true);
				}));
		});
	}
}

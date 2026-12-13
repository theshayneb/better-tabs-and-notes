# Better Tabs and Notes: notes for Claude Code

An Obsidian plugin that combines Home tab, Open Tab Settings, Mononote, Edit
mode switch, Pinned Daily Notes, Pinned Tabs Customizer, Scroll to Top, Frontmatter Cleaner, Multi Properties, Tag Wrangler (rename and merge only), Frontmatter Markdown Links and Nested Properties (both in part), Pinned Notes Menu (itself Pinned Notes and Ribbon Divider), Task Sweeper, PopNote, Trash Explorer (emptying only), ClickEdit and Broken Link Repair. The owner is the
only user.

## Workflow

- Push finished, checked work straight to `main`. No pull requests, no asking first.
- Every change that ships gets a new patch version (0.0.x) and a GitHub release:
  1. Bump the version in `manifest.json`, `package.json` and `package-lock.json` (the top-level `version` and `packages[""].version`), and add it to the top of `versions.json` mapped to `manifest.json`'s `minAppVersion`.
  2. Add a `## [x.y.z] - YYYY-MM-DD` entry at the top of `CHANGELOG.md`. The release workflow uses it as the release notes and fails without it.
  3. Commit and push to `main`, then publish the release with `.github/workflows/release.yml`, which builds the plugin and attaches `main.js`, `manifest.json` and `styles.css`. Either push the tag `x.y.z` (no `v` prefix) pointing at that commit, or, where tag pushes are blocked (cloud sessions), run the "Release Plugin" workflow on `main` with the input `version: x.y.z`; it creates the tag itself.
  4. Tell the owner the version number. Don't give them git commands; they use the GitHub web interface.
- Never reuse a version number that was already tagged or released.

## Checks before pushing

```
npm run lint        # eslint + tsc
npm run lint:css
npm test
npm run build
```

`npm install` needs `legacy-peer-deps` (set in `.npmrc`) because
eslint-plugin-obsidianmd pins an older `obsidian` peer.

## Things to know

- Each feature is a `Feature` (a `Component`) in `src/features/<name>/`. `main.ts` adds it as a child while it's enabled, so anything registered with `this.register*` is cleaned up when it's turned off. Commands are registered once and hidden while their feature is off.
- Views and code block processors must be registered by the plugin itself (see `HomeTabFeature.registerPluginParts`).
- Settings live in `data.json`, one section per feature, merged over the defaults by `mergeSettings`. Add new settings to `settings.ts` with a default.
- UI text must be sentence case (eslint-plugin-obsidianmd). Plugin names are proper nouns; disable the rule on that line with a reason.
- `src/types.d.ts` lists the undocumented Obsidian internals in use. Check them first when an Obsidian update breaks something.
- The tab behaviour feature monkey-patches `Workspace.getLeaf`, `getUnpinnedLeaf`, `WorkspaceLeaf.openFile` and `Keymap.isModEvent`. Code that must open a file in one specific tab (e.g. the pinned daily note) wraps it in `withoutDedupe` from `src/shared/openFlags.ts`.
- Don't give subclasses of Obsidian classes members that may clash with undocumented internals; use a `pw` prefix (as in `leaf.pwBtn`).
- Keep logic that doesn't need Obsidian in plain modules (`rules.ts`, `searchIndex.ts`, `dailyNotePaths.ts`, `modes.ts`, `overrides.ts`, `bulkLogic.ts`, `tagLogic.ts`, `linkParse.ts`, `nestedValues.ts`, `hideLogic.ts`, `linkIconRules.ts`, `templateLogic.ts`, `pinnedNotesLogic.ts`, `sweepLogic.ts`, `noteRank.ts`, `floatingState.ts`, `layoutGuard.ts`, `trashLogic.ts`, `duplicateLogic.ts`, `clickLogic.ts`, `brokenLinks/links/*`, `brokenLinks/aliases/entries.ts`, `brokenLinks/ignored.ts`, `shared/editLog.ts`) and test it in `tests/`.
- Links in properties and nested properties patch the Properties panel's widgets (`app.metadataTypeManager`, declared in `src/types.d.ts`) and add entries to `metadataCache` `frontmatterLinks`. If properties look wrong after an Obsidian update, check those first.
- Hide commands must never unregister, remove or disable a command: it only filters lists (the command palette plugin's `getCommands` and its modal's `getSuggestions`, or `app.commands.listCommands` for "everywhere"). `tests/hideCommandsFeature.test.ts` checks this with a stand-in for Obsidian.
- Link icons registers a markdown post processor and a CodeMirror editor extension once, from `main.ts` (`registerPluginParts`); both do nothing while the feature is off. `@codemirror/*` are dev dependencies for types only, pinned to the versions `obsidian` expects; esbuild keeps them external.
- Property templates adds its buttons after the Properties panel's `.metadata-add-button` and a dropdown button at the start of each `.metadata-property[data-property-key]` row's `.metadata-property-value` that has values to pick from. It works on the panel's DOM, not Obsidian's property widgets, and re-adds them on `metadataCache` `changed`, workspace events and a `MutationObserver` on the workspace (which ignores its own elements, so it can't loop). Values to pick from come from the note's matching rules (`optionsFor`: first rule with values), else the vault-wide `choices`; `mergeSettings` moved pre-0.0.34 vault-wide values into the rules once (`optionsInRules`). Picking a value writes it with `processFrontMatter`. Properties a rule hides get the `btn-pt-hidden` class on their row (only a class, so the observer, which watches child lists, isn't triggered). Its rules reuse pinned tab icons' `ruleMatches` and `fileInfo`.
- A feature's `onSettingsChange` runs on every keystroke in its settings. Don't redraw open notes there while `plugin.settingsOpen` is true (it takes the cursor out of the settings field); set a flag and redraw in `onSettingsClosed`, as property templates, link icons and nested properties do.
- Pinned notes adds one ribbon icon per note and divider. Obsidian identifies ribbon icons by `<plugin id>:<title>`, so titles are made unique by `ribbonTitles`, keeping this plugin's other ribbon titles (`OTHER_RIBBON_TITLES` in `pinnedNotes.ts`) free; add new ribbon icon titles there. Icons are removed with the undocumented `workspace.leftRibbon.removeRibbonAction` (declared in `src/types.d.ts`, guarded) so changes show without a restart. Notes open with `workspace.openLinkText`, so tab behaviour applies. Following renames is automatic work (Sync replays renames on every device): background device only, after Sync settles, re-checked afterwards. Dividers keep the classes `pnm-ribbon-divider`, `ribbon-divider` and `ribbon-divider-<id>` for the owner's CSS snippets.
- Task sweeper registers a CodeMirror editor extension once, from `main.ts` (`registerPluginParts`), that does nothing while the feature or auto sweep is off. It only edits the open note right after a hand edit (a task checked off) or the command, so it runs on every device; its own edits carry an annotation and undo/redo never sweep.
- Floating note (PopNote) is desktop only and uses Electron's undocumented remote module (`floatingNative.ts`: global shortcut, tray, pin, opacity, bounds; every call feature-checked, failures turn off just that part). Its layout guard (`layoutGuard.ts`, wraps `workspace.getLayout`/`setLayout` to drop tabs marked `popnote-owned-v1:`) is installed in `main.ts` before the first `await`, as the original requires, so it sees the layout restored at startup; don't move it after `loadData`. Its window opens notes inside `withoutDedupe`, or tab behaviour would send them to an existing tab. All its state (note, bounds, pin, opacity, shortcut, tray) is per computer in local storage, never data.json. `@electron/remote` is external in esbuild. Its tests are PopNote's own, ported as is.
- Duplicate notes registers an item view and a Bases view type (`registerBasesView`, Obsidian 1.10+, feature-checked) from `main.ts` (`registerPluginParts`); both show a message while the feature is off. Matching is in `duplicateLogic.ts` (stems without copy numbers, then nearly equal stems by bounded edit distance). Ignored groups are a synced `set` in `ITEM_LISTS`.
- Click to edit registers a markdown post processor (to map clicks back to note lines) from `main.ts` (`registerPluginParts`), and click/keydown listeners on each markdown view's container while on. Escape is left alone when it closes a `.suggestion-container` (Obsidian closes the list before the key reaches the note, so a MutationObserver notes when one was removed; `escapeSwitchesToReading`) or Vim mode is on. Don't check `defaultPrevented`: Obsidian sets it on every Escape in the editor.
- Broken links (Broken Link Repair, without its provider API) registers three views from `main.ts` (`registerPluginParts`) that show a message while the feature is off. Notes only change on a confirmed repair or alias change (`vault.process`, `processFrontMatter`, each link checked against what was listed). Ignored lists are synced sets in `ITEM_LISTS`; following renames in them is background-device work after Sync settles. Its ribbon title is in pinned notes' `OTHER_RIBBON_TITLES`. Its original tests are ported as they are (`tests/brokenLinks.*`, typed through `tests/node-assert.d.ts`).
- Sync safety (the owner has an always-on desktop plus a phone and tablet that sync rarely; Sync merges data.json per top-level key, last saver wins):
  - `saveSettings` diffs the settings against the last load/save and records each change in an edit log (`src/shared/editLog.ts`) with the edit time. It writes data.json only if something changed. The log is kept in local storage and in data.json (`editLog`); on load and `onExternalSettingsChange` the newest edit per setting is laid over the stored settings. Lists in `ITEM_LISTS` merge per item by their `id` (added by `ensureIds`). New settings fields need nothing extra; a new list that devices edit separately should go in `ITEM_LISTS` with ids.
  - Never write data.json as a side effect of using the plugin. Per-device and UI state (recent notes, recent icons, remembered choices, start page, background switch) goes in local storage via `src/shared/deviceMemory.ts`.
  - Automatic writes (creating notes, repairing data.json) run only when `runsBackgroundTasks` is on (local storage, default desktop) and after `plugin.syncWatcher.waitUntilSettled()` (`src/shared/syncSettle.ts`: a quiet minute, core Sync not `syncing`; its status is undocumented and guarded). The daily note's choices are `dailyStep` in `dailyNotePaths.ts`; tests in `tests/syncSafety.test.ts` and `tests/dailyNoteSync.test.ts`.
- The plugin is GPL-3.0 because one original plugin is; keep `NOTICE.md` up to date when porting more code from elsewhere.

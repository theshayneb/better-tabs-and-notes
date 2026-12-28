import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => ({ Platform: { isDesktopApp: true } }));
const { backgroundSetting, storedBackgroundSetting, runsBackgroundTasks, setRunsBackgroundTasks } = await import('../src/shared/deviceMemory');

/** Like Obsidian's local storage: a falsy value clears the entry. */
function fakeApp() {
	const store = new Map<string, string>();
	return {
		store,
		loadLocalStorage: (k: string): unknown => (store.has(k) ? JSON.parse(store.get(k)!) : null),
		saveLocalStorage: (k: string, v: unknown) => { if (v) store.set(k, JSON.stringify(v)); else store.delete(k); },
	};
}

describe('run background tasks on this device', () => {
	it('turning it off on a computer sticks, even though storage drops false', () => {
		const app = fakeApp();
		expect(runsBackgroundTasks(app as never)).toBe(true);
		setRunsBackgroundTasks(app as never, false);
		expect(runsBackgroundTasks(app as never)).toBe(false);
		setRunsBackgroundTasks(app as never, true);
		expect(runsBackgroundTasks(app as never)).toBe(true);
		expect(app.store.size).toBe(0);
	});

	it('reads the stored words and older true/false, else the default', () => {
		expect(backgroundSetting('off', true)).toBe(false);
		expect(backgroundSetting('on', false)).toBe(true);
		expect(backgroundSetting(false, true)).toBe(false);
		expect(backgroundSetting(true, false)).toBe(true);
		expect(backgroundSetting(null, true)).toBe(true);
		expect(backgroundSetting('nonsense', false)).toBe(false);
	});

	it('stores nothing for the default, else a word', () => {
		expect(storedBackgroundSetting(true, true)).toBeNull();
		expect(storedBackgroundSetting(false, true)).toBe('off');
		expect(storedBackgroundSetting(true, false)).toBe('on');
	});
});

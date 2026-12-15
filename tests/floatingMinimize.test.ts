import { describe, expect, it, vi } from 'vitest';

// Minimizing Obsidian's main window when a note is sent to the floating note.
const env = vi.hoisted(() => ({ notices: [] as string[] }));
vi.mock('obsidian', () => ({
	Notice: class { constructor(message: string) { env.notices.push(message); } },
	Platform: { isLinux: false, isMacOS: false },
}));
const { FloatingNative } = await import('../src/features/floatingNote/floatingNative');
const { cleanState } = await import('../src/features/floatingNote/floatingState');

function setup(options: { noMinimize?: boolean } = {}) {
	env.notices.length = 0;
	const mainDoc = { title: 'Obsidian' };
	const popDoc = { title: 'note' };
	const makeWindow = (id: number, doc: { title: string }) => ({
		id, minimized: false, getTitle: () => doc.title, isDestroyed: () => false,
		minimize(this: { minimized: boolean }) { this.minimized = true; },
	});
	const main = makeWindow(1, mainDoc);
	const pop = makeWindow(2, popDoc);
	if (options.noMinimize) delete (main as { minimize?: unknown }).minimize;
	const remote = { BrowserWindow: { getAllWindows: () => [main, pop] } };
	const native = new FloatingNative(undefined, () => remote);
	return { native, main, pop, mainDoc, popDoc };
}

describe('floating note: minimize Obsidian', () => {
	it('minimizes the main window only, and leaves its title as it was', () => {
		const t = setup();
		expect(t.native.bind(t.popDoc as unknown as Document, () => true)).toBe(true);
		expect(t.native.minimizeWindowOf(t.mainDoc as unknown as Document)).toBe(true);
		expect(t.main.minimized).toBe(true);
		expect(t.pop.minimized).toBe(false);
		expect(t.mainDoc.title).toBe('Obsidian');
	});

	it('never minimizes the floating note itself', () => {
		const t = setup();
		t.native.bind(t.popDoc as unknown as Document, () => true);
		expect(t.native.minimizeWindowOf(t.popDoc as unknown as Document)).toBe(false);
		expect(t.pop.minimized).toBe(false);
	});

	it('a missing minimize turns off just that, with a notice', () => {
		const t = setup({ noMinimize: true });
		expect(t.native.minimizeWindowOf(t.mainDoc as unknown as Document)).toBe(false);
		expect(env.notices.some(n => n.includes('Minimize Obsidian'))).toBe(true);
		expect(t.native.bind(t.popDoc as unknown as Document, () => true)).toBe(true);
	});

	it('is on unless turned off on this computer', () => {
		expect(cleanState(null, { allSpaces: false }).minimizeMain).toBe(true);
		expect(cleanState({ minimizeMain: false }, { allSpaces: false }).minimizeMain).toBe(false);
	});
});

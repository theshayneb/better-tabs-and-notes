import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';

vi.mock('obsidian', () => ({ MarkdownView: class {}, Notice: class {} }));

let observers = 0;
class FakeElement {
	hidden = false;
	matches() { return true; }
	getAttribute() { return 'Star'; }
	hide() { this.hidden = true; }
	toggle(show: boolean) { this.hidden = !show; }
	toggleVisibility(show: boolean) { this.hidden = !show; }
}
Object.assign(globalThis, {
	HTMLElement: FakeElement,
	document: { body: {} },
	MutationObserver: class {
		observe() { observers++; }
		disconnect() { observers--; }
	},
});
const { isRecordingHeaders, pauseHeaderRecording, recordedHides, resumeHeaderRecording, setHeaderRecording } = await import('../src/shared/headerTrace');

const original = FakeElement.prototype.hide;
let app: App;
beforeEach(() => {
	pauseHeaderRecording();
	FakeElement.prototype.hide = original;
	const stored = new Map<string, unknown>();
	app = {
		loadLocalStorage: (key: string) => stored.get(key) ?? null,
		saveLocalStorage: (key: string, value: unknown) => { if (value) stored.set(key, value); else stored.delete(key); },
	} as unknown as App;
});

describe('recording what hides note header buttons', () => {
	it('touches nothing unless it was turned on', () => {
		resumeHeaderRecording(app);
		expect(FakeElement.prototype.hide).toBe(original);
		expect(observers).toBe(0);
		expect(recordedHides()[0]).toContain('wasn\'t recorded');
	});

	it('records once on, and still hides the button', () => {
		setHeaderRecording(app, true);
		const button = new FakeElement();
		button.hide();
		expect(button.hidden).toBe(true);
		expect(recordedHides().join()).toContain('"Star" by hide()');
	});

	it('carries on after a restart until it is turned off', () => {
		setHeaderRecording(app, true);
		pauseHeaderRecording();
		expect(FakeElement.prototype.hide).toBe(original);
		resumeHeaderRecording(app);
		expect(isRecordingHeaders()).toBe(true);
		expect(observers).toBe(1);

		setHeaderRecording(app, false);
		expect(FakeElement.prototype.hide).toBe(original);
		expect(observers).toBe(0);
		resumeHeaderRecording(app);
		expect(isRecordingHeaders()).toBe(false);
	});

	it('leaves a function another plugin wrapped since alone', () => {
		setHeaderRecording(app, true);
		const ours = FakeElement.prototype.hide;
		const theirs = function (this: FakeElement) { ours.call(this); };
		FakeElement.prototype.hide = theirs;
		setHeaderRecording(app, false);
		expect(FakeElement.prototype.hide).toBe(theirs);
		const button = new FakeElement();
		button.hide();
		expect(button.hidden).toBe(true);
	});
});

// Troubleshooting: record what hides buttons in note headers, and describe a header.

import { MarkdownView, Notice, type App, type Plugin } from 'obsidian';

interface HideRecord {
	time: string;
	label: string;
	how: string;
	stack: string;
}

const MAX_RECORDS = 15;
const records: HideRecord[] = [];

function record(el: Element, how: string): void {
	if (!(el instanceof HTMLElement) || !el.matches('.view-header .view-action')) return;
	const stack = (new Error().stack ?? '')
		.split('\n')
		.slice(2, 9)
		.map(line => line.trim())
		.join('\n    ');
	records.push({ time: new Date().toLocaleTimeString(), label: el.getAttribute('aria-label') ?? '', how, stack });
	if (records.length > MAX_RECORDS) records.shift();
}

type HideFn = (this: HTMLElement, ...args: unknown[]) => unknown;

/** Set while recording is on, so it carries on after a restart; on this device only. */
const RECORDING_KEY = 'better-tabs-and-notes:record-header-hides';

let stopRecording: (() => void) | null = null;

/**
 * Wrap the DOM helpers Obsidian and plugins use to hide elements, so that
 * hiding a note header button records who did it. Returns a cleanup function.
 */
function startRecording(): () => void {
	const proto = HTMLElement.prototype as unknown as Record<string, HideFn>;
	const wrapped: { name: string; original: HideFn; wrapper: HideFn }[] = [];
	let active = true;
	const wrap = (name: string, isHide: (args: unknown[]) => boolean) => {
		const original = proto[name];
		if (typeof original !== 'function') return;
		const wrapper: HideFn = function (this: HTMLElement, ...args: unknown[]) {
			if (active && isHide(args)) record(this, `${name}(${args.map(a => JSON.stringify(a)).join(', ')})`);
			return original.apply(this, args);
		};
		wrapped.push({ name, original, wrapper });
		proto[name] = wrapper;
	};
	wrap('hide', () => true);
	wrap('toggle', args => args[0] === false);
	wrap('toggleVisibility', args => args[0] === false);

	// Direct style.display = 'none'.
	const styleObserver = new MutationObserver(mutations => {
		for (const m of mutations) {
			const el = m.target;
			if (el instanceof HTMLElement && el.style.display === 'none') record(el, 'style display:none (set directly)');
		}
	});
	styleObserver.observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true });

	return () => {
		active = false;
		styleObserver.disconnect();
		// Another plugin may have wrapped these since: then ours stays underneath, doing nothing.
		for (const { name, original, wrapper } of wrapped) if (proto[name] === wrapper) proto[name] = original;
	};
}

export function isRecordingHeaders(): boolean {
	return stopRecording !== null;
}

/** Carries on recording after a restart, if it was turned on on this device. */
export function resumeHeaderRecording(app: App): void {
	if (app.loadLocalStorage(RECORDING_KEY) === 'on') stopRecording ??= startRecording();
}

/** Turns recording on or off on this device, until it's changed again. */
export function setHeaderRecording(app: App, on: boolean): void {
	app.saveLocalStorage(RECORDING_KEY, on ? 'on' : null);
	if (!on) {
		pauseHeaderRecording();
	} else if (!stopRecording) {
		records.length = 0;
		stopRecording = startRecording();
	}
}

/** Stops recording without forgetting that it's on, for when the plugin unloads. */
export function pauseHeaderRecording(): void {
	stopRecording?.();
	stopRecording = null;
}

/** What was recorded, for the report. */
export function recordedHides(): string[] {
	if (!isRecordingHeaders()) return ['What hides header buttons wasn\'t recorded. To record it, run "Record what hides note header buttons", restart Obsidian, then copy again.'];
	if (!records.length) return ['No header button was hidden by code while recording.'];
	return [
		'Header buttons hidden while recording, at most since Obsidian started (newest last):',
		...records.map(r => `- ${r.time} "${r.label}" by ${r.how}\n    ${r.stack}`),
	];
}

/** Where a stylesheet comes from: a file, a plugin, the theme or a snippet, as far as the page tells. */
function describeSheet(sheet: CSSStyleSheet): string {
	if (sheet.href) return decodeURIComponent(sheet.href.split('/').slice(-3).join('/'));
	const node = sheet.ownerNode;
	if (node instanceof HTMLElement) {
		const attrs = Array.from(node.attributes).map(a => `${a.name}="${a.value}"`).join(' ');
		const start = (node.textContent ?? '').trim().slice(0, 60).replace(/\s+/g, ' ');
		return `<${node.tagName.toLowerCase()}${attrs ? ` ${attrs}` : ''}> starting "${start}"`;
	}
	return 'unknown stylesheet';
}

/** CSS rules that hide `el`, with the stylesheet each comes from. */
function hidingRules(el: HTMLElement): string[] {
	const found: string[] = [];
	const visit = (rules: CSSRuleList, sheet: CSSStyleSheet) => {
		for (const rule of Array.from(rules)) {
			if (rule instanceof CSSStyleRule) {
				const hides = rule.style.display === 'none' || rule.style.visibility === 'hidden';
				let matches = false;
				try {
					matches = hides && el.matches(rule.selectorText);
				} catch {
					// Selector the browser can't test (e.g. pseudo-elements).
				}
				if (matches) found.push(`${rule.cssText.slice(0, 300)}\n      from ${describeSheet(sheet)}`);
				if (rule.cssRules?.length) visit(rule.cssRules, sheet);
			} else if ('cssRules' in rule) {
				visit((rule as CSSGroupingRule).cssRules, sheet);
			}
		}
	};
	for (const sheet of Array.from(document.styleSheets)) {
		try {
			visit(sheet.cssRules, sheet);
		} catch {
			// Stylesheets from other origins can't be read.
		}
	}
	return found;
}

/** Copy a description of the active note's header buttons, plus recorded hides; recording ends once copied. */
export async function copyHeaderReport(app: App, plugin: Plugin, extra: string[]): Promise<void> {
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) {
		new Notice('Open a note first.');
		return;
	}
	const header = view.containerEl.querySelector<HTMLElement>('.view-header');
	const actions = view.containerEl.querySelector<HTMLElement>('.view-header .view-actions');
	const lines = [
		`Better Tabs and Notes ${plugin.manifest.version}`,
		...extra,
		`Phone: ${document.body.hasClass('is-phone')}, mobile: ${document.body.hasClass('is-mobile')}`,
		`Header width: ${header?.clientWidth ?? '?'}px, buttons area: ${actions?.clientWidth ?? '?'}px visible of ${actions?.scrollWidth ?? '?'}px`,
		'Buttons, left to right:',
	];
	for (const el of Array.from(actions?.children ?? []) as HTMLElement[]) {
		const style = window.getComputedStyle(el);
		const hidden = style.display === 'none' || style.visibility === 'hidden';
		const inline = el.getAttribute('style');
		lines.push(`- "${el.getAttribute('aria-label') ?? ''}" [${Array.from(el.classList).join(' ')}]`
			+ `${hidden ? ` HIDDEN (display ${style.display}, visibility ${style.visibility})` : ''}`
			+ `${inline ? ` style="${inline}"` : ''} width ${el.offsetWidth}px`);
		if (hidden) {
			const rules = hidingRules(el);
			lines.push(rules.length ? rules.map(r => `    hidden by CSS: ${r}`).join('\n') : '    no CSS rule found that hides it');
		}
	}
	const recorded = isRecordingHeaders();
	lines.push('', ...recordedHides());

	const report = lines.join('\n');
	try {
		await navigator.clipboard.writeText(report);
		if (recorded) setHeaderRecording(app, false);
		new Notice(`Copied the note header buttons. Paste them into your message.${recorded ? ' Recording is off again.' : ''}`);
	} catch {
		console.warn(report);
		new Notice('Couldn\'t copy. The list is in the developer console.');
	}
}

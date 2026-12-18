// Fold the properties block of a note in reading view, the way a click on its heading does.
// Used by edit mode ("Fold properties in reading view") and click to edit (Escape).

import type { MarkdownView } from 'obsidian';

/** Retry delays while waiting for the properties block to render in reading view. */
const RETRY_MS = [150, 150, 300, 600];
/** Never fold the same note twice within this time: a second click mid-animation leaves it half open. */
const GUARD_MS = 2000;

const lastFold = new WeakMap<MarkdownView, { file: string; time: number }>();

function findPropertiesHeading(container: HTMLElement): HTMLElement | null {
	return container.querySelector<HTMLElement>('.metadata-properties-heading')
		?? container.querySelector<HTMLElement>('.collapse-indicator')?.parentElement
		?? null;
}

function describeElement(el: Element): string {
	return `<${el.tagName.toLowerCase()}${el.classList.length ? ` class="${Array.from(el.classList).join(' ')}"` : ''}>`;
}

/** The element and its first two levels of children, for the troubleshooting report. */
function describeTree(el: Element, depth = 0): string {
	const children = depth < 2 ? Array.from(el.children).slice(0, 6).map(c => describeTree(c, depth + 1)) : [];
	return `${describeElement(el)}${children.length ? ` [${children.join(', ')}]` : ''}`;
}

function isReading(view: MarkdownView): boolean {
	return (view.getState() as { mode?: string }).mode === 'preview';
}

/**
 * Once the reading view has rendered, fold its properties block by clicking Obsidian's own
 * "Properties" heading (never just adding the class: Obsidian wouldn't know, and the next
 * click would seem to do nothing). Does nothing if it's folded already, or if this note was
 * folded moments ago by another caller. `report` gets what happened, for troubleshooting.
 */
export function foldPropertiesInReading(view: MarkdownView, report?: (result: string) => void): void {
	const state = view.leaf.getViewState().state?.file;
	const file = typeof state === 'string' ? state : '';
	const last = lastFold.get(view);
	if (last && last.file === file && Date.now() - last.time < GUARD_MS) return;
	lastFold.set(view, { file, time: Date.now() });

	const attempt = (n: number) => {
		if (!isReading(view)) return;
		const container = view.containerEl.querySelector<HTMLElement>('.markdown-reading-view .metadata-container');
		if (!container) {
			// Not rendered yet.
			if (n + 1 < RETRY_MS.length) window.setTimeout(() => attempt(n + 1), RETRY_MS[n + 1]);
			return;
		}
		const heading = findPropertiesHeading(container);
		// Obsidian marks the heading as folded (and, in some versions, the block too).
		if (container.hasClass('is-collapsed') || heading?.hasClass('is-collapsed')) {
			report?.('already folded');
			return;
		}
		if (!heading) {
			report?.(`no heading found in ${describeTree(container)}`);
			return;
		}
		heading.click();
		const folded = container.hasClass('is-collapsed') || heading.hasClass('is-collapsed');
		report?.(`clicked ${describeElement(heading)}, folded: ${folded ? 'yes' : 'no'}`);
	};
	// Wait for the reading view to finish rendering before the first attempt.
	window.setTimeout(() => attempt(0), RETRY_MS[0]);
}

// Click to edit: where to put the cursor after a double-click in reading view.
// No Obsidian imports, so it can be unit-tested.
// Ported from ClickEdit by Paul Denni (MIT); see NOTICE.md.

/** Where a double-click landed, captured in reading view before switching. */
export interface TextAnchor {
	/** First line of the note the click maps to, or null if unknown. */
	line: number | null;
	/** Last line of the clicked block, to search for the selected word. */
	lastLine: number | null;
	blockText: string;
	selectedText: string;
}

/** The parts of Obsidian's editor this needs. */
export interface LineSource {
	lineCount(): number;
	getLine(line: number): string;
}

export function normalizeText(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

/**
 * The editor position that best matches the anchor. Preferably the clicked
 * block's lines in the note, on the double-clicked word if it's there, else the
 * start of the line; failing that, the first line that contains the selected
 * word or the clicked block's text.
 */
export function findAnchorPosition(editor: LineSource, anchor: TextAnchor): { line: number; ch: number } | null {
	const selected = anchor.selectedText.toLowerCase();
	const lineCount = editor.lineCount();
	if (lineCount === 0) return null;

	if (anchor.line !== null) {
		const lastIndex = lineCount - 1;
		const line = Math.min(Math.max(anchor.line, 0), lastIndex);
		const lastLine = Math.min(Math.max(anchor.lastLine ?? line, line), lastIndex);
		// The word may sit on a later line of the same block, as in a paragraph over several lines.
		if (selected) {
			for (let current = line; current <= lastLine; current++) {
				const ch = editor.getLine(current).toLowerCase().indexOf(selected);
				if (ch >= 0) return { line: current, ch };
			}
		}
		return { line, ch: 0 };
	}

	if (!anchor.blockText && !anchor.selectedText) return null;
	const block = anchor.blockText.toLowerCase();
	const blockStart = block.slice(0, 80);
	for (let line = 0; line < lineCount; line++) {
		const raw = editor.getLine(line);
		const normalized = normalizeText(raw).toLowerCase();
		if (!normalized) continue;
		if (selected && normalized.includes(selected)) return { line, ch: Math.max(raw.toLowerCase().indexOf(selected), 0) };
		if (block && (block.includes(normalized) || normalized.includes(blockStart))) return { line, ch: 0 };
	}
	return null;
}

/**
 * The note lines a clicked block covers, from its section's lines in the note and
 * the `data-line` offset of the clicked element (inside a list it counts from the
 * start of the list).
 */
export function clickedLines(section: { lineStart: number; lineEnd: number } | null, dataLine: string | null): { line: number | null; lastLine: number | null } {
	if (!section) return { line: null, lastLine: null };
	const offset = dataLine === null ? 0 : Number(dataLine);
	const line = section.lineStart + (Number.isFinite(offset) ? offset : 0);
	return { line: Math.min(line, section.lineEnd), lastLine: section.lineEnd };
}

/** An Escape this soon after a suggestion list closed was the Escape that closed it. */
export const POPUP_CLOSE_WINDOW_MS = 100;

/**
 * Whether Escape should switch to reading view. Not while typing with an input method, with
 * Vim key bindings (Escape leaves insert mode), or when it closes a suggestion list: Obsidian
 * closes the list before this sees the key, so a list closed a moment ago counts too.
 * (Obsidian marks every Escape in the editor as handled, so that can't be used.)
 */
export function escapeSwitchesToReading(state: { isComposing: boolean; vimMode: boolean; popupVisible: boolean; msSincePopupClosed: number }): boolean {
	if (state.isComposing || state.vimMode || state.popupVisible) return false;
	return state.msSincePopupClosed > POPUP_CLOSE_WINDOW_MS;
}

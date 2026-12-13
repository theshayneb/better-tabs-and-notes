// Broken links: rewriting a link's target or text. No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

import { targetName } from './parse';

/** How the destination note is written in each link style. */
export interface NewTarget {
	/** For wikilinks: name or path without extension (`Alex`, `People/Alex`). */
	wiki: string;
	/** For markdown links: path with extension (`Alex.md`, `People/Alex.md`). */
	markdown: string;
}

const WIKILINK = /^(!?\[\[)([^\]|#]*?)(#[^\]|]*?)?(\\?\|[\s\S]*)?(\]\])$/;
const MARKDOWN_LINK = /^(!?\[)([\s\S]*)(\]\()(<[^>]*>|\S*?)((?:\s+(?:"[^"]*"|'[^']*'))?\s*\))$/;

export interface RewriteOptions {
	/**
	 * Keep the old name as the visible text: `[[Barov]]` becomes `[[Barov von Zarovich|Barov]]`.
	 * Only for wikilinks without their own text, without a section and not embeds.
	 */
	keepText?: boolean;
	/** Write the text's bar as `\|`, needed inside a table. */
	escapePipe?: boolean;
}

/**
 * Change the note a link points to, as written in the document, keeping its style (wikilink
 * or markdown), section, visible text and an embed's `!`. Null if it isn't a recognisable link.
 */
export function rewriteLinkTarget(original: string, target: NewTarget, options: RewriteOptions = {}): string | null {
	const wiki = WIKILINK.exec(original);
	if (wiki) {
		const [, open, oldPath, subpath = '', display = '', close] = wiki;
		let text = display;
		const oldName = targetName(oldPath.trim());
		if (options.keepText && !display && !subpath && !open.startsWith('!') && oldName && oldName !== target.wiki) {
			text = `${options.escapePipe ? '\\|' : '|'}${oldName}`;
		}
		return `${open}${target.wiki}${subpath}${text}${close}`;
	}
	const markdown = MARKDOWN_LINK.exec(original);
	if (markdown) {
		const [, open, text, middle, destination, end] = markdown;
		const angled = destination.startsWith('<');
		const inner = angled ? destination.slice(1, -1) : destination;
		const hash = inner.indexOf('#');
		const subpath = hash < 0 ? '' : inner.slice(hash);
		const path = angled ? target.markdown : target.markdown.replace(/ /g, '%20');
		return `${open}${text}${middle}${angled ? `<${path}${subpath}>` : `${path}${subpath}`}${end}`;
	}
	return null;
}

/**
 * The target of a link Obsidian just generated (`[[People/Alex]]`, `[Alex](People/Alex.md)`),
 * already written the way the vault's link settings say, in both forms needed.
 */
export function targetFromGeneratedLink(generated: string): NewTarget | null {
	let path: string;
	const wiki = WIKILINK.exec(generated);
	const markdown = wiki ? null : MARKDOWN_LINK.exec(generated);
	if (wiki) {
		path = wiki[2];
	} else if (markdown) {
		const destination = markdown[4];
		const angled = destination.startsWith('<');
		const withoutSubpath = (angled ? destination.slice(1, -1) : destination).split('#')[0];
		path = withoutSubpath;
		if (!angled) {
			try {
				path = decodeURI(withoutSubpath);
			} catch {
				// Used as it is if it can't be decoded.
			}
		}
	} else {
		return null;
	}
	path = path.trim();
	if (!path) return null;
	const withoutExtension = /\.md$/i.test(path) ? path.slice(0, -3) : path;
	return { wiki: withoutExtension, markdown: `${withoutExtension}.md` };
}

/**
 * Replace a text inside a property value, which can be text, a list or a nested object.
 * Returns the new value and how many replacements were made.
 */
export function replaceInValue(value: unknown, search: string, replacement: string): { value: unknown; count: number } {
	if (typeof value === 'string') {
		const parts = value.split(search);
		return { value: parts.join(replacement), count: parts.length - 1 };
	}
	if (Array.isArray(value)) {
		let count = 0;
		const items = value.map(item => {
			const result = replaceInValue(item, search, replacement);
			count += result.count;
			return result.value;
		});
		return { value: items, count };
	}
	if (value && typeof value === 'object') {
		let count = 0;
		const copy: Record<string, unknown> = {};
		for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
			const result = replaceInValue(item, search, replacement);
			count += result.count;
			copy[key] = result.value;
		}
		return { value: copy, count };
	}
	return { value, count: 0 };
}

/**
 * The aliases list with one more. Takes whatever the property holds (nothing, a text or a
 * list). Null if the alias is already there, ignoring case.
 */
export function withAlias(existing: unknown, alias: string): string[] | null {
	const list = Array.isArray(existing)
		? existing.filter(item => item !== null && item !== undefined).map(item => String(item))
		: typeof existing === 'string' && existing.trim() ? [existing] : [];
	const wanted = alias.trim();
	if (!wanted || list.some(item => item.trim().toLowerCase() === wanted.toLowerCase())) return null;
	return [...list, wanted];
}

/**
 * The visible text the author wrote in a link: `the smith` in `[[Alex|the smith]]` or
 * `[the smith](Alex.md)`. Null if the link has no text of its own, or is an embed (where what
 * follows the bar is a size, not a text).
 */
export function linkDisplayText(original: string): string | null {
	if (original.startsWith('!')) return null;
	const wiki = WIKILINK.exec(original);
	if (wiki) {
		const display = wiki[4];
		if (!display) return null;
		return display.replace(/^\\?\|/, '').trim() || null;
	}
	const markdown = MARKDOWN_LINK.exec(original);
	if (markdown) return markdown[2].trim() || null;
	return null;
}

/** Change the visible text of a link that has one, leaving its target. Null if it has none. */
export function rewriteLinkDisplay(original: string, text: string): string | null {
	if (linkDisplayText(original) === null) return null;
	const wiki = WIKILINK.exec(original);
	if (wiki) {
		const [, open, path, subpath = '', display = '', close] = wiki;
		return `${open}${path}${subpath}${display.startsWith('\\') ? '\\|' : '|'}${text}${close}`;
	}
	const markdown = MARKDOWN_LINK.exec(original);
	if (markdown) {
		const [, open, , middle, destination, end] = markdown;
		return `${open}${text}${middle}${destination}${end}`;
	}
	return null;
}

/** A change of text at a place in the document. */
export interface TextEdit {
	start: number;
	end: number;
	/** The text that must be there now; if it isn't, the change is skipped. */
	expected: string;
	replacement: string;
}

export interface EditResult {
	text: string;
	applied: number;
	skipped: number;
}

/**
 * Apply several changes to a text. Each is applied only if the expected text is still at its
 * place, so a document that changed in the meantime isn't damaged.
 */
export function applyEdits(text: string, edits: TextEdit[]): EditResult {
	const ordered = [...edits].sort((a, b) => b.start - a.start);
	let result = text;
	let applied = 0;
	let skipped = 0;
	let limit = text.length;
	for (const edit of ordered) {
		const valid = edit.start >= 0 && edit.end <= limit && edit.start <= edit.end && text.slice(edit.start, edit.end) === edit.expected;
		if (!valid) {
			skipped++;
			continue;
		}
		result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
		limit = edit.start;
		applied++;
	}
	return { text: result, applied, skipped };
}

// Broken links: reading a link's target. No Obsidian imports, so it can be unit-tested.
// Ported from Broken Link Repair by Strakes99 (MIT); see NOTICE.md.

/**
 * Extensions of files that aren't notes: attachments Obsidian opens, and code, data and office
 * files often linked from a README or a guide. A fixed list rather than "any extension", so
 * notes with a dot in their name ("Dr. Strange", "Version 1.2", "Mr.Smith") aren't left out.
 */
const NON_NOTE_EXTENSIONS = new Set([
	'png', 'jpg', 'jpeg', 'gif', 'bmp', 'svg', 'webp', 'avif', 'ico', 'tif', 'tiff', 'heic',
	'mp3', 'wav', 'm4a', 'ogg', '3gp', 'flac', 'aac',
	'webm', 'mp4', 'mov', 'mkv', 'ogv', 'avi',
	'pdf', 'canvas', 'base',
	'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'css', 'scss', 'html', 'htm', 'xml',
	'yaml', 'yml', 'toml', 'ini', 'lock', 'sh', 'bat', 'ps1', 'py', 'rb', 'go', 'rs', 'java',
	'c', 'h', 'cpp', 'cs', 'php', 'lua', 'sql',
	'txt', 'csv', 'tsv', 'log', 'rtf',
	'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'epub',
	'zip', 'rar', '7z', 'gz', 'tar',
	'smap',
]);

export interface LinkTarget {
	/** Path or name of the note, without the section. */
	path: string;
	/** Section or block with its `#` (`#Section`, `#^block`), or empty. */
	subpath: string;
}

/** Split `Axel#Section` into path and section. */
export function splitLinktext(linktext: string): LinkTarget {
	const clean = linktext.replace(/\u00a0/g, ' ');
	const hash = clean.indexOf('#');
	if (hash < 0) return { path: clean.trim(), subpath: '' };
	return { path: clean.slice(0, hash).trim(), subpath: clean.slice(hash) };
}

/** Without a trailing `.md`. */
export function stripMdExtension(path: string): string {
	return /\.md$/i.test(path) ? path.slice(0, -3) : path;
}

/**
 * False if the path can't be a note in the vault: it points to an attachment or another kind
 * of file, or goes through a hidden folder (`.obsidian/…`), which Obsidian doesn't index.
 */
export function isNoteTarget(path: string): boolean {
	const segments = path.replace(/\\/g, '/').split('/');
	if (segments.some(segment => segment.startsWith('.') && segment !== '.' && segment !== '..')) return false;
	const match = /\.([a-z0-9]+)$/i.exec(path);
	return !match || !NON_NOTE_EXTENSIONS.has(match[1].toLowerCase());
}

/** The last part of the path, without folders or `.md`: the name the note would have. */
export function targetName(path: string): string {
	const withoutExtension = stripMdExtension(path);
	const slash = withoutExtension.lastIndexOf('/');
	return slash < 0 ? withoutExtension : withoutExtension.slice(slash + 1);
}

/** Key to group a target by: without `.md`, case or leading slashes. */
export function targetKey(path: string): string {
	return stripMdExtension(path).replace(/\\/g, '/').replace(/^\/+/, '').trim().toLowerCase();
}

/**
 * Where to create the note a broken link points to: at the link's own path if it has folders
 * (`Projects/Texas` → `Projects/Texas.md`), otherwise in `defaultFolder` (Obsidian's folder for
 * new notes; empty or "/" for the vault root).
 */
export function newNotePath(target: string, defaultFolder: string): string {
	const name = stripMdExtension(target.replace(/\\/g, '/').replace(/^\/+/, '').trim());
	if (name.includes('/')) return `${name}.md`;
	const folder = defaultFolder.replace(/^\/+|\/+$/g, '');
	return folder ? `${folder}/${name}.md` : `${name}.md`;
}

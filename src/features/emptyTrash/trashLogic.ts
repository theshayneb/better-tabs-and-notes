// Empty trash: count what's in Obsidian's .trash folder. No Obsidian imports, so it can be unit-tested.
// Based on Trash Explorer by Per Mortensen (MIT); see NOTICE.md.

/** The folder Obsidian moves deleted files to when "Deleted files" is set to "Move to Obsidian trash". */
export const TRASH_FOLDER = '.trash';

export interface Listing {
	files: string[];
	folders: string[];
}

/** The parts of Obsidian's file adapter used here. */
export interface TrashAdapter {
	exists(path: string): Promise<boolean>;
	list(path: string): Promise<Listing>;
}

/** How many files (in all subfolders) and folders the trash holds. */
export async function countTrash(adapter: TrashAdapter, root = TRASH_FOLDER): Promise<{ files: number; folders: number }> {
	const count = { files: 0, folders: 0 };
	if (!(await adapter.exists(root))) return count;
	const visit = async (path: string): Promise<void> => {
		const { files, folders } = await adapter.list(path);
		count.files += files.length;
		count.folders += folders.length;
		for (const folder of folders) await visit(folder);
	};
	await visit(root);
	return count;
}

/** "3 files and 1 folder", "1 file", "nothing". */
export function describeCount({ files, folders }: { files: number; folders: number }): string {
	const part = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
	if (!files && !folders) return 'nothing';
	if (!folders) return part(files, 'file');
	if (!files) return part(folders, 'empty folder');
	return `${part(files, 'file')} and ${part(folders, 'folder')}`;
}

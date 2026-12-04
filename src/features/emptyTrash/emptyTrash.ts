// Empty trash: permanently delete everything in Obsidian's .trash folder, by command
// or from the settings, after asking. Only on your say-so; nothing runs by itself.
// Based on Trash Explorer by Per Mortensen (MIT); see NOTICE.md.

import { Notice, type Command } from 'obsidian';
import { Feature } from '../../feature';
import { confirm } from '../../shared/confirm';
import { TRASH_FOLDER, countTrash, describeCount } from './trashLogic';

export class EmptyTrashFeature extends Feature {
	readonly id = 'emptyTrash';
	readonly name = 'Empty trash';

	override commands(): Command[] {
		return [{ id: 'empty-trash', name: 'Empty the .trash folder', icon: 'trash-2', callback: () => void this.emptyTrash() }];
	}

	/** What the trash holds now, e.g. "3 files and 1 folder". */
	async describe(): Promise<string> {
		return describeCount(await countTrash(this.app.vault.adapter));
	}

	/** Ask, then delete the .trash folder with everything in it. Returns whether it was emptied. */
	async emptyTrash(): Promise<boolean> {
		const { adapter } = this.app.vault;
		const count = await countTrash(adapter);
		if (!count.files && !count.folders) {
			new Notice('The trash is already empty.');
			return false;
		}
		const what = describeCount(count);
		if (!await confirm(this.app, `Permanently delete ${what} in the "${TRASH_FOLDER}" folder? This can't be undone.`, 'Empty trash')) return false;
		try {
			// Obsidian makes the folder again the next time something goes to the trash.
			await adapter.rmdir(TRASH_FOLDER, true);
		} catch (e) {
			console.error('Better Tabs and Notes: couldn\'t empty the trash', e);
			new Notice('Couldn\'t empty the trash; see the developer console.');
			return false;
		}
		new Notice(`Emptied the trash (${what}).`);
		return true;
	}
}

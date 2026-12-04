import { describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ notices: [] as string[], answer: true, asked: [] as string[] }));
vi.mock('obsidian', () => ({
	Component: class { register() {} registerEvent() {} registerDomEvent() {} },
	Notice: class { constructor(message: string) { env.notices.push(message); } },
}));
vi.mock('../src/shared/confirm', () => ({
	confirm: async (_app: unknown, message: string) => {
		env.asked.push(message);
		return env.answer;
	},
}));
const { countTrash, describeCount } = await import('../src/features/emptyTrash/trashLogic');
const { EmptyTrashFeature } = await import('../src/features/emptyTrash/emptyTrash');

/** A stand-in vault folder tree: folder path -> its files and subfolders. */
function vault(tree: Record<string, { files: string[]; folders: string[] }>) {
	const removed: string[] = [];
	const adapter = {
		exists: async (path: string) => path in tree,
		list: async (path: string) => tree[path],
		rmdir: async (path: string, recursive: boolean) => {
			if (!recursive) throw new Error('not empty');
			removed.push(path);
			for (const key of Object.keys(tree)) if (key === path || key.startsWith(`${path}/`)) delete tree[key];
		},
	};
	return { adapter, removed };
}

const fullTrash = () => ({
	'.trash': { files: ['.trash/a.md', '.trash/b.png'], folders: ['.trash/Old'] },
	'.trash/Old': { files: ['.trash/Old/c.md'], folders: ['.trash/Old/Empty'] },
	'.trash/Old/Empty': { files: [], folders: [] },
});

function setup(tree: Record<string, { files: string[]; folders: string[] }>, answer = true) {
	env.notices.length = 0;
	env.asked.length = 0;
	env.answer = answer;
	const v = vault(tree);
	const feature = new EmptyTrashFeature({ app: { vault: { adapter: v.adapter } } } as never);
	return { feature, ...v };
}

describe('empty trash: counting', () => {
	it('counts files in every subfolder', async () => {
		const { adapter } = vault(fullTrash());
		expect(await countTrash(adapter)).toEqual({ files: 3, folders: 2 });
		expect(await countTrash(vault({}).adapter)).toEqual({ files: 0, folders: 0 });
	});

	it('describes it in words', () => {
		expect(describeCount({ files: 3, folders: 2 })).toBe('3 files and 2 folders');
		expect(describeCount({ files: 1, folders: 0 })).toBe('1 file');
		expect(describeCount({ files: 0, folders: 1 })).toBe('1 empty folder');
		expect(describeCount({ files: 0, folders: 0 })).toBe('nothing');
	});
});

describe('empty trash: emptying', () => {
	it('asks first, then deletes the whole .trash folder', async () => {
		const t = setup(fullTrash());
		expect(await t.feature.emptyTrash()).toBe(true);
		expect(env.asked).toEqual(['Permanently delete 3 files and 2 folders in the ".trash" folder? This can\'t be undone.']);
		expect(t.removed).toEqual(['.trash']);
		expect(env.notices).toEqual(['Emptied the trash (3 files and 2 folders).']);
	});

	it('deletes nothing when you cancel', async () => {
		const t = setup(fullTrash(), false);
		expect(await t.feature.emptyTrash()).toBe(false);
		expect(t.removed).toEqual([]);
	});

	it('says so, without asking, when the trash is empty or missing', async () => {
		const trees: Record<string, { files: string[]; folders: string[] }>[] = [{}, { '.trash': { files: [], folders: [] } }];
		for (const tree of trees) {
			const t = setup(tree);
			expect(await t.feature.emptyTrash()).toBe(false);
			expect(env.asked).toEqual([]);
			expect(t.removed).toEqual([]);
			expect(env.notices).toEqual(['The trash is already empty.']);
		}
	});
});

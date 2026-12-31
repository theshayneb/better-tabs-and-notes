import { describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', () => {
	class Component {
		registerEvent(): void {}
		register(): void {}
	}
	class NullValue { static value = new NullValue(); toString() { return ''; } }
	class ToggleComponent {}
	return { Component, NullValue, ToggleComponent };
});
const { SplitGroupsFeature } = await import('../src/features/splitGroups/splitGroups');

const value = (text: string) => ({ toString: () => text, looseEquals: (o: unknown) => String(o) === text });
const list = (items: string[]) => ({ toString: () => items.join(', '), length: () => items.length, get: (i: number) => value(items[i]!) });

/** Stand-ins for the Bases internals the feature patches: a query result with `groupedData` and a controller. */
function setup() {
	class Group { constructor(public entries: unknown[], public key: unknown) {} hasKey() { return this.key !== null; } }
	class QueryResult {
		constructor(public config: unknown, public data: unknown[]) {}
		get groupedData() { return [new Group(this.data, value('joined'))]; }
	}
	const stored: Record<string, unknown> = {};
	class Config {
		groupBy = { property: 'note.category', direction: 'ASC' };
		groupOrder = null;
		get(key: string) { return stored[key]; }
		set(key: string, v: unknown) { stored[key] = v; }
		setGroupOrder(keys: unknown) { this.groupOrder = keys as null; }
	}
	class Controller { view: unknown; notifyView() {} }
	const originalGetter = Object.getOwnPropertyDescriptor(QueryResult.prototype, 'groupedData');
	const config = new Config();
	const entries = [
		{ name: 'A', getValue: () => list(['Finance', 'Business']) },
		{ name: 'B', getValue: () => list(['Finance']) },
	];
	const data = new QueryResult(config, entries);
	const view = { type: 'table', config, data, onDataUpdated: vi.fn() };
	const controller = Object.assign(new Controller(), { view });
	const registration = { factory: () => view };
	const bases = { getRegistrations: () => ({ table: registration }), registerView: vi.fn() };
	const app = {
		plugins: { enabledPlugins: new Set<string>() },
		internalPlugins: { getEnabledPluginById: (id: string) => id === 'bases' ? bases : null },
		metadataTypeManager: { getTypeInfo: () => ({ expected: { type: 'multitext' } }) },
		workspace: {
			onLayoutReady: (fn: () => void) => fn(),
			on: () => ({}),
			getLeavesOfType: () => [{ view: { controller } }],
		},
	};
	globalThis.window = { setTimeout: () => 0, clearTimeout: () => {} } as never;
	const feature = new SplitGroupsFeature({ app } as never);
	const groups = () => (data.groupedData as { key: unknown; entries: { name: string }[] }[])
		.map(g => `${String(g.key)}: ${g.entries.map(e => e.name).join(' ')}`);
	return { feature, config, groups, originalGetter, QueryResult, registration, app };
}

describe('split list groups', () => {
	it('leaves grouping alone until the view is switched on', () => {
		const { feature, groups } = setup();
		feature.onload();
		expect(groups()).toEqual(['joined: A B']);
		feature.onunload();
	});

	it('puts a note in one group per list item when the view is switched on', () => {
		const { feature, config, groups } = setup();
		feature.onload();
		config.set('splitListGroups', true);
		expect(groups()).toEqual(['Business: A', 'Finance: A B']);
		feature.onunload();
	});

	it('keeps a manual group order apart while split, so the joined order is kept', () => {
		const { feature, config } = setup();
		feature.onload();
		config.set('splitListGroups', true);
		config.setGroupOrder(['Finance', 'Business']);
		expect(config.groupOrder).toBe(null);
		expect(config.get('splitListGroupOrder')).toEqual(['Finance', 'Business']);
		feature.onunload();
	});

	it('puts everything back when turned off', () => {
		const { feature, config, groups, originalGetter, QueryResult, registration } = setup();
		const factory = registration.factory;
		feature.onload();
		config.set('splitListGroups', true);
		expect(registration.factory).not.toBe(factory);
		feature.onunload();
		expect(Object.getOwnPropertyDescriptor(QueryResult.prototype, 'groupedData')).toEqual(originalGetter);
		expect(registration.factory).toBe(factory);
		expect(groups()).toEqual(['joined: A B']);
	});

	it('does nothing while Bases Split Groups itself is on', () => {
		const { feature, config, groups, app } = setup();
		app.plugins.enabledPlugins.add('bases-split-groups');
		feature.onload();
		config.set('splitListGroups', true);
		expect(groups()).toEqual(['joined: A B']);
		feature.onunload();
	});
});

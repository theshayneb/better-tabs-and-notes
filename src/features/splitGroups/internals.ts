// Bases Split Groups by rcsaquino (MIT), ported as it is; see NOTICE.md.
// The undocumented Bases internals it patches.
import type { App, BasesViewConfig, BasesViewRegistration } from "obsidian";
import type { EntryLike, GroupLike, ValueLike } from "./grouping";

export interface InternalGroupBy {
  property: string;
  direction: string;
}

export interface InternalViewConfig extends BasesViewConfig {
  groupBy: InternalGroupBy | null;
  groupOrder?: unknown[] | null;
  setGroupOrder(keys: unknown[] | null): void;
}

export const splitCache: unique symbol = Symbol("basesSplitGroups");

export const listRowCache: unique symbol = Symbol("basesSplitGroupsListRowCache");

export interface SplitGroupCache {
  key: string;
  groups: GroupLike[];
}

export interface InternalQueryResult {
  config: InternalViewConfig;
  data: EntryLike[];
  [splitCache]?: SplitGroupCache;
}

export type GroupConstructor = new (entries: EntryLike[], key: ValueLike | null) => GroupLike;

export interface InternalView {
  type?: string;
  config?: InternalViewConfig;
  data?: InternalQueryResult;
  cachedGroups?: unknown;
  cachedGroupByProperty?: unknown;
  cachedGroupByDirection?: unknown;
  onDataUpdated(): void;
}

export interface InternalListGroup {
  view?: InternalListView;
  [listRowCache]?: WeakMap<object, unknown>;
}

export interface InternalListView extends InternalView {
  groups?: InternalListGroup[];
  rowsMap?: WeakMap<object, unknown>;
}

export interface InternalGroupPage {
  containerEl: HTMLElement;
  viewConfig: InternalViewConfig;
  renderGroupBy(): void;
}

export interface InternalGroupMenu {
  page?: InternalGroupPage | null;
  createPage?(menu: unknown): InternalGroupPage;
}

export interface InternalController {
  view?: InternalView;
  groupMenu?: InternalGroupMenu;
  notifyView?(): void;
  requestNotifyView?(): void;
}

export type Registrations = Record<string, BasesViewRegistration>;

export interface InternalBasesPlugin {
  getRegistrations?(): Registrations;
  registerView?(viewId: string, registration: BasesViewRegistration): void;
}

export interface OwnMethod<Self, Args extends unknown[], Result = unknown> {
  descriptor: PropertyDescriptor;
  call: (self: Self, ...args: Args) => Result;
}

export interface OwnGetter<Self, Result> {
  descriptor: PropertyDescriptor;
  get: (self: Self) => Result;
}

export function getBasesPlugin(app: App): InternalBasesPlugin | null {
  const internalPlugins = (app as unknown as { internalPlugins?: { getEnabledPluginById?(id: string): unknown } })
    .internalPlugins;
  const plugin = internalPlugins?.getEnabledPluginById?.("bases");
  return typeof plugin === "object" && plugin !== null ? plugin : null;
}

export function getOpenControllers(app: App): InternalController[] {
  const controllers: InternalController[] = [];
  for (const leaf of app.workspace.getLeavesOfType("bases")) {
    const controller = (leaf.view as unknown as { controller?: InternalController }).controller;
    if (controller) controllers.push(controller);
  }
  return controllers;
}

export function asInternalController(controller: unknown): InternalController {
  return controller as InternalController;
}

export function asInternalView(view: unknown): InternalView | null {
  return typeof view === "object" && view !== null ? (view as InternalView) : null;
}

export function isListProperty(app: App, propertyId: string): boolean {
  const dot = propertyId.indexOf(".");
  if (dot < 0) return false;
  const source = propertyId.slice(0, dot);
  const name = propertyId.slice(dot + 1);
  if (source !== "note") return false;
  const manager = (
    app as unknown as {
      metadataTypeManager?: {
        getTypeInfo?(name: string):
          | { expected?: { type?: string }; inferred?: { type?: string } }
          | null;
      };
    }
  ).metadataTypeManager;
  try {
    const info = manager?.getTypeInfo?.(name);
    const type = info?.expected?.type ?? info?.inferred?.type;
    return type === "multitext" || type === "list";
  } catch {
    return false;
  }
}

export function ownMethod<Self, Args extends unknown[], Result = unknown>(
  target: object,
  name: string,
): OwnMethod<Self, Args, Result> | null {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  const value: unknown = descriptor?.value;
  if (!descriptor || typeof value !== "function") return null;
  const method = value as (this: Self, ...args: Args) => Result;
  return { descriptor, call: (self, ...args) => method.call(self, ...args) };
}

export function ownGetter<Self, Result>(target: object, name: string): OwnGetter<Self, Result> | null {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  if (!descriptor?.get) return null;
  return { descriptor, get: (self) => descriptor.get!.call(self) as Result };
}

export function prototypeOf(value: object): object | null {
  return Reflect.getPrototypeOf(value);
}

export function wrapMethod<Self, Args extends unknown[], Result = void>(
  impl: (self: Self, ...args: Args) => Result,
): (this: Self, ...args: Args) => Result {
  return function (this: Self, ...args: Args): Result {
    return impl(this, ...args);
  };
}

export function groupConstructor(group: unknown): GroupConstructor | null {
  if (!group) return null;
  const constructor: unknown = (group as { constructor?: unknown }).constructor;
  return typeof constructor === "function" ? (constructor as GroupConstructor) : null;
}

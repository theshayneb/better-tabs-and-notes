// Split list groups: in a base grouped by a list property, put each note in one
// group per list item instead of one group for the whole list. A per-view toggle
// in the Group menu, stored in the .base file. It patches undocumented Bases
// internals (internals.ts), each one checked first and put back when it's off.
// Bases Split Groups by rcsaquino (MIT), ported as it is; see NOTICE.md.

import { NullValue, ToggleComponent } from "obsidian";
import { Feature } from "../../feature";
import type { BasesViewFactory, BasesViewRegistration } from "obsidian";
import { SPLIT_CONFIG_KEY, buildSplitGroups } from "./grouping";
import type { GroupLike } from "./grouping";
import {
  asInternalController,
  asInternalView,
  getBasesPlugin,
  getOpenControllers,
  groupConstructor,
  isListProperty,
  listRowCache,
  ownGetter,
  ownMethod,
  prototypeOf,
  splitCache,
  wrapMethod,
} from "./internals";
import type {
  GroupConstructor,
  InternalBasesPlugin,
  InternalController,
  InternalGroupMenu,
  InternalGroupPage,
  InternalListGroup,
  InternalListView,
  InternalQueryResult,
  InternalView,
  InternalViewConfig,
} from "./internals";

const ORIGINAL_PLUGIN_ID = "bases-split-groups";
const SPLIT_ORDER_KEY = "splitListGroupOrder";
const SPLIT_TOGGLE_LABEL = "One group per list item";
const GROUP_ROW_CLASS = "bases-split-groups-row";
const NOTIFY_DELAY = 50;

interface RestoredDescriptor {
  target: object;
  name: string;
  descriptor: PropertyDescriptor;
}

interface RegisterViewRestore {
  hadOwn: boolean;
  descriptor: PropertyDescriptor | null;
}

export class SplitGroupsFeature extends Feature {
  readonly id = "splitGroups";
  readonly name = "Split list groups";

  private active = false;
  private bases: InternalBasesPlugin | null = null;
  private registerViewRestore: RegisterViewRestore | null = null;

  private patchedRegistrations = new WeakSet<BasesViewRegistration>();
  private patchedControllers = new WeakSet<InternalController>();
  private patchedControllerPrototypes = new WeakSet<object>();
  private patchedQueryResultPrototypes = new WeakSet<object>();
  private patchedConfigPrototypes = new WeakSet<object>();
  private patchedKanbanPrototypes = new WeakSet<object>();
  private patchedListPrototypes = new WeakSet<object>();
  private patchedListGroupPrototypes = new WeakSet<object>();
  private patchedGroupMenuPrototypes = new WeakSet<object>();
  private patchedGroupPages = new WeakSet<object>();
  private viewModes = new WeakMap<InternalView, boolean>();
  private viewOrders = new WeakMap<InternalView, string>();
  private groupCtor: GroupConstructor | null = null;

  private originalFactories = new Map<BasesViewRegistration, BasesViewFactory>();
  private originalRequestNotify = new Map<InternalController, PropertyDescriptor | null>();
  private restoredDescriptors: RestoredDescriptor[] = [];

  override onload(): void {
    // With the original plugin on too, both would patch the same internals: leave it to that one.
    if (this.originalPluginOn()) return;
    this.active = true;
    this.patchBases();
    this.app.workspace.onLayoutReady(() => this.onLayout());
    this.registerEvent(this.app.workspace.on("layout-change", () => this.onLayout()));
  }

  override onunload(): void {
    this.active = false;
    const controllers = getOpenControllers(this.app);
    const hadPatches = this.restoredDescriptors.length > 0 || this.originalRequestNotify.size > 0;
    for (const controller of controllers) {
      controller.groupMenu?.page?.containerEl
        .querySelectorAll(`.${GROUP_ROW_CLASS}`)
        .forEach((element) => element.remove());
    }
    this.restoreFactories();
    this.restoreRegisterView();
    for (const { target, name, descriptor } of this.restoredDescriptors) {
      Object.defineProperty(target, name, descriptor);
    }
    this.restoredDescriptors = [];
    for (const [controller, descriptor] of this.originalRequestNotify) {
      if (descriptor) Object.defineProperty(controller, "requestNotifyView", descriptor);
      else delete controller.requestNotifyView;
    }
    this.originalRequestNotify.clear();
    if (hadPatches) {
      for (const controller of controllers) controller.notifyView?.();
    }
    this.resetPatches();
  }

  /** Whether Bases Split Groups itself is enabled in this vault. */
  originalPluginOn(): boolean {
    const plugins = (this.app as unknown as { plugins?: { enabledPlugins?: Set<string> } }).plugins;
    return plugins?.enabledPlugins?.has(ORIGINAL_PLUGIN_ID) === true;
  }

  private onLayout(): void {
    if (!this.active) return;
    if (!this.bases) this.patchBases();
    for (const controller of getOpenControllers(this.app)) {
      this.patchController(controller);
      const view = controller.view;
      if (!view) continue;
      const firstSync = this.patchView(view);
      if (firstSync && view.data && this.isSplitOn(view.config)) view.onDataUpdated();
    }
  }

  private patchBases(): void {
    if (this.bases) return;
    const bases = getBasesPlugin(this.app);
    if (!bases) return;
    this.bases = bases;

    const registerView = bases.registerView?.bind(bases);
    if (registerView) {
      const own = Object.getOwnPropertyDescriptor(bases, "registerView") ?? null;
      bases.registerView = (viewId, registration) => {
        this.patchRegistration(registration);
        registerView(viewId, registration);
      };
      this.registerViewRestore = { hadOwn: own !== null, descriptor: own };
    }

    const registrations = bases.getRegistrations?.();
    if (registrations) {
      for (const registration of Object.values(registrations)) this.patchRegistration(registration);
    }
  }

  private patchRegistration(registration: BasesViewRegistration): void {
    if (this.patchedRegistrations.has(registration)) return;
    this.patchedRegistrations.add(registration);

    const factory = registration.factory;
    this.originalFactories.set(registration, factory);
    registration.factory = (controller, containerEl) => {
      this.patchController(asInternalController(controller));
      const view = factory(controller, containerEl);
      this.patchView(asInternalView(view));
      return view;
    };
  }

  private patchController(controller: InternalController): void {
    this.patchControllerPrototype(controller);
    this.patchGroupMenu(controller.groupMenu);
    this.rebindRequestNotify(controller);
  }

  private patchGroupMenu(groupMenu: InternalGroupMenu | undefined): void {
    if (!groupMenu) return;
    const proto = prototypeOf(groupMenu);
    if (proto && !this.patchedGroupMenuPrototypes.has(proto)) {
      const createPage = ownMethod<InternalGroupMenu, [unknown], InternalGroupPage>(proto, "createPage");
      if (createPage) {
        this.patchedGroupMenuPrototypes.add(proto);
        Object.defineProperty(proto, "createPage", {
          ...createPage.descriptor,
          value: wrapMethod<InternalGroupMenu, [unknown], InternalGroupPage>((self, menu) => {
            const page = createPage.call(self, menu);
            this.patchGroupPage(page);
            return page;
          }),
        });
        this.restoredDescriptors.push({ target: proto, name: "createPage", descriptor: createPage.descriptor });
      }
    }
    if (groupMenu.page && this.patchGroupPage(groupMenu.page)) {
      groupMenu.page.renderGroupBy();
    }
  }

  private patchGroupPage(page: InternalGroupPage): boolean {
    const proto = prototypeOf(page);
    if (!proto || this.patchedGroupPages.has(proto)) return false;
    const renderGroupBy = ownMethod<InternalGroupPage, []>(proto, "renderGroupBy");
    if (!renderGroupBy) return false;
    this.patchedGroupPages.add(proto);
    Object.defineProperty(proto, "renderGroupBy", {
      ...renderGroupBy.descriptor,
      value: wrapMethod<InternalGroupPage, []>((self) => {
        renderGroupBy.call(self);
        this.renderGroupToggle(self);
      }),
    });
    this.restoredDescriptors.push({ target: proto, name: "renderGroupBy", descriptor: renderGroupBy.descriptor });
    return true;
  }

  private renderGroupToggle(page: InternalGroupPage): void {
    const container = page.containerEl;
    container.querySelectorAll(`.${GROUP_ROW_CLASS}`).forEach((element) => element.remove());
    const config = page.viewConfig;
    const groupBy = config?.groupBy;
    if (!groupBy || !isListProperty(this.app, groupBy.property)) return;
    const content = container.querySelector<HTMLElement>(
      ".bases-groupby-container .bases-toolbar-section-content",
    );
    if (!content) return;
    const row = content.createDiv({ cls: `bases-toolbar-menu-item ${GROUP_ROW_CLASS}` });
    row
      .createDiv({ cls: "bases-toolbar-menu-item-info" })
      .createDiv({ cls: "bases-toolbar-menu-item-name", text: SPLIT_TOGGLE_LABEL });
    const toggle = new ToggleComponent(row.createDiv());
    toggle.toggleEl.setAttribute("aria-label", SPLIT_TOGGLE_LABEL);
    toggle.setValue(this.isSplitOn(config));
    toggle.onChange((value) => {
      page.viewConfig.set(SPLIT_CONFIG_KEY, value);
    });
  }

  private patchControllerPrototype(controller: InternalController): void {
    const proto = prototypeOf(controller);
    if (!proto || this.patchedControllerPrototypes.has(proto)) return;
    const notifyView = ownMethod<InternalController, []>(proto, "notifyView");
    if (!notifyView) return;
    this.patchedControllerPrototypes.add(proto);
    const original = notifyView.call;
    Object.defineProperty(proto, "notifyView", {
      ...notifyView.descriptor,
      value: wrapMethod<InternalController, []>((self) => {
        this.handleNotifyView(self, original);
      }),
    });
    this.restoredDescriptors.push({ target: proto, name: "notifyView", descriptor: notifyView.descriptor });
  }

  // The controller binds its own debounced `requestNotifyView` in the constructor, so debounced
  // calls never reach a prototype patch installed later. Rebind it to the patched method.
  private rebindRequestNotify(controller: InternalController): void {
    if (this.patchedControllers.has(controller)) return;
    this.patchedControllers.add(controller);
    this.originalRequestNotify.set(
      controller,
      Object.getOwnPropertyDescriptor(controller, "requestNotifyView") ?? null,
    );
    let timer: number | undefined;
    controller.requestNotifyView = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        controller.notifyView?.();
      }, NOTIFY_DELAY);
    };
  }

  private patchView(view: InternalView | null): boolean {
    if (!view) return false;
    this.patchConfigPrototype(view.config);
    if (view.type === "kanban") this.patchKanbanPrototype(view);
    if (view.type === "list") this.patchListView(view);
    const firstSync = this.syncMode(view);
    this.patchQueryResult(view.data);
    return firstSync;
  }

  private patchConfigPrototype(config: InternalViewConfig | undefined): void {
    if (!config) return;
    const proto = prototypeOf(config);
    if (!proto || this.patchedConfigPrototypes.has(proto)) return;
    const setGroupOrder = ownMethod<InternalViewConfig, [unknown[] | null]>(proto, "setGroupOrder");
    if (!setGroupOrder) return;
    this.patchedConfigPrototypes.add(proto);
    const original = setGroupOrder.call;
    Object.defineProperty(proto, "setGroupOrder", {
      ...setGroupOrder.descriptor,
      value: wrapMethod<InternalViewConfig, [unknown[] | null]>((self, keys) => {
        this.handleSetGroupOrder(self, keys, original);
      }),
    });
    this.restoredDescriptors.push({ target: proto, name: "setGroupOrder", descriptor: setGroupOrder.descriptor });
  }

  private patchKanbanPrototype(view: InternalView): void {
    const proto = prototypeOf(view);
    if (!proto || this.patchedKanbanPrototypes.has(proto)) return;
    const isManualSort = ownGetter<InternalView, boolean>(proto, "isManualSort");
    if (!isManualSort) return;
    this.patchedKanbanPrototypes.add(proto);
    const original = isManualSort.get;
    Object.defineProperty(proto, "isManualSort", {
      ...isManualSort.descriptor,
      get: wrapMethod<InternalView, [], boolean>((self) => this.handleIsManualSort(self, original)),
    });
    this.restoredDescriptors.push({ target: proto, name: "isManualSort", descriptor: isManualSort.descriptor });
  }

  private patchListView(view: InternalListView): void {
    this.patchListGroups(view);
    const proto = prototypeOf(view);
    if (!proto || this.patchedListPrototypes.has(proto)) return;
    const invalidateCache = ownMethod<InternalListView, []>(proto, "invalidateCache");
    if (!invalidateCache) return;
    this.patchedListPrototypes.add(proto);
    Object.defineProperty(proto, "invalidateCache", {
      ...invalidateCache.descriptor,
      value: wrapMethod<InternalListView, []>((self) => {
        invalidateCache.call(self);
        this.patchListGroups(self);
      }),
    });
    this.restoredDescriptors.push({ target: proto, name: "invalidateCache", descriptor: invalidateCache.descriptor });
  }

  private patchListGroups(view: InternalListView): void {
    const groups = view.groups;
    if (!Array.isArray(groups)) return;
    for (const group of groups) {
      if (typeof group !== "object" || group === null) continue;
      const proto = prototypeOf(group);
      if (!proto || this.patchedListGroupPrototypes.has(proto)) continue;
      const render = ownMethod<InternalListGroup, [unknown, number], number>(proto, "render");
      if (!render) continue;
      const original = render.call;
      this.patchedListGroupPrototypes.add(proto);
      Object.defineProperty(proto, "render", {
        ...render.descriptor,
        value: wrapMethod<InternalListGroup, [unknown, number], number>((self, viewport, budget) =>
          this.renderListGroup(self, viewport, budget, original),
        ),
      });
      this.restoredDescriptors.push({ target: proto, name: "render", descriptor: render.descriptor });
    }
  }

  private renderListGroup(
    group: InternalListGroup,
    viewport: unknown,
    budget: number,
    render: (self: InternalListGroup, viewport: unknown, budget: number) => number,
  ): number {
    const view = group.view;
    if (!this.active || !view || !this.isSplitOn(view.config)) return render(group, viewport, budget);
    // The List view hands out one row per entry from `rowsMap`, so a shared entry reuses the
    // first group's row and the later group steals its element. Render against a per-group cache.
    const cache = (group[listRowCache] ??= new WeakMap<object, unknown>());
    const saved = view.rowsMap;
    view.rowsMap = cache;
    try {
      return render(group, viewport, budget);
    } finally {
      view.rowsMap = saved;
    }
  }

  private patchQueryResult(data: InternalQueryResult | undefined): boolean {
    if (!data) return false;
    const proto = prototypeOf(data);
    if (!proto || this.patchedQueryResultPrototypes.has(proto)) return false;
    const groupedData = ownGetter<InternalQueryResult, GroupLike[]>(proto, "groupedData");
    if (!groupedData) return false;
    this.patchedQueryResultPrototypes.add(proto);
    const original = groupedData.get;
    Object.defineProperty(proto, "groupedData", {
      ...groupedData.descriptor,
      get: wrapMethod<InternalQueryResult, [], GroupLike[]>((self) => this.splitGroupedData(self, original)),
    });
    this.restoredDescriptors.push({ target: proto, name: "groupedData", descriptor: groupedData.descriptor });
    return true;
  }

  private handleNotifyView(controller: InternalController, original: (self: InternalController) => unknown): void {
    if (!this.active) {
      original(controller);
      return;
    }
    const view = controller.view;
    if (view) {
      this.patchConfigPrototype(view.config);
      this.syncMode(view);
    }
    const config = view?.config;
    const savedOrder = config && this.isSplitOn(config) ? config.groupOrder : null;
    if (config && savedOrder != null) config.groupOrder = null;
    try {
      original(controller);
    } finally {
      if (config && savedOrder != null) config.groupOrder = savedOrder;
    }
    if (view) {
      const patchedNow = this.patchQueryResult(view.data);
      if (patchedNow && view.data && this.isSplitOn(view.config)) view.onDataUpdated();
    }
  }

  private handleSetGroupOrder(
    config: InternalViewConfig,
    keys: unknown[] | null,
    original: (self: InternalViewConfig, keys: unknown[] | null) => unknown,
  ): void {
    if (this.active && this.isSplitOn(config)) {
      config.set(SPLIT_ORDER_KEY, keys ? keys.slice() : null);
      return;
    }
    original(config, keys);
  }

  private handleIsManualSort(view: InternalView, original: (self: InternalView) => boolean): boolean {
    return this.active && this.isSplitOn(view.config) ? false : original(view);
  }

  private splitGroupedData(
    result: InternalQueryResult,
    original: (self: InternalQueryResult) => GroupLike[],
  ): GroupLike[] {
    if (!this.active) return original(result);
    const config = result.config;
    const groupBy = config.groupBy;
    if (!groupBy || !this.isSplitOn(config) || !isListProperty(this.app, groupBy.property)) return original(result);

    const groupOrder = this.splitOrder(config);
    const cacheKey = `${groupBy.property}|${groupBy.direction}|${JSON.stringify(groupOrder)}`;
    const cached = result[splitCache];
    if (cached && cached.key === cacheKey) return cached.groups;

    const groups = this.groupCtor ? null : this.withOriginalOrder(result, original);
    const Group = this.groupCtor ?? groupConstructor(groups?.[0]);
    if (!Group) return groups ?? original(result);
    this.groupCtor = Group;
    const split = buildSplitGroups({
      entries: result.data,
      property: groupBy.property,
      direction: groupBy.direction === "DESC" ? "DESC" : "ASC",
      groupOrder,
      isKeyless: (key) => key === null || (typeof NullValue === "function" && (key === NullValue.value || key instanceof NullValue)),
      makeGroup: (entries, key) => new Group(entries, key ?? NullValue.value),
    });
    if (!split) return groups ?? original(result);
    result[splitCache] = { key: cacheKey, groups: split };
    return split;
  }

  private withOriginalOrder(
    result: InternalQueryResult,
    original: (self: InternalQueryResult) => GroupLike[],
  ): GroupLike[] {
    const config = result.config;
    const saved = config.groupOrder;
    if (saved == null) return original(result);
    config.groupOrder = null;
    try {
      return original(result);
    } finally {
      config.groupOrder = saved;
    }
  }

  private syncMode(view: InternalView): boolean {
    const config = view.config;
    const split = this.isSplitOn(config);
    const order = split && config ? JSON.stringify(this.splitOrder(config)) : "";
    const previous = this.viewModes.get(view);
    const previousOrder = this.viewOrders.get(view);
    this.viewModes.set(view, split);
    this.viewOrders.set(view, order);
    if (previous !== split || previousOrder !== order) {
      if ("cachedGroups" in view) {
        view.cachedGroups = [];
        view.cachedGroupByProperty = null;
        view.cachedGroupByDirection = null;
      }
    }
    return previous === undefined;
  }

  private splitOrder(config: InternalViewConfig): unknown[] | null {
    const order = config.get(SPLIT_ORDER_KEY);
    return Array.isArray(order) ? order : null;
  }

  private isSplitOn(config: InternalViewConfig | undefined): boolean {
    return config?.get(SPLIT_CONFIG_KEY) === true;
  }

  private restoreFactories(): void {
    for (const [registration, factory] of this.originalFactories) registration.factory = factory;
    this.originalFactories.clear();
  }

  private restoreRegisterView(): void {
    const { bases, registerViewRestore } = this;
    if (!bases || !registerViewRestore) return;
    if (registerViewRestore.hadOwn && registerViewRestore.descriptor) {
      Object.defineProperty(bases, "registerView", registerViewRestore.descriptor);
    } else {
      delete bases.registerView;
    }
    this.registerViewRestore = null;
  }

  private resetPatches(): void {
    this.bases = null;
    this.groupCtor = null;
    this.patchedRegistrations = new WeakSet();
    this.patchedControllers = new WeakSet();
    this.patchedControllerPrototypes = new WeakSet();
    this.patchedQueryResultPrototypes = new WeakSet();
    this.patchedConfigPrototypes = new WeakSet();
    this.patchedKanbanPrototypes = new WeakSet();
    this.patchedListPrototypes = new WeakSet();
    this.patchedListGroupPrototypes = new WeakSet();
    this.patchedGroupMenuPrototypes = new WeakSet();
    this.patchedGroupPages = new WeakSet();
    this.viewModes = new WeakMap();
    this.viewOrders = new WeakMap();
  }
}

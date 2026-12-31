// Bases Split Groups by rcsaquino (MIT), ported as it is; see NOTICE.md.
export const SPLIT_CONFIG_KEY = "splitListGroups";

export type SortDirection = "ASC" | "DESC";

export interface ValueLike {
  toString(): string;
  looseEquals?(other: ValueLike): boolean;
}

export interface ListLike extends ValueLike {
  length(): number;
  get(index: number): ValueLike;
}

export interface EntryLike {
  getValue(propertyId: string): ValueLike | null;
}

export interface GroupLike {
  key: ValueLike | null;
  entries: EntryLike[];
  hasKey(): boolean;
}

interface PendingGroup {
  key: ValueLike | null;
  entries: EntryLike[];
}

const collator = new Intl.Collator(undefined, { usage: "sort", sensitivity: "base", numeric: true });

export function isListValue(value: unknown): value is ListLike {
  if (value === null || typeof value !== "object") return false;
  const candidate = value as { length?: unknown; get?: unknown };
  return typeof candidate.length === "function" && typeof candidate.get === "function";
}

export function buildSplitGroups(args: {
  entries: EntryLike[];
  property: string;
  direction: SortDirection;
  groupOrder: unknown[] | null;
  makeGroup: (entries: EntryLike[], key: ValueLike | null) => GroupLike;
  isKeyless?: (key: ValueLike | null) => boolean;
}): GroupLike[] | null {
  const groups: PendingGroup[] = [];
  let sawList = false;
  const isKeyless = args.isKeyless ?? ((key: ValueLike | null) => key === null);

  const addItem = (entry: EntryLike, rawKey: ValueLike | null, entryKeys: (ValueLike | null)[]) => {
    const key = isKeyless(rawKey) ? null : rawKey;
    if (entryKeys.some((existing) => sameValue(existing, key))) return;
    entryKeys.push(key);
    let group = groups.find((candidate) => sameValue(candidate.key, key));
    if (!group) {
      group = { key, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  };

  for (const entry of args.entries) {
    const value = entry.getValue(args.property);
    const entryKeys: (ValueLike | null)[] = [];
    if (isListValue(value)) {
      sawList = true;
      const length = value.length();
      if (length === 0) addItem(entry, null, entryKeys);
      for (let index = 0; index < length; index += 1) addItem(entry, value.get(index) ?? null, entryKeys);
    } else {
      addItem(entry, value ?? null, entryKeys);
    }
  }

  if (!sawList) return null;

  if (args.groupOrder) {
    if (args.groupOrder.length === 0) return [];
    const ordered: PendingGroup[] = [];
    for (const raw of args.groupOrder) {
      const group = groups.find((candidate) => !ordered.includes(candidate) && orderMatches(raw, candidate.key));
      if (group) ordered.push(group);
    }
    if (ordered.length > 0) return ordered.map((group) => args.makeGroup(group.entries, group.key));
  }

  const direction = args.direction === "DESC" ? -1 : 1;
  const sorted = groups.slice().sort((left, right) => {
    if (left.key === null || right.key === null) {
      if (left.key === right.key) return 0;
      return left.key === null ? 1 : -1;
    }
    return collator.compare(left.key.toString(), right.key.toString()) * direction;
  });
  return sorted.map((group) => args.makeGroup(group.entries, group.key));
}

function sameValue(left: ValueLike | null, right: ValueLike | null): boolean {
  if (left === null || right === null) return left === right;
  if (left === right) return true;
  try {
    if (left.looseEquals?.(right) === true || right.looseEquals?.(left) === true) return true;
  } catch {
    // A throwing looseEquals falls through to text comparison.
  }
  return left.toString().toLowerCase() === right.toString().toLowerCase();
}

function orderMatches(raw: unknown, key: ValueLike | null): boolean {
  if (raw === null || raw === undefined) return key === null;
  if (key === null) return false;
  if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") return false;
  return String(raw).toLowerCase() === key.toString().toLowerCase();
}

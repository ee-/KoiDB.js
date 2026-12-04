import type { Key, Row } from "./types.js";

export type RowMap = Map<Key, Row>;

/** Before and after rows for one changed key. Stored rows are immutable snapshots. */
export interface RowDelta {
  readonly before: Row | undefined;
  readonly after: Row | undefined;
  /** True when a delete-plus-reinsert changed the key's Map position. */
  readonly moved?: boolean;
}

/** Changed keys grouped by collection name. */
export type CommitChanges = ReadonlyMap<string, ReadonlyMap<Key, RowDelta>>;

/** One published commit, including the version it produced. */
export interface CommitDelta {
  readonly version: number;
  readonly changes: CommitChanges;
}

/**
 * Merges a validated patch into a stored row. Both inputs are already validated
 * snapshots of plain scalars, so re-reading them with spread is safe. Property
 * order is unchanged from a concatenated entry merge: fields already in the row
 * keep their position and new fields append in patch order. Spreading `record`
 * also keeps its in-object property capacity, so an updated row does not fall
 * back to the store-loop shape and its extra 40 B PropertyArray.
 */
export function applyPatch(record: Row, patch: Row): Row {
  return { ...record, ...patch };
}

export function rowsEqual(a: Row | undefined, b: Row | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const entries = Object.entries(a);
  if (entries.length !== Object.entries(b).length) return false;
  for (const [field, value] of entries) {
    if (!Object.prototype.hasOwnProperty.call(b, field) || b[field] !== value) {
      return false;
    }
  }
  return true;
}

/** Compares contents and insertion order, which is visible to unordered queries. */
export function rowMapsEqual(a: RowMap, b: RowMap): boolean {
  if (a.size !== b.size) return false;
  const leftEntries = a.entries();
  const rightEntries = b.entries();
  while (true) {
    const left = leftEntries.next();
    const right = rightEntries.next();
    if (left.done || right.done) return left.done === right.done;
    if (
      left.value[0] !== right.value[0] ||
      !rowsEqual(left.value[1], right.value[1])
    ) {
      return false;
    }
  }
}

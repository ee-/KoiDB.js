import { compareField, compareKeys, hasField } from "./order.js";
import { rowMatches } from "./predicate.js";
import {
  isRangeIndexEnabled,
  rangeIndexStats,
  snapshotRange,
  type RangeIndexAccess,
  type RangePredicate,
} from "./range-index.js";
import type { QuerySubscriptionHost } from "./subscription.js";
import { TopKSubscription } from "./top-k.js";
import type { Key, Query, Range, Row, Scalar } from "./types.js";
import { copyRecord, snapshotConditions } from "./validate.js";

type RecordSource = () => Iterable<readonly [Key, Row]>;

interface QueryOrder {
  readonly field: string;
  readonly direction: "asc" | "desc";
}

export class QueryImpl<T extends { readonly id: Key }> implements Query<T> {
  readonly #source: RecordSource;
  readonly #host: QuerySubscriptionHost | undefined;
  readonly #conditions: ReadonlyArray<readonly [string, Scalar]>;
  readonly #order: QueryOrder | undefined;
  readonly #limit: number | undefined;
  readonly #ranges: ReadonlyArray<RangePredicate>;
  readonly #indexAccess: RangeIndexAccess | undefined;

  constructor(
    source: RecordSource,
    host?: QuerySubscriptionHost,
    conditions: ReadonlyArray<readonly [string, Scalar]> = [],
    order?: QueryOrder,
    limit?: number,
    ranges: ReadonlyArray<RangePredicate> = [],
    indexAccess?: RangeIndexAccess,
  ) {
    this.#source = source;
    this.#host = host;
    this.#conditions = conditions;
    this.#order = order;
    this.#limit = limit;
    this.#ranges = ranges;
    this.#indexAccess = indexAccess;
  }

  where(conditions: Partial<T>): Query<T> {
    const snapshot = snapshotConditions(conditions);
    return new QueryImpl<T>(
      this.#source,
      this.#host,
      [...this.#conditions, ...Object.entries(snapshot)],
      this.#order,
      this.#limit,
      this.#ranges,
      this.#indexAccess,
    );
  }

  range<K extends keyof T>(field: K, bounds: Range<Exclude<T[K], undefined>>): Query<T> {
    const predicate = snapshotRange(String(field), bounds);
    return new QueryImpl<T>(
      this.#source,
      this.#host,
      this.#conditions,
      this.#order,
      this.#limit,
      [...this.#ranges, predicate],
      this.#indexAccess,
    );
  }

  orderBy(field: keyof T, direction: "asc" | "desc"): Query<T> {
    if (direction !== "asc" && direction !== "desc") {
      throw new Error('Query direction must be "asc" or "desc"');
    }
    return new QueryImpl<T>(
      this.#source,
      this.#host,
      this.#conditions,
      { field: String(field), direction },
      this.#limit,
      this.#ranges,
      this.#indexAccess,
    );
  }

  limit(n: number): Query<T> {
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new Error("Query limit must be a non-negative safe integer");
    }
    return new QueryImpl<T>(
      this.#source,
      this.#host,
      this.#conditions,
      this.#order,
      n,
      this.#ranges,
      this.#indexAccess,
    );
  }

  subscribe(
    listener: (rows: T[]) => void,
    onError?: (error: unknown) => void,
  ): () => void {
    if (typeof listener !== "function") {
      throw new Error("Subscription listener must be a function");
    }
    if (onError !== undefined && typeof onError !== "function") {
      throw new Error("Subscription onError must be a function");
    }
    const host = this.#host;
    if (host === undefined) {
      throw new Error("This query cannot be subscribed to");
    }
    let incremental: TopKSubscription | undefined;
    if (host.supportsIncrementalTopK === true) {
      try {
        incremental = this.#createIncrementalSubscription();
      } catch {
        incremental = undefined;
      }
    }
    return host.subscribe(
      () => this.exec() as unknown as Row[],
      (rows) => listener(rows as unknown as T[]),
      onError,
      incremental,
    );
  }

  #createIncrementalSubscription(): TopKSubscription | undefined {
    const order = this.#order;
    const limit = this.#limit;
    const access = this.#indexAccess;
    if (
      order === undefined ||
      limit === undefined ||
      limit < 1 ||
      access === undefined ||
      !isRangeIndexEnabled()
    ) {
      return undefined;
    }
    const rows = access.rows();
    for (const row of rows.values()) {
      if (!hasField(row, order.field)) return undefined;
    }
    return new TopKSubscription({
      name: access.name,
      rows: access.rows,
      index: access.index(order.field),
      field: order.field,
      direction: order.direction,
      limit,
      conditions: this.#conditions,
      ranges: this.#ranges,
    });
  }

  exec(): T[] {
    const ranges = this.#ranges;
    const order = this.#order;
    let rows: Array<readonly [Key, Row]> | undefined;
    let indexed = false;

    const equality = this.#indexAccess?.equality;
    if (this.#conditions.length > 0 && equality !== undefined) {
      const keys = equality(this.#conditions);
      if (keys !== undefined) {
        const rowsOf = this.#indexAccess!.rows();
        const candidates: Array<readonly [Key, Row]> = [];
        for (const key of keys) {
          const row = rowsOf.get(key);
          if (row !== undefined && rowMatches(row, this.#conditions, ranges)) {
            candidates.push([key, row]);
          }
        }
        rows = candidates;
      }
    }

    if (rows === undefined && ranges.length > 0 && order !== undefined) {
      const access = this.#indexAccess;
      if (access !== undefined && isRangeIndexEnabled()) {
        const narrow = ranges.find((range) => range.field === order.field);
        if (narrow !== undefined) {
          const rowsOf = access.rows();
          const index = access.index(order.field);
          const entries = index.select(rowsOf, narrow.lower, narrow.upper);
          const candidates: Array<readonly [Key, Row]> = [];
          for (const entry of entries) {
            const row = rowsOf.get(entry.key);
            if (row !== undefined && rowMatches(row, this.#conditions, ranges)) {
              candidates.push([entry.key, row]);
            }
          }
          rows = candidates;
          indexed = true;
          rangeIndexStats.indexedQueries += 1;
        }
      }
    }

    if (rows === undefined) {
      const scanned: Array<readonly [Key, Row]> = [];
      for (const entry of this.#source()) {
        if (rowMatches(entry[1], this.#conditions, ranges)) scanned.push(entry);
      }
      rows = scanned;
      if (ranges.length > 0) rangeIndexStats.fullScanQueries += 1;
    }

    if (order !== undefined && (!indexed || order.direction === "desc")) {
      rows.sort((a, b) => {
        const primary = compareField(a[1], b[1], order.field);
        if (primary !== 0) {
          return order.direction === "asc" ? primary : -primary;
        }
        return compareKeys(a[0], b[0]);
      });
    }

    const limit = this.#limit;
    const visible = limit === undefined || limit >= rows.length
      ? rows
      : rows.slice(0, limit);
    // Source rows were validated on write; restore the public generic at the result boundary.
    return visible.map(([, row]) => copyRecord(row) as T);
  }
}

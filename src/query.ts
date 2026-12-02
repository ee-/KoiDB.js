import type { QuerySubscriptionHost } from "./subscription.js";
import type { Key, Query, Row, Scalar } from "./types.js";
import { copyRecord, snapshotConditions } from "./validate.js";

const hasOwn = Object.prototype.hasOwnProperty;

type RecordSource = () => Iterable<readonly [Key, Row]>;

interface QueryOrder {
  readonly field: string;
  readonly direction: "asc" | "desc";
}

function compareKeys(a: Key, b: Key): number {
  if (typeof a === "number" && typeof b === "number") {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function valueRank(record: Row, field: string): number {
  if (!hasOwn.call(record, field)) return 0;
  const value = record[field];
  if (value === null) return 1;
  if (typeof value === "boolean") return 2;
  if (typeof value === "number") return 3;
  return 4;
}

function compareField(a: Row, b: Row, field: string): number {
  const rankA = valueRank(a, field);
  const rankB = valueRank(b, field);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA < 2) return 0;

  const valueA = a[field];
  const valueB = b[field];
  if (rankA === 2) {
    if (valueA === valueB) return 0;
    return valueA === false ? -1 : 1;
  }
  if (rankA === 3) {
    if (typeof valueA === "number" && typeof valueB === "number") {
      if (valueA < valueB) return -1;
      if (valueA > valueB) return 1;
    }
    return 0;
  }
  if (typeof valueA === "string" && typeof valueB === "string") {
    if (valueA < valueB) return -1;
    if (valueA > valueB) return 1;
  }
  return 0;
}

export class QueryImpl<T extends { readonly id: Key }> implements Query<T> {
  readonly #source: RecordSource;
  readonly #host: QuerySubscriptionHost | undefined;
  readonly #conditions: ReadonlyArray<readonly [string, Scalar]>;
  readonly #order: QueryOrder | undefined;
  readonly #limit: number | undefined;

  constructor(
    source: RecordSource,
    host?: QuerySubscriptionHost,
    conditions: ReadonlyArray<readonly [string, Scalar]> = [],
    order?: QueryOrder,
    limit?: number,
  ) {
    this.#source = source;
    this.#host = host;
    this.#conditions = conditions;
    this.#order = order;
    this.#limit = limit;
  }

  where(conditions: Partial<T>): Query<T> {
    const snapshot = snapshotConditions(conditions);
    return new QueryImpl<T>(
      this.#source,
      this.#host,
      [...this.#conditions, ...Object.entries(snapshot)],
      this.#order,
      this.#limit,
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
    );
  }

  limit(n: number): Query<T> {
    if (!Number.isSafeInteger(n) || n < 0) {
      throw new Error("Query limit must be a non-negative safe integer");
    }
    return new QueryImpl<T>(this.#source, this.#host, this.#conditions, this.#order, n);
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
    return host.subscribe(
      () => this.exec() as unknown as Row[],
      (rows) => listener(rows as unknown as T[]),
      onError,
    );
  }

  exec(): T[] {
    const rows: Array<readonly [Key, Row]> = [];
    for (const entry of this.#source()) {
      const row = entry[1];
      let matches = true;
      for (const [field, value] of this.#conditions) {
        if (!hasOwn.call(row, field) || row[field] !== value) {
          matches = false;
          break;
        }
      }
      if (matches) rows.push(entry);
    }

    const order = this.#order;
    if (order !== undefined) {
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

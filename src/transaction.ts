import type { DatabaseImpl } from "./database.js";
import {
  applyPatch,
  rowMapsEqual,
  rowsEqual,
  type RowDelta,
  type RowMap,
} from "./internal.js";
import { QueryImpl } from "./query.js";
import type {
  CollectionRecord,
  Key,
  Query,
  Range,
  Row,
  Transaction,
  TransactionCollection,
} from "./types.js";
import {
  copyRecord,
  duplicateKeyError,
  snapshotConditions,
  snapshotPatch,
  snapshotRecord,
  validateKey,
} from "./validate.js";

interface TrackedDelta {
  readonly before: Row | undefined;
  after: Row | undefined;
  moved: boolean;
}

export class TransactionImpl implements Transaction {
  readonly #database: DatabaseImpl;
  readonly #staged = new Map<string, RowMap>();
  readonly #deltas = new Map<string, Map<Key, TrackedDelta>>();
  #active = true;
  #failure: { readonly error: unknown } | undefined;

  constructor(database: DatabaseImpl) {
    this.#database = database;
  }

  get hasFailed(): boolean {
    return this.#failure !== undefined;
  }

  get failure(): unknown {
    return this.#failure?.error;
  }

  collection<T extends CollectionRecord<T>>(name: string): TransactionCollection<T> {
    this.#assertUsable();
    try {
      this.#database.assertCollection(name);
      return new TransactionCollectionImpl<T>(this, name);
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  abort(): void {
    this.#active = false;
    this.#staged.clear();
    this.#deltas.clear();
  }

  commit(): void {
    this.#assertUsable();
    this.#active = false;

    const changes = new Map<string, Map<Key, RowDelta>>();
    for (const [name, rows] of this.#staged) {
      if (rowMapsEqual(this.#database.rowsForWrite(name), rows)) continue;
      const deltas = new Map<Key, RowDelta>();
      const tracked = this.#deltas.get(name);
      if (tracked !== undefined) {
        for (const [id, delta] of tracked) {
          if (delta.moved || !rowsEqual(delta.before, delta.after)) {
            deltas.set(id, { before: delta.before, after: delta.after });
          }
        }
      }
      changes.set(name, deltas);
    }

    if (changes.size === 0) {
      this.#staged.clear();
      this.#deltas.clear();
      return;
    }

    this.#database.commitChanges(changes, this.#staged);
    this.#staged.clear();
    this.#deltas.clear();
  }

  read<T extends CollectionRecord<T>>(name: string, id: unknown): T | undefined {
    this.#assertUsable();
    try {
      validateKey(id);
      const rows = this.#staged.get(name) ?? this.#database.rowsForWrite(name);
      const stored = rows.get(id);
      return stored === undefined ? undefined : (copyRecord(stored) as T);
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  query<T extends CollectionRecord<T>>(name: string, conditions: unknown): Query<T> {
    this.#assertUsable();
    try {
      const snapshot = snapshotConditions(conditions);
      const source = () => this.#staged.get(name) ?? this.#database.rowsForWrite(name);
      return new TransactionQuery<T>(
        this,
        new QueryImpl<T>(source, undefined, Object.entries(snapshot)),
      );
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  assertUsable(): void {
    this.#assertUsable();
  }

  recordFailure(error: unknown): void {
    this.#fail(error);
  }

  insert(name: string, record: unknown): void {
    this.#assertUsable();
    try {
      const snapshot = snapshotRecord(record);
      const id = snapshot.id;
      const current = this.#staged.get(name) ?? this.#database.rowsForWrite(name);
      if (current.has(id)) {
        throw duplicateKeyError(name, id);
      }
      const rows = this.#stage(name);
      const before = this.#database.rowsForWrite(name).get(id);
      this.#track(name, id, before, snapshot, before !== undefined);
      rows.set(id, snapshot);
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  update(name: string, id: unknown, patch: unknown): boolean {
    this.#assertUsable();
    try {
      validateKey(id);
      const snapshot = snapshotPatch(patch);
      const current = (this.#staged.get(name) ?? this.#database.rowsForWrite(name)).get(id);
      if (current === undefined) return false;
      const updated = applyPatch(current, snapshot);
      if (rowsEqual(current, updated)) return true;
      const rows = this.#stage(name);
      rows.set(id, updated);
      this.#track(name, id, this.#database.rowsForWrite(name).get(id), updated, false);
      return true;
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  delete(name: string, id: unknown): boolean {
    this.#assertUsable();
    try {
      validateKey(id);
      const current = (this.#staged.get(name) ?? this.#database.rowsForWrite(name)).get(id);
      if (current === undefined) return false;
      this.#stage(name).delete(id);
      this.#track(name, id, this.#database.rowsForWrite(name).get(id), undefined, false);
      return true;
    } catch (error) {
      this.#fail(error);
      throw error;
    }
  }

  #assertUsable(): void {
    if (!this.#active) {
      throw new Error("Transaction is no longer active");
    }
    if (this.#failure !== undefined) {
      throw new Error("Transaction has failed and cannot continue");
    }
  }

  #fail(error: unknown): void {
    if (this.#failure === undefined) {
      this.#failure = { error };
    }
  }

  #stage(name: string): RowMap {
    let rows = this.#staged.get(name);
    if (rows === undefined) {
      rows = new Map(this.#database.rowsForWrite(name));
      this.#staged.set(name, rows);
    }
    return rows;
  }

  #track(
    name: string,
    id: Key,
    before: Row | undefined,
    after: Row | undefined,
    moved: boolean,
  ): void {
    let deltas = this.#deltas.get(name);
    if (deltas === undefined) {
      deltas = new Map();
      this.#deltas.set(name, deltas);
    }
    const previous = deltas.get(id);
    if (previous === undefined) {
      deltas.set(id, { before, after, moved });
      return;
    }
    previous.after = after;
    if (moved) previous.moved = true;
  }
}

class TransactionQuery<T extends CollectionRecord<T>> implements Query<T> {
  readonly #transaction: TransactionImpl;
  readonly #query: Query<T>;

  constructor(transaction: TransactionImpl, query: Query<T>) {
    this.#transaction = transaction;
    this.#query = query;
  }

  where(conditions: Partial<T>): Query<T> {
    return this.#guard(
      () => new TransactionQuery(this.#transaction, this.#query.where(conditions)),
    );
  }

  range<K extends keyof T>(field: K, bounds: Range<Exclude<T[K], undefined>>): Query<T> {
    return this.#guard(
      () => new TransactionQuery(this.#transaction, this.#query.range(field, bounds)),
    );
  }

  orderBy(field: keyof T, direction: "asc" | "desc"): Query<T> {
    return this.#guard(
      () => new TransactionQuery(
        this.#transaction,
        this.#query.orderBy(field, direction),
      ),
    );
  }

  limit(n: number): Query<T> {
    return this.#guard(
      () => new TransactionQuery(this.#transaction, this.#query.limit(n)),
    );
  }

  exec(): T[] {
    return this.#guard(() => this.#query.exec());
  }

  subscribe(): () => void {
    return this.#guard(() => {
      throw new Error("Cannot subscribe to a query created inside db.batch");
    });
  }

  #guard<R>(fn: () => R): R {
    try {
      this.#transaction.assertUsable();
      return fn();
    } catch (error) {
      this.#transaction.recordFailure(error);
      throw error;
    }
  }
}

class TransactionCollectionImpl<T extends CollectionRecord<T>>
  implements TransactionCollection<T>
{
  readonly #transaction: TransactionImpl;
  readonly #name: string;

  constructor(transaction: TransactionImpl, name: string) {
    this.#transaction = transaction;
    this.#name = name;
  }

  insert(record: T): void {
    this.#transaction.insert(this.#name, record);
  }

  get(id: T["id"]): T | undefined {
    return this.#transaction.read<T>(this.#name, id);
  }

  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean {
    return this.#transaction.update(this.#name, id, patch);
  }

  delete(id: T["id"]): boolean {
    return this.#transaction.delete(this.#name, id);
  }

  where(conditions: Partial<T>): Query<T> {
    return this.#transaction.query<T>(this.#name, conditions);
  }

  range<K extends keyof T>(field: K, bounds: Range<Exclude<T[K], undefined>>): Query<T> {
    return this.#transaction.query<T>(this.#name, {}).range(field, bounds);
  }
}

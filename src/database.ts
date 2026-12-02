import { CollectionImpl } from "./collection.js";
import {
  applyPatch,
  rowsEqual,
  type CommitChanges,
  type CommitDelta,
  type RowMap,
} from "./internal.js";
import {
  SubscriptionStore,
  type QuerySubscriptionHost,
} from "./subscription.js";
import { TransactionImpl } from "./transaction.js";
import type {
  Collection,
  CollectionRecord,
  Database,
  Row,
  Transaction,
  TransactionCollection,
} from "./types.js";
import {
  duplicateKeyError,
  snapshotPatch,
  snapshotRecord,
  validateKey,
} from "./validate.js";

function isThenable(value: unknown): boolean {
  if ((typeof value !== "object" || value === null) && typeof value !== "function") {
    return false;
  }
  try {
    return typeof (value as { then?: unknown }).then === "function";
  } catch {
    return true;
  }
}

function neutraliseThenable(value: unknown): void {
  // Async callbacks are rejected; consume their rejection instead of leaving it unhandled.
  // Prefer the intrinsic then so a Promise subclass cannot hide its rejection
  // behind an overridden catch or then.
  try {
    if (value instanceof Promise) {
      Promise.prototype.then.call(value, undefined, () => {});
      return;
    }
  } catch {
    // Fall through for objects that only look like promises.
  }
  try {
    Promise.prototype.then.call(Promise.resolve(value), undefined, () => {});
  } catch {
    // A hostile thenable cannot be observed further.
  }
}

export class DatabaseImpl implements Database, QuerySubscriptionHost {
  #collections = new Map<string, RowMap>();
  #version = 0;
  #batchActive = false;
  #activeTransaction: TransactionImpl | undefined;
  readonly #subscriptions = new SubscriptionStore();

  get version(): number {
    return this.#version;
  }

  subscribe(
    evaluate: () => Row[],
    listener: (rows: Row[]) => void,
    onError?: (error: unknown) => void,
  ): () => void {
    return this.#subscriptions.subscribe(evaluate, listener, onError);
  }

  createCollection<T extends CollectionRecord<T>>(name: string): Collection<T> {
    if (this.#batchActive) {
      const error = new Error("createCollection is not allowed inside db.batch");
      this.#activeTransaction?.recordFailure(error);
      throw error;
    }
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("Collection name must be a non-empty string");
    }
    if (this.#collections.has(name)) {
      throw new Error(`Collection "${name}" already exists`);
    }
    this.#collections.set(name, new Map());
    return new CollectionImpl<T>(this, name);
  }

  batch<R>(fn: (tx: Transaction) => R): R {
    if (this.#batchActive) {
      const error = new Error("Nested db.batch is not allowed");
      this.#activeTransaction?.recordFailure(error);
      throw error;
    }
    if (typeof fn !== "function") {
      throw new Error("db.batch requires a callback function");
    }

    this.#batchActive = true;
    const transaction = new TransactionImpl(this);
    this.#activeTransaction = transaction;
    // Keep commit, abort, and staging methods off the object user code sees.
    const facade: Transaction = {
      collection<T extends CollectionRecord<T>>(
        name: string,
      ): TransactionCollection<T> {
        return transaction.collection<T>(name);
      },
    };
    let result: R;
    try {
      result = fn(facade);
      if (isThenable(result)) {
        neutraliseThenable(result);
        throw new Error("db.batch callback must not return a thenable");
      }
    } catch (error) {
      transaction.abort();
      this.#batchActive = false;
      this.#activeTransaction = undefined;
      throw error;
    }

    if (transaction.hasFailed) {
      transaction.abort();
      this.#batchActive = false;
      this.#activeTransaction = undefined;
      throw transaction.failure;
    }

    // Publish happens outside the batch guard so later notification hooks may
    // issue new direct writes against the committed state.
    this.#batchActive = false;
    this.#activeTransaction = undefined;
    transaction.commit();
    return result;
  }

  assertCollection(name: string): void {
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("Collection name must be a non-empty string");
    }
    if (!this.#collections.has(name)) {
      throw new Error(`Collection "${name}" does not exist`);
    }
  }

  rowsOf(name: string): RowMap {
    const rows = this.#collections.get(name);
    if (rows === undefined) {
      throw new Error(`Collection "${name}" does not exist`);
    }
    return rows;
  }

  insertRecord(name: string, record: unknown): void {
    this.#assertDirectWrite();
    const snapshot = snapshotRecord(record);
    const id = snapshot.id;
    const rows = this.rowsOf(name);
    if (rows.has(id)) {
      throw duplicateKeyError(name, id);
    }
    this.commitChanges(
      new Map([[name, new Map([[id, { before: undefined, after: snapshot }]])]]),
    );
  }

  updateRecord(name: string, id: unknown, patch: unknown): boolean {
    this.#assertDirectWrite();
    validateKey(id);
    const snapshot = snapshotPatch(patch);
    const rows = this.rowsOf(name);
    const stored = rows.get(id);
    if (stored === undefined) return false;
    const updated = applyPatch(stored, snapshot);
    if (rowsEqual(stored, updated)) return true;
    this.commitChanges(
      new Map([[name, new Map([[id, { before: stored, after: updated }]])]]),
    );
    return true;
  }

  deleteRecord(name: string, id: unknown): boolean {
    this.#assertDirectWrite();
    validateKey(id);
    const rows = this.rowsOf(name);
    const stored = rows.get(id);
    if (stored === undefined) return false;
    this.commitChanges(
      new Map([[name, new Map([[id, { before: stored, after: undefined }]])]]),
    );
    return true;
  }

  /** Internal publish path shared by direct writes and batches. */
  commitChanges(
    changes: CommitChanges,
    staged?: ReadonlyMap<string, RowMap>,
  ): CommitDelta {
    if (staged !== undefined) {
      const next = new Map(this.#collections);
      for (const name of changes.keys()) {
        const rows = staged.get(name);
        if (rows === undefined) {
          throw new Error(`Collection "${name}" has no staged rows`);
        }
        next.set(name, rows);
      }
      this.#collections = next;
    } else {
      for (const [name, deltas] of changes) {
        const rows = this.rowsOf(name);
        for (const [id, delta] of deltas) {
          if (delta.after === undefined) rows.delete(id);
          else rows.set(id, delta.after);
        }
      }
    }
    this.#version += 1;
    this.#subscriptions.publish();
    return { version: this.#version, changes };
  }

  #assertDirectWrite(): void {
    if (this.#batchActive) {
      const error = new Error(
        "Direct collection writes are not allowed inside db.batch; use the transaction",
      );
      this.#activeTransaction?.recordFailure(error);
      throw error;
    }
  }
}

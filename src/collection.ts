import { QueryImpl } from "./query.js";
import type { Collection, CollectionRecord, Key, Query, Row } from "./types.js";
import { copyRecord, snapshotPatch, snapshotRecord, validateKey } from "./validate.js";

export class CollectionImpl<T extends CollectionRecord<T>> implements Collection<T> {
  readonly #name: string;
  readonly #records = new Map<Key, Row>();

  constructor(name: string) {
    this.#name = name;
  }

  insert(record: T): void {
    const snapshot = snapshotRecord(record);
    const id = snapshot.id;
    if (this.#records.has(id)) {
      const label = typeof id === "string" ? JSON.stringify(id) : String(id);
      throw new Error(
        `Collection "${this.#name}" already has a record with key ${label}`,
      );
    }
    this.#records.set(id, snapshot);
  }

  get(id: T["id"]): T | undefined {
    validateKey(id);
    const stored = this.#records.get(id);
    if (stored === undefined) return undefined;
    // Stored records were validated against the public type before write.
    return copyRecord(stored) as T;
  }

  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean {
    validateKey(id);
    const snapshot = snapshotPatch(patch);
    const stored = this.#records.get(id);
    if (stored === undefined) return false;
    const updated = Object.fromEntries([
      ...Object.entries(stored),
      ...Object.entries(snapshot),
    ]);
    this.#records.set(id, updated);
    return true;
  }

  delete(id: T["id"]): boolean {
    validateKey(id);
    return this.#records.delete(id);
  }

  where(conditions: Partial<T>): Query<T> {
    const records = this.#records;
    return new QueryImpl<T>(() => records).where(conditions);
  }
}

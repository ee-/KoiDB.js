import type { Collection, Key, Scalar } from "./types.js";
import { copyRecord, validateKey, validatePatch, validateRecord } from "./validate.js";

export class CollectionImpl<T extends { readonly id: Key }> implements Collection<T> {
  readonly #name: string;
  readonly #records = new Map<Key, Record<string, Scalar>>();

  constructor(name: string) {
    this.#name = name;
  }

  insert(record: T): void {
    validateRecord(record);
    const id = record.id;
    if (this.#records.has(id)) {
      const label = typeof id === "string" ? JSON.stringify(id) : String(id);
      throw new Error(
        `Collection "${this.#name}" already has a record with key ${label}`,
      );
    }
    this.#records.set(id, copyRecord(record));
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
    validatePatch(patch);
    const stored = this.#records.get(id);
    if (stored === undefined) return false;
    const entries = Object.entries(patch);
    if (entries.length === 0) return true;
    const updated = Object.fromEntries([
      ...Object.entries(stored),
      ...entries,
    ]);
    this.#records.set(id, updated);
    return true;
  }

  delete(id: T["id"]): boolean {
    validateKey(id);
    return this.#records.delete(id);
  }
}

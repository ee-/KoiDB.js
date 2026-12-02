import type { Collection, Key } from "./types.js";
import { copyRecord, validateKey, validateRecord } from "./validate.js";

export class CollectionImpl<T extends { readonly id: Key }> implements Collection<T> {
  readonly #name: string;
  readonly #records = new Map<Key, T>();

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
    this.#records.set(id, copyRecord<T>(record));
  }

  get(id: T["id"]): T | undefined {
    validateKey(id);
    const stored = this.#records.get(id);
    return stored === undefined ? undefined : copyRecord<T>(stored);
  }
}

import { CollectionImpl } from "./collection.js";
import type { Collection, CollectionRecord, Database } from "./types.js";

export class DatabaseImpl implements Database {
  readonly #collections = new Map<string, unknown>();

  createCollection<T extends CollectionRecord<T>>(name: string): Collection<T> {
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("Collection name must be a non-empty string");
    }
    if (this.#collections.has(name)) {
      throw new Error(`Collection "${name}" already exists`);
    }
    const collection = new CollectionImpl<T>(name);
    this.#collections.set(name, collection);
    return collection;
  }
}

import type { DatabaseImpl } from "./database.js";
import { QueryImpl } from "./query.js";
import type { Collection, CollectionRecord, Query, Range } from "./types.js";
import type { RangeIndexAccess } from "./range-index.js";
import { copyRecord, validateKey } from "./validate.js";

export class CollectionImpl<T extends CollectionRecord<T>> implements Collection<T> {
  readonly #database: DatabaseImpl;
  readonly #name: string;
  readonly #rangeAccess: RangeIndexAccess;

  constructor(database: DatabaseImpl, name: string) {
    this.#database = database;
    this.#name = name;
    this.#rangeAccess = database.rangeAccess(name);
  }

  insert(record: T): void {
    this.#database.insertRecord(this.#name, record);
  }

  get(id: T["id"]): T | undefined {
    validateKey(id);
    const stored = this.#database.rowsOf(this.#name).get(id);
    if (stored === undefined) return undefined;
    // Stored records were validated against the public type before write.
    return copyRecord(stored) as T;
  }

  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean {
    return this.#database.updateRecord(this.#name, id, patch);
  }

  delete(id: T["id"]): boolean {
    return this.#database.deleteRecord(this.#name, id);
  }

  where(conditions: Partial<T>): Query<T> {
    return this.#query().where(conditions);
  }

  range<K extends keyof T>(field: K, bounds: Range<Exclude<T[K], undefined>>): Query<T> {
    return this.#query().range(field, bounds);
  }

  createIndex(fields: readonly (keyof T & string)[]): void {
    this.#database.createIndex(this.#name, fields);
  }

  #query(): QueryImpl<T> {
    const database = this.#database;
    const name = this.#name;
    return new QueryImpl<T>(
      () => database.rowsOf(name),
      database,
      [],
      undefined,
      undefined,
      [],
      this.#rangeAccess,
    );
  }
}

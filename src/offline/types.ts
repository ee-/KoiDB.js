import type { CollectionRecord, Query, Range } from "../types.js";

export interface OfflineCollection<T extends CollectionRecord<T>> {
  get(id: T["id"]): T | undefined;
  where(conditions: Partial<T>): Query<T>;
  range<K extends keyof T>(field: K, bounds: Range<Exclude<T[K], undefined>>): Query<T>;
}

export interface OfflineTransactionCollection<T extends CollectionRecord<T>>
  extends OfflineCollection<T> {
  insert(record: T): void;
  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean;
  delete(id: T["id"]): boolean;
}

export interface OfflineTransaction {
  collection<T extends CollectionRecord<T>>(name: string): OfflineTransactionCollection<T>;
}

export interface CommitResult {
  readonly version: number;
}

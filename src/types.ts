export type Key = string | number;

export type Scalar = string | number | boolean | null;

export type Row = Record<string, Scalar>;

export interface Range<T> {
  readonly gt?: T;
  readonly gte?: T;
  readonly lt?: T;
  readonly lte?: T;
}

export interface Query<T> {
  where(conditions: Partial<T>): Query<T>;
  range<K extends keyof T>(field: K, bounds: Range<T[K]>): Query<T>;
  orderBy(field: keyof T, direction: "asc" | "desc"): Query<T>;
  limit(n: number): Query<T>;
  exec(): T[];
  subscribe(
    listener: (rows: T[]) => void,
    onError?: (error: unknown) => void,
  ): () => void;
}

export type CollectionRecord<T> = { readonly id: Key } & {
  [Field in keyof T]: Field extends symbol ? never : Scalar;
};

export interface Collection<T extends CollectionRecord<T>> {
  insert(record: T): void;
  get(id: T["id"]): T | undefined;
  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean;
  delete(id: T["id"]): boolean;
  where(conditions: Partial<T>): Query<T>;
  range<K extends keyof T>(field: K, bounds: Range<T[K]>): Query<T>;
}

/**
 * Batch reads and writes expose the same surface as a collection.
 */
export type TransactionCollection<T extends CollectionRecord<T>> = Collection<T>;

export interface Transaction {
  collection<T extends CollectionRecord<T>>(name: string): TransactionCollection<T>;
}

export interface Database {
  createCollection<T extends CollectionRecord<T>>(name: string): Collection<T>;
  readonly version: number;
  batch<R>(fn: (tx: Transaction) => R): R;
}

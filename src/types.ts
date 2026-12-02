export type Key = string | number;

export type Scalar = string | number | boolean | null;

export type Row = Record<string, Scalar>;

export interface Query<T> {
  where(conditions: Partial<T>): Query<T>;
  orderBy(field: keyof T, direction: "asc" | "desc"): Query<T>;
  limit(n: number): Query<T>;
  exec(): T[];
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
}

export interface TransactionCollection<T extends CollectionRecord<T>> {
  insert(record: T): void;
  get(id: T["id"]): T | undefined;
  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean;
  delete(id: T["id"]): boolean;
  where(conditions: Partial<T>): Query<T>;
}

export interface Transaction {
  collection<T extends CollectionRecord<T>>(name: string): TransactionCollection<T>;
}

export interface Database {
  createCollection<T extends CollectionRecord<T>>(name: string): Collection<T>;
  readonly version: number;
  batch<R>(fn: (tx: Transaction) => R): R;
}

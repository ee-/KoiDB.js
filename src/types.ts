export type Key = string | number;

export type Scalar = string | number | boolean | null;

export interface Collection<T extends { readonly id: Key }> {
  insert(record: T): void;
  get(id: T["id"]): T | undefined;
}

export interface Database {
  createCollection<T extends { readonly id: Key }>(name: string): Collection<T>;
}

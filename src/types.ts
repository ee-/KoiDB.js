export type Key = string | number;

export type Scalar = string | number | boolean | null;

export type Row = Record<string, Scalar>;

export interface Collection<T extends { readonly id: Key }> {
  insert(record: T): void;
  get(id: T["id"]): T | undefined;
  update(id: T["id"], patch: Partial<Omit<T, "id">>): boolean;
  delete(id: T["id"]): boolean;
}

export interface Database {
  createCollection<T extends { readonly id: Key }>(name: string): Collection<T>;
}

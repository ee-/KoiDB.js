import { DatabaseImpl } from "./database.js";
import type { Database } from "./types.js";

export type { Collection, Database, Key, Scalar } from "./types.js";

export function createDb(): Database {
  return new DatabaseImpl();
}

import { DatabaseImpl } from "./database.js";
import type { Database } from "./types.js";

export type {
  Collection,
  CollectionDelta,
  CommitEvent,
  Database,
  Key,
  Query,
  Range,
  Scalar,
  Transaction,
  TransactionCollection,
} from "./types.js";

export function createDb(): Database {
  return new DatabaseImpl();
}

import {
  OfflineAlreadyExistsError,
  OfflineNotFoundError,
  toOfflineError,
} from "./errors.js";
import {
  acquireLock,
  databaseExists,
  databaseName,
  deleteDatabase,
  ensureStrictDurability,
  openExistingDb,
  openNewDb,
  requestPersistence,
  type HeldLock,
} from "./store.js";

export type DatabaseAttemptIntent = "create" | "open" | "restore";

export interface AdoptedDatabaseOwnership {
  readonly db: IDBDatabase;
  readonly lock: HeldLock;
}

export interface DatabaseAttempt {
  readonly name: string;
  readonly idbName: string;
  readonly intent: DatabaseAttemptIntent;
  create(): Promise<IDBDatabase>;
  open(): Promise<IDBDatabase>;
  adopt<T>(
    db: IDBDatabase,
    factory: (ownership: AdoptedDatabaseOwnership) => T,
  ): T;
}

class Attempt implements DatabaseAttempt {
  readonly name: string;
  readonly idbName: string;
  readonly intent: DatabaseAttemptIntent;
  readonly lock: HeldLock;
  db: IDBDatabase | undefined;
  created = false;
  adopted = false;
  discarded = false;

  constructor(name: string, intent: DatabaseAttemptIntent, lock: HeldLock) {
    this.name = name;
    this.idbName = databaseName(name);
    this.intent = intent;
    this.lock = lock;
  }

  async create(): Promise<IDBDatabase> {
    if (this.db !== undefined) {
      throw new Error("Attempt already owns a connection");
    }
    if (this.intent === "open") {
      throw new Error("open intent must call attempt.open()");
    }
    if (await databaseExists(this.idbName)) {
      throw new OfflineAlreadyExistsError(
        `Database "${this.name}" already exists`,
      );
    }
    await requireDurabilityAndPersistence();
    this.db = await openNewDb(this.idbName);
    this.created = true;
    return this.db;
  }

  async open(): Promise<IDBDatabase> {
    if (this.intent !== "open") {
      throw new Error("create/restore intent must call attempt.create()");
    }
    if (!(await databaseExists(this.idbName))) {
      throw new OfflineNotFoundError(`Database "${this.name}" does not exist`);
    }
    const db = await openExistingDb(this.idbName);
    if (db === null) {
      throw new OfflineNotFoundError(`Database "${this.name}" does not exist`);
    }
    this.db = db;
    return db;
  }

  adopt<T>(
    db: IDBDatabase,
    factory: (ownership: AdoptedDatabaseOwnership) => T,
  ): T {
    if (this.adopted || this.discarded) {
      throw new Error("Attempt is already settled");
    }
    if (this.db !== db) {
      throw new Error("Attempt cannot adopt a connection it does not own");
    }
    const value = factory({ db, lock: this.lock });
    this.adopted = true;
    this.db = undefined;
    return value;
  }

  async discard(): Promise<unknown> {
    if (this.adopted || this.discarded) return undefined;
    this.discarded = true;
    let first: unknown;
    const failed = (error: unknown): void => {
      first ??= error;
    };
    const db = this.db;
    if (db !== undefined) {
      try {
        db.close();
      } catch (error) {
        failed(error);
      }
    }
    if (this.created) {
      try {
        await deleteDatabase(this.idbName);
      } catch (error) {
        failed(error);
      }
    }
    try {
      await this.lock.release();
    } catch (error) {
      failed(error);
    }
    return first;
  }
}

/**
 * Run one database attempt under the writer lock. The body must adopt the
 * connection it opened; anything else is cleaned up, and the first failure
 * (the body's own error first) becomes the rejection.
 */
export async function withDatabaseAttempt<T>(
  name: string,
  intent: DatabaseAttemptIntent,
  body: (attempt: DatabaseAttempt) => Promise<T>,
): Promise<T> {
  const lock = await acquireLock(name);
  const attempt = new Attempt(name, intent, lock);
  try {
    const value = await body(attempt);
    if (!attempt.adopted) {
      await attempt.discard();
      throw new Error("withDatabaseAttempt body must adopt the database");
    }
    return value;
  } catch (error) {
    const primary = toOfflineError(error);
    await attempt.discard();
    throw primary;
  }
}

export async function requireDurabilityAndPersistence(): Promise<void> {
  await ensureStrictDurability();
  await requestPersistence();
}

import {
  OfflineAlreadyExistsError,
  OfflineCapabilityError,
  OfflineCorruptionError,
  OfflineFormatTooNewError,
  OfflineNotFoundError,
  toOfflineError,
} from "./errors.js";
import {
  FORMAT_VERSION,
  META_STORE,
  acquireLock,
  createMeta,
  databaseExists,
  databaseName,
  deleteDatabase,
  ensureStrictDurability,
  openExistingDb,
  openNewDb,
  parseMeta,
  probeStrictDurability,
  readCommittedRecords,
  readMeta,
  requestPersistence,
  requireLockSupport,
  requirePersistenceApi,
  writeMeta,
  type CommittedRecord,
  type HeldLock,
  type StoredMeta,
} from "./store.js";

export {
  OfflineAlreadyExistsError,
  OfflineBusyError,
  OfflineCapabilityError,
  OfflineConflictError,
  OfflineCorruptionError,
  OfflineError,
  OfflineFormatTooNewError,
  OfflineNotFoundError,
  OfflinePermissionError,
  OfflineQuotaError,
} from "./errors.js";
export type { OfflineErrorCode } from "./errors.js";

export interface OfflineSupport {
  readonly indexedDB: boolean;
  readonly locks: boolean;
  readonly persistApi: boolean;
  readonly persisted: boolean | null;
  readonly strictDurability: boolean;
}

export interface OfflineDbOptions {
  readonly name: string;
  readonly collections?: readonly string[];
}

export interface OfflineDatabase {
  readonly name: string;
  readonly dbId: string;
  readonly formatVersion: number;
  readonly version: number;
  readonly collections: readonly string[];
  close(): Promise<void>;
}

export async function probeOfflineSupport(): Promise<OfflineSupport> {
  const hasIndexedDb =
    typeof indexedDB !== "undefined" && indexedDB !== null;
  const locks =
    typeof navigator !== "undefined" ? navigator.locks : undefined;
  const hasLocks =
    locks !== undefined &&
    locks !== null &&
    typeof locks.request === "function";
  const storage =
    typeof navigator !== "undefined" ? navigator.storage : undefined;
  const persistApi =
    storage !== undefined &&
    typeof storage.persist === "function" &&
    typeof storage.persisted === "function";

  let persisted: boolean | null = null;
  if (persistApi) {
    try {
      persisted = await storage.persisted();
    } catch {
      persisted = null;
    }
  }

  let strictDurability = false;
  if (hasIndexedDb) {
    try {
      strictDurability = await probeStrictDurability();
    } catch {
      strictDurability = false;
    }
  }

  return { indexedDB: hasIndexedDb, locks: hasLocks, persistApi, persisted, strictDurability };
}

class OfflineDatabaseImpl implements OfflineDatabase {
  readonly name: string;
  readonly dbId: string;
  readonly formatVersion: number;
  readonly collections: readonly string[];
  // Rebuilt from persisted committed state before this session is returned.
  // Ticket #10 will commit batches through the same session and this store.
  readonly #committed: readonly CommittedRecord[];
  readonly #db: IDBDatabase;
  readonly #lock: HeldLock;
  readonly #version: number;
  #closing: Promise<void> | undefined;

  constructor(
    meta: StoredMeta,
    db: IDBDatabase,
    lock: HeldLock,
    committed: readonly CommittedRecord[],
  ) {
    this.name = meta.name;
    this.dbId = meta.dbId;
    this.formatVersion = meta.formatVersion;
    this.collections = Object.freeze([...meta.collections]);
    this.#committed = committed;
    this.#db = db;
    this.#lock = lock;
    this.#version = meta.version;
  }

  get version(): number {
    return this.#version;
  }

  close(): Promise<void> {
    this.#closing ??= (async () => {
      try {
        this.#db.close();
      } finally {
        await this.#lock.release();
      }
    })();
    return this.#closing;
  }
}

function validateName(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError("Database name must be a non-empty string");
  }
  return value;
}

function normalizeCollections(value: unknown): readonly string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new TypeError("Database collections must be an array");
  }
  const collections: string[] = [];
  const seen = new Set<string>();
  for (const collection of value) {
    if (typeof collection !== "string" || collection.length === 0) {
      throw new TypeError("Collection names must be non-empty strings");
    }
    if (seen.has(collection)) {
      throw new TypeError(`Collection "${collection}" is listed twice`);
    }
    seen.add(collection);
    collections.push(collection);
  }
  return collections;
}

function requireBasicSupport(): void {
  if (typeof indexedDB === "undefined" || indexedDB === null) {
    throw new OfflineCapabilityError("IndexedDB is not available");
  }
  requireLockSupport();
  requirePersistenceApi();
}

async function requireDurabilityAndPersistence(): Promise<void> {
  await ensureStrictDurability();
  await requestPersistence();
}

export async function createOfflineDb(
  options: OfflineDbOptions,
): Promise<OfflineDatabase> {
  const name = validateName(options?.name);
  const collections = normalizeCollections(options?.collections);
  requireBasicSupport();
  const lock = await acquireLock(name);
  const idbName = databaseName(name);
  let db: IDBDatabase | undefined;
  let created = false;

  try {
    if (await databaseExists(idbName)) {
      throw new OfflineAlreadyExistsError(`Database "${name}" already exists`);
    }
    await requireDurabilityAndPersistence();
    const meta = createMeta(name, collections);
    db = await openNewDb(idbName);
    created = true;
    await writeMeta(db, meta);
    const committed = await readCommittedRecords(db, meta.collections, meta.sequences);
    return new OfflineDatabaseImpl(meta, db, lock, committed);
  } catch (error) {
    db?.close();
    if (created) {
      await deleteDatabase(idbName).catch(() => {});
    }
    await lock.release().catch(() => {});
    throw toOfflineError(error);
  }
}

export async function openOfflineDb(options: {
  readonly name: string;
}): Promise<OfflineDatabase> {
  const name = validateName(options?.name);
  requireBasicSupport();
  const lock = await acquireLock(name);
  const idbName = databaseName(name);
  let db: IDBDatabase | null | undefined;

  try {
    if (!(await databaseExists(idbName))) {
      throw new OfflineNotFoundError(`Database "${name}" does not exist`);
    }
    db = await openExistingDb(idbName);
    if (db === null) {
      throw new OfflineNotFoundError(`Database "${name}" does not exist`);
    }
    const opened = db;
    if (!opened.objectStoreNames.contains(META_STORE)) {
      throw new OfflineCorruptionError(`Database "${name}" has no metadata store`);
    }
    const rawMeta = await readMeta(opened);
    if (rawMeta === undefined) {
      throw new OfflineNotFoundError(`Database "${name}" has no metadata`);
    }
    const meta = parseMeta(rawMeta, name);
    if (opened.version > FORMAT_VERSION) {
      throw new OfflineFormatTooNewError(
        `Database schema version ${opened.version} is newer than supported version ${FORMAT_VERSION}`,
      );
    }
    const committed = await readCommittedRecords(opened, meta.collections, meta.sequences);
    await requireDurabilityAndPersistence();
    return new OfflineDatabaseImpl(meta, opened, lock, committed);
  } catch (error) {
    db?.close();
    await lock.release().catch(() => {});
    throw toOfflineError(error);
  }
}

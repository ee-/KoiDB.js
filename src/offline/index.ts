import {
  SubscriptionStore,
  type QuerySubscriptionHost,
} from "../subscription.js";
import type { CollectionRecord, Key, Row } from "../types.js";
import { recordChecksum } from "./checksum.js";
import {
  createBackup,
  readDatabaseSnapshot,
  snapshotFingerprint,
  validateBackup,
  writeDatabaseSnapshot,
  type OfflineBackup,
  type RestoreBackupOptions,
} from "./backup.js";
import { OfflineCollectionImpl } from "./collection.js";
import { OfflineCommitBus, type OfflineCommitListener } from "./commit-bus.js";
import {
  OfflineAlreadyExistsError,
  OfflineCapabilityError,
  OfflineConflictError,
  OfflineCorruptionError,
  OfflineFormatTooNewError,
  OfflineNotFoundError,
  toOfflineError,
} from "./errors.js";
import {
  FORMAT_VERSION,
  LEGACY_FORMAT_VERSION,
  META_KEY,
  META_STORE,
  RECORD_STORE,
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
  readFormatVersion,
  readMeta,
  requestPersistence,
  requireLockSupport,
  requirePersistenceApi,
  writeMeta,
  type CommittedRecord,
  type HeldLock,
  type StoredMeta,
} from "./store.js";
import {
  clearStaleRecovery,
  migrateLegacyDatabase,
} from "./migration.js";
import {
  OfflineTransactionImpl,
  type OfflineCollectionState,
  type OfflineCommitPlan,
  type OfflineState,
} from "./transaction.js";
import type {
  CommitResult,
  OfflineCollection,
  OfflineTransaction,
  OfflineTransactionCollection,
} from "./types.js";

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
export { OFFLINE_ERROR_CODES } from "./errors.js";
export type { OfflineErrorCode } from "./errors.js";
export { FORMAT_VERSION, LEGACY_FORMAT_VERSION } from "./store.js";
export { BACKUP_FORMAT_VERSION } from "./backup.js";
export { readMigrationRecovery, clearMigrationRecovery } from "./migration.js";
export type {
  BackupChecksum,
  BackupDatabase,
  BackupRecord,
  OfflineBackup,
  RestoreBackupOptions,
} from "./backup.js";
export type {
  CommitResult,
  OfflineCollection,
  OfflineTransaction,
  OfflineTransactionCollection,
} from "./types.js";

export interface OfflineSupport {
  readonly indexedDB: boolean;
  readonly locks: boolean;
  readonly persistApi: boolean;
  readonly persisted: boolean | null;
  readonly strictDurability: boolean;
  readonly checksum: boolean;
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
  collection<T extends CollectionRecord<T>>(name: string): OfflineCollection<T>;
  batch<R>(fn: (tx: OfflineTransaction) => R): Promise<CommitResult>;
  exportBackup(): Promise<OfflineBackup>;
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
  const checksum =
    typeof crypto !== "undefined" &&
    crypto.subtle !== undefined &&
    typeof crypto.subtle.digest === "function";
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

  return {
    indexedDB: hasIndexedDb,
    locks: hasLocks,
    persistApi,
    persisted,
    strictDurability,
    checksum,
  };
}

function buildState(
  meta: StoredMeta,
  records: readonly CommittedRecord[],
): OfflineState {
  const rows = new Map<string, Map<Key, Row>>();
  const sequences = new Map<string, Map<Key, number>>();
  for (const name of meta.collections) {
    rows.set(name, new Map());
    sequences.set(name, new Map());
  }

  for (const record of records) {
    const collectionRows = rows.get(record.collection);
    const collectionSequences = sequences.get(record.collection);
    if (collectionRows === undefined || collectionSequences === undefined) {
      throw new OfflineCorruptionError(
        `Record collection "${record.collection}" is not part of the database`,
      );
    }
    collectionRows.set(record.id, record.value);
    collectionSequences.set(record.id, record.sequence);
  }

  const state = new Map<string, OfflineCollectionState>();
  for (const name of meta.collections) {
    const collectionRows = rows.get(name);
    const collectionSequences = sequences.get(name);
    const nextSequence = meta.sequences[name];
    if (
      collectionRows === undefined ||
      collectionSequences === undefined ||
      typeof nextSequence !== "number"
    ) {
      throw new OfflineCorruptionError(`Collection "${name}" has no sequence state`);
    }
    state.set(name, {
      rows: collectionRows,
      sequences: collectionSequences,
      nextSequence,
    });
  }
  return state;
}

function isThenable(value: unknown): boolean {
  if (
    (typeof value !== "object" || value === null) &&
    typeof value !== "function"
  ) {
    return false;
  }
  try {
    return typeof Reflect.get(value, "then") === "function";
  } catch {
    return true;
  }
}

function neutraliseThenable(value: unknown): void {
  try {
    Promise.resolve(value).catch(() => {});
  } catch {
    // A hostile thenable cannot be observed further.
  }
}

class OfflineDatabaseImpl implements OfflineDatabase, QuerySubscriptionHost {
  readonly name: string;
  readonly dbId: string;
  readonly formatVersion: number;
  readonly collections: readonly string[];
  #meta: StoredMeta;
  #state: OfflineState;
  #version: number;
  readonly #db: IDBDatabase;
  readonly #lock: HeldLock;
  readonly #commitBus = new OfflineCommitBus();
  readonly #subscriptions = new SubscriptionStore();
  #queue: Promise<void> = Promise.resolve();
  #batchActive = false;
  #activeTransaction: OfflineTransactionImpl | undefined;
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
    this.#meta = meta;
    this.#state = buildState(meta, committed);
    this.#version = meta.version;
    this.#db = db;
    this.#lock = lock;
    this.#commitBus.add(() => {
      this.#subscriptions.publish();
    });
  }

  subscribe(
    evaluate: () => Row[],
    listener: (rows: Row[]) => void,
    onError?: (error: unknown) => void,
  ): () => void {
    if (this.#closing !== undefined) {
      throw new Error("Database is closed");
    }
    if (this.#batchActive) {
      const error = new Error("Subscriptions are not allowed inside db.batch");
      this.#activeTransaction?.recordFailure(error);
      throw error;
    }
    return this.#subscriptions.subscribe(evaluate, listener, onError);
  }

  get version(): number {
    if (this.#closing !== undefined) {
      throw new Error("Database is closed");
    }
    return this.#version;
  }

  collection<T extends CollectionRecord<T>>(name: string): OfflineCollection<T> {
    if (this.#closing !== undefined) {
      throw new Error("Database is closed");
    }
    this.#assertCollection(name);
    return new OfflineCollectionImpl<T>(() => {
      if (this.#closing !== undefined) {
        throw new Error("Database is closed");
      }
      const state = this.#state.get(name);
      if (state === undefined) {
        throw new Error(`Collection "${name}" does not exist`);
      }
      return state;
    }, this);
  }

  // Internal seam for #11; not part of the public OfflineDatabase interface yet.
  onCommit(listener: OfflineCommitListener): () => void {
    return this.#commitBus.add(listener);
  }

  batch<R>(fn: (tx: OfflineTransaction) => R): Promise<CommitResult> {
    if (this.#closing !== undefined) {
      return Promise.reject(new Error("Database is closed"));
    }
    if (this.#batchActive) {
      const error = new Error("Nested db.batch is not allowed");
      this.#activeTransaction?.recordFailure(error);
      throw error;
    }
    if (typeof fn !== "function") {
      throw new TypeError("db.batch requires a callback function");
    }

    const run = this.#queue.then(() => this.#runBatch(fn));
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async exportBackup(): Promise<OfflineBackup> {
    if (this.#closing !== undefined) {
      throw new Error("Database is closed");
    }
    requireChecksumSupport();
    try {
      const snapshot = await readDatabaseSnapshot(this.#db, this.name);
      if (snapshot.meta.dbId !== this.dbId) {
        throw new OfflineCorruptionError("Database identity changed");
      }
      return await createBackup(snapshot.meta, snapshot.records);
    } catch (error) {
      throw toOfflineError(error);
    }
  }

  close(): Promise<void> {
    this.#closing ??= (async () => {
      this.#subscriptions.close();
      this.#commitBus.clear();
      await this.#queue.catch(() => {});
      try {
        this.#db.close();
      } finally {
        await this.#lock.release();
      }
    })();
    return this.#closing;
  }

  async #runBatch<R>(fn: (tx: OfflineTransaction) => R): Promise<CommitResult> {
    const transaction = new OfflineTransactionImpl(this.#state);
    this.#batchActive = true;
    this.#activeTransaction = transaction;
    const facade: OfflineTransaction = {
      collection<T extends CollectionRecord<T>>(
        name: string,
      ): OfflineTransactionCollection<T> {
        return transaction.collection<T>(name);
      },
    };

    try {
      const result = fn(facade);
      if (isThenable(result)) {
        neutraliseThenable(result);
        transaction.abort();
        throw new Error("db.batch callback must not return a thenable");
      }
      if (transaction.hasFailed) {
        const failure = transaction.failure;
        transaction.abort();
        throw failure;
      }

      let plan: OfflineCommitPlan;
      try {
        plan = transaction.plan(this.#version);
      } catch (error) {
        transaction.abort();
        throw error;
      }
      transaction.finish();

      if (!plan.changed) {
        return { version: this.#version };
      }

      this.#batchActive = false;
      this.#activeTransaction = undefined;
      return await this.#commitPlan(plan);
    } finally {
      this.#batchActive = false;
      this.#activeTransaction = undefined;
    }
  }

  async #commitPlan(plan: OfflineCommitPlan): Promise<CommitResult> {
    const values = await Promise.all(
      plan.operations.map((operation) =>
        operation.type === "put"
          ? recordChecksum(
              operation.collection,
              operation.sequence,
              operation.id,
              operation.value,
            )
          : Promise.resolve(undefined),
      ),
    );
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        reject(toOfflineError(error));
      };

      let transaction: IDBTransaction;
      try {
        transaction = this.#db.transaction(
          [RECORD_STORE, META_STORE],
          "readwrite",
          { durability: "strict" },
        );
      } catch (error) {
        fail(error);
        return;
      }

      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        this.#meta = {
          ...this.#meta,
          sequences: plan.sequences,
          version: plan.version,
        };
        this.#state = plan.collections;
        this.#version = plan.version;
        this.#commitBus.notify({
          version: plan.version,
          changes: plan.changes,
        });
        resolve({ version: plan.version });
      };
      transaction.onerror = () => {
        fail(
          transaction.error ??
            new OfflineCorruptionError("Commit transaction failed"),
        );
      };
      transaction.onabort = () => {
        fail(
          transaction.error ??
            new OfflineCorruptionError("Commit transaction aborted"),
        );
      };

      const metaStore = transaction.objectStore(META_STORE);
      const metaRequest = metaStore.get(META_KEY);
      metaRequest.onsuccess = () => {
        if (settled) return;
        try {
          const raw = metaRequest.result;
          if (raw === undefined) {
            throw new OfflineCorruptionError("Database metadata is missing");
          }
          const persisted = parseMeta(raw, this.name);
          if (persisted.dbId !== this.dbId) {
            throw new OfflineCorruptionError("Database identity changed");
          }
          if (persisted.version !== this.#version) {
            throw new OfflineConflictError(
              "Database version changed before commit",
            );
          }

          const recordStore = transaction.objectStore(RECORD_STORE);
          for (let index = 0; index < plan.operations.length; index += 1) {
            const operation = plan.operations[index]!;
            const key = [
              operation.collection,
              operation.sequence,
              operation.id,
            ];
            if (operation.type === "delete") {
              recordStore.delete(key);
            } else {
              recordStore.put(
                { row: operation.value, checksum: values[index] },
                key,
              );
            }
          }
          metaStore.put(
            {
              ...this.#meta,
              sequences: plan.sequences,
              version: plan.version,
            },
            META_KEY,
          );
        } catch (error) {
          try {
            transaction.abort();
          } catch {
            // The transaction may already be aborting.
          }
          fail(error);
        }
      };
    });
  }

  #assertCollection(name: string): void {
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("Collection name must be a non-empty string");
    }
    if (!this.#state.has(name)) {
      throw new Error(`Collection "${name}" does not exist`);
    }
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

function requireChecksumSupport(): void {
  if (
    typeof crypto === "undefined" ||
    crypto.subtle === undefined ||
    typeof crypto.subtle.digest !== "function"
  ) {
    throw new OfflineCapabilityError(
      "SHA-256 checksums require Web Crypto (crypto.subtle)",
    );
  }
}

function requireBasicSupport(): void {
  if (typeof indexedDB === "undefined" || indexedDB === null) {
    throw new OfflineCapabilityError("IndexedDB is not available");
  }
  requireLockSupport();
  requirePersistenceApi();
  requireChecksumSupport();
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
    if (opened.version > FORMAT_VERSION) {
      throw new OfflineFormatTooNewError(
        `Database schema version ${opened.version} is newer than supported version ${FORMAT_VERSION}`,
      );
    }
    const formatVersion = readFormatVersion(rawMeta);
    if (formatVersion > FORMAT_VERSION) {
      throw new OfflineFormatTooNewError(
        `Database format version ${formatVersion} is newer than supported version ${FORMAT_VERSION}`,
      );
    }
    if (formatVersion === LEGACY_FORMAT_VERSION) {
      const legacyMeta = parseMeta(rawMeta, name, LEGACY_FORMAT_VERSION);
      const legacyRecords = await readCommittedRecords(
        opened,
        legacyMeta.collections,
        legacyMeta.sequences,
        LEGACY_FORMAT_VERSION,
      );
      await requireDurabilityAndPersistence();
      const migrated = await migrateLegacyDatabase(
        opened,
        name,
        legacyMeta,
        legacyRecords,
      );
      return new OfflineDatabaseImpl(
        migrated.meta,
        opened,
        lock,
        migrated.records,
      );
    }
    const meta = parseMeta(rawMeta, name);
    const committed = await readCommittedRecords(
      opened,
      meta.collections,
      meta.sequences,
      FORMAT_VERSION,
    );
    await requireDurabilityAndPersistence();
    await clearStaleRecovery(name);
    return new OfflineDatabaseImpl(meta, opened, lock, committed);
  } catch (error) {
    db?.close();
    await lock.release().catch(() => {});
    throw toOfflineError(error);
  }
}

/**
 * Validate and restore an exported backup into a new database under `name`.
 *
 * The backup is fully validated before storage is touched. The restored
 * database keeps the source database id, collections, sequence counters,
 * committed version, creation time, record order, and values. The source
 * database is never opened or modified here.
 *
 * The caller switches explicitly: close the old handle after this resolves,
 * then use the returned handle. The destination name must be unused; this call
 * never overwrites an existing database. If anything fails after the new
 * database was created, only that database is deleted before the error is
 * rethrown, so a retry is safe.
 */
export async function restoreBackup(
  backup: OfflineBackup | string,
  options: RestoreBackupOptions,
): Promise<OfflineDatabase> {
  const name = validateName(options?.name);
  requireBasicSupport();
  const validated = await validateBackup(backup);
  const lock = await acquireLock(name);
  const idbName = databaseName(name);
  let db: IDBDatabase | undefined;
  let created = false;

  try {
    if (await databaseExists(idbName)) {
      throw new OfflineAlreadyExistsError(`Database "${name}" already exists`);
    }
    await requireDurabilityAndPersistence();
    const meta: StoredMeta = {
      formatVersion: FORMAT_VERSION,
      dbId: validated.meta.dbId,
      name,
      collections: [...validated.meta.collections],
      sequences: { ...validated.meta.sequences },
      version: validated.meta.version,
      createdAt: validated.meta.createdAt,
    };
    db = await openNewDb(idbName);
    created = true;
    await writeDatabaseSnapshot(db, meta, validated.records);

    const verified = await readDatabaseSnapshot(db, name);
    if (snapshotFingerprint(verified.meta, verified.records) !== snapshotFingerprint(meta, validated.records)) {
      throw new OfflineCorruptionError(
        "Restored database does not match the backup",
      );
    }
    return new OfflineDatabaseImpl(
      verified.meta,
      db,
      lock,
      verified.records,
    );
  } catch (error) {
    db?.close();
    if (created) {
      await deleteDatabase(idbName).catch(() => {});
    }
    await lock.release().catch(() => {});
    throw toOfflineError(error);
  }
}

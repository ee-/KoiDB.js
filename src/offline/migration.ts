import {
  createLegacyBackup,
  readDatabaseSnapshot,
  snapshotFingerprint,
  validateBackup,
  writeDatabaseSnapshot,
  type DatabaseSnapshot,
  type OfflineBackup,
} from "./backup.js";
import {
  OfflineBusyError,
  OfflineCorruptionError,
  toOfflineError,
} from "./errors.js";
import {
  FORMAT_VERSION,
  LEGACY_FORMAT_VERSION,
  databaseExists,
  deleteDatabase,
  requestResult,
  transactionDone,
  type CommittedRecord,
  type StoredMeta,
} from "./store.js";

export const RECOVERY_STORE = "backup";
export const RECOVERY_KEY = "backup";

export function recoveryDatabaseName(name: string): string {
  return `koidb-recovery:${name}`;
}

function validateRecoveryName(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError("Database name must be a non-empty string");
  }
  return value;
}

function openRecoveryDb(name: string): Promise<IDBDatabase> {
  const idbName = recoveryDatabaseName(name);
  return new Promise((resolve, reject) => {
    let settled = false;
    const request = indexedDB.open(idbName, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(RECOVERY_STORE)) {
        request.result.createObjectStore(RECOVERY_STORE);
      }
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new OfflineBusyError(`Recovery database "${name}" is blocked`));
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(toOfflineError(request.error));
    };
    request.onsuccess = () => {
      if (settled) return;
      settled = true;
      resolve(request.result);
    };
  });
}

async function readRecoveryRaw(name: string): Promise<unknown | undefined> {
  if (!(await databaseExists(recoveryDatabaseName(name)))) return undefined;
  const db = await openRecoveryDb(name);
  try {
    if (!db.objectStoreNames.contains(RECOVERY_STORE)) {
      throw new OfflineCorruptionError("Migration recovery store is missing");
    }
    const transaction = db.transaction(RECOVERY_STORE, "readonly");
    const done = transactionDone(transaction);
    try {
      const value = await requestResult(
        transaction.objectStore(RECOVERY_STORE).get(RECOVERY_KEY),
      );
      await done;
      return value;
    } catch (error) {
      done.catch(() => {});
      throw error;
    }
  } finally {
    db.close();
  }
}

/**
 * Return the retained v1 recovery backup for a database name, or null when no
 * copy is present. The returned object is a standard legacy v1 backup that can
 * be passed to restoreBackup directly.
 */
export async function readMigrationRecovery(
  name: string,
): Promise<OfflineBackup | null> {
  const raw = await readRecoveryRaw(validateRecoveryName(name));
  if (raw === undefined) return null;
  await validateBackup(raw);
  return raw as OfflineBackup;
}

/** Remove the retained migration recovery copy, if any. */
export async function clearMigrationRecovery(name: string): Promise<void> {
  const validName = validateRecoveryName(name);
  if (!(await databaseExists(recoveryDatabaseName(validName)))) return;
  await deleteDatabase(recoveryDatabaseName(validName));
}

async function writeRecoveryBackup(
  name: string,
  backup: OfflineBackup,
): Promise<void> {
  const db = await openRecoveryDb(name);
  try {
    const transaction = db.transaction(RECOVERY_STORE, "readwrite", {
      durability: "strict",
    });
    const done = transactionDone(transaction);
    try {
      transaction.objectStore(RECOVERY_STORE).put(backup, RECOVERY_KEY);
      await done;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // The transaction may already be aborting.
      }
      done.catch(() => {});
      throw error;
    }
  } finally {
    db.close();
  }
}

/**
 * Migrate a validated legacy v1 database to v2.
 *
 * The recovery backup is written and verified before any v1 data is touched.
 * The record/meta rewrite is one strict transaction: a failure leaves the v1
 * database intact and the recovery copy available. The copy is removed only
 * after the v2 snapshot has been read back and compared. Cleanup failure is
 * best effort; a later open clears a stale copy after verifying v2.
 */
export async function migrateLegacyDatabase(
  db: IDBDatabase,
  name: string,
  legacyMeta: StoredMeta,
  records: readonly CommittedRecord[],
): Promise<DatabaseSnapshot> {
  if (legacyMeta.formatVersion !== LEGACY_FORMAT_VERSION) {
    throw new OfflineCorruptionError("Migration source is not a v1 database");
  }
  const backup = await createLegacyBackup(legacyMeta, records);
  await writeRecoveryBackup(name, backup);

  const meta: StoredMeta = { ...legacyMeta, formatVersion: FORMAT_VERSION };
  await writeDatabaseSnapshot(db, meta, records);
  const verified = await readDatabaseSnapshot(db, name);
  if (
    snapshotFingerprint(verified.meta, verified.records) !==
    snapshotFingerprint(meta, records)
  ) {
    throw new OfflineCorruptionError("Migrated database does not match the v1 source");
  }
  await clearMigrationRecovery(name).catch(() => {});
  return verified;
}

/** Current-format open helper that removes a stale retained copy after verification. */
export async function clearStaleRecovery(name: string): Promise<void> {
  await clearMigrationRecovery(name).catch(() => {});
}

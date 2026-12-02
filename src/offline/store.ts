import type { Key } from "../types.js";
import { isValidKey } from "../validate.js";
import {
  OfflineBusyError,
  OfflineCapabilityError,
  OfflineCorruptionError,
  OfflineFormatTooNewError,
  OfflinePermissionError,
  toOfflineError,
} from "./errors.js";

export const FORMAT_VERSION = 1;
export const META_STORE = "meta";
export const RECORD_STORE = "records";
export const META_KEY = "database";

export interface StoredMeta {
  readonly formatVersion: number;
  readonly dbId: string;
  readonly name: string;
  readonly collections: readonly string[];
  readonly version: number;
  readonly createdAt: string;
}

export interface CommittedRecord {
  readonly collection: string;
  readonly id: Key;
  readonly value: unknown;
}

export interface HeldLock {
  release(): Promise<void>;
}

export function databaseName(name: string): string {
  return `koidb:${name}`;
}

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  throw new OfflineCapabilityError("crypto.randomUUID is required to create a database");
}

export function createMeta(name: string, collections: readonly string[]): StoredMeta {
  return {
    formatVersion: FORMAT_VERSION,
    dbId: randomId(),
    name,
    collections: [...collections],
    version: 0,
    createdAt: new Date().toISOString(),
  };
}

export function parseMeta(value: unknown, expectedName: string): StoredMeta {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new OfflineCorruptionError("Database metadata is not an object");
  }

  // IndexedDB metadata is untyped; every field is validated below.
  const meta = new Map<string, unknown>(Object.entries(value));
  const formatVersion = meta.get("formatVersion");
  if (
    typeof formatVersion !== "number" ||
    !Number.isSafeInteger(formatVersion) ||
    formatVersion < 1
  ) {
    throw new OfflineCorruptionError("Database format version is invalid");
  }
  if (formatVersion > FORMAT_VERSION) {
    throw new OfflineFormatTooNewError(
      `Database format version ${formatVersion} is newer than supported version ${FORMAT_VERSION}`,
    );
  }
  if (formatVersion !== FORMAT_VERSION) {
    throw new OfflineCorruptionError("Database format version is not supported");
  }

  const dbId = meta.get("dbId");
  if (typeof dbId !== "string" || dbId.length === 0) {
    throw new OfflineCorruptionError("Database id is missing");
  }
  if (meta.get("name") !== expectedName) {
    throw new OfflineCorruptionError("Database metadata name does not match");
  }

  const collections = meta.get("collections");
  if (!Array.isArray(collections)) {
    throw new OfflineCorruptionError("Database collections are missing");
  }
  const seen = new Set<string>();
  for (const collection of collections) {
    if (typeof collection !== "string" || collection.length === 0 || seen.has(collection)) {
      throw new OfflineCorruptionError("Database collections are invalid");
    }
    seen.add(collection);
  }

  const version = meta.get("version");
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
    throw new OfflineCorruptionError("Database committed version is invalid");
  }

  const createdAt = meta.get("createdAt");
  if (typeof createdAt !== "string" || createdAt.length === 0) {
    throw new OfflineCorruptionError("Database creation time is missing");
  }

  return {
    formatVersion,
    dbId,
    name: expectedName,
    collections: [...collections],
    version,
    createdAt,
  };
}

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(toOfflineError(request.error));
  });
}

export function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(toOfflineError(transaction.error));
    transaction.onabort = () => reject(toOfflineError(transaction.error));
  });
}

export function openNewDb(name: string, meta: StoredMeta): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let upgraded = false;
    let blocked = false;
    let settled = false;
    const request = indexedDB.open(name, FORMAT_VERSION);

    request.onupgradeneeded = () => {
      upgraded = true;
      const db = request.result;
      db.createObjectStore(META_STORE);
      db.createObjectStore(RECORD_STORE);
      request.transaction?.objectStore(META_STORE).put(meta, META_KEY);
    };
    request.onblocked = () => {
      blocked = true;
      if (!settled) {
        settled = true;
        reject(
          new OfflineBusyError(
            `Database "${meta.name}" is blocked by another connection`,
          ),
        );
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked || !upgraded) {
        db.close();
        if (!settled) {
          settled = true;
          reject(
            new OfflineCorruptionError(
              `Database "${meta.name}" already exists without KoiDB metadata`,
            ),
          );
        }
        return;
      }
      if (!settled) {
        settled = true;
        resolve(db);
      }
    };
    request.onerror = () => {
      if (!settled) {
        settled = true;
        reject(toOfflineError(request.transaction?.error ?? request.error));
      }
    };
  });
}

export function openExistingDb(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let missing = false;
    let settled = false;
    const request = indexedDB.open(name);

    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onsuccess = () => {
      if (missing) {
        request.result.close();
        if (!settled) {
          settled = true;
          resolve(null);
        }
        return;
      }
      if (!settled) {
        settled = true;
        resolve(request.result);
      }
    };
    request.onerror = (event) => {
      if (missing) {
        event.preventDefault();
        if (!settled) {
          settled = true;
          resolve(null);
        }
        return;
      }
      if (!settled) {
        settled = true;
        reject(toOfflineError(request.error));
      }
    };
  });
}

export async function databaseExists(name: string): Promise<boolean> {
  const factory: IDBFactory & {
    databases?: () => Promise<readonly IDBDatabaseInfo[]>;
  } = indexedDB;
  if (typeof factory.databases === "function") {
    try {
      const databases = await factory.databases();
      return databases.some((database) => database.name === name);
    } catch {
      // Fall through to a non-creating open probe.
    }
  }
  const db = await openExistingDb(name);
  if (db === null) return false;
  db.close();
  return true;
}

export async function readMeta(db: IDBDatabase): Promise<unknown> {
  if (!db.objectStoreNames.contains(META_STORE)) return undefined;
  const transaction = db.transaction(META_STORE, "readonly");
  const done = transactionDone(transaction);
  try {
    const value = await requestResult(
      transaction.objectStore(META_STORE).get(META_KEY),
    );
    await done;
    return value;
  } catch (error) {
    done.catch(() => {});
    throw error;
  }
}

export async function readCommittedRecords(
  db: IDBDatabase,
): Promise<readonly CommittedRecord[]> {
  if (!db.objectStoreNames.contains(RECORD_STORE)) {
    throw new OfflineCorruptionError("Database record store is missing");
  }
  const transaction = db.transaction(RECORD_STORE, "readonly");
  const done = transactionDone(transaction);
  const store = transaction.objectStore(RECORD_STORE);
  try {
    const [keys, values] = await Promise.all([
      requestResult(store.getAllKeys()),
      requestResult(store.getAll()),
    ]);
    await done;

    const records: CommittedRecord[] = [];
    for (let index = 0; index < keys.length; index += 1) {
      const key: unknown = keys[index];
      if (!Array.isArray(key) || key.length !== 2) {
        throw new OfflineCorruptionError(
          "Database record key is not a [collection, id] pair",
        );
      }
      const collection: unknown = key[0];
      const id: unknown = key[1];
      if (
        typeof collection !== "string" ||
        collection.length === 0 ||
        !isValidKey(id)
      ) {
        throw new OfflineCorruptionError(
          "Database record key is not a [collection, id] pair",
        );
      }
      records.push({ collection, id, value: values[index] });
    }
    return records;
  } catch (error) {
    done.catch(() => {});
    throw error;
  }
}

export async function probeStrictDurability(): Promise<boolean> {
  const name = `koidb:probe:${randomProbeId()}`;
  let db: IDBDatabase | undefined;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      let blocked = false;
      let settled = false;
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("probe");
      };
      request.onblocked = () => {
        blocked = true;
        if (!settled) {
          settled = true;
          reject(new Error("Durability probe was blocked"));
        }
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          reject(request.error);
        }
      };
      request.onsuccess = () => {
        if (blocked) {
          request.result.close();
          return;
        }
        if (!settled) {
          settled = true;
          resolve(request.result);
        }
      };
    });
    const transaction = db.transaction(["probe"], "readwrite", {
      durability: "strict",
    });
    const done = transactionDone(transaction);
    transaction.objectStore("probe").put(1, "probe");
    await done;
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
    indexedDB.deleteDatabase(name);
  }
}

function randomProbeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function acquireLock(name: string): Promise<HeldLock> {
  const lockName = `koidb:lock:${name}`;
  return new Promise((resolve, reject) => {
    let releaseHold: (() => void) | undefined;
    const hold = new Promise<void>((resolveHold) => {
      releaseHold = resolveHold;
    });
    let settled = false;
    let request: Promise<void> | undefined;

    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      const mapped = toOfflineError(error);
      reject(
        mapped instanceof OfflineCorruptionError
          ? new OfflineCapabilityError("Web Locks are unavailable", { cause: error })
          : mapped,
      );
    };

    try {
      request = navigator.locks.request(
        lockName,
        { mode: "exclusive", ifAvailable: true },
        async (lock) => {
          if (lock === null) {
            if (!settled) {
              settled = true;
              reject(
                new OfflineBusyError(
                  `Database "${name}" is already open in another context`,
                ),
              );
            }
            return;
          }
          if (!settled) {
            settled = true;
            resolve({
              release: async () => {
                releaseHold?.();
                await request;
              },
            });
          }
          await hold;
        },
      );
    } catch (error) {
      fail(error);
      return;
    }

    request.catch(fail);
  });
}

export function requireLockSupport(): void {
  if (typeof navigator === "undefined" || navigator.locks === undefined) {
    throw new OfflineCapabilityError("Web Locks are not available");
  }
}

export function requirePersistenceApi(): void {
  if (
    typeof navigator === "undefined" ||
    navigator.storage === undefined ||
    typeof navigator.storage.persist !== "function" ||
    typeof navigator.storage.persisted !== "function"
  ) {
    throw new OfflineCapabilityError(
      "The Storage API persist() and persisted() are not available",
    );
  }
}

export async function requestPersistence(): Promise<void> {
  let granted: boolean;
  try {
    granted = await navigator.storage.persist();
  } catch (error) {
    throw new OfflinePermissionError("Persistent storage request failed", {
      cause: error,
    });
  }
  if (!granted) {
    throw new OfflinePermissionError("Persistent storage was not granted");
  }

  let persisted: boolean;
  try {
    persisted = await navigator.storage.persisted();
  } catch (error) {
    throw new OfflinePermissionError("Persistent storage state could not be read", {
      cause: error,
    });
  }
  if (!persisted) {
    throw new OfflinePermissionError("Persistent storage was not granted");
  }
}

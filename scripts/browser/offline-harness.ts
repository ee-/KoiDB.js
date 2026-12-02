import type {
  OfflineAlreadyExistsError,
  OfflineBusyError,
  OfflineCapabilityError,
  OfflineConflictError,
  OfflineCorruptionError,
  OfflineDatabase,
  OfflineDbOptions,
  OfflineError,
  OfflineFormatTooNewError,
  OfflineNotFoundError,
  OfflinePermissionError,
  OfflineQuotaError,
  OfflineSupport,
} from "../../src/offline/index.js";
import type { CommittedRecord } from "../../src/offline/store.js";
import type { Key, Row } from "../../src/types.js";

interface OfflineApi {
  readonly OfflineError: typeof OfflineError;
  readonly OfflineCapabilityError: typeof OfflineCapabilityError;
  readonly OfflinePermissionError: typeof OfflinePermissionError;
  readonly OfflineBusyError: typeof OfflineBusyError;
  readonly OfflineNotFoundError: typeof OfflineNotFoundError;
  readonly OfflineAlreadyExistsError: typeof OfflineAlreadyExistsError;
  readonly OfflineFormatTooNewError: typeof OfflineFormatTooNewError;
  readonly OfflineCorruptionError: typeof OfflineCorruptionError;
  readonly OfflineQuotaError: typeof OfflineQuotaError;
  readonly OfflineConflictError: typeof OfflineConflictError;
  probeOfflineSupport(): Promise<OfflineSupport>;
  createOfflineDb(options: OfflineDbOptions): Promise<OfflineDatabase>;
  openOfflineDb(options: { readonly name: string }): Promise<OfflineDatabase>;
}

interface OfflineStoreApi {
  readCommittedRecords(
    db: IDBDatabase,
    collections: readonly string[],
    sequences: Readonly<Record<string, number>>,
  ): Promise<readonly CommittedRecord[]>;
}

export interface OfflineInfo {
  readonly name: string;
  readonly dbId: string;
  readonly formatVersion: number;
  readonly version: number;
  readonly collections: readonly string[];
}

export interface OfflineErrorInfo {
  readonly ok: false;
  readonly name: string;
  readonly code: string | null;
  readonly message: string;
  readonly classes: readonly string[];
}

export type OfflineCallResult<T> =
  | { readonly ok: true; readonly value: T }
  | OfflineErrorInfo;

export interface OfflineErrorClassFact {
  readonly name: string;
  readonly code: string;
  readonly extendsBase: boolean;
  readonly isError: boolean;
}

export interface OfflineLoadedRecord {
  readonly collection: string;
  readonly sequence: number;
  readonly id: Key;
  readonly value: Row;
}

export interface OfflineSeedRecord {
  readonly collection: string;
  readonly sequence: number;
  readonly id: Key;
  readonly value: unknown;
}

export interface OfflineTestApi {
  probe(): Promise<OfflineSupport>;
  create(options: {
    readonly name: string;
    readonly collections?: readonly string[];
  }): Promise<OfflineCallResult<{ readonly handle: number; readonly info: OfflineInfo }>>;
  open(options: {
    readonly name: string;
  }): Promise<OfflineCallResult<{ readonly handle: number; readonly info: OfflineInfo }>>;
  close(handle: number): Promise<OfflineCallResult<null>>;
  seedMeta(request: {
    readonly name: string;
    readonly meta: unknown;
    readonly omitMeta?: boolean;
    readonly omitMetaStore?: boolean;
    readonly omitRecordsStore?: boolean;
    readonly version?: number;
  }): Promise<OfflineCallResult<null>>;
  seedRecords(request: {
    readonly name: string;
    readonly records: readonly OfflineSeedRecord[];
  }): Promise<OfflineCallResult<null>>;
  seedRawRecord(request: {
    readonly name: string;
    readonly key: IDBValidKey;
    readonly value: unknown;
  }): Promise<OfflineCallResult<null>>;
  loadRecords(request: {
    readonly name: string;
    readonly collections: readonly string[];
    readonly sequences: Readonly<Record<string, number>>;
  }): Promise<OfflineCallResult<readonly OfflineLoadedRecord[]>>;
  readMeta(name: string): Promise<OfflineCallResult<unknown>>;
  listDbs(): Promise<readonly string[]>;
  errorClassFacts(): Promise<readonly OfflineErrorClassFact[]>;
}

declare global {
  interface Window {
    __koidbOffline?: OfflineTestApi;
  }
}

export function install(api: OfflineApi, store: OfflineStoreApi, target: Window): void {
  const handles = new Map<number, OfflineDatabase>();
  let nextHandle = 1;

  function describe(db: OfflineDatabase): OfflineInfo {
    return {
      name: db.name,
      dbId: db.dbId,
      formatVersion: db.formatVersion,
      version: db.version,
      collections: [...db.collections],
    };
  }

  function errorClassNames(error: unknown): string[] {
    const names: string[] = [];
    if (error instanceof api.OfflineError) names.push("OfflineError");
    if (error instanceof api.OfflineCapabilityError) names.push("OfflineCapabilityError");
    if (error instanceof api.OfflinePermissionError) names.push("OfflinePermissionError");
    if (error instanceof api.OfflineBusyError) names.push("OfflineBusyError");
    if (error instanceof api.OfflineNotFoundError) names.push("OfflineNotFoundError");
    if (error instanceof api.OfflineAlreadyExistsError) {
      names.push("OfflineAlreadyExistsError");
    }
    if (error instanceof api.OfflineFormatTooNewError) {
      names.push("OfflineFormatTooNewError");
    }
    if (error instanceof api.OfflineCorruptionError) names.push("OfflineCorruptionError");
    if (error instanceof api.OfflineQuotaError) names.push("OfflineQuotaError");
    if (error instanceof api.OfflineConflictError) names.push("OfflineConflictError");
    return names;
  }

  function errorInfo(error: unknown): OfflineErrorInfo {
    let name = "Unknown";
    let message = String(error);
    let code: string | null = null;
    if (error instanceof Error) {
      name = error.name;
      message = error.message;
    }
    if (typeof error === "object" && error !== null && "code" in error) {
      const value: unknown = error.code;
      if (typeof value === "string") code = value;
    }
    return { ok: false, name, code, message, classes: errorClassNames(error) };
  }

  async function capture<T>(
    operation: () => Promise<T> | T,
  ): Promise<OfflineCallResult<T>> {
    try {
      return { ok: true, value: await operation() };
    } catch (error) {
      return errorInfo(error);
    }
  }

  async function openRaw(
    name: string,
    version: number,
    createRecordsStore: boolean,
    createMetaStore: boolean,
  ): Promise<IDBDatabase> {
    const dbName = `koidb:${name}`;
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (createMetaStore && !db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta");
        }
        if (createRecordsStore && !db.objectStoreNames.contains("records")) {
          db.createObjectStore("records");
        }
      };
      request.onblocked = () => reject(new Error("Fixture database is blocked"));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function openExistingRaw(name: string): Promise<IDBDatabase | null> {
    const dbName = `koidb:${name}`;
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === dbName)) return null;
    return new Promise((resolve, reject) => {
      let missing = false;
      const request = indexedDB.open(dbName);
      request.onupgradeneeded = () => {
        missing = true;
        request.transaction?.abort();
      };
      request.onblocked = () => reject(new Error("Fixture database is blocked"));
      request.onerror = (event) => {
        if (missing) {
          event.preventDefault();
          resolve(null);
          return;
        }
        reject(request.error);
      };
      request.onsuccess = () => {
        if (missing) {
          request.result.close();
          resolve(null);
          return;
        }
        resolve(request.result);
      };
    });
  }

  function transactionDone(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  function requestValue<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function seedMeta(request: {
    readonly name: string;
    readonly meta: unknown;
    readonly omitMeta?: boolean;
    readonly omitMetaStore?: boolean;
    readonly omitRecordsStore?: boolean;
    readonly version?: number;
  }): Promise<void> {
    const db = await openRaw(
      request.name,
      request.version ?? 1,
      request.omitRecordsStore !== true,
      request.omitMetaStore !== true,
    );
    try {
      if (request.omitMeta === true) return;
      const transaction = db.transaction("meta", "readwrite");
      const done = transactionDone(transaction);
      transaction.objectStore("meta").put(request.meta, "database");
      await done;
    } finally {
      db.close();
    }
  }

  async function seedRecords(request: {
    readonly name: string;
    readonly records: readonly OfflineSeedRecord[];
  }): Promise<void> {
    const db = await openExistingRaw(request.name);
    if (db === null) throw new Error(`Fixture database "${request.name}" is missing`);
    try {
      const transaction = db.transaction("records", "readwrite");
      const done = transactionDone(transaction);
      const records = transaction.objectStore("records");
      for (const record of request.records) {
        records.put(record.value, [record.collection, record.sequence, record.id]);
      }
      await done;
    } finally {
      db.close();
    }
  }

  async function seedRawRecord(request: {
    readonly name: string;
    readonly key: IDBValidKey;
    readonly value: unknown;
  }): Promise<void> {
    const db = await openExistingRaw(request.name);
    if (db === null) throw new Error(`Fixture database "${request.name}" is missing`);
    try {
      const transaction = db.transaction("records", "readwrite");
      const done = transactionDone(transaction);
      transaction.objectStore("records").put(request.value, request.key);
      await done;
    } finally {
      db.close();
    }
  }

  async function loadRecords(request: {
    readonly name: string;
    readonly collections: readonly string[];
    readonly sequences: Readonly<Record<string, number>>;
  }): Promise<readonly OfflineLoadedRecord[]> {
    const db = await openExistingRaw(request.name);
    if (db === null) throw new Error(`Fixture database "${request.name}" is missing`);
    try {
      return await store.readCommittedRecords(
        db,
        request.collections,
        request.sequences,
      );
    } finally {
      db.close();
    }
  }

  async function readMeta(name: string): Promise<unknown> {
    const db = await openExistingRaw(name);
    if (db === null) return null;
    try {
      if (!db.objectStoreNames.contains("meta")) return null;
      const transaction = db.transaction("meta", "readonly");
      const done = transactionDone(transaction);
      const value = await requestValue(transaction.objectStore("meta").get("database"));
      await done;
      return value === undefined ? null : value;
    } finally {
      db.close();
    }
  }

  target.__koidbOffline = {
    probe() {
      return api.probeOfflineSupport();
    },

    async create(options) {
      return capture(async () => {
        const db = await api.createOfflineDb(options);
        const handle = nextHandle;
        nextHandle += 1;
        handles.set(handle, db);
        return { handle, info: describe(db) };
      });
    },

    async open(options) {
      return capture(async () => {
        const db = await api.openOfflineDb(options);
        const handle = nextHandle;
        nextHandle += 1;
        handles.set(handle, db);
        return { handle, info: describe(db) };
      });
    },

    async close(handle) {
      return capture(async () => {
        const db = handles.get(handle);
        if (db === undefined) throw new Error(`Unknown offline handle ${handle}`);
        await db.close();
        handles.delete(handle);
        return null;
      });
    },

    seedMeta(request) {
      return capture(async () => {
        await seedMeta(request);
        return null;
      });
    },

    seedRecords(request) {
      return capture(async () => {
        await seedRecords(request);
        return null;
      });
    },

    seedRawRecord(request) {
      return capture(async () => {
        await seedRawRecord(request);
        return null;
      });
    },

    loadRecords(request) {
      return capture(() => loadRecords(request));
    },

    readMeta(name) {
      return capture(() => readMeta(name));
    },

    async listDbs() {
      const databases = await indexedDB.databases();
      const names: string[] = [];
      for (const database of databases) {
        if (typeof database.name === "string") names.push(database.name);
      }
      return names;
    },

    async errorClassFacts() {
      const samples: Array<readonly [string, Error & { readonly code: string }]> = [
        ["OfflineCapabilityError", new api.OfflineCapabilityError("probe")],
        ["OfflinePermissionError", new api.OfflinePermissionError("probe")],
        ["OfflineBusyError", new api.OfflineBusyError("probe")],
        ["OfflineNotFoundError", new api.OfflineNotFoundError("probe")],
        ["OfflineAlreadyExistsError", new api.OfflineAlreadyExistsError("probe")],
        ["OfflineFormatTooNewError", new api.OfflineFormatTooNewError("probe")],
        ["OfflineCorruptionError", new api.OfflineCorruptionError("probe")],
        ["OfflineQuotaError", new api.OfflineQuotaError("probe")],
        ["OfflineConflictError", new api.OfflineConflictError("probe")],
      ];
      return samples.map(([name, error]) => ({
        name,
        code: error.code,
        extendsBase: error instanceof api.OfflineError,
        isError: error instanceof Error,
      }));
    },
  };
}

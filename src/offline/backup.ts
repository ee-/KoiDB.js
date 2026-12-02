import type { Key, Row } from "../types.js";
import { isValidKey, snapshotRecord } from "../validate.js";
import {
  OfflineCapabilityError,
  OfflineCorruptionError,
  OfflineFormatTooNewError,
  toOfflineError,
} from "./errors.js";
import {
  META_KEY,
  META_STORE,
  RECORD_STORE,
  parseCommittedRecords,
  parseMeta,
  requestResult,
  transactionDone,
  type CommittedRecord,
  type StoredMeta,
} from "./store.js";

export const BACKUP_FORMAT = "koidb-backup";
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_CHECKSUM_ALGORITHM = "SHA-256";

export interface BackupDatabase {
  readonly dbId: string;
  readonly name: string;
  readonly collections: readonly string[];
  readonly sequences: Readonly<Record<string, number>>;
  readonly version: number;
  readonly createdAt: string;
}

export interface BackupRecord {
  readonly collection: string;
  readonly sequence: number;
  readonly id: Key;
  readonly value: Row;
}

export interface BackupChecksum {
  readonly algorithm: typeof BACKUP_CHECKSUM_ALGORITHM;
  readonly value: string;
}

/**
 * A complete committed point of one offline database, portable as JSON.
 *
 * `checksum.value` is the lowercase hexadecimal SHA-256 of the canonical JSON
 * of every other field. Canonical JSON sorts object keys and preserves array
 * order; see `docs/adr/0003-backup-format.md`.
 */
export interface OfflineBackup {
  readonly format: typeof BACKUP_FORMAT;
  readonly formatVersion: number;
  readonly exportedAt: string;
  readonly database: BackupDatabase;
  readonly records: readonly BackupRecord[];
  readonly checksum: BackupChecksum;
}

export interface RestoreBackupOptions {
  readonly name: string;
}

interface BackupContent {
  readonly format: typeof BACKUP_FORMAT;
  readonly formatVersion: typeof BACKUP_FORMAT_VERSION;
  readonly exportedAt: string;
  readonly database: BackupDatabase;
  readonly records: readonly BackupRecord[];
}

export interface DatabaseSnapshot {
  readonly meta: StoredMeta;
  readonly records: readonly CommittedRecord[];
}

export interface ValidatedBackup extends DatabaseSnapshot {
  readonly exportedAt: string;
}

const TOP_LEVEL_KEYS = [
  "format",
  "formatVersion",
  "exportedAt",
  "database",
  "records",
  "checksum",
] as const;
const DATABASE_KEYS = [
  "dbId",
  "name",
  "collections",
  "sequences",
  "version",
  "createdAt",
] as const;
const RECORD_KEYS = ["collection", "sequence", "id", "value"] as const;
const CHECKSUM_KEYS = ["algorithm", "value"] as const;
const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}

function assertVersionConsistency(
  meta: StoredMeta,
  records: readonly CommittedRecord[],
): void {
  const hasSequences = meta.collections.some(
    (collection) => meta.sequences[collection] > 0,
  );
  if (meta.version === 0 && (records.length > 0 || hasSequences)) {
    throw corruption(
      "Backup version is inconsistent with its records and sequence counters",
    );
  }
  if (meta.version > 0 && records.length === 0 && !hasSequences) {
    throw corruption(
      "Backup version is inconsistent with its records and sequence counters",
    );
  }
}

function corruption(message: string, cause?: unknown): OfflineCorruptionError {
  return cause === undefined
    ? new OfflineCorruptionError(message)
    : new OfflineCorruptionError(message, { cause });
}

function plainObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw corruption(`${label} must be an object`);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw corruption(`${label} must be a plain object`);
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  label: string,
): void {
  const keys = Reflect.ownKeys(value);
  if (keys.length !== expected.length) {
    throw corruption(`${label} has unexpected fields`);
  }
  for (const key of keys) {
    if (typeof key !== "string" || !expected.includes(key)) {
      throw corruption(`${label} has unexpected fields`);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !("value" in descriptor)) {
      throw corruption(`${label} has an invalid field`);
    }
  }
}

/**
 * Deterministic JSON with lexicographically sorted object keys. The backup
 * format never contains arrays with holes or non-JSON values.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw corruption("Backup contains a non-finite number");
    }
    // JSON cannot distinguish -0 from 0; checksum the serialized form so a
    // backup stored as JSON text keeps verifying.
    return JSON.stringify(value) as string;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  throw corruption("Backup contains a value that is not JSON");
}

async function sha256Hex(text: string): Promise<string> {
  const cryptoValue: Crypto | undefined = globalThis.crypto;
  const subtle = cryptoValue?.subtle;
  if (subtle === undefined || typeof subtle.digest !== "function") {
    throw new OfflineCapabilityError(
      "SHA-256 backup checksums require Web Crypto (crypto.subtle)",
    );
  }
  let digest: ArrayBuffer;
  try {
    digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  } catch (error) {
    throw new OfflineCapabilityError(
      "The browser could not compute the SHA-256 backup checksum",
      { cause: error },
    );
  }
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function databaseContent(meta: StoredMeta): BackupDatabase {
  return {
    dbId: meta.dbId,
    name: meta.name,
    collections: [...meta.collections],
    sequences: Object.fromEntries(
      meta.collections.map((collection) => [collection, meta.sequences[collection]]),
    ),
    version: meta.version,
    createdAt: meta.createdAt,
  };
}

function recordContent(record: CommittedRecord): BackupRecord {
  return {
    collection: record.collection,
    sequence: record.sequence,
    id: record.id,
    value: Object.fromEntries(Object.entries(record.value)),
  };
}

function backupContent(
  meta: StoredMeta,
  records: readonly CommittedRecord[],
  exportedAt: string,
): BackupContent {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt,
    database: databaseContent(meta),
    records: records.map(recordContent),
  };
}

/**
 * Stable fingerprint of the persisted database content, excluding the export
 * timestamp. Used to verify a restored database after its write transaction.
 */
export function snapshotFingerprint(
  meta: StoredMeta,
  records: readonly CommittedRecord[],
): string {
  return canonicalJson({
    database: databaseContent(meta),
    records: records.map(recordContent),
  });
}

export async function createBackup(
  meta: StoredMeta,
  records: readonly CommittedRecord[],
): Promise<OfflineBackup> {
  assertVersionConsistency(meta, records);
  const exportedAt = new Date().toISOString();
  const value = await sha256Hex(canonicalJson(backupContent(meta, records, exportedAt)));
  return {
    ...backupContent(meta, records, exportedAt),
    checksum: { algorithm: BACKUP_CHECKSUM_ALGORITHM, value },
  };
}

/**
 * Read metadata and records from one readonly IndexedDB transaction over both
 * stores. A commit writes both stores in one strict transaction, so this is one
 * committed point even while another commit is in flight.
 */
export async function readDatabaseSnapshot(
  db: IDBDatabase,
  expectedName: string,
): Promise<DatabaseSnapshot> {
  if (!db.objectStoreNames.contains(META_STORE)) {
    throw corruption("Database metadata store is missing");
  }
  if (!db.objectStoreNames.contains(RECORD_STORE)) {
    throw corruption("Database record store is missing");
  }

  const transaction = db.transaction([META_STORE, RECORD_STORE], "readonly");
  const done = transactionDone(transaction);
  try {
    const recordStore = transaction.objectStore(RECORD_STORE);
    const [rawMeta, keys, values] = await Promise.all([
      requestResult(transaction.objectStore(META_STORE).get(META_KEY)),
      requestResult(recordStore.getAllKeys()),
      requestResult(recordStore.getAll()),
    ]);
    await done;
    if (rawMeta === undefined) {
      throw corruption("Database metadata is missing");
    }
    const meta = parseMeta(rawMeta, expectedName);
    const records = parseCommittedRecords(
      keys,
      values,
      meta.collections,
      meta.sequences,
    );
    return { meta, records };
  } catch (error) {
    done.catch(() => {});
    throw error;
  }
}

function parseBackupJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch (error) {
    throw corruption("Backup JSON is truncated or invalid", error);
  }
}

/**
 * Validate and authenticate a complete backup before any database is created.
 * The checksum is checked last, after the whole structure is known to be sound.
 */
export async function validateBackup(input: unknown): Promise<ValidatedBackup> {
  const raw = typeof input === "string" ? parseBackupJson(input) : input;
  const top = plainObject(raw, "Backup");
  assertExactKeys(top, TOP_LEVEL_KEYS, "Backup");

  if (top.format !== BACKUP_FORMAT) {
    throw corruption("Backup format is not supported");
  }
  const formatVersion = top.formatVersion;
  if (
    typeof formatVersion !== "number" ||
    !Number.isSafeInteger(formatVersion) ||
    formatVersion < 1
  ) {
    throw corruption("Backup format version is invalid");
  }
  if (formatVersion > BACKUP_FORMAT_VERSION) {
    throw new OfflineFormatTooNewError(
      `Backup format version ${formatVersion} is newer than supported version ${BACKUP_FORMAT_VERSION}`,
    );
  }
  if (formatVersion !== BACKUP_FORMAT_VERSION) {
    throw corruption("Backup format version is not supported");
  }

  const exportedAt = top.exportedAt;
  if (!isIsoTimestamp(exportedAt)) {
    throw corruption("Backup export timestamp is not a valid ISO-8601 timestamp");
  }

  const databaseValue = plainObject(top.database, "Backup database");
  assertExactKeys(databaseValue, DATABASE_KEYS, "Backup database");
  if (typeof databaseValue.name !== "string" || databaseValue.name.length === 0) {
    throw corruption("Backup database name is missing");
  }
  if (!isIsoTimestamp(databaseValue.createdAt)) {
    throw corruption("Backup creation time is not a valid ISO-8601 timestamp");
  }
  const meta = parseMeta(
    {
      formatVersion,
      dbId: databaseValue.dbId,
      name: databaseValue.name,
      collections: databaseValue.collections,
      sequences: databaseValue.sequences,
      version: databaseValue.version,
      createdAt: databaseValue.createdAt,
    },
    databaseValue.name,
  );

  const recordValues = top.records;
  if (!Array.isArray(recordValues)) {
    throw corruption("Backup records are missing");
  }
  const collectionOrder = new Map<string, number>();
  meta.collections.forEach((collection, index) => {
    collectionOrder.set(collection, index);
  });

  const keys: unknown[] = [];
  const values: unknown[] = [];
  let group = -1;
  let previousSequence = -1;
  for (const entry of recordValues) {
    const record = plainObject(entry, "Backup record");
    assertExactKeys(record, RECORD_KEYS, "Backup record");
    const collection = record.collection;
    if (typeof collection !== "string" || !collectionOrder.has(collection)) {
      throw corruption("Backup record collection is not listed in the database");
    }
    const sequence = record.sequence;
    if (
      typeof sequence !== "number" ||
      !Number.isSafeInteger(sequence) ||
      sequence < 0
    ) {
      throw corruption("Backup record sequence is invalid");
    }
    const id = record.id;
    if (!isValidKey(id)) {
      throw corruption("Backup record id is invalid");
    }

    const nextGroup = collectionOrder.get(collection) as number;
    if (nextGroup < group) {
      throw corruption("Backup records are not grouped in collection order");
    }
    if (nextGroup > group) {
      group = nextGroup;
      previousSequence = -1;
    }
    if (sequence <= previousSequence) {
      throw corruption("Backup records are not in sequence order");
    }
    previousSequence = sequence;

    keys.push([collection, sequence, id]);
    values.push(record.value);
  }

  const records = parseCommittedRecords(
    keys,
    values,
    meta.collections,
    meta.sequences,
  );
  assertVersionConsistency(meta, records);

  const checksum = plainObject(top.checksum, "Backup checksum");
  assertExactKeys(checksum, CHECKSUM_KEYS, "Backup checksum");
  if (checksum.algorithm !== BACKUP_CHECKSUM_ALGORITHM) {
    throw corruption("Backup checksum algorithm is not supported");
  }
  const checksumValue = checksum.value;
  if (typeof checksumValue !== "string" || !CHECKSUM_PATTERN.test(checksumValue)) {
    throw corruption("Backup checksum value is invalid");
  }
  const content = backupContent(meta, records, exportedAt);
  const actual = await sha256Hex(canonicalJson(content));
  if (actual !== checksumValue.toLowerCase()) {
    throw corruption("Backup checksum does not match its content");
  }

  return { meta, records, exportedAt };
}

/**
 * Write metadata and every record in one strict `readwrite` transaction.
 * IndexedDB rolls the whole transaction back if any request fails or the
 * browser exits before `complete`.
 */
export async function writeDatabaseSnapshot(
  db: IDBDatabase,
  meta: StoredMeta,
  records: readonly CommittedRecord[],
): Promise<void> {
  const transaction = db.transaction(
    [RECORD_STORE, META_STORE],
    "readwrite",
    { durability: "strict" },
  );
  const done = transactionDone(transaction);
  try {
    const recordStore = transaction.objectStore(RECORD_STORE);
    const metaStore = transaction.objectStore(META_STORE);
    metaStore.put(meta, META_KEY);
    for (const record of records) {
      recordStore.put(record.value, [
        record.collection,
        record.sequence,
        record.id,
      ]);
    }
    await done;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already be aborting.
    }
    done.catch(() => {});
    throw toOfflineError(error);
  }
}

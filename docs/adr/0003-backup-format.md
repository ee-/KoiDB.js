# ADR 0003: Portable backup, restore, and legacy upgrade

- Status: Accepted for the 1.0 offline format.
- Date: 2026-12-03

## Context

A single offline database is the only copy on a device. Users need a
self-contained export that can be stored outside the site and restored after
site-data removal or device loss. The export must be one committed point even
while another commit is pending, a failed restore must never touch the source
database or leave a half-usable target, and the real rc.1 v1 backup must remain
restorable into the 1.0 v2 format.

## Current v2 backup

`OfflineDatabase.exportBackup()` reads `meta` and `records` in one readonly
IndexedDB transaction over both stores and returns a plain JSON-compatible
object. Writes commit both stores in one strict transaction, so the result is
one committed point.

```ts
{
  format: "koidb-backup",
  formatVersion: 2,
  exportedAt: string,                 // canonical ISO-8601 UTC, millisecond precision
  database: {
    formatVersion: 2,
    dbId: string,
    name: string,
    collections: string[],
    sequences: { [collection: string]: number },
    version: number,
    createdAt: string
  },
  records: [
    {
      collection: string,
      sequence: number,
      id: string | number,
      value: Row,
      checksum: string                // lowercase 64-hex SHA-256 of {collection,sequence,id,value}
    }
  ],
  checksum: { algorithm: "SHA-256", value: string }
}
```

Record order is ADR 0002 order: collections in `database.collections` order and
ascending `sequence` within each collection. Each record checksum covers the
canonical JSON of `{collection, sequence, id, value}`. The top-level checksum
covers the canonical JSON of every other field, including per-record checksums.
Both use Web Crypto SHA-256. JSON text round-trips preserve verification.

## Legacy v1 backup (read-only input)

The rc.1 candidate exported:

```ts
{
  format: "koidb-backup",
  formatVersion: 1,
  exportedAt: string,
  database: {
    dbId, name, collections, sequences, version, createdAt
  },
  records: [{ collection, sequence, id, value: Row }],
  checksum: { algorithm: "SHA-256", value: string }
}
```

There is no `database.formatVersion` and no per-record checksum. The v2
validator accepts this shape as a legacy input, verifies its global checksum,
and restores it as v2. A v1 client refuses a v2 backup as `format_too_new`.

## Validation

A backup is fully validated before any IndexedDB open or destination creation:

- format name, exact top-level/database/record/checksum keys, and version
  (`formatVersion > 2` is `format_too_new`);
- canonical ISO-8601 `exportedAt` and `createdAt`, including calendar validity;
- exact collection list and per-collection sequence counters;
- record grouping/sequence order, key triplets, ids, rows, id/key equality,
  duplicate ids/sequences, counter bounds;
- version/record/counter consistency: version 0 implies no records and all
  counters 0, while a positive version requires a record or a used counter;
- v2 `database.formatVersion === 2`, per-record checksum shape and value;
- top-level checksum last, over canonical content.

Invalid or truncated JSON, duplicate IDs/sequences, and non-lowercase checksums
are `corruption`. Unknown newer backup or database formats are
`format_too_new`.

## Restore

`restoreBackup(backup, { name })` first validates the complete backup. It then
acquires the database lock, requires an unused destination name, creates the v2
schema, and writes metadata and all records in one `readwrite` transaction with
`durability: "strict"`. It re-reads the new database and compares a content
fingerprint before returning an opened v2 handle. Legacy v1 backups are written
as v2; their records keep values, order, sequences, version, dbId, and creation
time. The destination name is the only changed database field.

The source database is never opened or modified. Existing databases are never
overwritten (`already_exists`). On a caught failure, only a destination created
by that call is deleted, its lock is released, and the original typed error is
rethrown so a retry with the same name works.

A hard kill during schema creation or the strict write can leave a
stores-only destination with no metadata; IndexedDB rolls the write back but
cannot remove the schema. A same-name retry reports `already_exists`. That
database contains no user records or metadata. A kill after the strict write
completes leaves a complete v2 database that opens normally.

## Recovery copy

Before migrating a v1 database, `openOfflineDb` writes the legacy snapshot as a
standard v1 backup to `koidb-recovery:${name}` (store `backup`, key `"backup"`).
The rewrite is a single strict transaction. If it aborts or the page/browser
exits, the v1 database is unchanged and the copy remains. If cleanup is
interrupted, v2 is already verified and the next current-format open clears the
stale copy. Users can retrieve the copy with `readMigrationRecovery(name)` and
pass it to `restoreBackup`; `clearMigrationRecovery(name)` removes it.

## Consequences

- Backup size is proportional to the database; checksums add one 64-hex string
  per record.
- Restore requires an unused name and enough storage for a second full copy
  until the old database is deleted.
- A hard kill during restore can leave a stores-only destination requiring
  manual removal before a same-name retry.
- Backup format 2 is current; format 1 is read-only and upgrades to v2 on
  restore. Format 3+ is refused as `format_too_new`.
- Web Crypto absence maps to `capability`; export/restore is not available
  without SHA-256.

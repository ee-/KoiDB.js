# ADR 0003: Portable backup and restore

- Status: Accepted for the unreleased 1.0 offline format.
- Date: 2026-12-03

## Context

A single offline database is the only copy on a device. Users need a
self-contained export that can be stored outside the site and restored after
site-data removal or device loss. The export must be one committed point even
while another commit is pending, and a failed restore must never touch the
source database or leave a half-usable target.

## Decision

`OfflineDatabase.exportBackup()` reads `meta` and `records` in one readonly
IndexedDB transaction over both stores and returns a plain JSON-compatible
object. Writes commit both stores in one transaction, so the result is one
committed point, never a mix of commits.

```ts
{
  format: "koidb-backup",
  formatVersion: 1,
  exportedAt: string,                 // canonical ISO-8601 UTC, millisecond precision
  database: {
    dbId: string,
    name: string,                     // source database name
    collections: string[],            // meta.collections order
    sequences: { [collection: string]: number },
    version: number,                  // committed version
    createdAt: string                 // canonical ISO-8601 UTC, millisecond precision
  },
  records: [
    { collection: string, sequence: number, id: string | number, value: Row }
  ],
  checksum: { algorithm: "SHA-256", value: string }
}
```

`records` uses the ADR 0002 shape and order: collections in
`database.collections` order and ascending `sequence` within each collection.
`value` is the validated row. The object is portable by
`JSON.stringify(backup)`; restore accepts either the object or its JSON text.

### Checksum

`checksum.value` is the lowercase hexadecimal SHA-256 of the canonical JSON of
every other field, computed with Web Crypto (`crypto.subtle.digest`). Uppercase
hex is rejected. Canonical JSON sorts object keys lexicographically at every
level, preserves array order, and uses JSON number/string/boolean/null forms.
JSON cannot distinguish `-0` from `0`; both checksum as `0`, matching a backup
stored as JSON text. The checksum authenticates content integrity; it is not a
signature and does not prove who created the backup.

If Web Crypto is unavailable, export and restore report `capability`. The
format remains readable as JSON without Web Crypto.

Standard `JSON.parse` keeps the last value when one object contains the same
key twice. The checksum covers the parsed content, so duplicate object keys
that parsing already collapsed cannot be detected. This caveat applies to
object fields such as `database` or a record's `value`; duplicate record ids
and sequence numbers are array-level structural checks and are rejected
separately.

### Restore

`restoreBackup(backup, { name })` first validates the complete backup without
touching IndexedDB:

- format name and backup version (`format_too_new` when the version is newer);
- canonical ISO-8601 `exportedAt` and `createdAt`, including calendar validity;
- metadata shape, collection list, and exact per-collection sequence counters;
- record wrapper shape, key triplets, valid ids, row scalars, id/key equality,
  duplicate ids and sequences, sequence bounds, and collection/sequence order;
- version/record/counter consistency: version 0 implies no records and all
  counters 0, while a positive version requires a record or a used counter;
- lowercase hexadecimal checksum over canonical content (checked last).

Duplicate ids or sequences within one collection are `corruption`; restore
never merges or deduplicates records. Invalid backups are rejected before any
IndexedDB open or destination creation.

Only then does it acquire the database lock, require an unused destination name,
create the v1 schema, and write metadata and all records in one
`readwrite` transaction with `durability: "strict"`. It re-reads the new
database and compares a content fingerprint before returning an opened handle.
The source database is never opened or modified.

The restored database keeps the source `dbId`, collections, sequence counters,
committed version, creation time, values, and order. The destination `name` is
the only changed field; the same name may be used in a fresh browser profile.

On any caught failure, only a destination created by that call is deleted, its
lock is released, and the original typed error is rethrown, so a retry with the
same name works. Existing databases are never overwritten
(`already_exists`). The caller switches explicitly by closing the old handle
and using the returned handle.

A process kill during schema creation or the strict write can leave a
destination with the v1 stores but no metadata; IndexedDB rolls the transaction
back but cannot remove the previously created schema. A same-name retry then
reports `already_exists`. That database contains no records or metadata. Users
must remove it with browser site-data or IndexedDB tooling before retrying. It
is not user data and is not deleted automatically, because the restore call
cannot prove it created a database found in a later browser session. A kill
after the strict write completes leaves a complete database that can be opened
normally.

## Consequences

- Backup size is proportional to the database; it is not incremental.
- The checksum covers the whole export, so it grows linearly with the backup.
- Restore requires an unused database name and enough storage for a second full
  copy until the old database is deleted.
- A hard kill during restore can leave a stores-only destination that requires
  manual removal before the same name can be retried.
- The format is unreleased; version 1 is the only supported backup version.
- Restored metadata and records remain compatible with ADR 0002, including
  sequence gaps and collection order.

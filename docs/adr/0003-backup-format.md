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
  exportedAt: string,                 // ISO-8601
  database: {
    dbId: string,
    name: string,                     // source database name
    collections: string[],            // meta.collections order
    sequences: { [collection: string]: number },
    version: number,                  // committed version
    createdAt: string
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
every other field, computed with Web Crypto (`crypto.subtle.digest`). Canonical
JSON sorts object keys lexicographically at every level, preserves array order,
and uses JSON number/string/boolean/null forms. The checksum authenticates
content integrity; it is not a signature and does not prove who created the
backup.

If Web Crypto is unavailable, export and restore report `capability`. The
format remains readable as JSON without Web Crypto.

### Restore

`restoreBackup(backup, { name })` first validates the complete backup without
touching IndexedDB:

- format name and backup version (`format_too_new` when the version is newer);
- metadata shape, collection list, and exact per-collection sequence counters;
- record wrapper shape, key triplets, valid ids, row scalars, id/key equality,
  duplicate ids and sequences, sequence bounds, and collection/sequence order;
- checksum over canonical content (checked last).

Only then does it acquire the database lock, require an unused destination name,
create the v1 schema, and write metadata and all records in one
`readwrite` transaction with `durability: "strict"`. It re-reads the new
database and compares a content fingerprint before returning an opened handle.
The source database is never opened or modified.

The restored database keeps the source `dbId`, collections, sequence counters,
committed version, creation time, values, and order. The destination `name` is
the only changed field; the same name may be used in a fresh browser profile.

On any failure after the destination was created, only that destination is
deleted, its lock is released, and the original typed error is rethrown, so a
retry with the same name works. Existing databases are never overwritten
(`already_exists`). The caller switches explicitly by closing the old handle
and using the returned handle.

## Consequences

- Backup size is proportional to the database; it is not incremental.
- The checksum covers the whole export, so it grows linearly with the backup.
- Restore requires an unused database name and enough storage for a second full
  copy until the old database is deleted.
- The format is unreleased; version 1 is the only supported backup version.
- Restored metadata and records remain compatible with ADR 0002, including
  sequence gaps and collection order.

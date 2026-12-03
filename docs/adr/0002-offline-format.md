# ADR 0002: Offline file format, integrity, and migration

- Status: Accepted for the 1.0 offline format.
- Date: 2026-12-03

## Context

The in-memory database preserves insertion order: updates keep a record's
position, while deleting and reinserting a record appends it. IndexedDB orders
records by key, so a key of `[collection, id]` would lose that order whenever
ids and insertion order disagree. The offline format must make persisted order
explicit, detect accidental record corruption, and upgrade the real rc.1
candidate database without data loss.

## Legacy v1 layout (supported for upgrade only)

The real `1.0.0-rc.1` candidate (source commit
`08d451960fa2cbb4f1ddb0bc0f25d71aa1f30b76`) wrote:

- IndexedDB database name: `koidb:${name}`; schema/IDB version `1`.
- Object stores: `meta` (no key path, key `"database"`) and `records` (no key
  path).
- Record key: `[collection, sequence, id]`; record value: the validated `Row`
  directly (no envelope, no checksum).
- Metadata:

```ts
{
  formatVersion: 1,
  dbId: string,
  name: string,
  collections: string[],
  sequences: { [collection: string]: number },
  version: number,
  createdAt: string
}
```

`sequences[collection]` is the next sequence to assign. Collections without
records start at `0`. A batch is a no-op for a collection when its final rows
and order match the base state; no sequence is consumed. Migrations from a
pre-sequence `[collection, id]` layout are **not** supported: that layout never
shipped in a candidate.

A v1 client opens this database normally and must never be pointed at a v2
database.

## Current v2 layout

- Same database name, object stores, and record key `[collection, sequence, id]`.
- Each `records` value is an envelope:

```ts
{
  row: Row,             // validated row, including id equal to the key id
  checksum: string      // lowercase 64-hex SHA-256
}
```

- `checksum` is SHA-256 over the canonical JSON of:

```json
{ "collection": "...", "sequence": 0, "id": "...", "value": { "...": "..." } }
```

Canonical JSON sorts object keys lexicographically at every level, preserves
array order, and uses JSON scalar forms. The checksum detects accidental
corruption; it is not a signature.
- Metadata is the same shape with `formatVersion: 2`.
- The record key remains the order authority. Updates keep the sequence.
  Delete followed by reinsert receives a new, larger sequence. A reinsert that
  leaves rows and order unchanged remains a no-op and consumes no sequence.
- New v2 databases use IndexedDB schema version `2`. A migrated v1 database may
  keep IDB schema version `1`; `meta.formatVersion` is the format authority.
  A v1 client still refuses it because it reads `formatVersion: 2`.

## Validating a v2 record

Opening a v2 database rejects the whole open as `corruption` when:

- the envelope is not a plain object with exactly `row` and `checksum`;
- `checksum` is not lowercase 64-hex;
- the row is not a plain object of scalar fields with a valid id;
- the row id does not equal the key id;
- the recomputed checksum differs;
- the key is not a triplet, collection/sequence/id is invalid, the collection
  is unlisted, a sequence is outside its counter, or an id/sequence is
  duplicated.

Opening also rejects missing metadata/stores, malformed metadata, and unknown
formats. `formatVersion > 2` is `format_too_new` and is never rewritten.

Current writers store the live record count in metadata in the same strict
transaction as record changes. Reopen and export compare that count with the
snapshot, so a missing row is distinguishable from a sequence gap left by a
legitimate delete. Early v2 snapshots without a count are checked with their
existing per-record checksums and acquire a count on first open under the
writer lock. A count cannot establish completeness for snapshots written
before it was recorded.

## Migration from v1

`openOfflineDb` detects `formatVersion: 1`, validates the complete v1 snapshot,
and then:

1. Creates a standard v1 backup of the snapshot.
2. Writes it to a separate recovery database, `koidb-recovery:${name}`,
   object store `backup`, key `"backup"`.
3. Rewrites every record as a v2 envelope and writes `formatVersion: 2` in one
   strict IndexedDB transaction.
4. Re-reads the v2 database and compares its content fingerprint.
5. Deletes the recovery copy only after verification.

Until step 5, the v1 database or the recovery backup remains recoverable. If the
rewrite transaction aborts or the page/browser exits before `complete`, the v1
database is unchanged. If cleanup is interrupted, v2 is already verified and a
later current-format open removes the stale recovery copy. A recovery copy is a
standard v1 backup and can be passed directly to `restoreBackup`.

## Downgrade

A v1 client against a v2 database reports `OfflineFormatTooNewError` /
`format_too_new` before serving reads or writes. It must not create, delete,
downgrade, or overwrite. The v2 database stays unchanged. Backup format 2 is
likewise refused by a v1 backup validator as `format_too_new`.

## Consequences

- Persisted order no longer depends on id ordering.
- Deletes leave gaps in sequence numbers; that is expected and not compacted.
- Every v2 record write and migration carries a SHA-256 integrity value; Web
  Crypto (`crypto.subtle`) is required for offline writes.
- Migration needs room for a full v1 backup copy in addition to the database.
- The v1 candidate format is read-only input; v2 is the only writable format.
- Backup format 1 is read-only input and is restored as v2.

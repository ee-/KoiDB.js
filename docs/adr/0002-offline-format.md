# ADR 0002: Offline record format and insertion order

## Status

Accepted for the unreleased 1.0 offline format.

## Context

The in-memory database preserves insertion order: updates keep a record's
position, while deleting and reinserting a record appends it. IndexedDB orders
records by key, so a key of `[collection, id]` would lose that order whenever
ids and insertion order disagree. The offline format must make the persisted
order explicit and reloadable.

## Decision

The `records` object store has no key path. Its key is a three-part array:

```
[collection, sequence, id]
```

`sequence` is a non-negative safe integer assigned per collection. It is
monotonic and never reused. Updates keep the existing sequence. Delete followed
by reinsert receives a new, larger sequence, which places the record at the end
of that collection's order.

A batch is a no-op for a collection when its final rows and order match the base
state. In that case no sequence is consumed and no record or meta operation is
planned. This includes deleting and reinserting the last record with an
identical row. A reinsert that changes the order or the row is a normal commit
and consumes a new sequence.

The `meta` record (key `"database"`) carries one sequence counter per
collection:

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
records start at `0`.

`readCommittedRecords(db, meta.collections, meta.sequences)` returns records
grouped by `meta.collections` order and ascending `sequence` within each
collection. The sequence counters are required; there is no uncounted load
path. Every record has the shape `{ collection, sequence, id, value }`, where
`value` is the validated row.

## Validation

Opening or loading rejects the following as `corruption`:

- a missing `meta` object store (a missing meta key in an existing store is
  `not_found` instead);
- a collection that is not listed in `meta.collections`;
- a key that is not a `[collection, sequence, id]` triplet;
- a sequence that is not a non-negative safe integer, is duplicated within a
  collection, or is not below the collection's next-sequence counter;
- an id that is not a non-empty string or safe integer, or is duplicated within
  a collection;
- a row that is not a plain object of scalar fields with a valid id;
- a row id that does not equal the key id;
- missing, extra, or invalid per-collection sequence counters;
- a `sequences` value whose prototype is not `Object.prototype` or `null`,
  including when the collection list is empty.

The v1 metadata is written in a strict `readwrite` transaction after the
versionchange transaction that creates the stores. `createOfflineDb` waits for
that transaction to complete before returning. If it fails, the call deletes the
database it created while still holding the exclusive lock.

## Consequences

- Persisted order no longer depends on id ordering.
- Deletes leave gaps in sequence numbers; that is expected and not compacted.
- Delete+reinsert of the last unchanged record is a no-op and does not consume a
  sequence, matching core batch semantics.
- The sequence counters are part of the format and must be updated atomically
  with record writes.
- The format is unreleased, so no migration from the earlier
  `[collection, id]` layout is provided.

# bananaDB

Zero-dependency in-memory database for browsers and Node. bananaDB stores flat,
typed records in named collections and reads them by business key.

## Install

```sh
npm install @ee-/bananadb
```

bananaDB is the project formerly named KoiDB.js. The `@ee-/bananadb` package
name is used by this release candidate. Publication is paused.

The package is ESM only and ships its TypeScript declarations. It has no runtime
dependencies and does not use Node built-ins, `eval`, or `new Function`.

## Usage

```ts
import { createDb } from "@ee-/bananadb";

interface Order {
  readonly id: string;
  readonly status: "open" | "paid";
  readonly amount: number;
  readonly note: string | null;
}

const db = createDb();
const orders = db.createCollection<Order>("orders");

orders.insert({ id: "o-1", status: "open", amount: 42, note: null });
orders.get("o-1"); // { id: "o-1", ... }

const pending = orders.where({ status: "open" }).orderBy("amount", "desc").limit(10);
pending.exec(); // fresh copies of the current top 10

const midRange = orders.range("amount", { gte: 10, lt: 100 }).orderBy("amount", "asc");
midRange.exec(); // fresh copies ordered by amount, then key

orders.update("o-1", { status: "paid" }); // true
orders.delete("o-1"); // true
orders.get("o-1"); // undefined

interface Stock {
  readonly id: string;
  readonly quantity: number;
}

const stock = db.createCollection<Stock>("stock");
stock.insert({ id: "sku-1", quantity: 5 });
db.batch((tx) => {
  tx.collection<Order>("orders").insert({ id: "o-2", status: "open", amount: 1, note: null });
  tx.collection<Stock>("stock").update("sku-1", { quantity: 4 });
}); // both writes commit together, or neither does

const stop = orders
  .where({ status: "open" })
  .orderBy("amount", "desc")
  .subscribe(
    (rows) => console.log(rows.map((order) => order.id)),
    (error) => console.error(error),
  );
stop(); // idempotent; no further notifications
```

## API

- `createDb(): Database` creates an independent database. Collection names are
  unique within one database; separate databases are isolated.
- `db.version` is a monotonic count of data-changing commits. No-op writes and
  aborted batches do not increment it.
- `db.batch(fn)` runs `fn` with a `Transaction` and publishes every write made
  through it as one commit. A normal return commits; a throw aborts and keeps the
  previous records, order, and version. Nested batches, `createCollection` inside
  a batch, direct collection writes inside the batch, and thenable callback
  results throw. Nested `db.batch` and `createCollection` inside a batch poison
  the outer batch and abort it even if the caller catches the error, just like
  direct collection writes inside the batch. A failed transaction operation also
  poisons the batch, so catching the error still aborts the whole batch.
  Transaction, transaction-collection, and batch-created query handles are
  invalid after the batch. Transaction reads and queries see staged writes; reads
  outside the batch only see the last commit. Async callbacks are rejected as
  thenables, and the returned promise is neutralised so the rejection cannot
  surface as an unhandled rejection.
- `db.createCollection<T>(name)` creates a collection. The name must be a
  non-empty string. A duplicate name in the same database throws.
- `collection.insert(record)` validates and copies a record. Records are plain
  objects with own enumerable string keys and scalar values: `string`, finite
  `number`, `boolean`, or `null`. The required `id` is a non-empty string or a
  safe integer number. Duplicate keys throw.
- `collection.get(id)` returns a fresh copy of the record, or `undefined` when
  the key is missing. Invalid keys throw.
- `collection.update(id, patch)` validates the key and the whole patch before any
  lookup, then merges scalar fields into a fresh internal copy. It returns `true`
  when the key exists and `false` otherwise. Patches may not contain `id`, even
  unchanged; invalid patches throw without changing state.
- `collection.delete(id)` validates the key, then returns `true` when the record
  existed and `false` otherwise.
- `collection.insert`, `update`, and `delete` are each one-write commits. Direct
  writes inside `db.batch` throw, poison the batch, and abort it; use the
  transaction instead. A batch stages point writes by changed key. Querying a
  modified collection inside the batch, reinserting a deleted key, or queuing
  a commit during subscription delivery can require a collection-sized copy.
- `collection.where(conditions)` starts an immutable query. Conditions are flat
  scalar equality tests, combined with AND, including repeated `where` calls.
- `collection.range(field, bounds)` and `query.range(field, bounds)` add a
  typed range condition. `bounds` is a flat object with at least one of `gt`,
  `gte`, `lt`, or `lte`; each bound is one scalar. The object must be a plain
  object with enumerable data properties. `gt` with `gte`, `lt` with `lte`,
  empty bounds, unknown keys, accessors, and non-scalar values throw at the
  call boundary. Contradictory bounds such as `{ gt: 10, lt: 2 }` are valid
  and match nothing. Bounds are snapshotted when `range` is called. A record
  whose field is missing never matches a range. `null` is a value, so it does
  match: values rank missing, then `null`, `false`, `true`, numbers, and
  strings. Bounds compare in that same order, so `{ gte: null }` includes
  `null` and every present value, while `{ gt: null, lte: false }` matches only
  `false`. Open and closed bounds are strict and inclusive respectively, and
  repeated `range` or `where` calls are ANDed.
- `query.orderBy(field, direction)` orders one field. Ascending ranks missing,
  `null`, booleans (`false` first), numbers, then strings by UTF-16 code unit.
  Descending reverses only that primary order; ties always use the key ascending,
  with numeric keys before string keys. Without `orderBy`, a range query keeps
  insertion order. An ordered range is served by a lazy per-collection field
  index when `orderBy` names the same field; any other shape falls back to a
  full scan. Both paths return the same ordered result.
- `query.limit(n)` keeps at most a non-negative safe integer count after
  filtering and ordering. `query.exec()` reads current collection state and
  returns fresh record copies; queries can be reused and derived.
- `query.subscribe(listener, onError?)` synchronously delivers the current
  ordered result as fresh copies, then at most one notification after each
  data-changing commit when the ordered values or order changed. No notification
  is sent for no-op commits, aborts, or commits that leave the result unchanged.
  Each notification uses the full re-executed result at that commit, including
  while other listeners are still running. Listener errors go to `onError` when
  provided and are otherwise swallowed; the subscription stays active and other
  listeners still run. Listener and `onError` callbacks are synchronous; a
  returned thenable is neutralised, listener rejections are routed to `onError`
  when provided, and `onError` rejections are swallowed. Writes made during a
  notification commit after the current notification and are announced later in
  commit order. Writes made during the initial synchronous delivery are queued
  after it; for a top-level subscribe they are announced before `subscribe()`
  returns in the in-memory database. Offline batches are asynchronous, so their
  writes can only be announced after `subscribe()` returns. The returned
  unsubscribe function is idempotent, releases the subscription, and suppresses
  queued notifications. Subscribing inside `db.batch` is rejected and poisons
  the batch; queries created inside a batch also reject subscription.

The `Query<T>` interface is exported for annotating reusable queries and
`Range<T>` for reusable bounds; `query.subscribe` returns the unsubscribe
function.

### Incremental ordered top-K

Subscriptions whose query has both `orderBy` and `limit` use an incremental
ordered candidate cache when the collection has a shared index for the sort
field and every row has that field. Commit deltas identify changed candidates;
the cache evicts them and refills from the sorted index, preserving v0.1
ordering including duplicate values and key-ascending ties. Deletes backfill
from the index, batch cancellations produce no commit, and multiple subscribers
share the index while keeping independent caches.

Full re-execution remains the correctness reference and the fallback for every
unsupported shape: no `orderBy`, no `limit`, a disabled range index, a row
without the sort field, transaction-created queries, and offline queries. This
work adds no public API.

The release gate benchmark is reproducible with `npm run bench:top50`; it runs
five fresh OS processes over 100,000 rows with 50% pending orders and duplicate
amounts. The spec gate trace updates one current top-50 row per iteration; a
separate random-target, arbitrary-amount write trace exercises sorted-index
splices away from that tail. The command writes raw per-round JSON plus
`bench/TOP50.md`. The core bundle contains the top-K path and remains within the
10 KiB gzip budget; the optional offline entry is reported separately.

String and numeric keys are distinct: `"1"` and `1` address different records,
including for update and delete.

Insert input, update patches, and read results are boundary copies; mutating
them does not change stored state. Runtime validation rejects arrays, class
instances, nested values, `undefined`, accessors, non-enumerable properties,
symbol keys, and invalid ids.

## Offline (browser, optional)

`@ee-/bananadb/offline` is a separate entry point for a durable single-writer database.
It requires a secure context and a tested desktop Chromium; other engines must
pass the same capability matrix before they are supported. The in-memory API is
unchanged and remains dependency-free.

```ts
import {
  createOfflineDb,
  openOfflineDb,
  probeOfflineSupport,
  restoreBackup,
} from "@ee-/bananadb/offline";

const support = await probeOfflineSupport();
if (
  !support.indexedDB ||
  !support.locks ||
  !support.persistApi ||
  !support.strictDurability ||
  !support.checksum
) {
  // Fall back to the in-memory database.
}

const db = await createOfflineDb({
  name: "orders",
  collections: ["orders", "inventory"],
});
db.dbId;
await db.close();

// Later, in another session:
const reopened = await openOfflineDb({ name: "orders" });
```

Reads use `db.collection`; writes exist only in `db.batch`:

```ts
const orders = reopened.collection<Order>("orders");
orders.get("o-1");
orders.where({ status: "open" }).orderBy("amount", "desc").limit(10).exec();
orders.range("amount", { gte: 10, lt: 100 }).orderBy("amount", "asc").exec();

const { version } = await reopened.batch((tx) => {
  tx.collection<Order>("orders").insert({ id: "o-2", status: "open", amount: 42 });
  tx.collection<Stock>("inventory").update("s-1", { quantity: 7 });
});
await reopened.close();
```

Offline range queries scan the committed rows, or the batch's staged rows inside
`db.batch`; the in-memory secondary index is not used in the durable path.

A batch callback runs synchronously and stages cross-collection writes.
Data-changing batches use one `readwrite` IndexedDB transaction with
`durability: "strict"` and resolve only after it fires `complete`; rejected
batches change nothing. No-op batches—including update-same and a
delete+reinsert that leaves the rows and order unchanged—resolve immediately
without opening a transaction. `db.version` increments once per data-changing
batch. After `close()`, collection handles and `batch` reject; open a new
session to read again.

Offline queries support the same `query.subscribe(listener, onError?)`
contract as the in-memory database. The initial ordered result is delivered
synchronously from committed state. A data-changing batch notifies each
subscription at most once, only after its strict transaction completes and the
committed state/version is published, and only when the ordered result changed.
No-op, rejected, aborted, quota-failed, and conflict-failed batches never
notify. Subscriber delivery runs inside the IndexedDB `complete` callback and
may occur before the batch promise resolves; both observe the committed state.
Subscribing inside `db.batch` is rejected and poisons the batch. `close()`
invalidates subscriptions immediately before waiting for an in-flight commit,
clears queued notifications, and skips later subscribers in a delivery already
in progress. Subscriptions and reads after `close()` reject; reopening builds a
new session and subscriptions from persisted committed state.

Creating and opening require IndexedDB, Web Locks, persistent storage
permission, and strict IndexedDB durability. `createOfflineDb` never overwrites
an existing database; `openOfflineDb` never creates one. Errors extend
`OfflineError` and expose a stable `code`: `capability`, `permission`, `busy`,
`not_found`, `already_exists`, `format_too_new`, `corruption`, `quota`, or
`conflict`. One exclusive Web Lock is held per database until `close()`; a
second window receives `busy` and can retry after the owner exits.

Records are keyed by `[collection, sequence, id]` so persisted insertion order
does not depend on ids. The current database format is **v2**: each record value
is `{ row, checksum }`, where the lowercase SHA-256 checksum covers canonical
`{collection, sequence, id, value}`. The v1 candidate format has the same key but
stores the row directly and has no per-record checksum. `openOfflineDb`
validates and migrates v1 in place to v2; see `MIGRATION.md` and
`docs/adr/0002-offline-format.md`.

Downgrade is refused: a v1 client opening a v2 database reports
`OfflineFormatTooNewError` / `format_too_new` before reads or writes and must not
delete, recreate, or downgrade it. Current clients read v1 only to migrate and
never write it. `FORMAT_VERSION` (2), `LEGACY_FORMAT_VERSION` (1),
`BACKUP_FORMAT_VERSION` (2), and `OFFLINE_ERROR_CODES` are exported from
`@ee-/bananadb/offline`; error codes are `capability`, `permission`, `busy`,
`not_found`, `already_exists`, `format_too_new`, `corruption`, `quota`, and
`conflict`.

### Upgrade and recovery

Opening a v1 database first writes a complete v1 recovery backup to the
separate IndexedDB database `koidb-recovery:${name}` (store `backup`, key
`"backup"`), then rewrites records and metadata in one strict transaction and
verifies the result. The copy is kept until verification and then deleted. A
quota failure, transaction abort, page exit, or browser exit before `complete`
leaves the v1 database intact and the copy available. A cleanup interruption
after v2 is committed leaves a verified v2 database; the next v2 open clears the
stale copy.

```ts
import {
  clearMigrationRecovery,
  readMigrationRecovery,
  restoreBackup,
} from "@ee-/bananadb/offline";

const recovery = await readMigrationRecovery("orders");
if (recovery) {
  const restored = await restoreBackup(recovery, { name: "orders-recovered" });
  // Compare records, order, sequences and version before switching.
  await restored.close();
}
await clearMigrationRecovery("orders");
```

`readMigrationRecovery` returns a standard v1 backup or `null`; `restoreBackup`
accepts it and writes a v2 database under a new name. Recovery never overwrites
an existing database. Migration needs enough space for the recovery copy and
requires Web Crypto for checksums.

### Backup and restore

`exportBackup()` returns one committed point of the database as a plain
JSON-compatible object. It reads metadata and records in one readonly
IndexedDB transaction, so a concurrent commit is captured either wholly before
or wholly after the export. Store the serialized backup outside the site (for
example, a downloaded file or another device):

```ts
const db = await openOfflineDb({ name: "orders" });
const backup = await db.exportBackup();
const json = JSON.stringify(backup);
// Save `json` off-site before clearing site data.

// Restore to a new database name while the source is still open.
const restored = await restoreBackup(json, { name: "orders-restored" });
await db.close();
const orders = restored.collection<Order>("orders");
// Use `restored` from here on. The old handle is closed.
```

The current backup is format **v2**. It contains the format name/version,
database format version, database id, source name, collection order,
per-collection sequence counters, committed version, creation time, every record
in persisted order with its per-record SHA-256 checksum, and a top-level
SHA-256 checksum over canonical content. It is self-contained and does not
reference the source site. Legacy rc.1 v1 backups are accepted as read-only
input and are restored as v2; v2 backups are refused by v1 clients as
`format_too_new`.

`restoreBackup(backup, { name })` validates the entire backup before opening
IndexedDB, creates a new database under an unused name, writes metadata and all
records in one strict transaction, verifies the result, and returns an opened
handle. The restored database keeps the source id, collections, values, order,
sequence counters, version, and creation time; only the database name changes.

Restore never overwrites an existing database (`already_exists`) and never
modifies the source database. Truncated JSON, a bad checksum, an unknown or
too-new backup format, invalid metadata, records, duplicate ids or sequences,
inconsistent version/counter data, and quota failures leave the source
untouched and leave no destination database behind; retry with the same name
works. Duplicates are rejected as `corruption`; restore never merges or
deduplicates records. Errors extend `OfflineError` with the same stable codes as
other offline operations, including `corruption`, `format_too_new`, `quota`, and
`permission`. Web Crypto (`crypto.subtle`) is required for the SHA-256 checksum;
absence maps to `capability`. Migration interruption tests use real page
termination at copy/meta/cleanup boundaries; whole-browser SIGKILL evidence
covers the normal save path, not every migration boundary.

To recover after clearing site data, or on a new device or profile, persist
storage there and restore the saved JSON. Reusing the original name is allowed
only when no database with that name exists:

```ts
const restored = await restoreBackup(json, { name: "orders" });
```

A process kill during schema creation or the strict write can leave an empty
destination database: its stores exist but it has no metadata, so a same-name
retry reports `already_exists`. Remove that abandoned database with the
browser's site-data or IndexedDB tooling, then retry; it contains no records.
A kill after the strict write completes leaves a complete database instead;
open it normally or restore under another name. Ordinary validation, quota, and
transaction-abort failures are cleaned up by `restoreBackup` itself. Without a
backup, clearing site data or losing the device loses the only offline copy.
The accepted format is documented in `docs/adr/0003-backup-format.md`.

## Development

Requires Node.js 20 or 22 (Node 18 is EOL and unsupported). Browser tests require a Playwright Chromium build
(`npx playwright install chromium` if it is not already available).

```sh
npm install
npm run build           # emit core and offline ESM + declarations to dist/
npm run check           # strict TypeScript, includes type-negative tests
npm run test:unit       # node:test unit suite, including seeded scenarios
npm run test:acceptance # node:test acceptance suite (tsx)
npm run test:browser    # esbuild + Playwright Chromium run
npm run test:offline    # build + Playwright Chromium offline suite
npm run test:fault      # seeded interruption/quota scenarios only
npm run test:upgrade    # real rc.1 fixture migration/recovery/downgrade only
npm run test:upgrade:chrome # same upgrade suite with Chrome Stable
npm run test:chrome     # offline suite with installed Chrome Stable (optional)
npm run test:chrome:required # same, but fail if Chrome Stable is missing
npm run test:seeds      # differential seeds + order backfill in Node
npm run test:pack       # npm pack + consumers, including the packed offline suite
npm test                # build, check, and all five test suites
npm run verify:release  # packed-tarball license/exports/declarations/size checks
npm run test:rehearsal  # real offline app: edit, kill, takeover, backup, restore
npm run bench:release   # five-round Node and browser release benchmark

npx tsx --test test/unit/differential.test.ts  # differential seeds + backfill only
npx tsx --test test/unit/batch-differential.test.ts  # atomic batch seeds only
npx tsx --test test/unit/subscription-differential.test.ts  # subscription seeds only
```

`npm run test:chrome` prints a skip message when Chrome Stable is not installed.
Set `BANANADB_REQUIRE_CHROME=1` (or run `npm run test:chrome:required`) when release
evidence must fail instead of skipping.

`npm pack` runs `prepack` and rebuilds `dist/` first.

## Fault injection replay

The offline suite runs seventeen seeded interruption, quota, and corruption scenarios before it
finishes. Each seed starts from the same acknowledged base commit, then either
SIGKILLs the real browser at one save boundary, injects a quota/abort failure, or
plants corrupt, unknown-newer, permission-denied, or capability-missing state.
After a kill it relaunches the persistent profile and compares the persisted
version, sequence counters, order, keys, and values with what the caller was
told. Each run replaces `test-results/offline/fault-traces/` and writes a
`manifest.json` listing the selected seeds plus Node and OS identity; each trace
also records the exact browser product. Stale traces from earlier runs are not
left behind. A failing seed
keeps its trace prefix and a copy of the profile IndexedDB in
`test-results/offline/fault-failures/<seed>-<id>/`. An IDB abort without a
transaction error is reported as `corruption`; the public taxonomy has no
separate abort code.

| Seed | Scenario |
| --- | --- |
| 1301 | kill before the first record put |
| 1302 | kill after one record put, before completion |
| 1303 | kill after all record puts, before the meta put |
| 1304 | kill after the IDB complete event, before the app handler |
| 1305 | kill after the commit notification, before resolve |
| 1306 | kill after the caller saw success |
| 1307 | synchronous quota at the meta put |
| 1308 | asynchronous quota after a record put |
| 1309 | transaction abort after a record put |
| 1310 | persisted meta version conflict |
| 1311 | malformed persisted record |
| 1312 | malformed persisted metadata |
| 1313 | newer metadata format |
| 1314 | newer IDB schema version |
| 1315 | denied persistent-storage permission |
| 1316 | missing Web Locks capability |

Replay one seed or a comma-separated list by seed number or id:

```sh
BANANADB_FAULT_SEED=1304 npx tsx scripts/browser/offline.ts --fault-only
BANANADB_FAULT_SEED=kill-after-notify-before-resolve npm run test:fault
BANANADB_FAULT_SEED=all npm run test:fault
```

The same seeds run inside `npm run test:offline`, `npm run test:chrome:required`,
and the packed-tarball offline suite. `npm run test:upgrade` replays the real
rc.1 fixture migration, backup restore, recovery failures, and real v1-client
downgrade refusal; it is also included in the normal and packed offline suites.

## Release readiness

Release documentation is part of the package and the repository:

- [`docs/SUPPORT.md`](docs/SUPPORT.md) — tested browser/Node matrix, known
  limits, error handling, and the release owner.
- [`docs/RELEASE-GATES.md`](https://github.com/ee-/bananaDB/blob/main/docs/RELEASE-GATES.md) — one row per release gate
  with the rerunnable command, measured result, evidence link, and verdict.
- [`MIGRATION.md`](MIGRATION.md) — 1.0 API/format, backup and restore, downgrade
  and unknown-format rules.
- [`CHANGELOG.md`](CHANGELOG.md), [`SECURITY.md`](SECURITY.md), and
  [`LICENSE`](LICENSE).
- [`rehearsal/`](https://github.com/ee-/bananaDB/tree/main/rehearsal) — a small offline application and Playwright driver
  that runs from the packed tarball, not `src/`. See its README for the exact
  path and the #16 upgrade slot.

## Scenario replay

`test/scenario/` holds a pure seeded differential harness, an order-backfill
scenario, an atomic-batch harness, and a subscription harness. The fixed query
seeds are `1`, `42`, and `20261202`; each differential run performs 120
deterministic operations and compares every result and five ordered probes
against an independent array reference model. The batch seeds `7` and `20261203`
run 148 deterministic steps across two collections, including committed batches,
aborts, duplicates, staged reads, and version checks. The subscription seeds
`11` and `20261204` run 160 steps across two collections and four watched
queries, comparing every delivered snapshot to full re-execution and the array
model. The backfill scenario loads 120 pending orders and checks the top 50
through updates, deletes, and reinserts.

`npm run test:unit` runs all seeds in Node, and `npm run test:browser` replays the
same scenarios in Chromium. `npm run test:seeds` runs the differential seeds plus
the backfill scenario in Node. Set `BANANADB_SEEDS=1,2,3` to override the three
default seeds in both Node and the browser bundle.

## Benchmarks

`bench/` holds the Node and Chromium comparison suite. `npm run bench:release`
runs five independent rounds per runtime and writes `bench/results/release/`
plus the marked-up summary; `BANANADB_RELEASE_SMOKE=1` runs a one-round smoke
instead. See `bench/README.md` for measurements and `bench/REFERENCE.md` for the
pre-registered release host and definitions.

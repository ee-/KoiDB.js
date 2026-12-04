# bananaDB

Zero-dependency, typed in-memory database for browsers and Node.js, with atomic batches, incremental top-K subscriptions, and an optional durable IndexedDB offline mode.

[![npm version](https://img.shields.io/npm/v/@ee-/bananadb)](https://www.npmjs.com/package/@ee-/bananadb)
[![license](https://img.shields.io/npm/l/@ee-/bananadb)](LICENSE)
[![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](#install)
[![core gzip](https://img.shields.io/badge/core%20gzip-5.4%20KiB-blue)](https://github.com/ee-/bananaDB/blob/main/bench/TOP50.md)
[![node](https://img.shields.io/badge/node-%3E%3D20-informational)](#install)

- **5.4 KiB gzip core, zero dependencies**: ESM-only with bundled TypeScript declarations; no Node built-ins, `eval`, or `new Function` (CSP-safe).
- **Immutable boundary copies**: inserts, patches, and read results are validated and copied so external mutations never alter stored state.
- **Atomic cross-collection batches**: `db.batch(fn)` commits all writes together or rolls back cleanly on any throw.
- **Incremental ordered top-K subscriptions**: `query.subscribe()` updates top-50 views over 100k rows in `0.073 ms` p50 without full rescans.
- **Optional durable offline mode**: `@ee-/bananadb/offline` adds single-writer Web Locks, `durability: "strict"` IndexedDB commits, and SHA-256 verified backups.

## Install

```sh
npm install @ee-/bananadb
```

ESM-only (`type: "module"`), requires Node.js `>=20` or modern browsers, and ships bundled `.d.ts` declarations.

## Quick Start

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
orders.get("o-1"); // fresh copy: { id: "o-1", status: "open", amount: 42, note: null }

const topOpen = orders.where({ status: "open" }).orderBy("amount", "desc").limit(10);
topOpen.exec(); // fresh copies of the current top 10

orders.update("o-1", { status: "paid" }); // true
orders.delete("o-1"); // true
```

## Core Capabilities

### Range queries

```ts
const midRange = orders
  .range("amount", { gte: 10, lt: 100 })
  .orderBy("amount", "asc");
midRange.exec(); // ordered by amount, then key ascending
```

### Equality indexes

```ts
orders.createIndex(["status"]);
orders.createIndex(["status", "projectId"]); // serves both fields, or status alone

orders.where({ status: "open" }).exec();        // exact, insertion order preserved
orders.where({ status: "open", projectId: "p1" }).exec();
```

Only declared indexes are built. A composite index also serves its leading
field when every indexed row has the trailing fields; otherwise the planner
falls back to a shorter complete index or a full scan. Rows missing an indexed
field do not match an equality on it; `null` is a value.

### Atomic batches

```ts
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
```

### Reactive subscriptions

```ts
const stop = orders
  .where({ status: "open" })
  .orderBy("amount", "desc")
  .limit(10)
  .subscribe(
    (rows) => console.log(rows.map((order) => order.id)),
    (error) => console.error(error),
  );

stop(); // idempotent; stops further notifications
```

### Commit events

```ts
const stopCommits = db.onCommit((commit) => {
  for (const [name, delta] of commit.collections) {
    console.log(commit.version, name, delta.inserted, delta.updated, delta.deleted);
  }
});
stopCommits(); // idempotent
```

One event per data-changing commit, after `db.version` increments. A batch is
one event, net of repeated writes; aborted, failed, and no-op commits emit
nothing. Listener errors are isolated and do not block other listeners.

### Durable offline mode (`@ee-/bananadb/offline`)

Supports desktop Chromium in a secure context (HTTPS or loopback). See [docs/offline.md](https://github.com/ee-/bananaDB/blob/main/docs/offline.md) and [docs/SUPPORT.md](docs/SUPPORT.md) for the browser matrix and limits.

```ts
import { createOfflineDb, probeOfflineSupport } from "@ee-/bananadb/offline";

const support = await probeOfflineSupport();
if (support.indexedDB && support.locks && support.persistApi && support.strictDurability && support.checksum) {
  const offline = await createOfflineDb({ name: "orders", collections: ["orders"] });
  await offline.batch((tx) => {
    tx.collection<Order>("orders").insert({ id: "o-1", status: "open", amount: 42, note: null });
  });
  const backup = await offline.exportBackup();
  await offline.close();
}
```

## Architecture

```mermaid
flowchart LR
  App["App Code"] -->|"insert / update / query"| Guard["Boundary Copy & Validation"]
  Guard --> Mem["Collections (In-Memory)"]
  Mem <-->|"db.batch(fn)"| Tx["Atomic Batch Staging"]
  Mem --> Idx["Equality Indexes<br/>Lazy Range Index & Top-K"]
  Idx --> Sub["query.subscribe Listeners"]
  Mem --> Commit["db.onCommit Listeners"]
  App -.->|"optional @ee-/bananadb/offline"| Off["Web Lock + Strict IndexedDB + SHA-256 Backup"]
```

## API Overview

Full semantics (key types, scalar ranking order, batch poisoning, re-entrant notifications) are documented in [docs/api.md](https://github.com/ee-/bananaDB/blob/main/docs/api.md).

| Surface | Role |
| --- | --- |
| `createDb()` | Creates an isolated database instance with monotonic `db.version` |
| `db.createCollection<T>(name)` | Creates a named collection enforcing flat scalar records and `id` |
| `insert` / `get` / `update` / `delete` | Single-write commits with runtime validation and boundary copies |
| `where` / `range` / `orderBy` / `limit` / `exec` | Immutable, reusable queries (`Query<T>`, `Range<T>`) |
| `collection.createIndex(fields)` | Explicit single/composite equality index; empty-table or backfill; exact scan order |
| `db.batch(fn)` | Synchronous cross-collection atomic commit; throws abort all writes |
| `query.subscribe(listener, onError?)` | Sync initial snapshot + commit-order updates; incremental for `orderBy` + `limit` |
| `db.onCommit(listener)` | One net `CommitEvent` per data-changing commit; idempotent unsubscribe |

## Benchmarks & Footprint

Measured across 5 fresh OS processes on 100,000 rows (`50%` pending match, 1,000 duplicate `amount` values) via `npm run bench:top50`. See [bench/TOP50.md](https://github.com/ee-/bananaDB/blob/main/bench/TOP50.md) and [CHANGELOG.md](CHANGELOG.md).

| Metric | Result |
| --- | --- |
| Incremental ordered top-50 (100k rows) | `0.073 ms` p50 / `0.115 ms` p99 (`13,592 updates/s`) |
| Full re-execution baseline (index off) | `18.77 ms` p50 / `27.87 ms` p99 (`51 updates/s`) |
| Five subscribers on same top-50 query | `0.061 ms` p50 / `0.133 ms` p99 (`12,652 updates/s`) |
| Bundle size (gzip) | Core `7,164 B` (`7.0 KiB`), Offline `12,900 B` (`12.6 KiB`) |
| Retained heap (160k synthetic rows) | `17.33 MB` (`2.48x` plain `Map`) |

Equality-index probe (`npm run bench:index`, three fresh 160k-row processes,
four declared indexes): query P95 `0.0049 ms` (`projectId`), `0.0010 ms`
(`projectId + nodeCode`), `0.0084 ms` (`reverts`); retained heap `27.45 MB`
including `10.45 MB` of index storage; cold hydration `93.30 ms` including
`27.40 ms` backfill; two-row batch P95 `0.0074 ms`. See
[bench/BATCH-SCALE.md](https://github.com/ee-/bananaDB/blob/main/bench/BATCH-SCALE.md).

```mermaid
xychart-beta
  title "Top-50 Update Latency on 100k Rows (ms, lower is better)"
  x-axis ["Incremental p50", "Incremental p99", "Full Re-exec p50", "Full Re-exec p99"]
  y-axis "Latency (ms)" 0 --> 30
  bar [0.073, 0.115, 18.77, 27.87]
```

## When to Use & Comparison

- **Good fit**: client state, local caches, and Node services needing typed flat records, deterministic sorting/ranges, atomic multi-collection commits, and fast reactive top-K views without heavy dependencies.
- **Non-goals**: nested documents or joins (records are flat scalars), multi-tab concurrent writes (offline holds one exclusive Web Lock), SQL queries, or server-side sync.

| Feature | bananaDB | Plain `Map` / Array | LokiJS | Dexie |
| --- | --- | --- | --- | --- |
| Runtime dependencies | `0` | `0` | `0` | `0` |
| Typed scalar validation & boundary copy | Yes | Manual | No | No |
| Atomic multi-collection batch | Yes | Manual | No | Yes (IDB tx) |
| Incremental top-K `subscribe` | Yes | Manual | DynamicView | `liveQuery` |
| IndexedDB durability | Optional (`@ee-/bananadb/offline`) | No | Adapter | Yes (core) |
| CSP-safe (no `eval` / `new Function`) | Yes | Yes | No (code-gen paths) | Yes |

## Reliability & Documentation

Correctness is verified against an independent array reference model (deterministic differential seeds) and 17 real-browser SIGKILL, quota, and corruption fault-injection scenarios.

| Document | Contents |
| --- | --- |
| [docs/api.md](https://github.com/ee-/bananaDB/blob/main/docs/api.md) | Complete in-memory API, query ranking, and subscription rules |
| [docs/offline.md](https://github.com/ee-/bananaDB/blob/main/docs/offline.md) | Offline mode, v2 format, upgrade recovery, and backup/restore |
| [docs/SUPPORT.md](docs/SUPPORT.md) | Tested browser/Node matrix, known limits, and error handling |
| [MIGRATION.md](MIGRATION.md) | 1.0 API/format changes and v1-to-v2 upgrade rules |
| [CONTRIBUTING.md](https://github.com/ee-/bananaDB/blob/main/CONTRIBUTING.md) | Test suites, 17 fault-injection seeds, and benchmark commands |
| [CHANGELOG.md](CHANGELOG.md), [SECURITY.md](SECURITY.md), [LICENSE](LICENSE) | Release history, security policy, and MIT license |

> Formerly named KoiDB.js. See [MIGRATION.md](MIGRATION.md) for package and format history.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ee-/bananaDB/main/docs/assets/logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/ee-/bananaDB/main/docs/assets/logo-light.svg" />
  <img alt="bananaDB" src="https://raw.githubusercontent.com/ee-/bananaDB/main/docs/assets/logo-light.svg" width="210" height="44" />
</picture>

**A tiny, reactive database for JavaScript.**
More than a `Map`. Less than a database engine.

[![npm](https://img.shields.io/npm/v/@ee-/bananadb?color=f5d90a&labelColor=222)](https://www.npmjs.com/package/@ee-/bananadb)
[![gzip size](https://img.shields.io/badge/gzip-5.4%20KiB-f5d90a?labelColor=222)](https://github.com/ee-/bananaDB/blob/main/bench/TOP50.md)
[![dependencies](https://img.shields.io/badge/dependencies-0-f5d90a?labelColor=222)](package.json)

```sh
npm install @ee-/bananadb
```

## A live leaderboard in ten lines

```ts
import { createDb } from "@ee-/bananadb";

const db = createDb();
const players = db.createCollection<{ id: string; score: number }>("players");

players.where({}).orderBy("score", "desc").limit(3).subscribe(console.log);

players.insert({ id: "ada", score: 120 });
players.insert({ id: "grace", score: 150 });
players.update("ada", { score: 300 }); // ada jumps to first, your listener hears it
```

The listener runs once with the current result, then again whenever the top three actually change. No polling, no manual refresh.

## Why bananaDB

A `Map` is fine until you need sorting, filtering, and a UI that stays in sync. A full database is overkill for data that lives in one tab or one process. bananaDB sits in between:

- **Live queries.** Subscribe to any query. Sorted, limited queries update incrementally instead of rescanning every row.
- **Safe writes.** Group writes across collections with `db.batch`: all of them land, or none do. Records go in and come out as copies, so nothing outside can mutate your data by accident.
- **Small and portable.** 5.4 KiB gzipped, zero dependencies, typed. Runs in browsers and Node.js 20+, with no `eval` or Node built-ins.

```ts
type Item = { id: string; qty: number };

db.batch((tx) => {
  tx.collection<Item>("cart").insert({ id: "sku-1", qty: 1 });
  tx.collection<Item>("stock").update("sku-1", { qty: 4 });
}); // if anything throws, neither write happens
```

## Fast where it counts

Keeping a top-50 query live over 100,000 rows, one update at a time:

| | Median update |
| --- | ---: |
| **bananaDB, incremental** | **0.073 ms** |
| Re-running the full query | 18.8 ms |

That is about 250× less work per update. Both rows are bananaDB on the same workload: this compares the incremental path with its own full re-execution, not with other libraries. Methodology and raw data: [bench/TOP50.md](https://github.com/ee-/bananaDB/blob/main/bench/TOP50.md). Reproduce with `npm run bench:top50`.

## Keep data across restarts

`@ee-/bananadb/offline` adds IndexedDB persistence with strict durability, a single-writer lock, and checksummed backups you can export as JSON. It currently supports desktop Chromium over HTTPS or localhost.

```ts
import { createOfflineDb } from "@ee-/bananadb/offline";

const db = await createOfflineDb({ name: "app", collections: ["tasks"] });
await db.batch((tx) => {
  tx.collection<{ id: string; done: boolean }>("tasks").insert({ id: "ship-it", done: false });
});
```

See [offline mode](https://github.com/ee-/bananaDB/blob/main/docs/offline.md) and [browser support](docs/SUPPORT.md).

## When to use it

Good for local app state, live dashboards, caches, and offline-first tools. Records are flat: strings, numbers, booleans, and `null`. If you need SQL, joins, nested documents, or server sync, reach for something bigger.

## Go deeper

[API reference](https://github.com/ee-/bananaDB/blob/main/docs/api.md) ·
[Offline mode](https://github.com/ee-/bananaDB/blob/main/docs/offline.md) ·
[Browser support](docs/SUPPORT.md) ·
[Migration](MIGRATION.md) ·
[Changelog](CHANGELOG.md) ·
[Contributing](https://github.com/ee-/bananaDB/blob/main/CONTRIBUTING.md)

[MIT](LICENSE)

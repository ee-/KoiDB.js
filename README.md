# KoiDB.js

Zero-dependency in-memory database for browsers and Node. KoiDB.js stores flat,
typed records in named collections and reads them by business key.

## Install

```sh
npm install koidb
```

The package is ESM only and ships its TypeScript declarations. It has no runtime
dependencies and does not use Node built-ins, `eval`, or `new Function`.

## Usage

```ts
import { createDb } from "koidb";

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

orders.update("o-1", { status: "paid" }); // true
orders.delete("o-1"); // true
orders.get("o-1"); // undefined
```

## API

- `createDb(): Database` creates an independent database. Collection names are
  unique within one database; separate databases are isolated.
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
- `collection.where(conditions)` starts an immutable query. Conditions are flat
  scalar equality tests, combined with AND, including repeated `where` calls.
- `query.orderBy(field, direction)` orders one field. Ascending ranks missing,
  `null`, booleans (`false` first), numbers, then strings by UTF-16 code unit.
  Descending reverses only that primary order; ties always use the key ascending,
  with numeric keys before string keys.
- `query.limit(n)` keeps at most a non-negative safe integer count after
  filtering and ordering. `query.exec()` reads current collection state and
  returns fresh record copies; queries can be reused and derived.

The `Query<T>` interface is exported for annotating reusable queries.

String and numeric keys are distinct: `"1"` and `1` address different records,
including for update and delete.

Insert input, update patches, and read results are boundary copies; mutating
them does not change stored state. Runtime validation rejects arrays, class
instances, nested values, `undefined`, accessors, non-enumerable properties,
symbol keys, and invalid ids.

## Development

Requires Node.js >= 18. Browser tests require a Playwright Chromium build
(`npx playwright install chromium` if it is not already available).

```sh
npm install
npm run build           # emit ESM and declarations to dist/
npm run check           # strict TypeScript, includes type-negative tests
npm run test:unit       # node:test unit suite, including seeded scenarios
npm run test:acceptance # node:test acceptance suite (tsx)
npm run test:browser    # esbuild + Playwright Chromium run
npm run test:pack       # npm pack + temp consumer in Node and Chromium
npm test                # build, check, and all four test suites

npx tsx --test test/unit/differential.test.ts  # differential seeds + backfill only
```

`npm pack` runs `prepack` and rebuilds `dist/` first.

## Scenario replay

`test/scenario/` holds a pure seeded differential harness and an order-backfill
scenario. The fixed seeds are `1`, `42`, and `20261202`; each differential run
performs 120 deterministic operations and compares every result and five ordered
probes against an independent array reference model. The backfill scenario loads
120 pending orders and checks the top 50 through updates, deletes, and reinserts.

`npm run test:unit` runs all seeds in Node, and `npm run test:browser` replays the
same scenarios in Chromium.

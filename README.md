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
orders.get("missing"); // undefined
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

String and numeric keys are distinct: `"1"` and `1` address different records.
Insert input and read results are boundary copies; mutating either does not
change stored state. Runtime validation rejects arrays, class instances, nested
values, `undefined`, accessors, non-enumerable properties, symbol keys, and
invalid ids.

## Development

Requires Node.js >= 18. Browser tests require a Playwright Chromium build
(`npx playwright install chromium` if it is not already available).

```sh
npm install
npm run build        # emit ESM and declarations to dist/
npm run check        # strict TypeScript, includes type-negative tests
npm run test:unit       # node:test unit suite (tsx)
npm run test:acceptance # node:test acceptance suite (tsx)
npm run test:browser    # esbuild + Playwright Chromium run
npm run test:pack       # npm pack + temp consumer in Node and Chromium
npm test                # build, check, and all four test suites
```

`npm pack` runs `prepack` and rebuilds `dist/` first.

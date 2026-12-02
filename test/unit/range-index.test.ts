import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Key, type Scalar } from "../../src/index.js";
import {
  rangeIndexStats,
  resetRangeIndexStats,
  setRangeIndexEnabled,
} from "../../src/range-index.js";
import {
  RANGE_SEEDS,
  RANGE_STEPS,
  runRangeDifferential,
} from "../scenario/range.js";

type Row = { readonly id: Key; [field: string]: Scalar };

function ids(rows: readonly Row[]): Key[] {
  return rows.map((row) => row.id);
}

test("seeded range differential matches the independent model and full scan", () => {
  for (const seed of RANGE_SEEDS) {
    const result = runRangeDifferential(seed);
    assert.equal(result.seed, seed);
    assert.equal(result.steps, RANGE_STEPS);
    assert.equal(result.builds, 8);
    assert.ok(result.indexedQueries > 0, `seed ${seed}: indexed path did not run`);
    assert.ok(result.fullScanQueries > 0, `seed ${seed}: full-scan path did not run`);
    assert.ok(result.batches > 0, `seed ${seed}: no batches ran`);
    assert.ok(result.aborts > 0, `seed ${seed}: no batches aborted`);
  }
});

test("indexed range results stay exact across update, delete, reinsert, and batches", () => {
  resetRangeIndexStats();
  setRangeIndexEnabled(true);
  try {
    const db = createDb();
    const orders = db.createCollection<Row>("orders");
    const stock = db.createCollection<Row>("stock");
    orders.insert({ id: "a", amount: 1 });
    orders.insert({ id: "b", amount: 5 });
    orders.insert({ id: "c", amount: 5 });
    orders.insert({ id: "d", amount: 9 });
    orders.insert({ id: "e" });
    orders.insert({ id: "f", amount: null });

    const top = () =>
      ids(orders.range("amount", { gte: 2 }).orderBy("amount", "asc").exec());
    assert.deepEqual(top(), ["b", "c", "d"]);
    assert.equal(rangeIndexStats.builds, 1);
    assert.ok(rangeIndexStats.indexedQueries > 0);

    assert.equal(orders.update("b", { amount: 8 }), true);
    assert.deepEqual(top(), ["c", "b", "d"]);

    assert.equal(orders.delete("c"), true);
    assert.deepEqual(top(), ["b", "d"]);

    assert.equal(orders.delete("c"), false);
    assert.equal(orders.insert({ id: "c", amount: 5 }), undefined);
    assert.deepEqual(top(), ["c", "b", "d"]);

    const version = db.version;
    db.batch((tx) => {
      const target = tx.collection<Row>("orders");
      target.update("d", { amount: 0 });
      target.insert({ id: "g", amount: 3 });
    });
    assert.equal(db.version, version + 1);
    assert.deepEqual(top(), ["g", "c", "b"]);

    const abortedVersion = db.version;
    assert.throws(() =>
      db.batch((tx) => {
        tx.collection<Row>("orders").update("d", { amount: 100 });
        throw new Error("abort");
      }),
    );
    assert.equal(db.version, abortedVersion);
    assert.deepEqual(top(), ["g", "c", "b"]);
    assert.equal(rangeIndexStats.builds, 1);

    stock.insert({ id: "z1", amount: 4 });
    stock.insert({ id: "z2", amount: 2 });
    stock.insert({ id: "z3" });
    assert.deepEqual(
      ids(stock.range("amount", { gte: 2 }).orderBy("amount", "asc").exec()),
      ["z2", "z1"],
    );
    assert.equal(rangeIndexStats.builds, 2);
    assert.deepEqual(top(), ["g", "c", "b"]);

    const fullScansBefore = rangeIndexStats.fullScanQueries;
    assert.deepEqual(ids(orders.range("amount", { gte: 2 }).exec()), ["b", "c", "g"]);
    assert.equal(rangeIndexStats.fullScanQueries, fullScansBefore + 1);
    assert.equal(rangeIndexStats.builds, 2);

    const indexedBefore = rangeIndexStats.indexedQueries;
    const scanBefore = rangeIndexStats.fullScanQueries;
    assert.deepEqual(
      ids(
        orders
          .where({ id: "b" })
          .range("amount", { gte: 1 })
          .range("amount", { lt: 100 })
          .orderBy("amount", "asc")
          .exec(),
      ),
      ["b"],
    );
    assert.equal(rangeIndexStats.indexedQueries, indexedBefore + 1);
    assert.equal(rangeIndexStats.fullScanQueries, scanBefore);
    assert.deepEqual(
      ids(
        orders
          .range("amount", { gte: 1 })
          .range("id", { gte: "b" })
          .orderBy("amount", "asc")
          .exec(),
      ),
      ["g", "c", "b"],
    );
    assert.equal(rangeIndexStats.indexedQueries, indexedBefore + 2);
    assert.equal(rangeIndexStats.fullScanQueries, scanBefore);
    assert.deepEqual(
      ids(orders.range("amount", { gte: 2 }).orderBy("id", "asc").exec()),
      ["b", "c", "g"],
    );
    assert.equal(rangeIndexStats.indexedQueries, indexedBefore + 2);
    assert.equal(rangeIndexStats.fullScanQueries, scanBefore + 1);

    setRangeIndexEnabled(false);
    assert.deepEqual(top(), ["g", "c", "b"]);
    assert.equal(rangeIndexStats.fullScanQueries, fullScansBefore + 3);
    assert.equal(rangeIndexStats.builds, 2);
    setRangeIndexEnabled(true);

    assert.deepEqual(
      ids(orders.range("amount", { gte: 2 }).orderBy("id", "asc").exec()),
      ["b", "c", "g"],
    );
    assert.equal(rangeIndexStats.builds, 2);
  } finally {
    setRangeIndexEnabled(true);
  }
});

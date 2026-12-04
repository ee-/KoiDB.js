import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Collection, type Key, type Scalar } from "../../src/index.js";
import {
  equalityIndexStats,
  resetEqualityIndexStats,
  setEqualityIndexEnabled,
} from "../../src/equality-index.js";

interface Row {
  readonly id: Key;
  projectId?: Scalar;
  nodeCode?: Scalar;
  status?: Scalar;
  amount?: Scalar;
  reverts?: Scalar;
}

function ids(rows: readonly { readonly id: Key }[]): Key[] {
  return rows.map((row) => row.id);
}

function scan(collection: Collection<Row>, conditions: Partial<Row>): Key[] {
  setEqualityIndexEnabled(false);
  try {
    return ids(collection.where(conditions).exec());
  } finally {
    setEqualityIndexEnabled(true);
  }
}

function check(
  collection: Collection<Row>,
  conditions: Partial<Row>,
): Key[] {
  const indexed = ids(collection.where(conditions).exec());
  assert.deepEqual(indexed, scan(collection, conditions));
  return indexed;
}

test("empty-table declaration serves exact and prefix equality in scan order", () => {
  resetEqualityIndexStats();
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  rows.createIndex(["projectId"]);
  rows.createIndex(["projectId", "nodeCode"]);
  rows.createIndex(["status", "projectId", "nodeCode"]);
  assert.equal(equalityIndexStats.builds, 3);

  rows.insert({ id: "c", projectId: "p1", nodeCode: "n2", status: "open", amount: 3 });
  rows.insert({ id: "a", projectId: "p1", nodeCode: "n1", status: "closed", amount: 1 });
  rows.insert({ id: "d", projectId: "p2", nodeCode: "n1", status: "open", amount: 4 });
  rows.insert({ id: "b", projectId: "p1", nodeCode: "n2", status: "open", amount: 2 });

  assert.deepEqual(check(rows, { projectId: "p1" }), ["c", "a", "b"]);
  assert.equal(equalityIndexStats.lastDepth, 1);
  assert.deepEqual(
    check(rows, { projectId: "p1", nodeCode: "n2" }),
    ["c", "b"],
  );
  assert.equal(equalityIndexStats.lastDepth, 2);
  assert.deepEqual(
    check(rows, { status: "open", projectId: "p1" }),
    ["c", "b"],
  );
  assert.equal(equalityIndexStats.lastDepth, 2);
  assert.deepEqual(check(rows, { projectId: "p1", amount: 2 }), ["b"]);
  assert.deepEqual(equalityIndexStats.lastDepth, 1);
});

test("backfill after data and duplicate declarations are idempotent", () => {
  resetEqualityIndexStats();
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  rows.insert({ id: 1, status: "open" });
  rows.insert({ id: 2, status: "closed" });
  rows.insert({ id: 3, status: "open" });
  rows.createIndex(["status"]);
  assert.equal(equalityIndexStats.builds, 1);
  assert.deepEqual(check(rows, { status: "open" }), [1, 3]);
  rows.createIndex(["status"]);
  assert.equal(equalityIndexStats.builds, 1);
  rows.insert({ id: 4, status: "open" });
  assert.deepEqual(check(rows, { status: "open" }), [1, 3, 4]);
});

test("null is indexed and missing fields are not", () => {
  resetEqualityIndexStats();
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  rows.createIndex(["status"]);
  rows.insert({ id: 1, status: null });
  rows.insert({ id: 2 });
  rows.insert({ id: 3, status: false });
  rows.insert({ id: 4, status: 0 });
  rows.insert({ id: 5, status: "" });
  rows.insert({ id: 6, status: "0" });

  assert.deepEqual(check(rows, { status: null }), [1]);
  assert.deepEqual(check(rows, { status: false }), [3]);
  assert.deepEqual(check(rows, { status: 0 }), [4]);
  assert.deepEqual(check(rows, { status: "" }), [5]);
  assert.deepEqual(check(rows, { status: "0" }), [6]);

  rows.update(2, { status: null });
  assert.deepEqual(check(rows, { status: null }), [1, 2]);
  rows.update(1, { status: "open" });
  assert.deepEqual(check(rows, { status: null }), [2]);
  assert.deepEqual(check(rows, { status: "open" }), [1]);
  rows.delete(2);
  assert.deepEqual(check(rows, { status: null }), []);
});

test("prefix queries stay exact when a row misses a trailing field", () => {
  resetEqualityIndexStats();
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  rows.createIndex(["projectId", "nodeCode"]);
  rows.insert({ id: 1, projectId: "p1", nodeCode: "n1" });
  rows.insert({ id: 2, projectId: "p1" });
  rows.insert({ id: 3, projectId: "p2", nodeCode: "n2" });
  rows.insert({ id: 4, nodeCode: "n9" });

  const indexed = equalityIndexStats.indexedQueries;
  assert.deepEqual(check(rows, { projectId: "p1" }), [1, 2]);
  assert.equal(equalityIndexStats.indexedQueries, indexed);

  check(rows, { projectId: "p1", nodeCode: "n1" });
  assert.equal(equalityIndexStats.indexedQueries, indexed + 1);

  rows.createIndex(["projectId"]);
  check(rows, { projectId: "p1" });
  assert.equal(equalityIndexStats.indexedQueries, indexed + 2);

  rows.update(2, { nodeCode: "n3" });
  check(rows, { projectId: "p1" });
  assert.equal(equalityIndexStats.indexedQueries, indexed + 3);
});

test("indexed-field updates, batch reinserts, and rollback stay exact", () => {
  resetEqualityIndexStats();
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  rows.createIndex(["projectId"]);
  rows.insert({ id: 1, projectId: "p1" });
  rows.insert({ id: 2, projectId: "p2" });
  rows.insert({ id: 3, projectId: "p1" });

  rows.update(1, { projectId: "p2" });
  assert.deepEqual(check(rows, { projectId: "p1" }), [3]);
  assert.deepEqual(check(rows, { projectId: "p2" }), [1, 2]);

  const version = db.version;
  assert.throws(() =>
    db.batch((tx) => {
      tx.collection<Row>("rows").update(2, { projectId: "p1" });
      tx.collection<Row>("rows").insert({ id: 4, projectId: "p1" });
      throw new Error("abort");
    }),
  );
  assert.equal(db.version, version);
  assert.deepEqual(check(rows, { projectId: "p1" }), [3]);
  assert.deepEqual(check(rows, { projectId: "p2" }), [1, 2]);

  db.batch((tx) => {
    tx.collection<Row>("rows").delete(1);
    tx.collection<Row>("rows").insert({ id: 1, projectId: "p2" });
  });
  assert.deepEqual(check(rows, { projectId: "p2" }), [2, 1]);
  assert.deepEqual(ids(rows.where({}).exec()), [2, 3, 1]);
});

test("invalid declarations throw and batch declaration poisons the batch", () => {
  const db = createDb();
  const rows = db.createCollection<Row>("rows");
  assert.throws(() => rows.createIndex([]), /non-empty/);
  assert.throws(() => rows.createIndex(["status", "status"]), /duplicated/);
  // The public type rejects a number field; the runtime guard is the boundary under test.
  const uncheckedRows = rows as unknown as { createIndex(fields: unknown[]): void };
  assert.throws(() => uncheckedRows.createIndex([1]), /non-empty string/);

  const version = db.version;
  assert.throws(
    () => db.batch(() => {
      rows.createIndex(["status"]);
    }),
    /not allowed inside db.batch/,
  );
  assert.equal(db.version, version);

  assert.throws(
    () => db.batch((tx) => {
      tx.collection<Row>("rows").createIndex(["status"]);
    }),
    /not allowed inside db.batch/,
  );
  assert.equal(db.version, version);

  db.batch(() => {});
  rows.createIndex(["status"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseImpl } from "../../src/database.js";
import type { CommitChanges, CommitDelta, RowMap } from "../../src/internal.js";
import type { Row } from "../../src/types.js";

interface Order {
  readonly id: string;
  status?: string;
  amount?: number;
}

interface Stock {
  readonly id: string;
  quantity?: number;
}

class RecordingDatabase extends DatabaseImpl {
  readonly commits: CommitDelta[] = [];

  override commitChanges(
    changes: CommitChanges,
    staged?: ReadonlyMap<string, RowMap>,
  ): CommitDelta {
    const delta = super.commitChanges(changes, staged);
    this.commits.push(delta);
    return delta;
  }
}

interface DeltaRow {
  readonly before: Row | undefined;
  readonly after: Row | undefined;
}

function plain(row: Row | undefined): Row | undefined {
  return row === undefined ? undefined : Object.fromEntries(Object.entries(row));
}

function changesById(delta: CommitDelta, collection: string): Record<string, DeltaRow> {
  const changes = delta.changes.get(collection);
  const rows: Record<string, DeltaRow> = {};
  if (changes === undefined) return rows;
  for (const [id, change] of changes) {
    rows[String(id)] = {
      before: plain(change.before),
      after: plain(change.after),
    };
  }
  return rows;
}

test("commit delta records cross-collection before/after rows and skips untouched collections", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  const stock = db.createCollection<Stock>("stock");
  const audit = db.createCollection<Order>("audit");
  orders.insert({ id: "a", status: "open", amount: 1 });
  stock.insert({ id: "s", quantity: 5 });
  audit.insert({ id: "log", status: "kept" });

  db.batch((tx) => {
    tx.collection<Order>("orders").update("a", { status: "paid" });
    tx.collection<Stock>("stock").insert({ id: "s2", quantity: 2 });
    tx.collection<Stock>("stock").update("s", { quantity: 4 });
  });

  const delta = db.commits.at(-1)!;
  assert.equal(delta.version, db.version);
  assert.deepEqual([...delta.changes.keys()].sort(), ["orders", "stock"]);
  assert.deepEqual(changesById(delta, "orders"), {
    a: {
      before: { id: "a", status: "open", amount: 1 },
      after: { id: "a", status: "paid", amount: 1 },
    },
  });
  assert.deepEqual(changesById(delta, "stock"), {
    s: {
      before: { id: "s", quantity: 5 },
      after: { id: "s", quantity: 4 },
    },
    s2: {
      before: undefined,
      after: { id: "s2", quantity: 2 },
    },
  });
  assert.equal(delta.changes.has("audit"), false);
});

test("commit delta collapses repeated updates to one key into original to final", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open", amount: 1 });

  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.update("a", { status: "paid" });
    txOrders.update("a", { amount: 9 });
    txOrders.update("a", { status: "void", amount: 2 });
  });

  const delta = db.commits.at(-1)!;
  assert.deepEqual(changesById(delta, "orders"), {
    a: {
      before: { id: "a", status: "open", amount: 1 },
      after: { id: "a", status: "void", amount: 2 },
    },
  });
});

test("commit delta filters a reverted key while retaining another changed key", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open", amount: 1 });
  orders.insert({ id: "b", status: "open", amount: 2 });
  const version = db.version;
  const commits = db.commits.length;

  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.update("a", { status: "paid", amount: 9 });
    txOrders.update("b", { status: "closed" });
    txOrders.update("a", { status: "open", amount: 1 });
  });

  assert.equal(db.version, version + 1);
  assert.equal(db.commits.length, commits + 1);
  const delta = db.commits.at(-1)!;
  const changes = changesById(delta, "orders");
  assert.deepEqual(Object.keys(changes), ["b"]);
  assert.equal(changes.a, undefined);
  assert.deepEqual(changes.b, {
    before: { id: "b", status: "open", amount: 2 },
    after: { id: "b", status: "closed", amount: 2 },
  });
});

test("commit delta filters a key inserted and deleted in the same batch", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open" });
  const version = db.version;
  const commits = db.commits.length;

  db.batch((tx) => {
    tx.collection<Order>("orders").insert({ id: "tmp", status: "open" });
    tx.collection<Order>("orders").delete("tmp");
  });

  assert.equal(db.version, version);
  assert.equal(db.commits.length, commits);
});

test("commit delta records an order-moving identical reinsert with equal rows", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open" });
  orders.insert({ id: "b", status: "open" });
  orders.insert({ id: "c", status: "open" });
  const version = db.version;

  db.batch((tx) => {
    tx.collection<Order>("orders").delete("a");
    tx.collection<Order>("orders").insert({ id: "a", status: "open" });
  });

  assert.equal(db.version, version + 1);
  const delta = db.commits.at(-1)!;
  const changes = changesById(delta, "orders");
  assert.deepEqual(Object.keys(changes), ["a"]);
  assert.deepEqual(changes.a.before, { id: "a", status: "open" });
  assert.deepEqual(changes.a.after, { id: "a", status: "open" });
  assert.deepEqual(
    orders.where({}).exec().map((row) => row.id),
    ["b", "c", "a"],
  );
});

test("commit delta treats an identical last-key reinsert as a no-op", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open" });
  orders.insert({ id: "b", status: "open" });
  const version = db.version;
  const commits = db.commits.length;

  db.batch((tx) => {
    tx.collection<Order>("orders").delete("b");
    tx.collection<Order>("orders").insert({ id: "b", status: "open" });
  });

  assert.equal(db.version, version);
  assert.equal(db.commits.length, commits);
  assert.deepEqual(
    orders.where({}).exec().map((row) => row.id),
    ["a", "b"],
  );
});

test("commit delta reports the version before a listener writes", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  let wrote = false;

  const unsubscribe = orders.where({}).subscribe((rows) => {
    if (!wrote && rows.length === 1) {
      wrote = true;
      orders.insert({ id: "b", status: "open" });
    }
  });

  orders.insert({ id: "a", status: "open" });

  assert.equal(db.version, 2);
  assert.equal(db.commits.length, 2);
  const first = db.commits.find((delta) => delta.version === 1);
  const nested = db.commits.find((delta) => delta.version === 2);
  assert.ok(first !== undefined);
  assert.ok(nested !== undefined);
  assert.deepEqual(changesById(first, "orders"), {
    a: { before: undefined, after: { id: "a", status: "open" } },
  });
  assert.deepEqual(changesById(nested, "orders"), {
    b: { before: undefined, after: { id: "b", status: "open" } },
  });

  unsubscribe();
});

test("commit delta records a direct delete with before and undefined after", () => {
  const db = new RecordingDatabase();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a", status: "open" });

  orders.delete("a");

  const delta = db.commits.at(-1)!;
  assert.equal(delta.version, db.version);
  assert.deepEqual(changesById(delta, "orders"), {
    a: {
      before: { id: "a", status: "open" },
      after: undefined,
    },
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, type CommitEvent, type Key } from "../../src/index.js";

interface Order {
  readonly id: Key;
  status?: string;
  amount?: number;
}

interface Stock {
  readonly id: Key;
  quantity?: number;
}

function delta(event: CommitEvent, name: string): {
  inserted: Key[];
  updated: Key[];
  deleted: Key[];
} | undefined {
  const value = event.collections.get(name);
  return value === undefined
    ? undefined
    : {
        inserted: [...value.inserted],
        updated: [...value.updated],
        deleted: [...value.deleted],
      };
}

test("one event per data-changing commit, after the version increments", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const events: CommitEvent[] = [];
  const off = db.onCommit((event) => events.push(event));

  orders.insert({ id: "a", status: "open", amount: 1 });
  assert.equal(events.length, 1);
  assert.equal(events[0]!.version, 1);
  assert.equal(db.version, 1);
  assert.deepEqual(delta(events[0]!, "orders"), {
    inserted: ["a"],
    updated: [],
    deleted: [],
  });

  orders.update("a", { status: "paid" });
  assert.equal(events.length, 2);
  assert.deepEqual(delta(events[1]!, "orders"), {
    inserted: [],
    updated: ["a"],
    deleted: [],
  });

  orders.delete("a");
  assert.equal(events.length, 3);
  assert.deepEqual(delta(events[2]!, "orders"), {
    inserted: [],
    updated: [],
    deleted: ["a"],
  });

  off();
  orders.insert({ id: "b" });
  assert.equal(events.length, 3);
});

test("batch net effects are collapsed and cross-collection commits fire once", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const stock = db.createCollection<Stock>("stock");
  const audit = db.createCollection<Order>("audit");
  const events: CommitEvent[] = [];
  db.onCommit((event) => events.push(event));

  orders.insert({ id: "a", status: "open", amount: 1 });
  stock.insert({ id: "s", quantity: 5 });
  audit.insert({ id: "log", status: "kept" });
  events.length = 0;

  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.update("a", { status: "paid" });
    txOrders.insert({ id: "b", status: "open" });
    tx.collection<Stock>("stock").update("s", { quantity: 4 });
    tx.collection<Stock>("stock").insert({ id: "s2", quantity: 2 });
  });

  assert.equal(events.length, 1);
  assert.equal(events[0]!.version, db.version);
  assert.deepEqual([...events[0]!.collections.keys()].sort(), ["orders", "stock"]);
  assert.deepEqual(delta(events[0]!, "orders"), {
    inserted: ["b"],
    updated: ["a"],
    deleted: [],
  });
  assert.deepEqual(delta(events[0]!, "stock"), {
    inserted: ["s2"],
    updated: ["s"],
    deleted: [],
  });
  assert.equal(delta(events[0]!, "audit"), undefined);

  events.length = 0;
  const version = db.version;
  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.insert({ id: "tmp" });
    txOrders.update("tmp", { status: "gone" });
    txOrders.delete("tmp");
  });
  assert.equal(events.length, 0);
  assert.equal(db.version, version);
});

test("insert plus update is inserted, update revert and no-ops are silent", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const events: CommitEvent[] = [];
  db.onCommit((event) => events.push(event));

  orders.insert({ id: "a", status: "open", amount: 1 });
  events.length = 0;

  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.insert({ id: "b", status: "open" });
    txOrders.update("b", { status: "paid" });
    txOrders.update("a", { status: "paid" });
    txOrders.update("a", { status: "open" });
  });
  assert.equal(events.length, 1);
  assert.deepEqual(delta(events[0]!, "orders"), {
    inserted: ["b"],
    updated: [],
    deleted: [],
  });

  events.length = 0;
  orders.update("a", { status: "open" });
  db.batch(() => {});
  assert.equal(events.length, 0);

  assert.throws(() => orders.insert({ id: "a" }));
  assert.throws(() =>
    db.batch((tx) => {
      tx.collection<Order>("orders").update("a", { status: "paid" });
      throw new Error("abort");
    }),
  );
  assert.equal(events.length, 0);
  assert.equal(orders.get("a")?.status, "open");
});

test("delete plus reinsert is updated only when the map order moved", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const events: CommitEvent[] = [];
  db.onCommit((event) => events.push(event));
  orders.insert({ id: "a", status: "open" });
  orders.insert({ id: "b", status: "open" });
  events.length = 0;

  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.delete("a");
    txOrders.insert({ id: "a", status: "open" });
  });
  assert.equal(events.length, 1);
  assert.deepEqual(delta(events[0]!, "orders"), {
    inserted: [],
    updated: ["a"],
    deleted: [],
  });

  events.length = 0;
  db.batch((tx) => {
    const txOrders = tx.collection<Order>("orders");
    txOrders.delete("a");
    txOrders.insert({ id: "a", status: "open" });
  });
  assert.equal(events.length, 0);
  assert.equal(db.version, 3);
});

test("listener failures are isolated and unsubscribe is idempotent", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const seen: number[] = [];
  db.onCommit(() => {
    throw new Error("listener");
  });
  db.onCommit((event) => seen.push(event.version));

  orders.insert({ id: "a" });
  assert.deepEqual(seen, [1]);
  assert.equal(orders.get("a")?.id, "a");

  let calls = 0;
  const off = db.onCommit(() => {
    calls += 1;
  });
  off();
  off();
  orders.insert({ id: "b" });
  assert.equal(calls, 0);
});

test("unsubscribe during dispatch skips the removed listener", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  let off = (): void => {};
  let calls = 0;
  db.onCommit(() => off());
  off = db.onCommit(() => {
    calls += 1;
  });

  orders.insert({ id: "a" });
  assert.equal(calls, 0);
});

test("a listener write is announced after the current commit", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const versions: number[] = [];
  let wrote = false;
  db.onCommit((event) => {
    versions.push(event.version);
    if (!wrote) {
      wrote = true;
      orders.insert({ id: "b" });
    }
  });

  orders.insert({ id: "a" });
  assert.equal(db.version, 2);
  assert.deepEqual(versions, [1, 2]);
  assert.deepEqual(
    orders.where({}).exec().map((row) => row.id),
    ["a", "b"],
  );
});

test("onCommit is rejected inside a batch and poisons it", () => {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  orders.insert({ id: "a" });
  const version = db.version;

  assert.throws(
    () => db.batch(() => {
      db.onCommit(() => {});
    }),
    /not allowed inside db.batch/,
  );
  assert.equal(db.version, version);
  db.batch(() => {});
  orders.insert({ id: "b" });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { createDb } from "../../src/index.js";
import type {
  Collection,
  Database,
  Query,
  Transaction,
  TransactionCollection,
} from "../../src/index.js";

// Black-box: public module only. Invalid inputs are cast to `Any` because the
// public types forbid them; the runtime contract is what is under test.
type Any = any;

interface Order {
  readonly id: string | number;
  status?: string;
  amount?: number | null;
}

interface Stock {
  readonly id: string | number;
  quantity?: number;
}

interface TestDb {
  readonly db: Database;
  readonly orders: Collection<Order>;
  readonly stock: Collection<Stock>;
}

function setup(): TestDb {
  const db = createDb();
  const orders = db.createCollection<Order>("orders");
  const stock = db.createCollection<Stock>("stock");
  orders.insert({ id: "o1", status: "open", amount: 1 });
  orders.insert({ id: "o2", status: "open", amount: 2 });
  stock.insert({ id: "s1", quantity: 10 });
  return { db, orders, stock };
}

function ids(rows: ReadonlyArray<{ readonly id: string | number }>): Array<string | number> {
  return rows.map((row) => row.id);
}

function accessorRecord(): unknown {
  const record: Record<string, unknown> = { id: "accessor" };
  Object.defineProperty(record, "status", { enumerable: true, get: () => "open" });
  return record;
}

function nonEnumerableRecord(): unknown {
  const record: Record<string, unknown> = { id: "hidden" };
  Object.defineProperty(record, "status", { enumerable: false, value: "open" });
  return record;
}

function accessorConditions(): unknown {
  const conditions: Record<string, unknown> = {};
  Object.defineProperty(conditions, "status", { enumerable: true, get: () => "open" });
  return conditions;
}

describe("batch: one commit for cross-collection writes", () => {
  it("publishes inserts, updates, and deletes across collections together", () => {
    const { db, orders, stock } = setup();
    assert.equal(db.version, 3);

    const value = db.batch((tx) => {
      tx.collection<Order>("orders").insert({ id: "o3", status: "open", amount: 3 });
      tx.collection<Stock>("stock").update("s1", { quantity: 9 });
      tx.collection<Order>("orders").delete("o1");
      return "committed";
    });

    assert.equal(value, "committed");
    assert.deepEqual(ids(orders.where({}).exec()), ["o2", "o3"]);
    assert.deepEqual(stock.get("s1"), { id: "s1", quantity: 9 });
    assert.equal(orders.get("o1"), undefined);
    assert.equal(db.version, 4);
  });

  it("delete plus insert in one batch keeps the final insertion order", () => {
    const { db, orders } = setup();
    orders.insert({ id: "o3", status: "open", amount: 3 });

    db.batch((tx) => {
      const txOrders = tx.collection<Order>("orders");
      txOrders.delete("o1");
      txOrders.insert({ id: "o1", status: "reopened", amount: 5 });
    });

    assert.deepEqual(ids(orders.where({}).exec()), ["o2", "o3", "o1"]);
    assert.deepEqual(orders.get("o1"), { id: "o1", status: "reopened", amount: 5 });
    assert.equal(db.version, 5);
  });

  it("checks duplicate ids against staged state", () => {
    const { db, orders } = setup();

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
          tx.collection<Order>("orders").insert({ id: "o3", status: "again" });
        }),
      /already has a record/,
    );
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2"]);
    assert.equal(db.version, 3);

    // A key deleted earlier in the batch no longer conflicts with an insert.
    db.batch((tx) => {
      tx.collection<Order>("orders").delete("o1");
      tx.collection<Order>("orders").insert({ id: "o1", status: "replacement" });
    });
    assert.equal(orders.get("o1")?.status, "replacement");
    assert.deepEqual(ids(orders.where({}).exec()), ["o2", "o1"]);
    assert.equal(db.version, 4);
  });
});

describe("batch: abort is all-or-nothing", () => {
  it("a duplicate key in the last write aborts every prior write", () => {
    const { db, orders, stock } = setup();
    orders.insert({ id: "o3", status: "open", amount: 3 });
    const beforeOrders = orders.where({}).exec();
    const beforeStock = stock.where({}).exec();
    const beforeVersion = db.version;
    assert.equal(beforeVersion, 4);

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").update("o2", { status: "paid" });
          tx.collection<Stock>("stock").update("s1", { quantity: 0 });
          tx.collection<Order>("orders").delete("o3");
          tx.collection<Order>("orders").insert({ id: "o2", status: "duplicate" });
        }),
      /already has a record/,
    );

    assert.deepEqual(orders.where({}).exec(), beforeOrders);
    assert.deepEqual(stock.where({}).exec(), beforeStock);
    assert.equal(db.version, beforeVersion);
  });

  it("an uncaught throw mid-batch aborts and keeps records, order, and version", () => {
    const { db, orders, stock } = setup();
    const beforeOrders = orders.where({}).exec();
    const beforeStock = stock.where({}).exec();
    const beforeVersion = db.version;

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
          tx.collection<Stock>("stock").update("s1", { quantity: 1 });
          tx.collection<Order>("orders").delete("o2");
          throw new Error("checkout failed");
        }),
      /checkout failed/,
    );

    assert.deepEqual(orders.where({}).exec(), beforeOrders);
    assert.deepEqual(stock.where({}).exec(), beforeStock);
    assert.equal(db.version, beforeVersion);
  });

  it("stays aborted when a failing operation is caught inside the callback", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const beforeVersion = db.version;

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
          try {
            tx.collection<Order>("orders").insert({ id: "o1", status: "duplicate" });
          } catch {
            // Swallowing does not make the transaction committable.
          }
        }),
      /already has a record/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, beforeVersion);
  });

  it("invalid records, patches, keys, and conditions abort whole batches", () => {
    const invalidOps: Array<(tx: Transaction) => void> = [
      (tx) => tx.collection<Order>("orders").insert(null as Any),
      (tx) => tx.collection<Order>("orders").insert(undefined as Any),
      (tx) => tx.collection<Order>("orders").insert(accessorRecord() as Any),
      (tx) => tx.collection<Order>("orders").insert(nonEnumerableRecord() as Any),
      (tx) => tx.collection<Order>("orders").insert({ id: "nested", amount: { value: 1 } } as Any),
      (tx) => tx.collection<Order>("orders").update("o1", { id: "nope" } as Any),
      (tx) => tx.collection<Order>("orders").update("missing", { status: undefined } as Any),
      (tx) => tx.collection<Order>("orders").delete("" as Any),
      (tx) => tx.collection<Order>("orders").get(1.5 as Any),
      (tx) => tx.collection<Order>("orders").where(accessorConditions() as Any),
      (tx) => {
        try {
          tx.collection<Order>("orders").where({}).limit(-1 as Any);
        } catch {
          // Swallowing a query error still aborts the transaction.
        }
      },
    ];

    for (const invalid of invalidOps) {
      const { db, orders, stock } = setup();
      const beforeOrders = orders.where({}).exec();
      const beforeStock = stock.where({}).exec();

      assert.throws(
        () =>
          db.batch((tx) => {
            tx.collection<Order>("orders").insert({ id: "staged", status: "open" });
            tx.collection<Stock>("stock").update("s1", { quantity: 0 });
            invalid(tx);
          }),
      );

      assert.deepEqual(orders.where({}).exec(), beforeOrders);
      assert.deepEqual(stock.where({}).exec(), beforeStock);
      assert.equal(db.version, 3);
    }
  });
});

describe("batch: visibility", () => {
  it("staged reads see staged writes while direct reads see committed state", () => {
    const { db, orders, stock } = setup();

    db.batch((tx) => {
      const txOrders = tx.collection<Order>("orders");

      txOrders.insert({ id: "o3", status: "pending", amount: 3 });
      assert.deepEqual(txOrders.get("o3"), { id: "o3", status: "pending", amount: 3 });
      assert.equal(orders.get("o3"), undefined);

      assert.deepEqual(ids(txOrders.where({ status: "pending" }).exec()), ["o3"]);
      assert.deepEqual(orders.where({ status: "pending" }).exec(), []);

      txOrders.update("o1", { status: "pending" });
      assert.deepEqual(ids(txOrders.where({ status: "pending" }).exec()), ["o1", "o3"]);
      assert.equal(orders.get("o1")?.status, "open");
      assert.deepEqual(orders.where({ status: "pending" }).exec(), []);

      tx.collection<Stock>("stock").delete("s1");
      assert.equal(tx.collection<Stock>("stock").get("s1"), undefined);
      assert.deepEqual(stock.get("s1"), { id: "s1", quantity: 10 });

      // Direct reads never observe a partially staged batch.
      assert.equal(db.version, 3);
    });

    assert.equal(db.version, 4);
    assert.deepEqual(ids(orders.where({ status: "pending" }).exec()), ["o1", "o3"]);
    assert.equal(orders.get("o1")?.status, "pending");
    assert.equal(stock.get("s1"), undefined);
  });

  it("staged reads and result copies stay isolated inside a transaction", () => {
    const { db, orders } = setup();

    db.batch((tx) => {
      const txOrders = tx.collection<Order>("orders");
      const got = txOrders.get("o1");
      assert.ok(got);
      got.status = "mutated";
      assert.equal(txOrders.get("o1")?.status, "open");

      const rows = txOrders.where({}).exec();
      rows[0]!.status = "mutated";
      assert.equal(txOrders.get("o1")?.status, "open");
    });

    assert.equal(orders.get("o1")?.status, "open");
  });

  it("queries created inside a batch are bound to it", () => {
    const { db, orders } = setup();
    let query!: Query<Order>;
    let collection!: TransactionCollection<Order>;
    let tx!: Transaction;

    db.batch((transaction) => {
      tx = transaction;
      const txOrders = transaction.collection<Order>("orders");
      collection = txOrders;
      query = txOrders.where({ status: "open" });
      assert.deepEqual(ids(query.exec()), ["o1", "o2"]);
      txOrders.insert({ id: "o3", status: "open" });
      assert.deepEqual(ids(query.exec()), ["o1", "o2", "o3"]);
    });

    assert.equal(db.version, 4);
    assert.deepEqual(ids(orders.where({ status: "open" }).exec()), ["o1", "o2", "o3"]);
    assert.throws(() => query.exec(), /no longer active/);
    assert.throws(() => collection.get("o1"), /no longer active/);
    assert.throws(() => tx.collection("orders"), /no longer active/);
  });

  it("re-executes a query created before a batch after commit", () => {
    const { db, orders } = setup();
    const openByAmount = orders.where({ status: "open" }).orderBy("amount", "asc");
    assert.deepEqual(ids(openByAmount.exec()), ["o1", "o2"]);

    db.batch((tx) => {
      tx.collection<Order>("orders").update("o1", { status: "paid" });
      tx.collection<Order>("orders").insert({ id: "o3", status: "open", amount: 0 });
    });

    assert.deepEqual(ids(openByAmount.exec()), ["o3", "o2"]);
    assert.equal(db.version, 4);
  });
});

describe("batch: return value and version", () => {
  it("returns the callback value and treats empty batches as no-ops", () => {
    const { db, orders } = setup();

    assert.equal(db.batch(() => 42), 42);
    assert.equal(db.version, 3);

    const marker = { ok: true };
    assert.equal(db.batch(() => marker), marker);
    assert.equal(db.version, 3);

    let read = false;
    db.batch((tx) => {
      read = tx.collection<Order>("orders").get("o1")?.status === "open";
    });
    assert.equal(read, true);
    assert.equal(db.version, 3);
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2"]);
  });

  it("increments version once per data-changing commit and never for no-ops or aborts", () => {
    const { db, orders } = setup();
    assert.equal(db.version, 3);

    orders.insert({ id: "o3", status: "open" });
    assert.equal(db.version, 4);
    orders.update("o1", { status: "paid" });
    assert.equal(db.version, 5);
    orders.update("o1", { status: "paid" });
    assert.equal(db.version, 5);
    orders.update("missing", { status: "paid" });
    assert.equal(db.version, 5);
    orders.delete("o2");
    assert.equal(db.version, 6);
    orders.delete("o2");
    assert.equal(db.version, 6);

    db.batch((tx) => {
      tx.collection<Order>("orders").insert({ id: "o4", status: "open" });
      tx.collection<Stock>("stock").update("s1", { quantity: 1 });
    });
    assert.equal(db.version, 7);

    db.batch((tx) => {
      tx.collection<Order>("orders").update("o4", { status: "temporary" });
      tx.collection<Order>("orders").update("o4", { status: "open" });
      tx.collection<Order>("orders").update("o1", { status: "paid" });
    });
    assert.equal(db.version, 7);

    db.batch((tx) => {
      tx.collection<Order>("orders").insert({ id: "o5", status: "open" });
      tx.collection<Order>("orders").delete("o5");
    });
    assert.equal(db.version, 7);

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o6", status: "open" });
          throw new Error("abort");
        }),
      /abort/,
    );
    assert.equal(db.version, 7);

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o1", status: "duplicate" });
        }),
      /already has a record/,
    );
    assert.equal(db.version, 7);
  });

  it("counts delete plus reinsert of identical content as a change when order changes", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();

    db.batch((tx) => {
      const txOrders = tx.collection<Order>("orders");
      txOrders.delete("o1");
      txOrders.insert(before[0]!);
    });

    assert.deepEqual(ids(orders.where({}).exec()), ["o2", "o1"]);
    assert.equal(db.version, 4);
  });
});

describe("batch: misuse", () => {
  it("rejects nested batches and aborts the outer batch", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
          try {
            db.batch(() => 0);
          } catch {
            // Swallowing the nested-batch error does not allow the outer commit.
          }
        }),
      /Nested db.batch/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
  });

  it("rejects createCollection inside a batch without creating it", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
          try {
            db.createCollection("other");
          } catch {
            // Swallowing the createCollection error does not allow the commit.
          }
        }),
      /not allowed inside db.batch/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
    assert.doesNotThrow(() => db.createCollection("other"));
    assert.equal(db.version, 3);
  });

  it("rejects direct collection writes inside a batch", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();

    assert.throws(
      () =>
        db.batch(() => {
          try {
            orders.insert({ id: "o3", status: "open" });
          } catch {
            // Swallowing the misuse error does not allow the commit.
          }
        }),
      /Direct collection writes/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
  });

  it("rejects direct update and delete inside a batch for every collection", () => {
    const attempts: Array<(env: TestDb) => void> = [
      ({ orders }) => {
        orders.update("o1", { status: "paid" });
      },
      ({ orders }) => {
        orders.delete("o2");
      },
      ({ stock }) => {
        stock.update("s1", { quantity: 0 });
      },
      ({ stock }) => {
        stock.delete("s1");
      },
    ];

    for (const attempt of attempts) {
      const env = setup();
      const beforeOrders = env.orders.where({}).exec();
      const beforeStock = env.stock.where({}).exec();

      assert.throws(
        () =>
          env.db.batch(() => {
            attempt(env);
          }),
        /Direct collection writes/,
      );

      assert.deepEqual(env.orders.where({}).exec(), beforeOrders);
      assert.deepEqual(env.stock.where({}).exec(), beforeStock);
      assert.equal(env.db.version, 3);
    }
  });

  it("passes only a collection facade to the callback", () => {
    const { db, orders } = setup();
    let seen: unknown;

    db.batch((tx) => {
      seen = tx;
      assert.deepEqual(Reflect.ownKeys(tx), ["collection"]);
      assert.equal(Object.getPrototypeOf(tx), Object.prototype);
      assert.equal((tx as Any).commit, undefined);
      assert.equal((tx as Any).abort, undefined);
      tx.collection<Order>("orders").insert({ id: "o3", status: "open" });
    });

    assert.equal((seen as Any).commit, undefined);
    assert.equal((seen as Any).abort, undefined);
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2", "o3"]);
    assert.equal(db.version, 4);

    const before = orders.where({}).exec();
    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o4", status: "open" });
          (tx as Any).commit();
        }),
      TypeError,
    );
    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 4);

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o5", status: "open" });
          (tx as Any).abort();
        }),
      TypeError,
    );
    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 4);
  });

  it("neutralises a rejecting async callback", async () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      assert.throws(
        () =>
          db.batch(async (tx) => {
            tx.collection<Order>("orders").insert({ id: "late", status: "open" });
            await Promise.resolve();
            throw new Error("late rejection");
          }),
        /thenable/,
      );
      await tick();
      assert.deepEqual(unhandled, []);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
  });

  it("neutralises a native promise with an overridden catch", async () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    const promise = Promise.reject(new Error("hostile rejection"));
    Object.defineProperty(promise, "catch", {
      value: () => {
        throw new Error("own catch must not be used");
      },
    });
    process.on("unhandledRejection", onUnhandled);

    try {
      assert.throws(() => db.batch(() => promise), /thenable/);
      await tick();
      assert.deepEqual(unhandled, []);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
  });

  it("rejects a thenable returned by the callback and aborts staged writes", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();

    assert.throws(
      () =>
        db.batch(async (tx) => {
          tx.collection<Order>("orders").insert({ id: "async", status: "open" });
        }),
      /thenable/,
    );

    assert.throws(
      () => db.batch(() => ({ then: () => undefined })),
      /thenable/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, 3);
  });
});

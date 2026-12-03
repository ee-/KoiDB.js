import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { createDb } from "../../src/index.js";
import type { Collection, Database, Key } from "../../src/index.js";

type Any = any;

interface Order {
  readonly id: string | number;
  status?: string;
  amount?: number | null;
  note?: string | null;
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
  orders.insert({ id: "o1", status: "open", amount: 2 });
  orders.insert({ id: "o2", status: "open", amount: 1 });
  orders.insert({ id: "o3", status: "paid", amount: 0 });
  stock.insert({ id: "s1", quantity: 10 });
  stock.insert({ id: "s2", quantity: 5 });
  return { db, orders, stock };
}

function emptySetup(): TestDb {
  const db = createDb();
  return {
    db,
    orders: db.createCollection<Order>("orders"),
    stock: db.createCollection<Stock>("stock"),
  };
}

function ids(rows: ReadonlyArray<{ readonly id: Key }>): Key[] {
  return rows.map((row) => row.id);
}

describe("subscriptions: initial snapshot", () => {
  it("delivers the current ordered result synchronously on subscribe", () => {
    const { orders } = setup();
    const seen: Key[][] = [];
    let returned = false;
    let sawAfterReturn = false;

    const unsubscribe = orders
      .where({ status: "open" })
      .orderBy("amount", "asc")
      .subscribe((rows) => {
        if (returned) sawAfterReturn = true;
        seen.push(ids(rows));
      });
    returned = true;

    assert.deepEqual(seen, [["o2", "o1"]]);
    assert.equal(sawAfterReturn, false);

    const empty: Key[][] = [];
    orders.where({ status: "missing" }).subscribe((rows) => empty.push(ids(rows)));
    assert.deepEqual(empty, [[]]);
    unsubscribe();
  });

  it("delivers fresh copies on subscribe and later notifications", () => {
    const { orders } = setup();
    const deliveries: Array<{ readonly keys: Key[]; rows: Order[] }> = [];

    const unsubscribe = orders.where({}).subscribe((rows) => {
      deliveries.push({ keys: ids(rows), rows });
      rows[0]!.status = "mutated";
      rows.pop();
    });

    assert.equal(deliveries.length, 1);
    assert.deepEqual(deliveries[0]!.keys, ["o1", "o2", "o3"]);
    assert.equal(orders.get("o1")?.status, "open");
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2", "o3"]);

    orders.insert({ id: "o4", status: "open" });
    assert.equal(deliveries.length, 2);
    assert.notEqual(deliveries[0]!.rows, deliveries[1]!.rows);
    assert.notEqual(deliveries[0]!.rows[0], deliveries[1]!.rows[0]);
    assert.deepEqual(deliveries[1]!.keys, ["o1", "o2", "o3", "o4"]);
    assert.equal(orders.get("o1")?.status, "open");

    const first: Order[][] = [];
    const second: Order[][] = [];
    orders.where({}).subscribe((rows) => first.push(rows));
    orders.where({}).subscribe((rows) => second.push(rows));
    assert.notEqual(first[0], second[0]);
    assert.notEqual(first[0]![0], second[0]![0]);

    unsubscribe();
  });
});

describe("subscriptions: notification rules", () => {
  it("notifies once per data-changing commit and only when the ordered result changed", () => {
    const { db, orders, stock } = setup();
    const seen: Key[][] = [];
    const unsubscribe = orders
      .where({ status: "open" })
      .orderBy("amount", "asc")
      .subscribe((rows) => seen.push(ids(rows)));

    assert.equal(seen.length, 1);

    orders.insert({ id: "o4", status: "open", amount: 0 });
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[1], ["o4", "o2", "o1"]);

    orders.update("o4", { status: "open" });
    orders.update("missing", { status: "open" });
    orders.update("o3", { amount: 99 });
    assert.equal(seen.length, 2);

    stock.insert({ id: "s3", quantity: 1 });
    assert.equal(seen.length, 2);

    orders.update("o3", { status: "open" });
    assert.equal(seen.length, 3);

    orders.update("o3", { status: "paid" });
    assert.equal(seen.length, 4);

    const version = db.version;
    db.batch((tx) => {
      tx.collection<Order>("orders").update("o1", { amount: 9 });
      tx.collection<Order>("orders").update("o1", { amount: 2 });
    });
    assert.equal(db.version, version);
    assert.equal(seen.length, 4);

    db.batch((tx) => {
      tx.collection<Order>("orders").insert({ id: "o5", status: "open", amount: 3 });
      tx.collection<Order>("orders").insert({ id: "o6", status: "open", amount: 4 });
      tx.collection<Stock>("stock").update("s1", { quantity: 0 });
    });
    assert.equal(seen.length, 5);
    assert.deepEqual(seen[4], ["o4", "o2", "o1", "o5", "o6"]);

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o7", status: "open" });
          throw new Error("abort");
        }),
      /abort/,
    );
    assert.equal(seen.length, 5);

    unsubscribe();
  });

  it("does not notify for a missing final write or an identical last-position reinsert", () => {
    const { db, orders } = setup();
    const seen: Key[][] = [];
    const unsubscribe = orders.where({}).subscribe((rows) => seen.push(ids(rows)));
    const version = db.version;

    orders.update("missing", { status: "open" });
    orders.delete("missing");
    assert.equal(seen.length, 1);
    assert.equal(db.version, version);

    db.batch((tx) => {
      tx.collection<Order>("orders").delete("o3");
      tx.collection<Order>("orders").insert({ id: "o3", status: "paid", amount: 0 });
    });
    assert.equal(db.version, version);
    assert.equal(seen.length, 1);
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2", "o3"]);

    unsubscribe();
  });

  it("notifies when a limit's visible rows or order change", () => {
    const { orders } = setup();
    const seen: Key[][] = [];
    const unsubscribe = orders
      .where({ status: "open" })
      .orderBy("amount", "asc")
      .limit(2)
      .subscribe((rows) => seen.push(ids(rows)));

    assert.deepEqual(seen, [["o2", "o1"]]);

    orders.insert({ id: "o4", status: "open", amount: 99 });
    assert.equal(seen.length, 1);

    orders.insert({ id: "o5", status: "open", amount: 0 });
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[1], ["o5", "o2"]);

    orders.update("o4", { amount: 0 });
    assert.equal(seen.length, 3);
    assert.deepEqual(seen[2], ["o4", "o5"]);

    orders.delete("o4");
    assert.equal(seen.length, 4);
    assert.deepEqual(seen[3], ["o5", "o2"]);

    orders.update("o1", { amount: 1 });
    assert.equal(seen.length, 5);
    assert.deepEqual(seen[4], ["o5", "o1"]);

    orders.update("o2", { amount: 50 });
    assert.equal(seen.length, 5);

    unsubscribe();
  });

  it("notifies each changed query once for a cross-collection batch and none for aborts", () => {
    const { db, orders, stock } = setup();
    const orderSeen: Key[][] = [];
    const stockSeen: Key[][] = [];
    const uo = orders.where({}).subscribe((rows) => orderSeen.push(ids(rows)));
    const us = stock.where({}).subscribe((rows) => stockSeen.push(ids(rows)));

    db.batch((tx) => {
      tx.collection<Order>("orders").insert({ id: "o4", status: "open" });
      tx.collection<Stock>("stock").update("s1", { quantity: 9 });
    });
    assert.equal(orderSeen.length, 2);
    assert.equal(stockSeen.length, 2);

    db.batch((tx) => {
      tx.collection<Order>("orders").update("o2", { status: "paid" });
    });
    assert.equal(orderSeen.length, 3);
    assert.equal(stockSeen.length, 2);

    const orderVersion = db.version;
    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "aborted", status: "open" });
          tx.collection<Stock>("stock").insert({ id: "aborted", quantity: 0 });
          throw new Error("abort cross-collection");
        }),
      /abort cross-collection/,
    );
    assert.equal(db.version, orderVersion);
    assert.equal(orderSeen.length, 3);
    assert.equal(stockSeen.length, 2);

    uo();
    us();
  });
});

describe("subscriptions: listeners and unsubscribe", () => {
  it("delivers to multiple listeners and unsubscribe is idempotent", () => {
    const { orders } = setup();
    const first: Key[][] = [];
    const second: Key[][] = [];
    const u1 = orders.where({}).subscribe((rows) => first.push(ids(rows)));
    const u2 = orders.where({}).subscribe((rows) => second.push(ids(rows)));

    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    orders.insert({ id: "o4", status: "open" });
    assert.equal(first.length, 2);
    assert.equal(second.length, 2);

    u1();
    u1();
    orders.insert({ id: "o5", status: "open" });
    assert.equal(first.length, 2);
    assert.equal(second.length, 3);

    u2();
    u2();
    orders.insert({ id: "o6", status: "open" });
    assert.equal(first.length, 2);
    assert.equal(second.length, 3);
  });

  it("isolates listener errors with onError and keeps other subscriptions running", () => {
    const { orders } = setup();
    const errors: unknown[] = [];
    const good: Key[][] = [];
    const failing = orders.where({}).subscribe(
      () => {
        throw new Error("listener failed");
      },
      (error) => errors.push(error),
    );
    const healthy = orders.where({}).subscribe((rows) => good.push(ids(rows)));

    assert.equal(errors.length, 1);
    assert.ok(errors[0] instanceof Error);
    assert.equal((errors[0] as Error).message, "listener failed");

    orders.insert({ id: "o4", status: "open" });
    assert.equal(errors.length, 2);
    assert.equal(good.length, 2);

    failing();
    healthy();
  });

  it("swallows listener and onError failures without damaging delivery", () => {
    const { orders } = setup();
    const good: Key[][] = [];
    let swallowedCalls = 0;

    const swallowed = orders.where({}).subscribe(() => {
      swallowedCalls += 1;
      throw new Error("swallowed");
    });
    orders.where({}).subscribe(
      () => {
        throw new Error("listener failed");
      },
      () => {
        throw new Error("onError failed");
      },
    );
    const healthy = orders.where({}).subscribe((rows) => good.push(ids(rows)));

    assert.equal(swallowedCalls, 1);
    assert.equal(good.length, 1);

    assert.doesNotThrow(() => orders.insert({ id: "o4", status: "open" }));
    assert.equal(swallowedCalls, 2);
    assert.equal(good.length, 2);

    swallowed();
    healthy();
  });

  it("isolates async listener rejections with and without onError", async () => {
    const { orders } = setup();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      const errors: unknown[] = [];
      let failingCalls = 0;
      const failing = orders.where({}).subscribe(
        async () => {
          failingCalls += 1;
          await Promise.resolve();
          throw new Error("async listener failed");
        },
        (error) => errors.push(error),
      );

      let quietCalls = 0;
      const quiet = orders.where({}).subscribe(async () => {
        quietCalls += 1;
        await Promise.resolve();
        throw new Error("async listener swallowed");
      });

      const good: Key[][] = [];
      const healthy = orders.where({}).subscribe((rows) => good.push(ids(rows)));

      await tick();
      assert.equal(failingCalls, 1);
      assert.equal(quietCalls, 1);
      assert.equal(good.length, 1);
      assert.equal(errors.length, 1);
      assert.equal((errors[0] as Error).message, "async listener failed");
      assert.deepEqual(unhandled, []);

      orders.insert({ id: "o4", status: "open" });
      await tick();
      assert.equal(failingCalls, 2);
      assert.equal(quietCalls, 2);
      assert.equal(good.length, 2);
      assert.equal(errors.length, 2);
      assert.deepEqual(unhandled, []);

      failing();
      quiet();
      healthy();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("neutralises async onError rejections", async () => {
    const { orders } = setup();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
      const failing = orders.where({}).subscribe(
        () => {
          throw new Error("sync listener failed");
        },
        async () => {
          await Promise.resolve();
          throw new Error("async onError failed");
        },
      );
      const good: Key[][] = [];
      const healthy = orders.where({}).subscribe((rows) => good.push(ids(rows)));

      await tick();
      assert.equal(good.length, 1);
      assert.deepEqual(unhandled, []);

      orders.insert({ id: "o4", status: "open" });
      await tick();
      assert.equal(good.length, 2);
      assert.deepEqual(unhandled, []);

      failing();
      healthy();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("rejects invalid listener and onError values before registering", () => {
    const { orders } = setup();
    const query = orders.where({});

    assert.throws(() => query.subscribe(null as Any), /listener must be a function/);
    assert.throws(
      () => query.subscribe(() => undefined, "nope" as Any),
      /onError must be a function/,
    );

    orders.insert({ id: "o4", status: "open" });
    assert.deepEqual(ids(orders.where({}).exec()), ["o1", "o2", "o3", "o4"]);
  });

  it("suppresses queued notifications after unsubscribe during delivery", () => {
    const { orders } = emptySetup();
    const aSeen: Key[][] = [];
    const bSeen: Key[][] = [];
    let unsubscribeB: (() => void) | undefined;
    let wrote = false;

    const unsubscribeA = orders.where({}).subscribe((rows) => {
      aSeen.push(ids(rows));
      if (!wrote && rows.length === 1) {
        wrote = true;
        orders.insert({ id: "second", status: "open" });
        unsubscribeB?.();
      }
    });
    unsubscribeB = orders.where({}).subscribe((rows) => bSeen.push(ids(rows)));

    orders.insert({ id: "first", status: "open" });

    assert.deepEqual(aSeen, [[], ["first"], ["first", "second"]]);
    assert.deepEqual(bSeen, [[]]);

    unsubscribeA();
    unsubscribeB?.();
  });
});

describe("subscriptions: ordering and reentrancy", () => {
  it("queues direct writes made during a notification after the current notification", () => {
    const { db, orders } = emptySetup();
    const events: string[] = [];
    const observed: unknown[] = [];
    let wrote = false;

    const a = orders.where({}).subscribe((rows) => {
      events.push(`a:${ids(rows).join(",")}`);
      if (!wrote && rows.length === 1) {
        wrote = true;
        orders.insert({ id: "second", status: "open" });
      }
    });
    const b = orders.where({}).subscribe((rows) => {
      observed.push([ids(rows), ids(orders.where({}).exec()), db.version]);
      events.push(`b:${ids(rows).join(",")}`);
    });

    orders.insert({ id: "first", status: "open" });

    assert.deepEqual(events, [
      "a:",
      "b:",
      "a:first",
      "b:first",
      "a:first,second",
      "b:first,second",
    ]);

    assert.deepEqual(observed, [[[], [], 0], [["first"], ["first"], 1], [["first", "second"], ["first", "second"], 2]]);

    a();
    b();
  });

  it("queues batch writes made during a notification after the current notification", () => {
    const { db, orders, stock } = emptySetup();
    const orderSeen: Key[][] = [];
    const stockSeen: Key[][] = [];
    let wrote = false;

    const uo = orders.where({}).subscribe((rows) => {
      orderSeen.push(ids(rows));
      if (!wrote && rows.length === 1) {
        wrote = true;
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "reentrant", status: "open" });
          tx.collection<Stock>("stock").insert({ id: "stock-reentrant", quantity: 1 });
        });
      }
    });
    const us = stock.where({}).subscribe((rows) => stockSeen.push(ids(rows)));

    orders.insert({ id: "trigger", status: "open" });

    assert.deepEqual(orderSeen, [[], ["trigger"], ["trigger", "reentrant"]]);
    assert.deepEqual(stockSeen, [[], ["stock-reentrant"]]);

    uo();
    us();
  });

  it("supports independent subscriptions on reused and derived queries", () => {
    const { orders } = setup();
    const base = orders.where({ status: "open" });
    const top = base.orderBy("amount", "asc").limit(1);
    const baseSeen: Key[][] = [];
    const topSeen: Key[][] = [];
    const ub = base.subscribe((rows) => baseSeen.push(ids(rows)));
    const ut = top.subscribe((rows) => topSeen.push(ids(rows)));

    assert.deepEqual(baseSeen, [["o1", "o2"]]);
    assert.deepEqual(topSeen, [["o2"]]);

    orders.insert({ id: "o4", status: "open", amount: 0 });
    assert.deepEqual(baseSeen.at(-1), ["o1", "o2", "o4"]);
    assert.deepEqual(topSeen.at(-1), ["o4"]);

    orders.update("o4", { status: "paid" });
    assert.deepEqual(baseSeen.at(-1), ["o1", "o2"]);
    assert.deepEqual(topSeen.at(-1), ["o2"]);

    ub();
    ut();
  });

  it("rejects subscribing a collection-bound query inside a batch and poisons it", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const version = db.version;

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o4", status: "open" });
          try {
            orders.where({}).subscribe(() => undefined);
          } catch {
            // Swallowing the guard must not allow the batch to commit.
          }
        }),
      /Subscriptions are not allowed inside db.batch/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, version);
  });

  it("poisons the batch when a transaction-query subscribe error is caught", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const version = db.version;

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders").insert({ id: "o4", status: "open" });
          try {
            tx.collection<Order>("orders").where({}).subscribe(() => undefined);
          } catch {
            // Swallowing the rejection must not allow the batch to commit.
          }
        }),
      /Cannot subscribe to a query created inside db.batch/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, version);
  });

  it("rejects subscriptions on queries created inside a batch", () => {
    const { db, orders } = setup();
    const before = orders.where({}).exec();
    const version = db.version;

    assert.throws(
      () =>
        db.batch((tx) => {
          tx.collection<Order>("orders")
            .where({ status: "open" })
            .subscribe(() => undefined);
        }),
      /Cannot subscribe to a query created inside db.batch/,
    );

    assert.deepEqual(orders.where({}).exec(), before);
    assert.equal(db.version, version);
  });
});

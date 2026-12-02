import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../../src/index.js";

// Black-box: only the public module. Invalid inputs are cast because the
// public types forbid them; the runtime contract is what is under test.
type Any = any;

interface Order {
  readonly id: string | number;
  status?: string;
  amount?: number;
  note?: string | null;
  paid?: boolean;
}

function newOrders() {
  return createDb().createCollection<Order>("orders");
}

function assertPlainThrow(fn: () => unknown): void {
  assert.throws(fn, (err: unknown) => err instanceof Error);
}

describe("update and delete: hit flags", () => {
  it("update returns true for an existing record and false for a missing one", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    assert.equal(c.update("a", { status: "paid" }), true);
    assert.equal(c.update("missing", { status: "paid" }), false);
  });

  it("missing update never inserts", () => {
    const c = newOrders();
    c.update("ghost", { status: "paid", amount: 1 });
    assert.equal(c.get("ghost"), undefined);
  });

  it("empty patch returns true on hit and false on miss", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    assert.equal(c.update("a", {}), true);
    assert.equal(c.update("b", {}), false);
    assert.equal(c.get("b"), undefined);
    assert.deepEqual(c.get("a"), { id: "a", status: "open" });
  });

  it("delete returns true for existing and false for missing", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    assert.equal(c.delete("a"), true);
    assert.equal(c.delete("a"), false);
    assert.equal(c.delete("never"), false);
  });

  it("delete makes get return undefined", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.delete("a");
    assert.equal(c.get("a"), undefined);
  });
});

describe("update merge semantics", () => {
  it("merges changed fields and preserves untouched fields and the key", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", amount: 10, note: null, paid: false });
    assert.equal(c.update("a", { status: "paid" }), true);
    assert.deepEqual(c.get("a"), {
      id: "a",
      status: "paid",
      amount: 10,
      note: null,
      paid: false,
    });
  });

  it("can add an optional field that was absent on insert", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    assert.equal(c.update("a", { amount: 7 }), true);
    assert.deepEqual(c.get("a"), { id: "a", status: "open", amount: 7 });
  });

  it("can set a field to null and back to a string", () => {
    const c = newOrders();
    c.insert({ id: "a", note: "x" });
    c.update("a", { note: null });
    assert.equal(c.get("a")?.note, null);
    c.update("a", { note: "y" });
    assert.equal(c.get("a")?.note, "y");
  });

  it("patch input mutation after the call does not affect stored state", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    const patch: Order = { id: "a" } as Any;
    delete (patch as Any).id;
    patch.status = "paid";
    c.update("a", patch);
    patch.status = "refunded";
    assert.equal(c.get("a")?.status, "paid");
  });

  it("previously returned get results are unaffected by later updates", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    const before = c.get("a")!;
    c.update("a", { status: "paid" });
    assert.equal(before.status, "open");
    assert.equal(c.get("a")?.status, "paid");
  });
});

describe("update patch validation runs before lookup", () => {
  const badPatches: Array<[string, () => unknown]> = [
    ["own id equal to stored key", () => ({ id: "a", status: "x" })],
    ["own id different from key", () => ({ id: "zzz" })],
    ["undefined value", () => ({ status: undefined })],
    ["nested object", () => ({ note: { text: "x" } })],
    ["array value", () => ({ note: ["x"] })],
    ["function value", () => ({ status: () => "x" })],
    ["symbol value", () => ({ status: Symbol("s") })],
    ["NaN value", () => ({ amount: Number.NaN })],
    ["Infinity value", () => ({ amount: Number.POSITIVE_INFINITY })],
    ["-Infinity value", () => ({ amount: Number.NEGATIVE_INFINITY })],
    ["accessor property", () => ({ get status() { return "x"; } })],
    ["non-enumerable property", () => Object.defineProperty({}, "status", { value: "x", enumerable: false })],
    ["symbol key", () => ({ [Symbol("k")]: "x" })],
    ["class instance", () => new (class P { status = "x"; })()],
    ["null patch", () => null],
    ["array patch", () => []],
  ];

  for (const [label, make] of badPatches) {
    it(`throws on ${label} with a missing key and leaves store unchanged`, () => {
      const c = newOrders();
      c.insert({ id: "a", status: "open" });
      assertPlainThrow(() => c.update("missing" as never, make() as Any));
      assert.equal(c.get("missing" as never), undefined);
      assert.deepEqual(c.get("a"), { id: "a", status: "open" });
    });

    it(`throws on ${label} with an existing key and leaves record unchanged`, () => {
      const c = newOrders();
      c.insert({ id: "a", status: "open", amount: 1 });
      assertPlainThrow(() => c.update("a", make() as Any));
      assert.deepEqual(c.get("a"), { id: "a", status: "open", amount: 1 });
    });
  }

  it("a rejected patch with several valid fields applies none of them", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", amount: 1 });
    assertPlainThrow(() =>
      c.update("a", { status: "paid", amount: Number.NaN } as Any),
    );
    assert.deepEqual(c.get("a"), { id: "a", status: "open", amount: 1 });
  });
});

describe("update and delete key validation", () => {
  const badKeys: Array<[string, unknown]> = [
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["float", 1.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 1],
    ["bigint", 1n],
    ["object", {}],
  ];

  for (const [label, key] of badKeys) {
    it(`update throws on invalid key: ${label}`, () => {
      const c = newOrders();
      c.insert({ id: "a", status: "open" });
      assertPlainThrow(() => c.update(key as Any, { status: "paid" }));
      assert.deepEqual(c.get("a"), { id: "a", status: "open" });
    });

    it(`delete throws on invalid key: ${label}`, () => {
      const c = newOrders();
      c.insert({ id: "a", status: "open" });
      assertPlainThrow(() => c.delete(key as Any));
      assert.deepEqual(c.get("a"), { id: "a", status: "open" });
    });
  }
});

describe("delete semantics", () => {
  it("deletes only the target record", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.insert({ id: "b", status: "paid" });
    c.insert({ id: "c", status: "void" });
    assert.equal(c.delete("b"), true);
    assert.equal(c.get("a")?.status, "open");
    assert.equal(c.get("b"), undefined);
    assert.equal(c.get("c")?.status, "void");
  });

  it("delete then re-insert the same key makes it visible again", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.delete("a");
    c.insert({ id: "a", status: "paid" });
    assert.deepEqual(c.get("a"), { id: "a", status: "paid" });
  });

  it("update after delete does not resurrect the record", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.delete("a");
    assert.equal(c.update("a", { status: "paid" }), false);
    assert.equal(c.get("a"), undefined);
  });

  it("returned get results are unaffected by later deletes", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    const held = c.get("a")!;
    c.delete("a");
    assert.deepEqual(held, { id: "a", status: "open" });
  });
});

describe("string and numeric keys stay distinct on update and delete", () => {
  it("update on '1' does not touch the number 1 record", () => {
    const c = createDb().createCollection<Order>("mixed");
    c.insert({ id: 1, status: "num" } as Any);
    c.insert({ id: "1", status: "str" });
    assert.equal(c.update("1", { status: "changed" }), true);
    assert.equal(c.get(1 as Any)?.status, "num");
    assert.equal(c.get("1")?.status, "changed");
  });

  it("delete on '1' does not remove the number 1 record", () => {
    const c = createDb().createCollection<Order>("mixed");
    c.insert({ id: 1, status: "num" } as Any);
    c.insert({ id: "1", status: "str" });
    assert.equal(c.delete("1"), true);
    assert.equal(c.get(1 as Any)?.status, "num");
    assert.equal(c.get("1"), undefined);
  });

  it("delete on number 1 does not remove the string '1' record", () => {
    const c = createDb().createCollection<Order>("mixed");
    c.insert({ id: 1, status: "num" } as Any);
    c.insert({ id: "1", status: "str" });
    assert.equal(c.delete(1 as Any), true);
    assert.equal(c.get("1")?.status, "str");
  });
});

describe("isolation across collections and databases", () => {
  it("update and delete in one collection leave a same-key record in another untouched", () => {
    const db = createDb();
    const a = db.createCollection<Order>("a");
    const b = db.createCollection<Order>("b");
    a.insert({ id: "x", status: "a" });
    b.insert({ id: "x", status: "b" });
    a.update("x", { status: "a2" });
    assert.equal(b.get("x")?.status, "b");
    a.delete("x");
    assert.equal(b.get("x")?.status, "b");
  });

  it("update and delete in one database do not affect a same-named collection in another", () => {
    const d1 = createDb().createCollection<Order>("orders");
    const d2 = createDb().createCollection<Order>("orders");
    d1.insert({ id: "x", status: "one" });
    d2.insert({ id: "x", status: "two" });
    d1.update("x", { status: "one2" });
    assert.equal(d2.get("x")?.status, "two");
    d1.delete("x");
    assert.equal(d2.get("x")?.status, "two");
  });
});

describe("insertion order is not publicly observable yet", () => {
  // Ordering of records is specified for ticket #7 (ordered queries). This
  // suite deliberately makes no assertion about internal ordering after
  // update or re-insert; only identity-by-key behavior is pinned here.
  it("re-inserting a deleted key yields exactly one visible record", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.delete("a");
    c.insert({ id: "a", status: "paid" });
    assert.deepEqual(c.get("a"), { id: "a", status: "paid" });
    assert.equal(c.delete("a"), true);
    assert.equal(c.delete("a"), false);
  });
});

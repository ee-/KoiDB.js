import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../../src/index.js";

// Black-box: public module only. Invalid inputs are cast to `Any` because the
// public types forbid them; the runtime contract is what is under test.
type Any = any;

type Order = {
  readonly id: string | number;
  status?: string;
  amount?: number | null;
  flag?: boolean | null;
  name?: string | null;
  tag?: string;
};

function newOrders() {
  return createDb().createCollection<Order>("orders");
}

function ids(rows: readonly { readonly id: string | number }[]): Array<string | number> {
  return rows.map((r) => r.id);
}

function assertPlainThrow(fn: () => unknown): void {
  assert.throws(fn, (err: unknown) => err instanceof Error);
}

describe("where: equality AND", () => {
  it("ANDs multiple fields in a single where", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", tag: "x" });
    c.insert({ id: "b", status: "open", tag: "y" });
    c.insert({ id: "c", status: "paid", tag: "x" });
    assert.deepEqual(ids(c.where({ status: "open", tag: "x" }).exec()), ["a"]);
  });

  it("ANDs repeated where calls on the same field", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.insert({ id: "b", status: "paid" });
    assert.deepEqual(c.where({ status: "open" }).where({ status: "open" }).exec().map((r) => r.id), ["a"]);
    assert.deepEqual(c.where({ status: "open" }).where({ status: "paid" }).exec(), []);
  });

  it("ANDs repeated where calls on different fields", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", tag: "x" });
    c.insert({ id: "b", status: "open", tag: "y" });
    c.insert({ id: "c", status: "paid", tag: "x" });
    assert.deepEqual(ids(c.where({ status: "open" }).where({ tag: "x" }).exec()), ["a"]);
  });

  it("filters by id as an ordinary condition", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.insert({ id: "b", status: "open" });
    assert.deepEqual(ids(c.where({ id: "b" }).exec()), ["b"]);
    assert.deepEqual(c.where({ id: "missing" }).exec(), []);
  });

  it("does not coerce the string '1' and number 1 when matching id", () => {
    const c = newOrders();
    c.insert({ id: "1", status: "s" });
    c.insert({ id: 1, status: "n" } as Any);
    assert.deepEqual(c.where({ id: "1" }).exec().map((r) => r.status), ["s"]);
    assert.deepEqual(c.where({ id: 1 as Any }).exec().map((r) => r.status), ["n"]);
  });

  it("empty where matches every record", () => {
    const c = newOrders();
    c.insert({ id: "a" });
    c.insert({ id: "b" });
    assert.deepEqual(ids(c.where({}).exec()), ["a", "b"]);
  });

  it("a condition on an unknown field matches nothing", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    assert.deepEqual(c.where({ nope: "x" } as Any).exec(), []);
  });

  it("strict equality: a missing field does not match null or undefined-like values", () => {
    const c = newOrders();
    c.insert({ id: "missing" });
    c.insert({ id: "nul", name: null });
    assert.deepEqual(ids(c.where({ name: null }).exec()), ["nul"]);
  });

  it("strict equality: boolean false does not match missing or 0", () => {
    const c = newOrders();
    c.insert({ id: "f", flag: false });
    c.insert({ id: "z", amount: 0 });
    c.insert({ id: "m" });
    assert.deepEqual(ids(c.where({ flag: false }).exec()), ["f"]);
    assert.deepEqual(ids(c.where({ amount: 0 }).exec()), ["z"]);
  });
});

describe("query immutability and reuse", () => {
  it("orderBy and limit return derived queries and leave the base unchanged", () => {
    const c = newOrders();
    c.insert({ id: "a", amount: 2 });
    c.insert({ id: "b", amount: 1 });
    c.insert({ id: "c", amount: 3 });
    const base = c.where({});
    const sorted = base.orderBy("amount", "asc");
    const limited = sorted.limit(1);
    assert.deepEqual(ids(base.exec()), ["a", "b", "c"]);
    assert.deepEqual(ids(sorted.exec()), ["b", "a", "c"]);
    assert.deepEqual(ids(limited.exec()), ["b"]);
  });

  it("a parent query is reusable after derivation", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.insert({ id: "b", status: "open" });
    const parent = c.where({ status: "open" });
    const first = parent.orderBy("id", "desc").limit(1).exec();
    const second = parent.exec();
    assert.deepEqual(ids(first), ["b"]);
    assert.deepEqual(ids(second), ["a", "b"]);
  });

  it("exec reads the latest writes each time", () => {
    const c = newOrders();
    const q = c.where({ status: "open" });
    assert.deepEqual(q.exec(), []);
    c.insert({ id: "a", status: "open" });
    assert.deepEqual(ids(q.exec()), ["a"]);
    c.update("a", { status: "paid" });
    assert.deepEqual(q.exec(), []);
    c.delete("a");
    assert.deepEqual(q.exec(), []);
  });
});

describe("orderBy: direction and value ordering", () => {
  it("sorts a single numeric field ascending and descending", () => {
    const c = newOrders();
    c.insert({ id: "a", amount: 2 });
    c.insert({ id: "b", amount: 1 });
    c.insert({ id: "c", amount: 3 });
    assert.deepEqual(ids(c.where({}).orderBy("amount", "asc").exec()), ["b", "a", "c"]);
    assert.deepEqual(ids(c.where({}).orderBy("amount", "desc").exec()), ["c", "a", "b"]);
  });

  it("orders missing before null in ascending and reverses in descending", () => {
    const c = newOrders();
    c.insert({ id: "m" });
    c.insert({ id: "n", name: null });
    c.insert({ id: "s", name: "a" });
    assert.deepEqual(ids(c.where({}).orderBy("name", "asc").exec()), ["m", "n", "s"]);
    assert.deepEqual(ids(c.where({}).orderBy("name", "desc").exec()), ["s", "n", "m"]);
  });

  it("orders mixed scalar types: missing, null, false, true, numbers, strings", () => {
    const probe = newOrders();
    probe.insert({ id: "1", name: null });
    probe.insert({ id: "2", name: "s" });
    probe.insert({ id: "3", name: true as Any });
    probe.insert({ id: "4", name: false as Any });
    probe.insert({ id: "5", name: 7 as Any });
    probe.insert({ id: "6" });
    assert.deepEqual(
      ids(probe.where({}).orderBy("name", "asc").exec()),
      ["6", "1", "4", "3", "5", "2"],
    );
    assert.deepEqual(
      ids(probe.where({}).orderBy("name", "desc").exec()),
      ["2", "5", "3", "4", "1", "6"],
    );
  });

  it("orders numbers numerically, not lexically", () => {
    const c = newOrders();
    c.insert({ id: "a", amount: 10 });
    c.insert({ id: "b", amount: 9 });
    c.insert({ id: "c", amount: -1 });
    assert.deepEqual(ids(c.where({}).orderBy("amount", "asc").exec()), ["c", "b", "a"]);
  });

  it("orders strings by UTF-16 code units", () => {
    const c = newOrders();
    c.insert({ id: "1", name: "b" });
    c.insert({ id: "2", name: "B" });
    c.insert({ id: "3", name: "a" });
    c.insert({ id: "4", name: "\uD83D\uDE00" }); // surrogate pair, code units start 0xD83D
    c.insert({ id: "5", name: "\uFF01" }); // fullwidth exclamation, code unit 0xFF01
    assert.deepEqual(
      ids(c.where({}).orderBy("name", "asc").exec()),
      ["2", "3", "1", "4", "5"],
    );
  });
});

describe("ties and implicit order", () => {
  it("breaks ties by key ascending regardless of direction", () => {
    const c = newOrders();
    c.insert({ id: "b", amount: 1 });
    c.insert({ id: "a", amount: 1 });
    c.insert({ id: "c", amount: 1 });
    assert.deepEqual(ids(c.where({}).orderBy("amount", "asc").exec()), ["a", "b", "c"]);
    assert.deepEqual(ids(c.where({}).orderBy("amount", "desc").exec()), ["a", "b", "c"]);
  });

  it("orders numeric keys before string keys on ties", () => {
    const c = newOrders();
    c.insert({ id: "b", amount: 1 });
    c.insert({ id: 2, amount: 1 } as Any);
    c.insert({ id: "a", amount: 1 });
    c.insert({ id: 1, amount: 1 } as Any);
    assert.deepEqual(ids(c.where({}).orderBy("amount", "asc").exec()), [1, 2, "a", "b"]);
    assert.deepEqual(ids(c.where({}).orderBy("amount", "desc").exec()), [1, 2, "a", "b"]);
  });

  it("no explicit order returns insertion order", () => {
    const c = newOrders();
    c.insert({ id: "c" });
    c.insert({ id: "a" });
    c.insert({ id: "b" });
    assert.deepEqual(ids(c.where({}).exec()), ["c", "a", "b"]);
  });

  it("update keeps position", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    c.insert({ id: "b", status: "open" });
    c.insert({ id: "c", status: "open" });
    c.update("a", { status: "paid" });
    assert.deepEqual(ids(c.where({}).exec()), ["a", "b", "c"]);
  });

  it("delete then reinsert moves the record to the end", () => {
    const c = newOrders();
    c.insert({ id: "a" });
    c.insert({ id: "b" });
    c.insert({ id: "c" });
    c.delete("a");
    c.insert({ id: "a" });
    assert.deepEqual(ids(c.where({}).exec()), ["b", "c", "a"]);
  });
});

describe("limit", () => {
  function three() {
    const c = newOrders();
    c.insert({ id: "a", amount: 2 });
    c.insert({ id: "b", amount: 1 });
    c.insert({ id: "c", amount: 3 });
    return c;
  }

  it("limit 0 returns an empty array", () => {
    assert.deepEqual(three().where({}).limit(0).exec(), []);
  });

  it("limit 1 returns the first row after order", () => {
    assert.deepEqual(ids(three().where({}).orderBy("amount", "desc").limit(1).exec()), ["c"]);
  });

  it("limit greater than count returns all rows", () => {
    assert.deepEqual(ids(three().where({}).limit(100).exec()), ["a", "b", "c"]);
  });

  it("limit applies after filter and sort", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", amount: 3 });
    c.insert({ id: "b", status: "paid", amount: 1 });
    c.insert({ id: "c", status: "open", amount: 1 });
    c.insert({ id: "d", status: "open", amount: 2 });
    const rows = c.where({ status: "open" }).orderBy("amount", "asc").limit(2).exec();
    assert.deepEqual(ids(rows), ["c", "d"]);
  });

  it("the last limit call wins", () => {
    const q = three().where({});
    assert.deepEqual(q.limit(1).limit(2).exec().length, 2);
    assert.deepEqual(q.limit(2).limit(0).exec(), []);
  });

  it("rejects invalid limits", () => {
    const q = three().where({});
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      assertPlainThrow(() => q.limit(bad));
    }
    for (const bad of ["1", null, undefined, true, {}]) {
      assertPlainThrow(() => q.limit(bad as Any));
    }
  });
});

describe("invalid query inputs", () => {
  it("rejects non-plain, nested, undefined, accessor, and symbol conditions", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open" });
    const q = c.where({});
    assertPlainThrow(() => q.where(null as Any));
    assertPlainThrow(() => q.where([] as Any));
    assertPlainThrow(() => q.where({ status: { nested: true } } as Any));
    assertPlainThrow(() => q.where({ status: undefined } as Any));
    assertPlainThrow(() => q.where({ status: [] } as Any));
    assertPlainThrow(() => q.where({ status: () => 1 } as Any));
    assertPlainThrow(() => q.where({ status: Symbol("s") } as Any));
    assertPlainThrow(() => q.where({ status: Number.NaN } as Any));
    assertPlainThrow(() => q.where({ amount: Number.POSITIVE_INFINITY } as Any));
    assertPlainThrow(() => q.where({ get status() { return "open"; } } as Any));
    assertPlainThrow(() => q.where({ [Symbol("k")]: "open" } as Any));
    assertPlainThrow(() => q.where(Object.defineProperty({}, "status", { value: "open", enumerable: false }) as Any));
    assert.deepEqual(ids(c.where({ status: "open" }).exec()), ["a"]);
  });

  it("rejects invalid order direction at runtime", () => {
    const c = newOrders();
    assertPlainThrow(() => c.where({}).orderBy("id", "up" as Any));
  });
});

describe("result copies", () => {
  it("mutating one exec result does not affect the next exec", () => {
    const c = newOrders();
    c.insert({ id: "a", status: "open", amount: 1 });
    const q = c.where({});
    const first = q.exec();
    first[0]!.status = "paid";
    first[0]!.amount = 99;
    (first[0] as Any).extra = true;
    first.pop();
    const second = q.exec();
    assert.deepEqual(second, [{ id: "a", status: "open", amount: 1 }]);
    assert.notEqual(first, second);
  });

  it("two exec calls return distinct result arrays and records", () => {
    const c = newOrders();
    c.insert({ id: "a" });
    const x = c.where({}).exec();
    const y = c.where({}).exec();
    assert.notEqual(x, y);
    assert.notEqual(x[0], y[0]);
  });
});

describe("top-50 style query", () => {
  it("returns exact keys and order, and a removed row is replaced by the next", () => {
    const c = newOrders();
    // 60 open orders with amount = i % 7, plus paid orders that must be filtered out.
    for (let i = 1; i <= 60; i++) {
      const n = String(i).padStart(2, "0");
      c.insert({ id: `o${n}`, status: "open", amount: i % 7 });
      c.insert({ id: `p${n}`, status: "paid", amount: 0 });
    }
    const top = () => c.where({ status: "open" }).orderBy("amount", "asc").limit(50);
    assert.deepEqual(ids(top().exec()), [
      "o07", "o14", "o21", "o28", "o35", "o42", "o49", "o56",
      "o01", "o08", "o15", "o22", "o29", "o36", "o43", "o50", "o57",
      "o02", "o09", "o16", "o23", "o30", "o37", "o44", "o51", "o58",
      "o03", "o10", "o17", "o24", "o31", "o38", "o45", "o52", "o59",
      "o04", "o11", "o18", "o25", "o32", "o39", "o46", "o53", "o60",
      "o05", "o12", "o19", "o26", "o33", "o40",
    ]);

    assert.equal(c.update("o07", { status: "paid" }), true);
    assert.equal(c.delete("o14"), true);

    assert.deepEqual(ids(top().exec()), [
      "o21", "o28", "o35", "o42", "o49", "o56",
      "o01", "o08", "o15", "o22", "o29", "o36", "o43", "o50", "o57",
      "o02", "o09", "o16", "o23", "o30", "o37", "o44", "o51", "o58",
      "o03", "o10", "o17", "o24", "o31", "o38", "o45", "o52", "o59",
      "o04", "o11", "o18", "o25", "o32", "o39", "o46", "o53", "o60",
      "o05", "o12", "o19", "o26", "o33", "o40", "o47", "o54",
    ]);
  });
});

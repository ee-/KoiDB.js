import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Key, type Scalar } from "../../src/index.js";

type Row = { readonly id: Key; [field: string]: Scalar };
type Patch = Partial<Omit<Row, "id">>;

function newRows() {
  return createDb().createCollection<Row>("rows");
}

test("updates an existing record and returns a hit", () => {
  const rows = newRows();
  rows.insert({ id: "a", status: "open", amount: 1 });

  assert.equal(rows.update("a", { status: "paid" }), true);
  assert.deepEqual(rows.get("a"), { id: "a", status: "paid", amount: 1 });

  assert.equal(rows.update("a", {}), true);
  assert.deepEqual(rows.get("a"), { id: "a", status: "paid", amount: 1 });
});

test("returns false for a missing key and never inserts", () => {
  const rows = newRows();

  assert.equal(rows.update("missing", { status: "paid" }), false);
  assert.equal(rows.update("missing", {}), false);
  assert.equal(rows.get("missing"), undefined);
});

test("validates the key before the patch", () => {
  const rows = newRows();
  const original = { id: "a", status: "open" };
  rows.insert(original);
  const before = rows.get("a");

  assert.throws(
    () => rows.update("" as Key, { nested: { value: 1 } } as unknown as Patch),
    /Key must be/,
  );
  assert.throws(
    () => rows.update(1.5 as Key, { nested: { value: 1 } } as unknown as Patch),
    /Key must be/,
  );
  assert.throws(() => rows.delete("" as Key), /Key must be/);
  assert.throws(() => rows.delete(Number.NaN as Key), /Key must be/);
  assert.deepEqual(rows.get("a"), original);
  assert.deepEqual(before, original);
});

test("rejects any own id key in a patch", () => {
  const rows = newRows();
  rows.insert({ id: "a", status: "open", amount: 1 });
  const patches: unknown[] = [
    { id: "a" },
    { id: "other" },
    { id: 1 },
    { id: null },
  ];

  for (const patch of patches) {
    assert.throws(
      () => rows.update("a", patch as Patch),
      /must not include an "id"/,
    );
  }
  assert.deepEqual(rows.get("a"), { id: "a", status: "open", amount: 1 });
});

test("rejects invalid patches atomically, even for a missing key", () => {
  class PatchClass {
    status = "open";
  }
  const accessor: Record<string, unknown> = {};
  Object.defineProperty(accessor, "status", {
    enumerable: true,
    get: () => "open",
  });
  const setterOnly: Record<string, unknown> = {};
  Object.defineProperty(setterOnly, "status", {
    enumerable: true,
    set: () => {},
  });
  const nonEnumerable: Record<string, unknown> = {};
  Object.defineProperty(nonEnumerable, "status", {
    enumerable: false,
    value: "open",
  });
  const inherited = Object.create({ status: "open" }) as Record<string, unknown>;

  const invalidPatches: Array<[string, unknown]> = [
    ["null", null],
    ["undefined", undefined],
    ["array", ["status"]],
    ["class instance", new PatchClass()],
    ["date", new Date()],
    ["inherited prototype", inherited],
    ["nested object", { status: { value: "open" } }],
    ["nested array", { tags: ["a"] }],
    ["undefined value", { status: undefined }],
    ["function value", { status: () => 1 }],
    ["symbol value", { status: Symbol("value") }],
    ["bigint value", { status: 1n }],
    ["NaN value", { status: Number.NaN }],
    ["infinite value", { status: Number.POSITIVE_INFINITY }],
    ["accessor", accessor],
    ["setter-only", setterOnly],
    ["non-enumerable", nonEnumerable],
    ["symbol key", { [Symbol("extra")]: 1 }],
  ];

  const rows = newRows();
  const original = { id: "a", status: "open", amount: 1 };
  rows.insert(original);
  const before = rows.get("a");

  for (const [label, patch] of invalidPatches) {
    assert.throws(() => rows.update("a", patch as Patch), Error, label);
    assert.throws(() => rows.update("missing", patch as Patch), Error, label);
    assert.deepEqual(rows.get("a"), original);
    assert.deepEqual(before, original);
    assert.equal(rows.get("missing"), undefined);
  }
});

test("copies patch input and accepts null-prototype patches", () => {
  const rows = newRows();
  rows.insert({ id: "a", status: "open" });

  const patch = { status: "paid" };
  assert.equal(rows.update("a", patch), true);
  patch.status = "refunded";
  const mutable: Record<string, unknown> = patch;
  mutable.extra = "leaked";
  assert.deepEqual(rows.get("a"), { id: "a", status: "paid" });

  const bare = Object.create(null) as Record<string, Scalar>;
  bare.status = "shipped";
  assert.equal(rows.update("a", bare as Patch), true);
  assert.deepEqual(rows.get("a"), { id: "a", status: "shipped" });
});

test("merges an own __proto__ patch field as data", () => {
  const rows = newRows();
  rows.insert({ id: "p", status: "open" });
  const patch = JSON.parse('{"__proto__":"data","status":"paid"}') as Patch;

  assert.equal(rows.update("p", patch), true);
  const stored = rows.get("p")!;
  assert.equal(Object.getPrototypeOf(stored), Object.prototype);
  assert.equal(Object.getOwnPropertyDescriptor(stored, "__proto__")?.value, "data");
  assert.equal(stored.status, "paid");

  stored.status = "mutated";
  stored.extra = "leaked";
  assert.deepEqual(rows.get("p"), {
    id: "p",
    status: "paid",
    ["__proto__"]: "data",
  });
  assert.deepEqual(
    rows.where({ ["__proto__"]: "data" }).exec().map((row) => row.id),
    ["p"],
  );
  assert.equal(({} as Record<string, unknown>).data, undefined);
});

test("deletes records and reports hits", () => {
  const rows = newRows();
  rows.insert({ id: "a", status: "open" });
  const previous = rows.get("a");

  assert.equal(rows.delete("a"), true);
  assert.equal(rows.get("a"), undefined);
  assert.deepEqual(previous, { id: "a", status: "open" });
  assert.equal(rows.delete("a"), false);

  assert.equal(rows.update("a", { status: "paid" }), false);
  assert.equal(rows.get("a"), undefined);

  rows.insert({ id: "a", status: "reinserted" });
  assert.deepEqual(rows.get("a"), { id: "a", status: "reinserted" });
  assert.equal(rows.update("a", { status: "updated" }), true);
  assert.deepEqual(rows.get("a"), { id: "a", status: "updated" });
});

test("keeps string and number keys separate for update and delete", () => {
  const rows = newRows();
  rows.insert({ id: "1", kind: "string" });
  rows.insert({ id: 1, kind: "number" });

  assert.equal(rows.update(1, { kind: "number-updated" }), true);
  assert.equal(rows.get("1")?.kind, "string");
  assert.equal(rows.get(1)?.kind, "number-updated");

  assert.equal(rows.delete("1"), true);
  assert.equal(rows.get("1"), undefined);
  assert.equal(rows.get(1)?.kind, "number-updated");
  assert.equal(rows.delete(1), true);
});

test("keeps collections and databases isolated for update and delete", () => {
  const db = createDb();
  const orders = db.createCollection<Row>("orders");
  const returns = db.createCollection<Row>("returns");
  const foreign = createDb().createCollection<Row>("orders");

  for (const rows of [orders, returns, foreign]) {
    rows.insert({ id: "x", status: "open" });
  }

  assert.equal(orders.update("x", { status: "paid" }), true);
  assert.equal(orders.get("x")?.status, "paid");
  assert.equal(returns.get("x")?.status, "open");
  assert.equal(foreign.get("x")?.status, "open");

  assert.equal(orders.delete("x"), true);
  assert.equal(orders.get("x"), undefined);
  assert.equal(returns.get("x")?.status, "open");
  assert.equal(foreign.get("x")?.status, "open");
});

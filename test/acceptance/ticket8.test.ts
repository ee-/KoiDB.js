import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { createDb } from "../../src/index.js";
import type { Collection } from "../../src/index.js";

type Key = string | number;
type Scalar = string | number | boolean | null;
type Row = { readonly id: Key; [field: string]: Scalar };
type Q = {
  wheres: unknown[];
  order?: { field: unknown; direction: unknown };
  limit?: unknown;
};
type Op =
  | { kind: "insert"; record: unknown }
  | { kind: "get"; id: unknown }
  | { kind: "update"; id: unknown; patch: unknown }
  | { kind: "delete"; id: unknown }
  | { kind: "query"; query: Q };
type Outcome = { threw: true } | { threw: false; value: unknown };
interface Store {
  insert(record: unknown): unknown;
  get(id: unknown): unknown;
  update(id: unknown, patch: unknown): unknown;
  delete(id: unknown): unknown;
  query(q: Q): unknown;
}

const DIFFERENTIAL_SEEDS = [7, 20261202];
const STEPS = 400;

// ---------- independent reference model: naive array scan ----------

const hasOwn = (o: object, k: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(o, k);

function isKey(v: unknown): v is Key {
  return typeof v === "string" ? v.length > 0 : typeof v === "number" && Number.isSafeInteger(v);
}

function isScalar(v: unknown): v is Scalar {
  return (
    v === null ||
    typeof v === "string" ||
    typeof v === "boolean" ||
    (typeof v === "number" && Number.isFinite(v))
  );
}

// Own enumerable data entries of a plain object; throws otherwise.
function plainEntries(v: unknown): Array<[string, unknown]> {
  if (typeof v !== "object" || v === null || Object.getPrototypeOf(v) !== Object.prototype) {
    throw new Error("model: not a plain object");
  }
  if (Object.getOwnPropertySymbols(v).length > 0) throw new Error("model: symbol key");
  const out: Array<[string, unknown]> = [];
  for (const name of Object.getOwnPropertyNames(v)) {
    const d = Object.getOwnPropertyDescriptor(v, name)!;
    if (!d.enumerable) throw new Error("model: non-enumerable");
    if (!("value" in d)) throw new Error("model: accessor");
    out.push([name, d.value]);
  }
  return out;
}

function checkScalars(entries: Array<[string, unknown]>): void {
  for (const [, value] of entries) {
    if (!isScalar(value)) throw new Error("model: non-scalar value");
  }
}

function rank(v: unknown): number {
  if (v === undefined) return 0;
  if (v === null) return 1;
  if (typeof v === "boolean") return 2;
  if (typeof v === "number") return 3;
  return 4;
}

function cmpValue(a: unknown, b: unknown): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 2) return Number(a) - Number(b);
  if (ra === 3 || ra === 4) {
    const x = a as number | string;
    const y = b as number | string;
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return 0;
}

// Keys: numbers sort before strings; same type by value.
function cmpKey(a: Key, b: Key): number {
  if (typeof a !== typeof b) return typeof a === "number" ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

class ModelStore implements Store {
  private rows: Row[] = [];

  insert(record: unknown): void {
    const entries = plainEntries(record);
    checkScalars(entries);
    const row = Object.fromEntries(entries) as Row;
    if (!hasOwn(row, "id") || !isKey(row.id)) throw new Error("model: invalid id");
    if (this.rows.some((r) => r.id === row.id)) throw new Error("model: duplicate");
    this.rows.push(row);
  }

  get(id: unknown): Row | undefined {
    if (!isKey(id)) throw new Error("model: invalid key");
    const row = this.rows.find((r) => r.id === id);
    return row && { ...row };
  }

  update(id: unknown, patch: unknown): boolean {
    if (!isKey(id)) throw new Error("model: invalid key");
    const entries = plainEntries(patch);
    if (entries.some(([k]) => k === "id")) throw new Error("model: id patch");
    checkScalars(entries);
    const index = this.rows.findIndex((r) => r.id === id);
    if (index < 0) return false;
    this.rows[index] = { ...this.rows[index]!, ...Object.fromEntries(entries) } as Row;
    return true;
  }

  delete(id: unknown): boolean {
    if (!isKey(id)) throw new Error("model: invalid key");
    const index = this.rows.findIndex((r) => r.id === id);
    if (index < 0) return false;
    this.rows.splice(index, 1);
    return true;
  }

  query(q: Q): Row[] {
    const wheres = q.wheres.map((c) => {
      const entries = plainEntries(c);
      checkScalars(entries);
      return entries;
    });
    if (q.order !== undefined) {
      if (typeof q.order.field !== "string") throw new Error("model: bad orderBy field");
      if (q.order.direction !== "asc" && q.order.direction !== "desc") {
        throw new Error("model: bad direction");
      }
    }
    if (q.limit !== undefined && !(Number.isSafeInteger(q.limit) && (q.limit as number) >= 0)) {
      throw new Error("model: bad limit");
    }
    let rows = this.rows.filter((r) =>
      wheres.every((conds) => conds.every(([f, v]) => hasOwn(r, f) && r[f] === v)),
    );
    if (q.order !== undefined) {
      const field = q.order.field as string;
      const sign = q.order.direction === "asc" ? 1 : -1;
      rows = [...rows].sort((x, y) => {
        const primary = cmpValue(x[field], y[field]);
        return primary !== 0 ? sign * primary : cmpKey(x.id, y.id);
      });
    }
    if (q.limit !== undefined) rows = rows.slice(0, q.limit as number);
    return rows.map((r) => ({ ...r }));
  }
}

// ---------- engine adapter (public API only) ----------

function engineStore(): Store {
  const c: Collection<Row> = createDb().createCollection<Row>("orders");
  return {
    insert: (r) => c.insert(r as Row),
    get: (id) => c.get(id as Key),
    update: (id, p) => c.update(id as Key, p as Partial<Omit<Row, "id">>),
    delete: (id) => c.delete(id as Key),
    query: (q) => {
      let x = c.where({});
      for (const cond of q.wheres) x = x.where(cond as Partial<Row>);
      if (q.order !== undefined) {
        x = x.orderBy(q.order.field as string, q.order.direction as "asc" | "desc");
      }
      if (q.limit !== undefined) x = x.limit(q.limit as number);
      return x.exec();
    },
  };
}

function attempt(f: () => unknown): Outcome {
  try {
    return { threw: false, value: f() };
  } catch {
    return { threw: true };
  }
}

function apply(s: Store, op: Op): Outcome {
  switch (op.kind) {
    case "insert":
      return attempt(() => s.insert(op.record));
    case "get":
      return attempt(() => s.get(op.id));
    case "update":
      return attempt(() => s.update(op.id, op.patch));
    case "delete":
      return attempt(() => s.delete(op.id));
    case "query":
      return attempt(() => s.query(op.query));
  }
}

// ---------- seeded generator (own PRNG, independent of the engine) ----------

interface Rng {
  int(lo: number, hi: number): number;
  pick<T>(xs: readonly T[]): T;
  chance(p: number): boolean;
}

function rng(seed: number): Rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
    chance: (p) => next() < p,
  };
}

// Valid: non-empty strings, safe integers (including negatives and 0).
const VALID_IDS: Key[] = ["a", "b", "c", "d", "1", "2", "__proto__", 0, 1, 2, 3, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER];
// Invalid: empty string, float, NaN, ±Infinity, unsafe, bigint, boolean, object, undefined.
const INVALID_KEYS: unknown[] = ["", null, 1.5, Number.NaN, Infinity, -Infinity, 2 ** 53, true, {}, 1n, undefined];

function validRecord(r: Rng): Record<string, unknown> {
  const rec: Record<string, unknown> = {
    id: r.pick(VALID_IDS),
    status: r.pick(["pending", "done"]),
    amount: r.int(-3, 6),
  };
  if (r.chance(0.5)) rec.mixed = r.pick<unknown>([null, false, true, 0, 3, -2, "a", "B", "aa"]);
  if (r.chance(0.3)) rec.note = r.pick(["x", "", null]);
  return rec;
}

function invalidRecord(r: Rng): unknown {
  const valid = validRecord(r);
  const accessor: Record<string, unknown> = { id: r.pick(VALID_IDS), status: "pending" };
  Object.defineProperty(accessor, "amount", { enumerable: true, get: () => 1 });
  const hidden: Record<string, unknown> = { id: r.pick(VALID_IDS) };
  Object.defineProperty(hidden, "amount", { enumerable: false, value: 1 });
  class Thing {
    id = "t";
  }
  const makers: Array<() => unknown> = [
    () => ({ status: "pending", amount: 1 }),
    () => ({ ...valid, id: r.pick(INVALID_KEYS) }),
    () => ({ ...valid, amount: undefined }),
    () => ({ ...valid, meta: { x: 1 } }),
    () => ["array"],
    () => ({ ...valid, fn: () => 1 }),
    () => ({ ...valid, sym: Symbol("v") }),
    () => ({ ...valid, amount: Number.NaN }),
    () => ({ ...valid, amount: Infinity }),
    () => ({ ...valid, amount: 1n }),
    () => accessor,
    () => hidden,
    () => ({ ...valid, [Symbol("k")]: 1 }),
    () => new Thing(),
    () => new Date(),
    () => undefined,
  ];
  return r.pick(makers)();
}

function validPatch(r: Rng): Record<string, unknown> {
  return r.pick<Record<string, unknown>>([
    { status: r.pick(["pending", "done"]) },
    { amount: r.int(-3, 6) },
    { mixed: r.pick<unknown>([null, false, true, 0, "a"]) },
    { note: "z" },
  ]);
}

function invalidPatch(r: Rng): unknown {
  const accessor: Record<string, unknown> = {};
  Object.defineProperty(accessor, "amount", { enumerable: true, get: () => 1 });
  return r.pick<unknown>([
    { id: r.pick(VALID_IDS) },
    { amount: undefined },
    { amount: { x: 1 } },
    { status: Number.NaN },
    accessor,
    { [Symbol("p")]: 1 },
    ["array"],
    null,
  ]);
}

function validCond(r: Rng): Record<string, unknown> {
  return r.pick<Record<string, unknown>>([
    { status: r.pick(["pending", "done"]) },
    { amount: r.int(-3, 6) },
    { mixed: r.pick<unknown>([null, false, true, 0, 3, "a"]) },
    { nope: "x" }, // unknown field matches nothing
    { status: "pending", amount: r.int(-3, 6) },
    { id: r.pick(VALID_IDS) },
  ]);
}

function invalidCond(r: Rng): unknown {
  return r.pick<unknown>([{ status: undefined }, { amount: Number.NaN }, { amount: { x: 1 } }, ["x"], null]);
}

function makeQuery(r: Rng): Q {
  const q: Q = { wheres: [] };
  const n = r.int(0, 2);
  for (let i = 0; i < n; i += 1) q.wheres.push(r.chance(0.15) ? invalidCond(r) : validCond(r));
  if (r.chance(0.7)) {
    q.order = {
      field: r.pick(["amount", "status", "mixed", "id"]),
      direction: r.chance(0.05) ? "up" : r.pick(["asc", "desc"]),
    };
  }
  if (r.chance(0.6)) q.limit = r.pick([0, 1, 2, 5, 50, 3]);
  if (r.chance(0.08)) q.limit = r.pick<unknown>([-1, 1.5, Number.NaN, "5", Infinity]);
  return q;
}

function makeOp(r: Rng): Op {
  const roll = r.int(0, 99);
  const invalidId = r.chance(0.15);
  if (roll < 22) {
    return { kind: "insert", record: r.chance(0.3) ? invalidRecord(r) : validRecord(r) };
  }
  if (roll < 40) {
    return {
      kind: "update",
      id: invalidId ? r.pick(INVALID_KEYS) : r.pick(VALID_IDS),
      patch: r.chance(0.35) ? invalidPatch(r) : validPatch(r),
    };
  }
  if (roll < 52) return { kind: "delete", id: invalidId ? r.pick(INVALID_KEYS) : r.pick(VALID_IDS) };
  if (roll < 66) return { kind: "get", id: invalidId ? r.pick(INVALID_KEYS) : r.pick(VALID_IDS) };
  return { kind: "query", query: makeQuery(r) };
}

// ---------- probes, comparison, failure reporting ----------

const PROBES: Q[] = [
  { wheres: [{ status: "pending" }], order: { field: "amount", direction: "desc" }, limit: 50 },
  { wheres: [{ status: "pending" }], order: { field: "amount", direction: "asc" } },
  { wheres: [] },
  { wheres: [], order: { field: "id", direction: "asc" } },
  { wheres: [], order: { field: "mixed", direction: "asc" } },
];

// Renders a value for failure reports; never throws.
function show(v: unknown): string {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  switch (typeof v) {
    case "string":
      return JSON.stringify(v);
    case "number":
      return `number:${String(v)}`;
    case "boolean":
      return String(v);
    case "bigint":
      return `bigint:${v}n`;
    case "symbol":
      return `symbol:${String(v)}`;
    case "function":
      return `function:${v.name || "anonymous"}`;
  }
  if (Array.isArray(v)) return `[${v.map(show).join(", ")}]`;
  const obj = v as object;
  const proto = Object.getPrototypeOf(obj);
  const parts: string[] = [];
  for (const name of Object.getOwnPropertyNames(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj, name)!;
    if (!d.enumerable) parts.push(`nonenum:${name}`);
    else if (!("value" in d)) parts.push(`accessor:${name}`);
    else parts.push(`${name}: ${show(d.value)}`);
  }
  for (const sym of Object.getOwnPropertySymbols(obj)) parts.push(`symbol-key:${String(sym)}`);
  const tag = proto !== Object.prototype && proto !== null ? `instance:${proto.constructor?.name ?? "?"} ` : "";
  return `${tag}{${parts.join(", ")}}`;
}

function failure(seed: number, step: number, ops: readonly Op[], expected: unknown, actual: unknown): Error {
  return new Error(
    [
      "Seeded differential mismatch",
      `seed: ${seed}`,
      `step: ${step}`,
      `prefix: ${show(ops.slice(0, step + 1))}`,
      `expected: ${show(expected)}`,
      `actual: ${show(actual)}`,
    ].join("\n"),
  );
}

function runSeed(seed: number, makeEngine: () => Store = engineStore): void {
  const r = rng(seed);
  const ops: Op[] = Array.from({ length: STEPS }, () => makeOp(r));
  const model = new ModelStore();
  const engine = makeEngine();
  for (let step = 0; step < ops.length; step += 1) {
    const op = ops[step]!;
    const expected = apply(model, op);
    const actual = apply(engine, op);
    if (!isDeepStrictEqual(expected, actual)) throw failure(seed, step, ops, expected, actual);
    for (const probe of PROBES) {
      const e = attempt(() => model.query(probe));
      const a = attempt(() => engine.query(probe));
      if (!isDeepStrictEqual(e, a)) throw failure(seed, step, ops, e, a);
    }
  }
}

// ---------- tests ----------

describe("ticket 8 acceptance: seeded differential", () => {
  for (const seed of DIFFERENTIAL_SEEDS) {
    it(`seed ${seed} matches the reference model over ${STEPS} steps`, () => {
      runSeed(seed);
    });
  }

  it("mismatch report carries seed, step, prefix, expected and actual", () => {
    const sabotaged = (): Store => {
      const engine = engineStore();
      return {
        ...engine,
        query: (q) => (engine.query(q) as Row[]).slice(1),
      };
    };
    assert.throws(
      () => runSeed(7, sabotaged),
      (error: unknown) => {
        assert(error instanceof Error);
        for (const text of ["seed: 7", "step: ", "prefix: [", "expected: ", "actual: "]) {
          assert.ok(error.message.includes(text), `report missing "${text}": ${error.message}`);
        }
        return true;
      },
    );
  });
});

describe("ticket 8 acceptance: order backfill", () => {
  it("top-50 by amount desc with key tie-break, backfill and reinsert", () => {
    const engine = engineStore();
    const model = new ModelStore();
    const both = (op: Op): void => {
      const e = apply(model, op);
      const a = apply(engine, op);
      assert.deepEqual(a, e, `outcome mismatch for ${show(op)}`);
    };
    const top: Q = { wheres: [{ status: "pending" }], order: { field: "amount", direction: "desc" }, limit: 50 };
    const check = (label: string): Key[] => {
      const e = apply(model, { kind: "query", query: top });
      const a = apply(engine, { kind: "query", query: top });
      assert.equal(a.threw, false, label);
      assert.deepEqual(a, e, label);
      if (a.threw) throw new Error(label);
      const rows = a.value as Row[]; // engine returned the query result array; asserted equal to model above
      return rows.map((row) => row.id);
    };

    for (let i = 0; i < 120; i += 1) {
      both({ kind: "insert", record: { id: `o${String(i).padStart(3, "0")}`, status: "pending", amount: i % 13 } });
    }
    for (let i = 0; i < 5; i += 1) {
      both({ kind: "insert", record: { id: `d${i}`, status: "done", amount: 500 } });
    }

    const initial = check("initial top 50");
    assert.equal(initial.length, 50);
    assert.equal(initial[0], "o012"); // amount 12, lowest id first
    assert.equal(initial[8], "o116"); // last amount-12 row by id

    // mark the top row done: the 51st row must backfill into index 49
    const wide = apply(engine, { kind: "query", query: { ...top, limit: 51 } });
    if (wide.threw) throw new Error("51-row query threw");
    const fiftyFirst = (wide.value as Row[])[50]!.id; // engine's 51st row before the update
    both({ kind: "update", id: initial[0], patch: { status: "done" } });
    const afterDone = check("after marking top row done");
    assert.equal(afterDone[49], fiftyFirst, "51st row did not backfill to position 50");

    // move a top-50 sort key out of the window
    const moved = afterDone[0]!;
    both({ kind: "update", id: moved, patch: { amount: -100 } });
    const afterMove = check("after sort key moved out");
    assert.equal(afterMove.includes(moved), false);

    // delete a top-50 row
    const gone = afterMove[1]!;
    both({ kind: "delete", id: gone });
    const afterDelete = check("after delete");
    assert.equal(afterDelete.includes(gone), false);

    // delete and reinsert with a high amount: must appear first
    const back = afterDelete[2]!;
    both({ kind: "delete", id: back });
    both({ kind: "insert", record: { id: back, status: "pending", amount: 1000 } });
    const afterReinsert = check("after delete + reinsert");
    assert.equal(afterReinsert[0], back);

    // non-matching row change must not disturb the pending top 50
    both({ kind: "update", id: "d0", patch: { amount: 999 } });
    assert.deepEqual(check("after non-matching update"), afterReinsert);
  });
});

import {
  createDb,
  type Collection,
  type Database,
  type Key,
  type Scalar,
} from "../../src/index.js";
import { ModelDatabase } from "./model.js";
import { SeededRandom } from "./run.js";

export interface BatchRow {
  readonly id: Key;
  status?: Scalar;
  amount?: Scalar;
  quantity?: Scalar;
  note?: Scalar;
}

type CollectionName = "orders" | "stock";
type Any = any;

const NAMES: readonly CollectionName[] = ["orders", "stock"];
const PROBE_ID: Key = "a";
const PROBE_IDS: readonly Key[] = ["a", "b", "c", "d", 1, 2, 3, -1];
const VALID_IDS: readonly Key[] = ["a", "b", "c", "d", 1, 2, 3, -1];
const INVALID_IDS: readonly unknown[] = [
  "",
  1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  true,
  null,
  undefined,
  {},
  [],
  1n,
  Symbol("key"),
];

type Op =
  | { readonly kind: "insert"; readonly collection: CollectionName; readonly record: unknown }
  | {
      readonly kind: "update";
      readonly collection: CollectionName;
      readonly id: unknown;
      readonly patch: unknown;
    }
  | { readonly kind: "delete"; readonly collection: CollectionName; readonly id: unknown }
  | { readonly kind: "get"; readonly collection: CollectionName; readonly id: unknown }
  | {
      readonly kind: "query";
      readonly collection: CollectionName;
      readonly conditions: unknown;
      readonly order?: { readonly field: string; readonly direction: unknown };
      readonly limit?: unknown;
    }
  | { readonly kind: "throw"; readonly message: string };

interface Step {
  readonly direct?: Op;
  readonly batch?: readonly Op[];
}

interface Outcome {
  readonly threw: boolean;
  readonly value?: unknown;
}

interface Observation {
  readonly result: unknown;
  readonly stagedGet: unknown;
  readonly externalGet: unknown;
  readonly stagedRows: unknown;
  readonly externalRows: unknown;
}

export interface BatchScenarioSummary {
  readonly seed: number;
  readonly steps: number;
  readonly batches: number;
  readonly aborts: number;
  readonly crossCollectionBatches: number;
  readonly noopBatches: number;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
    return false;
  }
  const leftArray = Array.isArray(a);
  if (leftArray !== Array.isArray(b)) return false;
  if (leftArray) {
    const left = a as unknown[];
    const right = b as unknown[];
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!deepEqual(left[index], right[index])) return false;
    }
    return true;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  for (const key of leftKeys) {
    if (
      !Object.prototype.hasOwnProperty.call(right, key) ||
      !deepEqual(left[key], right[key])
    ) {
      return false;
    }
  }
  return true;
}

function capture(fn: () => unknown): Outcome {
  try {
    return { threw: false, value: fn() };
  } catch {
    return { threw: true };
  }
}

function apply(target: Any, op: Op): unknown {
  switch (op.kind) {
    case "insert":
      return target.insert(op.record);
    case "update":
      return target.update(op.id, op.patch);
    case "delete":
      return target.delete(op.id);
    case "get":
      return target.get(op.id);
    case "query": {
      let query = target.where(op.conditions);
      if (op.order !== undefined) {
        query = query.orderBy(op.order.field, op.order.direction);
      }
      if (op.limit !== undefined) {
        query = query.limit(op.limit);
      }
      return query.exec();
    }
    case "throw":
      throw new Error(op.message);
  }
}

function observe(staged: Any, external: Any): Omit<Observation, "result"> {
  return {
    stagedGet: staged.get(PROBE_ID),
    externalGet: external.get(PROBE_ID),
    stagedRows: staged.where({}).exec(),
    externalRows: external.where({}).exec(),
  };
}

function show(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function mismatch(
  seed: number,
  step: number,
  label: string,
  expected: unknown,
  actual: unknown,
): never {
  throw new Error(
    [
      "Batch differential mismatch",
      `seed: ${seed}`,
      `step: ${step}`,
      label,
      `expected: ${show(expected)}`,
      `actual: ${show(actual)}`,
    ].join("\n"),
  );
}

function same(seed: number, step: number, label: string, expected: unknown, actual: unknown): void {
  if (!deepEqual(expected, actual)) {
    mismatch(seed, step, label, expected, actual);
  }
}

function sameOutcome(
  seed: number,
  step: number,
  label: string,
  expected: Outcome,
  actual: Outcome,
): void {
  same(seed, step, `${label} outcome`, expected, actual);
}

class ModelStore {
  readonly databases = new Map<CollectionName, ModelDatabase>();
  version = 0;

  constructor() {
    for (const name of NAMES) {
      this.databases.set(name, new ModelDatabase());
    }
  }

  applyDirect(op: Op): Outcome {
    if (op.kind === "throw") return { threw: true };
    const database = this.databases.get(op.collection)!;
    const before = database.all();
    const outcome = capture(() => apply(database, op));
    if (!outcome.threw && !deepEqual(before, database.all())) {
      this.version += 1;
    }
    return outcome;
  }

  applyBatch(ops: readonly Op[]): { outcome: Outcome; observations: Observation[] } {
    const staged = new Map<CollectionName, ModelDatabase>();
    const observations: Observation[] = [];
    const outcome = capture(() => {
      for (const op of ops) {
        if (op.kind === "throw") throw new Error(op.message);
        let database = staged.get(op.collection);
        if (database === undefined) {
          database = new ModelDatabase();
          for (const row of this.databases.get(op.collection)!.all()) {
            database.insert(row);
          }
          staged.set(op.collection, database);
        }
        const result = apply(database, op);
        observations.push({
          result,
          ...observe(database, this.databases.get(op.collection)!),
        });
      }

      let changed = false;
      for (const [name, database] of staged) {
        if (!deepEqual(this.databases.get(name)!.all(), database.all())) {
          this.databases.set(name, database);
          changed = true;
        }
      }
      if (changed) this.version += 1;
      return staged.get("orders")?.all().length ?? this.databases.get("orders")!.all().length;
    });
    return { outcome, observations };
  }
}

function newCollections(): Map<CollectionName, Collection<BatchRow>> {
  return new Map();
}

function runActualBatch(
  db: Database,
  collections: Map<CollectionName, Collection<BatchRow>>,
  ops: readonly Op[],
): { outcome: Outcome; observations: Observation[] } {
  const observations: Observation[] = [];
  const outcome = capture(() =>
    db.batch((tx) => {
      for (const op of ops) {
        if (op.kind === "throw") throw new Error(op.message);
        const target = tx.collection<BatchRow>(op.collection);
        const result = apply(target, op);
        observations.push({
          result,
          ...observe(target, collections.get(op.collection)!),
        });
      }
      return tx.collection<BatchRow>("orders").where({}).exec().length;
    }),
  );
  return { outcome, observations };
}

function compareState(
  seed: number,
  step: number,
  store: ModelStore,
  db: Database,
  collections: Map<CollectionName, Collection<BatchRow>>,
): void {
  if (db.version !== store.version) {
    mismatch(seed, step, "version", store.version, db.version);
  }
  for (const name of NAMES) {
    const actual = collections.get(name)!;
    const model = store.databases.get(name)!;
    same(seed, step, `${name} rows`, model.all(), actual.where({}).exec());
    for (const id of PROBE_IDS) {
      same(seed, step, `${name} get ${String(id)}`, model.get(id), actual.get(id));
    }
  }

  const actualTop = collections
    .get("orders")!
    .where({ status: "open" })
    .orderBy("amount", "asc")
    .limit(4)
    .exec();
  const modelTop = store.databases
    .get("orders")!
    .where({ status: "open" })
    .orderBy("amount", "asc")
    .limit(4)
    .exec();
  same(seed, step, "orders open top 4", modelTop, actualTop);
}

function record(id: Key, rng: SeededRandom): Record<string, Scalar> {
  const value: Record<string, Scalar> = { id };
  const shape = rng.int(0, 2);
  if (shape === 0) {
    value.status = rng.pick(["open", "paid", "void"]);
    value.amount = rng.int(0, 4);
  } else if (shape === 1) {
    value.quantity = rng.int(0, 9);
  } else {
    value.status = rng.pick(["open", "paid"]);
    value.amount = rng.int(0, 4);
    value.quantity = rng.int(0, 9);
  }
  if (rng.chance(0.4)) {
    value.note = rng.chance(0.5) ? null : rng.pick(["n1", "n2", ""]);
  }
  return value;
}

function accessorRecord(id: Key): unknown {
  const value: Record<string, unknown> = { id };
  Object.defineProperty(value, "status", { enumerable: true, get: () => "open" });
  return value;
}

function nonEnumerableRecord(id: Key): unknown {
  const value: Record<string, unknown> = { id };
  Object.defineProperty(value, "amount", { enumerable: false, value: 1 });
  return value;
}

function invalidRecord(rng: SeededRandom): unknown {
  const id = rng.pick(VALID_IDS);
  return rng.pick<unknown>([
    null,
    undefined,
    [],
    { status: "open" },
    { id: "", status: "open" },
    { id: 1.5, status: "open" },
    { id, amount: undefined },
    { id, amount: { value: 1 } },
    { id, amount: [1] },
    { id, amount: () => 1 },
    { id, amount: Symbol("value") },
    { id, amount: 1n },
    { id, amount: Number.NaN },
    { id, amount: Number.POSITIVE_INFINITY },
    { id, [Symbol("extra")]: 1 },
    accessorRecord(id),
    nonEnumerableRecord(id),
    new (class {
      readonly id = id;
      readonly status = "open";
    })(),
  ]);
}

function validPatch(rng: SeededRandom): Record<string, Scalar> {
  const patch: Record<string, Scalar> = {};
  if (rng.chance(0.8)) patch.status = rng.pick(["open", "paid", "void"]);
  if (rng.chance(0.8)) patch.amount = rng.int(0, 4);
  if (rng.chance(0.6)) patch.quantity = rng.int(0, 9);
  if (rng.chance(0.4)) patch.note = rng.chance(0.5) ? null : rng.pick(["n1", "n2", ""]);
  return patch;
}

function accessorPatch(): unknown {
  const patch: Record<string, unknown> = {};
  Object.defineProperty(patch, "status", { enumerable: true, get: () => "open" });
  return patch;
}

function nonEnumerablePatch(): unknown {
  const patch: Record<string, unknown> = {};
  Object.defineProperty(patch, "status", { enumerable: false, value: "open" });
  return patch;
}

function invalidPatch(rng: SeededRandom, id: unknown): unknown {
  return rng.pick<unknown>([
    null,
    undefined,
    [],
    { id },
    { status: undefined },
    { amount: { value: 1 } },
    { amount: [1] },
    { amount: () => 1 },
    { amount: Symbol("value") },
    { amount: 1n },
    { amount: Number.NaN },
    { amount: Number.POSITIVE_INFINITY },
    { [Symbol("extra")]: 1 },
    accessorPatch(),
    nonEnumerablePatch(),
    new (class {
      readonly status = "open";
    })(),
  ]);
}

function accessorConditions(): unknown {
  const conditions: Record<string, unknown> = {};
  Object.defineProperty(conditions, "status", { enumerable: true, get: () => "open" });
  return conditions;
}

function nonEnumerableConditions(): unknown {
  const conditions: Record<string, unknown> = {};
  Object.defineProperty(conditions, "status", { enumerable: false, value: "open" });
  return conditions;
}

function validConditions(rng: SeededRandom): unknown {
  return rng.pick<unknown>([
    {},
    { status: "open" },
    { status: "paid" },
    { amount: rng.int(0, 4) },
    { quantity: rng.int(0, 9) },
    { note: null },
    { note: "n1" },
    { id: rng.pick(VALID_IDS) },
    { status: "open", amount: rng.int(0, 4) },
    { status: "paid", note: null },
  ]);
}

function invalidConditions(rng: SeededRandom): unknown {
  return rng.pick<unknown>([
    null,
    undefined,
    [],
    ["status"],
    { status: undefined },
    { status: { value: "open" } },
    { amount: [1] },
    { amount: () => 1 },
    { amount: Symbol("value") },
    { amount: 1n },
    { amount: Number.NaN },
    { amount: Number.POSITIVE_INFINITY },
    { id: rng.pick(VALID_IDS), [Symbol("extra")]: 1 },
    accessorConditions(),
    nonEnumerableConditions(),
    Object.create({ status: "open" }),
    new (class {
      readonly status = "open";
    })(),
  ]);
}

function insertOp(rng: SeededRandom, collection: CollectionName): Op {
  if (rng.chance(0.2)) {
    return { kind: "insert", collection, record: invalidRecord(rng) };
  }
  return { kind: "insert", collection, record: record(rng.pick(VALID_IDS), rng) };
}

function updateOp(rng: SeededRandom, collection: CollectionName): Op {
  const id = rng.chance(0.1) ? rng.pick(INVALID_IDS) : rng.pick(VALID_IDS);
  const patch = rng.chance(0.25)
    ? invalidPatch(rng, id)
    : rng.chance(0.2)
      ? {}
      : validPatch(rng);
  return { kind: "update", collection, id, patch };
}

function deleteOp(rng: SeededRandom, collection: CollectionName): Op {
  return {
    kind: "delete",
    collection,
    id: rng.chance(0.12) ? rng.pick(INVALID_IDS) : rng.pick(VALID_IDS),
  };
}

function getOp(rng: SeededRandom, collection: CollectionName): Op {
  return {
    kind: "get",
    collection,
    id: rng.chance(0.12) ? rng.pick(INVALID_IDS) : rng.pick(VALID_IDS),
  };
}

function queryOp(rng: SeededRandom, collection: CollectionName): Op {
  const conditions = rng.chance(0.15)
    ? invalidConditions(rng)
    : validConditions(rng);
  const op: {
    kind: "query";
    collection: CollectionName;
    conditions: unknown;
    order?: { field: string; direction: unknown };
    limit?: unknown;
  } = { kind: "query", collection, conditions };
  if (rng.chance(0.65)) {
    op.order = {
      field: rng.pick(["status", "amount", "quantity", "note", "id", "missing"]),
      direction: rng.chance(0.15) ? rng.pick(["up", "", null]) : rng.pick(["asc", "desc"]),
    };
  }
  if (rng.chance(0.55)) {
    op.limit = rng.chance(0.15)
      ? rng.pick([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "2", null])
      : rng.int(0, 5);
  }
  return op;
}

function makeOp(rng: SeededRandom, collection: CollectionName): Op {
  const roll = rng.int(0, 99);
  if (roll < 30) return insertOp(rng, collection);
  if (roll < 55) return updateOp(rng, collection);
  if (roll < 72) return deleteOp(rng, collection);
  if (roll < 82) return getOp(rng, collection);
  return queryOp(rng, collection);
}

function other(name: CollectionName): CollectionName {
  return name === "orders" ? "stock" : "orders";
}

function makeBatch(rng: SeededRandom): Op[] {
  const ops: Op[] = [];
  let collection = rng.pick(NAMES);
  const length = rng.int(0, 4);
  for (let index = 0; index < length; index += 1) {
    if (rng.chance(0.65)) collection = other(collection);
    const op = makeOp(rng, collection);
    ops.push(op);
    if (op.kind === "insert" && rng.chance(0.2)) {
      ops.push({ ...op, record: { ...(op.record as Record<string, Scalar>) } });
    }
  }
  if (rng.chance(0.12)) {
    ops.push({ kind: "throw", message: "generated abort" });
  }
  return ops;
}

function makeDirect(rng: SeededRandom): Op {
  return makeOp(rng, rng.pick(NAMES));
}

function specialSteps(): Step[] {
  return [
    {
      batch: [
        { kind: "update", collection: "orders", id: "a", patch: { status: "paid", amount: 9 } },
        { kind: "update", collection: "stock", id: "a", patch: { quantity: 4 } },
        { kind: "delete", collection: "stock", id: "b" },
      ],
    },
    {
      batch: [
        { kind: "insert", collection: "orders", record: { id: "dup", status: "open" } },
        { kind: "update", collection: "stock", id: "a", patch: { quantity: 1 } },
        { kind: "insert", collection: "orders", record: { id: "dup", status: "reserved" } },
      ],
    },
    {
      batch: [
        { kind: "update", collection: "stock", id: "a", patch: { quantity: 2 } },
        { kind: "insert", collection: "orders", record: { id: "mid", status: "open" } },
        { kind: "throw", message: "scripted mid-batch abort" },
      ],
    },
    {
      batch: [
        { kind: "delete", collection: "orders", id: "b" },
        { kind: "insert", collection: "orders", record: { id: "b", status: "open", amount: 2 } },
      ],
    },
    {
      batch: [
        { kind: "update", collection: "orders", id: "a", patch: {} },
        { kind: "update", collection: "stock", id: "a", patch: {} },
      ],
    },
    {
      batch: [
        { kind: "insert", collection: "stock", record: { id: "tmp", quantity: 1 } },
        { kind: "insert", collection: "orders", record: accessorRecord("bad") },
      ],
    },
    {
      batch: [
        { kind: "get", collection: "orders", id: "a" },
        {
          kind: "query",
          collection: "stock",
          conditions: {},
          order: { field: "quantity", direction: "asc" },
          limit: 2,
        },
        { kind: "insert", collection: "stock", record: { id: "s-new", quantity: 1 } },
      ],
    },
    {
      direct: { kind: "insert", collection: "stock", record: { id: "s-init", quantity: 9 } },
    },
  ];
}

function generateSteps(seed: number): Step[] {
  const rng = new SeededRandom(seed);
  const steps = specialSteps();
  for (let index = 0; index < 140; index += 1) {
    steps.push(
      rng.chance(0.7)
        ? { batch: makeBatch(rng) }
        : { direct: makeDirect(rng) },
    );
  }
  return steps;
}

export function runBatchDifferential(seed: number): BatchScenarioSummary {
  const db = createDb();
  const store = new ModelStore();
  const collections = newCollections();
  for (const name of NAMES) {
    collections.set(name, db.createCollection<BatchRow>(name));
  }

  const initial: Record<CollectionName, ReadonlyArray<BatchRow>> = {
    orders: [
      { id: "a", status: "open", amount: 1 },
      { id: "b", status: "open", amount: 2 },
      { id: 1, status: "paid", amount: 0 },
    ],
    stock: [
      { id: "a", quantity: 5 },
      { id: "b", quantity: 2 },
      { id: 2, quantity: 0 },
    ],
  };
  for (const name of NAMES) {
    const collection = collections.get(name)!;
    const model = store.databases.get(name)!;
    for (const row of initial[name]) {
      collection.insert(row);
      model.insert(row);
      store.version += 1;
    }
  }

  const steps = generateSteps(seed);
  let batches = 0;
  let aborts = 0;
  let crossCollectionBatches = 0;
  let noopBatches = 0;

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index]!;
    const beforeVersion = db.version;

    if (step.direct !== undefined) {
      const op = step.direct;
      if (op.kind === "throw") throw new Error(op.message);
      const actual = capture(() => apply(collections.get(op.collection)!, op));
      const expected = store.applyDirect(op);
      sameOutcome(seed, index, "direct", expected, actual);
    } else {
      const ops = step.batch!;
      batches += 1;
      const actual = runActualBatch(db, collections, ops);
      const expected = store.applyBatch(ops);
      sameOutcome(seed, index, "batch", expected.outcome, actual.outcome);
      same(seed, index, "batch observations", expected.observations, actual.observations);
      if (actual.outcome.threw) aborts += 1;
      if (
        !actual.outcome.threw &&
        new Set(ops.map((op) => (op.kind === "throw" ? "throw" : op.collection))).size > 1
      ) {
        crossCollectionBatches += 1;
      }
      if (!actual.outcome.threw && db.version === beforeVersion) {
        noopBatches += 1;
      }
    }

    compareState(seed, index, store, db, collections);
  }

  return {
    seed,
    steps: steps.length,
    batches,
    aborts,
    crossCollectionBatches,
    noopBatches,
  };
}

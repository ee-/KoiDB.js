import {
  createDb,
  type Collection,
  type Database,
  type Key,
  type Query,
  type Scalar,
} from "../../src/index.js";
import { ModelDatabase, type ModelRow } from "./model.js";
import { SeededRandom } from "./run.js";

export interface SubscriptionRow {
  readonly id: Key;
  status?: Scalar;
  amount?: Scalar;
  quantity?: Scalar;
  note?: Scalar;
}

type CollectionName = "orders" | "stock";
type Any = any;

const NAMES: readonly CollectionName[] = ["orders", "stock"];
const VALID_IDS: readonly Key[] = ["a", "b", "c", "d", "e", 1, 2, 3];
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

export const SUBSCRIPTION_SEEDS: readonly number[] = [11, 20261204];
const STEPS = 160;

type WriteOp =
  | {
      readonly kind: "insert";
      readonly collection: CollectionName;
      readonly record: unknown;
    }
  | {
      readonly kind: "update";
      readonly collection: CollectionName;
      readonly id: unknown;
      readonly patch: unknown;
    }
  | {
      readonly kind: "delete";
      readonly collection: CollectionName;
      readonly id: unknown;
    }
  | { readonly kind: "throw"; readonly message: string };

interface Step {
  readonly direct?: WriteOp;
  readonly batch?: readonly WriteOp[];
}

interface Outcome {
  readonly threw: boolean;
  readonly value?: unknown;
}

interface Delivery {
  readonly rows: unknown;
  readonly reexec: unknown;
}

interface Watch {
  readonly name: string;
  readonly query: Query<SubscriptionRow>;
  readonly model: (store: ModelStore) => ModelRow[];
  readonly deliveries: Delivery[];
  readonly errors: unknown[];
}

export interface SubscriptionScenarioSummary {
  readonly seed: number;
  readonly steps: number;
  readonly notifications: number;
  readonly aborts: number;
  readonly noops: number;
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
      "Subscription differential mismatch",
      `seed: ${seed}`,
      `step: ${step}`,
      label,
      `expected: ${show(expected)}`,
      `actual: ${show(actual)}`,
    ].join("\n"),
  );
}

function same(
  seed: number,
  step: number,
  label: string,
  expected: unknown,
  actual: unknown,
): void {
  if (!deepEqual(expected, actual)) {
    mismatch(seed, step, label, expected, actual);
  }
}

function applyWrite(target: Any, op: WriteOp): unknown {
  switch (op.kind) {
    case "insert":
      return target.insert(op.record);
    case "update":
      return target.update(op.id, op.patch);
    case "delete":
      return target.delete(op.id);
    case "throw":
      throw new Error(op.message);
  }
}

class ModelStore {
  readonly collections = new Map<CollectionName, ModelDatabase>();
  version = 0;

  constructor() {
    for (const name of NAMES) {
      this.collections.set(name, new ModelDatabase());
    }
  }

  applyDirect(op: WriteOp): Outcome {
    if (op.kind === "throw") return { threw: true };
    const database = this.collections.get(op.collection)!;
    const before = database.all();
    const outcome = capture(() => applyWrite(database, op));
    if (!outcome.threw && !deepEqual(before, database.all())) {
      this.version += 1;
    }
    return outcome;
  }

  applyBatch(ops: readonly WriteOp[]): Outcome {
    const staged = new Map<CollectionName, ModelDatabase>();
    return capture(() => {
      for (const op of ops) {
        if (op.kind === "throw") throw new Error(op.message);
        let database = staged.get(op.collection);
        if (database === undefined) {
          database = new ModelDatabase();
          for (const row of this.collections.get(op.collection)!.all()) {
            database.insert(row);
          }
          staged.set(op.collection, database);
        }
        applyWrite(database, op);
      }

      let changed = false;
      for (const [name, database] of staged) {
        if (!deepEqual(this.collections.get(name)!.all(), database.all())) {
          this.collections.set(name, database);
          changed = true;
        }
      }
      if (changed) this.version += 1;
      return "ok";
    });
  }
}

function accessorRecord(id: Key): unknown {
  const record: Record<string, unknown> = { id, status: "open" };
  Object.defineProperty(record, "amount", { enumerable: true, get: () => 1 });
  return record;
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
    { id, amount: Symbol("value") },
    { id, amount: 1n },
    { id, amount: Number.NaN },
    { id, amount: Number.POSITIVE_INFINITY },
    accessorRecord(id),
  ]);
}

function validRecord(
  rng: SeededRandom,
  collection: CollectionName,
  id: Key,
): Record<string, Scalar> {
  const record: Record<string, Scalar> = { id };
  if (collection === "orders" || rng.chance(0.3)) {
    record.status = rng.pick(["open", "paid", "void"]);
    record.amount = rng.int(0, 5);
  }
  if (collection === "stock" || rng.chance(0.3)) {
    record.quantity = rng.int(0, 5);
  }
  if (rng.chance(0.4)) {
    record.note = rng.chance(0.5) ? null : rng.pick(["n1", "n2", ""]);
  }
  return record;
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
    { amount: Symbol("value") },
    { amount: 1n },
    { amount: Number.NaN },
    { amount: Number.POSITIVE_INFINITY },
    { [Symbol("extra")]: 1 },
  ]);
}

function validPatch(rng: SeededRandom): Record<string, Scalar> {
  const patch: Record<string, Scalar> = {};
  if (rng.chance(0.7)) patch.status = rng.pick(["open", "paid", "void"]);
  if (rng.chance(0.7)) patch.amount = rng.int(0, 5);
  if (rng.chance(0.5)) patch.quantity = rng.int(0, 5);
  if (rng.chance(0.3)) patch.note = rng.chance(0.5) ? null : "n1";
  return patch;
}

function insertOp(rng: SeededRandom, collection: CollectionName): WriteOp {
  if (rng.chance(0.18)) {
    return { kind: "insert", collection, record: invalidRecord(rng) };
  }
  return {
    kind: "insert",
    collection,
    record: validRecord(rng, collection, rng.pick(VALID_IDS)),
  };
}

function updateOp(rng: SeededRandom, collection: CollectionName): WriteOp {
  const id = rng.chance(0.1) ? rng.pick(INVALID_IDS) : rng.pick(VALID_IDS);
  const patch = rng.chance(0.2)
    ? invalidPatch(rng, id)
    : rng.chance(0.2)
      ? {}
      : validPatch(rng);
  return { kind: "update", collection, id, patch };
}

function deleteOp(rng: SeededRandom, collection: CollectionName): WriteOp {
  return {
    kind: "delete",
    collection,
    id: rng.chance(0.1) ? rng.pick(INVALID_IDS) : rng.pick(VALID_IDS),
  };
}

function makeOp(rng: SeededRandom, collection: CollectionName): WriteOp {
  const roll = rng.int(0, 99);
  if (roll < 36) return insertOp(rng, collection);
  if (roll < 62) return updateOp(rng, collection);
  if (roll < 80) return deleteOp(rng, collection);
  if (roll < 95) return updateOp(rng, collection);
  return insertOp(rng, collection);
}

function other(name: CollectionName): CollectionName {
  return name === "orders" ? "stock" : "orders";
}

function makeBatch(rng: SeededRandom): WriteOp[] {
  const ops: WriteOp[] = [];
  let collection = rng.pick(NAMES);
  const length = rng.int(0, 4);
  for (let index = 0; index < length; index += 1) {
    if (rng.chance(0.65)) collection = other(collection);
    const op = makeOp(rng, collection);
    ops.push(op);
    if (
      op.kind === "insert" &&
      typeof op.record === "object" &&
      op.record !== null &&
      !Array.isArray(op.record) &&
      rng.chance(0.2)
    ) {
      ops.push({ ...op, record: { ...(op.record as Record<string, Scalar>) } });
    }
  }
  if (rng.chance(0.1)) {
    ops.push({ kind: "throw", message: "generated abort" });
  }
  return ops;
}

function specialSteps(): Step[] {
  return [
    {
      batch: [
        { kind: "update", collection: "orders", id: "a", patch: { status: "paid", amount: 4 } },
        { kind: "update", collection: "stock", id: "s1", patch: { quantity: 1 } },
        { kind: "delete", collection: "orders", id: "d" },
      ],
    },
    {
      direct: { kind: "delete", collection: "orders", id: "a" },
    },
    {
      direct: {
        kind: "insert",
        collection: "orders",
        record: { id: "a", status: "open", amount: 1, note: "reinserted" },
      },
    },
    {
      batch: [
        { kind: "delete", collection: "orders", id: "b" },
        {
          kind: "insert",
          collection: "orders",
          record: { id: "b", status: "open", amount: 2 },
        },
        { kind: "update", collection: "stock", id: "s2", patch: { quantity: 0 } },
      ],
    },
    {
      batch: [
        { kind: "insert", collection: "orders", record: { id: "dup", status: "open" } },
        { kind: "update", collection: "stock", id: "s1", patch: { quantity: 9 } },
        { kind: "insert", collection: "orders", record: { id: "dup", status: "paid" } },
      ],
    },
    {
      batch: [
        { kind: "update", collection: "orders", id: "b", patch: { amount: 5 } },
        { kind: "insert", collection: "stock", record: { id: "tmp", quantity: 1 } },
        { kind: "throw", message: "scripted abort" },
      ],
    },
    {
      batch: [
        { kind: "update", collection: "orders", id: "a", patch: {} },
        { kind: "update", collection: "stock", id: "s1", patch: {} },
        { kind: "insert", collection: "orders", record: { id: "net-zero", status: "open" } },
        { kind: "delete", collection: "orders", id: "net-zero" },
      ],
    },
    {
      batch: [
        { kind: "insert", collection: "orders", record: { id: "e", status: "open", amount: 0 } },
        { kind: "update", collection: "orders", id: "b", patch: { amount: 0 } },
        { kind: "delete", collection: "orders", id: "a" },
      ],
    },
    {
      batch: [
        { kind: "insert", collection: "stock", record: { id: "s3", quantity: 3 } },
        { kind: "update", collection: "orders", id: "e", patch: { status: "paid" } },
      ],
    },
  ];
}

function generateSteps(seed: number): Step[] {
  const rng = new SeededRandom(seed);
  const steps = specialSteps();
  while (steps.length < STEPS) {
    steps.push(
      rng.chance(0.65)
        ? { batch: makeBatch(rng) }
        : { direct: makeOp(rng, rng.pick(NAMES)) },
    );
  }
  return steps;
}

function createWatches(
  orders: Collection<SubscriptionRow>,
  stock: Collection<SubscriptionRow>,
  notifications: Array<{ readonly name: string; readonly rows: unknown }>,
): Watch[] {
  const watches: Watch[] = [
    {
      name: "orders-open-top",
      query: orders.where({ status: "open" }).orderBy("amount", "asc").limit(4),
      model: (model) =>
        model.collections
          .get("orders")!
          .where({ status: "open" })
          .orderBy("amount", "asc")
          .limit(4)
          .exec(),
      deliveries: [],
      errors: [],
    },
    {
      name: "orders-insertion",
      query: orders.where({}),
      model: (model) => model.collections.get("orders")!.where({}).exec(),
      deliveries: [],
      errors: [],
    },
    {
      name: "stock-quantity",
      query: stock.where({}).orderBy("quantity", "asc"),
      model: (model) =>
        model.collections.get("stock")!.where({}).orderBy("quantity", "asc").exec(),
      deliveries: [],
      errors: [],
    },
    {
      name: "orders-paid-note",
      query: orders.where({ status: "paid" }).orderBy("note", "desc").limit(2),
      model: (model) =>
        model.collections
          .get("orders")!
          .where({ status: "paid" })
          .orderBy("note", "desc")
          .limit(2)
          .exec(),
      deliveries: [],
      errors: [],
    },
  ];

  for (const watch of watches) {
    watch.query.subscribe(
      (rows) => {
        watch.deliveries.push({
          rows,
          reexec: watch.query.exec(),
        });
        notifications.push({ name: watch.name, rows });
      },
      (error) => watch.errors.push(error),
    );
  }
  return watches;
}

function compareState(
  seed: number,
  step: number,
  store: ModelStore,
  db: Database,
  collections: Map<CollectionName, Collection<SubscriptionRow>>,
): void {
  if (db.version !== store.version) {
    mismatch(seed, step, "version", store.version, db.version);
  }
  for (const name of NAMES) {
    same(
      seed,
      step,
      `${name} rows`,
      store.collections.get(name)!.all(),
      collections.get(name)!.where({}).exec(),
    );
  }
}

function compareWatches(
  seed: number,
  step: number,
  store: ModelStore,
  watches: readonly Watch[],
  beforeResults: readonly ModelRow[][],
  beforeCounts: readonly number[],
  beforeNotifications: number,
  notifications: readonly { readonly name: string; readonly rows: unknown }[],
): void {
  const changed: string[] = [];
  for (let index = 0; index < watches.length; index += 1) {
    const watch = watches[index]!;
    const expected = watch.model(store);
    const changedResult = !deepEqual(expected, beforeResults[index]!);
    if (changedResult) changed.push(watch.name);

    if (watch.errors.length > 0) {
      mismatch(seed, step, `${watch.name} errors`, [], watch.errors);
    }

    const newDeliveries = watch.deliveries.slice(beforeCounts[index]!);
    if (changedResult) {
      if (newDeliveries.length !== 1) {
        mismatch(
          seed,
          step,
          `${watch.name} delivery count`,
          1,
          newDeliveries.length,
        );
      }
      const delivery = newDeliveries[0]!;
      same(seed, step, `${watch.name} snapshot`, expected, delivery.rows);
      same(seed, step, `${watch.name} full re-execution`, expected, delivery.reexec);
      same(seed, step, `${watch.name} latest re-execution`, expected, watch.query.exec());
    } else {
      if (newDeliveries.length !== 0) {
        mismatch(
          seed,
          step,
          `${watch.name} unexpected delivery`,
          0,
          newDeliveries.length,
        );
      }
      const latest = watch.deliveries.at(-1);
      if (latest !== undefined) {
        same(seed, step, `${watch.name} unchanged snapshot`, expected, latest.rows);
        same(seed, step, `${watch.name} unchanged re-execution`, expected, latest.reexec);
      }
      same(seed, step, `${watch.name} current re-execution`, expected, watch.query.exec());
    }
  }

  const delivered = notifications.slice(beforeNotifications).map((entry) => entry.name);
  same(seed, step, "notification order", changed, delivered);
}

export function runSubscriptionDifferential(
  seed: number,
): SubscriptionScenarioSummary {
  const db = createDb();
  const store = new ModelStore();
  const collections = new Map<CollectionName, Collection<SubscriptionRow>>();
  for (const name of NAMES) {
    collections.set(name, db.createCollection<SubscriptionRow>(name));
  }

  const initial: Record<CollectionName, ReadonlyArray<SubscriptionRow>> = {
    orders: [
      { id: "a", status: "open", amount: 1, note: "x" },
      { id: "b", status: "open", amount: 2 },
      { id: "c", status: "paid", amount: 0, note: null },
      { id: 1, status: "open", amount: 2, note: "y" },
      { id: 2, status: "paid", amount: 2 },
      { id: "d", status: "open", amount: 0 },
    ],
    stock: [
      { id: "s1", quantity: 2 },
      { id: "s2", quantity: 2 },
      { id: 1, quantity: 0 },
      { id: 2, quantity: 5 },
    ],
  };
  for (const name of NAMES) {
    const collection = collections.get(name)!;
    const model = store.collections.get(name)!;
    for (const row of initial[name]) {
      collection.insert(row);
      model.insert(row);
      store.version += 1;
    }
  }

  const notifications: Array<{ readonly name: string; readonly rows: unknown }> = [];
  const watches = createWatches(
    collections.get("orders")!,
    collections.get("stock")!,
    notifications,
  );
  if (notifications.length !== watches.length) {
    throw new Error("Initial snapshots were not delivered synchronously");
  }
  for (let index = 0; index < watches.length; index += 1) {
    const watch = watches[index]!;
    const expected = watch.model(store);
    same(seed, -1, `${watch.name} initial snapshot`, expected, watch.deliveries[0]!.rows);
    same(seed, -1, `${watch.name} initial re-execution`, expected, watch.deliveries[0]!.reexec);
  }
  notifications.length = 0;

  const steps = generateSteps(seed);
  let aborts = 0;
  let noops = 0;
  let deliveryTotal = watches.reduce((total, watch) => total + watch.deliveries.length, 0);

  for (let step = 0; step < steps.length; step += 1) {
    const beforeResults = watches.map((watch) => watch.model(store));
    const beforeCounts = watches.map((watch) => watch.deliveries.length);
    const beforeNotifications = notifications.length;
    const beforeVersion = store.version;
    const subject = steps[step]!;

    let actual: Outcome;
    let expected: Outcome;
    if (subject.direct !== undefined) {
      const op = subject.direct;
      if (op.kind === "throw") {
        actual = { threw: true };
        expected = store.applyDirect(op);
      } else {
        actual = capture(() => applyWrite(collections.get(op.collection)!, op));
        expected = store.applyDirect(op);
      }
    } else {
      const ops = subject.batch!;
      actual = capture(() =>
        db.batch((tx) => {
          for (const op of ops) {
            if (op.kind === "throw") throw new Error(op.message);
            applyWrite(tx.collection<SubscriptionRow>(op.collection), op);
          }
          return "ok";
        }),
      );
      expected = store.applyBatch(ops);
    }

    same(seed, step, "outcome", expected, actual);
    if (actual.threw) aborts += 1;
    else if (store.version === beforeVersion) noops += 1;

    compareState(seed, step, store, db, collections);
    compareWatches(
      seed,
      step,
      store,
      watches,
      beforeResults,
      beforeCounts,
      beforeNotifications,
      notifications,
    );

    deliveryTotal = watches.reduce((total, watch) => total + watch.deliveries.length, 0);
  }

  return {
    seed,
    steps: steps.length,
    notifications: deliveryTotal - watches.length,
    aborts,
    noops,
  };
}

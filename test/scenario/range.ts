import {
  createDb,
  type Collection,
  type Database,
  type Key,
  type Query,
  type Range,
  type Scalar,
} from "../../src/index.js";
import {
  rangeIndexStats,
  resetRangeIndexStats,
  setRangeIndexEnabled,
} from "../../src/range-index.js";
import { SeededRandom } from "./run.js";

export interface RangeRow {
  readonly id: Key;
  [field: string]: Scalar;
}

type CollectionName = "orders" | "stock";

interface BoundsValues {
  readonly gt?: Scalar;
  readonly gte?: Scalar;
  readonly lt?: Scalar;
  readonly lte?: Scalar;
}

export interface RangeQuerySpec {
  readonly collection: CollectionName;
  readonly wheres: ReadonlyArray<Readonly<Record<string, Scalar>>>;
  readonly ranges: ReadonlyArray<{
    readonly field: string;
    readonly bounds: Range<Scalar>;
  }>;
  readonly order?: { readonly field: string; readonly direction: "asc" | "desc" };
  readonly limit?: number;
}

interface Outcome {
  readonly threw: boolean;
  readonly value?: unknown;
}

const hasOwn = Object.prototype.hasOwnProperty;

// ---------- independent reference model: plain arrays and naive scans ----------

function localRank(value: Scalar): number {
  if (value === null) return 1;
  if (typeof value === "boolean") return 2;
  if (typeof value === "number") return 3;
  return 4;
}

function localCompareScalars(a: Scalar, b: Scalar): number {
  const rankA = localRank(a);
  const rankB = localRank(b);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA === 1) return 0;
  if (rankA === 2) {
    if (a === b) return 0;
    return a === false ? -1 : 1;
  }
  if (rankA === 3) {
    return (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
  }
  return (a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0;
}

function localCompareKeys(a: Key, b: Key): number {
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function localCompareField(a: RangeRow, b: RangeRow, field: string): number {
  const aHas = hasOwn.call(a, field);
  const bHas = hasOwn.call(b, field);
  if (!aHas && !bHas) return 0;
  if (!aHas) return -1;
  if (!bHas) return 1;
  return localCompareScalars(a[field]!, b[field]!);
}

function localMatchesBounds(row: RangeRow, field: string, bounds: BoundsValues): boolean {
  if (!hasOwn.call(row, field)) return false;
  const value = row[field]!;
  if (bounds.gt !== undefined && localCompareScalars(value, bounds.gt) <= 0) return false;
  if (bounds.gte !== undefined && localCompareScalars(value, bounds.gte) < 0) return false;
  if (bounds.lt !== undefined && localCompareScalars(value, bounds.lt) >= 0) return false;
  if (bounds.lte !== undefined && localCompareScalars(value, bounds.lte) > 0) return false;
  return true;
}

function copyRow(row: RangeRow): RangeRow {
  return { ...row } as RangeRow;
}

export class ModelCollection {
  rows: RangeRow[] = [];

  insert(record: RangeRow): void {
    if (this.rows.some((row) => row.id === record.id)) {
      throw new Error("model: duplicate key");
    }
    this.rows.push(copyRow(record));
  }

  update(id: Key, patch: Record<string, Scalar>): boolean {
    const index = this.rows.findIndex((row) => row.id === id);
    if (index < 0) return false;
    this.rows[index] = { ...this.rows[index]!, ...patch } as RangeRow;
    return true;
  }

  delete(id: Key): boolean {
    const index = this.rows.findIndex((row) => row.id === id);
    if (index < 0) return false;
    this.rows.splice(index, 1);
    return true;
  }

  query(spec: RangeQuerySpec): RangeRow[] {
    let rows = this.rows.filter((row) =>
      spec.wheres.every((conditions) =>
        Object.entries(conditions).every(
          ([field, value]) => hasOwn.call(row, field) && row[field] === value,
        ),
      ),
    );
    rows = rows.filter((row) =>
      spec.ranges.every((range) => localMatchesBounds(row, range.field, range.bounds)),
    );
    const order = spec.order;
    if (order !== undefined) {
      rows = [...rows].sort((a, b) => {
        const primary = localCompareField(a, b, order.field);
        if (primary !== 0) {
          return order.direction === "asc" ? primary : -primary;
        }
        return localCompareKeys(a.id, b.id);
      });
    }
    if (spec.limit !== undefined && spec.limit < rows.length) {
      rows = rows.slice(0, spec.limit);
    }
    return rows.map(copyRow);
  }
}

class ModelDatabase {
  readonly orders = new ModelCollection();
  readonly stock = new ModelCollection();

  collection(name: CollectionName): ModelCollection {
    return name === "orders" ? this.orders : this.stock;
  }

  snapshot(): ReadonlyMap<CollectionName, RangeRow[]> {
    return new Map<CollectionName, RangeRow[]>([
      ["orders", [...this.orders.rows]],
      ["stock", [...this.stock.rows]],
    ]);
  }

  restore(snapshot: ReadonlyMap<CollectionName, RangeRow[]>): void {
    this.orders.rows = [...snapshot.get("orders")!];
    this.stock.rows = [...snapshot.get("stock")!];
  }
}

// ---------- actual public API helpers ----------

const testCollections = new Map<CollectionName, Collection<RangeRow>>();

function actualCollection(name: CollectionName): Collection<RangeRow> {
  const collection = testCollections.get(name);
  if (collection === undefined) throw new Error(`missing test collection "${name}"`);
  return collection;
}

function buildQuery(
  collection: Collection<RangeRow>,
  spec: RangeQuerySpec,
): Query<RangeRow> {
  const first = spec.wheres[0] ?? {};
  let query = collection.where(first);
  for (let index = 1; index < spec.wheres.length; index += 1) {
    query = query.where(spec.wheres[index]!);
  }
  for (const range of spec.ranges) {
    query = query.range(range.field, range.bounds);
  }
  if (spec.order !== undefined) {
    query = query.orderBy(spec.order.field, spec.order.direction);
  }
  if (spec.limit !== undefined) {
    query = query.limit(spec.limit);
  }
  return query;
}

function capture(fn: () => unknown): Outcome {
  try {
    return { threw: false, value: fn() };
  } catch {
    return { threw: true };
  }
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
    if (!hasOwn.call(right, key) || !deepEqual(left[key], right[key])) return false;
  }
  return true;
}

function describe(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    typeof item === "bigint" ? `${item}n` : item,
  ) ?? String(value);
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
      "Range differential mismatch",
      `seed: ${seed}`,
      `step: ${step}`,
      label,
      `expected: ${describe(expected)}`,
      `actual: ${describe(actual)}`,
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

function sameOutcome(
  seed: number,
  step: number,
  label: string,
  expected: Outcome,
  actual: Outcome,
): void {
  if (expected.threw !== actual.threw) {
    mismatch(seed, step, label, expected, actual);
  }
  if (!expected.threw) {
    same(seed, step, label, expected.value, actual.value);
  }
}

function runActualQuery(spec: RangeQuerySpec): Outcome {
  return capture(() => buildQuery(actualCollection(spec.collection), spec).exec());
}

function compareQuery(
  model: ModelDatabase,
  spec: RangeQuerySpec,
  seed: number,
  step: number,
): void {
  const expected = model.collection(spec.collection).query(spec);
  const order = spec.order;
  const eligible = spec.ranges.length > 0 &&
    order !== undefined &&
    spec.ranges.some((range) => range.field === order.field);
  const indexedBefore = rangeIndexStats.indexedQueries;
  const indexedScanBefore = rangeIndexStats.fullScanQueries;
  setRangeIndexEnabled(true);
  const indexed = runActualQuery(spec);
  const indexedDelta = rangeIndexStats.indexedQueries - indexedBefore;
  const indexedScanDelta = rangeIndexStats.fullScanQueries - indexedScanBefore;

  const scanBefore = rangeIndexStats.fullScanQueries;
  setRangeIndexEnabled(false);
  const scanned = runActualQuery(spec);
  const scanDelta = rangeIndexStats.fullScanQueries - scanBefore;
  setRangeIndexEnabled(true);

  sameOutcome(seed, step, `indexed ${spec.collection}`, { threw: false, value: expected }, indexed);
  sameOutcome(
    seed,
    step,
    `full scan ${spec.collection}`,
    { threw: false, value: expected },
    scanned,
  );
  const label = describe(spec);
  same(seed, step, `indexed path selection ${label}`, eligible ? 1 : 0, indexedDelta);
  same(
    seed,
    step,
    `enabled full-scan path selection ${label}`,
    spec.ranges.length > 0 && !eligible ? 1 : 0,
    indexedScanDelta,
  );
  same(
    seed,
    step,
    `disabled path selection ${label}`,
    spec.ranges.length > 0 ? 1 : 0,
    scanDelta,
  );
}

// ---------- generated data ----------

const RANGE_FIELDS: readonly string[] = ["amount", "mixed", "note", "id"];
const ORDER_FIELDS: readonly string[] = ["id", "amount", "mixed", "note", "status"];
const COLLECTIONS: readonly CollectionName[] = ["orders", "stock"];
const INITIAL_IDS: readonly Key[] = [0, 1, 2, 10, "1", "2", "a", "b", "k1", "k2"];
const BOUND_VALUES: readonly Scalar[] = [
  null,
  false,
  true,
  -1,
  0,
  2,
  5,
  10,
  "",
  "A",
  "B",
  "a",
  "aa",
  "z",
  "\uFFFF",
];

function makeMixed(rng: SeededRandom): Scalar | undefined {
  switch (rng.int(0, 4)) {
    case 0:
      return undefined;
    case 1:
      return null;
    case 2:
      return rng.chance(0.5);
    case 3:
      return rng.int(0, 9);
    default:
      return rng.pick(["", "A", "B", "a", "aa", "z", "\uFFFF"]);
  }
}

function makeRow(rng: SeededRandom, id: Key): RangeRow {
  const record: Record<string, Scalar> = {
    id,
    status: rng.chance(0.5) ? "pending" : "done",
    amount: rng.int(0, 9),
  };
  const mixed = makeMixed(rng);
  if (mixed !== undefined) record.mixed = mixed;
  switch (rng.int(0, 3)) {
    case 1:
      record.note = null;
      break;
    case 2:
      record.note = rng.pick(["n1", "n2", "", "N"]);
      break;
    default:
      break;
  }
  return record as RangeRow;
}

function makePatch(rng: SeededRandom): Record<string, Scalar> {
  const patch: Record<string, Scalar> = {};
  if (rng.chance(0.8)) patch.status = rng.chance(0.5) ? "pending" : "done";
  if (rng.chance(0.85)) patch.amount = rng.int(0, 12);
  if (rng.chance(0.7)) {
    const mixed = makeMixed(rng);
    if (mixed !== undefined) patch.mixed = mixed;
    else if (rng.chance(0.3)) patch.mixed = rng.int(0, 9);
  }
  if (rng.chance(0.6)) {
    switch (rng.int(0, 2)) {
      case 1:
        patch.note = null;
        break;
      case 2:
        patch.note = rng.pick(["n1", "n2", "", "N"]);
        break;
      default:
        break;
    }
  }
  return patch;
}

function makeBounds(rng: SeededRandom): Range<Scalar> {
  const lower = rng.int(0, 2);
  const lowerValue = rng.pick(BOUND_VALUES);
  const upper = rng.int(0, 2);
  const upperValue = rng.pick(BOUND_VALUES);
  const lowerPart = lower === 1
    ? ({ gt: lowerValue } as const)
    : lower === 2
      ? ({ gte: lowerValue } as const)
      : undefined;
  const upperPart = upper === 1
    ? ({ lt: upperValue } as const)
    : upper === 2
      ? ({ lte: upperValue } as const)
      : undefined;
  if (lowerPart !== undefined && upperPart !== undefined) {
    return { ...lowerPart, ...upperPart };
  }
  if (lowerPart !== undefined) return lowerPart;
  if (upperPart !== undefined) return upperPart;
  return { gte: lowerValue };
}

function makeConditions(rng: SeededRandom): Record<string, Scalar> {
  switch (rng.int(0, 8)) {
    case 0:
      return {};
    case 1:
      return { status: "pending" };
    case 2:
      return { status: "done" };
    case 3:
      return { amount: rng.int(0, 9) };
    case 4:
      return { mixed: null };
    case 5:
      return { mixed: rng.chance(0.5) };
    case 6:
      return { note: null };
    case 7:
      return { status: "pending", amount: rng.int(0, 9) };
    default:
      return { ["__missing__"]: rng.pick(["x", 1, null]) };
  }
}

function makeQuery(rng: SeededRandom): RangeQuerySpec {
  const collection = rng.pick(COLLECTIONS);
  const wheres: Array<Record<string, Scalar>> = [];
  if (rng.chance(0.55)) wheres.push(makeConditions(rng));
  if (rng.chance(0.2)) wheres.push(makeConditions(rng));
  const ranges: Array<{ field: string; bounds: Range<Scalar> }> = [];
  const rangeCount = rng.int(0, 2);
  for (let index = 0; index < rangeCount; index += 1) {
    ranges.push({ field: rng.pick(RANGE_FIELDS), bounds: makeBounds(rng) });
  }
  const spec: {
    collection: CollectionName;
    wheres: Array<Record<string, Scalar>>;
    ranges: Array<{ field: string; bounds: Range<Scalar> }>;
    order?: { field: string; direction: "asc" | "desc" };
    limit?: number;
  } = { collection, wheres, ranges };
  if (rng.chance(0.72)) {
    const field = rng.chance(0.7) && ranges.length > 0
      ? ranges[ranges.length - 1]!.field
      : rng.pick(ORDER_FIELDS);
    spec.order = { field, direction: rng.chance(0.5) ? "asc" : "desc" };
  }
  if (rng.chance(0.45)) spec.limit = rng.int(0, 8);
  return spec;
}

const PROBES: readonly RangeQuerySpec[] = [
  {
    collection: "orders",
    wheres: [],
    ranges: [{ field: "amount", bounds: { gte: 3, lt: 8 } }],
    order: { field: "amount", direction: "asc" },
    limit: 5,
  },
  {
    collection: "orders",
    wheres: [],
    ranges: [{ field: "mixed", bounds: { gt: null } }],
    order: { field: "mixed", direction: "desc" },
  },
  {
    collection: "orders",
    wheres: [{ status: "pending" }],
    ranges: [{ field: "note", bounds: { lte: "n1" } }],
    order: { field: "note", direction: "asc" },
  },
  {
    collection: "stock",
    wheres: [],
    ranges: [{ field: "id", bounds: { gte: 2, lt: "b" } }],
    order: { field: "id", direction: "asc" },
  },
  {
    collection: "orders",
    wheres: [],
    ranges: [{ field: "amount", bounds: { gt: 4 } }],
  },
  {
    collection: "stock",
    wheres: [],
    ranges: [
      { field: "amount", bounds: { gte: 2 } },
      { field: "mixed", bounds: { lt: "z" } },
    ],
    order: { field: "amount", direction: "desc" },
    limit: 4,
  },
  {
    collection: "orders",
    wheres: [],
    ranges: [{ field: "mixed", bounds: { lte: "z" } }],
    order: { field: "mixed", direction: "asc" },
  },
];

function warmIndexes(model: ModelDatabase, seed: number): void {
  for (const name of COLLECTIONS) {
    for (const field of RANGE_FIELDS) {
      const spec: RangeQuerySpec = {
        collection: name,
        wheres: [],
        ranges: [{ field, bounds: { gte: null } }],
        order: { field, direction: "asc" },
      };
      compareQuery(model, spec, seed, -1);
    }
  }
}

function checkState(model: ModelDatabase, seed: number, step: number): void {
  for (const name of COLLECTIONS) {
    const actual = capture(() => actualCollection(name).where({}).exec());
    const expected = model.collection(name).rows.map(copyRow);
    sameOutcome(seed, step, `${name} state`, { threw: false, value: expected }, actual);
  }
  for (const probe of PROBES) compareQuery(model, probe, seed, step);
}

// ---------- operations ----------

type WriteOp =
  | { readonly kind: "insert"; readonly collection: CollectionName; readonly record: RangeRow }
  | {
      readonly kind: "update";
      readonly collection: CollectionName;
      readonly id: Key;
      readonly patch: Record<string, Scalar>;
    }
  | { readonly kind: "delete"; readonly collection: CollectionName; readonly id: Key };

function applyActual(op: WriteOp): Outcome {
  return capture(() => {
    const collection = actualCollection(op.collection);
    switch (op.kind) {
      case "insert":
        return collection.insert(op.record);
      case "update":
        return collection.update(op.id, op.patch);
      case "delete":
        return collection.delete(op.id);
    }
  });
}

function applyModel(model: ModelDatabase, op: WriteOp): Outcome {
  return capture(() => {
    const collection = model.collection(op.collection);
    switch (op.kind) {
      case "insert":
        return collection.insert(op.record);
      case "update":
        return collection.update(op.id, op.patch);
      case "delete":
        return collection.delete(op.id);
    }
  });
}

type BatchOperation = WriteOp;

function makeBatch(rng: SeededRandom): {
  readonly ops: readonly BatchOperation[];
  readonly abort: boolean;
} {
  const ops: BatchOperation[] = [];
  const count = rng.int(1, 4);
  for (let index = 0; index < count; index += 1) {
    const collection = rng.pick(COLLECTIONS);
    const id = rng.pick(INITIAL_IDS);
    const roll = rng.int(0, 2);
    if (roll === 0) {
      ops.push({ kind: "insert", collection, record: makeRow(rng, id) });
    } else if (roll === 1) {
      ops.push({ kind: "update", collection, id, patch: makePatch(rng) });
    } else {
      ops.push({ kind: "delete", collection, id });
    }
  }
  return { ops, abort: rng.chance(0.4) };
}

function runBatch(
  db: Database,
  model: ModelDatabase,
  ops: readonly BatchOperation[],
  abort: boolean,
  seed: number,
  step: number,
): boolean {
  const snapshot = model.snapshot();
  let aborted = abort;
  try {
    for (const op of ops) {
      const outcome = applyModel(model, op);
      if (outcome.threw) {
        aborted = true;
        break;
      }
    }
    if (abort) throw new Error("synthetic batch abort");
  } catch {
    aborted = true;
  }
  if (aborted) model.restore(snapshot);

  const actual = capture(() =>
    db.batch((tx) => {
      for (const op of ops) {
        const target = tx.collection<RangeRow>(op.collection);
        switch (op.kind) {
          case "insert":
            target.insert(op.record);
            break;
          case "update":
            target.update(op.id, op.patch);
            break;
          case "delete":
            target.delete(op.id);
            break;
        }
      }
      if (abort) throw new Error("synthetic batch abort");
    }),
  );
  if (actual.threw !== aborted) {
    mismatch(seed, step, "batch outcome", { aborted }, actual);
  }
  return aborted;
}

export interface RangeDifferentialSummary {
  readonly seed: number;
  readonly steps: number;
  readonly probes: number;
  readonly queries: number;
  readonly batches: number;
  readonly aborts: number;
  readonly builds: number;
  readonly indexedQueries: number;
  readonly fullScanQueries: number;
}

export const RANGE_SEEDS: readonly number[] = [3, 14, 20261203];
export const RANGE_STEPS = 220;

export function runRangeDifferential(
  seed: number,
  steps = RANGE_STEPS,
): RangeDifferentialSummary {
  resetRangeIndexStats();
  setRangeIndexEnabled(true);
  const db = createDb();
  const orders = db.createCollection<RangeRow>("orders");
  const stock = db.createCollection<RangeRow>("stock");
  testCollections.set("orders", orders);
  testCollections.set("stock", stock);
  const model = new ModelDatabase();

  try {
    const rng = new SeededRandom(seed);
    for (let index = 0; index < INITIAL_IDS.length; index += 1) {
      for (const name of COLLECTIONS) {
        const record = makeRow(rng, INITIAL_IDS[index]!);
        sameOutcome(
          seed,
          -1,
          `initial insert ${name}`,
          applyModel(model, { kind: "insert", collection: name, record }),
          applyActual({ kind: "insert", collection: name, record }),
        );
      }
    }
    sameOutcome(
      seed,
      -1,
      "initial duplicate insert",
      applyModel(model, {
        kind: "insert",
        collection: "orders",
        record: makeRow(rng, INITIAL_IDS[0]!),
      }),
      applyActual({
        kind: "insert",
        collection: "orders",
        record: makeRow(rng, INITIAL_IDS[0]!),
      }),
    );
    checkState(model, seed, -1);
    warmIndexes(model, seed);
    const buildsAfterWarmup = rangeIndexStats.builds;
    if (buildsAfterWarmup !== COLLECTIONS.length * RANGE_FIELDS.length) {
      const expectedBuilds = COLLECTIONS.length * RANGE_FIELDS.length;
      throw new Error(
        `Range differential seed ${seed}: expected ${expectedBuilds} ` +
          `index builds, got ${buildsAfterWarmup}`,
      );
    }

    let queries = 0;
    let batches = 0;
    let aborts = 0;

    for (let step = 0; step < steps; step += 1) {
      const roll = rng.int(0, 99);
      if (roll < 18) {
        const name = rng.pick(COLLECTIONS);
        const id = rng.chance(0.18) ? rng.pick(INITIAL_IDS) : `${name}-${step}`;
        const op: WriteOp = { kind: "insert", collection: name, record: makeRow(rng, id) };
        sameOutcome(seed, step, "insert", applyModel(model, op), applyActual(op));
      } else if (roll < 40) {
        const op: WriteOp = {
          kind: "update",
          collection: rng.pick(COLLECTIONS),
          id: rng.pick(INITIAL_IDS),
          patch: makePatch(rng),
        };
        sameOutcome(seed, step, "update", applyModel(model, op), applyActual(op));
      } else if (roll < 54) {
        const op: WriteOp = {
          kind: "delete",
          collection: rng.pick(COLLECTIONS),
          id: rng.pick(INITIAL_IDS),
        };
        sameOutcome(seed, step, "delete", applyModel(model, op), applyActual(op));
      } else if (roll < 66) {
        const name = rng.pick(COLLECTIONS);
        const id = rng.pick(INITIAL_IDS);
        const remove: WriteOp = { kind: "delete", collection: name, id };
        sameOutcome(seed, step, "reinsert delete", applyModel(model, remove), applyActual(remove));
        const insert: WriteOp = { kind: "insert", collection: name, record: makeRow(rng, id) };
        sameOutcome(seed, step, "reinsert insert", applyModel(model, insert), applyActual(insert));
      } else if (roll < 78) {
        const batch = makeBatch(rng);
        const aborted = runBatch(db, model, batch.ops, batch.abort, seed, step);
        batches += 1;
        if (aborted) aborts += 1;
      }

      if (roll >= 78 || rng.chance(0.35)) {
        const spec = makeQuery(rng);
        compareQuery(model, spec, seed, step);
        queries += 1;
      }

      checkState(model, seed, step);
      if (rangeIndexStats.builds !== buildsAfterWarmup) {
        throw new Error(
          `Range differential seed ${seed} step ${step}: ` +
            `index rebuilt (${rangeIndexStats.builds} builds)`,
        );
      }
    }

    const result: RangeDifferentialSummary = {
      seed,
      steps,
      probes: PROBES.length,
      queries,
      batches,
      aborts,
      builds: rangeIndexStats.builds,
      indexedQueries: rangeIndexStats.indexedQueries,
      fullScanQueries: rangeIndexStats.fullScanQueries,
    };
    if (result.builds !== buildsAfterWarmup) {
      throw new Error(`Range differential seed ${seed}: unexpected rebuilds`);
    }
    if (result.indexedQueries === 0 || result.fullScanQueries === 0) {
      throw new Error(`Range differential seed ${seed}: both query paths must run`);
    }
    return result;
  } finally {
    setRangeIndexEnabled(true);
    testCollections.clear();
  }
}

import { createDb, type Collection, type Key } from "../../src/index.js";

interface BackfillOrder {
  readonly id: Key;
  readonly amount: number;
  readonly status: "pending" | "done";
}

type BackfillPatch = Partial<Omit<BackfillOrder, "id">>;

export interface BackfillSummary {
  readonly orders: number;
  readonly topLimit: number;
  readonly stages: number;
}

function compareKeys(a: Key, b: Key): number {
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function idsOf(rows: ReadonlyArray<{ readonly id: Key }>): Key[] {
  return rows.map((row) => row.id);
}

function assertSameKeys(actual: readonly Key[], expected: readonly Key[], label: string): void {
  if (actual.length !== expected.length) {
    throw new Error(`${label}: expected ${expected.length} rows, got ${actual.length}`);
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (actual[index] !== expected[index]) {
      throw new Error(
        `${label}: key mismatch at ${index}; expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
      );
    }
  }
}

function sortedPending(reference: readonly BackfillOrder[]): BackfillOrder[] {
  return reference
    .filter((order) => order.status === "pending")
    .slice()
    .sort((a, b) => {
      if (a.amount !== b.amount) return b.amount - a.amount;
      return compareKeys(a.id, b.id);
    });
}

function referenceTopIds(reference: readonly BackfillOrder[]): Key[] {
  return sortedPending(reference).slice(0, 50).map((order) => order.id);
}

function topQuery(collection: Collection<BackfillOrder>): BackfillOrder[] {
  return collection
    .where({ status: "pending" })
    .orderBy("amount", "desc")
    .limit(50)
    .exec();
}

function verifyTop(
  collection: Collection<BackfillOrder>,
  reference: readonly BackfillOrder[],
  stage: string,
): Key[] {
  const rows = topQuery(collection);
  if (rows.length !== 50) {
    throw new Error(`${stage}: expected 50 rows, got ${rows.length}`);
  }
  const actual = idsOf(rows);
  assertSameKeys(actual, referenceTopIds(reference), stage);
  return actual;
}

function referenceInsert(reference: BackfillOrder[], order: BackfillOrder): void {
  if (reference.some((candidate) => candidate.id === order.id)) {
    throw new Error("Reference model: duplicate key");
  }
  reference.push({ ...order });
}

function referenceUpdate(
  reference: BackfillOrder[],
  id: Key,
  patch: BackfillPatch,
): boolean {
  const index = reference.findIndex((order) => order.id === id);
  if (index < 0) return false;
  reference[index] = { ...reference[index]!, ...patch };
  return true;
}

function referenceDelete(reference: BackfillOrder[], id: Key): boolean {
  const index = reference.findIndex((order) => order.id === id);
  if (index < 0) return false;
  reference.splice(index, 1);
  return true;
}

function expectThrow(fn: () => unknown, label: string): void {
  try {
    fn();
  } catch {
    return;
  }
  throw new Error(`${label}: expected the write to throw`);
}

function makeOrders(): BackfillOrder[] {
  const orders: BackfillOrder[] = [];
  for (let index = 0; index < 120; index += 1) {
    orders.push({
      id: index % 2 === 0 ? index / 2 + 1 : `o${(index - 1) / 2 + 1}`,
      amount: (index * 17) % 37,
      status: "pending",
    });
  }
  return orders;
}

export function runBackfillScenario(): BackfillSummary {
  const collection = createDb().createCollection<BackfillOrder>("orders");
  const reference: BackfillOrder[] = [];

  for (const order of makeOrders()) {
    collection.insert(order);
    referenceInsert(reference, order);
  }
  verifyTop(collection, reference, "initial top 50");

  const before = sortedPending(reference);
  const victim = before[49]!;
  if (collection.update(victim.id, { status: "done" }) !== true) {
    throw new Error("marking a top-50 order done was not a hit");
  }
  referenceUpdate(reference, victim.id, { status: "done" });
  const afterMark = verifyTop(collection, reference, "after marking a top-50 order done");
  for (let index = 0; index < 49; index += 1) {
    if (afterMark[index] !== before[index]!.id) {
      throw new Error(`marking done changed stable order at ${index}`);
    }
  }
  if (afterMark[49] !== before[50]!.id) {
    throw new Error("the 51st order did not backfill at the last top-50 position");
  }

  const leaving = sortedPending(reference)[20]!;
  if (collection.update(leaving.id, { amount: -1 }) !== true) {
    throw new Error("sort-key update was not a hit");
  }
  referenceUpdate(reference, leaving.id, { amount: -1 });
  const afterLeave = verifyTop(collection, reference, "after a sort-key update leaves");
  if (afterLeave.includes(leaving.id)) {
    throw new Error("a record with a low sort key remained in the top 50");
  }

  const deleted = sortedPending(reference)[0]!;
  if (collection.delete(deleted.id) !== true) {
    throw new Error("deleting a top-50 order was not a hit");
  }
  referenceDelete(reference, deleted.id);
  const afterDelete = verifyTop(collection, reference, "after deleting a top-50 order");
  if (afterDelete.includes(deleted.id)) {
    throw new Error("a deleted order remained visible");
  }

  const moved = sortedPending(reference)[10]!;
  if (collection.delete(moved.id) !== true) {
    throw new Error("deleting the moved order was not a hit");
  }
  referenceDelete(reference, moved.id);
  const movedOrder: BackfillOrder = { ...moved, amount: 10_000, status: "pending" };
  collection.insert(movedOrder);
  referenceInsert(reference, movedOrder);
  const afterReinsert = verifyTop(collection, reference, "after delete and reinsert");
  if (afterReinsert[0] !== moved.id) {
    throw new Error("the reinserted order did not take the new sort position");
  }

  const nonMatching = collection.where({ status: "done", amount: -999 }).exec();
  const expectedNonMatching = reference.filter(
    (order) => order.status === "done" && order.amount === -999,
  );
  assertSameKeys(idsOf(nonMatching), idsOf(expectedNonMatching), "non-matching condition");

  const duplicate = reference[0]!;
  expectThrow(() => collection.insert({ ...duplicate }), "duplicate insert");
  verifyTop(collection, reference, "after a duplicate insert");

  const noOp = reference.find((order) => order.status === "pending")!;
  if (collection.update(noOp.id, { status: "pending" }) !== true) {
    throw new Error("no-op update was not a hit");
  }
  referenceUpdate(reference, noOp.id, { status: "pending" });
  verifyTop(collection, reference, "after a no-op update");

  if (collection.update("missing", { status: "done" }) !== false) {
    throw new Error("missing update reported a hit");
  }
  if (referenceUpdate(reference, "missing", { status: "done" }) !== false) {
    throw new Error("reference missing update reported a hit");
  }
  if (collection.delete("missing") !== false) {
    throw new Error("missing delete reported a hit");
  }
  if (referenceDelete(reference, "missing") !== false) {
    throw new Error("reference missing delete reported a hit");
  }
  verifyTop(collection, reference, "after failed duplicate and no-op writes");

  const finalRows = collection.where({}).exec();
  assertSameKeys(
    idsOf(finalRows),
    idsOf(reference),
    "final insertion-order state",
  );

  return { orders: 120, topLimit: 50, stages: 8 };
}

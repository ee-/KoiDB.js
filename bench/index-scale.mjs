// Equality-index scale probe. Run in a fresh process:
//   node --expose-gc bench/index-scale.mjs 1000 scan
//   node --expose-gc bench/index-scale.mjs 10000 indexed --gate
//   node --expose-gc bench/index-scale.mjs 10000 commit
import assert from "node:assert/strict";
import { createDb } from "../dist/index.js";

const entities = Number(process.argv[2]);
assert.ok([1000, 10000].includes(entities), "entities must be 1000 or 10000");
const mode = process.argv[3] ?? "scan";
assert.ok(["scan", "indexed", "commit"].includes(mode), "mode must be scan, indexed, or commit");
const gate = process.argv.includes("--gate");

const snapshot = Array.from({ length: 8 * entities }, (_, id) => ({
  id,
  projectId: id % entities,
  nodeCode: Math.floor(id / entities),
  status: id % 5 === 0 ? "closed" : "open",
  amount: id * 2,
  note: "snapshot",
}));
const changes = Array.from({ length: 3 * entities }, (_, offset) => {
  const id = 100_000 + offset;
  return {
    id,
    projectId: offset % entities,
    reverts: offset % 1000 === 0,
    status: "change",
    amount: id,
    note: "change",
  };
});
const tail = [
  Array.from({ length: 2 * entities }, (_, id) => ({ id, value: id })),
  Array.from({ length: 2 * entities }, (_, id) => ({ id, value: id })),
  Array.from({ length: entities }, (_, id) => ({ id, value: id })),
];

globalThis.fixture = { snapshot, changes, tail };
const db = createDb();
const snapshotCollection = db.createCollection("snapshot");
const changesCollection = db.createCollection("changes");
tail.forEach((_, index) => db.createCollection(`tail${index}`));

function quantile(sorted, fraction) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
}

function ids(rows) {
  return rows.map((row) => row.id);
}

function timeQuery(collection, conditions) {
  let sink = 0;
  for (let index = 0; index < 50; index += 1) {
    sink ^= collection.where(conditions).exec().length;
  }
  const times = [];
  for (let index = 0; index < 500; index += 1) {
    const start = performance.now();
    const rows = collection.where(conditions).exec();
    times.push(performance.now() - start);
    sink ^= rows.length;
  }
  globalThis.sink = sink;
  times.sort((a, b) => a - b);
  return { p50: quantile(times, 0.5), p95: quantile(times, 0.95) };
}

function scanIds(collection, conditions) {
  return ids(collection.where(conditions).exec());
}

const projectId = Math.floor(entities / 2);
const queryCases = [
  {
    name: "projectId",
    collection: () => snapshotCollection,
    conditions: { projectId },
  },
  {
    name: "projectId+nodeCode",
    collection: () => snapshotCollection,
    conditions: { projectId, nodeCode: 3 },
  },
  {
    name: "reverts",
    collection: () => changesCollection,
    conditions: { reverts: true },
  },
];
global.gc();
const before = process.memoryUsage().heapUsed;
const hydrateStart = performance.now();
db.batch((tx) => {
  const snapshotTarget = tx.collection("snapshot");
  for (const row of snapshot) snapshotTarget.insert(row);
  const changesTarget = tx.collection("changes");
  for (const row of changes) changesTarget.insert(row);
  tail.forEach((rows, index) => {
    const target = tx.collection(`tail${index}`);
    for (const row of rows) target.insert(row);
  });
});
const hydrateMs = performance.now() - hydrateStart;
global.gc();
const baseHeapMB = (process.memoryUsage().heapUsed - before) / 1e6;
const expected = new Map();
for (const item of queryCases) {
  expected.set(item.name, scanIds(item.collection(), item.conditions));
}
let indexBuildMs = 0;
let totalHeapMB = baseHeapMB;

if (mode !== "scan") {
  const buildStart = performance.now();
  snapshotCollection.createIndex(["projectId"]);
  snapshotCollection.createIndex(["projectId", "nodeCode"]);
  snapshotCollection.createIndex(["status", "projectId", "nodeCode"]);
  changesCollection.createIndex(["reverts"]);
  indexBuildMs = performance.now() - buildStart;
  global.gc();
  totalHeapMB = (process.memoryUsage().heapUsed - before) / 1e6;
}

const queries = {};
for (const item of queryCases) {
  const collection = item.collection();
  const timing = timeQuery(collection, item.conditions);
  assert.deepEqual(scanIds(collection, item.conditions), expected.get(item.name));
  queries[item.name] = {
    matches: expected.get(item.name).length,
    p50: timing.p50,
    p95: timing.p95,
  };
}

let events = 0;
let stopCommits;
let nextId = 8 * entities;
let batchId = 0;

function runBatch() {
  const id = nextId + batchId;
  batchId += 1;
  const start = performance.now();
  db.batch((tx) => {
    const target = tx.collection("snapshot");
    assert.equal(target.update(0, { amount: id }), true);
    target.insert({
      id,
      projectId: id % entities,
      nodeCode: 0,
      status: "open",
      amount: id,
      note: "batch",
    });
  });
  return performance.now() - start;
}

function measureBatches() {
  const times = [];
  for (let iteration = 0; iteration < 250; iteration += 1) {
    const elapsed = runBatch();
    if (iteration >= 50) times.push(elapsed);
  }
  times.sort((a, b) => a - b);
  return { p50: quantile(times, 0.5), p95: quantile(times, 0.95) };
}

let withoutListener;
let withListener;
if (mode === "commit") {
  withoutListener = measureBatches();
  stopCommits = db.onCommit(() => {
    events += 1;
  });
  withListener = measureBatches();
  stopCommits();
  assert.equal(events, 250, `expected one event per batch, got ${events}`);
} else {
  withListener = measureBatches();
}

const batchP50 = withListener.p50;
const batchP95 = withListener.p95;
const batchNoListenerP50 = withoutListener?.p50 ?? null;
const batchNoListenerP95 = withoutListener?.p95 ?? null;
const commitOverheadP50 = withoutListener === undefined ? null : batchP50 - withoutListener.p50;
const commitOverheadP95 = withoutListener === undefined ? null : batchP95 - withoutListener.p95;

// After indexed-field writes, compare every query with a forced full scan.
if (mode !== "scan") {
  const { setEqualityIndexEnabled } = await import("../dist/equality-index.js");
  snapshotCollection.update(1, { nodeCode: 7 });
  snapshotCollection.update(2, { projectId: 99_999 });
  for (const item of queryCases) {
    const collection = item.collection();
    const indexed = scanIds(collection, item.conditions);
    setEqualityIndexEnabled(false);
    try {
      assert.deepEqual(indexed, scanIds(collection, item.conditions));
    } finally {
      setEqualityIndexEnabled(true);
    }
  }
}

const result = {
  entities,
  rows: 16 * entities,
  mode,
  hydrateMs,
  indexBuildMs,
  totalHydrationMs: hydrateMs + indexBuildMs,
  baseHeapMB,
  totalHeapMB,
  indexHeapMB: totalHeapMB - baseHeapMB,
  queries,
  batchP50,
  batchP95,
  batchNoListenerP50,
  batchNoListenerP95,
  commitOverheadP50,
  commitOverheadP95,
  events,
};
console.log(JSON.stringify(result));

if (gate) {
  assert.ok(mode === "indexed" || mode === "commit");
  assert.ok(result.totalHeapMB <= 28, `heap ${result.totalHeapMB.toFixed(2)} MB > 28 MB`);
  assert.ok(result.totalHydrationMs <= 200, `hydration ${result.totalHydrationMs.toFixed(2)} ms > 200 ms`);
  assert.ok(queries.projectId.p95 < 0.10, `projectId p95 ${queries.projectId.p95} >= 0.10 ms`);
  assert.ok(
    queries["projectId+nodeCode"].p95 < 0.05,
    `projectId+nodeCode p95 ${queries["projectId+nodeCode"].p95} >= 0.05 ms`,
  );
  assert.ok(queries.reverts.p95 < 0.05, `reverts p95 ${queries.reverts.p95} >= 0.05 ms`);
  assert.ok(batchP95 <= 0.15, `batch p95 ${batchP95} > 0.15 ms`);
  if (mode === "commit") {
    assert.ok(
      commitOverheadP95 < 0.02,
      `commit listener P95 overhead ${commitOverheadP95} >= 0.02 ms`,
    );
  }
}

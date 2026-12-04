// Run each size and engine in a fresh Node process with --expose-gc.
import { writeHeapSnapshot } from "node:v8";
import assert from "node:assert/strict";
import { createDb } from "../dist/index.js";

const entities = Number(process.argv[2]);
assert.ok([1000, 10000].includes(entities));
const mapOnly = process.argv[3] === "map";
const input = [1, 8, 3, 2, 2].map((factor) =>
  Array.from({ length: factor * entities }, (_, id) => ({
    id, projectId: id % entities, code: id % 8, status: "open", amount: id * 2,
  })),
);
const db = createDb();
const maps = input.map(() => new Map());
const names = input.map((_, i) => String(i));
for (const name of names) db.createCollection(name);
// Keep the input live across both collections so heap delta measures storage.
globalThis.fixture = input;
globalThis.storage = mapOnly ? maps : db;
global.gc();
const before = process.memoryUsage().heapUsed;
const profile = process.env.BATCH_HEAP_PREFIX;
if (profile) writeHeapSnapshot(profile + "-before.heapsnapshot");
const start = performance.now();
if (mapOnly) {
  input.forEach((rows, i) => {
    for (const row of rows) maps[i].set(row.id, row);
  });
} else {
  db.batch(tx => input.forEach((rows, i) => {
    const table = tx.collection(names[i]);
    for (const row of rows) table.insert(row);
  }));
}
const hydrateMs = performance.now() - start;
global.gc();
const heapMB = (process.memoryUsage().heapUsed - before) / 1e6;
if (profile) writeHeapSnapshot(profile + "-after.heapsnapshot");
const times = [];
for (let i = 0; i < 250; i++) {
  const id = input[1].length + i;
  const t = performance.now();
  if (mapOnly) {
    maps[1].set(0, { ...maps[1].get(0), amount: id });
    maps[1].set(id, { id });
  } else {
    db.batch(tx => {
      const table = tx.collection("1");
      assert.equal(table.update(0, { amount: id }), true);
      table.insert({ id });
    });
  }
  if (i >= 50) times.push(performance.now() - t);
}
times.sort((a, b) => a - b);
const p50 = times[99], p95 = times[189];
console.log(JSON.stringify({ entities, mapOnly, hydrateMs, heapMB, p50, p95 }));
if (entities === 10000 && !mapOnly && process.argv.includes("--gate")) {
  assert.ok(hydrateMs <= 60 && heapMB <= 20 && p50 < 0.15 && p95 < 0.30);
}

import { KoiStore } from "./implementations.js";
import { makeRows } from "./dataset.js";

// Retained memory of a fully loaded Koi store, measured as the change in live heap
// after forced GC. Node: heapUsed after global.gc(). Browser: CDP HeapProfiler.collectGarbage
// + Runtime.getHeapUsage (usedSize), supplied by the browser driver via `measure`.
export interface RetainedScale {
readonly scale: number;
readonly baselineBytes: number;
readonly loadedBytes: number;
readonly retainedBytes: number;
readonly method: "node-heapUsed-forced-gc" | "cdp-heapUsage-forced-gc";
}

export function retainedNodeScale(rows: number): RetainedScale {
const gc = (globalThis as { gc?: () => void }).gc;
if (typeof gc !== "function") throw new Error("retained memory requires node --expose-gc");
const used = (): number => {
gc();
gc();
return process.memoryUsage().heapUsed;
};
const baselineBytes = used();
const store = new KoiStore();
// Rows are streamed, not held in an array, so only the store is live at the loaded measurement.
for (const row of makeRows(rows)) store.insert(row);
const loadedBytes = used();
// Reading `store` after the measurement keeps it reachable during the forced GC above.
void store;
const retainedBytes = loadedBytes - baselineBytes;
return { scale: rows, baselineBytes, loadedBytes, retainedBytes, method: "node-heapUsed-forced-gc" };
}

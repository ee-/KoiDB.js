import { runBenchSuite } from "./core/run.js";
import { KoiStore } from "./core/implementations.js";
import { makeRows } from "./core/dataset.js";
import type { ScaleConfig } from "./core/types.js";

// Holds one loaded store so retained-memory measurement can see it while it is live.
let retainedStore: KoiStore | undefined;

window.__koiBench = (scales?: ScaleConfig[]) =>
  runBenchSuite({
    runtime: "browser",
    versions: {},
    environment: {},
    ...(scales === undefined ? {} : { scales }),
  });

window.__koiBenchRetainedBuild = (rows: number) => {
  const store = new KoiStore();
  for (const row of makeRows(rows)) store.insert(row);
  retainedStore = store;
};
window.__koiBenchRetainedRelease = () => {
  retainedStore = undefined;
};

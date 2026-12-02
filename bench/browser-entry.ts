import { runBenchSuite } from "./core/run.js";
import type { ScaleConfig } from "./core/types.js";

window.__koiBench = (scales?: ScaleConfig[]) =>
  runBenchSuite({
    runtime: "browser",
    versions: {},
    environment: {},
    ...(scales === undefined ? {} : { scales }),
  });

import { runBenchSuite } from "./core/run.js";

window.__koiBench = () =>
  runBenchSuite({
    runtime: "browser",
    versions: {},
    environment: {},
  });

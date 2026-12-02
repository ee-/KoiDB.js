import { writeFile } from "node:fs/promises";
import { arch, cpus, platform, release } from "node:os";
import { runBenchSuite } from "./core/run.js";
import type { ScaleConfig } from "./core/types.js";

// One round in one fresh process. Invoked by bench/release.ts.
const runtime = process.argv[2];
const out = process.env.KOIDB_RELEASE_OUT;
if (out === undefined) throw new Error("KOIDB_RELEASE_OUT is required");
const scales = process.env.KOIDB_RELEASE_SCALES
  ? (JSON.parse(process.env.KOIDB_RELEASE_SCALES) as ScaleConfig[])
  : undefined;
const environment = {
  os: `${platform()} ${release()}`,
  arch: arch(),
  cpu: cpus()[0]?.model ?? "unknown",
};

if (runtime === "node") {
  const result = runBenchSuite({
    runtime: "node",
    versions: { node: process.version },
    environment,
    ...(scales === undefined ? {} : { scales }),
  });
  await writeFile(out, JSON.stringify(result));
} else if (runtime === "browser") {
  // Browser rounds reuse the same static-server + Playwright launch as run-browser.ts.
  const { runBrowserRound } = await import("./run-browser-round.js");
  const result = await runBrowserRound(scales);
  await writeFile(out, JSON.stringify(result));
} else {
  throw new Error(`unknown runtime ${runtime}`);
}

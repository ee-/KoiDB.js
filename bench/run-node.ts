import { mkdir, writeFile } from "node:fs/promises";
import { arch, cpus, platform, release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBenchSuite } from "./core/run.js";
import { measureSizes } from "./size.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const resultsDirectory = join(root, "bench/results");

const suite = runBenchSuite({
  runtime: "node",
  versions: { node: process.version },
  environment: {
    os: `${platform()} ${release()}`,
    arch: arch(),
    cpu: cpus()[0]?.model ?? "unknown",
  },
});
const size = await measureSizes();
const result = {
  ...suite,
  meta: { ...suite.meta, environment: { ...suite.meta.environment, host: "same-host-sequential" } },
  size,
};

await mkdir(resultsDirectory, { recursive: true });
const file = join(resultsDirectory, "v0.1-node.json");
await writeFile(file, `${JSON.stringify(result, null, 2)}\n`);
console.log(`bench node: wrote ${file}`);
console.log(
  `bench node: ${result.pointWorkloads.length} point cases, validation checks ${result.meta.validation.checks}`,
);

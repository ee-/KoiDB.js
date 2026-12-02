import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeRelease, type ReleaseRound } from "./release-aggregate.js";
import type { BenchSuiteResult, ScaleConfig, SizeInfo } from "./core/types.js";
import { SCALES } from "./core/dataset.js";

// Usage: npm run bench:release
// Env:
//   KOIDB_RELEASE_ROUNDS   rounds per runtime (default 5, spec-compliant)
//   KOIDB_RELEASE_SMOKE=1  reduced mode: 1 round and tiny scales; not a baseline
// Each round is a separate OS process (fresh JIT and heap). Browser rounds
// run strictly one after another.

const root = fileURLToPath(new URL("..", import.meta.url));
const outDirectory = join(root, "bench/results/release");
const scratch = join(root, "bench/.tmp-release");
const smoke = process.env.KOIDB_RELEASE_SMOKE === "1";
const rounds = Number(process.env.KOIDB_RELEASE_ROUNDS ?? (smoke ? 1 : 5));
if (!Number.isInteger(rounds) || rounds < 1) throw new Error("KOIDB_RELEASE_ROUNDS must be a positive integer");
const smokeScales: ScaleConfig[] = [
  { rows: 1_000, opCount: 500, warmupOps: 50, repetitions: 1 },
  { rows: 2_000, opCount: 500, warmupOps: 50, repetitions: 1 },
];

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${args.join(" ")} exited ${code}`))));
  });
}

async function oneRound(runtime: "node" | "browser", round: number): Promise<ReleaseRound> {
  const file = join(scratch, `${runtime}-${round}.json`);
  const env: NodeJS.ProcessEnv = { ...process.env, KOIDB_RELEASE_OUT: file };
  if (smoke) env.KOIDB_RELEASE_SCALES = JSON.stringify(smokeScales);
  await run("npx", ["tsx", "bench/release-round.ts", runtime], env);
  const result = JSON.parse(await readFile(file, "utf8")) as BenchSuiteResult;
  return { round, result };
}

await rm(scratch, { recursive: true, force: true });
await mkdir(scratch, { recursive: true });
await mkdir(outDirectory, { recursive: true });

const nodeRounds: ReleaseRound[] = [];
for (let round = 1; round <= rounds; round++) nodeRounds.push(await oneRound("node", round));
const browserRounds: ReleaseRound[] = [];
for (let round = 1; round <= rounds; round++) browserRounds.push(await oneRound("browser", round));

const sizeFile = join(scratch, "size.json");
await run("npx", ["tsx", "bench/release-size.ts"], { ...process.env, KOIDB_RELEASE_OUT: sizeFile });
const sizes = JSON.parse(await readFile(sizeFile, "utf8")) as { core: SizeInfo; optional: SizeInfo[] };

const summary = {
  generatedAt: new Date().toISOString(),
  smoke,
  roundsRequested: rounds,
  scales: smoke ? smokeScales : SCALES,
  node: summarizeRelease("node", nodeRounds, sizes),
  browser: summarizeRelease("browser", browserRounds, sizes),
};
const file = join(outDirectory, smoke ? "smoke.json" : "baseline.json");
await writeFile(file, `${JSON.stringify(summary, null, 2)}\n`);
await rm(scratch, { recursive: true, force: true });
console.log(`bench release: wrote ${file}`);
if (summary.node.coreWithinBudget === false || summary.browser.coreWithinBudget === false) {
  throw new Error("core gzip size exceeds the 10,240-byte budget");
}

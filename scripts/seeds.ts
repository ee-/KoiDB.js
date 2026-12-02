import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBackfillScenario } from "../test/scenario/backfill.js";
import {
  DIFFERENTIAL_SEEDS,
  DIFFERENTIAL_STEPS,
  runDifferential,
} from "../test/scenario/run.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const reportDirectory = join(root, "test-results/seeds");
const failures: string[] = [];

for (const seed of DIFFERENTIAL_SEEDS) {
  try {
    const result = runDifferential(seed);
    if (result.steps !== DIFFERENTIAL_STEPS) {
      throw new Error(`seed ${seed} ran ${result.steps} steps, expected ${DIFFERENTIAL_STEPS}`);
    }
    console.log(`seed ${seed}: ok (${result.steps} steps)`);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
}

try {
  const backfill = runBackfillScenario();
  if (backfill.orders !== 120 || backfill.topLimit !== 50) {
    throw new Error(`order backfill mismatch: ${JSON.stringify(backfill)}`);
  }
  console.log("order backfill: ok");
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
}

if (failures.length > 0) {
  await mkdir(reportDirectory, { recursive: true });
  await writeFile(join(reportDirectory, "failures.txt"), `${failures.join("\n\n")}\n`);
  console.error(`test:seeds: ${failures.length} failure(s); see test-results/seeds/failures.txt`);
  process.exitCode = 1;
}

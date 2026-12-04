import { test } from "node:test";
import assert from "node:assert/strict";
import {
  equalityIndexStats,
  resetEqualityIndexStats,
} from "../../src/equality-index.js";
import {
  DIFFERENTIAL_SEEDS,
  DIFFERENTIAL_STEPS,
  runDifferential,
} from "../scenario/run.js";
import { runBackfillScenario } from "../scenario/backfill.js";

test("seeded differential scenarios match the reference model", () => {
  assert.deepEqual(DIFFERENTIAL_SEEDS, [1, 42, 20261202]);
  for (const seed of DIFFERENTIAL_SEEDS) {
    resetEqualityIndexStats();
    const result = runDifferential(seed);
    assert.equal(result.seed, seed);
    assert.equal(result.steps, DIFFERENTIAL_STEPS);
    assert.equal(result.probes, 8);
    assert.ok(
      equalityIndexStats.indexedQueries > 0,
      `seed ${seed}: indexed path did not run`,
    );
  }
});

test("order backfill scenario matches the reference computation", () => {
  const result = runBackfillScenario();
  assert.equal(result.orders, 120);
  assert.equal(result.topLimit, 50);
});

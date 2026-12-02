import { test } from "node:test";
import assert from "node:assert/strict";
import { runBatchDifferential } from "../scenario/batch.js";

const BATCH_SEEDS = [7, 20261203];

test("seeded batch scenarios match the independent array model", () => {
  for (const seed of BATCH_SEEDS) {
    const result = runBatchDifferential(seed);
    assert.equal(result.seed, seed);
    assert.equal(result.steps, 148);
    assert.ok(result.batches > 90, `expected many batches, got ${result.batches}`);
    assert.ok(result.aborts > 0, "expected aborted batches");
    assert.ok(result.crossCollectionBatches > 0, "expected cross-collection commits");
    assert.ok(result.noopBatches > 0, "expected no-op batches");
  }
});

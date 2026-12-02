import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SUBSCRIPTION_SEEDS,
  runSubscriptionDifferential,
} from "../scenario/subscriptions.js";

test("seeded subscription scenarios match full re-execution and the array model", () => {
  for (const seed of SUBSCRIPTION_SEEDS) {
    const result = runSubscriptionDifferential(seed);
    assert.equal(result.seed, seed);
    assert.equal(result.steps, 160);
    assert.ok(result.notifications > 0, `expected notifications, got ${result.notifications}`);
    assert.ok(result.aborts > 0, `expected aborted steps, got ${result.aborts}`);
    assert.ok(result.noops > 0, `expected no-op steps, got ${result.noops}`);
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CORE_GZIP_BUDGET_BYTES,
  median,
  summarizeRelease,
  validateRound,
  type ReleaseRound,
} from "../../bench/release-aggregate.js";
import type { BenchSuiteResult } from "../../bench/core/types.js";

function fakeRound(round: number, overrides: Partial<BenchSuiteResult> = {}): ReleaseRound {
  const point = (scale: number) => ({ scale, workload: "A" }) as unknown as BenchSuiteResult["pointWorkloads"][number];
  const result = {
    meta: { validation: { ok: true, checks: 1, method: "x" }, timerOverheadMs: 0.01, scales: [{ rows: 10_000 }, { rows: 100_000 }] },
    pointWorkloads: [point(10_000), point(100_000)],
    bulkLoad: [{}],
    serialInsert: [{}],
    orderBackfill: [{}],
    ...overrides,
  } as unknown as BenchSuiteResult;
  return { round, result };
}

test("release aggregator rejects empty or incomplete rounds", () => {
  assert.throws(() => validateRound(fakeRound(1, { pointWorkloads: [] })), /no point workloads/);
  assert.throws(
    () => validateRound(fakeRound(2, { pointWorkloads: [{ scale: 10_000 }] as never })),
    /missing point scale 100000/,
  );
  assert.throws(() => validateRound(fakeRound(3, { bulkLoad: [] })), /no bulk load/);
  assert.throws(() => summarizeRelease("node", [], undefined), /no rounds/);
});

test("release summary keeps raw rounds and flags the core budget", () => {
  const rounds = [fakeRound(1), fakeRound(2)];
  const summary = summarizeRelease("node", rounds, {
    core: { implementation: "koi", minifiedBytes: 1, gzipBytes: CORE_GZIP_BUDGET_BYTES + 1 },
    optional: [],
  });
  assert.equal(summary.rounds, 2);
  assert.equal(summary.raw.length, 2);
  assert.equal(summary.coreWithinBudget, false);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
});

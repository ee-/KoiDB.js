import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CORE_GZIP_BUDGET_BYTES,
  assertBaselineRounds,
  formatReleaseMarkdown,
  median,
  summarizeRelease,
  validateRound,
  type ReleaseRound,
} from "../../bench/release-aggregate.js";
import type { BenchSuiteResult } from "../../bench/core/types.js";

const SCALES = [10_000, 100_000];

// Every metric in a round is `round * 100`, so two rounds give medians of 150 and spreads 100..200.
function fakeRound(round: number, options: { dropPointThroughput?: boolean; retainedScales?: number[] } = {}): ReleaseRound {
  const v = round * 100;
  const pointAggregate = {
    medianThroughput: v,
    medianP50Ms: v / 1000,
    medianP99Ms: v / 500,
    reads: { count: 500, medianThroughput: v, medianP50Ms: v / 1000, medianP99Ms: v / 500 },
    updates: { count: 0, medianThroughput: 0, medianP50Ms: 0, medianP99Ms: 0 },
  };
  if (options.dropPointThroughput) delete (pointAggregate as { medianThroughput?: number }).medianThroughput;
  const result = {
    meta: {
      runtime: "node",
      environment: {},
      validation: { ok: true, checks: 1, method: "x" },
      timerOverheadMs: v / 10_000,
      scales: SCALES.map((rows) => ({ rows })),
    },
    pointWorkloads: SCALES.map((scale) => ({
      scale,
      workload: "A",
      implementation: "koi",
      runs: [],
      aggregate: pointAggregate,
    })),
    coldStart: SCALES.map((scale) => ({
      scale,
      implementation: "koi",
      samples: 3,
      meanMs: v,
      p50Ms: v,
      p99Ms: v,
      minMs: v,
      maxMs: v,
    })),
    bulkLoad: SCALES.map((scale) => ({
      scale,
      implementation: "koi",
      runs: [],
      aggregate: { medianThroughput: v, medianP50Ms: v, medianP99Ms: v },
    })),
    serialInsert: SCALES.map((scale) => ({
      scale,
      implementation: "koi",
      inserts: scale,
      batches: 1,
      runs: [],
      aggregate: { medianThroughput: v, medianP50Ms: v, medianP99Ms: v },
    })),
    orderBackfill: SCALES.map((scale) => ({
      scale,
      implementation: "koi",
      rounds: 1,
      runs: [],
      aggregate: { medianElapsedMs: v, medianP50RoundMs: v, medianP99RoundMs: v },
    })),
  } as unknown as BenchSuiteResult;
  const retainedScales = options.retainedScales ?? SCALES;
  const retained = retainedScales.map((scale) => ({
    scale,
    baselineBytes: 0,
    loadedBytes: v,
    retainedBytes: v,
    method: "node-heapUsed-forced-gc" as const,
  }));
  return { round, result, retained };
}

const sizes = {
  core: { implementation: "koi", minifiedBytes: 1, gzipBytes: 1_000 },
  optional: [],
};

test("release aggregator rejects empty or incomplete rounds", () => {
  const withResult = (patch: Partial<BenchSuiteResult>) => {
    const round = fakeRound(1);
    return { ...round, result: { ...round.result, ...patch } };
  };
  assert.throws(() => validateRound(withResult({ pointWorkloads: [] })), /no point workloads/);
  assert.throws(
    () => validateRound(withResult({ pointWorkloads: [{ scale: 10_000 }] as never })),
    /missing point scale 100000/,
  );
  assert.throws(() => validateRound(withResult({ bulkLoad: [] })), /no bulk load/);
  assert.throws(() => summarizeRelease("node", [], undefined), /no rounds/);
});

test("missing retained scale is rejected", () => {
  assert.throws(
    () => validateRound(fakeRound(1, { retainedScales: [10_000] })),
    /round 1: missing retained scale 100000/,
  );
});

test("missing aggregate metric is rejected, not averaged", () => {
  const rounds = [fakeRound(1), fakeRound(2, { dropPointThroughput: true })];
  assert.throws(() => summarizeRelease("node", rounds, sizes), /metric throughput missing or not finite/);
});

test("aggregate medians and spreads come from the per-round aggregates", () => {
  const summary = summarizeRelease("node", [fakeRound(1), fakeRound(2)], sizes);
  const point = summary.aggregate.point.find((c) => c.key === "10000|A|koi");
  assert.ok(point);
  assert.deepEqual(point.metrics.throughput, { median: 150, min: 100, max: 200, relative: 100 / 150 });
  const retained = summary.aggregate.retained.find((c) => c.key === "100000");
  assert.ok(retained);
  assert.equal(retained.metrics.retainedBytes?.median, 150);
  assert.equal(summary.aggregate.clockResolutionMs.median, 0.015);
});

test("summary keeps raw rounds and flags the core budget", () => {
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

test("baseline requires five rounds; smoke allows one", () => {
  assert.throws(() => assertBaselineRounds(4, false), /need at least 5/);
  assert.doesNotThrow(() => assertBaselineRounds(5, false));
  assert.doesNotThrow(() => assertBaselineRounds(1, true));
});

test("markdown emits point and retained sections", () => {
  const markdown = formatReleaseMarkdown(summarizeRelease("node", [fakeRound(1), fakeRound(2)], sizes));
  assert.match(markdown, /### Point workloads/);
  assert.match(markdown, /\| 10000\|A\|koi \| throughput \|/);
  assert.match(markdown, /### Retained memory/);
  assert.match(markdown, /\| 100000 \| retainedBytes \|/);
});

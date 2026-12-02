import type { BenchSuiteResult, SizeInfo } from "./core/types.js";

export const CORE_GZIP_BUDGET_BYTES = 10_240;

export interface ReleaseRound {
  readonly round: number;
  readonly result: BenchSuiteResult;
}

export interface ReleaseSummary {
  readonly runtime: string;
  readonly rounds: number;
  readonly sizes: { readonly core: SizeInfo; readonly optional: SizeInfo[] } | undefined;
  readonly coreBudgetBytes: number;
  readonly coreWithinBudget: boolean | undefined;
  readonly clockResolutionMs: number[];
  readonly raw: ReleaseRound[];
}

// Throws on any round that is empty or missing an expected scale/section, so a
// broken round can never be silently averaged into a release summary.
export function validateRound(round: ReleaseRound): void {
  const { result } = round;
  const where = `round ${round.round}`;
  if (result.pointWorkloads.length === 0) throw new Error(`${where}: no point workloads`);
  // Every configured scale must appear in each round; a round that silently
  // dropped a scale would otherwise skew the aggregate.
  const rows = new Set(result.pointWorkloads.map((point) => point.scale));
  for (const config of result.meta.scales) {
    if (!rows.has(config.rows)) throw new Error(`${where}: missing point scale ${config.rows}`);
  }
  if (result.bulkLoad.length === 0) throw new Error(`${where}: no bulk load results`);
  if (result.serialInsert.length === 0) throw new Error(`${where}: no serial insert results`);
  if (result.orderBackfill.length === 0) throw new Error(`${where}: no order backfill results`);
  if (!result.meta.validation.ok) throw new Error(`${where}: validation failed`);
  if (!Number.isFinite(result.meta.timerOverheadMs)) {
    throw new Error(`${where}: timerOverheadMs is not finite`);
  }
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error("median of empty series");
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function spread(values: readonly number[]): { min: number; max: number; relative: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const mid = median(values);
  return { min, max, relative: mid === 0 ? 0 : (max - min) / mid };
}

export function summarizeRelease(
  runtime: string,
  rounds: ReleaseRound[],
  sizes: { core: SizeInfo; optional: SizeInfo[] } | undefined,
): ReleaseSummary {
  if (rounds.length === 0) throw new Error(`${runtime}: no rounds`);
  for (const round of rounds) validateRound(round);
  const coreWithinBudget =
    sizes === undefined ? undefined : sizes.core.gzipBytes <= CORE_GZIP_BUDGET_BYTES;
  return {
    runtime,
    rounds: rounds.length,
    sizes,
    coreBudgetBytes: CORE_GZIP_BUDGET_BYTES,
    coreWithinBudget,
    clockResolutionMs: rounds.map((round) => round.result.meta.timerOverheadMs),
    raw: rounds,
  };
}

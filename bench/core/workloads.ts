import { BENCH_SEED } from "./dataset.js";
import { SeededRandom } from "./random.js";
import type { BenchKey, BenchRecord, PointOp } from "./types.js";

export type WorkloadName = "ycsb-a" | "ycsb-b" | "ycsb-c";

export const WORKLOADS: readonly WorkloadName[] = ["ycsb-a", "ycsb-b", "ycsb-c"];

function workloadSeed(rowCount: number, workload: WorkloadName): number {
  const offset = workload === "ycsb-a" ? 1 : workload === "ycsb-b" ? 2 : 3;
  return BENCH_SEED + rowCount * 10 + offset;
}

export function makePointOps(
  rows: readonly BenchRecord[],
  workload: WorkloadName,
  count: number,
): PointOp[] {
  const rng = new SeededRandom(workloadSeed(rows.length, workload));
  const hot: BenchKey[] = [];
  const cold: BenchKey[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const key = rows[index]!.id;
    if (index % 5 === 0) hot.push(key);
    else cold.push(key);
  }

  const ops: PointOp[] = [];
  for (let index = 0; index < count; index += 1) {
    const key =
      rng.next() < 0.8
        ? hot[rng.int(0, hot.length - 1)]!
        : cold[rng.int(0, cold.length - 1)]!;
    const update =
      workload === "ycsb-a"
        ? index % 2 === 1
        : workload === "ycsb-b"
          ? rng.next() < 0.05
          : false;
    if (update) {
      ops.push({ kind: "update", key, patch: { amount: rng.int(0, 999) } });
    } else {
      ops.push({ kind: "read", key });
    }
  }
  return ops;
}

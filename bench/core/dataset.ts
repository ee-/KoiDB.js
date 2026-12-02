import type { BenchRecord, ScaleConfig } from "./types.js";
import { SeededRandom } from "./random.js";

export const BENCH_SEED = 20261202;

export const SCALES: readonly ScaleConfig[] = [
  { rows: 10_000, opCount: 30_000, warmupOps: 3_000, repetitions: 3 },
  { rows: 100_000, opCount: 15_000, warmupOps: 1_500, repetitions: 3 },
];

export const COLD_START_SAMPLES = 20;
export const BULK_LOAD_REPETITIONS = 3;
export const SERIAL_INSERT_REPETITIONS = 3;
export const SERIAL_INSERT_COUNT = 50;
export const SERIAL_INSERT_BATCHES = 50;
export const ORDER_ROUNDS = 5;
export const ORDER_REPETITIONS = 3;

const REGIONS = ["us-east", "us-west", "eu-central", "ap-south"] as const;

export function makeRows(rowCount: number): BenchRecord[] {
  const rng = new SeededRandom(BENCH_SEED + rowCount);
  const rows: BenchRecord[] = [];
  for (let index = 0; index < rowCount; index += 1) {
    const suffix = `${index.toString(36)}-${rng.int(0, 999_999_999).toString(36)}`;
    const payloadLength = 48 + (index % 48);
    const payload = (`payload-${suffix}-` + "abcdefghijklmnopqrstuvwxyz0123456789".repeat(3)).slice(
      0,
      payloadLength,
    );
    rows.push({
      id: `order-${index.toString().padStart(6, "0")}`,
      status: index % 7 === 0 ? "done" : "pending",
      amount: (index * 37 + rng.int(0, 36)) % 1000,
      payload,
      region: REGIONS[index % REGIONS.length]!,
      note: index % 4 === 0 ? null : `note-${index.toString(36)}-${rng.int(0, 999).toString(36)}`,
    });
  }
  return rows;
}

export function makeSerialRecords(rowCount: number): BenchRecord[] {
  return makeRows(SERIAL_INSERT_COUNT * SERIAL_INSERT_BATCHES).map((record, index) => ({
    ...record,
    id: `serial-${rowCount}-${index.toString().padStart(4, "0")}`,
  }));
}

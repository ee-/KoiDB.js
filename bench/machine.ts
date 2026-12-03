import { execFileSync } from "node:child_process";
import { loadavg } from "node:os";

export interface ProcessEvidence {
  readonly pid: number;
  readonly ppid: number;
  readonly cpu: number;
  readonly kind: "node" | "chrome" | "playwright" | "other";
}

export interface MachineSnapshot {
  readonly at: string;
  readonly loadavg: readonly [number, number, number];
  readonly nodeProcesses: number;
  readonly chromeProcesses: number;
  readonly playwrightProcesses: number;
  readonly active: readonly ProcessEvidence[];
  readonly heavy: readonly ProcessEvidence[];
}

interface ProcessRow {
  readonly pid: number;
  readonly ppid: number;
  readonly cpu: number;
  readonly args: string;
  readonly kind: ProcessEvidence["kind"];
}

const ACTIVE_CPU = 5;
const HEAVY_CPU = 25;

function classify(args: string): ProcessEvidence["kind"] {
  if (/playwright/i.test(args)) return "playwright";
  if (/chrome|chromium/i.test(args)) return "chrome";
  if (/\bnode\b|\btsx\b|\bnpx\b|node_modules/i.test(args)) return "node";
  return "other";
}

function listProcesses(): ProcessRow[] {
  const output = execFileSync("ps", ["-Ao", "pid=,ppid=,pcpu=,args="], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  const rows: ProcessRow[] = [];
  for (const line of output.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/.exec(line);
    if (match === null) continue;
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const cpu = Number(match[3]);
    const args = match[4]!;
    if (!Number.isFinite(pid) || !Number.isFinite(ppid) || !Number.isFinite(cpu)) {
      continue;
    }
    rows.push({ pid, ppid, cpu, args, kind: classify(args) });
  }
  return rows;
}

function ancestors(pid: number, byPid: ReadonlyMap<number, ProcessRow>): Set<number> {
  const result = new Set<number>();
  let current = pid;
  while (current > 0) {
    result.add(current);
    const row = byPid.get(current);
    if (row === undefined || row.ppid === current) break;
    current = row.ppid;
  }
  return result;
}

function isExcluded(
  pid: number,
  excluded: ReadonlySet<number>,
  byPid: ReadonlyMap<number, ProcessRow>,
): boolean {
  let current = pid;
  while (current > 0) {
    if (excluded.has(current)) return true;
    const row = byPid.get(current);
    if (row === undefined || row.ppid === current) return false;
    current = row.ppid;
  }
  return false;
}

/**
 * Snapshots only process identity, kind, and CPU; full command arguments are
 * parsed for classification but never stored, so secrets in argv are not
 * written into benchmark evidence.
 */
export function machineSnapshot(exclude: readonly number[] = []): MachineSnapshot {
  const rows = listProcesses();
  const byPid = new Map(rows.map((row) => [row.pid, row]));
  const excluded = new Set<number>(exclude);
  for (const pid of exclude) {
    for (const ancestor of ancestors(pid, byPid)) excluded.add(ancestor);
  }
  let nodeProcesses = 0;
  let chromeProcesses = 0;
  let playwrightProcesses = 0;
  const active: ProcessEvidence[] = [];
  const heavy: ProcessEvidence[] = [];
  for (const row of rows) {
    if (row.kind === "node") nodeProcesses += 1;
    else if (row.kind === "chrome") chromeProcesses += 1;
    else if (row.kind === "playwright") playwrightProcesses += 1;
    if (isExcluded(row.pid, excluded, byPid)) continue;
    const evidence: ProcessEvidence = {
      pid: row.pid,
      ppid: row.ppid,
      cpu: row.cpu,
      kind: row.kind,
    };
    if (row.kind !== "other" && row.cpu >= ACTIVE_CPU) active.push(evidence);
    if (row.cpu >= HEAVY_CPU) heavy.push(evidence);
  }
  return {
    at: new Date().toISOString(),
    loadavg: loadavg() as [number, number, number],
    nodeProcesses,
    chromeProcesses,
    playwrightProcesses,
    active,
    heavy,
  };
}

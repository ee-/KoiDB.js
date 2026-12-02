import type { Key, Row, Scalar } from "./types.js";

const hasOwn = Object.prototype.hasOwnProperty;

export function compareKeys(a: Key, b: Key): number {
  if (typeof a === "number" && typeof b === "number") {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Ranks present scalars with the v0.1 query order: null, boolean, number, string. */
export function scalarRank(value: Scalar): number {
  if (value === null) return 1;
  if (typeof value === "boolean") return 2;
  if (typeof value === "number") return 3;
  return 4;
}

function valueRank(record: Row, field: string): number {
  if (!hasOwn.call(record, field)) return 0;
  return scalarRank(record[field]);
}

/** Compares two present scalar values in ascending v0.1 query order. */
export function compareScalars(a: Scalar, b: Scalar): number {
  const rankA = scalarRank(a);
  const rankB = scalarRank(b);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA === 1) return 0;
  if (rankA === 2) {
    if (a === b) return 0;
    return a === false ? -1 : 1;
  }
  if (rankA === 3) {
    const numberA = a as number;
    const numberB = b as number;
    if (numberA < numberB) return -1;
    if (numberA > numberB) return 1;
    return 0;
  }
  const stringA = a as string;
  const stringB = b as string;
  if (stringA < stringB) return -1;
  if (stringA > stringB) return 1;
  return 0;
}

export function compareField(a: Row, b: Row, field: string): number {
  const rankA = valueRank(a, field);
  const rankB = valueRank(b, field);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA < 2) return 0;
  return compareScalars(a[field], b[field]);
}

export function hasField(record: Row, field: string): boolean {
  return hasOwn.call(record, field);
}

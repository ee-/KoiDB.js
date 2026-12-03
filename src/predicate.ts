import { compareScalars, hasField } from "./order.js";
import type { RangePredicate } from "./range-index.js";
import type { Row, Scalar } from "./types.js";

export function rowMatches(
  row: Row,
  conditions: ReadonlyArray<readonly [string, Scalar]>,
  ranges: ReadonlyArray<RangePredicate>,
): boolean {
  for (const [field, value] of conditions) {
    if (!hasField(row, field) || row[field] !== value) {
      return false;
    }
  }
  for (const range of ranges) {
    if (!hasField(row, range.field)) return false;
    const value = row[range.field];
    const lower = range.lower;
    if (lower !== undefined) {
      const order = compareScalars(value, lower.value);
      if (order < 0 || (order === 0 && !lower.inclusive)) return false;
    }
    const upper = range.upper;
    if (upper !== undefined) {
      const order = compareScalars(value, upper.value);
      if (order > 0 || (order === 0 && !upper.inclusive)) return false;
    }
  }
  return true;
}

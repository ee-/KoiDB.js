export type ModelKey = string | number;
export type ModelScalar = string | number | boolean | null;
export type ModelRow = { readonly id: ModelKey; [field: string]: ModelScalar };

type ModelOrder = { readonly field: string; readonly direction: "asc" | "desc" };

const hasOwn = Object.prototype.hasOwnProperty;

function isKey(value: unknown): value is ModelKey {
  return (
    (typeof value === "string" && value.length > 0) ||
    (typeof value === "number" && Number.isSafeInteger(value))
  );
}

function assertKey(value: unknown): asserts value is ModelKey {
  if (!isKey(value)) {
    throw new Error("Reference model: invalid key");
  }
}

function isScalar(value: unknown): value is ModelScalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function assertFlatObject(value: unknown): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Reference model: expected a plain object");
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new Error("Reference model: expected a plain object");
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new Error("Reference model: symbol key");
  }
  for (const name of Object.getOwnPropertyNames(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, name)!;
    if (!descriptor.enumerable) {
      throw new Error("Reference model: non-enumerable property");
    }
    if (descriptor.get !== undefined || descriptor.set !== undefined) {
      throw new Error("Reference model: accessor property");
    }
    if (!isScalar(descriptor.value)) {
      throw new Error("Reference model: non-scalar property");
    }
  }
}

function assertRecord(value: unknown): asserts value is ModelRow {
  assertFlatObject(value);
  if (!hasOwn.call(value, "id")) {
    throw new Error("Reference model: missing id");
  }
  assertKey(value.id);
}

function assertPatch(value: unknown): asserts value is Record<string, ModelScalar> {
  assertFlatObject(value);
  if (hasOwn.call(value, "id")) {
    throw new Error("Reference model: patch contains id");
  }
}

function assertConditions(value: unknown): asserts value is Record<string, ModelScalar> {
  assertFlatObject(value);
}

function copyRow(row: ModelRow): ModelRow {
  // Reference rows are validated flat records; rebuilding preserves values only.
  return Object.fromEntries(Object.entries(row)) as ModelRow;
}

function compareKeys(a: ModelKey, b: ModelKey): number {
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function rankOf(row: ModelRow, field: string): number {
  if (!hasOwn.call(row, field)) return 0;
  const value = row[field];
  if (value === null) return 1;
  if (typeof value === "boolean") return 2;
  if (typeof value === "number") return 3;
  return 4;
}

function compareField(a: ModelRow, b: ModelRow, field: string): number {
  const rankA = rankOf(a, field);
  const rankB = rankOf(b, field);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA < 2) return 0;

  const valueA = a[field];
  const valueB = b[field];
  if (rankA === 2) {
    if (valueA === valueB) return 0;
    return valueA === false ? -1 : 1;
  }
  if (rankA === 3) {
    if (typeof valueA === "number" && typeof valueB === "number") {
      return valueA < valueB ? -1 : valueA > valueB ? 1 : 0;
    }
    return 0;
  }
  if (typeof valueA === "string" && typeof valueB === "string") {
    return valueA < valueB ? -1 : valueA > valueB ? 1 : 0;
  }
  return 0;
}

export class ModelQuery {
  readonly #rows: ModelRow[];
  readonly #conditions: ReadonlyArray<readonly [string, ModelScalar]>;
  readonly #order: ModelOrder | undefined;
  readonly #limit: number | undefined;

  constructor(
    rows: ModelRow[],
    conditions: ReadonlyArray<readonly [string, ModelScalar]> = [],
    order?: ModelOrder,
    limit?: number,
  ) {
    this.#rows = rows;
    this.#conditions = conditions;
    this.#order = order;
    this.#limit = limit;
  }

  where(conditions: unknown): ModelQuery {
    assertConditions(conditions);
    return new ModelQuery(
      this.#rows,
      [...this.#conditions, ...Object.entries(conditions)],
      this.#order,
      this.#limit,
    );
  }

  orderBy(field: string, direction: unknown): ModelQuery {
    if (direction !== "asc" && direction !== "desc") {
      throw new Error("Reference model: invalid direction");
    }
    return new ModelQuery(
      this.#rows,
      this.#conditions,
      { field, direction },
      this.#limit,
    );
  }

  limit(n: unknown): ModelQuery {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) {
      throw new Error("Reference model: invalid limit");
    }
    return new ModelQuery(this.#rows, this.#conditions, this.#order, n);
  }

  exec(): ModelRow[] {
    const rows: ModelRow[] = [];
    for (const row of this.#rows) {
      let matches = true;
      for (const [field, value] of this.#conditions) {
        if (!hasOwn.call(row, field) || row[field] !== value) {
          matches = false;
          break;
        }
      }
      if (matches) rows.push(row);
    }

    const order = this.#order;
    if (order !== undefined) {
      rows.sort((a, b) => {
        const primary = compareField(a, b, order.field);
        if (primary !== 0) {
          return order.direction === "asc" ? primary : -primary;
        }
        return compareKeys(a.id, b.id);
      });
    }

    const limit = this.#limit;
    const visible = limit === undefined || limit >= rows.length
      ? rows
      : rows.slice(0, limit);
    return visible.map(copyRow);
  }
}

export class ModelDatabase {
  readonly #rows: ModelRow[] = [];

  insert(record: unknown): void {
    assertRecord(record);
    if (this.#rows.some((row) => row.id === record.id)) {
      throw new Error("Reference model: duplicate key");
    }
    this.#rows.push(copyRow(record));
  }

  get(id: unknown): ModelRow | undefined {
    assertKey(id);
    const row = this.#rows.find((candidate) => candidate.id === id);
    return row === undefined ? undefined : copyRow(row);
  }

  update(id: unknown, patch: unknown): boolean {
    assertKey(id);
    assertPatch(patch);
    const index = this.#rows.findIndex((row) => row.id === id);
    if (index < 0) return false;
    const current = this.#rows[index]!;
    this.#rows[index] = Object.fromEntries([
      ...Object.entries(current),
      ...Object.entries(patch),
    ]) as ModelRow;
    return true;
  }

  delete(id: unknown): boolean {
    assertKey(id);
    const index = this.#rows.findIndex((row) => row.id === id);
    if (index < 0) return false;
    this.#rows.splice(index, 1);
    return true;
  }

  where(conditions: unknown): ModelQuery {
    return new ModelQuery(this.#rows).where(conditions);
  }

  all(): ModelRow[] {
    return this.#rows.map(copyRow);
  }
}

import type { Key, Row, Scalar } from "./types.js";

const hasOwn = Object.prototype.hasOwnProperty;

export function isValidKey(value: unknown): value is Key {
  return (
    (typeof value === "string" && value.length > 0) ||
    (typeof value === "number" && Number.isSafeInteger(value))
  );
}

export function validateKey(
  value: unknown,
  label = "Key",
): asserts value is Key {
  if (!isValidKey(value)) {
    throw new Error(`${label} must be a non-empty string or a safe integer number`);
  }
}

export function duplicateKeyError(collection: string, id: Key): Error {
  const label = typeof id === "string" ? JSON.stringify(id) : String(id);
  return new Error(
    `Collection "${collection}" already has a record with key ${label}`,
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isScalar(value: unknown): value is Scalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

function snapshotFlatProperties(
  record: unknown,
  label: "Record" | "Patch" | "Conditions" | "Bounds",
): Row {
  if (!isPlainRecord(record)) {
    throw new Error(`${label} must be a plain object with string keys`);
  }

  const snapshot: Row = Object.create(null);
  for (const name of Reflect.ownKeys(record)) {
    if (typeof name === "symbol") {
      throw new Error(`${label} must not contain symbol keys`);
    }
    if (label === "Patch" && name === "id") {
      throw new Error('Patch must not include an "id" property');
    }
    const descriptor = Object.getOwnPropertyDescriptor(record, name);
    if (!descriptor?.enumerable) {
      throw new Error(`${label} property "${name}" must be enumerable`);
    }
    if (!hasOwn.call(descriptor, "value")) {
      throw new Error(`${label} property "${name}" must not be an accessor`);
    }
    if (!isScalar(descriptor.value)) {
      throw new Error(
        `${label} property "${name}" must be a string, finite number, boolean, or null`,
      );
    }
    snapshot[name] = descriptor.value;
  }
  return snapshot;
}

export function snapshotRecord(record: unknown): Row & { id: Key } {
  const snapshot = snapshotFlatProperties(record, "Record");
  if (!hasOwn.call(snapshot, "id")) {
    throw new Error('Record must have an "id" property');
  }
  validateKey(snapshot.id, 'Record "id"');
  return snapshot as Row & { id: Key };
}

export function snapshotPatch(patch: unknown): Row {
  return snapshotFlatProperties(patch, "Patch");
}

export function snapshotConditions(conditions: unknown): Row {
  return snapshotFlatProperties(conditions, "Conditions");
}

export function snapshotBounds(bounds: unknown): Row {
  const snapshot = snapshotFlatProperties(bounds, "Bounds");
  let count = 0;
  for (const name of Object.keys(snapshot)) {
    if (name !== "gt" && name !== "gte" && name !== "lt" && name !== "lte") {
      throw new Error(
        `Bounds property "${name}" is not one of "gt", "gte", "lt", or "lte"`,
      );
    }
    count += 1;
  }
  if (count === 0) {
    throw new Error("Bounds must include at least one of gt, gte, lt, or lte");
  }
  if (hasOwn.call(snapshot, "gt") && hasOwn.call(snapshot, "gte")) {
    throw new Error('Bounds must not include both "gt" and "gte"');
  }
  if (hasOwn.call(snapshot, "lt") && hasOwn.call(snapshot, "lte")) {
    throw new Error('Bounds must not include both "lt" and "lte"');
  }
  return snapshot;
}

export function copyRecord(record: Row): Row {
  // The input has already been validated as flat scalars, so a shallow copy has no aliasing.
  return Object.fromEntries(Object.entries(record));
}

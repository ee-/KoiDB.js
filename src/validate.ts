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

function validateFlatProperties(
  record: Record<string, unknown>,
  label: "Record" | "Patch" | "Conditions",
): void {
  if (Object.getOwnPropertySymbols(record).length > 0) {
    throw new Error(`${label} must not contain symbol keys`);
  }
  for (const name of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, name)!;
    if (!descriptor.enumerable) {
      throw new Error(`${label} property "${name}" must be enumerable`);
    }
    if (descriptor.get !== undefined || descriptor.set !== undefined) {
      throw new Error(`${label} property "${name}" must not be an accessor`);
    }
    if (!isScalar(descriptor.value)) {
      throw new Error(
        `${label} property "${name}" must be a string, finite number, boolean, or null`,
      );
    }
  }
}

export function validateRecord(record: unknown): asserts record is Row {
  if (!isPlainRecord(record)) {
    throw new Error("Record must be a plain object with string keys");
  }
  validateFlatProperties(record, "Record");
  if (!hasOwn.call(record, "id")) {
    throw new Error('Record must have an "id" property');
  }
  validateKey(record.id, 'Record "id"');
}

export function validatePatch(patch: unknown): asserts patch is Row {
  if (!isPlainRecord(patch)) {
    throw new Error("Patch must be a plain object with string keys");
  }
  if (hasOwn.call(patch, "id")) {
    throw new Error('Patch must not include an "id" property');
  }
  validateFlatProperties(patch, "Patch");
}

export function validateConditions(conditions: unknown): asserts conditions is Row {
  if (!isPlainRecord(conditions)) {
    throw new Error("Conditions must be a plain object with string keys");
  }
  validateFlatProperties(conditions, "Conditions");
}

export function copyRecord(record: Row): Row {
  // The input has already been validated as flat scalars, so a shallow copy has no aliasing.
  return Object.fromEntries(Object.entries(record));
}

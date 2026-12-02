import type { Key, Scalar } from "./types.js";

const hasOwn = Object.prototype.hasOwnProperty;

export function isValidKey(value: unknown): value is Key {
  return (
    (typeof value === "string" && value.length > 0) ||
    (typeof value === "number" && Number.isSafeInteger(value))
  );
}

export function validateKey(value: unknown): asserts value is Key {
  if (!isValidKey(value)) {
    throw new Error('Key must be a non-empty string or a safe integer number');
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
  label: "Record" | "Patch",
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

export function validateRecord(record: unknown): asserts record is Record<string, Scalar> {
  if (!isPlainRecord(record)) {
    throw new Error("Record must be a plain object with string keys");
  }
  validateFlatProperties(record, "Record");
  if (!hasOwn.call(record, "id")) {
    throw new Error('Record must have an "id" property');
  }
  validateKey(record.id);
}

export function validatePatch(patch: unknown): asserts patch is Record<string, Scalar> {
  if (!isPlainRecord(patch)) {
    throw new Error("Patch must be a plain object with string keys");
  }
  if (hasOwn.call(patch, "id")) {
    throw new Error('Patch must not include an "id" property');
  }
  validateFlatProperties(patch, "Patch");
}

export function copyRecord(
  record: Record<string, Scalar>,
): Record<string, Scalar> {
  return Object.fromEntries(Object.entries(record));
}

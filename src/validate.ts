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

export function validateRecord(record: unknown): asserts record is Record<string, Scalar> {
  if (!isPlainRecord(record)) {
    throw new Error("Record must be a plain object with string keys");
  }
  if (Object.getOwnPropertySymbols(record).length > 0) {
    throw new Error("Record must not contain symbol keys");
  }
  for (const name of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, name)!;
    if (!descriptor.enumerable) {
      throw new Error(`Record property "${name}" must be enumerable`);
    }
    if (descriptor.get !== undefined || descriptor.set !== undefined) {
      throw new Error(`Record property "${name}" must not be an accessor`);
    }
    if (!isScalar(descriptor.value)) {
      throw new Error(
        `Record property "${name}" must be a string, finite number, boolean, or null`,
      );
    }
  }
  if (!hasOwn.call(record, "id")) {
    throw new Error('Record must have an "id" property');
  }
  if (!isValidKey(record["id"])) {
    throw new Error('Record "id" must be a non-empty string or a safe integer number');
  }
}

export function copyRecord<T>(record: object): T {
  return Object.fromEntries(Object.entries(record)) as T;
}

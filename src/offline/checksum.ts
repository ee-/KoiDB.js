import type { Key, Row } from "../types.js";
import { OfflineCapabilityError, OfflineCorruptionError } from "./errors.js";

/**
 * Deterministic JSON with lexicographically sorted object keys. Formats never
 * contain arrays with holes or non-JSON values.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new OfflineCorruptionError("Offline data contains a non-finite number");
    }
    // JSON cannot distinguish -0 from 0; checksum the serialized form.
    return JSON.stringify(value) as string;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(",")}}`;
  }
  throw new OfflineCorruptionError("Offline data contains a value that is not JSON");
}

export async function sha256Hex(text: string): Promise<string> {
  const cryptoValue: Crypto | undefined = globalThis.crypto;
  const subtle = cryptoValue?.subtle;
  if (subtle === undefined || typeof subtle.digest !== "function") {
    throw new OfflineCapabilityError(
      "SHA-256 checksums require Web Crypto (crypto.subtle)",
    );
  }
  let digest: ArrayBuffer;
  try {
    digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  } catch (error) {
    throw new OfflineCapabilityError(
      "The browser could not compute the SHA-256 checksum",
      { cause: error },
    );
  }
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export const RECORD_CHECKSUM_ALGORITHM = "SHA-256";

/** Canonical content authenticated by a v2 record checksum. */
export function recordContent(
  collection: string,
  sequence: number,
  id: Key,
  row: Row,
): Record<string, unknown> {
  return {
    collection,
    sequence,
    id,
    value: Object.fromEntries(Object.entries(row)),
  };
}

export async function recordChecksum(
  collection: string,
  sequence: number,
  id: Key,
  row: Row,
): Promise<string> {
  return sha256Hex(canonicalJson(recordContent(collection, sequence, id, row)));
}

import { isRecord } from "./is-record.js";

/** Require a package manifest to declare Node 20 or newer. */
export function requireNode20(engines: unknown): string {
  if (!isRecord(engines)) {
    throw new Error("package.json does not declare engines");
  }
  const declared = engines.node;
  if (typeof declared !== "string") {
    throw new Error("package.json does not declare engines.node");
  }
  const match = /^>=\s*(\d+)/.exec(declared.trim());
  if (match === null || Number(match[1]) < 20) {
    throw new Error(`package.json does not declare Node >=20: ${declared}`);
  }
  return declared;
}

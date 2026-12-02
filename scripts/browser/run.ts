import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBrowserBundle } from "../support/chromium.js";

interface BrowserCheckResult {
  ok: boolean;
  checks: number;
  failures: string[];
}

function isBrowserCheckResult(value: unknown): value is BrowserCheckResult {
  if (typeof value !== "object" || value === null) return false;
  if (!("ok" in value) || typeof value.ok !== "boolean") return false;
  if (!("checks" in value) || typeof value.checks !== "number") return false;
  if (!("failures" in value) || !Array.isArray(value.failures)) return false;
  return value.failures.every((failure) => typeof failure === "string");
}

const root = fileURLToPath(new URL("../..", import.meta.url));

const result = await runBrowserBundle({
  entryPoint: join(root, "scripts/browser/entry.ts"),
  resultKey: "__koidbBrowser",
  label: "Browser test",
  define: {
    "process.env.KOIDB_SEEDS":
      process.env.KOIDB_SEEDS === undefined ? "undefined" : JSON.stringify(process.env.KOIDB_SEEDS),
  },
  validate(value) {
    if (!isBrowserCheckResult(value)) {
      throw new Error("Browser test published a malformed result");
    }
    if (!value.ok) {
      throw new Error(`Browser checks failed:\n${value.failures.join("\n")}`);
    }
    if (value.checks === 0) {
      throw new Error("Browser test ran no checks");
    }
    return value;
  },
});

console.log(`browser: ${result.checks} checks passed in Chromium`);

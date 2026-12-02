import { build } from "esbuild";
import { chromium } from "playwright";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "../scripts/support/static-server.js";
import type { BenchSuiteResult, ScaleConfig } from "./core/types.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const fsStub = join(root, "bench/core/empty-fs.ts");

// Runs one full browser bench suite in Playwright's bundled Chromium.
// Callers (bench/release.ts) start one process per round, so JIT and page
// state are never shared across rounds.
export async function runBrowserRound(scales: ScaleConfig[] | undefined): Promise<BenchSuiteResult> {
  const temporary = await mkdtemp(join(tmpdir(), "koidb-bench-round-"));
  let server: Awaited<ReturnType<typeof startStaticServer>> | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    await build({
      entryPoints: [join(root, "bench/browser-entry.ts")],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      outfile: join(temporary, "bench.js"),
      alias: { fs: fsStub },
    });
    await writeFile(
      join(temporary, "index.html"),
      '<!doctype html><html><body><script type="module" src="/bench.js"></script></body></html>',
    );
    server = await startStaticServer(temporary);
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    page.setDefaultTimeout(600_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await page.goto(`${server.url}/index.html`, { waitUntil: "load", timeout: 600_000 });
    const result = (await page.evaluate(
      (requested) => {
        const run = window.__koiBench;
        if (run === undefined) throw new Error("Benchmark entry did not initialize");
        return run(requested ?? undefined) as BenchSuiteResult;
      },
      scales ?? null,
    )) as BenchSuiteResult;
    if (pageErrors.length > 0) throw new Error(`page errors:\n${pageErrors.join("\n")}`);
    return result;
  } finally {
    await browser?.close().catch(() => {});
    await server?.close().catch(() => {});
    await rm(temporary, { recursive: true, force: true });
  }
}

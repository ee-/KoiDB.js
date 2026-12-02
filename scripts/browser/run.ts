import { build } from "esbuild";
import { chromium, type Browser } from "playwright";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer, type StaticServer } from "../support/static-server.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const output = await mkdtemp(join(tmpdir(), "koidb-browser-"));
let server: StaticServer | undefined;
let browser: Browser | undefined;

try {
  await build({
    entryPoints: [join(root, "scripts/browser/entry.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    outfile: join(output, "bundle.js"),
  });
  await writeFile(
    join(output, "index.html"),
    '<!doctype html><html><body><script type="module" src="/bundle.js"></script></body></html>',
  );

  server = await startStaticServer(output);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));

  await page.goto(`${server.url}/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__koidbBrowser !== undefined, undefined, {
    timeout: 15_000,
  });
  const result = await page.evaluate(() => window.__koidbBrowser);

  if (pageErrors.length > 0) {
    throw new Error(`Browser page errors:\n${pageErrors.join("\n")}`);
  }
  if (result === undefined) {
    throw new Error("Browser test did not publish a result");
  }
  if (!result.ok) {
    throw new Error(`Browser checks failed:\n${result.failures.join("\n")}`);
  }
  if (result.checks === 0) {
    throw new Error("Browser test ran no checks");
  }

  console.log(`browser: ${result.checks} checks passed in Chromium`);
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  await rm(output, { recursive: true, force: true });
}

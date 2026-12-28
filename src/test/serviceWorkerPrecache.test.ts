import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { FFMPEG_CORE_VERSION } from "@/lib/ffmpegCoreIntegrity";

const ROOT_DIR = path.resolve(__dirname, "../..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const DIST_SW_PATH = path.join(DIST_DIR, "sw.js");
const MAX_PRECACHE_ENTRIES = 8;
const MAX_PRECACHE_RAW_BYTES = 1024 * 1024; // 1 MiB

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

function extractPrecacheEntries(swSource: string): PrecacheEntry[] {
  const match = swSource.match(/precacheAndRoute\(\s*(\[[\s\S]*?\])\s*,\s*\{/);
  if (!match) {
    throw new Error("Could not locate precacheAndRoute([...]) in dist/sw.js");
  }
  const entries: PrecacheEntry[] = [];
  const entryRegex = /\{[^}]*url:\s*["']([^"']+)["'][^}]*\}/g;
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(match[1])) !== null) {
    const revMatch = m[0].match(/revision:\s*(?:["']([^"']+)["']|null)/);
    entries.push({
      url: m[1],
      revision: revMatch?.[1] ?? null,
    });
  }
  return entries;
}

describe("service worker app-shell precache & runtime caching guard", () => {
  beforeAll(() => {
    if (!fs.existsSync(DIST_SW_PATH)) {
      const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production" };
      delete env.VITEST;
      execSync("npm run build", { cwd: ROOT_DIR, stdio: "pipe", env });
    }
  }, 60_000);

  it("precaches only the minimal app shell (<= 8 entries, < 1 MiB raw, zero WASM/og-image/subroutes/duplicates)", () => {
    const swSource = fs.readFileSync(DIST_SW_PATH, "utf-8");
    const entries = extractPrecacheEntries(swSource);

    expect(entries.length).toBeGreaterThanOrEqual(4);
    expect(entries.length).toBeLessThanOrEqual(MAX_PRECACHE_ENTRIES);

    const urls = entries.map((e) => e.url.replace(/^\/+/, ""));
    const uniqueUrls = new Set(urls);
    expect(uniqueUrls.size).toBe(urls.length);

    expect(urls).toContain("index.html");
    expect(urls.some((u) => u.endsWith(".wasm"))).toBe(false);
    expect(urls.some((u) => u === "og-image.png" || u.endsWith("/og-image.png"))).toBe(false);
    expect(urls.filter((u) => u.endsWith(".html"))).toEqual(["index.html"]);
    expect(urls.filter((u) => /^assets\/index-.*\.js$/.test(u)).length).toBe(1);

    let totalRawBytes = 0;
    for (const relUrl of urls) {
      const fullPath = path.join(DIST_DIR, relUrl);
      expect(fs.existsSync(fullPath), `Precached file missing on disk: ${relUrl}`).toBe(true);
      totalRawBytes += fs.statSync(fullPath).size;
    }

    expect(totalRawBytes).toBeLessThan(MAX_PRECACHE_RAW_BYTES);
  });

  it("configures Workbox runtimeCaching routes and navigateFallbackDenylist for ffmpeg & onnx", () => {
    const swSource = fs.readFileSync(DIST_SW_PATH, "utf-8");

    expect(swSource).toContain("assets-js");
    expect(swSource).toContain("fonts-cache");
    expect(swSource).toContain(`ffmpeg-core-${FFMPEG_CORE_VERSION}`);
    expect(swSource).toContain("onnx-wasm-cache");
    expect(swSource).toContain("ui-images");
    expect(swSource).toContain("purgeOnQuotaError");
    expect(swSource).toMatch(/\\\/ffmpeg\\\//);
    expect(swSource).toMatch(/\\\/onnx\\\//);
  });
});

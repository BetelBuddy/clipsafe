import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT_DIR = path.resolve(__dirname, "../..");
const APP_TSX_PATH = path.join(ROOT_DIR, "src/App.tsx");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const DIST_INDEX_HTML = path.join(DIST_DIR, "index.html");
const ENTRY_GZIP_BUDGET_BYTES = 105_000;

function getEntryBundlePath(): string {
  const html = fs.readFileSync(DIST_INDEX_HTML, "utf-8");
  const match = html.match(/<script[^>]+src="(\/assets\/index-[^"]+\.js)"/);
  if (!match) {
    throw new Error("Could not locate entry script /assets/index-*.js in dist/index.html");
  }
  return path.join(DIST_DIR, match[1]);
}

describe("entry bundle regression guard", () => {
  beforeAll(() => {
    if (!fs.existsSync(DIST_INDEX_HTML)) {
      const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: "production" };
      delete env.VITEST;
      execSync("npm run build", { cwd: ROOT_DIR, stdio: "pipe", env });
    }
  }, 60_000);

  it("lazy-loads DynamicToolLoader without static toolRegistry imports in src/App.tsx", () => {
    const appSource = fs.readFileSync(APP_TSX_PATH, "utf-8");

    expect(appSource).not.toMatch(/^\s*import\s+[^;]*DynamicToolLoader/m);
    expect(appSource).not.toMatch(/^\s*import\s+[^;]*toolRegistry/m);
    expect(appSource).toMatch(
      /const\s+DynamicToolLoader\s*=\s*lazy\(\s*\(\)\s*=>\s*import\([^)]*DynamicToolLoader[^)]*\)\s*\)/,
    );
    expect(appSource).toMatch(/<Suspense\b[^>]*>[\s\S]*?<DynamicToolLoader\s*\/>[\s\S]*?<\/Suspense>/);
  });

  it("keeps toolRegistry, tool categories, and hoisted icons out of the root entry chunk", () => {
    const entryPath = getEntryBundlePath();
    const raw = fs.readFileSync(entryPath);
    const content = raw.toString("utf-8");
    const gzipBytes = zlib.gzipSync(raw, { level: 9 }).length;

    expect(gzipBytes).toBeLessThanOrEqual(ENTRY_GZIP_BUDGET_BYTES);

    // Tool definitions and category IDs from toolRegistry must not be bundled into the entry chunk
    expect(content).not.toContain('"video-basic"');
    expect(content).not.toContain('"audio-tools"');
    expect(content).not.toContain("TrimTool");
    expect(content).not.toContain("CaptionsProTool");

    // Zero lucide-react icons should remain in the entry chunk after removing unused Radix Toast
    const lucideIcons = Array.from(
      content.matchAll(
        /\("([A-Z][A-Za-z0-9]*)",\[\["(?:path|rect|circle|line|polyline|polygon|ellipse)"/g,
      ),
      (m) => m[1],
    );
    expect(lucideIcons).toEqual([]);

    // Verify toolRegistry was emitted into its own async chunk
    const assetFiles = fs.readdirSync(path.join(DIST_DIR, "assets"));
    expect(assetFiles.some((file) => /^toolRegistry-.*\.js$/.test(file))).toBe(true);
  });
});

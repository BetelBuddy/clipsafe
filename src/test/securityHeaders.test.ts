import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("vite", () => ({
  defineConfig: <T,>(config: T) => config,
}));
vi.mock("@vitejs/plugin-react-swc", () => ({
  default: () => ({ name: "mock-react" }),
}));
vi.mock("lovable-tagger", () => ({
  componentTagger: () => ({ name: "mock-tagger" }),
}));

import viteConfig from "../../vite.config";
import { SECURITY_HEADERS } from "@/lib/securityHeaders";

const EXPECTED_HEADERS: Record<string, string> = SECURITY_HEADERS;

const EXPECTED_VERCEL_EXTRA_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Cache-Control": "public, max-age=0, must-revalidate",
};

interface VercelConfig {
  headers?: Array<{
    source: string;
    headers: Array<{ key: string; value: string }>;
  }>;
  rewrites?: Array<{
    source: string;
    destination: string;
  }>;
}

describe("HTTP security headers configuration", () => {
  const vercelConfigPath = path.resolve(__dirname, "../../vercel.json");
  const vercelConfig = JSON.parse(
    fs.readFileSync(vercelConfigPath, "utf-8"),
  ) as VercelConfig;

  it("retains the SPA catch-all rewrite in vercel.json", () => {
    expect(vercelConfig.rewrites).toEqual([
      {
        source: "/(.*)",
        destination: "/index.html",
      },
    ]);
  });

  it("configures all required security headers on /(.*) in vercel.json", () => {
    const catchAllRule = vercelConfig.headers?.find(
      (rule) => rule.source === "/(.*)",
    );
    expect(catchAllRule).toBeDefined();

    const headerMap = Object.fromEntries(
      (catchAllRule?.headers ?? []).map(({ key, value }) => [key, value]),
    );
    expect(headerMap).toEqual({
      ...EXPECTED_HEADERS,
      ...EXPECTED_VERCEL_EXTRA_HEADERS,
    });
  });

  it("mirrors the exact same security headers in vite.config.ts server.headers and preview.headers", () => {
    const resolvedConfig =
      typeof viteConfig === "function"
        ? viteConfig({ command: "serve", mode: "production" })
        : viteConfig;

    expect(resolvedConfig.server?.headers).toEqual(EXPECTED_HEADERS);
    expect(resolvedConfig.preview?.headers).toEqual(EXPECTED_HEADERS);
  });
});

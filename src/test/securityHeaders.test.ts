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

const EXPECTED_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:; media-src 'self' blob: data:; img-src 'self' blob: data:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' blob: 'wasm-unsafe-eval'; connect-src 'self' blob: data: https://unpkg.com https://api.openai.com https://generativelanguage.googleapis.com https://api.anthropic.com",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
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
    expect(headerMap).toEqual(EXPECTED_HEADERS);
  });

  it("mirrors the exact same security headers in vite.config.ts preview.headers", () => {
    const resolvedConfig =
      typeof viteConfig === "function"
        ? viteConfig({ command: "serve", mode: "production" })
        : viteConfig;

    expect(resolvedConfig.preview?.headers).toEqual(EXPECTED_HEADERS);
  });
});

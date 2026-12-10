import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFFmpeg } from "@/lib/ffmpeg";
import { FFMPEG_CORE_ASSETS } from "@/lib/ffmpegCoreIntegrity";
import { useVideoStore } from "@/stores/videoStore";

interface WorkerMessage {
  id: number;
  type: string;
  data?: unknown;
}

class MockWorker {
  static instances: MockWorker[] = [];
  static postedMessages: WorkerMessage[] = [];
  onmessage: ((event: { data: WorkerMessage }) => void) | null = null;

  constructor() {
    MockWorker.instances.push(this);
  }

  postMessage(message: WorkerMessage) {
    MockWorker.postedMessages.push(message);
    if (message.type === "LOAD" && this.onmessage) {
      queueMicrotask(() => {
        this.onmessage?.({
          data: { id: message.id, type: "LOAD", data: true },
        });
      });
    }
  }

  terminate() {
    // no-op
  }
}

describe("loadFFmpeg self-hosted integrity verification", () => {
  const originalFetch = globalThis.fetch;
  const originalWorker = globalThis.Worker;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    MockWorker.instances = [];
    MockWorker.postedMessages = [];
    useVideoStore.setState({ ffmpegLoaded: false, ffmpegLoading: false });
    globalThis.Worker = MockWorker as unknown as typeof Worker;
    let blobCounter = 0;
    URL.createObjectURL = vi.fn(() => `blob:https://clipsafe.local/${++blobCounter}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.Worker = originalWorker;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("requests only same-origin paths and rejects tampered bytes before worker initialization", async () => {
    const fetchCalls: Array<{ url: string; integrity?: string }> = [];

    globalThis.fetch = async (input, init) => {
      fetchCalls.push({ url: String(input), integrity: init?.integrity });
      const body = String(input).endsWith(".wasm")
        ? "INERT_TAMPERED_WASM_MARKER"
        : "/* INERT_TAMPERED_JS_MARKER */";
      return new Response(new TextEncoder().encode(body), { status: 200 });
    };

    await expect(loadFFmpeg()).rejects.toThrow(/integrity|hash|digest/i);

    expect(fetchCalls.length).toBeGreaterThan(0);
    for (const call of fetchCalls) {
      expect(call.url).not.toMatch(/^https?:\/\//i);
      expect(call.url).not.toContain("unpkg.com");
      expect(call.url).toMatch(/^\/ffmpeg\/ffmpeg-core\.(js|wasm)$/);
      expect(call.integrity).toMatch(/^sha256-/);
    }

    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(MockWorker.instances).toHaveLength(0);
    expect(MockWorker.postedMessages).toHaveLength(0);
    expect(useVideoStore.getState().ffmpegLoaded).toBe(false);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);
  });

  it("rejects non-OK HTTP responses and resets loading state", async () => {
    globalThis.fetch = async () => new Response("Not Found", { status: 404, statusText: "Not Found" });

    await expect(loadFFmpeg()).rejects.toThrow(/404/);

    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(MockWorker.postedMessages).toHaveLength(0);
    expect(useVideoStore.getState().ffmpegLoaded).toBe(false);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);
  });

  it("loads verified same-origin core assets and posts blob URLs to the worker", async () => {
    const coreBytes = readFileSync(resolve(process.cwd(), "node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js"));
    const wasmBytes = readFileSync(resolve(process.cwd(), "node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm"));
    const fetchCalls: Array<{ url: string; integrity?: string }> = [];

    globalThis.fetch = async (input, init) => {
      const url = String(input);
      fetchCalls.push({ url, integrity: init?.integrity });
      if (url.endsWith("ffmpeg-core.js")) {
        return new Response(coreBytes, { status: 200, headers: { "Content-Type": "text/javascript" } });
      }
      if (url.endsWith("ffmpeg-core.wasm")) {
        return new Response(wasmBytes, { status: 200, headers: { "Content-Type": "application/wasm" } });
      }
      return new Response("Not Found", { status: 404 });
    };

    await loadFFmpeg();

    expect(fetchCalls).toEqual([
      { url: "/ffmpeg/ffmpeg-core.js", integrity: FFMPEG_CORE_ASSETS.core.sri },
      { url: "/ffmpeg/ffmpeg-core.wasm", integrity: FFMPEG_CORE_ASSETS.wasm.sri },
    ]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(MockWorker.postedMessages).toHaveLength(1);
    expect(MockWorker.postedMessages[0].type).toBe("LOAD");
    expect(MockWorker.postedMessages[0].data).toEqual({
      coreURL: "blob:https://clipsafe.local/1",
      wasmURL: "blob:https://clipsafe.local/2",
    });
    expect(useVideoStore.getState().ffmpegLoaded).toBe(true);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);
  });
});

describe("vercel.json security headers", () => {
  it("configures a strict CSP excluding unpkg.com and preserves COOP/COEP", () => {
    const vercelConfig = JSON.parse(
      readFileSync(resolve(process.cwd(), "vercel.json"), "utf8"),
    ) as {
      headers?: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };

    const allHeaders = (vercelConfig.headers ?? []).flatMap((rule) => rule.headers);
    const headerMap = new Map(allHeaders.map((h) => [h.key.toLowerCase(), h.value]));

    expect(headerMap.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(headerMap.get("cross-origin-embedder-policy")).toBe("credentialless");

    const csp = headerMap.get("content-security-policy");
    expect(csp).toBeDefined();
    expect(csp).not.toContain("unpkg.com");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' blob:");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("https://api.openai.com");
    expect(csp).toContain("https://generativelanguage.googleapis.com");
    expect(csp).toContain("https://api.anthropic.com");
  });
});

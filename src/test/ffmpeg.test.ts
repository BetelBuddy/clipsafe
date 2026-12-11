import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FFMPEG_CORE_ASSETS } from "@/lib/ffmpegCoreIntegrity";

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

function deferred<T>() {
  let resolveFn!: (val: T) => void;
  let rejectFn!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

describe("loadFFmpeg self-hosted integrity verification and parallel loading", () => {
  const originalFetch = globalThis.fetch;
  const originalWorker = globalThis.Worker;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(async () => {
    vi.resetModules();
    MockWorker.instances = [];
    MockWorker.postedMessages = [];
    const { useVideoStore } = await import("@/stores/videoStore");
    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      ffmpegProgress: 0,
      isProcessing: false,
      processingProgress: 0,
      processingLog: [],
      processingLabel: "",
      outputUrl: null,
      outputSize: 0,
      outputFileName: "",
    });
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

    const { loadFFmpeg } = await import("@/lib/ffmpeg");
    const { useVideoStore } = await import("@/stores/videoStore");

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

    const { loadFFmpeg } = await import("@/lib/ffmpeg");
    const { useVideoStore } = await import("@/stores/videoStore");

    await expect(loadFFmpeg()).rejects.toThrow(/404/);

    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(MockWorker.postedMessages).toHaveLength(0);
    expect(useVideoStore.getState().ffmpegLoaded).toBe(false);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);
  });

  it("fetches ffmpeg-core.js and ffmpeg-core.wasm in parallel, deduplicates callers, and verifies SHA-256", async () => {
    const coreBytes = readFileSync(resolve(process.cwd(), "node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js"));
    const wasmBytes = readFileSync(resolve(process.cwd(), "node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm"));
    const fetchCalls: Array<{ url: string; integrity?: string }> = [];
    const coreDeferred = deferred<Response>();
    const wasmDeferred = deferred<Response>();

    globalThis.fetch = (input, init) => {
      const url = String(input);
      fetchCalls.push({ url, integrity: init?.integrity });
      if (url.endsWith("ffmpeg-core.js")) return coreDeferred.promise;
      if (url.endsWith("ffmpeg-core.wasm")) return wasmDeferred.promise;
      return Promise.resolve(new Response("Not Found", { status: 404 }));
    };

    const { loadFFmpeg } = await import("@/lib/ffmpeg");
    const { useVideoStore } = await import("@/stores/videoStore");

    const p1 = loadFFmpeg();
    const p2 = loadFFmpeg();

    // Deduplicates concurrent callers and starts both fetches before either resolves
    expect(p1).toBe(p2);
    expect(fetchCalls).toEqual([
      { url: "/ffmpeg/ffmpeg-core.js", integrity: FFMPEG_CORE_ASSETS.core.sri },
      { url: "/ffmpeg/ffmpeg-core.wasm", integrity: FFMPEG_CORE_ASSETS.wasm.sri },
    ]);

    coreDeferred.resolve(new Response(coreBytes, { status: 200, headers: { "Content-Type": "text/javascript" } }));
    wasmDeferred.resolve(new Response(wasmBytes, { status: 200, headers: { "Content-Type": "application/wasm" } }));

    await Promise.all([p1, p2]);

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

  it("sets isProcessing before awaiting loadFFmpeg in runFFmpegCommand and clears it on failure", async () => {
    const coreDeferred = deferred<Response>();
    const wasmDeferred = deferred<Response>();
    globalThis.fetch = (input) =>
      String(input).endsWith("ffmpeg-core.js") ? coreDeferred.promise : wasmDeferred.promise;

    const { runFFmpegCommand } = await import("@/lib/ffmpeg");
    const { useVideoStore } = await import("@/stores/videoStore");

    const file = new File(["video-bytes"], "clip.mp4", { type: "video/mp4" });
    const commandPromise = runFFmpegCommand(file, ["-i", "input", "output.mp4"], "output.mp4");

    expect(useVideoStore.getState().isProcessing).toBe(true);
    expect(useVideoStore.getState().processingLabel).toBe("Loading video engine...");

    coreDeferred.reject(new Error("Asset unreachable"));
    wasmDeferred.resolve(new Response("Not Found", { status: 404 }));

    await expect(commandPromise).rejects.toThrow("Asset unreachable");
    expect(useVideoStore.getState().isProcessing).toBe(false);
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
    expect(csp).toContain("script-src");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("https://api.openai.com");
    expect(csp).toContain("https://generativelanguage.googleapis.com");
    expect(csp).toContain("https://api.anthropic.com");
  });
});

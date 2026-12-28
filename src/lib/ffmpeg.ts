import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import { FFMPEG_CORE_ASSETS, type FFmpegCoreAsset } from '@/lib/ffmpegCoreIntegrity';
import {
  classifyFFmpegError,
  isJobCancelledError,
  JobCancelledError,
  type ClassifiedFFmpegError,
} from '@/lib/ffmpegErrors';
import {
  DEFAULT_FONT_URL,
  DEFAULT_WASM_FONT_PATH,
  FFMPEG_FONT_PATH,
  PUBLIC_FONT_URL,
  adaptArgsForSilentClip,
  buildAtempoFilter,
  commandRequiresAudioProbe,
  commandUsesAss,
  commandUsesDrawtext,
  createZipBlob,
  getMimeType,
  injectDrawtextFont,
  resolveVirtualOutputFileName,
  stripAudioArgs,
  type ExtraInputFile,
  type RunFFmpegOptions,
} from '@/lib/ffmpegHelpers';

export {
  fetchFile,
  getMimeType,
  buildAtempoFilter,
  type ExtraInputFile,
  type RunFFmpegOptions,
};

let ffmpegInstance: FFmpeg | null = null;
let activeLoadPromise: Promise<FFmpeg> | null = null;
let activeAbortController: AbortController | null = null;
let activeJobId = 0;

const listenersAttached = new WeakSet<FFmpeg>();
const fontLoadedInstances = new WeakSet<FFmpeg>();
let captionFontInstances = new WeakSet<FFmpeg>();
const audioStreamCache = new WeakMap<File, boolean>();

let fontMounted = false;
let fontProvisioned = false;
let fontProvisionPromise: Promise<boolean> | null = null;

export const FFMPEG_FONTS_DIR = '/fonts';
export const FFMPEG_DEFAULT_FONT_NAME = 'Poppins';
export const FFMPEG_DEFAULT_FONT_FILE = 'Poppins-Bold.ttf';
export const FFMPEG_DEFAULT_FONT_URL = `/fonts/${FFMPEG_DEFAULT_FONT_FILE}`;

function getSameOriginAssetURL(relativePath: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  return `${base}${relativePath.replace(/^\/+/, '')}`;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable; cannot verify FFmpeg asset integrity.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(buffer));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchVerifiedBlobURL(asset: FFmpegCoreAsset): Promise<string> {
  const url = getSameOriginAssetURL(asset.relativePath);
  const response = await fetch(url, { integrity: asset.sri });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status} ${response.statusText}`.trim());
  }

  const buffer = await response.arrayBuffer();
  const actualSha256Hex = await computeSha256Hex(buffer);

  if (actualSha256Hex !== asset.sha256Hex) {
    throw new Error(
      `FFmpeg asset integrity check failed for ${url}: expected SHA-256 digest ${asset.sha256Hex}, got ${actualSha256Hex}`,
    );
  }

  const blob = new Blob([buffer], { type: asset.mimeType });
  return URL.createObjectURL(blob);
}

function attachListeners(ffmpeg: FFmpeg): void {
  if (listenersAttached.has(ffmpeg)) return;

  ffmpeg.on('progress', ({ progress }) => {
    const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
    useVideoStore.getState().setProgress(pct);
  });

  ffmpeg.on('log', ({ message }) => {
    useVideoStore.getState().appendLog(message);
  });

  listenersAttached.add(ffmpeg);
}

export function getFFmpeg(): FFmpeg {
  if (!ffmpegInstance) {
    ffmpegInstance = new FFmpeg();
  }
  return ffmpegInstance;
}

/**
 * Provision the bundled sans-serif caption font into FFmpeg MEMFS once and
 * cache it across exports so repeated exports avoid redundant fetches/writes.
 */
export async function ensureCaptionFont(ffmpeg?: FFmpeg): Promise<boolean> {
  if (ffmpeg && captionFontInstances.has(ffmpeg)) return true;
  if (!ffmpeg && fontProvisioned) return true;
  if (fontProvisionPromise) return fontProvisionPromise;

  fontProvisionPromise = (async () => {
    const instance = ffmpeg ?? (await loadFFmpeg());
    if (captionFontInstances.has(instance)) {
      fontProvisioned = true;
      return true;
    }
    try {
      if (typeof instance.createDir === 'function') {
        try {
          await instance.createDir(FFMPEG_FONTS_DIR);
        } catch {
          // Directory may already exist in MEMFS
        }
      }
      const fontData = await fetchFile(FFMPEG_DEFAULT_FONT_URL);
      await instance.writeFile(`${FFMPEG_FONTS_DIR}/${FFMPEG_DEFAULT_FONT_FILE}`, fontData);
      captionFontInstances.add(instance);
      fontProvisioned = true;
      return true;
    } catch (err) {
      console.warn('Failed to provision bundled caption font:', err);
      return false;
    } finally {
      fontProvisionPromise = null;
    }
  })();

  return fontProvisionPromise;
}

export function resetCaptionFontCache(): void {
  fontProvisioned = false;
  fontProvisionPromise = null;
  captionFontInstances = new WeakSet<FFmpeg>();
}

export function loadFFmpeg(): Promise<FFmpeg> {
  const store = useVideoStore.getState();

  if (store.ffmpegLoaded) {
    const existing = getFFmpeg();
    attachListeners(existing);
    return Promise.resolve(existing);
  }
  if (activeLoadPromise) {
    return activeLoadPromise;
  }

  const ffmpeg = getFFmpeg();
  attachListeners(ffmpeg);
  store.setFFmpegError(null);
  store.setFFmpegState(false, true);

  const loadJobId = activeJobId;
  let loadPromise: Promise<FFmpeg> | null = null;
  loadPromise = (async () => {
    let coreURL: string | null = null;
    let wasmURL: string | null = null;

    try {
      const corePromise = fetchVerifiedBlobURL(FFMPEG_CORE_ASSETS.core).then((url) => {
        coreURL = url;
        return url;
      });
      const wasmPromise = fetchVerifiedBlobURL(FFMPEG_CORE_ASSETS.wasm).then((url) => {
        wasmURL = url;
        return url;
      });

      const [resolvedCoreURL, resolvedWasmURL] = await Promise.all([corePromise, wasmPromise]);

      if (loadJobId !== activeJobId || ffmpegInstance !== ffmpeg) {
        if (coreURL) URL.revokeObjectURL(coreURL);
        if (wasmURL) URL.revokeObjectURL(wasmURL);
        throw new JobCancelledError('FFmpeg engine load was cancelled');
      }

      await ffmpeg.load({ coreURL: resolvedCoreURL, wasmURL: resolvedWasmURL });

      if (loadJobId !== activeJobId || ffmpegInstance !== ffmpeg) {
        throw new JobCancelledError('FFmpeg engine load was cancelled');
      }

      useVideoStore.getState().setFFmpegState(true, false);
      return ffmpeg;
    } catch (e) {
      if (coreURL) URL.revokeObjectURL(coreURL);
      if (wasmURL) URL.revokeObjectURL(wasmURL);

      if (loadJobId !== activeJobId || isJobCancelledError(e)) {
        useVideoStore.getState().setFFmpegState(false, false);
        throw new JobCancelledError('FFmpeg engine load was cancelled');
      }

      const classified = classifyFFmpegError(e, useVideoStore.getState().processingLog, 'load');
      ffmpegInstance = null;
      useVideoStore.getState().setFFmpegError(classified);
      useVideoStore.getState().setFFmpegState(false, false);
      throw e;
    } finally {
      if (activeLoadPromise === loadPromise) {
        activeLoadPromise = null;
      }
    }
  })();

  activeLoadPromise = loadPromise;
  return loadPromise;
}

export function cancelActiveJob(): void {
  activeJobId += 1;

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  const instanceToTerminate = ffmpegInstance;
  ffmpegInstance = null;
  activeLoadPromise = null;
  fontMounted = false;
  fontProvisioned = false;
  fontProvisionPromise = null;
  captionFontInstances = new WeakSet<FFmpeg>();

  if (instanceToTerminate) {
    try {
      instanceToTerminate.terminate();
    } catch {
      // Ignore errors if worker was already terminated
    }
  }

  const store = useVideoStore.getState();
  store.setFFmpegState(false, false);
  store.setFFmpegError(null);
  store.setProgress(0);
  store.setJobError(null);
  useVideoStore.setState({
    isProcessing: false,
    processingLabel: '',
    processingStage: 'idle',
    processingStartedAt: null,
    jobStatus: 'cancelled',
    jobError: null,
  });
}

/**
 * Lazily loads the bundled TTF font into FFmpeg MEMFS at `/font.ttf` (cached per instance).
 */
export async function ensureDrawtextFontLoaded(ffmpeg: FFmpeg): Promise<void> {
  if (fontLoadedInstances.has(ffmpeg)) return;
  const fontData = await fetchFile(DEFAULT_FONT_URL);
  await ffmpeg.writeFile(DEFAULT_WASM_FONT_PATH, fontData);
  if (typeof ffmpeg.createDir === 'function') {
    try {
      await ffmpeg.createDir(FFMPEG_FONTS_DIR);
    } catch {
      // Directory may already exist in MEMFS
    }
    try {
      await ffmpeg.writeFile(DEFAULT_FONT_URL, fontData);
    } catch {
      // Non-fatal if alternate path write fails
    }
  }
  fontLoadedInstances.add(ffmpeg);
  fontMounted = true;
}

/**
 * Ensures the bundled TTF font is mounted at `/font.ttf` in FFmpeg MEMFS
 * so `drawtext` filters work reliably in FFmpeg.wasm.
 */
export async function ensureFontMounted(ffmpeg: FFmpeg): Promise<boolean> {
  if (fontLoadedInstances.has(ffmpeg) || fontMounted) return true;
  try {
    const resp = await fetch(PUBLIC_FONT_URL);
    if (!resp.ok) return false;
    const buf = await resp.arrayBuffer();
    await ffmpeg.writeFile(FFMPEG_FONT_PATH, new Uint8Array(buf));
    fontLoadedInstances.add(ffmpeg);
    fontMounted = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Probes whether the input file (already written as `'input'` in WASM FS) has an audio stream.
 * Results are cached per `File` reference.
 */
export async function probeFileHasAudio(ffmpeg: FFmpeg, inputFile: File): Promise<boolean> {
  const cached = audioStreamCache.get(inputFile);
  if (cached !== undefined) {
    return cached;
  }

  let hasAudio = false;
  const onProbeLog = ({ message }: { message: string }) => {
    if (/Stream #\d+:\d+.*:\s*Audio:/i.test(message)) {
      hasAudio = true;
    }
  };

  ffmpeg.on('log', onProbeLog);
  try {
    await ffmpeg.exec(['-hide_banner', '-i', 'input']);
  } catch {
    // Expected for metadata-only probe without an output target
  } finally {
    if (typeof ffmpeg.off === 'function') {
      ffmpeg.off('log', onProbeLog);
    }
  }

  audioStreamCache.set(inputFile, hasAudio);
  return hasAudio;
}

async function safeDeleteFile(ffmpeg: FFmpeg, fileName: string): Promise<void> {
  try {
    await ffmpeg.deleteFile(fileName);
  } catch {
    /* Intentionally ignore missing or already-deleted virtual FS files */
  }
}

// ==================== Composable Helpers (PR #29) ====================

export type FFmpegInput = File | Blob | string | Uint8Array;

export interface FFmpegRunResult {
  url: string;
  size: number;
}

export type FFmpegBatchRunner = (
  args: string[],
  outputFileName: string
) => Promise<FFmpegRunResult>;

export interface RunFFmpegToolOptions {
  inputs: Record<string, FFmpegInput>;
  args: string[];
  outputFileName: string;
  downloadFileName?: string;
  processingLabel?: string;
}

export async function withFFmpegInputs<T>(
  inputs: Record<string, FFmpegInput>,
  callback: (run: FFmpegBatchRunner) => Promise<T>
): Promise<T> {
  const ffmpeg = await loadFFmpeg();
  const writtenInputs: string[] = [];

  try {
    for (const [name, input] of Object.entries(inputs)) {
      const data =
        input instanceof Uint8Array || typeof input === 'string'
          ? input
          : await fetchFile(input);
      await ffmpeg.writeFile(name, data);
      writtenInputs.push(name);
    }

    const run: FFmpegBatchRunner = async (args, outputFileName) => {
      try {
        await ffmpeg.exec(args);
        const data = await ffmpeg.readFile(outputFileName);
        const rawData = data as unknown;
        const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
        const url = URL.createObjectURL(blob);
        return { url, size: blob.size };
      } finally {
        await safeDeleteFile(ffmpeg, outputFileName);
      }
    };

    return await callback(run);
  } finally {
    for (const name of writtenInputs) {
      await safeDeleteFile(ffmpeg, name);
    }
  }
}

export async function executeFFmpeg(
  inputs: Record<string, FFmpegInput>,
  args: string[],
  outputFileName: string
): Promise<FFmpegRunResult> {
  return withFFmpegInputs(inputs, (run) => run(args, outputFileName));
}

export async function runFFmpegToolCommand({
  inputs,
  args,
  outputFileName,
  downloadFileName = outputFileName,
  processingLabel,
}: RunFFmpegToolOptions): Promise<FFmpegRunResult> {
  const store = useVideoStore.getState();
  store.setProcessing(true, processingLabel);

  let succeeded = false;
  try {
    const result = await executeFFmpeg(inputs, args, outputFileName);
    store.setOutput(result.url, result.size, downloadFileName);
    succeeded = true;
    return result;
  } finally {
    if (!succeeded) {
      useVideoStore.getState().setProcessing(false);
    }
  }
}

// ==================== Unified Job Session Manager (PR #37) ====================

export interface FFmpegSessionContext {
  ffmpeg: FFmpeg;
  signal: AbortSignal;
  trackFile: (fileName: string) => void;
  exec: (args: string[]) => Promise<void>;
}

export interface FFmpegSessionOptions {
  label?: string;
  showOverlay?: boolean;
  retry?: () => Promise<unknown>;
}

export type FFmpegSessionResult<T> =
  | { status: 'success'; data: T }
  | { status: 'cancelled' }
  | { status: 'error'; error: ClassifiedFFmpegError; rawError?: unknown };

export async function runFFmpegSession<T>(
  options: FFmpegSessionOptions,
  task: (ctx: FFmpegSessionContext) => Promise<T>
): Promise<FFmpegSessionResult<T>> {
  const store = useVideoStore.getState();
  const showOverlay = options.showOverlay !== false;
  const effectiveLabel = options.label || (store.isProcessing ? store.processingLabel : '') || 'Processing...';
  const needsEngineLoad = !store.ffmpegLoaded;

  const controller = new AbortController();
  activeAbortController = controller;
  activeJobId += 1;
  const myJobId = activeJobId;

  if (options.retry) {
    store.setLastJob({ label: effectiveLabel, retry: options.retry });
  }

  if (showOverlay) {
    store.setProcessing(
      true,
      needsEngineLoad ? 'Loading video engine...' : effectiveLabel,
      needsEngineLoad ? 'loading' : 'staging'
    );
  } else {
    store.clearLogs();
    store.setProgress(0);
    store.setJobError(null);
    store.setJobStatus('running');
  }

  const tempFiles = new Set<string>();
  const trackFile = (fileName: string) => {
    if (fileName) tempFiles.add(fileName);
  };

  let ffmpeg: FFmpeg | null = null;
  let succeeded = false;

  try {
    ffmpeg = await loadFFmpeg();
    if (controller.signal.aborted) {
      throw new JobCancelledError();
    }

    if (showOverlay && needsEngineLoad) {
      useVideoStore.getState().setProcessing(true, effectiveLabel, 'staging');
    }

    const activeFfmpeg = ffmpeg;
    const exec = async (args: string[]) => {
      if (controller.signal.aborted) {
        throw new JobCancelledError();
      }
      const exitCode = await activeFfmpeg.exec(args);
      if (controller.signal.aborted) {
        throw new JobCancelledError();
      }
      if (typeof exitCode === 'number' && exitCode !== 0) {
        throw new Error(`Conversion failed (exit code ${exitCode})`);
      }
    };

    const data = await task({
      ffmpeg: activeFfmpeg,
      signal: controller.signal,
      trackFile,
      exec,
    });

    if (controller.signal.aborted) {
      throw new JobCancelledError();
    }

    succeeded = true;
    return { status: 'success', data };
  } catch (err) {
    if (controller.signal.aborted || isJobCancelledError(err)) {
      if (activeJobId === myJobId) {
        useVideoStore.setState({
          isProcessing: false,
          jobStatus: 'cancelled',
          jobError: null,
        });
      }
      return { status: 'cancelled' };
    }

    const classified = classifyFFmpegError(err, useVideoStore.getState().processingLog, 'job');
    if (activeJobId === myJobId) {
      if (showOverlay) {
        useVideoStore.setState({
          isProcessing: false,
          jobStatus: 'error',
          jobError: classified,
        });
      } else {
        useVideoStore.setState({
          isProcessing: false,
          jobStatus: 'error',
        });
      }
    }
    return { status: 'error', error: classified, rawError: err };
  } finally {
    if (!controller.signal.aborted && ffmpeg && ffmpeg === ffmpegInstance) {
      for (const fileName of tempFiles) {
        await safeDeleteFile(ffmpeg, fileName);
      }
    }

    if (activeJobId === myJobId) {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      if (succeeded) {
        useVideoStore.setState({
          isProcessing: false,
          processingStage: 'idle',
          processingStartedAt: null,
          jobStatus: 'idle',
          jobError: null,
        });
      } else {
        useVideoStore.setState({
          isProcessing: false,
          processingStage: 'idle',
          processingStartedAt: null,
        });
      }
    }
  }
}

export async function retryLastJob(): Promise<unknown> {
  const { lastJob, clearJobError } = useVideoStore.getState();
  if (!lastJob) return null;
  clearJobError();
  return lastJob.retry();
}

// ==================== Hardened Single-Command Runner (#25 + #37 + #38) ====================

export interface RunFFmpegResult {
  url: string;
  size: number;
  duration?: number | null;
  processingMs?: number;
  logs?: string[];
  framePreviews?: string[];
  frameCount?: number;
}

async function probeMediaDuration(url: string, mimeType: string): Promise<number | null> {
  if (!mimeType.startsWith('video/') && !mimeType.startsWith('audio/')) return null;
  if (typeof document === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;

  return new Promise((resolve) => {
    const el = document.createElement(mimeType.startsWith('audio/') ? 'audio' : 'video');
    el.preload = 'metadata';
    const timer = window.setTimeout(() => resolve(null), 2500);
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      resolve(Number.isFinite(el.duration) ? el.duration : null);
    };
    el.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    el.src = url;
  });
}

export async function runFFmpegCommand(
  inputFile: File,
  args: string[],
  outputFileName: string,
  options: RunFFmpegOptions = {}
): Promise<RunFFmpegResult> {
  const initialStore = useVideoStore.getState();
  const targetLabel =
    options.label || (initialStore.isProcessing ? initialStore.processingLabel : '') || 'Processing...';
  const showOverlay = options.showOverlay !== false;
  const updateStoreOutput = options.updateStoreOutput !== false;
  const startedAt = Date.now();

  const result = await runFFmpegSession(
    {
      label: targetLabel,
      showOverlay,
      retry: () => runFFmpegCommand(inputFile, args, outputFileName, options),
    },
    async ({ ffmpeg, signal, trackFile }) => {
      const extraInputs = options.extraInputs ?? [];
      let virtualOutputFileName =
        options.virtualOutputFileName ?? resolveVirtualOutputFileName(args, outputFileName);

      trackFile('input');
      for (const extra of extraInputs) {
        trackFile(extra.name);
      }
      if (!options.analyzeOnly && !options.outputPattern) {
        trackFile(virtualOutputFileName);
      }

      const capturedLogs: string[] = [];
      const onLog = ({ message }: { message: string }) => {
        if (message) capturedLogs.push(message);
      };
      ffmpeg.on('log', onLog);

      try {
        if (showOverlay) {
          useVideoStore.getState().setProcessingStage('staging');
        }
        await ffmpeg.writeFile('input', await fetchFile(inputFile));

        for (const extra of extraInputs) {
          const payload = extra.data !== undefined ? extra.data : extra.file;
          if (payload === undefined) continue;
          if (typeof payload === 'string' || payload instanceof Uint8Array) {
            await ffmpeg.writeFile(extra.name, payload);
          } else {
            await ffmpeg.writeFile(extra.name, await fetchFile(payload));
          }
        }

        let finalArgs = [...args];

        if (commandUsesAss(finalArgs)) {
          await ensureCaptionFont(ffmpeg);
        }

        if (commandUsesDrawtext(finalArgs)) {
          await ensureDrawtextFontLoaded(ffmpeg);
          finalArgs = injectDrawtextFont(finalArgs, DEFAULT_WASM_FONT_PATH);
        } else if (finalArgs.some((a) => a.includes(FFMPEG_FONT_PATH) || a.includes('subtitles='))) {
          await ensureFontMounted(ffmpeg);
        }

        if (!options.analyzeOnly && commandRequiresAudioProbe(finalArgs)) {
          const hasAudio = await probeFileHasAudio(ffmpeg, inputFile);
          if (!hasAudio) {
            finalArgs = adaptArgsForSilentClip(finalArgs);
          }
        }

        virtualOutputFileName =
          options.virtualOutputFileName ?? resolveVirtualOutputFileName(finalArgs, outputFileName);
        if (!options.analyzeOnly && !options.outputPattern) {
          trackFile(virtualOutputFileName);
        }

        if (signal.aborted) {
          throw new JobCancelledError();
        }

        if (showOverlay) {
          useVideoStore.getState().setProcessingStage('encoding');
        }
        let exitCode = await ffmpeg.exec(finalArgs);

        if (signal.aborted) {
          throw new JobCancelledError();
        }

        // Zero-audio fallback for commands that didn't trigger proactive audio probing
        if (
          exitCode !== 0 &&
          !options.analyzeOnly &&
          options.allowZeroAudioFallback !== false &&
          (finalArgs.some((a) => a === '-af' || a === '-filter:a') ||
            finalArgs.some((a, idx) => a === '-map' && /:a/.test(finalArgs[idx + 1] || ''))) &&
          capturedLogs.some((l) => /does not contain any stream|matches no streams|Stream specifier :a/i.test(l))
        ) {
          const fallbackArgs = stripAudioArgs(finalArgs);
          exitCode = await ffmpeg.exec(fallbackArgs);
        }

        if (options.analyzeOnly) {
          return { url: '', size: 0, processingMs: Date.now() - startedAt, logs: capturedLogs };
        }

        if (typeof exitCode === 'number' && exitCode !== 0) {
          const errorLine =
            [...capturedLogs]
              .reverse()
              .find((line) => /error|invalid|no such|cannot|failed|unable/i.test(line)) ||
            capturedLogs[capturedLogs.length - 1];
          throw new Error(
            errorLine
              ? `FFmpeg failed (exit code ${exitCode}): ${errorLine}`
              : `FFmpeg failed with exit code ${exitCode}.`
          );
        }

        if (showOverlay) {
          useVideoStore.getState().setProcessingStage('finalizing');
        }

        // Multi-frame ZIP extraction mode
        if (options.outputPattern) {
          const { prefix, ext, maxPreviews = 12 } = options.outputPattern;
          const entries = await ffmpeg.listDir('/');
          const frameFiles = entries
            .filter((e) => !e.isDir && e.name.startsWith(prefix) && e.name.endsWith(`.${ext}`))
            .map((e) => e.name)
            .sort();

          if (frameFiles.length === 0) {
            throw new Error('No frames were extracted from this video.');
          }

          const zipInputs: { name: string; data: Uint8Array }[] = [];
          const previews: string[] = [];
          const frameMime = getMimeType(`frame.${ext}`);

          for (let i = 0; i < frameFiles.length; i++) {
            const fname = frameFiles[i];
            trackFile(fname);
            const raw = (await ffmpeg.readFile(fname)) as Uint8Array;
            zipInputs.push({ name: fname, data: raw });
            if (i < maxPreviews) {
              previews.push(URL.createObjectURL(new Blob([raw as BlobPart], { type: frameMime })));
            }
            await safeDeleteFile(ffmpeg, fname);
          }

          const zipBlob = createZipBlob(zipInputs);
          const url = URL.createObjectURL(zipBlob);
          const processingMs = Date.now() - startedAt;
          if (updateStoreOutput) {
            useVideoStore.getState().setOutput(url, zipBlob.size, outputFileName, {
              framePreviews: previews,
              frameCount: frameFiles.length,
              processingMs,
            });
          }
          return {
            url,
            size: zipBlob.size,
            processingMs,
            logs: capturedLogs,
            framePreviews: previews,
            frameCount: frameFiles.length,
          };
        }

        const data = await ffmpeg.readFile(virtualOutputFileName);
        const mimeType = getMimeType(outputFileName);
        const blob = new Blob([data as unknown as BlobPart], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const duration = await probeMediaDuration(url, mimeType);
        const processingMs = Date.now() - startedAt;

        if (updateStoreOutput) {
          useVideoStore.getState().setOutput(url, blob.size, outputFileName, { duration, processingMs });
        }
        return { url, size: blob.size, duration, processingMs, logs: capturedLogs };
      } catch (err) {
        // Ensure any partially extracted sequence frames are cleaned up on failure
        if (options.outputPattern && typeof ffmpeg.listDir === 'function') {
          try {
            const { prefix, ext } = options.outputPattern;
            const entries = await ffmpeg.listDir('/');
            for (const e of entries) {
              if (!e.isDir && e.name.startsWith(prefix) && e.name.endsWith(`.${ext}`)) {
                await safeDeleteFile(ffmpeg, e.name);
              }
            }
          } catch {
            // Best-effort cleanup
          }
        }
        throw err;
      } finally {
        if (typeof ffmpeg.off === 'function') {
          ffmpeg.off('log', onLog);
        }
      }
    }
  );

  if (result.status === 'success') {
    return result.data;
  }
  if (result.status === 'cancelled') {
    return null as unknown as RunFFmpegResult;
  }
  throw result.rawError instanceof Error
    ? result.rawError
    : new Error(result.error.rawError || result.error.message);
}

// ==================== Staged Batch Runner (PR #3) ====================

export interface FFmpegBatchCommand {
  args: string[];
  outputFileName: string;
}

export interface FFmpegBatchResult {
  url: string;
  name: string;
  size: number;
}

export async function runFFmpegBatch(
  inputFile: File,
  commands: FFmpegBatchCommand[],
  processingLabel = 'Processing...'
): Promise<FFmpegBatchResult[]> {
  if (commands.length === 0) return [];

  const ffmpeg = await loadFFmpeg();
  const store = useVideoStore.getState();
  store.setProcessing(true, processingLabel);

  const results: FFmpegBatchResult[] = [];
  let inputStaged = false;

  try {
    await ffmpeg.writeFile('input', await fetchFile(inputFile));
    inputStaged = true;

    for (const { args, outputFileName } of commands) {
      try {
        await ffmpeg.exec(args);
        const data = await ffmpeg.readFile(outputFileName);
        const rawData = data as unknown;
        const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
        const url = URL.createObjectURL(blob);
        results.push({ url, name: outputFileName, size: blob.size });
      } finally {
        await safeDeleteFile(ffmpeg, outputFileName);
      }
    }

    return results;
  } catch (err) {
    for (const result of results) {
      URL.revokeObjectURL(result.url);
    }
    throw err;
  } finally {
    if (inputStaged) {
      await safeDeleteFile(ffmpeg, 'input');
    }
    store.setProcessing(false);
  }
}

/** @internal Test helper to reset module-level singleton state between unit tests */
export function __resetFFmpegManagerForTests(): void {
  activeJobId += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  ffmpegInstance = null;
  activeLoadPromise = null;
  fontMounted = false;
  fontProvisioned = false;
  fontProvisionPromise = null;
}

// ==================== Download & Formatting Helpers ====================

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00:00.000';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

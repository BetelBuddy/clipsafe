import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import { FFMPEG_CORE_ASSETS, type FFmpegCoreAsset } from '@/lib/ffmpegCoreIntegrity';
import {
  FFMPEG_FONT_PATH,
  PUBLIC_FONT_URL,
  createZipBlob,
  getMimeType,
  stripAudioArgs,
} from '@/lib/ffmpegHelpers';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;
const listenersAttached = new WeakSet<FFmpeg>();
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
  if (fontProvisioned) return true;
  if (fontProvisionPromise) return fontProvisionPromise;

  fontProvisionPromise = (async () => {
    const instance = ffmpeg ?? (await loadFFmpeg());
    try {
      try {
        await instance.createDir(FFMPEG_FONTS_DIR);
      } catch {
        // Directory may already exist in MEMFS
      }
      const fontData = await fetchFile(FFMPEG_DEFAULT_FONT_URL);
      await instance.writeFile(`${FFMPEG_FONTS_DIR}/${FFMPEG_DEFAULT_FONT_FILE}`, fontData);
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
}

export function loadFFmpeg(): Promise<FFmpeg> {
  const ffmpeg = getFFmpeg();
  const store = useVideoStore.getState();

  if (store.ffmpegLoaded) return Promise.resolve(ffmpeg);
  if (ffmpegLoadPromise) return ffmpegLoadPromise;

  store.setFFmpegState(false, true);

  if (!listenersAttached.has(ffmpeg)) {
    ffmpeg.on('progress', ({ progress }) => {
      const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
      useVideoStore.getState().setProgress(pct);
    });

    ffmpeg.on('log', ({ message }) => {
      useVideoStore.getState().appendLog(message);
    });

    listenersAttached.add(ffmpeg);
  }

  ffmpegLoadPromise = (async () => {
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
      await ffmpeg.load({ coreURL: resolvedCoreURL, wasmURL: resolvedWasmURL });
      useVideoStore.getState().setFFmpegState(true, false);
      return ffmpeg;
    } catch (e) {
      if (coreURL) URL.revokeObjectURL(coreURL);
      if (wasmURL) URL.revokeObjectURL(wasmURL);
      useVideoStore.getState().setFFmpegState(false, false);
      throw e;
    } finally {
      ffmpegLoadPromise = null;
    }
  })();

  return ffmpegLoadPromise;
}

/**
 * Ensures the bundled TTF font is mounted at `/font.ttf` in FFmpeg MEMFS
 * so `drawtext` filters work reliably in FFmpeg.wasm.
 */
export async function ensureFontMounted(ffmpeg: FFmpeg): Promise<boolean> {
  if (fontMounted) return true;
  try {
    const resp = await fetch(PUBLIC_FONT_URL);
    if (!resp.ok) return false;
    const buf = await resp.arrayBuffer();
    await ffmpeg.writeFile(FFMPEG_FONT_PATH, new Uint8Array(buf));
    fontMounted = true;
    return true;
  } catch {
    return false;
  }
}

export { fetchFile, getMimeType };

export interface ExtraInputFile {
  name: string;
  file: File | Blob | Uint8Array | string;
}

export interface RunFFmpegOptions {
  label?: string;
  extraInputs?: ExtraInputFile[];
  /** For multi-frame exports (e.g. 'frame_%04d.png'), packs all matching frames into a ZIP */
  outputPattern?: { prefix: string; ext: string; maxPreviews?: number };
  /** For analysis tools: runs FFmpeg and returns captured log lines without reading an output file */
  analyzeOnly?: boolean;
  /** Retry automatically without audio args if input has no audio stream */
  allowZeroAudioFallback?: boolean;
}

export interface RunFFmpegResult {
  url: string;
  size: number;
  duration?: number | null;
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
  const targetLabel = options.label || (initialStore.isProcessing ? initialStore.processingLabel : '') || 'Processing...';
  const needsEngineLoad = !initialStore.ffmpegLoaded;

  initialStore.setProcessing(true, needsEngineLoad ? 'Loading video engine...' : targetLabel);

  let ffmpeg: FFmpeg;
  try {
    ffmpeg = await loadFFmpeg();
  } catch (err) {
    useVideoStore.getState().setProcessing(false);
    throw err;
  }

  const store = useVideoStore.getState();
  if (needsEngineLoad) {
    store.setProcessing(true, targetLabel);
  }

  const writtenFiles: string[] = ['input'];
  const capturedLogs: string[] = [];
  const onLog = ({ message }: { message: string }) => {
    capturedLogs.push(message);
  };
  ffmpeg.on('log', onLog);

  try {
    // Auto-mount bundled font if args reference drawtext or /font.ttf
    const needsFont = args.some((a) => a.includes('drawtext') || a.includes(FFMPEG_FONT_PATH) || a.includes('subtitles='));
    if (needsFont) {
      await ensureFontMounted(ffmpeg);
    }

    await ffmpeg.writeFile('input', await fetchFile(inputFile));

    if (options.extraInputs && options.extraInputs.length > 0) {
      for (const extra of options.extraInputs) {
        if (typeof extra.file === 'string') {
          await ffmpeg.writeFile(extra.name, extra.file);
        } else if (extra.file instanceof Uint8Array) {
          await ffmpeg.writeFile(extra.name, extra.file);
        } else {
          await ffmpeg.writeFile(extra.name, await fetchFile(extra.file));
        }
        writtenFiles.push(extra.name);
      }
    }

    let exitCode = await ffmpeg.exec(args);

    // Zero-audio fallback: if FFmpeg exited non-zero and logs indicate missing audio stream
    if (
      exitCode !== 0 &&
      !options.analyzeOnly &&
      options.allowZeroAudioFallback !== false &&
      args.some((a) => a === '-af' || a === '-filter:a') &&
      capturedLogs.some((l) => /does not contain any stream|matches no streams|Stream specifier :a/i.test(l))
    ) {
      const fallbackArgs = stripAudioArgs(args);
      exitCode = await ffmpeg.exec(fallbackArgs);
    }

    if (options.analyzeOnly) {
      store.setProcessing(false);
      return { url: '', size: 0, logs: capturedLogs };
    }

    if (exitCode !== 0) {
      const errTail = capturedLogs.slice(-6).join('\n');
      throw new Error(`FFmpeg exited with code ${exitCode}${errTail ? `:\n${errTail}` : ''}`);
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
        const raw = (await ffmpeg.readFile(fname)) as Uint8Array;
        zipInputs.push({ name: fname, data: raw });
        if (i < maxPreviews) {
          previews.push(URL.createObjectURL(new Blob([raw as BlobPart], { type: frameMime })));
        }
        try { await ffmpeg.deleteFile(fname); } catch { /* ignore */ }
      }

      const zipBlob = createZipBlob(zipInputs);
      const url = URL.createObjectURL(zipBlob);
      store.setOutput(url, zipBlob.size, outputFileName, {
        framePreviews: previews,
        frameCount: frameFiles.length,
      });
      return {
        url,
        size: zipBlob.size,
        logs: capturedLogs,
        framePreviews: previews,
        frameCount: frameFiles.length,
      };
    }

    const data = await ffmpeg.readFile(outputFileName);
    const mimeType = getMimeType(outputFileName);
    const blob = new Blob([data as unknown as BlobPart], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const duration = await probeMediaDuration(url, mimeType);

    try { await ffmpeg.deleteFile(outputFileName); } catch { /* ignore */ }

    store.setOutput(url, blob.size, outputFileName, { duration });
    return { url, size: blob.size, duration, logs: capturedLogs };
  } catch (err) {
    store.setProcessing(false);
    throw err;
  } finally {
    ffmpeg.off('log', onLog);
    for (const f of writtenFiles) {
      try { await ffmpeg.deleteFile(f); } catch { /* ignore */ }
    }
  }
}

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
        try { await ffmpeg.deleteFile(outputFileName); } catch (e) { /* Intentionally empty */ }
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
      try { await ffmpeg.deleteFile('input'); } catch (e) { /* Intentionally empty */ }
    }
    store.setProcessing(false);
  }
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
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

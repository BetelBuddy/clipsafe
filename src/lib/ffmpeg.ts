import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import { FFMPEG_CORE_ASSETS, type FFmpegCoreAsset } from '@/lib/ffmpegCoreIntegrity';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;
const listenersAttached = new WeakSet<FFmpeg>();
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
      useVideoStore.getState().setProgress(Math.round(progress * 100));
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

export { fetchFile };

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska',
    avi: 'video/x-msvideo', mov: 'video/quicktime', gif: 'image/gif',
    mp3: 'audio/mpeg', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg',
  };
  return map[ext || ''] || 'application/octet-stream';
}

export async function runFFmpegCommand(
  inputFile: File,
  args: string[],
  outputFileName: string
): Promise<{ url: string; size: number }> {
  const initialStore = useVideoStore.getState();
  const existingLabel = initialStore.isProcessing ? initialStore.processingLabel : '';
  const needsEngineLoad = !initialStore.ffmpegLoaded;

  initialStore.setProcessing(true, needsEngineLoad ? 'Loading video engine...' : existingLabel);

  try {
    const ffmpeg = await loadFFmpeg();
    if (needsEngineLoad) {
      useVideoStore.getState().setProcessing(true, existingLabel);
    }

    await ffmpeg.writeFile('input', await fetchFile(inputFile));
    await ffmpeg.exec(args);
    const data = await ffmpeg.readFile(outputFileName);
    const rawData = data as unknown;
    const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
    const url = URL.createObjectURL(blob);

    try { await ffmpeg.deleteFile('input'); } catch (e) { /* Intentionally empty */ }
    try { await ffmpeg.deleteFile(outputFileName); } catch (e) { /* Intentionally empty */ }

    useVideoStore.getState().setOutput(url, blob.size, outputFileName);
    return { url, size: blob.size };
  } catch (e) {
    useVideoStore.getState().setProcessing(false);
    throw e;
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
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatTimecode(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}.${ms.toString().padStart(3,'0')}`;
}

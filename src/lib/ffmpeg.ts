import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import { FFMPEG_CORE_ASSETS, type FFmpegCoreAsset } from '@/lib/ffmpegCoreIntegrity';

let ffmpegInstance: FFmpeg | null = null;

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

export async function loadFFmpeg(): Promise<FFmpeg> {
  const ffmpeg = getFFmpeg();
  const store = useVideoStore.getState();

  if (store.ffmpegLoaded) return ffmpeg;
  if (store.ffmpegLoading) {
    // Wait for existing load
    return new Promise((resolve) => {
      const unsub = useVideoStore.subscribe((s) => {
        if (s.ffmpegLoaded) { unsub(); resolve(ffmpeg); }
      });
    });
  }

  store.setFFmpegState(false, true);

  ffmpeg.on('progress', ({ progress }) => {
    useVideoStore.getState().setProgress(Math.round(progress * 100));
  });

  ffmpeg.on('log', ({ message }) => {
    useVideoStore.getState().appendLog(message);
  });

  let coreURL: string | null = null;
  let wasmURL: string | null = null;

  try {
    coreURL = await fetchVerifiedBlobURL(FFMPEG_CORE_ASSETS.core);
    wasmURL = await fetchVerifiedBlobURL(FFMPEG_CORE_ASSETS.wasm);

    await ffmpeg.load({
      coreURL,
      wasmURL,
    });
    store.setFFmpegState(true, false);
  } catch (e) {
    if (coreURL) URL.revokeObjectURL(coreURL);
    if (wasmURL) URL.revokeObjectURL(wasmURL);
    store.setFFmpegState(false, false);
    throw e;
  }

  return ffmpeg;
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
  const ffmpeg = await loadFFmpeg();
  const store = useVideoStore.getState();
  store.setProcessing(true);

  await ffmpeg.writeFile('input', await fetchFile(inputFile));
  await ffmpeg.exec(args);
  const data = await ffmpeg.readFile(outputFileName);
  const rawData = data as unknown;
  const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
  const url = URL.createObjectURL(blob);

  try { await ffmpeg.deleteFile('input'); } catch (e) { /* Intentionally empty */ }
  try { await ffmpeg.deleteFile(outputFileName); } catch (e) { /* Intentionally empty */ }

  store.setOutput(url, blob.size, outputFileName);
  return { url, size: blob.size };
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

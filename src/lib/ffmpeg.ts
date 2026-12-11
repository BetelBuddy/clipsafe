import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL, fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import {
  DEFAULT_FONT_URL,
  DEFAULT_WASM_FONT_PATH,
  adaptArgsForSilentClip,
  buildAtempoFilter,
  commandRequiresAudioProbe,
  commandUsesDrawtext,
  injectDrawtextFont,
  resolveVirtualOutputFileName,
  type ExtraInputFile,
  type RunFFmpegOptions,
} from './ffmpegHelpers';

export { buildAtempoFilter, type ExtraInputFile, type RunFFmpegOptions };

let ffmpegInstance: FFmpeg | null = null;
const fontLoadedInstances = new WeakSet<FFmpeg>();
const audioStreamCache = new WeakMap<File, boolean>();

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

  try {
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    store.setFFmpegState(true, false);
  } catch (e) {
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
    webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    mp3: 'audio/mpeg', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg',
    flac: 'audio/flac',
  };
  return map[ext || ''] || 'application/octet-stream';
}

export async function ensureDrawtextFontLoaded(ffmpeg: FFmpeg): Promise<void> {
  if (fontLoadedInstances.has(ffmpeg)) return;
  const fontData = await fetchFile(DEFAULT_FONT_URL);
  await ffmpeg.writeFile(DEFAULT_WASM_FONT_PATH, fontData);
  fontLoadedInstances.add(ffmpeg);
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
    // `-i input` without an output exits non-zero immediately after printing stream metadata
    await ffmpeg.exec(['-hide_banner', '-i', 'input']);
  } catch {
    // Expected for metadata-only probe without an output target
  } finally {
    ffmpeg.off('log', onProbeLog);
  }

  audioStreamCache.set(inputFile, hasAudio);
  return hasAudio;
}

export async function runFFmpegCommand(
  inputFile: File,
  args: string[],
  outputFileName: string,
  options?: RunFFmpegOptions
): Promise<{ url: string; size: number }> {
  const ffmpeg = await loadFFmpeg();
  const store = useVideoStore.getState();
  store.setProcessing(true);

  const extraInputs = options?.extraInputs ?? [];
  let virtualOutputFileName =
    options?.virtualOutputFileName ?? resolveVirtualOutputFileName(args, outputFileName);
  let succeeded = false;

  try {
    await ffmpeg.writeFile('input', await fetchFile(inputFile));

    for (const extra of extraInputs) {
      const extraData =
        extra.data instanceof Uint8Array ? extra.data : await fetchFile(extra.data);
      await ffmpeg.writeFile(extra.name, extraData);
    }

    let finalArgs = [...args];

    if (commandUsesDrawtext(finalArgs)) {
      await ensureDrawtextFontLoaded(ffmpeg);
      finalArgs = injectDrawtextFont(finalArgs, DEFAULT_WASM_FONT_PATH);
    }

    if (commandRequiresAudioProbe(finalArgs)) {
      const hasAudio = await probeFileHasAudio(ffmpeg, inputFile);
      if (!hasAudio) {
        finalArgs = adaptArgsForSilentClip(finalArgs);
      }
    }

    virtualOutputFileName =
      options?.virtualOutputFileName ?? resolveVirtualOutputFileName(finalArgs, outputFileName);

    const execLogs: string[] = [];
    const onExecLog = ({ message }: { message: string }) => {
      if (message) execLogs.push(message);
    };
    ffmpeg.on('log', onExecLog);
    let exitCode: number;
    try {
      exitCode = await ffmpeg.exec(finalArgs);
    } finally {
      ffmpeg.off('log', onExecLog);
    }

    if (exitCode !== 0) {
      const errorLine =
        [...execLogs]
          .reverse()
          .find((line) => /error|invalid|no such|cannot|failed|unable/i.test(line)) ||
        execLogs[execLogs.length - 1];
      throw new Error(
        errorLine
          ? `FFmpeg failed (exit code ${exitCode}): ${errorLine}`
          : `FFmpeg failed with exit code ${exitCode}.`
      );
    }

    const data = await ffmpeg.readFile(virtualOutputFileName);
    const rawData = data as unknown;
    const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
    const url = URL.createObjectURL(blob);

    store.setOutput(url, blob.size, outputFileName);
    succeeded = true;
    return { url, size: blob.size };
  } finally {
    try { await ffmpeg.deleteFile('input'); } catch { /* Intentionally empty */ }
    for (const extra of extraInputs) {
      try { await ffmpeg.deleteFile(extra.name); } catch { /* Intentionally empty */ }
    }
    try { await ffmpeg.deleteFile(virtualOutputFileName); } catch { /* Intentionally empty */ }
    if (!succeeded || useVideoStore.getState().isProcessing) {
      useVideoStore.getState().setProcessing(false);
    }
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

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL, fetchFile } from '@ffmpeg/util';
import { useVideoStore } from '@/stores/videoStore';
import {
  classifyFFmpegError,
  isJobCancelledError,
  JobCancelledError,
  type ClassifiedFFmpegError,
} from '@/lib/ffmpegErrors';

let ffmpegInstance: FFmpeg | null = null;
const listenersAttachedTo = new WeakSet<FFmpeg>();
let activeLoadPromise: Promise<FFmpeg> | null = null;
let activeAbortController: AbortController | null = null;
let activeJobId = 0;

function attachFFmpegListeners(ffmpeg: FFmpeg): void {
  if (listenersAttachedTo.has(ffmpeg)) return;
  listenersAttachedTo.add(ffmpeg);

  ffmpeg.on('progress', ({ progress }) => {
    if (ffmpeg !== ffmpegInstance) return;
    const clamped = Math.max(0, Math.min(100, Math.round(progress * 100)));
    useVideoStore.getState().setProgress(clamped);
  });

  ffmpeg.on('log', ({ message }) => {
    if (ffmpeg !== ffmpegInstance) return;
    useVideoStore.getState().appendLog(message);
  });
}

export function getFFmpeg(): FFmpeg {
  if (!ffmpegInstance) {
    ffmpegInstance = new FFmpeg();
  }
  return ffmpegInstance;
}

export async function loadFFmpeg(): Promise<FFmpeg> {
  const store = useVideoStore.getState();

  if (store.ffmpegLoaded && ffmpegInstance) {
    return ffmpegInstance;
  }

  if (activeLoadPromise) {
    return activeLoadPromise;
  }

  const ffmpeg = getFFmpeg();
  attachFFmpegListeners(ffmpeg);
  store.setFFmpegError(null);
  store.setFFmpegState(false, true);

  const loadPromise = (async () => {
    try {
      const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
      await ffmpeg.load({
        coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
      });

      if (ffmpeg !== ffmpegInstance) {
        throw new JobCancelledError('FFmpeg engine load was cancelled');
      }

      useVideoStore.getState().setFFmpegError(null);
      useVideoStore.getState().setFFmpegState(true, false);
      return ffmpeg;
    } catch (e) {
      if (ffmpeg !== ffmpegInstance || isJobCancelledError(e)) {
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
    jobStatus: 'cancelled',
    jobError: null,
  });
}

export { fetchFile };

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
  | { status: 'error'; error: ClassifiedFFmpegError };

export async function runFFmpegSession<T>(
  options: FFmpegSessionOptions,
  task: (ctx: FFmpegSessionContext) => Promise<T>
): Promise<FFmpegSessionResult<T>> {
  const store = useVideoStore.getState();
  const showOverlay = options.showOverlay !== false;
  const effectiveLabel = options.label || store.processingLabel || 'Processing...';

  const controller = new AbortController();
  activeAbortController = controller;
  activeJobId += 1;
  const myJobId = activeJobId;

  if (options.retry) {
    store.setLastJob({ label: effectiveLabel, retry: options.retry });
  }

  if (showOverlay) {
    store.setProcessing(true, effectiveLabel);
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
    return { status: 'error', error: classified };
  } finally {
    if (!controller.signal.aborted && ffmpeg && ffmpeg === ffmpegInstance) {
      for (const fileName of tempFiles) {
        try {
          await ffmpeg.deleteFile(fileName);
        } catch {
          // Intentionally ignore missing or already-deleted virtual FS files
        }
      }
    }

    if (activeJobId === myJobId) {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      if (succeeded) {
        useVideoStore.setState({
          isProcessing: false,
          jobStatus: 'idle',
          jobError: null,
        });
      } else {
        useVideoStore.setState({ isProcessing: false });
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
  outputFileName: string,
  options?: { label?: string }
): Promise<{ url: string; size: number } | null> {
  const effectiveLabel = options?.label || useVideoStore.getState().processingLabel || 'Processing...';

  const result = await runFFmpegSession(
    {
      label: effectiveLabel,
      showOverlay: true,
      retry: () => runFFmpegCommand(inputFile, args, outputFileName, { label: effectiveLabel }),
    },
    async ({ ffmpeg, trackFile, exec }) => {
      trackFile('input');
      trackFile(outputFileName);

      await ffmpeg.writeFile('input', await fetchFile(inputFile));
      await exec(args);
      const data = await ffmpeg.readFile(outputFileName);
      const rawData = data as unknown;
      const blob = new Blob([rawData as BlobPart], { type: getMimeType(outputFileName) });
      const url = URL.createObjectURL(blob);

      useVideoStore.getState().setOutput(url, blob.size, outputFileName);
      return { url, size: blob.size };
    }
  );

  return result.status === 'success' ? result.data : null;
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

/**
 * Browser-private, hardware-accelerated WebCodecs media & export engine
 * powered by dynamically imported `mediabunny` (0 runtime deps).
 *
 * IMPORTANT: Never statically import `mediabunny` in the main bundle or
 * `EditorLayout` shell — always load it lazily via `loadMediabunny()`.
 */

type MediabunnyModule = typeof import('mediabunny');

let mediabunnyPromise: Promise<MediabunnyModule> | null = null;

async function loadMediabunny(): Promise<MediabunnyModule> {
  if (!mediabunnyPromise) {
    mediabunnyPromise = import('mediabunny').catch((err) => {
      mediabunnyPromise = null;
      throw err;
    });
  }
  return mediabunnyPromise;
}

export interface WebCodecsCapabilities {
  supported: boolean;
  videoDecode: boolean;
  videoEncode: boolean;
  audioDecode: boolean;
  audioEncode: boolean;
  recommendedEngine: 'webcodecs' | 'ffmpeg';
}

/**
 * Inspects browser WebCodecs APIs without loading `mediabunny`.
 */
export function detectWebCodecsCapabilities(): WebCodecsCapabilities {
  const g = globalThis as Record<string, unknown>;
  const videoDecode = typeof g.VideoDecoder === 'function';
  const videoEncode = typeof g.VideoEncoder === 'function';
  const audioDecode = typeof g.AudioDecoder === 'function';
  const audioEncode = typeof g.AudioEncoder === 'function';
  const supported = videoDecode && videoEncode && audioDecode && audioEncode;

  return {
    supported,
    videoDecode,
    videoEncode,
    audioDecode,
    audioEncode,
    recommendedEngine: supported ? 'webcodecs' : 'ffmpeg',
  };
}

export interface MediabunnyMediaProbe {
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string | null;
  audioCodec: string | null;
  hasAudio: boolean;
}

/**
 * Fast local demuxing & metadata extraction via `mediabunny`.
 * Safely disposes all resources and returns `null` on unsupported/corrupt files.
 */
export async function probeMediaWithMediabunny(
  file: File | Blob,
): Promise<MediabunnyMediaProbe | null> {
  let input: InstanceType<MediabunnyModule['Input']> | null = null;
  try {
    const mb = await loadMediabunny();
    input = new mb.Input({
      source: new mb.BlobSource(file),
      formats: mb.ALL_FORMATS,
    });

    if (typeof input.canRead === 'function') {
      const readable = await input.canRead();
      if (!readable) {
        return null;
      }
    }

    const [videoTrack, audioTrack] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ]);

    if (!videoTrack && !audioTrack) {
      return null;
    }

    let duration = 0;
    try {
      const computed = await input.computeDuration();
      if (Number.isFinite(computed) && computed >= 0) {
        duration = computed;
      }
    } catch {
      const metaDuration =
        typeof input.getDurationFromMetadata === 'function'
          ? await input.getDurationFromMetadata()
          : null;
      if (typeof metaDuration === 'number' && Number.isFinite(metaDuration) && metaDuration >= 0) {
        duration = metaDuration;
      }
    }

    let width = 0;
    let height = 0;
    let fps = 0;
    let videoCodec: string | null = null;

    if (videoTrack) {
      width =
        typeof videoTrack.getDisplayWidth === 'function'
          ? await videoTrack.getDisplayWidth()
          : videoTrack.displayWidth ?? 0;
      height =
        typeof videoTrack.getDisplayHeight === 'function'
          ? await videoTrack.getDisplayHeight()
          : videoTrack.displayHeight ?? 0;
      videoCodec =
        typeof videoTrack.getCodec === 'function'
          ? await videoTrack.getCodec()
          : videoTrack.codec ?? null;

      if (typeof videoTrack.computePacketStats === 'function') {
        try {
          const stats = await videoTrack.computePacketStats(120);
          if (
            stats &&
            Number.isFinite(stats.averagePacketRate) &&
            stats.averagePacketRate > 0 &&
            stats.averagePacketRate <= 240
          ) {
            fps = Number(stats.averagePacketRate.toFixed(2));
          }
        } catch {
          fps = 30;
        }
      }
      if (fps <= 0) {
        fps = 30;
      }
    }

    const audioCodec = audioTrack
      ? typeof audioTrack.getCodec === 'function'
        ? await audioTrack.getCodec()
        : audioTrack.codec ?? null
      : null;

    return {
      duration: Number(duration.toFixed(3)),
      width,
      height,
      fps,
      videoCodec,
      audioCodec,
      hasAudio: Boolean(audioTrack),
    };
  } catch {
    return null;
  } finally {
    try {
      input?.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
}

export interface ExtractFrameThumbnailsOptions {
  maxWidth?: number;
  quality?: number;
  signal?: AbortSignal;
}

export interface ExtractedFrameThumbnail {
  timestamp: number;
  dataUrl: string;
  width: number;
  height: number;
}

function createAbortError(message: string): Error {
  if (typeof DOMException === 'function') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

async function canvasToDataUrl(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  quality: number,
): Promise<string | null> {
  if ('toDataURL' in canvas && typeof canvas.toDataURL === 'function') {
    return canvas.toDataURL('image/jpeg', quality);
  }
  if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  }
  return null;
}

/**
 * Frame-accurate thumbnail / filmstrip extraction via `mediabunny`'s `CanvasSink`.
 * Supports `AbortSignal` cancellation and guarantees input disposal.
 */
export async function extractFrameThumbnails(
  file: File | Blob,
  timestampsSec: number[],
  options: ExtractFrameThumbnailsOptions = {},
): Promise<ExtractedFrameThumbnail[]> {
  const { maxWidth = 320, quality = 0.78, signal } = options;

  if (signal?.aborted) {
    throw createAbortError('Thumbnail extraction aborted');
  }

  const normalizedTimestamps = timestampsSec
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);

  if (normalizedTimestamps.length === 0) {
    return [];
  }

  let input: InstanceType<MediabunnyModule['Input']> | null = null;
  try {
    const mb = await loadMediabunny();
    if (signal?.aborted) {
      throw createAbortError('Thumbnail extraction aborted');
    }

    input = new mb.Input({
      source: new mb.BlobSource(file),
      formats: mb.ALL_FORMATS,
    });

    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
      return [];
    }

    const clampedQuality = Math.min(1, Math.max(0.1, quality));
    const sink = new mb.CanvasSink(videoTrack, {
      width: Math.max(16, Math.round(maxWidth)),
    });

    const results: ExtractedFrameThumbnail[] = [];
    for await (const wrapped of sink.canvasesAtTimestamps(normalizedTimestamps)) {
      if (signal?.aborted) {
        throw createAbortError('Thumbnail extraction aborted');
      }
      if (!wrapped || !wrapped.canvas) continue;

      const dataUrl = await canvasToDataUrl(wrapped.canvas, clampedQuality);
      if (!dataUrl) continue;

      results.push({
        timestamp: wrapped.timestamp,
        dataUrl,
        width: wrapped.canvas.width,
        height: wrapped.canvas.height,
      });
    }

    return results;
  } finally {
    try {
      input?.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
}

export interface WebCodecsTranscodeOptions {
  file: File | Blob;
  format: 'mp4' | 'webm';
  width?: number;
  height?: number;
  fps?: number;
  videoBitrateBps?: number;
  audioBitrateBps?: number;
  trimStart?: number;
  trimEnd?: number;
  discardAudio?: boolean;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export type WebCodecsTranscodeResult =
  | {
      status: 'success';
      blob: Blob;
      mimeType: string;
      engine: 'webcodecs';
    }
  | {
      status: 'cancelled';
      engine: 'webcodecs';
    }
  | {
      status: 'fallback';
      reason: string;
      engine: 'ffmpeg';
    };

/**
 * Hardware-accelerated MP4/WebM export via `mediabunny` (`Conversion` + `Output` + `BufferTarget`).
 * Signals structured fallback (`{ status: 'fallback', engine: 'ffmpeg', reason }`)
 * whenever WebCodecs is unsupported or the browser cannot encode the requested format.
 */
export async function transcodeWithWebCodecs(
  options: WebCodecsTranscodeOptions,
): Promise<WebCodecsTranscodeResult> {
  const capabilities = detectWebCodecsCapabilities();
  if (!capabilities.supported) {
    return {
      status: 'fallback',
      reason: 'Browser WebCodecs APIs are unavailable.',
      engine: 'ffmpeg',
    };
  }

  if (options.signal?.aborted) {
    return { status: 'cancelled', engine: 'webcodecs' };
  }

  if (options.format !== 'mp4' && options.format !== 'webm') {
    return {
      status: 'fallback',
      reason: `Format "${String(options.format)}" requires FFmpeg.wasm.`,
      engine: 'ffmpeg',
    };
  }

  let input: InstanceType<MediabunnyModule['Input']> | null = null;
  let conversion: Awaited<ReturnType<MediabunnyModule['Conversion']['init']>> | null = null;
  const onAbort = () => {
    if (conversion && typeof conversion.cancel === 'function') {
      void conversion.cancel();
    }
  };

  try {
    const mb = await loadMediabunny();
    if (options.signal?.aborted) {
      return { status: 'cancelled', engine: 'webcodecs' };
    }

    input = new mb.Input({
      source: new mb.BlobSource(options.file),
      formats: mb.ALL_FORMATS,
    });

    const target = new mb.BufferTarget();
    const outputFormat =
      options.format === 'webm'
        ? new mb.WebMOutputFormat()
        : new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
    const output = new mb.Output({
      format: outputFormat,
      target,
    });

    const videoOptions: Record<string, unknown> = {};
    if (typeof options.width === 'number' && options.width > 0) {
      videoOptions.width = Math.round(options.width);
    }
    if (typeof options.height === 'number' && options.height > 0) {
      videoOptions.height = Math.round(options.height);
    }
    if (typeof options.fps === 'number' && options.fps > 0) {
      videoOptions.frameRate = options.fps;
    }
    if (typeof options.videoBitrateBps === 'number' && options.videoBitrateBps > 0) {
      videoOptions.bitrate = Math.round(options.videoBitrateBps);
    }

    const audioOptions: Record<string, unknown> = {};
    if (options.discardAudio) {
      audioOptions.discard = true;
    } else if (typeof options.audioBitrateBps === 'number' && options.audioBitrateBps > 0) {
      audioOptions.bitrate = Math.round(options.audioBitrateBps);
    }

    const trim =
      typeof options.trimStart === 'number' || typeof options.trimEnd === 'number'
        ? {
            ...(typeof options.trimStart === 'number' ? { start: Math.max(0, options.trimStart) } : {}),
            ...(typeof options.trimEnd === 'number' ? { end: Math.max(0, options.trimEnd) } : {}),
          }
        : undefined;

    conversion = await mb.Conversion.init({
      input,
      output,
      video: Object.keys(videoOptions).length > 0 ? videoOptions : undefined,
      audio: Object.keys(audioOptions).length > 0 ? audioOptions : undefined,
      trim,
      showWarnings: false,
    });

    if (!conversion.isValid) {
      return {
        status: 'fallback',
        reason: 'WebCodecs encoder does not support this media or container combination.',
        engine: 'ffmpeg',
      };
    }

    if (options.onProgress) {
      conversion.onProgress = (progress: number) => {
        const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
        options.onProgress?.(clamped);
      };
    }

    if (options.signal) {
      if (options.signal.aborted) {
        await conversion.cancel();
        return { status: 'cancelled', engine: 'webcodecs' };
      }
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    await conversion.execute();

    if (options.signal?.aborted) {
      return { status: 'cancelled', engine: 'webcodecs' };
    }

    if (!target.buffer) {
      return {
        status: 'fallback',
        reason: 'WebCodecs export completed without an output buffer.',
        engine: 'ffmpeg',
      };
    }

    const mimeType = options.format === 'webm' ? 'video/webm' : 'video/mp4';
    const blob = new Blob([target.buffer], { type: mimeType });
    options.onProgress?.(1);

    return {
      status: 'success',
      blob,
      mimeType,
      engine: 'webcodecs',
    };
  } catch (err) {
    if (
      options.signal?.aborted ||
      (err instanceof Error && (err.name === 'ConversionCanceledError' || err.name === 'AbortError'))
    ) {
      return { status: 'cancelled', engine: 'webcodecs' };
    }
    const reason =
      err instanceof Error && err.message
        ? `WebCodecs fallback: ${err.message}`
        : 'WebCodecs transcoding failed; falling back to FFmpeg.wasm.';
    return {
      status: 'fallback',
      reason,
      engine: 'ffmpeg',
    };
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', onAbort);
    }
    try {
      input?.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
}

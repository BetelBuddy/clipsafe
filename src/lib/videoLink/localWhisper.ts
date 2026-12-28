/**
 * Strategy A: Local In-Browser Whisper Client + Audio Decoder
 * Decodes media to 16kHz mono Float32Array (Web Audio API with FFmpeg.wasm fallback)
 * and runs transcription in a dedicated Web Worker using @huggingface/transformers.
 */

import { runFFmpegSession, fetchFile } from '@/lib/ffmpeg';
import type { TranscriptSegment } from './transcriptParser';
import type {
  WhisperWorkerPhase,
  WhisperWorkerRequest,
  WhisperWorkerResponse,
} from '@/workers/whisper.worker';
import { sanitizeText } from './urlParser';

export interface WhisperModelOption {
  id: string;
  label: string;
  sizeLabel: string;
  multilingual: boolean;
  description: string;
}

export const WHISPER_MODELS: WhisperModelOption[] = [
  {
    id: 'onnx-community/whisper-tiny.en',
    label: 'Whisper Tiny (English)',
    sizeLabel: '~40 MB',
    multilingual: false,
    description: 'Fastest download & inference. Best for English videos.',
  },
  {
    id: 'onnx-community/whisper-tiny',
    label: 'Whisper Tiny (Multilingual)',
    sizeLabel: '~45 MB',
    multilingual: true,
    description: 'Fast multilingual transcription (99 languages).',
  },
  {
    id: 'onnx-community/whisper-base.en',
    label: 'Whisper Base (English)',
    sizeLabel: '~75 MB',
    multilingual: false,
    description: 'Higher accuracy for English speech & accents.',
  },
  {
    id: 'onnx-community/whisper-base',
    label: 'Whisper Base (Multilingual)',
    sizeLabel: '~85 MB',
    multilingual: true,
    description: 'Balanced accuracy across 99 languages.',
  },
  {
    id: 'onnx-community/whisper-small.en',
    label: 'Whisper Small (English)',
    sizeLabel: '~240 MB',
    multilingual: false,
    description: 'Studio-grade local accuracy (recommended with WebGPU).',
  },
];

export interface WhisperProgressEvent {
  phase?: WhisperWorkerPhase;
  status: string;
  file?: string;
  progress: number;
  loaded?: number;
  total?: number;
  device?: 'webgpu' | 'wasm';
}

export interface WorkerLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
  addEventListener: (type: 'message' | 'error', listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: 'message' | 'error', listener: EventListenerOrEventListenerObject) => void;
}

/**
 * Detect whether WebGPU is available in this browser.
 */
export async function detectPreferredDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm';
}

/**
 * Map raw Whisper worker chunks into structured TranscriptSegment[].
 */
export function mapWhisperChunksToSegments(
  chunks: Array<{ text: string; timestamp: [number, number | null] }>,
  fallbackText: string,
  totalDurationSec = 0,
): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const clean = sanitizeText(chunk.text, 1000);
    if (!clean) continue;

    const start = Number.isFinite(chunk.timestamp?.[0]) ? Math.max(0, chunk.timestamp[0]) : 0;
    const rawEnd = chunk.timestamp?.[1];
    const nextStart = chunks[i + 1]?.timestamp?.[0];
    const end =
      typeof rawEnd === 'number' && Number.isFinite(rawEnd) && rawEnd > start
        ? rawEnd
        : typeof nextStart === 'number' && nextStart > start
          ? nextStart
          : Math.max(start + 2, totalDurationSec || start + 3);

    segments.push({
      id: `whisper-${i}-${Math.random().toString(36).slice(2, 7)}`,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text: clean,
    });
  }

  if (segments.length === 0 && fallbackText.trim()) {
    const clean = sanitizeText(fallbackText, 10000);
    if (clean) {
      segments.push({
        id: `whisper-0-${Math.random().toString(36).slice(2, 7)}`,
        start: 0,
        end: Math.max(1, totalDurationSec || 5),
        text: clean,
      });
    }
  }

  return segments;
}

/**
 * Decode a File/Blob into 16kHz mono Float32Array PCM suitable for Whisper.
 * Uses Web Audio API first; falls back to FFmpeg.wasm if container/codec isn't supported natively.
 */
export async function decodeAudioTo16kMono(
  mediaBlob: Blob,
  onStatus?: (status: string) => void,
  signal?: AbortSignal,
): Promise<{ samples: Float32Array; duration: number }> {
  if (signal?.aborted) {
    throw new Error('Transcription cancelled');
  }
  onStatus?.('Decoding audio in browser (16kHz mono)...');
  const arrayBuffer = await mediaBlob.arrayBuffer();

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ sampleRate: 16000 });
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const samples = mixDownToMono(decoded);
      const duration = decoded.duration;
      await ctx.close();
      if (decoded.sampleRate === 16000) {
        return { samples, duration };
      }
      const resampled = await resampleFloat32(samples, decoded.sampleRate, 16000);
      return { samples: resampled, duration };
    } catch {
      await ctx.close();
      // Try default sample rate AudioContext + OfflineAudioContext resample
      const defaultCtx = new AudioCtx();
      try {
        const decoded = await defaultCtx.decodeAudioData(arrayBuffer.slice(0));
        const mono = mixDownToMono(decoded);
        const duration = decoded.duration;
        await defaultCtx.close();
        const resampled = await resampleFloat32(mono, decoded.sampleRate, 16000);
        return { samples: resampled, duration };
      } catch {
        await defaultCtx.close();
        throw new Error('Web Audio decode failed');
      }
    }
  } catch {
    if (signal?.aborted) {
      throw new Error('Transcription cancelled');
    }
    // Fallback to FFmpeg.wasm for exotic containers (e.g. MKV/MOV/FLAC)
    onStatus?.('Decoding audio via FFmpeg.wasm...');
    const stamp = Date.now();
    const inputName = `whisper_input_${stamp}`;
    const outputName = `whisper_16k_${stamp}.f32`;

    const result = await runFFmpegSession(
      {
        label: 'Decoding audio for Whisper...',
        showOverlay: false,
        signal,
      },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile(inputName);
        trackFile(outputName);

        await ffmpeg.writeFile(inputName, await fetchFile(mediaBlob));
        await exec([
          '-i', inputName,
          '-vn',
          '-ac', '1',
          '-ar', '16000',
          '-f', 'f32le',
          outputName,
        ]);
        const raw = (await ffmpeg.readFile(outputName)) as Uint8Array;
        const samples =
          raw.buffer instanceof ArrayBuffer &&
          raw.byteOffset === 0 &&
          raw.byteLength === raw.buffer.byteLength &&
          raw.byteLength % Float32Array.BYTES_PER_ELEMENT === 0
            ? new Float32Array(raw.buffer)
            : new Float32Array(raw.slice().buffer);
        return { samples, duration: samples.length / 16000 };
      },
    );

    if (result.status === 'cancelled') {
      throw new Error('Transcription cancelled');
    }
    if (result.status === 'error') {
      throw new Error(result.error.message || 'FFmpeg audio decoding failed');
    }
    return result.data;
  }
}

function mixDownToMono(audioBuffer: AudioBuffer): Float32Array {
  if (audioBuffer.numberOfChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }
  const len = audioBuffer.length;
  const out = new Float32Array(len);
  const channels = audioBuffer.numberOfChannels;
  for (let ch = 0; ch < channels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      out[i] += data[i] / channels;
    }
  }
  return out;
}

async function resampleFloat32(
  samples: Float32Array,
  fromRate: number,
  toRate: number,
): Promise<Float32Array> {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(samples.length - 1, low + 1);
    const frac = srcIdx - low;
    out[i] = samples[low] * (1 - frac) + samples[high] * frac;
  }
  return out;
}

/**
 * Reusable client for the Local Whisper Web Worker.
 * Supports dependency-injected worker factory for Vitest unit testing.
 */
export class LocalWhisperClient {
  private worker: WorkerLike | null = null;
  private workerFactory: () => WorkerLike;

  constructor(workerFactory?: () => WorkerLike) {
    this.workerFactory =
      workerFactory ||
      (() =>
        new Worker(new URL('../../workers/whisper.worker.ts', import.meta.url), {
          type: 'module',
        }) as unknown as WorkerLike);
  }

  private ensureWorker(): WorkerLike {
    if (!this.worker) {
      this.worker = this.workerFactory();
    }
    return this.worker;
  }

  public terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  public async transcribeAudio(options: {
    audio: Float32Array;
    duration?: number;
    modelId: string;
    device?: 'webgpu' | 'wasm';
    language?: string;
    onProgress?: (event: WhisperProgressEvent) => void;
    signal?: AbortSignal;
  }): Promise<{ segments: TranscriptSegment[]; device: 'webgpu' | 'wasm' }> {
    const { audio, duration = audio.length / 16000, modelId, language, onProgress, signal } = options;
    const device = options.device ?? (await detectPreferredDevice());

    if (signal?.aborted) {
      throw new Error('Transcription cancelled');
    }

    const worker = this.ensureWorker();
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    return new Promise((resolve, reject) => {
      let resolvedDevice: 'webgpu' | 'wasm' = device;

      const cleanup = () => {
        worker.removeEventListener('message', handleMessage as EventListener);
        worker.removeEventListener('error', handleError as EventListener);
        signal?.removeEventListener('abort', handleAbort);
      };

      const handleAbort = () => {
        cleanup();
        this.terminate();
        reject(new Error('Transcription cancelled'));
      };

      const handleError = (errEvent: Event) => {
        cleanup();
        const msg = (errEvent as ErrorEvent).message || 'Whisper worker crashed';
        reject(new Error(msg));
      };

      const handleMessage = (event: MessageEvent<WhisperWorkerResponse>) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'progress') {
          onProgress?.({
            phase: msg.phase,
            status: msg.status,
            file: msg.file,
            progress: typeof msg.progress === 'number' ? Math.round(msg.progress) : 0,
            loaded: msg.loaded,
            total: msg.total,
            device: resolvedDevice,
          });
        } else if (msg.type === 'ready') {
          resolvedDevice = msg.device;
          onProgress?.({
            phase: 'ready',
            status: `Model ready (${msg.device.toUpperCase()})`,
            progress: 100,
            device: msg.device,
          });
        } else if (msg.type === 'result' && msg.requestId === requestId) {
          cleanup();
          const segments = mapWhisperChunksToSegments(msg.chunks, msg.text, duration);
          resolve({ segments, device: resolvedDevice });
        } else if (msg.type === 'error' && (!msg.requestId || msg.requestId === requestId)) {
          cleanup();
          reject(new Error(msg.message));
        }
      };

      worker.addEventListener('message', handleMessage as EventListener);
      worker.addEventListener('error', handleError as EventListener);
      signal?.addEventListener('abort', handleAbort, { once: true });

      const transferAudio =
        audio.buffer instanceof ArrayBuffer &&
        audio.byteOffset === 0 &&
        audio.byteLength === audio.buffer.byteLength
          ? audio
          : audio.slice();

      const payload: WhisperWorkerRequest = {
        type: 'transcribe',
        requestId,
        modelId,
        device,
        audio: transferAudio,
        language,
      };

      const transfer: Transferable[] = [transferAudio.buffer];
      worker.postMessage(payload, transfer);
    });
  }
}

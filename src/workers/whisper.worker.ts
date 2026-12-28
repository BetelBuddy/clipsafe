/**
 * 100% In-Browser Whisper Web Worker using @huggingface/transformers
 * - Self-hosts ONNX Runtime WASM/MJS from /onnx/
 * - Standardizes q8 quantized weights on both WebGPU and WASM
 * - Aggregates per-file download bytes for monotonic progress
 * - Streams real inference progress via WhisperTextStreamer
 */

import {
  env,
  pipeline,
  WhisperTextStreamer,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers';

// Configure transformers.js for 100% browser-side execution, self-hosted ONNX WASM & offline caching
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = '/onnx/';
}

export type WhisperWorkerPhase = 'downloading' | 'loading' | 'transcribing' | 'ready';

export type WhisperWorkerRequest =
  | {
      type: 'load';
      modelId: string;
      device: 'webgpu' | 'wasm';
    }
  | {
      type: 'transcribe';
      requestId: string;
      modelId: string;
      device: 'webgpu' | 'wasm';
      audio: Float32Array;
      language?: string;
    };

export type WhisperWorkerResponse =
  | {
      type: 'progress';
      phase?: WhisperWorkerPhase;
      status: string;
      file?: string;
      progress?: number;
      loaded?: number;
      total?: number;
    }
  | {
      type: 'ready';
      modelId: string;
      device: 'webgpu' | 'wasm';
    }
  | {
      type: 'result';
      requestId: string;
      text: string;
      chunks: Array<{ text: string; timestamp: [number, number | null] }>;
    }
  | {
      type: 'error';
      requestId?: string;
      message: string;
    };

let cachedModelId: string | null = null;
let cachedDevice: 'webgpu' | 'wasm' | null = null;
let asrPipeline: AutomaticSpeechRecognitionPipeline | null = null;

function createMonotonicDownloadTracker(post: (msg: WhisperWorkerResponse) => void) {
  const fileBytes = new Map<string, { loaded: number; total: number }>();
  let maxProgress = 0;

  return (info: {
    status?: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
  }) => {
    const fileKey = info.file || '__model__';
    if (typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
      const prev = fileBytes.get(fileKey);
      fileBytes.set(fileKey, {
        loaded: Math.max(prev?.loaded ?? 0, Math.min(info.loaded, info.total)),
        total: Math.max(prev?.total ?? 0, info.total),
      });
    } else if (info.status === 'done') {
      const prev = fileBytes.get(fileKey);
      if (prev && prev.total > 0) {
        fileBytes.set(fileKey, { loaded: prev.total, total: prev.total });
      }
    }

    let sumLoaded = 0;
    let sumTotal = 0;
    for (const entry of fileBytes.values()) {
      sumLoaded += entry.loaded;
      sumTotal += entry.total;
    }

    let computedPct = maxProgress;
    if (sumTotal > 0) {
      computedPct = Math.min(100, Math.round((sumLoaded / sumTotal) * 100));
    } else if (typeof info.progress === 'number' && Number.isFinite(info.progress)) {
      computedPct = Math.min(100, Math.max(0, Math.round(info.progress)));
    }

    if (computedPct > maxProgress) {
      maxProgress = computedPct;
    }

    const isDownloadEvent =
      info.status === 'progress' ||
      info.status === 'download' ||
      info.status === 'initiate' ||
      sumTotal > 0;

    post({
      type: 'progress',
      phase: isDownloadEvent ? 'downloading' : 'loading',
      status: isDownloadEvent
        ? `Downloading model (${maxProgress}%)...`
        : info.status || 'Loading Whisper model...',
      file: info.file,
      progress: maxProgress,
      loaded: sumTotal > 0 ? sumLoaded : info.loaded,
      total: sumTotal > 0 ? sumTotal : info.total,
    });
  };
}

async function getOrCreatePipeline(
  modelId: string,
  requestedDevice: 'webgpu' | 'wasm',
): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; actualDevice: 'webgpu' | 'wasm' }> {
  if (asrPipeline && cachedModelId === modelId && cachedDevice === requestedDevice) {
    return { pipe: asrPipeline, actualDevice: cachedDevice };
  }

  let actualDevice: 'webgpu' | 'wasm' = requestedDevice;
  const progressCallback = createMonotonicDownloadTracker((msg) => self.postMessage(msg));

  try {
    asrPipeline = (await pipeline('automatic-speech-recognition', modelId, {
      device: actualDevice,
      dtype: 'q8',
      progress_callback: progressCallback,
    })) as unknown as AutomaticSpeechRecognitionPipeline;
  } catch (err) {
    if (actualDevice === 'webgpu') {
      // Automatic fallback to WASM if WebGPU fails to initialize
      actualDevice = 'wasm';
      self.postMessage({
        type: 'progress',
        phase: 'loading',
        status: 'WebGPU unavailable, falling back to WASM...',
        progress: 0,
      } satisfies WhisperWorkerResponse);

      asrPipeline = (await pipeline('automatic-speech-recognition', modelId, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: progressCallback,
      })) as unknown as AutomaticSpeechRecognitionPipeline;
    } else {
      throw err;
    }
  }

  cachedModelId = modelId;
  cachedDevice = actualDevice;
  return { pipe: asrPipeline, actualDevice };
}

self.addEventListener('message', async (event: MessageEvent<WhisperWorkerRequest>) => {
  if (event.origin !== '' && event.origin !== self.location?.origin) {
    return;
  }
  const data = event.data;

  if (data.type === 'load') {
    try {
      const { actualDevice } = await getOrCreatePipeline(data.modelId, data.device);
      self.postMessage({
        type: 'ready',
        modelId: data.modelId,
        device: actualDevice,
      } satisfies WhisperWorkerResponse);
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to load Whisper model.',
      } satisfies WhisperWorkerResponse);
    }
    return;
  }

  if (data.type === 'transcribe') {
    try {
      const { pipe, actualDevice } = await getOrCreatePipeline(data.modelId, data.device);
      self.postMessage({
        type: 'ready',
        modelId: data.modelId,
        device: actualDevice,
      } satisfies WhisperWorkerResponse);

      const audioDurationSec = Math.max(0.1, data.audio.length / 16000);
      const chunkLengthS = 30;
      const strideLengthS = 5;
      const estimatedChunks = Math.max(1, Math.ceil(audioDurationSec / Math.max(1, chunkLengthS - strideLengthS)));
      let completedChunks = 0;
      let lastTranscribePct = 5;

      const emitTranscribeProgress = (pct: number, detail?: string) => {
        const clamped = Math.min(99, Math.max(lastTranscribePct, Math.round(pct)));
        lastTranscribePct = clamped;
        self.postMessage({
          type: 'progress',
          phase: 'transcribing',
          status: detail || `Transcribing audio (${clamped}%)...`,
          progress: clamped,
        } satisfies WhisperWorkerResponse);
      };

      emitTranscribeProgress(5, 'Starting Whisper transcription...');

      const isEnglishOnly = data.modelId.endsWith('.en');
      const options: Record<string, unknown> = {
        return_timestamps: true,
        chunk_length_s: chunkLengthS,
        stride_length_s: strideLengthS,
      };

      if (!isEnglishOnly && data.language && data.language !== 'auto') {
        options.language = data.language;
        options.task = 'transcribe';
      }

      // Attach WhisperTextStreamer for real chunk/token progress when tokenizer is available
      const tokenizer = (pipe as unknown as { tokenizer?: ConstructorParameters<typeof WhisperTextStreamer>[0] })
        .tokenizer;
      if (tokenizer) {
        const streamer = new WhisperTextStreamer(tokenizer, {
          skip_prompt: true,
          on_chunk_start: (startSec: number) => {
            if (Number.isFinite(startSec) && startSec >= 0) {
              const pct = (startSec / audioDurationSec) * 95;
              emitTranscribeProgress(Math.max(lastTranscribePct, pct));
            }
          },
          on_chunk_end: (endSec: number) => {
            completedChunks += 1;
            const byTime =
              Number.isFinite(endSec) && endSec > 0 ? (endSec / audioDurationSec) * 98 : 0;
            const byCount = (completedChunks / estimatedChunks) * 95;
            emitTranscribeProgress(Math.max(byTime, byCount));
          },
          callback_function: () => {
            // Advance gently during single-chunk audio so UI visibly streams progress
            if (lastTranscribePct < 90) {
              emitTranscribeProgress(lastTranscribePct + 1);
            }
          },
          on_finalize: () => {
            emitTranscribeProgress(99, 'Finalizing transcript...');
          },
        });
        options.streamer = streamer;
      }

      const output = (await pipe(data.audio, options)) as {
        text?: string;
        chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
      };

      self.postMessage({
        type: 'result',
        requestId: data.requestId,
        text: output.text || '',
        chunks: Array.isArray(output.chunks) ? output.chunks : [],
      } satisfies WhisperWorkerResponse);
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: data.requestId,
        message: err instanceof Error ? err.message : 'Whisper transcription failed.',
      } satisfies WhisperWorkerResponse);
    }
  }
});

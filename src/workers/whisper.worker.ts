/**
 * 100% In-Browser Whisper Web Worker using @huggingface/transformers
 * - Supports WebGPU acceleration with automatic WASM fallback
 * - Uses browser Cache API (env.useBrowserCache = true) for offline reuse after first download
 * - Emits granular download & transcription progress events
 */

import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

// Configure transformers.js for 100% browser-side execution & offline caching
env.allowLocalModels = false;
env.useBrowserCache = true;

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

async function getOrCreatePipeline(
  modelId: string,
  requestedDevice: 'webgpu' | 'wasm',
): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; actualDevice: 'webgpu' | 'wasm' }> {
  if (asrPipeline && cachedModelId === modelId && cachedDevice === requestedDevice) {
    return { pipe: asrPipeline, actualDevice: cachedDevice };
  }

  let actualDevice: 'webgpu' | 'wasm' = requestedDevice;
  const progressCallback = (info: {
    status?: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
  }) => {
    const msg: WhisperWorkerResponse = {
      type: 'progress',
      status: info.status || 'loading',
      file: info.file,
      progress: typeof info.progress === 'number' ? info.progress : undefined,
      loaded: info.loaded,
      total: info.total,
    };
    self.postMessage(msg);
  };

  try {
    asrPipeline = (await pipeline('automatic-speech-recognition', modelId, {
      device: actualDevice,
      dtype: actualDevice === 'webgpu' ? 'fp32' : 'q8',
      progress_callback: progressCallback,
    })) as unknown as AutomaticSpeechRecognitionPipeline;
  } catch (err) {
    if (actualDevice === 'webgpu') {
      // Automatic fallback to WASM if WebGPU fails to initialize
      actualDevice = 'wasm';
      self.postMessage({
        type: 'progress',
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

      self.postMessage({
        type: 'progress',
        status: 'transcribing',
        progress: 50,
      } satisfies WhisperWorkerResponse);

      const isEnglishOnly = data.modelId.endsWith('.en');
      const options: Record<string, unknown> = {
        return_timestamps: true,
        chunk_length_s: 30,
        stride_length_s: 5,
      };
      if (!isEnglishOnly && data.language && data.language !== 'auto') {
        options.language = data.language;
        options.task = 'transcribe';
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

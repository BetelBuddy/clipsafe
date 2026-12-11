import { describe, it, expect } from 'vitest';
import {
  LocalWhisperClient,
  mapWhisperChunksToSegments,
  type WorkerLike,
  type WhisperProgressEvent,
} from '@/lib/videoLink/localWhisper';
import type { WhisperWorkerRequest, WhisperWorkerResponse } from '@/workers/whisper.worker';

class MockWhisperWorker implements WorkerLike {
  private listeners: Record<'message' | 'error', Set<EventListenerOrEventListenerObject>> = {
    message: new Set(),
    error: new Set(),
  };
  public terminated = false;
  public lastPosted: WhisperWorkerRequest | null = null;
  private behavior: (req: WhisperWorkerRequest, emit: (res: WhisperWorkerResponse) => void) => void;

  constructor(behavior: (req: WhisperWorkerRequest, emit: (res: WhisperWorkerResponse) => void) => void) {
    this.behavior = behavior;
  }

  addEventListener(type: 'message' | 'error', listener: EventListenerOrEventListenerObject) {
    this.listeners[type].add(listener);
  }

  removeEventListener(type: 'message' | 'error', listener: EventListenerOrEventListenerObject) {
    this.listeners[type].delete(listener);
  }

  postMessage(message: unknown) {
    const req = message as WhisperWorkerRequest;
    this.lastPosted = req;
    const emit = (res: WhisperWorkerResponse) => {
      const event = { data: res } as MessageEvent<WhisperWorkerResponse>;
      this.listeners.message.forEach((fn) => {
        if (typeof fn === 'function') fn(event);
        else fn.handleEvent(event);
      });
    };
    setTimeout(() => this.behavior(req, emit), 0);
  }

  terminate() {
    this.terminated = true;
  }
}

describe('localWhisper — Whisper Web Worker lifecycle & chunk mapping', () => {
  it('maps Whisper chunks into sanitized TranscriptSegment[]', () => {
    const segs = mapWhisperChunksToSegments(
      [
        { text: ' Hello <b>world</b> ', timestamp: [0.0, 2.4] },
        { text: ' Second chunk without end ', timestamp: [2.4, null] },
      ],
      '',
      6.0,
    );
    expect(segs).toHaveLength(2);
    expect(segs[0].text).toBe('Hello world');
    expect(segs[0].start).toBe(0);
    expect(segs[0].end).toBe(2.4);
    expect(segs[1].start).toBe(2.4);
    expect(segs[1].end).toBe(6.0);
  });

  it('runs full progress -> ready -> result lifecycle through mocked worker', async () => {
    const progressEvents: WhisperProgressEvent[] = [];
    const mockWorker = new MockWhisperWorker((req, emit) => {
      if (req.type !== 'transcribe') return;
      emit({ type: 'progress', status: 'downloading', file: 'model_quantized.onnx', progress: 45 });
      emit({ type: 'ready', modelId: req.modelId, device: 'wasm' });
      emit({
        type: 'result',
        requestId: req.requestId,
        text: 'Hello local browser whisper',
        chunks: [
          { text: 'Hello local', timestamp: [0, 1.5] },
          { text: 'browser whisper', timestamp: [1.5, 3.2] },
        ],
      });
    });

    const client = new LocalWhisperClient(() => mockWorker);
    const result = await client.transcribeAudio({
      audio: new Float32Array(16000),
      duration: 3.2,
      modelId: 'onnx-community/whisper-tiny.en',
      device: 'wasm',
      onProgress: (ev) => progressEvents.push(ev),
    });

    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    expect(progressEvents[0].file).toBe('model_quantized.onnx');
    expect(result.device).toBe('wasm');
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0].text).toBe('Hello local');
    expect(result.segments[1].text).toBe('browser whisper');
  });

  it('rejects cleanly when worker returns an error', async () => {
    const mockWorker = new MockWhisperWorker((req, emit) => {
      if (req.type !== 'transcribe') return;
      emit({ type: 'error', requestId: req.requestId, message: 'Out of WASM memory' });
    });

    const client = new LocalWhisperClient(() => mockWorker);
    await expect(
      client.transcribeAudio({
        audio: new Float32Array(100),
        modelId: 'onnx-community/whisper-tiny.en',
        device: 'wasm',
      }),
    ).rejects.toThrow('Out of WASM memory');
  });

  it('terminates worker and rejects on AbortSignal cancellation', async () => {
    const mockWorker = new MockWhisperWorker(() => {
      // Never responds — simulates long-running inference
    });
    const controller = new AbortController();
    const client = new LocalWhisperClient(() => mockWorker);

    const promise = client.transcribeAudio({
      audio: new Float32Array(100),
      modelId: 'onnx-community/whisper-tiny.en',
      device: 'wasm',
      signal: controller.signal,
    });

    controller.abort();
    await expect(promise).rejects.toThrow('Transcription cancelled');
    expect(mockWorker.terminated).toBe(true);
  });
});

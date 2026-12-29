/**
 * Lazy singleton Web Worker client for offloading PCM waveform peak computation
 * and stereo-to-mono 16 kHz resampling off the main thread.
 *
 * Falls back cleanly and deterministically to the pure main-thread functions
 * in `src/lib/pcmProcessing.ts` whenever `Worker` is unavailable (e.g. jsdom)
 * or worker initialization/execution fails.
 */

import {
  computeWaveformPeaks,
  DEFAULT_WAVEFORM_BAR_COUNT,
  downmixAndResampleTo16k,
} from '@/lib/pcmProcessing';
import type { PcmWorkerRequest, PcmWorkerResponse } from '@/workers/pcmAudio.worker';

export interface PcmWorkerLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
  addEventListener: (type: 'message' | 'error', listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: 'message' | 'error', listener: EventListenerOrEventListenerObject) => void;
}

interface PendingTask {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Prepare channel Float32Arrays for zero-copy transferable posting.
 * Only clones a channel when it is a sub-view of a larger buffer or shares
 * an ArrayBuffer with an earlier channel (which cannot be transferred twice).
 */
function extractTransferableChannelBuffers(channels: readonly Float32Array[]): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  const buffers: ArrayBuffer[] = [];

  for (const ch of channels) {
    const isExactArrayBuffer =
      ch.buffer instanceof ArrayBuffer &&
      ch.byteOffset === 0 &&
      ch.byteLength === ch.buffer.byteLength;

    if (isExactArrayBuffer && !seen.has(ch.buffer)) {
      seen.add(ch.buffer);
      buffers.push(ch.buffer);
    } else {
      const copy = ch.slice().buffer;
      seen.add(copy);
      buffers.push(copy);
    }
  }

  return buffers;
}

export class PcmWorkerClient {
  private worker: PcmWorkerLike | null = null;
  private workerFailed = false;
  private nextRequestSeq = 0;
  private pending = new Map<string, PendingTask>();
  private workerFactory: () => PcmWorkerLike;

  constructor(workerFactory?: () => PcmWorkerLike) {
    this.workerFactory =
      workerFactory ??
      (() =>
        new Worker(new URL('../workers/pcmAudio.worker.ts', import.meta.url), {
          type: 'module',
        }) as unknown as PcmWorkerLike);
  }

  private readonly handleMessage = (event: MessageEvent<PcmWorkerResponse>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    const requestId = msg.requestId;
    if (!requestId) return;

    const task = this.pending.get(requestId);
    if (!task) return;
    this.pending.delete(requestId);

    if (msg.type === 'error') {
      task.reject(new Error(msg.message || 'PCM worker error'));
      return;
    }
    if (msg.type === 'waveform') {
      task.resolve(msg.peaks);
      return;
    }
    if (msg.type === 'downmix16k') {
      task.resolve(new Float32Array(msg.samples));
    }
  };

  private readonly handleError = () => {
    this.workerFailed = true;
    const err = new Error('PCM worker crashed');
    for (const task of this.pending.values()) {
      task.reject(err);
    }
    this.pending.clear();
    this.terminate();
  };

  private getWorker(): PcmWorkerLike | null {
    if (this.workerFailed) return null;
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined' && !this.hasCustomFactory) {
      return null;
    }
    try {
      const created = this.workerFactory();
      created.addEventListener('message', this.handleMessage as EventListener);
      created.addEventListener('error', this.handleError as EventListener);
      this.worker = created;
      return created;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private hasCustomFactory = false;

  public static createWithFactory(workerFactory: () => PcmWorkerLike): PcmWorkerClient {
    const client = new PcmWorkerClient(workerFactory);
    client.hasCustomFactory = true;
    return client;
  }

  public terminate(): void {
    if (this.worker) {
      try {
        this.worker.removeEventListener('message', this.handleMessage as EventListener);
        this.worker.removeEventListener('error', this.handleError as EventListener);
        this.worker.terminate();
      } catch {
        // Ignore teardown errors
      }
      this.worker = null;
    }
  }

  public async computeWaveformPeaks(
    channels: readonly Float32Array[],
    barCount = DEFAULT_WAVEFORM_BAR_COUNT,
  ): Promise<number[]> {
    if (channels.length === 0 || barCount <= 0) return [];
    const worker = this.getWorker();
    if (!worker) {
      return computeWaveformPeaks(channels, barCount);
    }

    const requestId = `pcm-wf-${++this.nextRequestSeq}`;
    const channelBuffers = extractTransferableChannelBuffers(channels);
    const payload: PcmWorkerRequest = {
      type: 'waveform',
      requestId,
      channels: channelBuffers,
      barCount,
    };

    try {
      return await new Promise<number[]>((resolve, reject) => {
        this.pending.set(requestId, {
          resolve: (val) => resolve(val as number[]),
          reject,
        });
        try {
          worker.postMessage(payload, channelBuffers);
        } catch (postErr) {
          this.pending.delete(requestId);
          reject(postErr);
        }
      });
    } catch {
      // If buffers were not detached (e.g. postMessage threw before transfer), fall back cleanly.
      const usableChannels = channels.filter((ch) => ch.byteLength > 0);
      return usableChannels.length > 0 ? computeWaveformPeaks(usableChannels, barCount) : [];
    }
  }

  public async downmixAndResampleTo16k(
    channels: readonly Float32Array[],
    sourceSampleRate: number,
  ): Promise<Float32Array> {
    if (channels.length === 0 || !Number.isFinite(sourceSampleRate) || sourceSampleRate <= 0) {
      return new Float32Array(0);
    }
    const worker = this.getWorker();
    if (!worker) {
      return downmixAndResampleTo16k(channels, sourceSampleRate);
    }

    const requestId = `pcm-16k-${++this.nextRequestSeq}`;
    const channelBuffers = extractTransferableChannelBuffers(channels);
    const payload: PcmWorkerRequest = {
      type: 'downmix16k',
      requestId,
      channels: channelBuffers,
      sourceSampleRate,
    };

    try {
      return await new Promise<Float32Array>((resolve, reject) => {
        this.pending.set(requestId, {
          resolve: (val) => resolve(val as Float32Array),
          reject,
        });
        try {
          worker.postMessage(payload, channelBuffers);
        } catch (postErr) {
          this.pending.delete(requestId);
          reject(postErr);
        }
      });
    } catch {
      const usableChannels = channels.filter((ch) => ch.byteLength > 0);
      return usableChannels.length > 0
        ? downmixAndResampleTo16k(usableChannels, sourceSampleRate)
        : new Float32Array(0);
    }
  }
}

let singletonClient: PcmWorkerClient | null = null;

export function getPcmWorkerClient(): PcmWorkerClient {
  if (!singletonClient) {
    singletonClient = new PcmWorkerClient();
  }
  return singletonClient;
}

export function resetPcmWorkerClientForTesting(): void {
  if (singletonClient) {
    singletonClient.terminate();
    singletonClient = null;
  }
}

export function computeWaveformPeaksOffThread(
  channels: readonly Float32Array[],
  barCount = DEFAULT_WAVEFORM_BAR_COUNT,
): Promise<number[]> {
  return getPcmWorkerClient().computeWaveformPeaks(channels, barCount);
}

export function downmixAndResampleTo16kOffThread(
  channels: readonly Float32Array[],
  sourceSampleRate: number,
): Promise<Float32Array> {
  return getPcmWorkerClient().downmixAndResampleTo16k(channels, sourceSampleRate);
}

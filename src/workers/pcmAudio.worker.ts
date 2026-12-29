/**
 * Dedicated Web Worker for offloading heavy PCM audio operations:
 * - Normalized waveform peak extraction (`computeWaveformPeaks`)
 * - Stereo/multi-channel downmixing & 16 kHz linear resampling (`downmixAndResampleTo16k`)
 *
 * Uses transferable ArrayBuffers to avoid main-thread jank and unnecessary copies.
 */

import { computeWaveformPeaks, downmixAndResampleTo16k } from '@/lib/pcmProcessing';

export type PcmWorkerRequest =
  | {
      type: 'waveform';
      requestId: string;
      channels: ArrayBuffer[];
      barCount: number;
    }
  | {
      type: 'downmix16k';
      requestId: string;
      channels: ArrayBuffer[];
      sourceSampleRate: number;
    };

export type PcmWorkerResponse =
  | {
      type: 'waveform';
      requestId: string;
      peaks: number[];
    }
  | {
      type: 'downmix16k';
      requestId: string;
      samples: ArrayBuffer;
    }
  | {
      type: 'error';
      requestId?: string;
      message: string;
    };

interface DedicatedWorkerScopeLike {
  location?: { origin?: string };
  postMessage: (message: PcmWorkerResponse, transfer?: Transferable[]) => void;
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<PcmWorkerRequest>) => void,
  ) => void;
}

const workerScope = self as unknown as DedicatedWorkerScopeLike;

function postResponse(message: PcmWorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    workerScope.postMessage(message, transfer);
  } else {
    workerScope.postMessage(message);
  }
}

workerScope.addEventListener('message', (event: MessageEvent<PcmWorkerRequest>) => {
  if (event.origin && self.location?.origin && event.origin !== self.location.origin) {
    return;
  }

  const data = event.data;
  if (!data || typeof data !== 'object') return;

  try {
    if (data.type === 'waveform') {
      const floatChannels = Array.isArray(data.channels)
        ? data.channels.map((buf) => new Float32Array(buf))
        : [];
      const peaks = computeWaveformPeaks(floatChannels, data.barCount);
      postResponse({
        type: 'waveform',
        requestId: data.requestId,
        peaks,
      });
      return;
    }

    if (data.type === 'downmix16k') {
      const floatChannels = Array.isArray(data.channels)
        ? data.channels.map((buf) => new Float32Array(buf))
        : [];
      const resampled = downmixAndResampleTo16k(floatChannels, data.sourceSampleRate);
      const outBuffer =
        resampled.buffer instanceof ArrayBuffer &&
        resampled.byteOffset === 0 &&
        resampled.byteLength === resampled.buffer.byteLength
          ? resampled.buffer
          : resampled.slice().buffer;
      postResponse(
        {
          type: 'downmix16k',
          requestId: data.requestId,
          samples: outBuffer,
        },
        [outBuffer],
      );
    }
  } catch (err) {
    postResponse({
      type: 'error',
      requestId: data.requestId,
      message: err instanceof Error ? err.message : 'PCM worker processing failed',
    });
  }
});

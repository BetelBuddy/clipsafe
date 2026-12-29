/**
 * Pure PCM audio processing helpers shared by both the dedicated PCM Web Worker
 * (`src/workers/pcmAudio.worker.ts`) and deterministic main-thread fallbacks.
 */

export const DEFAULT_WAVEFORM_BAR_COUNT = 48;
export const WHISPER_TARGET_SAMPLE_RATE = 16000;

/**
 * Compute normalized waveform peaks (`0..1`, rounded to 2 decimal places)
 * across one or more PCM audio channels.
 */
export function computeWaveformPeaks(
  channels: readonly Float32Array[],
  barCount = DEFAULT_WAVEFORM_BAR_COUNT,
): number[] {
  if (!Array.isArray(channels) || channels.length === 0) return [];
  const safeBarCount = Math.floor(barCount);
  if (!Number.isFinite(safeBarCount) || safeBarCount <= 0) return [];

  const validChannels = channels.filter((ch) => ch instanceof Float32Array && ch.length > 0);
  if (validChannels.length === 0) return [];

  const sampleLength = validChannels[0].length;
  const channelCount = validChannels.length;
  const blockSize = Math.max(1, Math.floor(sampleLength / safeBarCount));
  const rawPeaks = new Array<number>(safeBarCount);
  let maxPeak = 0.001;

  for (let i = 0; i < safeBarCount; i++) {
    const start = i * blockSize;
    const end = Math.min(sampleLength, start + blockSize);
    const span = end - start;

    if (span <= 0) {
      rawPeaks[i] = 0;
      continue;
    }

    let sum = 0;
    if (channelCount === 1) {
      const ch0 = validChannels[0];
      for (let j = start; j < end; j++) {
        sum += Math.abs(ch0[j]);
      }
    } else {
      for (let j = start; j < end; j++) {
        let mixed = 0;
        for (let c = 0; c < channelCount; c++) {
          const ch = validChannels[c];
          if (j < ch.length) {
            mixed += ch[j];
          }
        }
        sum += Math.abs(mixed / channelCount);
      }
    }

    const avg = sum / span;
    rawPeaks[i] = avg;
    if (avg > maxPeak) {
      maxPeak = avg;
    }
  }

  return rawPeaks.map((p) => Number((p / maxPeak).toFixed(2)));
}

/**
 * Downmix one or more PCM channels to mono and linearly resample to 16 kHz
 * (or a custom target sample rate) for local Whisper transcription.
 */
export function downmixAndResampleTo16k(
  channels: readonly Float32Array[],
  sourceSampleRate: number,
  targetSampleRate = WHISPER_TARGET_SAMPLE_RATE,
): Float32Array {
  if (!Array.isArray(channels) || channels.length === 0) {
    return new Float32Array(0);
  }
  if (
    !Number.isFinite(sourceSampleRate) ||
    sourceSampleRate <= 0 ||
    !Number.isFinite(targetSampleRate) ||
    targetSampleRate <= 0
  ) {
    return new Float32Array(0);
  }

  const validChannels = channels.filter((ch) => ch instanceof Float32Array && ch.length > 0);
  if (validChannels.length === 0) {
    return new Float32Array(0);
  }

  const len = validChannels[0].length;
  const channelCount = validChannels.length;

  let mono: Float32Array;
  if (channelCount === 1) {
    mono = validChannels[0];
  } else {
    mono = new Float32Array(len);
    const invCount = 1 / channelCount;
    for (let c = 0; c < channelCount; c++) {
      const ch = validChannels[c];
      const limit = Math.min(len, ch.length);
      for (let i = 0; i < limit; i++) {
        mono[i] += ch[i] * invCount;
      }
    }
  }

  if (sourceSampleRate === targetSampleRate) {
    return channelCount === 1 ? new Float32Array(mono) : mono;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(mono.length / ratio));
  const out = new Float32Array(newLength);
  const lastIndex = mono.length - 1;

  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(lastIndex, low + 1);
    const frac = srcIdx - low;
    out[i] = mono[low] * (1 - frac) + mono[high] * frac;
  }

  return out;
}

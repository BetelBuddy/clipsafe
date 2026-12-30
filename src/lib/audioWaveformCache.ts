/**
 * Pure, zero-dependency Audio Waveform Peak Cache & Silence-Jump Navigation Engine.
 *
 * Designed for Pro-NLE multi-track timelines:
 * - Downsamples arbitrary PCM buffers into normalized [0, 1] peak & RMS bins
 * - Bounds memory strictly via a Map-backed LRU peak cache for 100+ clip timelines
 * - Detects contiguous silence spans across configurable dBFS thresholds & analysis windows
 * - Computes deterministic next/previous silence boundary timestamps for instant silence-jump navigation
 *
 * CodeQL-clean: no dynamic bracket indexing on plain objects, no regexes,
 * strict Number.isFinite validation/clamping, and deeply frozen outputs.
 */

export const DEFAULT_SILENCE_THRESHOLD_DB = -40;
export const DEFAULT_MIN_SILENCE_SEC = 0.4;
export const DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES = 128;

const MIN_BIN_COUNT = 1;
const MAX_BIN_COUNT = 2048;
const MIN_CACHE_ENTRIES = 1;
const MAX_CACHE_ENTRIES = 1024;
const DEFAULT_WINDOW_SEC = 0.05;
const MIN_WINDOW_SEC = 0.005;
const MAX_WINDOW_SEC = 1.0;
const MIN_SILENCE_DURATION_SEC = 0.01;
const MAX_SILENCE_DURATION_SEC = 60.0;
const MIN_THRESHOLD_DB = -120;
const MAX_THRESHOLD_DB = 0;
const BOUNDARY_EPSILON_SEC = 1e-6;
const SILENCE_FLOOR_RMS = 1e-6;

export type SilenceSensitivityPresetId = 'tight' | 'standard' | 'gentle';

export interface SilenceSensitivityPreset {
  readonly id: SilenceSensitivityPresetId;
  readonly label: string;
  readonly thresholdDb: number;
  readonly minSilenceSec: number;
  readonly description: string;
}

export const SILENCE_SENSITIVITY_PRESETS: readonly SilenceSensitivityPreset[] = Object.freeze([
  Object.freeze({
    id: 'tight' as const,
    label: 'Tight -32 dB',
    thresholdDb: -32,
    minSilenceSec: 0.3,
    description: 'Aggressive cut detection for fast-paced talking-head and Shorts edits',
  }),
  Object.freeze({
    id: 'standard' as const,
    label: 'Standard -40 dB',
    thresholdDb: DEFAULT_SILENCE_THRESHOLD_DB,
    minSilenceSec: DEFAULT_MIN_SILENCE_SEC,
    description: 'Balanced threshold for interviews, podcasts, and YouTube narration',
  }),
  Object.freeze({
    id: 'gentle' as const,
    label: 'Gentle -48 dB',
    thresholdDb: -48,
    minSilenceSec: 0.6,
    description: 'Conservative detection preserving quiet breaths and subtle room tone',
  }),
]);

export const SILENCE_SENSITIVITY_PRESET_MAP: ReadonlyMap<
  SilenceSensitivityPresetId,
  SilenceSensitivityPreset
> = new Map(SILENCE_SENSITIVITY_PRESETS.map((preset) => [preset.id, preset]));

export interface WaveformPeaksResult {
  readonly peaks: readonly number[];
  readonly rms: readonly number[];
  readonly maxPeak: number;
}

export interface WaveformPeakCache {
  readonly maxEntries: number;
  readonly size: number;
  get(key: string): WaveformPeaksResult | undefined;
  set(key: string, value: WaveformPeaksResult): void;
  has(key: string): boolean;
  delete(key: string): boolean;
  clear(): void;
}

export interface DetectSilenceOptions {
  /** dBFS threshold at or below which an analysis window counts as silence (default -40 dB). */
  thresholdDb?: number;
  /** Minimum contiguous silence duration in seconds (default 0.4s). */
  minSilenceSec?: number;
  /** Short-time analysis window length in seconds (default 0.05s). */
  windowSec?: number;
}

export interface SilenceSpan {
  readonly startSec: number;
  readonly endSec: number;
  readonly durationSec: number;
}

export interface SilenceDetectionResult {
  readonly spans: readonly SilenceSpan[];
  readonly totalSilenceSec: number;
  readonly speechRatio: number;
  readonly summary: string;
}

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const floored = Math.floor(value);
  if (floored < min) return min;
  if (floored > max) return max;
  return floored;
}

function roundMs(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * 1000) / 1000;
}

function readSampleSafe(samples: Float32Array | readonly number[], index: number): number {
  const val = samples.at(index);
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

/**
 * Downsamples PCM audio into `binCount` (clamped `[1, 2048]`) deeply frozen
 * `{ peaks, rms, maxPeak }` bins normalized to `[0, 1]`.
 * Safe on empty arrays and buffers containing `NaN` or `Infinity`.
 */
export function computeWaveformPeaks(
  samples: Float32Array | readonly number[],
  binCount: number,
): WaveformPeaksResult {
  const bins = clampInt(binCount, MIN_BIN_COUNT, MAX_BIN_COUNT, MIN_BIN_COUNT);
  const length = samples.length;

  if (length <= 0) {
    const zeros: number[] = [];
    for (let i = 0; i < bins; i += 1) {
      zeros.push(0);
    }
    return Object.freeze({
      peaks: Object.freeze([...zeros]),
      rms: Object.freeze([...zeros]),
      maxPeak: 0,
    });
  }

  const rawPeaks: number[] = [];
  const rawRms: number[] = [];
  let maxPeak = 0;

  for (let b = 0; b < bins; b += 1) {
    const rawStart = Math.floor((b * length) / bins);
    const start = Math.min(rawStart, length - 1);
    const rawEnd = Math.floor(((b + 1) * length) / bins);
    const end = Math.min(length, Math.max(start + 1, rawEnd));

    let binPeak = 0;
    let sumSq = 0;
    let count = 0;

    for (let i = start; i < end; i += 1) {
      const sample = readSampleSafe(samples, i);
      const absVal = Math.abs(sample);
      if (absVal > binPeak) {
        binPeak = absVal;
      }
      sumSq += sample * sample;
      count += 1;
    }

    const binRms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (binPeak > maxPeak) {
      maxPeak = binPeak;
    }
    rawPeaks.push(binPeak);
    rawRms.push(binRms);
  }

  const normalizedPeaks: number[] = [];
  const normalizedRms: number[] = [];
  const safeMaxPeak = Number.isFinite(maxPeak) && maxPeak > 0 ? maxPeak : 0;

  for (let b = 0; b < bins; b += 1) {
    const p = rawPeaks.at(b) ?? 0;
    const r = rawRms.at(b) ?? 0;
    if (safeMaxPeak > 0) {
      normalizedPeaks.push(clampFinite(p / safeMaxPeak, 0, 1, 0));
      normalizedRms.push(clampFinite(r / safeMaxPeak, 0, 1, 0));
    } else {
      normalizedPeaks.push(0);
      normalizedRms.push(0);
    }
  }

  return Object.freeze({
    peaks: Object.freeze(normalizedPeaks),
    rms: Object.freeze(normalizedRms),
    maxPeak: safeMaxPeak,
  });
}

/**
 * Creates a bounded LRU `Map`-backed waveform peak cache so large 100+ clip
 * timelines remain strictly bounded in RAM.
 */
export function createWaveformPeakCache(
  maxEntries: number = DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES,
): WaveformPeakCache {
  const limit = clampInt(
    maxEntries,
    MIN_CACHE_ENTRIES,
    MAX_CACHE_ENTRIES,
    DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES,
  );
  const store = new Map<string, WaveformPeaksResult>();

  const cache: WaveformPeakCache = {
    maxEntries: limit,
    get size() {
      return store.size;
    },
    get(key: string): WaveformPeaksResult | undefined {
      const existing = store.get(key);
      if (existing === undefined) return undefined;
      // Refresh recency (move to tail of Map insertion order)
      store.delete(key);
      store.set(key, existing);
      return existing;
    },
    set(key: string, value: WaveformPeaksResult): void {
      if (store.has(key)) {
        store.delete(key);
      }
      store.set(key, value);
      while (store.size > limit) {
        const oldestKey = store.keys().next().value;
        if (oldestKey === undefined) break;
        store.delete(oldestKey);
      }
    },
    has(key: string): boolean {
      return store.has(key);
    },
    delete(key: string): boolean {
      return store.delete(key);
    },
    clear(): void {
      store.clear();
    },
  };

  return Object.freeze(cache);
}

/**
 * Scans PCM audio in short analysis windows (`windowSec` default `0.05`s) and
 * detects contiguous silence spans (`rmsDb <= thresholdDb` for `>= minSilenceSec`),
 * returning deeply frozen `{ spans, totalSilenceSec, speechRatio, summary }`
 * without mutating the input samples.
 */
export function detectSilenceSpans(
  samples: Float32Array | readonly number[],
  sampleRate: number,
  options: DetectSilenceOptions = {},
): SilenceDetectionResult {
  const thresholdDb = clampFinite(
    options.thresholdDb ?? DEFAULT_SILENCE_THRESHOLD_DB,
    MIN_THRESHOLD_DB,
    MAX_THRESHOLD_DB,
    DEFAULT_SILENCE_THRESHOLD_DB,
  );
  const minSilenceSec = clampFinite(
    options.minSilenceSec ?? DEFAULT_MIN_SILENCE_SEC,
    MIN_SILENCE_DURATION_SEC,
    MAX_SILENCE_DURATION_SEC,
    DEFAULT_MIN_SILENCE_SEC,
  );
  const windowSec = clampFinite(
    options.windowSec ?? DEFAULT_WINDOW_SEC,
    MIN_WINDOW_SEC,
    MAX_WINDOW_SEC,
    DEFAULT_WINDOW_SEC,
  );

  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length <= 0) {
    return Object.freeze({
      spans: Object.freeze([]),
      totalSilenceSec: 0,
      speechRatio: 0,
      summary: 'No audio samples to analyze',
    });
  }

  const length = samples.length;
  const totalDurationSec = length / sampleRate;
  const windowSamples = Math.max(1, Math.round(sampleRate * windowSec));

  const spans: SilenceSpan[] = [];
  let activeStartSample: number | null = null;

  for (let startIdx = 0; startIdx < length; startIdx += windowSamples) {
    const endIdx = Math.min(length, startIdx + windowSamples);
    let sumSq = 0;
    const count = endIdx - startIdx;

    for (let i = startIdx; i < endIdx; i += 1) {
      const sample = readSampleSafe(samples, i);
      sumSq += sample * sample;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const rmsDb = rms > SILENCE_FLOOR_RMS ? 20 * Math.log10(rms) : MIN_THRESHOLD_DB;
    const isSilent = rmsDb <= thresholdDb;

    if (isSilent) {
      if (activeStartSample === null) {
        activeStartSample = startIdx;
      }
    } else if (activeStartSample !== null) {
      const spanStartSec = activeStartSample / sampleRate;
      const spanEndSec = startIdx / sampleRate;
      const spanDurationSec = spanEndSec - spanStartSec;
      if (spanDurationSec + BOUNDARY_EPSILON_SEC >= minSilenceSec) {
        spans.push(
          Object.freeze({
            startSec: roundMs(spanStartSec),
            endSec: roundMs(spanEndSec),
            durationSec: roundMs(spanDurationSec),
          }),
        );
      }
      activeStartSample = null;
    }
  }

  // Close trailing silence span if still open at end of buffer
  if (activeStartSample !== null) {
    const spanStartSec = activeStartSample / sampleRate;
    const spanEndSec = totalDurationSec;
    const spanDurationSec = spanEndSec - spanStartSec;
    if (spanDurationSec + BOUNDARY_EPSILON_SEC >= minSilenceSec) {
      spans.push(
        Object.freeze({
          startSec: roundMs(spanStartSec),
          endSec: roundMs(spanEndSec),
          durationSec: roundMs(spanDurationSec),
        }),
      );
    }
  }

  let rawTotalSilence = 0;
  for (const span of spans) {
    rawTotalSilence += span.durationSec;
  }

  const totalSilenceSec = roundMs(clampFinite(rawTotalSilence, 0, totalDurationSec, 0));
  const rawSpeechRatio =
    totalDurationSec > 0 ? clampFinite(1 - totalSilenceSec / totalDurationSec, 0, 1, 0) : 0;
  const speechRatio = Math.round(rawSpeechRatio * 1000) / 1000;
  const speechPct = Math.round(speechRatio * 100);

  const summary =
    spans.length === 0
      ? `0 silences (${speechPct}% speech) at ${thresholdDb} dB`
      : `${spans.length} ${spans.length === 1 ? 'silence' : 'silences'} (${totalSilenceSec.toFixed(2)}s, ${speechPct}% speech) at ${thresholdDb} dB`;

  return Object.freeze({
    spans: Object.freeze(spans),
    totalSilenceSec,
    speechRatio,
    summary,
  });
}

/**
 * Finds the next (`'next'`) or previous (`'prev'`) silence start/end timestamp
 * strictly beyond `currentTimeSec` (or `null` if none exists).
 */
export function findNextSilenceBoundary(
  spans: readonly SilenceSpan[],
  currentTimeSec: number,
  direction: 'next' | 'prev',
): number | null {
  if (!Number.isFinite(currentTimeSec) || spans.length === 0) {
    return null;
  }

  const boundarySet = new Set<number>();
  for (const span of spans) {
    if (Number.isFinite(span.startSec) && span.startSec >= 0) {
      boundarySet.add(span.startSec);
    }
    if (Number.isFinite(span.endSec) && span.endSec >= 0) {
      boundarySet.add(span.endSec);
    }
  }

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  if (boundaries.length === 0) {
    return null;
  }

  if (direction === 'next') {
    for (const ts of boundaries) {
      if (ts > currentTimeSec + BOUNDARY_EPSILON_SEC) {
        return ts;
      }
    }
    return null;
  }

  for (let i = boundaries.length - 1; i >= 0; i -= 1) {
    const ts = boundaries.at(i);
    if (ts !== undefined && ts < currentTimeSec - BOUNDARY_EPSILON_SEC) {
      return ts;
    }
  }
  return null;
}

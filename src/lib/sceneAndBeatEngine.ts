/**
 * Pure, zero-dependency, 100% browser-side visual scene-cut detection,
 * audio beat-marker detection, and text-based transcript edit cut builder.
 */

export interface VideoFrameSample {
  timeSeconds: number;
  rgba: Uint8ClampedArray;
}

export interface SceneCutDetectionOptions {
  /** Normalized histogram difference threshold in (0, 1]. Default: 0.35. */
  threshold?: number;
  /** Minimum elapsed seconds between consecutive scene cuts. Default: 0.5. */
  minSceneDurationSeconds?: number;
  /** Number of histogram bins per channel. Default: 16. */
  bins?: number;
}

export interface DetectedSceneCut {
  timeSeconds: number;
  score: number;
}

export interface AudioBeatDetectionOptions {
  /** Minimum tempo in BPM. Default: 60. */
  minBpm?: number;
  /** Maximum tempo in BPM. Default: 180. */
  maxBpm?: number;
  /** Adaptive local-mean multiplier for onset peak picking. Default: 1.35. */
  sensitivity?: number;
}

export interface DetectedBeatMarker {
  timeSeconds: number;
  strength: number;
}

export interface AudioBeatDetectionResult {
  bpm: number;
  beats: DetectedBeatMarker[];
}

export interface TranscriptWord {
  id: string;
  text: string;
  startSeconds: number;
  endSeconds: number;
  deleted?: boolean;
}

export interface TimelineCutRange {
  startSeconds: number;
  endSeconds: number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes normalized RGB + luma histogram L1 distance in [0, 1] between
 * two RGBA video frames. Safe on empty or mismatched buffers.
 */
export function computeFrameHistogramDiff(
  frameA: Uint8ClampedArray,
  frameB: Uint8ClampedArray,
  bins = 16,
): number {
  if (
    !(frameA instanceof Uint8ClampedArray) ||
    !(frameB instanceof Uint8ClampedArray) ||
    frameA.length < 4 ||
    frameB.length < 4 ||
    frameA.length !== frameB.length
  ) {
    return 0;
  }

  const numBins = Math.round(clamp(bins, 4, 256));
  const pixelCount = Math.floor(frameA.length / 4);
  if (pixelCount <= 0) return 0;

  const histRA = new Float64Array(numBins);
  const histGA = new Float64Array(numBins);
  const histBA = new Float64Array(numBins);
  const histYA = new Float64Array(numBins);

  const histRB = new Float64Array(numBins);
  const histGB = new Float64Array(numBins);
  const histBB = new Float64Array(numBins);
  const histYB = new Float64Array(numBins);

  const scale = numBins / 256;
  const maxBin = numBins - 1;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const rA = frameA[i];
    const gA = frameA[i + 1];
    const bA = frameA[i + 2];
    const yA = 0.299 * rA + 0.587 * gA + 0.114 * bA;

    const rB = frameB[i];
    const gB = frameB[i + 1];
    const bB = frameB[i + 2];
    const yB = 0.299 * rB + 0.587 * gB + 0.114 * bB;

    histRA[Math.min(maxBin, (rA * scale) | 0)] += 1;
    histGA[Math.min(maxBin, (gA * scale) | 0)] += 1;
    histBA[Math.min(maxBin, (bA * scale) | 0)] += 1;
    histYA[Math.min(maxBin, (yA * scale) | 0)] += 1;

    histRB[Math.min(maxBin, (rB * scale) | 0)] += 1;
    histGB[Math.min(maxBin, (gB * scale) | 0)] += 1;
    histBB[Math.min(maxBin, (bB * scale) | 0)] += 1;
    histYB[Math.min(maxBin, (yB * scale) | 0)] += 1;
  }

  const invPixels = 1 / pixelCount;
  let diffR = 0;
  let diffG = 0;
  let diffB = 0;
  let diffY = 0;

  for (let b = 0; b < numBins; b += 1) {
    diffR += Math.abs(histRA[b] - histRB[b]) * invPixels;
    diffG += Math.abs(histGA[b] - histGB[b]) * invPixels;
    diffB += Math.abs(histBA[b] - histBB[b]) * invPixels;
    diffY += Math.abs(histYA[b] - histYB[b]) * invPixels;
  }

  // Each L1 sum of two normalized histograms is in [0, 2]; multiply by 0.5 to map to [0, 1].
  const l1R = diffR * 0.5;
  const l1G = diffG * 0.5;
  const l1B = diffB * 0.5;
  const l1Y = diffY * 0.5;

  const combined = 0.4 * l1Y + 0.2 * l1R + 0.2 * l1G + 0.2 * l1B;
  return clamp(combined, 0, 1);
}

/**
 * Detects hard scene cuts / shot boundaries across sampled video frames
 * with refractory minimum-scene-duration suppression.
 */
export function detectSceneCutTimestamps(
  frames: VideoFrameSample[],
  options?: SceneCutDetectionOptions,
): DetectedSceneCut[] {
  if (!Array.isArray(frames) || frames.length < 2) {
    return [];
  }

  const threshold = clamp(options?.threshold ?? 0.35, 0.01, 1);
  const minSceneDurationSeconds = Math.max(0, Number.isFinite(options?.minSceneDurationSeconds) ? options!.minSceneDurationSeconds! : 0.5);
  const bins = options?.bins ?? 16;

  const sortedFrames = frames
    .filter((f) => f && Number.isFinite(f.timeSeconds) && f.rgba instanceof Uint8ClampedArray && f.rgba.length >= 4)
    .sort((a, b) => a.timeSeconds - b.timeSeconds);

  if (sortedFrames.length < 2) {
    return [];
  }

  const cuts: DetectedSceneCut[] = [];
  let lastCutTime = Number.NEGATIVE_INFINITY;

  for (let i = 1; i < sortedFrames.length; i += 1) {
    const prev = sortedFrames[i - 1];
    const curr = sortedFrames[i];
    const score = computeFrameHistogramDiff(prev.rgba, curr.rgba, bins);

    if (score >= threshold && curr.timeSeconds - lastCutTime >= minSceneDurationSeconds - 1e-9) {
      cuts.push({
        timeSeconds: round3(Math.max(0, curr.timeSeconds)),
        score: round4(score),
      });
      lastCutTime = curr.timeSeconds;
    }
  }

  return cuts;
}

/**
 * Onset-flux + adaptive local-mean peak-picking audio beat detector.
 * Returns estimated BPM and sorted beat timestamps.
 */
export function detectAudioBeatMarkers(
  samples: Float32Array,
  sampleRate: number,
  options?: AudioBeatDetectionOptions,
): AudioBeatDetectionResult {
  if (
    !(samples instanceof Float32Array) ||
    samples.length === 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0
  ) {
    return { bpm: 0, beats: [] };
  }

  const minBpm = clamp(options?.minBpm ?? 60, 30, 240);
  const maxBpm = clamp(options?.maxBpm ?? 180, minBpm, 300);
  const sensitivity = clamp(options?.sensitivity ?? 1.35, 0.5, 5);

  // Quick silence guard
  let peakAbs = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const val = Math.abs(samples[i]);
    if (Number.isFinite(val) && val > peakAbs) {
      peakAbs = val;
    }
  }
  if (peakAbs < 1e-5) {
    return { bpm: 0, beats: [] };
  }

  // 10ms hop, 20ms analysis window
  const hopSize = Math.max(1, Math.round(sampleRate * 0.01));
  const winSize = Math.max(hopSize, Math.round(sampleRate * 0.02));
  const frameCount = Math.floor((samples.length - winSize) / hopSize) + 1;
  if (frameCount < 3) {
    return { bpm: 0, beats: [] };
  }

  const energy = new Float64Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    const start = f * hopSize;
    let sumSq = 0;
    for (let j = 0; j < winSize; j += 1) {
      const s = samples[start + j];
      if (Number.isFinite(s)) {
        sumSq += s * s;
      }
    }
    energy[f] = Math.sqrt(sumSq / winSize);
  }

  // Half-wave rectified onset flux
  const flux = new Float64Array(frameCount);
  let maxFlux = 0;
  for (let f = 0; f < frameCount; f += 1) {
    const diff = f === 0 ? energy[0] : energy[f] - energy[f - 1];
    const rectified = diff > 0 ? diff : 0;
    flux[f] = rectified;
    if (rectified > maxFlux) {
      maxFlux = rectified;
    }
  }

  if (maxFlux < 1e-6) {
    return { bpm: 0, beats: [] };
  }

  // Adaptive local-mean peak picking with prefix sum for O(N) sliding window
  const prefix = new Float64Array(frameCount + 1);
  for (let f = 0; f < frameCount; f += 1) {
    prefix[f + 1] = prefix[f] + flux[f];
  }

  const halfWindowFrames = Math.max(2, Math.round(0.15 / (hopSize / sampleRate)));
  const minFloor = maxFlux * 0.08;
  const minBeatIntervalSec = (60 / maxBpm) * 0.8;
  const hopSeconds = hopSize / sampleRate;

  const beats: DetectedBeatMarker[] = [];

  for (let f = 0; f < frameCount; f += 1) {
    const curr = flux[f];
    if (curr <= minFloor) continue;

    const prev = f > 0 ? flux[f - 1] : 0;
    const next = f + 1 < frameCount ? flux[f + 1] : 0;
    if (curr < prev || curr < next) continue;

    const winStart = Math.max(0, f - halfWindowFrames);
    const winEnd = Math.min(frameCount, f + halfWindowFrames + 1);
    const localMean = (prefix[winEnd] - prefix[winStart]) / (winEnd - winStart);
    const adaptiveThreshold = localMean * sensitivity + minFloor;

    if (curr > adaptiveThreshold) {
      const timeSeconds = round3(f * hopSeconds);
      const strength = round4(clamp(curr / maxFlux, 0, 1));

      if (beats.length > 0 && timeSeconds - beats[beats.length - 1].timeSeconds < minBeatIntervalSec) {
        if (strength > beats[beats.length - 1].strength) {
          beats[beats.length - 1] = { timeSeconds, strength };
        }
      } else {
        beats.push({ timeSeconds, strength });
      }
    }
  }

  if (beats.length === 0) {
    return { bpm: 0, beats: [] };
  }

  // Estimate BPM from median inter-beat interval (folded into [minBpm, maxBpm])
  let bpm = 0;
  if (beats.length >= 2) {
    const intervals: number[] = [];
    for (let i = 1; i < beats.length; i += 1) {
      const dt = beats[i].timeSeconds - beats[i - 1].timeSeconds;
      if (dt > 0.05) {
        intervals.push(dt);
      }
    }

    if (intervals.length > 0) {
      intervals.sort((a, b) => a - b);
      const mid = Math.floor(intervals.length / 2);
      const medianIbi =
        intervals.length % 2 === 1
          ? intervals[mid]
          : (intervals[mid - 1] + intervals[mid]) / 2;

      if (medianIbi > 0) {
        let estBpm = 60 / medianIbi;
        while (estBpm < minBpm && estBpm * 2 <= maxBpm) {
          estBpm *= 2;
        }
        while (estBpm > maxBpm && estBpm / 2 >= minBpm) {
          estBpm /= 2;
        }
        bpm = Math.round(clamp(estBpm, minBpm, maxBpm) * 10) / 10;
      }
    }
  }

  return { bpm, beats };
}

/**
 * Merges contiguous deleted transcript words into clean, sorted, non-overlapping
 * timeline extract ranges for Premiere/Descript-style text-based editing.
 */
export function buildTextBasedEditCuts(
  words: TranscriptWord[],
  mergeGapSeconds = 0.05,
): TimelineCutRange[] {
  if (!Array.isArray(words) || words.length === 0) {
    return [];
  }

  const gap = Math.max(0, Number.isFinite(mergeGapSeconds) ? mergeGapSeconds : 0.05);

  const deletedRanges = words
    .filter(
      (w) =>
        w &&
        w.deleted === true &&
        Number.isFinite(w.startSeconds) &&
        Number.isFinite(w.endSeconds) &&
        w.endSeconds > w.startSeconds,
    )
    .map((w) => ({
      startSeconds: Math.max(0, w.startSeconds),
      endSeconds: Math.max(0, w.endSeconds),
    }))
    .filter((r) => r.endSeconds > r.startSeconds)
    .sort((a, b) => (a.startSeconds !== b.startSeconds ? a.startSeconds - b.startSeconds : a.endSeconds - b.endSeconds));

  if (deletedRanges.length === 0) {
    return [];
  }

  const merged: TimelineCutRange[] = [
    {
      startSeconds: round3(deletedRanges[0].startSeconds),
      endSeconds: round3(deletedRanges[0].endSeconds),
    },
  ];

  for (let i = 1; i < deletedRanges.length; i += 1) {
    const next = deletedRanges[i];
    const current = merged[merged.length - 1];
    if (next.startSeconds <= current.endSeconds + gap + 1e-9) {
      current.endSeconds = round3(Math.max(current.endSeconds, next.endSeconds));
    } else {
      merged.push({
        startSeconds: round3(next.startSeconds),
        endSeconds: round3(next.endSeconds),
      });
    }
  }

  return merged;
}

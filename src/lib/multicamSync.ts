/**
 * Pure, zero-dependency, 100% client-side Multi-Cam Audio-Waveform Sync Engine.
 *
 * Uses a fast RMS + positive onset-flux energy envelope and normalized
 * cross-correlation (with parabolic sub-frame refinement) to align 2+ camera
 * angles without requiring WebAssembly or heavy FFT libraries.
 */

export interface AudioOffsetEstimate {
  /**
   * Seconds to shift the target track relative to the reference track so
   * matching audio events align on the timeline:
   * `targetAlignedStart = referenceStart + offsetSeconds`.
   */
  offsetSeconds: number;
  /** Confidence score in `[0, 1]` (0 on silent, flat, or invalid inputs). */
  confidence: number;
  /** Normalized peak cross-correlation in `[0, 1]`. */
  peakCorrelation: number;
}

export interface MulticamTrackInput {
  clipId: string;
  startTime: number;
  envelope: Float32Array;
}

export interface MulticamAlignmentResult {
  clipId: string;
  /** Delta applied to the clip's original `startTime` (`alignedStartTime - startTime`). */
  deltaSeconds: number;
  /** Final non-negative timeline start time (`>= 0`) preserving relative sync. */
  alignedStartTime: number;
  /** Confidence score in `[0, 1]` (master reference angle is `1`). */
  confidence: number;
}

const EPSILON = 1e-12;

function roundTime(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.round(seconds * 1000) / 1000;
}

/**
 * Computes a normalized RMS + positive half-wave onset energy envelope
 * suitable for fast cross-correlation alignment.
 */
export function computeAudioOnsetEnvelope(
  samples: Float32Array,
  sampleRate: number,
  hopSeconds = 0.02,
): Float32Array {
  if (
    !(samples instanceof Float32Array) ||
    samples.length === 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isFinite(hopSeconds) ||
    hopSeconds <= 0
  ) {
    return new Float32Array(0);
  }

  const hopSamples = Math.max(1, Math.round(sampleRate * hopSeconds));
  const frameCount = Math.ceil(samples.length / hopSamples);
  if (frameCount <= 0) return new Float32Array(0);

  const windowSamples = Math.max(hopSamples, Math.min(samples.length, hopSamples * 2));
  const rms = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = frame * hopSamples;
    const end = Math.min(samples.length, start + windowSamples);
    let sumSq = 0;
    let validCount = 0;
    for (let i = start; i < end; i += 1) {
      const v = samples[i];
      if (Number.isFinite(v)) {
        sumSq += v * v;
        validCount += 1;
      }
    }
    rms[frame] = validCount > 0 ? Math.sqrt(sumSq / validCount) : 0;
  }

  // Blend RMS with positive onset flux so sharp transients (claps, speech
  // consonants, drum hits) stand out clearly while preserving sustained energy.
  const envelope = new Float32Array(frameCount);
  let maxVal = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const current = rms[frame];
    const prev = frame > 0 ? rms[frame - 1] : 0;
    const onset = current > prev ? current - prev : 0;
    const combined = current * 0.5 + onset * 0.5;
    envelope[frame] = combined;
    if (combined > maxVal) {
      maxVal = combined;
    }
  }

  if (!Number.isFinite(maxVal) || maxVal <= EPSILON) {
    return new Float32Array(frameCount);
  }

  const invMax = 1 / maxVal;
  for (let frame = 0; frame < frameCount; frame += 1) {
    envelope[frame] = envelope[frame] * invMax;
  }

  return envelope;
}

function hasUsableSignal(buf: Float32Array): boolean {
  if (!(buf instanceof Float32Array) || buf.length === 0) return false;
  let energy = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const v = buf[i];
    if (Number.isFinite(v)) {
      energy += v * v;
    }
  }
  return Number.isFinite(energy) && energy > EPSILON;
}

function computeNormalizedCorrelationAtLag(
  ref: Float32Array,
  target: Float32Array,
  lag: number,
): number {
  const refLen = ref.length;
  const targetLen = target.length;

  // Overlap: target[i] aligns with ref[i + lag]
  const targetStart = Math.max(0, -lag);
  const targetEnd = Math.min(targetLen, refLen - lag);
  const overlap = targetEnd - targetStart;
  if (overlap < 2) return 0;

  let refEnergy = 0;
  let targetEnergy = 0;
  let dot = 0;

  for (let i = targetStart; i < targetEnd; i += 1) {
    const r = ref[i + lag];
    const t = target[i];
    if (!Number.isFinite(r) || !Number.isFinite(t)) continue;
    dot += r * t;
    refEnergy += r * r;
    targetEnergy += t * t;
  }

  const denom = Math.sqrt(refEnergy * targetEnergy);
  if (!Number.isFinite(denom) || denom <= EPSILON) return 0;

  const corr = dot / denom;
  if (!Number.isFinite(corr)) return 0;
  return Math.max(0, Math.min(1, corr));
}

/**
 * Finds the sub-second lag aligning a secondary camera angle's audio envelope
 * to the master reference angle using normalized cross-correlation.
 *
 * Returns `{ offsetSeconds: 0, confidence: 0, peakCorrelation: 0 }` on silent,
 * empty, or non-finite inputs.
 */
export function estimateAudioOffsetSeconds(
  referenceEnvelope: Float32Array,
  targetEnvelope: Float32Array,
  hopSeconds: number,
  maxLagSeconds = 15,
): AudioOffsetEstimate {
  if (
    !Number.isFinite(hopSeconds) ||
    hopSeconds <= 0 ||
    !hasUsableSignal(referenceEnvelope) ||
    !hasUsableSignal(targetEnvelope)
  ) {
    return { offsetSeconds: 0, confidence: 0, peakCorrelation: 0 };
  }

  const safeMaxLagSec = Number.isFinite(maxLagSeconds) && maxLagSeconds >= 0 ? maxLagSeconds : 15;
  const maxPossibleLag = Math.max(0, Math.max(referenceEnvelope.length, targetEnvelope.length) - 2);
  const maxLagFrames = Math.min(maxPossibleLag, Math.floor(safeMaxLagSec / hopSeconds));

  const lagCount = maxLagFrames * 2 + 1;
  const scores = new Float32Array(lagCount);

  let bestLag = 0;
  let bestScore = -1;
  let sumScores = 0;

  for (let idx = 0; idx < lagCount; idx += 1) {
    const lag = idx - maxLagFrames;
    const score = computeNormalizedCorrelationAtLag(referenceEnvelope, targetEnvelope, lag);
    scores[idx] = score;
    sumScores += score;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (!Number.isFinite(bestScore) || bestScore <= EPSILON) {
    return { offsetSeconds: 0, confidence: 0, peakCorrelation: 0 };
  }

  // Parabolic sub-frame refinement when peak is strictly interior
  let refinedLag = bestLag;
  const bestIdx = bestLag + maxLagFrames;
  if (bestIdx > 0 && bestIdx < lagCount - 1) {
    const y0 = scores[bestIdx - 1];
    const y1 = scores[bestIdx];
    const y2 = scores[bestIdx + 1];
    const denom = y0 - 2 * y1 + y2;
    if (Number.isFinite(denom) && Math.abs(denom) > EPSILON) {
      const shift = 0.5 * (y0 - y2) / denom;
      if (Number.isFinite(shift)) {
        refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, shift));
      }
    }
  }

  const meanScore = lagCount > 0 ? sumScores / lagCount : 0;
  const distinctiveness = bestScore > EPSILON ? Math.max(0, Math.min(1, (bestScore - meanScore) / bestScore)) : 0;
  // Blend peak correlation with peak distinctiveness so flat envelopes yield low confidence
  const confidence = Math.max(0, Math.min(1, bestScore * (0.4 + 0.6 * distinctiveness)));

  return {
    offsetSeconds: roundTime(refinedLag * hopSeconds),
    confidence: Math.round(confidence * 1000) / 1000,
    peakCorrelation: Math.round(bestScore * 1000) / 1000,
  };
}

/**
 * Aligns 2+ camera angle clips relative to the first (master) angle and
 * clamps aligned start times to `>= 0` (shifting the entire group forward
 * when any aligned clip would become negative so relative sync is preserved).
 */
export function computeMulticamAlignment(
  tracks: ReadonlyArray<MulticamTrackInput>,
  hopSeconds: number,
  maxLagSeconds = 15,
): MulticamAlignmentResult[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];

  const master = tracks[0];
  const masterStart = Number.isFinite(master.startTime) ? master.startTime : 0;

  const rawResults: Array<{
    clipId: string;
    originalStart: number;
    rawAlignedStart: number;
    confidence: number;
  }> = [
    {
      clipId: master.clipId,
      originalStart: masterStart,
      rawAlignedStart: masterStart,
      confidence: 1,
    },
  ];

  for (let i = 1; i < tracks.length; i += 1) {
    const track = tracks[i];
    const origStart = Number.isFinite(track.startTime) ? track.startTime : 0;
    const estimate = estimateAudioOffsetSeconds(
      master.envelope,
      track.envelope,
      hopSeconds,
      maxLagSeconds,
    );
    rawResults.push({
      clipId: track.clipId,
      originalStart: origStart,
      rawAlignedStart: masterStart + estimate.offsetSeconds,
      confidence: estimate.confidence,
    });
  }

  let minAlignedStart = Infinity;
  for (const item of rawResults) {
    if (item.rawAlignedStart < minAlignedStart) {
      minAlignedStart = item.rawAlignedStart;
    }
  }
  const groupShift = Number.isFinite(minAlignedStart) && minAlignedStart < 0 ? -minAlignedStart : 0;

  return rawResults.map((item) => {
    const alignedStartTime = Math.max(0, roundTime(item.rawAlignedStart + groupShift));
    const deltaSeconds = roundTime(alignedStartTime - item.originalStart);
    return {
      clipId: item.clipId,
      deltaSeconds,
      alignedStartTime,
      confidence: item.confidence,
    };
  });
}

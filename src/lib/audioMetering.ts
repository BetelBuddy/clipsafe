/**
 * Live stereo dBFS / LUFS broadcast audio metering calculations.
 *
 * Zero runtime dependencies; operates on stereo `Float32Array` PCM buffers.
 */

export const YOUTUBE_LUFS = -14;
export const BROADCAST_EBU_R128_LUFS = -23;
export const PODCAST_LUFS = -16;

export const CLIPPING_THRESHOLD_DBFS = -0.1;
export const METER_DISPLAY_FLOOR_DB = -60;

export interface StereoMeterMetrics {
  /** Left channel peak amplitude in dBFS (`-Infinity` for digital silence). */
  leftPeakDb: number;
  /** Right channel peak amplitude in dBFS (`-Infinity` for digital silence). */
  rightPeakDb: number;
  /** Left channel RMS level in dBFS (`-Infinity` for digital silence). */
  leftRmsDb: number;
  /** Right channel RMS level in dBFS (`-Infinity` for digital silence). */
  rightRmsDb: number;
  /** ITU-R BS.1770 / EBU R128 momentary loudness approximation in LUFS (`-Infinity` for silence). */
  momentaryLufs: number;
  /** Stereo phase correlation in [-1, +1] (+1 = mono/in-phase, 0 = uncorrelated/silence, -1 = phase inverted). */
  phaseCorrelation: number;
  /** True when either channel reaches or exceeds -0.1 dBFS. */
  isClipping: boolean;
}

function linearToDbfs(amplitude: number): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) {
    return -Infinity;
  }
  return 20 * Math.log10(amplitude);
}

/**
 * Normalizes a dBFS value to a 0..100 meter bar percentage between `floorDb` and `0 dBFS`.
 */
export function dbfsToMeterPercent(db: number, floorDb = METER_DISPLAY_FLOOR_DB): number {
  if (!Number.isFinite(db) || db <= floorDb) return 0;
  if (db >= 0) return 100;
  return Number((((db - floorDb) / (0 - floorDb)) * 100).toFixed(1));
}

/**
 * Formats a dBFS or LUFS value for compact broadcast readout.
 */
export function formatMeterDb(value: number, unit: 'dBFS' | 'LUFS' = 'dBFS'): string {
  if (!Number.isFinite(value)) {
    return `-∞ ${unit}`;
  }
  const rounded = value.toFixed(1);
  return `${rounded} ${unit}`;
}

/**
 * Computes true peak dBFS, RMS dBFS, momentary LUFS approximation, stereo phase
 * correlation (`-1..+1`), and clipping status (`>= -0.1 dBFS`) from stereo PCM buffers.
 */
export function computeStereoMeterMetrics(
  leftSamples: Float32Array,
  rightSamples: Float32Array,
): StereoMeterMetrics {
  const leftLen = leftSamples.length;
  const rightLen = rightSamples.length;

  let leftPeak = 0;
  let leftSumSq = 0;
  let leftCount = 0;
  for (let i = 0; i < leftLen; i += 1) {
    const sample = leftSamples[i];
    if (!Number.isFinite(sample)) continue;
    const abs = Math.abs(sample);
    if (abs > leftPeak) leftPeak = abs;
    leftSumSq += sample * sample;
    leftCount += 1;
  }

  let rightPeak = 0;
  let rightSumSq = 0;
  let rightCount = 0;
  for (let i = 0; i < rightLen; i += 1) {
    const sample = rightSamples[i];
    if (!Number.isFinite(sample)) continue;
    const abs = Math.abs(sample);
    if (abs > rightPeak) rightPeak = abs;
    rightSumSq += sample * sample;
    rightCount += 1;
  }

  const leftMeanSq = leftCount > 0 ? leftSumSq / leftCount : 0;
  const rightMeanSq = rightCount > 0 ? rightSumSq / rightCount : 0;

  const leftPeakDb = linearToDbfs(leftPeak);
  const rightPeakDb = linearToDbfs(rightPeak);
  const leftRmsDb = linearToDbfs(Math.sqrt(leftMeanSq));
  const rightRmsDb = linearToDbfs(Math.sqrt(rightMeanSq));

  // ITU-R BS.1770 stereo loudness summation: -0.691 + 10 * log10(meanSqL + meanSqR)
  const combinedMeanSq = leftMeanSq + rightMeanSq;
  const momentaryLufs =
    combinedMeanSq > 0 ? -0.691 + 10 * Math.log10(combinedMeanSq) : -Infinity;

  // Stereo phase correlation over overlapping sample frames
  const overlapLen = Math.min(leftLen, rightLen);
  let crossSum = 0;
  let corrLeftSq = 0;
  let corrRightSq = 0;
  for (let i = 0; i < overlapLen; i += 1) {
    const l = leftSamples[i];
    const r = rightSamples[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) continue;
    crossSum += l * r;
    corrLeftSq += l * l;
    corrRightSq += r * r;
  }

  const corrDenom = Math.sqrt(corrLeftSq * corrRightSq);
  const rawCorrelation = corrDenom > 0 ? crossSum / corrDenom : 0;
  const phaseCorrelation = Math.max(-1, Math.min(1, rawCorrelation));

  const isClipping =
    leftPeakDb >= CLIPPING_THRESHOLD_DBFS || rightPeakDb >= CLIPPING_THRESHOLD_DBFS;

  return {
    leftPeakDb,
    rightPeakDb,
    leftRmsDb,
    rightRmsDb,
    momentaryLufs,
    phaseCorrelation,
    isClipping,
  };
}

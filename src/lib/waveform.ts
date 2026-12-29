/**
 * Pure waveform slicing and resampling helpers for timeline clips.
 */

function clampPeak(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Slices and optionally downsamples/resamples full-media waveform peaks to align
 * proportionally with a trimmed or split clip window `[trimStart, trimStart + clipDuration]`.
 */
export function sliceWaveformForClip(
  peaks: number[],
  mediaDuration: number,
  trimStart: number,
  clipDuration: number,
  targetBars?: number,
): number[] {
  if (!Array.isArray(peaks) || peaks.length === 0) return [];
  if (!Number.isFinite(mediaDuration) || mediaDuration <= 0) return [];
  if (!Number.isFinite(clipDuration) || clipDuration <= 0) return [];
  if (targetBars !== undefined && (!Number.isFinite(targetBars) || targetBars <= 0)) return [];

  const safeStart = Math.max(0, Math.min(mediaDuration, Number.isFinite(trimStart) ? trimStart : 0));
  const safeEnd = Math.max(safeStart, Math.min(mediaDuration, safeStart + clipDuration));
  if (safeEnd <= safeStart) return [];

  const startRatio = safeStart / mediaDuration;
  const endRatio = safeEnd / mediaDuration;

  const rawStartIdx = Math.floor(startRatio * peaks.length);
  const rawEndIdx = Math.ceil(endRatio * peaks.length);
  const startIdx = Math.max(0, Math.min(peaks.length - 1, rawStartIdx));
  const endIdx = Math.max(startIdx + 1, Math.min(peaks.length, rawEndIdx));

  const sliced: number[] = [];
  for (let i = startIdx; i < endIdx; i++) {
    sliced.push(clampPeak(peaks[i]));
  }

  if (targetBars === undefined) {
    return sliced;
  }

  const bars = Math.max(1, Math.floor(targetBars));
  if (sliced.length === bars) {
    return sliced;
  }

  const resampled: number[] = [];
  if (sliced.length > bars) {
    // Downsample via peak-preserving max pooling per bucket
    for (let i = 0; i < bars; i++) {
      const binStart = Math.floor((i * sliced.length) / bars);
      const binEnd = Math.max(binStart + 1, Math.floor(((i + 1) * sliced.length) / bars));
      let peak = 0;
      for (let j = binStart; j < binEnd && j < sliced.length; j++) {
        if (sliced[j] > peak) peak = sliced[j];
      }
      resampled.push(Number(peak.toFixed(4)));
    }
    return resampled;
  }

  // Upsample via linear interpolation when fewer source peaks than targetBars
  if (sliced.length === 1) {
    for (let i = 0; i < bars; i++) resampled.push(sliced[0]);
    return resampled;
  }

  const maxIndex = sliced.length - 1;
  for (let i = 0; i < bars; i++) {
    const pos = (i * maxIndex) / (bars - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(maxIndex, Math.ceil(pos));
    const t = pos - lo;
    const interpolated = sliced[lo] + (sliced[hi] - sliced[lo]) * t;
    resampled.push(Number(clampPeak(interpolated).toFixed(4)));
  }
  return resampled;
}

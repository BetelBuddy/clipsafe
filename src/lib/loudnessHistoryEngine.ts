/**
 * Pure, zero-dependency Multi-Track Audio Loudness Graph & True-Peak History Analyzer.
 *
 * Designed for Pro-NLE multi-track timelines:
 * - Computes time-series Momentary (400 ms) LUFS, Short-Term (3 s) LUFS, and True-Peak (dBTP)
 *   history across active timeline clips and audio/video tracks
 * - Detects and ranks timestamped true-peak clipping/hotspot windows exceeding broadcast ceilings
 *   (-1.0 dBTP EBU R128 / YouTube, -1.5 dBTP Podcast / Spotify / Apple, -2.0 dBTP ATSC A/85)
 * - Calculates gated Integrated LUFS, Loudness Range (LRA, 10th-to-95th percentile spread),
 *   max momentary/short-term LUFS, max true-peak dBTP, and target compliance status
 * - Generates deterministic, finite-clamped SVG sparkline paths and hotspot markers without
 *   any external charting library
 *
 * CodeQL-clean: zero dynamic bracket indexing on plain objects, zero regexes,
 * strict Number.isFinite validation/clamping, and deeply frozen outputs.
 */

export type LoudnessTargetId = 'youtube' | 'ebu-r128' | 'podcast' | 'atsc-a85';

export type LoudnessHistoryComplianceStatus = 'PASS' | 'OVER_TARGET' | 'TRUE_PEAK_CLIP';

export interface LoudnessHistoryTarget {
  readonly id: LoudnessTargetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly targetLufs: number;
  readonly truePeakCeilingDbtp: number;
  readonly toleranceLu: number;
  readonly description: string;
}

export interface LoudnessTrackInput {
  readonly id: string;
  readonly type?: string;
  readonly muted?: boolean;
  readonly solo?: boolean;
  readonly volume?: number;
  readonly dspGainDb?: number;
}

export interface LoudnessClipInput {
  readonly id?: string;
  readonly trackId: string;
  readonly startOnTimeline: number;
  readonly duration: number;
  readonly volume?: number;
  readonly muted?: boolean;
  readonly disabled?: boolean;
  readonly fadeIn?: number;
  readonly fadeOut?: number;
  /** Optional nominal program loudness of the source clip at unity gain (default -18 LUFS). */
  readonly baseLufs?: number;
  /** Optional crest factor in dB from nominal LUFS to true peak (default 12.5 dB). */
  readonly crestFactorDb?: number;
}

export interface LoudnessHistoryOptions {
  readonly targetId?: LoudnessTargetId | string;
  readonly intervalSec?: number;
  /** Optional override for target integrated LUFS. */
  readonly targetLufs?: number;
  /** Optional override for true-peak ceiling in dBTP (e.g. -1.0, -1.5, -2.0). */
  readonly truePeakCeilingDbtp?: number;
  /** Optional override for compliance tolerance in LU. */
  readonly toleranceLu?: number;
  /** Optional nominal clip program level at unity gain (default -18 LUFS). */
  readonly defaultBaseLufs?: number;
  /** Optional nominal crest factor from LUFS to true peak (default 12.5 dB). */
  readonly defaultCrestFactorDb?: number;
  /** Optional max timeline duration analyzed in seconds (default 600s, cap 3600s). */
  readonly maxDurationSec?: number;
}

export interface LoudnessHistorySample {
  readonly timeSec: number;
  readonly momentaryLufs: number;
  readonly shortTermLufs: number;
  readonly truePeakDbtp: number;
  readonly isHotspot: boolean;
}

export interface TruePeakHotspot {
  readonly id: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly peakTimeSec: number;
  readonly startTimecode: string;
  readonly endTimecode: string;
  readonly maxTruePeakDbtp: number;
  readonly overshootDb: number;
}

export interface LoudnessHistoryAnalysis {
  readonly target: LoudnessHistoryTarget;
  readonly durationSec: number;
  readonly intervalSec: number;
  readonly samples: readonly LoudnessHistorySample[];
  readonly hotspots: readonly TruePeakHotspot[];
  readonly integratedLufs: number;
  readonly lraLu: number;
  readonly maxMomentaryLufs: number;
  readonly maxShortTermLufs: number;
  readonly maxTruePeakDbtp: number;
  readonly complianceStatus: LoudnessHistoryComplianceStatus;
  readonly summary: string;
}

export interface SparklinePoint {
  readonly x: number;
  readonly y: number;
  readonly timeSec: number;
  readonly shortTermLufs: number;
  readonly truePeakDbtp: number;
  readonly isHotspot: boolean;
}

export interface LoudnessSparklineOptions {
  readonly width?: number;
  readonly height?: number;
  readonly padding?: number;
  readonly targetLufs?: number;
  readonly minLufs?: number;
  readonly maxLufs?: number;
}

export interface LoudnessSparklineSvg {
  readonly width: number;
  readonly height: number;
  readonly shortTermPath: string;
  readonly momentaryPath: string;
  readonly areaPath: string;
  readonly targetLineY: number;
  readonly points: readonly SparklinePoint[];
  readonly hotspotMarkers: readonly SparklinePoint[];
}

export const FLOOR_LUFS = -70;
export const CEILING_LUFS = 0;
export const FLOOR_DBTP = -70;
export const CEILING_DBTP = 12;
export const MOMENTARY_WINDOW_SEC = 0.4;
export const SHORT_TERM_WINDOW_SEC = 3.0;
export const DEFAULT_SAMPLE_INTERVAL_SEC = 0.5;
export const DEFAULT_BASE_LUFS = -18;
export const DEFAULT_CREST_FACTOR_DB = 12.5;

const MIN_INTERVAL_SEC = 0.1;
const MAX_INTERVAL_SEC = 5.0;
const INTERNAL_STEP_SEC = 0.1;
const MAX_INTERNAL_STEPS = 6000;
const MAX_OUTPUT_SAMPLES = 2000;
const MAX_ANALYSIS_DURATION_SEC = 3600;
const DEFAULT_MAX_ANALYSIS_DURATION_SEC = 600;
const ABSOLUTE_GATE_LUFS = -70;
const INTEGRATED_RELATIVE_GATE_LU = -10;
const LRA_RELATIVE_GATE_LU = -20;

const YOUTUBE_TARGET: LoudnessHistoryTarget = Object.freeze({
  id: 'youtube',
  label: 'YouTube (-14 LUFS)',
  shortLabel: 'YouTube -14',
  targetLufs: -14.0,
  truePeakCeilingDbtp: -1.0,
  toleranceLu: 1.0,
  description: 'YouTube and web streaming loudness target (-14.0 LUFS, -1.0 dBTP ceiling).',
});

const EBU_R128_TARGET: LoudnessHistoryTarget = Object.freeze({
  id: 'ebu-r128',
  label: 'EBU R128 (-23 LUFS)',
  shortLabel: 'EBU R128 -23',
  targetLufs: -23.0,
  truePeakCeilingDbtp: -1.0,
  toleranceLu: 0.5,
  description: 'European broadcast loudness standard (-23.0 LUFS, -1.0 dBTP ceiling).',
});

const PODCAST_TARGET: LoudnessHistoryTarget = Object.freeze({
  id: 'podcast',
  label: 'Podcast (-16 LUFS)',
  shortLabel: 'Podcast -16',
  targetLufs: -16.0,
  truePeakCeilingDbtp: -1.5,
  toleranceLu: 1.0,
  description: 'Apple Podcasts / Spotify stereo delivery target (-16.0 LUFS, -1.5 dBTP ceiling).',
});

const ATSC_A85_TARGET: LoudnessHistoryTarget = Object.freeze({
  id: 'atsc-a85',
  label: 'ATSC A/85 (-24 LUFS)',
  shortLabel: 'ATSC A/85 -24',
  targetLufs: -24.0,
  truePeakCeilingDbtp: -2.0,
  toleranceLu: 1.0,
  description: 'US broadcast CALM Act standard (-24.0 LUFS, -2.0 dBTP ceiling).',
});

export const LOUDNESS_HISTORY_TARGETS: readonly LoudnessHistoryTarget[] = Object.freeze([
  YOUTUBE_TARGET,
  EBU_R128_TARGET,
  PODCAST_TARGET,
  ATSC_A85_TARGET,
]);

export const LOUDNESS_HISTORY_TARGET_MAP: ReadonlyMap<LoudnessTargetId, LoudnessHistoryTarget> =
  new Map(LOUDNESS_HISTORY_TARGETS.map((target) => [target.id, target]));

export function getLoudnessHistoryTarget(id: string | null | undefined): LoudnessHistoryTarget {
  if (typeof id !== 'string') return YOUTUBE_TARGET;
  return LOUDNESS_HISTORY_TARGET_MAP.get(id as LoudnessTargetId) ?? YOUTUBE_TARGET;
}

function clampFinite(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function lufsToPower(lufs: number): number {
  if (!Number.isFinite(lufs) || lufs <= FLOOR_LUFS) return 0;
  return Math.pow(10, lufs / 10);
}

function powerToLufs(power: number): number {
  if (!Number.isFinite(power) || power <= 1e-7) return FLOOR_LUFS;
  return clampFinite(10 * Math.log10(power), FLOOR_LUFS, CEILING_LUFS, FLOOR_LUFS);
}

/**
 * Formats seconds as a deterministic `MM:SS.cc` timecode string.
 */
export function formatLoudnessTimecode(seconds: number): string {
  const safe = clampFinite(seconds, 0, 359999.99, 0);
  const totalCentis = Math.round(safe * 100);
  const mins = Math.floor(totalCentis / 6000);
  const remCentis = totalCentis % 6000;
  const secs = Math.floor(remCentis / 100);
  const centis = remCentis % 100;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return `${mm}:${ss}.${cc}`;
}

function computePercentile(sortedAsc: readonly number[], percentile: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const p = clampFinite(percentile, 0, 100, 50) / 100;
  const idx = p * (sortedAsc.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  const lowVal = sortedAsc.at(lower) ?? sortedAsc[0];
  const highVal = sortedAsc.at(upper) ?? sortedAsc[sortedAsc.length - 1];
  if (lower === upper) return lowVal;
  return lowVal + (highVal - lowVal) * (idx - lower);
}

/**
 * Computes EBU R128-style gated integrated LUFS from block loudness values.
 */
function computeGatedIntegratedLufs(blockLufs: readonly number[]): number {
  const aboveAbs: number[] = [];
  for (const val of blockLufs) {
    if (Number.isFinite(val) && val > ABSOLUTE_GATE_LUFS) {
      aboveAbs.push(val);
    }
  }
  if (aboveAbs.length === 0) return FLOOR_LUFS;

  let absPowerSum = 0;
  for (const val of aboveAbs) {
    absPowerSum += lufsToPower(val);
  }
  const ungatedLufs = powerToLufs(absPowerSum / aboveAbs.length);
  const relativeThreshold = ungatedLufs + INTEGRATED_RELATIVE_GATE_LU;

  let relPowerSum = 0;
  let relCount = 0;
  for (const val of aboveAbs) {
    if (val >= relativeThreshold) {
      relPowerSum += lufsToPower(val);
      relCount += 1;
    }
  }
  if (relCount === 0) return roundTo(ungatedLufs, 1);
  return roundTo(powerToLufs(relPowerSum / relCount), 1);
}

/**
 * Computes Loudness Range (LRA) in LU as the 10th-to-95th percentile spread
 * over gated short-term LUFS blocks.
 */
function computeLoudnessRangeLu(shortTermBlocks: readonly number[]): number {
  const aboveAbs: number[] = [];
  for (const val of shortTermBlocks) {
    if (Number.isFinite(val) && val > ABSOLUTE_GATE_LUFS) {
      aboveAbs.push(val);
    }
  }
  if (aboveAbs.length < 2) return 0;

  let absPowerSum = 0;
  for (const val of aboveAbs) {
    absPowerSum += lufsToPower(val);
  }
  const meanLufs = powerToLufs(absPowerSum / aboveAbs.length);
  const relativeThreshold = meanLufs + LRA_RELATIVE_GATE_LU;

  const gated: number[] = [];
  for (const val of aboveAbs) {
    if (val >= relativeThreshold) {
      gated.push(val);
    }
  }
  if (gated.length < 2) return 0;

  gated.sort((a, b) => a - b);
  const p10 = computePercentile(gated, 10);
  const p95 = computePercentile(gated, 95);
  return roundTo(Math.max(0, p95 - p10), 1);
}

/**
 * Detects and ranks contiguous true-peak hotspot windows exceeding `ceilingDbtp`.
 * Ranked by `overshootDb` descending (worst clipping hotspot first).
 */
export function detectTruePeakHotspots(
  samples: readonly LoudnessHistorySample[],
  ceilingDbtp: number,
  intervalSec: number = DEFAULT_SAMPLE_INTERVAL_SEC,
): readonly TruePeakHotspot[] {
  if (!Array.isArray(samples) || samples.length === 0) {
    return Object.freeze([]);
  }
  const safeCeiling = clampFinite(ceilingDbtp, FLOOR_DBTP, CEILING_DBTP, -1.0);
  const safeInterval = clampFinite(intervalSec, MIN_INTERVAL_SEC, MAX_INTERVAL_SEC, DEFAULT_SAMPLE_INTERVAL_SEC);

  const rawHotspots: Array<{
    startSec: number;
    endSec: number;
    peakTimeSec: number;
    maxTruePeakDbtp: number;
    overshootDb: number;
  }> = [];

  let activeStart = -1;
  let activeEnd = -1;
  let activePeakTime = -1;
  let activeMaxPeak = FLOOR_DBTP;

  for (const sample of samples) {
    if (!Number.isFinite(sample.timeSec) || !Number.isFinite(sample.truePeakDbtp)) {
      continue;
    }
    const exceeds = sample.truePeakDbtp > safeCeiling + 1e-6;
    if (exceeds) {
      if (activeStart < 0) {
        activeStart = sample.timeSec;
        activeEnd = sample.timeSec + safeInterval;
        activePeakTime = sample.timeSec;
        activeMaxPeak = sample.truePeakDbtp;
      } else {
        activeEnd = sample.timeSec + safeInterval;
        if (sample.truePeakDbtp > activeMaxPeak) {
          activeMaxPeak = sample.truePeakDbtp;
          activePeakTime = sample.timeSec;
        }
      }
    } else if (activeStart >= 0) {
      rawHotspots.push({
        startSec: roundTo(activeStart, 2),
        endSec: roundTo(activeEnd, 2),
        peakTimeSec: roundTo(activePeakTime, 2),
        maxTruePeakDbtp: roundTo(activeMaxPeak, 1),
        overshootDb: roundTo(Math.max(0.1, activeMaxPeak - safeCeiling), 1),
      });
      activeStart = -1;
    }
  }

  if (activeStart >= 0) {
    rawHotspots.push({
      startSec: roundTo(activeStart, 2),
      endSec: roundTo(activeEnd, 2),
      peakTimeSec: roundTo(activePeakTime, 2),
      maxTruePeakDbtp: roundTo(activeMaxPeak, 1),
      overshootDb: roundTo(Math.max(0.1, activeMaxPeak - safeCeiling), 1),
    });
  }

  rawHotspots.sort((a, b) => {
    if (b.overshootDb !== a.overshootDb) return b.overshootDb - a.overshootDb;
    return a.startSec - b.startSec;
  });

  return Object.freeze(
    rawHotspots.map((item, idx) =>
      Object.freeze({
        id: `hotspot-${idx + 1}`,
        startSec: item.startSec,
        endSec: item.endSec,
        peakTimeSec: item.peakTimeSec,
        startTimecode: formatLoudnessTimecode(item.startSec),
        endTimecode: formatLoudnessTimecode(item.endSec),
        maxTruePeakDbtp: item.maxTruePeakDbtp,
        overshootDb: item.overshootDb,
      }),
    ),
  );
}

/**
 * Analyzes multi-track timeline loudness history (Momentary 400ms, Short-Term 3s, True-Peak dBTP),
 * detects and ranks true-peak hotspots, and computes LRA, Integrated LUFS, and compliance status.
 */
export function analyzeMultiTrackLoudnessHistory(
  tracks: readonly LoudnessTrackInput[],
  clips: readonly LoudnessClipInput[],
  options: LoudnessHistoryOptions = {},
): LoudnessHistoryAnalysis {
  const baseTarget = getLoudnessHistoryTarget(options.targetId);
  const resolvedTarget: LoudnessHistoryTarget = Object.freeze({
    ...baseTarget,
    targetLufs: roundTo(
      clampFinite(options.targetLufs, FLOOR_LUFS, CEILING_LUFS, baseTarget.targetLufs),
      1,
    ),
    truePeakCeilingDbtp: roundTo(
      clampFinite(
        options.truePeakCeilingDbtp,
        FLOOR_DBTP,
        CEILING_DBTP,
        baseTarget.truePeakCeilingDbtp,
      ),
      1,
    ),
    toleranceLu: roundTo(clampFinite(options.toleranceLu, 0.1, 6, baseTarget.toleranceLu), 1),
  });

  const intervalSec = roundTo(
    clampFinite(options.intervalSec, MIN_INTERVAL_SEC, MAX_INTERVAL_SEC, DEFAULT_SAMPLE_INTERVAL_SEC),
    2,
  );
  const defaultBaseLufs = clampFinite(
    options.defaultBaseLufs,
    FLOOR_LUFS,
    CEILING_LUFS,
    DEFAULT_BASE_LUFS,
  );
  const defaultCrestFactorDb = clampFinite(
    options.defaultCrestFactorDb,
    0,
    30,
    DEFAULT_CREST_FACTOR_DB,
  );
  const maxDurationSec = clampFinite(
    options.maxDurationSec,
    1,
    MAX_ANALYSIS_DURATION_SEC,
    DEFAULT_MAX_ANALYSIS_DURATION_SEC,
  );

  const safeTracks = Array.isArray(tracks) ? tracks : [];
  const safeClips = Array.isArray(clips) ? clips : [];

  const trackMap = new Map<string, LoudnessTrackInput>();
  let anySolo = false;
  for (const track of safeTracks) {
    if (!track || typeof track.id !== 'string' || track.id.length === 0) continue;
    trackMap.set(track.id, track);
    if (track.solo && !track.muted) {
      anySolo = true;
    }
  }

  interface NormalizedActiveClip {
    readonly startSec: number;
    readonly endSec: number;
    readonly durationSec: number;
    readonly fadeInSec: number;
    readonly fadeOutSec: number;
    readonly baseLufs: number;
    readonly crestFactorDb: number;
    readonly gainLinear: number;
    readonly dspGainDb: number;
  }

  const activeClips: NormalizedActiveClip[] = [];
  let rawMaxEndSec = 0;

  for (const clip of safeClips) {
    if (!clip || clip.disabled || clip.muted) continue;
    const startSec = clampFinite(clip.startOnTimeline, 0, maxDurationSec, -1);
    const durationSec = clampFinite(clip.duration, 0, maxDurationSec, 0);
    if (startSec < 0 || durationSec <= 0) continue;

    const track = trackMap.get(clip.trackId);
    if (track) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;
      if (track.type && track.type !== 'audio' && track.type !== 'video') continue;
    }

    const clipVol = clampFinite(clip.volume, 0, 4, 1);
    const trackVol = clampFinite(track?.volume, 0, 4, 1);
    const gainLinear = clipVol * trackVol;
    if (gainLinear <= 0) continue;

    const endSec = Math.min(maxDurationSec, startSec + durationSec);
    if (endSec <= startSec) continue;

    if (endSec > rawMaxEndSec) {
      rawMaxEndSec = endSec;
    }

    activeClips.push({
      startSec,
      endSec,
      durationSec,
      fadeInSec: clampFinite(clip.fadeIn, 0, durationSec, 0),
      fadeOutSec: clampFinite(clip.fadeOut, 0, durationSec, 0),
      baseLufs: clampFinite(clip.baseLufs, FLOOR_LUFS, CEILING_LUFS, defaultBaseLufs),
      crestFactorDb: clampFinite(clip.crestFactorDb, 0, 30, defaultCrestFactorDb),
      gainLinear,
      dspGainDb: clampFinite(track?.dspGainDb, -24, 24, 0),
    });
  }

  if (activeClips.length === 0 || rawMaxEndSec <= 0) {
    return Object.freeze({
      target: resolvedTarget,
      durationSec: 0,
      intervalSec,
      samples: Object.freeze([]),
      hotspots: Object.freeze([]),
      integratedLufs: FLOOR_LUFS,
      lraLu: 0,
      maxMomentaryLufs: FLOOR_LUFS,
      maxShortTermLufs: FLOOR_LUFS,
      maxTruePeakDbtp: FLOOR_DBTP,
      complianceStatus: 'PASS' as const,
      summary: `${resolvedTarget.shortLabel}: No active audio · PASS · 0 hotspots`,
    });
  }

  const durationSec = roundTo(Math.min(maxDurationSec, rawMaxEndSec), 2);
  const internalStep = Math.max(INTERNAL_STEP_SEC, durationSec / MAX_INTERNAL_STEPS);
  const internalCount = Math.max(1, Math.min(MAX_INTERNAL_STEPS, Math.ceil(durationSec / internalStep)));

  const framePowers = new Float64Array(internalCount);
  const framePeaks = new Float64Array(internalCount);
  framePeaks.fill(FLOOR_DBTP);

  for (let i = 0; i < internalCount; i += 1) {
    const t = i * internalStep + internalStep * 0.5;
    let totalPower = 0;
    let summedPeakLinear = 0;

    for (const clip of activeClips) {
      if (t < clip.startSec || t > clip.endSec) continue;

      const relT = t - clip.startSec;
      let env = 1;
      if (clip.fadeInSec > 0 && relT < clip.fadeInSec) {
        env *= Math.max(0.01, relT / clip.fadeInSec);
      }
      if (clip.fadeOutSec > 0 && clip.endSec - t < clip.fadeOutSec) {
        env *= Math.max(0.01, (clip.endSec - t) / clip.fadeOutSec);
      }

      const effectiveLinear = clip.gainLinear * env;
      if (effectiveLinear <= 0) continue;

      const gainDb = 20 * Math.log10(effectiveLinear) + clip.dspGainDb;
      const clipLufs = clampFinite(clip.baseLufs + gainDb, FLOOR_LUFS, CEILING_LUFS, FLOOR_LUFS);
      const clipPeakDbtp = clampFinite(
        clipLufs + clip.crestFactorDb,
        FLOOR_DBTP,
        CEILING_DBTP,
        FLOOR_DBTP,
      );

      totalPower += lufsToPower(clipLufs);
      summedPeakLinear += Math.pow(10, clipPeakDbtp / 20);
    }

    framePowers[i] = totalPower;
    if (summedPeakLinear > 1e-6) {
      framePeaks[i] = clampFinite(
        20 * Math.log10(summedPeakLinear),
        FLOOR_DBTP,
        CEILING_DBTP,
        FLOOR_DBTP,
      );
    }
  }

  // Prefix sums for O(1) sliding window integration
  const powerPrefix = new Float64Array(internalCount + 1);
  for (let i = 0; i < internalCount; i += 1) {
    powerPrefix[i + 1] = powerPrefix[i] + framePowers[i];
  }

  const effectiveInterval = Math.max(intervalSec, durationSec / MAX_OUTPUT_SAMPLES);
  const sampleCount = Math.max(
    1,
    Math.min(MAX_OUTPUT_SAMPLES, Math.floor(durationSec / effectiveInterval) + 1),
  );

  const momentaryWindowSteps = Math.max(1, Math.round(MOMENTARY_WINDOW_SEC / internalStep));
  const shortTermWindowSteps = Math.max(1, Math.round(SHORT_TERM_WINDOW_SEC / internalStep));

  const samples: LoudnessHistorySample[] = [];
  const momentaryValues: number[] = [];
  const shortTermValues: number[] = [];

  let maxMomentaryLufs = FLOOR_LUFS;
  let maxShortTermLufs = FLOOR_LUFS;
  let maxTruePeakDbtp = FLOOR_DBTP;

  for (let s = 0; s < sampleCount; s += 1) {
    const timeSec = roundTo(Math.min(durationSec, s * effectiveInterval), 2);
    const centerIdx = Math.min(internalCount - 1, Math.max(0, Math.floor(timeSec / internalStep)));

    const mStart = Math.max(0, centerIdx - momentaryWindowSteps + 1);
    const mEnd = centerIdx + 1;
    const mMeanPower = (powerPrefix[mEnd] - powerPrefix[mStart]) / Math.max(1, mEnd - mStart);
    const momentaryLufs = roundTo(powerToLufs(mMeanPower), 1);

    const stStart = Math.max(0, centerIdx - shortTermWindowSteps + 1);
    const stEnd = centerIdx + 1;
    const stMeanPower = (powerPrefix[stEnd] - powerPrefix[stStart]) / Math.max(1, stEnd - stStart);
    const shortTermLufs = roundTo(powerToLufs(stMeanPower), 1);

    let peakDbtp = FLOOR_DBTP;
    for (let k = mStart; k < mEnd; k += 1) {
      if (framePeaks[k] > peakDbtp) {
        peakDbtp = framePeaks[k];
      }
    }
    const truePeakDbtp = roundTo(peakDbtp, 1);
    const isHotspot = truePeakDbtp > resolvedTarget.truePeakCeilingDbtp + 1e-6;

    if (momentaryLufs > maxMomentaryLufs) maxMomentaryLufs = momentaryLufs;
    if (shortTermLufs > maxShortTermLufs) maxShortTermLufs = shortTermLufs;
    if (truePeakDbtp > maxTruePeakDbtp) maxTruePeakDbtp = truePeakDbtp;

    momentaryValues.push(momentaryLufs);
    shortTermValues.push(shortTermLufs);

    samples.push(
      Object.freeze({
        timeSec,
        momentaryLufs,
        shortTermLufs,
        truePeakDbtp,
        isHotspot,
      }),
    );
  }

  const frozenSamples = Object.freeze(samples);
  const hotspots = detectTruePeakHotspots(
    frozenSamples,
    resolvedTarget.truePeakCeilingDbtp,
    effectiveInterval,
  );
  const integratedLufs = computeGatedIntegratedLufs(momentaryValues);
  const lraLu = computeLoudnessRangeLu(shortTermValues);

  let complianceStatus: LoudnessHistoryComplianceStatus;
  if (hotspots.length > 0 || maxTruePeakDbtp > resolvedTarget.truePeakCeilingDbtp + 1e-6) {
    complianceStatus = 'TRUE_PEAK_CLIP';
  } else if (integratedLufs > resolvedTarget.targetLufs + resolvedTarget.toleranceLu) {
    complianceStatus = 'OVER_TARGET';
  } else {
    complianceStatus = 'PASS';
  }

  const hotspotNoun = hotspots.length === 1 ? 'hotspot' : 'hotspots';
  const summary = `I: ${integratedLufs.toFixed(1)} LUFS · LRA: ${lraLu.toFixed(1)} LU · TP: ${maxTruePeakDbtp.toFixed(1)} dBTP · ${complianceStatus} · ${hotspots.length} ${hotspotNoun}`;

  return Object.freeze({
    target: resolvedTarget,
    durationSec,
    intervalSec: roundTo(effectiveInterval, 2),
    samples: frozenSamples,
    hotspots,
    integratedLufs,
    lraLu,
    maxMomentaryLufs: roundTo(maxMomentaryLufs, 1),
    maxShortTermLufs: roundTo(maxShortTermLufs, 1),
    maxTruePeakDbtp: roundTo(maxTruePeakDbtp, 1),
    complianceStatus,
    summary,
  });
}

/**
 * Generates deterministic, finite-clamped SVG polyline/area path coordinates and
 * target threshold Y-position for rendering the loudness history sparkline without
 * any charting dependency.
 */
export function buildLoudnessSparklineSvg(
  samples: readonly LoudnessHistorySample[],
  options: LoudnessSparklineOptions = {},
): LoudnessSparklineSvg {
  const width = roundTo(clampFinite(options.width, 40, 2000, 320), 2);
  const height = roundTo(clampFinite(options.height, 24, 600, 68), 2);
  const maxPadding = Math.min(width, height) * 0.25;
  const padding = roundTo(clampFinite(options.padding, 0, maxPadding, 4), 2);

  const minLufs = clampFinite(options.minLufs, FLOOR_LUFS, -6, -60);
  const maxLufs = clampFinite(options.maxLufs, minLufs + 6, CEILING_LUFS, 0);
  const targetLufs = clampFinite(options.targetLufs, minLufs, maxLufs, -14);

  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);
  const spanLufs = Math.max(1, maxLufs - minLufs);

  const lufsToY = (lufs: number): number => {
    const safe = clampFinite(lufs, minLufs, maxLufs, minLufs);
    const ratio = (safe - minLufs) / spanLufs;
    const y = padding + (1 - ratio) * innerH;
    return roundTo(clampFinite(y, padding, height - padding, height - padding), 2);
  };

  const targetLineY = lufsToY(targetLufs);

  if (!Array.isArray(samples) || samples.length === 0) {
    return Object.freeze({
      width,
      height,
      shortTermPath: '',
      momentaryPath: '',
      areaPath: '',
      targetLineY,
      points: Object.freeze([]),
      hotspotMarkers: Object.freeze([]),
    });
  }

  const points: SparklinePoint[] = [];
  const hotspotMarkers: SparklinePoint[] = [];
  const shortTermCommands: string[] = [];
  const momentaryCommands: string[] = [];
  const baselineY = roundTo(height - padding, 2);

  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    const xRatio = samples.length === 1 ? 0.5 : i / (samples.length - 1);
    const x = roundTo(clampFinite(padding + xRatio * innerW, padding, width - padding, padding), 2);
    const stY = lufsToY(sample.shortTermLufs);
    const mY = lufsToY(sample.momentaryLufs);

    const cmd = i === 0 ? 'M' : 'L';
    shortTermCommands.push(`${cmd}${x} ${stY}`);
    momentaryCommands.push(`${cmd}${x} ${mY}`);

    const pt = Object.freeze({
      x,
      y: stY,
      timeSec: roundTo(clampFinite(sample.timeSec, 0, 359999, 0), 2),
      shortTermLufs: roundTo(clampFinite(sample.shortTermLufs, FLOOR_LUFS, CEILING_LUFS, FLOOR_LUFS), 1),
      truePeakDbtp: roundTo(clampFinite(sample.truePeakDbtp, FLOOR_DBTP, CEILING_DBTP, FLOOR_DBTP), 1),
      isHotspot: Boolean(sample.isHotspot),
    });
    points.push(pt);
    if (pt.isHotspot) {
      hotspotMarkers.push(pt);
    }
  }

  const shortTermPath = shortTermCommands.join(' ');
  const momentaryPath = momentaryCommands.join(' ');
  const firstX = points[0].x;
  const lastX = points[points.length - 1].x;
  const areaPath =
    points.length > 0
      ? `${shortTermPath} L${lastX} ${baselineY} L${firstX} ${baselineY} Z`
      : '';

  return Object.freeze({
    width,
    height,
    shortTermPath,
    momentaryPath,
    areaPath,
    targetLineY,
    points: Object.freeze(points),
    hotspotMarkers: Object.freeze(hotspotMarkers),
  });
}

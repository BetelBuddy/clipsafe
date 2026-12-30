/**
 * Pure, zero-dependency Broadcast Loudness Compliance & Auto-Normalization Engine.
 *
 * Evaluates integrated loudness (LUFS) and true-peak (dBTP) measurements against
 * standard streaming and broadcast delivery specifications (YouTube, Podcast/Apple,
 * EBU R128, ATSC A/85) and calculates safe, peak-protected gain adjustments.
 */

export type LoudnessStandardId = 'youtube' | 'podcast' | 'ebu-r128' | 'atsc-a85';

export type LoudnessComplianceStatus = 'pass' | 'too-loud' | 'too-quiet' | 'peak-exceeded';

export interface LoudnessStandardSpec {
  readonly id: LoudnessStandardId;
  readonly name: string;
  readonly shortLabel: string;
  readonly targetLufs: number;
  readonly maxTruePeakDbtp: number;
  readonly toleranceLu: number;
  readonly description: string;
}

export interface LoudnessComplianceResult {
  readonly standard: LoudnessStandardSpec;
  readonly compliant: boolean;
  readonly status: LoudnessComplianceStatus;
  readonly gainAdjustmentDb: number;
  readonly peakHeadroomDb: number;
  readonly summary: string;
}

const MIN_GAIN_ADJUSTMENT_DB = -24;
const MAX_GAIN_ADJUSTMENT_DB = 24;
const MIN_LUFS = -70;
const MAX_LUFS = 0;
const MIN_PEAK_DBFS = -70;
const MAX_PEAK_DBFS = 12;

const YOUTUBE_STANDARD: LoudnessStandardSpec = Object.freeze({
  id: 'youtube',
  name: 'YouTube / Streaming',
  shortLabel: 'YouTube -14',
  targetLufs: -14.0,
  maxTruePeakDbtp: -1.0,
  toleranceLu: 1.0,
  description: 'YouTube, Spotify, and web streaming target (-14.0 LUFS, max -1.0 dBTP, ±1.0 LU).',
});

const PODCAST_STANDARD: LoudnessStandardSpec = Object.freeze({
  id: 'podcast',
  name: 'Podcast / Apple',
  shortLabel: 'Podcast -16',
  targetLufs: -16.0,
  maxTruePeakDbtp: -1.0,
  toleranceLu: 1.0,
  description: 'Apple Podcasts & stereo podcast delivery target (-16.0 LUFS, max -1.0 dBTP, ±1.0 LU).',
});

const EBU_R128_STANDARD: LoudnessStandardSpec = Object.freeze({
  id: 'ebu-r128',
  name: 'Broadcast EBU R128',
  shortLabel: 'EBU R128 -23',
  targetLufs: -23.0,
  maxTruePeakDbtp: -1.0,
  toleranceLu: 0.5,
  description: 'European broadcast loudness standard (-23.0 LUFS, max -1.0 dBTP, ±0.5 LU).',
});

const ATSC_A85_STANDARD: LoudnessStandardSpec = Object.freeze({
  id: 'atsc-a85',
  name: 'US Broadcast ATSC A/85',
  shortLabel: 'ATSC A/85 -24',
  targetLufs: -24.0,
  maxTruePeakDbtp: -2.0,
  toleranceLu: 1.0,
  description: 'North American broadcast CALM Act standard (-24.0 LUFS, max -2.0 dBTP, ±1.0 LU).',
});

/** 4 broadcast & streaming loudness compliance targets (frozen readonly array). */
export const LOUDNESS_STANDARDS: readonly LoudnessStandardSpec[] = Object.freeze([
  YOUTUBE_STANDARD,
  PODCAST_STANDARD,
  EBU_R128_STANDARD,
  ATSC_A85_STANDARD,
]);

/** CodeQL-clean ReadonlyMap lookup (zero dynamic object bracket indexing). */
export const LOUDNESS_STANDARD_MAP: ReadonlyMap<LoudnessStandardId, LoudnessStandardSpec> =
  new Map(LOUDNESS_STANDARDS.map((spec) => [spec.id, spec]));

/**
 * Resolves a loudness compliance standard by ID, falling back safely to
 * `youtube` when the ID is unknown.
 */
export function getLoudnessStandard(id: string): LoudnessStandardSpec {
  return LOUDNESS_STANDARD_MAP.get(id as LoudnessStandardId) ?? YOUTUBE_STANDARD;
}

function roundTo1Decimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function formatSignedDb(value: number): string {
  const rounded = roundTo1Decimal(value);
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

function statusBadgeLabel(status: LoudnessComplianceStatus): string {
  switch (status) {
    case 'pass':
      return 'PASS';
    case 'peak-exceeded':
      return 'PEAK EXCEEDED';
    case 'too-loud':
      return 'TOO LOUD';
    case 'too-quiet':
      return 'TOO QUIET';
  }
}

/**
 * Evaluates measured integrated loudness (LUFS) and true peak (dBFS/dBTP)
 * against a target broadcast/streaming standard.
 *
 * `gainAdjustmentDb` is finite, clamped to `[-24, +24]`, rounded to 1 decimal,
 * and respects both the integrated LUFS target and true-peak ceiling so a
 * boost never pushes true peak above `maxTruePeakDbtp`.
 */
export function evaluateLoudnessCompliance(
  measuredLufs: number,
  truePeakDbfs: number,
  standardId: string,
): LoudnessComplianceResult {
  const standard = getLoudnessStandard(standardId);
  const safeLufs = clampFinite(measuredLufs, MIN_LUFS, MAX_LUFS, standard.targetLufs);
  const safePeak = clampFinite(
    truePeakDbfs,
    MIN_PEAK_DBFS,
    MAX_PEAK_DBFS,
    standard.maxTruePeakDbtp,
  );

  const peakHeadroomDb = roundTo1Decimal(standard.maxTruePeakDbtp - safePeak);
  const lufsDelta = standard.targetLufs - safeLufs;

  let status: LoudnessComplianceStatus;
  if (safePeak > standard.maxTruePeakDbtp) {
    status = 'peak-exceeded';
  } else if (safeLufs > standard.targetLufs + standard.toleranceLu) {
    status = 'too-loud';
  } else if (safeLufs < standard.targetLufs - standard.toleranceLu) {
    status = 'too-quiet';
  } else {
    status = 'pass';
  }

  const compliant = status === 'pass';

  // Respect both target LUFS and true-peak ceiling:
  // never boost beyond available peak headroom, and attenuate when peak exceeds ceiling.
  const rawGainDb = compliant ? 0 : Math.min(lufsDelta, standard.maxTruePeakDbtp - safePeak);
  const gainAdjustmentDb = roundTo1Decimal(
    Math.max(MIN_GAIN_ADJUSTMENT_DB, Math.min(MAX_GAIN_ADJUSTMENT_DB, rawGainDb)),
  );

  const actionNote = compliant
    ? `Headroom ${formatSignedDb(peakHeadroomDb)}`
    : `Apply ${formatSignedDb(gainAdjustmentDb)}`;

  const summary = `${standard.name} (${standard.targetLufs.toFixed(1)} LUFS): ${statusBadgeLabel(status)} · ${actionNote}`;

  return Object.freeze({
    standard,
    compliant,
    status,
    gainAdjustmentDb,
    peakHeadroomDb,
    summary,
  });
}

/**
 * Converts a decibel gain offset into a safe linear amplitude multiplier.
 */
export function dbToLinearGain(gainDb: number): number {
  if (typeof gainDb !== 'number' || !Number.isFinite(gainDb)) return 1;
  const clampedDb = Math.max(MIN_GAIN_ADJUSTMENT_DB, Math.min(MAX_GAIN_ADJUSTMENT_DB, gainDb));
  return Math.pow(10, clampedDb / 20);
}

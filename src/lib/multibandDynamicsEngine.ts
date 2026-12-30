/**
 * Pure, zero-dependency Audio Multiband 3-Band Dynamics Compressor & Brickwall True-Peak Limiter Engine.
 *
 * Designed for Pro-NLE browser audio mastering & post-production:
 * - Exact complementary 1-pole 3-band crossover splitter (Low / Mid / High, sum === input)
 * - Per-band RMS-envelope downward compressor with threshold, ratio, and makeup gain
 * - Brickwall true-peak ceiling limiter ([-6, -0.1] dBTP)
 * - Exact identity copy when bypass === true
 * - 4 deeply frozen studio presets backed by a ReadonlyMap with prototype-pollution-free lookup
 *
 * CodeQL-clean: zero dynamic bracket indexing on plain objects, zero regexes,
 * strict Number.isFinite validation/clamping, and deeply frozen outputs.
 */

export type MultibandPresetId =
  | 'broadcast-master'
  | 'podcast-voice-leveler'
  | 'cinema-wide-glue'
  | 'bypass-clean';

export interface MultibandBandConfig {
  /** Compression threshold in dBFS, clamped to [-48, 0]. */
  readonly thresholdDb: number;
  /** Compression ratio (N:1), clamped to [1, 20]. */
  readonly ratio: number;
  /** Post-compression makeup gain in dB, clamped to [-12, 18]. */
  readonly makeupGainDb: number;
}

export interface MultibandDynamicsConfig {
  /** Low/Mid crossover frequency in Hz, clamped to [80, 600] (default 200). */
  readonly lowMidCrossoverHz: number;
  /** Mid/High crossover frequency in Hz, clamped to [1200, 8000] (default 2500, >= lowMidCrossoverHz + 200). */
  readonly midHighCrossoverHz: number;
  readonly lowBand: MultibandBandConfig;
  readonly midBand: MultibandBandConfig;
  readonly highBand: MultibandBandConfig;
  /** Brickwall true-peak limiter ceiling in dBTP, clamped to [-6, -0.1] (default -1.0). */
  readonly limiterCeilingDb: number;
  /** When true, returns exact sanitized identity pass-through. */
  readonly bypass: boolean;
}

export interface MultibandPreset {
  readonly id: MultibandPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: MultibandDynamicsConfig;
}

export interface ThreeBandSplitResult {
  readonly low: Float32Array;
  readonly mid: Float32Array;
  readonly high: Float32Array;
}

export interface MultibandDynamicsResult {
  readonly output: Float32Array;
  readonly lowGrDb: number;
  readonly midGrDb: number;
  readonly highGrDb: number;
  readonly peakOutDb: number;
  readonly limitedSamples: number;
}

export const MULTIBAND_MIN_THRESHOLD_DB = -48;
export const MULTIBAND_MAX_THRESHOLD_DB = 0;
export const MULTIBAND_MIN_RATIO = 1;
export const MULTIBAND_MAX_RATIO = 20;
export const MULTIBAND_MIN_MAKEUP_DB = -12;
export const MULTIBAND_MAX_MAKEUP_DB = 18;
export const MULTIBAND_MIN_LOW_MID_HZ = 80;
export const MULTIBAND_MAX_LOW_MID_HZ = 600;
export const MULTIBAND_DEFAULT_LOW_MID_HZ = 200;
export const MULTIBAND_MIN_MID_HIGH_HZ = 1200;
export const MULTIBAND_MAX_MID_HIGH_HZ = 8000;
export const MULTIBAND_DEFAULT_MID_HIGH_HZ = 2500;
export const MULTIBAND_MIN_CROSSOVER_GAP_HZ = 200;
export const MULTIBAND_MIN_LIMITER_CEILING_DB = -6;
export const MULTIBAND_MAX_LIMITER_CEILING_DB = -0.1;
export const MULTIBAND_DEFAULT_LIMITER_CEILING_DB = -1.0;

export const DEFAULT_MULTIBAND_PRESET_ID: MultibandPresetId = 'bypass-clean';

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const SILENCE_FLOOR_DB = -96;
const LINEAR_EPSILON = 1e-6;
const RMS_ATTACK_SEC = 0.005;
const RMS_RELEASE_SEC = 0.06;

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

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function isValidSampleRate(sampleRate: number): boolean {
  return (
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= MIN_VALID_SAMPLE_RATE &&
    sampleRate <= MAX_VALID_SAMPLE_RATE
  );
}

function freezeBandConfig(
  band: Partial<MultibandBandConfig> | null | undefined,
  defaults: MultibandBandConfig,
): MultibandBandConfig {
  const src = band && typeof band === 'object' ? band : defaults;
  return Object.freeze({
    thresholdDb: roundTo(
      clampFinite(
        src.thresholdDb,
        MULTIBAND_MIN_THRESHOLD_DB,
        MULTIBAND_MAX_THRESHOLD_DB,
        defaults.thresholdDb,
      ),
      1,
    ),
    ratio: roundTo(
      clampFinite(src.ratio, MULTIBAND_MIN_RATIO, MULTIBAND_MAX_RATIO, defaults.ratio),
      2,
    ),
    makeupGainDb: roundTo(
      clampFinite(
        src.makeupGainDb,
        MULTIBAND_MIN_MAKEUP_DB,
        MULTIBAND_MAX_MAKEUP_DB,
        defaults.makeupGainDb,
      ),
      1,
    ),
  });
}

const NEUTRAL_BAND: MultibandBandConfig = Object.freeze({
  thresholdDb: 0,
  ratio: 1,
  makeupGainDb: 0,
});

function freezeConfig(config: MultibandDynamicsConfig): MultibandDynamicsConfig {
  const lowMidCrossoverHz = roundTo(
    clampFinite(
      config.lowMidCrossoverHz,
      MULTIBAND_MIN_LOW_MID_HZ,
      MULTIBAND_MAX_LOW_MID_HZ,
      MULTIBAND_DEFAULT_LOW_MID_HZ,
    ),
    0,
  );
  const minMidHigh = Math.max(
    MULTIBAND_MIN_MID_HIGH_HZ,
    lowMidCrossoverHz + MULTIBAND_MIN_CROSSOVER_GAP_HZ,
  );
  const midHighCrossoverHz = roundTo(
    clampFinite(
      config.midHighCrossoverHz,
      minMidHigh,
      MULTIBAND_MAX_MID_HIGH_HZ,
      MULTIBAND_DEFAULT_MID_HIGH_HZ,
    ),
    0,
  );

  return Object.freeze({
    lowMidCrossoverHz,
    midHighCrossoverHz,
    lowBand: freezeBandConfig(config.lowBand, NEUTRAL_BAND),
    midBand: freezeBandConfig(config.midBand, NEUTRAL_BAND),
    highBand: freezeBandConfig(config.highBand, NEUTRAL_BAND),
    limiterCeilingDb: roundTo(
      clampFinite(
        config.limiterCeilingDb,
        MULTIBAND_MIN_LIMITER_CEILING_DB,
        MULTIBAND_MAX_LIMITER_CEILING_DB,
        MULTIBAND_DEFAULT_LIMITER_CEILING_DB,
      ),
      2,
    ),
    bypass: Boolean(config.bypass),
  });
}

function freezePreset(preset: MultibandPreset): MultibandPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

const BROADCAST_MASTER_PRESET: MultibandPreset = freezePreset({
  id: 'broadcast-master',
  label: 'Broadcast Master',
  shortLabel: 'Broadcast Master',
  description:
    'Tight low-end control (-20 dB / 3:1), presence mid (-18 dB / 2.5:1 / +1.5 dB), smooth high (-22 dB / 3:1), ceiling -1.0 dBTP.',
  config: {
    lowMidCrossoverHz: 200,
    midHighCrossoverHz: 2500,
    lowBand: { thresholdDb: -20, ratio: 3.0, makeupGainDb: 0 },
    midBand: { thresholdDb: -18, ratio: 2.5, makeupGainDb: 1.5 },
    highBand: { thresholdDb: -22, ratio: 3.0, makeupGainDb: 0 },
    limiterCeilingDb: -1.0,
    bypass: false,
  },
});

const PODCAST_VOICE_LEVELER_PRESET: MultibandPreset = freezePreset({
  id: 'podcast-voice-leveler',
  label: 'Podcast Leveler',
  shortLabel: 'Podcast Leveler',
  description:
    'Sub-rumble tame (-24 dB / 4:1), vocal mid (-16 dB / 3.5:1 / +2.5 dB), sibilance high (-20 dB / 4:1), ceiling -1.0 dBTP.',
  config: {
    lowMidCrossoverHz: 180,
    midHighCrossoverHz: 2800,
    lowBand: { thresholdDb: -24, ratio: 4.0, makeupGainDb: 0 },
    midBand: { thresholdDb: -16, ratio: 3.5, makeupGainDb: 2.5 },
    highBand: { thresholdDb: -20, ratio: 4.0, makeupGainDb: 0 },
    limiterCeilingDb: -1.0,
    bypass: false,
  },
});

const CINEMA_WIDE_GLUE_PRESET: MultibandPreset = freezePreset({
  id: 'cinema-wide-glue',
  label: 'Cinema Glue',
  shortLabel: 'Cinema Glue',
  description:
    'Gentle bus glue across all 3 bands (1.8:1–2.2:1) preserving theatrical dynamic range with -1.5 dBTP ceiling.',
  config: {
    lowMidCrossoverHz: 200,
    midHighCrossoverHz: 2500,
    lowBand: { thresholdDb: -22, ratio: 2.0, makeupGainDb: 0 },
    midBand: { thresholdDb: -20, ratio: 1.8, makeupGainDb: 0.5 },
    highBand: { thresholdDb: -24, ratio: 2.2, makeupGainDb: 0 },
    limiterCeilingDb: -1.5,
    bypass: false,
  },
});

const BYPASS_CLEAN_PRESET: MultibandPreset = freezePreset({
  id: 'bypass-clean',
  label: 'Bypass',
  shortLabel: 'Bypass',
  description: 'Exact identity pass-through with multiband compression and brickwall limiter bypassed.',
  config: {
    lowMidCrossoverHz: MULTIBAND_DEFAULT_LOW_MID_HZ,
    midHighCrossoverHz: MULTIBAND_DEFAULT_MID_HIGH_HZ,
    lowBand: NEUTRAL_BAND,
    midBand: NEUTRAL_BAND,
    highBand: NEUTRAL_BAND,
    limiterCeilingDb: MULTIBAND_DEFAULT_LIMITER_CEILING_DB,
    bypass: true,
  },
});

export const MULTIBAND_PRESETS: readonly MultibandPreset[] = Object.freeze([
  BROADCAST_MASTER_PRESET,
  PODCAST_VOICE_LEVELER_PRESET,
  CINEMA_WIDE_GLUE_PRESET,
  BYPASS_CLEAN_PRESET,
]);

export const MULTIBAND_PRESET_MAP: ReadonlyMap<MultibandPresetId, MultibandPreset> = new Map<
  MultibandPresetId,
  MultibandPreset
>(MULTIBAND_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Safe prototype-pollution-free preset lookup backed by ReadonlyMap.
 * Falls back safely to 'bypass-clean' for unknown, empty, or invalid IDs.
 */
export function getMultibandPreset(id: string | null | undefined): MultibandPreset {
  if (typeof id !== 'string' || id.length === 0) {
    return BYPASS_CLEAN_PRESET;
  }
  const found = MULTIBAND_PRESET_MAP.get(id as MultibandPresetId);
  return found ?? BYPASS_CLEAN_PRESET;
}

export function createBypassMultibandConfig(): MultibandDynamicsConfig {
  return BYPASS_CLEAN_PRESET.config;
}

/**
 * Sanitizes and deeply freezes a MultibandDynamicsConfig with strict Number.isFinite
 * clamping and crossover ordering invariant (midHighCrossoverHz >= lowMidCrossoverHz + 200).
 */
export function sanitizeMultibandConfig(
  config?: Partial<MultibandDynamicsConfig> | null,
): MultibandDynamicsConfig {
  if (!config || typeof config !== 'object') {
    return BYPASS_CLEAN_PRESET.config;
  }
  return freezeConfig({
    lowMidCrossoverHz: config.lowMidCrossoverHz ?? MULTIBAND_DEFAULT_LOW_MID_HZ,
    midHighCrossoverHz: config.midHighCrossoverHz ?? MULTIBAND_DEFAULT_MID_HIGH_HZ,
    lowBand: freezeBandConfig(config.lowBand, NEUTRAL_BAND),
    midBand: freezeBandConfig(config.midBand, NEUTRAL_BAND),
    highBand: freezeBandConfig(config.highBand, NEUTRAL_BAND),
    limiterCeilingDb: config.limiterCeilingDb ?? MULTIBAND_DEFAULT_LIMITER_CEILING_DB,
    bypass: typeof config.bypass === 'boolean' ? config.bypass : false,
  });
}

/**
 * Computes static downward compression gain reduction in [-48, 0] dB.
 * Returns 0 when levelDb is at or below thresholdDb, ratio <= 1, or inputs are non-finite.
 */
export function computeBandGainReductionDb(levelDb: number, band: MultibandBandConfig): number {
  if (typeof levelDb !== 'number' || !Number.isFinite(levelDb)) {
    return 0;
  }
  const safeBand = freezeBandConfig(band, NEUTRAL_BAND);
  if (safeBand.ratio <= 1 || levelDb <= safeBand.thresholdDb) {
    return 0;
  }
  const excessDb = levelDb - safeBand.thresholdDb;
  const reductionDb = -excessDb * (1 - 1 / safeBand.ratio);
  return roundTo(clampFinite(reductionDb, MULTIBAND_MIN_THRESHOLD_DB, 0, 0), 3);
}

/**
 * Pure complementary 1-pole 3-band crossover splitter.
 * Sample-wise sum reconstructs the sanitized input signal (low + mid + high ≈ input).
 * Guards empty arrays, non-finite samples, and invalid sample rates.
 */
export function splitAudioIntoThreeBands(
  samples: Float32Array,
  sampleRate: number,
  lowMidHz: number = MULTIBAND_DEFAULT_LOW_MID_HZ,
  midHighHz: number = MULTIBAND_DEFAULT_MID_HIGH_HZ,
): ThreeBandSplitResult {
  const len = samples.length;
  if (len <= 0) {
    return Object.freeze({
      low: new Float32Array(0),
      mid: new Float32Array(0),
      high: new Float32Array(0),
    });
  }

  const low = new Float32Array(len);
  const mid = new Float32Array(len);
  const high = new Float32Array(len);

  if (!isValidSampleRate(sampleRate)) {
    for (let i = 0; i < len; i += 1) {
      mid[i] = sanitizeSample(samples[i]);
    }
    return Object.freeze({ low, mid, high });
  }

  const safeLowMidHz = clampFinite(
    lowMidHz,
    MULTIBAND_MIN_LOW_MID_HZ,
    MULTIBAND_MAX_LOW_MID_HZ,
    MULTIBAND_DEFAULT_LOW_MID_HZ,
  );
  const safeMidHighHz = clampFinite(
    midHighHz,
    Math.max(MULTIBAND_MIN_MID_HIGH_HZ, safeLowMidHz + MULTIBAND_MIN_CROSSOVER_GAP_HZ),
    MULTIBAND_MAX_MID_HIGH_HZ,
    MULTIBAND_DEFAULT_MID_HIGH_HZ,
  );

  // Clamp cutoff below Nyquist for stability
  const nyquistSafe = sampleRate * 0.45;
  const fcLow = Math.min(safeLowMidHz, nyquistSafe * 0.5);
  const fcHigh = Math.min(safeMidHighHz, nyquistSafe);

  const alphaLow = 1 - Math.exp((-2 * Math.PI * fcLow) / sampleRate);
  const alphaHigh = 1 - Math.exp((-2 * Math.PI * fcHigh) / sampleRate);

  let lpLow = 0;
  let lpHigh = 0;

  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(samples[i]);
    lpLow += alphaLow * (x - lpLow);
    lpHigh += alphaHigh * (x - lpHigh);
    low[i] = lpLow;
    mid[i] = lpHigh - lpLow;
    high[i] = x - lpHigh;
  }

  return Object.freeze({ low, mid, high });
}

interface BandProcessOutput {
  readonly samples: Float32Array;
  readonly maxGrDb: number;
}

function compressBandBuffer(
  bandSamples: Float32Array,
  sampleRate: number,
  band: MultibandBandConfig,
): BandProcessOutput {
  const len = bandSamples.length;
  const out = new Float32Array(len);
  const attackCoeff = Math.exp(-1 / (sampleRate * RMS_ATTACK_SEC));
  const releaseCoeff = Math.exp(-1 / (sampleRate * RMS_RELEASE_SEC));
  const makeupLinear = Math.pow(10, band.makeupGainDb / 20);

  let envSq = 0;
  let minGrDb = 0;

  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(bandSamples[i]);
    const sq = x * x;
    const coeff = sq > envSq ? attackCoeff : releaseCoeff;
    envSq = coeff * envSq + (1 - coeff) * sq;

    const rms = Math.sqrt(Math.max(0, envSq));
    const levelDb = rms > LINEAR_EPSILON ? 20 * Math.log10(rms) : SILENCE_FLOOR_DB;
    const grDb = computeBandGainReductionDb(levelDb, band);
    if (grDb < minGrDb) {
      minGrDb = grDb;
    }

    const gainLinear = Math.pow(10, grDb / 20) * makeupLinear;
    out[i] = x * gainLinear;
  }

  return { samples: out, maxGrDb: roundTo(minGrDb, 2) };
}

/**
 * Full 3-band dynamics compressor & brickwall true-peak limiter processor:
 *   1. Exact identity copy when bypass === true
 *   2. Complementary 3-band crossover split (Low / Mid / High)
 *   3. Per-band RMS-envelope compression + makeup gain
 *   4. Band recombination + brickwall true-peak ceiling limiter (<= 10^(limiterCeilingDb/20))
 *
 * Safely handles empty buffers, invalid sample rates, and NaN/Infinity samples.
 */
export function processMultibandDynamics(
  samples: Float32Array,
  sampleRate: number,
  config: MultibandDynamicsConfig,
): MultibandDynamicsResult {
  const len = samples.length;
  if (len <= 0) {
    return Object.freeze({
      output: new Float32Array(0),
      lowGrDb: 0,
      midGrDb: 0,
      highGrDb: 0,
      peakOutDb: SILENCE_FLOOR_DB,
      limitedSamples: 0,
    });
  }

  const safeConfig = sanitizeMultibandConfig(config);

  if (safeConfig.bypass) {
    const out = new Float32Array(len);
    let peak = 0;
    for (let i = 0; i < len; i += 1) {
      const s = sanitizeSample(samples[i]);
      out[i] = s;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
    }
    const peakOutDb = peak > LINEAR_EPSILON ? roundTo(20 * Math.log10(peak), 2) : SILENCE_FLOOR_DB;
    return Object.freeze({
      output: out,
      lowGrDb: 0,
      midGrDb: 0,
      highGrDb: 0,
      peakOutDb,
      limitedSamples: 0,
    });
  }

  const effectiveRate = isValidSampleRate(sampleRate) ? sampleRate : 48000;
  const split = splitAudioIntoThreeBands(
    samples,
    sampleRate,
    safeConfig.lowMidCrossoverHz,
    safeConfig.midHighCrossoverHz,
  );

  const lowProc = compressBandBuffer(split.low, effectiveRate, safeConfig.lowBand);
  const midProc = compressBandBuffer(split.mid, effectiveRate, safeConfig.midBand);
  const highProc = compressBandBuffer(split.high, effectiveRate, safeConfig.highBand);

  const ceilingLinear = Math.pow(10, safeConfig.limiterCeilingDb / 20);
  const out = new Float32Array(len);
  let peak = 0;
  let limitedSamples = 0;

  for (let i = 0; i < len; i += 1) {
    let combined = lowProc.samples[i] + midProc.samples[i] + highProc.samples[i];
    if (!Number.isFinite(combined)) {
      combined = 0;
    }
    const abs = Math.abs(combined);
    if (abs > ceilingLinear) {
      combined = combined < 0 ? -ceilingLinear : ceilingLinear;
      limitedSamples += 1;
    }
    out[i] = combined;
    const outAbs = Math.abs(combined);
    if (outAbs > peak) {
      peak = outAbs;
    }
  }

  const peakOutDb = peak > LINEAR_EPSILON ? roundTo(20 * Math.log10(peak), 2) : SILENCE_FLOOR_DB;

  return Object.freeze({
    output: out,
    lowGrDb: lowProc.maxGrDb,
    midGrDb: midProc.maxGrDb,
    highGrDb: highProc.maxGrDb,
    peakOutDb,
    limitedSamples,
  });
}

function formatFrequencyHz(hz: number): string {
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(1)}kHz`;
  }
  return `${Math.round(hz)}Hz`;
}

/**
 * Produces a concise human-readable readout for polite aria-live status displays.
 */
export function summarizeMultibandConfig(config: MultibandDynamicsConfig): string {
  const safe = sanitizeMultibandConfig(config);
  if (safe.bypass) {
    return 'Bypass (Dry)';
  }
  const lowMid = formatFrequencyHz(safe.lowMidCrossoverHz);
  const midHigh = formatFrequencyHz(safe.midHighCrossoverHz);
  return `${lowMid} / ${midHigh} • Low ${safe.lowBand.ratio.toFixed(1)}:1 • Mid ${safe.midBand.ratio.toFixed(1)}:1 • High ${safe.highBand.ratio.toFixed(1)}:1 • Ceiling ${safe.limiterCeilingDb.toFixed(1)} dBTP`;
}

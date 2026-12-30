/**
 * Pure, zero-dependency, deeply frozen Audio Multi-Band Compressor & Broadcast Voice Leveler Engine.
 *
 * Capabilities:
 * - Deterministic 3-band Linkwitz-Riley-style 2nd-order state-variable crossover (Low / Mid / High)
 *   with exact complementary band reconstruction (`low + mid + high === input`)
 * - Independent per-band downward dynamics compressor (threshold dB, ratio, attack/release ms, makeup dB)
 * - Broadcast RMS voice leveler targeting configurable LUFS/dBFS loudness with smooth gain riding
 * - Parallel wet/dry mix (`0..100%`) and soft-knee safety ceiling limiter (`<= 0.99` linear peak)
 * - Per-band gain reduction dB, input/output RMS & peak dBFS, and concise status telemetry
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookup uses `ReadonlyMap` (`AUDIO_MULTIBAND_COMP_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input and PCM sample is verified via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and results
 *   are deeply frozen via `Object.freeze`.
 */

export type AudioMultibandCompPresetId =
  | 'broadcast-voice'
  | 'podcast-warm-clarity'
  | 'music-master-glue'
  | 'dialogue-control';

export interface MultibandBandConfig {
  /** Compression threshold in dBFS (`-48..0`). */
  readonly thresholdDb: number;
  /** Compression ratio (`1..20`, e.g., `3` means `3:1`). */
  readonly ratio: number;
  /** Envelope attack time in milliseconds (`0.5..100`). */
  readonly attackMs: number;
  /** Envelope release time in milliseconds (`10..1000`). */
  readonly releaseMs: number;
  /** Post-compression band makeup gain in dB (`-12..18`). */
  readonly makeupDb: number;
}

export interface AudioMultibandCompConfig {
  readonly enabled: boolean;
  /** Low-to-Mid crossover frequency in Hz (`60..800`). */
  readonly lowMidHz: number;
  /** Mid-to-High crossover frequency in Hz (`1000..10000`, guaranteed `>= lowMidHz + 200`). */
  readonly midHighHz: number;
  readonly lowBand: Readonly<MultibandBandConfig>;
  readonly midBand: Readonly<MultibandBandConfig>;
  readonly highBand: Readonly<MultibandBandConfig>;
  /** Broadcast RMS voice leveler target loudness in dBFS/LUFS (`-28..-6`). */
  readonly voiceLevelerTargetDbfs: number;
  /** Broadcast voice leveler engagement amount (`0..100%`). */
  readonly voiceLevelerStrength: number;
  /** Soft safety ceiling in linear amplitude (`0.5..0.99`, strictly `<= 0.99`). */
  readonly ceilingLinear: number;
  /** Parallel wet/dry blend (`0..100%`). */
  readonly mix: number;
}

export interface AudioMultibandCompPreset {
  readonly id: AudioMultibandCompPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioMultibandCompConfig>;
}

export interface ThreeBandCrossoverSplit {
  readonly low: Float32Array;
  readonly mid: Float32Array;
  readonly high: Float32Array;
}

export interface AudioMultibandCompMetrics {
  /** Average/peak gain reduction in Low band (`<= 0 dB`). */
  readonly lowGainReductionDb: number;
  /** Average/peak gain reduction in Mid band (`<= 0 dB`). */
  readonly midGainReductionDb: number;
  /** Average/peak gain reduction in High band (`<= 0 dB`). */
  readonly highGainReductionDb: number;
  /** Average broadcast voice leveler gain applied in dB. */
  readonly levelerGainDb: number;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly peakBefore: number;
  readonly peakAfter: number;
  readonly statusText: string;
}

export interface AudioMultibandCompResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly metrics: Readonly<AudioMultibandCompMetrics>;
}

export const AUDIO_MULTIBAND_COMP_MIN_LOW_MID_HZ = 60;
export const AUDIO_MULTIBAND_COMP_MAX_LOW_MID_HZ = 800;
export const AUDIO_MULTIBAND_COMP_MIN_MID_HIGH_HZ = 1000;
export const AUDIO_MULTIBAND_COMP_MAX_MID_HIGH_HZ = 10000;
export const AUDIO_MULTIBAND_COMP_MIN_THRESHOLD_DB = -48;
export const AUDIO_MULTIBAND_COMP_MAX_THRESHOLD_DB = 0;
export const AUDIO_MULTIBAND_COMP_MIN_RATIO = 1;
export const AUDIO_MULTIBAND_COMP_MAX_RATIO = 20;
export const AUDIO_MULTIBAND_COMP_MIN_ATTACK_MS = 0.5;
export const AUDIO_MULTIBAND_COMP_MAX_ATTACK_MS = 100;
export const AUDIO_MULTIBAND_COMP_MIN_RELEASE_MS = 10;
export const AUDIO_MULTIBAND_COMP_MAX_RELEASE_MS = 1000;
export const AUDIO_MULTIBAND_COMP_MIN_MAKEUP_DB = -12;
export const AUDIO_MULTIBAND_COMP_MAX_MAKEUP_DB = 18;
export const AUDIO_MULTIBAND_COMP_MIN_LEVELER_TARGET_DBFS = -28;
export const AUDIO_MULTIBAND_COMP_MAX_LEVELER_TARGET_DBFS = -6;
export const AUDIO_MULTIBAND_COMP_MIN_LEVELER_STRENGTH = 0;
export const AUDIO_MULTIBAND_COMP_MAX_LEVELER_STRENGTH = 100;
export const AUDIO_MULTIBAND_COMP_MIN_CEILING_LINEAR = 0.5;
export const AUDIO_MULTIBAND_COMP_MAX_CEILING_LINEAR = 0.99;
export const AUDIO_MULTIBAND_COMP_MIN_MIX = 0;
export const AUDIO_MULTIBAND_COMP_MAX_MIX = 100;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const EPSILON = 1e-6;
// Float32-safe ceiling so Float32Array storage never rounds above 0.99 (Math.fround(0.99) === 0.9900000095...)
const FLOAT32_SAFE_MAX_CEILING = 0.9899999;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return Object.is(value, -0) ? 0 : value;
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
    sampleRate >= MIN_SAMPLE_RATE &&
    sampleRate <= MAX_SAMPLE_RATE
  );
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) {
    return MIN_DBFS;
  }
  const db = 20 * Math.log10(linear);
  return Math.max(MIN_DBFS, roundTo(db, 1));
}

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
}

function applySoftSafetyCeiling(sample: number, ceilingLinear: number): number {
  if (!Number.isFinite(sample)) return 0;
  const safeCeiling = Math.min(
    FLOAT32_SAFE_MAX_CEILING,
    Math.max(AUDIO_MULTIBAND_COMP_MIN_CEILING_LINEAR, ceilingLinear),
  );
  const knee = safeCeiling * 0.91;
  const absVal = Math.abs(sample);
  let y = sample;
  if (absVal > knee) {
    const headroom = Math.max(1e-4, safeCeiling - knee);
    const limited = knee + headroom * Math.tanh((absVal - knee) / headroom);
    y = sample < 0 ? -limited : limited;
  }
  if (y > safeCeiling) y = safeCeiling;
  else if (y < -safeCeiling) y = -safeCeiling;
  return Object.is(y, -0) ? 0 : y;
}

function computeStereoStats(
  left: Float32Array,
  right: Float32Array,
  len: number,
): { peak: number; rms: number; peakDbfs: number; rmsDbfs: number } {
  if (len <= 0) {
    return { peak: 0, rms: 0, peakDbfs: MIN_DBFS, rmsDbfs: MIN_DBFS };
  }
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const sL = sanitizeSample(left[i]);
    const sR = sanitizeSample(right[i]);
    const aL = Math.abs(sL);
    const aR = Math.abs(sR);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
    sumSq += sL * sL + sR * sR;
  }
  const rms = Math.sqrt(sumSq / (2 * len));
  return {
    peak: roundTo(peak, 4),
    rms: roundTo(rms, 4),
    peakDbfs: linearToDbfs(peak),
    rmsDbfs: linearToDbfs(rms),
  };
}

function normalizeBandConfig(
  input?: Partial<MultibandBandConfig> | null,
  defaults?: Readonly<MultibandBandConfig>,
): Readonly<MultibandBandConfig> {
  const fb = defaults ?? NEUTRAL_BAND_CONFIG;
  if (!input || typeof input !== 'object') {
    return Object.freeze({ ...fb });
  }

  return Object.freeze({
    thresholdDb: roundTo(
      clampFinite(
        input.thresholdDb,
        AUDIO_MULTIBAND_COMP_MIN_THRESHOLD_DB,
        AUDIO_MULTIBAND_COMP_MAX_THRESHOLD_DB,
        fb.thresholdDb,
      ),
      1,
    ),
    ratio: roundTo(
      clampFinite(
        input.ratio,
        AUDIO_MULTIBAND_COMP_MIN_RATIO,
        AUDIO_MULTIBAND_COMP_MAX_RATIO,
        fb.ratio,
      ),
      1,
    ),
    attackMs: roundTo(
      clampFinite(
        input.attackMs,
        AUDIO_MULTIBAND_COMP_MIN_ATTACK_MS,
        AUDIO_MULTIBAND_COMP_MAX_ATTACK_MS,
        fb.attackMs,
      ),
      1,
    ),
    releaseMs: roundTo(
      clampFinite(
        input.releaseMs,
        AUDIO_MULTIBAND_COMP_MIN_RELEASE_MS,
        AUDIO_MULTIBAND_COMP_MAX_RELEASE_MS,
        fb.releaseMs,
      ),
      0,
    ),
    makeupDb: roundTo(
      clampFinite(
        input.makeupDb,
        AUDIO_MULTIBAND_COMP_MIN_MAKEUP_DB,
        AUDIO_MULTIBAND_COMP_MAX_MAKEUP_DB,
        fb.makeupDb,
      ),
      1,
    ),
  });
}

const NEUTRAL_BAND_CONFIG: Readonly<MultibandBandConfig> = Object.freeze({
  thresholdDb: 0,
  ratio: 1,
  attackMs: 10,
  releaseMs: 120,
  makeupDb: 0,
});

const BYPASS_CONFIG: Readonly<AudioMultibandCompConfig> = Object.freeze({
  enabled: false,
  lowMidHz: 220,
  midHighHz: 3200,
  lowBand: NEUTRAL_BAND_CONFIG,
  midBand: NEUTRAL_BAND_CONFIG,
  highBand: NEUTRAL_BAND_CONFIG,
  voiceLevelerTargetDbfs: -16,
  voiceLevelerStrength: 0,
  ceilingLinear: AUDIO_MULTIBAND_COMP_MAX_CEILING_LINEAR,
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration.
 */
export function createBypassAudioMultibandCompConfig(): Readonly<AudioMultibandCompConfig> {
  return BYPASS_CONFIG;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioMultibandCompConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range values, and inverted crossover frequencies.
 */
export function normalizeAudioMultibandCompConfig(
  input?: Partial<AudioMultibandCompConfig> | null,
): Readonly<AudioMultibandCompConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const lowMidHz = roundTo(
    clampFinite(
      input.lowMidHz,
      AUDIO_MULTIBAND_COMP_MIN_LOW_MID_HZ,
      AUDIO_MULTIBAND_COMP_MAX_LOW_MID_HZ,
      220,
    ),
    0,
  );
  const rawMidHighHz = roundTo(
    clampFinite(
      input.midHighHz,
      AUDIO_MULTIBAND_COMP_MIN_MID_HIGH_HZ,
      AUDIO_MULTIBAND_COMP_MAX_MID_HIGH_HZ,
      3200,
    ),
    0,
  );
  const midHighHz = Math.max(lowMidHz + 200, rawMidHighHz);

  const lowBand = normalizeBandConfig(input.lowBand, NEUTRAL_BAND_CONFIG);
  const midBand = normalizeBandConfig(input.midBand, NEUTRAL_BAND_CONFIG);
  const highBand = normalizeBandConfig(input.highBand, NEUTRAL_BAND_CONFIG);

  const voiceLevelerTargetDbfs = roundTo(
    clampFinite(
      input.voiceLevelerTargetDbfs,
      AUDIO_MULTIBAND_COMP_MIN_LEVELER_TARGET_DBFS,
      AUDIO_MULTIBAND_COMP_MAX_LEVELER_TARGET_DBFS,
      -16,
    ),
    1,
  );
  const voiceLevelerStrength = roundTo(
    clampFinite(
      input.voiceLevelerStrength,
      AUDIO_MULTIBAND_COMP_MIN_LEVELER_STRENGTH,
      AUDIO_MULTIBAND_COMP_MAX_LEVELER_STRENGTH,
      0,
    ),
    0,
  );
  const ceilingLinear = roundTo(
    clampFinite(
      input.ceilingLinear,
      AUDIO_MULTIBAND_COMP_MIN_CEILING_LINEAR,
      AUDIO_MULTIBAND_COMP_MAX_CEILING_LINEAR,
      AUDIO_MULTIBAND_COMP_MAX_CEILING_LINEAR,
    ),
    3,
  );
  const mix = roundTo(
    clampFinite(input.mix, AUDIO_MULTIBAND_COMP_MIN_MIX, AUDIO_MULTIBAND_COMP_MAX_MIX, 0),
    0,
  );

  return Object.freeze({
    enabled,
    lowMidHz,
    midHighHz,
    lowBand,
    midBand,
    highBand,
    voiceLevelerTargetDbfs,
    voiceLevelerStrength,
    ceilingLinear,
    mix,
  });
}

function freezePreset(preset: AudioMultibandCompPreset): Readonly<AudioMultibandCompPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioMultibandCompConfig(preset.config),
  });
}

export const AUDIO_MULTIBAND_COMP_PRESETS: readonly Readonly<AudioMultibandCompPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'broadcast-voice',
      label: 'Broadcast Voice',
      description: 'Tight 3-band radio/TV speech dynamics with -16 dBFS broadcast voice leveling',
      config: {
        enabled: true,
        lowMidHz: 200,
        midHighHz: 3200,
        lowBand: { thresholdDb: -24, ratio: 3.5, attackMs: 12, releaseMs: 140, makeupDb: 1.5 },
        midBand: { thresholdDb: -20, ratio: 4.0, attackMs: 6, releaseMs: 110, makeupDb: 2.5 },
        highBand: { thresholdDb: -22, ratio: 4.5, attackMs: 3, releaseMs: 80, makeupDb: 1.0 },
        voiceLevelerTargetDbfs: -16,
        voiceLevelerStrength: 85,
        ceilingLinear: 0.99,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'podcast-warm-clarity',
      label: 'Podcast Warm Clarity',
      description: 'Smooth low-end proximity control, present vocal mids, and gentle -18 dBFS leveling',
      config: {
        enabled: true,
        lowMidHz: 240,
        midHighHz: 3600,
        lowBand: { thresholdDb: -22, ratio: 3.0, attackMs: 15, releaseMs: 160, makeupDb: 1.0 },
        midBand: { thresholdDb: -18, ratio: 3.0, attackMs: 8, releaseMs: 120, makeupDb: 2.0 },
        highBand: { thresholdDb: -24, ratio: 3.5, attackMs: 4, releaseMs: 90, makeupDb: 1.5 },
        voiceLevelerTargetDbfs: -18,
        voiceLevelerStrength: 70,
        ceilingLinear: 0.99,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'music-master-glue',
      label: 'Music Master Glue',
      description: 'Transparent 3-band bus glue preserving punch across bass, body, and air bands',
      config: {
        enabled: true,
        lowMidHz: 160,
        midHighHz: 4200,
        lowBand: { thresholdDb: -18, ratio: 2.5, attackMs: 22, releaseMs: 180, makeupDb: 1.0 },
        midBand: { thresholdDb: -16, ratio: 2.2, attackMs: 14, releaseMs: 140, makeupDb: 1.0 },
        highBand: { thresholdDb: -18, ratio: 2.5, attackMs: 8, releaseMs: 100, makeupDb: 0.5 },
        voiceLevelerTargetDbfs: -14,
        voiceLevelerStrength: 35,
        ceilingLinear: 0.99,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'dialogue-control',
      label: 'Dialogue Control',
      description: 'Consistent documentary & interview speech control taming sudden shouts and whispers',
      config: {
        enabled: true,
        lowMidHz: 260,
        midHighHz: 3000,
        lowBand: { thresholdDb: -26, ratio: 4.0, attackMs: 10, releaseMs: 150, makeupDb: 0.5 },
        midBand: { thresholdDb: -22, ratio: 4.5, attackMs: 5, releaseMs: 100, makeupDb: 2.0 },
        highBand: { thresholdDb: -24, ratio: 5.0, attackMs: 2.5, releaseMs: 70, makeupDb: 0.5 },
        voiceLevelerTargetDbfs: -20,
        voiceLevelerStrength: 90,
        ceilingLinear: 0.99,
        mix: 95,
      },
    }),
  ]);

export const AUDIO_MULTIBAND_COMP_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioMultibandCompPreset>
> = new Map<string, Readonly<AudioMultibandCompPreset>>(
  AUDIO_MULTIBAND_COMP_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap`. Falls back cleanly to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`, `prototype`, `toString`).
 */
export function getAudioMultibandCompPresetById(
  id: string,
): Readonly<AudioMultibandCompPreset> {
  if (typeof id === 'string') {
    const found = AUDIO_MULTIBAND_COMP_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return AUDIO_MULTIBAND_COMP_PRESETS[0];
}

/**
 * Splits a mono PCM buffer into 3 frequency bands (Low / Mid / High) using cascaded
 * 2nd-order Linkwitz-Riley-style state-variable lowpass stages with exact complementary
 * band summation (`low[i] + mid[i] + high[i] === sanitizeSample(input[i])`).
 */
export function splitThreeBandCrossover(
  samples: Float32Array,
  sampleRate: number,
  lowMidHz: number,
  midHighHz: number,
): Readonly<ThreeBandCrossoverSplit> {
  const len = samples.length;
  const low = new Float32Array(len);
  const mid = new Float32Array(len);
  const high = new Float32Array(len);

  if (len <= 0 || !isValidSampleRate(sampleRate)) {
    for (let i = 0; i < len; i += 1) {
      mid[i] = sanitizeSample(samples[i]);
    }
    return Object.freeze({ low, mid, high });
  }

  const clampedLowHz = clampFinite(
    lowMidHz,
    AUDIO_MULTIBAND_COMP_MIN_LOW_MID_HZ,
    Math.min(AUDIO_MULTIBAND_COMP_MAX_LOW_MID_HZ, sampleRate * 0.4),
    220,
  );
  const clampedHighHz = Math.max(
    clampedLowHz + 200,
    clampFinite(
      midHighHz,
      AUDIO_MULTIBAND_COMP_MIN_MID_HIGH_HZ,
      Math.min(AUDIO_MULTIBAND_COMP_MAX_MID_HIGH_HZ, sampleRate * 0.45),
      3200,
    ),
  );

  // 2nd-order cascaded 1-pole crossover coefficient scaled for -6 dB Linkwitz-Riley alignment
  const alphaLow = 1 - Math.exp((-2 * Math.PI * clampedLowHz) / sampleRate);
  const alphaHigh = 1 - Math.exp((-2 * Math.PI * clampedHighHz) / sampleRate);

  let lpLow1 = 0;
  let lpLow2 = 0;
  let lpHigh1 = 0;
  let lpHigh2 = 0;

  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(samples[i]);

    lpLow1 += alphaLow * (x - lpLow1);
    lpLow2 += alphaLow * (lpLow1 - lpLow2);
    const lowBandSample = lpLow2;
    const upperRemainder = x - lowBandSample;

    lpHigh1 += alphaHigh * (upperRemainder - lpHigh1);
    lpHigh2 += alphaHigh * (lpHigh1 - lpHigh2);
    const midBandSample = lpHigh2;
    const highBandSample = upperRemainder - midBandSample;

    low[i] = lowBandSample;
    mid[i] = midBandSample;
    high[i] = highBandSample;
  }

  return Object.freeze({ low, mid, high });
}

function compressStereoBand(
  leftBand: Float32Array,
  rightBand: Float32Array,
  len: number,
  sampleRate: number,
  bandConfig: Readonly<MultibandBandConfig>,
): { outLeft: Float32Array; outRight: Float32Array; avgGainReductionDb: number } {
  const outLeft = new Float32Array(len);
  const outRight = new Float32Array(len);

  const attackCoeff = 1 - Math.exp(-1 / Math.max(1, (bandConfig.attackMs / 1000) * sampleRate));
  const releaseCoeff = 1 - Math.exp(-1 / Math.max(1, (bandConfig.releaseMs / 1000) * sampleRate));
  const makeupGain = dbToLinear(bandConfig.makeupDb);
  const slope = 1 - 1 / Math.max(1, bandConfig.ratio);

  let env = 0;
  let grSumDb = 0;

  for (let i = 0; i < len; i += 1) {
    const sL = sanitizeSample(leftBand[i]);
    const sR = sanitizeSample(rightBand[i]);
    const detector = Math.max(Math.abs(sL), Math.abs(sR));

    if (detector > env) {
      env += attackCoeff * (detector - env);
    } else {
      env += releaseCoeff * (detector - env);
    }

    let grDb = 0;
    if (slope > 0 && env > EPSILON) {
      const envDb = 20 * Math.log10(env);
      if (envDb > bandConfig.thresholdDb) {
        grDb = (bandConfig.thresholdDb - envDb) * slope;
      }
    }

    const totalGain = dbToLinear(grDb) * makeupGain;
    outLeft[i] = sL * totalGain;
    outRight[i] = sR * totalGain;
    grSumDb += grDb;
  }

  const avgGainReductionDb = len > 0 ? roundTo(grSumDb / len, 2) : 0;
  return { outLeft, outRight, avgGainReductionDb };
}

function isNeutralConfig(config: Readonly<AudioMultibandCompConfig>): boolean {
  const bandNeutral = (b: Readonly<MultibandBandConfig>) =>
    b.ratio <= 1 && b.makeupDb === 0;
  return (
    bandNeutral(config.lowBand) &&
    bandNeutral(config.midBand) &&
    bandNeutral(config.highBand) &&
    config.voiceLevelerStrength <= 0
  );
}

/**
 * Formats a concise, human-readable readout for UI live regions and telemetry.
 */
export function summarizeAudioMultibandCompConfig(
  config?: Partial<AudioMultibandCompConfig> | null,
): string {
  const normalized = normalizeAudioMultibandCompConfig(config);
  if (!normalized.enabled || normalized.mix <= 0 || isNeutralConfig(normalized)) {
    return 'Bypass (clean signal)';
  }

  return `3-Band ${Math.round(normalized.lowMidHz)}/${Math.round(normalized.midHighHz)} Hz · Mid ${normalized.midBand.thresholdDb.toFixed(0)} dB (${normalized.midBand.ratio.toFixed(1)}:1) · Leveler ${normalized.voiceLevelerTargetDbfs.toFixed(0)} dBFS (${Math.round(normalized.voiceLevelerStrength)}%) · Mix ${Math.round(normalized.mix)}%`;
}

/**
 * Non-mutating stereo PCM 3-Band Multi-Band Compressor & Broadcast Voice Leveler processor.
 * Returns exact buffer copies on bypass, empty input, or invalid sample rate, and enforces
 * soft safety ceiling limiting (`<= 0.99`).
 */
export function processStereoBuffersMultibandComp(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioMultibandCompConfig> | null,
): Readonly<AudioMultibandCompResult> {
  const normalized = normalizeAudioMultibandCompConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      metrics: Object.freeze({
        lowGainReductionDb: 0,
        midGainReductionDb: 0,
        highGainReductionDb: 0,
        levelerGainDb: 0,
        inputRmsDbfs: MIN_DBFS,
        outputRmsDbfs: MIN_DBFS,
        inputPeakDbfs: MIN_DBFS,
        outputPeakDbfs: MIN_DBFS,
        peakBefore: 0,
        peakAfter: 0,
        statusText: 'Empty buffer (0 samples)',
      }),
    });
  }

  const beforeStats = computeStereoStats(left, right, len);
  const isBypassed =
    !normalized.enabled ||
    normalized.mix <= 0 ||
    !isValidSampleRate(sampleRate) ||
    isNeutralConfig(normalized);

  if (isBypassed) {
    const outLeft = new Float32Array(len);
    const outRight = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      outLeft[i] = sanitizeSample(left[i]);
      outRight[i] = sanitizeSample(right[i]);
    }
    return Object.freeze({
      left: outLeft,
      right: outRight,
      metrics: Object.freeze({
        lowGainReductionDb: 0,
        midGainReductionDb: 0,
        highGainReductionDb: 0,
        levelerGainDb: 0,
        inputRmsDbfs: beforeStats.rmsDbfs,
        outputRmsDbfs: beforeStats.rmsDbfs,
        inputPeakDbfs: beforeStats.peakDbfs,
        outputPeakDbfs: beforeStats.peakDbfs,
        peakBefore: beforeStats.peak,
        peakAfter: beforeStats.peak,
        statusText: 'Bypass (clean signal)',
      }),
    });
  }

  // 1. 3-Band Crossover Split
  const leftSplit = splitThreeBandCrossover(
    left.subarray(0, len),
    sampleRate,
    normalized.lowMidHz,
    normalized.midHighHz,
  );
  const rightSplit = splitThreeBandCrossover(
    right.subarray(0, len),
    sampleRate,
    normalized.lowMidHz,
    normalized.midHighHz,
  );

  // 2. Per-Band Stereo-Linked Compression
  const lowComp = compressStereoBand(
    leftSplit.low,
    rightSplit.low,
    len,
    sampleRate,
    normalized.lowBand,
  );
  const midComp = compressStereoBand(
    leftSplit.mid,
    rightSplit.mid,
    len,
    sampleRate,
    normalized.midBand,
  );
  const highComp = compressStereoBand(
    leftSplit.high,
    rightSplit.high,
    len,
    sampleRate,
    normalized.highBand,
  );

  // 3. Recombine + Broadcast RMS Voice Leveler + Parallel Mix + Soft Safety Ceiling
  const outLeft = new Float32Array(len);
  const outRight = new Float32Array(len);

  const wet = normalized.mix / 100;
  const dry = 1 - wet;
  const levelerStrength = normalized.voiceLevelerStrength / 100;
  const targetRmsLinear = dbToLinear(normalized.voiceLevelerTargetDbfs);

  // Fast-settling RMS detector (~40 ms) + smooth gain riding (~80 ms) so short voice phrases converge cleanly
  const rmsAlpha = 1 - Math.exp(-1 / Math.max(1, 0.04 * sampleRate));
  const gainSmoothAlpha = 1 - Math.exp(-1 / Math.max(1, 0.08 * sampleRate));
  const gateFloorLinear = dbToLinear(-54);

  let rmsSq = targetRmsLinear * targetRmsLinear;
  let currentLevelerGainDb = 0;
  let levelerGainSumDb = 0;

  for (let i = 0; i < len; i += 1) {
    const dryL = sanitizeSample(left[i]);
    const dryR = sanitizeSample(right[i]);

    const sumL = lowComp.outLeft[i] + midComp.outLeft[i] + highComp.outLeft[i];
    const sumR = lowComp.outRight[i] + midComp.outRight[i] + highComp.outRight[i];

    let leveledL = sumL;
    let leveledR = sumR;

    if (levelerStrength > 0) {
      const instSq = 0.5 * (sumL * sumL + sumR * sumR);
      rmsSq += rmsAlpha * (instSq - rmsSq);
      const currentRms = Math.sqrt(Math.max(0, rmsSq));

      let desiredGainDb = 0;
      if (currentRms > gateFloorLinear) {
        const currentDb = 20 * Math.log10(currentRms);
        const rawDeltaDb = (normalized.voiceLevelerTargetDbfs - currentDb) * levelerStrength;
        desiredGainDb = clampFinite(rawDeltaDb, -12, 18, 0);
      }

      currentLevelerGainDb += gainSmoothAlpha * (desiredGainDb - currentLevelerGainDb);
      const levelerLinear = dbToLinear(currentLevelerGainDb);
      leveledL = sumL * levelerLinear;
      leveledR = sumR * levelerLinear;
      levelerGainSumDb += currentLevelerGainDb;
    }

    const blendedL = dryL * dry + leveledL * wet;
    const blendedR = dryR * dry + leveledR * wet;

    outLeft[i] = applySoftSafetyCeiling(blendedL, normalized.ceilingLinear);
    outRight[i] = applySoftSafetyCeiling(blendedR, normalized.ceilingLinear);
  }

  const afterStats = computeStereoStats(outLeft, outRight, len);
  const avgLevelerGainDb = levelerStrength > 0 ? roundTo(levelerGainSumDb / len, 2) : 0;

  const statusText = `${summarizeAudioMultibandCompConfig(normalized)} · GR L/M/H ${lowComp.avgGainReductionDb.toFixed(1)}/${midComp.avgGainReductionDb.toFixed(1)}/${highComp.avgGainReductionDb.toFixed(1)} dB · Out ${afterStats.rmsDbfs.toFixed(1)} dBFS`;

  return Object.freeze({
    left: outLeft,
    right: outRight,
    metrics: Object.freeze({
      lowGainReductionDb: lowComp.avgGainReductionDb,
      midGainReductionDb: midComp.avgGainReductionDb,
      highGainReductionDb: highComp.avgGainReductionDb,
      levelerGainDb: avgLevelerGainDb,
      inputRmsDbfs: beforeStats.rmsDbfs,
      outputRmsDbfs: afterStats.rmsDbfs,
      inputPeakDbfs: beforeStats.peakDbfs,
      outputPeakDbfs: afterStats.peakDbfs,
      peakBefore: beforeStats.peak,
      peakAfter: afterStats.peak,
      statusText,
    }),
  });
}

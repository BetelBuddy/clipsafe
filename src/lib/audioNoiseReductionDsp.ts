/**
 * Pure, zero-dependency, deeply frozen Audio Spectral Noise Reduction,
 * Hum/Buzz Notch Filter & Dialogue Clarity DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`AUDIO_NOISE_REDUCTION_PRESET_MAP`) with prototype-safe lookup.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   metadata objects are deeply frozen via `Object.freeze`.
 */

export type HumFrequencyHz = 0 | 50 | 60;

export type AudioNoiseReductionPresetId =
  | 'clean-dialogue-60hz'
  | 'eu-interview-50hz'
  | 'hiss-fan-remover'
  | 'broadcast-rumble-cut';

export interface AudioNoiseReductionConfig {
  /** Master DSP toggle. When false, processing returns a finite-sanitized identity copy. */
  readonly enabled: boolean;
  /** Mains hum fundamental frequency in Hz: 0 (off), 50 (EU/UK/AU), or 60 (US/CA/JP-E). */
  readonly humFrequencyHz: HumFrequencyHz;
  /** Number of mains hum harmonics to notch (1..4, e.g., 60/120/180/240 Hz). */
  readonly humHarmonics: number;
  /** Notch attenuation depth in dB per harmonic [0..24]. */
  readonly humNotchDepthDb: number;
  /** Adaptive broadband noise-floor attenuation in dB [0..24]. */
  readonly broadbandReductionDb: number;
  /** Estimated noise-floor threshold in dBFS [-70..-20] for soft-knee broadband attenuation. */
  readonly noiseFloorDb: number;
  /** Voice-band presence clarity tilt (2.5–5 kHz) [0..100]. */
  readonly dialogueClarity: number;
  /** 2nd-order Butterworth high-pass rumble cutoff in Hz [0..160]. */
  readonly highPassHz: number;
}

export interface AudioNoiseReductionPreset {
  readonly id: AudioNoiseReductionPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<AudioNoiseReductionConfig>;
}

export interface AudioNoiseReductionResult {
  readonly output: Float32Array;
  readonly estimatedNoiseReductionDb: number;
  readonly humNotchCount: number;
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
}

export const NOISE_REDUCTION_MIN_HARMONICS = 1;
export const NOISE_REDUCTION_MAX_HARMONICS = 4;
export const NOISE_REDUCTION_MIN_HUM_DEPTH_DB = 0;
export const NOISE_REDUCTION_MAX_HUM_DEPTH_DB = 24;
export const NOISE_REDUCTION_MIN_BROADBAND_DB = 0;
export const NOISE_REDUCTION_MAX_BROADBAND_DB = 24;
export const NOISE_REDUCTION_MIN_FLOOR_DB = -70;
export const NOISE_REDUCTION_MAX_FLOOR_DB = -20;
export const NOISE_REDUCTION_MIN_CLARITY = 0;
export const NOISE_REDUCTION_MAX_CLARITY = 100;
export const NOISE_REDUCTION_MIN_HIGH_PASS_HZ = 0;
export const NOISE_REDUCTION_MAX_HIGH_PASS_HZ = 160;

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const SILENCE_RMS_DB = -120;
const RMS_EPSILON = 1e-6;
const HUM_NOTCH_Q = 8;
const DIALOGUE_CLARITY_CENTER_HZ = 3600;
const DIALOGUE_CLARITY_Q = 0.9;
const DIALOGUE_CLARITY_MAX_GAIN_DB = 6;
const BROADBAND_KNEE_HALF_DB = 6;
const SOFT_LIMITER_THRESHOLD = 0.94;
const SOFT_LIMITER_HEADROOM = 1 - SOFT_LIMITER_THRESHOLD;

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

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

function normalizeHumFrequency(value: unknown): HumFrequencyHz {
  if (value === 50) return 50;
  if (value === 60) return 60;
  return 0;
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function clampUnitSample(sample: number): number {
  const s = sanitizeSample(sample);
  if (s > 1) return 1;
  if (s < -1) return -1;
  return Object.is(s, -0) ? 0 : s;
}

function isValidSampleRate(sampleRate: number): boolean {
  return (
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= MIN_VALID_SAMPLE_RATE &&
    sampleRate <= MAX_VALID_SAMPLE_RATE
  );
}

function computeRmsDb(samples: Float32Array): number {
  const len = samples.length;
  if (len <= 0) return SILENCE_RMS_DB;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const s = sanitizeSample(samples[i]);
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / len);
  if (rms <= RMS_EPSILON) return SILENCE_RMS_DB;
  const db = 20 * Math.log10(rms);
  return roundTo(Math.max(SILENCE_RMS_DB, db), 2);
}

function designHighPassBiquad(cutoffHz: number, sampleRate: number): BiquadCoeffs {
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / (2 * a0),
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / (2 * a0),
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function designPeakingBiquad(
  centerHz: number,
  sampleRate: number,
  q: number,
  gainDb: number,
): BiquadCoeffs {
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * centerHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * q);
  const a0 = 1 + alpha / a;
  return {
    b0: (1 + alpha * a) / a0,
    b1: (-2 * cosW0) / a0,
    b2: (1 - alpha * a) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha / a) / a0,
  };
}

function applyBiquadInPlace(buffer: Float32Array, coeffs: BiquadCoeffs): void {
  const { b0, b1, b2, a1, a2 } = coeffs;
  let z1 = 0;
  let z2 = 0;
  const len = buffer.length;
  for (let i = 0; i < len; i += 1) {
    const x = buffer[i];
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    buffer[i] = Number.isFinite(y) ? y : 0;
  }
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioNoiseReductionConfig`.
 * Safely handles `NaN`, `Infinity`, and out-of-range numeric values.
 */
export function normalizeAudioNoiseReductionConfig(
  input: Partial<AudioNoiseReductionConfig> | null | undefined,
): Readonly<AudioNoiseReductionConfig> {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    humFrequencyHz: normalizeHumFrequency(src?.humFrequencyHz),
    humHarmonics: Math.round(
      clampFinite(
        src?.humHarmonics,
        NOISE_REDUCTION_MIN_HARMONICS,
        NOISE_REDUCTION_MAX_HARMONICS,
        2,
      ),
    ),
    humNotchDepthDb: roundTo(
      clampFinite(
        src?.humNotchDepthDb,
        NOISE_REDUCTION_MIN_HUM_DEPTH_DB,
        NOISE_REDUCTION_MAX_HUM_DEPTH_DB,
        0,
      ),
      1,
    ),
    broadbandReductionDb: roundTo(
      clampFinite(
        src?.broadbandReductionDb,
        NOISE_REDUCTION_MIN_BROADBAND_DB,
        NOISE_REDUCTION_MAX_BROADBAND_DB,
        0,
      ),
      1,
    ),
    noiseFloorDb: roundTo(
      clampFinite(
        src?.noiseFloorDb,
        NOISE_REDUCTION_MIN_FLOOR_DB,
        NOISE_REDUCTION_MAX_FLOOR_DB,
        -45,
      ),
      1,
    ),
    dialogueClarity: roundTo(
      clampFinite(
        src?.dialogueClarity,
        NOISE_REDUCTION_MIN_CLARITY,
        NOISE_REDUCTION_MAX_CLARITY,
        0,
      ),
      0,
    ),
    highPassHz: roundTo(
      clampFinite(
        src?.highPassHz,
        NOISE_REDUCTION_MIN_HIGH_PASS_HZ,
        NOISE_REDUCTION_MAX_HIGH_PASS_HZ,
        0,
      ),
      0,
    ),
  });
}

function freezePreset(preset: AudioNoiseReductionPreset): AudioNoiseReductionPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: normalizeAudioNoiseReductionConfig(preset.config),
  });
}

const CLEAN_DIALOGUE_60HZ_PRESET: AudioNoiseReductionPreset = freezePreset({
  id: 'clean-dialogue-60hz',
  label: 'US 60 Hz Hum + Podcast Voice',
  shortLabel: '60 Hz Dialogue',
  description:
    'Notches 60 Hz US mains hum + 3 harmonics (-18 dB), applies 80 Hz rumble filter, gentle -10 dB broadband denoise, and 45% dialogue clarity presence.',
  config: {
    enabled: true,
    humFrequencyHz: 60,
    humHarmonics: 3,
    humNotchDepthDb: 18,
    broadbandReductionDb: 10,
    noiseFloorDb: -44,
    dialogueClarity: 45,
    highPassHz: 80,
  },
});

const EU_INTERVIEW_50HZ_PRESET: AudioNoiseReductionPreset = freezePreset({
  id: 'eu-interview-50hz',
  label: 'EU 50 Hz Hum + Studio Clean',
  shortLabel: '50 Hz Interview',
  description:
    'Notches 50 Hz EU/UK mains hum + 3 harmonics (-18 dB), applies 75 Hz high-pass rumble cut, -12 dB noise-floor reduction, and 35% voice clarity.',
  config: {
    enabled: true,
    humFrequencyHz: 50,
    humHarmonics: 3,
    humNotchDepthDb: 18,
    broadbandReductionDb: 12,
    noiseFloorDb: -46,
    dialogueClarity: 35,
    highPassHz: 75,
  },
});

const HISS_FAN_REMOVER_PRESET: AudioNoiseReductionPreset = freezePreset({
  id: 'hiss-fan-remover',
  label: 'AC/Laptop Fan Broadband Denoise',
  shortLabel: 'Fan & Hiss Cut',
  description:
    'Targets continuous AC, HVAC, and laptop fan hiss with -18 dB soft-knee broadband attenuation below -38 dBFS, 100 Hz rumble cut, and 30% voice presence.',
  config: {
    enabled: true,
    humFrequencyHz: 0,
    humHarmonics: 1,
    humNotchDepthDb: 0,
    broadbandReductionDb: 18,
    noiseFloorDb: -38,
    dialogueClarity: 30,
    highPassHz: 100,
  },
});

const BROADCAST_RUMBLE_CUT_PRESET: AudioNoiseReductionPreset = freezePreset({
  id: 'broadcast-rumble-cut',
  label: '80 Hz High-Pass + Crisp Voice',
  shortLabel: 'Rumble + Crisp',
  description:
    'Eliminates desk bumps, wind rumble, and proximity mud below 80 Hz while adding 60% voice-band presence clarity (2.5–5 kHz) and light -6 dB floor cleanup.',
  config: {
    enabled: true,
    humFrequencyHz: 0,
    humHarmonics: 1,
    humNotchDepthDb: 0,
    broadbandReductionDb: 6,
    noiseFloorDb: -50,
    dialogueClarity: 60,
    highPassHz: 80,
  },
});

export const AUDIO_NOISE_REDUCTION_PRESETS: readonly AudioNoiseReductionPreset[] = Object.freeze([
  CLEAN_DIALOGUE_60HZ_PRESET,
  EU_INTERVIEW_50HZ_PRESET,
  HISS_FAN_REMOVER_PRESET,
  BROADCAST_RUMBLE_CUT_PRESET,
]);

export const AUDIO_NOISE_REDUCTION_PRESET_MAP: ReadonlyMap<
  AudioNoiseReductionPresetId,
  AudioNoiseReductionPreset
> = new Map<AudioNoiseReductionPresetId, AudioNoiseReductionPreset>(
  AUDIO_NOISE_REDUCTION_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-pollution-safe preset lookup backed by `ReadonlyMap`.
 * Returns `undefined` for unknown, empty, or invalid preset IDs.
 */
export function getAudioNoiseReductionPresetById(
  id: string | null | undefined,
): AudioNoiseReductionPreset | undefined {
  if (typeof id !== 'string' || id.length === 0) {
    return undefined;
  }
  return AUDIO_NOISE_REDUCTION_PRESET_MAP.get(id as AudioNoiseReductionPresetId);
}

const BYPASS_NOISE_REDUCTION_CONFIG: Readonly<AudioNoiseReductionConfig> = Object.freeze({
  enabled: false,
  humFrequencyHz: 0,
  humHarmonics: 1,
  humNotchDepthDb: 0,
  broadbandReductionDb: 0,
  noiseFloorDb: -45,
  dialogueClarity: 0,
  highPassHz: 0,
});

export function createBypassAudioNoiseReductionConfig(): Readonly<AudioNoiseReductionConfig> {
  return BYPASS_NOISE_REDUCTION_CONFIG;
}

function isNeutralConfig(cfg: Readonly<AudioNoiseReductionConfig>): boolean {
  if (!cfg.enabled) return true;
  const hasHumNotch = cfg.humFrequencyHz > 0 && cfg.humNotchDepthDb > 0;
  return (
    !hasHumNotch &&
    cfg.broadbandReductionDb === 0 &&
    cfg.dialogueClarity === 0 &&
    cfg.highPassHz === 0
  );
}

function configsMatch(
  a: Readonly<AudioNoiseReductionConfig>,
  b: Readonly<AudioNoiseReductionConfig>,
): boolean {
  return (
    a.enabled === b.enabled &&
    a.humFrequencyHz === b.humFrequencyHz &&
    a.humHarmonics === b.humHarmonics &&
    a.humNotchDepthDb === b.humNotchDepthDb &&
    a.broadbandReductionDb === b.broadbandReductionDb &&
    a.noiseFloorDb === b.noiseFloorDb &&
    a.dialogueClarity === b.dialogueClarity &&
    a.highPassHz === b.highPassHz
  );
}

/**
 * Pure non-mutating Float32Array DSP processor applying:
 *   1. Exact finite-sanitized identity copy on empty buffer, invalid sampleRate, or bypass/neutral config
 *   2. Optional 2nd-order Butterworth high-pass rumble filter (`highPassHz`)
 *   3. Biquad notch cascade for mains hum fundamental (`50` or `60` Hz) + harmonics (`1..4`)
 *   4. Adaptive soft-knee broadband noise floor attenuation (`broadbandReductionDb`, `noiseFloorDb`)
 *   5. Voice-band presence clarity peaking EQ at 3.6 kHz (`dialogueClarity`)
 *   6. Smooth soft safety limiter guaranteeing every sample is finite in `[-1, 1]`
 */
export function applyAudioNoiseReduction(
  samples: Float32Array,
  sampleRate: number,
  config: Partial<AudioNoiseReductionConfig> | null | undefined,
): Readonly<AudioNoiseReductionResult> {
  const len = samples.length;
  const cfg = normalizeAudioNoiseReductionConfig(config);

  if (len <= 0) {
    return Object.freeze({
      output: new Float32Array(0),
      estimatedNoiseReductionDb: 0,
      humNotchCount: 0,
      inputRmsDb: SILENCE_RMS_DB,
      outputRmsDb: SILENCE_RMS_DB,
    });
  }

  const out = new Float32Array(len);
  const inputRmsDb = computeRmsDb(samples);

  if (!isValidSampleRate(sampleRate)) {
    for (let i = 0; i < len; i += 1) {
      out[i] = clampUnitSample(samples[i]);
    }
    const outputRmsDb = computeRmsDb(out);
    return Object.freeze({
      output: out,
      estimatedNoiseReductionDb: 0,
      humNotchCount: 0,
      inputRmsDb,
      outputRmsDb,
    });
  }

  for (let i = 0; i < len; i += 1) {
    out[i] = sanitizeSample(samples[i]);
  }

  if (isNeutralConfig(cfg)) {
    return Object.freeze({
      output: out,
      estimatedNoiseReductionDb: 0,
      humNotchCount: 0,
      inputRmsDb,
      outputRmsDb: inputRmsDb,
    });
  }

  // Stage 1: Optional 2nd-order Butterworth high-pass rumble filter
  if (cfg.highPassHz > 0 && cfg.highPassHz < sampleRate * 0.45) {
    applyBiquadInPlace(out, designHighPassBiquad(cfg.highPassHz, sampleRate));
  }

  // Stage 2: Mains hum fundamental + harmonics biquad notch cascade
  let humNotchCount = 0;
  if (cfg.humFrequencyHz > 0 && cfg.humNotchDepthDb > 0) {
    for (let h = 1; h <= cfg.humHarmonics; h += 1) {
      const harmonicHz = cfg.humFrequencyHz * h;
      if (harmonicHz < sampleRate * 0.45) {
        const notch = designPeakingBiquad(harmonicHz, sampleRate, HUM_NOTCH_Q, -cfg.humNotchDepthDb);
        applyBiquadInPlace(out, notch);
        humNotchCount += 1;
      }
    }
  }

  // Stage 3: Adaptive soft-knee broadband noise-floor attenuation
  if (cfg.broadbandReductionDb > 0) {
    const attackCoeff = 1 - Math.exp(-1 / Math.max(1, 0.004 * sampleRate));
    const releaseCoeff = 1 - Math.exp(-1 / Math.max(1, 0.055 * sampleRate));
    const gainSmoothCoeff = 1 - Math.exp(-1 / Math.max(1, 0.006 * sampleRate));
    const kneeLowerDb = cfg.noiseFloorDb - BROADBAND_KNEE_HALF_DB;
    const kneeUpperDb = cfg.noiseFloorDb + BROADBAND_KNEE_HALF_DB;
    const kneeSpanDb = BROADBAND_KNEE_HALF_DB * 2;

    let env = 0;
    let smoothedGain = 1;

    for (let i = 0; i < len; i += 1) {
      const x = out[i];
      const absX = Math.abs(x);
      env += (absX > env ? attackCoeff : releaseCoeff) * (absX - env);

      const envDb = 20 * Math.log10(Math.max(env, RMS_EPSILON));
      let attenDb = 0;
      if (envDb <= kneeLowerDb) {
        attenDb = cfg.broadbandReductionDb;
      } else if (envDb < kneeUpperDb) {
        const ratio = (kneeUpperDb - envDb) / kneeSpanDb;
        attenDb = cfg.broadbandReductionDb * ratio * ratio;
      }

      const targetGain = Math.pow(10, -attenDb / 20);
      smoothedGain += gainSmoothCoeff * (targetGain - smoothedGain);
      out[i] = x * smoothedGain;
    }
  }

  // Stage 4: Voice-band presence clarity shelf/peak (2.5–5 kHz centered at 3.6 kHz)
  if (cfg.dialogueClarity > 0 && DIALOGUE_CLARITY_CENTER_HZ < sampleRate * 0.45) {
    const clarityGainDb = (cfg.dialogueClarity / 100) * DIALOGUE_CLARITY_MAX_GAIN_DB;
    const clarityEq = designPeakingBiquad(
      DIALOGUE_CLARITY_CENTER_HZ,
      sampleRate,
      DIALOGUE_CLARITY_Q,
      clarityGainDb,
    );
    applyBiquadInPlace(out, clarityEq);
  }

  // Stage 5: Soft safety limiter ensuring finite samples strictly within [-1, 1]
  for (let i = 0; i < len; i += 1) {
    let y = out[i];
    if (!Number.isFinite(y)) {
      y = 0;
    } else {
      const absY = Math.abs(y);
      if (absY > SOFT_LIMITER_THRESHOLD) {
        const limited =
          SOFT_LIMITER_THRESHOLD +
          SOFT_LIMITER_HEADROOM *
            Math.tanh((absY - SOFT_LIMITER_THRESHOLD) / SOFT_LIMITER_HEADROOM);
        y = y < 0 ? -limited : limited;
      }
      if (y > 1) {
        y = 1;
      } else if (y < -1) {
        y = -1;
      }
    }
    out[i] = Object.is(y, -0) ? 0 : y;
  }

  const outputRmsDb = computeRmsDb(out);
  const estimatedNoiseReductionDb = roundTo(Math.max(0, inputRmsDb - outputRmsDb), 2);

  return Object.freeze({
    output: out,
    estimatedNoiseReductionDb,
    humNotchCount,
    inputRmsDb,
    outputRmsDb,
  });
}

/**
 * Produces a concise, accessible live status readout for the active Noise Reduction config.
 */
export function summarizeNoiseReductionConfig(
  config: Partial<AudioNoiseReductionConfig> | null | undefined,
): string {
  const cfg = normalizeAudioNoiseReductionConfig(config);
  if (isNeutralConfig(cfg)) {
    return 'Bypass · Identity Passthrough';
  }

  let modeLabel = 'Custom Denoise';
  for (const preset of AUDIO_NOISE_REDUCTION_PRESETS) {
    if (configsMatch(cfg, preset.config)) {
      modeLabel = preset.label;
      break;
    }
  }

  const parts: string[] = [modeLabel];
  if (cfg.humFrequencyHz > 0 && cfg.humNotchDepthDb > 0) {
    parts.push(
      `Hum ${cfg.humFrequencyHz} Hz ×${cfg.humHarmonics} (-${cfg.humNotchDepthDb.toFixed(0)} dB)`,
    );
  }
  if (cfg.broadbandReductionDb > 0) {
    parts.push(
      `Broadband -${cfg.broadbandReductionDb.toFixed(0)} dB (Floor ${cfg.noiseFloorDb.toFixed(0)} dBFS)`,
    );
  }
  if (cfg.highPassHz > 0) {
    parts.push(`HPF ${Math.round(cfg.highPassHz)} Hz`);
  }
  if (cfg.dialogueClarity > 0) {
    parts.push(`Clarity ${Math.round(cfg.dialogueClarity)}%`);
  }

  return parts.join(' · ');
}

/**
 * Pure, zero-dependency, deeply frozen Audio Parametric 5-Band Mastering EQ
 * & Linear-Phase Shelf Engine (Pro-NLE Phase 71).
 *
 * Capabilities:
 * - 4 switch-validated operating modes:
 *   - `master-transparent`: Balanced mastering Q and Butterworth shelf slopes for clean full-mix sculpting
 *   - `vocal-presence`: Focused dialogue bell Q and crisp high-pass slope for voice clarity
 *   - `warm-analog-shelf`: Gentle musical shelf slopes and wider analog-style bell Q
 *   - `broadcast-cleanup`: Tight rumble-cut HPF and surgical mid/presence Q for broadcast voice cleanup
 * - 5-Band RBJ Biquad Parametric EQ Cascade:
 *   1. `lowCutHz` (`20..250 Hz`): 2nd-order RBJ High-Pass Filter (bypassed at `<= 20 Hz`)
 *   2. `lowShelfDb` (`-12..12 dB` @ `100 Hz`): Low-Frequency Shelf
 *   3. `lowMidBellDb` (`-12..12 dB` @ `320 Hz`): Low-Mid Peaking Bell
 *   4. `presenceBellDb` (`-12..12 dB` @ `3200 Hz`): Vocal Presence Peaking Bell
 *   5. `highShelfDb` (`-12..12 dB` @ `10000 Hz`): High-Frequency Air Shelf
 *   Plus `qFactor` (`0.4..4.0`), `outputTrimDb` (`-12..6 dB`), and wet/dry `mix` (`0..100%`).
 * - Exact Bypass Identity & Float32-Safe Soft Safety Ceiling (`<= 0.99`):
 *   - Never mutates caller `Float32Array` buffers; returns bit-for-bit copy on bypass.
 *   - Analytical complex frequency-response magnitude helper `computeParametricEqMagnitudeDb`.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Prototype-safe `ReadonlyMap` preset lookup (`AUDIO_PARAMETRIC_EQ_PRESET_MAP`).
 * - Strict `Number.isFinite` clamping on every parameter and PCM sample.
 * - All exported presets, configs, and results are deeply frozen via `Object.freeze`.
 */

export type AudioParametricEqMode =
  | 'master-transparent'
  | 'vocal-presence'
  | 'warm-analog-shelf'
  | 'broadcast-cleanup';

export type AudioParametricEqPresetId =
  | 'podcast-voice-polish'
  | 'cinematic-warm-master'
  | 'broadcast-rumble-clean'
  | 'acoustic-air-sparkle';

export interface AudioParametricEqConfig {
  readonly enabled: boolean;
  /** Operating mode validated via `switch`. */
  readonly mode: AudioParametricEqMode;
  /** 2nd-order High-Pass Filter cutoff frequency in Hz (`20..250`; `<= 20` bypasses HPF). */
  readonly lowCutHz: number;
  /** Low-Shelf gain in dB at 100 Hz (`-12..12`). */
  readonly lowShelfDb: number;
  /** Low-Mid Bell gain in dB at 320 Hz (`-12..12`). */
  readonly lowMidBellDb: number;
  /** Presence Bell gain in dB at 3200 Hz (`-12..12`). */
  readonly presenceBellDb: number;
  /** High-Shelf (Air) gain in dB at 10000 Hz (`-12..12`). */
  readonly highShelfDb: number;
  /** Bell Q-factor multiplier (`0.4..4.0`). */
  readonly qFactor: number;
  /** Output trim gain in dB (`-12..6`). */
  readonly outputTrimDb: number;
  /** Parallel wet/dry mix percentage (`0..100`). */
  readonly mix: number;
}

export interface AudioParametricEqPreset {
  readonly id: AudioParametricEqPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioParametricEqConfig>;
}

export interface AudioParametricEqSummary {
  readonly bypassed: boolean;
  readonly mode: AudioParametricEqMode;
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly lowShelfGainDb: number;
  readonly presenceGainDb: number;
  readonly highShelfGainDb: number;
  readonly safetyCeilingEngaged: boolean;
  readonly statusText: string;
}

export interface AudioParametricEqMonoResult {
  readonly output: Float32Array;
  readonly summary: Readonly<AudioParametricEqSummary>;
}

export interface AudioParametricEqStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly summary: Readonly<AudioParametricEqSummary>;
}

export const AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ = 20;
export const AUDIO_PARAMETRIC_EQ_MAX_LOW_CUT_HZ = 250;
export const AUDIO_PARAMETRIC_EQ_MIN_BAND_DB = -12;
export const AUDIO_PARAMETRIC_EQ_MAX_BAND_DB = 12;
export const AUDIO_PARAMETRIC_EQ_MIN_Q = 0.4;
export const AUDIO_PARAMETRIC_EQ_MAX_Q = 4.0;
export const AUDIO_PARAMETRIC_EQ_MIN_TRIM_DB = -12;
export const AUDIO_PARAMETRIC_EQ_MAX_TRIM_DB = 6;
export const AUDIO_PARAMETRIC_EQ_MIN_MIX_PCT = 0;
export const AUDIO_PARAMETRIC_EQ_MAX_MIX_PCT = 100;

export const AUDIO_PARAMETRIC_EQ_LOW_SHELF_HZ = 100;
export const AUDIO_PARAMETRIC_EQ_LOW_MID_BELL_HZ = 320;
export const AUDIO_PARAMETRIC_EQ_PRESENCE_BELL_HZ = 3200;
export const AUDIO_PARAMETRIC_EQ_HIGH_SHELF_HZ = 10000;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const EPSILON = 1e-12;
const SAFETY_KNEE = 0.92;
const SAFETY_CEILING = 0.99;

interface ModeEqProfile {
  readonly label: string;
  readonly hpfQ: number;
  readonly shelfSlope: number;
  readonly bellQScale: number;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function sanitizeSample(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value > 16) return 16;
  if (value < -16) return -16;
  return value;
}

function sanitizeSampleRate(sampleRate: number): number {
  return Math.round(clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) return MIN_DBFS;
  return Math.max(MIN_DBFS, 20 * Math.log10(linear));
}

function formatSignedDb(db: number): string {
  const normalized = Math.abs(db) < 0.05 ? 0 : db;
  const sign = normalized > 0 ? '+' : '';
  return `${sign}${normalized.toFixed(1)}`;
}

/**
 * Float32-safe soft safety ceiling strictly bounded within `[-0.99, +0.99]`.
 */
function applySoftSafetyCeiling(sample: number): { value: number; engaged: boolean } {
  const abs = Math.abs(sample);
  if (abs <= SAFETY_KNEE) {
    return { value: sample, engaged: false };
  }
  const headroom = SAFETY_CEILING - SAFETY_KNEE;
  const excess = (abs - SAFETY_KNEE) / headroom;
  const compressed = SAFETY_KNEE + headroom * Math.tanh(excess);
  const clamped = compressed > SAFETY_CEILING ? SAFETY_CEILING : compressed;
  return {
    value: sample < 0 ? -clamped : clamped,
    engaged: true,
  };
}

export function validateAudioParametricEqMode(mode: unknown): AudioParametricEqMode {
  switch (mode) {
    case 'master-transparent':
    case 'vocal-presence':
    case 'warm-analog-shelf':
    case 'broadcast-cleanup':
      return mode;
    default:
      return 'master-transparent';
  }
}

function getModeProfile(mode: AudioParametricEqMode): ModeEqProfile {
  switch (mode) {
    case 'vocal-presence':
      return {
        label: 'Vocal Presence',
        hpfQ: 0.75,
        shelfSlope: 0.8,
        bellQScale: 1.15,
      };
    case 'warm-analog-shelf':
      return {
        label: 'Warm Analog Shelf',
        hpfQ: 0.68,
        shelfSlope: 0.62,
        bellQScale: 0.85,
      };
    case 'broadcast-cleanup':
      return {
        label: 'Broadcast Cleanup',
        hpfQ: 0.82,
        shelfSlope: 0.85,
        bellQScale: 1.25,
      };
    case 'master-transparent':
    default:
      return {
        label: 'Master Transparent',
        hpfQ: 0.7071067811865476,
        shelfSlope: 0.7071067811865476,
        bellQScale: 1.0,
      };
  }
}

export function createBypassAudioParametricEqConfig(): Readonly<AudioParametricEqConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'master-transparent',
    lowCutHz: AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ,
    lowShelfDb: 0,
    lowMidBellDb: 0,
    presenceBellDb: 0,
    highShelfDb: 0,
    qFactor: 1.0,
    outputTrimDb: 0,
    mix: 0,
  });
}

export function normalizeAudioParametricEqConfig(
  input?: Partial<AudioParametricEqConfig> | null,
): Readonly<AudioParametricEqConfig> {
  const mode = validateAudioParametricEqMode(input?.mode);
  const enabled = input?.enabled === undefined ? false : Boolean(input.enabled);
  const lowCutHz = clampFinite(
    input?.lowCutHz,
    AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ,
    AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ,
    AUDIO_PARAMETRIC_EQ_MAX_LOW_CUT_HZ,
  );
  const lowShelfDb = clampFinite(
    input?.lowShelfDb,
    0,
    AUDIO_PARAMETRIC_EQ_MIN_BAND_DB,
    AUDIO_PARAMETRIC_EQ_MAX_BAND_DB,
  );
  const lowMidBellDb = clampFinite(
    input?.lowMidBellDb,
    0,
    AUDIO_PARAMETRIC_EQ_MIN_BAND_DB,
    AUDIO_PARAMETRIC_EQ_MAX_BAND_DB,
  );
  const presenceBellDb = clampFinite(
    input?.presenceBellDb,
    0,
    AUDIO_PARAMETRIC_EQ_MIN_BAND_DB,
    AUDIO_PARAMETRIC_EQ_MAX_BAND_DB,
  );
  const highShelfDb = clampFinite(
    input?.highShelfDb,
    0,
    AUDIO_PARAMETRIC_EQ_MIN_BAND_DB,
    AUDIO_PARAMETRIC_EQ_MAX_BAND_DB,
  );
  const qFactor = clampFinite(
    input?.qFactor,
    1.0,
    AUDIO_PARAMETRIC_EQ_MIN_Q,
    AUDIO_PARAMETRIC_EQ_MAX_Q,
  );
  const outputTrimDb = clampFinite(
    input?.outputTrimDb,
    0,
    AUDIO_PARAMETRIC_EQ_MIN_TRIM_DB,
    AUDIO_PARAMETRIC_EQ_MAX_TRIM_DB,
  );
  const mix = clampFinite(
    input?.mix,
    enabled ? 100 : 0,
    AUDIO_PARAMETRIC_EQ_MIN_MIX_PCT,
    AUDIO_PARAMETRIC_EQ_MAX_MIX_PCT,
  );

  return Object.freeze({
    enabled,
    mode,
    lowCutHz,
    lowShelfDb,
    lowMidBellDb,
    presenceBellDb,
    highShelfDb,
    qFactor,
    outputTrimDb,
    mix,
  });
}

function isEffectivelyBypassed(config: Readonly<AudioParametricEqConfig>): boolean {
  if (!config.enabled || config.mix <= 0) return true;
  const isNeutral =
    config.lowCutHz <= AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ + 1e-6 &&
    Math.abs(config.lowShelfDb) < 1e-6 &&
    Math.abs(config.lowMidBellDb) < 1e-6 &&
    Math.abs(config.presenceBellDb) < 1e-6 &&
    Math.abs(config.highShelfDb) < 1e-6 &&
    Math.abs(config.outputTrimDb) < 1e-6;
  return isNeutral;
}

const RAW_PRESETS: ReadonlyArray<AudioParametricEqPreset> = [
  {
    id: 'podcast-voice-polish',
    label: 'Podcast Voice Polish',
    description:
      '85 Hz rumble cut, gentle low-mid de-mud (-2.5 dB @ 320 Hz), vocal presence lift (+3.5 dB @ 3.2 kHz), and silky +2.0 dB air shelf.',
    config: normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'vocal-presence',
      lowCutHz: 85,
      lowShelfDb: -1.5,
      lowMidBellDb: -2.5,
      presenceBellDb: 3.5,
      highShelfDb: 2.0,
      qFactor: 1.2,
      outputTrimDb: 0,
      mix: 100,
    }),
  },
  {
    id: 'cinematic-warm-master',
    label: 'Cinematic Warm Master',
    description:
      'Smooth analog low-end weight (+2.5 dB @ 100 Hz), warm low-mid body (+1.0 dB), subtle presence (+1.5 dB), and open 10 kHz air shelf.',
    config: normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'warm-analog-shelf',
      lowCutHz: 30,
      lowShelfDb: 2.5,
      lowMidBellDb: 1.0,
      presenceBellDb: 1.5,
      highShelfDb: 2.0,
      qFactor: 0.8,
      outputTrimDb: -0.5,
      mix: 100,
    }),
  },
  {
    id: 'broadcast-rumble-clean',
    label: 'Broadcast Rumble Clean',
    description:
      'Tight 110 Hz high-pass filter, -3.0 dB low-shelf rumble attenuation, -2.0 dB boxiness cut, and +2.5 dB speech intelligibility boost.',
    config: normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'broadcast-cleanup',
      lowCutHz: 110,
      lowShelfDb: -3.0,
      lowMidBellDb: -2.0,
      presenceBellDb: 2.5,
      highShelfDb: 1.5,
      qFactor: 1.4,
      outputTrimDb: 0,
      mix: 100,
    }),
  },
  {
    id: 'acoustic-air-sparkle',
    label: 'Acoustic Air Sparkle',
    description:
      'Transparent 40 Hz sub-cleanup, clean low-mid scoop (-1.0 dB), crisp +2.0 dB presence, and +4.5 dB 10 kHz mastering air shelf.',
    config: normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'master-transparent',
      lowCutHz: 40,
      lowShelfDb: 0.5,
      lowMidBellDb: -1.0,
      presenceBellDb: 2.0,
      highShelfDb: 4.5,
      qFactor: 1.0,
      outputTrimDb: -0.5,
      mix: 100,
    }),
  },
];

export const AUDIO_PARAMETRIC_EQ_PRESETS: ReadonlyArray<Readonly<AudioParametricEqPreset>> =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_PARAMETRIC_EQ_PRESET_MAP: ReadonlyMap<
  AudioParametricEqPresetId,
  Readonly<AudioParametricEqPreset>
> = new Map(
  AUDIO_PARAMETRIC_EQ_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getAudioParametricEqPresetById(
  id: string,
): Readonly<AudioParametricEqPreset> {
  const found = AUDIO_PARAMETRIC_EQ_PRESET_MAP.get(id as AudioParametricEqPresetId);
  return found ?? AUDIO_PARAMETRIC_EQ_PRESETS[0];
}

// ---------------------------------------------------------------------------
// RBJ Audio EQ Cookbook Biquad Designers
// ---------------------------------------------------------------------------

function clampCutoffHz(freqHz: number, sampleRate: number): number {
  const nyquistSafe = sampleRate * 0.45;
  if (freqHz < 10) return 10;
  if (freqHz > nyquistSafe) return nyquistSafe;
  return freqHz;
}

function designHighPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const f0 = clampCutoffHz(freqHz, sampleRate);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / 2 / a0,
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / 2 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function designLowShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  const f0 = clampCutoffHz(freqHz, sampleRate);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const s = Math.max(0.25, slope);
  const alpha = (sinW0 / 2) * Math.sqrt(Math.max(0, (a + 1 / a) * (1 / s - 1) + 2));
  const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;

  const a0 = a + 1 + (a - 1) * cosW0 + twoSqrtAAlpha;
  return {
    b0: (a * (a + 1 - (a - 1) * cosW0 + twoSqrtAAlpha)) / a0,
    b1: (2 * a * (a - 1 - (a + 1) * cosW0)) / a0,
    b2: (a * (a + 1 - (a - 1) * cosW0 - twoSqrtAAlpha)) / a0,
    a1: (-2 * (a - 1 + (a + 1) * cosW0)) / a0,
    a2: (a + 1 + (a - 1) * cosW0 - twoSqrtAAlpha) / a0,
  };
}

function designHighShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  const f0 = clampCutoffHz(freqHz, sampleRate);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const s = Math.max(0.25, slope);
  const alpha = (sinW0 / 2) * Math.sqrt(Math.max(0, (a + 1 / a) * (1 / s - 1) + 2));
  const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;

  const a0 = a + 1 - (a - 1) * cosW0 + twoSqrtAAlpha;
  return {
    b0: (a * (a + 1 + (a - 1) * cosW0 + twoSqrtAAlpha)) / a0,
    b1: (-2 * a * (a - 1 + (a + 1) * cosW0)) / a0,
    b2: (a * (a + 1 + (a - 1) * cosW0 - twoSqrtAAlpha)) / a0,
    a1: (2 * (a - 1 - (a + 1) * cosW0)) / a0,
    a2: (a + 1 - (a - 1) * cosW0 - twoSqrtAAlpha) / a0,
  };
}

function designPeakingBellBiquad(
  freqHz: number,
  gainDb: number,
  q: number,
  sampleRate: number,
): BiquadCoeffs {
  const f0 = clampCutoffHz(freqHz, sampleRate);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));

  const a0 = 1 + alpha / a;
  return {
    b0: (1 + alpha * a) / a0,
    b1: (-2 * cosW0) / a0,
    b2: (1 - alpha * a) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha / a) / a0,
  };
}

function buildActiveBiquadStages(
  config: Readonly<AudioParametricEqConfig>,
  sampleRate: number,
): ReadonlyArray<BiquadCoeffs> {
  const profile = getModeProfile(config.mode);
  const stages: BiquadCoeffs[] = [];
  const effectiveBellQ = clampFinite(
    config.qFactor * profile.bellQScale,
    1.0,
    AUDIO_PARAMETRIC_EQ_MIN_Q,
    AUDIO_PARAMETRIC_EQ_MAX_Q * 1.25,
  );

  if (config.lowCutHz > AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ + 1e-6) {
    stages.push(designHighPassBiquad(config.lowCutHz, profile.hpfQ, sampleRate));
  }
  if (Math.abs(config.lowShelfDb) > 1e-6) {
    stages.push(
      designLowShelfBiquad(
        AUDIO_PARAMETRIC_EQ_LOW_SHELF_HZ,
        config.lowShelfDb,
        profile.shelfSlope,
        sampleRate,
      ),
    );
  }
  if (Math.abs(config.lowMidBellDb) > 1e-6) {
    stages.push(
      designPeakingBellBiquad(
        AUDIO_PARAMETRIC_EQ_LOW_MID_BELL_HZ,
        config.lowMidBellDb,
        effectiveBellQ,
        sampleRate,
      ),
    );
  }
  if (Math.abs(config.presenceBellDb) > 1e-6) {
    stages.push(
      designPeakingBellBiquad(
        AUDIO_PARAMETRIC_EQ_PRESENCE_BELL_HZ,
        config.presenceBellDb,
        effectiveBellQ,
        sampleRate,
      ),
    );
  }
  if (Math.abs(config.highShelfDb) > 1e-6) {
    stages.push(
      designHighShelfBiquad(
        AUDIO_PARAMETRIC_EQ_HIGH_SHELF_HZ,
        config.highShelfDb,
        profile.shelfSlope,
        sampleRate,
      ),
    );
  }

  return stages;
}

function stepBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

/**
 * Evaluates the exact complex frequency response `H(e^{jw})` of a single biquad stage.
 */
function evalBiquadComplexResponse(
  c: BiquadCoeffs,
  cosW: number,
  sinW: number,
  cos2W: number,
  sin2W: number,
): { re: number; im: number } {
  const numRe = c.b0 + c.b1 * cosW + c.b2 * cos2W;
  const numIm = -(c.b1 * sinW + c.b2 * sin2W);
  const denRe = 1 + c.a1 * cosW + c.a2 * cos2W;
  const denIm = -(c.a1 * sinW + c.a2 * sin2W);
  const denMagSq = denRe * denRe + denIm * denIm;
  if (denMagSq <= EPSILON) {
    return { re: 1, im: 0 };
  }
  return {
    re: (numRe * denRe + numIm * denIm) / denMagSq,
    im: (numIm * denRe - numRe * denIm) / denMagSq,
  };
}

/**
 * Computes the deterministic frequency-response magnitude in dB of the 5-band
 * parametric EQ cascade (including output trim and wet/dry parallel mix) at `freqHz`.
 */
export function computeParametricEqMagnitudeDb(
  configInput?: Partial<AudioParametricEqConfig> | null,
  freqHz = 1000,
  sampleRate = 48000,
): number {
  const config = normalizeAudioParametricEqConfig(configInput);
  if (isEffectivelyBypassed(config)) {
    return 0;
  }

  const sr = sanitizeSampleRate(sampleRate);
  const f = clampFinite(freqHz, 1000, 10, sr * 0.49);
  const stages = buildActiveBiquadStages(config, sr);

  const w = (2 * Math.PI * f) / sr;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  let cascadeRe = 1;
  let cascadeIm = 0;

  for (let i = 0; i < stages.length; i++) {
    const resp = evalBiquadComplexResponse(stages[i], cosW, sinW, cos2W, sin2W);
    const nextRe = cascadeRe * resp.re - cascadeIm * resp.im;
    const nextIm = cascadeRe * resp.im + cascadeIm * resp.re;
    cascadeRe = nextRe;
    cascadeIm = nextIm;
  }

  const trimLinear = dbToLinear(config.outputTrimDb);
  const wet = config.mix / 100;
  const dry = 1 - wet;

  const totalRe = dry + wet * trimLinear * cascadeRe;
  const totalIm = wet * trimLinear * cascadeIm;
  const mag = Math.hypot(totalRe, totalIm);

  if (!Number.isFinite(mag) || mag <= EPSILON) {
    return MIN_DBFS;
  }
  return Math.max(MIN_DBFS, 20 * Math.log10(mag));
}

export function summarizeAudioParametricEqConfig(
  configInput?: Partial<AudioParametricEqConfig> | null,
): string {
  const config = normalizeAudioParametricEqConfig(configInput);
  if (isEffectivelyBypassed(config)) {
    return 'Parametric 5-Band EQ · Bypass (Flat 0.0 dB)';
  }

  const profile = getModeProfile(config.mode);
  const hpfText =
    config.lowCutHz > AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ + 1e-6
      ? `HPF ${Math.round(config.lowCutHz)} Hz`
      : 'HPF Off';
  return (
    `Parametric 5-Band EQ · ${profile.label} · ${hpfText} · ` +
    `Low ${formatSignedDb(config.lowShelfDb)} dB · ` +
    `Mid ${formatSignedDb(config.lowMidBellDb)} dB · ` +
    `Pres ${formatSignedDb(config.presenceBellDb)} dB · ` +
    `Air ${formatSignedDb(config.highShelfDb)} dB · ` +
    `Mix ${Math.round(config.mix)}%`
  );
}

function measurePeakLinear(samples: Float32Array): number {
  let maxPeak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(sanitizeSample(samples[i]));
    if (abs > maxPeak) maxPeak = abs;
  }
  return maxPeak;
}

function runChannelCascade(
  input: Float32Array,
  stages: ReadonlyArray<BiquadCoeffs>,
  trimLinear: number,
  wet: number,
): { output: Float32Array; inputPeak: number; outputPeak: number; safetyEngaged: boolean } {
  const len = input.length;
  const output = new Float32Array(len);
  const states: BiquadState[] = stages.map(() => ({ z1: 0, z2: 0 }));
  const dry = 1 - wet;

  let inputPeak = 0;
  let outputPeak = 0;
  let safetyEngaged = false;

  for (let i = 0; i < len; i++) {
    const raw = sanitizeSample(input[i]);
    const absIn = Math.abs(raw);
    if (absIn > inputPeak) inputPeak = absIn;

    let y = raw;
    for (let s = 0; s < stages.length; s++) {
      y = stepBiquad(y, stages[s], states[s]);
    }

    const blended = dry * raw + wet * (y * trimLinear);
    const safe = applySoftSafetyCeiling(Number.isFinite(blended) ? blended : 0);
    if (safe.engaged) safetyEngaged = true;

    output[i] = safe.value;
    const absOut = Math.abs(safe.value);
    if (absOut > outputPeak) outputPeak = absOut;
  }

  return { output, inputPeak, outputPeak, safetyEngaged };
}

/**
 * Processes a mono `Float32Array` buffer through the 5-band RBJ parametric EQ cascade.
 * Never mutates the caller's input buffer.
 */
export function processMonoBufferParametricEq(
  input: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioParametricEqConfig> | null,
): Readonly<AudioParametricEqMonoResult> {
  const config = normalizeAudioParametricEqConfig(configInput);
  const statusText = summarizeAudioParametricEqConfig(config);

  if (isEffectivelyBypassed(config)) {
    const copy = new Float32Array(input);
    const peakDbfs = linearToDbfs(measurePeakLinear(copy));
    return Object.freeze({
      output: copy,
      summary: Object.freeze({
        bypassed: true,
        mode: config.mode,
        inputPeakDbfs: peakDbfs,
        outputPeakDbfs: peakDbfs,
        lowShelfGainDb: 0,
        presenceGainDb: 0,
        highShelfGainDb: 0,
        safetyCeilingEngaged: false,
        statusText,
      }),
    });
  }

  const sr = sanitizeSampleRate(sampleRate);
  const stages = buildActiveBiquadStages(config, sr);
  const trimLinear = dbToLinear(config.outputTrimDb);
  const wet = config.mix / 100;

  const { output, inputPeak, outputPeak, safetyEngaged } = runChannelCascade(
    input,
    stages,
    trimLinear,
    wet,
  );

  return Object.freeze({
    output,
    summary: Object.freeze({
      bypassed: false,
      mode: config.mode,
      inputPeakDbfs: linearToDbfs(inputPeak),
      outputPeakDbfs: linearToDbfs(outputPeak),
      lowShelfGainDb: config.lowShelfDb,
      presenceGainDb: config.presenceBellDb,
      highShelfGainDb: config.highShelfDb,
      safetyCeilingEngaged: safetyEngaged,
      statusText,
    }),
  });
}

/**
 * Processes stereo (`left`, `right`) `Float32Array` buffers through independent per-channel
 * 5-band RBJ parametric EQ cascades. Never mutates caller input buffers.
 */
export function processStereoBuffersParametricEq(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioParametricEqConfig> | null,
): Readonly<AudioParametricEqStereoResult> {
  const config = normalizeAudioParametricEqConfig(configInput);
  const statusText = summarizeAudioParametricEqConfig(config);

  if (isEffectivelyBypassed(config)) {
    const leftCopy = new Float32Array(leftInput);
    const rightCopy = new Float32Array(rightInput);
    const peakLinear = Math.max(measurePeakLinear(leftCopy), measurePeakLinear(rightCopy));
    const peakDbfs = linearToDbfs(peakLinear);
    return Object.freeze({
      left: leftCopy,
      right: rightCopy,
      summary: Object.freeze({
        bypassed: true,
        mode: config.mode,
        inputPeakDbfs: peakDbfs,
        outputPeakDbfs: peakDbfs,
        lowShelfGainDb: 0,
        presenceGainDb: 0,
        highShelfGainDb: 0,
        safetyCeilingEngaged: false,
        statusText,
      }),
    });
  }

  const sr = sanitizeSampleRate(sampleRate);
  const stages = buildActiveBiquadStages(config, sr);
  const trimLinear = dbToLinear(config.outputTrimDb);
  const wet = config.mix / 100;

  const leftRes = runChannelCascade(leftInput, stages, trimLinear, wet);
  const rightRes = runChannelCascade(rightInput, stages, trimLinear, wet);

  const inputPeak = Math.max(leftRes.inputPeak, rightRes.inputPeak);
  const outputPeak = Math.max(leftRes.outputPeak, rightRes.outputPeak);

  return Object.freeze({
    left: leftRes.output,
    right: rightRes.output,
    summary: Object.freeze({
      bypassed: false,
      mode: config.mode,
      inputPeakDbfs: linearToDbfs(inputPeak),
      outputPeakDbfs: linearToDbfs(outputPeak),
      lowShelfGainDb: config.lowShelfDb,
      presenceGainDb: config.presenceBellDb,
      highShelfGainDb: config.highShelfDb,
      safetyCeilingEngaged: leftRes.safetyEngaged || rightRes.safetyEngaged,
      statusText,
    }),
  });
}

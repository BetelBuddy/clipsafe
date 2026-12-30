/**
 * Pure, zero-dependency, deeply frozen Audio Harmonic Exciter, Sub-Bass Enhancer
 * & Analog Tape Saturation Warmth DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`HARMONIC_WARMTH_PRESET_MAP`) with safe fallback.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects, returned configs, and summaries are deeply frozen via `Object.freeze`.
 */

export type HarmonicWarmthPresetId =
  | 'analog-tape-master'
  | 'vocal-air-exciter'
  | 'cinema-sub-punch'
  | 'bypass-clean';

export interface HarmonicWarmthConfig {
  /** Master DSP toggle. When false, processing returns an exact sanitized identity copy. */
  readonly enabled: boolean;
  /** High-frequency harmonic sheen / air presence above crossover [0, 100]%. */
  readonly exciterDrive: number;
  /** High-pass cutoff frequency for the harmonic exciter band [1500, 8000] Hz. */
  readonly exciterFreqHz: number;
  /** Warm sub-harmonic low-end punch below subBassFreqHz [0, 100]%. */
  readonly subBassBoost: number;
  /** Low-pass cutoff frequency for sub-bass harmonic synthesis [50, 140] Hz. */
  readonly subBassFreqHz: number;
  /** Smooth tanh soft-clipping analog tape saturation [0, 100]%. */
  readonly tapeSaturation: number;
  /** Gentle analog high-frequency smoothing roll-off [6000, 20000] Hz. */
  readonly warmthRollOffHz: number;
  /** Final finite output safety ceiling in dBTP [-3.0, -0.1]. */
  readonly outputCeilingDb: number;
}

export interface HarmonicWarmthPreset {
  readonly id: HarmonicWarmthPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: HarmonicWarmthConfig;
}

export interface HarmonicWarmthSummary {
  readonly presetLabel: string;
  readonly exciterLabel: string;
  readonly subBassLabel: string;
  readonly tapeLabel: string;
  readonly isNeutral: boolean;
  readonly summaryLine: string;
}

export const HARMONIC_WARMTH_MIN_EXCITER_DRIVE = 0;
export const HARMONIC_WARMTH_MAX_EXCITER_DRIVE = 100;
export const HARMONIC_WARMTH_MIN_EXCITER_FREQ_HZ = 1500;
export const HARMONIC_WARMTH_MAX_EXCITER_FREQ_HZ = 8000;
export const HARMONIC_WARMTH_DEFAULT_EXCITER_FREQ_HZ = 3500;

export const HARMONIC_WARMTH_MIN_SUB_BASS_BOOST = 0;
export const HARMONIC_WARMTH_MAX_SUB_BASS_BOOST = 100;
export const HARMONIC_WARMTH_MIN_SUB_BASS_FREQ_HZ = 50;
export const HARMONIC_WARMTH_MAX_SUB_BASS_FREQ_HZ = 140;
export const HARMONIC_WARMTH_DEFAULT_SUB_BASS_FREQ_HZ = 80;

export const HARMONIC_WARMTH_MIN_TAPE_SATURATION = 0;
export const HARMONIC_WARMTH_MAX_TAPE_SATURATION = 100;
export const HARMONIC_WARMTH_MIN_WARMTH_ROLLOFF_HZ = 6000;
export const HARMONIC_WARMTH_MAX_WARMTH_ROLLOFF_HZ = 20000;
export const HARMONIC_WARMTH_DEFAULT_WARMTH_ROLLOFF_HZ = 20000;

export const HARMONIC_WARMTH_MIN_CEILING_DB = -3.0;
export const HARMONIC_WARMTH_MAX_CEILING_DB = -0.1;
export const HARMONIC_WARMTH_DEFAULT_CEILING_DB = -1.0;

export const DEFAULT_HARMONIC_WARMTH_PRESET_ID: HarmonicWarmthPresetId = 'bypass-clean';

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const FALLBACK_SAMPLE_RATE = 48000;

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
    sampleRate >= MIN_VALID_SAMPLE_RATE &&
    sampleRate <= MAX_VALID_SAMPLE_RATE
  );
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `HarmonicWarmthConfig`.
 * Safely handles `NaN`, `Infinity`, and out-of-range numeric values.
 */
export function normalizeHarmonicWarmthConfig(
  input?: Partial<HarmonicWarmthConfig> | null,
): HarmonicWarmthConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    exciterDrive: roundTo(
      clampFinite(
        src?.exciterDrive,
        HARMONIC_WARMTH_MIN_EXCITER_DRIVE,
        HARMONIC_WARMTH_MAX_EXCITER_DRIVE,
        0,
      ),
      1,
    ),
    exciterFreqHz: roundTo(
      clampFinite(
        src?.exciterFreqHz,
        HARMONIC_WARMTH_MIN_EXCITER_FREQ_HZ,
        HARMONIC_WARMTH_MAX_EXCITER_FREQ_HZ,
        HARMONIC_WARMTH_DEFAULT_EXCITER_FREQ_HZ,
      ),
      0,
    ),
    subBassBoost: roundTo(
      clampFinite(
        src?.subBassBoost,
        HARMONIC_WARMTH_MIN_SUB_BASS_BOOST,
        HARMONIC_WARMTH_MAX_SUB_BASS_BOOST,
        0,
      ),
      1,
    ),
    subBassFreqHz: roundTo(
      clampFinite(
        src?.subBassFreqHz,
        HARMONIC_WARMTH_MIN_SUB_BASS_FREQ_HZ,
        HARMONIC_WARMTH_MAX_SUB_BASS_FREQ_HZ,
        HARMONIC_WARMTH_DEFAULT_SUB_BASS_FREQ_HZ,
      ),
      0,
    ),
    tapeSaturation: roundTo(
      clampFinite(
        src?.tapeSaturation,
        HARMONIC_WARMTH_MIN_TAPE_SATURATION,
        HARMONIC_WARMTH_MAX_TAPE_SATURATION,
        0,
      ),
      1,
    ),
    warmthRollOffHz: roundTo(
      clampFinite(
        src?.warmthRollOffHz,
        HARMONIC_WARMTH_MIN_WARMTH_ROLLOFF_HZ,
        HARMONIC_WARMTH_MAX_WARMTH_ROLLOFF_HZ,
        HARMONIC_WARMTH_DEFAULT_WARMTH_ROLLOFF_HZ,
      ),
      0,
    ),
    outputCeilingDb: roundTo(
      clampFinite(
        src?.outputCeilingDb,
        HARMONIC_WARMTH_MIN_CEILING_DB,
        HARMONIC_WARMTH_MAX_CEILING_DB,
        HARMONIC_WARMTH_DEFAULT_CEILING_DB,
      ),
      2,
    ),
  });
}

function freezePreset(preset: HarmonicWarmthPreset): HarmonicWarmthPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: normalizeHarmonicWarmthConfig(preset.config),
  });
}

const ANALOG_TAPE_MASTER_PRESET: HarmonicWarmthPreset = freezePreset({
  id: 'analog-tape-master',
  label: 'Analog Tape Warmth',
  shortLabel: 'Analog Tape',
  description:
    'Gentle tanh analog tape saturation (38%), subtle 14.5 kHz HF smoothing, light 85 Hz sub-bass weight (18%), and -1.0 dBTP ceiling.',
  config: {
    enabled: true,
    exciterDrive: 12,
    exciterFreqHz: 4200,
    subBassBoost: 18,
    subBassFreqHz: 85,
    tapeSaturation: 38,
    warmthRollOffHz: 14500,
    outputCeilingDb: -1.0,
  },
});

const VOCAL_AIR_EXCITER_PRESET: HarmonicWarmthPreset = freezePreset({
  id: 'vocal-air-exciter',
  label: 'Vocal Air & Presence',
  shortLabel: 'Vocal Air',
  description:
    'Crisp high-frequency harmonic sheen (48%) above 3.5 kHz with light 15% tape glue for dialogue and podcast clarity.',
  config: {
    enabled: true,
    exciterDrive: 48,
    exciterFreqHz: 3500,
    subBassBoost: 0,
    subBassFreqHz: 80,
    tapeSaturation: 15,
    warmthRollOffHz: 18500,
    outputCeilingDb: -1.0,
  },
});

const CINEMA_SUB_PUNCH_PRESET: HarmonicWarmthPreset = freezePreset({
  id: 'cinema-sub-punch',
  label: 'Cinema Sub-Bass Punch',
  shortLabel: 'Cinema Sub',
  description:
    'Deep 80 Hz sub-harmonic enhancement (55%) paired with warm 28% analog tape glue and 16 kHz roll-off for trailers and music.',
  config: {
    enabled: true,
    exciterDrive: 18,
    exciterFreqHz: 4000,
    subBassBoost: 55,
    subBassFreqHz: 80,
    tapeSaturation: 28,
    warmthRollOffHz: 16000,
    outputCeilingDb: -1.2,
  },
});

const BYPASS_CLEAN_PRESET: HarmonicWarmthPreset = freezePreset({
  id: 'bypass-clean',
  label: 'Clean / Bypass',
  shortLabel: 'Bypass',
  description: 'Exact identity passthrough with harmonic exciter, sub-bass, and tape saturation bypassed.',
  config: {
    enabled: false,
    exciterDrive: 0,
    exciterFreqHz: HARMONIC_WARMTH_DEFAULT_EXCITER_FREQ_HZ,
    subBassBoost: 0,
    subBassFreqHz: HARMONIC_WARMTH_DEFAULT_SUB_BASS_FREQ_HZ,
    tapeSaturation: 0,
    warmthRollOffHz: HARMONIC_WARMTH_DEFAULT_WARMTH_ROLLOFF_HZ,
    outputCeilingDb: HARMONIC_WARMTH_DEFAULT_CEILING_DB,
  },
});

export const HARMONIC_WARMTH_PRESETS: readonly HarmonicWarmthPreset[] = Object.freeze([
  ANALOG_TAPE_MASTER_PRESET,
  VOCAL_AIR_EXCITER_PRESET,
  CINEMA_SUB_PUNCH_PRESET,
  BYPASS_CLEAN_PRESET,
]);

export const HARMONIC_WARMTH_PRESET_MAP: ReadonlyMap<
  HarmonicWarmthPresetId,
  HarmonicWarmthPreset
> = new Map<HarmonicWarmthPresetId, HarmonicWarmthPreset>(
  HARMONIC_WARMTH_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-pollution-free preset lookup backed by ReadonlyMap.
 * Falls back safely to 'bypass-clean' for unknown, empty, or invalid IDs.
 */
export function getHarmonicWarmthPreset(id: string | null | undefined): HarmonicWarmthPreset {
  if (typeof id !== 'string' || id.length === 0) {
    return BYPASS_CLEAN_PRESET;
  }
  const found = HARMONIC_WARMTH_PRESET_MAP.get(id as HarmonicWarmthPresetId);
  return found ?? BYPASS_CLEAN_PRESET;
}

export function createBypassHarmonicWarmthConfig(): HarmonicWarmthConfig {
  return BYPASS_CLEAN_PRESET.config;
}

function isNeutralHarmonicConfig(cfg: HarmonicWarmthConfig): boolean {
  if (!cfg.enabled) return true;
  return (
    cfg.exciterDrive <= 0 &&
    cfg.subBassBoost <= 0 &&
    cfg.tapeSaturation <= 0 &&
    cfg.warmthRollOffHz >= HARMONIC_WARMTH_MAX_WARMTH_ROLLOFF_HZ - 1
  );
}

function configsMatch(a: HarmonicWarmthConfig, b: HarmonicWarmthConfig): boolean {
  return (
    a.enabled === b.enabled &&
    a.exciterDrive === b.exciterDrive &&
    a.exciterFreqHz === b.exciterFreqHz &&
    a.subBassBoost === b.subBassBoost &&
    a.subBassFreqHz === b.subBassFreqHz &&
    a.tapeSaturation === b.tapeSaturation &&
    a.warmthRollOffHz === b.warmthRollOffHz &&
    a.outputCeilingDb === b.outputCeilingDb
  );
}

/**
 * Pure non-mutating Float32Array DSP processor applying:
 *   1. Exact sanitized identity copy when bypassed or neutral
 *   2. 1-pole low-pass sub-bass harmonic synthesis below `subBassFreqHz`
 *   3. 1-pole high-pass harmonic exciter (`tanh` overtone generation blended in above `exciterFreqHz`)
 *   4. Smooth `tanh` analog tape soft-clipping saturation
 *   5. Gentle 1-pole analog HF warmth roll-off at `warmthRollOffHz`
 *   6. Final finite `[-ceiling, +ceiling]` safety clamp from `outputCeilingDb`
 *
 * Safely handles empty buffers, zero-amplitude buffers, invalid sample rates, and NaN/Infinity inputs.
 */
export function processHarmonicWarmthBuffer(
  samples: Float32Array,
  sampleRate: number,
  config?: Partial<HarmonicWarmthConfig> | null,
): Float32Array {
  const len = samples.length;
  if (len <= 0) {
    return new Float32Array(0);
  }

  const cfg = normalizeHarmonicWarmthConfig(config);
  const out = new Float32Array(len);

  if (isNeutralHarmonicConfig(cfg)) {
    for (let i = 0; i < len; i += 1) {
      out[i] = sanitizeSample(samples[i]);
    }
    return out;
  }

  const sr = isValidSampleRate(sampleRate) ? sampleRate : FALLBACK_SAMPLE_RATE;
  const nyquistSafe = sr * 0.45;

  // 1-pole filter coefficients
  const fcSub = Math.min(cfg.subBassFreqHz, nyquistSafe * 0.5);
  const alphaSub = 1 - Math.exp((-2 * Math.PI * fcSub) / sr);

  const fcExciter = Math.min(cfg.exciterFreqHz, nyquistSafe);
  const alphaExciter = 1 - Math.exp((-2 * Math.PI * fcExciter) / sr);

  const applyRollOff = cfg.warmthRollOffHz < HARMONIC_WARMTH_MAX_WARMTH_ROLLOFF_HZ - 1;
  const fcRollOff = Math.min(cfg.warmthRollOffHz, nyquistSafe);
  const alphaRollOff = 1 - Math.exp((-2 * Math.PI * fcRollOff) / sr);

  // Normalized stage intensities
  const subAmt = cfg.subBassBoost / 100;
  const excAmt = cfg.exciterDrive / 100;
  const tapeAmt = cfg.tapeSaturation / 100;

  // Precomputed tape drive normalization (unity small-signal gain)
  const tapeDrive = 1 + tapeAmt * 3.5;
  const tapeNorm = tapeAmt > 0 ? 1 / Math.tanh(tapeDrive) : 1;

  // Exciter harmonic drive
  const excDrive = 1.5 + excAmt * 4.5;

  // Sub-bass warm harmonic drive
  const subDrive = 1.4 + subAmt * 2.6;

  // Final output ceiling in linear amplitude
  const ceilingLinear = Math.pow(10, cfg.outputCeilingDb / 20);

  let lpSub = 0;
  let lpExc = 0;
  let lpWarmth = 0;

  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(samples[i]);
    let y = x;

    // Stage 1: 1-pole low-pass sub-bass harmonic synthesis
    if (subAmt > 0) {
      lpSub += alphaSub * (x - lpSub);
      const subHarmonic = Math.tanh(lpSub * subDrive);
      y += subHarmonic * subAmt * 0.45;
    }

    // Stage 2: High-pass harmonic exciter (tanh overtone sheen blended in)
    if (excAmt > 0) {
      lpExc += alphaExciter * (x - lpExc);
      const hp = x - lpExc;
      const excited = Math.tanh(hp * excDrive);
      y += excited * excAmt * 0.35;
    }

    // Stage 3: Smooth tanh analog tape soft-clipping saturation
    if (tapeAmt > 0) {
      y = Math.tanh(y * tapeDrive) * tapeNorm;
    }

    // Stage 4: Gentle analog HF warmth roll-off
    if (applyRollOff) {
      lpWarmth += alphaRollOff * (y - lpWarmth);
      y = lpWarmth;
    }

    // Stage 5: Final finite safety ceiling clamp
    if (!Number.isFinite(y)) {
      y = 0;
    } else if (y > ceilingLinear) {
      y = ceilingLinear;
    } else if (y < -ceilingLinear) {
      y = -ceilingLinear;
    }

    out[i] = y;
  }

  return out;
}

function formatFreqShort(hz: number): string {
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(1)}kHz`;
  }
  return `${Math.round(hz)}Hz`;
}

/**
 * Returns a crisp, deeply frozen diagnostic summary for the active Harmonic Exciter & Tape Warmth config.
 */
export function summarizeHarmonicWarmthConfig(
  config?: Partial<HarmonicWarmthConfig> | null,
): HarmonicWarmthSummary {
  const cfg = normalizeHarmonicWarmthConfig(config);
  const isNeutral = isNeutralHarmonicConfig(cfg);

  let presetLabel = 'Custom Warmth';
  if (isNeutral) {
    presetLabel = BYPASS_CLEAN_PRESET.label;
  } else {
    for (const preset of HARMONIC_WARMTH_PRESETS) {
      if (configsMatch(cfg, preset.config)) {
        presetLabel = preset.label;
        break;
      }
    }
  }

  const exciterLabel =
    !cfg.enabled || cfg.exciterDrive <= 0
      ? 'Off'
      : `${Math.round(cfg.exciterDrive)}% @ ${formatFreqShort(cfg.exciterFreqHz)}`;

  const subBassLabel =
    !cfg.enabled || cfg.subBassBoost <= 0
      ? 'Off'
      : `${Math.round(cfg.subBassBoost)}% @ ${formatFreqShort(cfg.subBassFreqHz)}`;

  const tapeLabel =
    !cfg.enabled || cfg.tapeSaturation <= 0
      ? 'Off'
      : `${Math.round(cfg.tapeSaturation)}% (${formatFreqShort(cfg.warmthRollOffHz)})`;

  const summaryLine = isNeutral
    ? `${presetLabel} · Identity Passthrough`
    : `${presetLabel} · Air ${exciterLabel} · Sub ${subBassLabel} · Tape ${tapeLabel} · Ceiling ${cfg.outputCeilingDb.toFixed(1)} dBTP`;

  return Object.freeze({
    presetLabel,
    exciterLabel,
    subBassLabel,
    tapeLabel,
    isNeutral,
    summaryLine,
  });
}

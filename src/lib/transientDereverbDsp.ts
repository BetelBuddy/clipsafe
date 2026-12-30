/**
 * Pure, zero-dependency, deeply frozen Audio Transient Shaper, Dynamic Punch
 * & Acoustic De-Reverb DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`TRANSIENT_DEREVERB_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects, returned configs, and summaries are deeply frozen via `Object.freeze`.
 */

export type TransientDereverbPresetId =
  | 'vocal-room-dry'
  | 'percussive-punch'
  | 'dialogue-crisp-close'
  | 'bypass-clean';

export interface TransientDereverbConfig {
  /** Master DSP toggle. When false, processing returns a finite-sanitized identity copy. */
  readonly enabled: boolean;
  /** Transient attack gain in dB [-12, 12]. Positive adds punch; negative softens sharp attacks. */
  readonly attackGainDb: number;
  /** Sustain/body gain in dB [-12, 12]. Negative tightens room sustain; positive elongates body. */
  readonly sustainGainDb: number;
  /** Acoustic de-reverb tail suppression strength [0, 1]. */
  readonly deReverbStrength: number;
  /** Slow envelope decay time constant in milliseconds [40, 400] modeling room reverb tail. */
  readonly roomTailMs: number;
  /** Post-shaper output trim in dB [-12, 6]. */
  readonly outputTrimDb: number;
}

export interface TransientDereverbPreset {
  readonly id: TransientDereverbPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<TransientDereverbConfig>;
}

export interface TransientDereverbSummary {
  readonly active: boolean;
  readonly transientCharacter: string;
  readonly deReverbPercent: number;
  readonly summaryLabel: string;
}

export const TRANSIENT_DEREVERB_MIN_ATTACK_DB = -12;
export const TRANSIENT_DEREVERB_MAX_ATTACK_DB = 12;
export const TRANSIENT_DEREVERB_MIN_SUSTAIN_DB = -12;
export const TRANSIENT_DEREVERB_MAX_SUSTAIN_DB = 12;
export const TRANSIENT_DEREVERB_MIN_STRENGTH = 0;
export const TRANSIENT_DEREVERB_MAX_STRENGTH = 1;
export const TRANSIENT_DEREVERB_MIN_ROOM_TAIL_MS = 40;
export const TRANSIENT_DEREVERB_MAX_ROOM_TAIL_MS = 400;
export const TRANSIENT_DEREVERB_DEFAULT_ROOM_TAIL_MS = 140;
export const TRANSIENT_DEREVERB_MIN_OUTPUT_TRIM_DB = -12;
export const TRANSIENT_DEREVERB_MAX_OUTPUT_TRIM_DB = 6;

export const DEFAULT_TRANSIENT_DEREVERB_PRESET_ID: TransientDereverbPresetId = 'bypass-clean';

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const ENVELOPE_EPSILON = 1e-6;
const MAX_DEREVERB_ATTENUATION_DB = 18;
const SOFT_LIMITER_THRESHOLD = 0.92;
const SOFT_LIMITER_HEADROOM = 1 - SOFT_LIMITER_THRESHOLD;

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

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `TransientDereverbConfig`.
 * Safely handles `NaN`, `Infinity`, and out-of-range numeric values.
 */
export function normalizeTransientDereverbConfig(
  input: Partial<TransientDereverbConfig> | null | undefined,
): Readonly<TransientDereverbConfig> {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    attackGainDb: roundTo(
      clampFinite(
        src?.attackGainDb,
        TRANSIENT_DEREVERB_MIN_ATTACK_DB,
        TRANSIENT_DEREVERB_MAX_ATTACK_DB,
        0,
      ),
      1,
    ),
    sustainGainDb: roundTo(
      clampFinite(
        src?.sustainGainDb,
        TRANSIENT_DEREVERB_MIN_SUSTAIN_DB,
        TRANSIENT_DEREVERB_MAX_SUSTAIN_DB,
        0,
      ),
      1,
    ),
    deReverbStrength: roundTo(
      clampFinite(
        src?.deReverbStrength,
        TRANSIENT_DEREVERB_MIN_STRENGTH,
        TRANSIENT_DEREVERB_MAX_STRENGTH,
        0,
      ),
      2,
    ),
    roomTailMs: roundTo(
      clampFinite(
        src?.roomTailMs,
        TRANSIENT_DEREVERB_MIN_ROOM_TAIL_MS,
        TRANSIENT_DEREVERB_MAX_ROOM_TAIL_MS,
        TRANSIENT_DEREVERB_DEFAULT_ROOM_TAIL_MS,
      ),
      0,
    ),
    outputTrimDb: roundTo(
      clampFinite(
        src?.outputTrimDb,
        TRANSIENT_DEREVERB_MIN_OUTPUT_TRIM_DB,
        TRANSIENT_DEREVERB_MAX_OUTPUT_TRIM_DB,
        0,
      ),
      1,
    ),
  });
}

function freezePreset(preset: TransientDereverbPreset): TransientDereverbPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: normalizeTransientDereverbConfig(preset.config),
  });
}

const VOCAL_ROOM_DRY_PRESET: TransientDereverbPreset = freezePreset({
  id: 'vocal-room-dry',
  label: 'Vocal Room Dry',
  shortLabel: 'Vocal Room Dry',
  description:
    'Suppresses untreated room echo (65% de-reverb, 180 ms tail) while tightening sustain (-3.5 dB) and gently lifting consonant attack (+2.0 dB).',
  config: {
    enabled: true,
    attackGainDb: 2.0,
    sustainGainDb: -3.5,
    deReverbStrength: 0.65,
    roomTailMs: 180,
    outputTrimDb: 0.5,
  },
});

const PERCUSSIVE_PUNCH_PRESET: TransientDereverbPreset = freezePreset({
  id: 'percussive-punch',
  label: 'Percussive Punch',
  shortLabel: 'Percussive Punch',
  description:
    'Adds crisp dynamic transient punch (+6.5 dB attack) with controlled sustain (-2.0 dB) and light 25% room tail cleanup for drums, SFX, and impacts.',
  config: {
    enabled: true,
    attackGainDb: 6.5,
    sustainGainDb: -2.0,
    deReverbStrength: 0.25,
    roomTailMs: 90,
    outputTrimDb: -1.0,
  },
});

const DIALOGUE_CRISP_CLOSE_PRESET: TransientDereverbPreset = freezePreset({
  id: 'dialogue-crisp-close',
  label: 'Dialogue Crisp',
  shortLabel: 'Dialogue Crisp',
  description:
    'Brings distant lavalier or shotgun dialogue forward with +3.5 dB attack articulation, -1.5 dB sustain control, and 45% acoustic de-reverb.',
  config: {
    enabled: true,
    attackGainDb: 3.5,
    sustainGainDb: -1.5,
    deReverbStrength: 0.45,
    roomTailMs: 120,
    outputTrimDb: 0.0,
  },
});

const BYPASS_CLEAN_PRESET: TransientDereverbPreset = freezePreset({
  id: 'bypass-clean',
  label: 'Bypass',
  shortLabel: 'Bypass',
  description: 'Exact identity passthrough with transient shaping and acoustic de-reverb bypassed.',
  config: {
    enabled: false,
    attackGainDb: 0,
    sustainGainDb: 0,
    deReverbStrength: 0,
    roomTailMs: TRANSIENT_DEREVERB_DEFAULT_ROOM_TAIL_MS,
    outputTrimDb: 0,
  },
});

export const TRANSIENT_DEREVERB_PRESETS: readonly TransientDereverbPreset[] = Object.freeze([
  VOCAL_ROOM_DRY_PRESET,
  PERCUSSIVE_PUNCH_PRESET,
  DIALOGUE_CRISP_CLOSE_PRESET,
  BYPASS_CLEAN_PRESET,
]);

export const TRANSIENT_DEREVERB_PRESET_MAP: ReadonlyMap<
  TransientDereverbPresetId,
  TransientDereverbPreset
> = new Map<TransientDereverbPresetId, TransientDereverbPreset>(
  TRANSIENT_DEREVERB_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-pollution-safe preset lookup backed by ReadonlyMap.
 * Falls back safely to 'bypass-clean' for unknown, empty, or invalid IDs.
 */
export function getTransientDereverbPreset(
  id: string | null | undefined,
): TransientDereverbPreset {
  if (typeof id !== 'string' || id.length === 0) {
    return BYPASS_CLEAN_PRESET;
  }
  const found = TRANSIENT_DEREVERB_PRESET_MAP.get(id as TransientDereverbPresetId);
  return found ?? BYPASS_CLEAN_PRESET;
}

export function createBypassTransientDereverbConfig(): Readonly<TransientDereverbConfig> {
  return BYPASS_CLEAN_PRESET.config;
}

function isNeutralTransientDereverbConfig(cfg: Readonly<TransientDereverbConfig>): boolean {
  if (!cfg.enabled) return true;
  return (
    cfg.attackGainDb === 0 &&
    cfg.sustainGainDb === 0 &&
    cfg.deReverbStrength === 0 &&
    cfg.outputTrimDb === 0
  );
}

function configsMatch(
  a: Readonly<TransientDereverbConfig>,
  b: Readonly<TransientDereverbConfig>,
): boolean {
  return (
    a.enabled === b.enabled &&
    a.attackGainDb === b.attackGainDb &&
    a.sustainGainDb === b.sustainGainDb &&
    a.deReverbStrength === b.deReverbStrength &&
    a.roomTailMs === b.roomTailMs &&
    a.outputTrimDb === b.outputTrimDb
  );
}

/**
 * Pure non-mutating Float32Array DSP processor applying:
 *   1. Exact finite-sanitized copy on empty buffer, invalid sampleRate, bypass, or neutral config
 *   2. Dual envelope follower (fast attack/release vs slow room-tail decay envelope)
 *   3. Transient attack gain scaling (`attackGainDb`) and sustain body scaling (`sustainGainDb`)
 *   4. Smooth acoustic de-reverb tail attenuation (`deReverbStrength` & `roomTailMs`) when slow
 *      envelope dominates fast envelope (suppressing reverberant tail while preserving direct voice)
 *   5. Output trim (`outputTrimDb`) and soft safety limiting so every sample is finite in `[-1, 1]`
 */
export function processTransientDereverbBuffer(
  samples: Float32Array,
  sampleRate: number,
  config?: Partial<TransientDereverbConfig> | null,
): Float32Array {
  const len = samples.length;
  if (len <= 0) {
    return new Float32Array(0);
  }

  const cfg = normalizeTransientDereverbConfig(config);
  const out = new Float32Array(len);

  if (!isValidSampleRate(sampleRate)) {
    for (let i = 0; i < len; i += 1) {
      out[i] = clampUnitSample(samples[i]);
    }
    return out;
  }

  if (isNeutralTransientDereverbConfig(cfg)) {
    for (let i = 0; i < len; i += 1) {
      out[i] = sanitizeSample(samples[i]);
    }
    return out;
  }

  // Dual envelope follower coefficients
  const fastAttackCoeff = 1 - Math.exp(-1 / Math.max(1, 0.0015 * sampleRate));
  const fastReleaseCoeff = 1 - Math.exp(-1 / Math.max(1, 0.018 * sampleRate));
  const slowAttackCoeff = 1 - Math.exp(-1 / Math.max(1, 0.025 * sampleRate));
  const slowReleaseCoeff = 1 - Math.exp(-1 / Math.max(1, (cfg.roomTailMs / 1000) * sampleRate));

  const outputTrimLinear = Math.pow(10, cfg.outputTrimDb / 20);

  let fastEnv = 0;
  let slowEnv = 0;

  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(samples[i]);
    const absX = Math.abs(x);

    fastEnv += (absX > fastEnv ? fastAttackCoeff : fastReleaseCoeff) * (absX - fastEnv);
    slowEnv += (absX > slowEnv ? slowAttackCoeff : slowReleaseCoeff) * (absX - slowEnv);

    // Separate transient attack energy (fast > slow) from sustained/body energy
    let transientRatio = 0;
    if (fastEnv > slowEnv) {
      transientRatio = Math.min(1, (fastEnv - slowEnv) / (fastEnv + ENVELOPE_EPSILON));
    }
    const sustainRatio = 1 - transientRatio;

    const shaperGainDb = transientRatio * cfg.attackGainDb + sustainRatio * cfg.sustainGainDb;
    const shaperGain = Math.pow(10, shaperGainDb / 20);

    // Acoustic de-reverb: attenuate decaying room tail when slow envelope dominates fast envelope
    let deReverbGain = 1;
    if (cfg.deReverbStrength > 0 && slowEnv > fastEnv) {
      const tailDominance = Math.min(1, (slowEnv - fastEnv) / (slowEnv + ENVELOPE_EPSILON));
      const attenDb = -MAX_DEREVERB_ATTENUATION_DB * cfg.deReverbStrength * tailDominance;
      deReverbGain = Math.pow(10, attenDb / 20);
    }

    let y = x * shaperGain * deReverbGain * outputTrimLinear;

    // Soft safety limiter guaranteeing every output sample is finite and clamped in [-1, 1]
    if (!Number.isFinite(y)) {
      y = 0;
    } else {
      const absY = Math.abs(y);
      if (absY > SOFT_LIMITER_THRESHOLD) {
        const limited =
          SOFT_LIMITER_THRESHOLD +
          SOFT_LIMITER_HEADROOM * Math.tanh((absY - SOFT_LIMITER_THRESHOLD) / SOFT_LIMITER_HEADROOM);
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

  return out;
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

function resolveTransientCharacter(
  cfg: Readonly<TransientDereverbConfig>,
  active: boolean,
): string {
  if (!active) return 'Bypass';
  if (cfg.attackGainDb >= 4.0) return 'Punchy Attack';
  if (cfg.deReverbStrength >= 0.5) return 'Dry Room Focus';
  if (cfg.sustainGainDb <= -3.0) return 'Tight Sustain';
  if (cfg.attackGainDb <= -3.0) return 'Softened Attack';
  if (cfg.sustainGainDb >= 3.0) return 'Full Sustain';
  return 'Balanced Shape';
}

/**
 * Returns a deeply frozen diagnostic summary for the active Transient Shaper & De-Reverb config.
 */
export function summarizeTransientDereverbConfig(
  config?: Partial<TransientDereverbConfig> | null,
): Readonly<TransientDereverbSummary> {
  const cfg = normalizeTransientDereverbConfig(config);
  const active = !isNeutralTransientDereverbConfig(cfg);
  const deReverbPercent = active ? Math.round(cfg.deReverbStrength * 100) : 0;
  const transientCharacter = resolveTransientCharacter(cfg, active);

  let modeLabel = 'Custom Shaper';
  if (!active) {
    modeLabel = BYPASS_CLEAN_PRESET.label;
  } else {
    for (const preset of TRANSIENT_DEREVERB_PRESETS) {
      if (configsMatch(cfg, preset.config)) {
        modeLabel = preset.label;
        break;
      }
    }
  }

  const summaryLabel = !active
    ? `${modeLabel} · Identity Passthrough`
    : `${modeLabel} (${transientCharacter}) · Attack ${formatSignedDb(cfg.attackGainDb)} · Sustain ${formatSignedDb(cfg.sustainGainDb)} · De-Reverb ${deReverbPercent}% (${Math.round(cfg.roomTailMs)} ms)`;

  return Object.freeze({
    active,
    transientCharacter,
    deReverbPercent,
    summaryLabel,
  });
}

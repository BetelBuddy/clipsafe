/**
 * Pure, zero-dependency, deeply frozen Audio Transient Shaper, Punch & Sustain Dynamics Engine.
 *
 * Capabilities:
 * - Dual-envelope (fast attack follower vs. slow sustain follower) transient detection
 * - Independent attack shaping (`-12..+12` dB) for transient punch or click/plosive softening
 * - Independent sustain shaping (`-12..+12` dB) for room de-reverb tightening or body/bloom
 * - Sensitivity scaling (`0..1`) for envelope delta detection
 * - Soft safety ceiling limiter (`-6..0` dB) and parallel dry/wet mix blending (`0..1`)
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Mode validation uses an explicit `switch`; preset lookup uses `ReadonlyMap`
 *   (`AUDIO_TRANSIENT_SHAPER_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input is verified via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   containers are deeply frozen via `Object.freeze`.
 */

export type TransientShaperMode =
  | 'punch-attack'
  | 'de-reverb-tighten'
  | 'dialogue-crisp'
  | 'percussion-snap';

export type TransientShaperPresetId =
  | 'snappy-drum-punch'
  | 'tight-room-dereverb'
  | 'crisp-vocal-consonants'
  | 'cinematic-foley-impact';

export interface AudioTransientShaperConfig {
  readonly enabled: boolean;
  readonly mode: TransientShaperMode;
  /** Attack shaping gain in dB (`-12..+12`; positive boosts punch, negative softens clicks). */
  readonly attackDb: number;
  /** Sustain shaping gain in dB (`-12..+12`; negative tames room tail, positive adds bloom). */
  readonly sustainDb: number;
  /** Fast-vs-slow envelope detector sensitivity (`0..1`). */
  readonly sensitivity: number;
  /** Soft safety ceiling limiter threshold in dB (`-6..0`). */
  readonly outputCeilingDb: number;
  /** Dry/wet parallel blend (`0..1`). */
  readonly mix: number;
}

export interface AudioTransientShaperPreset {
  readonly id: TransientShaperPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTransientShaperConfig>;
}

export interface AudioTransientShaperResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly peakInDb: number;
  readonly peakOutDb: number;
  readonly transientActivityPct: number;
}

export const AUDIO_TRANSIENT_SHAPER_MIN_ATTACK_DB = -12;
export const AUDIO_TRANSIENT_SHAPER_MAX_ATTACK_DB = 12;
export const AUDIO_TRANSIENT_SHAPER_MIN_SUSTAIN_DB = -12;
export const AUDIO_TRANSIENT_SHAPER_MAX_SUSTAIN_DB = 12;
export const AUDIO_TRANSIENT_SHAPER_MIN_SENSITIVITY = 0;
export const AUDIO_TRANSIENT_SHAPER_MAX_SENSITIVITY = 1;
export const AUDIO_TRANSIENT_SHAPER_MIN_CEILING_DB = -6;
export const AUDIO_TRANSIENT_SHAPER_MAX_CEILING_DB = 0;
export const AUDIO_TRANSIENT_SHAPER_MIN_MIX = 0;
export const AUDIO_TRANSIENT_SHAPER_MAX_MIX = 1;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const PEAK_FLOOR_LINEAR = 1e-6;
const PEAK_FLOOR_DB = -120;
const DETECTOR_EPSILON = 1e-5;

interface EnvelopeTimeConstants {
  readonly fastAttackMs: number;
  readonly fastReleaseMs: number;
  readonly slowAttackMs: number;
  readonly slowReleaseMs: number;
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

function normalizeMode(value: unknown): TransientShaperMode {
  switch (value) {
    case 'punch-attack':
    case 'de-reverb-tighten':
    case 'dialogue-crisp':
    case 'percussion-snap':
      return value;
    default:
      return 'punch-attack';
  }
}

function getModeLabel(mode: TransientShaperMode): string {
  switch (mode) {
    case 'punch-attack':
      return 'Punch Attack';
    case 'de-reverb-tighten':
      return 'De-Reverb Tighten';
    case 'dialogue-crisp':
      return 'Dialogue Crisp';
    case 'percussion-snap':
      return 'Percussion Snap';
  }
}

function getEnvelopeTimeConstants(mode: TransientShaperMode): EnvelopeTimeConstants {
  switch (mode) {
    case 'punch-attack':
      return { fastAttackMs: 1.0, fastReleaseMs: 18, slowAttackMs: 22, slowReleaseMs: 160 };
    case 'de-reverb-tighten':
      return { fastAttackMs: 1.5, fastReleaseMs: 24, slowAttackMs: 30, slowReleaseMs: 240 };
    case 'dialogue-crisp':
      return { fastAttackMs: 0.8, fastReleaseMs: 14, slowAttackMs: 18, slowReleaseMs: 130 };
    case 'percussion-snap':
      return { fastAttackMs: 0.5, fastReleaseMs: 12, slowAttackMs: 16, slowReleaseMs: 140 };
  }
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

function msToOnePoleCoeff(ms: number, sampleRate: number): number {
  const sec = Math.max(1e-5, ms / 1000);
  return 1 - Math.exp(-1 / (sec * sampleRate));
}

function computePeakDb(left: Float32Array, right: Float32Array, len: number): number {
  if (len <= 0) return PEAK_FLOOR_DB;
  let peak = 0;
  for (let i = 0; i < len; i += 1) {
    const absL = Math.abs(sanitizeSample(left[i]));
    const absR = Math.abs(sanitizeSample(right[i]));
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }
  if (peak <= PEAK_FLOOR_LINEAR) {
    return PEAK_FLOOR_DB;
  }
  return roundTo(Math.max(PEAK_FLOOR_DB, 20 * Math.log10(peak)), 2);
}

function applySoftCeiling(sample: number, ceilingLinear: number): number {
  if (!Number.isFinite(sample)) return 0;
  const kneeStart = ceilingLinear * 0.92;
  const headroom = Math.max(1e-6, ceilingLinear - kneeStart);
  let y = sample;
  const absY = Math.abs(y);
  if (absY > kneeStart) {
    const limited = kneeStart + headroom * Math.tanh((absY - kneeStart) / headroom);
    y = y < 0 ? -limited : limited;
  }
  if (y > ceilingLinear) y = ceilingLinear;
  else if (y < -ceilingLinear) y = -ceilingLinear;
  return Object.is(y, -0) ? 0 : y;
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  if (rounded > 0) return `+${rounded.toFixed(1)} dB`;
  return `${rounded.toFixed(1)} dB`;
}

const BYPASS_CONFIG: Readonly<AudioTransientShaperConfig> = Object.freeze({
  enabled: false,
  mode: 'punch-attack',
  attackDb: 0,
  sustainDb: 0,
  sensitivity: 0.5,
  outputCeilingDb: -0.5,
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration (zero dynamics shaping).
 */
export function createBypassAudioTransientShaperConfig(): Readonly<AudioTransientShaperConfig> {
  return BYPASS_CONFIG;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioTransientShaperConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range values, and unknown modes.
 */
export function normalizeAudioTransientShaperConfig(
  input?: Partial<AudioTransientShaperConfig> | null,
): Readonly<AudioTransientShaperConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeMode(input.mode);
  const attackDb = roundTo(
    clampFinite(
      input.attackDb,
      AUDIO_TRANSIENT_SHAPER_MIN_ATTACK_DB,
      AUDIO_TRANSIENT_SHAPER_MAX_ATTACK_DB,
      0,
    ),
    1,
  );
  const sustainDb = roundTo(
    clampFinite(
      input.sustainDb,
      AUDIO_TRANSIENT_SHAPER_MIN_SUSTAIN_DB,
      AUDIO_TRANSIENT_SHAPER_MAX_SUSTAIN_DB,
      0,
    ),
    1,
  );
  const sensitivity = roundTo(
    clampFinite(
      input.sensitivity,
      AUDIO_TRANSIENT_SHAPER_MIN_SENSITIVITY,
      AUDIO_TRANSIENT_SHAPER_MAX_SENSITIVITY,
      0.5,
    ),
    2,
  );
  const outputCeilingDb = roundTo(
    clampFinite(
      input.outputCeilingDb,
      AUDIO_TRANSIENT_SHAPER_MIN_CEILING_DB,
      AUDIO_TRANSIENT_SHAPER_MAX_CEILING_DB,
      -0.5,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(input.mix, AUDIO_TRANSIENT_SHAPER_MIN_MIX, AUDIO_TRANSIENT_SHAPER_MAX_MIX, 0),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    attackDb,
    sustainDb,
    sensitivity,
    outputCeilingDb,
    mix,
  });
}

function freezePreset(preset: AudioTransientShaperPreset): Readonly<AudioTransientShaperPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioTransientShaperConfig(preset.config),
  });
}

export const AUDIO_TRANSIENT_SHAPER_PRESETS: readonly Readonly<AudioTransientShaperPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'snappy-drum-punch',
      label: 'Snappy Drum Punch',
      description: 'Boosts drum and percussive transient snap while subtly tightening tail bloom',
      config: {
        enabled: true,
        mode: 'punch-attack',
        attackDb: 6,
        sustainDb: -1.5,
        sensitivity: 0.65,
        outputCeilingDb: -0.5,
        mix: 0.9,
      },
    }),
    freezePreset({
      id: 'tight-room-dereverb',
      label: 'Tight Room De-Reverb',
      description: 'Reduces lingering room reflections and decay tails while keeping attacks clear',
      config: {
        enabled: true,
        mode: 'de-reverb-tighten',
        attackDb: 1,
        sustainDb: -8,
        sensitivity: 0.72,
        outputCeilingDb: -0.5,
        mix: 0.85,
      },
    }),
    freezePreset({
      id: 'crisp-vocal-consonants',
      label: 'Crisp Vocal Consonants',
      description: 'Enhances speech articulation and trims boxy room sustain for clear dialogue',
      config: {
        enabled: true,
        mode: 'dialogue-crisp',
        attackDb: 3.5,
        sustainDb: -2.5,
        sensitivity: 0.58,
        outputCeilingDb: -1.0,
        mix: 0.8,
      },
    }),
    freezePreset({
      id: 'cinematic-foley-impact',
      label: 'Cinematic Foley Impact',
      description: 'Adds dramatic transient slam and rich sustain body for trailers and SFX',
      config: {
        enabled: true,
        mode: 'percussion-snap',
        attackDb: 8,
        sustainDb: 2,
        sensitivity: 0.75,
        outputCeilingDb: -0.3,
        mix: 0.95,
      },
    }),
  ]);

export const AUDIO_TRANSIENT_SHAPER_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioTransientShaperPreset>
> = new Map<string, Readonly<AudioTransientShaperPreset>>(
  AUDIO_TRANSIENT_SHAPER_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap`. Falls back cleanly to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`, `toString`).
 */
export function getAudioTransientShaperPresetById(
  id: string,
): Readonly<AudioTransientShaperPreset> {
  if (typeof id === 'string') {
    const found = AUDIO_TRANSIENT_SHAPER_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return AUDIO_TRANSIENT_SHAPER_PRESETS[0];
}

/**
 * Non-mutating dual-envelope (fast attack vs. slow sustain) transient shaper for stereo PCM
 * buffers (`Float32Array`). Separates transient attack deltas from sustain energy, applies
 * `attackDb` & `sustainDb` gain shaping with smooth soft-clipping at `outputCeilingDb` and
 * parallel `mix` dry/wet blending.
 */
export function processStereoBuffersTransientShaper(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioTransientShaperConfig> | null,
): Readonly<AudioTransientShaperResult> {
  const normalized = normalizeAudioTransientShaperConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      peakInDb: PEAK_FLOOR_DB,
      peakOutDb: PEAK_FLOOR_DB,
      transientActivityPct: 0,
    });
  }

  const peakInDb = computePeakDb(left, right, len);
  const isBypassed =
    !normalized.enabled ||
    normalized.mix <= 0 ||
    (normalized.attackDb === 0 && normalized.sustainDb === 0) ||
    !isValidSampleRate(sampleRate);

  if (isBypassed) {
    const outLeft = new Float32Array(len);
    const outRight = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      outLeft[i] = left[i];
      outRight[i] = right[i];
    }
    return Object.freeze({
      left: outLeft,
      right: outRight,
      peakInDb,
      peakOutDb: peakInDb,
      transientActivityPct: 0,
    });
  }

  const outLeft = new Float32Array(len);
  const outRight = new Float32Array(len);

  const times = getEnvelopeTimeConstants(normalized.mode);
  const rectAtkCoeff = msToOnePoleCoeff(0.2, sampleRate);
  const rectRelCoeff = msToOnePoleCoeff(8, sampleRate);
  const fastAtkCoeff = msToOnePoleCoeff(times.fastAttackMs, sampleRate);
  const fastRelCoeff = msToOnePoleCoeff(times.fastReleaseMs, sampleRate);
  const slowAtkCoeff = msToOnePoleCoeff(times.slowAttackMs, sampleRate);
  const slowRelCoeff = msToOnePoleCoeff(times.slowReleaseMs, sampleRate);
  const gainSmoothCoeff = msToOnePoleCoeff(0.5, sampleRate);

  const sensScale = 0.4 + normalized.sensitivity * 1.2;
  const ceilingLinear = Math.pow(10, normalized.outputCeilingDb / 20);
  const wet = normalized.mix;
  const dry = 1 - wet;

  let rectEnv = 0;
  let fastEnv = 0;
  let slowAtkEnv = 0;
  let slowRelEnv = 0;
  let smoothedGainDb = 0;
  let transientActiveSamples = 0;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);
    const rawLevel = Math.max(Math.abs(inL), Math.abs(inR));

    if (rawLevel > rectEnv) {
      rectEnv += rectAtkCoeff * (rawLevel - rectEnv);
    } else {
      rectEnv += rectRelCoeff * (rawLevel - rectEnv);
    }

    // Fast reference follower (fast attack, fast release)
    if (rectEnv > fastEnv) {
      fastEnv += fastAtkCoeff * (rectEnv - fastEnv);
    } else {
      fastEnv += fastRelCoeff * (rectEnv - fastEnv);
    }

    // Attack-pair companion (slow attack, same fast release)
    if (rectEnv > slowAtkEnv) {
      slowAtkEnv += slowAtkCoeff * (rectEnv - slowAtkEnv);
    } else {
      slowAtkEnv += fastRelCoeff * (rectEnv - slowAtkEnv);
    }

    // Sustain-pair companion (same fast attack, slow release)
    if (rectEnv > slowRelEnv) {
      slowRelEnv += fastAtkCoeff * (rectEnv - slowRelEnv);
    } else {
      slowRelEnv += slowRelCoeff * (rectEnv - slowRelEnv);
    }

    const attackDelta = Math.max(0, fastEnv - slowAtkEnv);
    const sustainDelta = Math.max(0, slowRelEnv - fastEnv);
    const attackDenom = Math.max(fastEnv, DETECTOR_EPSILON);
    const sustainDenom = Math.max(slowRelEnv, DETECTOR_EPSILON);

    const attackWeight = Math.min(1, (attackDelta / attackDenom) * sensScale * 2.2);
    const sustainWeight =
      slowRelEnv > DETECTOR_EPSILON
        ? Math.min(1, (sustainDelta / sustainDenom) * sensScale * 2.4)
        : 0;

    if (attackWeight > 0.12) {
      transientActiveSamples += 1;
    }

    const targetGainDb =
      attackWeight * normalized.attackDb + sustainWeight * normalized.sustainDb;
    smoothedGainDb += gainSmoothCoeff * (targetGainDb - smoothedGainDb);

    const linearGain = Math.pow(10, smoothedGainDb / 20);
    const blendedL = inL * dry + inL * linearGain * wet;
    const blendedR = inR * dry + inR * linearGain * wet;

    outLeft[i] = applySoftCeiling(blendedL, ceilingLinear);
    outRight[i] = applySoftCeiling(blendedR, ceilingLinear);
  }

  const peakOutDb = computePeakDb(outLeft, outRight, len);
  const transientActivityPct = roundTo(
    clampFinite((transientActiveSamples / len) * 100, 0, 100, 0),
    1,
  );

  return Object.freeze({
    left: outLeft,
    right: outRight,
    peakInDb,
    peakOutDb,
    transientActivityPct,
  });
}

/**
 * Formats a concise, human-readable readout for UI live regions and telemetry.
 */
export function summarizeAudioTransientShaperConfig(
  config?: Partial<AudioTransientShaperConfig> | null,
): string {
  const normalized = normalizeAudioTransientShaperConfig(config);
  if (
    !normalized.enabled ||
    normalized.mix <= 0 ||
    (normalized.attackDb === 0 && normalized.sustainDb === 0)
  ) {
    return 'Bypass (unshaped dynamics)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const mixPct = Math.round(normalized.mix * 100);
  return `${modeLabel} · Atk ${formatSignedDb(normalized.attackDb)} · Sus ${formatSignedDb(normalized.sustainDb)} · ${mixPct}% mix`;
}

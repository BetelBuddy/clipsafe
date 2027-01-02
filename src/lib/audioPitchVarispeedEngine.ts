/**
 * Pure, zero-dependency, deeply frozen Audio Pitch Shifter, Formant & Tape Speed Varispeed Engine.
 *
 * Capabilities:
 * - Dual-tap Hann-windowed overlap-add delay-line pitch shifting (preserving buffer length)
 * - Formant warmth / spectral-tilt compensation for natural voice shifting (`voice-formant`)
 * - Resampled tape-speed varispeed interpolation (`tape-varispeed`) cleanly cropped/padded to length
 * - Opposing L/R stereo micro-detune (`+fineCents` L, `-fineCents` R) for lush stereo thickening
 * - Parallel dry/wet mix blending (`0..1`) with soft safety limiting (`<= 0.99`)
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Mode validation uses an explicit `switch`; preset lookup uses `ReadonlyMap`
 *   (`AUDIO_PITCH_VARISPEED_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input is verified via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   containers are deeply frozen via `Object.freeze`.
 */

export type AudioPitchVarispeedMode =
  | 'granular-pitch'
  | 'tape-varispeed'
  | 'voice-formant'
  | 'detune-microshift';

export type AudioPitchVarispeedPresetId =
  | 'slowed-tape-85'
  | 'broadcast-voice-deep'
  | 'bright-harmony-up'
  | 'stereo-micro-detune';

export interface AudioPitchVarispeedConfig {
  readonly enabled: boolean;
  readonly mode: AudioPitchVarispeedMode;
  /** Coarse pitch shift in semitones (`-12..12`). */
  readonly semitones: number;
  /** Fine pitch shift in cents (`-100..100`). */
  readonly fineCents: number;
  /** Spectral-tilt formant preservation factor (`0..1`). */
  readonly formantPreserve: number;
  /** Dual-tap Hann grain window duration in milliseconds (`15..120`). */
  readonly grainMs: number;
  /** Dry/wet parallel blend (`0..1`). */
  readonly mix: number;
}

export interface AudioPitchVarispeedPreset {
  readonly id: AudioPitchVarispeedPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioPitchVarispeedConfig>;
}

export interface AudioPitchVarispeedResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly pitchRatio: number;
  readonly peakAfter: number;
}

export const AUDIO_PITCH_VARISPEED_MIN_SEMITONES = -12;
export const AUDIO_PITCH_VARISPEED_MAX_SEMITONES = 12;
export const AUDIO_PITCH_VARISPEED_MIN_FINE_CENTS = -100;
export const AUDIO_PITCH_VARISPEED_MAX_FINE_CENTS = 100;
export const AUDIO_PITCH_VARISPEED_MIN_FORMANT = 0;
export const AUDIO_PITCH_VARISPEED_MAX_FORMANT = 1;
export const AUDIO_PITCH_VARISPEED_MIN_GRAIN_MS = 15;
export const AUDIO_PITCH_VARISPEED_MAX_GRAIN_MS = 120;
export const AUDIO_PITCH_VARISPEED_MIN_MIX = 0;
export const AUDIO_PITCH_VARISPEED_MAX_MIX = 1;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const SOFT_LIMIT_CEILING = 0.99;
const SOFT_LIMIT_KNEE = 0.9;
const DEFAULT_MICRO_DETUNE_CENTS = 8;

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

function normalizeMode(value: unknown): AudioPitchVarispeedMode {
  switch (value) {
    case 'granular-pitch':
    case 'tape-varispeed':
    case 'voice-formant':
    case 'detune-microshift':
      return value;
    default:
      return 'granular-pitch';
  }
}

function getModeLabel(mode: AudioPitchVarispeedMode): string {
  switch (mode) {
    case 'granular-pitch':
      return 'Granular Pitch';
    case 'tape-varispeed':
      return 'Tape Varispeed';
    case 'voice-formant':
      return 'Voice Formant';
    case 'detune-microshift':
      return 'Stereo Micro-Detune';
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

function applySoftSafetyLimit(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const absVal = Math.abs(sample);
  let y = sample;
  if (absVal > SOFT_LIMIT_KNEE) {
    const headroom = SOFT_LIMIT_CEILING - SOFT_LIMIT_KNEE;
    const limited = SOFT_LIMIT_KNEE + headroom * Math.tanh((absVal - SOFT_LIMIT_KNEE) / headroom);
    y = sample < 0 ? -limited : limited;
  }
  if (y > SOFT_LIMIT_CEILING) y = SOFT_LIMIT_CEILING;
  else if (y < -SOFT_LIMIT_CEILING) y = -SOFT_LIMIT_CEILING;
  return Object.is(y, -0) ? 0 : y;
}

function readLinearSample(src: Float32Array, pos: number, len: number): number {
  if (pos < 0 || pos >= len) return 0;
  const idx0 = Math.floor(pos);
  const frac = pos - idx0;
  const s0 = sanitizeSample(src[idx0]);
  const s1 = idx0 + 1 < len ? sanitizeSample(src[idx0 + 1]) : 0;
  return s0 + (s1 - s0) * frac;
}

/**
 * Dual-tap Hann-windowed overlap-add delay-line pitch shifter (length-preserving).
 * Both taps are 180 degrees out of phase so `w(phaseA) + w(phaseB) === 1.0` continuously,
 * eliminating splice clicks while shifting pitch by `ratio`.
 */
function shiftChannelGranular(
  src: Float32Array,
  len: number,
  sampleRate: number,
  ratio: number,
  grainMs: number,
): Float32Array {
  const out = new Float32Array(len);
  const winLen = Math.max(64, Math.min(8192, Math.round((grainMs / 1000) * sampleRate)));
  const phaseInc = (1 - ratio) / winLen;

  let phaseA = 0;

  for (let i = 0; i < len; i += 1) {
    const phaseB = phaseA >= 0.5 ? phaseA - 0.5 : phaseA + 0.5;

    const delayA = phaseA * winLen;
    const delayB = phaseB * winLen;

    const wA = 0.5 * (1 - Math.cos(2 * Math.PI * phaseA));
    const wB = 0.5 * (1 - Math.cos(2 * Math.PI * phaseB));

    const sampleA = readLinearSample(src, i - delayA, len);
    const sampleB = readLinearSample(src, i - delayB, len);

    out[i] = sampleA * wA + sampleB * wB;

    phaseA += phaseInc;
    if (phaseA >= 1) {
      phaseA -= Math.floor(phaseA);
    } else if (phaseA < 0) {
      phaseA += Math.ceil(-phaseA);
      if (phaseA >= 1) phaseA = 0;
    }
  }

  return out;
}

/**
 * Applies spectral-tilt formant warmth/presence compensation to shifted voice audio.
 * Downward shifts restore upper-mid formant clarity; upward shifts restore chest/body warmth.
 */
function applyFormantTiltCompensation(
  channel: Float32Array,
  len: number,
  sampleRate: number,
  ratio: number,
  formantPreserve: number,
): void {
  if (formantPreserve <= 0 || len <= 0) return;

  const pivotHz = 950;
  const alpha = 1 - Math.exp((-2 * Math.PI * pivotHz) / sampleRate);
  const shiftSemitones = 12 * Math.log2(Math.max(0.25, Math.min(4, ratio)));
  // Negative shift -> boost high-band slightly; positive shift -> boost low-band warmth
  const tiltAmount = Math.max(-0.55, Math.min(0.55, (-shiftSemitones / 12) * formantPreserve * 0.65));

  let lowState = 0;
  for (let i = 0; i < len; i += 1) {
    const x = sanitizeSample(channel[i]);
    lowState += alpha * (x - lowState);
    const highBand = x - lowState;
    const compensated = lowState * (1 - tiltAmount * 0.45) + highBand * (1 + tiltAmount * 0.75);
    channel[i] = Number.isFinite(compensated) ? compensated : x;
  }
}

/**
 * Resamples a channel at tape speed `ratio`, cleanly cropping or zero-padding to `len`.
 */
function shiftChannelTapeVarispeed(src: Float32Array, len: number, ratio: number): Float32Array {
  const out = new Float32Array(len);
  const maxReadable = len - 1;
  for (let i = 0; i < len; i += 1) {
    const srcPos = i * ratio;
    if (srcPos >= 0 && srcPos <= maxReadable) {
      out[i] = readLinearSample(src, srcPos, len);
    } else {
      out[i] = 0;
    }
  }
  return out;
}

function computePeakLinear(left: Float32Array, right: Float32Array, len: number): number {
  let peak = 0;
  for (let i = 0; i < len; i += 1) {
    const aL = Math.abs(sanitizeSample(left[i]));
    const aR = Math.abs(sanitizeSample(right[i]));
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  return roundTo(peak, 4);
}

function formatSignedSemitones(value: number): string {
  const rounded = roundTo(value, 1);
  if (rounded > 0) return `+${rounded.toFixed(1)} st`;
  return `${rounded.toFixed(1)} st`;
}

const BYPASS_CONFIG: Readonly<AudioPitchVarispeedConfig> = Object.freeze({
  enabled: false,
  mode: 'granular-pitch',
  semitones: 0,
  fineCents: 0,
  formantPreserve: 0.5,
  grainMs: 40,
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration (original pitch, zero mix).
 */
export function createBypassAudioPitchVarispeedConfig(): Readonly<AudioPitchVarispeedConfig> {
  return BYPASS_CONFIG;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioPitchVarispeedConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range values, and unknown modes.
 */
export function normalizeAudioPitchVarispeedConfig(
  input?: Partial<AudioPitchVarispeedConfig> | null,
): Readonly<AudioPitchVarispeedConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeMode(input.mode);
  const semitones = roundTo(
    clampFinite(
      input.semitones,
      AUDIO_PITCH_VARISPEED_MIN_SEMITONES,
      AUDIO_PITCH_VARISPEED_MAX_SEMITONES,
      0,
    ),
    2,
  );
  const fineCents = roundTo(
    clampFinite(
      input.fineCents,
      AUDIO_PITCH_VARISPEED_MIN_FINE_CENTS,
      AUDIO_PITCH_VARISPEED_MAX_FINE_CENTS,
      0,
    ),
    1,
  );
  const formantPreserve = roundTo(
    clampFinite(
      input.formantPreserve,
      AUDIO_PITCH_VARISPEED_MIN_FORMANT,
      AUDIO_PITCH_VARISPEED_MAX_FORMANT,
      0.5,
    ),
    2,
  );
  const grainMs = roundTo(
    clampFinite(
      input.grainMs,
      AUDIO_PITCH_VARISPEED_MIN_GRAIN_MS,
      AUDIO_PITCH_VARISPEED_MAX_GRAIN_MS,
      40,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(input.mix, AUDIO_PITCH_VARISPEED_MIN_MIX, AUDIO_PITCH_VARISPEED_MAX_MIX, 0),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    semitones,
    fineCents,
    formantPreserve,
    grainMs,
    mix,
  });
}

/**
 * Computes the exact frequency/speed pitch ratio `2 ** ((semitones + fineCents / 100) / 12)`
 * after finite clamping to `-12..12` semitones and `-100..100` cents.
 */
export function computePitchRatio(semitones: number, fineCents: number): number {
  const safeSemi = clampFinite(
    semitones,
    AUDIO_PITCH_VARISPEED_MIN_SEMITONES,
    AUDIO_PITCH_VARISPEED_MAX_SEMITONES,
    0,
  );
  const safeCents = clampFinite(
    fineCents,
    AUDIO_PITCH_VARISPEED_MIN_FINE_CENTS,
    AUDIO_PITCH_VARISPEED_MAX_FINE_CENTS,
    0,
  );
  return Math.pow(2, (safeSemi + safeCents / 100) / 12);
}

function freezePreset(preset: AudioPitchVarispeedPreset): Readonly<AudioPitchVarispeedPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioPitchVarispeedConfig(preset.config),
  });
}

export const AUDIO_PITCH_VARISPEED_PRESETS: readonly Readonly<AudioPitchVarispeedPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'slowed-tape-85',
      label: 'Slowed Tape (-3 st)',
      description: 'Classic analog tape varispeed slowdown with warm pitch drop and 0.84x speed',
      config: {
        enabled: true,
        mode: 'tape-varispeed',
        semitones: -3,
        fineCents: 0,
        formantPreserve: 0.15,
        grainMs: 45,
        mix: 1.0,
      },
    }),
    freezePreset({
      id: 'broadcast-voice-deep',
      label: 'Broadcast Voice (-2 st)',
      description: 'Deepens narration by 2 semitones while preserving natural vocal formant clarity',
      config: {
        enabled: true,
        mode: 'voice-formant',
        semitones: -2,
        fineCents: -10,
        formantPreserve: 0.85,
        grainMs: 35,
        mix: 1.0,
      },
    }),
    freezePreset({
      id: 'bright-harmony-up',
      label: 'Bright Harmony (+4 st)',
      description: 'Blends a +4 semitone major-third granular harmony layer with dry signal',
      config: {
        enabled: true,
        mode: 'granular-pitch',
        semitones: 4,
        fineCents: 5,
        formantPreserve: 0.55,
        grainMs: 40,
        mix: 0.65,
      },
    }),
    freezePreset({
      id: 'stereo-micro-detune',
      label: 'Stereo Micro-Detune (±12¢)',
      description: 'Applies opposing +12¢ left and -12¢ right micro-detune for wide stereo thickening',
      config: {
        enabled: true,
        mode: 'detune-microshift',
        semitones: 0,
        fineCents: 12,
        formantPreserve: 0.5,
        grainMs: 30,
        mix: 0.5,
      },
    }),
  ]);

export const AUDIO_PITCH_VARISPEED_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioPitchVarispeedPreset>
> = new Map<string, Readonly<AudioPitchVarispeedPreset>>(
  AUDIO_PITCH_VARISPEED_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap`. Falls back cleanly to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`, `toString`).
 */
export function getAudioPitchVarispeedPresetById(
  id: string,
): Readonly<AudioPitchVarispeedPreset> {
  if (typeof id === 'string') {
    const found = AUDIO_PITCH_VARISPEED_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return AUDIO_PITCH_VARISPEED_PRESETS[0];
}

/**
 * Non-mutating stereo PCM pitch shifter, formant compensator, tape varispeed resampler,
 * and stereo micro-detuner (`Float32Array`). Preserves buffer length and enforces soft
 * safety limiting (`<= 0.99`).
 */
export function processStereoBuffersPitchVarispeed(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioPitchVarispeedConfig> | null,
): Readonly<AudioPitchVarispeedResult> {
  const normalized = normalizeAudioPitchVarispeedConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      pitchRatio: 1,
      peakAfter: 0,
    });
  }

  const totalShiftZero = normalized.semitones === 0 && normalized.fineCents === 0;
  const isBypassed =
    !normalized.enabled ||
    normalized.mix <= 0 ||
    !isValidSampleRate(sampleRate) ||
    (totalShiftZero && normalized.mode !== 'detune-microshift');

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
      pitchRatio: 1,
      peakAfter: computePeakLinear(outLeft, outRight, len),
    });
  }

  const pitchRatio = computePitchRatio(normalized.semitones, normalized.fineCents);

  let wetLeft: Float32Array;
  let wetRight: Float32Array;

  switch (normalized.mode) {
    case 'tape-varispeed': {
      wetLeft = shiftChannelTapeVarispeed(left, len, pitchRatio);
      wetRight = shiftChannelTapeVarispeed(right, len, pitchRatio);
      break;
    }
    case 'voice-formant': {
      wetLeft = shiftChannelGranular(left, len, sampleRate, pitchRatio, normalized.grainMs);
      wetRight = shiftChannelGranular(right, len, sampleRate, pitchRatio, normalized.grainMs);
      applyFormantTiltCompensation(wetLeft, len, sampleRate, pitchRatio, normalized.formantPreserve);
      applyFormantTiltCompensation(
        wetRight,
        len,
        sampleRate,
        pitchRatio,
        normalized.formantPreserve,
      );
      break;
    }
    case 'detune-microshift': {
      const microCents =
        normalized.fineCents !== 0 ? Math.abs(normalized.fineCents) : DEFAULT_MICRO_DETUNE_CENTS;
      const ratioL = computePitchRatio(normalized.semitones, microCents);
      const ratioR = computePitchRatio(normalized.semitones, -microCents);
      wetLeft = shiftChannelGranular(left, len, sampleRate, ratioL, normalized.grainMs);
      wetRight = shiftChannelGranular(right, len, sampleRate, ratioR, normalized.grainMs);
      break;
    }
    case 'granular-pitch':
    default: {
      wetLeft = shiftChannelGranular(left, len, sampleRate, pitchRatio, normalized.grainMs);
      wetRight = shiftChannelGranular(right, len, sampleRate, pitchRatio, normalized.grainMs);
      break;
    }
  }

  const outLeft = new Float32Array(len);
  const outRight = new Float32Array(len);
  const wet = normalized.mix;
  const dry = 1 - wet;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);
    outLeft[i] = applySoftSafetyLimit(inL * dry + wetLeft[i] * wet);
    outRight[i] = applySoftSafetyLimit(inR * dry + wetRight[i] * wet);
  }

  return Object.freeze({
    left: outLeft,
    right: outRight,
    pitchRatio: roundTo(pitchRatio, 4),
    peakAfter: computePeakLinear(outLeft, outRight, len),
  });
}

/**
 * Formats a concise, human-readable readout for UI live regions and telemetry.
 */
export function summarizeAudioPitchVarispeedConfig(
  config?: Partial<AudioPitchVarispeedConfig> | null,
): string {
  const normalized = normalizeAudioPitchVarispeedConfig(config);
  const totalShiftZero = normalized.semitones === 0 && normalized.fineCents === 0;
  if (
    !normalized.enabled ||
    normalized.mix <= 0 ||
    (totalShiftZero && normalized.mode !== 'detune-microshift')
  ) {
    return 'Bypass (original pitch)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const ratio = computePitchRatio(normalized.semitones, normalized.fineCents);
  const mixPct = Math.round(normalized.mix * 100);

  if (normalized.mode === 'detune-microshift' && normalized.semitones === 0) {
    const microCents =
      normalized.fineCents !== 0 ? Math.abs(normalized.fineCents) : DEFAULT_MICRO_DETUNE_CENTS;
    return `${modeLabel} · ±${Math.round(microCents)}¢ · ${ratio.toFixed(2)}x · Mix ${mixPct}%`;
  }

  const totalSemitones = normalized.semitones + normalized.fineCents / 100;
  return `${modeLabel} · ${formatSignedSemitones(totalSemitones)} · ${ratio.toFixed(2)}x · Mix ${mixPct}%`;
}

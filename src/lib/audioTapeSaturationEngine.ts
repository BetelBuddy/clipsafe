/**
 * Pure, zero-dependency, deeply frozen Audio Tape Saturation, Harmonic Exciter & Analog Warmth Engine.
 *
 * Capabilities:
 * - 15 IPS Analog Tape soft hysteresis saturation with head-bump warmth and smooth HF rolloff
 * - Asymmetric Triode Tube warmth generating lush 2nd-order even harmonics with DC blocking
 * - High-Frequency Air Harmonic Exciter synthesizing upper-band presence & shimmer
 * - Lo-Fi Cassette Deck ferric saturation with warm bandpass character
 * - Parallel dry/wet mix blending (`0..100%`), output makeup trim (`-12..6 dB`), and soft safety limiting (`<= 0.99`)
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Mode validation uses an explicit `switch`; preset lookup uses `ReadonlyMap`
 *   (`AUDIO_TAPE_SATURATION_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input is verified via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   containers are deeply frozen via `Object.freeze`.
 */

export type AudioTapeSaturationMode =
  | 'analog-tape-15ips'
  | 'triode-tube-warmth'
  | 'air-harmonic-exciter'
  | 'cassette-lofi-crush';

export type AudioTapeSaturationPresetId =
  | 'master-tape-15ips'
  | 'warm-vocal-tube'
  | 'bright-air-exciter'
  | 'lofi-cassette-deck';

export interface AudioTapeSaturationConfig {
  readonly enabled: boolean;
  readonly mode: AudioTapeSaturationMode;
  /** Input saturation drive in decibels (`0..24`). */
  readonly driveDb: number;
  /** Even/odd harmonic asymmetry and low-mid body warmth (`0..100%`). */
  readonly warmth: number;
  /** High-frequency harmonic shimmer/air presence (`0..100%`). */
  readonly airExciter: number;
  /** Output makeup/trim gain in decibels (`-12..6`). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet blend (`0..100%`). */
  readonly mix: number;
}

export interface AudioTapeSaturationPreset {
  readonly id: AudioTapeSaturationPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTapeSaturationConfig>;
}

export interface AudioTapeSaturationResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly peakBefore: number;
  readonly peakAfter: number;
  readonly rmsBefore: number;
  readonly rmsAfter: number;
}

export const AUDIO_TAPE_SATURATION_MIN_DRIVE_DB = 0;
export const AUDIO_TAPE_SATURATION_MAX_DRIVE_DB = 24;
export const AUDIO_TAPE_SATURATION_MIN_WARMTH = 0;
export const AUDIO_TAPE_SATURATION_MAX_WARMTH = 100;
export const AUDIO_TAPE_SATURATION_MIN_AIR_EXCITER = 0;
export const AUDIO_TAPE_SATURATION_MAX_AIR_EXCITER = 100;
export const AUDIO_TAPE_SATURATION_MIN_OUTPUT_TRIM_DB = -12;
export const AUDIO_TAPE_SATURATION_MAX_OUTPUT_TRIM_DB = 6;
export const AUDIO_TAPE_SATURATION_MIN_MIX = 0;
export const AUDIO_TAPE_SATURATION_MAX_MIX = 100;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
// Float32-safe ceiling so Float32Array storage never rounds above 0.99 (Math.fround(0.99) === 0.9900000095...)
const SOFT_LIMIT_CEILING = 0.9899999;
const SOFT_LIMIT_KNEE = 0.9;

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

function normalizeMode(value: unknown): AudioTapeSaturationMode {
  switch (value) {
    case 'analog-tape-15ips':
    case 'triode-tube-warmth':
    case 'air-harmonic-exciter':
    case 'cassette-lofi-crush':
      return value;
    default:
      return 'analog-tape-15ips';
  }
}

function getModeLabel(mode: AudioTapeSaturationMode): string {
  switch (mode) {
    case 'analog-tape-15ips':
      return '15 IPS Tape';
    case 'triode-tube-warmth':
      return 'Triode Tube';
    case 'air-harmonic-exciter':
      return 'Air Exciter';
    case 'cassette-lofi-crush':
      return 'Cassette Lo-Fi';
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

function computePeakAndRms(
  left: Float32Array,
  right: Float32Array,
  len: number,
): { peak: number; rms: number } {
  if (len <= 0) return { peak: 0, rms: 0 };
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
  };
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  if (rounded > 0) return `+${rounded.toFixed(1)} dB`;
  return `${rounded.toFixed(1)} dB`;
}

/**
 * Processes a single PCM channel through mode-specific analog saturation, low-mid warmth
 * shelf, high-frequency harmonic air exciter, DC blocking, and output trim.
 */
function processChannelTapeSaturation(
  src: Float32Array,
  len: number,
  sampleRate: number,
  config: Readonly<AudioTapeSaturationConfig>,
): Float32Array {
  const out = new Float32Array(len);

  const driveGain = Math.pow(10, config.driveDb / 20);
  const trimGain = Math.pow(10, config.outputTrimDb / 20);
  const warmthNorm = config.warmth / 100;
  const airNorm = config.airExciter / 100;
  const wet = config.mix / 100;
  const dry = 1 - wet;

  // 1-pole filter coefficients derived from sampleRate
  const warmLpAlpha = 1 - Math.exp((-2 * Math.PI * 260) / sampleRate);
  const airSplitAlpha = 1 - Math.exp((-2 * Math.PI * 3200) / sampleRate);
  const dcBlockAlpha = 1 - Math.exp((-2 * Math.PI * 18) / sampleRate);
  const tapeRollAlpha = 1 - Math.exp((-2 * Math.PI * 15500) / sampleRate);
  const cassetteRollAlpha = 1 - Math.exp((-2 * Math.PI * 6200) / sampleRate);

  let warmLowState = 0;
  let airLowState = 0;
  let harmAirLowState = 0;
  let dcLowState = 0;
  let hfRollState = 0;
  let prevTapeSample = 0;

  // Mode-tuned saturation & spectral weights
  const modeDriveScale =
    config.mode === 'cassette-lofi-crush'
      ? 1.35
      : config.mode === 'triode-tube-warmth'
        ? 1.15
        : config.mode === 'air-harmonic-exciter'
          ? 0.75
          : 1.0;

  const effectiveDrive = Math.max(1, driveGain * modeDriveScale);
  const invNormTanh = 1 / Math.tanh(Math.min(12, Math.max(1, effectiveDrive * 0.85)));

  for (let i = 0; i < len; i += 1) {
    const inSample = sanitizeSample(src[i]);

    // Low-mid warmth body extraction
    warmLowState += warmLpAlpha * (inSample - warmLowState);
    const warmBoost =
      config.mode === 'triode-tube-warmth'
        ? warmthNorm * 0.34
        : config.mode === 'cassette-lofi-crush'
          ? warmthNorm * 0.42
          : config.mode === 'air-harmonic-exciter'
            ? warmthNorm * 0.14
            : warmthNorm * 0.26;
    const preEmph = inSample + warmLowState * warmBoost;

    // Mode-specific analog waveshaping
    const driven = preEmph * effectiveDrive;
    let shaped: number;

    switch (config.mode) {
      case 'triode-tube-warmth': {
        // Asymmetric triode grid curve rich in 2nd-order even harmonics
        const asymBias = 0.08 + warmthNorm * 0.28;
        const pos = Math.tanh(driven + asymBias) - Math.tanh(asymBias);
        const soft = Math.tanh(driven * 0.72);
        shaped = (0.68 * pos + 0.32 * soft) * invNormTanh;
        break;
      }
      case 'air-harmonic-exciter': {
        // Transparent soft saturation preserving transient detail for upper-band shimmer
        const cleanSat = Math.tanh(driven) * invNormTanh;
        shaped = 0.65 * cleanSat + 0.35 * preEmph;
        break;
      }
      case 'cassette-lofi-crush': {
        // Heavy ferric tape saturation + subtle slew-rate hysteresis + mild quantization grit
        const asymBias = 0.12 + warmthNorm * 0.22;
        const rawSat = Math.tanh(driven + asymBias) - Math.tanh(asymBias);
        const slewBlended = 0.78 * rawSat + 0.22 * prevTapeSample;
        prevTapeSample = slewBlended;
        // Subtle deterministic soft-step grit scaled by drive
        const crushAmt = Math.min(0.25, (config.driveDb / 24) * 0.18);
        const quantLevels = 48;
        const quantized = Math.round(slewBlended * quantLevels) / quantLevels;
        shaped = (slewBlended * (1 - crushAmt) + quantized * crushAmt) * invNormTanh;
        break;
      }
      case 'analog-tape-15ips':
      default: {
        // Classic 15 IPS studio tape: odd-harmonic tanh core + gentle even-harmonic warmth bias + hysteresis memory
        const bias = warmthNorm * 0.14;
        const core = Math.tanh(driven + bias) - Math.tanh(bias);
        const hyst = 0.88 * core + 0.12 * prevTapeSample;
        prevTapeSample = hyst;
        shaped = hyst * invNormTanh;
        break;
      }
    }

    // DC blocker to remove offset introduced by asymmetric even-harmonic shaping
    dcLowState += dcBlockAlpha * (shaped - dcLowState);
    let tone = shaped - dcLowState;

    // Mode-specific high-frequency tape rolloff
    if (config.mode === 'cassette-lofi-crush') {
      hfRollState += cassetteRollAlpha * (tone - hfRollState);
      tone = hfRollState;
    } else if (config.mode === 'analog-tape-15ips') {
      hfRollState += tapeRollAlpha * (tone - hfRollState);
      tone = 0.7 * tone + 0.3 * hfRollState;
    }

    // High-frequency Air Harmonic Exciter:
    // Combines high-band presence shelf + high-passed harmonic overtone synthesis (2nd + 3rd order)
    if (airNorm > 0) {
      airLowState += airSplitAlpha * (tone - airLowState);
      const hfBand = tone - airLowState;
      // Synthesize crisp upper harmonics from signal, then high-pass to isolate air shimmer
      const harmonicRaw =
        0.55 * (tone * tone) * (tone >= 0 ? 1 : -1) + 0.45 * (tone * tone * tone);
      harmAirLowState += airSplitAlpha * (harmonicRaw - harmAirLowState);
      const hfHarmonics = harmonicRaw - harmAirLowState;
      const airScale = config.mode === 'air-harmonic-exciter' ? 0.85 : 0.48;
      const excitedAir = Math.tanh((hfBand * 1.45 + hfHarmonics * 1.35) * (1 + airNorm * 1.5));
      tone += excitedAir * airNorm * airScale;
    }

    // Apply output makeup/trim gain, parallel dry/wet blend, and soft safety ceiling
    const wetSample = tone * trimGain;
    out[i] = applySoftSafetyLimit(inSample * dry + wetSample * wet);
  }

  return out;
}

const BYPASS_CONFIG: Readonly<AudioTapeSaturationConfig> = Object.freeze({
  enabled: false,
  mode: 'analog-tape-15ips',
  driveDb: 0,
  warmth: 0,
  airExciter: 0,
  outputTrimDb: 0,
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration.
 */
export function createBypassAudioTapeSaturationConfig(): Readonly<AudioTapeSaturationConfig> {
  return BYPASS_CONFIG;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioTapeSaturationConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range values, and unknown modes.
 */
export function normalizeAudioTapeSaturationConfig(
  input?: Partial<AudioTapeSaturationConfig> | null,
): Readonly<AudioTapeSaturationConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeMode(input.mode);
  const driveDb = roundTo(
    clampFinite(
      input.driveDb,
      AUDIO_TAPE_SATURATION_MIN_DRIVE_DB,
      AUDIO_TAPE_SATURATION_MAX_DRIVE_DB,
      0,
    ),
    1,
  );
  const warmth = roundTo(
    clampFinite(
      input.warmth,
      AUDIO_TAPE_SATURATION_MIN_WARMTH,
      AUDIO_TAPE_SATURATION_MAX_WARMTH,
      0,
    ),
    0,
  );
  const airExciter = roundTo(
    clampFinite(
      input.airExciter,
      AUDIO_TAPE_SATURATION_MIN_AIR_EXCITER,
      AUDIO_TAPE_SATURATION_MAX_AIR_EXCITER,
      0,
    ),
    0,
  );
  const outputTrimDb = roundTo(
    clampFinite(
      input.outputTrimDb,
      AUDIO_TAPE_SATURATION_MIN_OUTPUT_TRIM_DB,
      AUDIO_TAPE_SATURATION_MAX_OUTPUT_TRIM_DB,
      0,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(input.mix, AUDIO_TAPE_SATURATION_MIN_MIX, AUDIO_TAPE_SATURATION_MAX_MIX, 0),
    0,
  );

  return Object.freeze({
    enabled,
    mode,
    driveDb,
    warmth,
    airExciter,
    outputTrimDb,
    mix,
  });
}

function freezePreset(preset: AudioTapeSaturationPreset): Readonly<AudioTapeSaturationPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioTapeSaturationConfig(preset.config),
  });
}

export const AUDIO_TAPE_SATURATION_PRESETS: readonly Readonly<AudioTapeSaturationPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'master-tape-15ips',
      label: 'Master Tape 15 IPS',
      description: 'Glue-rich 15 IPS studio master tape warmth with subtle harmonic compression',
      config: {
        enabled: true,
        mode: 'analog-tape-15ips',
        driveDb: 6,
        warmth: 45,
        airExciter: 20,
        outputTrimDb: -1.5,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'warm-vocal-tube',
      label: 'Warm Vocal Tube',
      description: 'Asymmetric triode tube saturation adding lush even harmonics and chest warmth',
      config: {
        enabled: true,
        mode: 'triode-tube-warmth',
        driveDb: 9,
        warmth: 75,
        airExciter: 30,
        outputTrimDb: -2,
        mix: 75,
      },
    }),
    freezePreset({
      id: 'bright-air-exciter',
      label: 'Bright Air Exciter',
      description: 'High-frequency harmonic shimmer and vocal air presence with transparent core',
      config: {
        enabled: true,
        mode: 'air-harmonic-exciter',
        driveDb: 4,
        warmth: 25,
        airExciter: 85,
        outputTrimDb: -0.5,
        mix: 65,
      },
    }),
    freezePreset({
      id: 'lofi-cassette-deck',
      label: 'Lo-Fi Cassette Deck',
      description: 'Saturated ferric cassette warmth with smooth high-end rolloff and vintage grit',
      config: {
        enabled: true,
        mode: 'cassette-lofi-crush',
        driveDb: 15,
        warmth: 85,
        airExciter: 10,
        outputTrimDb: -3,
        mix: 90,
      },
    }),
  ]);

export const AUDIO_TAPE_SATURATION_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioTapeSaturationPreset>
> = new Map<string, Readonly<AudioTapeSaturationPreset>>(
  AUDIO_TAPE_SATURATION_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap`. Falls back cleanly to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`, `toString`).
 */
export function getAudioTapeSaturationPresetById(
  id: string,
): Readonly<AudioTapeSaturationPreset> {
  if (typeof id === 'string') {
    const found = AUDIO_TAPE_SATURATION_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return AUDIO_TAPE_SATURATION_PRESETS[0];
}

/**
 * Non-mutating stereo/mono PCM Tape Saturation, Harmonic Exciter & Analog Warmth processor.
 * Returns exact buffer copies on bypass, empty input, or invalid sample rate, and enforces
 * soft safety ceiling limiting (`<= 0.99`).
 */
export function processStereoBuffersTapeSaturation(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioTapeSaturationConfig> | null,
): Readonly<AudioTapeSaturationResult> {
  const normalized = normalizeAudioTapeSaturationConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      peakBefore: 0,
      peakAfter: 0,
      rmsBefore: 0,
      rmsAfter: 0,
    });
  }

  const beforeStats = computePeakAndRms(left, right, len);
  const isNeutral =
    normalized.driveDb === 0 &&
    normalized.warmth === 0 &&
    normalized.airExciter === 0 &&
    normalized.outputTrimDb === 0;

  const isBypassed =
    !normalized.enabled ||
    normalized.mix <= 0 ||
    !isValidSampleRate(sampleRate) ||
    isNeutral;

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
      peakBefore: beforeStats.peak,
      peakAfter: beforeStats.peak,
      rmsBefore: beforeStats.rms,
      rmsAfter: beforeStats.rms,
    });
  }

  const outLeft = processChannelTapeSaturation(left, len, sampleRate, normalized);
  const outRight = processChannelTapeSaturation(right, len, sampleRate, normalized);
  const afterStats = computePeakAndRms(outLeft, outRight, len);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    peakBefore: beforeStats.peak,
    peakAfter: afterStats.peak,
    rmsBefore: beforeStats.rms,
    rmsAfter: afterStats.rms,
  });
}

/**
 * Formats a concise, human-readable readout for UI live regions and telemetry.
 */
export function summarizeAudioTapeSaturationConfig(
  config?: Partial<AudioTapeSaturationConfig> | null,
): string {
  const normalized = normalizeAudioTapeSaturationConfig(config);
  const isNeutral =
    normalized.driveDb === 0 &&
    normalized.warmth === 0 &&
    normalized.airExciter === 0 &&
    normalized.outputTrimDb === 0;

  if (!normalized.enabled || normalized.mix <= 0 || isNeutral) {
    return 'Bypass (clean signal)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  return `${modeLabel} · Drive ${formatSignedDb(normalized.driveDb)} · Warmth ${Math.round(normalized.warmth)}% · Air ${Math.round(normalized.airExciter)}% · Mix ${Math.round(normalized.mix)}%`;
}

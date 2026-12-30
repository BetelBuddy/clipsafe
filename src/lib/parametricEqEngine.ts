/**
 * Pure, zero-dependency Audio De-Esser, Voice Isolation & Parametric 5-Band EQ Curve Engine.
 *
 * Designed for Pro-NLE voice & broadcast mixing:
 * - Defines a 5-band parametric EQ (highpass, lowshelf, peaking, highshelf) + sibilance de-esser
 *   + voice isolation strength model with strict finite clamping
 * - Ships 4 deeply frozen curated voice/broadcast presets backed by a ReadonlyMap
 * - Analytically evaluates combined RBJ digital biquad transfer-function magnitude in dB at any
 *   frequency from 20 Hz to 20 kHz
 * - Generates deterministic, finite-clamped log-frequency SVG curve/area paths, 0 dB centerline Y,
 *   and band control node positions without any external charting dependency
 *
 * CodeQL-clean: zero dynamic bracket indexing on plain objects, zero regexes,
 * strict Number.isFinite validation/clamping, and deeply frozen outputs.
 */

export type EqBandType = 'highpass' | 'lowshelf' | 'peaking' | 'highshelf';

export type VoiceEqPresetId =
  | 'broadcast-dialogue'
  | 'voice-isolation-clean'
  | 'de-ess-crisp-podcast'
  | 'flat-bypass';

export interface EqBandConfig {
  readonly id: string;
  readonly label: string;
  readonly type: EqBandType;
  /** Center/cutoff frequency in Hz, clamped to [20, 20000]. */
  readonly freqHz: number;
  /** Gain in dB, clamped to [-18, +18]. Ignored for highpass bands. */
  readonly gainDb: number;
  /** Quality factor / resonance, clamped to [0.3, 12]. */
  readonly q: number;
  readonly enabled: boolean;
}

export interface DeEsserConfig {
  readonly enabled: boolean;
  /** Sibilance center frequency in Hz, clamped to [4000, 10000]. */
  readonly centerFreqHz: number;
  /** Detection threshold in dBFS, clamped to [-48, 0]. */
  readonly thresholdDb: number;
  /** Attenuation depth in dB, clamped to [0, 18]. */
  readonly reductionDb: number;
}

export interface VoiceEqPreset {
  readonly id: VoiceEqPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly bands: readonly EqBandConfig[];
  readonly deEsser: DeEsserConfig;
  /** Voice isolation strength in [0, 1]. */
  readonly voiceIsolationStrength: number;
}

export interface EqCurvePoint {
  readonly x: number;
  readonly y: number;
  readonly freqHz: number;
  readonly gainDb: number;
}

export interface EqBandControlNode {
  readonly id: string;
  readonly label: string;
  readonly type: EqBandType;
  readonly x: number;
  readonly y: number;
  readonly freqHz: number;
  readonly gainDb: number;
  readonly enabled: boolean;
}

export interface EqDeEsserControlNode {
  readonly x: number;
  readonly y: number;
  readonly freqHz: number;
  readonly reductionDb: number;
  readonly enabled: boolean;
}

export interface ParametricEqSvgOptions {
  readonly width?: number;
  readonly height?: number;
  readonly padding?: number;
  readonly sampleCount?: number;
  readonly minDb?: number;
  readonly maxDb?: number;
  readonly deEsser?: DeEsserConfig;
}

export interface ParametricEqSvgCurve {
  readonly width: number;
  readonly height: number;
  readonly zeroDbY: number;
  readonly curvePath: string;
  readonly areaPath: string;
  readonly points: readonly EqCurvePoint[];
  readonly bandNodes: readonly EqBandControlNode[];
  readonly deEsserNode: EqDeEsserControlNode | null;
}

export const EQ_MIN_FREQ_HZ = 20;
export const EQ_MAX_FREQ_HZ = 20000;
export const EQ_MIN_GAIN_DB = -18;
export const EQ_MAX_GAIN_DB = 18;
export const EQ_MIN_Q = 0.3;
export const EQ_MAX_Q = 12;
export const DE_ESSER_MIN_FREQ_HZ = 4000;
export const DE_ESSER_MAX_FREQ_HZ = 10000;
export const DE_ESSER_MIN_THRESHOLD_DB = -48;
export const DE_ESSER_MAX_THRESHOLD_DB = 0;
export const DE_ESSER_MIN_REDUCTION_DB = 0;
export const DE_ESSER_MAX_REDUCTION_DB = 18;
export const EQ_MAGNITUDE_CLAMP_DB = 24;

const REFERENCE_SAMPLE_RATE_HZ = 48000;
const DE_ESSER_NOTCH_Q = 3.2;
const LOG_MIN_FREQ = Math.log10(EQ_MIN_FREQ_HZ);
const LOG_MAX_FREQ = Math.log10(EQ_MAX_FREQ_HZ);
const LOG_FREQ_SPAN = LOG_MAX_FREQ - LOG_MIN_FREQ;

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

function freezeBand(band: EqBandConfig): EqBandConfig {
  return Object.freeze({
    id: band.id,
    label: band.label,
    type: band.type,
    freqHz: roundTo(clampFinite(band.freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000), 1),
    gainDb: roundTo(clampFinite(band.gainDb, EQ_MIN_GAIN_DB, EQ_MAX_GAIN_DB, 0), 2),
    q: roundTo(clampFinite(band.q, EQ_MIN_Q, EQ_MAX_Q, 1), 3),
    enabled: Boolean(band.enabled),
  });
}

function freezeDeEsser(deEsser: DeEsserConfig): DeEsserConfig {
  return Object.freeze({
    enabled: Boolean(deEsser.enabled),
    centerFreqHz: roundTo(
      clampFinite(deEsser.centerFreqHz, DE_ESSER_MIN_FREQ_HZ, DE_ESSER_MAX_FREQ_HZ, 6800),
      1,
    ),
    thresholdDb: roundTo(
      clampFinite(deEsser.thresholdDb, DE_ESSER_MIN_THRESHOLD_DB, DE_ESSER_MAX_THRESHOLD_DB, -24),
      1,
    ),
    reductionDb: roundTo(
      clampFinite(deEsser.reductionDb, DE_ESSER_MIN_REDUCTION_DB, DE_ESSER_MAX_REDUCTION_DB, 0),
      1,
    ),
  });
}

function freezePreset(preset: VoiceEqPreset): VoiceEqPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    bands: Object.freeze(preset.bands.map(freezeBand)),
    deEsser: freezeDeEsser(preset.deEsser),
    voiceIsolationStrength: roundTo(clampFinite(preset.voiceIsolationStrength, 0, 1, 0), 2),
  });
}

const BROADCAST_DIALOGUE_PRESET: VoiceEqPreset = freezePreset({
  id: 'broadcast-dialogue',
  label: 'Broadcast Dialogue',
  shortLabel: 'Broadcast Dialogue',
  description:
    '80 Hz high-pass rolloff, gentle 250 Hz mud cut, +3 dB 3.2 kHz presence boost, and 6.8 kHz de-esser.',
  bands: [
    { id: 'b1-hpf', label: 'HPF 80 Hz', type: 'highpass', freqHz: 80, gainDb: 0, q: 0.707, enabled: true },
    { id: 'b2-mud', label: 'Mud Cut', type: 'peaking', freqHz: 250, gainDb: -2.5, q: 1.4, enabled: true },
    { id: 'b3-body', label: 'Mid Focus', type: 'peaking', freqHz: 1000, gainDb: 0.5, q: 1.0, enabled: true },
    { id: 'b4-presence', label: 'Presence', type: 'peaking', freqHz: 3200, gainDb: 3.0, q: 1.2, enabled: true },
    { id: 'b5-air', label: 'Air Shelf', type: 'highshelf', freqHz: 10000, gainDb: 1.0, q: 0.707, enabled: true },
  ],
  deEsser: {
    enabled: true,
    centerFreqHz: 6800,
    thresholdDb: -24,
    reductionDb: 3.5,
  },
  voiceIsolationStrength: 0.35,
});

const VOICE_ISOLATION_CLEAN_PRESET: VoiceEqPreset = freezePreset({
  id: 'voice-isolation-clean',
  label: 'Voice Isolation',
  shortLabel: 'Voice Isolation',
  description:
    '100 Hz high-pass filter with strong room-rumble and high-frequency hiss suppression plus high voice isolation.',
  bands: [
    { id: 'b1-hpf', label: 'HPF 100 Hz', type: 'highpass', freqHz: 100, gainDb: 0, q: 0.9, enabled: true },
    { id: 'b2-rumble', label: 'Rumble Cut', type: 'lowshelf', freqHz: 220, gainDb: -4.0, q: 0.8, enabled: true },
    { id: 'b3-room', label: 'Room Box', type: 'peaking', freqHz: 450, gainDb: -2.0, q: 1.6, enabled: true },
    { id: 'b4-clarity', label: 'Voice Clarity', type: 'peaking', freqHz: 2800, gainDb: 2.5, q: 1.2, enabled: true },
    { id: 'b5-hiss', label: 'Hiss Tame', type: 'highshelf', freqHz: 9500, gainDb: -4.5, q: 0.707, enabled: true },
  ],
  deEsser: {
    enabled: true,
    centerFreqHz: 7200,
    thresholdDb: -26,
    reductionDb: 4.0,
  },
  voiceIsolationStrength: 0.85,
});

const DE_ESS_CRISP_PODCAST_PRESET: VoiceEqPreset = freezePreset({
  id: 'de-ess-crisp-podcast',
  label: 'De-Ess Podcast',
  shortLabel: 'De-Ess Podcast',
  description:
    'Warm +2 dB 140 Hz low shelf with targeted -5 dB sibilance de-essing at 6.5 kHz for crisp podcast speech.',
  bands: [
    { id: 'b1-hpf', label: 'HPF 75 Hz', type: 'highpass', freqHz: 75, gainDb: 0, q: 0.707, enabled: true },
    { id: 'b2-warmth', label: 'Warm Shelf', type: 'lowshelf', freqHz: 140, gainDb: 2.0, q: 0.8, enabled: true },
    { id: 'b3-clean', label: 'Low-Mid Cut', type: 'peaking', freqHz: 350, gainDb: -1.5, q: 1.5, enabled: true },
    { id: 'b4-crisp', label: 'Crisp Mid', type: 'peaking', freqHz: 3500, gainDb: 2.0, q: 1.1, enabled: true },
    { id: 'b5-air', label: 'Top Polish', type: 'highshelf', freqHz: 12000, gainDb: 1.5, q: 0.707, enabled: true },
  ],
  deEsser: {
    enabled: true,
    centerFreqHz: 6500,
    thresholdDb: -22,
    reductionDb: 5.0,
  },
  voiceIsolationStrength: 0.5,
});

const FLAT_BYPASS_PRESET: VoiceEqPreset = freezePreset({
  id: 'flat-bypass',
  label: 'Flat',
  shortLabel: 'Flat',
  description: '0 dB flat reference response with all EQ bands, de-esser, and voice isolation bypassed.',
  bands: [
    { id: 'b1-hpf', label: 'HPF 80 Hz', type: 'highpass', freqHz: 80, gainDb: 0, q: 0.707, enabled: false },
    { id: 'b2-low', label: 'Low Shelf', type: 'lowshelf', freqHz: 200, gainDb: 0, q: 0.707, enabled: false },
    { id: 'b3-mid', label: 'Mid Peak', type: 'peaking', freqHz: 1000, gainDb: 0, q: 1.0, enabled: false },
    { id: 'b4-highmid', label: 'Presence', type: 'peaking', freqHz: 3200, gainDb: 0, q: 1.2, enabled: false },
    { id: 'b5-high', label: 'High Shelf', type: 'highshelf', freqHz: 10000, gainDb: 0, q: 0.707, enabled: false },
  ],
  deEsser: {
    enabled: false,
    centerFreqHz: 6800,
    thresholdDb: -24,
    reductionDb: 0,
  },
  voiceIsolationStrength: 0,
});

export const PARAMETRIC_EQ_PRESETS: readonly VoiceEqPreset[] = Object.freeze([
  BROADCAST_DIALOGUE_PRESET,
  VOICE_ISOLATION_CLEAN_PRESET,
  DE_ESS_CRISP_PODCAST_PRESET,
  FLAT_BYPASS_PRESET,
]);

export const PARAMETRIC_EQ_PRESET_MAP: ReadonlyMap<VoiceEqPresetId, VoiceEqPreset> = new Map(
  PARAMETRIC_EQ_PRESETS.map((preset) => [preset.id, preset]),
);

export const DEFAULT_PARAMETRIC_EQ_PRESET_ID: VoiceEqPresetId = 'broadcast-dialogue';

export function getParametricEqPreset(id: string | null | undefined): VoiceEqPreset {
  if (typeof id !== 'string') return BROADCAST_DIALOGUE_PRESET;
  return PARAMETRIC_EQ_PRESET_MAP.get(id as VoiceEqPresetId) ?? BROADCAST_DIALOGUE_PRESET;
}

interface BiquadCoefficients {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a0: number;
  readonly a1: number;
  readonly a2: number;
}

function computeBiquadCoefficients(
  type: EqBandType,
  freqHz: number,
  gainDb: number,
  q: number,
): BiquadCoefficients {
  const safeFreq = clampFinite(freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000);
  const safeGain = clampFinite(gainDb, EQ_MIN_GAIN_DB, EQ_MAX_GAIN_DB, 0);
  const safeQ = clampFinite(q, EQ_MIN_Q, EQ_MAX_Q, 0.707);

  const w0 = (2 * Math.PI * safeFreq) / REFERENCE_SAMPLE_RATE_HZ;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * safeQ);
  const amp = Math.pow(10, safeGain / 40);

  if (type === 'highpass') {
    const onePlusCos = 1 + cosW0;
    return {
      b0: onePlusCos / 2,
      b1: -onePlusCos,
      b2: onePlusCos / 2,
      a0: 1 + alpha,
      a1: -2 * cosW0,
      a2: 1 - alpha,
    };
  }

  if (type === 'peaking') {
    return {
      b0: 1 + alpha * amp,
      b1: -2 * cosW0,
      b2: 1 - alpha * amp,
      a0: 1 + alpha / amp,
      a1: -2 * cosW0,
      a2: 1 - alpha / amp,
    };
  }

  const twoSqrtAAlpha = 2 * Math.sqrt(amp) * alpha;
  const aPlus1 = amp + 1;
  const aMinus1 = amp - 1;

  if (type === 'lowshelf') {
    return {
      b0: amp * (aPlus1 - aMinus1 * cosW0 + twoSqrtAAlpha),
      b1: 2 * amp * (aMinus1 - aPlus1 * cosW0),
      b2: amp * (aPlus1 - aMinus1 * cosW0 - twoSqrtAAlpha),
      a0: aPlus1 + aMinus1 * cosW0 + twoSqrtAAlpha,
      a1: -2 * (aMinus1 + aPlus1 * cosW0),
      a2: aPlus1 + aMinus1 * cosW0 - twoSqrtAAlpha,
    };
  }

  // highshelf
  return {
    b0: amp * (aPlus1 + aMinus1 * cosW0 + twoSqrtAAlpha),
    b1: -2 * amp * (aMinus1 + aPlus1 * cosW0),
    b2: amp * (aPlus1 + aMinus1 * cosW0 - twoSqrtAAlpha),
    a0: aPlus1 - aMinus1 * cosW0 + twoSqrtAAlpha,
    a1: 2 * (aMinus1 - aPlus1 * cosW0),
    a2: aPlus1 - aMinus1 * cosW0 - twoSqrtAAlpha,
  };
}

function evaluateBiquadDb(coeff: BiquadCoefficients, evalFreqHz: number): number {
  const w = (2 * Math.PI * evalFreqHz) / REFERENCE_SAMPLE_RATE_HZ;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = coeff.b0 + coeff.b1 * cosW + coeff.b2 * cos2W;
  const numIm = -coeff.b1 * sinW - coeff.b2 * sin2W;
  const denRe = coeff.a0 + coeff.a1 * cosW + coeff.a2 * cos2W;
  const denIm = -coeff.a1 * sinW - coeff.a2 * sin2W;

  const numSq = numRe * numRe + numIm * numIm;
  const denSq = denRe * denRe + denIm * denIm;
  if (!Number.isFinite(numSq) || !Number.isFinite(denSq) || denSq <= 1e-18) {
    return 0;
  }
  if (numSq <= 1e-18) {
    return -EQ_MAGNITUDE_CLAMP_DB;
  }
  const db = 10 * Math.log10(numSq / denSq);
  return clampFinite(db, -EQ_MAGNITUDE_CLAMP_DB, EQ_MAGNITUDE_CLAMP_DB, 0);
}

/**
 * Analytically evaluates the combined 5-band parametric EQ + optional de-esser magnitude
 * response in dB at any frequency (20 Hz–20 kHz), with strict finite clamping.
 */
export function evaluateEqMagnitudeDb(
  freqHz: number,
  bands: readonly EqBandConfig[],
  deEsser?: DeEsserConfig,
): number {
  const safeFreq = clampFinite(freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000);
  const safeBands = Array.isArray(bands) ? bands : [];

  let totalDb = 0;

  for (const band of safeBands) {
    if (!band || !band.enabled) continue;
    const bandFreq = clampFinite(band.freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000);
    const bandGain = clampFinite(band.gainDb, EQ_MIN_GAIN_DB, EQ_MAX_GAIN_DB, 0);
    const bandQ = clampFinite(band.q, EQ_MIN_Q, EQ_MAX_Q, 1);

    if (band.type !== 'highpass' && Math.abs(bandGain) < 1e-6) {
      continue;
    }

    const coeff = computeBiquadCoefficients(band.type, bandFreq, bandGain, bandQ);
    totalDb += evaluateBiquadDb(coeff, safeFreq);
  }

  if (deEsser && deEsser.enabled) {
    const reductionDb = clampFinite(
      deEsser.reductionDb,
      DE_ESSER_MIN_REDUCTION_DB,
      DE_ESSER_MAX_REDUCTION_DB,
      0,
    );
    if (reductionDb > 1e-6) {
      const centerFreqHz = clampFinite(
        deEsser.centerFreqHz,
        DE_ESSER_MIN_FREQ_HZ,
        DE_ESSER_MAX_FREQ_HZ,
        6800,
      );
      const deEssCoeff = computeBiquadCoefficients(
        'peaking',
        centerFreqHz,
        -reductionDb,
        DE_ESSER_NOTCH_Q,
      );
      totalDb += evaluateBiquadDb(deEssCoeff, safeFreq);
    }
  }

  return roundTo(clampFinite(totalDb, -EQ_MAGNITUDE_CLAMP_DB, EQ_MAGNITUDE_CLAMP_DB, 0), 3);
}

function isVoiceEqPreset(
  value: VoiceEqPreset | readonly EqBandConfig[],
): value is VoiceEqPreset {
  return !Array.isArray(value) && typeof value === 'object' && value !== null && 'bands' in value;
}

/**
 * Samples log-spaced frequencies from 20 Hz to 20 kHz and outputs deterministic,
 * clamped, finite SVG curve/area paths, 0 dB centerline Y, and band control node positions.
 */
export function buildParametricEqSvgCurve(
  presetOrBands: VoiceEqPreset | readonly EqBandConfig[],
  options: ParametricEqSvgOptions = {},
): ParametricEqSvgCurve {
  const bands: readonly EqBandConfig[] = isVoiceEqPreset(presetOrBands)
    ? presetOrBands.bands
    : Array.isArray(presetOrBands)
      ? presetOrBands
      : [];
  const deEsser: DeEsserConfig | undefined =
    options.deEsser ?? (isVoiceEqPreset(presetOrBands) ? presetOrBands.deEsser : undefined);

  const width = roundTo(clampFinite(options.width, 60, 2000, 320), 2);
  const height = roundTo(clampFinite(options.height, 32, 600, 76), 2);
  const maxPadding = Math.min(width, height) * 0.25;
  const padding = roundTo(clampFinite(options.padding, 0, maxPadding, 6), 2);
  const sampleCount = Math.round(clampFinite(options.sampleCount, 8, 256, 64));

  const minDb = clampFinite(options.minDb, -EQ_MAGNITUDE_CLAMP_DB, -3, EQ_MIN_GAIN_DB);
  const maxDb = clampFinite(options.maxDb, 3, EQ_MAGNITUDE_CLAMP_DB, EQ_MAX_GAIN_DB);
  const dbSpan = Math.max(1, maxDb - minDb);

  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);

  const freqToX = (freqHz: number): number => {
    const safeFreq = clampFinite(freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000);
    const ratio = (Math.log10(safeFreq) - LOG_MIN_FREQ) / LOG_FREQ_SPAN;
    const x = padding + ratio * innerW;
    return roundTo(clampFinite(x, padding, width - padding, padding), 2);
  };

  const dbToY = (db: number): number => {
    const safeDb = clampFinite(db, minDb, maxDb, 0);
    const ratio = (safeDb - minDb) / dbSpan;
    const y = padding + (1 - ratio) * innerH;
    return roundTo(clampFinite(y, padding, height - padding, padding + innerH / 2), 2);
  };

  const zeroDbY = dbToY(0);

  const points: EqCurvePoint[] = [];
  const curveCommands: string[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const t = sampleCount === 1 ? 0.5 : i / (sampleCount - 1);
    const freqHz = roundTo(Math.pow(10, LOG_MIN_FREQ + t * LOG_FREQ_SPAN), 1);
    const gainDb = evaluateEqMagnitudeDb(freqHz, bands, deEsser);
    const x = freqToX(freqHz);
    const y = dbToY(gainDb);

    curveCommands.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
    points.push(
      Object.freeze({
        x,
        y,
        freqHz,
        gainDb,
      }),
    );
  }

  const curvePath = curveCommands.join(' ');
  const firstX = points[0]?.x ?? padding;
  const lastX = points[points.length - 1]?.x ?? width - padding;
  const areaPath =
    points.length > 0 ? `${curvePath} L${lastX} ${zeroDbY} L${firstX} ${zeroDbY} Z` : '';

  const bandNodes: EqBandControlNode[] = bands.map((band, idx) => {
    const safeFreq = roundTo(clampFinite(band.freqHz, EQ_MIN_FREQ_HZ, EQ_MAX_FREQ_HZ, 1000), 1);
    const safeGain = roundTo(clampFinite(band.gainDb, EQ_MIN_GAIN_DB, EQ_MAX_GAIN_DB, 0), 2);
    const evaluatedDb = evaluateEqMagnitudeDb(safeFreq, bands, deEsser);
    return Object.freeze({
      id: band.id || `band-${idx + 1}`,
      label: band.label || `Band ${idx + 1}`,
      type: band.type,
      x: freqToX(safeFreq),
      y: dbToY(evaluatedDb),
      freqHz: safeFreq,
      gainDb: safeGain,
      enabled: Boolean(band.enabled),
    });
  });

  let deEsserNode: EqDeEsserControlNode | null = null;
  if (deEsser) {
    const safeCenter = roundTo(
      clampFinite(deEsser.centerFreqHz, DE_ESSER_MIN_FREQ_HZ, DE_ESSER_MAX_FREQ_HZ, 6800),
      1,
    );
    const safeReduction = roundTo(
      clampFinite(deEsser.reductionDb, DE_ESSER_MIN_REDUCTION_DB, DE_ESSER_MAX_REDUCTION_DB, 0),
      1,
    );
    const evaluatedDb = evaluateEqMagnitudeDb(safeCenter, bands, deEsser);
    deEsserNode = Object.freeze({
      x: freqToX(safeCenter),
      y: dbToY(evaluatedDb),
      freqHz: safeCenter,
      reductionDb: safeReduction,
      enabled: Boolean(deEsser.enabled),
    });
  }

  return Object.freeze({
    width,
    height,
    zeroDbY,
    curvePath,
    areaPath,
    points: Object.freeze(points),
    bandNodes: Object.freeze(bandNodes),
    deEsserNode,
  });
}

/**
 * Formats a concise human-readable summary of a voice/broadcast EQ preset
 * (active bands, de-esser dB reduction, and voice isolation strength %).
 */
export function summarizeEqPreset(preset: VoiceEqPreset): string {
  const totalBands = preset.bands.length;
  const activeBands = preset.bands.filter((band) => band.enabled).length;
  const bandPart =
    activeBands === 0 ? `0/${totalBands} bands (Bypass)` : `${activeBands}/${totalBands} bands active`;

  const reductionDb = roundTo(
    clampFinite(preset.deEsser.reductionDb, DE_ESSER_MIN_REDUCTION_DB, DE_ESSER_MAX_REDUCTION_DB, 0),
    1,
  );
  const centerKhz = roundTo(
    clampFinite(preset.deEsser.centerFreqHz, DE_ESSER_MIN_FREQ_HZ, DE_ESSER_MAX_FREQ_HZ, 6800) /
      1000,
    1,
  );
  const deEsserPart =
    preset.deEsser.enabled && reductionDb > 0
      ? `De-Ess -${reductionDb.toFixed(1)} dB @ ${centerKhz.toFixed(1)} kHz`
      : 'De-Ess Off';

  const isoPct = Math.round(clampFinite(preset.voiceIsolationStrength, 0, 1, 0) * 100);
  return `${preset.label} · ${bandPart} · ${deEsserPart} · Voice Isolation ${isoPct}%`;
}

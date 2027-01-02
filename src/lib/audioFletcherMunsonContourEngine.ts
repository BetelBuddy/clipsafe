/**
 * Pro-NLE Phase 147 — Pure Zero-Dep Audio Broadcast Stereo Fletcher-Munson
 * Equal-Loudness Contour & Reference Monitor Calibration Engine.
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioFletcherMunsonContourMode =
  | 'iso226-loudness-comp'
  | 'late-night-low-spl'
  | 'nearfield-monitor-cal'
  | 'broadcast-85db-reference';

export type AudioFletcherMunsonContourPresetId =
  | 'late-night-60db-contour'
  | 'studio-79db-nearfield'
  | 'cinema-85db-reference'
  | 'laptop-speaker-translate';

export interface AudioFletcherMunsonContourConfig {
  readonly enabled: boolean;
  readonly mode: AudioFletcherMunsonContourMode;
  /** Target studio reference monitoring level in dB SPL (60..100). */
  readonly referenceSplDb: number;
  /** Actual playback listening level in dB SPL (45..95). */
  readonly listeningSplDb: number;
  /** ISO 226 / Fletcher-Munson contour compensation intensity percentage (0..100). */
  readonly contourStrength: number;
  /** Desk / wall acoustic boundary low-frequency monitor trim in dB (-12..6). */
  readonly roomBoundaryTrimDb: number;
  /** High-frequency tweeter axis calibration tilt in dB (-6..6). */
  readonly tweeterTiltDb: number;
  /** Ear-canal 3 kHz vocal/dialogue presence calibration trim in dB (-4..4). */
  readonly midPresenceDb: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly mix: number;
}

export interface AudioFletcherMunsonContourPreset {
  readonly id: AudioFletcherMunsonContourPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioFletcherMunsonContourConfig>;
}

export interface AudioFletcherMunsonContourTelemetry {
  readonly active: boolean;
  /** Reference SPL minus listening SPL (+dB when monitoring quieter than reference). */
  readonly splDeltaDb: number;
  /** Net low-bass contour + room-boundary shelf gain in dB at 85 Hz. */
  readonly lowContourGainDb: number;
  /** Net 3 kHz ear-canal / presence bell gain in dB. */
  readonly midPresenceGainDb: number;
  /** Net high-presence contour + tweeter tilt shelf gain in dB at 8.5 kHz. */
  readonly highContourGainDb: number;
  readonly effectiveBoundaryTrimDb: number;
  readonly effectiveTweeterTiltDb: number;
  readonly estimatedHeadroomDb: number;
}

export interface AudioFletcherMunsonContourStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly outputPeakDbtp: number;
  readonly splDeltaDb: number;
  readonly lowContourGainDb: number;
  readonly midPresenceGainDb: number;
  readonly highContourGainDb: number;
}

export const AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_FLETCHER_MUNSON_CONTOUR_MODES: readonly AudioFletcherMunsonContourMode[] =
  Object.freeze([
    'iso226-loudness-comp',
    'late-night-low-spl',
    'nearfield-monitor-cal',
    'broadcast-85db-reference',
  ]);

export const AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS = Object.freeze({
  referenceSplDb: Object.freeze({ min: 60, max: 100, default: 85 }),
  listeningSplDb: Object.freeze({ min: 45, max: 95, default: 85 }),
  contourStrength: Object.freeze({ min: 0, max: 100, default: 100 }),
  roomBoundaryTrimDb: Object.freeze({ min: -12, max: 6, default: 0 }),
  tweeterTiltDb: Object.freeze({ min: -6, max: 6, default: 0 }),
  midPresenceDb: Object.freeze({ min: -4, max: 4, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
  sampleRate: Object.freeze({ min: 8000, max: 192000, default: 48000 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(linear);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const limit = AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  const knee = limit * 0.92;
  if (abs <= knee) return sample;
  const excess = (abs - knee) / (limit - knee);
  const compressed = knee + (limit - knee) * Math.tanh(excess);
  return sample < 0 ? -Math.min(limit, compressed) : Math.min(limit, compressed);
}

export function sanitizeAudioFletcherMunsonContourMode(
  mode: unknown,
): AudioFletcherMunsonContourMode {
  switch (mode) {
    case 'iso226-loudness-comp':
    case 'late-night-low-spl':
    case 'nearfield-monitor-cal':
    case 'broadcast-85db-reference':
      return mode;
    default:
      return 'iso226-loudness-comp';
  }
}

export function getAudioFletcherMunsonContourModeLabel(
  mode: AudioFletcherMunsonContourMode,
): string {
  switch (mode) {
    case 'iso226-loudness-comp':
      return 'ISO 226 Loudness Comp';
    case 'late-night-low-spl':
      return 'Late-Night Low SPL';
    case 'nearfield-monitor-cal':
      return 'Nearfield Monitor Cal';
    case 'broadcast-85db-reference':
      return 'Broadcast 85 dB Ref';
  }
}

function getModeContourWeights(mode: AudioFletcherMunsonContourMode): {
  readonly lowSlopePerSplDb: number;
  readonly midSlopePerSplDb: number;
  readonly highSlopePerSplDb: number;
  readonly lowShelfHz: number;
  readonly midBellHz: number;
  readonly highShelfHz: number;
} {
  switch (mode) {
    case 'iso226-loudness-comp':
      return {
        lowSlopePerSplDb: 0.24,
        midSlopePerSplDb: -0.02,
        highSlopePerSplDb: 0.11,
        lowShelfHz: 85,
        midBellHz: 3000,
        highShelfHz: 8500,
      };
    case 'late-night-low-spl':
      return {
        lowSlopePerSplDb: 0.28,
        midSlopePerSplDb: 0.03,
        highSlopePerSplDb: 0.13,
        lowShelfHz: 95,
        midBellHz: 2800,
        highShelfHz: 8000,
      };
    case 'nearfield-monitor-cal':
      return {
        lowSlopePerSplDb: 0.18,
        midSlopePerSplDb: 0.0,
        highSlopePerSplDb: 0.08,
        lowShelfHz: 110,
        midBellHz: 3100,
        highShelfHz: 9000,
      };
    case 'broadcast-85db-reference':
      return {
        lowSlopePerSplDb: 0.22,
        midSlopePerSplDb: 0.02,
        highSlopePerSplDb: 0.1,
        lowShelfHz: 80,
        midBellHz: 3200,
        highShelfHz: 10000,
      };
  }
}

export function createBypassAudioFletcherMunsonContourConfig(): Readonly<AudioFletcherMunsonContourConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'iso226-loudness-comp' as AudioFletcherMunsonContourMode,
    referenceSplDb: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.referenceSplDb.default,
    listeningSplDb: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.listeningSplDb.default,
    contourStrength: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.contourStrength.default,
    roomBoundaryTrimDb: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.roomBoundaryTrimDb.default,
    tweeterTiltDb: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.tweeterTiltDb.default,
    midPresenceDb: AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.midPresenceDb.default,
    mix: 0,
  });
}

export function sanitizeAudioFletcherMunsonContourConfig(
  input?: Partial<AudioFletcherMunsonContourConfig> | null,
): Readonly<AudioFletcherMunsonContourConfig> {
  const src = input ?? {};
  const limits = AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS;
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeAudioFletcherMunsonContourMode(src.mode),
    referenceSplDb: roundTo(
      clampFinite(
        src.referenceSplDb,
        limits.referenceSplDb.min,
        limits.referenceSplDb.max,
        limits.referenceSplDb.default,
      ),
      1,
    ),
    listeningSplDb: roundTo(
      clampFinite(
        src.listeningSplDb,
        limits.listeningSplDb.min,
        limits.listeningSplDb.max,
        limits.listeningSplDb.default,
      ),
      1,
    ),
    contourStrength: roundTo(
      clampFinite(
        src.contourStrength,
        limits.contourStrength.min,
        limits.contourStrength.max,
        limits.contourStrength.default,
      ),
      1,
    ),
    roomBoundaryTrimDb: roundTo(
      clampFinite(
        src.roomBoundaryTrimDb,
        limits.roomBoundaryTrimDb.min,
        limits.roomBoundaryTrimDb.max,
        limits.roomBoundaryTrimDb.default,
      ),
      2,
    ),
    tweeterTiltDb: roundTo(
      clampFinite(
        src.tweeterTiltDb,
        limits.tweeterTiltDb.min,
        limits.tweeterTiltDb.max,
        limits.tweeterTiltDb.default,
      ),
      2,
    ),
    midPresenceDb: roundTo(
      clampFinite(
        src.midPresenceDb,
        limits.midPresenceDb.min,
        limits.midPresenceDb.max,
        limits.midPresenceDb.default,
      ),
      2,
    ),
    mix: roundTo(
      clampFinite(src.mix, limits.mix.min, limits.mix.max, limits.mix.default),
      1,
    ),
  });
}

export function isAudioFletcherMunsonContourBypassed(
  config?: Partial<AudioFletcherMunsonContourConfig> | null,
): boolean {
  const safe = sanitizeAudioFletcherMunsonContourConfig(config);
  return !safe.enabled || safe.mix <= 0;
}

export const AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS: readonly AudioFletcherMunsonContourPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'late-night-60db-contour' as AudioFletcherMunsonContourPresetId,
      label: 'Late-Night 60 dB Contour',
      description:
        'ISO 226 Fletcher-Munson equal-loudness compensation for quiet 60 dB SPL late-night editing against an 85 dB reference, restoring perceived sub-bass weight and high-end air.',
      config: sanitizeAudioFletcherMunsonContourConfig({
        enabled: true,
        mode: 'late-night-low-spl',
        referenceSplDb: 85,
        listeningSplDb: 60,
        contourStrength: 85,
        roomBoundaryTrimDb: -1.0,
        tweeterTiltDb: 0.5,
        midPresenceDb: 0.5,
        mix: 90,
      }),
    }),
    Object.freeze({
      id: 'studio-79db-nearfield' as AudioFletcherMunsonContourPresetId,
      label: 'Studio 79 dB Nearfield',
      description:
        'Small-room 79 dB SPL nearfield monitor calibration applying -2.5 dB desk/wall boundary bass trim, gentle tweeter damping, and subtle low-SPL contour compensation.',
      config: sanitizeAudioFletcherMunsonContourConfig({
        enabled: true,
        mode: 'nearfield-monitor-cal',
        referenceSplDb: 85,
        listeningSplDb: 79,
        contourStrength: 70,
        roomBoundaryTrimDb: -2.5,
        tweeterTiltDb: -0.5,
        midPresenceDb: 0,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'cinema-85db-reference' as AudioFletcherMunsonContourPresetId,
      label: 'Cinema 85 dB Reference',
      description:
        'SMPTE/EBU 85 dB SPL broadcast and theatrical reference monitor curve with mild room-boundary bass control, +1.0 dB 3 kHz dialogue focus, and open top-end translation.',
      config: sanitizeAudioFletcherMunsonContourConfig({
        enabled: true,
        mode: 'broadcast-85db-reference',
        referenceSplDb: 85,
        listeningSplDb: 85,
        contourStrength: 100,
        roomBoundaryTrimDb: -1.5,
        tweeterTiltDb: 0.5,
        midPresenceDb: 1.0,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'laptop-speaker-translate' as AudioFletcherMunsonContourPresetId,
      label: 'Laptop Speaker Translate',
      description:
        'Consumer 68 dB SPL laptop and mobile speaker translation check trimming muddy desk bass (-4.0 dB) while lifting 3 kHz intelligibility and upper-presence contour.',
      config: sanitizeAudioFletcherMunsonContourConfig({
        enabled: true,
        mode: 'iso226-loudness-comp',
        referenceSplDb: 85,
        listeningSplDb: 68,
        contourStrength: 95,
        roomBoundaryTrimDb: -4.0,
        tweeterTiltDb: 1.5,
        midPresenceDb: 1.5,
        mix: 85,
      }),
    }),
  ]);

export const AUDIO_FLETCHER_MUNSON_CONTOUR_PRESET_MAP: ReadonlyMap<
  AudioFletcherMunsonContourPresetId,
  AudioFletcherMunsonContourPreset
> = new Map(
  AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioFletcherMunsonContourPresetById(
  presetId: unknown,
): AudioFletcherMunsonContourPreset | null {
  if (typeof presetId !== 'string') return null;
  return (
    AUDIO_FLETCHER_MUNSON_CONTOUR_PRESET_MAP.get(
      presetId as AudioFletcherMunsonContourPresetId,
    ) ?? null
  );
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

function makeIdentityBiquad(): BiquadCoeffs {
  return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
}

function designLowShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) return makeIdentityBiquad();
  const safeFreq = Math.max(20, Math.min(sampleRate * 0.42, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha =
    (sinW0 / 2) * Math.sqrt(Math.max(0.01, (A + 1 / A) * (1 / slope - 1) + 2));
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  const b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
  const b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = -2 * (A - 1 + (A + 1) * cosW0);
  const a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;

  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return makeIdentityBiquad();
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function designHighShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) return makeIdentityBiquad();
  const safeFreq = Math.max(200, Math.min(sampleRate * 0.45, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha =
    (sinW0 / 2) * Math.sqrt(Math.max(0.01, (A + 1 / A) * (1 / slope - 1) + 2));
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  const b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
  const b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = 2 * (A - 1 - (A + 1) * cosW0);
  const a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;

  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return makeIdentityBiquad();
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function designPeakingEqBiquad(
  freqHz: number,
  gainDb: number,
  q: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) return makeIdentityBiquad();
  const safeFreq = Math.max(100, Math.min(sampleRate * 0.45, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));

  const b0 = 1 + alpha * A;
  const b1 = -2 * cosW0;
  const b2 = 1 - alpha * A;
  const a0 = 1 + alpha / A;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha / A;

  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return makeIdentityBiquad();
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function computeEffectiveContourGains(
  config: Readonly<AudioFletcherMunsonContourConfig>,
): {
  readonly splDeltaDb: number;
  readonly lowContourGainDb: number;
  readonly midPresenceGainDb: number;
  readonly highContourGainDb: number;
  readonly lowShelfHz: number;
  readonly midBellHz: number;
  readonly highShelfHz: number;
} {
  const weights = getModeContourWeights(config.mode);
  const splDeltaDb = roundTo(config.referenceSplDb - config.listeningSplDb, 1);
  const strengthScale = config.contourStrength / 100;

  // Positive splDeltaDb (listening quieter than reference) boosts bass & presence contour.
  const rawLow = splDeltaDb * weights.lowSlopePerSplDb * strengthScale + config.roomBoundaryTrimDb;
  const rawMid = splDeltaDb * weights.midSlopePerSplDb * strengthScale + config.midPresenceDb;
  const rawHigh = splDeltaDb * weights.highSlopePerSplDb * strengthScale + config.tweeterTiltDb;

  return {
    splDeltaDb,
    lowContourGainDb: roundTo(clampFinite(rawLow, -15, 12, 0), 2),
    midPresenceGainDb: roundTo(clampFinite(rawMid, -6, 6, 0), 2),
    highContourGainDb: roundTo(clampFinite(rawHigh, -10, 10, 0), 2),
    lowShelfHz: weights.lowShelfHz,
    midBellHz: weights.midBellHz,
    highShelfHz: weights.highShelfHz,
  };
}

export function analyzeAudioFletcherMunsonContourTelemetry(
  config?: Partial<AudioFletcherMunsonContourConfig> | null,
): Readonly<AudioFletcherMunsonContourTelemetry> {
  const safe = sanitizeAudioFletcherMunsonContourConfig(config);
  const active = !isAudioFletcherMunsonContourBypassed(safe);
  if (!active) {
    return Object.freeze({
      active: false,
      splDeltaDb: 0,
      lowContourGainDb: 0,
      midPresenceGainDb: 0,
      highContourGainDb: 0,
      effectiveBoundaryTrimDb: 0,
      effectiveTweeterTiltDb: 0,
      estimatedHeadroomDb: 0,
    });
  }

  const mixRatio = safe.mix / 100;
  const gains = computeEffectiveContourGains(safe);
  const lowEff = roundTo(gains.lowContourGainDb * mixRatio, 2);
  const midEff = roundTo(gains.midPresenceGainDb * mixRatio, 2);
  const highEff = roundTo(gains.highContourGainDb * mixRatio, 2);
  const peakBoost = Math.max(0, lowEff, midEff, highEff);
  const estimatedHeadroomDb = roundTo(Math.max(0, 12 - peakBoost), 2);

  return Object.freeze({
    active: true,
    splDeltaDb: gains.splDeltaDb,
    lowContourGainDb: lowEff,
    midPresenceGainDb: midEff,
    highContourGainDb: highEff,
    effectiveBoundaryTrimDb: roundTo(safe.roomBoundaryTrimDb * mixRatio, 2),
    effectiveTweeterTiltDb: roundTo(safe.tweeterTiltDb * mixRatio, 2),
    estimatedHeadroomDb,
  });
}

export function processAudioFletcherMunsonContourStereo(
  left: Float32Array,
  right: Float32Array,
  config?: Partial<AudioFletcherMunsonContourConfig> | null,
  sampleRate = AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.sampleRate.default,
): Readonly<AudioFletcherMunsonContourStereoResult> {
  const safe = sanitizeAudioFletcherMunsonContourConfig(config);
  const safeRate = clampFinite(
    sampleRate,
    AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.sampleRate.min,
    AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.sampleRate.max,
    AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS.sampleRate.default,
  );
  const length = Math.min(left.length, right.length);

  if (isAudioFletcherMunsonContourBypassed(safe) || length === 0) {
    const outL = new Float32Array(length);
    const outR = new Float32Array(length);
    let peakAbs = 0;
    for (let i = 0; i < length; i += 1) {
      const l = left[i] ?? 0;
      const r = right[i] ?? 0;
      outL[i] = l;
      outR[i] = r;
      const absL = Math.abs(l);
      const absR = Math.abs(r);
      if (absL > peakAbs) peakAbs = absL;
      if (absR > peakAbs) peakAbs = absR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 6),
      outputPeakDbtp: roundTo(linearToDb(peakAbs), 2),
      splDeltaDb: 0,
      lowContourGainDb: 0,
      midPresenceGainDb: 0,
      highContourGainDb: 0,
    });
  }

  const gains = computeEffectiveContourGains(safe);
  const lowCoeffs = designLowShelfBiquad(
    gains.lowShelfHz,
    gains.lowContourGainDb,
    0.72,
    safeRate,
  );
  const midCoeffs = designPeakingEqBiquad(
    gains.midBellHz,
    gains.midPresenceGainDb,
    1.1,
    safeRate,
  );
  const highCoeffs = designHighShelfBiquad(
    gains.highShelfHz,
    gains.highContourGainDb,
    0.75,
    safeRate,
  );

  // Subtle auto-trim headroom guard when applying large low-SPL boosts so output stays musical
  const maxBoostDb = Math.max(
    0,
    gains.lowContourGainDb,
    gains.midPresenceGainDb,
    gains.highContourGainDb,
  );
  const trimGain = maxBoostDb > 3 ? Math.pow(10, -((maxBoostDb - 3) * 0.25) / 20) : 1;

  const wet = safe.mix / 100;
  const dry = 1 - wet;

  const outL = new Float32Array(length);
  const outR = new Float32Array(length);

  // Independent Direct Form II Transposed states for L and R across 3 cascaded biquads
  let lLowZ1 = 0;
  let lLowZ2 = 0;
  let lMidZ1 = 0;
  let lMidZ2 = 0;
  let lHighZ1 = 0;
  let lHighZ2 = 0;

  let rLowZ1 = 0;
  let rLowZ2 = 0;
  let rMidZ1 = 0;
  let rMidZ2 = 0;
  let rHighZ1 = 0;
  let rHighZ2 = 0;

  let peakAbs = 0;

  for (let i = 0; i < length; i += 1) {
    const rawL = left[i] ?? 0;
    const rawR = right[i] ?? 0;
    const inL = Number.isFinite(rawL) ? rawL : 0;
    const inR = Number.isFinite(rawR) ? rawR : 0;

    // Left channel cascade: low-shelf -> mid presence -> high-shelf
    const yL1 = lowCoeffs.b0 * inL + lLowZ1;
    lLowZ1 = lowCoeffs.b1 * inL - lowCoeffs.a1 * yL1 + lLowZ2;
    lLowZ2 = lowCoeffs.b2 * inL - lowCoeffs.a2 * yL1;

    const yL2 = midCoeffs.b0 * yL1 + lMidZ1;
    lMidZ1 = midCoeffs.b1 * yL1 - midCoeffs.a1 * yL2 + lMidZ2;
    lMidZ2 = midCoeffs.b2 * yL1 - midCoeffs.a2 * yL2;

    const yL3 = highCoeffs.b0 * yL2 + lHighZ1;
    lHighZ1 = highCoeffs.b1 * yL2 - highCoeffs.a1 * yL3 + lHighZ2;
    lHighZ2 = highCoeffs.b2 * yL2 - highCoeffs.a2 * yL3;

    // Right channel cascade: low-shelf -> mid presence -> high-shelf
    const yR1 = lowCoeffs.b0 * inR + rLowZ1;
    rLowZ1 = lowCoeffs.b1 * inR - lowCoeffs.a1 * yR1 + rLowZ2;
    rLowZ2 = lowCoeffs.b2 * inR - lowCoeffs.a2 * yR1;

    const yR2 = midCoeffs.b0 * yR1 + rMidZ1;
    rMidZ1 = midCoeffs.b1 * yR1 - midCoeffs.a1 * yR2 + rMidZ2;
    rMidZ2 = midCoeffs.b2 * yR1 - midCoeffs.a2 * yR2;

    const yR3 = highCoeffs.b0 * yR2 + rHighZ1;
    rHighZ1 = highCoeffs.b1 * yR2 - highCoeffs.a1 * yR3 + rHighZ2;
    rHighZ2 = highCoeffs.b2 * yR2 - highCoeffs.a2 * yR3;

    const mixedL = softCeilingSample(inL * dry + yL3 * trimGain * wet);
    const mixedR = softCeilingSample(inR * dry + yR3 * trimGain * wet);

    outL[i] = mixedL;
    outR[i] = mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;
  }

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 6),
    outputPeakDbtp: roundTo(linearToDb(peakAbs), 2),
    splDeltaDb: gains.splDeltaDb,
    lowContourGainDb: gains.lowContourGainDb,
    midPresenceGainDb: gains.midPresenceGainDb,
    highContourGainDb: gains.highContourGainDb,
  });
}

export function buildAudioFletcherMunsonContourFiltergraph(
  config?: Partial<AudioFletcherMunsonContourConfig> | null,
): string {
  const safe = sanitizeAudioFletcherMunsonContourConfig(config);
  if (isAudioFletcherMunsonContourBypassed(safe)) {
    return 'anull';
  }

  const mixRatio = safe.mix / 100;
  const gains = computeEffectiveContourGains(safe);
  const lowGain = roundTo(gains.lowContourGainDb * mixRatio, 2);
  const midGain = roundTo(gains.midPresenceGainDb * mixRatio, 2);
  const highGain = roundTo(gains.highContourGainDb * mixRatio, 2);

  const stages: string[] = [];

  if (Math.abs(lowGain) >= 0.05) {
    stages.push(`lowshelf=f=${gains.lowShelfHz}:t=s:w=0.72:g=${lowGain}`);
  }
  if (Math.abs(midGain) >= 0.05) {
    stages.push(`equalizer=f=${gains.midBellHz}:t=q:w=1.1:g=${midGain}`);
  }
  if (Math.abs(highGain) >= 0.05) {
    stages.push(`highshelf=f=${gains.highShelfHz}:t=s:w=0.75:g=${highGain}`);
  }

  if (stages.length === 0) {
    return 'anull';
  }

  stages.push(`alimiter=limit=${AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK}:attack=2:release=40:level=disabled`);
  return stages.join(',');
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

export function summarizeAudioFletcherMunsonContourConfig(
  config?: Partial<AudioFletcherMunsonContourConfig> | null,
): string {
  const safe = sanitizeAudioFletcherMunsonContourConfig(config);
  if (isAudioFletcherMunsonContourBypassed(safe)) {
    return 'Bypass (Fletcher-Munson contour off)';
  }

  const telemetry = analyzeAudioFletcherMunsonContourTelemetry(safe);
  const modeLabel = getAudioFletcherMunsonContourModeLabel(safe.mode);
  const deltaSign = telemetry.splDeltaDb > 0 ? `-${telemetry.splDeltaDb.toFixed(0)} dB` : `+${Math.abs(telemetry.splDeltaDb).toFixed(0)} dB`;
  return `${modeLabel} · ${Math.round(safe.referenceSplDb)}→${Math.round(safe.listeningSplDb)} dB (${deltaSign}) · Low ${formatSignedDb(telemetry.lowContourGainDb)} · High ${formatSignedDb(telemetry.highContourGainDb)} · Mix ${Math.round(safe.mix)}%`;
}

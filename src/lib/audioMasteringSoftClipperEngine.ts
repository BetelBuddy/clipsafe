/**
 * Pro-NLE Phase 139 — Pure Zero-Dep Audio Broadcast Stereo Mastering Soft-Clipper,
 * Oversampled Crest-Factor Sculptor & Harmonic Ceiling Engine.
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioMasteringSoftClipperMode =
  | 'hard-brickwall'
  | 'cubic-soft-knee'
  | 'tape-tanh-saturation'
  | 'tube-asymmetric-clip';

export type AudioMasteringSoftClipperOversampleFactor = 1 | 2 | 4;

export type AudioMasteringSoftClipperPresetId =
  | 'broadcast-loudness-polish'
  | 'master-bus-tape-clip'
  | 'drum-transient-shave'
  | 'warm-tube-maximizer';

export interface AudioMasteringSoftClipperConfig {
  readonly enabled: boolean;
  readonly mode: AudioMasteringSoftClipperMode;
  /** Input drive gain before clipping stage in dB (0..18). */
  readonly inputDriveDb: number;
  /** Output clipping ceiling in dBTP (-6..0). */
  readonly ceilingDb: number;
  /** Soft-knee transition softness percentage (0..100). */
  readonly kneeSoftness: number;
  /** Asymmetric harmonic bias percentage for even-order warmth (0..100). */
  readonly asymmetryBias: number;
  /** Stereo-linked gain-envelope coupling percentage (0..100). */
  readonly stereoLink: number;
  /** Linear-interpolated oversampling factor (1 | 2 | 4). */
  readonly oversampleFactor: AudioMasteringSoftClipperOversampleFactor;
  /** Post-clipper output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet blend percentage (0..100). */
  readonly dryWetMix: number;
}

export interface AudioMasteringSoftClipperPreset {
  readonly id: AudioMasteringSoftClipperPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioMasteringSoftClipperConfig>;
}

export interface AudioMasteringSoftClipperStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly clippedSamples: number;
}

export interface AudioMasteringSoftClipperTelemetry {
  readonly inputPeakDb: number;
  readonly outputPeakDb: number;
  readonly crestReductionDb: number;
  readonly clippedSamplePercent: number;
  readonly harmonicWarmthIndex: number;
}

export const AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_MASTERING_SOFT_CLIPPER_MODES: readonly AudioMasteringSoftClipperMode[] =
  Object.freeze([
    'hard-brickwall',
    'cubic-soft-knee',
    'tape-tanh-saturation',
    'tube-asymmetric-clip',
  ]);

export const AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS: readonly AudioMasteringSoftClipperOversampleFactor[] =
  Object.freeze([1, 2, 4]);

export const AUDIO_MASTERING_SOFT_CLIPPER_LIMITS = Object.freeze({
  inputDriveDb: Object.freeze({ min: 0, max: 18, default: 0 }),
  ceilingDb: Object.freeze({ min: -6, max: 0, default: -1.0 }),
  kneeSoftness: Object.freeze({ min: 0, max: 100, default: 45 }),
  asymmetryBias: Object.freeze({ min: 0, max: 100, default: 0 }),
  stereoLink: Object.freeze({ min: 0, max: 100, default: 75 }),
  oversampleFactor: Object.freeze({ default: 2 as AudioMasteringSoftClipperOversampleFactor }),
  outputTrimDb: Object.freeze({ min: -12, max: 6, default: 0 }),
  dryWetMix: Object.freeze({ min: 0, max: 100, default: 100 }),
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

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(linear);
}

export function sanitizeAudioMasteringSoftClipperMode(
  mode: unknown,
): AudioMasteringSoftClipperMode {
  switch (mode) {
    case 'hard-brickwall':
    case 'cubic-soft-knee':
    case 'tape-tanh-saturation':
    case 'tube-asymmetric-clip':
      return mode;
    default:
      return 'cubic-soft-knee';
  }
}

export function sanitizeAudioMasteringSoftClipperOversampleFactor(
  factor: unknown,
): AudioMasteringSoftClipperOversampleFactor {
  switch (factor) {
    case 1:
    case 2:
    case 4:
      return factor;
    default:
      return AUDIO_MASTERING_SOFT_CLIPPER_LIMITS.oversampleFactor.default;
  }
}

export function getAudioMasteringSoftClipperModeLabel(
  mode: AudioMasteringSoftClipperMode,
): string {
  switch (mode) {
    case 'hard-brickwall':
      return 'Hard Brickwall';
    case 'cubic-soft-knee':
      return 'Cubic Soft-Knee';
    case 'tape-tanh-saturation':
      return 'Tape Tanh';
    case 'tube-asymmetric-clip':
      return 'Tube Asymmetric';
  }
}

export function createBypassAudioMasteringSoftClipperConfig(): Readonly<AudioMasteringSoftClipperConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'cubic-soft-knee',
    inputDriveDb: 0,
    ceilingDb: -1.0,
    kneeSoftness: 45,
    asymmetryBias: 0,
    stereoLink: 75,
    oversampleFactor: 2,
    outputTrimDb: 0,
    dryWetMix: 0,
  });
}

export function sanitizeAudioMasteringSoftClipperConfig(
  raw: Partial<AudioMasteringSoftClipperConfig> | null | undefined,
): Readonly<AudioMasteringSoftClipperConfig> {
  const input = raw ?? {};
  const lim = AUDIO_MASTERING_SOFT_CLIPPER_LIMITS;
  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: sanitizeAudioMasteringSoftClipperMode(input.mode),
    inputDriveDb: roundTo(
      clampFinite(
        input.inputDriveDb,
        lim.inputDriveDb.min,
        lim.inputDriveDb.max,
        lim.inputDriveDb.default,
      ),
      2,
    ),
    ceilingDb: roundTo(
      clampFinite(input.ceilingDb, lim.ceilingDb.min, lim.ceilingDb.max, lim.ceilingDb.default),
      2,
    ),
    kneeSoftness: roundTo(
      clampFinite(
        input.kneeSoftness,
        lim.kneeSoftness.min,
        lim.kneeSoftness.max,
        lim.kneeSoftness.default,
      ),
      1,
    ),
    asymmetryBias: roundTo(
      clampFinite(
        input.asymmetryBias,
        lim.asymmetryBias.min,
        lim.asymmetryBias.max,
        lim.asymmetryBias.default,
      ),
      1,
    ),
    stereoLink: roundTo(
      clampFinite(input.stereoLink, lim.stereoLink.min, lim.stereoLink.max, lim.stereoLink.default),
      1,
    ),
    oversampleFactor: sanitizeAudioMasteringSoftClipperOversampleFactor(input.oversampleFactor),
    outputTrimDb: roundTo(
      clampFinite(
        input.outputTrimDb,
        lim.outputTrimDb.min,
        lim.outputTrimDb.max,
        lim.outputTrimDb.default,
      ),
      2,
    ),
    dryWetMix: roundTo(
      clampFinite(input.dryWetMix, lim.dryWetMix.min, lim.dryWetMix.max, lim.dryWetMix.default),
      1,
    ),
  });
}

export function isAudioMasteringSoftClipperBypassed(
  config: Partial<AudioMasteringSoftClipperConfig> | null | undefined,
): boolean {
  const safe = sanitizeAudioMasteringSoftClipperConfig(config);
  return !safe.enabled || safe.dryWetMix <= 0;
}

export const AUDIO_MASTERING_SOFT_CLIPPER_PRESETS: readonly AudioMasteringSoftClipperPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'broadcast-loudness-polish' as const,
      label: 'Broadcast Polish',
      description:
        'Smooth 3rd-order cubic soft-knee mastering polish at -1.0 dBTP ceiling with +3.5 dB drive, 45% knee softness, and 2× oversampling for clean broadcast loudness.',
      config: sanitizeAudioMasteringSoftClipperConfig({
        enabled: true,
        mode: 'cubic-soft-knee',
        inputDriveDb: 3.5,
        ceilingDb: -1.0,
        kneeSoftness: 45,
        asymmetryBias: 0,
        stereoLink: 80,
        oversampleFactor: 2,
        outputTrimDb: 0,
        dryWetMix: 100,
      }),
    }),
    Object.freeze({
      id: 'master-bus-tape-clip' as const,
      label: 'Master Tape Clip',
      description:
        'Symmetric hyperbolic-tangent analog tape crest-factor rounding at -0.5 dBTP ceiling with +5.0 dB drive and 60% warmth for cohesive master-bus glue.',
      config: sanitizeAudioMasteringSoftClipperConfig({
        enabled: true,
        mode: 'tape-tanh-saturation',
        inputDriveDb: 5.0,
        ceilingDb: -0.5,
        kneeSoftness: 60,
        asymmetryBias: 10,
        stereoLink: 75,
        oversampleFactor: 2,
        outputTrimDb: 0,
        dryWetMix: 100,
      }),
    }),
    Object.freeze({
      id: 'drum-transient-shave' as const,
      label: 'Drum Transient Shave',
      description:
        'Transparent hard-brickwall crest-factor transient shave at -0.3 dBTP ceiling with +6.0 dB drive, 85% stereo link, and 2× anti-alias oversampling.',
      config: sanitizeAudioMasteringSoftClipperConfig({
        enabled: true,
        mode: 'hard-brickwall',
        inputDriveDb: 6.0,
        ceilingDb: -0.3,
        kneeSoftness: 15,
        asymmetryBias: 0,
        stereoLink: 85,
        oversampleFactor: 2,
        outputTrimDb: 0,
        dryWetMix: 100,
      }),
    }),
    Object.freeze({
      id: 'warm-tube-maximizer' as const,
      label: 'Warm Tube Maximizer',
      description:
        'Even-and-odd asymmetric triode tube clipping with DC-blocker HPF at -1.0 dBTP ceiling, +4.5 dB drive, 35% asymmetry bias, and -0.5 dB output trim.',
      config: sanitizeAudioMasteringSoftClipperConfig({
        enabled: true,
        mode: 'tube-asymmetric-clip',
        inputDriveDb: 4.5,
        ceilingDb: -1.0,
        kneeSoftness: 55,
        asymmetryBias: 35,
        stereoLink: 70,
        oversampleFactor: 4,
        outputTrimDb: -0.5,
        dryWetMix: 100,
      }),
    }),
  ]);

export const AUDIO_MASTERING_SOFT_CLIPPER_PRESET_MAP: ReadonlyMap<
  string,
  AudioMasteringSoftClipperPreset
> = new Map(AUDIO_MASTERING_SOFT_CLIPPER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioMasteringSoftClipperPresetById(
  id: unknown,
): AudioMasteringSoftClipperPreset | null {
  if (typeof id !== 'string') return null;
  if (
    id === '__proto__' ||
    id === 'constructor' ||
    id === 'prototype' ||
    id === 'toString' ||
    id === 'valueOf'
  ) {
    return null;
  }
  return AUDIO_MASTERING_SOFT_CLIPPER_PRESET_MAP.get(id) ?? null;
}

/**
 * Evaluate the selected waveshaping transfer curve on a ceiling-normalized sample `u`
 * (where |u| = 1 corresponds to the target clipping ceiling).
 */
function shapeNormalizedSample(
  u: number,
  mode: AudioMasteringSoftClipperMode,
  kneeNorm: number,
  biasNorm: number,
): number {
  switch (mode) {
    case 'hard-brickwall': {
      if (u > 1) return 1;
      if (u < -1) return -1;
      return u;
    }
    case 'cubic-soft-knee': {
      // Smooth 3rd-order polynomial soft-clipping knee:
      // Below kneeStart: linear; between kneeStart and kneeEnd: cubic ease to 1.0
      const kneeWidth = 0.08 + kneeNorm * 0.62; // 0.08..0.70
      const kneeStart = Math.max(0.2, 1 - kneeWidth);
      const absU = Math.abs(u);
      const sign = u < 0 ? -1 : 1;
      if (absU <= kneeStart) return u;
      const span = 1 - kneeStart;
      // Map [kneeStart, kneeStart + 2*span] smoothly into [kneeStart, 1] via 3rd-order polynomial
      const t = Math.min(1, (absU - kneeStart) / (2 * span));
      const shaped = kneeStart + span * (1.5 * t - 0.5 * t * t * t);
      return sign * Math.min(1, shaped);
    }
    case 'tape-tanh-saturation': {
      // Symmetric hyperbolic tangent analog tape crest-factor rounding
      const curvature = 1.0 + kneeNorm * 1.15;
      const denom = Math.tanh(curvature);
      const shaped = Math.tanh(u * curvature) / (denom > 1e-6 ? denom : 1);
      // Softly compress above |u| > 1 without hard corners
      return Math.max(-1, Math.min(1, Math.tanh(shaped * 1.05) / Math.tanh(1.05)));
    }
    case 'tube-asymmetric-clip': {
      // Even + odd asymmetric triode tube curve; positive half compresses earlier for 2nd harmonic warmth
      const dcOffset = biasNorm * 0.28;
      const biased = u + dcOffset;
      const posCurve = 1.25 + kneeNorm * 0.85 + biasNorm * 0.55;
      const negCurve = 1.05 + kneeNorm * 0.55;
      const raw =
        biased >= 0
          ? Math.tanh(biased * posCurve)
          : Math.tanh(biased * negCurve) * (1 - biasNorm * 0.08);
      // Subtract static bias transfer offset to minimize DC shift prior to HPF
      const zeroOffset = Math.tanh(dcOffset * posCurve);
      return Math.max(-1, Math.min(1, raw - zeroOffset * 0.85));
    }
  }
}

function clampCeilingSample(sample: number, maxPeak: number): number {
  if (!Number.isFinite(sample)) return 0;
  if (sample > maxPeak) return maxPeak;
  if (sample < -maxPeak) return -maxPeak;
  return sample;
}

/**
 * Pure non-mutating planar Float32 stereo DSP processor for Pro-NLE Phase 139.
 * - Exact bit-identical bypass when !enabled || dryWetMix <= 0 or empty buffers.
 * - 2×/4× linear-interpolated oversampled waveshaping + averaging decimation to curb aliasing.
 * - First-order DC-blocking HPF on asymmetric tube mode.
 * - Stereo-linked gain-envelope coupling option.
 * - Parallel dry/wet mix + strict Float32 soft ceiling <= 0.99.
 */
export function processAudioMasteringSoftClipperStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  config: Partial<AudioMasteringSoftClipperConfig>,
  sampleRate = 48000,
): Readonly<AudioMasteringSoftClipperStereoResult> {
  const frameCount = Math.min(leftInput.length, rightInput.length);
  const safe = sanitizeAudioMasteringSoftClipperConfig(config);

  if (frameCount === 0 || isAudioMasteringSoftClipperBypassed(safe)) {
    const outL = new Float32Array(frameCount);
    const outR = new Float32Array(frameCount);
    let peakAbs = 0;
    for (let i = 0; i < frameCount; i++) {
      const l = leftInput[i];
      const r = rightInput[i];
      outL[i] = l;
      outR[i] = r;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > peakAbs) peakAbs = al;
      if (ar > peakAbs) peakAbs = ar;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs,
      clippedSamples: 0,
    });
  }

  const lim = AUDIO_MASTERING_SOFT_CLIPPER_LIMITS;
  const sr = clampFinite(sampleRate, lim.sampleRate.min, lim.sampleRate.max, lim.sampleRate.default);
  const driveGain = dbToLinear(safe.inputDriveDb);
  const ceilingLin = Math.min(
    AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
    dbToLinear(safe.ceilingDb),
  );
  const invCeiling = ceilingLin > 1e-6 ? 1 / ceilingLin : 1;
  const trimGain = dbToLinear(safe.outputTrimDb);
  const wetMix = safe.dryWetMix / 100;
  const dryMix = 1 - wetMix;
  const kneeNorm = safe.kneeSoftness / 100;
  const biasNorm = safe.asymmetryBias / 100;
  const linkNorm = safe.stereoLink / 100;

  // Hard brickwall uses at least 2× oversampling when user requests >= 2× (or user-selected factor)
  const osFactor =
    safe.mode === 'hard-brickwall' && safe.oversampleFactor === 1 ? 2 : safe.oversampleFactor;
  const invOs = 1 / osFactor;

  // DC-blocking 1st-order HPF (~20 Hz) for asymmetric tube mode
  const useDcBlocker = safe.mode === 'tube-asymmetric-clip';
  const dcR = Math.exp((-2 * Math.PI * 20) / sr);
  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;

  const outL = new Float32Array(frameCount);
  const outR = new Float32Array(frameCount);

  let peakAbs = 0;
  let clippedSamples = 0;
  const clipDetectThreshold = ceilingLin * 0.985;

  let prevInL = Number.isFinite(leftInput[0]) ? leftInput[0] : 0;
  let prevInR = Number.isFinite(rightInput[0]) ? rightInput[0] : 0;

  for (let i = 0; i < frameCount; i++) {
    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    let accL = 0;
    let accR = 0;

    for (let k = 1; k <= osFactor; k++) {
      const frac = k * invOs;
      const interpL = prevInL + (dryL - prevInL) * frac;
      const interpR = prevInR + (dryR - prevInR) * frac;

      const drivenL = interpL * driveGain;
      const drivenR = interpR * driveGain;

      const normL = drivenL * invCeiling;
      const normR = drivenR * invCeiling;

      let shapedL = shapeNormalizedSample(normL, safe.mode, kneeNorm, biasNorm);
      let shapedR = shapeNormalizedSample(normR, safe.mode, kneeNorm, biasNorm);

      // Stereo-linked gain-envelope coupling: blend independent channel gain with linked peak gain
      if (linkNorm > 0) {
        const absL = Math.abs(normL);
        const absR = Math.abs(normR);
        const linkedPeak = absL > absR ? absL : absR;
        if (linkedPeak > 1e-6) {
          const linkedShapedPeak = Math.abs(
            shapeNormalizedSample(linkedPeak, safe.mode, kneeNorm, biasNorm),
          );
          const linkedGain = linkedShapedPeak / linkedPeak;
          const coupledL = normL * linkedGain;
          const coupledR = normR * linkedGain;
          shapedL = shapedL * (1 - linkNorm) + coupledL * linkNorm;
          shapedR = shapedR * (1 - linkNorm) + coupledR * linkNorm;
        }
      }

      accL += shapedL * ceilingLin;
      accR += shapedR * ceilingLin;
    }

    prevInL = dryL;
    prevInR = dryR;

    let wetL = accL * invOs;
    let wetR = accR * invOs;

    if (useDcBlocker) {
      const nextOutL = wetL - dcPrevInL + dcR * dcPrevOutL;
      dcPrevInL = wetL;
      dcPrevOutL = nextOutL;
      wetL = nextOutL;

      const nextOutR = wetR - dcPrevInR + dcR * dcPrevOutR;
      dcPrevInR = wetR;
      dcPrevOutR = nextOutR;
      wetR = nextOutR;
    }

    // Track whether the driven signal engaged the clipping ceiling
    if (Math.abs(dryL * driveGain) >= clipDetectThreshold) {
      clippedSamples += 1;
    }
    if (Math.abs(dryR * driveGain) >= clipDetectThreshold) {
      clippedSamples += 1;
    }

    const mixedL = dryL * dryMix + wetL * trimGain * wetMix;
    const mixedR = dryR * dryMix + wetR * trimGain * wetMix;

    // Enforce strict Float32 soft ceiling <= 0.99
    const finalL = clampCeilingSample(mixedL, AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK);
    const finalR = clampCeilingSample(mixedR, AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK);

    outL[i] = finalL;
    outR[i] = finalR;

    const absOutL = Math.abs(finalL);
    const absOutR = Math.abs(finalR);
    if (absOutL > peakAbs) peakAbs = absOutL;
    if (absOutR > peakAbs) peakAbs = absOutR;
  }

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs,
    clippedSamples,
  });
}

/**
 * Compute deterministic deeply frozen mastering soft-clipper telemetry.
 * When stereo input/output buffers are provided, measures exact peak/crest/clipping stats;
 * when omitted (e.g. live UI readout), computes deterministic model estimates from config.
 */
export function analyzeAudioMasteringSoftClipperTelemetry(
  config: Partial<AudioMasteringSoftClipperConfig>,
  stereoInput?: { readonly left: Float32Array; readonly right: Float32Array },
  stereoOutput?: { readonly left: Float32Array; readonly right: Float32Array },
): Readonly<AudioMasteringSoftClipperTelemetry> {
  const safe = sanitizeAudioMasteringSoftClipperConfig(config);

  const modeWarmthBase =
    safe.mode === 'tube-asymmetric-clip'
      ? 0.42
      : safe.mode === 'tape-tanh-saturation'
        ? 0.34
        : safe.mode === 'cubic-soft-knee'
          ? 0.22
          : 0.1;

  if (isAudioMasteringSoftClipperBypassed(safe)) {
    let bypassPeak = 0;
    if (stereoInput) {
      const len = Math.min(stereoInput.left.length, stereoInput.right.length);
      for (let i = 0; i < len; i++) {
        const al = Math.abs(stereoInput.left[i]);
        const ar = Math.abs(stereoInput.right[i]);
        if (al > bypassPeak) bypassPeak = al;
        if (ar > bypassPeak) bypassPeak = ar;
      }
    }
    const peakDb = stereoInput ? roundTo(Math.max(-60, linearToDb(bypassPeak)), 2) : -12.0;
    return Object.freeze({
      inputPeakDb: peakDb,
      outputPeakDb: peakDb,
      crestReductionDb: 0,
      clippedSamplePercent: 0,
      harmonicWarmthIndex: 0,
    });
  }

  if (stereoInput && stereoOutput) {
    const len = Math.min(
      stereoInput.left.length,
      stereoInput.right.length,
      stereoOutput.left.length,
      stereoOutput.right.length,
    );
    if (len > 0) {
      let inPeak = 0;
      let outPeak = 0;
      let inSq = 0;
      let outSq = 0;
      let clippedCount = 0;
      const driveGain = dbToLinear(safe.inputDriveDb);
      const ceilingLin = Math.min(
        AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
        dbToLinear(safe.ceilingDb),
      );
      const threshold = ceilingLin * 0.985;

      for (let i = 0; i < len; i++) {
        const il = stereoInput.left[i];
        const ir = stereoInput.right[i];
        const ol = stereoOutput.left[i];
        const or = stereoOutput.right[i];

        const ail = Math.abs(il);
        const air = Math.abs(ir);
        const aol = Math.abs(ol);
        const aor = Math.abs(or);
        if (ail > inPeak) inPeak = ail;
        if (air > inPeak) inPeak = air;
        if (aol > outPeak) outPeak = aol;
        if (aor > outPeak) outPeak = aor;

        inSq += il * il + ir * ir;
        outSq += ol * ol + or * or;

        if (ail * driveGain >= threshold) clippedCount += 1;
        if (air * driveGain >= threshold) clippedCount += 1;
      }

      const totalSamples = len * 2;
      const inRms = Math.sqrt(inSq / totalSamples);
      const outRms = Math.sqrt(outSq / totalSamples);
      const inCrest = linearToDb(inPeak) - linearToDb(inRms);
      const outCrest = linearToDb(outPeak) - linearToDb(outRms);
      const crestReductionDb = roundTo(Math.max(0, inCrest - outCrest), 2);
      const clippedSamplePercent = roundTo((clippedCount / totalSamples) * 100, 2);

      const warmthRaw =
        (modeWarmthBase +
          (safe.inputDriveDb / 18) * 0.35 +
          (safe.kneeSoftness / 100) * 0.13 +
          (safe.asymmetryBias / 100) * 0.2) *
        (safe.dryWetMix / 100);

      return Object.freeze({
        inputPeakDb: roundTo(Math.max(-60, linearToDb(inPeak)), 2),
        outputPeakDb: roundTo(Math.max(-60, linearToDb(outPeak)), 2),
        crestReductionDb,
        clippedSamplePercent,
        harmonicWarmthIndex: roundTo(Math.max(0, Math.min(100, warmthRaw * 100)), 1),
      });
    }
  }

  // Deterministic config-driven mastering estimate for live UI telemetry badges
  const referenceInputPeakDb = -3.0;
  const drivenPeakDb = referenceInputPeakDb + safe.inputDriveDb;
  const wetRatio = safe.dryWetMix / 100;
  const overshootDb = Math.max(0, drivenPeakDb - safe.ceilingDb);
  const effectiveOutputPeakDb = Math.min(
    linearToDb(AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK),
    Math.min(drivenPeakDb, safe.ceilingDb) + safe.outputTrimDb,
  );
  const crestReductionDb = roundTo(overshootDb * 0.72 * wetRatio, 2);
  const clippedSamplePercent = roundTo(
    Math.min(100, overshootDb * 5.4 * wetRatio),
    1,
  );
  const warmthRaw =
    (modeWarmthBase +
      (safe.inputDriveDb / 18) * 0.35 +
      (safe.kneeSoftness / 100) * 0.13 +
      (safe.asymmetryBias / 100) * 0.2) *
    wetRatio;

  return Object.freeze({
    inputPeakDb: roundTo(referenceInputPeakDb, 2),
    outputPeakDb: roundTo(effectiveOutputPeakDb, 2),
    crestReductionDb,
    clippedSamplePercent,
    harmonicWarmthIndex: roundTo(Math.max(0, Math.min(100, warmthRaw * 100)), 1),
  });
}

function getFfmpegSoftClipType(mode: AudioMasteringSoftClipperMode): string {
  switch (mode) {
    case 'hard-brickwall':
      return 'hard';
    case 'cubic-soft-knee':
      return 'cubic';
    case 'tape-tanh-saturation':
      return 'tanh';
    case 'tube-asymmetric-clip':
      return 'atan';
  }
}

/**
 * Build a safe, bounded numeric FFmpeg audio filtergraph for the soft-clipper stage.
 * Returns `'anull'` on bypass, or bounded `volume`/`asoftclip`/`alimiter=limit=0.99:level=false`.
 */
export function buildAudioMasteringSoftClipperFiltergraph(
  config: Partial<AudioMasteringSoftClipperConfig>,
): string {
  const safe = sanitizeAudioMasteringSoftClipperConfig(config);
  if (isAudioMasteringSoftClipperBypassed(safe)) {
    return 'anull';
  }

  const filters: string[] = [];
  if (safe.inputDriveDb > 0) {
    filters.push(`volume=${safe.inputDriveDb.toFixed(2)}dB`);
  }

  const clipType = getFfmpegSoftClipType(safe.mode);
  const threshold = Math.max(
    0.25,
    Math.min(
      AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
      roundTo(dbToLinear(safe.ceilingDb), 4),
    ),
  );
  const param = roundTo(0.25 + (safe.kneeSoftness / 100) * 1.75, 2);
  const oversample = safe.oversampleFactor;
  filters.push(
    `asoftclip=type=${clipType}:threshold=${threshold.toFixed(4)}:param=${param.toFixed(2)}:oversample=${oversample}`,
  );

  if (safe.outputTrimDb !== 0) {
    filters.push(`volume=${safe.outputTrimDb.toFixed(2)}dB`);
  }

  filters.push('alimiter=limit=0.99:level=false');
  return filters.join(',');
}

/**
 * Concise single-line human-readable summary for live status readouts.
 */
export function summarizeAudioMasteringSoftClipperConfig(
  config: Partial<AudioMasteringSoftClipperConfig>,
): string {
  const safe = sanitizeAudioMasteringSoftClipperConfig(config);
  if (isAudioMasteringSoftClipperBypassed(safe)) {
    return 'Bypass (mastering soft-clipper off)';
  }
  const modeLabel = getAudioMasteringSoftClipperModeLabel(safe.mode);
  const trimSign = safe.outputTrimDb > 0 ? '+' : '';
  return `${modeLabel} · Drive +${safe.inputDriveDb.toFixed(1)} dB · Ceiling ${safe.ceilingDb.toFixed(1)} dBTP · Knee ${Math.round(safe.kneeSoftness)}% · ${safe.oversampleFactor}× OS · Trim ${trimSign}${safe.outputTrimDb.toFixed(1)} dB · Mix ${Math.round(safe.dryWetMix)}%`;
}

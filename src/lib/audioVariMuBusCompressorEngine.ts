/**
 * Pro-NLE Phase 153 — Pure Zero-Dep Audio Broadcast Stereo Vari-Mu
 * Vacuum-Tube Mastering Bus Compressor & Harmonic Transformer Bloom Engine.
 *
 * Models a classic Fairchild 670-style remote-cutoff variable-mu vacuum-tube
 * mastering bus compressor:
 * - Progressive variable-mu gain-reduction transfer curve where effective ratio
 *   smoothly rises with control voltage past the DC-threshold bias knee
 * - Lateral/Vertical (Mid/Side) or Linked Stereo detector topology with
 *   configurable stereo link weighting and sidechain high-pass filter
 * - Dual-stage program-dependent release across 6 classic Fairchild time constants
 * - DC-blocked even/odd triode & interstage transformer bloom saturation
 * - Float32 soft-knee ceiling strictly <= 0.99, exact bit-identical non-mutating
 *   bypass, deterministic telemetry, and bounded FFmpeg filtergraph parity
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioVariMuBusCompressorMode =
  | 'fairchild-stereo-link'
  | 'lateral-vertical-ms'
  | 'master-glue-gentle'
  | 'tube-overdrive-limit';

export type AudioVariMuTimeConstant = 1 | 2 | 3 | 4 | 5 | 6;

export type AudioVariMuBusCompressorPresetId =
  | 'fairchild-670-master-glue'
  | 'lat-vert-ms-wide-master'
  | 'broadcast-dialogue-tube-leveler'
  | 'transformer-bloom-tube-limiter';

export interface AudioVariMuBusCompressorConfig {
  readonly enabled: boolean;
  readonly mode: AudioVariMuBusCompressorMode;
  /** Input transformer drive into the remote-cutoff triode grid in dB (-6..18). */
  readonly inputDriveDb: number;
  /** DC-threshold bias knee in dBFS (-30..0). */
  readonly dcThresholdDb: number;
  /** Fairchild 6-position dual-stage program-dependent attack/release selector (1..6). */
  readonly timeConstant: AudioVariMuTimeConstant;
  /** Triode even/odd & interstage transformer bloom warmth percentage (0..100). */
  readonly tubeBiasWarmth: number;
  /** Detector sidechain high-pass filter frequency in Hz (20..250). */
  readonly sidechainHpfHz: number;
  /** Stereo detector link / Lateral-Vertical balance percentage (0..100). */
  readonly stereoLinkPct: number;
  /** Output tube stage makeup gain in dB (-12..12). */
  readonly outputMakeupDb: number;
  /** Parallel dry/wet blend percentage (0..100). */
  readonly mix: number;
}

export interface AudioVariMuBusCompressorPreset {
  readonly id: AudioVariMuBusCompressorPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioVariMuBusCompressorConfig>;
}

export interface AudioVariMuTimeConstantSpec {
  readonly id: AudioVariMuTimeConstant;
  readonly label: string;
  readonly attackMs: number;
  readonly fastReleaseMs: number;
  readonly slowReleaseMs: number;
  readonly dualStageWeight: number;
}

export interface AudioVariMuBusCompressorTelemetry {
  readonly active: boolean;
  readonly peakGrDb: number;
  readonly averageGrDb: number;
  readonly effectiveDynamicRatio: number;
  readonly harmonicThdPct: number;
  readonly crestFactorDeltaDb: number;
  readonly lateralVerticalActive: boolean;
  readonly attackMs: number;
  readonly releaseMs: number;
}

export interface AudioVariMuBusCompressorStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly outputPeakDbtp: number;
  readonly peakGrDb: number;
  readonly averageGrDb: number;
  readonly effectiveDynamicRatio: number;
  readonly harmonicThdPct: number;
  readonly crestFactorDeltaDb: number;
}

export const AUDIO_VARI_MU_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_VARI_MU_MODES: readonly AudioVariMuBusCompressorMode[] = Object.freeze([
  'fairchild-stereo-link',
  'lateral-vertical-ms',
  'master-glue-gentle',
  'tube-overdrive-limit',
]);

export const AUDIO_VARI_MU_TIME_CONSTANTS: readonly AudioVariMuTimeConstant[] = Object.freeze([
  1, 2, 3, 4, 5, 6,
]);

export const AUDIO_VARI_MU_LIMITS = Object.freeze({
  inputDriveDb: Object.freeze({ min: -6, max: 18, default: 0 }),
  dcThresholdDb: Object.freeze({ min: -30, max: 0, default: -14 }),
  tubeBiasWarmth: Object.freeze({ min: 0, max: 100, default: 30 }),
  sidechainHpfHz: Object.freeze({ min: 20, max: 250, default: 80 }),
  stereoLinkPct: Object.freeze({ min: 0, max: 100, default: 100 }),
  outputMakeupDb: Object.freeze({ min: -12, max: 12, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
  sampleRate: Object.freeze({ min: 8000, max: 192000, default: 48000 }),
});

const TIME_CONSTANT_SPECS: readonly AudioVariMuTimeConstantSpec[] = Object.freeze([
  Object.freeze({
    id: 1 as AudioVariMuTimeConstant,
    label: 'TC1 Fast (0.2ms / 0.3s)',
    attackMs: 0.2,
    fastReleaseMs: 300,
    slowReleaseMs: 300,
    dualStageWeight: 0,
  }),
  Object.freeze({
    id: 2 as AudioVariMuTimeConstant,
    label: 'TC2 Punch (0.2ms / 0.8s)',
    attackMs: 0.2,
    fastReleaseMs: 800,
    slowReleaseMs: 800,
    dualStageWeight: 0,
  }),
  Object.freeze({
    id: 3 as AudioVariMuTimeConstant,
    label: 'TC3 Program (0.4ms / 2.0s)',
    attackMs: 0.4,
    fastReleaseMs: 2000,
    slowReleaseMs: 2000,
    dualStageWeight: 0,
  }),
  Object.freeze({
    id: 4 as AudioVariMuTimeConstant,
    label: 'TC4 Slow Bus (0.8ms / 5.0s)',
    attackMs: 0.8,
    fastReleaseMs: 5000,
    slowReleaseMs: 5000,
    dualStageWeight: 0,
  }),
  Object.freeze({
    id: 5 as AudioVariMuTimeConstant,
    label: 'TC5 Auto Dual (0.4ms / 2s+10s)',
    attackMs: 0.4,
    fastReleaseMs: 2000,
    slowReleaseMs: 10000,
    dualStageWeight: 0.45,
  }),
  Object.freeze({
    id: 6 as AudioVariMuTimeConstant,
    label: 'TC6 Auto Master (0.2ms / 0.3s+10s)',
    attackMs: 0.2,
    fastReleaseMs: 300,
    slowReleaseMs: 10000,
    dualStageWeight: 0.55,
  }),
]);

const TIME_CONSTANT_MAP: ReadonlyMap<AudioVariMuTimeConstant, AudioVariMuTimeConstantSpec> =
  new Map(TIME_CONSTANT_SPECS.map((spec) => [spec.id, spec]));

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

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  // Slightly below 0.99 so IEEE-754 Float32 rounding never exceeds 0.99 (fround(0.99) = 0.9900000095367432)
  const limit = 0.98999;
  const abs = Math.abs(sample);
  const knee = limit * 0.92;
  if (abs <= knee) return sample;
  const excess = (abs - knee) / (limit - knee);
  const compressed = knee + (limit - knee) * Math.tanh(excess);
  return sample < 0 ? -Math.min(limit, compressed) : Math.min(limit, compressed);
}

export function sanitizeAudioVariMuBusCompressorMode(
  mode: unknown,
): AudioVariMuBusCompressorMode {
  switch (mode) {
    case 'fairchild-stereo-link':
    case 'lateral-vertical-ms':
    case 'master-glue-gentle':
    case 'tube-overdrive-limit':
      return mode;
    default:
      return 'fairchild-stereo-link';
  }
}

export function sanitizeAudioVariMuTimeConstant(value: unknown): AudioVariMuTimeConstant {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 2;
  }
  const rounded = Math.round(value);
  switch (rounded) {
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6:
      return rounded;
    default:
      return rounded < 1 ? 1 : 6;
  }
}

export function getAudioVariMuBusCompressorModeLabel(
  mode: AudioVariMuBusCompressorMode,
): string {
  switch (mode) {
    case 'fairchild-stereo-link':
      return 'Fairchild Stereo Link';
    case 'lateral-vertical-ms':
      return 'Lateral/Vertical M/S';
    case 'master-glue-gentle':
      return 'Master Glue Gentle';
    case 'tube-overdrive-limit':
      return 'Tube Overdrive Limit';
  }
}

export function getAudioVariMuTimeConstantSpec(
  tc: AudioVariMuTimeConstant,
): Readonly<AudioVariMuTimeConstantSpec> {
  return TIME_CONSTANT_MAP.get(tc) ?? TIME_CONSTANT_SPECS[1];
}

export function createBypassAudioVariMuBusCompressorConfig(): Readonly<AudioVariMuBusCompressorConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'fairchild-stereo-link',
    inputDriveDb: AUDIO_VARI_MU_LIMITS.inputDriveDb.default,
    dcThresholdDb: AUDIO_VARI_MU_LIMITS.dcThresholdDb.default,
    timeConstant: 2,
    tubeBiasWarmth: AUDIO_VARI_MU_LIMITS.tubeBiasWarmth.default,
    sidechainHpfHz: AUDIO_VARI_MU_LIMITS.sidechainHpfHz.default,
    stereoLinkPct: AUDIO_VARI_MU_LIMITS.stereoLinkPct.default,
    outputMakeupDb: AUDIO_VARI_MU_LIMITS.outputMakeupDb.default,
    mix: 0,
  });
}

export function sanitizeAudioVariMuBusCompressorConfig(
  input?: Partial<AudioVariMuBusCompressorConfig> | null,
): Readonly<AudioVariMuBusCompressorConfig> {
  const base = createBypassAudioVariMuBusCompressorConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: sanitizeAudioVariMuBusCompressorMode(input.mode),
    inputDriveDb: roundTo(
      clampFinite(
        input.inputDriveDb,
        AUDIO_VARI_MU_LIMITS.inputDriveDb.min,
        AUDIO_VARI_MU_LIMITS.inputDriveDb.max,
        base.inputDriveDb,
      ),
      2,
    ),
    dcThresholdDb: roundTo(
      clampFinite(
        input.dcThresholdDb,
        AUDIO_VARI_MU_LIMITS.dcThresholdDb.min,
        AUDIO_VARI_MU_LIMITS.dcThresholdDb.max,
        base.dcThresholdDb,
      ),
      2,
    ),
    timeConstant: sanitizeAudioVariMuTimeConstant(input.timeConstant),
    tubeBiasWarmth: roundTo(
      clampFinite(
        input.tubeBiasWarmth,
        AUDIO_VARI_MU_LIMITS.tubeBiasWarmth.min,
        AUDIO_VARI_MU_LIMITS.tubeBiasWarmth.max,
        base.tubeBiasWarmth,
      ),
      1,
    ),
    sidechainHpfHz: Math.round(
      clampFinite(
        input.sidechainHpfHz,
        AUDIO_VARI_MU_LIMITS.sidechainHpfHz.min,
        AUDIO_VARI_MU_LIMITS.sidechainHpfHz.max,
        base.sidechainHpfHz,
      ),
    ),
    stereoLinkPct: Math.round(
      clampFinite(
        input.stereoLinkPct,
        AUDIO_VARI_MU_LIMITS.stereoLinkPct.min,
        AUDIO_VARI_MU_LIMITS.stereoLinkPct.max,
        base.stereoLinkPct,
      ),
    ),
    outputMakeupDb: roundTo(
      clampFinite(
        input.outputMakeupDb,
        AUDIO_VARI_MU_LIMITS.outputMakeupDb.min,
        AUDIO_VARI_MU_LIMITS.outputMakeupDb.max,
        base.outputMakeupDb,
      ),
      2,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        AUDIO_VARI_MU_LIMITS.mix.min,
        AUDIO_VARI_MU_LIMITS.mix.max,
        base.mix,
      ),
      1,
    ),
  });
}

export function isAudioVariMuBusCompressorBypassed(
  config: Readonly<AudioVariMuBusCompressorConfig>,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const AUDIO_VARI_MU_PRESETS: readonly AudioVariMuBusCompressorPreset[] = Object.freeze([
  Object.freeze({
    id: 'fairchild-670-master-glue' as AudioVariMuBusCompressorPresetId,
    label: 'Fairchild 670 Master Glue',
    description:
      'Classic stereo-linked remote-cutoff vacuum-tube bus glue with progressive 1.8:1–4:1 curvature, TC2 punch release, and 85 Hz sidechain HPF.',
    config: sanitizeAudioVariMuBusCompressorConfig({
      enabled: true,
      mode: 'fairchild-stereo-link',
      inputDriveDb: 3.5,
      dcThresholdDb: -16,
      timeConstant: 2,
      tubeBiasWarmth: 36,
      sidechainHpfHz: 85,
      stereoLinkPct: 100,
      outputMakeupDb: 1.5,
      mix: 100,
    }),
  }),
  Object.freeze({
    id: 'lat-vert-ms-wide-master' as AudioVariMuBusCompressorPresetId,
    label: 'Lat/Vert M/S Wide Master',
    description:
      'Lateral/Vertical Mid-Side Fairchild 670 topology with independent center punch and gentle side bloom using TC6 dual-stage auto mastering release.',
    config: sanitizeAudioVariMuBusCompressorConfig({
      enabled: true,
      mode: 'lateral-vertical-ms',
      inputDriveDb: 4.0,
      dcThresholdDb: -15,
      timeConstant: 6,
      tubeBiasWarmth: 42,
      sidechainHpfHz: 95,
      stereoLinkPct: 35,
      outputMakeupDb: 1.5,
      mix: 90,
    }),
  }),
  Object.freeze({
    id: 'broadcast-dialogue-tube-leveler' as AudioVariMuBusCompressorPresetId,
    label: 'Broadcast Dialogue Leveler',
    description:
      'Gentle variable-mu vocal and broadcast bus leveling with TC5 dual-stage program release, 120 Hz rumble filter, and silky triode warmth.',
    config: sanitizeAudioVariMuBusCompressorConfig({
      enabled: true,
      mode: 'master-glue-gentle',
      inputDriveDb: 2.5,
      dcThresholdDb: -18,
      timeConstant: 5,
      tubeBiasWarmth: 28,
      sidechainHpfHz: 120,
      stereoLinkPct: 85,
      outputMakeupDb: 2.0,
      mix: 85,
    }),
  }),
  Object.freeze({
    id: 'transformer-bloom-tube-limiter' as AudioVariMuBusCompressorPresetId,
    label: 'Transformer Bloom Limiter',
    description:
      'High-voltage tube overdrive & interstage transformer bloom limiting with fast TC1 peak arrest and progressive steep high-ratio knee.',
    config: sanitizeAudioVariMuBusCompressorConfig({
      enabled: true,
      mode: 'tube-overdrive-limit',
      inputDriveDb: 8.5,
      dcThresholdDb: -12,
      timeConstant: 1,
      tubeBiasWarmth: 68,
      sidechainHpfHz: 75,
      stereoLinkPct: 100,
      outputMakeupDb: 2.5,
      mix: 80,
    }),
  }),
]);

const PRESET_MAP: ReadonlyMap<
  AudioVariMuBusCompressorPresetId,
  AudioVariMuBusCompressorPreset
> = new Map(AUDIO_VARI_MU_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioVariMuBusCompressorPresetById(
  presetId: unknown,
): Readonly<AudioVariMuBusCompressorPreset> | null {
  if (typeof presetId !== 'string') return null;
  return PRESET_MAP.get(presetId as AudioVariMuBusCompressorPresetId) ?? null;
}

interface ModeProfile {
  readonly baseRatio: number;
  readonly maxRatio: number;
  readonly kneeWidthDb: number;
  readonly curveExponent: number;
  readonly warmthMultiplier: number;
  readonly sideThresholdOffsetDb: number;
}

function getModeProfile(mode: AudioVariMuBusCompressorMode): ModeProfile {
  switch (mode) {
    case 'fairchild-stereo-link':
      return {
        baseRatio: 1.7,
        maxRatio: 8.5,
        kneeWidthDb: 10,
        curveExponent: 1.35,
        warmthMultiplier: 1.0,
        sideThresholdOffsetDb: 0,
      };
    case 'lateral-vertical-ms':
      return {
        baseRatio: 1.6,
        maxRatio: 7.5,
        kneeWidthDb: 11,
        curveExponent: 1.3,
        warmthMultiplier: 1.05,
        sideThresholdOffsetDb: 2.5,
      };
    case 'master-glue-gentle':
      return {
        baseRatio: 1.35,
        maxRatio: 4.5,
        kneeWidthDb: 14,
        curveExponent: 1.15,
        warmthMultiplier: 0.78,
        sideThresholdOffsetDb: 1.0,
      };
    case 'tube-overdrive-limit':
      return {
        baseRatio: 2.4,
        maxRatio: 18.0,
        kneeWidthDb: 6,
        curveExponent: 1.6,
        warmthMultiplier: 1.45,
        sideThresholdOffsetDb: 0,
      };
  }
}

/**
 * Computes progressive variable-mu gain reduction (in positive dB) and instantaneous
 * effective ratio for a given detector level (dBFS) against the DC-threshold bias knee.
 */
function computeVariMuTransfer(
  detectorDb: number,
  dcThresholdDb: number,
  profile: ModeProfile,
): { readonly grDb: number; readonly effectiveRatio: number } {
  const halfKnee = profile.kneeWidthDb * 0.5;
  const overDb = detectorDb - dcThresholdDb;
  if (overDb <= -halfKnee) {
    return { grDb: 0, effectiveRatio: 1 };
  }

  let effectiveOverDb: number;
  if (overDb < halfKnee) {
    const t = (overDb + halfKnee) / profile.kneeWidthDb;
    effectiveOverDb = t * t * halfKnee;
  } else {
    effectiveOverDb = overDb;
  }

  // Variable-mu remote-cutoff triode grid curve: ratio smoothly escalates with control voltage
  const normalizedCv = Math.min(1, Math.pow(effectiveOverDb / 24, profile.curveExponent));
  const effectiveRatio =
    profile.baseRatio + (profile.maxRatio - profile.baseRatio) * normalizedCv;
  const grDb = Math.max(0, effectiveOverDb * (1 - 1 / effectiveRatio));
  return { grDb, effectiveRatio };
}

/**
 * Applies DC-blocked even/odd triode & interstage transformer bloom waveshaping.
 */
function applyTubeTransformerBloom(
  sample: number,
  warmthNorm: number,
  evenBias: number,
): number {
  if (warmthNorm <= 0.001) return sample;
  const drive = 1 + warmthNorm * 1.45;
  const driven = sample * drive;
  // Asymmetric remote-cutoff triode even-order (2nd harmonic) + transformer odd-order (3rd harmonic)
  const shaped = Math.tanh(driven + evenBias * driven * driven);
  const dcOffset = Math.tanh(evenBias * 0.08 * drive);
  const normalized = (shaped - dcOffset * warmthNorm * 0.25) / Math.tanh(drive);
  return sample * (1 - warmthNorm * 0.65) + normalized * (warmthNorm * 0.65);
}

/**
 * Deterministic analytical telemetry for UI badges & live status before audio playback.
 */
export function analyzeAudioVariMuBusCompressorTelemetry(
  rawConfig: Readonly<AudioVariMuBusCompressorConfig>,
): Readonly<AudioVariMuBusCompressorTelemetry> {
  const config = sanitizeAudioVariMuBusCompressorConfig(rawConfig);
  const tcSpec = getAudioVariMuTimeConstantSpec(config.timeConstant);
  const active = !isAudioVariMuBusCompressorBypassed(config);

  if (!active) {
    return Object.freeze({
      active: false,
      peakGrDb: 0,
      averageGrDb: 0,
      effectiveDynamicRatio: 1,
      harmonicThdPct: 0,
      crestFactorDeltaDb: 0,
      lateralVerticalActive: config.mode === 'lateral-vertical-ms',
      attackMs: tcSpec.attackMs,
      releaseMs: tcSpec.fastReleaseMs,
    });
  }

  const profile = getModeProfile(config.mode);
  const wet = config.mix / 100;
  // Reference broadcast/mastering program level (-14 dBFS RMS, -6 dBFS peak)
  const refPeakDb = -6 + config.inputDriveDb;
  const refAvgDb = -14 + config.inputDriveDb;
  const peakTransfer = computeVariMuTransfer(refPeakDb, config.dcThresholdDb, profile);
  const avgTransfer = computeVariMuTransfer(refAvgDb, config.dcThresholdDb, profile);

  const peakGrDb = roundTo(peakTransfer.grDb * wet, 2);
  const averageGrDb = roundTo(avgTransfer.grDb * wet, 2);
  const effectiveDynamicRatio = roundTo(
    1 + (peakTransfer.effectiveRatio - 1) * wet,
    2,
  );
  const warmthFactor = (config.tubeBiasWarmth / 100) * profile.warmthMultiplier;
  const driveFactor = Math.max(0.25, 1 + config.inputDriveDb / 18);
  const harmonicThdPct = roundTo(
    Math.min(12, warmthFactor * driveFactor * (1.1 + peakGrDb * 0.14) * wet),
    2,
  );
  const crestFactorDeltaDb = roundTo(-(peakGrDb - averageGrDb) * 0.85, 2);

  return Object.freeze({
    active: true,
    peakGrDb,
    averageGrDb,
    effectiveDynamicRatio,
    harmonicThdPct,
    crestFactorDeltaDb,
    lateralVerticalActive: config.mode === 'lateral-vertical-ms',
    attackMs: tcSpec.attackMs,
    releaseMs: tcSpec.fastReleaseMs,
  });
}

/**
 * Pure planar Float32 stereo Vari-Mu Vacuum-Tube Mastering Bus Compressor processor.
 * Never mutates input buffers; returns exact bit-identical copies on bypass.
 */
export function processAudioVariMuBusCompressorStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  rawConfig: Readonly<AudioVariMuBusCompressorConfig>,
  sampleRate = AUDIO_VARI_MU_LIMITS.sampleRate.default,
): Readonly<AudioVariMuBusCompressorStereoResult> {
  const config = sanitizeAudioVariMuBusCompressorConfig(rawConfig);
  const length = Math.min(leftInput.length, rightInput.length);
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  if (length === 0 || isAudioVariMuBusCompressorBypassed(config)) {
    let peakAbs = 0;
    for (let i = 0; i < length; i++) {
      const l = leftInput[i];
      const r = rightInput[i];
      outLeft[i] = l;
      outRight[i] = r;
      const aL = Math.abs(l);
      const aR = Math.abs(r);
      if (aL > peakAbs) peakAbs = aL;
      if (aR > peakAbs) peakAbs = aR;
    }
    return Object.freeze({
      left: outLeft,
      right: outRight,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 6),
      outputPeakDbtp: roundTo(linearToDb(peakAbs), 2),
      peakGrDb: 0,
      averageGrDb: 0,
      effectiveDynamicRatio: 1,
      harmonicThdPct: 0,
      crestFactorDeltaDb: 0,
    });
  }

  const fs = clampFinite(
    sampleRate,
    AUDIO_VARI_MU_LIMITS.sampleRate.min,
    AUDIO_VARI_MU_LIMITS.sampleRate.max,
    AUDIO_VARI_MU_LIMITS.sampleRate.default,
  );
  const profile = getModeProfile(config.mode);
  const tcSpec = getAudioVariMuTimeConstantSpec(config.timeConstant);

  const inputGain = dbToLinear(config.inputDriveDb);
  const makeupGain = dbToLinear(config.outputMakeupDb);
  const wet = config.mix / 100;
  const dry = 1 - wet;
  const link = config.stereoLinkPct / 100;
  const warmthNorm = Math.min(1, (config.tubeBiasWarmth / 100) * profile.warmthMultiplier);
  const evenBias = 0.16 * warmthNorm;
  const isLatVert = config.mode === 'lateral-vertical-ms';

  // 1st-order sidechain high-pass filter coefficient
  const scRc = 1 / (2 * Math.PI * config.sidechainHpfHz);
  const dt = 1 / fs;
  const scAlpha = scRc / (scRc + dt);

  // Dual-stage attack/release smoothing coefficients
  const attackCoeff = Math.exp(-1 / Math.max(1, (tcSpec.attackMs / 1000) * fs));
  const fastRelCoeff = Math.exp(-1 / Math.max(1, (tcSpec.fastReleaseMs / 1000) * fs));
  const slowRelCoeff = Math.exp(-1 / Math.max(1, (tcSpec.slowReleaseMs / 1000) * fs));
  const dualWeight = tcSpec.dualStageWeight;

  // DC blocker (~10 Hz) after asymmetric triode stage
  const dcBlockR = Math.exp((-2 * Math.PI * 10) / fs);

  let scPrevInA = 0;
  let scPrevOutA = 0;
  let scPrevInB = 0;
  let scPrevOutB = 0;

  let envFastA = 0;
  let envSlowA = 0;
  let envFastB = 0;
  let envSlowB = 0;

  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;

  let inPeak = 0;
  let inSumSq = 0;
  let outPeak = 0;
  let outSumSq = 0;
  let peakGrDb = 0;
  let grSumDb = 0;
  let ratioSum = 0;

  const invSqrt2 = Math.SQRT1_2;

  for (let i = 0; i < length; i++) {
    const rawL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const rawR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    const absRawL = Math.abs(rawL);
    const absRawR = Math.abs(rawR);
    if (absRawL > inPeak) inPeak = absRawL;
    if (absRawR > inPeak) inPeak = absRawR;
    inSumSq += 0.5 * (rawL * rawL + rawR * rawR);

    const drivenL = rawL * inputGain;
    const drivenR = rawR * inputGain;

    // Encode either Stereo (L/R) or Lateral/Vertical (Mid/Side)
    const sigA = isLatVert ? (drivenL + drivenR) * invSqrt2 : drivenL;
    const sigB = isLatVert ? (drivenL - drivenR) * invSqrt2 : drivenR;

    // Sidechain high-pass filter
    const scA = scAlpha * (scPrevOutA + sigA - scPrevInA);
    scPrevInA = sigA;
    scPrevOutA = scA;

    const scB = scAlpha * (scPrevOutB + sigB - scPrevInB);
    scPrevInB = sigB;
    scPrevOutB = scB;

    const detRawA = Math.abs(scA);
    const detRawB = Math.abs(scB);
    const detLinked = Math.max(detRawA, detRawB);

    const detA = detRawA * (1 - link) + detLinked * link;
    const detB = detRawB * (1 - link) + detLinked * link;

    // Dual-stage attack / program-dependent release
    envFastA =
      detA > envFastA
        ? attackCoeff * envFastA + (1 - attackCoeff) * detA
        : fastRelCoeff * envFastA + (1 - fastRelCoeff) * detA;
    envSlowA =
      detA > envSlowA
        ? attackCoeff * envSlowA + (1 - attackCoeff) * detA
        : slowRelCoeff * envSlowA + (1 - slowRelCoeff) * detA;

    envFastB =
      detB > envFastB
        ? attackCoeff * envFastB + (1 - attackCoeff) * detB
        : fastRelCoeff * envFastB + (1 - fastRelCoeff) * detB;
    envSlowB =
      detB > envSlowB
        ? attackCoeff * envSlowB + (1 - attackCoeff) * detB
        : slowRelCoeff * envSlowB + (1 - slowRelCoeff) * detB;

    const effEnvA = envFastA * (1 - dualWeight) + Math.max(envFastA, envSlowA) * dualWeight;
    const effEnvB = envFastB * (1 - dualWeight) + Math.max(envFastB, envSlowB) * dualWeight;

    const transferA = computeVariMuTransfer(
      linearToDb(effEnvA),
      config.dcThresholdDb,
      profile,
    );
    const transferB = computeVariMuTransfer(
      linearToDb(effEnvB),
      config.dcThresholdDb + profile.sideThresholdOffsetDb,
      profile,
    );

    const grGainA = dbToLinear(-transferA.grDb);
    const grGainB = dbToLinear(-transferB.grDb);

    const compA = sigA * grGainA;
    const compB = sigB * grGainB;

    // Decode back to L/R
    const decodedL = isLatVert ? (compA + compB) * invSqrt2 : compA;
    const decodedR = isLatVert ? (compA - compB) * invSqrt2 : compB;

    // Triode & interstage transformer bloom + DC blocker
    const bloomedL = applyTubeTransformerBloom(decodedL * makeupGain, warmthNorm, evenBias);
    const bloomedR = applyTubeTransformerBloom(decodedR * makeupGain, warmthNorm, evenBias);

    const dcCleanL = bloomedL - dcPrevInL + dcBlockR * dcPrevOutL;
    dcPrevInL = bloomedL;
    dcPrevOutL = dcCleanL;

    const dcCleanR = bloomedR - dcPrevInR + dcBlockR * dcPrevOutR;
    dcPrevInR = bloomedR;
    dcPrevOutR = dcCleanR;

    // Parallel dry/wet mix + strict Float32 soft-knee ceiling (<= 0.99)
    const finalL = softCeilingSample(rawL * dry + dcCleanL * wet);
    const finalR = softCeilingSample(rawR * dry + dcCleanR * wet);

    outLeft[i] = finalL;
    outRight[i] = finalR;

    const aL = Math.abs(finalL);
    const aR = Math.abs(finalR);
    if (aL > outPeak) outPeak = aL;
    if (aR > outPeak) outPeak = aR;
    outSumSq += 0.5 * (finalL * finalL + finalR * finalR);

    const sampleGrDb = Math.max(transferA.grDb, transferB.grDb) * wet;
    if (sampleGrDb > peakGrDb) peakGrDb = sampleGrDb;
    grSumDb += sampleGrDb;
    ratioSum +=
      1 + (Math.max(transferA.effectiveRatio, transferB.effectiveRatio) - 1) * wet;
  }

  const avgGrDb = grSumDb / length;
  const effectiveDynamicRatio = ratioSum / length;

  const inRms = Math.sqrt(inSumSq / length);
  const outRms = Math.sqrt(outSumSq / length);
  const inCrestDb = linearToDb(inPeak) - linearToDb(inRms);
  const outCrestDb = linearToDb(outPeak) - linearToDb(outRms);
  const crestFactorDeltaDb =
    inPeak > 1e-5 && outPeak > 1e-5 ? roundTo(outCrestDb - inCrestDb, 2) : 0;

  const harmonicThdPct = roundTo(
    Math.min(
      15,
      warmthNorm * Math.max(0.25, 1 + config.inputDriveDb / 18) * (1.1 + peakGrDb * 0.14) * wet,
    ),
    2,
  );

  return Object.freeze({
    left: outLeft,
    right: outRight,
    bypassed: false,
    peakAbs: roundTo(outPeak, 6),
    outputPeakDbtp: roundTo(linearToDb(outPeak), 2),
    peakGrDb: roundTo(peakGrDb, 2),
    averageGrDb: roundTo(avgGrDb, 2),
    effectiveDynamicRatio: roundTo(effectiveDynamicRatio, 2),
    harmonicThdPct,
    crestFactorDeltaDb,
  });
}

/**
 * Bounded FFmpeg filtergraph builder for offline export parity.
 * Returns `'anull'` on bypass.
 */
export function buildAudioVariMuBusCompressorFiltergraph(
  rawConfig: Readonly<AudioVariMuBusCompressorConfig>,
): string {
  const config = sanitizeAudioVariMuBusCompressorConfig(rawConfig);
  if (isAudioVariMuBusCompressorBypassed(config)) {
    return 'anull';
  }

  const profile = getModeProfile(config.mode);
  const tcSpec = getAudioVariMuTimeConstantSpec(config.timeConstant);
  const stages: string[] = [];

  if (Math.abs(config.inputDriveDb) >= 0.05) {
    stages.push(`volume=${config.inputDriveDb.toFixed(2)}dB`);
  }

  const thresholdLinear = Math.max(
    0.001,
    Math.min(1, dbToLinear(config.dcThresholdDb)),
  );
  const ratio = Math.max(
    1.2,
    Math.min(20, (profile.baseRatio + profile.maxRatio) * 0.45),
  );
  const attackMs = Math.max(0.1, Math.min(200, tcSpec.attackMs * 10));
  const releaseMs = Math.max(50, Math.min(9000, tcSpec.fastReleaseMs));
  const knee = Math.max(1, Math.min(8, profile.kneeWidthDb * 0.5));
  const linkMode = config.stereoLinkPct >= 50 ? 'maximum' : 'average';
  const makeupLinear = Math.max(
    0.25,
    Math.min(8, dbToLinear(config.outputMakeupDb)),
  );
  const mixNorm = Math.max(0.01, Math.min(1, config.mix / 100));

  stages.push(
    `acompressor=threshold=${thresholdLinear.toFixed(4)}:ratio=${ratio.toFixed(2)}:attack=${attackMs.toFixed(1)}:release=${releaseMs.toFixed(0)}:knee=${knee.toFixed(2)}:link=${linkMode}:makeup=${makeupLinear.toFixed(3)}:mix=${mixNorm.toFixed(2)}`,
  );

  if (config.tubeBiasWarmth >= 10) {
    const softClipType =
      config.mode === 'tube-overdrive-limit' ? 'tanh' : 'atan';
    stages.push(`asoftclip=type=${softClipType}:threshold=0.92`);
  }

  stages.push('alimiter=limit=0.99:attack=2:release=40');
  return stages.join(',');
}

export function summarizeAudioVariMuBusCompressorConfig(
  rawConfig: Readonly<AudioVariMuBusCompressorConfig>,
): string {
  const config = sanitizeAudioVariMuBusCompressorConfig(rawConfig);
  if (isAudioVariMuBusCompressorBypassed(config)) {
    return 'Vari-Mu Bus Compressor: Bypass';
  }
  const telemetry = analyzeAudioVariMuBusCompressorTelemetry(config);
  const modeLabel = getAudioVariMuBusCompressorModeLabel(config.mode);
  const driveSign = config.inputDriveDb >= 0 ? '+' : '';
  const makeupSign = config.outputMakeupDb >= 0 ? '+' : '';
  return (
    `Vari-Mu ${modeLabel} · Drive ${driveSign}${config.inputDriveDb.toFixed(1)} dB · ` +
    `DC Thr ${config.dcThresholdDb.toFixed(0)} dBFS · TC${config.timeConstant} · ` +
    `GR -${telemetry.peakGrDb.toFixed(1)} dB (${telemetry.effectiveDynamicRatio.toFixed(1)}:1) · ` +
    `Bloom ${Math.round(config.tubeBiasWarmth)}% (THD ${telemetry.harmonicThdPct.toFixed(1)}%) · ` +
    `SC HPF ${config.sidechainHpfHz} Hz · Link ${config.stereoLinkPct}% · ` +
    `Makeup ${makeupSign}${config.outputMakeupDb.toFixed(1)} dB · Mix ${Math.round(config.mix)}%`
  );
}

export function getAudioVariMuBusCompressorLiveStatus(
  rawConfig: Readonly<AudioVariMuBusCompressorConfig>,
): string {
  return summarizeAudioVariMuBusCompressorConfig(rawConfig);
}

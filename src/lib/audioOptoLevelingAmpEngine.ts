/**
 * Pro-NLE Phase 149 — Pure Zero-Dep Audio Broadcast Stereo Optical T4B
 * Opto-Cell Leveling Amplifier & Program-Dependent Release Engine.
 *
 * Models an optical T4B electroluminescent photo-cell leveling amplifier with:
 * - Dual-stage program-dependent release (fast initial ~60 ms photo-cell recovery
 *   + slow cadmium-sulfide memory-effect tail 0.5–5.0 s that adapts to sustained GR)
 * - Compress / Limit ratio curve topologies (3:1, 10:1, 4.5:1 broadcast, 2.2:1 bus glue)
 * - R37 sidechain high-pass pre-emphasis (taming vocal sibilants while letting bass pass)
 * - Peak reduction, tube-stage make-up gain, even-order triode warmth, stereo-link / dual-mono
 * - Deterministic FFmpeg filtergraph & WebAudio parameter builders
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioOptoLevelingAmpMode =
  | 'compress'
  | 'limit'
  | 'broadcast-vocal'
  | 'mastering-glue';

export type AudioOptoLevelingAmpPresetId =
  | 'broadcast-vocal-leveler'
  | 'la2a-warm-bus-glue'
  | 'dialog-fast-opto-limiter'
  | 'acoustic-transparent-level';

export interface AudioOptoLevelingAmpConfig {
  readonly enabled: boolean;
  readonly mode: AudioOptoLevelingAmpMode;
  /** Optical T4B peak reduction drive percentage (0..100). */
  readonly peakReduction: number;
  /** Output tube-stage make-up gain in dB (-12..24). */
  readonly makeupGainDb: number;
  /** R37 sidechain high-pass / HF pre-emphasis percentage (0..100). */
  readonly r37Emphasis: number;
  /** Slow optical memory-effect release tail duration in seconds (0.5..5.0). */
  readonly releaseTailSec: number;
  /** Even-order 12AX7/12BH7 tube-stage harmonic warmth percentage (0..100). */
  readonly tubeWarmth: number;
  /** Stereo-link detector coupling percentage (0 = dual-mono, 100 = stereo-linked). */
  readonly stereoLink: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly mix: number;
}

export interface AudioOptoLevelingAmpPreset {
  readonly id: AudioOptoLevelingAmpPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioOptoLevelingAmpConfig>;
}

export interface AudioOptoLevelingAmpTelemetry {
  readonly active: boolean;
  readonly ratio: number;
  readonly thresholdDb: number;
  readonly estimatedGainReductionDb: number;
  readonly fastReleaseMs: number;
  readonly slowReleaseTailSec: number;
  readonly r37HighPassHz: number;
  readonly tubeHarmonicPct: number;
  readonly stereoLinkLabel: string;
  readonly effectiveMakeupDb: number;
}

export interface AudioOptoLevelingAmpWebAudioParams {
  readonly bypassed: boolean;
  readonly compressor: Readonly<{
    thresholdDb: number;
    kneeDb: number;
    ratio: number;
    attackSec: number;
    releaseSec: number;
  }>;
  readonly sidechainR37Filter: Readonly<{
    type: 'highpass';
    frequencyHz: number;
    q: number;
  }>;
  readonly tubeStage: Readonly<{
    drive: number;
    evenBias: number;
    warmthPct: number;
  }>;
  readonly gain: Readonly<{
    makeupLinear: number;
    dryLinear: number;
    wetLinear: number;
  }>;
  readonly stereoLinkRatio: number;
}

export interface AudioOptoLevelingAmpStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly outputPeakDbtp: number;
  readonly peakGainReductionDb: number;
  readonly avgGainReductionDb: number;
  readonly effectiveReleaseTailSec: number;
}

export const AUDIO_OPTO_LEVELING_AMP_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_OPTO_LEVELING_AMP_MODES: readonly AudioOptoLevelingAmpMode[] =
  Object.freeze([
    'compress',
    'limit',
    'broadcast-vocal',
    'mastering-glue',
  ]);

export const AUDIO_OPTO_LEVELING_AMP_LIMITS = Object.freeze({
  peakReduction: Object.freeze({ min: 0, max: 100, default: 42 }),
  makeupGainDb: Object.freeze({ min: -12, max: 24, default: 0 }),
  r37Emphasis: Object.freeze({ min: 0, max: 100, default: 35 }),
  releaseTailSec: Object.freeze({ min: 0.5, max: 5.0, default: 1.5 }),
  tubeWarmth: Object.freeze({ min: 0, max: 100, default: 28 }),
  stereoLink: Object.freeze({ min: 0, max: 100, default: 100 }),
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
  const limit = AUDIO_OPTO_LEVELING_AMP_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  const knee = limit * 0.92;
  if (abs <= knee) return sample;
  const excess = (abs - knee) / (limit - knee);
  const compressed = knee + (limit - knee) * Math.tanh(excess);
  return sample < 0 ? -Math.min(limit, compressed) : Math.min(limit, compressed);
}

export function sanitizeAudioOptoLevelingAmpMode(mode: unknown): AudioOptoLevelingAmpMode {
  switch (mode) {
    case 'compress':
    case 'limit':
    case 'broadcast-vocal':
    case 'mastering-glue':
      return mode;
    default:
      return 'compress';
  }
}

export function getAudioOptoLevelingAmpModeLabel(mode: AudioOptoLevelingAmpMode): string {
  switch (mode) {
    case 'compress':
      return 'Compress (3:1 Opto)';
    case 'limit':
      return 'Limit (10:1 Opto)';
    case 'broadcast-vocal':
      return 'Broadcast Vocal';
    case 'mastering-glue':
      return 'Mastering Glue';
  }
}

interface ModeTopology {
  readonly ratio: number;
  readonly kneeDb: number;
  readonly attackMs: number;
  readonly fastReleaseMs: number;
  readonly thresholdOffsetDb: number;
}

function getModeTopology(mode: AudioOptoLevelingAmpMode): ModeTopology {
  switch (mode) {
    case 'compress':
      return {
        ratio: 3.0,
        kneeDb: 8.0,
        attackMs: 10.0,
        fastReleaseMs: 60,
        thresholdOffsetDb: 0,
      };
    case 'limit':
      return {
        ratio: 10.0,
        kneeDb: 4.0,
        attackMs: 8.0,
        fastReleaseMs: 55,
        thresholdOffsetDb: -2.0,
      };
    case 'broadcast-vocal':
      return {
        ratio: 4.5,
        kneeDb: 6.5,
        attackMs: 9.5,
        fastReleaseMs: 60,
        thresholdOffsetDb: -1.5,
      };
    case 'mastering-glue':
      return {
        ratio: 2.2,
        kneeDb: 10.0,
        attackMs: 12.0,
        fastReleaseMs: 65,
        thresholdOffsetDb: 1.5,
      };
  }
}

export function createBypassAudioOptoLevelingAmpConfig(): Readonly<AudioOptoLevelingAmpConfig> {
  const limits = AUDIO_OPTO_LEVELING_AMP_LIMITS;
  return Object.freeze({
    enabled: false,
    mode: 'compress' as AudioOptoLevelingAmpMode,
    peakReduction: limits.peakReduction.default,
    makeupGainDb: limits.makeupGainDb.default,
    r37Emphasis: limits.r37Emphasis.default,
    releaseTailSec: limits.releaseTailSec.default,
    tubeWarmth: limits.tubeWarmth.default,
    stereoLink: limits.stereoLink.default,
    mix: 0,
  });
}

export function sanitizeAudioOptoLevelingAmpConfig(
  input?: Partial<AudioOptoLevelingAmpConfig> | null,
): Readonly<AudioOptoLevelingAmpConfig> {
  const src = input ?? {};
  const limits = AUDIO_OPTO_LEVELING_AMP_LIMITS;
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeAudioOptoLevelingAmpMode(src.mode),
    peakReduction: roundTo(
      clampFinite(
        src.peakReduction,
        limits.peakReduction.min,
        limits.peakReduction.max,
        limits.peakReduction.default,
      ),
      1,
    ),
    makeupGainDb: roundTo(
      clampFinite(
        src.makeupGainDb,
        limits.makeupGainDb.min,
        limits.makeupGainDb.max,
        limits.makeupGainDb.default,
      ),
      1,
    ),
    r37Emphasis: roundTo(
      clampFinite(
        src.r37Emphasis,
        limits.r37Emphasis.min,
        limits.r37Emphasis.max,
        limits.r37Emphasis.default,
      ),
      1,
    ),
    releaseTailSec: roundTo(
      clampFinite(
        src.releaseTailSec,
        limits.releaseTailSec.min,
        limits.releaseTailSec.max,
        limits.releaseTailSec.default,
      ),
      2,
    ),
    tubeWarmth: roundTo(
      clampFinite(
        src.tubeWarmth,
        limits.tubeWarmth.min,
        limits.tubeWarmth.max,
        limits.tubeWarmth.default,
      ),
      1,
    ),
    stereoLink: roundTo(
      clampFinite(
        src.stereoLink,
        limits.stereoLink.min,
        limits.stereoLink.max,
        limits.stereoLink.default,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(src.mix, limits.mix.min, limits.mix.max, limits.mix.default),
      1,
    ),
  });
}

export function isAudioOptoLevelingAmpBypassed(
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
): boolean {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  return !safe.enabled || safe.mix <= 0;
}

export const AUDIO_OPTO_LEVELING_AMP_PRESETS: readonly AudioOptoLevelingAmpPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'broadcast-vocal-leveler' as AudioOptoLevelingAmpPresetId,
      label: 'Broadcast Vocal Leveler',
      description:
        'Classic T4B optical vocal leveling with 4.5:1 ratio, R37 sibilance pre-emphasis, 60 ms fast photo-cell recovery, and a smooth 1.4 s memory tail for podcasts and voiceovers.',
      config: sanitizeAudioOptoLevelingAmpConfig({
        enabled: true,
        mode: 'broadcast-vocal',
        peakReduction: 54,
        makeupGainDb: 4.5,
        r37Emphasis: 45,
        releaseTailSec: 1.4,
        tubeWarmth: 32,
        stereoLink: 100,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'la2a-warm-bus-glue' as AudioOptoLevelingAmpPresetId,
      label: 'LA-2A Warm Bus Glue',
      description:
        'Gentle 2.2:1 optical mastering-glue curve with rich 12AX7/12BH7 even-order tube warmth, 2.2 s cadmium-sulfide release tail, and 85% parallel blend for stereo mix cohesion.',
      config: sanitizeAudioOptoLevelingAmpConfig({
        enabled: true,
        mode: 'mastering-glue',
        peakReduction: 38,
        makeupGainDb: 2.5,
        r37Emphasis: 25,
        releaseTailSec: 2.2,
        tubeWarmth: 48,
        stereoLink: 100,
        mix: 85,
      }),
    }),
    Object.freeze({
      id: 'dialog-fast-opto-limiter' as AudioOptoLevelingAmpPresetId,
      label: 'Dialog Fast Opto Limiter',
      description:
        'Assertive 10:1 optical peak limiting with 55% R37 pre-emphasis and tight 0.7 s slow tail after fast 55 ms recovery to tame sudden documentary shouts and interview spikes.',
      config: sanitizeAudioOptoLevelingAmpConfig({
        enabled: true,
        mode: 'limit',
        peakReduction: 68,
        makeupGainDb: 6.0,
        r37Emphasis: 55,
        releaseTailSec: 0.7,
        tubeWarmth: 20,
        stereoLink: 100,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'acoustic-transparent-level' as AudioOptoLevelingAmpPresetId,
      label: 'Acoustic Transparent Level',
      description:
        'Open 3:1 optical compress curve with light peak reduction, low 12% tube coloration, and 65% stereo link to level stereo acoustic instruments while preserving natural width.',
      config: sanitizeAudioOptoLevelingAmpConfig({
        enabled: true,
        mode: 'compress',
        peakReduction: 30,
        makeupGainDb: 2.0,
        r37Emphasis: 15,
        releaseTailSec: 1.8,
        tubeWarmth: 12,
        stereoLink: 65,
        mix: 90,
      }),
    }),
  ]);

export const AUDIO_OPTO_LEVELING_AMP_PRESET_MAP: ReadonlyMap<
  AudioOptoLevelingAmpPresetId,
  AudioOptoLevelingAmpPreset
> = new Map(AUDIO_OPTO_LEVELING_AMP_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioOptoLevelingAmpPresetById(
  id: unknown,
): AudioOptoLevelingAmpPreset | undefined {
  if (typeof id !== 'string') return undefined;
  return AUDIO_OPTO_LEVELING_AMP_PRESET_MAP.get(id as AudioOptoLevelingAmpPresetId);
}

function computeThresholdDb(config: Readonly<AudioOptoLevelingAmpConfig>): number {
  const topology = getModeTopology(config.mode);
  // Peak Reduction 0 -> -6 dBFS (minimal GR), 100 -> -36 dBFS (deep optical leveling)
  const rawThreshold = -6 - (config.peakReduction / 100) * 30 + topology.thresholdOffsetDb;
  return roundTo(clampFinite(rawThreshold, -40, -4, -18), 1);
}

function computeR37HighPassHz(r37Emphasis: number): number {
  // R37 emphasis shifts sidechain sensitivity from flat (20 Hz) up to 480 Hz HPF
  return Math.round(20 + (r37Emphasis / 100) * 460);
}

function computeSoftKneeGainReductionDb(
  inputDb: number,
  thresholdDb: number,
  ratio: number,
  kneeDb: number,
): number {
  const slope = 1 - 1 / ratio;
  const halfKnee = kneeDb * 0.5;
  const over = inputDb - thresholdDb;
  if (over <= -halfKnee) {
    return 0;
  }
  if (over >= halfKnee) {
    return over * slope;
  }
  const delta = over + halfKnee;
  return (slope * delta * delta) / (2 * kneeDb);
}

function applyTubeWarmthSample(sample: number, warmthNorm: number): number {
  if (warmthNorm <= 0.001) return sample;
  // Asymmetric even-order triode transfer curve normalized at zero DC offset
  const drive = 1 + warmthNorm * 1.45;
  const bias = warmthNorm * 0.14;
  const dcOffset = Math.tanh(bias);
  const shaped = (Math.tanh(sample * drive + bias) - dcOffset) / drive;
  return sample * (1 - warmthNorm * 0.45) + shaped * (warmthNorm * 0.45);
}

export function analyzeAudioOptoLevelingAmpTelemetry(
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
): Readonly<AudioOptoLevelingAmpTelemetry> {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  const active = !isAudioOptoLevelingAmpBypassed(safe);
  const topology = getModeTopology(safe.mode);
  const thresholdDb = computeThresholdDb(safe);
  const r37HighPassHz = computeR37HighPassHz(safe.r37Emphasis);
  const stereoLinkLabel =
    safe.stereoLink >= 90
      ? 'Stereo Link'
      : safe.stereoLink <= 10
        ? 'Dual Mono'
        : `Hybrid ${Math.round(safe.stereoLink)}%`;

  if (!active) {
    return Object.freeze({
      active: false,
      ratio: topology.ratio,
      thresholdDb,
      estimatedGainReductionDb: 0,
      fastReleaseMs: topology.fastReleaseMs,
      slowReleaseTailSec: safe.releaseTailSec,
      r37HighPassHz,
      tubeHarmonicPct: 0,
      stereoLinkLabel,
      effectiveMakeupDb: 0,
    });
  }

  // Reference program level at -12 dBFS for deterministic telemetry readout
  const referenceProgramDb = -12;
  const rawGrDb = computeSoftKneeGainReductionDb(
    referenceProgramDb,
    thresholdDb,
    topology.ratio,
    topology.kneeDb,
  );
  const mixRatio = safe.mix / 100;
  const estimatedGainReductionDb = roundTo(rawGrDb * mixRatio, 1);

  return Object.freeze({
    active: true,
    ratio: topology.ratio,
    thresholdDb,
    estimatedGainReductionDb,
    fastReleaseMs: topology.fastReleaseMs,
    slowReleaseTailSec: safe.releaseTailSec,
    r37HighPassHz,
    tubeHarmonicPct: roundTo(safe.tubeWarmth * mixRatio, 1),
    stereoLinkLabel,
    effectiveMakeupDb: roundTo(safe.makeupGainDb * mixRatio, 1),
  });
}

export function processAudioOptoLevelingAmpStereo(
  left: Float32Array,
  right: Float32Array,
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
  sampleRate = AUDIO_OPTO_LEVELING_AMP_LIMITS.sampleRate.default,
): Readonly<AudioOptoLevelingAmpStereoResult> {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  const safeRate = clampFinite(
    sampleRate,
    AUDIO_OPTO_LEVELING_AMP_LIMITS.sampleRate.min,
    AUDIO_OPTO_LEVELING_AMP_LIMITS.sampleRate.max,
    AUDIO_OPTO_LEVELING_AMP_LIMITS.sampleRate.default,
  );
  const length = Math.min(left.length, right.length);

  if (isAudioOptoLevelingAmpBypassed(safe) || length === 0) {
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
      peakGainReductionDb: 0,
      avgGainReductionDb: 0,
      effectiveReleaseTailSec: safe.releaseTailSec,
    });
  }

  const topology = getModeTopology(safe.mode);
  const thresholdDb = computeThresholdDb(safe);
  const r37Hz = computeR37HighPassHz(safe.r37Emphasis);
  const r37Norm = safe.r37Emphasis / 100;
  const warmthNorm = safe.tubeWarmth / 100;
  const linkNorm = safe.stereoLink / 100;
  const makeupLinear = dbToLinear(safe.makeupGainDb);
  const wet = safe.mix / 100;
  const dry = 1 - wet;

  // One-pole high-pass sidechain R37 filter coefficient
  const rc = 1 / (2 * Math.PI * r37Hz);
  const dt = 1 / safeRate;
  const hpfAlpha = rc / (rc + dt);

  // T4B optical envelope coefficients: ~10 ms attack, ~60 ms fast release, 0.5-5s slow tail
  const attackCoeff = Math.exp(-1 / (safeRate * (topology.attackMs / 1000)));
  const fastReleaseCoeff = Math.exp(-1 / (safeRate * (topology.fastReleaseMs / 1000)));
  const slowReleaseCoeff = Math.exp(-1 / (safeRate * safe.releaseTailSec));
  const memoryChargeCoeff = Math.exp(-1 / (safeRate * 0.25));
  const memoryDecayCoeff = Math.exp(-1 / (safeRate * (safe.releaseTailSec * 0.85)));

  const outL = new Float32Array(length);
  const outR = new Float32Array(length);

  // Sidechain HPF states
  let hpfPrevInL = 0;
  let hpfPrevOutL = 0;
  let hpfPrevInR = 0;
  let hpfPrevOutR = 0;

  // Dual-stage optical photo-cell GR states (in dB >= 0) per channel
  let fastGrL = 0;
  let slowGrL = 0;
  let memoryL = 0;

  let fastGrR = 0;
  let slowGrR = 0;
  let memoryR = 0;

  let peakAbs = 0;
  let peakGrDb = 0;
  let totalGrDb = 0;
  let peakMemory = 0;

  for (let i = 0; i < length; i += 1) {
    const rawL = left[i] ?? 0;
    const rawR = right[i] ?? 0;
    const inL = Number.isFinite(rawL) ? rawL : 0;
    const inR = Number.isFinite(rawR) ? rawR : 0;

    // R37 sidechain pre-emphasis (blends flat signal with high-passed sibilance-focused detector)
    const hpL = hpfAlpha * (hpfPrevOutL + inL - hpfPrevInL);
    hpfPrevInL = inL;
    hpfPrevOutL = hpL;

    const hpR = hpfAlpha * (hpfPrevOutR + inR - hpfPrevInR);
    hpfPrevInR = inR;
    hpfPrevOutR = hpR;

    const scL = Math.abs(inL * (1 - r37Norm) + hpL * r37Norm * 1.15);
    const scR = Math.abs(inR * (1 - r37Norm) + hpR * r37Norm * 1.15);

    const linkedPeak = Math.max(scL, scR);
    const detL = scL * (1 - linkNorm) + linkedPeak * linkNorm;
    const detR = scR * (1 - linkNorm) + linkedPeak * linkNorm;

    const targetGrL = computeSoftKneeGainReductionDb(
      linearToDb(detL),
      thresholdDb,
      topology.ratio,
      topology.kneeDb,
    );
    const targetGrR = computeSoftKneeGainReductionDb(
      linearToDb(detR),
      thresholdDb,
      topology.ratio,
      topology.kneeDb,
    );

    // Update T4B optical cell state for Left channel
    if (targetGrL > fastGrL) {
      fastGrL = attackCoeff * fastGrL + (1 - attackCoeff) * targetGrL;
      memoryL = memoryChargeCoeff * memoryL + (1 - memoryChargeCoeff) * Math.min(1, targetGrL / 12);
    } else {
      fastGrL = fastReleaseCoeff * fastGrL + (1 - fastReleaseCoeff) * targetGrL;
      memoryL = memoryDecayCoeff * memoryL;
    }
    if (targetGrL > slowGrL) {
      slowGrL = attackCoeff * slowGrL + (1 - attackCoeff) * targetGrL;
    } else {
      slowGrL = slowReleaseCoeff * slowGrL + (1 - slowReleaseCoeff) * targetGrL;
    }

    // Update T4B optical cell state for Right channel
    if (targetGrR > fastGrR) {
      fastGrR = attackCoeff * fastGrR + (1 - attackCoeff) * targetGrR;
      memoryR = memoryChargeCoeff * memoryR + (1 - memoryChargeCoeff) * Math.min(1, targetGrR / 12);
    } else {
      fastGrR = fastReleaseCoeff * fastGrR + (1 - fastReleaseCoeff) * targetGrR;
      memoryR = memoryDecayCoeff * memoryR;
    }
    if (targetGrR > slowGrR) {
      slowGrR = attackCoeff * slowGrR + (1 - attackCoeff) * targetGrR;
    } else {
      slowGrR = slowReleaseCoeff * slowGrR + (1 - slowReleaseCoeff) * targetGrR;
    }

    // Program-dependent dual-stage blend: fast 60ms recovers first ~50%, slow memory tail holds rest
    const slowWeightL = 0.25 + 0.5 * memoryL;
    const slowWeightR = 0.25 + 0.5 * memoryR;
    const grL = fastGrL * (1 - slowWeightL) + slowGrL * slowWeightL;
    const grR = fastGrR * (1 - slowWeightR) + slowGrR * slowWeightR;

    const gainL = dbToLinear(-grL) * makeupLinear;
    const gainR = dbToLinear(-grR) * makeupLinear;

    const wetL = applyTubeWarmthSample(inL * gainL, warmthNorm);
    const wetR = applyTubeWarmthSample(inR * gainR, warmthNorm);

    const mixedL = softCeilingSample(inL * dry + wetL * wet);
    const mixedR = softCeilingSample(inR * dry + wetR * wet);

    outL[i] = mixedL;
    outR[i] = mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;

    const stepGr = Math.max(grL, grR);
    if (stepGr > peakGrDb) peakGrDb = stepGr;
    totalGrDb += (grL + grR) * 0.5;

    const stepMem = Math.max(memoryL, memoryR);
    if (stepMem > peakMemory) peakMemory = stepMem;
  }

  const effectiveReleaseTailSec = roundTo(
    safe.releaseTailSec * (0.65 + 0.35 * peakMemory),
    2,
  );

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 6),
    outputPeakDbtp: roundTo(linearToDb(peakAbs), 2),
    peakGainReductionDb: roundTo(peakGrDb, 2),
    avgGainReductionDb: roundTo(totalGrDb / length, 2),
    effectiveReleaseTailSec,
  });
}

export function buildAudioOptoLevelingAmpWebAudioParams(
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
): Readonly<AudioOptoLevelingAmpWebAudioParams> {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  const bypassed = isAudioOptoLevelingAmpBypassed(safe);
  const topology = getModeTopology(safe.mode);
  const thresholdDb = computeThresholdDb(safe);
  const r37Hz = computeR37HighPassHz(safe.r37Emphasis);
  const warmthNorm = safe.tubeWarmth / 100;
  const wetLinear = bypassed ? 0 : roundTo(safe.mix / 100, 3);
  const dryLinear = bypassed ? 1 : roundTo(1 - safe.mix / 100, 3);

  // WebAudio DynamicsCompressorNode supports release up to 1.0s; project dual-stage effective release
  const projectedReleaseSec = roundTo(
    Math.min(1.0, (topology.fastReleaseMs / 1000) * 0.4 + safe.releaseTailSec * 0.25),
    3,
  );

  return Object.freeze({
    bypassed,
    compressor: Object.freeze({
      thresholdDb,
      kneeDb: topology.kneeDb,
      ratio: topology.ratio,
      attackSec: roundTo(topology.attackMs / 1000, 4),
      releaseSec: projectedReleaseSec,
    }),
    sidechainR37Filter: Object.freeze({
      type: 'highpass' as const,
      frequencyHz: r37Hz,
      q: 0.707,
    }),
    tubeStage: Object.freeze({
      drive: roundTo(1 + warmthNorm * 1.45, 3),
      evenBias: roundTo(warmthNorm * 0.14, 3),
      warmthPct: safe.tubeWarmth,
    }),
    gain: Object.freeze({
      makeupLinear: bypassed ? 1 : roundTo(dbToLinear(safe.makeupGainDb), 4),
      dryLinear,
      wetLinear,
    }),
    stereoLinkRatio: roundTo(safe.stereoLink / 100, 2),
  });
}

export function buildAudioOptoLevelingAmpFiltergraph(
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
): string {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  if (isAudioOptoLevelingAmpBypassed(safe)) {
    return 'anull';
  }

  const topology = getModeTopology(safe.mode);
  const thresholdDb = computeThresholdDb(safe);
  const thresholdLinear = roundTo(clampFinite(dbToLinear(thresholdDb), 0.001, 1, 0.125), 4);
  const makeupLinear = roundTo(clampFinite(dbToLinear(safe.makeupGainDb), 0.25, 16, 1), 3);
  const effectiveReleaseMs = Math.round(
    clampFinite(topology.fastReleaseMs * 0.5 + safe.releaseTailSec * 320, 60, 2000, 320),
  );
  const linkMode = safe.stereoLink >= 50 ? 'maximum' : 'average';
  const mixRatio = roundTo(safe.mix / 100, 2);

  const stages: string[] = [
    `acompressor=threshold=${thresholdLinear}:ratio=${topology.ratio}:attack=${topology.attackMs}:release=${effectiveReleaseMs}:knee=${topology.kneeDb}:makeup=${makeupLinear}:link=${linkMode}:mix=${mixRatio}`,
  ];

  // Subtle tube-stage tonal contour when warmth > 10%
  if (safe.tubeWarmth >= 10) {
    const lowWarmthDb = roundTo((safe.tubeWarmth / 100) * 1.4 * mixRatio, 2);
    const highSilkDb = roundTo(-(safe.tubeWarmth / 100) * 0.8 * mixRatio, 2);
    if (lowWarmthDb >= 0.1) {
      stages.push(`lowshelf=f=120:t=s:w=0.7:g=${lowWarmthDb}`);
    }
    if (Math.abs(highSilkDb) >= 0.1) {
      stages.push(`highshelf=f=11000:t=s:w=0.7:g=${highSilkDb}`);
    }
  }

  stages.push(
    `alimiter=limit=${AUDIO_OPTO_LEVELING_AMP_MAX_SAMPLE_PEAK}:attack=2:release=50:level=disabled`,
  );
  return stages.join(',');
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

export function summarizeAudioOptoLevelingAmpConfig(
  config?: Partial<AudioOptoLevelingAmpConfig> | null,
): string {
  const safe = sanitizeAudioOptoLevelingAmpConfig(config);
  if (isAudioOptoLevelingAmpBypassed(safe)) {
    return 'Bypass (Optical T4B leveling amp off)';
  }

  const telemetry = analyzeAudioOptoLevelingAmpTelemetry(safe);
  const modeLabel = getAudioOptoLevelingAmpModeLabel(safe.mode);
  return `${modeLabel} · PR ${Math.round(safe.peakReduction)}% (-${telemetry.estimatedGainReductionDb.toFixed(1)} dB GR) · Tail ${safe.releaseTailSec.toFixed(1)}s · R37 ${telemetry.r37HighPassHz} Hz · Makeup ${formatSignedDb(safe.makeupGainDb)} · Mix ${Math.round(safe.mix)}%`;
}

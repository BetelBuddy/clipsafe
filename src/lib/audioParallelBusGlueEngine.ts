/**
 * Pro-NLE Phase 99 — Pure Zero-Dependency Audio Parallel New York Compression,
 * Saturation Blend & Bus Glue Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Stereo-linked RMS/peak downward parallel compression envelope follower with
 *   mode-specific knee & sidechain high-pass weighting (zero Math.random())
 * - Normalized tanh transformer harmonic saturation + makeup gain + wet/dry parallel blend
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioParallelBusGlueMode =
  | 'ny-drum-smash'
  | 'vocal-parallel-weight'
  | 'master-bus-glue'
  | 'warm-transformer-crush';

export type AudioParallelBusGluePresetId =
  | 'ny-punch-parallel'
  | 'broadcast-vocal-thickener'
  | 'ssl-style-bus-glue'
  | 'analog-console-crush';

export interface AudioParallelBusGlueConfig {
  readonly enabled: boolean;
  readonly mode: AudioParallelBusGlueMode;
  /** Compression threshold in dBFS (-40..0). */
  readonly thresholdDb: number;
  /** Downward compression ratio (1.5..20). */
  readonly ratio: number;
  /** Envelope follower attack time in ms (0.5..50). */
  readonly attackMs: number;
  /** Envelope follower release time in ms (20..500). */
  readonly releaseMs: number;
  /** Transformer harmonic saturation drive percentage (0..100). */
  readonly saturationDrive: number;
  /** Wet-path makeup gain in dB (0..18). */
  readonly makeupGainDb: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioParallelBusGluePreset {
  readonly id: AudioParallelBusGluePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioParallelBusGlueConfig>;
}

export interface AudioParallelBusGlueSampleMetrics {
  readonly inputPeakDbfs?: number;
  readonly inputRmsDbfs?: number;
  readonly outputPeakDbfs?: number;
  readonly outputRmsDbfs?: number;
  readonly measuredGainReductionDb?: number;
}

export interface AudioParallelBusGlueTelemetry {
  readonly gainReductionDb: number;
  readonly harmonicWarmthPct: number;
  readonly crestFactorDeltaDb: number;
  readonly effectiveParallelRatio: number;
  readonly headroomMarginDb: number;
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly activeMode: AudioParallelBusGlueMode;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioParallelBusGlueStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioParallelBusGlueConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioParallelBusGlueTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_THRESHOLD_DB = -40;
const MAX_THRESHOLD_DB = 0;
const MIN_RATIO = 1.5;
const MAX_RATIO = 20;
const MIN_ATTACK_MS = 0.5;
const MAX_ATTACK_MS = 50;
const MIN_RELEASE_MS = 20;
const MAX_RELEASE_MS = 500;
const MIN_SATURATION_DRIVE = 0;
const MAX_SATURATION_DRIVE = 100;
const MIN_MAKEUP_GAIN_DB = 0;
const MAX_MAKEUP_GAIN_DB = 18;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;

export const AUDIO_PARALLEL_BUS_GLUE_MODES: readonly AudioParallelBusGlueMode[] = Object.freeze([
  'ny-drum-smash',
  'vocal-parallel-weight',
  'master-bus-glue',
  'warm-transformer-crush',
]);

export const DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG: Readonly<AudioParallelBusGlueConfig> =
  Object.freeze({
    enabled: false,
    mode: 'ny-drum-smash',
    thresholdDb: -18,
    ratio: 6,
    attackMs: 8,
    releaseMs: 120,
    saturationDrive: 28,
    makeupGainDb: 4,
    mix: 0,
  });

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= DB_EPSILON) return MIN_DB;
  return Math.max(MIN_DB, 20 * Math.log10(linear));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function sanitizeSampleRate(sampleRate: number): number {
  return clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE);
}

function softLimitSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const excess = abs - SOFT_KNEE_START;
  const range = SOFT_CEILING - SOFT_KNEE_START;
  const compressed = SOFT_KNEE_START + range * Math.tanh(excess / range);
  const clamped = compressed > SOFT_CEILING ? SOFT_CEILING : compressed;
  return sample < 0 ? -clamped : clamped;
}

export function normalizeAudioParallelBusGlueMode(mode: unknown): AudioParallelBusGlueMode {
  switch (mode) {
    case 'ny-drum-smash':
      return 'ny-drum-smash';
    case 'vocal-parallel-weight':
      return 'vocal-parallel-weight';
    case 'master-bus-glue':
      return 'master-bus-glue';
    case 'warm-transformer-crush':
      return 'warm-transformer-crush';
    default:
      return DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.mode;
  }
}

export function getAudioParallelBusGlueModeLabel(mode: AudioParallelBusGlueMode): string {
  switch (mode) {
    case 'ny-drum-smash':
      return 'NY Drum Smash';
    case 'vocal-parallel-weight':
      return 'Vocal Parallel Weight';
    case 'master-bus-glue':
      return 'Master Bus Glue';
    case 'warm-transformer-crush':
      return 'Warm Transformer Crush';
    default:
      return 'NY Drum Smash';
  }
}

export function normalizeAudioParallelBusGlueConfig(
  input?: Partial<AudioParallelBusGlueConfig> | null,
): Readonly<AudioParallelBusGlueConfig> {
  if (!input || typeof input !== 'object') {
    return DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeAudioParallelBusGlueMode(input.mode);
  const thresholdDb = roundTo(
    clampFinite(
      input.thresholdDb,
      DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.thresholdDb,
      MIN_THRESHOLD_DB,
      MAX_THRESHOLD_DB,
    ),
    1,
  );
  const ratio = roundTo(
    clampFinite(input.ratio, DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.ratio, MIN_RATIO, MAX_RATIO),
    1,
  );
  const attackMs = roundTo(
    clampFinite(
      input.attackMs,
      DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.attackMs,
      MIN_ATTACK_MS,
      MAX_ATTACK_MS,
    ),
    1,
  );
  const releaseMs = Math.round(
    clampFinite(
      input.releaseMs,
      DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.releaseMs,
      MIN_RELEASE_MS,
      MAX_RELEASE_MS,
    ),
  );
  const saturationDrive = Math.round(
    clampFinite(
      input.saturationDrive,
      DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.saturationDrive,
      MIN_SATURATION_DRIVE,
      MAX_SATURATION_DRIVE,
    ),
  );
  const makeupGainDb = roundTo(
    clampFinite(
      input.makeupGainDb,
      DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.makeupGainDb,
      MIN_MAKEUP_GAIN_DB,
      MAX_MAKEUP_GAIN_DB,
    ),
    1,
  );
  const mix = Math.round(
    clampFinite(input.mix, DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG.mix, MIN_MIX, MAX_MIX),
  );

  return Object.freeze({
    enabled,
    mode,
    thresholdDb,
    ratio,
    attackMs,
    releaseMs,
    saturationDrive,
    makeupGainDb,
    mix,
  });
}

export function createBypassAudioParallelBusGlueConfig(): Readonly<AudioParallelBusGlueConfig> {
  return DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG;
}

export const AUDIO_PARALLEL_BUS_GLUE_PRESETS: readonly Readonly<AudioParallelBusGluePreset>[] =
  Object.freeze([
    Object.freeze({
      id: 'ny-punch-parallel' as const,
      label: 'NY Punch Parallel',
      description:
        'Classic New York 10:1 parallel drum smash (-24 dB threshold, 6 ms attack, 35% blend) adding explosive body without killing transients.',
      config: Object.freeze({
        enabled: true,
        mode: 'ny-drum-smash' as const,
        thresholdDb: -24,
        ratio: 10,
        attackMs: 6,
        releaseMs: 85,
        saturationDrive: 32,
        makeupGainDb: 7.5,
        mix: 35,
      }),
    }),
    Object.freeze({
      id: 'broadcast-vocal-thickener' as const,
      label: 'Broadcast Vocal Thickener',
      description:
        'Smooth 6:1 parallel vocal weight with 150 Hz sidechain HPF and gentle 24% harmonic warmth for present, upfront dialogue.',
      config: Object.freeze({
        enabled: true,
        mode: 'vocal-parallel-weight' as const,
        thresholdDb: -20,
        ratio: 6,
        attackMs: 5,
        releaseMs: 130,
        saturationDrive: 24,
        makeupGainDb: 5.5,
        mix: 45,
      }),
    }),
    Object.freeze({
      id: 'ssl-style-bus-glue' as const,
      label: 'SSL-Style Bus Glue',
      description:
        'Cohesive 4:1 stereo master bus glue with slow 20 ms punch-through attack, soft knee, and 18% console warmth.',
      config: Object.freeze({
        enabled: true,
        mode: 'master-bus-glue' as const,
        thresholdDb: -14,
        ratio: 4,
        attackMs: 20,
        releaseMs: 180,
        saturationDrive: 18,
        makeupGainDb: 3,
        mix: 65,
      }),
    }),
    Object.freeze({
      id: 'analog-console-crush' as const,
      label: 'Analog Console Crush',
      description:
        'Heavy 14:1 transformer saturation crush (-28 dB threshold, 68% drive) blended at 40% for dense analog grit and sustain.',
      config: Object.freeze({
        enabled: true,
        mode: 'warm-transformer-crush' as const,
        thresholdDb: -28,
        ratio: 14,
        attackMs: 2.5,
        releaseMs: 95,
        saturationDrive: 68,
        makeupGainDb: 9.5,
        mix: 40,
      }),
    }),
  ]);

export const AUDIO_PARALLEL_BUS_GLUE_PRESET_MAP: ReadonlyMap<
  AudioParallelBusGluePresetId,
  Readonly<AudioParallelBusGluePreset>
> = new Map<AudioParallelBusGluePresetId, Readonly<AudioParallelBusGluePreset>>(
  AUDIO_PARALLEL_BUS_GLUE_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioParallelBusGluePresetById(
  id: unknown,
): Readonly<AudioParallelBusGluePreset> | null {
  if (typeof id !== 'string') return null;
  switch (id) {
    case 'ny-punch-parallel':
    case 'broadcast-vocal-thickener':
    case 'ssl-style-bus-glue':
    case 'analog-console-crush':
      return AUDIO_PARALLEL_BUS_GLUE_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

function isBypassedConfig(config: Readonly<AudioParallelBusGlueConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

interface ModeDspProfile {
  readonly kneeDb: number;
  readonly sidechainHpfHz: number;
  readonly rmsWeight: number;
  readonly transformerBias: number;
  readonly harmonicScale: number;
}

function getModeDspProfile(mode: AudioParallelBusGlueMode): ModeDspProfile {
  switch (mode) {
    case 'ny-drum-smash':
      return {
        kneeDb: 3.0,
        sidechainHpfHz: 90,
        rmsWeight: 0.45,
        transformerBias: 0.04,
        harmonicScale: 1.1,
      };
    case 'vocal-parallel-weight':
      return {
        kneeDb: 6.0,
        sidechainHpfHz: 150,
        rmsWeight: 0.65,
        transformerBias: 0.03,
        harmonicScale: 0.9,
      };
    case 'master-bus-glue':
      return {
        kneeDb: 8.0,
        sidechainHpfHz: 110,
        rmsWeight: 0.72,
        transformerBias: 0.02,
        harmonicScale: 0.75,
      };
    case 'warm-transformer-crush':
      return {
        kneeDb: 4.5,
        sidechainHpfHz: 65,
        rmsWeight: 0.55,
        transformerBias: 0.08,
        harmonicScale: 1.45,
      };
    default:
      return {
        kneeDb: 3.0,
        sidechainHpfHz: 90,
        rmsWeight: 0.45,
        transformerBias: 0.04,
        harmonicScale: 1.1,
      };
  }
}

function computeSoftKneeGainReductionDb(
  detectorDb: number,
  thresholdDb: number,
  ratio: number,
  kneeDb: number,
): number {
  const halfKnee = kneeDb * 0.5;
  const overshoot = detectorDb - thresholdDb;
  if (overshoot <= -halfKnee) {
    return 0;
  }
  const slope = 1 - 1 / ratio;
  if (overshoot >= halfKnee) {
    return overshoot * slope;
  }
  const kneeProgress = overshoot + halfKnee;
  return (slope * kneeProgress * kneeProgress) / (2 * kneeDb);
}

function applyTransformerSaturation(
  sample: number,
  driveNorm: number,
  bias: number,
  harmonicScale: number,
): number {
  if (driveNorm <= 0) return sample;
  const k = 1 + driveNorm * 3.6 * harmonicScale;
  const normDenom = Math.tanh(k);
  if (normDenom <= DB_EPSILON) return sample;
  const asymShift = bias * driveNorm;
  const shaped = (Math.tanh(k * (sample + asymShift)) - Math.tanh(k * asymShift)) / normDenom;
  return shaped;
}

function computeSignalStats(
  left: Float32Array,
  right: Float32Array,
  frameCount: number,
): { peak: number; rms: number } {
  if (frameCount <= 0) return { peak: 0, rms: 0 };
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
    sumSq += l * l + r * r;
  }
  const rms = Math.sqrt(sumSq / (2 * frameCount));
  return { peak, rms };
}

export function analyzeAudioParallelBusGlueTelemetry(
  inputConfig?: Partial<AudioParallelBusGlueConfig> | null,
  sampleMetrics?: AudioParallelBusGlueSampleMetrics | null,
): Readonly<AudioParallelBusGlueTelemetry> {
  const config = normalizeAudioParallelBusGlueConfig(inputConfig);
  const bypassed = isBypassedConfig(config);
  const profile = getModeDspProfile(config.mode);

  const inputPeakDbfs = roundTo(
    clampFinite(sampleMetrics?.inputPeakDbfs, -3, MIN_DB, 0),
    2,
  );
  const inputRmsDbfs = roundTo(
    clampFinite(sampleMetrics?.inputRmsDbfs, -12, MIN_DB, 0),
    2,
  );

  if (bypassed) {
    const outputPeakDbfs = roundTo(
      clampFinite(sampleMetrics?.outputPeakDbfs, inputPeakDbfs, MIN_DB, 0),
      2,
    );
    const outputRmsDbfs = roundTo(
      clampFinite(sampleMetrics?.outputRmsDbfs, inputRmsDbfs, MIN_DB, 0),
      2,
    );
    const headroomMarginDb = roundTo(Math.max(0, 0 - outputPeakDbfs), 2);
    return Object.freeze({
      gainReductionDb: 0,
      harmonicWarmthPct: 0,
      crestFactorDeltaDb: 0,
      effectiveParallelRatio: 1,
      headroomMarginDb,
      inputPeakDbfs,
      outputPeakDbfs,
      inputRmsDbfs,
      outputRmsDbfs,
      activeMode: config.mode,
      ceilingSafe: outputPeakDbfs <= linearToDb(0.99) + 0.01,
      bypassed: true,
    });
  }

  const wetMix = config.mix / 100;
  const referenceLevelDb = Math.max(inputRmsDbfs, inputPeakDbfs - 6);
  const estimatedGrDb = computeSoftKneeGainReductionDb(
    referenceLevelDb,
    config.thresholdDb,
    config.ratio,
    profile.kneeDb,
  );
  const gainReductionDb = roundTo(
    clampFinite(sampleMetrics?.measuredGainReductionDb, estimatedGrDb, 0, 48),
    2,
  );

  const harmonicWarmthPct = roundTo(
    Math.min(100, config.saturationDrive * wetMix * profile.harmonicScale),
    1,
  );

  // Parallel compression blends 1:1 dry path with R:1 wet path -> effective ratio between 1 and R
  const effectiveParallelRatio = roundTo(1 + (config.ratio - 1) * wetMix, 2);

  const estimatedOutPeak = Math.min(
    linearToDb(SOFT_CEILING),
    inputPeakDbfs - gainReductionDb * wetMix * 0.45 + config.makeupGainDb * wetMix * 0.35,
  );
  const estimatedOutRms = Math.min(
    estimatedOutPeak,
    inputRmsDbfs + (config.makeupGainDb - gainReductionDb * 0.35) * wetMix * 0.5,
  );

  const outputPeakDbfs = roundTo(
    clampFinite(sampleMetrics?.outputPeakDbfs, estimatedOutPeak, MIN_DB, 0),
    2,
  );
  const outputRmsDbfs = roundTo(
    clampFinite(sampleMetrics?.outputRmsDbfs, estimatedOutRms, MIN_DB, 0),
    2,
  );

  const inputCrestDb = inputPeakDbfs - inputRmsDbfs;
  const outputCrestDb = outputPeakDbfs - outputRmsDbfs;
  const crestFactorDeltaDb = roundTo(outputCrestDb - inputCrestDb, 2);
  const headroomMarginDb = roundTo(Math.max(0, 0 - outputPeakDbfs), 2);

  return Object.freeze({
    gainReductionDb,
    harmonicWarmthPct,
    crestFactorDeltaDb,
    effectiveParallelRatio,
    headroomMarginDb,
    inputPeakDbfs,
    outputPeakDbfs,
    inputRmsDbfs,
    outputRmsDbfs,
    activeMode: config.mode,
    ceilingSafe: outputPeakDbfs <= linearToDb(0.99) + 0.01,
    bypassed: false,
  });
}

export function processAudioParallelBusGlueStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioParallelBusGlueConfig> | null,
): Readonly<AudioParallelBusGlueStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = normalizeAudioParallelBusGlueConfig(inputConfig);
  const frameCount = Math.min(left.length, right.length);
  const bypassed = isBypassedConfig(config);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const inStats = computeSignalStats(left, right, frameCount);
    const inPeakDb = linearToDb(inStats.peak);
    const inRmsDb = linearToDb(inStats.rms);
    const telemetry = analyzeAudioParallelBusGlueTelemetry(config, {
      inputPeakDbfs: inPeakDb,
      inputRmsDbfs: inRmsDb,
      outputPeakDbfs: inPeakDb,
      outputRmsDbfs: inRmsDb,
      measuredGainReductionDb: 0,
    });
    return Object.freeze({
      left: copiedLeft,
      right: copiedRight,
      sampleRate: safeSampleRate,
      config,
      bypassed: true,
      telemetry,
    });
  }

  const outLeft = new Float32Array(frameCount);
  const outRight = new Float32Array(frameCount);
  const profile = getModeDspProfile(config.mode);

  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;
  const driveNorm = config.saturationDrive / 100;
  const makeupLinear = dbToLinear(config.makeupGainDb);

  // Sidechain 1-pole high-pass filter prevents sub-bass from pumping the parallel bus
  const scRc = 1 / (TWO_PI * profile.sidechainHpfHz);
  const scDt = 1 / safeSampleRate;
  const scAlpha = scRc / (scRc + scDt);

  // Deterministic attack / release envelope coefficients
  const attackCoeff = Math.exp(-1 / Math.max(1, (config.attackMs / 1000) * safeSampleRate));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (config.releaseMs / 1000) * safeSampleRate));
  const rmsAlpha = 1 - Math.exp(-1 / Math.max(1, 0.008 * safeSampleRate));

  let prevScInL = 0;
  let prevScInR = 0;
  let scHpL = 0;
  let scHpR = 0;
  let rmsSq = 0;
  let envGrDb = 0;
  let maxGrDb = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    // 1-pole sidechain HPF per channel
    scHpL = scAlpha * (scHpL + inL - prevScInL);
    scHpR = scAlpha * (scHpR + inR - prevScInR);
    prevScInL = inL;
    prevScInR = inR;

    // Stereo-linked RMS + peak hybrid detector
    const instPeak = Math.max(Math.abs(scHpL), Math.abs(scHpR));
    const instPower = 0.5 * (scHpL * scHpL + scHpR * scHpR);
    rmsSq += rmsAlpha * (instPower - rmsSq);
    const instRms = Math.sqrt(Math.max(0, rmsSq));
    const detectorLinear =
      profile.rmsWeight * instRms + (1 - profile.rmsWeight) * instPeak;
    const detectorDb = linearToDb(detectorLinear);

    const targetGrDb = computeSoftKneeGainReductionDb(
      detectorDb,
      config.thresholdDb,
      config.ratio,
      profile.kneeDb,
    );

    if (targetGrDb > envGrDb) {
      envGrDb = attackCoeff * envGrDb + (1 - attackCoeff) * targetGrDb;
    } else {
      envGrDb = releaseCoeff * envGrDb + (1 - releaseCoeff) * targetGrDb;
    }
    if (envGrDb > maxGrDb) {
      maxGrDb = envGrDb;
    }

    const compGain = dbToLinear(-envGrDb) * makeupLinear;
    const satL = applyTransformerSaturation(
      inL * compGain,
      driveNorm,
      profile.transformerBias,
      profile.harmonicScale,
    );
    const satR = applyTransformerSaturation(
      inR * compGain,
      driveNorm,
      profile.transformerBias,
      profile.harmonicScale,
    );

    // Parallel New York wet/dry blend + strict Float32 soft ceiling (<= 0.99)
    outLeft[i] = softLimitSample(inL * dryMix + satL * wetMix);
    outRight[i] = softLimitSample(inR * dryMix + satR * wetMix);
  }

  const inStats = computeSignalStats(left, right, frameCount);
  const outStats = computeSignalStats(outLeft, outRight, frameCount);
  const telemetry = analyzeAudioParallelBusGlueTelemetry(config, {
    inputPeakDbfs: linearToDb(inStats.peak),
    inputRmsDbfs: linearToDb(inStats.rms),
    outputPeakDbfs: linearToDb(outStats.peak),
    outputRmsDbfs: linearToDb(outStats.rms),
    measuredGainReductionDb: maxGrDb,
  });

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function buildAudioParallelBusGlueFiltergraph(
  inputConfig?: Partial<AudioParallelBusGlueConfig> | null,
): string {
  const config = normalizeAudioParallelBusGlueConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const profile = getModeDspProfile(config.mode);
  const thresholdLinear = roundTo(
    Math.min(1, Math.max(0.001, dbToLinear(config.thresholdDb))),
    4,
  );
  const ratio = roundTo(config.ratio, 1);
  const attackMs = roundTo(config.attackMs, 1);
  const releaseMs = Math.round(config.releaseMs);
  const makeupLinear = roundTo(dbToLinear(config.makeupGainDb), 3);
  const kneeLinear = roundTo(Math.min(8, Math.max(1, dbToLinear(profile.kneeDb * 0.5))), 2);
  const wetWeight = roundTo(config.mix / 100, 2);
  const dryWeight = roundTo(1 - wetWeight, 2);
  const driveGain = roundTo(1 + (config.saturationDrive / 100) * 1.5 * profile.harmonicScale, 2);

  const wetChain = [
    `acompressor=threshold=${thresholdLinear}:ratio=${ratio}:attack=${attackMs}:release=${releaseMs}:makeup=${makeupLinear}:knee=${kneeLinear}:link=average`,
    `alimiter=level_in=${driveGain}:limit=0.99:level=false`,
  ].join(',');

  return `asplit=2[dry][wet];[wet]${wetChain}[wet_proc];[dry][wet_proc]amix=inputs=2:weights=${dryWeight} ${wetWeight}:normalize=0,alimiter=limit=0.99:level=false`;
}

export function summarizeAudioParallelBusGlueConfig(
  inputConfig?: Partial<AudioParallelBusGlueConfig> | null,
): string {
  const config = normalizeAudioParallelBusGlueConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry stereo bus)';
  }
  const modeLabel = getAudioParallelBusGlueModeLabel(config.mode);
  return `${modeLabel} · ${config.thresholdDb} dB · ${config.ratio}:1 · ${config.attackMs}/${config.releaseMs} ms · Sat ${config.saturationDrive}% · +${config.makeupGainDb} dB · Mix ${config.mix}%`;
}

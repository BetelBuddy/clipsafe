/**
 * Pro-NLE Phase 117 — Pure Zero-Dependency Audio Stereo Vintage Plate & Spring Reverb
 * Damping, Pre-Delay & Dialogue-Aware Tail Ducking Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - 4 switch-validated topologies:
 *   'emt-140' | 'gold-foil' | 'tank-spring' | 'twin-spring'
 * - Configurable pre-delay (0..250 ms), decay time (0.2..6.0 s), high-frequency damping
 *   (1500..16000 Hz), low-cut mud filter (40..600 Hz), stereo diffusion/width (0..200%),
 *   wet/dry mix (0..100%), and dialogue-aware reverb tail ducking (0..24 dB, release 40..800 ms)
 * - Deeply frozen studio presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - Web Audio API preview graph descriptors & safe FFmpeg filtergraph compilation
 *   (highpass / lowpass / aecho / extrastereo / afade / sidechaincompress / amix)
 * - Zero Math.random(), zero dynamic plain-object bracket indexing, zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, wetDryMixPct <= 0, or empty buffers
 */

export type AudioPlateSpringReverbTopology =
  | 'emt-140'
  | 'gold-foil'
  | 'tank-spring'
  | 'twin-spring';

export type AudioPlateSpringReverbPresetId =
  | 'vocal-emt140-plate'
  | 'cinema-gold-foil'
  | 'retro-tank-spring'
  | 'dialogue-ducked-twin-spring';

export interface AudioPlateSpringReverbConfig {
  readonly enabled: boolean;
  readonly topology: AudioPlateSpringReverbTopology;
  /** Pre-delay time before reverb onset in milliseconds (0..250). */
  readonly preDelayMs: number;
  /** Reverb RT60 decay time in seconds (0.2..6.0). */
  readonly decaySeconds: number;
  /** High-frequency damping low-pass cutoff inside feedback loops in Hz (1500..16000). */
  readonly hfDampingHz: number;
  /** Low-cut mud high-pass filter cutoff on wet input in Hz (40..600). */
  readonly lowCutHz: number;
  /** Stereo diffusion / Mid-Side width percentage (0..200). 100 = natural stereo, 0 = mono. */
  readonly stereoWidthPct: number;
  /** Parallel wet/dry blend percentage (0..100). 0 = bit-identical bypass. */
  readonly wetDryMixPct: number;
  /** Dialogue-aware reverb tail ducking attenuation depth in dB (0..24). */
  readonly tailDuckingDb: number;
  /** Envelope release time for tail ducking recovery in milliseconds (40..800). */
  readonly duckingReleaseMs: number;
}

export interface AudioPlateSpringReverbPreset {
  readonly id: AudioPlateSpringReverbPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioPlateSpringReverbConfig>;
}

export interface AudioPlateSpringReverbTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly estimatedRt60Seconds: number;
  readonly highFreqRt60Seconds: number;
  readonly tailEnergyRatioDb: number;
  readonly maxDuckingGainReductionDb: number;
  readonly stereoSpreadIndex: number;
  readonly preDelaySamples: number;
  readonly peakCeilingLinear: number;
  readonly activeTopology: AudioPlateSpringReverbTopology;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioPlateSpringReverbStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioPlateSpringReverbConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioPlateSpringReverbTelemetry>;
}

export interface AudioPlateSpringWebAudioTap {
  readonly delaySeconds: number;
  readonly gain: number;
  readonly pan: number;
}

export interface AudioPlateSpringWebAudioDescriptor {
  readonly bypass: boolean;
  readonly topology: AudioPlateSpringReverbTopology;
  readonly preDelaySeconds: number;
  readonly lowCutFilter: Readonly<{ type: 'highpass'; frequencyHz: number; q: number }>;
  readonly hfDampingFilter: Readonly<{ type: 'lowpass'; frequencyHz: number; q: number }>;
  readonly earlyReflectionTaps: readonly Readonly<AudioPlateSpringWebAudioTap>[];
  readonly decaySeconds: number;
  readonly stereoWidthRatio: number;
  readonly tailDucking: Readonly<{
    enabled: boolean;
    depthDb: number;
    thresholdDb: number;
    attackSeconds: number;
    releaseSeconds: number;
  }>;
  readonly wetGain: number;
  readonly dryGain: number;
}

interface TopologyAcousticProfile {
  readonly combMsL: readonly [number, number, number, number];
  readonly combMsR: readonly [number, number, number, number];
  readonly allpassMs: readonly [number, number];
  readonly allpassFeedback: number;
  readonly dispersionFactor: number;
  readonly brightnessScale: number;
  readonly stereoCrossfeed: number;
  readonly echoDelaysMs: readonly [number, number, number];
  readonly echoDecays: readonly [number, number, number];
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_PREDELAY_MS = 0;
const MAX_PREDELAY_MS = 250;
const MIN_DECAY_SECONDS = 0.2;
const MAX_DECAY_SECONDS = 6.0;
const MIN_HF_DAMPING_HZ = 1500;
const MAX_HF_DAMPING_HZ = 16000;
const MIN_LOW_CUT_HZ = 40;
const MAX_LOW_CUT_HZ = 600;
const MIN_STEREO_WIDTH_PCT = 0;
const MAX_STEREO_WIDTH_PCT = 200;
const MIN_WET_DRY_PCT = 0;
const MAX_WET_DRY_PCT = 100;
const MIN_TAIL_DUCKING_DB = 0;
const MAX_TAIL_DUCKING_DB = 24;
const MIN_DUCKING_RELEASE_MS = 40;
const MAX_DUCKING_RELEASE_MS = 800;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;

export const AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES: readonly AudioPlateSpringReverbTopology[] =
  Object.freeze(['emt-140', 'gold-foil', 'tank-spring', 'twin-spring']);

export const DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG: Readonly<AudioPlateSpringReverbConfig> =
  Object.freeze({
    enabled: false,
    topology: 'emt-140',
    preDelayMs: 28,
    decaySeconds: 1.8,
    hfDampingHz: 6500,
    lowCutHz: 180,
    stereoWidthPct: 125,
    wetDryMixPct: 26,
    tailDuckingDb: 8,
    duckingReleaseMs: 220,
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
  if (!Number.isFinite(db)) return 1;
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
  const limited = SOFT_KNEE_START + range * Math.tanh(excess / range);
  return sample >= 0 ? Math.min(SOFT_CEILING, limited) : -Math.min(SOFT_CEILING, limited);
}

function hzToLowPassAlpha(hz: number, sampleRate: number): number {
  const safeHz = Math.max(20, Math.min(hz, sampleRate * 0.44));
  return 1 - Math.exp((-TWO_PI * safeHz) / sampleRate);
}

function createBiquadState(): BiquadState {
  return { z1: 0, z2: 0 };
}

function processBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function designHighPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const safeFreq = Math.max(20, Math.min(freqHz, sampleRate * 0.42));
  const w0 = (TWO_PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cosW0) * 0.5) / a0,
    b1: -(1 + cosW0) / a0,
    b2: ((1 + cosW0) * 0.5) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function sanitizeTopology(topology: unknown): AudioPlateSpringReverbTopology {
  switch (topology) {
    case 'emt-140':
    case 'gold-foil':
    case 'tank-spring':
    case 'twin-spring':
      return topology;
    default:
      return DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.topology;
  }
}

export function getAudioPlateSpringReverbTopologyLabel(
  topology: AudioPlateSpringReverbTopology,
): string {
  switch (topology) {
    case 'emt-140':
      return 'EMT-140 Steel Plate';
    case 'gold-foil':
      return 'Gold Foil Plate';
    case 'tank-spring':
      return 'Tank Spring';
    case 'twin-spring':
      return 'Twin-Spring Stereo';
    default:
      return 'EMT-140 Steel Plate';
  }
}

function getTopologyProfile(topology: AudioPlateSpringReverbTopology): TopologyAcousticProfile {
  switch (topology) {
    case 'emt-140':
      return {
        combMsL: [29.7, 37.1, 41.1, 43.7],
        combMsR: [30.9, 38.3, 42.4, 45.1],
        allpassMs: [5.1, 1.7],
        allpassFeedback: 0.52,
        dispersionFactor: 1.0,
        brightnessScale: 1.0,
        stereoCrossfeed: 0.22,
        echoDelaysMs: [31, 67, 113],
        echoDecays: [0.48, 0.34, 0.22],
      };
    case 'gold-foil':
      return {
        combMsL: [25.3, 33.7, 39.4, 47.9],
        combMsR: [26.8, 35.2, 41.0, 49.6],
        allpassMs: [6.4, 2.3],
        allpassFeedback: 0.58,
        dispersionFactor: 1.15,
        brightnessScale: 1.12,
        stereoCrossfeed: 0.28,
        echoDelaysMs: [27, 59, 107],
        echoDecays: [0.52, 0.38, 0.25],
      };
    case 'tank-spring':
      return {
        combMsL: [21.9, 34.8, 46.3, 53.7],
        combMsR: [22.4, 35.4, 47.1, 54.5],
        allpassMs: [9.2, 4.1],
        allpassFeedback: 0.66,
        dispersionFactor: 1.42,
        brightnessScale: 0.82,
        stereoCrossfeed: 0.12,
        echoDelaysMs: [23, 53, 89],
        echoDecays: [0.44, 0.31, 0.19],
      };
    case 'twin-spring':
      return {
        combMsL: [19.7, 31.3, 43.9, 55.1],
        combMsR: [23.1, 35.9, 48.7, 59.3],
        allpassMs: [8.3, 3.6],
        allpassFeedback: 0.63,
        dispersionFactor: 1.35,
        brightnessScale: 0.9,
        stereoCrossfeed: 0.31,
        echoDelaysMs: [21, 49, 97],
        echoDecays: [0.46, 0.33, 0.21],
      };
  }
}

export function sanitizeAudioPlateSpringReverbConfig(
  input?: Partial<AudioPlateSpringReverbConfig> | null,
): Readonly<AudioPlateSpringReverbConfig> {
  const src = input ?? {};
  const enabled =
    typeof src.enabled === 'boolean'
      ? src.enabled
      : DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.enabled;

  return Object.freeze({
    enabled,
    topology: sanitizeTopology(src.topology),
    preDelayMs: roundTo(
      clampFinite(
        src.preDelayMs,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.preDelayMs,
        MIN_PREDELAY_MS,
        MAX_PREDELAY_MS,
      ),
      1,
    ),
    decaySeconds: roundTo(
      clampFinite(
        src.decaySeconds,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.decaySeconds,
        MIN_DECAY_SECONDS,
        MAX_DECAY_SECONDS,
      ),
      2,
    ),
    hfDampingHz: Math.round(
      clampFinite(
        src.hfDampingHz,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.hfDampingHz,
        MIN_HF_DAMPING_HZ,
        MAX_HF_DAMPING_HZ,
      ),
    ),
    lowCutHz: Math.round(
      clampFinite(
        src.lowCutHz,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.lowCutHz,
        MIN_LOW_CUT_HZ,
        MAX_LOW_CUT_HZ,
      ),
    ),
    stereoWidthPct: Math.round(
      clampFinite(
        src.stereoWidthPct,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.stereoWidthPct,
        MIN_STEREO_WIDTH_PCT,
        MAX_STEREO_WIDTH_PCT,
      ),
    ),
    wetDryMixPct: Math.round(
      clampFinite(
        src.wetDryMixPct,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.wetDryMixPct,
        MIN_WET_DRY_PCT,
        MAX_WET_DRY_PCT,
      ),
    ),
    tailDuckingDb: roundTo(
      clampFinite(
        src.tailDuckingDb,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.tailDuckingDb,
        MIN_TAIL_DUCKING_DB,
        MAX_TAIL_DUCKING_DB,
      ),
      1,
    ),
    duckingReleaseMs: Math.round(
      clampFinite(
        src.duckingReleaseMs,
        DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.duckingReleaseMs,
        MIN_DUCKING_RELEASE_MS,
        MAX_DUCKING_RELEASE_MS,
      ),
    ),
  });
}

export const normalizeAudioPlateSpringReverbConfig = sanitizeAudioPlateSpringReverbConfig;

export function createBypassAudioPlateSpringReverbConfig(): Readonly<AudioPlateSpringReverbConfig> {
  return DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG;
}

const RAW_PRESETS: readonly AudioPlateSpringReverbPreset[] = [
  {
    id: 'vocal-emt140-plate',
    label: 'Vocal EMT-140 Plate',
    description:
      'Classic steel-plate vocal halo with 28ms pre-delay, 1.8s smooth decay, 6.5 kHz damping, 180 Hz mud cut, and 8 dB dialogue tail ducking.',
    config: sanitizeAudioPlateSpringReverbConfig({
      enabled: true,
      topology: 'emt-140',
      preDelayMs: 28,
      decaySeconds: 1.8,
      hfDampingHz: 6500,
      lowCutHz: 180,
      stereoWidthPct: 125,
      wetDryMixPct: 26,
      tailDuckingDb: 8,
      duckingReleaseMs: 220,
    }),
  },
  {
    id: 'cinema-gold-foil',
    label: 'Cinema Gold Foil',
    description:
      'Lush 2.6s gold-foil plate ambience with 45ms pre-delay, airy 8.2 kHz shimmer, wide 145% stereo spread, and gentle 6 dB tail ducking.',
    config: sanitizeAudioPlateSpringReverbConfig({
      enabled: true,
      topology: 'gold-foil',
      preDelayMs: 45,
      decaySeconds: 2.6,
      hfDampingHz: 8200,
      lowCutHz: 140,
      stereoWidthPct: 145,
      wetDryMixPct: 32,
      tailDuckingDb: 6,
      duckingReleaseMs: 280,
    }),
  },
  {
    id: 'retro-tank-spring',
    label: 'Retro Tank Spring',
    description:
      'Characterful vintage amp tank-spring bounce with 12ms pre-delay, 1.4s decay, warm 4.2 kHz damping, and tight 220 Hz low-cut.',
    config: sanitizeAudioPlateSpringReverbConfig({
      enabled: true,
      topology: 'tank-spring',
      preDelayMs: 12,
      decaySeconds: 1.4,
      hfDampingHz: 4200,
      lowCutHz: 220,
      stereoWidthPct: 105,
      wetDryMixPct: 28,
      tailDuckingDb: 4,
      duckingReleaseMs: 160,
    }),
  },
  {
    id: 'dialogue-ducked-twin-spring',
    label: 'Ducked Twin-Spring',
    description:
      'Dialogue-safe stereo twin-spring reverb with 36ms pre-delay, 2.2s decay, 240 Hz mud filter, and deep 14 dB tail ducking on speech.',
    config: sanitizeAudioPlateSpringReverbConfig({
      enabled: true,
      topology: 'twin-spring',
      preDelayMs: 36,
      decaySeconds: 2.2,
      hfDampingHz: 5400,
      lowCutHz: 240,
      stereoWidthPct: 135,
      wetDryMixPct: 30,
      tailDuckingDb: 14,
      duckingReleaseMs: 180,
    }),
  },
];

export const AUDIO_PLATE_SPRING_REVERB_PRESETS: readonly AudioPlateSpringReverbPreset[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze({ ...preset })));

export const AUDIO_PLATE_SPRING_REVERB_PRESET_MAP: ReadonlyMap<
  string,
  AudioPlateSpringReverbPreset
> = new Map(AUDIO_PLATE_SPRING_REVERB_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioPlateSpringReverbPresetById(
  presetId: string | null | undefined,
): AudioPlateSpringReverbPreset | null {
  if (typeof presetId !== 'string' || presetId.length === 0) return null;
  return AUDIO_PLATE_SPRING_REVERB_PRESET_MAP.get(presetId) ?? null;
}

function isBypassed(config: Readonly<AudioPlateSpringReverbConfig>): boolean {
  return !config.enabled || config.wetDryMixPct <= 0;
}

export function analyzeAudioPlateSpringReverbTelemetry(
  inputConfig?: Partial<AudioPlateSpringReverbConfig> | null,
  sampleRate = 48000,
  inputRmsDb = MIN_DB,
  outputRmsDb = MIN_DB,
  peakCeilingLinear = 0,
  maxDuckingGainReductionDb = 0,
): Readonly<AudioPlateSpringReverbTelemetry> {
  const config = sanitizeAudioPlateSpringReverbConfig(inputConfig);
  const sr = sanitizeSampleRate(sampleRate);
  const bypassed = isBypassed(config);
  const profile = getTopologyProfile(config.topology);
  const preDelaySamples = Math.round((config.preDelayMs / 1000) * sr);
  const dampingRatio = clampFinite(
    (config.hfDampingHz - MIN_HF_DAMPING_HZ) / (MAX_HF_DAMPING_HZ - MIN_HF_DAMPING_HZ),
    0.5,
    0,
    1,
  );
  const estimatedRt60Seconds = bypassed
    ? 0
    : roundTo(config.decaySeconds * (0.94 + 0.08 * profile.dispersionFactor), 2);
  const highFreqRt60Seconds = bypassed
    ? 0
    : roundTo(
        Math.max(
          0.12,
          estimatedRt60Seconds * (0.32 + 0.62 * dampingRatio) * profile.brightnessScale,
        ),
        2,
      );
  const wetFraction = config.wetDryMixPct / 100;
  const dryFraction = 1 - wetFraction;
  const tailEnergyRatioDb = bypassed
    ? MIN_DB
    : roundTo(linearToDb(wetFraction / Math.max(0.05, dryFraction)), 2);
  const stereoSpreadIndex = bypassed
    ? 0
    : roundTo(clampFinite((config.stereoWidthPct / 100) * (0.85 + profile.stereoCrossfeed), 0, 0, 2.5), 2);
  const safePeak = Number.isFinite(peakCeilingLinear) ? Math.max(0, peakCeilingLinear) : 0;

  return Object.freeze({
    inputRmsDb: roundTo(clampFinite(inputRmsDb, MIN_DB, MIN_DB, 12), 2),
    outputRmsDb: roundTo(clampFinite(outputRmsDb, MIN_DB, MIN_DB, 12), 2),
    estimatedRt60Seconds,
    highFreqRt60Seconds,
    tailEnergyRatioDb,
    maxDuckingGainReductionDb: roundTo(
      clampFinite(maxDuckingGainReductionDb, 0, 0, MAX_TAIL_DUCKING_DB),
      2,
    ),
    stereoSpreadIndex,
    preDelaySamples,
    peakCeilingLinear: roundTo(safePeak, 6),
    activeTopology: config.topology,
    bypassed,
    ceilingSafe: safePeak <= SOFT_CEILING + 1e-6,
  });
}

function createCombLine(delaySamples: number): {
  buffer: Float32Array;
  index: number;
  lpState: number;
} {
  return {
    buffer: new Float32Array(Math.max(16, delaySamples)),
    index: 0,
    lpState: 0,
  };
}

function createAllpassLine(delaySamples: number): {
  buffer: Float32Array;
  index: number;
} {
  return {
    buffer: new Float32Array(Math.max(8, delaySamples)),
    index: 0,
  };
}

function computeCombFeedback(delaySamples: number, decaySeconds: number, sampleRate: number): number {
  const safeDecay = Math.max(MIN_DECAY_SECONDS, decaySeconds);
  const gain = Math.pow(10, (-3 * delaySamples) / (safeDecay * sampleRate));
  return clampFinite(gain, 0.72, 0.15, 0.965);
}

/**
 * Deterministic planar stereo vintage plate & spring reverb processor with pre-delay,
 * low-cut mud filter, feedback HF damping, M/S stereo diffusion width, and dialogue-aware
 * reverb tail ducking.
 */
export function processAudioPlateSpringReverbStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate = 48000,
  inputConfig?: Partial<AudioPlateSpringReverbConfig> | null,
): Readonly<AudioPlateSpringReverbStereoResult> {
  const config = sanitizeAudioPlateSpringReverbConfig(inputConfig);
  const sr = sanitizeSampleRate(sampleRate);
  const length = Math.min(leftInput.length, rightInput.length);
  const leftOut = new Float32Array(length);
  const rightOut = new Float32Array(length);

  if (length === 0) {
    return Object.freeze({
      left: leftOut,
      right: rightOut,
      sampleRate: sr,
      config,
      bypassed: true,
      telemetry: analyzeAudioPlateSpringReverbTelemetry(config, sr, MIN_DB, MIN_DB, 0, 0),
    });
  }

  // Exact bit-identical non-mutating bypass
  if (isBypassed(config)) {
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const l = leftInput[i];
      const r = rightInput[i];
      leftOut[i] = l;
      rightOut[i] = r;
      sumSq += l * l + r * r;
      const absL = Math.abs(l);
      const absR = Math.abs(r);
      if (absL > peak) peak = absL;
      if (absR > peak) peak = absR;
    }
    const rmsDb = linearToDb(Math.sqrt(sumSq / (2 * length)));
    return Object.freeze({
      left: leftOut,
      right: rightOut,
      sampleRate: sr,
      config,
      bypassed: true,
      telemetry: analyzeAudioPlateSpringReverbTelemetry(config, sr, rmsDb, rmsDb, peak, 0),
    });
  }

  const profile = getTopologyProfile(config.topology);
  const preDelaySamples = Math.max(1, Math.round((config.preDelayMs / 1000) * sr));
  const preDelayBufL = new Float32Array(preDelaySamples);
  const preDelayBufR = new Float32Array(preDelaySamples);
  let preDelayIdx = 0;

  const hpfCoeffs = designHighPassBiquad(config.lowCutHz, 0.7071, sr);
  const hpfStateL = createBiquadState();
  const hpfStateR = createBiquadState();

  const dampAlpha = hzToLowPassAlpha(config.hfDampingHz * profile.brightnessScale, sr);

  const combsL = profile.combMsL.map((ms) => {
    const samples = Math.max(16, Math.round((ms / 1000) * sr));
    return {
      line: createCombLine(samples),
      feedback: computeCombFeedback(samples, config.decaySeconds, sr),
    };
  });
  const combsR = profile.combMsR.map((ms) => {
    const samples = Math.max(16, Math.round((ms / 1000) * sr));
    return {
      line: createCombLine(samples),
      feedback: computeCombFeedback(samples, config.decaySeconds, sr),
    };
  });

  const allpassL = profile.allpassMs.map((ms) =>
    createAllpassLine(Math.max(8, Math.round((ms / 1000) * sr))),
  );
  const allpassR = profile.allpassMs.map((ms) =>
    createAllpassLine(Math.max(8, Math.round(((ms + 0.6) / 1000) * sr))),
  );

  // Dialogue-aware tail ducking envelope follower
  const duckAttackCoeff = Math.exp(-1 / Math.max(1, (0.008 * sr)));
  const duckReleaseCoeff = Math.exp(
    -1 / Math.max(1, (config.duckingReleaseMs / 1000) * sr),
  );
  const duckThresholdLinear = dbToLinear(-28);
  const maxDuckDepthDb = config.tailDuckingDb;
  let detectorEnv = 0;
  let maxDuckingGainReductionDb = 0;

  const widthScale = config.stereoWidthPct / 100;
  const wetGain = config.wetDryMixPct / 100;
  const dryGain = 1 - wetGain;
  const crossfeed = profile.stereoCrossfeed;
  const apFb = profile.allpassFeedback;

  let inSumSq = 0;
  let outSumSq = 0;
  let peakLinear = 0;

  for (let i = 0; i < length; i++) {
    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;
    inSumSq += dryL * dryL + dryR * dryR;

    // Pre-delay ring buffer
    let delayedL: number;
    let delayedR: number;
    if (config.preDelayMs <= 0) {
      delayedL = dryL;
      delayedR = dryR;
    } else {
      delayedL = preDelayBufL[preDelayIdx];
      delayedR = preDelayBufR[preDelayIdx];
      preDelayBufL[preDelayIdx] = dryL;
      preDelayBufR[preDelayIdx] = dryR;
      preDelayIdx = (preDelayIdx + 1) % preDelaySamples;
    }

    // Low-cut mud filter on wet input
    const filteredL = processBiquad(delayedL, hpfCoeffs, hpfStateL);
    const filteredR = processBiquad(delayedR, hpfCoeffs, hpfStateR);

    // Stereo crossfeed injection for plate/twin-spring diffusion
    const feedL = filteredL * (1 - crossfeed) + filteredR * crossfeed;
    const feedR = filteredR * (1 - crossfeed) + filteredL * crossfeed;

    // 4 parallel damped comb filters per channel
    let wetL = 0;
    for (let c = 0; c < combsL.length; c++) {
      const comb = combsL[c];
      const buf = comb.line.buffer;
      const idx = comb.line.index;
      const y = buf[idx];
      comb.line.lpState += dampAlpha * (y - comb.line.lpState);
      buf[idx] = feedL + comb.line.lpState * comb.feedback;
      comb.line.index = (idx + 1) % buf.length;
      wetL += y;
    }
    wetL *= 0.25;

    let wetR = 0;
    for (let c = 0; c < combsR.length; c++) {
      const comb = combsR[c];
      const buf = comb.line.buffer;
      const idx = comb.line.index;
      const y = buf[idx];
      comb.line.lpState += dampAlpha * (y - comb.line.lpState);
      buf[idx] = feedR + comb.line.lpState * comb.feedback;
      comb.line.index = (idx + 1) % buf.length;
      wetR += y;
    }
    wetR *= 0.25;

    // Series all-pass diffusers (plate density / spring dispersion)
    for (let a = 0; a < allpassL.length; a++) {
      const ap = allpassL[a];
      const buf = ap.buffer;
      const idx = ap.index;
      const bufOut = buf[idx];
      const next = -wetL + bufOut;
      buf[idx] = wetL + bufOut * apFb;
      ap.index = (idx + 1) % buf.length;
      wetL = next;
    }
    for (let a = 0; a < allpassR.length; a++) {
      const ap = allpassR[a];
      const buf = ap.buffer;
      const idx = ap.index;
      const bufOut = buf[idx];
      const next = -wetR + bufOut;
      buf[idx] = wetR + bufOut * apFb;
      ap.index = (idx + 1) % buf.length;
      wetR = next;
    }

    // Mid/Side stereo width shaping
    const mid = 0.5 * (wetL + wetR);
    const side = 0.5 * (wetL - wetR) * widthScale;
    let shapedWetL = mid + side;
    let shapedWetR = mid - side;

    // Dialogue-aware reverb tail ducking
    let duckGain = 1;
    if (maxDuckDepthDb > 0) {
      const detectorIn = 0.5 * (Math.abs(dryL) + Math.abs(dryR));
      const envCoeff = detectorIn > detectorEnv ? duckAttackCoeff : duckReleaseCoeff;
      detectorEnv = envCoeff * detectorEnv + (1 - envCoeff) * detectorIn;
      if (detectorEnv > duckThresholdLinear) {
        const overRatio = clampFinite(
          (detectorEnv - duckThresholdLinear) / Math.max(0.05, 0.35 - duckThresholdLinear),
          0,
          0,
          1,
        );
        const reductionDb = overRatio * maxDuckDepthDb;
        if (reductionDb > maxDuckingGainReductionDb) {
          maxDuckingGainReductionDb = reductionDb;
        }
        duckGain = dbToLinear(-reductionDb);
      }
    }

    shapedWetL *= duckGain;
    shapedWetR *= duckGain;

    const mixedL = softLimitSample(dryL * dryGain + shapedWetL * wetGain);
    const mixedR = softLimitSample(dryR * dryGain + shapedWetR * wetGain);

    leftOut[i] = mixedL;
    rightOut[i] = mixedR;

    outSumSq += mixedL * mixedL + mixedR * mixedR;
    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakLinear) peakLinear = absL;
    if (absR > peakLinear) peakLinear = absR;
  }

  const inputRmsDb = linearToDb(Math.sqrt(inSumSq / (2 * length)));
  const outputRmsDb = linearToDb(Math.sqrt(outSumSq / (2 * length)));

  return Object.freeze({
    left: leftOut,
    right: rightOut,
    sampleRate: sr,
    config,
    bypassed: false,
    telemetry: analyzeAudioPlateSpringReverbTelemetry(
      config,
      sr,
      inputRmsDb,
      outputRmsDb,
      peakLinear,
      maxDuckingGainReductionDb,
    ),
  });
}

/**
 * Builds a deeply frozen Web Audio API preview graph descriptor matching the active
 * plate/spring topology, pre-delay, damping filters, stereo spread, and tail ducking.
 */
export function buildAudioPlateSpringReverbWebAudioDescriptor(
  inputConfig?: Partial<AudioPlateSpringReverbConfig> | null,
): Readonly<AudioPlateSpringWebAudioDescriptor> {
  const config = sanitizeAudioPlateSpringReverbConfig(inputConfig);
  const bypass = isBypassed(config);
  const profile = getTopologyProfile(config.topology);
  const widthRatio = roundTo(config.stereoWidthPct / 100, 3);
  const wetGain = bypass ? 0 : roundTo(config.wetDryMixPct / 100, 3);
  const dryGain = bypass ? 1 : roundTo(1 - config.wetDryMixPct / 100, 3);

  const taps: readonly Readonly<AudioPlateSpringWebAudioTap>[] = Object.freeze([
    Object.freeze({
      delaySeconds: roundTo((config.preDelayMs + profile.echoDelaysMs[0]) / 1000, 4),
      gain: roundTo(profile.echoDecays[0], 3),
      pan: roundTo(-0.45 * Math.min(1, widthRatio), 3),
    }),
    Object.freeze({
      delaySeconds: roundTo((config.preDelayMs + profile.echoDelaysMs[1]) / 1000, 4),
      gain: roundTo(profile.echoDecays[1], 3),
      pan: roundTo(0.45 * Math.min(1, widthRatio), 3),
    }),
    Object.freeze({
      delaySeconds: roundTo((config.preDelayMs + profile.echoDelaysMs[2]) / 1000, 4),
      gain: roundTo(profile.echoDecays[2], 3),
      pan: 0,
    }),
  ]);

  return Object.freeze({
    bypass,
    topology: config.topology,
    preDelaySeconds: roundTo(config.preDelayMs / 1000, 4),
    lowCutFilter: Object.freeze({
      type: 'highpass' as const,
      frequencyHz: config.lowCutHz,
      q: 0.707,
    }),
    hfDampingFilter: Object.freeze({
      type: 'lowpass' as const,
      frequencyHz: config.hfDampingHz,
      q: 0.707,
    }),
    earlyReflectionTaps: taps,
    decaySeconds: config.decaySeconds,
    stereoWidthRatio: widthRatio,
    tailDucking: Object.freeze({
      enabled: !bypass && config.tailDuckingDb > 0,
      depthDb: config.tailDuckingDb,
      thresholdDb: -28,
      attackSeconds: 0.008,
      releaseSeconds: roundTo(config.duckingReleaseMs / 1000, 3),
    }),
    wetGain,
    dryGain,
  });
}

/**
 * Compiles a safe, deterministic FFmpeg audio filtergraph for plate/spring reverb export
 * using highpass, lowpass, aecho, extrastereo, afade, and sidechaincompress (when tail
 * ducking is enabled). Never interpolates unvalidated strings.
 */
export function buildAudioPlateSpringReverbFiltergraph(
  inputConfig?: Partial<AudioPlateSpringReverbConfig> | null,
): string {
  const config = sanitizeAudioPlateSpringReverbConfig(inputConfig);
  if (isBypassed(config)) return 'anull';

  const profile = getTopologyProfile(config.topology);
  const decayScale = clampFinite(config.decaySeconds / 2.0, 1.0, 0.35, 1.65);

  const d0 = Math.round(config.preDelayMs + profile.echoDelaysMs[0]);
  const d1 = Math.round(config.preDelayMs + profile.echoDelaysMs[1] * decayScale);
  const d2 = Math.round(config.preDelayMs + profile.echoDelaysMs[2] * decayScale);

  const g0 = clampFinite(profile.echoDecays[0] * (0.75 + 0.15 * decayScale), 0.45, 0.1, 0.85).toFixed(2);
  const g1 = clampFinite(profile.echoDecays[1] * (0.75 + 0.15 * decayScale), 0.32, 0.08, 0.75).toFixed(2);
  const g2 = clampFinite(profile.echoDecays[2] * (0.75 + 0.15 * decayScale), 0.2, 0.05, 0.65).toFixed(2);

  const extrastereoM = clampFinite(config.stereoWidthPct / 100, 1.0, 0.0, 2.0).toFixed(2);
  const wetWeight = clampFinite(config.wetDryMixPct / 100, 0.26, 0.01, 1.0).toFixed(2);
  const dryWeight = clampFinite(1 - config.wetDryMixPct / 100, 0.74, 0.0, 0.99).toFixed(2);
  const fadeInSec = Math.max(0.005, config.preDelayMs / 1000).toFixed(3);

  const wetChain = [
    `highpass=f=${config.lowCutHz}:poles=2`,
    `lowpass=f=${config.hfDampingHz}:poles=1`,
    `aecho=0.80:0.88:${d0}|${d1}|${d2}:${g0}|${g1}|${g2}`,
    `extrastereo=m=${extrastereoM}`,
    `afade=t=in:st=0:d=${fadeInSec}`,
  ].join(',');

  if (config.tailDuckingDb > 0) {
    const ratio = clampFinite(1 + config.tailDuckingDb / 2, 4, 1.5, 16).toFixed(1);
    const threshold = dbToLinear(-28).toFixed(4);
    const releaseMs = Math.round(config.duckingReleaseMs);
    return [
      'asplit=3[dry][sc][wet_in]',
      `[wet_in]${wetChain}[wet_raw]`,
      `[wet_raw][sc]sidechaincompress=threshold=${threshold}:ratio=${ratio}:attack=8:release=${releaseMs}[wet_ducked]`,
      `[dry][wet_ducked]amix=inputs=2:weights=${dryWeight} ${wetWeight}:normalize=0`,
    ].join(';');
  }

  return [
    'asplit=2[dry][wet_in]',
    `[wet_in]${wetChain}[wet_out]`,
    `[dry][wet_out]amix=inputs=2:weights=${dryWeight} ${wetWeight}:normalize=0`,
  ].join(';');
}

export function summarizeAudioPlateSpringReverbConfig(
  inputConfig?: Partial<AudioPlateSpringReverbConfig> | null,
): string {
  const config = sanitizeAudioPlateSpringReverbConfig(inputConfig);
  if (isBypassed(config)) return 'Bypass (dry stereo)';

  const topoLabel = getAudioPlateSpringReverbTopologyLabel(config.topology);
  const dampKhz = (config.hfDampingHz / 1000).toFixed(1);
  return `${topoLabel} · Pre ${config.preDelayMs.toFixed(0)}ms · Decay ${config.decaySeconds.toFixed(1)}s · Damp ${dampKhz}kHz · HPF ${config.lowCutHz}Hz · Width ${config.stereoWidthPct}% · Duck -${config.tailDuckingDb.toFixed(1)}dB/${config.duckingReleaseMs}ms · Mix ${config.wetDryMixPct}%`;
}

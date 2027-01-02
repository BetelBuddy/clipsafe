/**
 * Pro-NLE Phase 101 — Pure Zero-Dependency Audio Harmonic Sub-Octave Synthesizer,
 * Octave-Up Shimmer & Pitch-Tracked Bass Generator Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Low-pass filtered bass band below crossoverHz with envelope-tracked zero-crossing
 *   sub-octave divider smoothed by cascaded LPF (zero Math.random())
 * - Full-wave-rectified high-passed octave-up harmonic shimmer with DC blocking
 * - Normalized tanh harmonic warmth saturation + complementary stereo shimmer spread
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioSubOctaveShimmerMode =
  | 'analog-sub-octave'
  | 'cinema-lfe-boom'
  | 'octave-up-shimmer'
  | 'dual-octave-synth';

export type AudioSubOctaveShimmerPresetId =
  | 'cinematic-sub-drop'
  | 'warm-voice-chest-sub'
  | 'ambient-octave-shimmer'
  | 'dual-octave-organ-glue';

export interface AudioSubOctaveShimmerConfig {
  readonly enabled: boolean;
  readonly mode: AudioSubOctaveShimmerMode;
  /** Synthesized sub-octave bass generator level (0..100). */
  readonly subLevel: number;
  /** Synthesized octave-up harmonic shimmer level (0..100). */
  readonly shimmerLevel: number;
  /** Bass band low-pass crossover frequency in Hz (40..240). */
  readonly crossoverHz: number;
  /** Soft-saturation harmonic warmth drive percentage (0..100). */
  readonly harmonicsWarmth: number;
  /** Stereo shimmer L/R width spread percentage (0..100). */
  readonly stereoSpread: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioSubOctaveShimmerPreset {
  readonly id: AudioSubOctaveShimmerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioSubOctaveShimmerConfig>;
}

export interface AudioSubOctaveShimmerTelemetry {
  readonly subEnergyPct: number;
  readonly shimmerEnergyPct: number;
  readonly harmonicWarmthPct: number;
  readonly stereoWidthDelta: number;
  readonly crossoverHz: number;
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly headroomMarginDb: number;
  readonly activeMode: AudioSubOctaveShimmerMode;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioSubOctaveShimmerStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioSubOctaveShimmerConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioSubOctaveShimmerTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_LEVEL = 0;
const MAX_LEVEL = 100;
const MIN_CROSSOVER_HZ = 40;
const MAX_CROSSOVER_HZ = 240;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;

export const AUDIO_SUB_OCTAVE_SHIMMER_MODES: readonly AudioSubOctaveShimmerMode[] = Object.freeze([
  'analog-sub-octave',
  'cinema-lfe-boom',
  'octave-up-shimmer',
  'dual-octave-synth',
]);

export const DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG: Readonly<AudioSubOctaveShimmerConfig> =
  Object.freeze({
    enabled: false,
    mode: 'analog-sub-octave',
    subLevel: 50,
    shimmerLevel: 25,
    crossoverHz: 120,
    harmonicsWarmth: 35,
    stereoSpread: 40,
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

function applyWarmthSaturation(sample: number, warmthNorm: number): number {
  if (warmthNorm <= 0) return sample;
  const drive = 1 + warmthNorm * 3.4;
  const norm = Math.tanh(drive);
  if (norm <= DB_EPSILON) return sample;
  return Math.tanh(sample * drive) / norm;
}

function onePoleLowpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.max(10, Math.min(cutoffHz, sampleRate * 0.45));
  const rc = 1 / (TWO_PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return dt / (rc + dt);
}

export function sanitizeAudioSubOctaveShimmerMode(mode: unknown): AudioSubOctaveShimmerMode {
  switch (mode) {
    case 'analog-sub-octave':
    case 'cinema-lfe-boom':
    case 'octave-up-shimmer':
    case 'dual-octave-synth':
      return mode;
    default:
      return DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.mode;
  }
}

export function getAudioSubOctaveShimmerModeLabel(mode: AudioSubOctaveShimmerMode): string {
  switch (mode) {
    case 'analog-sub-octave':
      return 'Analog Sub-Octave';
    case 'cinema-lfe-boom':
      return 'Cinema LFE Boom';
    case 'octave-up-shimmer':
      return 'Octave-Up Shimmer';
    case 'dual-octave-synth':
      return 'Dual-Octave Synth';
    default:
      return 'Analog Sub-Octave';
  }
}

interface ModeProfile {
  readonly subGainScale: number;
  readonly shimmerGainScale: number;
  readonly subSmoothRatio: number;
  readonly shimmerHpRatio: number;
  readonly warmthBoost: number;
}

function getModeProfile(mode: AudioSubOctaveShimmerMode): ModeProfile {
  switch (mode) {
    case 'analog-sub-octave':
      return {
        subGainScale: 1.0,
        shimmerGainScale: 0.45,
        subSmoothRatio: 0.65,
        shimmerHpRatio: 1.5,
        warmthBoost: 1.05,
      };
    case 'cinema-lfe-boom':
      return {
        subGainScale: 1.32,
        shimmerGainScale: 0.25,
        subSmoothRatio: 0.52,
        shimmerHpRatio: 1.8,
        warmthBoost: 1.15,
      };
    case 'octave-up-shimmer':
      return {
        subGainScale: 0.35,
        shimmerGainScale: 1.25,
        subSmoothRatio: 0.72,
        shimmerHpRatio: 1.25,
        warmthBoost: 0.9,
      };
    case 'dual-octave-synth':
      return {
        subGainScale: 1.05,
        shimmerGainScale: 1.05,
        subSmoothRatio: 0.6,
        shimmerHpRatio: 1.35,
        warmthBoost: 1.2,
      };
    default:
      return {
        subGainScale: 1.0,
        shimmerGainScale: 0.45,
        subSmoothRatio: 0.65,
        shimmerHpRatio: 1.5,
        warmthBoost: 1.05,
      };
  }
}

export function sanitizeAudioSubOctaveShimmerConfig(
  input?: Partial<AudioSubOctaveShimmerConfig> | null,
): Readonly<AudioSubOctaveShimmerConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled ?? DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.enabled),
    mode: sanitizeAudioSubOctaveShimmerMode(src.mode),
    subLevel: roundTo(
      clampFinite(src.subLevel, DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.subLevel, MIN_LEVEL, MAX_LEVEL),
      1,
    ),
    shimmerLevel: roundTo(
      clampFinite(
        src.shimmerLevel,
        DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.shimmerLevel,
        MIN_LEVEL,
        MAX_LEVEL,
      ),
      1,
    ),
    crossoverHz: roundTo(
      clampFinite(
        src.crossoverHz,
        DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.crossoverHz,
        MIN_CROSSOVER_HZ,
        MAX_CROSSOVER_HZ,
      ),
      0,
    ),
    harmonicsWarmth: roundTo(
      clampFinite(
        src.harmonicsWarmth,
        DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.harmonicsWarmth,
        MIN_LEVEL,
        MAX_LEVEL,
      ),
      1,
    ),
    stereoSpread: roundTo(
      clampFinite(
        src.stereoSpread,
        DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.stereoSpread,
        MIN_LEVEL,
        MAX_LEVEL,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(src.mix, DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.mix, MIN_LEVEL, MAX_LEVEL),
      1,
    ),
  });
}

export function createBypassAudioSubOctaveShimmerConfig(): Readonly<AudioSubOctaveShimmerConfig> {
  return DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG;
}

export const AUDIO_SUB_OCTAVE_SHIMMER_PRESETS: readonly AudioSubOctaveShimmerPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'cinematic-sub-drop',
      label: 'Cinematic Sub Drop',
      description:
        'Deep cinema LFE sub-octave boom below 110 Hz with warm harmonic saturation for trailers and impacts.',
      config: Object.freeze({
        enabled: true,
        mode: 'cinema-lfe-boom',
        subLevel: 76,
        shimmerLevel: 12,
        crossoverHz: 110,
        harmonicsWarmth: 42,
        stereoSpread: 24,
        mix: 68,
      }),
    }),
    Object.freeze({
      id: 'warm-voice-chest-sub',
      label: 'Warm Voice Chest Sub',
      description:
        'Subtle analog sub-octave reinforcement below 145 Hz that adds broadcast chest weight to thin voices.',
      config: Object.freeze({
        enabled: true,
        mode: 'analog-sub-octave',
        subLevel: 44,
        shimmerLevel: 16,
        crossoverHz: 145,
        harmonicsWarmth: 36,
        stereoSpread: 28,
        mix: 48,
      }),
    }),
    Object.freeze({
      id: 'ambient-octave-shimmer',
      label: 'Ambient Octave Shimmer',
      description:
        'Silky full-wave octave-up harmonic shimmer with wide stereo spread for pads, guitars, and soundscapes.',
      config: Object.freeze({
        enabled: true,
        mode: 'octave-up-shimmer',
        subLevel: 14,
        shimmerLevel: 78,
        crossoverHz: 180,
        harmonicsWarmth: 30,
        stereoSpread: 82,
        mix: 64,
      }),
    }),
    Object.freeze({
      id: 'dual-octave-organ-glue',
      label: 'Dual-Octave Organ Glue',
      description:
        'Balanced sub-octave foundation and octave-up harmonic overtones with rich saturation and stereo glue.',
      config: Object.freeze({
        enabled: true,
        mode: 'dual-octave-synth',
        subLevel: 62,
        shimmerLevel: 58,
        crossoverHz: 130,
        harmonicsWarmth: 54,
        stereoSpread: 64,
        mix: 62,
      }),
    }),
  ]);

export const AUDIO_SUB_OCTAVE_SHIMMER_PRESET_MAP: ReadonlyMap<string, AudioSubOctaveShimmerPreset> =
  new Map<string, AudioSubOctaveShimmerPreset>(
    AUDIO_SUB_OCTAVE_SHIMMER_PRESETS.map((preset) => [preset.id, preset]),
  );

export function getAudioSubOctaveShimmerPresetById(
  id: string,
): AudioSubOctaveShimmerPreset | null {
  if (typeof id !== 'string') return null;
  return AUDIO_SUB_OCTAVE_SHIMMER_PRESET_MAP.get(id) ?? null;
}

function measureBufferStats(left: Float32Array, right: Float32Array): {
  peak: number;
  rms: number;
  sideRatio: number;
} {
  const len = Math.min(left.length, right.length);
  if (len === 0) return { peak: 0, rms: 0, sideRatio: 0 };

  let peak = 0;
  let sumSq = 0;
  let midSq = 0;
  let sideSq = 0;

  for (let i = 0; i < len; i++) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
    sumSq += 0.5 * (l * l + r * r);
    const m = 0.5 * (l + r);
    const s = 0.5 * (l - r);
    midSq += m * m;
    sideSq += s * s;
  }

  const rms = Math.sqrt(sumSq / len);
  const totalMs = midSq + sideSq;
  const sideRatio = totalMs > DB_EPSILON ? sideSq / totalMs : 0;
  return { peak, rms, sideRatio };
}

export function processAudioSubOctaveShimmerStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSubOctaveShimmerConfig> | null,
): Readonly<AudioSubOctaveShimmerStereoResult> {
  const cfg = sanitizeAudioSubOctaveShimmerConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const length = Math.min(left.length, right.length);

  const inStats = measureBufferStats(left, right);
  const inputPeakDbfs = roundTo(linearToDb(inStats.peak), 2);
  const inputRmsDbfs = roundTo(linearToDb(inStats.rms), 2);

  if (!cfg.enabled || cfg.mix === 0 || length === 0) {
    const outLeft = new Float32Array(length);
    const outRight = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      outLeft[i] = left[i];
      outRight[i] = right[i];
    }
    const telemetry: Readonly<AudioSubOctaveShimmerTelemetry> = Object.freeze({
      subEnergyPct: 0,
      shimmerEnergyPct: 0,
      harmonicWarmthPct: 0,
      stereoWidthDelta: 0,
      crossoverHz: cfg.crossoverHz,
      inputPeakDbfs,
      outputPeakDbfs: inputPeakDbfs,
      inputRmsDbfs,
      outputRmsDbfs: inputRmsDbfs,
      headroomMarginDb: roundTo(Math.max(0, -inputPeakDbfs), 2),
      activeMode: cfg.mode,
      ceilingSafe: inStats.peak <= SOFT_CEILING,
      bypassed: true,
    });
    return Object.freeze({
      left: outLeft,
      right: outRight,
      sampleRate: sr,
      config: cfg,
      bypassed: true,
      telemetry,
    });
  }

  const profile = getModeProfile(cfg.mode);
  const subGain = (cfg.subLevel / 100) * 0.85 * profile.subGainScale;
  const shimmerGain = (cfg.shimmerLevel / 100) * 0.65 * profile.shimmerGainScale;
  const warmthNorm = Math.min(1, (cfg.harmonicsWarmth / 100) * profile.warmthBoost);
  const spreadNorm = cfg.stereoSpread / 100;
  const mixFrac = cfg.mix / 100;
  const dryFrac = 1 - mixFrac;

  const bassAlpha = onePoleLowpassAlpha(cfg.crossoverHz, sr);
  const subSmoothCutoff = Math.max(28, cfg.crossoverHz * profile.subSmoothRatio);
  const subSmoothAlpha = onePoleLowpassAlpha(subSmoothCutoff, sr);
  const shimmerHpCutoff = Math.max(100, Math.min(1400, cfg.crossoverHz * profile.shimmerHpRatio));
  const shimmerHpAlpha = onePoleLowpassAlpha(shimmerHpCutoff, sr);
  const shimmerSmoothAlpha = onePoleLowpassAlpha(6800, sr);

  const envAttack = Math.exp(-1 / (0.005 * sr));
  const envRelease = Math.exp(-1 / (0.065 * sr));
  const dcR = 0.994;

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  // Filter & divider state
  let bassLp1 = 0;
  let bassLp2 = 0;
  let prevBass = 0;
  let subPolarity = 1;
  let bassEnv = 0;
  let subSmooth1 = 0;
  let subSmooth2 = 0;

  let hpLpL = 0;
  let hpLpR = 0;
  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;
  let shimSmoothL = 0;
  let shimSmoothR = 0;
  let prevShimL = 0;
  let prevShimR = 0;

  let subEnergySq = 0;
  let shimmerEnergySq = 0;
  let wetEnergySq = 0;

  for (let i = 0; i < length; i++) {
    const rawL = left[i];
    const rawR = right[i];
    const inL = Number.isFinite(rawL) ? rawL : 0;
    const inR = Number.isFinite(rawR) ? rawR : 0;

    // 1. Low-pass filtered bass band below crossoverHz
    const mono = 0.5 * (inL + inR);
    bassLp1 += bassAlpha * (mono - bassLp1);
    bassLp2 += bassAlpha * (bassLp1 - bassLp2);

    // 2. Envelope-tracked zero-crossing sub-octave divider
    const absBass = Math.abs(bassLp2);
    if (absBass > bassEnv) {
      bassEnv = envAttack * bassEnv + (1 - envAttack) * absBass;
    } else {
      bassEnv = envRelease * bassEnv + (1 - envRelease) * absBass;
    }

    if (prevBass <= 0 && bassLp2 > 0) {
      subPolarity = -subPolarity;
    }
    prevBass = bassLp2;

    const subRaw = subPolarity * bassEnv * 1.4142;
    subSmooth1 += subSmoothAlpha * (subRaw - subSmooth1);
    subSmooth2 += subSmoothAlpha * (subSmooth1 - subSmooth2);
    const subSat = applyWarmthSaturation(subSmooth2, warmthNorm);

    // 3. Full-wave-rectified high-passed octave-up harmonic shimmer
    hpLpL += shimmerHpAlpha * (inL - hpLpL);
    hpLpR += shimmerHpAlpha * (inR - hpLpR);
    const hpL = inL - hpLpL;
    const hpR = inR - hpLpR;

    const rectL = Math.abs(hpL);
    const rectR = Math.abs(hpR);

    // DC block rectified signal to isolate pure octave-up AC harmonics
    const dcL = rectL - dcPrevInL + dcR * dcPrevOutL;
    dcPrevInL = rectL;
    dcPrevOutL = dcL;

    const dcRVal = rectR - dcPrevInR + dcR * dcPrevOutR;
    dcPrevInR = rectR;
    dcPrevOutR = dcRVal;

    shimSmoothL += shimmerSmoothAlpha * (dcL - shimSmoothL);
    shimSmoothR += shimmerSmoothAlpha * (dcRVal - shimSmoothR);

    const warmShimL = applyWarmthSaturation(shimSmoothL, warmthNorm * 0.8);
    const warmShimR = applyWarmthSaturation(shimSmoothR, warmthNorm * 0.8);

    // 4. Stereo shimmer spread (complementary L/R phase/decorrelation width)
    const spreadGain = spreadNorm * 0.55;
    const spreadShimL = warmShimL + spreadGain * (warmShimL - prevShimR);
    const spreadShimR = warmShimR - spreadGain * (warmShimR - prevShimL);
    prevShimL = warmShimL;
    prevShimR = warmShimR;

    const subContrib = subGain * subSat;
    const shimContribL = shimmerGain * spreadShimL;
    const shimContribR = shimmerGain * spreadShimR;

    const wetL = inL + subContrib + shimContribL;
    const wetR = inR + subContrib + shimContribR;

    subEnergySq += subContrib * subContrib;
    shimmerEnergySq += 0.5 * (shimContribL * shimContribL + shimContribR * shimContribR);
    wetEnergySq += 0.5 * (wetL * wetL + wetR * wetR);

    const blendedL = dryFrac * inL + mixFrac * wetL;
    const blendedR = dryFrac * inR + mixFrac * wetR;

    outLeft[i] = softLimitSample(blendedL);
    outRight[i] = softLimitSample(blendedR);
  }

  const outStats = measureBufferStats(outLeft, outRight);
  const outputPeakDbfs = roundTo(linearToDb(outStats.peak), 2);
  const outputRmsDbfs = roundTo(linearToDb(outStats.rms), 2);
  const totalSynthDenom = Math.max(DB_EPSILON, wetEnergySq);
  const subEnergyPct = roundTo(
    Math.min(100, (Math.sqrt(subEnergySq / totalSynthDenom) * mixFrac) * 100),
    1,
  );
  const shimmerEnergyPct = roundTo(
    Math.min(100, (Math.sqrt(shimmerEnergySq / totalSynthDenom) * mixFrac) * 100),
    1,
  );
  const harmonicWarmthPct = roundTo(warmthNorm * mixFrac * 100, 1);
  const stereoWidthDelta = roundTo((outStats.sideRatio - inStats.sideRatio) * 100, 2);

  const telemetry: Readonly<AudioSubOctaveShimmerTelemetry> = Object.freeze({
    subEnergyPct,
    shimmerEnergyPct,
    harmonicWarmthPct,
    stereoWidthDelta,
    crossoverHz: cfg.crossoverHz,
    inputPeakDbfs,
    outputPeakDbfs,
    inputRmsDbfs,
    outputRmsDbfs,
    headroomMarginDb: roundTo(Math.max(0, -outputPeakDbfs), 2),
    activeMode: cfg.mode,
    ceilingSafe: outStats.peak <= SOFT_CEILING,
    bypassed: false,
  });

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: sr,
    config: cfg,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioSubOctaveShimmerTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSubOctaveShimmerConfig> | null,
): Readonly<AudioSubOctaveShimmerTelemetry> {
  return processAudioSubOctaveShimmerStereo(left, right, sampleRate, config).telemetry;
}

export function buildAudioSubOctaveShimmerFiltergraph(
  config?: Partial<AudioSubOctaveShimmerConfig> | null,
): string {
  const cfg = sanitizeAudioSubOctaveShimmerConfig(config);
  if (!cfg.enabled || cfg.mix === 0) {
    return 'anull';
  }

  const profile = getModeProfile(cfg.mode);
  const mixFrac = cfg.mix / 100;
  const dryWeight = roundTo(1 - mixFrac * 0.5, 3);
  const wetWeight = roundTo(mixFrac, 3);
  const subBoostDb = roundTo((cfg.subLevel / 100) * 12 * profile.subGainScale * mixFrac, 2);
  const subCenterHz = Math.max(30, Math.round(cfg.crossoverHz * 0.55));
  const exciterAmount = roundTo(
    Math.max(0.1, (cfg.shimmerLevel / 100) * 3.5 * profile.shimmerGainScale * mixFrac),
    2,
  );
  const exciterDrive = roundTo(1 + (cfg.harmonicsWarmth / 100) * 5.5 * profile.warmthBoost, 2);
  const exciterBlend = roundTo(((cfg.stereoSpread / 100) - 0.5) * 6, 2);
  const shimmerFreqHz = Math.max(2000, Math.min(8000, Math.round(cfg.crossoverHz * 24)));

  return (
    `asplit=2[dry][sub];` +
    `[sub]lowpass=f=${cfg.crossoverHz},bass=g=${subBoostDb}:f=${subCenterHz}:w=0.7[subout];` +
    `[dry][subout]amix=inputs=2:weights=${dryWeight} ${wetWeight}:normalize=0,` +
    `aexciter=level_in=1:level_out=1:amount=${exciterAmount}:drive=${exciterDrive}:blend=${exciterBlend}:freq=${shimmerFreqHz},` +
    `alimiter=limit=0.98:attack=5:release=50`
  );
}

export function summarizeAudioSubOctaveShimmerConfig(
  config?: Partial<AudioSubOctaveShimmerConfig> | null,
): string {
  const cfg = sanitizeAudioSubOctaveShimmerConfig(config);
  if (!cfg.enabled || cfg.mix === 0) {
    return 'Bypass (dry stereo bus)';
  }
  const modeLabel = getAudioSubOctaveShimmerModeLabel(cfg.mode);
  return (
    `${modeLabel} · Sub ${cfg.subLevel}% · Shimmer ${cfg.shimmerLevel}% · ` +
    `Xover ${cfg.crossoverHz} Hz · Warmth ${cfg.harmonicsWarmth}% · ` +
    `Spread ${cfg.stereoSpread}% · Mix ${cfg.mix}%`
  );
}

/**
 * Pro-NLE Phase 155 — Pure Zero-Dep Audio Broadcast Stereo Analog BBD
 * Bucket-Brigade Ensemble Dimension Chorus & Clock-Noise Compander Engine.
 *
 * Models a classic analog bucket-brigade device (MN3007/MN3207 / Roland
 * Dimension D SDD-320 / Boss CE-1) stereo ensemble chorus & compander:
 * - Selectable BBD bucket stage counts (512 / 1024 / 2048 / 4096) and clock
 *   rate (20..120 kHz) governing effective delay window and Nyquist anti-alias
 *   reconstruction low-pass cutoff
 * - Four switch-validated analog modulation topologies: Dimension Dual-BBD,
 *   Ensemble Tri-Chorus (120° staggered 3-phase), Vintage CE-1 Chorus, and
 *   Broadcast Mono-Safe low-crossover widener
 * - NE570-style compander pre/de-emphasis with deterministic low-level BBD
 *   clock-noise analog floor modeling (zero Math.random())
 * - Mono-compatibility low-cut crossover preserving sub-bass phase coherence
 * - Float32 soft-knee safety ceiling strictly <= 0.99, exact bit-identical
 *   non-mutating bypass, deterministic telemetry, and bounded FFmpeg parity
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioBbdDimensionChorusMode =
  | 'dimension-dual-bbd'
  | 'ensemble-tri-chorus'
  | 'vintage-ce1-vibrato'
  | 'broadcast-mono-safe';

export type AudioBbdStageCount = 512 | 1024 | 2048 | 4096;

export type AudioBbdCombFilterRisk = 'low' | 'moderate' | 'high';

export type AudioBbdDimensionChorusPresetId =
  | 'dimension-mode-1'
  | 'dimension-mode-2'
  | 'dimension-mode-3'
  | 'dimension-mode-4-ensemble'
  | 'vocal-wide-silk'
  | 'broadcast-mono-safe';

export interface AudioBbdDimensionChorusConfig {
  readonly enabled: boolean;
  readonly mode: AudioBbdDimensionChorusMode;
  /** BBD capacitor bucket stage count (512 | 1024 | 2048 | 4096). */
  readonly bbdStages: AudioBbdStageCount;
  /** Analog BBD sample-and-hold clock rate in kHz (20..120). */
  readonly clockRateKhz: number;
  /** Analog LFO sweep frequency in Hz (0.08..6.0). */
  readonly lfoRateHz: number;
  /** LFO modulation depth percentage (0..100). */
  readonly lfoDepthPct: number;
  /** Cross-feedback & stereo dimension spread percentage (0..100). */
  readonly stereoSpreadPct: number;
  /** NE570-style compander pre/de-emphasis & noise suppression percentage (0..100). */
  readonly companderEmphasisPct: number;
  /** Uncompanded BBD clock-noise analog floor in dBFS (-96..-48). */
  readonly clockNoiseFloorDb: number;
  /** Mono-compatibility low-cut crossover frequency in Hz (40..500). */
  readonly monoLowCutHz: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly mix: number;
}

export interface AudioBbdDimensionChorusPreset {
  readonly id: AudioBbdDimensionChorusPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioBbdDimensionChorusConfig>;
}

export interface AudioBbdDimensionChorusTelemetry {
  readonly active: boolean;
  /** Effective nominal BBD bucket delay window in milliseconds. */
  readonly delayWindowMs: number;
  /** Anti-aliasing reconstruction filter cutoff frequency in Hz. */
  readonly nyquistCutoffHz: number;
  /** Estimated stereo L/R phase correlation (-1..+1). */
  readonly phaseCorrelation: number;
  /** Mono-sum comb-filter cancellation risk badge. */
  readonly combFilterRisk: AudioBbdCombFilterRisk;
  /** Effective BBD clock-noise floor after compander suppression in dBFS. */
  readonly effectiveClockNoiseDb: number;
}

export interface AudioBbdDimensionChorusStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly outputPeakDbtp: number;
  readonly delayWindowMs: number;
  readonly nyquistCutoffHz: number;
  readonly phaseCorrelation: number;
  readonly combFilterRisk: AudioBbdCombFilterRisk;
  readonly effectiveClockNoiseDb: number;
}

export const AUDIO_BBD_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_BBD_DIMENSION_MODES: readonly AudioBbdDimensionChorusMode[] = Object.freeze([
  'dimension-dual-bbd',
  'ensemble-tri-chorus',
  'vintage-ce1-vibrato',
  'broadcast-mono-safe',
]);

export const AUDIO_BBD_STAGE_COUNTS: readonly AudioBbdStageCount[] = Object.freeze([
  512,
  1024,
  2048,
  4096,
]);

export const AUDIO_BBD_DIMENSION_LIMITS = Object.freeze({
  clockRateKhz: Object.freeze({ min: 20, max: 120, default: 56 }),
  lfoRateHz: Object.freeze({ min: 0.08, max: 6.0, default: 0.45 }),
  lfoDepthPct: Object.freeze({ min: 0, max: 100, default: 42 }),
  stereoSpreadPct: Object.freeze({ min: 0, max: 100, default: 75 }),
  companderEmphasisPct: Object.freeze({ min: 0, max: 100, default: 65 }),
  clockNoiseFloorDb: Object.freeze({ min: -96, max: -48, default: -78 }),
  monoLowCutHz: Object.freeze({ min: 40, max: 500, default: 140 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
  sampleRate: Object.freeze({ min: 8000, max: 192000, default: 48000 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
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

function linearToDbfs(peak: number): number {
  if (!Number.isFinite(peak) || peak <= 1e-9) return -96;
  return roundTo(20 * Math.log10(peak), 2);
}

function softCeilingSample(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const knee = 0.88;
  const absX = Math.abs(x);
  if (absX <= knee) return x;
  const sign = x < 0 ? -1 : 1;
  const excess = absX - knee;
  const headroom = AUDIO_BBD_MAX_SAMPLE_PEAK - knee;
  const compressed = knee + headroom * Math.tanh(excess / headroom);
  return sign * Math.min(AUDIO_BBD_MAX_SAMPLE_PEAK, compressed);
}

export function sanitizeAudioBbdDimensionChorusMode(
  mode: unknown,
): AudioBbdDimensionChorusMode {
  switch (mode) {
    case 'dimension-dual-bbd':
    case 'ensemble-tri-chorus':
    case 'vintage-ce1-vibrato':
    case 'broadcast-mono-safe':
      return mode;
    default:
      return 'dimension-dual-bbd';
  }
}

export function getAudioBbdDimensionChorusModeLabel(
  mode: AudioBbdDimensionChorusMode,
): string {
  switch (mode) {
    case 'dimension-dual-bbd':
      return 'Dimension Dual-BBD';
    case 'ensemble-tri-chorus':
      return 'Ensemble Tri-Chorus';
    case 'vintage-ce1-vibrato':
      return 'Vintage CE-1 Chorus';
    case 'broadcast-mono-safe':
      return 'Broadcast Mono-Safe';
  }
}

export function sanitizeAudioBbdStageCount(stages: unknown): AudioBbdStageCount {
  if (typeof stages !== 'number' || !Number.isFinite(stages)) return 1024;
  if (stages <= 768) return 512;
  if (stages <= 1536) return 1024;
  if (stages <= 3072) return 2048;
  return 4096;
}

export function sanitizeAudioBbdDimensionChorusConfig(
  input?: Partial<AudioBbdDimensionChorusConfig> | null,
): Readonly<AudioBbdDimensionChorusConfig> {
  const src = input ?? {};
  const mode = sanitizeAudioBbdDimensionChorusMode(src.mode);
  const bbdStages = sanitizeAudioBbdStageCount(src.bbdStages);
  const clockRateKhz = roundTo(
    clampFinite(
      src.clockRateKhz,
      AUDIO_BBD_DIMENSION_LIMITS.clockRateKhz.min,
      AUDIO_BBD_DIMENSION_LIMITS.clockRateKhz.max,
      AUDIO_BBD_DIMENSION_LIMITS.clockRateKhz.default,
    ),
    1,
  );
  const lfoRateHz = roundTo(
    clampFinite(
      src.lfoRateHz,
      AUDIO_BBD_DIMENSION_LIMITS.lfoRateHz.min,
      AUDIO_BBD_DIMENSION_LIMITS.lfoRateHz.max,
      AUDIO_BBD_DIMENSION_LIMITS.lfoRateHz.default,
    ),
    2,
  );
  const lfoDepthPct = roundTo(
    clampFinite(
      src.lfoDepthPct,
      AUDIO_BBD_DIMENSION_LIMITS.lfoDepthPct.min,
      AUDIO_BBD_DIMENSION_LIMITS.lfoDepthPct.max,
      AUDIO_BBD_DIMENSION_LIMITS.lfoDepthPct.default,
    ),
    1,
  );
  const stereoSpreadPct = roundTo(
    clampFinite(
      src.stereoSpreadPct,
      AUDIO_BBD_DIMENSION_LIMITS.stereoSpreadPct.min,
      AUDIO_BBD_DIMENSION_LIMITS.stereoSpreadPct.max,
      AUDIO_BBD_DIMENSION_LIMITS.stereoSpreadPct.default,
    ),
    1,
  );
  const companderEmphasisPct = roundTo(
    clampFinite(
      src.companderEmphasisPct,
      AUDIO_BBD_DIMENSION_LIMITS.companderEmphasisPct.min,
      AUDIO_BBD_DIMENSION_LIMITS.companderEmphasisPct.max,
      AUDIO_BBD_DIMENSION_LIMITS.companderEmphasisPct.default,
    ),
    1,
  );
  const clockNoiseFloorDb = roundTo(
    clampFinite(
      src.clockNoiseFloorDb,
      AUDIO_BBD_DIMENSION_LIMITS.clockNoiseFloorDb.min,
      AUDIO_BBD_DIMENSION_LIMITS.clockNoiseFloorDb.max,
      AUDIO_BBD_DIMENSION_LIMITS.clockNoiseFloorDb.default,
    ),
    1,
  );
  const monoLowCutHz = Math.round(
    clampFinite(
      src.monoLowCutHz,
      AUDIO_BBD_DIMENSION_LIMITS.monoLowCutHz.min,
      AUDIO_BBD_DIMENSION_LIMITS.monoLowCutHz.max,
      AUDIO_BBD_DIMENSION_LIMITS.monoLowCutHz.default,
    ),
  );
  const mix = roundTo(
    clampFinite(
      src.mix,
      AUDIO_BBD_DIMENSION_LIMITS.mix.min,
      AUDIO_BBD_DIMENSION_LIMITS.mix.max,
      AUDIO_BBD_DIMENSION_LIMITS.mix.default,
    ),
    1,
  );

  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode,
    bbdStages,
    clockRateKhz,
    lfoRateHz,
    lfoDepthPct,
    stereoSpreadPct,
    companderEmphasisPct,
    clockNoiseFloorDb,
    monoLowCutHz,
    mix,
  });
}

export function createBypassAudioBbdDimensionChorusConfig(): Readonly<AudioBbdDimensionChorusConfig> {
  return sanitizeAudioBbdDimensionChorusConfig({
    enabled: false,
    mode: 'dimension-dual-bbd',
    bbdStages: 1024,
    clockRateKhz: 56,
    lfoRateHz: 0.45,
    lfoDepthPct: 42,
    stereoSpreadPct: 75,
    companderEmphasisPct: 65,
    clockNoiseFloorDb: -78,
    monoLowCutHz: 140,
    mix: 0,
  });
}

export function isAudioBbdDimensionChorusBypassed(
  config: Readonly<AudioBbdDimensionChorusConfig>,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const AUDIO_BBD_DIMENSION_PRESETS: readonly AudioBbdDimensionChorusPreset[] = Object.freeze([
  Object.freeze({
    id: 'dimension-mode-1' as AudioBbdDimensionChorusPresetId,
    label: 'Dimension Mode 1',
    description:
      'Subtle SDD-320 Mode 1 dual-BBD stereo sheen with fast 72 kHz clock, clean compander tracking, and minimal mono comb risk.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'dimension-dual-bbd',
      bbdStages: 512,
      clockRateKhz: 72,
      lfoRateHz: 0.32,
      lfoDepthPct: 24,
      stereoSpreadPct: 58,
      companderEmphasisPct: 78,
      clockNoiseFloorDb: -86,
      monoLowCutHz: 160,
      mix: 34,
    }),
  }),
  Object.freeze({
    id: 'dimension-mode-2' as AudioBbdDimensionChorusPresetId,
    label: 'Dimension Mode 2',
    description:
      'Classic 1024-stage MN3007 stereo dimension adding effortless studio width to guitars, keys, and backing vocals.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'dimension-dual-bbd',
      bbdStages: 1024,
      clockRateKhz: 58,
      lfoRateHz: 0.48,
      lfoDepthPct: 42,
      stereoSpreadPct: 72,
      companderEmphasisPct: 70,
      clockNoiseFloorDb: -80,
      monoLowCutHz: 140,
      mix: 46,
    }),
  }),
  Object.freeze({
    id: 'dimension-mode-3' as AudioBbdDimensionChorusPresetId,
    label: 'Dimension Mode 3',
    description:
      'Rich vintage CE-1 / Mode 3 bucket-brigade chorus motion with warm 1024-stage anti-aliasing roll-off and creamy stereo spread.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'vintage-ce1-vibrato',
      bbdStages: 1024,
      clockRateKhz: 44,
      lfoRateHz: 0.65,
      lfoDepthPct: 60,
      stereoSpreadPct: 82,
      companderEmphasisPct: 60,
      clockNoiseFloorDb: -74,
      monoLowCutHz: 120,
      mix: 56,
    }),
  }),
  Object.freeze({
    id: 'dimension-mode-4-ensemble' as AudioBbdDimensionChorusPresetId,
    label: 'Dimension Mode 4 Ensemble',
    description:
      'Lush 2048-stage 3-phase 120° tri-chorus ensemble with wide cross-feedback shimmer for cinematic pads, strings, and synth beds.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'ensemble-tri-chorus',
      bbdStages: 2048,
      clockRateKhz: 38,
      lfoRateHz: 0.85,
      lfoDepthPct: 78,
      stereoSpreadPct: 92,
      companderEmphasisPct: 54,
      clockNoiseFloorDb: -70,
      monoLowCutHz: 110,
      mix: 68,
    }),
  }),
  Object.freeze({
    id: 'vocal-wide-silk' as AudioBbdDimensionChorusPresetId,
    label: 'Vocal Wide Silk',
    description:
      'Airy high-crossover vocal doubling sheen anchored above 240 Hz with tight NE570 compander clarity for lead vocals and hooks.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'dimension-dual-bbd',
      bbdStages: 1024,
      clockRateKhz: 68,
      lfoRateHz: 0.38,
      lfoDepthPct: 32,
      stereoSpreadPct: 66,
      companderEmphasisPct: 84,
      clockNoiseFloorDb: -88,
      monoLowCutHz: 240,
      mix: 36,
    }),
  }),
  Object.freeze({
    id: 'broadcast-mono-safe' as AudioBbdDimensionChorusPresetId,
    label: 'Broadcast Mono-Safe',
    description:
      'Broadcast-compliant stereo widening with 280 Hz mono anchor and conservative phase shift for rock-solid mono TV and mobile folddown.',
    config: sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'broadcast-mono-safe',
      bbdStages: 512,
      clockRateKhz: 84,
      lfoRateHz: 0.28,
      lfoDepthPct: 26,
      stereoSpreadPct: 54,
      companderEmphasisPct: 88,
      clockNoiseFloorDb: -90,
      monoLowCutHz: 280,
      mix: 32,
    }),
  }),
]);

const BBD_PRESET_MAP: ReadonlyMap<string, AudioBbdDimensionChorusPreset> = new Map(
  AUDIO_BBD_DIMENSION_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioBbdDimensionChorusPresetById(
  id: string | null | undefined,
): AudioBbdDimensionChorusPreset | null {
  if (typeof id !== 'string') return null;
  return BBD_PRESET_MAP.get(id) ?? null;
}

function classifyCombFilterRisk(
  phaseCorrelation: number,
  mix: number,
): AudioBbdCombFilterRisk {
  if (mix <= 0) return 'low';
  if (phaseCorrelation >= 0.72) return 'low';
  if (phaseCorrelation >= 0.42) return 'moderate';
  return 'high';
}

export function analyzeAudioBbdDimensionChorusTelemetry(
  inputConfig: Readonly<AudioBbdDimensionChorusConfig>,
): Readonly<AudioBbdDimensionChorusTelemetry> {
  const cfg = sanitizeAudioBbdDimensionChorusConfig(inputConfig);
  const active = !isAudioBbdDimensionChorusBypassed(cfg);

  // Classic BBD bucket delay: T_ms = stages / (2 * f_clock_kHz)
  const delayWindowMs = roundTo(cfg.bbdStages / (2 * cfg.clockRateKhz), 2);
  // Anti-aliasing low-pass reconstruction cutoff sits ~0.42 * f_clock (clamped to audible Nyquist)
  const nyquistCutoffHz = Math.round(
    Math.min(20000, Math.max(3200, cfg.clockRateKhz * 420)),
  );
  // NE570-style 2:1 compander suppresses perceived BBD clock noise by up to ~18 dB
  const companderSuppressionDb = (cfg.companderEmphasisPct / 100) * 18;
  const effectiveClockNoiseDb = roundTo(
    Math.max(-114, cfg.clockNoiseFloorDb - companderSuppressionDb),
    1,
  );

  if (!active) {
    return Object.freeze({
      active: false,
      delayWindowMs,
      nyquistCutoffHz,
      phaseCorrelation: 1,
      combFilterRisk: 'low' as AudioBbdCombFilterRisk,
      effectiveClockNoiseDb,
    });
  }

  const mixRatio = cfg.mix / 100;
  const depthRatio = cfg.lfoDepthPct / 100;
  const spreadRatio = cfg.stereoSpreadPct / 100;
  const lowCutProtection = (cfg.monoLowCutHz - 40) / 460; // 0..1

  let modeDecorrelation = 0.32;
  switch (cfg.mode) {
    case 'dimension-dual-bbd':
      modeDecorrelation = 0.34;
      break;
    case 'ensemble-tri-chorus':
      modeDecorrelation = 0.48;
      break;
    case 'vintage-ce1-vibrato':
      modeDecorrelation = 0.42;
      break;
    case 'broadcast-mono-safe':
      modeDecorrelation = 0.18;
      break;
  }

  const decorrelation =
    mixRatio *
    (0.15 + 0.55 * spreadRatio + 0.3 * depthRatio) *
    modeDecorrelation *
    (1 - 0.35 * lowCutProtection);

  const phaseCorrelation = roundTo(
    Math.max(-0.5, Math.min(1, 1 - decorrelation * 1.45)),
    2,
  );
  const combFilterRisk = classifyCombFilterRisk(phaseCorrelation, cfg.mix);

  return Object.freeze({
    active: true,
    delayWindowMs,
    nyquistCutoffHz,
    phaseCorrelation,
    combFilterRisk,
    effectiveClockNoiseDb,
  });
}

function triangleWave(phaseRad: number): number {
  const norm = ((phaseRad / (2 * Math.PI)) % 1 + 1) % 1;
  return norm < 0.5 ? 4 * norm - 1 : 3 - 4 * norm;
}

function readLinearDelay(
  buf: Float32Array,
  writeIdx: number,
  delaySamples: number,
  bufLen: number,
): number {
  const clampedDelay = Math.max(1, Math.min(bufLen - 2, delaySamples));
  let readPos = writeIdx - clampedDelay;
  if (readPos < 0) readPos += bufLen;
  const idx0 = Math.floor(readPos) % bufLen;
  const idx1 = (idx0 + 1) % bufLen;
  const frac = readPos - Math.floor(readPos);
  return buf[idx0] * (1 - frac) + buf[idx1] * frac;
}

/**
 * Pure deterministic planar Float32 stereo BBD Bucket-Brigade Ensemble Dimension
 * Chorus & Clock-Noise Compander processor.
 * - Exact bit-identical non-mutating bypass when !enabled || mix <= 0
 * - Strict Float32 soft-knee ceiling <= 0.99
 * - Zero Math.random() calls (deterministic PRNG/oscillator clock-noise texture)
 */
export function processAudioBbdDimensionChorusStereo(
  left: Float32Array,
  right: Float32Array,
  inputConfig: Readonly<AudioBbdDimensionChorusConfig>,
  sampleRateInput = 48000,
): Readonly<AudioBbdDimensionChorusStereoResult> {
  const length = Math.min(left.length, right.length);
  const cfg = sanitizeAudioBbdDimensionChorusConfig(inputConfig);
  const sr = Math.round(
    clampFinite(
      sampleRateInput,
      AUDIO_BBD_DIMENSION_LIMITS.sampleRate.min,
      AUDIO_BBD_DIMENSION_LIMITS.sampleRate.max,
      AUDIO_BBD_DIMENSION_LIMITS.sampleRate.default,
    ),
  );
  const staticTelemetry = analyzeAudioBbdDimensionChorusTelemetry(cfg);

  if (isAudioBbdDimensionChorusBypassed(cfg) || length === 0) {
    const outL = new Float32Array(length);
    const outR = new Float32Array(length);
    let peakAbs = 0;
    for (let i = 0; i < length; i++) {
      const l = left[i];
      const r = right[i];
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
      peakAbs: roundTo(peakAbs, 5),
      outputPeakDbtp: linearToDbfs(peakAbs),
      delayWindowMs: staticTelemetry.delayWindowMs,
      nyquistCutoffHz: staticTelemetry.nyquistCutoffHz,
      phaseCorrelation: 1,
      combFilterRisk: 'low' as AudioBbdCombFilterRisk,
      effectiveClockNoiseDb: staticTelemetry.effectiveClockNoiseDb,
    });
  }

  const outL = new Float32Array(length);
  const outR = new Float32Array(length);

  // Allocate circular delay buffers covering max nominal delay + modulation swing
  const baseDelayMs = Math.min(60, Math.max(1.2, staticTelemetry.delayWindowMs));
  const maxDelaySamples = Math.max(64, Math.ceil(((baseDelayMs * 2.2) / 1000) * sr) + 16);
  const delayBufL = new Float32Array(maxDelaySamples);
  const delayBufR = new Float32Array(maxDelaySamples);
  let writeIdx = 0;

  // Crossover 1st-order low-pass for mono-safe sub-bass anchor
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * cfg.monoLowCutHz) / sr);
  // BBD anti-aliasing reconstruction low-pass filter
  const aaAlpha = 1 - Math.exp((-2 * Math.PI * Math.min(sr * 0.45, staticTelemetry.nyquistCutoffHz)) / sr);
  // Compander pre/de-emphasis high-shelf coefficient (~2.5 kHz)
  const emphAlpha = 1 - Math.exp((-2 * Math.PI * 2500) / sr);
  const emphAmt = (cfg.companderEmphasisPct / 100) * 0.35;

  let lpStateL = 0;
  let lpStateR = 0;
  let aaStateL = 0;
  let aaStateR = 0;
  let preStateL = 0;
  let preStateR = 0;
  let deStateL = 0;
  let deStateR = 0;
  let fbL = 0;
  let fbR = 0;

  const baseDelaySamples = (baseDelayMs / 1000) * sr;
  const modDepthSamples =
    baseDelaySamples * 0.38 * (cfg.lfoDepthPct / 100) *
    (cfg.mode === 'broadcast-mono-safe' ? 0.55 : 1.0);
  const spread = cfg.stereoSpreadPct / 100;
  const crossFeedback =
    cfg.mode === 'ensemble-tri-chorus'
      ? 0.24 * spread
      : cfg.mode === 'broadcast-mono-safe'
        ? 0.08 * spread
        : 0.16 * spread;

  const wetGain = cfg.mix / 100;
  const dryGain = 1 - wetGain * 0.35;
  const noiseAmp = dbToLinear(staticTelemetry.effectiveClockNoiseDb);

  // Deterministic 32-bit xorshift PRNG for analog BBD clock-noise texture (zero Math.random())
  let prngState = 0x5bd1e995 ^ (cfg.bbdStages * 2654435761);
  const lfoPhaseInc = (2 * Math.PI * cfg.lfoRateHz) / sr;
  let lfoPhase = 0;

  let sumLL = 0;
  let sumRR = 0;
  let sumLR = 0;
  let peakAbs = 0;

  for (let i = 0; i < length; i++) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    // Split low-end (mono-anchored) vs high-end (modulated through BBD)
    lpStateL += lpAlpha * (inL - lpStateL);
    lpStateR += lpAlpha * (inR - lpStateR);
    const highL = inL - lpStateL;
    const highR = inR - lpStateR;

    // NE570-style pre-emphasis + gentle soft-knee compression into BBD
    preStateL += emphAlpha * (highL - preStateL);
    preStateR += emphAlpha * (highR - preStateR);
    const preL = highL + emphAmt * (highL - preStateL);
    const preR = highR + emphAmt * (highR - preStateR);

    const driveL = Math.tanh((preL + fbR * crossFeedback) * 1.15) / 1.15;
    const driveR = Math.tanh((preR - fbL * crossFeedback) * 1.15) / 1.15;

    delayBufL[writeIdx] = driveL;
    delayBufR[writeIdx] = driveR;

    // Compute LFO modulation offsets based on topology
    let wetRawL = 0;
    let wetRawR = 0;

    if (cfg.mode === 'ensemble-tri-chorus') {
      const m1 = Math.sin(lfoPhase);
      const m2 = Math.sin(lfoPhase + (2 * Math.PI) / 3);
      const m3 = Math.sin(lfoPhase + (4 * Math.PI) / 3);
      const tapL1 = readLinearDelay(delayBufL, writeIdx, baseDelaySamples + m1 * modDepthSamples, maxDelaySamples);
      const tapL2 = readLinearDelay(delayBufL, writeIdx, baseDelaySamples * 0.78 + m2 * modDepthSamples * 0.8, maxDelaySamples);
      const tapR1 = readLinearDelay(delayBufR, writeIdx, baseDelaySamples + m2 * modDepthSamples, maxDelaySamples);
      const tapR2 = readLinearDelay(delayBufR, writeIdx, baseDelaySamples * 0.78 + m3 * modDepthSamples * 0.8, maxDelaySamples);
      wetRawL = 0.58 * tapL1 + 0.42 * tapL2;
      wetRawR = 0.58 * tapR1 + 0.42 * tapR2;
    } else if (cfg.mode === 'vintage-ce1-vibrato') {
      const triL = triangleWave(lfoPhase);
      const triR = triangleWave(lfoPhase + Math.PI * (0.5 + 0.5 * spread));
      wetRawL = readLinearDelay(delayBufL, writeIdx, baseDelaySamples + triL * modDepthSamples, maxDelaySamples);
      wetRawR = readLinearDelay(delayBufR, writeIdx, baseDelaySamples + triR * modDepthSamples, maxDelaySamples);
    } else if (cfg.mode === 'broadcast-mono-safe') {
      const sL = Math.sin(lfoPhase);
      const sR = Math.sin(lfoPhase + Math.PI * 0.35 * spread);
      const tapL = readLinearDelay(delayBufL, writeIdx, baseDelaySamples * 0.65 + sL * modDepthSamples, maxDelaySamples);
      const tapR = readLinearDelay(delayBufR, writeIdx, baseDelaySamples * 0.65 + sR * modDepthSamples, maxDelaySamples);
      // Mid-anchored subtle side decorrelation for mono folddown safety
      const midTap = 0.5 * (tapL + tapR);
      const sideTap = 0.5 * (tapL - tapR) * (0.45 + 0.55 * spread);
      wetRawL = midTap + sideTap;
      wetRawR = midTap - sideTap;
    } else {
      // dimension-dual-bbd: dual opposite-phase BBD lines with SDD-320 cross-blend
      const modL = Math.sin(lfoPhase);
      const modR = -modL;
      const tapL = readLinearDelay(delayBufL, writeIdx, baseDelaySamples + modL * modDepthSamples, maxDelaySamples);
      const tapR = readLinearDelay(delayBufR, writeIdx, baseDelaySamples + modR * modDepthSamples, maxDelaySamples);
      wetRawL = tapL * (0.72 + 0.28 * spread) - tapR * (0.28 * spread);
      wetRawR = tapR * (0.72 + 0.28 * spread) - tapL * (0.28 * spread);
    }

    // Deterministic BBD clock-noise analog texture
    prngState ^= prngState << 13;
    prngState ^= prngState >>> 17;
    prngState ^= prngState << 5;
    const noiseSample = ((prngState >>> 0) / 0xffffffff - 0.5) * 2 * noiseAmp;

    // Anti-aliasing reconstruction filter + compander de-emphasis
    aaStateL += aaAlpha * (wetRawL + noiseSample - aaStateL);
    aaStateR += aaAlpha * (wetRawR - noiseSample - aaStateR);
    deStateL += emphAlpha * (aaStateL - deStateL);
    deStateR += emphAlpha * (aaStateR - deStateR);
    const deL = aaStateL - emphAmt * 0.75 * (aaStateL - deStateL);
    const deR = aaStateR - emphAmt * 0.75 * (aaStateR - deStateR);

    fbL = deL;
    fbR = deR;

    const mixedL = softCeilingSample(lpStateL + highL * dryGain + deL * wetGain);
    const mixedR = softCeilingSample(lpStateR + highR * dryGain + deR * wetGain);

    outL[i] = mixedL;
    outR[i] = mixedR;

    sumLL += mixedL * mixedL;
    sumRR += mixedR * mixedR;
    sumLR += mixedL * mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;

    writeIdx = (writeIdx + 1) % maxDelaySamples;
    lfoPhase += lfoPhaseInc;
    if (lfoPhase >= 2 * Math.PI) lfoPhase -= 2 * Math.PI;
  }

  const denom = Math.sqrt(sumLL * sumRR);
  const measuredCorr =
    denom > 1e-12
      ? roundTo(Math.max(-1, Math.min(1, sumLR / denom)), 2)
      : staticTelemetry.phaseCorrelation;
  const combFilterRisk = classifyCombFilterRisk(measuredCorr, cfg.mix);

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 5),
    outputPeakDbtp: linearToDbfs(peakAbs),
    delayWindowMs: staticTelemetry.delayWindowMs,
    nyquistCutoffHz: staticTelemetry.nyquistCutoffHz,
    phaseCorrelation: measuredCorr,
    combFilterRisk,
    effectiveClockNoiseDb: staticTelemetry.effectiveClockNoiseDb,
  });
}

/**
 * Builds a bounded, FFmpeg-safe audio filtergraph expression approximating the
 * BBD Dimension Chorus & Clock-Noise Compander configuration.
 * Returns `'anull'` on bypass.
 */
export function buildAudioBbdDimensionChorusFiltergraph(
  inputConfig: Readonly<AudioBbdDimensionChorusConfig>,
): string {
  const cfg = sanitizeAudioBbdDimensionChorusConfig(inputConfig);
  if (isAudioBbdDimensionChorusBypassed(cfg)) {
    return 'anull';
  }

  const telemetry = analyzeAudioBbdDimensionChorusTelemetry(cfg);
  const inGain = 0.82;
  const outGain = roundTo(0.7 + (cfg.mix / 100) * 0.25, 2);
  const baseDelay = roundTo(Math.max(5, Math.min(45, telemetry.delayWindowMs)), 1);
  const delay2 = roundTo(Math.min(55, baseDelay * 1.38), 1);
  const decay1 = roundTo(0.32 + (cfg.mix / 100) * 0.28, 2);
  const decay2 = roundTo(0.24 + (cfg.stereoSpreadPct / 100) * 0.24, 2);
  const speed1 = roundTo(Math.max(0.1, Math.min(5.0, cfg.lfoRateHz)), 2);
  const speed2 = roundTo(Math.max(0.1, Math.min(5.0, cfg.lfoRateHz * 1.27)), 2);
  const depth1 = roundTo(0.35 + (cfg.lfoDepthPct / 100) * 2.1, 2);
  const depth2 = roundTo(0.25 + (cfg.lfoDepthPct / 100) * 1.6, 2);

  const chorusStage =
    cfg.mode === 'ensemble-tri-chorus'
      ? `chorus=${inGain}:${outGain}:${baseDelay}|${delay2}:${decay1}|${decay2}:${speed1}|${speed2}:${depth1}|${depth2}`
      : `chorus=${inGain}:${outGain}:${baseDelay}:${decay1}:${speed1}:${depth1}`;

  const slev = roundTo(
    cfg.mode === 'broadcast-mono-safe'
      ? 1 + (cfg.stereoSpreadPct / 100) * 0.22
      : 1 + (cfg.stereoSpreadPct / 100) * 0.45,
    2,
  );
  const mpan = 0;

  return [
    chorusStage,
    `lowpass=f=${telemetry.nyquistCutoffHz}:poles=2`,
    `stereotools=slev=${slev}:mpan=${mpan}`,
    'alimiter=limit=0.99:attack=2:release=40',
  ].join(',');
}

export function summarizeAudioBbdDimensionChorusConfig(
  inputConfig: Readonly<AudioBbdDimensionChorusConfig>,
): string {
  const cfg = sanitizeAudioBbdDimensionChorusConfig(inputConfig);
  if (isAudioBbdDimensionChorusBypassed(cfg)) {
    return 'BBD Dimension Chorus: Bypass';
  }
  const telemetry = analyzeAudioBbdDimensionChorusTelemetry(cfg);
  const modeLabel = getAudioBbdDimensionChorusModeLabel(cfg.mode);
  return `BBD Dimension Chorus: ${modeLabel} · ${cfg.bbdStages}-stage @ ${cfg.clockRateKhz} kHz (${telemetry.delayWindowMs} ms / LPF ${(telemetry.nyquistCutoffHz / 1000).toFixed(1)} kHz) · LFO ${cfg.lfoRateHz} Hz (${Math.round(cfg.lfoDepthPct)}%) · Spread ${Math.round(cfg.stereoSpreadPct)}% · Corr ${telemetry.phaseCorrelation.toFixed(2)} (${telemetry.combFilterRisk} comb) · Mix ${Math.round(cfg.mix)}%`;
}

export function getAudioBbdDimensionChorusLiveStatus(
  inputConfig: Readonly<AudioBbdDimensionChorusConfig>,
): string {
  return summarizeAudioBbdDimensionChorusConfig(inputConfig);
}

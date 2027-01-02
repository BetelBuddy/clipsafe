/**
 * Pro-NLE Phase 81 — Audio Dynamic Chorus, Ensemble Doubler & Haas Micro-Delay Engine
 *
 * Pure, deterministic, deeply frozen, zero-dependency, CodeQL-clean TypeScript DSP module:
 * - Zero dynamic plain-object `obj[key]` indexing
 * - Zero regular expressions
 * - Strict `Number.isFinite` numeric clamping on all parameters
 * - Prototype-safe `ReadonlyMap` preset lookup (`AUDIO_CHORUS_DOUBLER_PRESET_MAP`)
 * - 4 `switch`-validated operating modes:
 *   `'vocal-doubler'`, `'analog-bbd-chorus'`, `'wide-ensemble'`, `'haas-micro-delay'`
 * - Multi-tap LFO-modulated linear-interpolated fractional delay line + stereo voice decorrelation
 * - Mono-safe one-pole low-pass & high-pass feedback damping
 * - Non-mutating Float32Array stereo processing with soft safety ceiling <= 0.99 & bit-identical bypass
 * - Pure modulation/width/mono-safety telemetry analyzer (`analyzeAudioChorusDoublerTelemetry`)
 * - Deterministic validated FFmpeg filtergraph builder (`chorus` / `aecho` + `alimiter`)
 * - Concise human-readable summary helper (`summarizeAudioChorusDoublerConfig`)
 */

export type AudioChorusDoublerMode =
  | 'vocal-doubler'
  | 'analog-bbd-chorus'
  | 'wide-ensemble'
  | 'haas-micro-delay';

export type AudioChorusDoublerPresetId =
  | 'subtle-vocal-doubler'
  | 'lush-80s-bbd-chorus'
  | 'cinematic-string-ensemble'
  | 'tight-haas-widen';

export interface AudioChorusDoublerConfig {
  readonly enabled: boolean;
  readonly mode: AudioChorusDoublerMode;
  /** Number of modulated delay voices per stereo side (1..4). */
  readonly voices: number;
  /** LFO modulation rate in Hz (0.05..6.0). */
  readonly rateHz: number;
  /** LFO modulation depth in milliseconds (0..12). */
  readonly depthMs: number;
  /** Base center delay in milliseconds (1..40). */
  readonly baseDelayMs: number;
  /** Feedback amount (-0.65..0.65) routed through mono-safe LP/HP damping. */
  readonly feedback: number;
  /** Stereo voice decorrelation & Haas spread in percent (0..100). */
  readonly stereoSpreadPct: number;
  /** One-pole low-pass damping cutoff on wet/feedback path in Hz (1200..16000). */
  readonly lowPassHz: number;
  /** One-pole high-pass mono-safe sub-bass protection cutoff on wet path in Hz (20..600). */
  readonly highPassHz: number;
  /** Parallel dry/wet mix (0..1; 0 yields bit-identical bypass). */
  readonly wetMix: number;
}

export interface AudioChorusDoublerPreset {
  readonly id: AudioChorusDoublerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: AudioChorusDoublerConfig;
}

export interface StereoChorusAudioBufferPair {
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export interface AudioChorusDoublerTelemetry {
  /** Effective perceived stereo spread in percent (0..100). */
  readonly stereoSpreadPct: number;
  /** Dimensionless modulation intensity index (rateHz * depthMs, >= 0). */
  readonly modulationIndex: number;
  /** Peak-to-peak delay sweep span in milliseconds (baseDelayMs +/- depthMs). */
  readonly effectiveDelaySpanMs: number;
  /** Measured stereo phase correlation in [-1, 1] (0 for silence). */
  readonly phaseCorrelation: number;
  /** True when mono-safe damping and correlation prevent destructive mono cancellation. */
  readonly monoSafe: boolean;
}

// 0.9899999 rounds in IEEE-754 Float32 to <= 0.99
const SOFT_CEILING = 0.9899999;
const SOFT_KNEE_START = 0.85;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const DEFAULT_SAMPLE_RATE = 48000;
const TWO_PI = Math.PI * 2;
const EPSILON = 1e-12;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalizeSampleRate(sampleRate: number): number {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    return DEFAULT_SAMPLE_RATE;
  }
  if (sampleRate < MIN_SAMPLE_RATE) return MIN_SAMPLE_RATE;
  if (sampleRate > MAX_SAMPLE_RATE) return MAX_SAMPLE_RATE;
  return sampleRate;
}

export function normalizeAudioChorusDoublerMode(mode: unknown): AudioChorusDoublerMode {
  switch (mode) {
    case 'vocal-doubler':
    case 'analog-bbd-chorus':
    case 'wide-ensemble':
    case 'haas-micro-delay':
      return mode;
    default:
      return 'vocal-doubler';
  }
}

export function getAudioChorusDoublerModeLabel(mode: AudioChorusDoublerMode): string {
  switch (mode) {
    case 'vocal-doubler':
      return 'Vocal Doubler';
    case 'analog-bbd-chorus':
      return 'Analog BBD Chorus';
    case 'wide-ensemble':
      return 'Wide Ensemble';
    case 'haas-micro-delay':
      return 'Haas Micro-Delay';
  }
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = SOFT_CEILING - SOFT_KNEE_START;
  const excess = (abs - SOFT_KNEE_START) / headroom;
  const shaped = SOFT_KNEE_START + headroom * Math.tanh(excess);
  return sign * Math.min(SOFT_CEILING, shaped);
}

function freezeConfig(config: AudioChorusDoublerConfig): AudioChorusDoublerConfig {
  return Object.freeze({
    enabled: Boolean(config.enabled),
    mode: normalizeAudioChorusDoublerMode(config.mode),
    voices: Math.round(clampFinite(config.voices, 2, 1, 4)),
    rateHz: clampFinite(config.rateHz, 0.45, 0.05, 6.0),
    depthMs: clampFinite(config.depthMs, 1.8, 0, 12),
    baseDelayMs: clampFinite(config.baseDelayMs, 14, 1, 40),
    feedback: clampFinite(config.feedback, 0.08, -0.65, 0.65),
    stereoSpreadPct: clampFinite(config.stereoSpreadPct, 70, 0, 100),
    lowPassHz: clampFinite(config.lowPassHz, 8500, 1200, 16000),
    highPassHz: clampFinite(config.highPassHz, 180, 20, 600),
    wetMix: clampFinite(config.wetMix, 0, 0, 1),
  });
}

function freezePreset(preset: AudioChorusDoublerPreset): AudioChorusDoublerPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const AUDIO_CHORUS_DOUBLER_PRESETS: readonly AudioChorusDoublerPreset[] = Object.freeze([
  freezePreset({
    id: 'subtle-vocal-doubler',
    label: 'Subtle Vocal Doubler',
    description:
      'Thickens lead vocals and narration with dual micro-modulated voices (0.45 Hz, 1.8 ms depth, 14 ms base) and clean 180 Hz mono-safe high-pass damping.',
    config: {
      enabled: true,
      mode: 'vocal-doubler',
      voices: 2,
      rateHz: 0.45,
      depthMs: 1.8,
      baseDelayMs: 14,
      feedback: 0.08,
      stereoSpreadPct: 70,
      lowPassHz: 8500,
      highPassHz: 180,
      wetMix: 0.32,
    },
  }),
  freezePreset({
    id: 'lush-80s-bbd-chorus',
    label: 'Lush 80s BBD Chorus',
    description:
      'Classic warm analog bucket-brigade stereo chorus (0.75 Hz, 4.2 ms depth, 19 ms delay, 4.8 kHz BBD low-pass warmth) for synths, guitars, and keys.',
    config: {
      enabled: true,
      mode: 'analog-bbd-chorus',
      voices: 2,
      rateHz: 0.75,
      depthMs: 4.2,
      baseDelayMs: 19,
      feedback: 0.28,
      stereoSpreadPct: 88,
      lowPassHz: 4800,
      highPassHz: 140,
      wetMix: 0.48,
    },
  }),
  freezePreset({
    id: 'cinematic-string-ensemble',
    label: 'Cinematic String Ensemble',
    description:
      '4-voice polyphonic LFO-modulated fractional delay ensemble (0.35 Hz, 5.5 ms depth, 24 ms base, 95% spread) for lush orchestral and pad dimension.',
    config: {
      enabled: true,
      mode: 'wide-ensemble',
      voices: 4,
      rateHz: 0.35,
      depthMs: 5.5,
      baseDelayMs: 24,
      feedback: 0.22,
      stereoSpreadPct: 95,
      lowPassHz: 6800,
      highPassHz: 160,
      wetMix: 0.55,
    },
  }),
  freezePreset({
    id: 'tight-haas-widen',
    label: 'Tight Haas Widen',
    description:
      'Psychoacoustic Haas precedence micro-delay (11 ms offset, minimal 0.15 ms drift, 220 Hz mono-safe HPF) for crisp stereo width without audible echo.',
    config: {
      enabled: true,
      mode: 'haas-micro-delay',
      voices: 1,
      rateHz: 0.15,
      depthMs: 0.25,
      baseDelayMs: 11,
      feedback: 0,
      stereoSpreadPct: 92,
      lowPassHz: 11000,
      highPassHz: 220,
      wetMix: 0.42,
    },
  }),
]);

export const AUDIO_CHORUS_DOUBLER_PRESET_MAP: ReadonlyMap<
  AudioChorusDoublerPresetId,
  AudioChorusDoublerPreset
> = new Map(AUDIO_CHORUS_DOUBLER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID. Falls back to `'subtle-vocal-doubler'` for unknown or
 * prototype-key inputs (`__proto__`, `constructor`, `toString`, etc.).
 */
export function getAudioChorusDoublerPresetById(id: unknown): AudioChorusDoublerPreset {
  if (typeof id === 'string') {
    const found = AUDIO_CHORUS_DOUBLER_PRESET_MAP.get(id as AudioChorusDoublerPresetId);
    if (found) {
      return found;
    }
  }
  return AUDIO_CHORUS_DOUBLER_PRESETS[0];
}

export function createBypassAudioChorusDoublerConfig(): AudioChorusDoublerConfig {
  return freezeConfig({
    enabled: false,
    mode: 'vocal-doubler',
    voices: 2,
    rateHz: 0.45,
    depthMs: 1.8,
    baseDelayMs: 14,
    feedback: 0.08,
    stereoSpreadPct: 70,
    lowPassHz: 8500,
    highPassHz: 180,
    wetMix: 0,
  });
}

export function normalizeAudioChorusDoublerConfig(
  partial?: Partial<AudioChorusDoublerConfig> | null,
): AudioChorusDoublerConfig {
  const base = createBypassAudioChorusDoublerConfig();
  if (!partial || typeof partial !== 'object') {
    return base;
  }
  return freezeConfig({
    enabled: partial.enabled !== undefined ? Boolean(partial.enabled) : base.enabled,
    mode: partial.mode !== undefined ? normalizeAudioChorusDoublerMode(partial.mode) : base.mode,
    voices: partial.voices !== undefined ? partial.voices : base.voices,
    rateHz: partial.rateHz !== undefined ? partial.rateHz : base.rateHz,
    depthMs: partial.depthMs !== undefined ? partial.depthMs : base.depthMs,
    baseDelayMs: partial.baseDelayMs !== undefined ? partial.baseDelayMs : base.baseDelayMs,
    feedback: partial.feedback !== undefined ? partial.feedback : base.feedback,
    stereoSpreadPct:
      partial.stereoSpreadPct !== undefined ? partial.stereoSpreadPct : base.stereoSpreadPct,
    lowPassHz: partial.lowPassHz !== undefined ? partial.lowPassHz : base.lowPassHz,
    highPassHz: partial.highPassHz !== undefined ? partial.highPassHz : base.highPassHz,
    wetMix: partial.wetMix !== undefined ? partial.wetMix : base.wetMix,
  });
}

export function isAudioChorusDoublerBypassed(config: AudioChorusDoublerConfig): boolean {
  return !config.enabled || config.wetMix <= 0;
}

function readFractionalDelay(
  ring: Float32Array,
  writeIndex: number,
  delaySamples: number,
  ringSize: number,
): number {
  const clampedDelay = clampFinite(delaySamples, 1, 1, ringSize - 2);
  let readPos = writeIndex - clampedDelay;
  while (readPos < 0) {
    readPos += ringSize;
  }
  const idx0 = Math.floor(readPos) % ringSize;
  const idx1 = (idx0 + 1) % ringSize;
  const frac = readPos - Math.floor(readPos);
  return ring[idx0] * (1 - frac) + ring[idx1] * frac;
}

function getEffectiveVoiceCount(config: AudioChorusDoublerConfig): number {
  switch (config.mode) {
    case 'haas-micro-delay':
      return 1;
    case 'vocal-doubler':
      return Math.min(2, Math.max(1, config.voices));
    case 'analog-bbd-chorus':
      return Math.min(3, Math.max(2, config.voices));
    case 'wide-ensemble':
      return Math.min(4, Math.max(3, config.voices));
  }
}

/**
 * Processes a stereo Float32Array buffer pair through the multi-tap LFO-modulated fractional
 * delay line, stereo voice decorrelation, mono-safe LP/HP feedback damping, and Float32-safe
 * soft safety ceiling (<= 0.99).
 *
 * Non-mutating: returns brand-new Float32Arrays.
 * When disabled or `wetMix === 0`, returns bit-identical copies of `leftInput` and `rightInput`.
 */
export function processStereoAudioChorusDoubler(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config?: Partial<AudioChorusDoublerConfig> | null,
): StereoChorusAudioBufferPair {
  const norm = normalizeAudioChorusDoublerConfig(config);
  const length = Math.min(leftInput.length, rightInput.length);

  if (length === 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
    });
  }

  // Exact bit-identical bypass when disabled or wetMix === 0
  if (isAudioChorusDoublerBypassed(norm)) {
    const leftCopy = new Float32Array(length);
    const rightCopy = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      leftCopy[i] = leftInput[i];
      rightCopy[i] = rightInput[i];
    }
    return Object.freeze({ left: leftCopy, right: rightCopy });
  }

  const sr = normalizeSampleRate(sampleRate);
  const voiceCount = getEffectiveVoiceCount(norm);
  const spread = norm.stereoSpreadPct / 100;
  const maxDelayMs = norm.baseDelayMs + norm.depthMs + 8;
  const ringSize = Math.max(256, Math.ceil((maxDelayMs / 1000) * sr) + 16);

  const ringL = new Float32Array(ringSize);
  const ringR = new Float32Array(ringSize);
  const leftOut = new Float32Array(length);
  const rightOut = new Float32Array(length);

  // One-pole LP and HP coefficients for mono-safe feedback & wet path damping
  const lpAlpha = clampFinite(1 - Math.exp((-TWO_PI * norm.lowPassHz) / sr), 0.5, 0.001, 0.999);
  const hpAlpha = clampFinite(Math.exp((-TWO_PI * norm.highPassHz) / sr), 0.95, 0.001, 0.9995);

  let lpStateL = 0;
  let lpStateR = 0;
  let hpPrevInL = 0;
  let hpPrevInR = 0;
  let hpStateL = 0;
  let hpStateR = 0;
  let fbL = 0;
  let fbR = 0;
  let writeIdx = 0;

  const baseDelaySamples = (norm.baseDelayMs / 1000) * sr;
  const depthSamples = (norm.depthMs / 1000) * sr;
  const phaseInc = (TWO_PI * norm.rateHz) / sr;
  const voiceNorm = 1 / Math.sqrt(voiceCount);
  const dryGain = Math.sqrt(1 - norm.wetMix * 0.5);
  const wetGain = norm.wetMix;
  const isHaas = norm.mode === 'haas-micro-delay';
  const effectiveFeedback = isHaas ? norm.feedback * 0.25 : norm.feedback;

  for (let i = 0; i < length; i++) {
    const rawL = leftInput[i];
    const rawR = rightInput[i];
    const inL = Number.isFinite(rawL) ? rawL : 0;
    const inR = Number.isFinite(rawR) ? rawR : 0;

    // High-pass input to delay line so sub-bass stays mono-safe and tight
    hpStateL = hpAlpha * (hpStateL + inL - hpPrevInL);
    hpPrevInL = inL;
    hpStateR = hpAlpha * (hpStateR + inR - hpPrevInR);
    hpPrevInR = inR;

    // Write damped signal + feedback into circular buffers
    ringL[writeIdx] = clampFinite(hpStateL + fbL * effectiveFeedback, 0, -2, 2);
    ringR[writeIdx] = clampFinite(hpStateR + fbR * effectiveFeedback, 0, -2, 2);

    let sumWetL = 0;
    let sumWetR = 0;

    if (isHaas) {
      // Haas precedence micro-delay: left gets subtle early tap, right gets decorrelated precedence delay
      const lfo = Math.sin(i * phaseInc);
      const haasRightDelay = Math.max(1, baseDelaySamples + depthSamples * lfo);
      const haasLeftDelay = Math.max(1, baseDelaySamples * (1 - 0.72 * spread) - depthSamples * 0.5 * lfo);
      sumWetL = readFractionalDelay(ringL, writeIdx, haasLeftDelay, ringSize);
      sumWetR = readFractionalDelay(ringR, writeIdx, haasRightDelay, ringSize);
    } else {
      for (let v = 0; v < voiceCount; v++) {
        // Decorrelated per-voice phase & subtle rate spread for ensemble richness
        const voiceRatio = 1 + (v - (voiceCount - 1) * 0.5) * 0.13;
        const basePhase = i * phaseInc * voiceRatio + (v * TWO_PI) / voiceCount;
        // Quadrature / spread phase offset between Left and Right channels
        const stereoPhaseOffset = spread * (Math.PI * 0.5 + (v % 2 === 0 ? 0.35 : -0.35));

        const lfoL = Math.sin(basePhase);
        const lfoR = Math.sin(basePhase + stereoPhaseOffset);

        // Stagger base delay slightly per voice to prevent static comb peaks
        const tapOffsetSamples = (v * 1.85 / 1000) * sr;
        const delayL = Math.max(1, baseDelaySamples + tapOffsetSamples + depthSamples * lfoL);
        const delayR = Math.max(1, baseDelaySamples + tapOffsetSamples + depthSamples * lfoR);

        const tapL = readFractionalDelay(ringL, writeIdx, delayL, ringSize);
        const tapR = readFractionalDelay(ringR, writeIdx, delayR, ringSize);

        // Stereo voice decorrelation pan weighting
        const crossBlend = (1 - spread) * 0.5;
        sumWetL += tapL * (1 - crossBlend) + tapR * crossBlend;
        sumWetR += tapR * (1 - crossBlend) + tapL * crossBlend;
      }
      sumWetL *= voiceNorm;
      sumWetR *= voiceNorm;
    }

    // One-pole low-pass warmth / BBD damping on wet output & feedback return
    lpStateL += lpAlpha * (sumWetL - lpStateL);
    lpStateR += lpAlpha * (sumWetR - lpStateR);
    fbL = lpStateL;
    fbR = lpStateR;

    const mixedL = inL * dryGain + lpStateL * wetGain;
    const mixedR = inR * dryGain + lpStateR * wetGain;

    leftOut[i] = softCeilingSample(mixedL);
    rightOut[i] = softCeilingSample(mixedR);

    writeIdx = (writeIdx + 1) % ringSize;
  }

  return Object.freeze({
    left: leftOut,
    right: rightOut,
  });
}

/**
 * Pure modulation, stereo spread, and mono-safety telemetry analyzer.
 */
export function analyzeAudioChorusDoublerTelemetry(
  leftInput: Float32Array,
  rightInput: Float32Array,
  config?: Partial<AudioChorusDoublerConfig> | null,
): AudioChorusDoublerTelemetry {
  const norm = normalizeAudioChorusDoublerConfig(config);
  const length = Math.min(leftInput.length, rightInput.length);

  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  let sumMidSq = 0;
  let sumSideSq = 0;

  for (let i = 0; i < length; i++) {
    const rawL = leftInput[i];
    const rawR = rightInput[i];
    const l = Number.isFinite(rawL) ? rawL : 0;
    const r = Number.isFinite(rawR) ? rawR : 0;
    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;
    const m = (l + r) * Math.SQRT1_2;
    const s = (l - r) * Math.SQRT1_2;
    sumMidSq += m * m;
    sumSideSq += s * s;
  }

  const totalEnergy = sumMidSq + sumSideSq;
  const denom = Math.sqrt(sumLL * sumRR);
  const phaseCorrelation =
    totalEnergy > EPSILON && denom > EPSILON ? clampFinite(sumLR / denom, 0, -1, 1) : 0;

  const measuredSidePct =
    totalEnergy > EPSILON ? clampFinite((sumSideSq / totalEnergy) * 100, 0, 0, 100) : 0;
  const bypassed = isAudioChorusDoublerBypassed(norm);
  const effectiveSpreadPct = bypassed
    ? Math.round(measuredSidePct)
    : Math.round(clampFinite(norm.stereoSpreadPct * norm.wetMix + measuredSidePct * (1 - norm.wetMix), 0, 0, 100));

  const modulationIndex = bypassed
    ? 0
    : Number(clampFinite(norm.rateHz * norm.depthMs, 0, 0, 100).toFixed(2));
  const effectiveDelaySpanMs = bypassed
    ? 0
    : Number(clampFinite(norm.depthMs * 2, 0, 0, 24).toFixed(2));

  const monoSafe =
    totalEnergy <= EPSILON
      ? true
      : phaseCorrelation >= 0 && (bypassed || norm.highPassHz >= 80);

  return Object.freeze({
    stereoSpreadPct: effectiveSpreadPct,
    modulationIndex,
    effectiveDelaySpanMs,
    phaseCorrelation: Number(phaseCorrelation.toFixed(4)),
    monoSafe,
  });
}

/**
 * Builds a deterministic, validated FFmpeg audio filtergraph implementing the chorus/doubler
 * or Haas micro-delay using `chorus` / `aecho` and `alimiter=limit=0.99:level=false`.
 * Returns `'anull'` when bypassed.
 */
export function buildAudioChorusDoublerFiltergraph(
  config?: Partial<AudioChorusDoublerConfig> | null,
): string {
  const norm = normalizeAudioChorusDoublerConfig(config);
  if (isAudioChorusDoublerBypassed(norm)) {
    return 'anull';
  }

  const filters: string[] = [];
  const inGain = clampFinite(1 - norm.wetMix * 0.25, 0.8, 0.4, 1.0).toFixed(2);
  const outGain = clampFinite(0.75 + norm.wetMix * 0.2, 0.85, 0.5, 0.98).toFixed(2);

  if (norm.mode === 'haas-micro-delay') {
    const delayMs = Math.round(clampFinite(norm.baseDelayMs, 11, 1, 40));
    const decay = clampFinite(0.25 + norm.wetMix * 0.55, 0.45, 0.1, 0.85).toFixed(2);
    filters.push(`aecho=${inGain}:${outGain}:${delayMs}:${decay}`);
  } else {
    const voiceCount = getEffectiveVoiceCount(norm);
    const delays: string[] = [];
    const decays: string[] = [];
    const speeds: string[] = [];
    const depths: string[] = [];

    for (let v = 0; v < voiceCount; v++) {
      // FFmpeg chorus delay is in ms (typically 20..60 ms; keep validated positive range)
      const d = clampFinite(norm.baseDelayMs + v * 4.5, 20, 1, 60).toFixed(1);
      const dec = clampFinite(0.25 + norm.wetMix * 0.45 - v * 0.04, 0.4, 0.1, 0.85).toFixed(2);
      const spd = clampFinite(norm.rateHz * (1 + v * 0.12), 0.5, 0.05, 6.0).toFixed(2);
      const dep = clampFinite(norm.depthMs * 0.5, 1.5, 0.1, 6.0).toFixed(2);
      delays.push(d);
      decays.push(dec);
      speeds.push(spd);
      depths.push(dep);
    }

    filters.push(
      `chorus=${inGain}:${outGain}:${delays.join('|')}:${decays.join('|')}:${speeds.join('|')}:${depths.join('|')}`,
    );
  }

  // Mono-safe high-pass guard when enabled
  const subGuardHz = Math.round(clampFinite(norm.highPassHz * 0.25, 25, 20, 80));
  filters.push(`highpass=f=${subGuardHz}`);
  filters.push('alimiter=limit=0.99:level=false');
  return filters.join(',');
}

/**
 * Generates a concise human-readable status summary for the Astryx UI readout.
 */
export function summarizeAudioChorusDoublerConfig(
  config?: Partial<AudioChorusDoublerConfig> | null,
): string {
  const norm = normalizeAudioChorusDoublerConfig(config);
  if (isAudioChorusDoublerBypassed(norm)) {
    return 'Bypass (dry unmodulated stereo)';
  }

  const modeLabel = getAudioChorusDoublerModeLabel(norm.mode);
  const voiceCount = getEffectiveVoiceCount(norm);
  const voiceLabel = voiceCount === 1 ? '1v' : `${voiceCount}v`;

  return `${modeLabel} (${voiceLabel}) · Rate ${norm.rateHz.toFixed(2)} Hz · Depth ${norm.depthMs.toFixed(1)} ms · Delay ${Math.round(norm.baseDelayMs)} ms · Spread ${Math.round(norm.stereoSpreadPct)}% · ${Math.round(norm.wetMix * 100)}% wet`;
}

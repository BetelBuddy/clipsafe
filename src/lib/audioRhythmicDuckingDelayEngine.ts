/**
 * Pro-NLE Phase 129 — Audio Broadcast Multi-Tap Rhythmic Stereo Ping-Pong Delay,
 * Ducking Echo & Tape Feedback Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean stereo DSP & FFmpeg
 * filtergraph synthesis module for studio rhythmic ping-pong delay, dialogue-sidechained
 * ducking vocal echo, dotted-eighth tempo-synced tape delay, and tight broadcast slapback.
 */

export type AudioRhythmicDuckingDelayMode =
  | 'stereo-ping-pong'
  | 'ducked-vocal-echo'
  | 'dotted-eighth-tape'
  | 'slapback-broadcast';

export type AudioRhythmicDuckingDelayPresetId =
  | 'podcast-ducked-echo'
  | 'cinematic-ping-pong'
  | 'vintage-dotted-tape'
  | 'tight-broadcast-slapback';

export interface AudioRhythmicDuckingDelayConfig {
  readonly enabled: boolean;
  readonly mode: AudioRhythmicDuckingDelayMode;
  /** Tempo in beats per minute for tempo-synced subdivisions (40..240, default 120). */
  readonly tempoBpm: number;
  /** Primary delay time in milliseconds (20..1200). */
  readonly delayTimeMs: number;
  /** Feedback regeneration amount (0..0.88, strictly < 0.9 for guaranteed stability). */
  readonly feedback: number;
  /** Sidechain envelope attenuation on wet tails during active dry input (0..1). */
  readonly duckingAmount: number;
  /** One-pole feedback damping low-pass cutoff frequency in Hz (800..16000). */
  readonly highCutHz: number;
  /** Cross-channel ping-pong stereo spread width (0..1). */
  readonly stereoSpread: number;
  /** Gentle DC-blocked tanh tape warmth in the feedback loop (0..1). */
  readonly tapeWarmth: number;
  /** Parallel dry/wet mix ratio (0..1). */
  readonly dryWetMix: number;
  /** Final output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
}

export interface AudioRhythmicDuckingDelayPreset {
  readonly id: AudioRhythmicDuckingDelayPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioRhythmicDuckingDelayConfig>;
}

export interface AudioRhythmicDuckingDelayTelemetry {
  readonly active: boolean;
  readonly mode: AudioRhythmicDuckingDelayMode;
  readonly effectivePrimaryDelayMs: number;
  readonly effectiveSecondaryDelayMs: number;
  readonly dottedEighthMs: number;
  readonly estimatedTailSeconds: number;
  readonly maxDuckingDepthDb: number;
  readonly feedbackStabilityMargin: number;
  readonly stereoWidthPct: number;
}

export interface AudioRhythmicDuckingDelayStereoOutput {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly peakDuckingDb: number;
}

export const AUDIO_RHYTHMIC_DUCKING_DELAY_MODES: ReadonlyArray<AudioRhythmicDuckingDelayMode> =
  Object.freeze([
    'stereo-ping-pong',
    'ducked-vocal-echo',
    'dotted-eighth-tape',
    'slapback-broadcast',
  ]);

export const AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS = Object.freeze({
  tempoBpmMin: 40,
  tempoBpmMax: 240,
  defaultTempoBpm: 120,
  delayTimeMinMs: 20,
  delayTimeMaxMs: 1200,
  feedbackMin: 0,
  feedbackMax: 0.88,
  duckingAmountMin: 0,
  duckingAmountMax: 1,
  highCutMinHz: 800,
  highCutMaxHz: 16000,
  stereoSpreadMin: 0,
  stereoSpreadMax: 1,
  tapeWarmthMin: 0,
  tapeWarmthMax: 1,
  dryWetMixMin: 0,
  dryWetMixMax: 1,
  outputTrimMinDb: -12,
  outputTrimMaxDb: 6,
  defaultSampleRate: 48000,
  minSampleRate: 8000,
  maxSampleRate: 192000,
  softKneeCeiling: 0.99,
});

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function softKneeCeiling(sample: number, ceiling: number): number {
  const threshold = ceiling * 0.88;
  const absVal = Math.abs(sample);
  if (absVal <= threshold) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = ceiling - threshold;
  const excess = (absVal - threshold) / headroom;
  const shaped = threshold + headroom * Math.tanh(excess);
  return sign * Math.min(ceiling, shaped);
}

export function sanitizeAudioRhythmicDuckingDelayMode(
  value: unknown,
  fallback: AudioRhythmicDuckingDelayMode = 'stereo-ping-pong',
): AudioRhythmicDuckingDelayMode {
  switch (value) {
    case 'stereo-ping-pong':
    case 'ducked-vocal-echo':
    case 'dotted-eighth-tape':
    case 'slapback-broadcast':
      return value;
    default:
      return fallback;
  }
}

export function getAudioRhythmicDuckingDelayModeLabel(
  mode: AudioRhythmicDuckingDelayMode,
): string {
  switch (mode) {
    case 'stereo-ping-pong':
      return 'Stereo Ping-Pong';
    case 'ducked-vocal-echo':
      return 'Ducked Vocal Echo';
    case 'dotted-eighth-tape':
      return 'Dotted-8th Tape';
    case 'slapback-broadcast':
      return 'Slapback Broadcast';
    default:
      return 'Stereo Ping-Pong';
  }
}

function freezeConfig(
  config: AudioRhythmicDuckingDelayConfig,
): Readonly<AudioRhythmicDuckingDelayConfig> {
  return Object.freeze({ ...config });
}

export function createBypassAudioRhythmicDuckingDelayConfig(): Readonly<AudioRhythmicDuckingDelayConfig> {
  return freezeConfig({
    enabled: false,
    mode: 'stereo-ping-pong',
    tempoBpm: 120,
    delayTimeMs: 375,
    feedback: 0.35,
    duckingAmount: 0.4,
    highCutHz: 6500,
    stereoSpread: 0.8,
    tapeWarmth: 0.25,
    dryWetMix: 0,
    outputTrimDb: 0,
  });
}

export function sanitizeAudioRhythmicDuckingDelayConfig(
  input?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): Readonly<AudioRhythmicDuckingDelayConfig> {
  const base = createBypassAudioRhythmicDuckingDelayConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }

  const L = AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS;
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = sanitizeAudioRhythmicDuckingDelayMode(input.mode, base.mode);
  const tempoBpm = roundTo(
    clampFinite(input.tempoBpm, base.tempoBpm, L.tempoBpmMin, L.tempoBpmMax),
    1,
  );
  const delayTimeMs = roundTo(
    clampFinite(input.delayTimeMs, base.delayTimeMs, L.delayTimeMinMs, L.delayTimeMaxMs),
    1,
  );
  const feedback = roundTo(
    clampFinite(input.feedback, base.feedback, L.feedbackMin, L.feedbackMax),
    3,
  );
  const duckingAmount = roundTo(
    clampFinite(input.duckingAmount, base.duckingAmount, L.duckingAmountMin, L.duckingAmountMax),
    3,
  );
  const highCutHz = Math.round(
    clampFinite(input.highCutHz, base.highCutHz, L.highCutMinHz, L.highCutMaxHz),
  );
  const stereoSpread = roundTo(
    clampFinite(input.stereoSpread, base.stereoSpread, L.stereoSpreadMin, L.stereoSpreadMax),
    3,
  );
  const tapeWarmth = roundTo(
    clampFinite(input.tapeWarmth, base.tapeWarmth, L.tapeWarmthMin, L.tapeWarmthMax),
    3,
  );
  const dryWetMix = roundTo(
    clampFinite(input.dryWetMix, base.dryWetMix, L.dryWetMixMin, L.dryWetMixMax),
    3,
  );
  const outputTrimDb = roundTo(
    clampFinite(input.outputTrimDb, base.outputTrimDb, L.outputTrimMinDb, L.outputTrimMaxDb),
    1,
  );

  return freezeConfig({
    enabled,
    mode,
    tempoBpm,
    delayTimeMs,
    feedback,
    duckingAmount,
    highCutHz,
    stereoSpread,
    tapeWarmth,
    dryWetMix,
    outputTrimDb,
  });
}

export function isAudioRhythmicDuckingDelayBypassed(
  config?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): boolean {
  const sanitized = sanitizeAudioRhythmicDuckingDelayConfig(config);
  return !sanitized.enabled || sanitized.dryWetMix <= 0;
}

function freezePreset(
  preset: AudioRhythmicDuckingDelayPreset,
): Readonly<AudioRhythmicDuckingDelayPreset> {
  return Object.freeze({
    ...preset,
    config: sanitizeAudioRhythmicDuckingDelayConfig(preset.config),
  });
}

export const AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS: ReadonlyArray<
  Readonly<AudioRhythmicDuckingDelayPreset>
> = Object.freeze([
  freezePreset({
    id: 'podcast-ducked-echo',
    label: 'Podcast Ducked Echo',
    description:
      'Dialogue-sidechained vocal echo that ducks cleanly under active speech and blooms in natural pauses with warm 4.8 kHz damping.',
    config: {
      enabled: true,
      mode: 'ducked-vocal-echo',
      tempoBpm: 112,
      delayTimeMs: 320,
      feedback: 0.44,
      duckingAmount: 0.78,
      highCutHz: 4800,
      stereoSpread: 0.62,
      tapeWarmth: 0.28,
      dryWetMix: 0.34,
      outputTrimDb: 0,
    },
  }),
  freezePreset({
    id: 'cinematic-ping-pong',
    label: 'Cinematic Ping-Pong',
    description:
      'Wide alternating L/R stereo ping-pong bounces with cross-channel feedback, lush 6.4 kHz air, and gentle ducking clarity.',
    config: {
      enabled: true,
      mode: 'stereo-ping-pong',
      tempoBpm: 120,
      delayTimeMs: 420,
      feedback: 0.56,
      duckingAmount: 0.38,
      highCutHz: 6400,
      stereoSpread: 0.94,
      tapeWarmth: 0.22,
      dryWetMix: 0.42,
      outputTrimDb: 0,
    },
  }),
  freezePreset({
    id: 'vintage-dotted-tape',
    label: 'Vintage Dotted-8th Tape',
    description:
      'Tempo-synced dotted-eighth multi-tap analog tape echo with dark 3.4 kHz feedback rolloff and rich DC-blocked tanh saturation.',
    config: {
      enabled: true,
      mode: 'dotted-eighth-tape',
      tempoBpm: 126,
      delayTimeMs: 357,
      feedback: 0.62,
      duckingAmount: 0.32,
      highCutHz: 3400,
      stereoSpread: 0.72,
      tapeWarmth: 0.68,
      dryWetMix: 0.46,
      outputTrimDb: -0.5,
    },
  }),
  freezePreset({
    id: 'tight-broadcast-slapback',
    label: 'Tight Broadcast Slapback',
    description:
      'Short stereo broadcast slapback ambience that adds immediate voice depth and studio presence without cluttering fast dialogue.',
    config: {
      enabled: true,
      mode: 'slapback-broadcast',
      tempoBpm: 120,
      delayTimeMs: 140,
      feedback: 0.2,
      duckingAmount: 0.48,
      highCutHz: 5600,
      stereoSpread: 0.55,
      tapeWarmth: 0.18,
      dryWetMix: 0.26,
      outputTrimDb: 0.5,
    },
  }),
]);

export const AUDIO_RHYTHMIC_DUCKING_DELAY_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioRhythmicDuckingDelayPreset>
> = new Map(AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioRhythmicDuckingDelayPresetById(
  id: string | null | undefined,
): Readonly<AudioRhythmicDuckingDelayPreset> | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  if (id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
  return AUDIO_RHYTHMIC_DUCKING_DELAY_PRESET_MAP.get(id) ?? null;
}

function resolveModeDelaysMs(config: Readonly<AudioRhythmicDuckingDelayConfig>): {
  readonly primaryMs: number;
  readonly secondaryMs: number;
  readonly dottedEighthMs: number;
} {
  const L = AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS;
  const quarterNoteMs = 60000 / config.tempoBpm;
  const dottedEighthMs = clampFinite(quarterNoteMs * 0.75, 375, L.delayTimeMinMs, L.delayTimeMaxMs);

  switch (config.mode) {
    case 'dotted-eighth-tape': {
      const primaryMs = dottedEighthMs;
      const secondaryMs = clampFinite(quarterNoteMs, primaryMs * 1.33, L.delayTimeMinMs, L.delayTimeMaxMs);
      return { primaryMs, secondaryMs, dottedEighthMs };
    }
    case 'slapback-broadcast': {
      const primaryMs = clampFinite(config.delayTimeMs * 0.35, 55, L.delayTimeMinMs, 160);
      const secondaryMs = clampFinite(
        primaryMs * (1 + 0.22 * config.stereoSpread),
        primaryMs * 1.12,
        L.delayTimeMinMs,
        200,
      );
      return { primaryMs, secondaryMs, dottedEighthMs };
    }
    case 'ducked-vocal-echo': {
      const primaryMs = config.delayTimeMs;
      const secondaryMs = clampFinite(primaryMs * 1.5, primaryMs, L.delayTimeMinMs, L.delayTimeMaxMs);
      return { primaryMs, secondaryMs, dottedEighthMs };
    }
    case 'stereo-ping-pong':
    default: {
      const primaryMs = config.delayTimeMs;
      const secondaryMs = clampFinite(primaryMs * 0.5, primaryMs, L.delayTimeMinMs, L.delayTimeMaxMs);
      return { primaryMs, secondaryMs, dottedEighthMs };
    }
  }
}

export function analyzeAudioRhythmicDuckingDelayTelemetry(
  config?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): Readonly<AudioRhythmicDuckingDelayTelemetry> {
  const s = sanitizeAudioRhythmicDuckingDelayConfig(config);
  const active = !isAudioRhythmicDuckingDelayBypassed(s);
  const { primaryMs, secondaryMs, dottedEighthMs } = resolveModeDelaysMs(s);

  // Estimate RT60 tail duration from feedback gain and primary delay time:
  // feedback^N = 0.001 (-60 dB) => N = ln(0.001) / ln(feedback)
  let estimatedTailSeconds = 0;
  if (active) {
    if (s.feedback <= 0.01) {
      estimatedTailSeconds = primaryMs / 1000;
    } else {
      const repeats = Math.min(48, Math.log(0.001) / Math.log(s.feedback));
      estimatedTailSeconds = (repeats * primaryMs) / 1000;
    }
  }

  const modeDuckMultiplier = s.mode === 'ducked-vocal-echo' ? 1.35 : 1.0;
  const maxDuckingDepthDb = active
    ? roundTo(-Math.min(24, s.duckingAmount * 18 * modeDuckMultiplier), 1)
    : 0;

  return Object.freeze({
    active,
    mode: s.mode,
    effectivePrimaryDelayMs: roundTo(primaryMs, 1),
    effectiveSecondaryDelayMs: roundTo(secondaryMs, 1),
    dottedEighthMs: roundTo(dottedEighthMs, 1),
    estimatedTailSeconds: roundTo(estimatedTailSeconds, 2),
    maxDuckingDepthDb,
    feedbackStabilityMargin: roundTo(1 - s.feedback, 3),
    stereoWidthPct: active ? Math.round(100 + s.stereoSpread * 100) : 100,
  });
}

function readCircularDelay(
  buffer: Float32Array,
  writeIndex: number,
  delaySamples: number,
): number {
  const size = buffer.length;
  const clampedDelay = Math.max(1, Math.min(size - 2, delaySamples));
  let readPos = writeIndex - clampedDelay;
  if (readPos < 0) readPos += size;
  const idx0 = Math.floor(readPos);
  const idx1 = (idx0 + 1) % size;
  const frac = readPos - idx0;
  return buffer[idx0] * (1 - frac) + buffer[idx1] * frac;
}

export function processAudioRhythmicDuckingDelayStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): Readonly<AudioRhythmicDuckingDelayStereoOutput> {
  const L = AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS;
  const s = sanitizeAudioRhythmicDuckingDelayConfig(config);

  const validBuffers =
    left instanceof Float32Array &&
    right instanceof Float32Array &&
    left.length > 0 &&
    left.length === right.length &&
    Number.isFinite(sampleRate) &&
    sampleRate >= L.minSampleRate &&
    sampleRate <= L.maxSampleRate;

  if (!validBuffers || isAudioRhythmicDuckingDelayBypassed(s)) {
    const outL = left instanceof Float32Array ? new Float32Array(left) : new Float32Array(0);
    const outR = right instanceof Float32Array ? new Float32Array(right) : new Float32Array(0);
    let peakAbs = 0;
    for (let i = 0; i < outL.length; i++) {
      const aL = Math.abs(outL[i]);
      if (aL > peakAbs) peakAbs = aL;
    }
    for (let i = 0; i < outR.length; i++) {
      const aR = Math.abs(outR[i]);
      if (aR > peakAbs) peakAbs = aR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 6),
      peakDuckingDb: 0,
    });
  }

  const length = left.length;
  const outL = new Float32Array(length);
  const outR = new Float32Array(length);

  const { primaryMs, secondaryMs } = resolveModeDelaysMs(s);
  const primarySamples = Math.max(1, (primaryMs / 1000) * sampleRate);
  const secondarySamples = Math.max(1, (secondaryMs / 1000) * sampleRate);
  const maxDelaySamples = Math.ceil(Math.max(primarySamples, secondarySamples)) + 8;

  const delayBufL = new Float32Array(maxDelaySamples);
  const delayBufR = new Float32Array(maxDelaySamples);
  let writeIdx = 0;

  // One-pole high-cut feedback damping LPF coefficient
  const lpfAlpha = 1 - Math.exp((-2 * Math.PI * s.highCutHz) / sampleRate);
  let lpfStateL = 0;
  let lpfStateR = 0;

  // DC-blocked gentle tanh tape warmth in feedback loop
  const tapeDrive = 1 + s.tapeWarmth * 2.4;
  const tapeNorm = Math.tanh(tapeDrive);
  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;

  // Fast-attack / smooth-release RMS envelope follower for sidechain ducking
  const envAttack = 1 - Math.exp(-1 / (0.004 * sampleRate));
  const envRelease = 1 - Math.exp(-1 / (0.14 * sampleRate));
  let envSq = 0;

  const duckModeScale = s.mode === 'ducked-vocal-echo' ? 14.0 : 8.5;
  const dryGain = 1 - s.dryWetMix;
  const wetGain = s.dryWetMix;
  const trimGain = dbToLinear(s.outputTrimDb);
  const crossMix =
    s.mode === 'stereo-ping-pong'
      ? Math.max(0.45, s.stereoSpread)
      : s.mode === 'slapback-broadcast'
        ? s.stereoSpread * 0.35
        : s.stereoSpread * 0.65;
  const directMix = 1 - crossMix;

  let peakAbs = 0;
  let minDuckGain = 1;

  for (let i = 0; i < length; i++) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    // Update RMS sidechain envelope from dry stereo input
    const monoEnergy = 0.5 * (inL * inL + inR * inR);
    const coeff = monoEnergy > envSq ? envAttack : envRelease;
    envSq += coeff * (monoEnergy - envSq);
    const envRms = Math.sqrt(Math.max(0, envSq));

    const duckGain =
      s.duckingAmount > 0 ? 1 / (1 + envRms * s.duckingAmount * duckModeScale) : 1;
    if (duckGain < minDuckGain) {
      minDuckGain = duckGain;
    }

    // Multi-tap circular delay reads
    const tap1L = readCircularDelay(delayBufL, writeIdx, primarySamples);
    const tap1R = readCircularDelay(delayBufR, writeIdx, primarySamples);
    const tap2L = readCircularDelay(delayBufL, writeIdx, secondarySamples);
    const tap2R = readCircularDelay(delayBufR, writeIdx, secondarySamples);

    let wetRawL: number;
    let wetRawR: number;
    switch (s.mode) {
      case 'stereo-ping-pong':
        wetRawL = 0.72 * tap1L + 0.28 * tap2R;
        wetRawR = 0.72 * tap1R + 0.28 * tap2L;
        break;
      case 'dotted-eighth-tape':
        wetRawL = 0.68 * tap1L + 0.32 * tap2L;
        wetRawR = 0.68 * tap1R + 0.32 * tap2R;
        break;
      case 'slapback-broadcast':
        wetRawL = tap1L;
        wetRawR = tap2R;
        break;
      case 'ducked-vocal-echo':
      default:
        wetRawL = 0.75 * tap1L + 0.25 * tap2R;
        wetRawR = 0.75 * tap1R + 0.25 * tap2L;
        break;
    }

    // High-cut feedback damping LPF
    lpfStateL += lpfAlpha * (wetRawL - lpfStateL);
    lpfStateR += lpfAlpha * (wetRawR - lpfStateR);

    // Gentle DC-blocked tanh tape warmth
    let fbL = lpfStateL;
    let fbR = lpfStateR;
    if (s.tapeWarmth > 0) {
      const satL = Math.tanh(fbL * tapeDrive) / tapeNorm;
      const satR = Math.tanh(fbR * tapeDrive) / tapeNorm;
      const dcL = satL - dcPrevInL + 0.995 * dcPrevOutL;
      const dcR = satR - dcPrevInR + 0.995 * dcPrevOutR;
      dcPrevInL = satL;
      dcPrevOutL = dcL;
      dcPrevInR = satR;
      dcPrevOutR = dcR;
      fbL = fbL * (1 - s.tapeWarmth) + dcL * s.tapeWarmth;
      fbR = fbR * (1 - s.tapeWarmth) + dcR * s.tapeWarmth;
    }

    // Cross-channel ping-pong routing into circular delay buffers
    const routedFbL = fbL * directMix + fbR * crossMix;
    const routedFbR = fbR * directMix + fbL * crossMix;

    // For ping-pong mode, bias initial stereo injection slightly so mono sources bounce L -> R
    const injectL =
      s.mode === 'stereo-ping-pong' ? inL * (1 + 0.15 * s.stereoSpread) : inL;
    const injectR =
      s.mode === 'stereo-ping-pong' ? inR * (1 - 0.15 * s.stereoSpread) : inR;

    delayBufL[writeIdx] = softKneeCeiling(injectL + routedFbL * s.feedback, L.softKneeCeiling);
    delayBufR[writeIdx] = softKneeCeiling(injectR + routedFbR * s.feedback, L.softKneeCeiling);
    writeIdx = (writeIdx + 1) % maxDelaySamples;

    // Apply ducking to wet signal, combine parallel dry/wet, apply output trim & soft-knee ceiling
    const mixedL = (inL * dryGain + fbL * duckGain * wetGain) * trimGain;
    const mixedR = (inR * dryGain + fbR * duckGain * wetGain) * trimGain;

    const finalL = softKneeCeiling(mixedL, L.softKneeCeiling);
    const finalR = softKneeCeiling(mixedR, L.softKneeCeiling);
    outL[i] = finalL;
    outR[i] = finalR;

    const absL = Math.abs(finalL);
    const absR = Math.abs(finalR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;
  }

  const peakDuckingDb =
    minDuckGain < 0.9999 ? roundTo(20 * Math.log10(Math.max(1e-4, minDuckGain)), 2) : 0;

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 6),
    peakDuckingDb,
  });
}

export function buildAudioRhythmicDuckingDelayFiltergraph(
  config?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): string {
  const s = sanitizeAudioRhythmicDuckingDelayConfig(config);
  if (isAudioRhythmicDuckingDelayBypassed(s)) {
    return 'anull';
  }

  const { primaryMs, secondaryMs } = resolveModeDelaysMs(s);
  const d1 = Math.round(primaryMs);
  const d2 = Math.round(secondaryMs);

  const duckAtten = 1 - s.duckingAmount * 0.45;
  const decay1 = roundTo(Math.max(0.05, Math.min(0.85, s.feedback * duckAtten)), 3);
  const decay2 = roundTo(Math.max(0.03, Math.min(0.75, decay1 * 0.68)), 3);
  const inGain = roundTo(Math.max(0.2, 1 - s.dryWetMix * 0.35), 3);
  const outGain = roundTo(Math.max(0.25, Math.min(0.95, 0.55 + s.dryWetMix * 0.38)), 3);
  const mlev = roundTo(1 + s.stereoSpread * 0.45, 3);
  const slev = roundTo(1 + s.stereoSpread * 0.6, 3);

  const filters: string[] = [
    `aecho=${inGain}:${outGain}:${d1}|${d2}:${decay1}|${decay2}`,
    `lowpass=f=${s.highCutHz}:p=1`,
    `stereotools=mlev=${mlev}:slev=${slev}`,
  ];

  if (Math.abs(s.outputTrimDb) >= 0.1) {
    filters.push(`volume=${s.outputTrimDb.toFixed(1)}dB`);
  }

  filters.push('alimiter=limit=0.99:level=false');
  return filters.join(',');
}

export function summarizeAudioRhythmicDuckingDelayConfig(
  config?: Partial<AudioRhythmicDuckingDelayConfig> | null,
): string {
  const s = sanitizeAudioRhythmicDuckingDelayConfig(config);
  if (isAudioRhythmicDuckingDelayBypassed(s)) {
    return 'Bypass (rhythmic delay off)';
  }

  const telemetry = analyzeAudioRhythmicDuckingDelayTelemetry(s);
  const modeLabel = getAudioRhythmicDuckingDelayModeLabel(s.mode);
  const fbPct = Math.round(s.feedback * 100);
  const duckPct = Math.round(s.duckingAmount * 100);
  const mixPct = Math.round(s.dryWetMix * 100);
  const hcLabel =
    s.highCutHz >= 1000 ? `${(s.highCutHz / 1000).toFixed(1)}kHz` : `${s.highCutHz}Hz`;

  return `${modeLabel} · ${Math.round(telemetry.effectivePrimaryDelayMs)}ms (${Math.round(s.tempoBpm)} BPM) · FB ${fbPct}% · Duck ${duckPct}% · LPF ${hcLabel} · Mix ${mixPct}%`;
}

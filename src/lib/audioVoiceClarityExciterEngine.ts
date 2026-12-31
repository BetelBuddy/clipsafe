/**
 * Pro-NLE Phase 77 — Audio Voice Clarity, Broadcast Exciter & Dynamic Presence EQ Engine
 *
 * Pure, deterministic, deeply frozen, zero-dependency, CodeQL-clean TypeScript DSP module:
 * - Zero dynamic plain-object `obj[key]` indexing
 * - Zero regular expressions
 * - Strict `Number.isFinite` numeric clamping
 * - Prototype-safe `ReadonlyMap` preset lookup
 * - Multi-band voice clarity & dynamic presence EQ curve computation
 * - Real-time harmonic drive / presence lift / intelligibility score estimation
 * - Non-mutating Float32Array processing with soft safety ceiling <= 0.99
 * - Deterministic FFmpeg filtergraph & Web Audio API filter chain derivation
 */

export type AudioVoiceClarityExciterMode =
  | 'podcast-broadcast-presence'
  | 'interview-room-de-mud'
  | 'cinematic-whisper-air'
  | 'live-stream-vocal-cut-through';

export type AudioVoiceClarityExciterPresetId = AudioVoiceClarityExciterMode;

export interface AudioVoiceClarityExciterConfig {
  readonly enabled: boolean;
  readonly mode: AudioVoiceClarityExciterMode;
  /** High-pass rumble roll-off frequency in Hz (40..180). */
  readonly highPassHz: number;
  /** Boxiness / mud cut center frequency in Hz (250..400). */
  readonly mudFreqHz: number;
  /** Boxiness / mud attenuation in dB (-12..0). */
  readonly mudCutDb: number;
  /** Presence bell center frequency in Hz (2500..5000). */
  readonly presenceFreqHz: number;
  /** Presence shelf/bell lift in dB (-3..9). */
  readonly presenceGainDb: number;
  /** Harmonic air exciter shelf frequency in Hz (8000..12000). */
  readonly airFreqHz: number;
  /** Harmonic air exciter drive blend in percent (0..100). */
  readonly airExciterPct: number;
  /** Anti-harshness sibilance guard intensity in percent (0..100). */
  readonly sibilanceGuardPct: number;
  /** Parallel dry/wet mix (0..1). */
  readonly mix: number;
}

export interface AudioVoiceClarityExciterPreset {
  readonly id: AudioVoiceClarityExciterPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: AudioVoiceClarityExciterConfig;
}

export interface VoiceClarityEqCurvePoint {
  readonly frequencyHz: number;
  readonly gainDb: number;
}

export interface VoiceClarityTelemetry {
  readonly active: boolean;
  readonly harmonicDrivePct: number;
  readonly presenceLiftDb: number;
  readonly mudReductionDb: number;
  readonly sibilanceGuardDb: number;
  readonly intelligibilityScore: number;
}

export interface WebAudioBiquadSpec {
  readonly type: 'highpass' | 'peaking' | 'highshelf';
  readonly frequency: number;
  readonly Q: number;
  readonly gain: number;
}

export interface WebAudioVoiceClarityChainParams {
  readonly bypassed: boolean;
  readonly highPass: Readonly<WebAudioBiquadSpec>;
  readonly mudCut: Readonly<WebAudioBiquadSpec>;
  readonly presenceBell: Readonly<WebAudioBiquadSpec>;
  readonly sibilanceGuard: Readonly<WebAudioBiquadSpec>;
  readonly airShelf: Readonly<WebAudioBiquadSpec>;
  readonly exciterDrive: number;
  readonly exciterWetGain: number;
  readonly dryGain: number;
  readonly wetGain: number;
}

// 0.9899999 rounds in IEEE-754 Float32 to <= 0.99
const SOFT_CEILING = 0.9899999;
const SOFT_KNEE_START = 0.85;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const DEFAULT_SAMPLE_RATE = 48000;
const SIBILANCE_GUARD_FREQ_HZ = 6800;

export const DEFAULT_VOICE_CLARITY_CURVE_FREQUENCIES: readonly number[] = Object.freeze([
  40, 80, 120, 200, 300, 400, 800, 1500, 2500, 3500, 5000, 6800, 8000, 10000, 12000, 16000,
]);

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

function normalizeMode(mode: unknown): AudioVoiceClarityExciterMode {
  switch (mode) {
    case 'podcast-broadcast-presence':
    case 'interview-room-de-mud':
    case 'cinematic-whisper-air':
    case 'live-stream-vocal-cut-through':
      return mode;
    default:
      return 'podcast-broadcast-presence';
  }
}

function getModeLabel(mode: AudioVoiceClarityExciterMode): string {
  switch (mode) {
    case 'podcast-broadcast-presence':
      return 'Podcast Broadcast Presence';
    case 'interview-room-de-mud':
      return 'Interview Room De-Mud';
    case 'cinematic-whisper-air':
      return 'Cinematic Whisper Air';
    case 'live-stream-vocal-cut-through':
      return 'Live Stream Vocal Cut-Through';
  }
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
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

function freezeConfig(
  config: AudioVoiceClarityExciterConfig,
): AudioVoiceClarityExciterConfig {
  return Object.freeze({
    enabled: Boolean(config.enabled),
    mode: normalizeMode(config.mode),
    highPassHz: clampFinite(config.highPassHz, 85, 40, 180),
    mudFreqHz: clampFinite(config.mudFreqHz, 310, 250, 400),
    mudCutDb: clampFinite(config.mudCutDb, 0, -12, 0),
    presenceFreqHz: clampFinite(config.presenceFreqHz, 3600, 2500, 5000),
    presenceGainDb: clampFinite(config.presenceGainDb, 0, -3, 9),
    airFreqHz: clampFinite(config.airFreqHz, 10000, 8000, 12000),
    airExciterPct: clampFinite(config.airExciterPct, 0, 0, 100),
    sibilanceGuardPct: clampFinite(config.sibilanceGuardPct, 40, 0, 100),
    mix: clampFinite(config.mix, 0, 0, 1),
  });
}

function freezePreset(
  preset: AudioVoiceClarityExciterPreset,
): AudioVoiceClarityExciterPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const AUDIO_VOICE_CLARITY_EXCITER_PRESETS: readonly AudioVoiceClarityExciterPreset[] =
  Object.freeze([
    freezePreset({
      id: 'podcast-broadcast-presence',
      label: 'Podcast Broadcast Presence',
      description:
        'Broadcast vocal polish: 85 Hz HPF, -3.5 dB boxiness cut at 310 Hz, +3.5 dB presence lift at 3.6 kHz, 32% air exciter at 10 kHz, and 45% sibilance guard.',
      config: {
        enabled: true,
        mode: 'podcast-broadcast-presence',
        highPassHz: 85,
        mudFreqHz: 310,
        mudCutDb: -3.5,
        presenceFreqHz: 3600,
        presenceGainDb: 3.5,
        airFreqHz: 10000,
        airExciterPct: 32,
        sibilanceGuardPct: 45,
        mix: 1.0,
      },
    }),
    freezePreset({
      id: 'interview-room-de-mud',
      label: 'Interview Room De-Mud',
      description:
        'Clears untreated room boominess: 110 Hz HPF, -5.5 dB mud cut at 280 Hz, +3.0 dB speech presence at 3.2 kHz, 20% air exciter, and 55% sibilance guard.',
      config: {
        enabled: true,
        mode: 'interview-room-de-mud',
        highPassHz: 110,
        mudFreqHz: 280,
        mudCutDb: -5.5,
        presenceFreqHz: 3200,
        presenceGainDb: 3.0,
        airFreqHz: 9500,
        airExciterPct: 20,
        sibilanceGuardPct: 55,
        mix: 0.95,
      },
    }),
    freezePreset({
      id: 'cinematic-whisper-air',
      label: 'Cinematic Whisper Air',
      description:
        'Silky top-end intimacy for narration & film dialogue: 75 Hz HPF, -2.0 dB mud trim at 340 Hz, +2.5 dB presence at 4.2 kHz, and 48% harmonic air at 11.2 kHz.',
      config: {
        enabled: true,
        mode: 'cinematic-whisper-air',
        highPassHz: 75,
        mudFreqHz: 340,
        mudCutDb: -2.0,
        presenceFreqHz: 4200,
        presenceGainDb: 2.5,
        airFreqHz: 11200,
        airExciterPct: 48,
        sibilanceGuardPct: 35,
        mix: 0.9,
      },
    }),
    freezePreset({
      id: 'live-stream-vocal-cut-through',
      label: 'Live Stream Vocal Cut-Through',
      description:
        'Maximum spoken-word intelligibility over dense game or music beds: 95 Hz HPF, -4.0 dB mud cut, +4.5 dB presence at 3.8 kHz, 38% exciter, and 60% sibilance guard.',
      config: {
        enabled: true,
        mode: 'live-stream-vocal-cut-through',
        highPassHz: 95,
        mudFreqHz: 300,
        mudCutDb: -4.0,
        presenceFreqHz: 3800,
        presenceGainDb: 4.5,
        airFreqHz: 10500,
        airExciterPct: 38,
        sibilanceGuardPct: 60,
        mix: 1.0,
      },
    }),
  ]);

export const AUDIO_VOICE_CLARITY_EXCITER_PRESET_MAP: ReadonlyMap<
  AudioVoiceClarityExciterPresetId,
  AudioVoiceClarityExciterPreset
> = new Map(AUDIO_VOICE_CLARITY_EXCITER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup falling back to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`).
 */
export function getAudioVoiceClarityExciterPresetById(
  id: unknown,
): AudioVoiceClarityExciterPreset {
  if (typeof id === 'string') {
    const found = AUDIO_VOICE_CLARITY_EXCITER_PRESET_MAP.get(
      id as AudioVoiceClarityExciterPresetId,
    );
    if (found) {
      return found;
    }
  }
  return AUDIO_VOICE_CLARITY_EXCITER_PRESETS[0];
}

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `mix: 0`).
 */
export function createBypassAudioVoiceClarityExciterConfig(): AudioVoiceClarityExciterConfig {
  return freezeConfig({
    enabled: false,
    mode: 'podcast-broadcast-presence',
    highPassHz: 85,
    mudFreqHz: 310,
    mudCutDb: 0,
    presenceFreqHz: 3600,
    presenceGainDb: 0,
    airFreqHz: 10000,
    airExciterPct: 0,
    sibilanceGuardPct: 0,
    mix: 0,
  });
}

/**
 * Validates mode via typed `switch`, clamps all finite bounds, and deeply freezes the result.
 */
export function normalizeAudioVoiceClarityExciterConfig(
  input?: Partial<AudioVoiceClarityExciterConfig> | null,
): AudioVoiceClarityExciterConfig {
  const base = createBypassAudioVoiceClarityExciterConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }

  const mode = normalizeMode(input.mode);
  const presetFallback = getAudioVoiceClarityExciterPresetById(mode).config;
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;

  return Object.freeze({
    enabled,
    mode,
    highPassHz: clampFinite(input.highPassHz, presetFallback.highPassHz, 40, 180),
    mudFreqHz: clampFinite(input.mudFreqHz, presetFallback.mudFreqHz, 250, 400),
    mudCutDb: clampFinite(input.mudCutDb, enabled ? presetFallback.mudCutDb : 0, -12, 0),
    presenceFreqHz: clampFinite(input.presenceFreqHz, presetFallback.presenceFreqHz, 2500, 5000),
    presenceGainDb: clampFinite(
      input.presenceGainDb,
      enabled ? presetFallback.presenceGainDb : 0,
      -3,
      9,
    ),
    airFreqHz: clampFinite(input.airFreqHz, presetFallback.airFreqHz, 8000, 12000),
    airExciterPct: clampFinite(
      input.airExciterPct,
      enabled ? presetFallback.airExciterPct : 0,
      0,
      100,
    ),
    sibilanceGuardPct: clampFinite(
      input.sibilanceGuardPct,
      enabled ? presetFallback.sibilanceGuardPct : 0,
      0,
      100,
    ),
    mix: clampFinite(input.mix, enabled ? presetFallback.mix : 0, 0, 1),
  });
}

/**
 * Computes the combined multi-band voice clarity & dynamic presence EQ frequency response (in dB):
 * - 2nd-order high-pass rumble roll-off
 * - 250–400 Hz boxiness / mud cut bell
 * - 2.5–5 kHz presence bell
 * - 6.8 kHz anti-harshness sibilance guard attenuation
 * - 8–12 kHz harmonic air exciter shelf
 */
export function computeVoiceClarityEqCurve(
  config: Partial<AudioVoiceClarityExciterConfig>,
  frequenciesHz: readonly number[] = DEFAULT_VOICE_CLARITY_CURVE_FREQUENCIES,
): readonly VoiceClarityEqCurvePoint[] {
  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  const isActive = normalized.enabled && normalized.mix > 0;
  const airShelfDb = (normalized.airExciterPct / 100) * 5.0;
  const sibilanceCutDb = -((normalized.sibilanceGuardPct / 100) * 4.5);

  const points: VoiceClarityEqCurvePoint[] = [];
  for (let i = 0; i < frequenciesHz.length; i += 1) {
    const rawFreq = frequenciesHz[i];
    const freq = clampFinite(rawFreq, 1000, 20, 20000);
    if (!isActive) {
      points.push(Object.freeze({ frequencyHz: freq, gainDb: 0 }));
      continue;
    }

    // 2nd-order Butterworth high-pass magnitude response
    const ratio = normalized.highPassHz / freq;
    const hpfMag = 1 / Math.sqrt(1 + ratio * ratio * ratio * ratio);
    const hpfDb = Math.max(-24, 20 * Math.log10(Math.max(1e-4, hpfMag)));

    // Mud cut bell (Q ≈ 1.4, octave-space Gaussian approximation)
    const mudOct = Math.log2(freq / normalized.mudFreqHz);
    const mudDb = normalized.mudCutDb * Math.exp(-3.2 * mudOct * mudOct);

    // Presence bell (Q ≈ 1.1)
    const presOct = Math.log2(freq / normalized.presenceFreqHz);
    const presDb = normalized.presenceGainDb * Math.exp(-2.2 * presOct * presOct);

    // Anti-harshness sibilance guard dip around 6.8 kHz (narrow Q ≈ 2.6)
    const sibOct = Math.log2(freq / SIBILANCE_GUARD_FREQ_HZ);
    const sibDb = sibilanceCutDb * Math.exp(-8.5 * sibOct * sibOct);

    // Air exciter high-shelf transition around airFreqHz
    const airSlope = 1 / (1 + Math.exp(-4.0 * Math.log2(freq / normalized.airFreqHz)));
    const airDb = airShelfDb * airSlope;

    const totalDb = (hpfDb + mudDb + presDb + sibDb + airDb) * normalized.mix;
    points.push(
      Object.freeze({
        frequencyHz: freq,
        gainDb: Number(totalDb.toFixed(2)),
      }),
    );
  }

  return Object.freeze(points);
}

/**
 * Estimates real-time harmonic drive, presence lift, mud reduction, sibilance guard,
 * and spoken-word intelligibility score (0..100).
 */
export function estimateVoiceClarityTelemetry(
  config: Partial<AudioVoiceClarityExciterConfig>,
): Readonly<VoiceClarityTelemetry> {
  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  const active = normalized.enabled && normalized.mix > 0;
  if (!active) {
    return Object.freeze({
      active: false,
      harmonicDrivePct: 0,
      presenceLiftDb: 0,
      mudReductionDb: 0,
      sibilanceGuardDb: 0,
      intelligibilityScore: 50,
    });
  }

  const mix = normalized.mix;
  const harmonicDrivePct = Number((normalized.airExciterPct * mix).toFixed(1));
  const presenceLiftDb = Number((normalized.presenceGainDb * mix).toFixed(2));
  const mudReductionDb = Number((Math.abs(normalized.mudCutDb) * mix).toFixed(2));
  const sibilanceGuardDb = Number(
    ((normalized.sibilanceGuardPct / 100) * 4.5 * mix).toFixed(2),
  );

  // Intelligibility heuristic: rewards mud removal, controlled presence lift (+2..+5 dB),
  // gentle air harmonics, and sibilance protection; penalizes excessive unguarded harshness.
  const hpfBonus = normalized.highPassHz >= 70 && normalized.highPassHz <= 130 ? 8 : 4;
  const mudBonus = Math.min(14, mudReductionDb * 2.4);
  const presenceBonus =
    presenceLiftDb >= 0
      ? Math.min(18, presenceLiftDb * 3.8)
      : Math.max(-10, presenceLiftDb * 3.0);
  const airBonus = Math.min(10, (harmonicDrivePct / 100) * 14);
  const harshnessPenalty =
    presenceLiftDb > 5.5 && sibilanceGuardDb < 1.5
      ? (presenceLiftDb - 5.5) * 3.0
      : 0;
  const sibBonus = Math.min(6, sibilanceGuardDb * 1.4);

  const rawScore = 50 + hpfBonus + mudBonus + presenceBonus + airBonus + sibBonus - harshnessPenalty;
  const intelligibilityScore = Math.round(clampFinite(rawScore, 50, 0, 100));

  return Object.freeze({
    active: true,
    harmonicDrivePct,
    presenceLiftDb,
    mudReductionDb,
    sibilanceGuardDb,
    intelligibilityScore,
  });
}

/**
 * Non-mutating mono Float32Array DSP processor for Voice Clarity, Broadcast Exciter & Presence EQ.
 *
 * Applies high-pass rumble roll-off, mud-band attenuation, vocal presence lift,
 * harmonic air exciter synthesis (`tanh` overtones on >airFreqHz), sibilance guard,
 * parallel dry/wet mix, and a Float32-safe soft ceiling `<= 0.99`.
 *
 * Guarantees exact bit-identical copy when bypassed (`!enabled` or `mix <= 0`).
 */
export function applyAudioVoiceClarityExciterToMono(
  samples: Float32Array,
  sampleRate: number,
  config: Partial<AudioVoiceClarityExciterConfig>,
): Float32Array {
  if (samples.length === 0) {
    return new Float32Array(0);
  }

  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return new Float32Array(samples);
  }

  const sr = normalizeSampleRate(sampleRate);
  const len = samples.length;
  const output = new Float32Array(len);

  // 1-pole filter coefficients for lightweight real-time band splitting
  const hpfCoeff = Math.exp((-2 * Math.PI * normalized.highPassHz) / sr);
  const mudLowCoeff = Math.exp((-2 * Math.PI * (normalized.mudFreqHz * 0.72)) / sr);
  const mudHighCoeff = Math.exp((-2 * Math.PI * (normalized.mudFreqHz * 1.38)) / sr);
  const presLowCoeff = Math.exp((-2 * Math.PI * (normalized.presenceFreqHz * 0.7)) / sr);
  const presHighCoeff = Math.exp((-2 * Math.PI * (normalized.presenceFreqHz * 1.35)) / sr);
  const sibLowCoeff = Math.exp((-2 * Math.PI * 5600) / sr);
  const sibHighCoeff = Math.exp((-2 * Math.PI * 8400) / sr);
  const airCoeff = Math.exp((-2 * Math.PI * normalized.airFreqHz) / sr);

  // Normalize 1-pole difference band-pass peak gain to ~1.0 at center frequency
  const mudNorm = 1 / ((1.38 - 0.72) / (1.38 + 0.72));
  const presNorm = 1 / ((1.35 - 0.7) / (1.35 + 0.7));
  const sibNorm = 1 / ((8400 - 5600) / (8400 + 5600));

  const mudDelta = (dbToGain(normalized.mudCutDb) - 1) * mudNorm;
  const presDelta = (dbToGain(normalized.presenceGainDb) - 1) * presNorm;
  const sibDelta = (dbToGain(-((normalized.sibilanceGuardPct / 100) * 4.5)) - 1) * sibNorm;
  const exciterDrive = 1 + (normalized.airExciterPct / 100) * 3.5;
  const exciterMix = (normalized.airExciterPct / 100) * 0.42;

  const wetMix = normalized.mix;
  const dryMix = 1 - wetMix;

  let lpHpf = 0;
  let lpMudLow = 0;
  let lpMudHigh = 0;
  let lpPresLow = 0;
  let lpPresHigh = 0;
  let lpSibLow = 0;
  let lpSibHigh = 0;
  let lpAir = 0;

  for (let i = 0; i < len; i += 1) {
    const raw = samples[i];
    const dry = Number.isFinite(raw) ? raw : 0;

    // High-pass rumble removal
    lpHpf = hpfCoeff * lpHpf + (1 - hpfCoeff) * dry;
    const hp = dry - lpHpf;

    // Band-pass extractions via difference of 1-pole low-pass filters
    lpMudLow = mudLowCoeff * lpMudLow + (1 - mudLowCoeff) * hp;
    lpMudHigh = mudHighCoeff * lpMudHigh + (1 - mudHighCoeff) * hp;
    const mudBand = lpMudHigh - lpMudLow;

    lpPresLow = presLowCoeff * lpPresLow + (1 - presLowCoeff) * hp;
    lpPresHigh = presHighCoeff * lpPresHigh + (1 - presHighCoeff) * hp;
    const presBand = lpPresHigh - lpPresLow;

    lpSibLow = sibLowCoeff * lpSibLow + (1 - sibLowCoeff) * hp;
    lpSibHigh = sibHighCoeff * lpSibHigh + (1 - sibHighCoeff) * hp;
    const sibBand = lpSibHigh - lpSibLow;

    // High-frequency air band + soft harmonic saturation exciter
    lpAir = airCoeff * lpAir + (1 - airCoeff) * hp;
    const airBand = hp - lpAir;
    const excitedAir =
      exciterMix > 0 ? Math.tanh(airBand * exciterDrive) * exciterMix : 0;

    const wet =
      hp +
      mudBand * mudDelta +
      presBand * presDelta +
      sibBand * sibDelta +
      excitedAir;

    const blended = dry * dryMix + wet * wetMix;
    output[i] = softCeilingSample(blended);
  }

  return output;
}

/**
 * Pure deterministic FFmpeg audio filtergraph builder:
 * `highpass`, `equalizer` (mud cut + presence lift + sibilance guard), `aexciter` / `treble`,
 * and `alimiter` safety ceiling. Returns `''` when bypassed.
 */
export function buildAudioVoiceClarityExciterFiltergraph(
  config: Partial<AudioVoiceClarityExciterConfig>,
): string {
  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return '';
  }

  const mix = normalized.mix;
  const parts: string[] = [];

  const hpf = Math.round(normalized.highPassHz);
  parts.push(`highpass=f=${hpf}:p=2`);

  const mudGain = Number((normalized.mudCutDb * mix).toFixed(2));
  if (Math.abs(mudGain) >= 0.05) {
    parts.push(`equalizer=f=${Math.round(normalized.mudFreqHz)}:t=q:w=1.4:g=${mudGain}`);
  }

  const presGain = Number((normalized.presenceGainDb * mix).toFixed(2));
  if (Math.abs(presGain) >= 0.05) {
    parts.push(`equalizer=f=${Math.round(normalized.presenceFreqHz)}:t=q:w=1.1:g=${presGain}`);
  }

  const sibCut = Number((-((normalized.sibilanceGuardPct / 100) * 4.5) * mix).toFixed(2));
  if (Math.abs(sibCut) >= 0.05) {
    parts.push(`equalizer=f=${SIBILANCE_GUARD_FREQ_HZ}:t=q:w=2.6:g=${sibCut}`);
  }

  const airAmount = Number(((normalized.airExciterPct / 100) * mix).toFixed(2));
  if (airAmount > 0) {
    const airFreq = Math.round(normalized.airFreqHz);
    const trebleGain = Number((airAmount * 4.0).toFixed(2));
    const drive = Number((1 + airAmount * 3.0).toFixed(2));
    parts.push(`aexciter=amount=${airAmount}:drive=${drive}:blend=0:freq=${airFreq}:ceil=16000`);
    parts.push(`treble=g=${trebleGain}:f=${airFreq}:w=0.7`);
  }

  parts.push('alimiter=limit=0.95:attack=5:release=50');
  return parts.join(',');
}

/**
 * Derives deterministic Web Audio API filter chain parameters (`BiquadFilterNode` stages,
 * harmonic exciter drive/wet gain, and parallel dry/wet mix).
 */
export function deriveWebAudioVoiceClarityChain(
  config: Partial<AudioVoiceClarityExciterConfig>,
): Readonly<WebAudioVoiceClarityChainParams> {
  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  const bypassed = !normalized.enabled || normalized.mix <= 0;
  const airShelfGain = bypassed ? 0 : Number(((normalized.airExciterPct / 100) * 4.5).toFixed(2));
  const sibGain = bypassed ? 0 : Number((-((normalized.sibilanceGuardPct / 100) * 4.5)).toFixed(2));

  return Object.freeze({
    bypassed,
    highPass: Object.freeze({
      type: 'highpass' as const,
      frequency: Math.round(normalized.highPassHz),
      Q: 0.707,
      gain: 0,
    }),
    mudCut: Object.freeze({
      type: 'peaking' as const,
      frequency: Math.round(normalized.mudFreqHz),
      Q: 1.4,
      gain: bypassed ? 0 : Number(normalized.mudCutDb.toFixed(2)),
    }),
    presenceBell: Object.freeze({
      type: 'peaking' as const,
      frequency: Math.round(normalized.presenceFreqHz),
      Q: 1.1,
      gain: bypassed ? 0 : Number(normalized.presenceGainDb.toFixed(2)),
    }),
    sibilanceGuard: Object.freeze({
      type: 'peaking' as const,
      frequency: SIBILANCE_GUARD_FREQ_HZ,
      Q: 2.6,
      gain: sibGain,
    }),
    airShelf: Object.freeze({
      type: 'highshelf' as const,
      frequency: Math.round(normalized.airFreqHz),
      Q: 0.7,
      gain: airShelfGain,
    }),
    exciterDrive: bypassed ? 0 : Number((1 + (normalized.airExciterPct / 100) * 3.5).toFixed(2)),
    exciterWetGain: bypassed ? 0 : Number(((normalized.airExciterPct / 100) * 0.42).toFixed(3)),
    dryGain: bypassed ? 1 : Number((1 - normalized.mix).toFixed(3)),
    wetGain: bypassed ? 0 : Number(normalized.mix.toFixed(3)),
  });
}

/**
 * Concise human-readable status readout for the Voice Clarity, Broadcast Exciter & Dynamic Presence EQ engine.
 */
export function summarizeAudioVoiceClarityExciterConfig(
  config: Partial<AudioVoiceClarityExciterConfig>,
): string {
  const normalized = normalizeAudioVoiceClarityExciterConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return 'Bypass (no voice clarity exciter)';
  }

  const telemetry = estimateVoiceClarityTelemetry(normalized);
  const modeLabel = getModeLabel(normalized.mode);
  const presSign = normalized.presenceGainDb >= 0 ? '+' : '';
  const presLabel = `Pres ${presSign}${normalized.presenceGainDb.toFixed(1)} dB`;
  const mudLabel = `Mud ${normalized.mudCutDb.toFixed(1)} dB`;
  const airLabel = `Air ${Math.round(normalized.airExciterPct)}%`;
  const clarityLabel = `Clarity ${telemetry.intelligibilityScore}/100`;
  const mixPct = `${Math.round(normalized.mix * 100)}% mix`;
  return `${modeLabel} · ${presLabel} · ${mudLabel} · ${airLabel} · ${clarityLabel} · ${mixPct}`;
}

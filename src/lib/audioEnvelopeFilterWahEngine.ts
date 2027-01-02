/**
 * Pro-NLE Phase 97 — Pure Zero-Dependency Audio Stereo Auto-Wah, Envelope Filter &
 * Dynamic Resonance Sweeper Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deterministic RMS/peak envelope follower + sinusoidal LFO + Chamberlin SVF (zero Math.random())
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization, cutoff < 0.42 * sampleRate, soft ceiling (<= 0.99)
 */

export type AudioEnvelopeFilterWahMode =
  | 'funk-auto-wah'
  | 'vocal-bandpass-sweep'
  | 'sub-bass-lowpass-env'
  | 'lfo-resonant-morph';

export type AudioEnvelopeFilterWahPresetId =
  | 'classic-funk-envelope'
  | 'warm-synth-lowpass'
  | 'talking-vocal-wah'
  | 'slow-ambient-sweep';

export interface AudioEnvelopeFilterWahConfig {
  readonly enabled: boolean;
  readonly mode: AudioEnvelopeFilterWahMode;
  /** Envelope / modulation sweep sensitivity (0..100). */
  readonly sensitivity: number;
  /** Base filter cutoff frequency in Hz (100..2500). */
  readonly baseFreqHz: number;
  /** Resonant Q factor (0.7..12). */
  readonly resonanceQ: number;
  /** Envelope follower attack time in ms (1..100). */
  readonly attackMs: number;
  /** Envelope follower release time in ms (20..500). */
  readonly releaseMs: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioEnvelopeFilterWahPreset {
  readonly id: AudioEnvelopeFilterWahPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioEnvelopeFilterWahConfig>;
}

export interface AudioEnvelopeFilterWahTelemetry {
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly estimatedPeakCutoffHz: number;
  readonly envelopeActivityPct: number;
  readonly activeMode: AudioEnvelopeFilterWahMode;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioEnvelopeFilterWahStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioEnvelopeFilterWahConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioEnvelopeFilterWahTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_SENSITIVITY = 0;
const MAX_SENSITIVITY = 100;
const MIN_BASE_FREQ_HZ = 100;
const MAX_BASE_FREQ_HZ = 2500;
const MIN_RESONANCE_Q = 0.7;
const MAX_RESONANCE_Q = 12;
const MIN_ATTACK_MS = 1;
const MAX_ATTACK_MS = 100;
const MIN_RELEASE_MS = 20;
const MAX_RELEASE_MS = 500;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const MAX_CUTOFF_NYQUIST_RATIO = 0.415;
const TWO_PI = 2 * Math.PI;

export const AUDIO_ENVELOPE_FILTER_WAH_MODES: readonly AudioEnvelopeFilterWahMode[] = Object.freeze([
  'funk-auto-wah',
  'vocal-bandpass-sweep',
  'sub-bass-lowpass-env',
  'lfo-resonant-morph',
]);

export const DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG: Readonly<AudioEnvelopeFilterWahConfig> =
  Object.freeze({
    enabled: false,
    mode: 'funk-auto-wah',
    sensitivity: 65,
    baseFreqHz: 420,
    resonanceQ: 4.2,
    attackMs: 12,
    releaseMs: 140,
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
  const compressed = SOFT_KNEE_START + range * Math.tanh(excess / range);
  const clamped = compressed > SOFT_CEILING ? SOFT_CEILING : compressed;
  return sample < 0 ? -clamped : clamped;
}

export function normalizeAudioEnvelopeFilterWahMode(mode: unknown): AudioEnvelopeFilterWahMode {
  switch (mode) {
    case 'funk-auto-wah':
      return 'funk-auto-wah';
    case 'vocal-bandpass-sweep':
      return 'vocal-bandpass-sweep';
    case 'sub-bass-lowpass-env':
      return 'sub-bass-lowpass-env';
    case 'lfo-resonant-morph':
      return 'lfo-resonant-morph';
    default:
      return DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.mode;
  }
}

export function getAudioEnvelopeFilterWahModeLabel(mode: AudioEnvelopeFilterWahMode): string {
  switch (mode) {
    case 'funk-auto-wah':
      return 'Funk Auto-Wah';
    case 'vocal-bandpass-sweep':
      return 'Vocal Bandpass Sweep';
    case 'sub-bass-lowpass-env':
      return 'Sub-Bass Low-Pass Env';
    case 'lfo-resonant-morph':
      return 'LFO Resonant Morph';
    default:
      return 'Funk Auto-Wah';
  }
}

export function normalizeAudioEnvelopeFilterWahConfig(
  input?: Partial<AudioEnvelopeFilterWahConfig> | null,
): Readonly<AudioEnvelopeFilterWahConfig> {
  if (!input || typeof input !== 'object') {
    return DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeAudioEnvelopeFilterWahMode(input.mode);
  const sensitivity = Math.round(
    clampFinite(
      input.sensitivity,
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.sensitivity,
      MIN_SENSITIVITY,
      MAX_SENSITIVITY,
    ),
  );
  const baseFreqHz = Math.round(
    clampFinite(
      input.baseFreqHz,
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.baseFreqHz,
      MIN_BASE_FREQ_HZ,
      MAX_BASE_FREQ_HZ,
    ),
  );
  const resonanceQ = roundTo(
    clampFinite(
      input.resonanceQ,
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.resonanceQ,
      MIN_RESONANCE_Q,
      MAX_RESONANCE_Q,
    ),
    2,
  );
  const attackMs = Math.round(
    clampFinite(
      input.attackMs,
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.attackMs,
      MIN_ATTACK_MS,
      MAX_ATTACK_MS,
    ),
  );
  const releaseMs = Math.round(
    clampFinite(
      input.releaseMs,
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.releaseMs,
      MIN_RELEASE_MS,
      MAX_RELEASE_MS,
    ),
  );
  const mix = Math.round(
    clampFinite(input.mix, DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.mix, MIN_MIX, MAX_MIX),
  );

  return Object.freeze({
    enabled,
    mode,
    sensitivity,
    baseFreqHz,
    resonanceQ,
    attackMs,
    releaseMs,
    mix,
  });
}

export function createBypassAudioEnvelopeFilterWahConfig(): Readonly<AudioEnvelopeFilterWahConfig> {
  return DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG;
}

export const AUDIO_ENVELOPE_FILTER_WAH_PRESETS: readonly Readonly<AudioEnvelopeFilterWahPreset>[] =
  Object.freeze([
    Object.freeze({
      id: 'classic-funk-envelope' as const,
      label: 'Classic Funk Envelope',
      description:
        'Snappy 75% envelope sensitivity and resonant bandpass sweep for rhythm guitar, clavinet, and percussive leads.',
      config: Object.freeze({
        enabled: true,
        mode: 'funk-auto-wah' as const,
        sensitivity: 75,
        baseFreqHz: 380,
        resonanceQ: 5.5,
        attackMs: 8,
        releaseMs: 120,
        mix: 85,
      }),
    }),
    Object.freeze({
      id: 'warm-synth-lowpass' as const,
      label: 'Warm Synth Low-Pass',
      description:
        'Lush analog-style low-pass envelope sweep with smooth 220 Hz floor and warm 3.8 Q resonance for bass and pads.',
      config: Object.freeze({
        enabled: true,
        mode: 'sub-bass-lowpass-env' as const,
        sensitivity: 68,
        baseFreqHz: 220,
        resonanceQ: 3.8,
        attackMs: 18,
        releaseMs: 240,
        mix: 80,
      }),
    }),
    Object.freeze({
      id: 'talking-vocal-wah' as const,
      label: 'Talking Vocal Wah',
      description:
        'Formant-focused midrange bandpass sweep (650 Hz base, Q 6.4) adding expressive vowel-like motion to vocals and synths.',
      config: Object.freeze({
        enabled: true,
        mode: 'vocal-bandpass-sweep' as const,
        sensitivity: 72,
        baseFreqHz: 650,
        resonanceQ: 6.4,
        attackMs: 10,
        releaseMs: 160,
        mix: 75,
      }),
    }),
    Object.freeze({
      id: 'slow-ambient-sweep' as const,
      label: 'Slow Ambient Sweep',
      description:
        'Hypnotic sinusoidal LFO resonant morph blending low-pass and bandpass sweeps across stereo channels.',
      config: Object.freeze({
        enabled: true,
        mode: 'lfo-resonant-morph' as const,
        sensitivity: 60,
        baseFreqHz: 520,
        resonanceQ: 4.5,
        attackMs: 35,
        releaseMs: 360,
        mix: 70,
      }),
    }),
  ]);

export const AUDIO_ENVELOPE_FILTER_WAH_PRESET_MAP: ReadonlyMap<
  AudioEnvelopeFilterWahPresetId,
  Readonly<AudioEnvelopeFilterWahPreset>
> = new Map<AudioEnvelopeFilterWahPresetId, Readonly<AudioEnvelopeFilterWahPreset>>(
  AUDIO_ENVELOPE_FILTER_WAH_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioEnvelopeFilterWahPresetById(
  id: unknown,
): Readonly<AudioEnvelopeFilterWahPreset> | null {
  if (typeof id !== 'string') return null;
  switch (id) {
    case 'classic-funk-envelope':
    case 'warm-synth-lowpass':
    case 'talking-vocal-wah':
    case 'slow-ambient-sweep':
      return AUDIO_ENVELOPE_FILTER_WAH_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

function isBypassedConfig(config: Readonly<AudioEnvelopeFilterWahConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

interface ModeDspProfile {
  readonly sweepOctaves: number;
  readonly lfoRateHz: number;
  readonly lpWeight: number;
  readonly bpWeight: number;
  readonly hpWeight: number;
  readonly outputMakeup: number;
}

function getModeDspProfile(mode: AudioEnvelopeFilterWahMode): ModeDspProfile {
  switch (mode) {
    case 'funk-auto-wah':
      return {
        sweepOctaves: 3.2,
        lfoRateHz: 0,
        lpWeight: 0.25,
        bpWeight: 0.85,
        hpWeight: 0.0,
        outputMakeup: 1.15,
      };
    case 'vocal-bandpass-sweep':
      return {
        sweepOctaves: 2.6,
        lfoRateHz: 0,
        lpWeight: 0.1,
        bpWeight: 0.95,
        hpWeight: 0.1,
        outputMakeup: 1.2,
      };
    case 'sub-bass-lowpass-env':
      return {
        sweepOctaves: 3.5,
        lfoRateHz: 0,
        lpWeight: 0.95,
        bpWeight: 0.15,
        hpWeight: 0.0,
        outputMakeup: 1.0,
      };
    case 'lfo-resonant-morph':
      return {
        sweepOctaves: 2.8,
        lfoRateHz: 0.65,
        lpWeight: 0.55,
        bpWeight: 0.55,
        hpWeight: 0.08,
        outputMakeup: 1.05,
      };
    default:
      return {
        sweepOctaves: 3.2,
        lfoRateHz: 0,
        lpWeight: 0.25,
        bpWeight: 0.85,
        hpWeight: 0.0,
        outputMakeup: 1.15,
      };
  }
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

export function processAudioEnvelopeFilterWahStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioEnvelopeFilterWahConfig> | null,
): Readonly<AudioEnvelopeFilterWahStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = normalizeAudioEnvelopeFilterWahConfig(inputConfig);
  const frameCount = Math.min(left.length, right.length);
  const bypassed = isBypassedConfig(config);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const inStats = computeSignalStats(left, right, frameCount);
    const telemetry: Readonly<AudioEnvelopeFilterWahTelemetry> = Object.freeze({
      inputPeakDbfs: roundTo(linearToDb(inStats.peak), 2),
      outputPeakDbfs: roundTo(linearToDb(inStats.peak), 2),
      inputRmsDbfs: roundTo(linearToDb(inStats.rms), 2),
      outputRmsDbfs: roundTo(linearToDb(inStats.rms), 2),
      estimatedPeakCutoffHz: config.baseFreqHz,
      envelopeActivityPct: 0,
      activeMode: config.mode,
      ceilingSafe: inStats.peak <= 0.99,
      bypassed: true,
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
  const sensNorm = config.sensitivity / 100;
  const maxSafeCutoffHz = Math.max(MIN_BASE_FREQ_HZ, safeSampleRate * MAX_CUTOFF_NYQUIST_RATIO);

  // Attack / release coefficients for deterministic envelope follower
  const attackCoeff = Math.exp(-1 / Math.max(1, (config.attackMs / 1000) * safeSampleRate));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (config.releaseMs / 1000) * safeSampleRate));
  const rmsAlpha = 1 - Math.exp(-1 / Math.max(1, 0.005 * safeSampleRate));

  // Chamberlin SVF damping: bounded away from self-oscillation blowup at high cutoff/Q
  const baseDamp = 1 / config.resonanceQ;
  // LFO rate scales subtly with sensitivity for lfo-resonant-morph
  const lfoRateHz = profile.lfoRateHz * (0.5 + sensNorm * 1.5);

  let env = 0;
  let rmsSq = 0;
  let peakCutoffHz = Math.min(config.baseFreqHz, maxSafeCutoffHz);
  let envSum = 0;

  // Independent Chamberlin SVF states for L and R channels
  let lpL = 0;
  let bpL = 0;
  let lpR = 0;
  let bpR = 0;

  // 2x oversampled Chamberlin SVF sub-step guarantees unconditional stability up to 0.415 * fs
  const osSampleRate = safeSampleRate * 2;

  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    // Stereo-linked RMS + peak hybrid detector for tight, musical envelope tracking
    const instPeak = Math.max(Math.abs(inL), Math.abs(inR));
    const instPower = 0.5 * (inL * inL + inR * inR);
    rmsSq += rmsAlpha * (instPower - rmsSq);
    const detector = Math.min(1, 0.65 * instPeak + 0.35 * Math.sqrt(Math.max(0, rmsSq)));

    if (detector > env) {
      env = attackCoeff * env + (1 - attackCoeff) * detector;
    } else {
      env = releaseCoeff * env + (1 - releaseCoeff) * detector;
    }

    let modValue = Math.min(1, env * (0.6 + sensNorm * 2.4));
    if (config.mode === 'lfo-resonant-morph') {
      const lfoPhase = TWO_PI * lfoRateHz * (i / safeSampleRate);
      const lfoUni = 0.5 * (1 + Math.sin(lfoPhase));
      modValue = Math.min(1, 0.65 * lfoUni * (0.35 + 0.65 * sensNorm) + 0.35 * modValue);
    }

    envSum += modValue;

    const targetCutoff = config.baseFreqHz * Math.pow(2, modValue * profile.sweepOctaves);
    const clampedCutoff = Math.min(maxSafeCutoffHz, Math.max(MIN_BASE_FREQ_HZ, targetCutoff));
    if (clampedCutoff > peakCutoffHz) {
      peakCutoffHz = clampedCutoff;
    }

    const f = Math.min(1.15, 2 * Math.sin((Math.PI * clampedCutoff) / osSampleRate));
    const safeDamp = Math.max(baseDamp, f * 0.48 + 0.08);

    // 2x oversampled Chamberlin SVF step (Left)
    let hpL = 0;
    for (let s = 0; s < 2; s += 1) {
      lpL += f * bpL;
      hpL = inL - lpL - safeDamp * bpL;
      bpL += f * hpL;
      if (!Number.isFinite(lpL) || !Number.isFinite(bpL)) {
        lpL = 0;
        bpL = 0;
        hpL = 0;
      }
    }

    // 2x oversampled Chamberlin SVF step (Right)
    let hpR = 0;
    for (let s = 0; s < 2; s += 1) {
      lpR += f * bpR;
      hpR = inR - lpR - safeDamp * bpR;
      bpR += f * hpR;
      if (!Number.isFinite(lpR) || !Number.isFinite(bpR)) {
        lpR = 0;
        bpR = 0;
        hpR = 0;
      }
    }

    // Mode-specific morphing across LP / BP / HP outputs
    const morphTilt = config.mode === 'lfo-resonant-morph' ? modValue : 0.5;
    const lpW = config.mode === 'lfo-resonant-morph' ? 1 - morphTilt * 0.7 : profile.lpWeight;
    const bpW = config.mode === 'lfo-resonant-morph' ? 0.3 + morphTilt * 0.7 : profile.bpWeight;

    const wetL = (lpL * lpW + bpL * bpW + hpL * profile.hpWeight) * profile.outputMakeup;
    const wetR = (lpR * lpW + bpR * bpW + hpR * profile.hpWeight) * profile.outputMakeup;

    outLeft[i] = softLimitSample(inL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(inR * dryMix + wetR * wetMix);
  }

  const inStats = computeSignalStats(left, right, frameCount);
  const outStats = computeSignalStats(outLeft, outRight, frameCount);
  const avgEnvPct = frameCount > 0 ? Math.min(100, (envSum / frameCount) * 100) : 0;

  const telemetry: Readonly<AudioEnvelopeFilterWahTelemetry> = Object.freeze({
    inputPeakDbfs: roundTo(linearToDb(inStats.peak), 2),
    outputPeakDbfs: roundTo(linearToDb(outStats.peak), 2),
    inputRmsDbfs: roundTo(linearToDb(inStats.rms), 2),
    outputRmsDbfs: roundTo(linearToDb(outStats.rms), 2),
    estimatedPeakCutoffHz: Math.round(peakCutoffHz),
    envelopeActivityPct: roundTo(avgEnvPct, 1),
    activeMode: config.mode,
    ceilingSafe: outStats.peak <= 0.99,
    bypassed: false,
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

export function analyzeAudioEnvelopeFilterWahTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioEnvelopeFilterWahConfig> | null,
): Readonly<AudioEnvelopeFilterWahTelemetry> {
  const result = processAudioEnvelopeFilterWahStereo(left, right, sampleRate, inputConfig);
  return result.telemetry;
}

export function buildAudioEnvelopeFilterWahFiltergraph(
  inputConfig?: Partial<AudioEnvelopeFilterWahConfig> | null,
): string {
  const config = normalizeAudioEnvelopeFilterWahConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const profile = getModeDspProfile(config.mode);
  const sensScale = 0.5 + (config.sensitivity / 100) * 0.75;
  const centerHz = Math.round(
    Math.min(16000, Math.max(MIN_BASE_FREQ_HZ, config.baseFreqHz * Math.pow(2, profile.sweepOctaves * 0.35 * sensScale))),
  );
  const qVal = roundTo(config.resonanceQ, 2);
  const wetRatio = roundTo(config.mix / 100, 2);
  const parts: string[] = [];

  switch (config.mode) {
    case 'sub-bass-lowpass-env':
      parts.push(`lowpass=f=${centerHz}:width_type=q:w=${qVal}:m=${wetRatio}`);
      break;
    case 'vocal-bandpass-sweep':
      parts.push(`bandpass=f=${centerHz}:width_type=q:w=${qVal}:csg=1:m=${wetRatio}`);
      break;
    case 'lfo-resonant-morph':
      parts.push(`bandpass=f=${centerHz}:width_type=q:w=${qVal}:m=${wetRatio}`);
      parts.push(`lowpass=f=${Math.min(18000, Math.round(centerHz * 2.2))}:width_type=q:w=1.0`);
      break;
    case 'funk-auto-wah':
    default:
      parts.push(`bandpass=f=${centerHz}:width_type=q:w=${qVal}:m=${wetRatio}`);
      break;
  }

  parts.push('alimiter=limit=0.99:level=false');
  return parts.join(',');
}

export function summarizeAudioEnvelopeFilterWahConfig(
  inputConfig?: Partial<AudioEnvelopeFilterWahConfig> | null,
): string {
  const config = normalizeAudioEnvelopeFilterWahConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry stereo signal)';
  }
  const modeLabel = getAudioEnvelopeFilterWahModeLabel(config.mode);
  return `${modeLabel} · ${config.baseFreqHz} Hz · Q ${config.resonanceQ} · Sens ${config.sensitivity}% · Env ${config.attackMs}/${config.releaseMs} ms · Mix ${config.mix}%`;
}

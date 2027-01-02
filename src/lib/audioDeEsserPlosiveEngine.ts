/**
 * Pure, zero-dependency, deeply frozen Audio De-Esser, Plosive Guard & Sibilance Control Engine.
 *
 * Capabilities:
 * - Split-band and wideband sibilance detector & dynamic attenuation (center frequency Hz,
 *   bandwidth Q, threshold dB, max reduction dB, attack/release ms) using RBJ biquad bandpass sidechain
 * - Sub-bass plosive / pop guard detector & transient clamp (cutoff Hz, pop threshold dB,
 *   clamp attenuation dB) isolating low-frequency P/B/T bursts without thinning speech warmth
 * - Air-shelf recovery (high-shelf biquad above 10 kHz) to restore natural vocal sheen
 * - Parallel wet/dry mix (`0..100%`) and soft-knee safety ceiling (`<= 0.99` linear peak)
 * - Deterministic analysis summary (`peakSibilanceReductionDb`, `plosiveEventsClamped`,
 *   `estimatedSibilanceIndex`, input/output RMS & peak dBFS) + pure `Float32Array` buffer processing
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookup uses `ReadonlyMap` (`AUDIO_DEESSER_PLOSIVE_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input and PCM sample is validated via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and results
 *   are deeply frozen via `Object.freeze`.
 */

export type AudioDeEsserMode = 'split-band' | 'wideband';

export type AudioDeEsserPlosivePresetId =
  | 'broadcast-voice'
  | 'podcast-close-mic'
  | 'harsh-sibilance'
  | 'subtle-air-polish';

export interface AudioDeEsserPlosiveConfig {
  readonly enabled: boolean;
  /** Sibilance attenuation topology: split-band (band-only ducking) or wideband (full-band ducking). */
  readonly mode: AudioDeEsserMode;
  /** Sibilance detector center frequency in Hz (`3000..11000`). */
  readonly centerFreqHz: number;
  /** Sibilance detector bandpass Q factor (`0.6..6.0`). */
  readonly bandwidthQ: number;
  /** Sibilance detector threshold in dBFS (`-48..-6`). */
  readonly thresholdDb: number;
  /** Maximum sibilance attenuation in dB (`0..24`). */
  readonly maxReductionDb: number;
  /** Sibilance detector attack time in ms (`0.2..25`). */
  readonly attackMs: number;
  /** Sibilance detector release time in ms (`10..250`). */
  readonly releaseMs: number;
  /** Enable sub-bass plosive / pop guard transient clamp. */
  readonly plosiveGuardEnabled: boolean;
  /** Sub-bass plosive high-pass / detector cutoff frequency in Hz (`50..220`). */
  readonly plosiveCutoffHz: number;
  /** Plosive transient detector threshold in dBFS (`-42..-3`). */
  readonly plosiveThresholdDb: number;
  /** Maximum sub-bass plosive clamp attenuation in dB (`0..24`). */
  readonly plosiveClampDb: number;
  /** High-shelf air recovery boost in dB (`0..6`). */
  readonly airShelfRecoveryDb: number;
  /** Soft safety ceiling in linear amplitude (`0.5..0.99`, strictly `<= 0.99`). */
  readonly ceilingLinear: number;
  /** Parallel wet/dry blend (`0..100%`). */
  readonly mix: number;
}

export interface AudioDeEsserPlosivePreset {
  readonly id: AudioDeEsserPlosivePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDeEsserPlosiveConfig>;
}

export interface AudioDeEsserPlosiveAnalysis {
  /** Peak sibilance gain reduction applied (`<= 0 dB`, e.g. `-7.4`). */
  readonly peakSibilanceReductionDb: number;
  /** Count of distinct sub-bass plosive / pop burst events clamped. */
  readonly plosiveEventsClamped: number;
  /** Normalized sibilance energy index (`0..100`) estimated from sidechain vs broadband RMS. */
  readonly estimatedSibilanceIndex: number;
  /** Input peak linear amplitude (`0..inf` finite). */
  readonly peakBefore: number;
  /** Output peak linear amplitude (`<= 0.99` when processed). */
  readonly peakAfter: number;
  readonly rmsBeforeDbfs: number;
  readonly rmsAfterDbfs: number;
  readonly statusText: string;
}

export interface AudioDeEsserPlosiveBufferResult {
  readonly output: Float32Array;
  readonly analysis: Readonly<AudioDeEsserPlosiveAnalysis>;
}

export interface AudioDeEsserPlosiveStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly analysis: Readonly<AudioDeEsserPlosiveAnalysis>;
}

export const AUDIO_DEESSER_MIN_CENTER_HZ = 3000;
export const AUDIO_DEESSER_MAX_CENTER_HZ = 11000;
export const AUDIO_DEESSER_MIN_Q = 0.6;
export const AUDIO_DEESSER_MAX_Q = 6.0;
export const AUDIO_DEESSER_MIN_THRESHOLD_DB = -48;
export const AUDIO_DEESSER_MAX_THRESHOLD_DB = -6;
export const AUDIO_DEESSER_MIN_MAX_REDUCTION_DB = 0;
export const AUDIO_DEESSER_MAX_MAX_REDUCTION_DB = 24;
export const AUDIO_DEESSER_MIN_ATTACK_MS = 0.2;
export const AUDIO_DEESSER_MAX_ATTACK_MS = 25;
export const AUDIO_DEESSER_MIN_RELEASE_MS = 10;
export const AUDIO_DEESSER_MAX_RELEASE_MS = 250;
export const AUDIO_DEESSER_MIN_PLOSIVE_CUTOFF_HZ = 50;
export const AUDIO_DEESSER_MAX_PLOSIVE_CUTOFF_HZ = 220;
export const AUDIO_DEESSER_MIN_PLOSIVE_THRESHOLD_DB = -42;
export const AUDIO_DEESSER_MAX_PLOSIVE_THRESHOLD_DB = -3;
export const AUDIO_DEESSER_MIN_PLOSIVE_CLAMP_DB = 0;
export const AUDIO_DEESSER_MAX_PLOSIVE_CLAMP_DB = 24;
export const AUDIO_DEESSER_MIN_AIR_RECOVERY_DB = 0;
export const AUDIO_DEESSER_MAX_AIR_RECOVERY_DB = 6;
export const AUDIO_DEESSER_MIN_CEILING_LINEAR = 0.5;
export const AUDIO_DEESSER_MAX_CEILING_LINEAR = 0.99;
export const AUDIO_DEESSER_MIN_MIX = 0;
export const AUDIO_DEESSER_MAX_MIX = 100;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const EPSILON = 1e-6;
// Float32-safe ceiling so Float32Array storage never rounds above 0.99 (Math.fround(0.99) > 0.99)
const FLOAT32_SAFE_MAX_CEILING = 0.9899999;

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

function createBiquadState(): BiquadState {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

function stepBiquad(sample: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * sample + c.b1 * s.x1 + c.b2 * s.x2 - c.a1 * s.y1 - c.a2 * s.y2;
  const safeY = Number.isFinite(y) ? y : 0;
  s.x2 = s.x1;
  s.x1 = sample;
  s.y2 = s.y1;
  s.y1 = safeY;
  return safeY;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return Object.is(value, -0) ? 0 : value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function normalizeSampleRate(sampleRate: number): number {
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate)) {
    return 48000;
  }
  if (sampleRate < MIN_SAMPLE_RATE) return MIN_SAMPLE_RATE;
  if (sampleRate > MAX_SAMPLE_RATE) return MAX_SAMPLE_RATE;
  return sampleRate;
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) {
    return MIN_DBFS;
  }
  const db = 20 * Math.log10(linear);
  return Math.max(MIN_DBFS, roundTo(db, 1));
}

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
}

function normalizeMode(mode: unknown, fallback: AudioDeEsserMode): AudioDeEsserMode {
  switch (mode) {
    case 'split-band':
    case 'wideband':
      return mode;
    default:
      return fallback;
  }
}

function computeBandpassCoeffs(centerHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(20, Math.min(nyquist, centerHz));
  const safeQ = Math.max(AUDIO_DEESSER_MIN_Q, Math.min(AUDIO_DEESSER_MAX_Q, q));
  const omega = (2 * Math.PI * fc) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * safeQ);
  const a0 = 1 + alpha;
  // Constant 0 dB peak gain bandpass (RBJ Audio EQ Cookbook)
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function computeLowpassCoeffs(cutoffHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(20, Math.min(nyquist, cutoffHz));
  const omega = (2 * Math.PI * fc) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Math.max(0.5, q));
  const a0 = 1 + alpha;
  return {
    b0: ((1 - cosW) * 0.5) / a0,
    b1: (1 - cosW) / a0,
    b2: ((1 - cosW) * 0.5) / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function computeHighpassCoeffs(cutoffHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(20, Math.min(nyquist, cutoffHz));
  const omega = (2 * Math.PI * fc) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Math.max(0.5, q));
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cosW) * 0.5) / a0,
    b1: -(1 + cosW) / a0,
    b2: ((1 + cosW) * 0.5) / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function computeHighShelfCoeffs(freqHz: number, gainDb: number, sampleRate: number): BiquadCoeffs {
  if (!Number.isFinite(gainDb) || Math.abs(gainDb) < 0.05) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(1000, Math.min(nyquist, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const omega = (2 * Math.PI * fc) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const slope = 0.85;
  const alpha = (sinW / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 - (A - 1) * cosW + twoSqrtAAlpha;
  return {
    b0: (A * (A + 1 + (A - 1) * cosW + twoSqrtAAlpha)) / a0,
    b1: (-2 * A * (A - 1 + (A + 1) * cosW)) / a0,
    b2: (A * (A + 1 + (A - 1) * cosW - twoSqrtAAlpha)) / a0,
    a1: (2 * (A - 1 - (A + 1) * cosW)) / a0,
    a2: (A + 1 - (A - 1) * cosW - twoSqrtAAlpha) / a0,
  };
}

function applySoftSafetyCeiling(sample: number, ceilingLinear: number): number {
  if (!Number.isFinite(sample)) return 0;
  const safeCeiling = Math.min(
    FLOAT32_SAFE_MAX_CEILING,
    Math.max(AUDIO_DEESSER_MIN_CEILING_LINEAR, ceilingLinear),
  );
  const knee = safeCeiling * 0.91;
  const absVal = Math.abs(sample);
  let y = sample;
  if (absVal > knee) {
    const headroom = Math.max(1e-4, safeCeiling - knee);
    const limited = knee + headroom * Math.tanh((absVal - knee) / headroom);
    y = sample < 0 ? -limited : limited;
  }
  if (y > safeCeiling) y = safeCeiling;
  else if (y < -safeCeiling) y = -safeCeiling;
  return Object.is(y, -0) ? 0 : y;
}

function computeBufferStats(
  buffer: Float32Array,
  len: number,
): { peak: number; rms: number; rmsDbfs: number } {
  if (len <= 0) {
    return { peak: 0, rms: 0, rmsDbfs: MIN_DBFS };
  }
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const s = sanitizeSample(buffer[i]);
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / len);
  return {
    peak: roundTo(peak, 4),
    rms: roundTo(rms, 4),
    rmsDbfs: linearToDbfs(rms),
  };
}

const DEFAULT_ACTIVE_CONFIG: Readonly<AudioDeEsserPlosiveConfig> = Object.freeze({
  enabled: true,
  mode: 'split-band',
  centerFreqHz: 6800,
  bandwidthQ: 2.2,
  thresholdDb: -24,
  maxReductionDb: 9,
  attackMs: 1.5,
  releaseMs: 55,
  plosiveGuardEnabled: true,
  plosiveCutoffHz: 110,
  plosiveThresholdDb: -18,
  plosiveClampDb: 12,
  airShelfRecoveryDb: 1.5,
  ceilingLinear: 0.98,
  mix: 100,
});

const BYPASS_CONFIG: Readonly<AudioDeEsserPlosiveConfig> = Object.freeze({
  enabled: false,
  mode: 'split-band',
  centerFreqHz: 6800,
  bandwidthQ: 2.2,
  thresholdDb: -24,
  maxReductionDb: 0,
  attackMs: 1.5,
  releaseMs: 55,
  plosiveGuardEnabled: false,
  plosiveCutoffHz: 110,
  plosiveThresholdDb: -18,
  plosiveClampDb: 0,
  airShelfRecoveryDb: 0,
  ceilingLinear: 0.98,
  mix: 0,
});

export function createBypassAudioDeEsserPlosiveConfig(): Readonly<AudioDeEsserPlosiveConfig> {
  return Object.freeze({ ...BYPASS_CONFIG });
}

export function normalizeAudioDeEsserPlosiveConfig(
  input?: Partial<AudioDeEsserPlosiveConfig> | null,
): Readonly<AudioDeEsserPlosiveConfig> {
  if (!input || typeof input !== 'object') {
    return Object.freeze({ ...DEFAULT_ACTIVE_CONFIG });
  }
  return Object.freeze({
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_ACTIVE_CONFIG.enabled,
    mode: normalizeMode(input.mode, DEFAULT_ACTIVE_CONFIG.mode),
    centerFreqHz: roundTo(
      clampFinite(
        input.centerFreqHz,
        AUDIO_DEESSER_MIN_CENTER_HZ,
        AUDIO_DEESSER_MAX_CENTER_HZ,
        DEFAULT_ACTIVE_CONFIG.centerFreqHz,
      ),
      0,
    ),
    bandwidthQ: roundTo(
      clampFinite(
        input.bandwidthQ,
        AUDIO_DEESSER_MIN_Q,
        AUDIO_DEESSER_MAX_Q,
        DEFAULT_ACTIVE_CONFIG.bandwidthQ,
      ),
      2,
    ),
    thresholdDb: roundTo(
      clampFinite(
        input.thresholdDb,
        AUDIO_DEESSER_MIN_THRESHOLD_DB,
        AUDIO_DEESSER_MAX_THRESHOLD_DB,
        DEFAULT_ACTIVE_CONFIG.thresholdDb,
      ),
      1,
    ),
    maxReductionDb: roundTo(
      clampFinite(
        input.maxReductionDb,
        AUDIO_DEESSER_MIN_MAX_REDUCTION_DB,
        AUDIO_DEESSER_MAX_MAX_REDUCTION_DB,
        DEFAULT_ACTIVE_CONFIG.maxReductionDb,
      ),
      1,
    ),
    attackMs: roundTo(
      clampFinite(
        input.attackMs,
        AUDIO_DEESSER_MIN_ATTACK_MS,
        AUDIO_DEESSER_MAX_ATTACK_MS,
        DEFAULT_ACTIVE_CONFIG.attackMs,
      ),
      1,
    ),
    releaseMs: roundTo(
      clampFinite(
        input.releaseMs,
        AUDIO_DEESSER_MIN_RELEASE_MS,
        AUDIO_DEESSER_MAX_RELEASE_MS,
        DEFAULT_ACTIVE_CONFIG.releaseMs,
      ),
      0,
    ),
    plosiveGuardEnabled:
      typeof input.plosiveGuardEnabled === 'boolean'
        ? input.plosiveGuardEnabled
        : DEFAULT_ACTIVE_CONFIG.plosiveGuardEnabled,
    plosiveCutoffHz: roundTo(
      clampFinite(
        input.plosiveCutoffHz,
        AUDIO_DEESSER_MIN_PLOSIVE_CUTOFF_HZ,
        AUDIO_DEESSER_MAX_PLOSIVE_CUTOFF_HZ,
        DEFAULT_ACTIVE_CONFIG.plosiveCutoffHz,
      ),
      0,
    ),
    plosiveThresholdDb: roundTo(
      clampFinite(
        input.plosiveThresholdDb,
        AUDIO_DEESSER_MIN_PLOSIVE_THRESHOLD_DB,
        AUDIO_DEESSER_MAX_PLOSIVE_THRESHOLD_DB,
        DEFAULT_ACTIVE_CONFIG.plosiveThresholdDb,
      ),
      1,
    ),
    plosiveClampDb: roundTo(
      clampFinite(
        input.plosiveClampDb,
        AUDIO_DEESSER_MIN_PLOSIVE_CLAMP_DB,
        AUDIO_DEESSER_MAX_PLOSIVE_CLAMP_DB,
        DEFAULT_ACTIVE_CONFIG.plosiveClampDb,
      ),
      1,
    ),
    airShelfRecoveryDb: roundTo(
      clampFinite(
        input.airShelfRecoveryDb,
        AUDIO_DEESSER_MIN_AIR_RECOVERY_DB,
        AUDIO_DEESSER_MAX_AIR_RECOVERY_DB,
        DEFAULT_ACTIVE_CONFIG.airShelfRecoveryDb,
      ),
      1,
    ),
    ceilingLinear: roundTo(
      clampFinite(
        input.ceilingLinear,
        AUDIO_DEESSER_MIN_CEILING_LINEAR,
        AUDIO_DEESSER_MAX_CEILING_LINEAR,
        DEFAULT_ACTIVE_CONFIG.ceilingLinear,
      ),
      3,
    ),
    mix: roundTo(
      clampFinite(input.mix, AUDIO_DEESSER_MIN_MIX, AUDIO_DEESSER_MAX_MIX, DEFAULT_ACTIVE_CONFIG.mix),
      0,
    ),
  });
}

function freezePreset(preset: AudioDeEsserPlosivePreset): Readonly<AudioDeEsserPlosivePreset> {
  return Object.freeze({
    ...preset,
    config: normalizeAudioDeEsserPlosiveConfig(preset.config),
  });
}

export const AUDIO_DEESSER_PLOSIVE_PRESETS: ReadonlyArray<Readonly<AudioDeEsserPlosivePreset>> =
  Object.freeze([
    freezePreset({
      id: 'broadcast-voice',
      label: 'Broadcast Voice',
      description:
        'Balanced split-band 6.8 kHz sibilance control with 110 Hz plosive guard and subtle +1.5 dB air recovery',
      config: {
        enabled: true,
        mode: 'split-band',
        centerFreqHz: 6800,
        bandwidthQ: 2.2,
        thresholdDb: -24,
        maxReductionDb: 9,
        attackMs: 1.5,
        releaseMs: 55,
        plosiveGuardEnabled: true,
        plosiveCutoffHz: 110,
        plosiveThresholdDb: -18,
        plosiveClampDb: 12,
        airShelfRecoveryDb: 1.5,
        ceilingLinear: 0.98,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'podcast-close-mic',
      label: 'Podcast Close-Mic',
      description:
        'Tighter 130 Hz sub-bass P/B pop guard (-21 dB threshold, 16 dB clamp) paired with 6.2 kHz split-band de-essing',
      config: {
        enabled: true,
        mode: 'split-band',
        centerFreqHz: 6200,
        bandwidthQ: 1.8,
        thresholdDb: -26,
        maxReductionDb: 11,
        attackMs: 1.0,
        releaseMs: 50,
        plosiveGuardEnabled: true,
        plosiveCutoffHz: 130,
        plosiveThresholdDb: -21,
        plosiveClampDb: 16,
        airShelfRecoveryDb: 1.0,
        ceilingLinear: 0.98,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'harsh-sibilance',
      label: 'Harsh Sibilance',
      description:
        'Aggressive wideband 7.4 kHz sibilance tamer (-28 dB, up to 14 dB reduction) for bright condenser mics',
      config: {
        enabled: true,
        mode: 'wideband',
        centerFreqHz: 7400,
        bandwidthQ: 1.5,
        thresholdDb: -28,
        maxReductionDb: 14,
        attackMs: 0.8,
        releaseMs: 45,
        plosiveGuardEnabled: true,
        plosiveCutoffHz: 100,
        plosiveThresholdDb: -16,
        plosiveClampDb: 10,
        airShelfRecoveryDb: 0.5,
        ceilingLinear: 0.98,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'subtle-air-polish',
      label: 'Subtle Air Polish',
      description:
        'Transparent high-Q 8.2 kHz split-band polish with gentle 85 Hz rumble guard and +2.5 dB silk air recovery',
      config: {
        enabled: true,
        mode: 'split-band',
        centerFreqHz: 8200,
        bandwidthQ: 2.8,
        thresholdDb: -20,
        maxReductionDb: 5,
        attackMs: 2.5,
        releaseMs: 70,
        plosiveGuardEnabled: true,
        plosiveCutoffHz: 85,
        plosiveThresholdDb: -14,
        plosiveClampDb: 6,
        airShelfRecoveryDb: 2.5,
        ceilingLinear: 0.98,
        mix: 85,
      },
    }),
  ]);

export const AUDIO_DEESSER_PLOSIVE_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioDeEsserPlosivePreset>
> = new Map<string, Readonly<AudioDeEsserPlosivePreset>>(
  AUDIO_DEESSER_PLOSIVE_PRESETS.map((preset) => [preset.id, preset]),
);

const DEFAULT_PRESET: Readonly<AudioDeEsserPlosivePreset> = AUDIO_DEESSER_PLOSIVE_PRESETS[0];

/** Prototype-safe preset lookup by ID via `ReadonlyMap`. */
export function getAudioDeEsserPlosivePresetById(
  id: unknown,
): Readonly<AudioDeEsserPlosivePreset> {
  if (typeof id !== 'string') {
    return DEFAULT_PRESET;
  }
  return AUDIO_DEESSER_PLOSIVE_PRESET_MAP.get(id) ?? DEFAULT_PRESET;
}

export function summarizeAudioDeEsserPlosiveConfig(
  config: Partial<AudioDeEsserPlosiveConfig> | null | undefined,
): string {
  const cfg = normalizeAudioDeEsserPlosiveConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'De-Esser & Plosive Guard · Bypass (0% mix)';
  }
  const modeLabel = cfg.mode === 'wideband' ? 'Wideband' : 'Split-Band';
  const freqKhz = (cfg.centerFreqHz / 1000).toFixed(1);
  const plosivePart = cfg.plosiveGuardEnabled
    ? `Plosive ${Math.round(cfg.plosiveCutoffHz)} Hz (-${cfg.plosiveClampDb.toFixed(0)} dB)`
    : 'Plosive Off';
  const airPart =
    cfg.airShelfRecoveryDb > 0 ? ` · Air +${cfg.airShelfRecoveryDb.toFixed(1)} dB` : '';
  return `De-Esser · ${modeLabel} ${freqKhz} kHz (Q ${cfg.bandwidthQ.toFixed(1)}, Th ${cfg.thresholdDb.toFixed(0)} dB, Max -${cfg.maxReductionDb.toFixed(0)} dB) · ${plosivePart}${airPart} · Mix ${Math.round(cfg.mix)}%`;
}

/**
 * Pure, non-mutating single-channel `Float32Array` processor with deterministic analysis summary.
 * Safe for empty buffers, NaN/Infinity samples, and hostile config parameters.
 */
export function processAudioDeEsserPlosiveBuffer(
  input: Float32Array,
  sampleRate: number,
  config?: Partial<AudioDeEsserPlosiveConfig> | null,
): Readonly<AudioDeEsserPlosiveBufferResult> {
  const cfg = normalizeAudioDeEsserPlosiveConfig(config);
  const sr = normalizeSampleRate(sampleRate);
  const len = input instanceof Float32Array ? input.length : 0;

  if (len <= 0) {
    const empty = new Float32Array(0);
    return Object.freeze({
      output: empty,
      analysis: Object.freeze({
        peakSibilanceReductionDb: 0,
        plosiveEventsClamped: 0,
        estimatedSibilanceIndex: 0,
        peakBefore: 0,
        peakAfter: 0,
        rmsBeforeDbfs: MIN_DBFS,
        rmsAfterDbfs: MIN_DBFS,
        statusText: 'Empty buffer (0 samples)',
      }),
    });
  }

  const out = new Float32Array(len);
  const beforeStats = computeBufferStats(input, len);

  if (!cfg.enabled || cfg.mix <= 0) {
    for (let i = 0; i < len; i += 1) {
      out[i] = sanitizeSample(input[i]);
    }
    const afterStats = computeBufferStats(out, len);
    return Object.freeze({
      output: out,
      analysis: Object.freeze({
        peakSibilanceReductionDb: 0,
        plosiveEventsClamped: 0,
        estimatedSibilanceIndex: 0,
        peakBefore: beforeStats.peak,
        peakAfter: afterStats.peak,
        rmsBeforeDbfs: beforeStats.rmsDbfs,
        rmsAfterDbfs: afterStats.rmsDbfs,
        statusText: 'Bypass (0% mix)',
      }),
    });
  }

  const sibBandpass = computeBandpassCoeffs(cfg.centerFreqHz, cfg.bandwidthQ, sr);
  const plosiveLowpass = computeLowpassCoeffs(cfg.plosiveCutoffHz, 0.707, sr);
  const plosiveHighpass = computeHighpassCoeffs(cfg.plosiveCutoffHz, 0.707, sr);
  const airShelf = computeHighShelfCoeffs(10500, cfg.airShelfRecoveryDb, sr);

  const sibState = createBiquadState();
  const plosiveState = createBiquadState();
  const plosiveHpState = createBiquadState();
  const airState = createBiquadState();

  const attackCoeff = Math.exp(-1 / Math.max(1, (cfg.attackMs * 0.001) * sr));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (cfg.releaseMs * 0.001) * sr));
  const plosiveAttackCoeff = Math.exp(-1 / Math.max(1, 0.002 * sr));
  const plosiveReleaseCoeff = Math.exp(-1 / Math.max(1, 0.018 * sr));

  const wetRatio = cfg.mix / 100;
  const dryRatio = 1 - wetRatio;
  const minPlosiveGapSamples = Math.max(1, Math.round(sr * 0.04));

  let sibEnv = 0;
  let plosiveEnv = 0;
  let peakSibReductionDb = 0;
  let plosiveEventsClamped = 0;
  let inPlosiveEvent = false;
  let samplesSinceLastPlosive = minPlosiveGapSamples;
  let sibSumSq = 0;
  let broadbandSumSq = 0;

  for (let i = 0; i < len; i += 1) {
    const dry = sanitizeSample(input[i]);
    broadbandSumSq += dry * dry;

    // 1. Sub-bass plosive / pop guard detection & transient clamping
    const subBass = stepBiquad(dry, plosiveLowpass, plosiveState);
    const highPassed = stepBiquad(dry, plosiveHighpass, plosiveHpState);
    const subAbs = Math.abs(subBass);
    if (subAbs > plosiveEnv) {
      plosiveEnv = plosiveAttackCoeff * plosiveEnv + (1 - plosiveAttackCoeff) * subAbs;
    } else {
      plosiveEnv = plosiveReleaseCoeff * plosiveEnv + (1 - plosiveReleaseCoeff) * subAbs;
    }

    let stage1 = dry;
    if (cfg.plosiveGuardEnabled && cfg.plosiveClampDb > 0) {
      const subDb = plosiveEnv > EPSILON ? 20 * Math.log10(plosiveEnv) : MIN_DBFS;
      const overPlosive = subDb - cfg.plosiveThresholdDb;
      if (overPlosive > 0) {
        const clampDb = Math.min(cfg.plosiveClampDb, overPlosive * 1.5);
        const subGain = dbToLinear(-clampDb);
        // Crossfade toward phase-coherent high-pass to cleanly clamp sub-bass P/B pops
        stage1 = dry * subGain + highPassed * (1 - subGain);
        if (!inPlosiveEvent && samplesSinceLastPlosive >= minPlosiveGapSamples) {
          plosiveEventsClamped += 1;
          inPlosiveEvent = true;
          samplesSinceLastPlosive = 0;
        }
      } else {
        inPlosiveEvent = false;
        samplesSinceLastPlosive += 1;
      }
    }

    // 2. Sibilance sidechain bandpass detector
    const sibBand = stepBiquad(stage1, sibBandpass, sibState);
    sibSumSq += sibBand * sibBand;
    const sibAbs = Math.abs(sibBand);
    if (sibAbs > sibEnv) {
      sibEnv = attackCoeff * sibEnv + (1 - attackCoeff) * sibAbs;
    } else {
      sibEnv = releaseCoeff * sibEnv + (1 - releaseCoeff) * sibAbs;
    }

    const sibDb = sibEnv > EPSILON ? 20 * Math.log10(sibEnv) : MIN_DBFS;
    const overSib = sibDb - cfg.thresholdDb;
    let reductionDb = 0;
    if (overSib > 0 && cfg.maxReductionDb > 0) {
      reductionDb = Math.min(cfg.maxReductionDb, overSib * 0.85);
      if (-reductionDb < peakSibReductionDb) {
        peakSibReductionDb = -reductionDb;
      }
    }

    let deEssed = stage1;
    if (reductionDb > 0) {
      const gain = dbToLinear(-reductionDb);
      if (cfg.mode === 'split-band') {
        deEssed = stage1 - sibBand * (1 - gain);
      } else {
        deEssed = stage1 * gain;
      }
    }

    // 3. Air-shelf recovery
    const recovered =
      cfg.airShelfRecoveryDb > 0 ? stepBiquad(deEssed, airShelf, airState) : deEssed;

    // 4. Parallel wet/dry blend + soft safety ceiling <= 0.99
    const blended = dry * dryRatio + recovered * wetRatio;
    out[i] = applySoftSafetyCeiling(blended, cfg.ceilingLinear);
  }

  const afterStats = computeBufferStats(out, len);
  const sibRms = Math.sqrt(sibSumSq / len);
  const broadbandRms = Math.sqrt(broadbandSumSq / len);
  const rawSibilanceRatio =
    broadbandRms > EPSILON ? Math.min(1, sibRms / (broadbandRms + EPSILON)) : 0;
  const estimatedSibilanceIndex = roundTo(clampFinite(rawSibilanceRatio * 100, 0, 100, 0), 1);
  const peakReductionRounded = roundTo(peakSibReductionDb, 1);

  const statusText = `Peak GR ${peakReductionRounded.toFixed(1)} dB · Plosives ${plosiveEventsClamped} · Sib Index ${estimatedSibilanceIndex.toFixed(1)}% · Out Peak ${afterStats.peak.toFixed(2)}`;

  return Object.freeze({
    output: out,
    analysis: Object.freeze({
      peakSibilanceReductionDb: peakReductionRounded,
      plosiveEventsClamped,
      estimatedSibilanceIndex,
      peakBefore: beforeStats.peak,
      peakAfter: afterStats.peak,
      rmsBeforeDbfs: beforeStats.rmsDbfs,
      rmsAfterDbfs: afterStats.rmsDbfs,
      statusText,
    }),
  });
}

/**
 * Deterministic analysis helper returning only the frozen analysis summary for a buffer.
 */
export function analyzeAudioDeEsserPlosiveBuffer(
  input: Float32Array,
  sampleRate: number,
  config?: Partial<AudioDeEsserPlosiveConfig> | null,
): Readonly<AudioDeEsserPlosiveAnalysis> {
  return processAudioDeEsserPlosiveBuffer(input, sampleRate, config).analysis;
}

/**
 * Pure, non-mutating stereo `Float32Array` processor with combined deterministic analysis.
 */
export function processStereoAudioDeEsserPlosiveBuffers(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config?: Partial<AudioDeEsserPlosiveConfig> | null,
): Readonly<AudioDeEsserPlosiveStereoResult> {
  const leftRes = processAudioDeEsserPlosiveBuffer(leftInput, sampleRate, config);
  const rightRes = processAudioDeEsserPlosiveBuffer(rightInput, sampleRate, config);
  const peakSibilanceReductionDb = Math.min(
    leftRes.analysis.peakSibilanceReductionDb,
    rightRes.analysis.peakSibilanceReductionDb,
  );
  const plosiveEventsClamped = Math.max(
    leftRes.analysis.plosiveEventsClamped,
    rightRes.analysis.plosiveEventsClamped,
  );
  const estimatedSibilanceIndex = roundTo(
    (leftRes.analysis.estimatedSibilanceIndex + rightRes.analysis.estimatedSibilanceIndex) * 0.5,
    1,
  );
  const peakBefore = Math.max(leftRes.analysis.peakBefore, rightRes.analysis.peakBefore);
  const peakAfter = Math.max(leftRes.analysis.peakAfter, rightRes.analysis.peakAfter);
  const rmsBeforeDbfs = roundTo(
    (leftRes.analysis.rmsBeforeDbfs + rightRes.analysis.rmsBeforeDbfs) * 0.5,
    1,
  );
  const rmsAfterDbfs = roundTo(
    (leftRes.analysis.rmsAfterDbfs + rightRes.analysis.rmsAfterDbfs) * 0.5,
    1,
  );
  const statusText = `Peak GR ${peakSibilanceReductionDb.toFixed(1)} dB · Plosives ${plosiveEventsClamped} · Sib Index ${estimatedSibilanceIndex.toFixed(1)}% · Out Peak ${peakAfter.toFixed(2)}`;

  return Object.freeze({
    left: leftRes.output,
    right: rightRes.output,
    analysis: Object.freeze({
      peakSibilanceReductionDb,
      plosiveEventsClamped,
      estimatedSibilanceIndex,
      peakBefore,
      peakAfter,
      rmsBeforeDbfs,
      rmsAfterDbfs,
      statusText,
    }),
  });
}

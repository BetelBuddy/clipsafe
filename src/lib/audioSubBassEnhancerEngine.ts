/**
 * Pure, zero-dependency, deeply frozen Audio Sub-Bass Harmonics, Bass Enhancer & Low-End Tightener Engine.
 *
 * Capabilities:
 * - 4 switch-validated low-end processing modes:
 *   - `psychoacoustic-harmonics`: MaxxBass-style 2nd/3rd upper-harmonic synthesis from the low-passed sub band
 *     so laptop, phone, and small studio speakers perceive deep low-end without overloading subwoofers
 *   - `sub-octave-punch`: Resonant low-end punch + sub-body harmonic reinforcement for kick & bass impact
 *   - `mono-low-tightener`: Phase-coherent stereo-to-mono low-end folding below crossover cutoff with subtle clarity
 *   - `cinema-lfe-warmth`: Warm analog tube-style low-end saturation with sub-sonic rumble protection
 * - Adjustable low-end crossover cutoff (`40..220 Hz`), harmonic drive (`0..100%`), low-end punch gain
 *   (`-6..12 dB`), sub-sonic rumble high-pass guard (`15..60 Hz`), mono-below-cutoff stereo tightener
 *   (`0..100%`), parallel wet/dry mix (`0..100%`), and Float32-safe soft safety ceiling (`<= 0.99`)
 * - Deterministic analysis summary (`lowEndRmsBoostDb`, `harmonicEnergyAddedPct`, `monoLowPhaseCorrelation`,
 *   input/output peak & RMS dBFS) + non-mutating mono and stereo `Float32Array` buffer processors
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookup uses `ReadonlyMap` (`AUDIO_SUB_BASS_ENHANCER_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input and PCM sample is validated via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and results
 *   are deeply frozen via `Object.freeze`.
 */

export type AudioSubBassEnhancerMode =
  | 'psychoacoustic-harmonics'
  | 'sub-octave-punch'
  | 'mono-low-tightener'
  | 'cinema-lfe-warmth';

export type AudioSubBassEnhancerPresetId =
  | 'laptop-speaker-bass'
  | 'tight-club-sub'
  | 'podcast-chest-warmth'
  | 'cinema-lfe-rumble';

export interface AudioSubBassEnhancerConfig {
  readonly enabled: boolean;
  /** Low-end enhancement topology validated via `switch`. */
  readonly mode: AudioSubBassEnhancerMode;
  /** Low-end crossover cutoff frequency in Hz (`40..220`). */
  readonly cutoffHz: number;
  /** Psychoacoustic sub-bass harmonic drive (`0..100%`). */
  readonly harmonics: number;
  /** Low-end punch gain in dB (`-6..12`). */
  readonly bassGainDb: number;
  /** Sub-sonic rumble high-pass guard cutoff in Hz (`15..60`). */
  readonly rumbleHpHz: number;
  /** Mono-below-cutoff stereo low-end tightener (`0..100%`). */
  readonly monoLowPercent: number;
  /** Parallel wet/dry blend (`0..100%`). */
  readonly mix: number;
  /** Soft safety ceiling in linear amplitude (`0.5..0.99`, strictly `<= 0.99`). */
  readonly ceilingLinear: number;
}

export interface AudioSubBassEnhancerPreset {
  readonly id: AudioSubBassEnhancerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioSubBassEnhancerConfig>;
}

export interface AudioSubBassEnhancerAnalysis {
  /** Measured low-band RMS boost/cut in dB (`-24..24`). */
  readonly lowEndRmsBoostDb: number;
  /** Percentage of upper-harmonic energy added relative to low-band energy (`0..100`). */
  readonly harmonicEnergyAddedPct: number;
  /** Low-band stereo phase correlation (`-1..1`, `1` for mono or 100% mono-low folding). */
  readonly monoLowPhaseCorrelation: number;
  /** Input peak linear amplitude (`0..inf` finite). */
  readonly peakBefore: number;
  /** Output peak linear amplitude (`<= 0.99` when processed). */
  readonly peakAfter: number;
  readonly rmsBeforeDbfs: number;
  readonly rmsAfterDbfs: number;
  readonly statusText: string;
}

export interface AudioSubBassEnhancerBufferResult {
  readonly output: Float32Array;
  readonly analysis: Readonly<AudioSubBassEnhancerAnalysis>;
}

export interface AudioSubBassEnhancerStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly analysis: Readonly<AudioSubBassEnhancerAnalysis>;
}

export const AUDIO_SUB_BASS_MIN_CUTOFF_HZ = 40;
export const AUDIO_SUB_BASS_MAX_CUTOFF_HZ = 220;
export const AUDIO_SUB_BASS_MIN_HARMONICS = 0;
export const AUDIO_SUB_BASS_MAX_HARMONICS = 100;
export const AUDIO_SUB_BASS_MIN_GAIN_DB = -6;
export const AUDIO_SUB_BASS_MAX_GAIN_DB = 12;
export const AUDIO_SUB_BASS_MIN_RUMBLE_HP_HZ = 15;
export const AUDIO_SUB_BASS_MAX_RUMBLE_HP_HZ = 60;
export const AUDIO_SUB_BASS_MIN_MONO_LOW_PCT = 0;
export const AUDIO_SUB_BASS_MAX_MONO_LOW_PCT = 100;
export const AUDIO_SUB_BASS_MIN_MIX = 0;
export const AUDIO_SUB_BASS_MAX_MIX = 100;
export const AUDIO_SUB_BASS_MIN_CEILING_LINEAR = 0.5;
export const AUDIO_SUB_BASS_MAX_CEILING_LINEAR = 0.99;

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

function normalizeMode(
  mode: unknown,
  fallback: AudioSubBassEnhancerMode,
): AudioSubBassEnhancerMode {
  switch (mode) {
    case 'psychoacoustic-harmonics':
    case 'sub-octave-punch':
    case 'mono-low-tightener':
    case 'cinema-lfe-warmth':
      return mode;
    default:
      return fallback;
  }
}

function formatModeLabel(mode: AudioSubBassEnhancerMode): string {
  switch (mode) {
    case 'psychoacoustic-harmonics':
      return 'Psychoacoustic Harmonics';
    case 'sub-octave-punch':
      return 'Sub-Octave Punch';
    case 'mono-low-tightener':
      return 'Mono-Low Tightener';
    case 'cinema-lfe-warmth':
      return 'Cinema LFE Warmth';
  }
}

function computeLowpassCoeffs(cutoffHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(15, Math.min(nyquist, cutoffHz));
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
  const fc = Math.max(12, Math.min(nyquist, cutoffHz));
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

function computeBandpassCoeffs(centerHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.45;
  const fc = Math.max(40, Math.min(nyquist, centerHz));
  const omega = (2 * Math.PI * fc) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Math.max(0.5, q));
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function applySoftSafetyCeiling(sample: number, ceilingLinear: number): number {
  if (!Number.isFinite(sample)) return 0;
  const safeCeiling = Math.min(
    FLOAT32_SAFE_MAX_CEILING,
    Math.max(AUDIO_SUB_BASS_MIN_CEILING_LINEAR, ceilingLinear),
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

const DEFAULT_ACTIVE_CONFIG: Readonly<AudioSubBassEnhancerConfig> = Object.freeze({
  enabled: true,
  mode: 'psychoacoustic-harmonics',
  cutoffHz: 120,
  harmonics: 68,
  bassGainDb: 3.5,
  rumbleHpHz: 32,
  monoLowPercent: 65,
  mix: 85,
  ceilingLinear: 0.98,
});

const BYPASS_CONFIG: Readonly<AudioSubBassEnhancerConfig> = Object.freeze({
  enabled: false,
  mode: 'psychoacoustic-harmonics',
  cutoffHz: 120,
  harmonics: 0,
  bassGainDb: 0,
  rumbleHpHz: 30,
  monoLowPercent: 0,
  mix: 0,
  ceilingLinear: 0.98,
});

export function createBypassAudioSubBassEnhancerConfig(): Readonly<AudioSubBassEnhancerConfig> {
  return Object.freeze({ ...BYPASS_CONFIG });
}

export function normalizeAudioSubBassEnhancerConfig(
  input?: Partial<AudioSubBassEnhancerConfig> | null,
): Readonly<AudioSubBassEnhancerConfig> {
  if (!input || typeof input !== 'object') {
    return Object.freeze({ ...DEFAULT_ACTIVE_CONFIG });
  }
  return Object.freeze({
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_ACTIVE_CONFIG.enabled,
    mode: normalizeMode(input.mode, DEFAULT_ACTIVE_CONFIG.mode),
    cutoffHz: roundTo(
      clampFinite(
        input.cutoffHz,
        AUDIO_SUB_BASS_MIN_CUTOFF_HZ,
        AUDIO_SUB_BASS_MAX_CUTOFF_HZ,
        DEFAULT_ACTIVE_CONFIG.cutoffHz,
      ),
      0,
    ),
    harmonics: roundTo(
      clampFinite(
        input.harmonics,
        AUDIO_SUB_BASS_MIN_HARMONICS,
        AUDIO_SUB_BASS_MAX_HARMONICS,
        DEFAULT_ACTIVE_CONFIG.harmonics,
      ),
      0,
    ),
    bassGainDb: roundTo(
      clampFinite(
        input.bassGainDb,
        AUDIO_SUB_BASS_MIN_GAIN_DB,
        AUDIO_SUB_BASS_MAX_GAIN_DB,
        DEFAULT_ACTIVE_CONFIG.bassGainDb,
      ),
      1,
    ),
    rumbleHpHz: roundTo(
      clampFinite(
        input.rumbleHpHz,
        AUDIO_SUB_BASS_MIN_RUMBLE_HP_HZ,
        AUDIO_SUB_BASS_MAX_RUMBLE_HP_HZ,
        DEFAULT_ACTIVE_CONFIG.rumbleHpHz,
      ),
      0,
    ),
    monoLowPercent: roundTo(
      clampFinite(
        input.monoLowPercent,
        AUDIO_SUB_BASS_MIN_MONO_LOW_PCT,
        AUDIO_SUB_BASS_MAX_MONO_LOW_PCT,
        DEFAULT_ACTIVE_CONFIG.monoLowPercent,
      ),
      0,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        AUDIO_SUB_BASS_MIN_MIX,
        AUDIO_SUB_BASS_MAX_MIX,
        DEFAULT_ACTIVE_CONFIG.mix,
      ),
      0,
    ),
    ceilingLinear: roundTo(
      clampFinite(
        input.ceilingLinear,
        AUDIO_SUB_BASS_MIN_CEILING_LINEAR,
        AUDIO_SUB_BASS_MAX_CEILING_LINEAR,
        DEFAULT_ACTIVE_CONFIG.ceilingLinear,
      ),
      3,
    ),
  });
}

function freezePreset(
  preset: AudioSubBassEnhancerPreset,
): Readonly<AudioSubBassEnhancerPreset> {
  return Object.freeze({
    ...preset,
    config: normalizeAudioSubBassEnhancerConfig(preset.config),
  });
}

export const AUDIO_SUB_BASS_ENHANCER_PRESETS: ReadonlyArray<
  Readonly<AudioSubBassEnhancerPreset>
> = Object.freeze([
  freezePreset({
    id: 'laptop-speaker-bass',
    label: 'Laptop Speaker Bass',
    description:
      'Psychoacoustic 2nd & 3rd upper-bass harmonics above 120 Hz so small phone and laptop speakers perceive rich sub-bass',
    config: {
      enabled: true,
      mode: 'psychoacoustic-harmonics',
      cutoffHz: 120,
      harmonics: 68,
      bassGainDb: 3.5,
      rumbleHpHz: 32,
      monoLowPercent: 65,
      mix: 85,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'tight-club-sub',
    label: 'Tight Club Sub',
    description:
      'Punchy 95 Hz sub-octave reinforcement (+6.0 dB) with 100% mono low-end folding and 28 Hz rumble protection',
    config: {
      enabled: true,
      mode: 'sub-octave-punch',
      cutoffHz: 95,
      harmonics: 52,
      bassGainDb: 6.0,
      rumbleHpHz: 28,
      monoLowPercent: 100,
      mix: 95,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'podcast-chest-warmth',
    label: 'Podcast Chest Warmth',
    description:
      'Tightens muddy stereo low-end below 140 Hz (90% mono) with 45 Hz rumble guard and subtle +2.5 dB vocal warmth',
    config: {
      enabled: true,
      mode: 'mono-low-tightener',
      cutoffHz: 140,
      harmonics: 30,
      bassGainDb: 2.5,
      rumbleHpHz: 45,
      monoLowPercent: 90,
      mix: 75,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'cinema-lfe-rumble',
    label: 'Cinema LFE Rumble',
    description:
      'Warm analog LFE low-end saturation below 85 Hz (+7.5 dB) with 22 Hz sub-sonic guard for trailers and film beds',
    config: {
      enabled: true,
      mode: 'cinema-lfe-warmth',
      cutoffHz: 85,
      harmonics: 58,
      bassGainDb: 7.5,
      rumbleHpHz: 22,
      monoLowPercent: 80,
      mix: 90,
      ceilingLinear: 0.98,
    },
  }),
]);

export const AUDIO_SUB_BASS_ENHANCER_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioSubBassEnhancerPreset>
> = new Map<string, Readonly<AudioSubBassEnhancerPreset>>(
  AUDIO_SUB_BASS_ENHANCER_PRESETS.map((preset) => [preset.id, preset]),
);

const DEFAULT_PRESET: Readonly<AudioSubBassEnhancerPreset> = AUDIO_SUB_BASS_ENHANCER_PRESETS[0];

/** Prototype-safe preset lookup by ID via `ReadonlyMap`. */
export function getAudioSubBassEnhancerPresetById(
  id: unknown,
): Readonly<AudioSubBassEnhancerPreset> {
  if (typeof id !== 'string') {
    return DEFAULT_PRESET;
  }
  return AUDIO_SUB_BASS_ENHANCER_PRESET_MAP.get(id) ?? DEFAULT_PRESET;
}

export function summarizeAudioSubBassEnhancerConfig(
  config: Partial<AudioSubBassEnhancerConfig> | null | undefined,
): string {
  const cfg = normalizeAudioSubBassEnhancerConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Sub-Bass Enhancer · Bypass (0% mix)';
  }
  const modeLabel = formatModeLabel(cfg.mode);
  const gainSign = cfg.bassGainDb > 0 ? '+' : '';
  return `Sub-Bass · ${modeLabel} · ${Math.round(cfg.cutoffHz)} Hz · Harm ${Math.round(cfg.harmonics)}% · Gain ${gainSign}${cfg.bassGainDb.toFixed(1)} dB · HP ${Math.round(cfg.rumbleHpHz)} Hz · MonoLow ${Math.round(cfg.monoLowPercent)}% · Mix ${Math.round(cfg.mix)}%`;
}

function shapeLowAndHarmonics(
  lowSample: number,
  cfg: Readonly<AudioSubBassEnhancerConfig>,
  harmonicBpCoeffs: BiquadCoeffs,
  harmonicBpState: BiquadState,
  bassGainLinear: number,
): { processedLow: number; harmonicSignal: number } {
  const harmRatio = cfg.harmonics / 100;
  let processedLow = lowSample * bassGainLinear;
  let rawHarmonic = 0;

  switch (cfg.mode) {
    case 'psychoacoustic-harmonics': {
      // Synthesize 2nd-order (even) and 3rd-order (odd) upper harmonics from the sub band
      const evenHarm = lowSample * lowSample * (lowSample >= 0 ? 1 : -1) * 1.35 + lowSample * Math.abs(lowSample) * 0.65;
      const oddHarm = Math.tanh(lowSample * (1.8 + harmRatio * 2.4)) - lowSample;
      rawHarmonic = (evenHarm * 0.65 + oddHarm * 0.55) * harmRatio * 0.9;
      break;
    }
    case 'sub-octave-punch': {
      // Resonant low-end punch with soft-compressed fundamental + assertive harmonic body
      const punched = Math.tanh(lowSample * bassGainLinear * 1.25) / 1.1;
      processedLow = punched * 0.8 + lowSample * bassGainLinear * 0.2;
      const bodyHarm = (Math.tanh(lowSample * (2.2 + harmRatio * 2.0)) - lowSample * 0.85) * 0.7;
      rawHarmonic = bodyHarm * harmRatio;
      break;
    }
    case 'mono-low-tightener': {
      // Clean tightened fundamental with subtle even-harmonic upper-bass definition
      processedLow = lowSample * bassGainLinear;
      const cleanDef = (Math.tanh(lowSample * (1.4 + harmRatio * 1.2)) - lowSample) * 0.55;
      rawHarmonic = cleanDef * harmRatio;
      break;
    }
    case 'cinema-lfe-warmth': {
      // Warm asymmetric tube-style LFE saturation + rich low-mid harmonic glow
      const driven = lowSample * bassGainLinear;
      const asym = Math.tanh(driven * (1.35 + harmRatio * 1.1) + 0.06 * driven * driven);
      processedLow = asym * 0.95;
      rawHarmonic = (asym - lowSample * 0.7) * harmRatio * 0.65;
      break;
    }
  }

  const harmonicSignal =
    harmRatio > 0 ? stepBiquad(rawHarmonic, harmonicBpCoeffs, harmonicBpState) : 0;

  return { processedLow, harmonicSignal };
}

/**
 * Pure, non-mutating mono `Float32Array` processor with deterministic analysis summary.
 * Safe for empty buffers, NaN/Infinity samples, and hostile config parameters.
 */
export function processAudioSubBassEnhancerBuffer(
  input: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSubBassEnhancerConfig> | null,
): Readonly<AudioSubBassEnhancerBufferResult> {
  const cfg = normalizeAudioSubBassEnhancerConfig(config);
  const sr = normalizeSampleRate(sampleRate);
  const len = input instanceof Float32Array ? input.length : 0;

  if (len <= 0) {
    return Object.freeze({
      output: new Float32Array(0),
      analysis: Object.freeze({
        lowEndRmsBoostDb: 0,
        harmonicEnergyAddedPct: 0,
        monoLowPhaseCorrelation: 1,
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
        lowEndRmsBoostDb: 0,
        harmonicEnergyAddedPct: 0,
        monoLowPhaseCorrelation: 1,
        peakBefore: beforeStats.peak,
        peakAfter: afterStats.peak,
        rmsBeforeDbfs: beforeStats.rmsDbfs,
        rmsAfterDbfs: afterStats.rmsDbfs,
        statusText: 'Bypass (0% mix)',
      }),
    });
  }

  const rumbleHpCoeffs = computeHighpassCoeffs(cfg.rumbleHpHz, 0.707, sr);
  const lowpassCoeffs = computeLowpassCoeffs(cfg.cutoffHz, 0.707, sr);
  const harmonicBpCoeffs = computeBandpassCoeffs(
    Math.min(sr * 0.35, cfg.cutoffHz * 2.15),
    1.1,
    sr,
  );

  const rumbleState = createBiquadState();
  const lowpassState = createBiquadState();
  const harmonicBpState = createBiquadState();

  const bassGainLinear = dbToLinear(cfg.bassGainDb);
  const wetRatio = cfg.mix / 100;
  const dryRatio = 1 - wetRatio;

  let lowBeforeSumSq = 0;
  let lowAfterSumSq = 0;
  let harmonicSumSq = 0;

  for (let i = 0; i < len; i += 1) {
    const dry = sanitizeSample(input[i]);
    const rumbleClean = stepBiquad(dry, rumbleHpCoeffs, rumbleState);
    const lowBand = stepBiquad(rumbleClean, lowpassCoeffs, lowpassState);
    const highBand = rumbleClean - lowBand;

    lowBeforeSumSq += lowBand * lowBand;

    const { processedLow, harmonicSignal } = shapeLowAndHarmonics(
      lowBand,
      cfg,
      harmonicBpCoeffs,
      harmonicBpState,
      bassGainLinear,
    );

    const blendedLow = lowBand * dryRatio + processedLow * wetRatio;
    const blendedHarmonic = harmonicSignal * wetRatio;
    lowAfterSumSq += blendedLow * blendedLow;
    harmonicSumSq += blendedHarmonic * blendedHarmonic;

    const wet = processedLow + harmonicSignal + highBand;
    const blended = dry * dryRatio + wet * wetRatio;
    out[i] = applySoftSafetyCeiling(blended, cfg.ceilingLinear);
  }

  const afterStats = computeBufferStats(out, len);
  const lowBeforeRms = Math.sqrt(lowBeforeSumSq / len);
  const lowAfterRms = Math.sqrt(lowAfterSumSq / len);
  const harmRms = Math.sqrt(harmonicSumSq / len);

  const rawBoostDb =
    lowBeforeRms > EPSILON
      ? 20 * Math.log10((lowAfterRms + EPSILON) / (lowBeforeRms + EPSILON))
      : 0;
  const lowEndRmsBoostDb = roundTo(clampFinite(rawBoostDb, -24, 24, 0), 1);
  const harmonicEnergyAddedPct = roundTo(
    clampFinite(
      lowBeforeRms + harmRms > EPSILON ? (harmRms / (lowBeforeRms + harmRms + EPSILON)) * 100 : 0,
      0,
      100,
      0,
    ),
    1,
  );
  const boostSign = lowEndRmsBoostDb > 0 ? '+' : '';
  const statusText = `Low RMS ${boostSign}${lowEndRmsBoostDb.toFixed(1)} dB · Harmonics +${harmonicEnergyAddedPct.toFixed(1)}% · MonoLow Corr 1.00 · Out Peak ${afterStats.peak.toFixed(2)}`;

  return Object.freeze({
    output: out,
    analysis: Object.freeze({
      lowEndRmsBoostDb,
      harmonicEnergyAddedPct,
      monoLowPhaseCorrelation: 1,
      peakBefore: beforeStats.peak,
      peakAfter: afterStats.peak,
      rmsBeforeDbfs: beforeStats.rmsDbfs,
      rmsAfterDbfs: afterStats.rmsDbfs,
      statusText,
    }),
  });
}

/**
 * Pure, non-mutating stereo `Float32Array` processor with true M/S mono-below-cutoff low-end tightening.
 * Safe for empty or mismatched-length buffers, NaN/Infinity samples, and hostile configs.
 */
export function processAudioSubBassEnhancerStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSubBassEnhancerConfig> | null,
): Readonly<AudioSubBassEnhancerStereoResult> {
  const cfg = normalizeAudioSubBassEnhancerConfig(config);
  const sr = normalizeSampleRate(sampleRate);
  const leftLen = left instanceof Float32Array ? left.length : 0;
  const rightLen = right instanceof Float32Array ? right.length : 0;
  const len = Math.min(leftLen, rightLen);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      analysis: Object.freeze({
        lowEndRmsBoostDb: 0,
        harmonicEnergyAddedPct: 0,
        monoLowPhaseCorrelation: 1,
        peakBefore: 0,
        peakAfter: 0,
        rmsBeforeDbfs: MIN_DBFS,
        rmsAfterDbfs: MIN_DBFS,
        statusText: 'Empty buffer (0 samples)',
      }),
    });
  }

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  let peakBefore = 0;
  let beforeSumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const sl = sanitizeSample(left[i]);
    const srSample = sanitizeSample(right[i]);
    const al = Math.abs(sl);
    const ar = Math.abs(srSample);
    if (al > peakBefore) peakBefore = al;
    if (ar > peakBefore) peakBefore = ar;
    beforeSumSq += sl * sl + srSample * srSample;
  }
  const beforeRms = Math.sqrt(beforeSumSq / (len * 2));
  const rmsBeforeDbfs = linearToDbfs(beforeRms);

  if (!cfg.enabled || cfg.mix <= 0) {
    let dot = 0;
    let sqL = 0;
    let sqR = 0;
    for (let i = 0; i < len; i += 1) {
      const sl = sanitizeSample(left[i]);
      const srSample = sanitizeSample(right[i]);
      outL[i] = sl;
      outR[i] = srSample;
      dot += sl * srSample;
      sqL += sl * sl;
      sqR += srSample * srSample;
    }
    const denom = Math.sqrt(sqL * sqR);
    const corr = denom > EPSILON ? roundTo(clampFinite(dot / denom, -1, 1, 1), 3) : 1;
    return Object.freeze({
      left: outL,
      right: outR,
      analysis: Object.freeze({
        lowEndRmsBoostDb: 0,
        harmonicEnergyAddedPct: 0,
        monoLowPhaseCorrelation: corr,
        peakBefore: roundTo(peakBefore, 4),
        peakAfter: roundTo(peakBefore, 4),
        rmsBeforeDbfs,
        rmsAfterDbfs: rmsBeforeDbfs,
        statusText: 'Bypass (0% mix)',
      }),
    });
  }

  const rumbleHpCoeffs = computeHighpassCoeffs(cfg.rumbleHpHz, 0.707, sr);
  const lowpassCoeffs = computeLowpassCoeffs(cfg.cutoffHz, 0.707, sr);
  const harmonicBpCoeffs = computeBandpassCoeffs(
    Math.min(sr * 0.35, cfg.cutoffHz * 2.15),
    1.1,
    sr,
  );

  const rumbleStateL = createBiquadState();
  const rumbleStateR = createBiquadState();
  const lowpassStateL = createBiquadState();
  const lowpassStateR = createBiquadState();
  const harmonicBpStateL = createBiquadState();
  const harmonicBpStateR = createBiquadState();

  const bassGainLinear = dbToLinear(cfg.bassGainDb);
  const wetRatio = cfg.mix / 100;
  const dryRatio = 1 - wetRatio;
  const sideKeep = 1 - cfg.monoLowPercent / 100;

  let lowBeforeSumSq = 0;
  let lowAfterSumSq = 0;
  let harmonicSumSq = 0;
  let corrDot = 0;
  let corrSqL = 0;
  let corrSqR = 0;
  let peakAfter = 0;
  let afterSumSq = 0;

  for (let i = 0; i < len; i += 1) {
    const dryL = sanitizeSample(left[i]);
    const dryR = sanitizeSample(right[i]);

    const rumbleL = stepBiquad(dryL, rumbleHpCoeffs, rumbleStateL);
    const rumbleR = stepBiquad(dryR, rumbleHpCoeffs, rumbleStateR);

    const lowL = stepBiquad(rumbleL, lowpassCoeffs, lowpassStateL);
    const lowR = stepBiquad(rumbleR, lowpassCoeffs, lowpassStateR);
    const highL = rumbleL - lowL;
    const highR = rumbleR - lowR;

    lowBeforeSumSq += lowL * lowL + lowR * lowR;

    // Mid/Side mono-below-cutoff folding
    const lowMid = 0.5 * (lowL + lowR);
    const lowSide = 0.5 * (lowL - lowR);
    const tightLowL = lowMid + lowSide * sideKeep;
    const tightLowR = lowMid - lowSide * sideKeep;

    const shapedL = shapeLowAndHarmonics(
      tightLowL,
      cfg,
      harmonicBpCoeffs,
      harmonicBpStateL,
      bassGainLinear,
    );
    const shapedR = shapeLowAndHarmonics(
      tightLowR,
      cfg,
      harmonicBpCoeffs,
      harmonicBpStateR,
      bassGainLinear,
    );

    const blendedLowL = lowL * dryRatio + shapedL.processedLow * wetRatio;
    const blendedLowR = lowR * dryRatio + shapedR.processedLow * wetRatio;
    const blendedHarmL = shapedL.harmonicSignal * wetRatio;
    const blendedHarmR = shapedR.harmonicSignal * wetRatio;

    lowAfterSumSq += blendedLowL * blendedLowL + blendedLowR * blendedLowR;
    harmonicSumSq += blendedHarmL * blendedHarmL + blendedHarmR * blendedHarmR;

    corrDot += blendedLowL * blendedLowR;
    corrSqL += blendedLowL * blendedLowL;
    corrSqR += blendedLowR * blendedLowR;

    const wetL = shapedL.processedLow + shapedL.harmonicSignal + highL;
    const wetR = shapedR.processedLow + shapedR.harmonicSignal + highR;

    const finalL = applySoftSafetyCeiling(dryL * dryRatio + wetL * wetRatio, cfg.ceilingLinear);
    const finalR = applySoftSafetyCeiling(dryR * dryRatio + wetR * wetRatio, cfg.ceilingLinear);
    outL[i] = finalL;
    outR[i] = finalR;

    const al = Math.abs(finalL);
    const ar = Math.abs(finalR);
    if (al > peakAfter) peakAfter = al;
    if (ar > peakAfter) peakAfter = ar;
    afterSumSq += finalL * finalL + finalR * finalR;
  }

  const afterRms = Math.sqrt(afterSumSq / (len * 2));
  const rmsAfterDbfs = linearToDbfs(afterRms);
  const lowBeforeRms = Math.sqrt(lowBeforeSumSq / (len * 2));
  const lowAfterRms = Math.sqrt(lowAfterSumSq / (len * 2));
  const harmRms = Math.sqrt(harmonicSumSq / (len * 2));

  const rawBoostDb =
    lowBeforeRms > EPSILON
      ? 20 * Math.log10((lowAfterRms + EPSILON) / (lowBeforeRms + EPSILON))
      : 0;
  const lowEndRmsBoostDb = roundTo(clampFinite(rawBoostDb, -24, 24, 0), 1);
  const harmonicEnergyAddedPct = roundTo(
    clampFinite(
      lowBeforeRms + harmRms > EPSILON ? (harmRms / (lowBeforeRms + harmRms + EPSILON)) * 100 : 0,
      0,
      100,
      0,
    ),
    1,
  );
  const corrDenom = Math.sqrt(corrSqL * corrSqR);
  const monoLowPhaseCorrelation =
    corrDenom > EPSILON ? roundTo(clampFinite(corrDot / corrDenom, -1, 1, 1), 3) : 1;

  const peakAfterRounded = roundTo(peakAfter, 4);
  const boostSign = lowEndRmsBoostDb > 0 ? '+' : '';
  const statusText = `Low RMS ${boostSign}${lowEndRmsBoostDb.toFixed(1)} dB · Harmonics +${harmonicEnergyAddedPct.toFixed(1)}% · MonoLow Corr ${monoLowPhaseCorrelation.toFixed(2)} · Out Peak ${peakAfterRounded.toFixed(2)}`;

  return Object.freeze({
    left: outL,
    right: outR,
    analysis: Object.freeze({
      lowEndRmsBoostDb,
      harmonicEnergyAddedPct,
      monoLowPhaseCorrelation,
      peakBefore: roundTo(peakBefore, 4),
      peakAfter: peakAfterRounded,
      rmsBeforeDbfs,
      rmsAfterDbfs,
      statusText,
    }),
  });
}

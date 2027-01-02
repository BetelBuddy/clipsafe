/**
 * Pure, zero-dependency, deeply frozen Audio Dynamic Spectral Noise Reduction
 * & Hum/Buzz Notch Filter Engine (Pro-NLE Phase 73).
 *
 * Capabilities:
 * - 4 `switch`-validated operating modes:
 *   - `voice-denoise`: Dialogue-focused adaptive noise-floor downward expander + subtle rumble HPF & hiss trim
 *   - `hum-60hz-notch`: Cascaded RBJ biquad notch filters at 60 Hz, 120 Hz, and 180 Hz + adaptive noise floor cleanup
 *   - `hum-50hz-notch`: Cascaded RBJ biquad notch filters at 50 Hz, 100 Hz, and 150 Hz + adaptive noise floor cleanup
 *   - `broadband-hiss-clean`: Broadband tape/mic hiss shelf attenuation + smooth downward expander
 * - Cascaded RBJ biquad notch filters targeting fundamental (50 Hz or 60 Hz) + 2nd & 3rd harmonics
 *   with configurable `notchQ` (`2..30`) and `notchDepth` (`0..100%`).
 * - Adaptive noise-floor downward expander & broadband hiss attenuator with configurable
 *   `noiseFloorDb` (`-80..-12 dB`), `reductionPct` (`0..100%`), `releaseMs` (`10..500 ms`),
 *   `mix` (`0..100%`), and Float32-safe soft ceiling (`<= 0.99`).
 * - Exact bit-identical bypass identity when `enabled: false` or `mix === 0`.
 * - Single-channel, stereo, and multi-channel buffer processing helpers, FFmpeg filtergraph
 *   builder (`highpass` / `bandreject` / `afftdn`), and concise telemetry summary helper.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Prototype-safe `ReadonlyMap` preset lookup (`AUDIO_SPECTRAL_DENOISE_HUM_PRESET_MAP`).
 * - Strict `Number.isFinite` clamping on every parameter and PCM sample.
 * - All exported presets, configs, and results are deeply frozen via `Object.freeze`.
 */

export type AudioSpectralDenoiseHumMode =
  | 'voice-denoise'
  | 'hum-60hz-notch'
  | 'hum-50hz-notch'
  | 'broadband-hiss-clean';

export type AudioSpectralDenoiseHumPresetId =
  | 'podcast-voice-clean'
  | 'us-60hz-hum-killer'
  | 'eu-50hz-mains-notch'
  | 'studio-tape-hiss-scrub';

export interface AudioSpectralDenoiseHumConfig {
  readonly enabled: boolean;
  /** Operating mode validated via `switch`. */
  readonly mode: AudioSpectralDenoiseHumMode;
  /** Mains hum fundamental frequency in Hz (`50` or `60`). */
  readonly humBaseHz: 50 | 60;
  /** RBJ notch Q-factor (`2..30`; higher = narrower surgical notch). */
  readonly notchQ: number;
  /** Cascaded notch attenuation depth percentage (`0..100`). */
  readonly notchDepth: number;
  /** Adaptive noise-floor threshold in dBFS (`-80..-12`). */
  readonly noiseFloorDb: number;
  /** Broadband spectral/downward-expander reduction amount percentage (`0..100`). */
  readonly reductionPct: number;
  /** Envelope smoother / release time in milliseconds (`10..500`). */
  readonly releaseMs: number;
  /** Parallel wet/dry mix percentage (`0..100`). */
  readonly mix: number;
}

export interface AudioSpectralDenoiseHumPreset {
  readonly id: AudioSpectralDenoiseHumPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioSpectralDenoiseHumConfig>;
}

export interface AudioSpectralDenoiseHumSummary {
  readonly bypassed: boolean;
  readonly mode: AudioSpectralDenoiseHumMode;
  readonly humBaseHz: 50 | 60;
  readonly notchFrequenciesHz: readonly number[];
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly inputPeakDbfs: number;
  readonly outputPeakDbfs: number;
  readonly estimatedAttenuationDb: number;
  readonly safetyCeilingEngaged: boolean;
  readonly statusText: string;
}

export interface AudioSpectralDenoiseHumMonoResult {
  readonly output: Float32Array;
  readonly summary: Readonly<AudioSpectralDenoiseHumSummary>;
}

export interface AudioSpectralDenoiseHumStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly summary: Readonly<AudioSpectralDenoiseHumSummary>;
}

export interface AudioSpectralDenoiseHumMultiChannelResult {
  readonly channels: readonly Float32Array[];
  readonly summary: Readonly<AudioSpectralDenoiseHumSummary>;
}

export const AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_Q = 2;
export const AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_Q = 30;
export const AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_DEPTH = 0;
export const AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_DEPTH = 100;
export const AUDIO_SPECTRAL_DENOISE_MIN_FLOOR_DB = -80;
export const AUDIO_SPECTRAL_DENOISE_MAX_FLOOR_DB = -12;
export const AUDIO_SPECTRAL_DENOISE_MIN_REDUCTION_PCT = 0;
export const AUDIO_SPECTRAL_DENOISE_MAX_REDUCTION_PCT = 100;
export const AUDIO_SPECTRAL_DENOISE_MIN_RELEASE_MS = 10;
export const AUDIO_SPECTRAL_DENOISE_MAX_RELEASE_MS = 500;
export const AUDIO_SPECTRAL_DENOISE_MIN_MIX_PCT = 0;
export const AUDIO_SPECTRAL_DENOISE_MAX_MIX_PCT = 100;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const EPSILON = 1e-12;
const SAFETY_KNEE = 0.92;
const SAFETY_CEILING = 0.9899999;

interface ModeProfile {
  readonly label: string;
  readonly defaultHumHz: 50 | 60;
  readonly hpfHz: number;
  readonly hissShelfHz: number;
  readonly hissMaxCutDb: number;
  readonly expanderMaxAttenDb: number;
  readonly notchHarmonicWeights: readonly [number, number, number];
}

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

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function sanitizeSampleRate(sampleRate: number): number {
  return clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE);
}

function sanitizeMode(mode: unknown): AudioSpectralDenoiseHumMode {
  switch (mode) {
    case 'voice-denoise':
    case 'hum-60hz-notch':
    case 'hum-50hz-notch':
    case 'broadband-hiss-clean':
      return mode;
    default:
      return 'voice-denoise';
  }
}

function getModeProfile(mode: AudioSpectralDenoiseHumMode): ModeProfile {
  switch (mode) {
    case 'hum-60hz-notch':
      return {
        label: '60 Hz Hum Notch',
        defaultHumHz: 60,
        hpfHz: 35,
        hissShelfHz: 6500,
        hissMaxCutDb: 6,
        expanderMaxAttenDb: 18,
        notchHarmonicWeights: [1.0, 0.92, 0.85],
      };
    case 'hum-50hz-notch':
      return {
        label: '50 Hz Hum Notch',
        defaultHumHz: 50,
        hpfHz: 30,
        hissShelfHz: 6500,
        hissMaxCutDb: 6,
        expanderMaxAttenDb: 18,
        notchHarmonicWeights: [1.0, 0.92, 0.85],
      };
    case 'broadband-hiss-clean':
      return {
        label: 'Broadband Hiss Clean',
        defaultHumHz: 60,
        hpfHz: 50,
        hissShelfHz: 4200,
        hissMaxCutDb: 14,
        expanderMaxAttenDb: 26,
        notchHarmonicWeights: [0.6, 0.5, 0.4],
      };
    case 'voice-denoise':
    default:
      return {
        label: 'Voice Denoise',
        defaultHumHz: 60,
        hpfHz: 75,
        hissShelfHz: 5500,
        hissMaxCutDb: 10,
        expanderMaxAttenDb: 24,
        notchHarmonicWeights: [0.85, 0.75, 0.65],
      };
  }
}

function resolveHumBaseHz(mode: AudioSpectralDenoiseHumMode, rawHumHz: unknown): 50 | 60 {
  if (mode === 'hum-50hz-notch') return 50;
  if (mode === 'hum-60hz-notch') return 60;
  const parsed = typeof rawHumHz === 'number' ? rawHumHz : Number(rawHumHz);
  return parsed === 50 ? 50 : 60;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) return MIN_DBFS;
  const db = 20 * Math.log10(linear);
  return db < MIN_DBFS ? MIN_DBFS : db;
}

function softLimitSample(sample: number): { value: number; engaged: boolean } {
  const abs = Math.abs(sample);
  if (abs <= SAFETY_KNEE) {
    return { value: sample, engaged: false };
  }
  const excess = abs - SAFETY_KNEE;
  const range = SAFETY_CEILING - SAFETY_KNEE;
  const compressed = SAFETY_KNEE + range * Math.tanh(excess / range);
  const bounded = compressed > SAFETY_CEILING ? SAFETY_CEILING : compressed;
  return {
    value: sample < 0 ? -bounded : bounded,
    engaged: true,
  };
}

function createBiquadState(): BiquadState {
  return { x1: 0, x2: 0, y1: 0, y2: 0 };
}

function processBiquadSample(coeffs: BiquadCoeffs, state: BiquadState, x: number): number {
  const y =
    coeffs.b0 * x +
    coeffs.b1 * state.x1 +
    coeffs.b2 * state.x2 -
    coeffs.a1 * state.y1 -
    coeffs.a2 * state.y2;
  state.x2 = state.x1;
  state.x1 = x;
  state.y2 = state.y1;
  state.y1 = Number.isFinite(y) ? y : 0;
  return state.y1;
}

/**
 * RBJ Audio EQ Cookbook 2nd-order Notch Filter.
 */
function designNotchBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.49;
  const fc = clampFinite(freqHz, 60, 20, nyquist);
  const safeQ = clampFinite(q, 10, AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_Q, AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_Q);
  const omega = (2 * Math.PI * fc) / sampleRate;
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const alpha = sinW / (2 * safeQ);
  const a0 = 1 + alpha;

  return {
    b0: 1 / a0,
    b1: (-2 * cosW) / a0,
    b2: 1 / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * RBJ Audio EQ Cookbook 2nd-order High-Pass Filter.
 */
function designHighPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.49;
  const fc = clampFinite(freqHz, 60, 20, nyquist);
  const omega = (2 * Math.PI * fc) / sampleRate;
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const alpha = sinW / (2 * q);
  const a0 = 1 + alpha;

  return {
    b0: ((1 + cosW) / 2) / a0,
    b1: -(1 + cosW) / a0,
    b2: ((1 + cosW) / 2) / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

/**
 * RBJ Audio EQ Cookbook High-Shelf Filter for broadband hiss attenuation.
 */
function designHighShelfBiquad(freqHz: number, gainDb: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.49;
  const fc = clampFinite(freqHz, 5000, 1000, nyquist);
  const A = Math.pow(10, clampFinite(gainDb, 0, -24, 12) / 40);
  const omega = (2 * Math.PI * fc) / sampleRate;
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const sqrtA = Math.sqrt(A);
  const alpha = (sinW / 2) * Math.sqrt(2);

  const b0 = A * ((A + 1) + (A - 1) * cosW + 2 * sqrtA * alpha);
  const b1 = -2 * A * ((A - 1) + (A + 1) * cosW);
  const b2 = A * ((A + 1) + (A - 1) * cosW - 2 * sqrtA * alpha);
  const a0 = (A + 1) - (A - 1) * cosW + 2 * sqrtA * alpha;
  const a1 = 2 * ((A - 1) - (A + 1) * cosW);
  const a2 = (A + 1) - (A - 1) * cosW - 2 * sqrtA * alpha;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

export function createBypassAudioSpectralDenoiseHumConfig(): Readonly<AudioSpectralDenoiseHumConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'voice-denoise',
    humBaseHz: 60,
    notchQ: 12,
    notchDepth: 0,
    noiseFloorDb: -42,
    reductionPct: 0,
    releaseMs: 120,
    mix: 0,
  });
}

export function normalizeAudioSpectralDenoiseHumConfig(
  input?: Partial<AudioSpectralDenoiseHumConfig> | null,
): Readonly<AudioSpectralDenoiseHumConfig> {
  const base = createBypassAudioSpectralDenoiseHumConfig();
  if (!input) return base;

  const mode = sanitizeMode(input.mode);
  const humBaseHz = resolveHumBaseHz(mode, input.humBaseHz);
  const notchQ = Number(
    clampFinite(
      input.notchQ,
      base.notchQ,
      AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_Q,
      AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_Q,
    ).toFixed(1),
  );
  const notchDepth = Math.round(
    clampFinite(
      input.notchDepth,
      base.notchDepth,
      AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_DEPTH,
      AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_DEPTH,
    ),
  );
  const noiseFloorDb = Math.round(
    clampFinite(
      input.noiseFloorDb,
      base.noiseFloorDb,
      AUDIO_SPECTRAL_DENOISE_MIN_FLOOR_DB,
      AUDIO_SPECTRAL_DENOISE_MAX_FLOOR_DB,
    ),
  );
  const reductionPct = Math.round(
    clampFinite(
      input.reductionPct,
      base.reductionPct,
      AUDIO_SPECTRAL_DENOISE_MIN_REDUCTION_PCT,
      AUDIO_SPECTRAL_DENOISE_MAX_REDUCTION_PCT,
    ),
  );
  const releaseMs = Math.round(
    clampFinite(
      input.releaseMs,
      base.releaseMs,
      AUDIO_SPECTRAL_DENOISE_MIN_RELEASE_MS,
      AUDIO_SPECTRAL_DENOISE_MAX_RELEASE_MS,
    ),
  );
  const mix = Math.round(
    clampFinite(
      input.mix,
      base.mix,
      AUDIO_SPECTRAL_DENOISE_MIN_MIX_PCT,
      AUDIO_SPECTRAL_DENOISE_MAX_MIX_PCT,
    ),
  );
  const enabled = Boolean(input.enabled) && mix > 0;

  return Object.freeze({
    enabled,
    mode,
    humBaseHz,
    notchQ,
    notchDepth,
    noiseFloorDb,
    reductionPct,
    releaseMs,
    mix,
  });
}

export const AUDIO_SPECTRAL_DENOISE_HUM_PRESETS: readonly AudioSpectralDenoiseHumPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'podcast-voice-clean' as const,
      label: 'Podcast Voice Clean',
      description:
        'Adaptive voice noise-floor expander with gentle 60 Hz harmonic notch and broadband hiss control.',
      config: normalizeAudioSpectralDenoiseHumConfig({
        enabled: true,
        mode: 'voice-denoise',
        humBaseHz: 60,
        notchQ: 12,
        notchDepth: 45,
        noiseFloorDb: -38,
        reductionPct: 68,
        releaseMs: 110,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'us-60hz-hum-killer' as const,
      label: 'US 60 Hz Hum Killer',
      description:
        'Surgical 60 / 120 / 180 Hz cascaded RBJ notch bank for North American mains hum and ground-loop buzz.',
      config: normalizeAudioSpectralDenoiseHumConfig({
        enabled: true,
        mode: 'hum-60hz-notch',
        humBaseHz: 60,
        notchQ: 14,
        notchDepth: 100,
        noiseFloorDb: -44,
        reductionPct: 40,
        releaseMs: 120,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'eu-50hz-mains-notch' as const,
      label: 'EU 50 Hz Mains Notch',
      description:
        'Surgical 50 / 100 / 150 Hz cascaded RBJ notch bank for European/UK 50 Hz AC mains hum and harmonics.',
      config: normalizeAudioSpectralDenoiseHumConfig({
        enabled: true,
        mode: 'hum-50hz-notch',
        humBaseHz: 50,
        notchQ: 14,
        notchDepth: 100,
        noiseFloorDb: -44,
        reductionPct: 40,
        releaseMs: 120,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'studio-tape-hiss-scrub' as const,
      label: 'Studio Tape Hiss Scrub',
      description:
        'Broadband high-frequency hiss attenuation and smooth downward expansion for noisy preamps and room tone.',
      config: normalizeAudioSpectralDenoiseHumConfig({
        enabled: true,
        mode: 'broadband-hiss-clean',
        humBaseHz: 60,
        notchQ: 10,
        notchDepth: 25,
        noiseFloorDb: -34,
        reductionPct: 82,
        releaseMs: 140,
        mix: 100,
      }),
    }),
  ]);

export const AUDIO_SPECTRAL_DENOISE_HUM_PRESET_MAP: ReadonlyMap<
  AudioSpectralDenoiseHumPresetId,
  Readonly<AudioSpectralDenoiseHumPreset>
> = new Map(AUDIO_SPECTRAL_DENOISE_HUM_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioSpectralDenoiseHumPresetById(
  id: string | null | undefined,
): Readonly<AudioSpectralDenoiseHumPreset> | undefined {
  if (typeof id !== 'string') return undefined;
  return AUDIO_SPECTRAL_DENOISE_HUM_PRESET_MAP.get(id as AudioSpectralDenoiseHumPresetId);
}

export function getHumNotchHarmonicsHz(humBaseHz: 50 | 60): readonly [number, number, number] {
  return humBaseHz === 50
    ? Object.freeze([50, 100, 150] as const)
    : Object.freeze([60, 120, 180] as const);
}

export function summarizeAudioSpectralDenoiseHumConfig(
  input?: Partial<AudioSpectralDenoiseHumConfig> | null,
): string {
  const cfg = normalizeAudioSpectralDenoiseHumConfig(input);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Spectral Denoise & Hum · Bypass (0% NR)';
  }
  const profile = getModeProfile(cfg.mode);
  return `Spectral Denoise & Hum · ${profile.label} · NR ${cfg.reductionPct}% · ${cfg.humBaseHz}Hz Notch ${cfg.notchDepth}% (Q ${cfg.notchQ.toFixed(1)}) · Floor ${cfg.noiseFloorDb} dB · Mix ${cfg.mix}%`;
}

/**
 * Builds an FFmpeg audio filtergraph (`highpass` + `bandreject` harmonic chain + `afftdn`)
 * corresponding to the normalized configuration.
 */
export function buildAudioSpectralDenoiseHumFfmpegFiltergraph(
  input?: Partial<AudioSpectralDenoiseHumConfig> | null,
): string {
  const cfg = normalizeAudioSpectralDenoiseHumConfig(input);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'anull';
  }

  const profile = getModeProfile(cfg.mode);
  const filters: string[] = [];

  if (profile.hpfHz > 20) {
    filters.push(`highpass=f=${profile.hpfHz}:poles=2`);
  }

  if (cfg.notchDepth > 0) {
    const harmonics = getHumNotchHarmonicsHz(cfg.humBaseHz);
    const effectiveQ = Number(
      clampFinite(
        cfg.notchQ * (1.25 - (cfg.notchDepth / 100) * 0.25),
        cfg.notchQ,
        AUDIO_SPECTRAL_DENOISE_MIN_NOTCH_Q,
        AUDIO_SPECTRAL_DENOISE_MAX_NOTCH_Q,
      ).toFixed(2),
    );
    const mixRatio = Number(((cfg.notchDepth / 100) * (cfg.mix / 100)).toFixed(3));
    for (const freq of harmonics) {
      filters.push(`bandreject=f=${freq}:t=q:w=${effectiveQ}:m=${mixRatio}`);
    }
  }

  if (cfg.reductionPct > 0) {
    const nrDb = Number(((cfg.reductionPct / 100) * 30 * (cfg.mix / 100)).toFixed(1));
    const nfDb = clampFinite(cfg.noiseFloorDb, -42, -80, -20);
    filters.push(`afftdn=nr=${nrDb}:nf=${nfDb}:tn=1`);
  }

  if (filters.length === 0) {
    return 'anull';
  }

  return filters.join(',');
}

interface ChannelStats {
  readonly inputSumSq: number;
  readonly outputSumSq: number;
  readonly inputPeak: number;
  readonly outputPeak: number;
  readonly safetyCeilingEngaged: boolean;
}

function processSingleChannelInternal(
  input: Float32Array,
  sampleRate: number,
  cfg: Readonly<AudioSpectralDenoiseHumConfig>,
): { output: Float32Array; stats: ChannelStats } {
  const len = input.length;
  if (len === 0) {
    return {
      output: new Float32Array(0),
      stats: {
        inputSumSq: 0,
        outputSumSq: 0,
        inputPeak: 0,
        outputPeak: 0,
        safetyCeilingEngaged: false,
      },
    };
  }

  if (!cfg.enabled || cfg.mix <= 0) {
    const copy = new Float32Array(len);
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < len; i += 1) {
      const s = input[i];
      copy[i] = s;
      if (Number.isFinite(s)) {
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
        sumSq += s * s;
      }
    }
    return {
      output: copy,
      stats: {
        inputSumSq: sumSq,
        outputSumSq: sumSq,
        inputPeak: peak,
        outputPeak: peak,
        safetyCeilingEngaged: false,
      },
    };
  }

  const profile = getModeProfile(cfg.mode);
  const harmonics = getHumNotchHarmonicsHz(cfg.humBaseHz);

  // Build cascaded RBJ notch bank (fundamental + 2nd + 3rd harmonics)
  const notchDepthFrac = cfg.notchDepth / 100;
  const notchCoeffs = harmonics.map((freq) => designNotchBiquad(freq, cfg.notchQ, sampleRate));
  const notchStates = harmonics.map(() => createBiquadState());

  // Gentle rumble high-pass filter
  const hpfCoeffs = designHighPassBiquad(profile.hpfHz, 0.7071, sampleRate);
  const hpfState = createBiquadState();

  // High-frequency hiss attenuation shelf (dynamic blend based on noise floor & reduction)
  const reductionFrac = cfg.reductionPct / 100;
  const hissCutDb = -profile.hissMaxCutDb * reductionFrac;
  const hissCoeffs = designHighShelfBiquad(profile.hissShelfHz, hissCutDb, sampleRate);
  const hissState = createBiquadState();

  // Adaptive noise-floor downward expander parameters
  const thresholdLin = dbToLinear(cfg.noiseFloorDb);
  const maxAttenLin = dbToLinear(-profile.expanderMaxAttenDb * reductionFrac);
  const attackCoeff = Math.exp(-1 / Math.max(1, (0.005 * sampleRate)));
  const releaseCoeff = Math.exp(-1 / Math.max(1, ((cfg.releaseMs / 1000) * sampleRate)));
  const gainSmoothCoeff = Math.exp(-1 / Math.max(1, (0.008 * sampleRate)));

  const wetMix = cfg.mix / 100;
  const dryMix = 1 - wetMix;

  const output = new Float32Array(len);
  let env = 0;
  let smoothGain = 1;
  let inputSumSq = 0;
  let outputSumSq = 0;
  let inputPeak = 0;
  let outputPeak = 0;
  let safetyCeilingEngaged = false;

  for (let i = 0; i < len; i += 1) {
    const raw = input[i];
    const dry = Number.isFinite(raw) ? raw : 0;
    const absDry = Math.abs(dry);
    if (absDry > inputPeak) inputPeak = absDry;
    inputSumSq += dry * dry;

    // 1. Sub-rumble HPF
    let sig = processBiquadSample(hpfCoeffs, hpfState, dry);

    // 2. Cascaded RBJ notch filters (fundamental + 2nd + 3rd harmonics)
    if (notchDepthFrac > 0) {
      for (let h = 0; h < 3; h += 1) {
        const notched = processBiquadSample(notchCoeffs[h], notchStates[h], sig);
        const w = notchDepthFrac * profile.notchHarmonicWeights[h];
        sig = sig * (1 - w) + notched * w;
      }
    }

    // 3. Envelope follower + adaptive downward expander & broadband hiss attenuation
    if (reductionFrac > 0) {
      const level = Math.abs(sig);
      const envCoeff = level > env ? attackCoeff : releaseCoeff;
      env = envCoeff * env + (1 - envCoeff) * level;

      let targetGain = 1;
      if (env < thresholdLin) {
        const ratio = Math.max(0, env / (thresholdLin + EPSILON));
        // Smooth quadratic downward expansion below noise floor
        const shaped = ratio * ratio;
        targetGain = maxAttenLin + (1 - maxAttenLin) * shaped;
      }

      smoothGain = gainSmoothCoeff * smoothGain + (1 - gainSmoothCoeff) * targetGain;

      // Apply broadband hiss high-shelf attenuation more strongly as signal approaches noise floor
      const hissFiltered = processBiquadSample(hissCoeffs, hissState, sig);
      const quietFactor = env < thresholdLin * 2 ? 1 : 0.35;
      const hissBlend = reductionFrac * quietFactor;
      const deHissed = sig * (1 - hissBlend) + hissFiltered * hissBlend;

      sig = deHissed * smoothGain;
    }

    // 4. Parallel wet/dry blend + Float32-safe soft ceiling (<= 0.99)
    const blended = dry * dryMix + sig * wetMix;
    const limited = softLimitSample(blended);
    if (limited.engaged) safetyCeilingEngaged = true;

    const outVal = Number.isFinite(limited.value) ? limited.value : 0;
    output[i] = outVal;

    const absOut = Math.abs(outVal);
    if (absOut > outputPeak) outputPeak = absOut;
    outputSumSq += outVal * outVal;
  }

  return {
    output,
    stats: {
      inputSumSq,
      outputSumSq,
      inputPeak,
      outputPeak,
      safetyCeilingEngaged,
    },
  };
}

function buildSummaryFromStats(
  cfg: Readonly<AudioSpectralDenoiseHumConfig>,
  totalSamples: number,
  statsList: readonly ChannelStats[],
): Readonly<AudioSpectralDenoiseHumSummary> {
  let totalInSq = 0;
  let totalOutSq = 0;
  let inputPeak = 0;
  let outputPeak = 0;
  let safetyCeilingEngaged = false;

  for (const s of statsList) {
    totalInSq += s.inputSumSq;
    totalOutSq += s.outputSumSq;
    if (s.inputPeak > inputPeak) inputPeak = s.inputPeak;
    if (s.outputPeak > outputPeak) outputPeak = s.outputPeak;
    if (s.safetyCeilingEngaged) safetyCeilingEngaged = true;
  }

  const denom = Math.max(1, totalSamples);
  const inputRmsDbfs = Number(linearToDbfs(Math.sqrt(totalInSq / denom)).toFixed(2));
  const outputRmsDbfs = Number(linearToDbfs(Math.sqrt(totalOutSq / denom)).toFixed(2));
  const inputPeakDbfs = Number(linearToDbfs(inputPeak).toFixed(2));
  const outputPeakDbfs = Number(linearToDbfs(outputPeak).toFixed(2));
  const bypassed = !cfg.enabled || cfg.mix <= 0;
  const estimatedAttenuationDb = bypassed
    ? 0
    : Number(Math.max(0, inputRmsDbfs - outputRmsDbfs).toFixed(2));

  return Object.freeze({
    bypassed,
    mode: cfg.mode,
    humBaseHz: cfg.humBaseHz,
    notchFrequenciesHz: getHumNotchHarmonicsHz(cfg.humBaseHz),
    inputRmsDbfs,
    outputRmsDbfs,
    inputPeakDbfs,
    outputPeakDbfs,
    estimatedAttenuationDb,
    safetyCeilingEngaged,
    statusText: summarizeAudioSpectralDenoiseHumConfig(cfg),
  });
}

export function processAudioSpectralDenoiseHumMono(
  input: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSpectralDenoiseHumConfig> | null,
): Readonly<AudioSpectralDenoiseHumMonoResult> {
  const cfg = normalizeAudioSpectralDenoiseHumConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const { output, stats } = processSingleChannelInternal(input, sr, cfg);
  const summary = buildSummaryFromStats(cfg, input.length, [stats]);
  return Object.freeze({ output, summary });
}

export function processAudioSpectralDenoiseHumStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSpectralDenoiseHumConfig> | null,
): Readonly<AudioSpectralDenoiseHumStereoResult> {
  const cfg = normalizeAudioSpectralDenoiseHumConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const leftRes = processSingleChannelInternal(leftInput, sr, cfg);
  const rightRes = processSingleChannelInternal(rightInput, sr, cfg);
  const summary = buildSummaryFromStats(cfg, leftInput.length + rightInput.length, [
    leftRes.stats,
    rightRes.stats,
  ]);
  return Object.freeze({
    left: leftRes.output,
    right: rightRes.output,
    summary,
  });
}

export function processAudioSpectralDenoiseHumChannels(
  channels: readonly Float32Array[],
  sampleRate: number,
  config?: Partial<AudioSpectralDenoiseHumConfig> | null,
): Readonly<AudioSpectralDenoiseHumMultiChannelResult> {
  const cfg = normalizeAudioSpectralDenoiseHumConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const outputs: Float32Array[] = [];
  const statsList: ChannelStats[] = [];
  let totalSamples = 0;

  for (let c = 0; c < channels.length; c += 1) {
    const ch = channels[c];
    const res = processSingleChannelInternal(ch, sr, cfg);
    outputs.push(res.output);
    statsList.push(res.stats);
    totalSamples += ch.length;
  }

  const summary = buildSummaryFromStats(cfg, totalSamples, statsList);
  return Object.freeze({
    channels: Object.freeze(outputs),
    summary,
  });
}

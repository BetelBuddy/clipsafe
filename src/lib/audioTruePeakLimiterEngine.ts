/**
 * Pure, zero-dependency, deeply frozen Audio Mastering Brickwall True-Peak Limiter
 * & LUFS Loudness Maximizer Engine.
 *
 * Capabilities:
 * - 4 switch-validated mastering modes:
 *   - `broadcast-ebu-r128`: Broadcast-safe EBU R128 mastering envelope with conservative release & -1.0 dBTP guard
 *   - `streaming-lufs-14`: Streaming loudness maximizer tailored for YouTube / Spotify -14 LUFS delivery
 *   - `podcast-voice-max`: Spoken-word maximizer with punchy vocal density & smooth syllabic release
 *   - `transparent-brickwall`: Clean transparent lookahead brickwall limiter for gentle mastering glue
 * - Lookahead Brickwall True-Peak Limiter:
 *   - `lookaheadMs` (`0.5..10 ms`, O(N) monotonic-deque lookahead envelope with smooth attack ramp)
 *   - `ceilingDb` (`-6..-0.1 dBTP`, Float32-safe brickwall ceiling)
 *   - `driveDb` (`0..18 dB`, input maximizer drive gain)
 *   - `releaseMs` (`10..500 ms`, program-dependent release scaling)
 *   - Stereo-linked gain reduction (`stereoLinkPercent: 0..100%`, default `100%` preserving stereo image)
 *   - 2x / 4x cubic Hermite / Catmull-Rom interpolated inter-sample true-peak detection
 * - Integrated LUFS & Gain-Reduction Telemetry:
 *   - Deterministic ITU-R BS.1770-4 K-weighted loudness measurement (`measureTruePeakAndLufs`)
 *   - Full processing summary returning input peak (dBFS), output true-peak (dBTP),
 *     max gain reduction (dB), average gain reduction (dB), and loudness delta (LU).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookup uses `ReadonlyMap` (`AUDIO_TRUE_PEAK_LIMITER_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input and PCM sample is validated via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and results
 *   are deeply frozen via `Object.freeze`.
 */

export type AudioTruePeakLimiterMode =
  | 'broadcast-ebu-r128'
  | 'streaming-lufs-14'
  | 'podcast-voice-max'
  | 'transparent-brickwall';

export type AudioTruePeakLimiterPresetId =
  | 'broadcast-ebu-r128'
  | 'youtube-spotify-14lufs'
  | 'podcast-voice-punch'
  | 'mastering-gentle-glue';

export type AudioTruePeakOversampleFactor = 2 | 4;

export interface AudioTruePeakLimiterConfig {
  readonly enabled: boolean;
  /** Mastering topology validated via `switch`. */
  readonly mode: AudioTruePeakLimiterMode;
  /** Input maximizer drive gain in dB (`0..18`). */
  readonly driveDb: number;
  /** Brickwall true-peak output ceiling in dBTP (`-6..-0.1`). */
  readonly ceilingDb: number;
  /** Base program-dependent release time in milliseconds (`10..500`). */
  readonly releaseMs: number;
  /** Lookahead window in milliseconds (`0.5..10`). */
  readonly lookaheadMs: number;
  /** Inter-sample true-peak oversampling factor (`2` or `4`). */
  readonly oversampleFactor: AudioTruePeakOversampleFactor;
  /** Stereo gain-reduction linking (`0..100%`; `100` preserves exact stereo image). */
  readonly stereoLinkPercent: number;
  /** Reference integrated loudness target in LUFS (`-24..-8`). */
  readonly targetLufs: number;
}

export interface AudioTruePeakLimiterPreset {
  readonly id: AudioTruePeakLimiterPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTruePeakLimiterConfig>;
}

export interface TruePeakAndLufsMeasurement {
  /** Sample peak in linear amplitude (`>= 0`). */
  readonly samplePeakLinear: number;
  /** Sample peak in dBFS (`-96..+24`). */
  readonly samplePeakDbfs: number;
  /** Interpolated inter-sample true peak in linear amplitude (`>= 0`). */
  readonly truePeakLinear: number;
  /** Interpolated inter-sample true peak in dBTP (`-96..+24`). */
  readonly truePeakDbtp: number;
  /** K-weighted integrated loudness estimate in LUFS (`-70..+12`). */
  readonly integratedLufs: number;
  /** Unweighted RMS level in dBFS (`-96..+24`). */
  readonly rmsDbfs: number;
}

export interface AudioTruePeakLimiterSummary {
  readonly bypassed: boolean;
  readonly mode: AudioTruePeakLimiterMode;
  readonly inputPeakDbfs: number;
  readonly inputTruePeakDbtp: number;
  readonly outputPeakDbfs: number;
  readonly outputTruePeakDbtp: number;
  readonly inputLufs: number;
  readonly outputLufs: number;
  readonly loudnessDeltaLu: number;
  /** Maximum gain reduction applied in positive dB (`>= 0`). */
  readonly maxGainReductionDb: number;
  /** Average gain reduction across the buffer in positive dB (`>= 0`). */
  readonly avgGainReductionDb: number;
  readonly ceilingDb: number;
  readonly oversampleFactor: AudioTruePeakOversampleFactor;
  readonly statusText: string;
}

export interface AudioTruePeakLimiterMonoResult {
  readonly output: Float32Array;
  readonly summary: Readonly<AudioTruePeakLimiterSummary>;
}

export interface AudioTruePeakLimiterStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly summary: Readonly<AudioTruePeakLimiterSummary>;
}

export const AUDIO_TRUE_PEAK_LIMITER_MIN_DRIVE_DB = 0;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_DRIVE_DB = 18;
export const AUDIO_TRUE_PEAK_LIMITER_MIN_CEILING_DB = -6;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_CEILING_DB = -0.1;
export const AUDIO_TRUE_PEAK_LIMITER_MIN_RELEASE_MS = 10;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_RELEASE_MS = 500;
export const AUDIO_TRUE_PEAK_LIMITER_MIN_LOOKAHEAD_MS = 0.5;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_LOOKAHEAD_MS = 10;
export const AUDIO_TRUE_PEAK_LIMITER_MIN_STEREO_LINK_PCT = 0;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_STEREO_LINK_PCT = 100;
export const AUDIO_TRUE_PEAK_LIMITER_MIN_TARGET_LUFS = -24;
export const AUDIO_TRUE_PEAK_LIMITER_MAX_TARGET_LUFS = -8;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const MIN_LUFS = -70;
const EPSILON = 1e-12;
// Tiny safety margin so Float32Array rounding + cubic reconstruction never exceeds ceilingDb
const TRUE_PEAK_HEADROOM_GUARD = 0.996;

interface ModeDynamicsProfile {
  readonly label: string;
  readonly releaseMultiplier: number;
  readonly adaptiveWeight: number;
  readonly softKneeRatio: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function sanitizeSample(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value > 16) return 16;
  if (value < -16) return -16;
  return value;
}

function sanitizeSampleRate(sampleRate: number): number {
  return Math.round(clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) return MIN_DBFS;
  return Math.max(MIN_DBFS, 20 * Math.log10(linear));
}

export function validateAudioTruePeakLimiterMode(
  mode: unknown,
): AudioTruePeakLimiterMode {
  switch (mode) {
    case 'broadcast-ebu-r128':
    case 'streaming-lufs-14':
    case 'podcast-voice-max':
    case 'transparent-brickwall':
      return mode;
    default:
      return 'transparent-brickwall';
  }
}

function getModeProfile(mode: AudioTruePeakLimiterMode): ModeDynamicsProfile {
  switch (mode) {
    case 'broadcast-ebu-r128':
      return {
        label: 'Broadcast EBU R128',
        releaseMultiplier: 1.25,
        adaptiveWeight: 0.72,
        softKneeRatio: 0.08,
      };
    case 'streaming-lufs-14':
      return {
        label: 'Streaming -14 LUFS',
        releaseMultiplier: 0.92,
        adaptiveWeight: 0.65,
        softKneeRatio: 0.06,
      };
    case 'podcast-voice-max':
      return {
        label: 'Podcast Voice Max',
        releaseMultiplier: 1.1,
        adaptiveWeight: 0.78,
        softKneeRatio: 0.1,
      };
    case 'transparent-brickwall':
    default:
      return {
        label: 'Transparent Brickwall',
        releaseMultiplier: 1.0,
        adaptiveWeight: 0.55,
        softKneeRatio: 0.04,
      };
  }
}

function validateOversampleFactor(value: unknown): AudioTruePeakOversampleFactor {
  return value === 2 ? 2 : 4;
}

export function normalizeAudioTruePeakLimiterConfig(
  input?: Partial<AudioTruePeakLimiterConfig> | null,
): Readonly<AudioTruePeakLimiterConfig> {
  const mode = validateAudioTruePeakLimiterMode(input?.mode);
  const enabled = input?.enabled === undefined ? false : Boolean(input.enabled);
  const driveDb = clampFinite(
    input?.driveDb,
    0,
    AUDIO_TRUE_PEAK_LIMITER_MIN_DRIVE_DB,
    AUDIO_TRUE_PEAK_LIMITER_MAX_DRIVE_DB,
  );
  const ceilingDb = clampFinite(
    input?.ceilingDb,
    -1.0,
    AUDIO_TRUE_PEAK_LIMITER_MIN_CEILING_DB,
    AUDIO_TRUE_PEAK_LIMITER_MAX_CEILING_DB,
  );
  const releaseMs = clampFinite(
    input?.releaseMs,
    120,
    AUDIO_TRUE_PEAK_LIMITER_MIN_RELEASE_MS,
    AUDIO_TRUE_PEAK_LIMITER_MAX_RELEASE_MS,
  );
  const lookaheadMs = clampFinite(
    input?.lookaheadMs,
    4.0,
    AUDIO_TRUE_PEAK_LIMITER_MIN_LOOKAHEAD_MS,
    AUDIO_TRUE_PEAK_LIMITER_MAX_LOOKAHEAD_MS,
  );
  const oversampleFactor = validateOversampleFactor(input?.oversampleFactor);
  const stereoLinkPercent = clampFinite(
    input?.stereoLinkPercent,
    100,
    AUDIO_TRUE_PEAK_LIMITER_MIN_STEREO_LINK_PCT,
    AUDIO_TRUE_PEAK_LIMITER_MAX_STEREO_LINK_PCT,
  );
  const targetLufs = clampFinite(
    input?.targetLufs,
    -14,
    AUDIO_TRUE_PEAK_LIMITER_MIN_TARGET_LUFS,
    AUDIO_TRUE_PEAK_LIMITER_MAX_TARGET_LUFS,
  );

  return Object.freeze({
    enabled,
    mode,
    driveDb,
    ceilingDb,
    releaseMs,
    lookaheadMs,
    oversampleFactor,
    stereoLinkPercent,
    targetLufs,
  });
}

export function createBypassAudioTruePeakLimiterConfig(): Readonly<AudioTruePeakLimiterConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'transparent-brickwall',
    driveDb: 0,
    ceilingDb: -1.0,
    releaseMs: 120,
    lookaheadMs: 4.0,
    oversampleFactor: 4,
    stereoLinkPercent: 100,
    targetLufs: -14,
  });
}

const RAW_PRESETS: ReadonlyArray<AudioTruePeakLimiterPreset> = [
  {
    id: 'broadcast-ebu-r128',
    label: 'Broadcast EBU R128',
    description:
      'EBU R128 broadcast safety limiter with -1.0 dBTP brickwall ceiling, 4.0 ms lookahead, and smooth 120 ms program release.',
    config: normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      mode: 'broadcast-ebu-r128',
      driveDb: 2.0,
      ceilingDb: -1.0,
      releaseMs: 120,
      lookaheadMs: 4.0,
      oversampleFactor: 4,
      stereoLinkPercent: 100,
      targetLufs: -23,
    }),
  },
  {
    id: 'youtube-spotify-14lufs',
    label: 'YouTube / Spotify -14',
    description:
      'Streaming loudness maximizer targeting -14 LUFS with +4.5 dB drive, -1.0 dBTP true-peak guard, and punchy 90 ms release.',
    config: normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      mode: 'streaming-lufs-14',
      driveDb: 4.5,
      ceilingDb: -1.0,
      releaseMs: 90,
      lookaheadMs: 3.0,
      oversampleFactor: 4,
      stereoLinkPercent: 100,
      targetLufs: -14,
    }),
  },
  {
    id: 'podcast-voice-punch',
    label: 'Podcast Voice Punch',
    description:
      'Spoken-word loudness maximizer (+6.0 dB drive, -1.5 dBTP ceiling) with 5.0 ms lookahead to tame plosives and boost vocal density.',
    config: normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      mode: 'podcast-voice-max',
      driveDb: 6.0,
      ceilingDb: -1.5,
      releaseMs: 140,
      lookaheadMs: 5.0,
      oversampleFactor: 4,
      stereoLinkPercent: 100,
      targetLufs: -16,
    }),
  },
  {
    id: 'mastering-gentle-glue',
    label: 'Mastering Gentle Glue',
    description:
      'Transparent brickwall peak catcher (+1.5 dB drive, -0.3 dBTP ceiling, 6.0 ms lookahead) for subtle final-mix loudness glue.',
    config: normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      mode: 'transparent-brickwall',
      driveDb: 1.5,
      ceilingDb: -0.3,
      releaseMs: 180,
      lookaheadMs: 6.0,
      oversampleFactor: 4,
      stereoLinkPercent: 100,
      targetLufs: -12,
    }),
  },
];

export const AUDIO_TRUE_PEAK_LIMITER_PRESETS: ReadonlyArray<Readonly<AudioTruePeakLimiterPreset>> =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_TRUE_PEAK_LIMITER_PRESET_MAP: ReadonlyMap<
  AudioTruePeakLimiterPresetId,
  Readonly<AudioTruePeakLimiterPreset>
> = new Map(
  AUDIO_TRUE_PEAK_LIMITER_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getAudioTruePeakLimiterPresetById(
  id: string,
): Readonly<AudioTruePeakLimiterPreset> {
  const found = AUDIO_TRUE_PEAK_LIMITER_PRESET_MAP.get(id as AudioTruePeakLimiterPresetId);
  return found ?? AUDIO_TRUE_PEAK_LIMITER_PRESETS[0];
}

/**
 * Evaluates 4-point Catmull-Rom cubic interpolation at fractional offset `t` in `[0, 1]`
 * between `y1` and `y2`.
 */
function cubicCatmullRom(y0: number, y1: number, y2: number, y3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * y1 +
      (-y0 + y2) * t +
      (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
      (-y0 + 3 * y1 - 3 * y2 + y3) * t3)
  );
}

/**
 * Computes the local inter-sample true peak around sample index `i` using
 * 2x (`t = 0.5`) or 4x (`t = 0.25, 0.5, 0.75`) cubic interpolation.
 */
function localInterpolatedTruePeak(
  samples: Float32Array,
  i: number,
  oversampleFactor: AudioTruePeakOversampleFactor,
  gain = 1,
): number {
  const len = samples.length;
  const y0 = i > 0 ? sanitizeSample(samples[i - 1]) * gain : 0;
  const y1 = sanitizeSample(samples[i]) * gain;
  const y2 = i + 1 < len ? sanitizeSample(samples[i + 1]) * gain : 0;
  const y3 = i + 2 < len ? sanitizeSample(samples[i + 2]) * gain : 0;

  let peak = Math.abs(y1);
  if (oversampleFactor === 2) {
    const mid = Math.abs(cubicCatmullRom(y0, y1, y2, y3, 0.5));
    if (mid > peak) peak = mid;
  } else {
    const p1 = Math.abs(cubicCatmullRom(y0, y1, y2, y3, 0.25));
    const p2 = Math.abs(cubicCatmullRom(y0, y1, y2, y3, 0.5));
    const p3 = Math.abs(cubicCatmullRom(y0, y1, y2, y3, 0.75));
    if (p1 > peak) peak = p1;
    if (p2 > peak) peak = p2;
    if (p3 > peak) peak = p3;
  }
  return peak;
}

/**
 * Measures the maximum interpolated inter-sample true peak across a single channel.
 */
export function detectInterpolatedTruePeak(
  samples: Float32Array,
  oversampleFactor: AudioTruePeakOversampleFactor = 4,
): number {
  const factor = validateOversampleFactor(oversampleFactor);
  let maxPeak = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = localInterpolatedTruePeak(samples, i, factor, 1);
    if (p > maxPeak) maxPeak = p;
  }
  return maxPeak;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

/**
 * Computes ITU-R BS.1770-4 K-weighting stage 1 (pre-filter high-shelf +4 dB @ 1681.97 Hz)
 * and stage 2 (RLB high-pass @ 38.13 Hz) biquad coefficients for arbitrary sample rates.
 */
function buildKWeightingBiquads(sampleRate: number): {
  readonly shelf: BiquadCoeffs;
  readonly highpass: BiquadCoeffs;
} {
  // Stage 1: +4 dB high-shelf at 1681.974 Hz, Q = 0.7071752369554196
  const dbGain = 3.999843853973347;
  const f0Shelf = 1681.974450955533;
  const qShelf = 0.7071752369554196;
  const kShelf = Math.tan((Math.PI * f0Shelf) / sampleRate);
  const vh = Math.pow(10, dbGain / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0Shelf = 1 + kShelf / qShelf + kShelf * kShelf;
  const shelf: BiquadCoeffs = {
    b0: (vh + (vb * kShelf) / qShelf + kShelf * kShelf) / a0Shelf,
    b1: (2 * (kShelf * kShelf - vh)) / a0Shelf,
    b2: (vh - (vb * kShelf) / qShelf + kShelf * kShelf) / a0Shelf,
    a1: (2 * (kShelf * kShelf - 1)) / a0Shelf,
    a2: (1 - kShelf / qShelf + kShelf * kShelf) / a0Shelf,
  };

  // Stage 2: RLB high-pass at 38.13547 Hz, Q = 0.5003270373238773
  const f0Hp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const kHp = Math.tan((Math.PI * f0Hp) / sampleRate);
  const a0Hp = 1 + kHp / qHp + kHp * kHp;
  const highpass: BiquadCoeffs = {
    b0: 1 / a0Hp,
    b1: -2 / a0Hp,
    b2: 1 / a0Hp,
    a1: (2 * (kHp * kHp - 1)) / a0Hp,
    a2: (1 - kHp / qHp + kHp * kHp) / a0Hp,
  };

  return { shelf, highpass };
}

function computeKWeightedMeanSquare(
  samples: Float32Array,
  shelf: BiquadCoeffs,
  highpass: BiquadCoeffs,
): number {
  const len = samples.length;
  if (len === 0) return 0;

  let sx1 = 0;
  let sx2 = 0;
  let sy1 = 0;
  let sy2 = 0;

  let hx1 = 0;
  let hx2 = 0;
  let hy1 = 0;
  let hy2 = 0;

  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const x = sanitizeSample(samples[i]);
    const sOut =
      shelf.b0 * x +
      shelf.b1 * sx1 +
      shelf.b2 * sx2 -
      shelf.a1 * sy1 -
      shelf.a2 * sy2;
    sx2 = sx1;
    sx1 = x;
    sy2 = sy1;
    sy1 = sOut;

    const hOut =
      highpass.b0 * sOut +
      highpass.b1 * hx1 +
      highpass.b2 * hx2 -
      highpass.a1 * hy1 -
      highpass.a2 * hy2;
    hx2 = hx1;
    hx1 = sOut;
    hy2 = hy1;
    hy1 = hOut;

    sumSq += hOut * hOut;
  }

  return sumSq / len;
}

/**
 * Deterministic ITU-R BS.1770-4 K-weighted LUFS, RMS, sample peak, and
 * interpolated inter-sample true-peak telemetry for mono or stereo Float32 PCM buffers.
 */
export function measureTruePeakAndLufs(
  left: Float32Array,
  right?: Float32Array,
  sampleRate = 48000,
  oversampleFactor: AudioTruePeakOversampleFactor = 4,
): Readonly<TruePeakAndLufsMeasurement> {
  const sr = sanitizeSampleRate(sampleRate);
  const factor = validateOversampleFactor(oversampleFactor);
  const isStereo = right !== undefined;
  const len = isStereo ? Math.min(left.length, right.length) : left.length;

  if (len === 0) {
    return Object.freeze({
      samplePeakLinear: 0,
      samplePeakDbfs: MIN_DBFS,
      truePeakLinear: 0,
      truePeakDbtp: MIN_DBFS,
      integratedLufs: MIN_LUFS,
      rmsDbfs: MIN_DBFS,
    });
  }

  let samplePeak = 0;
  let truePeak = 0;
  let sumSq = 0;

  for (let i = 0; i < len; i++) {
    const sL = sanitizeSample(left[i]);
    const aL = Math.abs(sL);
    if (aL > samplePeak) samplePeak = aL;
    sumSq += sL * sL;

    const tpL = localInterpolatedTruePeak(left, i, factor, 1);
    if (tpL > truePeak) truePeak = tpL;

    if (isStereo && right) {
      const sR = sanitizeSample(right[i]);
      const aR = Math.abs(sR);
      if (aR > samplePeak) samplePeak = aR;
      sumSq += sR * sR;

      const tpR = localInterpolatedTruePeak(right, i, factor, 1);
      if (tpR > truePeak) truePeak = tpR;
    }
  }

  const rmsLinear = Math.sqrt(sumSq / (isStereo ? len * 2 : len));
  const { shelf, highpass } = buildKWeightingBiquads(sr);
  const msL = computeKWeightedMeanSquare(
    left.length === len ? left : left.subarray(0, len),
    shelf,
    highpass,
  );
  const msR =
    isStereo && right
      ? computeKWeightedMeanSquare(
          right.length === len ? right : right.subarray(0, len),
          shelf,
          highpass,
        )
      : 0;
  // BS.1770-4 stereo sums channel mean squares (G_i = 1.0 for L and R)
  const totalMeanSq = isStereo ? msL + msR : msL;
  const integratedLufs =
    totalMeanSq <= EPSILON
      ? MIN_LUFS
      : Math.max(MIN_LUFS, -0.691 + 10 * Math.log10(totalMeanSq));

  return Object.freeze({
    samplePeakLinear: samplePeak,
    samplePeakDbfs: linearToDbfs(samplePeak),
    truePeakLinear: truePeak,
    truePeakDbtp: linearToDbfs(truePeak),
    integratedLufs,
    rmsDbfs: linearToDbfs(rmsLinear),
  });
}

/**
 * Computes an O(N) forward-looking sliding minimum over `[i, min(n - 1, i + windowSamples)]`
 * using a monotonic deque backed by a typed `Int32Array`.
 */
function computeLookaheadMinGain(
  requiredGain: Float32Array,
  windowSamples: number,
): Float32Array {
  const n = requiredGain.length;
  const lookaheadMin = new Float32Array(n);
  if (n === 0) return lookaheadMin;

  const deque = new Int32Array(n);
  let head = 0;
  let tail = 0;

  // Traverse backwards so the window for index `i` is `[i, i + windowSamples]`
  for (let i = n - 1; i >= 0; i--) {
    const val = requiredGain[i];
    while (tail > head && requiredGain[deque[tail - 1]] >= val) {
      tail--;
    }
    deque[tail] = i;
    tail++;

    const maxIdx = i + windowSamples;
    while (tail > head && deque[head] > maxIdx) {
      head++;
    }
    lookaheadMin[i] = requiredGain[deque[head]];
  }

  return lookaheadMin;
}

/**
 * Smooths the lookahead gain envelope with fast lookahead attack and
 * program-dependent release so brief transients recover quickly while
 * sustained loud passages release smoothly without pumping.
 */
function smoothGainEnvelope(
  lookaheadMin: Float32Array,
  sampleRate: number,
  lookaheadSamples: number,
  releaseMs: number,
  profile: ModeDynamicsProfile,
): Float32Array {
  const n = lookaheadMin.length;
  const smoothed = new Float32Array(n);
  if (n === 0) return smoothed;

  const attackSamples = Math.max(1, lookaheadSamples);
  const attackCoeff = Math.exp(-3.0 / attackSamples);

  const effectiveReleaseMs = Math.max(10, releaseMs * profile.releaseMultiplier);
  const fastReleaseCoeff = Math.exp(-1000 / (Math.max(8, effectiveReleaseMs * 0.28) * sampleRate));
  const slowReleaseCoeff = Math.exp(-1000 / (effectiveReleaseMs * sampleRate));
  const programCoeff = Math.exp(-1000 / (Math.max(40, effectiveReleaseMs * 1.4) * sampleRate));

  let currentGain = 1.0;
  let slowEnvelope = 1.0;

  for (let i = 0; i < n; i++) {
    const target = lookaheadMin[i];
    // Track sustained compression depth for program-dependent release
    if (target < slowEnvelope) {
      slowEnvelope = attackCoeff * slowEnvelope + (1 - attackCoeff) * target;
    } else {
      slowEnvelope = programCoeff * slowEnvelope + (1 - programCoeff) * target;
    }

    if (target < currentGain) {
      // Smoothly ramp down during lookahead, never exceeding the brickwall target
      const ramped = attackCoeff * currentGain + (1 - attackCoeff) * target;
      currentGain = ramped < target ? ramped : target;
    } else {
      // Blend fast vs. slow release based on sustained reduction depth
      const sustainedDepth = Math.min(1, Math.max(0, (1 - slowEnvelope) * 2.5));
      const adaptiveMix = sustainedDepth * profile.adaptiveWeight;
      const releaseCoeff =
        fastReleaseCoeff * (1 - adaptiveMix) + slowReleaseCoeff * adaptiveMix;
      currentGain = releaseCoeff * currentGain + (1 - releaseCoeff) * target;
      if (currentGain > 1.0) currentGain = 1.0;
    }

    // Hard guarantee: smoothed envelope never exceeds the required brickwall gain
    smoothed[i] = currentGain < target ? currentGain : target;
  }

  return smoothed;
}

/**
 * Applies a final true-peak verification pass so cubic-interpolated inter-sample peaks
 * and Float32 quantization strictly respect `ceilingLinear`.
 */
function enforceTruePeakBrickwall(
  samples: Float32Array,
  ceilingLinear: number,
  oversampleFactor: AudioTruePeakOversampleFactor,
): void {
  const safeCeiling = Math.fround(ceilingLinear * TRUE_PEAK_HEADROOM_GUARD);
  const n = samples.length;
  // First clamp sample amplitudes strictly inside safeCeiling
  for (let i = 0; i < n; i++) {
    const s = sanitizeSample(samples[i]);
    if (s > safeCeiling) {
      samples[i] = safeCeiling;
    } else if (s < -safeCeiling) {
      samples[i] = -safeCeiling;
    } else {
      samples[i] = s;
    }
  }

  // Second pass: attenuate any residual inter-sample overshoot on local 4-sample neighborhoods
  for (let i = 0; i < n; i++) {
    const tp = localInterpolatedTruePeak(samples, i, oversampleFactor, 1);
    if (tp > safeCeiling && tp > EPSILON) {
      const scale = (safeCeiling / tp) * 0.999;
      samples[i] *= scale;
      if (i + 1 < n) {
        samples[i + 1] *= scale;
      }
    }
  }
}

function isExplicitBypass(
  rawConfig?: Partial<AudioTruePeakLimiterConfig> | null,
  normalized?: Readonly<AudioTruePeakLimiterConfig>,
): boolean {
  if (!normalized || !normalized.enabled) return true;
  if (
    rawConfig &&
    typeof rawConfig.driveDb === 'number' &&
    rawConfig.driveDb === 0 &&
    typeof rawConfig.ceilingDb === 'number' &&
    rawConfig.ceilingDb >= 0
  ) {
    return true;
  }
  return false;
}

export function summarizeAudioTruePeakLimiterConfig(
  config: Partial<AudioTruePeakLimiterConfig> | Readonly<AudioTruePeakLimiterConfig>,
): string {
  const normalized = normalizeAudioTruePeakLimiterConfig(config);
  if (!normalized.enabled) {
    return 'True-Peak Limiter · Bypass (0.0 dB drive)';
  }
  const profile = getModeProfile(normalized.mode);
  return (
    `True-Peak Limiter · ${profile.label} · Drive +${normalized.driveDb.toFixed(1)} dB · ` +
    `Ceiling ${normalized.ceilingDb.toFixed(1)} dBTP · Release ${Math.round(normalized.releaseMs)} ms · ` +
    `Lookahead ${normalized.lookaheadMs.toFixed(1)} ms (${normalized.oversampleFactor}× TP)`
  );
}

/**
 * Processes a mono Float32 PCM buffer through the lookahead brickwall true-peak limiter
 * and LUFS loudness maximizer. Never mutates `input`.
 */
export function processAudioTruePeakLimiterMono(
  input: Float32Array,
  config?: Partial<AudioTruePeakLimiterConfig> | null,
  sampleRate = 48000,
): Readonly<AudioTruePeakLimiterMonoResult> {
  const normalized = normalizeAudioTruePeakLimiterConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const inputMetrics = measureTruePeakAndLufs(input, undefined, sr, normalized.oversampleFactor);

  if (isExplicitBypass(config, normalized) || input.length === 0) {
    const copy = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) {
      copy[i] = input[i];
    }
    const summary: AudioTruePeakLimiterSummary = Object.freeze({
      bypassed: true,
      mode: normalized.mode,
      inputPeakDbfs: inputMetrics.samplePeakDbfs,
      inputTruePeakDbtp: inputMetrics.truePeakDbtp,
      outputPeakDbfs: inputMetrics.samplePeakDbfs,
      outputTruePeakDbtp: inputMetrics.truePeakDbtp,
      inputLufs: inputMetrics.integratedLufs,
      outputLufs: inputMetrics.integratedLufs,
      loudnessDeltaLu: 0,
      maxGainReductionDb: 0,
      avgGainReductionDb: 0,
      ceilingDb: normalized.ceilingDb,
      oversampleFactor: normalized.oversampleFactor,
      statusText: summarizeAudioTruePeakLimiterConfig({ ...normalized, enabled: false }),
    });
    return Object.freeze({ output: copy, summary });
  }

  const n = input.length;
  const profile = getModeProfile(normalized.mode);
  const driveLin = dbToLinear(normalized.driveDb);
  const ceilingLin = dbToLinear(normalized.ceilingDb);
  const detectorCeiling = ceilingLin * TRUE_PEAK_HEADROOM_GUARD;
  const lookaheadSamples = Math.max(1, Math.round((normalized.lookaheadMs * sr) / 1000));

  const requiredGain = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tp = localInterpolatedTruePeak(input, i, normalized.oversampleFactor, driveLin);
    if (tp > detectorCeiling && tp > EPSILON) {
      requiredGain[i] = detectorCeiling / tp;
    } else {
      requiredGain[i] = 1.0;
    }
  }

  const lookaheadMin = computeLookaheadMinGain(requiredGain, lookaheadSamples);
  const envelope = smoothGainEnvelope(
    lookaheadMin,
    sr,
    lookaheadSamples,
    normalized.releaseMs,
    profile,
  );

  const output = new Float32Array(n);
  let minGain = 1.0;
  let grDbSum = 0;

  for (let i = 0; i < n; i++) {
    const g = envelope[i];
    if (g < minGain) minGain = g;
    const grDb = g < 1.0 ? -20 * Math.log10(Math.max(EPSILON, g)) : 0;
    grDbSum += grDb;
    output[i] = sanitizeSample(input[i]) * driveLin * g;
  }

  enforceTruePeakBrickwall(output, ceilingLin, normalized.oversampleFactor);

  const outputMetrics = measureTruePeakAndLufs(output, undefined, sr, normalized.oversampleFactor);
  const maxGainReductionDb = minGain < 1.0 ? -20 * Math.log10(Math.max(EPSILON, minGain)) : 0;
  const avgGainReductionDb = grDbSum / n;

  const summary: AudioTruePeakLimiterSummary = Object.freeze({
    bypassed: false,
    mode: normalized.mode,
    inputPeakDbfs: inputMetrics.samplePeakDbfs,
    inputTruePeakDbtp: inputMetrics.truePeakDbtp,
    outputPeakDbfs: outputMetrics.samplePeakDbfs,
    outputTruePeakDbtp: outputMetrics.truePeakDbtp,
    inputLufs: inputMetrics.integratedLufs,
    outputLufs: outputMetrics.integratedLufs,
    loudnessDeltaLu: outputMetrics.integratedLufs - inputMetrics.integratedLufs,
    maxGainReductionDb,
    avgGainReductionDb,
    ceilingDb: normalized.ceilingDb,
    oversampleFactor: normalized.oversampleFactor,
    statusText: summarizeAudioTruePeakLimiterConfig(normalized),
  });

  return Object.freeze({ output, summary });
}

/**
 * Processes a stereo Float32 PCM buffer pair through the stereo-linked lookahead
 * brickwall true-peak limiter & LUFS loudness maximizer. Never mutates `left` or `right`.
 */
export function processAudioTruePeakLimiterStereo(
  left: Float32Array,
  right: Float32Array,
  config?: Partial<AudioTruePeakLimiterConfig> | null,
  sampleRate = 48000,
): Readonly<AudioTruePeakLimiterStereoResult> {
  const normalized = normalizeAudioTruePeakLimiterConfig(config);
  const sr = sanitizeSampleRate(sampleRate);
  const n = Math.min(left.length, right.length);
  const leftView = left.length === n ? left : left.subarray(0, n);
  const rightView = right.length === n ? right : right.subarray(0, n);
  const inputMetrics = measureTruePeakAndLufs(leftView, rightView, sr, normalized.oversampleFactor);

  if (isExplicitBypass(config, normalized) || n === 0) {
    const outL = new Float32Array(n);
    const outR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      outL[i] = leftView[i];
      outR[i] = rightView[i];
    }
    const summary: AudioTruePeakLimiterSummary = Object.freeze({
      bypassed: true,
      mode: normalized.mode,
      inputPeakDbfs: inputMetrics.samplePeakDbfs,
      inputTruePeakDbtp: inputMetrics.truePeakDbtp,
      outputPeakDbfs: inputMetrics.samplePeakDbfs,
      outputTruePeakDbtp: inputMetrics.truePeakDbtp,
      inputLufs: inputMetrics.integratedLufs,
      outputLufs: inputMetrics.integratedLufs,
      loudnessDeltaLu: 0,
      maxGainReductionDb: 0,
      avgGainReductionDb: 0,
      ceilingDb: normalized.ceilingDb,
      oversampleFactor: normalized.oversampleFactor,
      statusText: summarizeAudioTruePeakLimiterConfig({ ...normalized, enabled: false }),
    });
    return Object.freeze({ left: outL, right: outR, summary });
  }

  const profile = getModeProfile(normalized.mode);
  const driveLin = dbToLinear(normalized.driveDb);
  const ceilingLin = dbToLinear(normalized.ceilingDb);
  const detectorCeiling = ceilingLin * TRUE_PEAK_HEADROOM_GUARD;
  const lookaheadSamples = Math.max(1, Math.round((normalized.lookaheadMs * sr) / 1000));
  const linkRatio = normalized.stereoLinkPercent / 100;

  const reqGainL = new Float32Array(n);
  const reqGainR = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const tpL = localInterpolatedTruePeak(leftView, i, normalized.oversampleFactor, driveLin);
    const tpR = localInterpolatedTruePeak(rightView, i, normalized.oversampleFactor, driveLin);
    const rawL = tpL > detectorCeiling && tpL > EPSILON ? detectorCeiling / tpL : 1.0;
    const rawR = tpR > detectorCeiling && tpR > EPSILON ? detectorCeiling / tpR : 1.0;
    const linked = rawL < rawR ? rawL : rawR;
    // Stereo-linked gain reduction: at 100% link both channels get identical gain reduction
    reqGainL[i] = linkRatio * linked + (1 - linkRatio) * rawL;
    reqGainR[i] = linkRatio * linked + (1 - linkRatio) * rawR;
  }

  const lookaheadL = computeLookaheadMinGain(reqGainL, lookaheadSamples);
  const envelopeL = smoothGainEnvelope(
    lookaheadL,
    sr,
    lookaheadSamples,
    normalized.releaseMs,
    profile,
  );

  // When 100% stereo-linked, share the exact envelope to preserve stereo image
  const envelopeR =
    linkRatio >= 0.999
      ? envelopeL
      : smoothGainEnvelope(
          computeLookaheadMinGain(reqGainR, lookaheadSamples),
          sr,
          lookaheadSamples,
          normalized.releaseMs,
          profile,
        );

  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  let minGain = 1.0;
  let grDbSum = 0;

  for (let i = 0; i < n; i++) {
    const gL = envelopeL[i];
    const gR = envelopeR[i];
    const stepMin = gL < gR ? gL : gR;
    if (stepMin < minGain) minGain = stepMin;
    const grDb = stepMin < 1.0 ? -20 * Math.log10(Math.max(EPSILON, stepMin)) : 0;
    grDbSum += grDb;
    outL[i] = sanitizeSample(leftView[i]) * driveLin * gL;
    outR[i] = sanitizeSample(rightView[i]) * driveLin * gR;
  }

  enforceTruePeakBrickwall(outL, ceilingLin, normalized.oversampleFactor);
  enforceTruePeakBrickwall(outR, ceilingLin, normalized.oversampleFactor);

  const outputMetrics = measureTruePeakAndLufs(outL, outR, sr, normalized.oversampleFactor);
  const maxGainReductionDb = minGain < 1.0 ? -20 * Math.log10(Math.max(EPSILON, minGain)) : 0;
  const avgGainReductionDb = grDbSum / n;

  const summary: AudioTruePeakLimiterSummary = Object.freeze({
    bypassed: false,
    mode: normalized.mode,
    inputPeakDbfs: inputMetrics.samplePeakDbfs,
    inputTruePeakDbtp: inputMetrics.truePeakDbtp,
    outputPeakDbfs: outputMetrics.samplePeakDbfs,
    outputTruePeakDbtp: outputMetrics.truePeakDbtp,
    inputLufs: inputMetrics.integratedLufs,
    outputLufs: outputMetrics.integratedLufs,
    loudnessDeltaLu: outputMetrics.integratedLufs - inputMetrics.integratedLufs,
    maxGainReductionDb,
    avgGainReductionDb,
    ceilingDb: normalized.ceilingDb,
    oversampleFactor: normalized.oversampleFactor,
    statusText: summarizeAudioTruePeakLimiterConfig(normalized),
  });

  return Object.freeze({ left: outL, right: outR, summary });
}

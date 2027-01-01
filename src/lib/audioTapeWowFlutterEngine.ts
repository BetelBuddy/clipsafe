/**
 * Pro-NLE Phase 109 — Pure Zero-Dependency Audio Vinyl/Tape Pitch Wow,
 * Flutter & Warm Lo-Fi Character Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - 4 switch-validated analog transport modes:
 *   'cassette-wow-flutter' | 'reel-to-reel-15ips' | 'vinyl-warp-drift' | 'broken-tape-wobble'
 * - Fractional linear-interpolated modulated delay line driven by dual-LFO
 *   slow wow (0.1..2.0 Hz) + fast flutter (2.0..15.0 Hz) oscillators with subtle
 *   L/R stereo phase offset for organic analog width
 * - One-pole analog high-frequency rolloff + unity-normalized tanh tape warmth saturation
 * - Deterministic Mulberry32 tape hiss generator (zero Math.random())
 * - Parallel dry/wet mix (0..100%) and Float32-safe soft-knee ceiling strictly <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero dynamic plain-object indexing, zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, mix === 0, or empty buffers
 */

export type AudioTapeWowFlutterMode =
  | 'cassette-wow-flutter'
  | 'reel-to-reel-15ips'
  | 'vinyl-warp-drift'
  | 'broken-tape-wobble';

export type AudioTapeWowFlutterPresetId =
  | 'lo-fi-cassette-deck'
  | 'warm-reel-master'
  | 'warped-vinyl-33rpm'
  | 'dreamy-tape-drift';

export interface AudioTapeWowFlutterConfig {
  readonly enabled: boolean;
  readonly mode: AudioTapeWowFlutterMode;
  /** Slow pitch wow modulation depth percentage (0..100). */
  readonly wowDepthPct: number;
  /** Slow pitch wow LFO rate in Hz (0.1..2.0). */
  readonly wowRateHz: number;
  /** Fast mechanical flutter modulation depth percentage (0..100). */
  readonly flutterDepthPct: number;
  /** Fast mechanical flutter LFO rate in Hz (2.0..15.0). */
  readonly flutterRateHz: number;
  /** Analog high-frequency rolloff & tanh tape warmth saturation percentage (0..100). */
  readonly tapeWarmthPct: number;
  /** Deterministic analog tape hiss / vinyl surface floor percentage (0..100). */
  readonly hissLevelPct: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioTapeWowFlutterPreset {
  readonly id: AudioTapeWowFlutterPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTapeWowFlutterConfig>;
}

export interface AudioTapeWowFlutterTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly maxPitchDeviationCents: number;
  readonly effectiveLpfCutoffHz: number;
  readonly hissFloorDb: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioTapeWowFlutterMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioTapeWowFlutterStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioTapeWowFlutterConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioTapeWowFlutterTelemetry>;
}

interface ModeTapeProfile {
  readonly wowMaxMs: number;
  readonly flutterMaxMs: number;
  readonly stereoPhaseOffsetRad: number;
  readonly warmthCutoffMinHz: number;
  readonly saturationDrive: number;
  readonly hissGainScale: number;
  readonly wowHarmonicBlend: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_PCT = 0;
const MAX_PCT = 100;
const MIN_WOW_RATE_HZ = 0.1;
const MAX_WOW_RATE_HZ = 2.0;
const MIN_FLUTTER_RATE_HZ = 2.0;
const MAX_FLUTTER_RATE_HZ = 15.0;
const MAX_ANALOG_CUTOFF_HZ = 18500;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;
const MULBERRY_SEED_LEFT = 0x54617065;
const MULBERRY_SEED_RIGHT = 0x576f7746;

export const AUDIO_TAPE_WOW_FLUTTER_MODES: readonly AudioTapeWowFlutterMode[] = Object.freeze([
  'cassette-wow-flutter',
  'reel-to-reel-15ips',
  'vinyl-warp-drift',
  'broken-tape-wobble',
]);

export const DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG: Readonly<AudioTapeWowFlutterConfig> =
  Object.freeze({
    enabled: false,
    mode: 'cassette-wow-flutter',
    wowDepthPct: 36,
    wowRateHz: 0.6,
    flutterDepthPct: 24,
    flutterRateHz: 6.5,
    tapeWarmthPct: 42,
    hissLevelPct: 18,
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

/**
 * Deterministic Mulberry32 PRNG returning values in [-1, 1]. Zero Math.random().
 */
function createMulberry32(initialSeed: number): () => number {
  let state = initialSeed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return u * 2 - 1;
  };
}

function getModeTapeProfile(mode: AudioTapeWowFlutterMode): ModeTapeProfile {
  switch (mode) {
    case 'cassette-wow-flutter':
      return {
        wowMaxMs: 4.2,
        flutterMaxMs: 0.95,
        stereoPhaseOffsetRad: 0.38,
        warmthCutoffMinHz: 4200,
        saturationDrive: 1.55,
        hissGainScale: 0.022,
        wowHarmonicBlend: 0.18,
      };
    case 'reel-to-reel-15ips':
      return {
        wowMaxMs: 1.8,
        flutterMaxMs: 0.45,
        stereoPhaseOffsetRad: 0.22,
        warmthCutoffMinHz: 7600,
        saturationDrive: 1.15,
        hissGainScale: 0.011,
        wowHarmonicBlend: 0.1,
      };
    case 'vinyl-warp-drift':
      return {
        wowMaxMs: 6.0,
        flutterMaxMs: 0.55,
        stereoPhaseOffsetRad: 0.3,
        warmthCutoffMinHz: 5200,
        saturationDrive: 1.35,
        hissGainScale: 0.018,
        wowHarmonicBlend: 0.22,
      };
    case 'broken-tape-wobble':
      return {
        wowMaxMs: 9.2,
        flutterMaxMs: 1.75,
        stereoPhaseOffsetRad: 0.62,
        warmthCutoffMinHz: 2900,
        saturationDrive: 2.1,
        hissGainScale: 0.032,
        wowHarmonicBlend: 0.32,
      };
  }
}

export function sanitizeAudioTapeWowFlutterMode(
  mode: unknown,
  fallback: AudioTapeWowFlutterMode = DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.mode,
): AudioTapeWowFlutterMode {
  switch (mode) {
    case 'cassette-wow-flutter':
    case 'reel-to-reel-15ips':
    case 'vinyl-warp-drift':
    case 'broken-tape-wobble':
      return mode;
    default:
      return fallback;
  }
}

export function getAudioTapeWowFlutterModeLabel(mode: AudioTapeWowFlutterMode): string {
  switch (mode) {
    case 'cassette-wow-flutter':
      return 'Cassette Wow & Flutter';
    case 'reel-to-reel-15ips':
      return 'Reel-to-Reel 15 IPS';
    case 'vinyl-warp-drift':
      return 'Vinyl Warp Drift';
    case 'broken-tape-wobble':
      return 'Broken Tape Wobble';
  }
}

export function sanitizeAudioTapeWowFlutterConfig(
  raw?: Partial<AudioTapeWowFlutterConfig> | null,
): Readonly<AudioTapeWowFlutterConfig> {
  const input = raw && typeof raw === 'object' ? raw : {};
  const enabled =
    typeof input.enabled === 'boolean'
      ? input.enabled
      : DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.enabled;
  const mode = sanitizeAudioTapeWowFlutterMode(
    input.mode,
    DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.mode,
  );
  const wowDepthPct = roundTo(
    clampFinite(
      input.wowDepthPct,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.wowDepthPct,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const wowRateHz = roundTo(
    clampFinite(
      input.wowRateHz,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.wowRateHz,
      MIN_WOW_RATE_HZ,
      MAX_WOW_RATE_HZ,
    ),
    2,
  );
  const flutterDepthPct = roundTo(
    clampFinite(
      input.flutterDepthPct,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.flutterDepthPct,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const flutterRateHz = roundTo(
    clampFinite(
      input.flutterRateHz,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.flutterRateHz,
      MIN_FLUTTER_RATE_HZ,
      MAX_FLUTTER_RATE_HZ,
    ),
    2,
  );
  const tapeWarmthPct = roundTo(
    clampFinite(
      input.tapeWarmthPct,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.tapeWarmthPct,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const hissLevelPct = roundTo(
    clampFinite(
      input.hissLevelPct,
      DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.hissLevelPct,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(input.mix, DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.mix, MIN_PCT, MAX_PCT),
    1,
  );

  return Object.freeze({
    enabled,
    mode,
    wowDepthPct,
    wowRateHz,
    flutterDepthPct,
    flutterRateHz,
    tapeWarmthPct,
    hissLevelPct,
    mix,
  });
}

export function createBypassAudioTapeWowFlutterConfig(): Readonly<AudioTapeWowFlutterConfig> {
  return DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG;
}

const RAW_PRESETS: readonly AudioTapeWowFlutterPreset[] = [
  {
    id: 'lo-fi-cassette-deck',
    label: 'Lo-Fi Cassette Deck',
    description:
      'Nostalgic Type-I cassette deck character with gentle wow, capstan flutter, warm 7 kHz rolloff, and subtle tape hiss.',
    config: sanitizeAudioTapeWowFlutterConfig({
      enabled: true,
      mode: 'cassette-wow-flutter',
      wowDepthPct: 42,
      wowRateHz: 0.65,
      flutterDepthPct: 32,
      flutterRateHz: 7.2,
      tapeWarmthPct: 58,
      hissLevelPct: 26,
      mix: 88,
    }),
  },
  {
    id: 'warm-reel-master',
    label: 'Warm Reel Master',
    description:
      'Studio 15 IPS two-track tape master polish with ultra-subtle pitch movement, velvety tanh warmth, and whisper-low hiss.',
    config: sanitizeAudioTapeWowFlutterConfig({
      enabled: true,
      mode: 'reel-to-reel-15ips',
      wowDepthPct: 16,
      wowRateHz: 0.35,
      flutterDepthPct: 12,
      flutterRateHz: 5.0,
      tapeWarmthPct: 38,
      hissLevelPct: 8,
      mix: 76,
    }),
  },
  {
    id: 'warped-vinyl-33rpm',
    label: 'Warped Vinyl 33 RPM',
    description:
      'Sun-warped 33.3 RPM LP drift (0.55 Hz platter cycle) with warm stylus rolloff and organic analog surface floor.',
    config: sanitizeAudioTapeWowFlutterConfig({
      enabled: true,
      mode: 'vinyl-warp-drift',
      wowDepthPct: 62,
      wowRateHz: 0.55,
      flutterDepthPct: 18,
      flutterRateHz: 4.4,
      tapeWarmthPct: 52,
      hissLevelPct: 30,
      mix: 92,
    }),
  },
  {
    id: 'dreamy-tape-drift',
    label: 'Dreamy Tape Drift',
    description:
      'Expressive worn-transport wobble for ambient pads, synthwave leads, and lo-fi beats with lush saturation and hiss.',
    config: sanitizeAudioTapeWowFlutterConfig({
      enabled: true,
      mode: 'broken-tape-wobble',
      wowDepthPct: 74,
      wowRateHz: 0.85,
      flutterDepthPct: 56,
      flutterRateHz: 10.5,
      tapeWarmthPct: 72,
      hissLevelPct: 38,
      mix: 94,
    }),
  },
];

export const AUDIO_TAPE_WOW_FLUTTER_PRESETS: readonly Readonly<AudioTapeWowFlutterPreset>[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze({ ...preset })));

export const AUDIO_TAPE_WOW_FLUTTER_PRESET_MAP: ReadonlyMap<
  AudioTapeWowFlutterPresetId,
  Readonly<AudioTapeWowFlutterPreset>
> = new Map(AUDIO_TAPE_WOW_FLUTTER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioTapeWowFlutterPresetById(
  id: unknown,
): Readonly<AudioTapeWowFlutterPreset> | null {
  if (typeof id !== 'string') return null;
  const preset = AUDIO_TAPE_WOW_FLUTTER_PRESET_MAP.get(id as AudioTapeWowFlutterPresetId);
  return preset ?? null;
}

function computeStereoRmsAndPeak(
  left: Float32Array,
  right: Float32Array,
  length: number,
): { rmsDb: number; peakLinear: number } {
  if (length <= 0) {
    return { rmsDb: MIN_DB, peakLinear: 0 };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < length; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumSq += l * l + r * r;
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  const rms = Math.sqrt(sumSq / (2 * length));
  return {
    rmsDb: roundTo(linearToDb(rms), 2),
    peakLinear: roundTo(peak, 6),
  };
}

function readRingInterpolated(
  ring: Float32Array,
  ringSize: number,
  writeIdx: number,
  delaySamples: number,
): number {
  let readPos = writeIdx - delaySamples;
  while (readPos < 0) readPos += ringSize;
  while (readPos >= ringSize) readPos -= ringSize;
  const idx0 = Math.floor(readPos) % ringSize;
  const idx1 = (idx0 + 1) % ringSize;
  const frac = readPos - Math.floor(readPos);
  const s0 = ring[idx0] ?? 0;
  const s1 = ring[idx1] ?? 0;
  return s0 + (s1 - s0) * frac;
}

function applyTapeWarmthSaturation(sample: number, drive: number, invTanhDrive: number): number {
  if (drive <= 1.0001) return sample;
  return Math.tanh(sample * drive) * invTanhDrive;
}

export function processAudioTapeWowFlutterStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioTapeWowFlutterConfig> | null,
): Readonly<AudioTapeWowFlutterStereoResult> {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioTapeWowFlutterConfig(rawConfig);
  const profile = getModeTapeProfile(config.mode);
  const length = Math.min(left.length, right.length);
  const bypassed = !config.enabled || config.mix <= 0 || length === 0;

  if (bypassed) {
    const outLeft = new Float32Array(left);
    const outRight = new Float32Array(right);
    const metrics = computeStereoRmsAndPeak(outLeft, outRight, length);
    const telemetry: AudioTapeWowFlutterTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      maxPitchDeviationCents: 0,
      effectiveLpfCutoffHz: MAX_ANALOG_CUTOFF_HZ,
      hissFloorDb: MIN_DB,
      peakCeilingLinear: metrics.peakLinear,
      activeMode: config.mode,
      bypassed: true,
      ceilingSafe: metrics.peakLinear <= 0.99,
    });
    return Object.freeze({
      left: outLeft,
      right: outRight,
      sampleRate: safeRate,
      config,
      bypassed: true,
      telemetry,
    });
  }

  const inputMetrics = computeStereoRmsAndPeak(left, right, length);
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  // Dual-LFO delay excursions in samples
  const wowAmpSamples = ((config.wowDepthPct / 100) * profile.wowMaxMs * safeRate) / 1000;
  const flutterAmpSamples =
    ((config.flutterDepthPct / 100) * profile.flutterMaxMs * safeRate) / 1000;
  const maxExcursionSamples =
    wowAmpSamples * (1 + profile.wowHarmonicBlend) + flutterAmpSamples;
  const baseDelaySamples = maxExcursionSamples + 2;
  const ringSize = Math.max(64, Math.ceil(baseDelaySamples * 2 + 16));

  const ringL = new Float32Array(ringSize);
  const ringR = new Float32Array(ringSize);

  // Analog one-pole high-frequency rolloff + gentle tanh warmth saturation
  const nyquistSafeMax = Math.min(MAX_ANALOG_CUTOFF_HZ, safeRate * 0.44);
  const warmthNorm = config.tapeWarmthPct / 100;
  const minCutoffHz = Math.min(nyquistSafeMax, profile.warmthCutoffMinHz);
  const effectiveCutoffHz = Math.max(
    minCutoffHz,
    nyquistSafeMax *
      Math.pow(minCutoffHz / Math.max(minCutoffHz + 1, nyquistSafeMax), warmthNorm),
  );
  const lpfAlpha = 1 - Math.exp((-TWO_PI * effectiveCutoffHz) / safeRate);
  const satDrive = 1 + warmthNorm * profile.saturationDrive;
  const invTanhDrive = satDrive > 1.0001 ? 1 / Math.tanh(satDrive) : 1;

  // Deterministic Mulberry32 tape hiss generator (zero Math.random())
  const nextNoiseL = createMulberry32(MULBERRY_SEED_LEFT);
  const nextNoiseR = createMulberry32(MULBERRY_SEED_RIGHT);
  const hissGain = (config.hissLevelPct / 100) * profile.hissGainScale;
  const hissFilterAlpha = 1 - Math.exp((-TWO_PI * Math.min(9500, safeRate * 0.4)) / safeRate);

  const wowInc = (TWO_PI * config.wowRateHz) / safeRate;
  const flutterInc = (TWO_PI * config.flutterRateHz) / safeRate;
  const stereoOffset = profile.stereoPhaseOffsetRad;
  const harmonicBlend = profile.wowHarmonicBlend;
  const harmonicNorm = 1 / (1 + harmonicBlend);

  let writeIdx = 0;
  let wowPhase = 0;
  let flutterPhase = 0;
  let prevDelayL = baseDelaySamples;
  let maxDelayRateSamplesPerSample = 0;

  let lpStateL = 0;
  let lpStateR = 0;
  let hissStateL = 0;
  let hissStateR = 0;
  let hissSumSq = 0;

  for (let i = 0; i < length; i += 1) {
    const rawDryL = left[i] ?? 0;
    const rawDryR = right[i] ?? 0;
    const dryL = Number.isFinite(rawDryL) ? rawDryL : 0;
    const dryR = Number.isFinite(rawDryR) ? rawDryR : 0;

    ringL[writeIdx] = dryL;
    ringR[writeIdx] = dryR;

    // Dual-LFO wow + flutter modulation with subtle L/R stereo phase offset
    const wowL =
      (Math.sin(wowPhase) + harmonicBlend * Math.sin(wowPhase * 1.618)) * harmonicNorm;
    const wowR =
      (Math.sin(wowPhase + stereoOffset) +
        harmonicBlend * Math.sin((wowPhase + stereoOffset) * 1.618)) *
      harmonicNorm;
    const flutterL = Math.sin(flutterPhase);
    const flutterR = Math.sin(flutterPhase + stereoOffset * 1.35);

    const delayL = Math.max(
      1,
      baseDelaySamples + wowAmpSamples * wowL + flutterAmpSamples * flutterL,
    );
    const delayR = Math.max(
      1,
      baseDelaySamples + wowAmpSamples * wowR + flutterAmpSamples * flutterR,
    );

    if (i > 0) {
      const rate = Math.abs(delayL - prevDelayL);
      if (rate > maxDelayRateSamplesPerSample) maxDelayRateSamplesPerSample = rate;
    }
    prevDelayL = delayL;

    const modL = readRingInterpolated(ringL, ringSize, writeIdx, delayL);
    const modR = readRingInterpolated(ringR, ringSize, writeIdx, delayR);

    // One-pole analog high-frequency rolloff + gentle tanh tape warmth saturation
    lpStateL += lpfAlpha * (modL - lpStateL);
    lpStateR += lpfAlpha * (modR - lpStateR);

    const warmL = applyTapeWarmthSaturation(lpStateL, satDrive, invTanhDrive);
    const warmR = applyTapeWarmthSaturation(lpStateR, satDrive, invTanhDrive);

    // Deterministic band-shaped tape hiss
    let hissL = 0;
    let hissR = 0;
    if (hissGain > 0) {
      hissStateL += hissFilterAlpha * (nextNoiseL() - hissStateL);
      hissStateR += hissFilterAlpha * (nextNoiseR() - hissStateR);
      hissL = hissStateL * hissGain;
      hissR = hissStateR * hissGain;
      hissSumSq += hissL * hissL + hissR * hissR;
    }

    const wetL = warmL + hissL;
    const wetR = warmR + hissR;

    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);

    writeIdx = (writeIdx + 1) % ringSize;
    wowPhase += wowInc;
    if (wowPhase >= TWO_PI * 1000) wowPhase -= TWO_PI * 1000;
    flutterPhase += flutterInc;
    if (flutterPhase >= TWO_PI * 1000) flutterPhase -= TWO_PI * 1000;
  }

  const outputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
  const maxPitchRatio = Math.max(0.5, Math.min(2.0, 1 + maxDelayRateSamplesPerSample));
  const maxPitchDeviationCents = roundTo(Math.abs(1200 * Math.log2(maxPitchRatio)), 2);
  const hissRms = hissGain > 0 ? Math.sqrt(hissSumSq / (2 * length)) * wetMix : 0;
  const hissFloorDb = hissGain > 0 ? roundTo(linearToDb(hissRms), 2) : MIN_DB;

  const telemetry: AudioTapeWowFlutterTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    maxPitchDeviationCents,
    effectiveLpfCutoffHz: Math.round(effectiveCutoffHz),
    hissFloorDb,
    peakCeilingLinear: outputMetrics.peakLinear,
    activeMode: config.mode,
    bypassed: false,
    ceilingSafe: outputMetrics.peakLinear <= 0.99,
  });

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioTapeWowFlutterTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioTapeWowFlutterConfig> | null,
): Readonly<AudioTapeWowFlutterTelemetry> {
  return processAudioTapeWowFlutterStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioTapeWowFlutterFiltergraph(
  rawConfig?: Partial<AudioTapeWowFlutterConfig> | null,
): string {
  const config = sanitizeAudioTapeWowFlutterConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'anull';

  const profile = getModeTapeProfile(config.mode);
  const wetScale = config.mix / 100;
  const stages: string[] = [];

  const wowDepthNorm = roundTo(
    Math.min(1, (config.wowDepthPct / 100) * 0.45 * wetScale),
    3,
  );
  if (wowDepthNorm > 0) {
    stages.push(`vibrato=f=${config.wowRateHz.toFixed(2)}:d=${wowDepthNorm.toFixed(3)}`);
  }

  const flutterDepthNorm = roundTo(
    Math.min(1, (config.flutterDepthPct / 100) * 0.28 * wetScale),
    3,
  );
  if (flutterDepthNorm > 0) {
    stages.push(`vibrato=f=${config.flutterRateHz.toFixed(2)}:d=${flutterDepthNorm.toFixed(3)}`);
  }

  const warmthNorm = (config.tapeWarmthPct / 100) * wetScale;
  const lpfHz = Math.round(
    Math.max(
      profile.warmthCutoffMinHz,
      MAX_ANALOG_CUTOFF_HZ *
        Math.pow(
          profile.warmthCutoffMinHz / Math.max(profile.warmthCutoffMinHz + 1, MAX_ANALOG_CUTOFF_HZ),
          warmthNorm,
        ),
    ),
  );
  stages.push(`lowpass=f=${lpfHz}:poles=1`);
  stages.push('alimiter=limit=0.99:level=false');

  return stages.join(',');
}

export function summarizeAudioTapeWowFlutterConfig(
  rawConfig?: Partial<AudioTapeWowFlutterConfig> | null,
): string {
  const config = sanitizeAudioTapeWowFlutterConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'Bypass (crystal-locked digital)';

  const modeLabel = getAudioTapeWowFlutterModeLabel(config.mode);
  return `${modeLabel} · Wow ${Math.round(config.wowDepthPct)}% @ ${config.wowRateHz.toFixed(2)} Hz · Flutter ${Math.round(config.flutterDepthPct)}% @ ${config.flutterRateHz.toFixed(1)} Hz · Warmth ${Math.round(config.tapeWarmthPct)}% · Hiss ${Math.round(config.hissLevelPct)}% · Mix ${Math.round(config.mix)}%`;
}

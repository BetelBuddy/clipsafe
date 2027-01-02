/**
 * Pro-NLE Phase 85 — Pure Zero-Dependency Audio Harmonic Bass/Treble Tilt EQ,
 * Baxandall Shelf & Stereo Air Enhancer Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array DSP
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup & switch-validated modes
 * - Zero dynamic plain-object bracket indexing, zero regexes
 * - Bit-identical bypass when enabled === false or mix <= 0
 * - Float32-safe soft ceiling (<= 0.99) with strict Number.isFinite clamping
 */

export type AudioBaxandallTiltEqMode =
  | 'baxandall-tilt'
  | 'warm-analog-shelf'
  | 'air-sparkle-presence'
  | 'broadcast-dialogue-tilt';

export type AudioBaxandallTiltEqPresetId =
  | 'warm-podcast-tilt'
  | 'bright-vocal-air'
  | 'vinyl-baxandall-master'
  | 'de-harsh-broadcast';

export interface AudioBaxandallTiltEqConfig {
  readonly enabled: boolean;
  readonly mode: AudioBaxandallTiltEqMode;
  /** Broad spectral tilt in dB (-12..12). Negative warms lows/tames highs; positive brightens highs/tightens lows. */
  readonly tiltDb: number;
  /** Spectral tilt pivot frequency in Hz (200..4000). */
  readonly pivotHz: number;
  /** Baxandall low-frequency shelf gain in dB (-12..12). */
  readonly bassShelfDb: number;
  /** Baxandall low-shelf corner frequency in Hz (40..300). */
  readonly bassFreqHz: number;
  /** Baxandall high-frequency shelf gain in dB (-12..12). */
  readonly trebleShelfDb: number;
  /** Baxandall high-shelf corner frequency in Hz (2500..16000). */
  readonly trebleFreqHz: number;
  /** High-frequency stereo air shelf boost in dB (0..9). */
  readonly airBoostDb: number;
  /** Stereo air shelf corner frequency in Hz (8000..16000). */
  readonly airFreqHz: number;
  /** Post-EQ output trim in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Dry/wet parallel mix percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioBaxandallTiltEqPreset {
  readonly id: AudioBaxandallTiltEqPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioBaxandallTiltEqConfig>;
}

export interface AudioBaxandallTiltEqTelemetry {
  readonly lowBandDeltaDb: number;
  readonly highBandDeltaDb: number;
  readonly airLiftDb: number;
  readonly peakOutputDbfs: number;
  readonly spectralTiltSlopeDbPerOct: number;
  readonly estimatedCrestDeltaDb: number;
  readonly bypassed: boolean;
}

export interface AudioBaxandallTiltEqResult {
  readonly channels: ReadonlyArray<Float32Array>;
  readonly sampleRate: number;
  readonly config: Readonly<AudioBaxandallTiltEqConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioBaxandallTiltEqTelemetry>;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const BAXANDALL_SHELF_SLOPE = 0.55;
const AIR_SHELF_SLOPE = 0.72;

export const DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG: Readonly<AudioBaxandallTiltEqConfig> =
  Object.freeze({
    enabled: false,
    mode: 'baxandall-tilt',
    tiltDb: 0,
    pivotHz: 1000,
    bassShelfDb: 0,
    bassFreqHz: 100,
    trebleShelfDb: 0,
    trebleFreqHz: 6500,
    airBoostDb: 0,
    airFreqHz: 12000,
    outputTrimDb: 0,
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

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  if (db <= MIN_DB) return 0;
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= DB_EPSILON) return MIN_DB;
  return Math.max(MIN_DB, 20 * Math.log10(linear));
}

function sanitizeSampleRate(sampleRate: number): number {
  return clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE);
}

export function normalizeAudioBaxandallTiltEqMode(mode: unknown): AudioBaxandallTiltEqMode {
  switch (mode) {
    case 'baxandall-tilt':
    case 'warm-analog-shelf':
    case 'air-sparkle-presence':
    case 'broadcast-dialogue-tilt':
      return mode;
    default:
      return DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.mode;
  }
}

export function normalizeAudioBaxandallTiltEqConfig(
  input?: Partial<AudioBaxandallTiltEqConfig> | null,
): Readonly<AudioBaxandallTiltEqConfig> {
  const raw = input ?? DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG;
  return Object.freeze({
    enabled: Boolean(raw.enabled),
    mode: normalizeAudioBaxandallTiltEqMode(raw.mode),
    tiltDb: roundTo(
      clampFinite(raw.tiltDb, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.tiltDb, -12, 12),
      2,
    ),
    pivotHz: Math.round(
      clampFinite(raw.pivotHz, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.pivotHz, 200, 4000),
    ),
    bassShelfDb: roundTo(
      clampFinite(raw.bassShelfDb, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.bassShelfDb, -12, 12),
      2,
    ),
    bassFreqHz: Math.round(
      clampFinite(raw.bassFreqHz, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.bassFreqHz, 40, 300),
    ),
    trebleShelfDb: roundTo(
      clampFinite(
        raw.trebleShelfDb,
        DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.trebleShelfDb,
        -12,
        12,
      ),
      2,
    ),
    trebleFreqHz: Math.round(
      clampFinite(
        raw.trebleFreqHz,
        DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.trebleFreqHz,
        2500,
        16000,
      ),
    ),
    airBoostDb: roundTo(
      clampFinite(raw.airBoostDb, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.airBoostDb, 0, 9),
      2,
    ),
    airFreqHz: Math.round(
      clampFinite(raw.airFreqHz, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.airFreqHz, 8000, 16000),
    ),
    outputTrimDb: roundTo(
      clampFinite(raw.outputTrimDb, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.outputTrimDb, -12, 6),
      2,
    ),
    mix: roundTo(
      clampFinite(raw.mix, DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG.mix, 0, 100),
      1,
    ),
  });
}

export function createBypassAudioBaxandallTiltEqConfig(): Readonly<AudioBaxandallTiltEqConfig> {
  return DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG;
}

export const AUDIO_BAXANDALL_TILT_EQ_PRESETS: ReadonlyArray<Readonly<AudioBaxandallTiltEqPreset>> =
  Object.freeze([
    Object.freeze({
      id: 'warm-podcast-tilt' as const,
      label: 'Warm Podcast Tilt',
      description:
        'Gentle -2.5 dB warm spectral tilt with smooth 110 Hz chest-body shelf and subtle 12 kHz air polish.',
      config: normalizeAudioBaxandallTiltEqConfig({
        enabled: true,
        mode: 'warm-analog-shelf',
        tiltDb: -2.5,
        pivotHz: 900,
        bassShelfDb: 2.0,
        bassFreqHz: 110,
        trebleShelfDb: -1.0,
        trebleFreqHz: 6000,
        airBoostDb: 1.0,
        airFreqHz: 12000,
        outputTrimDb: -0.5,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'bright-vocal-air' as const,
      label: 'Bright Vocal Air',
      description:
        'Open +2.0 dB vocal tilt with silky +4.5 dB stereo air shelf at 12.5 kHz for crisp voiceover presence.',
      config: normalizeAudioBaxandallTiltEqConfig({
        enabled: true,
        mode: 'air-sparkle-presence',
        tiltDb: 2.0,
        pivotHz: 1200,
        bassShelfDb: -1.5,
        bassFreqHz: 90,
        trebleShelfDb: 2.0,
        trebleFreqHz: 5500,
        airBoostDb: 4.5,
        airFreqHz: 12500,
        outputTrimDb: -1.0,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'vinyl-baxandall-master' as const,
      label: 'Vinyl Baxandall Master',
      description:
        'Classic wide-slope Baxandall mastering smile with deep 80 Hz low shelf and silky 10 kHz top-end sheen.',
      config: normalizeAudioBaxandallTiltEqConfig({
        enabled: true,
        mode: 'baxandall-tilt',
        tiltDb: -1.0,
        pivotHz: 850,
        bassShelfDb: 3.0,
        bassFreqHz: 80,
        trebleShelfDb: 1.5,
        trebleFreqHz: 8000,
        airBoostDb: 2.5,
        airFreqHz: 13500,
        outputTrimDb: -1.5,
        mix: 90,
      }),
    }),
    Object.freeze({
      id: 'de-harsh-broadcast' as const,
      label: 'De-Harsh Broadcast',
      description:
        'Tames brittle sibilance and bright room reflections with a -3.5 dB dialogue tilt and controlled treble roll-off.',
      config: normalizeAudioBaxandallTiltEqConfig({
        enabled: true,
        mode: 'broadcast-dialogue-tilt',
        tiltDb: -3.5,
        pivotHz: 1100,
        bassShelfDb: 1.0,
        bassFreqHz: 120,
        trebleShelfDb: -2.5,
        trebleFreqHz: 4500,
        airBoostDb: 0.5,
        airFreqHz: 14000,
        outputTrimDb: 0,
        mix: 100,
      }),
    }),
  ]);

export const AUDIO_BAXANDALL_TILT_EQ_PRESET_MAP: ReadonlyMap<
  AudioBaxandallTiltEqPresetId,
  Readonly<AudioBaxandallTiltEqPreset>
> = new Map(AUDIO_BAXANDALL_TILT_EQ_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioBaxandallTiltEqPresetById(
  presetId: string,
): Readonly<AudioBaxandallTiltEqPreset> | undefined {
  switch (presetId) {
    case 'warm-podcast-tilt':
    case 'bright-vocal-air':
    case 'vinyl-baxandall-master':
    case 'de-harsh-broadcast':
      return AUDIO_BAXANDALL_TILT_EQ_PRESET_MAP.get(presetId);
    default:
      return undefined;
  }
}

function getModeLabel(mode: AudioBaxandallTiltEqMode): string {
  switch (mode) {
    case 'baxandall-tilt':
      return 'Baxandall Tilt';
    case 'warm-analog-shelf':
      return 'Warm Analog Shelf';
    case 'air-sparkle-presence':
      return 'Air Sparkle';
    case 'broadcast-dialogue-tilt':
      return 'Broadcast Tilt';
  }
}

function getModeShapingProfile(mode: AudioBaxandallTiltEqMode): {
  readonly harmonicDrive: number;
  readonly sideAirRatio: number;
  readonly shelfSlope: number;
  readonly presenceTiltBiasDb: number;
} {
  switch (mode) {
    case 'baxandall-tilt':
      return {
        harmonicDrive: 0.06,
        sideAirRatio: 0.12,
        shelfSlope: BAXANDALL_SHELF_SLOPE,
        presenceTiltBiasDb: 0,
      };
    case 'warm-analog-shelf':
      return {
        harmonicDrive: 0.18,
        sideAirRatio: 0.08,
        shelfSlope: 0.48,
        presenceTiltBiasDb: -0.4,
      };
    case 'air-sparkle-presence':
      return {
        harmonicDrive: 0.08,
        sideAirRatio: 0.25,
        shelfSlope: 0.62,
        presenceTiltBiasDb: 0.5,
      };
    case 'broadcast-dialogue-tilt':
      return {
        harmonicDrive: 0.04,
        sideAirRatio: 0.05,
        shelfSlope: 0.58,
        presenceTiltBiasDb: -0.25,
      };
  }
}

function createIdentityBiquad(): BiquadCoeffs {
  return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
}

function createLowShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) return createIdentityBiquad();
  const safeFreq = Math.min(Math.max(20, freqHz), sampleRate * 0.45);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const safeSlope = Math.min(Math.max(0.25, slope), 1.0);
  const alpha = (sinW0 / 2) * Math.sqrt((a + 1 / a) * (1 / safeSlope - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;

  const b0 = a * (a + 1 - (a - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = 2 * a * (a - 1 - (a + 1) * cosW0);
  const b2 = a * (a + 1 - (a - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = a + 1 + (a - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = -2 * (a - 1 + (a + 1) * cosW0);
  const a2 = a + 1 + (a - 1) * cosW0 - twoSqrtAAlpha;

  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return createIdentityBiquad();
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function createHighShelfBiquad(
  freqHz: number,
  gainDb: number,
  slope: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) return createIdentityBiquad();
  const safeFreq = Math.min(Math.max(20, freqHz), sampleRate * 0.45);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const safeSlope = Math.min(Math.max(0.25, slope), 1.0);
  const alpha = (sinW0 / 2) * Math.sqrt((a + 1 / a) * (1 / safeSlope - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(a) * alpha;

  const b0 = a * (a + 1 + (a - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = -2 * a * (a - 1 + (a + 1) * cosW0);
  const b2 = a * (a + 1 + (a - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = a + 1 - (a - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = 2 * (a - 1 - (a + 1) * cosW0);
  const a2 = a + 1 - (a - 1) * cosW0 - twoSqrtAAlpha;

  if (!Number.isFinite(a0) || Math.abs(a0) < 1e-12) return createIdentityBiquad();
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function stepBiquad(sample: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * sample + s.z1;
  s.z1 = c.b1 * sample - c.a1 * y + s.z2;
  s.z2 = c.b2 * sample - c.a2 * y;
  return y;
}

function evaluateBiquadMagnitudeDb(c: BiquadCoeffs, freqHz: number, sampleRate: number): number {
  const safeFreq = Math.min(Math.max(10, freqHz), sampleRate * 0.48);
  const w = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = c.b0 + c.b1 * cosW + c.b2 * cos2W;
  const numIm = -(c.b1 * sinW + c.b2 * sin2W);
  const denRe = 1 + c.a1 * cosW + c.a2 * cos2W;
  const denIm = -(c.a1 * sinW + c.a2 * sin2W);

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  return linearToDb(Math.sqrt(numMagSq / denMagSq));
}

function applySoftCeiling(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const sign = sample < 0 ? -1 : 1;
  const kneeWidth = SOFT_CEILING - SOFT_KNEE_START;
  const excess = (abs - SOFT_KNEE_START) / Math.max(1e-6, kneeWidth);
  const limited = SOFT_KNEE_START + kneeWidth * Math.tanh(excess);
  return sign * Math.min(SOFT_CEILING, limited);
}

function applyGentleAnalogWarmth(sample: number, drive: number): number {
  if (drive <= 0) return sample;
  const gain = 1 + drive;
  return Math.tanh(sample * gain) / gain;
}

function buildFilterChain(
  config: Readonly<AudioBaxandallTiltEqConfig>,
  sampleRate: number,
): ReadonlyArray<BiquadCoeffs> {
  const profile = getModeShapingProfile(config.mode);
  const effectiveTiltDb = config.tiltDb + profile.presenceTiltBiasDb;
  const tiltLowDb = -effectiveTiltDb * 0.5;
  const tiltHighDb = effectiveTiltDb * 0.5;

  return [
    createLowShelfBiquad(config.pivotHz, tiltLowDb, 0.5, sampleRate),
    createHighShelfBiquad(config.pivotHz, tiltHighDb, 0.5, sampleRate),
    createLowShelfBiquad(config.bassFreqHz, config.bassShelfDb, profile.shelfSlope, sampleRate),
    createHighShelfBiquad(
      config.trebleFreqHz,
      config.trebleShelfDb,
      profile.shelfSlope,
      sampleRate,
    ),
    createHighShelfBiquad(config.airFreqHz, config.airBoostDb, AIR_SHELF_SLOPE, sampleRate),
  ];
}

function evaluateChainGainDb(
  chain: ReadonlyArray<BiquadCoeffs>,
  freqHz: number,
  sampleRate: number,
  outputTrimDb: number,
  wetMixRatio: number,
): number {
  let wetDb = outputTrimDb;
  for (let i = 0; i < chain.length; i += 1) {
    wetDb += evaluateBiquadMagnitudeDb(chain[i], freqHz, sampleRate);
  }
  const wetLinear = dbToLinear(wetDb);
  const blendedLinear = (1 - wetMixRatio) + wetMixRatio * wetLinear;
  return linearToDb(blendedLinear);
}

function computePeakAndRms(channels: ReadonlyArray<Float32Array>): {
  readonly peak: number;
  readonly rms: number;
} {
  let peak = 0;
  let sumSq = 0;
  let count = 0;
  for (let ch = 0; ch < channels.length; ch += 1) {
    const buf = channels[ch];
    for (let i = 0; i < buf.length; i += 1) {
      const v = buf[i];
      if (!Number.isFinite(v)) continue;
      const abs = Math.abs(v);
      if (abs > peak) peak = abs;
      sumSq += v * v;
      count += 1;
    }
  }
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  return { peak, rms };
}

export function analyzeAudioBaxandallTiltEqTelemetry(
  inputChannels: ReadonlyArray<Float32Array>,
  outputChannels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  rawConfig?: Partial<AudioBaxandallTiltEqConfig> | null,
): Readonly<AudioBaxandallTiltEqTelemetry> {
  const config = normalizeAudioBaxandallTiltEqConfig(rawConfig);
  const sr = sanitizeSampleRate(sampleRate);
  const bypassed = !config.enabled || config.mix <= 0;
  const outStats = computePeakAndRms(outputChannels);
  const inStats = computePeakAndRms(inputChannels);

  if (bypassed) {
    return Object.freeze({
      lowBandDeltaDb: 0,
      highBandDeltaDb: 0,
      airLiftDb: 0,
      peakOutputDbfs: roundTo(linearToDb(outStats.peak), 2),
      spectralTiltSlopeDbPerOct: 0,
      estimatedCrestDeltaDb: 0,
      bypassed: true,
    });
  }

  const wetRatio = config.mix / 100;
  const chain = buildFilterChain(config, sr);

  const lowProbeHz = Math.min(Math.max(60, config.bassFreqHz), 250);
  const highProbeHz = Math.min(Math.max(3000, config.trebleFreqHz), sr * 0.42);
  const airProbeHz = Math.min(Math.max(8500, config.airFreqHz), sr * 0.45);

  const lowBandDeltaDb = evaluateChainGainDb(chain, lowProbeHz, sr, config.outputTrimDb, wetRatio);
  const highBandDeltaDb = evaluateChainGainDb(
    chain,
    highProbeHz,
    sr,
    config.outputTrimDb,
    wetRatio,
  );
  const airOnlyGainDb = evaluateBiquadMagnitudeDb(chain[4], airProbeHz, sr);
  const airLiftDb = linearToDb((1 - wetRatio) + wetRatio * dbToLinear(airOnlyGainDb));

  const octavesBetweenProbes = Math.max(0.5, Math.log2(highProbeHz / Math.max(20, lowProbeHz)));
  const spectralTiltSlopeDbPerOct = (highBandDeltaDb - lowBandDeltaDb) / octavesBetweenProbes;

  const inCrestDb =
    inStats.rms > DB_EPSILON ? linearToDb(inStats.peak / inStats.rms) : 0;
  const outCrestDb =
    outStats.rms > DB_EPSILON ? linearToDb(outStats.peak / outStats.rms) : 0;
  const estimatedCrestDeltaDb =
    inStats.rms > DB_EPSILON && outStats.rms > DB_EPSILON ? outCrestDb - inCrestDb : 0;

  return Object.freeze({
    lowBandDeltaDb: roundTo(lowBandDeltaDb, 2),
    highBandDeltaDb: roundTo(highBandDeltaDb, 2),
    airLiftDb: roundTo(airLiftDb, 2),
    peakOutputDbfs: roundTo(linearToDb(outStats.peak), 2),
    spectralTiltSlopeDbPerOct: roundTo(spectralTiltSlopeDbPerOct, 2),
    estimatedCrestDeltaDb: roundTo(estimatedCrestDeltaDb, 2),
    bypassed: false,
  });
}

export function processAudioBaxandallTiltEq(
  inputChannels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  rawConfig?: Partial<AudioBaxandallTiltEqConfig> | null,
): Readonly<AudioBaxandallTiltEqResult> {
  const config = normalizeAudioBaxandallTiltEqConfig(rawConfig);
  const sr = sanitizeSampleRate(sampleRate);
  const bypassed = !config.enabled || config.mix <= 0;

  if (inputChannels.length === 0) {
    const emptyChannels: ReadonlyArray<Float32Array> = Object.freeze([]);
    return Object.freeze({
      channels: emptyChannels,
      sampleRate: sr,
      config,
      bypassed,
      telemetry: analyzeAudioBaxandallTiltEqTelemetry(emptyChannels, emptyChannels, sr, config),
    });
  }

  if (bypassed) {
    const cloned = Object.freeze(inputChannels.map((ch) => new Float32Array(ch)));
    return Object.freeze({
      channels: cloned,
      sampleRate: sr,
      config,
      bypassed: true,
      telemetry: analyzeAudioBaxandallTiltEqTelemetry(inputChannels, cloned, sr, config),
    });
  }

  const chain = buildFilterChain(config, sr);
  const profile = getModeShapingProfile(config.mode);
  const wetRatio = config.mix / 100;
  const dryRatio = 1 - wetRatio;
  const outputTrimGain = dbToLinear(config.outputTrimDb);

  const wetChannels: Float32Array[] = inputChannels.map((src) => {
    const length = src.length;
    const wet = new Float32Array(length);
    const states: BiquadState[] = chain.map(() => ({ z1: 0, z2: 0 }));

    for (let i = 0; i < length; i += 1) {
      const rawSample = src[i];
      let sample = Number.isFinite(rawSample) ? rawSample : 0;
      for (let stage = 0; stage < chain.length; stage += 1) {
        sample = stepBiquad(sample, chain[stage], states[stage]);
      }
      sample = applyGentleAnalogWarmth(sample, profile.harmonicDrive);
      wet[i] = sample * outputTrimGain;
    }
    return wet;
  });

  // Subtle stereo air width lift on high-frequency side content when stereo + airBoostDb > 0
  if (wetChannels.length >= 2 && config.airBoostDb > 0 && profile.sideAirRatio > 0) {
    const left = wetChannels[0];
    const right = wetChannels[1];
    const commonLen = Math.min(left.length, right.length);
    const sideAirCoeff = createHighShelfBiquad(
      config.airFreqHz,
      config.airBoostDb * profile.sideAirRatio,
      AIR_SHELF_SLOPE,
      sr,
    );
    const sideState: BiquadState = { z1: 0, z2: 0 };

    for (let i = 0; i < commonLen; i += 1) {
      const mid = 0.5 * (left[i] + right[i]);
      const side = 0.5 * (left[i] - right[i]);
      const airedSide = stepBiquad(side, sideAirCoeff, sideState);
      left[i] = mid + airedSide;
      right[i] = mid - airedSide;
    }
  }

  const outputChannels = Object.freeze(
    inputChannels.map((src, chIndex) => {
      const wet = wetChannels[chIndex];
      const out = new Float32Array(src.length);
      for (let i = 0; i < src.length; i += 1) {
        const drySample = Number.isFinite(src[i]) ? src[i] : 0;
        const blended = dryRatio * drySample + wetRatio * wet[i];
        out[i] = applySoftCeiling(blended);
      }
      return out;
    }),
  );

  const telemetry = analyzeAudioBaxandallTiltEqTelemetry(
    inputChannels,
    outputChannels,
    sr,
    config,
  );

  return Object.freeze({
    channels: outputChannels,
    sampleRate: sr,
    config,
    bypassed: false,
    telemetry,
  });
}

export function buildAudioBaxandallTiltEqFiltergraph(
  rawConfig?: Partial<AudioBaxandallTiltEqConfig> | null,
): string {
  const config = normalizeAudioBaxandallTiltEqConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) {
    return 'anull';
  }

  const wetScale = config.mix / 100;
  const profile = getModeShapingProfile(config.mode);
  const filters: string[] = [];

  const effectiveTiltDb = (config.tiltDb + profile.presenceTiltBiasDb) * wetScale;
  const tiltLowGain = roundTo(-effectiveTiltDb * 0.5, 2);
  const tiltHighGain = roundTo(effectiveTiltDb * 0.5, 2);

  if (Math.abs(tiltLowGain) >= 0.05) {
    filters.push(`bass=g=${tiltLowGain}:f=${config.pivotHz}:t=s:w=0.5`);
  }
  if (Math.abs(tiltHighGain) >= 0.05) {
    filters.push(`treble=g=${tiltHighGain}:f=${config.pivotHz}:t=s:w=0.5`);
  }

  const scaledBassGain = roundTo(config.bassShelfDb * wetScale, 2);
  if (Math.abs(scaledBassGain) >= 0.05) {
    filters.push(`bass=g=${scaledBassGain}:f=${config.bassFreqHz}:t=s:w=0.55`);
  }

  const scaledTrebleGain = roundTo(config.trebleShelfDb * wetScale, 2);
  if (Math.abs(scaledTrebleGain) >= 0.05) {
    filters.push(`treble=g=${scaledTrebleGain}:f=${config.trebleFreqHz}:t=s:w=0.55`);
  }

  const scaledAirGain = roundTo(config.airBoostDb * wetScale, 2);
  if (scaledAirGain >= 0.05) {
    filters.push(
      `equalizer=f=${config.airFreqHz}:t=q:w=0.7:g=${scaledAirGain}`,
    );
  }

  const scaledTrimDb = roundTo(config.outputTrimDb * wetScale, 2);
  if (Math.abs(scaledTrimDb) >= 0.05) {
    filters.push(`volume=${scaledTrimDb}dB`);
  }

  if (filters.length === 0) {
    return 'anull';
  }

  filters.push('alimiter=limit=0.99:level=false');
  return filters.join(',');
}

function formatSignedDb(value: number): string {
  const rounded = roundTo(value, 1);
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

export function summarizeAudioBaxandallTiltEqConfig(
  rawConfig?: Partial<AudioBaxandallTiltEqConfig> | null,
): string {
  const config = normalizeAudioBaxandallTiltEqConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) {
    return 'Bypass (flat tilt & shelves)';
  }
  const modeLabel = getModeLabel(config.mode);
  return `${modeLabel} · Tilt ${formatSignedDb(config.tiltDb)} @ ${config.pivotHz} Hz · Bass ${formatSignedDb(config.bassShelfDb)} · Air +${config.airBoostDb.toFixed(1)} dB · Mix ${Math.round(config.mix)}%`;
}

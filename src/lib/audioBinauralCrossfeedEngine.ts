/**
 * Pro-NLE Phase 95 — Pure Zero-Dependency Audio Binaural Headphone Crossfeed &
 * Studio Monitor Calibration Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deterministic 1-pole low-pass crossfeed + sample-accurate ITD ring buffer (zero Math.random())
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated crossfeed modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioBinauralCrossfeedMode =
  | 'bauer-bs2b-700hz'
  | 'chu-moy-natural'
  | 'jmeier-studio-ref'
  | 'nearfield-speaker-sim';

export type AudioBinauralCrossfeedPresetId =
  | 'mastering-reference-bs2b'
  | 'late-night-natural'
  | 'nearfield-30deg-speakers'
  | 'subtle-fatigue-relief';

export interface AudioBinauralCrossfeedConfig {
  readonly enabled: boolean;
  readonly mode: AudioBinauralCrossfeedMode;
  /** Crossfeed low-pass corner frequency in Hz (300..1500). */
  readonly cutoffHz: number;
  /** Crossfeed feed level attenuation in dB (1..15). Higher dB = lighter crossfeed. */
  readonly feedDb: number;
  /** Virtual speaker azimuth in degrees (15..60) used for interaural time delay (ITD). */
  readonly speakerAngleDeg: number;
  /** Headphone pinna / brightness compensation high-shelf gain in dB (-6..6). */
  readonly highShelfCompDb: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioBinauralCrossfeedPreset {
  readonly id: AudioBinauralCrossfeedPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioBinauralCrossfeedConfig>;
}

export interface AudioBinauralCrossfeedTelemetry {
  readonly inputStereoCorrelation: number;
  readonly outputStereoCorrelation: number;
  readonly estimatedItdUs: number;
  readonly crossfeedAttenuationDb: number;
  readonly outputPeakDbfs: number;
  readonly effectiveStereoWidthIndex: number;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioBinauralCrossfeedStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioBinauralCrossfeedConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioBinauralCrossfeedTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_CUTOFF_HZ = 300;
const MAX_CUTOFF_HZ = 1500;
const MIN_FEED_DB = 1;
const MAX_FEED_DB = 15;
const MIN_SPEAKER_ANGLE_DEG = 15;
const MAX_SPEAKER_ANGLE_DEG = 60;
const MIN_HIGH_SHELF_DB = -6;
const MAX_HIGH_SHELF_DB = 6;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const HIGH_SHELF_PIVOT_HZ = 4000;
const HEAD_RADIUS_METERS = 0.0875;
const SPEED_OF_SOUND_MPS = 343;
const TWO_PI = 2 * Math.PI;

export const DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG: Readonly<AudioBinauralCrossfeedConfig> =
  Object.freeze({
    enabled: false,
    mode: 'bauer-bs2b-700hz',
    cutoffHz: 700,
    feedDb: 4.5,
    speakerAngleDeg: 30,
    highShelfCompDb: 0,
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

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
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

export function normalizeAudioBinauralCrossfeedMode(mode: unknown): AudioBinauralCrossfeedMode {
  switch (mode) {
    case 'bauer-bs2b-700hz':
      return 'bauer-bs2b-700hz';
    case 'chu-moy-natural':
      return 'chu-moy-natural';
    case 'jmeier-studio-ref':
      return 'jmeier-studio-ref';
    case 'nearfield-speaker-sim':
      return 'nearfield-speaker-sim';
    default:
      return DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.mode;
  }
}

export function getAudioBinauralCrossfeedModeLabel(mode: AudioBinauralCrossfeedMode): string {
  switch (mode) {
    case 'bauer-bs2b-700hz':
      return 'Bauer BS2B 700 Hz';
    case 'chu-moy-natural':
      return 'Chu Moy Natural';
    case 'jmeier-studio-ref':
      return 'Jan Meier Studio Ref';
    case 'nearfield-speaker-sim':
      return 'Nearfield Speaker Sim';
    default:
      return 'Bauer BS2B 700 Hz';
  }
}

export function normalizeAudioBinauralCrossfeedConfig(
  input?: Partial<AudioBinauralCrossfeedConfig> | null,
): Readonly<AudioBinauralCrossfeedConfig> {
  if (!input || typeof input !== 'object') {
    return DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeAudioBinauralCrossfeedMode(input.mode);
  const cutoffHz = Math.round(
    clampFinite(
      input.cutoffHz,
      DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.cutoffHz,
      MIN_CUTOFF_HZ,
      MAX_CUTOFF_HZ,
    ),
  );
  const feedDb = roundTo(
    clampFinite(
      input.feedDb,
      DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.feedDb,
      MIN_FEED_DB,
      MAX_FEED_DB,
    ),
    1,
  );
  const speakerAngleDeg = Math.round(
    clampFinite(
      input.speakerAngleDeg,
      DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.speakerAngleDeg,
      MIN_SPEAKER_ANGLE_DEG,
      MAX_SPEAKER_ANGLE_DEG,
    ),
  );
  const highShelfCompDb = roundTo(
    clampFinite(
      input.highShelfCompDb,
      DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.highShelfCompDb,
      MIN_HIGH_SHELF_DB,
      MAX_HIGH_SHELF_DB,
    ),
    1,
  );
  const mix = Math.round(
    clampFinite(input.mix, DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.mix, MIN_MIX, MAX_MIX),
  );

  return Object.freeze({
    enabled,
    mode,
    cutoffHz,
    feedDb,
    speakerAngleDeg,
    highShelfCompDb,
    mix,
  });
}

export function createBypassAudioBinauralCrossfeedConfig(): Readonly<AudioBinauralCrossfeedConfig> {
  return DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG;
}

function freezePreset(
  preset: AudioBinauralCrossfeedPreset,
): Readonly<AudioBinauralCrossfeedPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioBinauralCrossfeedConfig(preset.config),
  });
}

export const AUDIO_BINAURAL_CROSSFEED_PRESETS: readonly Readonly<AudioBinauralCrossfeedPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'mastering-reference-bs2b',
      label: 'Mastering Reference BS2B',
      description:
        'Classic Bauer stereophonic-to-binaural 700 Hz / 4.5 dB crossfeed for neutral mastering translation on headphones',
      config: {
        enabled: true,
        mode: 'bauer-bs2b-700hz',
        cutoffHz: 700,
        feedDb: 4.5,
        speakerAngleDeg: 30,
        highShelfCompDb: 0.5,
        mix: 85,
      },
    }),
    freezePreset({
      id: 'late-night-natural',
      label: 'Late Night Natural',
      description:
        'Warm Chu Moy headphone crossfeed with gentle low-mid acoustic bleed for relaxed long editing sessions',
      config: {
        enabled: true,
        mode: 'chu-moy-natural',
        cutoffHz: 650,
        feedDb: 6,
        speakerAngleDeg: 35,
        highShelfCompDb: 1,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'nearfield-30deg-speakers',
      label: 'Nearfield 30° Speakers',
      description:
        'Equilateral 30° studio monitor geometry with spherical-head ITD delay and pinna presence compensation',
      config: {
        enabled: true,
        mode: 'nearfield-speaker-sim',
        cutoffHz: 850,
        feedDb: 5.5,
        speakerAngleDeg: 30,
        highShelfCompDb: 1.5,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'subtle-fatigue-relief',
      label: 'Subtle Fatigue Relief',
      description:
        'Jan Meier transparent studio crossfeed reducing extreme hard-pan fatigue while keeping crisp stereo precision',
      config: {
        enabled: true,
        mode: 'jmeier-studio-ref',
        cutoffHz: 950,
        feedDb: 9.5,
        speakerAngleDeg: 25,
        highShelfCompDb: 0,
        mix: 70,
      },
    }),
  ]);

export const AUDIO_BINAURAL_CROSSFEED_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioBinauralCrossfeedPreset>
> = new Map(AUDIO_BINAURAL_CROSSFEED_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioBinauralCrossfeedPresetById(
  presetId: unknown,
): Readonly<AudioBinauralCrossfeedPreset> | null {
  if (typeof presetId !== 'string' || presetId.length === 0) return null;
  const found = AUDIO_BINAURAL_CROSSFEED_PRESET_MAP.get(presetId);
  return found ?? null;
}

function isBypassedConfig(config: Readonly<AudioBinauralCrossfeedConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

/**
 * Woodworth spherical-head interaural time delay (ITD) in seconds for a virtual
 * speaker at azimuth `speakerAngleDeg` (15..60 deg), scaled subtly by mode geometry.
 */
function computeItdSeconds(
  speakerAngleDeg: number,
  mode: AudioBinauralCrossfeedMode,
): number {
  const thetaRad = (speakerAngleDeg * Math.PI) / 180;
  const baseItdSec = (HEAD_RADIUS_METERS / SPEED_OF_SOUND_MPS) * (thetaRad + Math.sin(thetaRad));
  switch (mode) {
    case 'bauer-bs2b-700hz':
      return baseItdSec * 0.85;
    case 'chu-moy-natural':
      return baseItdSec * 0.92;
    case 'jmeier-studio-ref':
      return baseItdSec * 0.72;
    case 'nearfield-speaker-sim':
      return baseItdSec * 1.1;
    default:
      return baseItdSec;
  }
}

interface ModeAcousticProfile {
  readonly cutoffScale: number;
  readonly feedOffsetDb: number;
  readonly directShelfTrim: number;
}

function getModeAcousticProfile(mode: AudioBinauralCrossfeedMode): ModeAcousticProfile {
  switch (mode) {
    case 'bauer-bs2b-700hz':
      return { cutoffScale: 1.0, feedOffsetDb: 0, directShelfTrim: 0 };
    case 'chu-moy-natural':
      return { cutoffScale: 0.92, feedOffsetDb: -0.6, directShelfTrim: -0.3 };
    case 'jmeier-studio-ref':
      return { cutoffScale: 1.12, feedOffsetDb: 1.2, directShelfTrim: 0.2 };
    case 'nearfield-speaker-sim':
      return { cutoffScale: 1.08, feedOffsetDb: -0.8, directShelfTrim: 0.5 };
    default:
      return { cutoffScale: 1.0, feedOffsetDb: 0, directShelfTrim: 0 };
  }
}

function computeStereoCorrelation(
  left: Float32Array,
  right: Float32Array,
  frameCount: number,
): number {
  if (frameCount <= 0) return 0;
  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;
  }
  const denom = Math.sqrt(sumLL * sumRR);
  if (denom <= DB_EPSILON) return 0;
  const corr = sumLR / denom;
  if (corr > 1) return 1;
  if (corr < -1) return -1;
  return corr;
}

function computeStereoPeak(left: Float32Array, right: Float32Array, frameCount: number): number {
  let peak = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const absL = Number.isFinite(left[i]) ? Math.abs(left[i]) : 0;
    const absR = Number.isFinite(right[i]) ? Math.abs(right[i]) : 0;
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }
  return peak;
}

function buildTelemetry(
  inLeft: Float32Array,
  inRight: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  config: Readonly<AudioBinauralCrossfeedConfig>,
  bypassed: boolean,
): Readonly<AudioBinauralCrossfeedTelemetry> {
  const frameCount = Math.min(inLeft.length, inRight.length, outLeft.length, outRight.length);
  const inputCorr = roundTo(computeStereoCorrelation(inLeft, inRight, frameCount), 4);
  const outputCorr = roundTo(computeStereoCorrelation(outLeft, outRight, frameCount), 4);
  const outPeak = computeStereoPeak(outLeft, outRight, frameCount);
  const outputPeakDbfs = roundTo(linearToDb(outPeak), 2);
  const profile = getModeAcousticProfile(config.mode);
  const effectiveFeedDb = bypassed
    ? 0
    : roundTo(
        clampFinite(config.feedDb + profile.feedOffsetDb, config.feedDb, MIN_FEED_DB, MAX_FEED_DB),
        2,
      );
  const estimatedItdUs = bypassed
    ? 0
    : Math.round(computeItdSeconds(config.speakerAngleDeg, config.mode) * 1_000_000);
  // Width index in [0, 1]: 0 = mono (correlation +1), 0.5 = uncorrelated (0), 1 = out-of-phase (-1)
  const effectiveStereoWidthIndex = roundTo(Math.max(0, Math.min(1, (1 - outputCorr) * 0.5)), 4);

  return Object.freeze({
    inputStereoCorrelation: inputCorr,
    outputStereoCorrelation: outputCorr,
    estimatedItdUs,
    crossfeedAttenuationDb: effectiveFeedDb,
    outputPeakDbfs,
    effectiveStereoWidthIndex,
    ceilingSafe: outPeak <= 0.99 + 1e-6,
    bypassed,
  });
}

export function processAudioBinauralCrossfeedStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioBinauralCrossfeedConfig> | null,
): Readonly<AudioBinauralCrossfeedStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = normalizeAudioBinauralCrossfeedConfig(inputConfig);
  const bypassed = isBypassedConfig(config);
  const frameCount = Math.min(left.length, right.length);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const telemetry = buildTelemetry(left, right, copiedLeft, copiedRight, config, true);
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

  const profile = getModeAcousticProfile(config.mode);
  const effectiveCutoffHz = clampFinite(
    config.cutoffHz * profile.cutoffScale,
    config.cutoffHz,
    MIN_CUTOFF_HZ,
    MAX_CUTOFF_HZ,
  );
  const effectiveFeedDb = clampFinite(
    config.feedDb + profile.feedOffsetDb,
    config.feedDb,
    MIN_FEED_DB,
    MAX_FEED_DB,
  );

  // Crossfeed gain (higher feedDb = more attenuation = subtler bleed)
  const crossfeedGain = dbToLinear(-effectiveFeedDb);
  // Normalize direct + crossfeed sum to prevent low-frequency buildup on mono content
  const normGain = 1 / (1 + crossfeedGain);
  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  // One-pole low-pass filter for acoustic head-shadowed crossfeed path
  const lpAlpha = 1 - Math.exp((-TWO_PI * effectiveCutoffHz) / safeSampleRate);

  // One-pole split for subtle high-shelf pinna / brightness compensation
  const shelfAlpha = 1 - Math.exp((-TWO_PI * HIGH_SHELF_PIVOT_HZ) / safeSampleRate);
  const totalShelfDb = clampFinite(
    config.highShelfCompDb + profile.directShelfTrim,
    0,
    MIN_HIGH_SHELF_DB,
    MAX_HIGH_SHELF_DB,
  );
  const highBandGain = dbToLinear(totalShelfDb);

  // Deterministic sample-accurate ITD delay ring buffer
  const itdSec = computeItdSeconds(config.speakerAngleDeg, config.mode);
  const delaySamples = Math.max(1, Math.round(itdSec * safeSampleRate));
  const ringSize = delaySamples + 1;
  const delayBufL = new Float32Array(ringSize);
  const delayBufR = new Float32Array(ringSize);
  let writeIdx = 0;

  let lpCrossL = 0;
  let lpCrossR = 0;
  let shelfLowL = 0;
  let shelfLowR = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    // 1-pole low-pass filter for head-shadowed contralateral feed
    lpCrossL += lpAlpha * (inL - lpCrossL);
    lpCrossR += lpAlpha * (inR - lpCrossR);

    // Push filtered samples into deterministic ITD ring buffer
    delayBufL[writeIdx] = lpCrossL;
    delayBufR[writeIdx] = lpCrossR;

    const readIdx = (writeIdx + ringSize - delaySamples) % ringSize;
    const delayedCrossL = delayBufL[readIdx];
    const delayedCrossR = delayBufR[readIdx];

    writeIdx += 1;
    if (writeIdx >= ringSize) {
      writeIdx = 0;
    }

    // Sum ipsilateral direct signal + contralateral delayed low-passed crossfeed
    const mixedL = (inL + delayedCrossR * crossfeedGain) * normGain;
    const mixedR = (inR + delayedCrossL * crossfeedGain) * normGain;

    // Subtle high-shelf pinna / brightness compensation
    shelfLowL += shelfAlpha * (mixedL - shelfLowL);
    shelfLowR += shelfAlpha * (mixedR - shelfLowR);
    const shelfHighL = mixedL - shelfLowL;
    const shelfHighR = mixedR - shelfLowR;

    const wetL = shelfLowL + shelfHighL * highBandGain;
    const wetR = shelfLowR + shelfHighR * highBandGain;

    outLeft[i] = softLimitSample(inL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(inR * dryMix + wetR * wetMix);
  }

  const telemetry = buildTelemetry(left, right, outLeft, outRight, config, false);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioBinauralCrossfeedTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioBinauralCrossfeedConfig> | null,
): Readonly<AudioBinauralCrossfeedTelemetry> {
  const result = processAudioBinauralCrossfeedStereo(left, right, sampleRate, inputConfig);
  return result.telemetry;
}

export function buildAudioBinauralCrossfeedFiltergraph(
  inputConfig?: Partial<AudioBinauralCrossfeedConfig> | null,
): string {
  const config = normalizeAudioBinauralCrossfeedConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const wetRatio = config.mix / 100;
  const parts: string[] = [];

  switch (config.mode) {
    case 'nearfield-speaker-sim': {
      const strength = roundTo(
        Math.min(1, Math.max(0.1, (1 - (config.feedDb - 1) / 14) * wetRatio)),
        2,
      );
      const slope = roundTo(Math.min(1, Math.max(0.1, (config.cutoffHz - 300) / 1200)), 2);
      parts.push(`crossfeed=strength=${strength}:slope=${slope}:level_in=0.95:level_out=1`);
      break;
    }
    case 'bauer-bs2b-700hz':
    case 'chu-moy-natural':
    case 'jmeier-studio-ref':
    default: {
      // FFmpeg bs2b expects fcut in 300..2000 Hz and feed in 10..150 (0.1 dB units)
      const fcut = Math.round(clampFinite(config.cutoffHz, 700, 300, 1500));
      const feedTenths = Math.round(clampFinite(config.feedDb * 10, 45, 10, 150));
      parts.push(`bs2b=fcut=${fcut}:feed=${feedTenths}`);
      break;
    }
  }

  if (Math.abs(config.highShelfCompDb) >= 0.1) {
    const scaledShelf = roundTo(config.highShelfCompDb * wetRatio, 2);
    if (Math.abs(scaledShelf) >= 0.05) {
      parts.push(`treble=g=${scaledShelf}:f=${HIGH_SHELF_PIVOT_HZ}`);
    }
  }

  parts.push('alimiter=limit=0.99:level=false');
  return parts.join(',');
}

export function summarizeAudioBinauralCrossfeedConfig(
  inputConfig?: Partial<AudioBinauralCrossfeedConfig> | null,
): string {
  const config = normalizeAudioBinauralCrossfeedConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry headphone monitor)';
  }
  const modeLabel = getAudioBinauralCrossfeedModeLabel(config.mode);
  const shelfSign = config.highShelfCompDb > 0 ? '+' : '';
  return `${modeLabel} · ${config.cutoffHz} Hz · Feed ${config.feedDb} dB · ${config.speakerAngleDeg}° · Shelf ${shelfSign}${config.highShelfCompDb} dB · Mix ${config.mix}%`;
}

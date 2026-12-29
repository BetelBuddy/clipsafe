/**
 * Zero-dependency, 100% browser-side Broadcast Audio DSP & Auto-Ducking Engine.
 *
 * Provides deterministic, finite-safe math for:
 * - 3-band parametric EQ & high-pass filtering
 * - Soft-knee dynamics compression
 * - Smooth noise gate attenuation
 * - Dialogue-triggered auto-ducking envelope generation
 * - Brickwall limiting (-1.0 dBFS ceiling) guaranteeing bounded [-1, 1] output
 *
 * CodeQL-clean: uses Map and readonly arrays with zero dynamic object bracket indexing.
 */

export type AudioDspPresetId =
  | 'broadcast-voice'
  | 'podcast-warm'
  | 'music-bed'
  | 'flat'
  | 'custom';

export interface TrackAudioDspConfig {
  presetId: AudioDspPresetId;
  bypass: boolean;
  /** High-pass filter cutoff in Hz (0 disables). */
  highPassHz: number;
  /** Low-shelf EQ gain in dB (-12 to +12, ~120 Hz). */
  lowGainDb: number;
  /** Presence / mid peaking EQ gain in dB (-12 to +12). */
  midGainDb: number;
  /** Mid band center frequency in Hz (e.g., 2500-3000 Hz). */
  midFreqHz: number;
  /** High-shelf EQ gain in dB (-12 to +12, ~8 kHz). */
  highGainDb: number;
  /** Soft-knee compressor threshold in dBFS (-48 to 0). */
  compressorThresholdDb: number;
  /** Compressor ratio (1:1 to 20:1). */
  compressorRatio: number;
  /** Compressor soft-knee width in dB (0 to 18). */
  compressorKneeDb: number;
  /** Noise gate threshold in dBFS (-80 to -10). */
  noiseGateThresholdDb: number;
  /** Maximum noise gate attenuation in dB (-80 to 0). */
  noiseGateRangeDb: number;
  /** Brickwall limiter ceiling in dBFS (default -1.0 dBFS). */
  limiterCeilingDb: number;
  /** Optional broadcast loudness target in LUFS (e.g., -16 LUFS). */
  targetLufs?: number;
  /** Enables automatic ducking when dialogue is detected on a sidechain track. */
  autoDuckEnabled: boolean;
  /** Auto-ducking attenuation depth in dB (negative, e.g., -12 dB). */
  autoDuckDepthDb: number;
  /** Optional dialogue sidechain source track ID. */
  duckSourceTrackId?: string | null;
  /** Timestamp (ms) of last auto-duck pass applied to this track. */
  lastAutoDuckedAt?: number | null;
}

export interface AudioDspPreset {
  readonly id: Exclude<AudioDspPresetId, 'custom'>;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<TrackAudioDspConfig>;
}

export interface AutoDuckingOptions {
  /** Dialogue detection threshold in dBFS (default -28 dBFS). */
  thresholdDb?: number;
  /** Target attenuation depth in dB (default -12 dB; positive magnitudes are normalized negative). */
  duckDepthDb?: number;
  /** Attack time constant in seconds when dialogue starts (default 0.05s). */
  attackSeconds?: number;
  /** Release time constant in seconds when dialogue stops (default 0.35s). */
  releaseSeconds?: number;
}

const MIN_DB = -120;
const MIN_LINEAR = 1e-6;

export const DEFAULT_TRACK_AUDIO_DSP: Readonly<TrackAudioDspConfig> = Object.freeze({
  presetId: 'flat',
  bypass: true,
  highPassHz: 0,
  lowGainDb: 0,
  midGainDb: 0,
  midFreqHz: 2800,
  highGainDb: 0,
  compressorThresholdDb: -18,
  compressorRatio: 1,
  compressorKneeDb: 6,
  noiseGateThresholdDb: -70,
  noiseGateRangeDb: -48,
  limiterCeilingDb: -1.0,
  autoDuckEnabled: false,
  autoDuckDepthDb: -12,
  duckSourceTrackId: null,
  lastAutoDuckedAt: null,
});

export const AUDIO_DSP_PRESETS: readonly AudioDspPreset[] = Object.freeze([
  Object.freeze({
    id: 'broadcast-voice',
    label: 'Broadcast Voice',
    description: '80 Hz high-pass, +2.5 dB presence at 3 kHz, 3:1 compressor at -18 dBFS, -42 dBFS noise gate',
    config: Object.freeze({
      presetId: 'broadcast-voice',
      bypass: false,
      highPassHz: 80,
      lowGainDb: -1.0,
      midGainDb: 2.5,
      midFreqHz: 3000,
      highGainDb: 1.0,
      compressorThresholdDb: -18,
      compressorRatio: 3,
      compressorKneeDb: 6,
      noiseGateThresholdDb: -42,
      noiseGateRangeDb: -40,
      limiterCeilingDb: -1.0,
      targetLufs: -14,
      autoDuckEnabled: false,
      autoDuckDepthDb: -12,
      duckSourceTrackId: null,
      lastAutoDuckedAt: null,
    }),
  }),
  Object.freeze({
    id: 'podcast-warm',
    label: 'Podcast Warm',
    description: '+1.5 dB low shelf at 120 Hz, +2 dB presence at 2.8 kHz, 2.5:1 compressor at -20 dBFS, -16 LUFS target',
    config: Object.freeze({
      presetId: 'podcast-warm',
      bypass: false,
      highPassHz: 60,
      lowGainDb: 1.5,
      midGainDb: 2.0,
      midFreqHz: 2800,
      highGainDb: 0.5,
      compressorThresholdDb: -20,
      compressorRatio: 2.5,
      compressorKneeDb: 8,
      noiseGateThresholdDb: -48,
      noiseGateRangeDb: -36,
      limiterCeilingDb: -1.0,
      targetLufs: -16,
      autoDuckEnabled: false,
      autoDuckDepthDb: -12,
      duckSourceTrackId: null,
      lastAutoDuckedAt: null,
    }),
  }),
  Object.freeze({
    id: 'music-bed',
    label: 'Music Bed',
    description: '-3 dB mid scoop at 2.5 kHz for voice clarity, gentle 1.5:1 leveling, auto-ducking enabled',
    config: Object.freeze({
      presetId: 'music-bed',
      bypass: false,
      highPassHz: 40,
      lowGainDb: 0.5,
      midGainDb: -3.0,
      midFreqHz: 2500,
      highGainDb: 0,
      compressorThresholdDb: -16,
      compressorRatio: 1.5,
      compressorKneeDb: 10,
      noiseGateThresholdDb: -80,
      noiseGateRangeDb: -24,
      limiterCeilingDb: -1.0,
      targetLufs: -20,
      autoDuckEnabled: true,
      autoDuckDepthDb: -12,
      duckSourceTrackId: null,
      lastAutoDuckedAt: null,
    }),
  }),
  Object.freeze({
    id: 'flat',
    label: 'Flat / Bypass',
    description: '0 dB all bands, bypass enabled',
    config: DEFAULT_TRACK_AUDIO_DSP,
  }),
]);

export const AUDIO_DSP_PRESET_MAP: ReadonlyMap<AudioDspPresetId, AudioDspPreset> = new Map(
  AUDIO_DSP_PRESETS.map((preset) => [preset.id, preset]),
);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 0;
  if (db <= MIN_DB) return 0;
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  if (!Number.isFinite(linear)) return MIN_DB;
  const mag = Math.abs(linear);
  if (mag <= MIN_LINEAR) return MIN_DB;
  return 20 * Math.log10(mag);
}

/**
 * Returns a fresh, clamped copy of a TrackAudioDspConfig merged with optional overrides.
 */
export function normalizeTrackAudioDspConfig(
  base: Partial<TrackAudioDspConfig> | null | undefined,
): TrackAudioDspConfig {
  const src = base ?? {};
  const presetId: AudioDspPresetId =
    src.presetId === 'broadcast-voice' ||
    src.presetId === 'podcast-warm' ||
    src.presetId === 'music-bed' ||
    src.presetId === 'flat' ||
    src.presetId === 'custom'
      ? src.presetId
      : DEFAULT_TRACK_AUDIO_DSP.presetId;

  const rawDuckDepth =
    typeof src.autoDuckDepthDb === 'number' && Number.isFinite(src.autoDuckDepthDb)
      ? -Math.abs(src.autoDuckDepthDb)
      : DEFAULT_TRACK_AUDIO_DSP.autoDuckDepthDb;

  return {
    presetId,
    bypass: typeof src.bypass === 'boolean' ? src.bypass : DEFAULT_TRACK_AUDIO_DSP.bypass,
    highPassHz: clamp(src.highPassHz ?? DEFAULT_TRACK_AUDIO_DSP.highPassHz, 0, 300),
    lowGainDb: clamp(src.lowGainDb ?? DEFAULT_TRACK_AUDIO_DSP.lowGainDb, -12, 12),
    midGainDb: clamp(src.midGainDb ?? DEFAULT_TRACK_AUDIO_DSP.midGainDb, -12, 12),
    midFreqHz: clamp(src.midFreqHz ?? DEFAULT_TRACK_AUDIO_DSP.midFreqHz, 250, 8000),
    highGainDb: clamp(src.highGainDb ?? DEFAULT_TRACK_AUDIO_DSP.highGainDb, -12, 12),
    compressorThresholdDb: clamp(
      src.compressorThresholdDb ?? DEFAULT_TRACK_AUDIO_DSP.compressorThresholdDb,
      -48,
      0,
    ),
    compressorRatio: clamp(src.compressorRatio ?? DEFAULT_TRACK_AUDIO_DSP.compressorRatio, 1, 20),
    compressorKneeDb: clamp(src.compressorKneeDb ?? DEFAULT_TRACK_AUDIO_DSP.compressorKneeDb, 0, 18),
    noiseGateThresholdDb: clamp(
      src.noiseGateThresholdDb ?? DEFAULT_TRACK_AUDIO_DSP.noiseGateThresholdDb,
      -80,
      -10,
    ),
    noiseGateRangeDb: clamp(src.noiseGateRangeDb ?? DEFAULT_TRACK_AUDIO_DSP.noiseGateRangeDb, -80, 0),
    limiterCeilingDb: clamp(
      src.limiterCeilingDb ?? DEFAULT_TRACK_AUDIO_DSP.limiterCeilingDb,
      -6,
      0,
    ),
    targetLufs:
      typeof src.targetLufs === 'number' && Number.isFinite(src.targetLufs)
        ? clamp(src.targetLufs, -36, -6)
        : undefined,
    autoDuckEnabled:
      typeof src.autoDuckEnabled === 'boolean'
        ? src.autoDuckEnabled
        : DEFAULT_TRACK_AUDIO_DSP.autoDuckEnabled,
    autoDuckDepthDb: clamp(rawDuckDepth, -36, 0),
    duckSourceTrackId: src.duckSourceTrackId ?? null,
    lastAutoDuckedAt:
      typeof src.lastAutoDuckedAt === 'number' && Number.isFinite(src.lastAutoDuckedAt)
        ? src.lastAutoDuckedAt
        : null,
  };
}

/**
 * Returns a fresh cloned config for a named broadcast DSP preset.
 */
export function getAudioDspPresetConfig(presetId: AudioDspPresetId): TrackAudioDspConfig {
  const preset = AUDIO_DSP_PRESET_MAP.get(presetId);
  return normalizeTrackAudioDspConfig(preset ? preset.config : DEFAULT_TRACK_AUDIO_DSP);
}

/**
 * Computes smooth soft-knee compressor gain reduction in dB (<= 0 dB).
 * Returns 0 when the signal is below the knee or when ratio <= 1 or inputs are non-finite.
 */
export function computeCompressorGainReductionDb(
  inputDb: number,
  thresholdDb: number,
  ratio: number,
  kneeDb = 6,
): number {
  if (!Number.isFinite(inputDb) || !Number.isFinite(thresholdDb) || !Number.isFinite(ratio)) {
    return 0;
  }
  const safeRatio = clamp(ratio, 1, 20);
  if (safeRatio <= 1) return 0;

  const safeKnee = Number.isFinite(kneeDb) ? clamp(kneeDb, 0, 24) : 6;
  const overshoot = inputDb - thresholdDb;
  const slope = 1 / safeRatio - 1; // negative value in (-1, 0)

  let reductionDb = 0;
  if (safeKnee <= 0) {
    reductionDb = overshoot > 0 ? overshoot * slope : 0;
  } else if (2 * overshoot <= -safeKnee) {
    reductionDb = 0;
  } else if (2 * overshoot >= safeKnee) {
    reductionDb = overshoot * slope;
  } else {
    const x = overshoot + safeKnee / 2;
    reductionDb = (slope * x * x) / (2 * safeKnee);
  }

  const clamped = clamp(reductionDb, -60, 0);
  return clamped === 0 ? 0 : clamped;
}

/**
 * Computes smooth noise gate linear gain multiplier in [0, 1].
 * Applies a 6 dB smooth transition ramp below thresholdDb down to rangeDb attenuation.
 */
export function computeNoiseGateGainLinear(
  inputDb: number,
  thresholdDb: number,
  rangeDb = -48,
): number {
  if (!Number.isFinite(thresholdDb)) return 1;
  const safeRangeDb = Number.isFinite(rangeDb) ? clamp(rangeDb, -80, 0) : -48;
  const floorGain = safeRangeDb <= -79.5 ? 0 : dbToLinear(safeRangeDb);

  if (!Number.isFinite(inputDb)) {
    return clamp(floorGain, 0, 1);
  }
  if (inputDb >= thresholdDb) {
    return 1;
  }

  const transitionWidthDb = 6;
  const lowerBoundDb = thresholdDb - transitionWidthDb;
  if (inputDb <= lowerBoundDb) {
    return clamp(floorGain, 0, 1);
  }

  // Smoothstep interpolation across the 6 dB transition zone
  const t = (inputDb - lowerBoundDb) / transitionWidthDb;
  const smooth = t * t * (3 - 2 * t);
  const gainDb = safeRangeDb * (1 - smooth);
  return clamp(dbToLinear(gainDb), floorGain, 1);
}

/**
 * Computes per-frame linear gain multipliers (0..1) that smoothly duck background
 * music whenever a dialogue envelope exceeds `thresholdDb`, with exponential
 * attack/release envelope following.
 */
export function computeAutoDuckingEnvelope(
  dialogueEnvelope: Float32Array,
  hopSeconds: number,
  options?: AutoDuckingOptions,
): Float32Array {
  const length = dialogueEnvelope?.length ?? 0;
  if (length === 0) {
    return new Float32Array(0);
  }

  const safeHop = Number.isFinite(hopSeconds) && hopSeconds > 0 ? hopSeconds : 0.02;
  const thresholdDb =
    options?.thresholdDb !== undefined && Number.isFinite(options.thresholdDb)
      ? clamp(options.thresholdDb, -80, 0)
      : -28;
  const rawDepth =
    options?.duckDepthDb !== undefined && Number.isFinite(options.duckDepthDb)
      ? -Math.abs(options.duckDepthDb)
      : -12;
  const duckDepthDb = clamp(rawDepth, -36, 0);
  const duckGain = clamp(dbToLinear(duckDepthDb), 0, 1);

  const attackSeconds =
    options?.attackSeconds !== undefined && Number.isFinite(options.attackSeconds)
      ? Math.max(0.001, options.attackSeconds)
      : 0.05;
  const releaseSeconds =
    options?.releaseSeconds !== undefined && Number.isFinite(options.releaseSeconds)
      ? Math.max(0.005, options.releaseSeconds)
      : 0.35;

  const attackCoeff = 1 - Math.exp(-safeHop / attackSeconds);
  const releaseCoeff = 1 - Math.exp(-safeHop / releaseSeconds);

  const output = new Float32Array(length);
  let currentGain = 1;

  for (let i = 0; i < length; i++) {
    const rawLevel = dialogueEnvelope[i];
    const level = Number.isFinite(rawLevel) ? Math.abs(rawLevel) : 0;
    const levelDb = linearToDb(level);
    const targetGain = levelDb >= thresholdDb ? duckGain : 1;

    const coeff = targetGain < currentGain ? attackCoeff : releaseCoeff;
    currentGain += (targetGain - currentGain) * coeff;
    output[i] = clamp(currentGain, 0, 1);
  }

  return output;
}

/**
 * Deterministic offline/preview broadcast DSP pass:
 * - High-pass filter + 3-band EQ tilt
 * - Smooth noise gate + soft-knee dynamics compressor
 * - Brickwall limiter (-1.0 dBFS default ceiling) guaranteeing bounded finite output in [-1, 1]
 */
export function applyAudioDspToBuffer(
  samples: Float32Array,
  config: TrackAudioDspConfig,
  sampleRate = 48000,
): Float32Array {
  const length = samples?.length ?? 0;
  const output = new Float32Array(length);
  if (length === 0) return output;

  const normalized = normalizeTrackAudioDspConfig(config);
  if (normalized.bypass) {
    for (let i = 0; i < length; i++) {
      const s = samples[i];
      output[i] = Number.isFinite(s) ? clamp(s, -1, 1) : 0;
    }
    return output;
  }

  const safeSampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  const lowGain = dbToLinear(normalized.lowGainDb);
  const midGain = dbToLinear(normalized.midGainDb);
  const highGain = dbToLinear(normalized.highGainDb);
  const ceilingLinear = clamp(dbToLinear(normalized.limiterCeilingDb), 0.1, 1);

  // 1-pole filter coefficients for deterministic, zero-dep tone shaping
  const hpAlpha =
    normalized.highPassHz > 0
      ? 1 / (1 + (2 * Math.PI * normalized.highPassHz) / safeSampleRate)
      : 0;
  const lowAlpha = 1 - Math.exp((-2 * Math.PI * 180) / safeSampleRate);
  const highAlpha = 1 - Math.exp((-2 * Math.PI * 4500) / safeSampleRate);

  // Envelope follower for dynamics stage
  const envAttack = 1 - Math.exp(-1 / (0.005 * safeSampleRate));
  const envRelease = 1 - Math.exp(-1 / (0.08 * safeSampleRate));

  let prevIn = 0;
  let hpState = 0;
  let lowState = 0;
  let highLowPassState = 0;
  let envLevel = 0;

  for (let i = 0; i < length; i++) {
    const raw = samples[i];
    let x = Number.isFinite(raw) ? raw : 0;

    // Stage 1: Optional High-Pass Filter
    if (hpAlpha > 0) {
      hpState = hpAlpha * (hpState + x - prevIn);
      prevIn = x;
      x = hpState;
    }

    // Stage 2: 3-Band EQ decomposition (Low / Mid / High)
    lowState += lowAlpha * (x - lowState);
    highLowPassState += highAlpha * (x - highLowPassState);
    const lowBand = lowState;
    const highBand = x - highLowPassState;
    const midBand = x - lowBand - highBand;
    let shaped = lowBand * lowGain + midBand * midGain + highBand * highGain;

    // Stage 3: Envelope detection + Noise Gate + Soft-Knee Compressor
    const absVal = Math.abs(shaped);
    const envCoeff = absVal > envLevel ? envAttack : envRelease;
    envLevel += (absVal - envLevel) * envCoeff;
    const envDb = linearToDb(envLevel);

    const gateGain = computeNoiseGateGainLinear(
      envDb,
      normalized.noiseGateThresholdDb,
      normalized.noiseGateRangeDb,
    );
    const compReductionDb = computeCompressorGainReductionDb(
      envDb,
      normalized.compressorThresholdDb,
      normalized.compressorRatio,
      normalized.compressorKneeDb,
    );
    const compGain = dbToLinear(compReductionDb);

    shaped *= gateGain * compGain;

    // Stage 4: Brickwall Limiter (ceiling <= 1.0, default -1.0 dBFS ≈ 0.891)
    if (!Number.isFinite(shaped)) {
      shaped = 0;
    } else if (Math.abs(shaped) > ceilingLinear) {
      shaped = Math.sign(shaped) * ceilingLinear;
    }

    output[i] = clamp(shaped, -1, 1);
  }

  return output;
}

/**
 * Pro-NLE Phase 111 — Pure Zero-Dependency Audio Stereo Spectral De-Reverb,
 * Room Tail Suppressor & Dialogue Dryness Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - 4 switch-validated de-reverb modes:
 *   'dialogue-room-dry' | 'podcast-echo-tight' | 'hall-tail-clamp' | 'broadcast-proximity-focus'
 * - Dual-envelope fast-direct vs. slow-reverb-tail ratio estimator (deterministic finite
 *   exponential followers for direct transient energy vs. diffuse room-tail energy)
 * - Multi-band low/mid/high tail suppression with configurable high-frequency damping
 * - Optional one-pole low-cut rumble high-pass (20..250 Hz) + vocal presence clarity recovery
 * - Parallel dry/wet mix (0..1), output trim (-12..6 dB), and soft-knee Float32 ceiling <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero dynamic plain-object indexing, zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, dryWetMix <= 0,
 *   reductionDepth <= 0, or empty buffers
 */

export type AudioSpectralDereverbMode =
  | 'dialogue-room-dry'
  | 'podcast-echo-tight'
  | 'hall-tail-clamp'
  | 'broadcast-proximity-focus';

export type AudioSpectralDereverbPresetId =
  | 'podcast-dry-booth'
  | 'interview-echo-clean'
  | 'conference-room-rescue'
  | 'subtle-tail-tighten';

export interface AudioSpectralDereverbConfig {
  readonly enabled: boolean;
  readonly mode: AudioSpectralDereverbMode;
  /** Spectral reverb tail reduction depth (0..1). 0 = bit-identical bypass. */
  readonly reductionDepth: number;
  /** Estimated room tail decay time window in milliseconds (40..1200). */
  readonly tailDecayMs: number;
  /** Extra high-frequency reverb tail damping (0..1). */
  readonly highFreqDamping: number;
  /** Optional low-cut rumble high-pass frequency in Hz (20..250). */
  readonly lowCutHz: number;
  /** Dialogue presence clarity recovery boost (0..1). */
  readonly presenceRecovery: number;
  /** Parallel dry/wet blend ratio (0..1). 0 = bit-identical bypass. */
  readonly dryWetMix: number;
  /** Post-processing output trim in dB (-12..6). */
  readonly outputTrimDb: number;
}

export interface AudioSpectralDereverbPreset {
  readonly id: AudioSpectralDereverbPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioSpectralDereverbConfig>;
}

export interface AudioSpectralDereverbTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly averageGainReductionDb: number;
  readonly maxGainReductionDb: number;
  readonly estimatedTailSuppressionPct: number;
  readonly effectiveLowCutHz: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioSpectralDereverbMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioSpectralDereverbStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioSpectralDereverbConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioSpectralDereverbTelemetry>;
}

interface ModeDereverbProfile {
  readonly fastAttackMs: number;
  readonly fastReleaseMs: number;
  readonly tailThresholdRatio: number;
  readonly lowBandWeight: number;
  readonly midBandWeight: number;
  readonly highBandWeight: number;
  readonly maxAttenuationFloor: number;
  readonly presenceGainScale: number;
  readonly smoothnessMs: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_UNIT = 0;
const MAX_UNIT = 1;
const MIN_TAIL_DECAY_MS = 40;
const MAX_TAIL_DECAY_MS = 1200;
const MIN_LOW_CUT_HZ = 20;
const MAX_LOW_CUT_HZ = 250;
const MIN_TRIM_DB = -12;
const MAX_TRIM_DB = 6;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;
const LOW_CROSSOVER_HZ = 280;
const HIGH_CROSSOVER_HZ = 2800;
const PRESENCE_LOW_HZ = 1800;
const PRESENCE_HIGH_HZ = 5200;

export const AUDIO_SPECTRAL_DEREVERB_MODES: readonly AudioSpectralDereverbMode[] = Object.freeze([
  'dialogue-room-dry',
  'podcast-echo-tight',
  'hall-tail-clamp',
  'broadcast-proximity-focus',
]);

export const DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG: Readonly<AudioSpectralDereverbConfig> =
  Object.freeze({
    enabled: false,
    mode: 'dialogue-room-dry',
    reductionDepth: 0.55,
    tailDecayMs: 260,
    highFreqDamping: 0.45,
    lowCutHz: 80,
    presenceRecovery: 0.3,
    dryWetMix: 0,
    outputTrimDb: 0,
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
  if (!Number.isFinite(db)) return 1;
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
  const limited = SOFT_KNEE_START + range * Math.tanh(excess / range);
  return sample >= 0 ? Math.min(SOFT_CEILING, limited) : -Math.min(SOFT_CEILING, limited);
}

function msToAlpha(ms: number, sampleRate: number): number {
  const safeMs = Math.max(0.1, ms);
  return 1 - Math.exp(-1000 / (safeMs * sampleRate));
}

function hzToAlpha(hz: number, sampleRate: number): number {
  const safeHz = Math.max(10, Math.min(hz, sampleRate * 0.44));
  return 1 - Math.exp((-TWO_PI * safeHz) / sampleRate);
}

function getModeDereverbProfile(mode: AudioSpectralDereverbMode): ModeDereverbProfile {
  switch (mode) {
    case 'dialogue-room-dry':
      return {
        fastAttackMs: 1.5,
        fastReleaseMs: 28,
        tailThresholdRatio: 0.78,
        lowBandWeight: 0.88,
        midBandWeight: 0.96,
        highBandWeight: 1.12,
        maxAttenuationFloor: 0.14,
        presenceGainScale: 0.34,
        smoothnessMs: 12,
      };
    case 'podcast-echo-tight':
      return {
        fastAttackMs: 1.2,
        fastReleaseMs: 22,
        tailThresholdRatio: 0.84,
        lowBandWeight: 0.95,
        midBandWeight: 1.0,
        highBandWeight: 1.18,
        maxAttenuationFloor: 0.1,
        presenceGainScale: 0.4,
        smoothnessMs: 9,
      };
    case 'hall-tail-clamp':
      return {
        fastAttackMs: 1.8,
        fastReleaseMs: 36,
        tailThresholdRatio: 0.9,
        lowBandWeight: 1.05,
        midBandWeight: 1.06,
        highBandWeight: 1.25,
        maxAttenuationFloor: 0.06,
        presenceGainScale: 0.28,
        smoothnessMs: 16,
      };
    case 'broadcast-proximity-focus':
      return {
        fastAttackMs: 1.0,
        fastReleaseMs: 20,
        tailThresholdRatio: 0.82,
        lowBandWeight: 0.82,
        midBandWeight: 0.98,
        highBandWeight: 1.1,
        maxAttenuationFloor: 0.12,
        presenceGainScale: 0.48,
        smoothnessMs: 10,
      };
  }
}

export function sanitizeAudioSpectralDereverbMode(
  mode: unknown,
  fallback: AudioSpectralDereverbMode = DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.mode,
): AudioSpectralDereverbMode {
  switch (mode) {
    case 'dialogue-room-dry':
    case 'podcast-echo-tight':
    case 'hall-tail-clamp':
    case 'broadcast-proximity-focus':
      return mode;
    default:
      return fallback;
  }
}

export function getAudioSpectralDereverbModeLabel(mode: AudioSpectralDereverbMode): string {
  switch (mode) {
    case 'dialogue-room-dry':
      return 'Dialogue Room Dry';
    case 'podcast-echo-tight':
      return 'Podcast Echo Tight';
    case 'hall-tail-clamp':
      return 'Hall Tail Clamp';
    case 'broadcast-proximity-focus':
      return 'Broadcast Proximity Focus';
  }
}

export function sanitizeAudioSpectralDereverbConfig(
  raw?: Partial<AudioSpectralDereverbConfig> | null,
): Readonly<AudioSpectralDereverbConfig> {
  const input = raw && typeof raw === 'object' ? raw : {};
  const enabled =
    typeof input.enabled === 'boolean'
      ? input.enabled
      : DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.enabled;
  const mode = sanitizeAudioSpectralDereverbMode(
    input.mode,
    DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.mode,
  );
  const reductionDepth = roundTo(
    clampFinite(
      input.reductionDepth,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.reductionDepth,
      MIN_UNIT,
      MAX_UNIT,
    ),
    3,
  );
  const tailDecayMs = roundTo(
    clampFinite(
      input.tailDecayMs,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.tailDecayMs,
      MIN_TAIL_DECAY_MS,
      MAX_TAIL_DECAY_MS,
    ),
    1,
  );
  const highFreqDamping = roundTo(
    clampFinite(
      input.highFreqDamping,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.highFreqDamping,
      MIN_UNIT,
      MAX_UNIT,
    ),
    3,
  );
  const lowCutHz = roundTo(
    clampFinite(
      input.lowCutHz,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.lowCutHz,
      MIN_LOW_CUT_HZ,
      MAX_LOW_CUT_HZ,
    ),
    1,
  );
  const presenceRecovery = roundTo(
    clampFinite(
      input.presenceRecovery,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.presenceRecovery,
      MIN_UNIT,
      MAX_UNIT,
    ),
    3,
  );
  const dryWetMix = roundTo(
    clampFinite(
      input.dryWetMix,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.dryWetMix,
      MIN_UNIT,
      MAX_UNIT,
    ),
    3,
  );
  const outputTrimDb = roundTo(
    clampFinite(
      input.outputTrimDb,
      DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG.outputTrimDb,
      MIN_TRIM_DB,
      MAX_TRIM_DB,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    reductionDepth,
    tailDecayMs,
    highFreqDamping,
    lowCutHz,
    presenceRecovery,
    dryWetMix,
    outputTrimDb,
  });
}

export function createBypassAudioSpectralDereverbConfig(): Readonly<AudioSpectralDereverbConfig> {
  return DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG;
}

const RAW_PRESETS: readonly AudioSpectralDereverbPreset[] = [
  {
    id: 'podcast-dry-booth',
    label: 'Podcast Dry Booth',
    description:
      'Tightens home-office room reflections into an intimate treated booth with 85 Hz rumble cut and crisp broadcast presence.',
    config: sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'podcast-echo-tight',
      reductionDepth: 0.68,
      tailDecayMs: 220,
      highFreqDamping: 0.52,
      lowCutHz: 85,
      presenceRecovery: 0.42,
      dryWetMix: 0.88,
      outputTrimDb: 0.5,
    }),
  },
  {
    id: 'interview-echo-clean',
    label: 'Interview Echo Clean',
    description:
      'Natural dialogue room dryness for on-location interviews and lavalier mics, preserving consonant detail while taming slapback.',
    config: sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'dialogue-room-dry',
      reductionDepth: 0.58,
      tailDecayMs: 320,
      highFreqDamping: 0.46,
      lowCutHz: 90,
      presenceRecovery: 0.34,
      dryWetMix: 0.82,
      outputTrimDb: 0,
    }),
  },
  {
    id: 'conference-room-rescue',
    label: 'Conference Room Rescue',
    description:
      'Aggressive hall and glass-wall tail clamp for reverberant boardrooms, auditoriums, and distant shotgun recordings.',
    config: sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'hall-tail-clamp',
      reductionDepth: 0.84,
      tailDecayMs: 580,
      highFreqDamping: 0.72,
      lowCutHz: 115,
      presenceRecovery: 0.48,
      dryWetMix: 0.94,
      outputTrimDb: 1.0,
    }),
  },
  {
    id: 'subtle-tail-tighten',
    label: 'Subtle Tail Tighten',
    description:
      'Transparent broadcast proximity polish that trims lingering room wash without losing natural acoustic warmth.',
    config: sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'broadcast-proximity-focus',
      reductionDepth: 0.36,
      tailDecayMs: 180,
      highFreqDamping: 0.28,
      lowCutHz: 65,
      presenceRecovery: 0.24,
      dryWetMix: 0.68,
      outputTrimDb: 0,
    }),
  },
];

export const AUDIO_SPECTRAL_DEREVERB_PRESETS: readonly Readonly<AudioSpectralDereverbPreset>[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze({ ...preset })));

export const AUDIO_SPECTRAL_DEREVERB_PRESET_MAP: ReadonlyMap<
  AudioSpectralDereverbPresetId,
  Readonly<AudioSpectralDereverbPreset>
> = new Map(AUDIO_SPECTRAL_DEREVERB_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioSpectralDereverbPresetById(
  id: unknown,
): Readonly<AudioSpectralDereverbPreset> | null {
  if (typeof id !== 'string') return null;
  const preset = AUDIO_SPECTRAL_DEREVERB_PRESET_MAP.get(id as AudioSpectralDereverbPresetId);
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

export function processAudioSpectralDereverbStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioSpectralDereverbConfig> | null,
): Readonly<AudioSpectralDereverbStereoResult> {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioSpectralDereverbConfig(rawConfig);
  const profile = getModeDereverbProfile(config.mode);
  const length = Math.min(left.length, right.length);
  const bypassed =
    !config.enabled || config.dryWetMix <= 0 || config.reductionDepth <= 0 || length === 0;

  if (bypassed) {
    const outLeft = new Float32Array(left);
    const outRight = new Float32Array(right);
    const metrics = computeStereoRmsAndPeak(outLeft, outRight, length);
    const telemetry: AudioSpectralDereverbTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      averageGainReductionDb: 0,
      maxGainReductionDb: 0,
      estimatedTailSuppressionPct: 0,
      effectiveLowCutHz: 0,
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

  const wetMix = config.dryWetMix;
  const dryMix = 1 - wetMix;
  const depth = config.reductionDepth;
  const hfDamp = config.highFreqDamping;
  const trimLinear = dbToLinear(config.outputTrimDb);
  const presenceGain = config.presenceRecovery * profile.presenceGainScale;

  // Filter coefficients
  const lowCutAlpha = hzToAlpha(config.lowCutHz, safeRate);
  const lowSplitAlpha = hzToAlpha(LOW_CROSSOVER_HZ, safeRate);
  const highSplitAlpha = hzToAlpha(HIGH_CROSSOVER_HZ, safeRate);
  const presLowAlpha = hzToAlpha(PRESENCE_LOW_HZ, safeRate);
  const presHighAlpha = hzToAlpha(PRESENCE_HIGH_HZ, safeRate);

  // Dual-envelope coefficients (fast direct follower vs. slow room-tail follower)
  const fastAtkAlpha = msToAlpha(profile.fastAttackMs, safeRate);
  const fastRelAlpha = msToAlpha(profile.fastReleaseMs, safeRate);
  const slowAtkAlpha = msToAlpha(Math.max(12, config.tailDecayMs * 0.14), safeRate);
  const slowRelAlpha = msToAlpha(config.tailDecayMs, safeRate);
  const gainSmoothAlpha = msToAlpha(profile.smoothnessMs, safeRate);

  // Filter states per channel
  let hpLpL = 0;
  let hpLpR = 0;
  let lowSplitL = 0;
  let lowSplitR = 0;
  let highSplitL = 0;
  let highSplitR = 0;
  let presLowL = 0;
  let presLowR = 0;
  let presHighL = 0;
  let presHighR = 0;

  // Dual-envelope states per band (linked stereo energy to preserve stereo image)
  let fastLow = 0;
  let slowLow = 0;
  let fastMid = 0;
  let slowMid = 0;
  let fastHigh = 0;
  let slowHigh = 0;

  let smoothGainLow = 1;
  let smoothGainMid = 1;
  let smoothGainHigh = 1;

  let sumGainReductionDb = 0;
  let maxGainReductionDb = 0;
  let tailSuppressionAccum = 0;

  const computeBandTargetGain = (
    fastEnv: number,
    slowEnv: number,
    bandWeight: number,
    extraDamp: number,
  ): number => {
    const denom = fastEnv + slowEnv * 0.65 + DB_EPSILON;
    // Direct-to-tail ratio: close to 1 on direct transients, drops toward 0 in diffuse reverb tails
    const tailFraction = Math.max(
      0,
      Math.min(1, (slowEnv * profile.tailThresholdRatio - fastEnv) / denom),
    );
    const effectiveSuppression = Math.min(1, tailFraction * depth * bandWeight * (1 + extraDamp));
    return Math.max(profile.maxAttenuationFloor, 1 - effectiveSuppression);
  };

  for (let i = 0; i < length; i += 1) {
    const rawDryL = left[i] ?? 0;
    const rawDryR = right[i] ?? 0;
    const dryL = Number.isFinite(rawDryL) ? rawDryL : 0;
    const dryR = Number.isFinite(rawDryR) ? rawDryR : 0;

    // 1. Optional low-cut rumble high-pass (subtractive one-pole HPF)
    hpLpL += lowCutAlpha * (dryL - hpLpL);
    hpLpR += lowCutAlpha * (dryR - hpLpR);
    const cleanedL = config.lowCutHz > MIN_LOW_CUT_HZ ? dryL - hpLpL : dryL;
    const cleanedR = config.lowCutHz > MIN_LOW_CUT_HZ ? dryR - hpLpR : dryR;

    // 2. Three-band crossover (low / mid / high)
    lowSplitL += lowSplitAlpha * (cleanedL - lowSplitL);
    lowSplitR += lowSplitAlpha * (cleanedR - lowSplitR);
    highSplitL += highSplitAlpha * (cleanedL - highSplitL);
    highSplitR += highSplitAlpha * (cleanedR - highSplitR);

    const lowL = lowSplitL;
    const lowR = lowSplitR;
    const midL = highSplitL - lowSplitL;
    const midR = highSplitR - lowSplitR;
    const highL = cleanedL - highSplitL;
    const highR = cleanedR - highSplitR;

    // 3. Stereo-linked band instantaneous magnitudes
    const magLow = 0.5 * (Math.abs(lowL) + Math.abs(lowR));
    const magMid = 0.5 * (Math.abs(midL) + Math.abs(midR));
    const magHigh = 0.5 * (Math.abs(highL) + Math.abs(highR));

    // 4. Dual-envelope fast (direct) vs. slow (room tail) followers
    fastLow += (magLow > fastLow ? fastAtkAlpha : fastRelAlpha) * (magLow - fastLow);
    slowLow += (magLow > slowLow ? slowAtkAlpha : slowRelAlpha) * (magLow - slowLow);

    fastMid += (magMid > fastMid ? fastAtkAlpha : fastRelAlpha) * (magMid - fastMid);
    slowMid += (magMid > slowMid ? slowAtkAlpha : slowRelAlpha) * (magMid - slowMid);

    fastHigh += (magHigh > fastHigh ? fastAtkAlpha : fastRelAlpha) * (magHigh - fastHigh);
    slowHigh += (magHigh > slowHigh ? slowAtkAlpha : slowRelAlpha) * (magHigh - slowHigh);

    // 5. Per-band spectral tail attenuation gains with smooth gain interpolation
    const targetLow = computeBandTargetGain(fastLow, slowLow, profile.lowBandWeight, 0);
    const targetMid = computeBandTargetGain(fastMid, slowMid, profile.midBandWeight, hfDamp * 0.25);
    const targetHigh = computeBandTargetGain(
      fastHigh,
      slowHigh,
      profile.highBandWeight,
      hfDamp * 0.65,
    );

    smoothGainLow += gainSmoothAlpha * (targetLow - smoothGainLow);
    smoothGainMid += gainSmoothAlpha * (targetMid - smoothGainMid);
    smoothGainHigh += gainSmoothAlpha * (targetHigh - smoothGainHigh);

    const suppressedL = lowL * smoothGainLow + midL * smoothGainMid + highL * smoothGainHigh;
    const suppressedR = lowR * smoothGainLow + midR * smoothGainMid + highR * smoothGainHigh;

    // 6. Dialogue presence clarity recovery (band-pass 1.8..5.2 kHz gated by direct mid/high gain)
    presLowL += presLowAlpha * (suppressedL - presLowL);
    presLowR += presLowAlpha * (suppressedR - presLowR);
    presHighL += presHighAlpha * (suppressedL - presHighL);
    presHighR += presHighAlpha * (suppressedR - presHighR);

    const presBandL = presHighL - presLowL;
    const presBandR = presHighR - presLowR;
    const directFocusWeight = Math.min(1, 0.5 * (smoothGainMid + smoothGainHigh));

    const wetL = (suppressedL + presBandL * presenceGain * directFocusWeight) * trimLinear;
    const wetR = (suppressedR + presBandR * presenceGain * directFocusWeight) * trimLinear;

    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);

    const compositeGain = Math.max(
      DB_EPSILON,
      0.25 * smoothGainLow + 0.45 * smoothGainMid + 0.3 * smoothGainHigh,
    );
    const reductionDb = Math.max(0, -linearToDb(compositeGain)) * wetMix;
    sumGainReductionDb += reductionDb;
    if (reductionDb > maxGainReductionDb) maxGainReductionDb = reductionDb;
    tailSuppressionAccum += (1 - compositeGain) * wetMix;
  }

  const outputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
  const averageGainReductionDb = roundTo(sumGainReductionDb / length, 2);
  const estimatedTailSuppressionPct = roundTo(
    Math.min(100, (tailSuppressionAccum / length) * 100),
    1,
  );

  const telemetry: AudioSpectralDereverbTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    averageGainReductionDb,
    maxGainReductionDb: roundTo(maxGainReductionDb, 2),
    estimatedTailSuppressionPct,
    effectiveLowCutHz: Math.round(config.lowCutHz),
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

export function analyzeAudioSpectralDereverbTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioSpectralDereverbConfig> | null,
): Readonly<AudioSpectralDereverbTelemetry> {
  return processAudioSpectralDereverbStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioSpectralDereverbFiltergraph(
  rawConfig?: Partial<AudioSpectralDereverbConfig> | null,
): string {
  const config = sanitizeAudioSpectralDereverbConfig(rawConfig);
  if (!config.enabled || config.dryWetMix <= 0 || config.reductionDepth <= 0) {
    return 'anull';
  }

  const stages: string[] = [];

  if (config.lowCutHz > MIN_LOW_CUT_HZ) {
    stages.push(`highpass=f=${Math.round(config.lowCutHz)}:poles=1`);
  }

  const nrDb = roundTo(6 + config.reductionDepth * 18 * config.dryWetMix, 1);
  const noiseFloorDb = roundTo(-38 - (1 - config.reductionDepth) * 14, 1);
  stages.push(`afftdn=nr=${nrDb.toFixed(1)}:nf=${noiseFloorDb.toFixed(1)}:tn=1`);

  const releaseMs = Math.round(Math.max(40, Math.min(800, config.tailDecayMs * 0.6)));
  const rangeDb = roundTo(Math.max(0.05, 1 - config.reductionDepth * 0.72 * config.dryWetMix), 3);
  stages.push(`agate=threshold=0.018:ratio=2.4:attack=6:release=${releaseMs}:range=${rangeDb.toFixed(3)}`);

  if (config.highFreqDamping > 0.05) {
    const lpfHz = Math.round(18000 - config.highFreqDamping * 7200 * config.dryWetMix);
    stages.push(`lowpass=f=${Math.max(6500, lpfHz)}:poles=1`);
  }

  if (config.presenceRecovery > 0.02) {
    const presenceDb = roundTo(config.presenceRecovery * 4.5 * config.dryWetMix, 2);
    stages.push(`equalizer=f=3200:t=q:w=1.2:g=${presenceDb.toFixed(2)}`);
  }

  if (Math.abs(config.outputTrimDb) > 0.01) {
    stages.push(`volume=${config.outputTrimDb.toFixed(2)}dB`);
  }

  stages.push('alimiter=limit=0.99:level=false');

  return stages.join(',');
}

export function summarizeAudioSpectralDereverbConfig(
  rawConfig?: Partial<AudioSpectralDereverbConfig> | null,
): string {
  const config = sanitizeAudioSpectralDereverbConfig(rawConfig);
  if (!config.enabled || config.dryWetMix <= 0 || config.reductionDepth <= 0) {
    return 'Bypass (natural room acoustics)';
  }

  const modeLabel = getAudioSpectralDereverbModeLabel(config.mode);
  const trimStr =
    config.outputTrimDb >= 0
      ? `+${config.outputTrimDb.toFixed(1)}`
      : config.outputTrimDb.toFixed(1);
  return `${modeLabel} · Depth ${Math.round(config.reductionDepth * 100)}% · Tail ${Math.round(config.tailDecayMs)} ms · HF Damp ${Math.round(config.highFreqDamping * 100)}% · Low-Cut ${Math.round(config.lowCutHz)} Hz · Presence ${Math.round(config.presenceRecovery * 100)}% · Mix ${Math.round(config.dryWetMix * 100)}% · Trim ${trimStr} dB`;
}

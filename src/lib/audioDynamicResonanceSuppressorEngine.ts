/**
 * Pro-NLE Phase 119 — Pure Zero-Dependency Audio Multiband Stereo Dynamic De-Harsher,
 * Resonance Suppressor & Smoothness Sculptor Engine.
 *
 * Inspired by studio dynamic spectral resonance suppressors (Soothe2 / Gullfoss / Pro-Q dynamic):
 * - 3 calibrated spectral suppression bands:
 *   1. Upper-mid nasal/boxiness range (700 Hz – 2.2 kHz, center 1300 Hz)
 *   2. Harshness / presence range (2.5 kHz – 6.5 kHz, center 4200 Hz)
 *   3. Sibilance / air brilliance range (6.5 kHz – 12 kHz, center 8800 Hz)
 * - Global depth/sensitivity (0..24 dB), sharpness/Q factor (1.0..12.0),
 *   stereo link vs. mid/side delta-link ('linked' | 'mid-side-delta') with 0..100% link ratio,
 *   attack/release ballistics (0.5..50 ms / 15..400 ms), soft/hard knee processing mode,
 *   delta audition mode (solo suppressed resonance energy), and dry/wet mix (0..100%).
 * - Security & Quality guarantees:
 *   - Zero external dependencies, deterministic planar Float32Array stereo DSP
 *   - Deeply frozen (Object.freeze recursively) presets, descriptors, profiles & metrics
 *   - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 *   - Strict Number.isFinite clamping, switch-validated enum fields
 *   - Zero Math.random(), zero dynamic plain-object bracket indexing, zero eval/Function, zero regexes
 *   - Exact bit-identical non-mutating bypass when disabled or mix <= 0 (without delta audition)
 */

export type AudioDynamicResonanceProcessingMode = 'soft' | 'hard';

export type AudioDynamicResonanceStereoLinkMode = 'linked' | 'mid-side-delta';

export type AudioDynamicResonanceBandId = 'boxiness' | 'harshness' | 'sibilance-air';

export type AudioDynamicResonancePresetId =
  | 'harsh-dialogue-tamer'
  | 'podcast-room-boxiness-cleaner'
  | 'bright-cymbal-acoustic-smoothness'
  | 'broadcast-master-spectral-polish';

export interface AudioDynamicResonanceBandSpec {
  readonly id: AudioDynamicResonanceBandId;
  readonly label: string;
  readonly minHz: number;
  readonly maxHz: number;
  readonly centerHz: number;
  readonly baseQ: number;
}

export interface AudioDynamicResonanceConfig {
  readonly enabled: boolean;
  /** Soft knee (musical smoothing) vs. Hard knee (surgical resonance clamping). */
  readonly processingMode: AudioDynamicResonanceProcessingMode;
  /** Stereo channel linking vs. Mid/Side delta-linked resonance suppression. */
  readonly stereoLinkMode: AudioDynamicResonanceStereoLinkMode;
  /** Stereo link coupling percentage (0..100). */
  readonly stereoLinkPct: number;
  /** Upper-mid nasal/boxiness suppression target (700 Hz – 2.2 kHz) in dB (0..18). */
  readonly boxinessSuppressionDb: number;
  /** Harshness/presence suppression target (2.5 kHz – 6.5 kHz) in dB (0..18). */
  readonly harshnessSuppressionDb: number;
  /** Sibilance/air brilliance suppression target (6.5 kHz – 12 kHz) in dB (0..18). */
  readonly sibilanceAirSuppressionDb: number;
  /** Global suppression depth / detector sensitivity in dB (0..24). */
  readonly depthDb: number;
  /** Spectral sharpness / Q factor selectivity (1.0..12.0). */
  readonly sharpnessQ: number;
  /** Envelope detector attack time in milliseconds (0.5..50). */
  readonly attackMs: number;
  /** Envelope detector release time in milliseconds (15..400). */
  readonly releaseMs: number;
  /** Delta audition mode: solos the removed resonance energy (dry - suppressed). */
  readonly deltaAudition: boolean;
  /** Parallel dry/wet mix percentage (0..100). 0 = bit-identical bypass (when deltaAudition is false). */
  readonly mixPct: number;
}

export interface AudioDynamicResonancePreset {
  readonly id: AudioDynamicResonancePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDynamicResonanceConfig>;
}

export interface AudioDynamicResonanceBandAnalysis {
  readonly bandId: AudioDynamicResonanceBandId;
  readonly label: string;
  readonly minHz: number;
  readonly maxHz: number;
  readonly centerHz: number;
  readonly rmsDb: number;
  readonly peakDb: number;
  readonly crestFactorDb: number;
  readonly resonanceIndex: number;
  readonly recommendedSuppressionDb: number;
}

export interface AudioDynamicResonanceProfile {
  readonly sampleRate: number;
  readonly frameCount: number;
  readonly inputRmsDb: number;
  readonly inputPeakDb: number;
  readonly overallHarshnessScore: number;
  readonly dominantBandId: AudioDynamicResonanceBandId | 'balanced';
  readonly bands: readonly Readonly<AudioDynamicResonanceBandAnalysis>[];
}

export interface AudioDynamicResonanceBandReduction {
  readonly bandId: AudioDynamicResonanceBandId;
  readonly maxReductionDb: number;
  readonly averageReductionDb: number;
}

export interface AudioSpectralSmoothnessMetrics {
  readonly bypassed: boolean;
  readonly deltaAudition: boolean;
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly inputHarshnessIndex: number;
  readonly outputHarshnessIndex: number;
  readonly smoothnessScore: number;
  readonly averageTotalReductionDb: number;
  readonly maxTotalReductionDb: number;
  readonly stereoCorrelationIndex: number;
  readonly peakCeilingLinear: number;
  readonly ceilingSafe: boolean;
  readonly bandReductions: readonly Readonly<AudioDynamicResonanceBandReduction>[];
}

export interface AudioDynamicResonanceStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioDynamicResonanceConfig>;
  readonly bypassed: boolean;
  readonly metrics: Readonly<AudioSpectralSmoothnessMetrics>;
}

export interface AudioDynamicResonanceWebAudioNodeDescriptor {
  readonly bandId: AudioDynamicResonanceBandId;
  readonly type: 'peaking';
  readonly frequencyHz: number;
  readonly rangeHz: readonly [number, number];
  readonly q: number;
  readonly targetGainDb: number;
}

export interface AudioDynamicResonanceFilterChainDescriptor {
  readonly bypass: boolean;
  readonly ffmpegFiltergraph: string;
  readonly webAudioNodes: readonly Readonly<AudioDynamicResonanceWebAudioNodeDescriptor>[];
  readonly ballistics: Readonly<{
    attackSeconds: number;
    releaseSeconds: number;
    processingMode: AudioDynamicResonanceProcessingMode;
    stereoLinkMode: AudioDynamicResonanceStereoLinkMode;
    stereoLinkRatio: number;
  }>;
  readonly routing: Readonly<{
    deltaAudition: boolean;
    wetGain: number;
    dryGain: number;
  }>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const DEFAULT_SAMPLE_RATE = 48000;
const SOFT_CEILING_LINEAR = 0.988553; // -0.10 dBFS
const EPSILON = 1e-12;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function linearToDb(linear: number): number {
  const safe = Math.max(EPSILON, Math.abs(linear));
  return Math.max(-120, 20 * Math.log10(safe));
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function sanitizeSampleRate(sampleRate: number): number {
  return Math.round(clampFinite(sampleRate, DEFAULT_SAMPLE_RATE, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE));
}

function sanitizeProcessingMode(
  mode: unknown,
  fallback: AudioDynamicResonanceProcessingMode = 'soft',
): AudioDynamicResonanceProcessingMode {
  switch (mode) {
    case 'soft':
    case 'hard':
      return mode;
    default:
      return fallback;
  }
}

function sanitizeStereoLinkMode(
  mode: unknown,
  fallback: AudioDynamicResonanceStereoLinkMode = 'linked',
): AudioDynamicResonanceStereoLinkMode {
  switch (mode) {
    case 'linked':
    case 'mid-side-delta':
      return mode;
    default:
      return fallback;
  }
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreeze(value[i]);
    }
    return Object.freeze(value);
  }
  const entries = Object.values(value as Record<string, unknown>);
  for (let i = 0; i < entries.length; i += 1) {
    deepFreeze(entries[i]);
  }
  return Object.freeze(value);
}

export const AUDIO_DYNAMIC_RESONANCE_PROCESSING_MODES: readonly AudioDynamicResonanceProcessingMode[] =
  Object.freeze(['soft', 'hard']);

export const AUDIO_DYNAMIC_RESONANCE_STEREO_LINK_MODES: readonly AudioDynamicResonanceStereoLinkMode[] =
  Object.freeze(['linked', 'mid-side-delta']);

export const AUDIO_DYNAMIC_RESONANCE_BAND_SPECS: readonly Readonly<AudioDynamicResonanceBandSpec>[] =
  deepFreeze([
    {
      id: 'boxiness',
      label: 'Boxiness / Nasal (0.7–2.2 kHz)',
      minHz: 700,
      maxHz: 2200,
      centerHz: 1300,
      baseQ: 1.15,
    },
    {
      id: 'harshness',
      label: 'Harshness / Presence (2.5–6.5 kHz)',
      minHz: 2500,
      maxHz: 6500,
      centerHz: 4200,
      baseQ: 1.35,
    },
    {
      id: 'sibilance-air',
      label: 'Sibilance / Air (6.5–12 kHz)',
      minHz: 6500,
      maxHz: 12000,
      centerHz: 8800,
      baseQ: 1.5,
    },
  ] as const);

export const DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG: Readonly<AudioDynamicResonanceConfig> =
  Object.freeze({
    enabled: false,
    processingMode: 'soft',
    stereoLinkMode: 'linked',
    stereoLinkPct: 85,
    boxinessSuppressionDb: 4.5,
    harshnessSuppressionDb: 8.5,
    sibilanceAirSuppressionDb: 5.5,
    depthDb: 9.0,
    sharpnessQ: 4.5,
    attackMs: 3.0,
    releaseMs: 85,
    deltaAudition: false,
    mixPct: 0,
  });

export const AUDIO_DYNAMIC_RESONANCE_PRESETS: readonly Readonly<AudioDynamicResonancePreset>[] =
  deepFreeze([
    {
      id: 'harsh-dialogue-tamer',
      label: 'Harsh Dialogue Tamer',
      description:
        'Tames piercing 2.5–6.5 kHz lavalier/shotgun mic harshness and nasal upper-mid resonance with musical soft-knee ballistics.',
      config: {
        enabled: true,
        processingMode: 'soft',
        stereoLinkMode: 'linked',
        stereoLinkPct: 85,
        boxinessSuppressionDb: 4.5,
        harshnessSuppressionDb: 9.5,
        sibilanceAirSuppressionDb: 6.0,
        depthDb: 10.0,
        sharpnessQ: 4.5,
        attackMs: 3.0,
        releaseMs: 85,
        deltaAudition: false,
        mixPct: 100,
      },
    },
    {
      id: 'podcast-room-boxiness-cleaner',
      label: 'Podcast Room Boxiness Cleaner',
      description:
        'Carves out hollow 700 Hz–2.2 kHz untreated room honk and proximity boxiness while keeping vocal warmth intact.',
      config: {
        enabled: true,
        processingMode: 'soft',
        stereoLinkMode: 'linked',
        stereoLinkPct: 100,
        boxinessSuppressionDb: 11.0,
        harshnessSuppressionDb: 5.5,
        sibilanceAirSuppressionDb: 4.0,
        depthDb: 11.5,
        sharpnessQ: 5.2,
        attackMs: 4.5,
        releaseMs: 110,
        deltaAudition: false,
        mixPct: 100,
      },
    },
    {
      id: 'bright-cymbal-acoustic-smoothness',
      label: 'Bright Cymbal & Acoustic Smoothness',
      description:
        'Hard-knee M/S delta-linked de-harsher that smooths brittle 6.5–12 kHz cymbal wash and acoustic string glare without dulling transients.',
      config: {
        enabled: true,
        processingMode: 'hard',
        stereoLinkMode: 'mid-side-delta',
        stereoLinkPct: 65,
        boxinessSuppressionDb: 2.0,
        harshnessSuppressionDb: 7.5,
        sibilanceAirSuppressionDb: 11.5,
        depthDb: 12.0,
        sharpnessQ: 6.5,
        attackMs: 1.5,
        releaseMs: 60,
        deltaAudition: false,
        mixPct: 90,
      },
    },
    {
      id: 'broadcast-master-spectral-polish',
      label: 'Broadcast Master Spectral Polish',
      description:
        'Transparent full-spectrum M/S smoothness sculptor for broadcast, YouTube, and streaming masters with gentle dynamic sheen control.',
      config: {
        enabled: true,
        processingMode: 'soft',
        stereoLinkMode: 'mid-side-delta',
        stereoLinkPct: 75,
        boxinessSuppressionDb: 3.5,
        harshnessSuppressionDb: 5.0,
        sibilanceAirSuppressionDb: 4.5,
        depthDb: 7.5,
        sharpnessQ: 3.8,
        attackMs: 6.0,
        releaseMs: 140,
        deltaAudition: false,
        mixPct: 85,
      },
    },
  ] as const);

export const AUDIO_DYNAMIC_RESONANCE_PRESET_MAP: ReadonlyMap<
  AudioDynamicResonancePresetId,
  Readonly<AudioDynamicResonancePreset>
> = new Map(AUDIO_DYNAMIC_RESONANCE_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioDynamicResonancePresetById(
  id: string,
): Readonly<AudioDynamicResonancePreset> | null {
  switch (id) {
    case 'harsh-dialogue-tamer':
    case 'podcast-room-boxiness-cleaner':
    case 'bright-cymbal-acoustic-smoothness':
    case 'broadcast-master-spectral-polish':
      return AUDIO_DYNAMIC_RESONANCE_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

export function getAudioDynamicResonanceModeLabel(
  mode: AudioDynamicResonanceProcessingMode,
): string {
  switch (mode) {
    case 'soft':
      return 'Soft';
    case 'hard':
      return 'Hard';
  }
}

export function getAudioDynamicResonanceStereoLinkLabel(
  mode: AudioDynamicResonanceStereoLinkMode,
): string {
  switch (mode) {
    case 'linked':
      return 'Linked';
    case 'mid-side-delta':
      return 'M/S Delta';
  }
}

export function createBypassAudioDynamicResonanceConfig(): Readonly<AudioDynamicResonanceConfig> {
  return DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG;
}

export function sanitizeAudioDynamicResonanceConfig(
  input?: Partial<AudioDynamicResonanceConfig> | null,
): Readonly<AudioDynamicResonanceConfig> {
  if (!input || typeof input !== 'object') {
    return DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG;
  }
  return Object.freeze({
    enabled: Boolean(input.enabled),
    processingMode: sanitizeProcessingMode(
      input.processingMode,
      DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.processingMode,
    ),
    stereoLinkMode: sanitizeStereoLinkMode(
      input.stereoLinkMode,
      DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.stereoLinkMode,
    ),
    stereoLinkPct: roundTo(
      clampFinite(
        input.stereoLinkPct,
        DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.stereoLinkPct,
        0,
        100,
      ),
      1,
    ),
    boxinessSuppressionDb: roundTo(
      clampFinite(
        input.boxinessSuppressionDb,
        DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.boxinessSuppressionDb,
        0,
        18,
      ),
      1,
    ),
    harshnessSuppressionDb: roundTo(
      clampFinite(
        input.harshnessSuppressionDb,
        DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.harshnessSuppressionDb,
        0,
        18,
      ),
      1,
    ),
    sibilanceAirSuppressionDb: roundTo(
      clampFinite(
        input.sibilanceAirSuppressionDb,
        DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.sibilanceAirSuppressionDb,
        0,
        18,
      ),
      1,
    ),
    depthDb: roundTo(
      clampFinite(input.depthDb, DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.depthDb, 0, 24),
      1,
    ),
    sharpnessQ: roundTo(
      clampFinite(input.sharpnessQ, DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.sharpnessQ, 1.0, 12.0),
      2,
    ),
    attackMs: roundTo(
      clampFinite(input.attackMs, DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.attackMs, 0.5, 50),
      1,
    ),
    releaseMs: roundTo(
      clampFinite(input.releaseMs, DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.releaseMs, 15, 400),
      0,
    ),
    deltaAudition: Boolean(input.deltaAudition),
    mixPct: roundTo(
      clampFinite(input.mixPct, DEFAULT_AUDIO_DYNAMIC_RESONANCE_CONFIG.mixPct, 0, 100),
      1,
    ),
  });
}

function isBypassConfig(config: Readonly<AudioDynamicResonanceConfig>): boolean {
  if (!config.enabled) return true;
  if (!config.deltaAudition && config.mixPct <= 0) return true;
  if (
    config.depthDb <= 0 ||
    (config.boxinessSuppressionDb <= 0 &&
      config.harshnessSuppressionDb <= 0 &&
      config.sibilanceAirSuppressionDb <= 0)
  ) {
    return true;
  }
  return false;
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

function createBandpassCoeffs(centerHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const nyquist = sampleRate * 0.48;
  const freq = Math.min(Math.max(40, centerHz), nyquist);
  const safeQ = Math.max(0.5, q);
  const omega = (2 * Math.PI * freq) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * safeQ);
  const a0 = 1 + alpha;

  // Constant 0 dB peak gain bandpass (RBJ cookbook)
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function stepBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function softCeilingLimit(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const absVal = Math.abs(sample);
  if (absVal <= SOFT_CEILING_LINEAR) return sample;
  const excess = absVal - SOFT_CEILING_LINEAR;
  const compressed = SOFT_CEILING_LINEAR + (1 - SOFT_CEILING_LINEAR) * Math.tanh(excess * 4);
  return sample >= 0 ? Math.min(SOFT_CEILING_LINEAR, compressed) : -Math.min(SOFT_CEILING_LINEAR, compressed);
}

function computeBandDynamicReductionDb(
  envLevel: number,
  bandTargetDb: number,
  depthDb: number,
  processingMode: AudioDynamicResonanceProcessingMode,
): number {
  if (bandTargetDb <= 0 || depthDb <= 0 || envLevel <= EPSILON) {
    return 0;
  }
  const envDb = linearToDb(envLevel);
  // Higher depth lowers the dynamic detection threshold (-14 dBFS down to -42 dBFS)
  const thresholdDb = -14 - depthDb * 1.15;
  const overDb = envDb - thresholdDb;
  const maxReductionDb = Math.min(bandTargetDb, depthDb * 0.95 + bandTargetDb * 0.35);

  if (processingMode === 'hard') {
    if (overDb <= 0) return 0;
    const raw = overDb * 0.85;
    return Math.min(maxReductionDb, raw);
  }

  // Soft-knee musical suppression curve (10 dB knee width)
  const kneeDb = 10;
  if (overDb <= -kneeDb * 0.5) return 0;
  if (overDb < kneeDb * 0.5) {
    const t = overDb + kneeDb * 0.5;
    const softOver = (t * t) / (2 * kneeDb);
    return Math.min(maxReductionDb, softOver * 0.65);
  }
  return Math.min(maxReductionDb, overDb * 0.65);
}

function computeHarshnessIndexFromBandRms(
  boxinessRms: number,
  harshnessRms: number,
  sibilanceRms: number,
  totalRms: number,
): number {
  if (totalRms <= EPSILON) return 0;
  const weightedBandEnergy =
    boxinessRms * 0.28 + harshnessRms * 0.48 + sibilanceRms * 0.34;
  const ratio = weightedBandEnergy / Math.max(EPSILON, totalRms);
  return roundTo(clampFinite(ratio * 100, 0, 0, 100), 2);
}

function measureThreeBandEnergy(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  sharpnessQ: number,
): {
  readonly boxRms: number;
  readonly boxPeak: number;
  readonly harshRms: number;
  readonly harshPeak: number;
  readonly sibRms: number;
  readonly sibPeak: number;
  readonly totalRms: number;
  readonly totalPeak: number;
} {
  const n = Math.min(left.length, right.length);
  if (n === 0) {
    return {
      boxRms: 0,
      boxPeak: 0,
      harshRms: 0,
      harshPeak: 0,
      sibRms: 0,
      sibPeak: 0,
      totalRms: 0,
      totalPeak: 0,
    };
  }

  const qScale = 0.65 + sharpnessQ * 0.28;
  const boxC = createBandpassCoeffs(1300, 1.15 * qScale, sampleRate);
  const harshC = createBandpassCoeffs(4200, 1.35 * qScale, sampleRate);
  const sibC = createBandpassCoeffs(8800, 1.5 * qScale, sampleRate);

  const boxL: BiquadState = { z1: 0, z2: 0 };
  const boxR: BiquadState = { z1: 0, z2: 0 };
  const harshL: BiquadState = { z1: 0, z2: 0 };
  const harshR: BiquadState = { z1: 0, z2: 0 };
  const sibL: BiquadState = { z1: 0, z2: 0 };
  const sibR: BiquadState = { z1: 0, z2: 0 };

  let boxSumSq = 0;
  let boxPeak = 0;
  let harshSumSq = 0;
  let harshPeak = 0;
  let sibSumSq = 0;
  let sibPeak = 0;
  let totalSumSq = 0;
  let totalPeak = 0;

  for (let i = 0; i < n; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    totalSumSq += 0.5 * (l * l + r * r);
    const tAbs = Math.max(Math.abs(l), Math.abs(r));
    if (tAbs > totalPeak) totalPeak = tAbs;

    const bL = stepBiquad(l, boxC, boxL);
    const bR = stepBiquad(r, boxC, boxR);
    boxSumSq += 0.5 * (bL * bL + bR * bR);
    const bAbs = Math.max(Math.abs(bL), Math.abs(bR));
    if (bAbs > boxPeak) boxPeak = bAbs;

    const hL = stepBiquad(l, harshC, harshL);
    const hR = stepBiquad(r, harshC, harshR);
    harshSumSq += 0.5 * (hL * hL + hR * hR);
    const hAbs = Math.max(Math.abs(hL), Math.abs(hR));
    if (hAbs > harshPeak) harshPeak = hAbs;

    const sL = stepBiquad(l, sibC, sibL);
    const sR = stepBiquad(r, sibC, sibR);
    sibSumSq += 0.5 * (sL * sL + sR * sR);
    const sAbs = Math.max(Math.abs(sL), Math.abs(sR));
    if (sAbs > sibPeak) sibPeak = sAbs;
  }

  return {
    boxRms: Math.sqrt(boxSumSq / n),
    boxPeak,
    harshRms: Math.sqrt(harshSumSq / n),
    harshPeak,
    sibRms: Math.sqrt(sibSumSq / n),
    sibPeak,
    totalRms: Math.sqrt(totalSumSq / n),
    totalPeak,
  };
}

export function analyzeDynamicResonanceProfile(
  left: Float32Array,
  right: Float32Array,
  sampleRate = DEFAULT_SAMPLE_RATE,
  rawConfig?: Partial<AudioDynamicResonanceConfig> | null,
): Readonly<AudioDynamicResonanceProfile> {
  const sr = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioDynamicResonanceConfig(rawConfig);
  const n = Math.min(left.length, right.length);
  const energy = measureThreeBandEnergy(left, right, sr, config.sharpnessQ);

  const buildBandAnalysis = (
    spec: Readonly<AudioDynamicResonanceBandSpec>,
    rms: number,
    peak: number,
  ): Readonly<AudioDynamicResonanceBandAnalysis> => {
    const rmsDb = roundTo(linearToDb(rms), 2);
    const peakDb = roundTo(linearToDb(peak), 2);
    const crestFactorDb = rms > EPSILON ? roundTo(Math.max(0, peakDb - rmsDb), 2) : 0;
    const shareRatio = energy.totalRms > EPSILON ? rms / energy.totalRms : 0;
    const resonanceIndex = roundTo(clampFinite(shareRatio * 100 + crestFactorDb * 1.4, 0, 0, 100), 2);
    const recommendedSuppressionDb = roundTo(
      clampFinite((resonanceIndex - 18) * 0.18, 0, 0, 18),
      1,
    );
    return Object.freeze({
      bandId: spec.id,
      label: spec.label,
      minHz: spec.minHz,
      maxHz: spec.maxHz,
      centerHz: spec.centerHz,
      rmsDb,
      peakDb,
      crestFactorDb,
      resonanceIndex,
      recommendedSuppressionDb,
    });
  };

  const boxBand = buildBandAnalysis(AUDIO_DYNAMIC_RESONANCE_BAND_SPECS[0], energy.boxRms, energy.boxPeak);
  const harshBand = buildBandAnalysis(
    AUDIO_DYNAMIC_RESONANCE_BAND_SPECS[1],
    energy.harshRms,
    energy.harshPeak,
  );
  const sibBand = buildBandAnalysis(AUDIO_DYNAMIC_RESONANCE_BAND_SPECS[2], energy.sibRms, energy.sibPeak);

  const overallHarshnessScore = computeHarshnessIndexFromBandRms(
    energy.boxRms,
    energy.harshRms,
    energy.sibRms,
    energy.totalRms,
  );

  let dominantBandId: AudioDynamicResonanceBandId | 'balanced' = 'balanced';
  const maxRes = Math.max(boxBand.resonanceIndex, harshBand.resonanceIndex, sibBand.resonanceIndex);
  if (maxRes >= 20) {
    if (harshBand.resonanceIndex >= boxBand.resonanceIndex && harshBand.resonanceIndex >= sibBand.resonanceIndex) {
      dominantBandId = 'harshness';
    } else if (boxBand.resonanceIndex >= sibBand.resonanceIndex) {
      dominantBandId = 'boxiness';
    } else {
      dominantBandId = 'sibilance-air';
    }
  }

  return deepFreeze({
    sampleRate: sr,
    frameCount: n,
    inputRmsDb: roundTo(linearToDb(energy.totalRms), 2),
    inputPeakDb: roundTo(linearToDb(energy.totalPeak), 2),
    overallHarshnessScore,
    dominantBandId,
    bands: [boxBand, harshBand, sibBand],
  });
}

export function processAudioDynamicResonanceStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate = DEFAULT_SAMPLE_RATE,
  rawConfig?: Partial<AudioDynamicResonanceConfig> | null,
): Readonly<AudioDynamicResonanceStereoResult> {
  const sr = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioDynamicResonanceConfig(rawConfig);
  const n = Math.min(left.length, right.length);
  const bypassed = isBypassConfig(config) || n === 0;

  if (bypassed) {
    const outL = new Float32Array(n);
    const outR = new Float32Array(n);
    outL.set(left.subarray(0, n));
    outR.set(right.subarray(0, n));

    const inEnergy = measureThreeBandEnergy(outL, outR, sr, config.sharpnessQ);
    const harshnessIdx = computeHarshnessIndexFromBandRms(
      inEnergy.boxRms,
      inEnergy.harshRms,
      inEnergy.sibRms,
      inEnergy.totalRms,
    );

    const metrics: Readonly<AudioSpectralSmoothnessMetrics> = deepFreeze({
      bypassed: true,
      deltaAudition: config.deltaAudition,
      inputRmsDb: roundTo(linearToDb(inEnergy.totalRms), 2),
      outputRmsDb: roundTo(linearToDb(inEnergy.totalRms), 2),
      inputHarshnessIndex: harshnessIdx,
      outputHarshnessIndex: harshnessIdx,
      smoothnessScore: roundTo(clampFinite(100 - harshnessIdx, 0, 0, 100), 2),
      averageTotalReductionDb: 0,
      maxTotalReductionDb: 0,
      stereoCorrelationIndex: 1,
      peakCeilingLinear: roundTo(inEnergy.totalPeak, 6),
      ceilingSafe: inEnergy.totalPeak <= 1.0,
      bandReductions: [
        { bandId: 'boxiness', maxReductionDb: 0, averageReductionDb: 0 },
        { bandId: 'harshness', maxReductionDb: 0, averageReductionDb: 0 },
        { bandId: 'sibilance-air', maxReductionDb: 0, averageReductionDb: 0 },
      ],
    });

    return Object.freeze({
      left: outL,
      right: outR,
      sampleRate: sr,
      config,
      bypassed: true,
      metrics,
    });
  }

  const outL = new Float32Array(n);
  const outR = new Float32Array(n);

  const qScale = 0.65 + config.sharpnessQ * 0.28;
  const boxC = createBandpassCoeffs(1300, 1.15 * qScale, sr);
  const harshC = createBandpassCoeffs(4200, 1.35 * qScale, sr);
  const sibC = createBandpassCoeffs(8800, 1.5 * qScale, sr);

  const boxA: BiquadState = { z1: 0, z2: 0 };
  const boxB: BiquadState = { z1: 0, z2: 0 };
  const harshA: BiquadState = { z1: 0, z2: 0 };
  const harshB: BiquadState = { z1: 0, z2: 0 };
  const sibA: BiquadState = { z1: 0, z2: 0 };
  const sibB: BiquadState = { z1: 0, z2: 0 };

  const attackCoeff = Math.exp(-1 / Math.max(1, (config.attackMs * 0.001) * sr));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (config.releaseMs * 0.001) * sr));
  const linkRatio = config.stereoLinkPct / 100;
  const mixRatio = config.mixPct / 100;
  const isMidSide = config.stereoLinkMode === 'mid-side-delta';
  const sqrtHalf = Math.SQRT1_2;

  let envBoxA = 0;
  let envBoxB = 0;
  let envHarshA = 0;
  let envHarshB = 0;
  let envSibA = 0;
  let envSibB = 0;

  let boxRedSum = 0;
  let boxRedMax = 0;
  let harshRedSum = 0;
  let harshRedMax = 0;
  let sibRedSum = 0;
  let sibRedMax = 0;
  let totalRedSum = 0;
  let totalRedMax = 0;

  let outPeak = 0;
  let dotLR = 0;
  let normL = 0;
  let normR = 0;

  for (let i = 0; i < n; i += 1) {
    const dryL = Number.isFinite(left[i]) ? left[i] : 0;
    const dryR = Number.isFinite(right[i]) ? right[i] : 0;

    // Transform into stereo or Mid/Side domain
    const chA = isMidSide ? (dryL + dryR) * sqrtHalf : dryL;
    const chB = isMidSide ? (dryL - dryR) * sqrtHalf : dryR;

    const bA = stepBiquad(chA, boxC, boxA);
    const bB = stepBiquad(chB, boxC, boxB);
    const hA = stepBiquad(chA, harshC, harshA);
    const hB = stepBiquad(chB, harshC, harshB);
    const sA = stepBiquad(chA, sibC, sibA);
    const sB = stepBiquad(chB, sibC, sibB);

    const absBA = Math.abs(bA);
    const absBB = Math.abs(bB);
    const absHA = Math.abs(hA);
    const absHB = Math.abs(hB);
    const absSA = Math.abs(sA);
    const absSB = Math.abs(sB);

    envBoxA = absBA > envBoxA ? attackCoeff * envBoxA + (1 - attackCoeff) * absBA : releaseCoeff * envBoxA + (1 - releaseCoeff) * absBA;
    envBoxB = absBB > envBoxB ? attackCoeff * envBoxB + (1 - attackCoeff) * absBB : releaseCoeff * envBoxB + (1 - releaseCoeff) * absBB;
    envHarshA = absHA > envHarshA ? attackCoeff * envHarshA + (1 - attackCoeff) * absHA : releaseCoeff * envHarshA + (1 - releaseCoeff) * absHA;
    envHarshB = absHB > envHarshB ? attackCoeff * envHarshB + (1 - attackCoeff) * absHB : releaseCoeff * envHarshB + (1 - releaseCoeff) * absHB;
    envSibA = absSA > envSibA ? attackCoeff * envSibA + (1 - attackCoeff) * absSA : releaseCoeff * envSibA + (1 - releaseCoeff) * absSA;
    envSibB = absSB > envSibB ? attackCoeff * envSibB + (1 - attackCoeff) * absSB : releaseCoeff * envSibB + (1 - releaseCoeff) * absSB;

    const linkedBox = Math.max(envBoxA, envBoxB);
    const linkedHarsh = Math.max(envHarshA, envHarshB);
    const linkedSib = Math.max(envSibA, envSibB);

    const detBoxA = envBoxA * (1 - linkRatio) + linkedBox * linkRatio;
    const detBoxB = envBoxB * (1 - linkRatio) + linkedBox * linkRatio;
    const detHarshA = envHarshA * (1 - linkRatio) + linkedHarsh * linkRatio;
    const detHarshB = envHarshB * (1 - linkRatio) + linkedHarsh * linkRatio;
    const detSibA = envSibA * (1 - linkRatio) + linkedSib * linkRatio;
    const detSibB = envSibB * (1 - linkRatio) + linkedSib * linkRatio;

    const redBoxA = computeBandDynamicReductionDb(
      detBoxA,
      config.boxinessSuppressionDb,
      config.depthDb,
      config.processingMode,
    );
    const redBoxB = computeBandDynamicReductionDb(
      detBoxB,
      config.boxinessSuppressionDb,
      config.depthDb,
      config.processingMode,
    );
    const redHarshA = computeBandDynamicReductionDb(
      detHarshA,
      config.harshnessSuppressionDb,
      config.depthDb,
      config.processingMode,
    );
    const redHarshB = computeBandDynamicReductionDb(
      detHarshB,
      config.harshnessSuppressionDb,
      config.depthDb,
      config.processingMode,
    );
    const redSibA = computeBandDynamicReductionDb(
      detSibA,
      config.sibilanceAirSuppressionDb,
      config.depthDb,
      config.processingMode,
    );
    const redSibB = computeBandDynamicReductionDb(
      detSibB,
      config.sibilanceAirSuppressionDb,
      config.depthDb,
      config.processingMode,
    );

    const avgBoxRed = 0.5 * (redBoxA + redBoxB);
    const avgHarshRed = 0.5 * (redHarshA + redHarshB);
    const avgSibRed = 0.5 * (redSibA + redSibB);
    boxRedSum += avgBoxRed;
    harshRedSum += avgHarshRed;
    sibRedSum += avgSibRed;
    if (avgBoxRed > boxRedMax) boxRedMax = avgBoxRed;
    if (avgHarshRed > harshRedMax) harshRedMax = avgHarshRed;
    if (avgSibRed > sibRedMax) sibRedMax = avgSibRed;

    const frameTotalRed = avgBoxRed + avgHarshRed + avgSibRed;
    totalRedSum += frameTotalRed;
    if (frameTotalRed > totalRedMax) totalRedMax = frameTotalRed;

    // Subtract dynamically attenuated resonance bands from the signal
    const cutBoxA = 1 - dbToLinear(-redBoxA);
    const cutBoxB = 1 - dbToLinear(-redBoxB);
    const cutHarshA = 1 - dbToLinear(-redHarshA);
    const cutHarshB = 1 - dbToLinear(-redHarshB);
    const cutSibA = 1 - dbToLinear(-redSibA);
    const cutSibB = 1 - dbToLinear(-redSibB);

    const deltaA = bA * cutBoxA + hA * cutHarshA + sA * cutSibA;
    const deltaB = bB * cutBoxB + hB * cutHarshB + sB * cutSibB;

    const wetA = chA - deltaA;
    const wetB = chB - deltaB;

    const wetL = isMidSide ? (wetA + wetB) * sqrtHalf : wetA;
    const wetR = isMidSide ? (wetA - wetB) * sqrtHalf : wetB;

    let finalL: number;
    let finalR: number;
    if (config.deltaAudition) {
      // Delta audition solos the removed resonance energy
      finalL = dryL - wetL;
      finalR = dryR - wetR;
    } else {
      finalL = dryL * (1 - mixRatio) + wetL * mixRatio;
      finalR = dryR * (1 - mixRatio) + wetR * mixRatio;
    }

    const safeL = softCeilingLimit(finalL);
    const safeR = softCeilingLimit(finalR);
    outL[i] = safeL;
    outR[i] = safeR;

    const peakFrame = Math.max(Math.abs(safeL), Math.abs(safeR));
    if (peakFrame > outPeak) outPeak = peakFrame;
    dotLR += safeL * safeR;
    normL += safeL * safeL;
    normR += safeR * safeR;
  }

  const inEnergy = measureThreeBandEnergy(left.subarray(0, n), right.subarray(0, n), sr, config.sharpnessQ);
  const outEnergy = measureThreeBandEnergy(outL, outR, sr, config.sharpnessQ);

  const inputHarshnessIndex = computeHarshnessIndexFromBandRms(
    inEnergy.boxRms,
    inEnergy.harshRms,
    inEnergy.sibRms,
    inEnergy.totalRms,
  );
  const outputHarshnessIndex = computeHarshnessIndexFromBandRms(
    outEnergy.boxRms,
    outEnergy.harshRms,
    outEnergy.sibRms,
    outEnergy.totalRms,
  );

  const stereoDenom = Math.sqrt(normL * normR);
  const stereoCorrelationIndex =
    stereoDenom > EPSILON ? roundTo(clampFinite(dotLR / stereoDenom, 1, -1, 1), 4) : 1;

  const smoothnessScore = roundTo(
    clampFinite(100 - outputHarshnessIndex + Math.min(18, (totalRedSum / n) * 1.2), 0, 0, 100),
    2,
  );

  const metrics: Readonly<AudioSpectralSmoothnessMetrics> = deepFreeze({
    bypassed: false,
    deltaAudition: config.deltaAudition,
    inputRmsDb: roundTo(linearToDb(inEnergy.totalRms), 2),
    outputRmsDb: roundTo(linearToDb(outEnergy.totalRms), 2),
    inputHarshnessIndex,
    outputHarshnessIndex,
    smoothnessScore,
    averageTotalReductionDb: roundTo(totalRedSum / n, 2),
    maxTotalReductionDb: roundTo(totalRedMax, 2),
    stereoCorrelationIndex,
    peakCeilingLinear: roundTo(outPeak, 6),
    ceilingSafe: outPeak <= SOFT_CEILING_LINEAR + 1e-4,
    bandReductions: [
      {
        bandId: 'boxiness',
        maxReductionDb: roundTo(boxRedMax, 2),
        averageReductionDb: roundTo(boxRedSum / n, 2),
      },
      {
        bandId: 'harshness',
        maxReductionDb: roundTo(harshRedMax, 2),
        averageReductionDb: roundTo(harshRedSum / n, 2),
      },
      {
        bandId: 'sibilance-air',
        maxReductionDb: roundTo(sibRedMax, 2),
        averageReductionDb: roundTo(sibRedSum / n, 2),
      },
    ],
  });

  return Object.freeze({
    left: outL,
    right: outR,
    sampleRate: sr,
    config,
    bypassed: false,
    metrics,
  });
}

export function estimateSpectralSmoothnessMetrics(
  left: Float32Array,
  right: Float32Array,
  sampleRate = DEFAULT_SAMPLE_RATE,
  rawConfig?: Partial<AudioDynamicResonanceConfig> | null,
): Readonly<AudioSpectralSmoothnessMetrics> {
  return processAudioDynamicResonanceStereo(left, right, sampleRate, rawConfig).metrics;
}

export function buildDynamicResonanceFilterChain(
  rawConfig?: Partial<AudioDynamicResonanceConfig> | null,
): Readonly<AudioDynamicResonanceFilterChainDescriptor> {
  const config = sanitizeAudioDynamicResonanceConfig(rawConfig);
  const bypass = isBypassConfig(config);

  const depthScale = Math.min(1, config.depthDb / 18);
  const boxGainDb = bypass ? 0 : -roundTo(config.boxinessSuppressionDb * 0.6 * depthScale, 2);
  const harshGainDb = bypass ? 0 : -roundTo(config.harshnessSuppressionDb * 0.6 * depthScale, 2);
  const sibGainDb = bypass ? 0 : -roundTo(config.sibilanceAirSuppressionDb * 0.6 * depthScale, 2);

  const webAudioNodes: readonly Readonly<AudioDynamicResonanceWebAudioNodeDescriptor>[] = [
    {
      bandId: 'boxiness',
      type: 'peaking',
      frequencyHz: 1300,
      rangeHz: [700, 2200],
      q: roundTo(config.sharpnessQ * 0.85, 2),
      targetGainDb: boxGainDb,
    },
    {
      bandId: 'harshness',
      type: 'peaking',
      frequencyHz: 4200,
      rangeHz: [2500, 6500],
      q: roundTo(config.sharpnessQ, 2),
      targetGainDb: harshGainDb,
    },
    {
      bandId: 'sibilance-air',
      type: 'peaking',
      frequencyHz: 8800,
      rangeHz: [6500, 12000],
      q: roundTo(config.sharpnessQ * 1.1, 2),
      targetGainDb: sibGainDb,
    },
  ];

  const wetGain = bypass ? 0 : roundTo(config.mixPct / 100, 4);
  const dryGain = bypass ? 1 : roundTo(1 - wetGain, 4);

  if (bypass) {
    return deepFreeze({
      bypass: true,
      ffmpegFiltergraph: 'anull',
      webAudioNodes,
      ballistics: {
        attackSeconds: roundTo(config.attackMs / 1000, 5),
        releaseSeconds: roundTo(config.releaseMs / 1000, 4),
        processingMode: config.processingMode,
        stereoLinkMode: config.stereoLinkMode,
        stereoLinkRatio: roundTo(config.stereoLinkPct / 100, 4),
      },
      routing: {
        deltaAudition: config.deltaAudition,
        wetGain: 0,
        dryGain: 1,
      },
    });
  }

  const eqStages: string[] = [];
  if (boxGainDb < -0.05) {
    eqStages.push(
      `equalizer=f=1300:width_type=q:width=${roundTo(config.sharpnessQ * 0.85, 2).toFixed(2)}:g=${boxGainDb.toFixed(2)}`,
    );
  }
  if (harshGainDb < -0.05) {
    eqStages.push(
      `equalizer=f=4200:width_type=q:width=${roundTo(config.sharpnessQ, 2).toFixed(2)}:g=${harshGainDb.toFixed(2)}`,
    );
  }
  if (sibGainDb < -0.05) {
    eqStages.push(
      `equalizer=f=8800:width_type=q:width=${roundTo(config.sharpnessQ * 1.1, 2).toFixed(2)}:g=${sibGainDb.toFixed(2)}`,
    );
  }

  const knee = config.processingMode === 'hard' ? '1.0' : '4.0';
  const ratio = config.processingMode === 'hard' ? '4.0' : '2.2';
  const linkMode = config.stereoLinkMode === 'mid-side-delta' ? 'maximum' : 'average';
  const dynStage = `acompressor=threshold=-20dB:ratio=${ratio}:knee=${knee}:attack=${config.attackMs.toFixed(1)}:release=${config.releaseMs.toFixed(0)}:link=${linkMode}:makeup=1`;
  const wetChain = [...eqStages, dynStage].join(',');

  let ffmpegFiltergraph: string;
  if (config.deltaAudition) {
    ffmpegFiltergraph = `asplit=2[dry][wet_in];[wet_in]${wetChain}[wet];[dry][wet]amix=inputs=2:weights='1 -1':normalize=0`;
  } else if (wetGain >= 0.999) {
    ffmpegFiltergraph = wetChain;
  } else {
    ffmpegFiltergraph = `asplit=2[dry][wet_in];[wet_in]${wetChain}[wet];[dry][wet]amix=inputs=2:weights='${dryGain.toFixed(3)} ${wetGain.toFixed(3)}':normalize=0`;
  }

  return deepFreeze({
    bypass: false,
    ffmpegFiltergraph,
    webAudioNodes,
    ballistics: {
      attackSeconds: roundTo(config.attackMs / 1000, 5),
      releaseSeconds: roundTo(config.releaseMs / 1000, 4),
      processingMode: config.processingMode,
      stereoLinkMode: config.stereoLinkMode,
      stereoLinkRatio: roundTo(config.stereoLinkPct / 100, 4),
    },
    routing: {
      deltaAudition: config.deltaAudition,
      wetGain,
      dryGain,
    },
  });
}

export function summarizeAudioDynamicResonanceConfig(
  rawConfig?: Partial<AudioDynamicResonanceConfig> | null,
): string {
  const config = sanitizeAudioDynamicResonanceConfig(rawConfig);
  if (isBypassConfig(config)) {
    return 'Bypass (dry stereo)';
  }
  const modeLabel = getAudioDynamicResonanceModeLabel(config.processingMode);
  const linkLabel = getAudioDynamicResonanceStereoLinkLabel(config.stereoLinkMode);
  const deltaSuffix = config.deltaAudition ? ' · DELTA' : '';
  return `${modeLabel} · ${linkLabel} ${Math.round(config.stereoLinkPct)}% · Box -${config.boxinessSuppressionDb.toFixed(1)}dB · Harsh -${config.harshnessSuppressionDb.toFixed(1)}dB · Air -${config.sibilanceAirSuppressionDb.toFixed(1)}dB · Depth ${config.depthDb.toFixed(1)}dB · Q ${config.sharpnessQ.toFixed(1)} · ${config.attackMs.toFixed(1)}/${Math.round(config.releaseMs)}ms · Mix ${Math.round(config.mixPct)}%${deltaSuffix}`;
}

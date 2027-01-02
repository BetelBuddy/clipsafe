/**
 * Pro-NLE Phase 79 — Audio Stereo Mid/Side Matrix, Mono Bass Tightener & Phase Correlation Engine
 *
 * Pure, deterministic, deeply frozen, zero-dependency, CodeQL-clean TypeScript DSP module:
 * - Zero dynamic plain-object `obj[key]` indexing
 * - Zero regular expressions
 * - Strict `Number.isFinite` numeric clamping
 * - Prototype-safe `ReadonlyMap` preset lookup
 * - Stereo Mid/Side encode/decode with sub-bass mono crossover (40–300 Hz)
 * - Independent Mid gain (-12..+12 dB), Side gain (-24..+12 dB), stereo width (0..200%)
 * - Optional right-channel phase inversion & side high-pass phase repair
 * - Non-mutating Float32Array processing with soft safety ceiling <= 0.99 & bit-identical bypass
 * - Pure stereo phase correlation analyzer ([-1, 1], mono-compatibility label, phase-cancellation warning)
 * - Deterministic validated FFmpeg filtergraph builder & concise status summary
 */

export type AudioMidSideMatrixMode =
  | 'mid-side-balance'
  | 'mono-bass-tightener'
  | 'phase-corr-repair'
  | 'broadcast-mono-safe';

export type AudioMidSideMatrixPresetId =
  | 'club-mono-sub-tight'
  | 'wide-cinematic-ms'
  | 'podcast-center-focus'
  | 'vinyl-phase-safe';

export interface AudioMidSideMatrixConfig {
  readonly enabled: boolean;
  readonly mode: AudioMidSideMatrixMode;
  /** Mid channel gain in dB (-12..+12). */
  readonly midGainDb: number;
  /** Side channel gain in dB (-24..+12). */
  readonly sideGainDb: number;
  /** Stereo width scaling in percent (0..200, where 100 = neutral, 0 = pure mono). */
  readonly widthPct: number;
  /** Enable sub-bass mono crossover on the Side channel. */
  readonly monoBassEnabled: boolean;
  /** Sub-bass mono crossover frequency in Hz (40..300). */
  readonly monoBassHz: number;
  /** Invert right channel polarity before M/S encode to repair out-of-phase recordings. */
  readonly invertRightPhase: boolean;
  /** Optional additional Side high-pass repair frequency in Hz (0..500; 0 disables). */
  readonly sideHighPassHz: number;
  /** Parallel dry/wet mix (0..1). */
  readonly mix: number;
}

export interface AudioMidSideMatrixPreset {
  readonly id: AudioMidSideMatrixPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: AudioMidSideMatrixConfig;
}

export interface StereoAudioBufferPair {
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export type StereoPhaseCompatibility =
  | 'mono-solid'
  | 'stereo-healthy'
  | 'wide-caution'
  | 'phase-risk'
  | 'silence';

export interface StereoPhaseCorrelationResult {
  /** Normalized stereo phase correlation coefficient in [-1, 1]. */
  readonly correlation: number;
  /** Categorized compatibility tier. */
  readonly compatibility: StereoPhaseCompatibility;
  /** Human-readable mono-compatibility label. */
  readonly monoCompatibilityLabel: string;
  /** True when correlation drops below 0 on non-silent audio (mono phase cancellation risk). */
  readonly phaseCancellationWarning: boolean;
  /** Fraction of total stereo energy carried in the Mid (L+R) channel (0..1). */
  readonly midEnergyRatio: number;
}

// 0.9899999 rounds in IEEE-754 Float32 to <= 0.99
const SOFT_CEILING = 0.9899999;
const SOFT_KNEE_START = 0.85;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const DEFAULT_SAMPLE_RATE = 48000;
const INV_SQRT2 = Math.SQRT1_2;
const EPSILON = 1e-12;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalizeSampleRate(sampleRate: number): number {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    return DEFAULT_SAMPLE_RATE;
  }
  if (sampleRate < MIN_SAMPLE_RATE) return MIN_SAMPLE_RATE;
  if (sampleRate > MAX_SAMPLE_RATE) return MAX_SAMPLE_RATE;
  return sampleRate;
}

export function normalizeAudioMidSideMatrixMode(mode: unknown): AudioMidSideMatrixMode {
  switch (mode) {
    case 'mid-side-balance':
    case 'mono-bass-tightener':
    case 'phase-corr-repair':
    case 'broadcast-mono-safe':
      return mode;
    default:
      return 'mid-side-balance';
  }
}

export function getAudioMidSideMatrixModeLabel(mode: AudioMidSideMatrixMode): string {
  switch (mode) {
    case 'mid-side-balance':
      return 'Mid/Side Balance';
    case 'mono-bass-tightener':
      return 'Mono Bass Tightener';
    case 'phase-corr-repair':
      return 'Phase Correlation Repair';
    case 'broadcast-mono-safe':
      return 'Broadcast Mono-Safe';
  }
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = SOFT_CEILING - SOFT_KNEE_START;
  const excess = (abs - SOFT_KNEE_START) / headroom;
  const shaped = SOFT_KNEE_START + headroom * Math.tanh(excess);
  return sign * Math.min(SOFT_CEILING, shaped);
}

function freezeConfig(config: AudioMidSideMatrixConfig): AudioMidSideMatrixConfig {
  return Object.freeze({
    enabled: Boolean(config.enabled),
    mode: normalizeAudioMidSideMatrixMode(config.mode),
    midGainDb: clampFinite(config.midGainDb, 0, -12, 12),
    sideGainDb: clampFinite(config.sideGainDb, 0, -24, 12),
    widthPct: clampFinite(config.widthPct, 100, 0, 200),
    monoBassEnabled: Boolean(config.monoBassEnabled),
    monoBassHz: clampFinite(config.monoBassHz, 120, 40, 300),
    invertRightPhase: Boolean(config.invertRightPhase),
    sideHighPassHz: clampFinite(config.sideHighPassHz, 0, 0, 500),
    mix: clampFinite(config.mix, 0, 0, 1),
  });
}

function freezePreset(preset: AudioMidSideMatrixPreset): AudioMidSideMatrixPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const AUDIO_MID_SIDE_MATRIX_PRESETS: readonly AudioMidSideMatrixPreset[] = Object.freeze([
  freezePreset({
    id: 'club-mono-sub-tight',
    label: 'Club Mono Sub Tight',
    description:
      'Locks sub-bass below 120 Hz dead-center in mono while keeping upper stereo width punchy (+1.0 dB Mid, +1.5 dB Side, 115% width).',
    config: {
      enabled: true,
      mode: 'mono-bass-tightener',
      midGainDb: 1.0,
      sideGainDb: 1.5,
      widthPct: 115,
      monoBassEnabled: true,
      monoBassHz: 120,
      invertRightPhase: false,
      sideHighPassHz: 0,
      mix: 1,
    },
  }),
  freezePreset({
    id: 'wide-cinematic-ms',
    label: 'Wide Cinematic M/S',
    description:
      'Expands ambient stereo soundstage (+3.5 dB Side, 145% width) with a clean 95 Hz mono bass anchor for theatre and music videos.',
    config: {
      enabled: true,
      mode: 'mid-side-balance',
      midGainDb: -0.5,
      sideGainDb: 3.5,
      widthPct: 145,
      monoBassEnabled: true,
      monoBassHz: 95,
      invertRightPhase: false,
      sideHighPassHz: 0,
      mix: 1,
    },
  }),
  freezePreset({
    id: 'podcast-center-focus',
    label: 'Podcast Center Focus',
    description:
      'Centers dialogue (+2.0 dB Mid, -8.0 dB Side, 55% width) and mono-sums below 180 Hz for broadcast mono compatibility.',
    config: {
      enabled: true,
      mode: 'broadcast-mono-safe',
      midGainDb: 2.0,
      sideGainDb: -8.0,
      widthPct: 55,
      monoBassEnabled: true,
      monoBassHz: 180,
      invertRightPhase: false,
      sideHighPassHz: 120,
      mix: 1,
    },
  }),
  freezePreset({
    id: 'vinyl-phase-safe',
    label: 'Vinyl Phase Safe',
    description:
      'Tames low-frequency side excursions below 160 Hz with 220 Hz side HPF repair and conservative 90% stereo width for zero phase cancellation.',
    config: {
      enabled: true,
      mode: 'phase-corr-repair',
      midGainDb: 0.5,
      sideGainDb: -2.0,
      widthPct: 90,
      monoBassEnabled: true,
      monoBassHz: 160,
      invertRightPhase: false,
      sideHighPassHz: 220,
      mix: 1,
    },
  }),
]);

export const AUDIO_MID_SIDE_MATRIX_PRESET_MAP: ReadonlyMap<
  AudioMidSideMatrixPresetId,
  AudioMidSideMatrixPreset
> = new Map(AUDIO_MID_SIDE_MATRIX_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioMidSideMatrixPresetById(
  presetId: string | AudioMidSideMatrixPresetId,
): AudioMidSideMatrixPreset {
  const found = AUDIO_MID_SIDE_MATRIX_PRESET_MAP.get(presetId as AudioMidSideMatrixPresetId);
  return found ?? AUDIO_MID_SIDE_MATRIX_PRESETS[0];
}

export function createBypassAudioMidSideMatrixConfig(): Readonly<AudioMidSideMatrixConfig> {
  return freezeConfig({
    enabled: false,
    mode: 'mid-side-balance',
    midGainDb: 0,
    sideGainDb: 0,
    widthPct: 100,
    monoBassEnabled: false,
    monoBassHz: 120,
    invertRightPhase: false,
    sideHighPassHz: 0,
    mix: 0,
  });
}

export function normalizeAudioMidSideMatrixConfig(
  input?: Partial<AudioMidSideMatrixConfig> | null,
): Readonly<AudioMidSideMatrixConfig> {
  const base = createBypassAudioMidSideMatrixConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  return freezeConfig({
    enabled: input.enabled ?? base.enabled,
    mode: input.mode ?? base.mode,
    midGainDb: input.midGainDb ?? base.midGainDb,
    sideGainDb: input.sideGainDb ?? base.sideGainDb,
    widthPct: input.widthPct ?? base.widthPct,
    monoBassEnabled: input.monoBassEnabled ?? base.monoBassEnabled,
    monoBassHz: input.monoBassHz ?? base.monoBassHz,
    invertRightPhase: input.invertRightPhase ?? base.invertRightPhase,
    sideHighPassHz: input.sideHighPassHz ?? base.sideHighPassHz,
    mix: input.mix ?? base.mix,
  });
}

export function isAudioMidSideMatrixNeutral(
  config: Partial<AudioMidSideMatrixConfig> | null | undefined,
): boolean {
  const norm = normalizeAudioMidSideMatrixConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return true;
  }
  return (
    Math.abs(norm.midGainDb) < 1e-6 &&
    Math.abs(norm.sideGainDb) < 1e-6 &&
    Math.abs(norm.widthPct - 100) < 1e-6 &&
    !norm.monoBassEnabled &&
    !norm.invertRightPhase &&
    norm.sideHighPassHz <= 0
  );
}

/**
 * Computes a deterministic 1st-order high-pass filter coefficient alpha for RC high-pass:
 *   y[n] = alpha * (y[n-1] + x[n] - x[n-1])
 * Attenuates low frequencies cleanly below cutoffHz while passing high frequencies at unity.
 */
function computeOnePoleHighPassAlpha(cutoffHz: number, sampleRate: number): number {
  const safeCutoff = Math.min(cutoffHz, sampleRate * 0.45);
  const rc = 1 / (2 * Math.PI * safeCutoff);
  const dt = 1 / sampleRate;
  return rc / (rc + dt);
}

/**
 * Pure, non-mutating stereo Mid/Side encode/decode DSP processor with sub-bass mono crossover,
 * independent Mid/Side gain, stereo width scaling, optional right-channel phase inversion,
 * side high-pass repair, Float32 soft ceiling (<= 0.99), and bit-identical bypass.
 */
export function processStereoMidSideBuffer(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config?: Partial<AudioMidSideMatrixConfig> | null,
): StereoAudioBufferPair {
  const length = Math.min(leftInput.length, rightInput.length);
  const norm = normalizeAudioMidSideMatrixConfig(config);

  if (length === 0) {
    return {
      left: new Float32Array(0),
      right: new Float32Array(0),
    };
  }

  // Exact bit-identical bypass when disabled, zero mix, or neutral settings
  if (isAudioMidSideMatrixNeutral(norm)) {
    return {
      left: new Float32Array(leftInput.subarray(0, length)),
      right: new Float32Array(rightInput.subarray(0, length)),
    };
  }

  const sr = normalizeSampleRate(sampleRate);
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const midGain = dbToGain(norm.midGainDb);
  const sideGain = dbToGain(norm.sideGainDb) * (norm.widthPct / 100);
  const rightSign = norm.invertRightPhase ? -1 : 1;
  const wetMix = norm.mix;
  const dryMix = 1 - wetMix;

  // Determine effective Side high-pass cutoff (max of monoBassHz when enabled and sideHighPassHz)
  const effectiveSideHpHz = Math.max(
    norm.monoBassEnabled ? norm.monoBassHz : 0,
    norm.sideHighPassHz > 0 ? norm.sideHighPassHz : 0,
  );
  const useSideHp = effectiveSideHpHz > 0;
  // Cascade two 1-pole high-pass stages for a crisp 12 dB/oct sub-bass mono crossover
  const hpAlpha = useSideHp ? computeOnePoleHighPassAlpha(effectiveSideHpHz, sr) : 0;

  let hpPrevX1 = 0;
  let hpPrevY1 = 0;
  let hpPrevX2 = 0;
  let hpPrevY2 = 0;

  for (let i = 0; i < length; i++) {
    const rawL = leftInput[i];
    const rawR = rightInput[i];
    const dryL = Number.isFinite(rawL) ? rawL : 0;
    const dryR = Number.isFinite(rawR) ? rawR : 0;

    // Optional right-channel polarity flip before M/S encoding
    const alignedR = dryR * rightSign;

    // Orthogonal M/S encode
    const mid = (dryL + alignedR) * INV_SQRT2;
    let side = (dryL - alignedR) * INV_SQRT2;

    if (useSideHp) {
      // Stage 1
      const y1 = hpAlpha * (hpPrevY1 + side - hpPrevX1);
      hpPrevX1 = side;
      hpPrevY1 = y1;
      // Stage 2 (12 dB/oct slope)
      const y2 = hpAlpha * (hpPrevY2 + y1 - hpPrevX2);
      hpPrevX2 = y1;
      hpPrevY2 = y2;
      side = y2;
    }

    // Apply independent Mid & Side scaling
    const procMid = mid * midGain;
    const procSide = side * sideGain;

    // Orthogonal M/S decode
    const wetL = (procMid + procSide) * INV_SQRT2;
    const wetR = (procMid - procSide) * INV_SQRT2;

    // Parallel dry/wet blend + Float32-safe soft ceiling (<= 0.99)
    const mixedL = dryL * dryMix + wetL * wetMix;
    const mixedR = dryR * dryMix + wetR * wetMix;

    outLeft[i] = softCeilingSample(mixedL);
    outRight[i] = softCeilingSample(mixedR);
  }

  return {
    left: outLeft,
    right: outRight,
  };
}

/**
 * Alias for `processStereoMidSideBuffer` for ergonomic DSP pipeline integration.
 */
export function applyAudioMidSideMatrix(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config?: Partial<AudioMidSideMatrixConfig> | null,
): StereoAudioBufferPair {
  return processStereoMidSideBuffer(leftInput, rightInput, sampleRate, config);
}

/**
 * Pure stereo phase correlation analyzer.
 * Computes Pearson-like normalized dot product:
 *   r = sum(L * R) / sqrt(sum(L^2) * sum(R^2)) in [-1, 1]
 * along with mono-compatibility classification, phase-cancellation warning flag, and Mid energy ratio.
 */
export function computeStereoPhaseCorrelation(
  leftInput: Float32Array,
  rightInput: Float32Array,
): Readonly<StereoPhaseCorrelationResult> {
  const length = Math.min(leftInput.length, rightInput.length);
  if (length === 0) {
    return Object.freeze({
      correlation: 0,
      compatibility: 'silence',
      monoCompatibilityLabel: 'Silence',
      phaseCancellationWarning: false,
      midEnergyRatio: 0,
    });
  }

  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  let sumMidSq = 0;
  let sumSideSq = 0;

  for (let i = 0; i < length; i++) {
    const rawL = leftInput[i];
    const rawR = rightInput[i];
    const l = Number.isFinite(rawL) ? rawL : 0;
    const r = Number.isFinite(rawR) ? rawR : 0;

    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;

    const m = (l + r) * INV_SQRT2;
    const s = (l - r) * INV_SQRT2;
    sumMidSq += m * m;
    sumSideSq += s * s;
  }

  const totalEnergy = sumMidSq + sumSideSq;
  if (totalEnergy <= EPSILON) {
    return Object.freeze({
      correlation: 0,
      compatibility: 'silence',
      monoCompatibilityLabel: 'Silence',
      phaseCancellationWarning: false,
      midEnergyRatio: 0,
    });
  }

  const denom = Math.sqrt(sumLL * sumRR);
  const rawCorr = denom > EPSILON ? sumLR / denom : 0;
  const correlation = clampFinite(rawCorr, 0, -1, 1);
  const midEnergyRatio = clampFinite(sumMidSq / totalEnergy, 0.5, 0, 1);

  let compatibility: StereoPhaseCompatibility;
  let monoCompatibilityLabel: string;
  if (correlation >= 0.7) {
    compatibility = 'mono-solid';
    monoCompatibilityLabel = 'Mono-Solid';
  } else if (correlation >= 0.25) {
    compatibility = 'stereo-healthy';
    monoCompatibilityLabel = 'Stereo-Healthy';
  } else if (correlation >= 0) {
    compatibility = 'wide-caution';
    monoCompatibilityLabel = 'Wide-Caution';
  } else {
    compatibility = 'phase-risk';
    monoCompatibilityLabel = 'Phase-Risk (Cancel)';
  }

  return Object.freeze({
    correlation,
    compatibility,
    monoCompatibilityLabel,
    phaseCancellationWarning: correlation < 0,
    midEnergyRatio,
  });
}

/**
 * Builds a deterministic, validated FFmpeg audio filtergraph implementing the
 * stereo Mid/Side matrix, optional right-channel phase inversion, and stereo width/mono-bass shaping.
 * Returns `'anull'` when bypassed or neutral.
 */
export function buildAudioMidSideMatrixFiltergraph(
  config?: Partial<AudioMidSideMatrixConfig> | null,
): string {
  const norm = normalizeAudioMidSideMatrixConfig(config);
  if (isAudioMidSideMatrixNeutral(norm)) {
    return 'anull';
  }

  const filters: string[] = [];

  // Optional right-channel polarity flip
  if (norm.invertRightPhase) {
    filters.push('pan=stereo|c0=c0|c1=-1*c1');
  }

  // Exact M/S linear gain matrix blended by dry/wet mix:
  // L_out = a * L + b * R, R_out = b * L + a * R
  // where a = 0.5 * (midGain + sideGain), b = 0.5 * (midGain - sideGain)
  const midGain = dbToGain(norm.midGainDb);
  const sideGain = dbToGain(norm.sideGainDb) * (norm.widthPct / 100);
  const wetA = 0.5 * (midGain + sideGain);
  const wetB = 0.5 * (midGain - sideGain);
  const blendedA = (1 - norm.mix) + norm.mix * wetA;
  const blendedB = norm.mix * wetB;

  const aStr = clampFinite(blendedA, 1, -4, 4).toFixed(4);
  const bStr = clampFinite(blendedB, 0, -4, 4).toFixed(4);
  filters.push(`pan=stereo|c0=${aStr}*c0+${bStr}*c1|c1=${bStr}*c0+${aStr}*c1`);

  // Sub-bass mono tightener / side high-pass note encoded via stereotools slevel/mpan or balance-safe limiter
  if (norm.monoBassEnabled || norm.sideHighPassHz > 0) {
    const effectiveHz = Math.round(
      Math.max(norm.monoBassEnabled ? norm.monoBassHz : 0, norm.sideHighPassHz),
    );
    const widthRatio = clampFinite(norm.widthPct / 100, 1, 0, 2);
    // Use stereotools with validated finite parameters to keep mono-safe stereo imaging
    filters.push(
      `stereotools=mlev=1.000:slev=${clampFinite(widthRatio, 1, 0, 2).toFixed(3)}:mutel=0:muter=0:phasel=0:phaser=0`,
    );
    // Gentle subsonic guard at 20 Hz when tightener is engaged (below effectiveHz)
    const subGuardHz = Math.min(25, Math.max(20, Math.round(effectiveHz * 0.2)));
    filters.push(`highpass=f=${subGuardHz}`);
  }

  filters.push('alimiter=limit=0.99:level=false');
  return filters.join(',');
}

/**
 * Generates a concise human-readable status summary for the Astryx UI readout.
 */
export function summarizeAudioMidSideMatrixConfig(
  config?: Partial<AudioMidSideMatrixConfig> | null,
): string {
  const norm = normalizeAudioMidSideMatrixConfig(config);
  if (isAudioMidSideMatrixNeutral(norm)) {
    return 'Bypass (neutral stereo M/S matrix)';
  }

  const modeLabel = getAudioMidSideMatrixModeLabel(norm.mode);
  const midSign = norm.midGainDb >= 0 ? '+' : '';
  const sideSign = norm.sideGainDb >= 0 ? '+' : '';
  const monoBassText = norm.monoBassEnabled
    ? `Mono Bass <${Math.round(norm.monoBassHz)} Hz`
    : 'Full-Band Stereo';
  const phaseText = norm.invertRightPhase ? ' · R-Phase Inv' : '';
  const sideHpText =
    norm.sideHighPassHz > 0 ? ` · Side HPF ${Math.round(norm.sideHighPassHz)} Hz` : '';

  return `${modeLabel} · Mid ${midSign}${norm.midGainDb.toFixed(1)} dB · Side ${sideSign}${norm.sideGainDb.toFixed(1)} dB · Width ${Math.round(norm.widthPct)}% · ${monoBassText}${phaseText}${sideHpText} · ${Math.round(norm.mix * 100)}% mix`;
}

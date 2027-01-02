/**
 * Pro-NLE Phase 145 — Pure Zero-Dep Audio Broadcast Stereo Spectral Phase Linearizer,
 * Azimuth Alignment & Tape Head Skew Corrector Engine.
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioAzimuthPhaseAlignMode =
  | 'tape-azimuth-align'
  | 'spectral-phase-linearizer'
  | 'stereo-mono-phase-lock'
  | 'dual-mic-time-align';

export type AudioAzimuthPhaseAlignPresetId =
  | 'reel-to-reel-azimuth'
  | 'cassette-head-skew-rescue'
  | 'broadcast-phase-linearizer'
  | 'dual-mic-boom-lav-align';

export interface AudioAzimuthPhaseAlignConfig {
  readonly enabled: boolean;
  readonly mode: AudioAzimuthPhaseAlignMode;
  /** Tape head azimuth phase skew correction in degrees at 10 kHz reference (-180..180). */
  readonly azimuthSkewDeg: number;
  /** Right-channel sub-millisecond time-skew alignment offset in microseconds (-500..500). */
  readonly channelDelayUs: number;
  /** Broadband all-pass spectral phase rotation in degrees (-180..180). */
  readonly phaseRotationDeg: number;
  /** High-frequency tape head-gap rolloff compensation boost in dB (0..12). */
  readonly headGapHfCompDb: number;
  /** Low-frequency & stereo mono-compatibility phase lock percentage (0..100). */
  readonly monoCompatibilityLock: number;
  /** Cascaded all-pass phase linearizer filter order (1..4). */
  readonly allPassOrder: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly dryWetMix: number;
  /** Audition L+R mono fold-down sum to verify comb-filtering cancellation when enabled. */
  readonly auditionMonoSum: boolean;
}

export interface AudioAzimuthPhaseAlignPreset {
  readonly id: AudioAzimuthPhaseAlignPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioAzimuthPhaseAlignConfig>;
}

export interface AudioAzimuthPhaseAlignStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly azimuthSkewSamples: number;
  readonly effectivePhaseSkewDeg: number;
  readonly hfHeadGapLossDb: number;
  readonly correlationBefore: number;
  readonly correlationAfter: number;
  readonly correlationDelta: number;
  readonly restoredPeakDbtp: number;
  readonly auditioningMonoSum: boolean;
}

export interface AudioAzimuthPhaseAlignTelemetry {
  readonly azimuthSkewSamples: number;
  readonly effectivePhaseSkewDeg: number;
  readonly hfHeadGapLossDb: number;
  readonly correlationBefore: number;
  readonly correlationAfter: number;
  readonly correlationDelta: number;
  readonly restoredPeakDbtp: number;
  readonly auditioningMonoSum: boolean;
}

export interface AudioAzimuthPhaseAlignWebAudioNodeSpec {
  readonly id: string;
  readonly type:
    | 'fractional-azimuth-delay'
    | 'allpass-phase-linearizer'
    | 'biquad-highshelf'
    | 'mono-lock-mix';
  readonly active: boolean;
  readonly params: Readonly<Record<string, number | string | boolean>>;
}

export const AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_AZIMUTH_PHASE_ALIGN_MODES: readonly AudioAzimuthPhaseAlignMode[] =
  Object.freeze([
    'tape-azimuth-align',
    'spectral-phase-linearizer',
    'stereo-mono-phase-lock',
    'dual-mic-time-align',
  ]);

export const AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS = Object.freeze({
  azimuthSkewDeg: Object.freeze({ min: -180, max: 180, default: 0 }),
  channelDelayUs: Object.freeze({ min: -500, max: 500, default: 0 }),
  phaseRotationDeg: Object.freeze({ min: -180, max: 180, default: 0 }),
  headGapHfCompDb: Object.freeze({ min: 0, max: 12, default: 0 }),
  monoCompatibilityLock: Object.freeze({ min: 0, max: 100, default: 0 }),
  allPassOrder: Object.freeze({ min: 1, max: 4, default: 2 }),
  dryWetMix: Object.freeze({ min: 0, max: 100, default: 0 }),
  sampleRate: Object.freeze({ min: 8000, max: 192000, default: 48000 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(linear);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const limit = AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  if (abs <= limit * 0.92) return sample;
  const knee = limit * 0.92;
  const excess = (abs - knee) / (limit - knee);
  const compressed = knee + (limit - knee) * Math.tanh(excess);
  return sample < 0 ? -Math.min(limit, compressed) : Math.min(limit, compressed);
}

export function sanitizeAudioAzimuthPhaseAlignMode(
  mode: unknown,
): AudioAzimuthPhaseAlignMode {
  switch (mode) {
    case 'tape-azimuth-align':
    case 'spectral-phase-linearizer':
    case 'stereo-mono-phase-lock':
    case 'dual-mic-time-align':
      return mode;
    default:
      return 'tape-azimuth-align';
  }
}

export function getAudioAzimuthPhaseAlignModeLabel(
  mode: AudioAzimuthPhaseAlignMode,
): string {
  switch (mode) {
    case 'tape-azimuth-align':
      return 'Tape Azimuth Align';
    case 'spectral-phase-linearizer':
      return 'Spectral Phase Linearizer';
    case 'stereo-mono-phase-lock':
      return 'Mono Phase Lock';
    case 'dual-mic-time-align':
      return 'Dual-Mic Time Align';
  }
}

export function sanitizeAudioAzimuthPhaseAlignConfig(
  input?: Partial<AudioAzimuthPhaseAlignConfig> | null,
): Readonly<AudioAzimuthPhaseAlignConfig> {
  const src = input && typeof input === 'object' ? input : {};
  const enabled = typeof src.enabled === 'boolean' ? src.enabled : false;
  const mode = sanitizeAudioAzimuthPhaseAlignMode(src.mode);
  const azimuthSkewDeg = roundTo(
    clampFinite(
      src.azimuthSkewDeg,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.azimuthSkewDeg.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.azimuthSkewDeg.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.azimuthSkewDeg.default,
    ),
    1,
  );
  const channelDelayUs = roundTo(
    clampFinite(
      src.channelDelayUs,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.channelDelayUs.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.channelDelayUs.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.channelDelayUs.default,
    ),
    1,
  );
  const phaseRotationDeg = roundTo(
    clampFinite(
      src.phaseRotationDeg,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.phaseRotationDeg.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.phaseRotationDeg.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.phaseRotationDeg.default,
    ),
    1,
  );
  const headGapHfCompDb = roundTo(
    clampFinite(
      src.headGapHfCompDb,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.headGapHfCompDb.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.headGapHfCompDb.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.headGapHfCompDb.default,
    ),
    1,
  );
  const monoCompatibilityLock = roundTo(
    clampFinite(
      src.monoCompatibilityLock,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.monoCompatibilityLock.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.monoCompatibilityLock.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.monoCompatibilityLock.default,
    ),
    1,
  );
  const allPassOrder = Math.round(
    clampFinite(
      src.allPassOrder,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.allPassOrder.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.allPassOrder.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.allPassOrder.default,
    ),
  );
  const dryWetMix = roundTo(
    clampFinite(
      src.dryWetMix,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.dryWetMix.min,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.dryWetMix.max,
      AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.dryWetMix.default,
    ),
    1,
  );
  const auditionMonoSum =
    typeof src.auditionMonoSum === 'boolean' ? src.auditionMonoSum : false;

  return Object.freeze({
    enabled,
    mode,
    azimuthSkewDeg,
    channelDelayUs,
    phaseRotationDeg,
    headGapHfCompDb,
    monoCompatibilityLock,
    allPassOrder,
    dryWetMix,
    auditionMonoSum,
  });
}

export function createBypassAudioAzimuthPhaseAlignConfig(): Readonly<AudioAzimuthPhaseAlignConfig> {
  return sanitizeAudioAzimuthPhaseAlignConfig({
    enabled: false,
    mode: 'tape-azimuth-align',
    azimuthSkewDeg: 0,
    channelDelayUs: 0,
    phaseRotationDeg: 0,
    headGapHfCompDb: 0,
    monoCompatibilityLock: 0,
    allPassOrder: 2,
    dryWetMix: 0,
    auditionMonoSum: false,
  });
}

export function isAudioAzimuthPhaseAlignBypassed(
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
): boolean {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  return !sanitized.enabled || sanitized.dryWetMix <= 0;
}

export const AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS: readonly AudioAzimuthPhaseAlignPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'reel-to-reel-azimuth' as const,
      label: 'Reel-to-Reel 15 IPS',
      description:
        'Realigns quarter-inch 15 IPS analog master tape azimuth skew with -45 µs fractional channel delay and +3.5 dB head-gap HF sheen recovery.',
      config: sanitizeAudioAzimuthPhaseAlignConfig({
        enabled: true,
        mode: 'tape-azimuth-align',
        azimuthSkewDeg: 28,
        channelDelayUs: -45,
        phaseRotationDeg: 10,
        headGapHfCompDb: 3.5,
        monoCompatibilityLock: 42,
        allPassOrder: 2,
        dryWetMix: 100,
        auditionMonoSum: false,
      }),
    }),
    Object.freeze({
      id: 'cassette-head-skew-rescue' as const,
      label: 'Cassette Skew Rescue',
      description:
        'Corrects severe compact-cassette head misalignment with 74° azimuth compensation, -135 µs sub-sample delay, and +6.5 dB treble loss restoration.',
      config: sanitizeAudioAzimuthPhaseAlignConfig({
        enabled: true,
        mode: 'tape-azimuth-align',
        azimuthSkewDeg: 74,
        channelDelayUs: -135,
        phaseRotationDeg: 25,
        headGapHfCompDb: 6.5,
        monoCompatibilityLock: 58,
        allPassOrder: 3,
        dryWetMix: 100,
        auditionMonoSum: false,
      }),
    }),
    Object.freeze({
      id: 'broadcast-phase-linearizer' as const,
      label: 'Broadcast Phase Linearizer',
      description:
        'Applies 4th-order cascaded all-pass spectral phase linearization and 76% mono-compatibility lock for tight EBU R128 broadcast fold-down.',
      config: sanitizeAudioAzimuthPhaseAlignConfig({
        enabled: true,
        mode: 'spectral-phase-linearizer',
        azimuthSkewDeg: 12,
        channelDelayUs: -15,
        phaseRotationDeg: -35,
        headGapHfCompDb: 1.5,
        monoCompatibilityLock: 76,
        allPassOrder: 4,
        dryWetMix: 92,
        auditionMonoSum: false,
      }),
    }),
    Object.freeze({
      id: 'dual-mic-boom-lav-align' as const,
      label: 'Boom + Lav Mic Align',
      description:
        'Eliminates hollow comb-filtering between shotgun boom and lapel lavalier microphones with +240 µs arrival-time alignment and 84% mono phase lock.',
      config: sanitizeAudioAzimuthPhaseAlignConfig({
        enabled: true,
        mode: 'dual-mic-time-align',
        azimuthSkewDeg: -18,
        channelDelayUs: 240,
        phaseRotationDeg: 15,
        headGapHfCompDb: 1.0,
        monoCompatibilityLock: 84,
        allPassOrder: 2,
        dryWetMix: 100,
        auditionMonoSum: false,
      }),
    }),
  ]);

export const AUDIO_AZIMUTH_PHASE_ALIGN_PRESET_MAP: ReadonlyMap<
  string,
  AudioAzimuthPhaseAlignPreset
> = new Map(AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioAzimuthPhaseAlignPresetById(
  presetId: string | null | undefined,
): AudioAzimuthPhaseAlignPreset | null {
  if (typeof presetId !== 'string' || presetId.length === 0) {
    return null;
  }
  return AUDIO_AZIMUTH_PHASE_ALIGN_PRESET_MAP.get(presetId) ?? null;
}

function computeStereoCorrelation(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 1;
  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  for (let i = 0; i < len; i++) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;
  }
  const denom = Math.sqrt(sumLL * sumRR);
  if (denom <= 1e-12) return 1;
  const corr = sumLR / denom;
  return Math.max(-1, Math.min(1, corr));
}

function readFractionalHermite(buffer: Float32Array, pos: number): number {
  const len = buffer.length;
  if (len === 0) return 0;
  if (pos <= 0) return Number.isFinite(buffer[0]) ? buffer[0] : 0;
  if (pos >= len - 1) return Number.isFinite(buffer[len - 1]) ? buffer[len - 1] : 0;

  const idx = Math.floor(pos);
  const frac = pos - idx;
  const i0 = Math.max(0, idx - 1);
  const i1 = idx;
  const i2 = Math.min(len - 1, idx + 1);
  const i3 = Math.min(len - 1, idx + 2);

  const y0 = Number.isFinite(buffer[i0]) ? buffer[i0] : 0;
  const y1 = Number.isFinite(buffer[i1]) ? buffer[i1] : 0;
  const y2 = Number.isFinite(buffer[i2]) ? buffer[i2] : 0;
  const y3 = Number.isFinite(buffer[i3]) ? buffer[i3] : 0;

  const c0 = y1;
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * frac + c2) * frac + c1) * frac + c0;
}

function computeTotalDelaySamples(
  config: Readonly<AudioAzimuthPhaseAlignConfig>,
  sampleRate: number,
): number {
  const modeDelayScale =
    config.mode === 'dual-mic-time-align'
      ? 1.0
      : config.mode === 'tape-azimuth-align'
        ? 1.0
        : config.mode === 'stereo-mono-phase-lock'
          ? 0.75
          : 0.65;
  // 10 kHz reference period = 100 µs -> 360 deg = 100 µs
  const azimuthUs = (config.azimuthSkewDeg / 360) * 100;
  const totalUs = (config.channelDelayUs + azimuthUs) * modeDelayScale;
  return (totalUs / 1_000_000) * sampleRate;
}

function applyAllPassCascade(
  input: Float32Array,
  coeff: number,
  order: number,
): Float32Array {
  const len = input.length;
  let current = new Float32Array(input);
  const clampedCoeff = Math.max(-0.85, Math.min(0.85, coeff));

  if (Math.abs(clampedCoeff) < 1e-4 || order <= 0) {
    return current;
  }

  for (let stage = 0; stage < order; stage++) {
    const next = new Float32Array(len);
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i < len; i++) {
      const x = current[i];
      const y = -clampedCoeff * x + prevX + clampedCoeff * prevY;
      next[i] = y;
      prevX = x;
      prevY = y;
    }
    current = next;
  }
  return current;
}

function applyHeadGapHighShelf(
  input: Float32Array,
  gainDb: number,
  sampleRate: number,
): Float32Array {
  const len = input.length;
  const out = new Float32Array(len);
  if (gainDb <= 0.01) {
    out.set(input);
    return out;
  }
  const linearBoost = Math.pow(10, gainDb / 20) - 1;
  const cutoffHz = 5200;
  const alpha = Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const x = input[i];
    lp = alpha * lp + (1 - alpha) * x;
    const hp = x - lp;
    out[i] = x + hp * linearBoost * 0.65;
  }
  return out;
}

export function processAudioAzimuthPhaseAlignStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
  sampleRateInput = AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.default,
): Readonly<AudioAzimuthPhaseAlignStereoResult> {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  const sampleRate = clampFinite(
    sampleRateInput,
    AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.min,
    AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.max,
    AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.default,
  );
  const len = Math.min(leftInput.length, rightInput.length);
  const corrBefore = computeStereoCorrelation(leftInput, rightInput);

  if (isAudioAzimuthPhaseAlignBypassed(sanitized) || len === 0) {
    const outL = new Float32Array(len);
    const outR = new Float32Array(len);
    let peak = 0;
    for (let i = 0; i < len; i++) {
      outL[i] = leftInput[i];
      outR[i] = rightInput[i];
      const absL = Math.abs(outL[i]);
      const absR = Math.abs(outR[i]);
      if (absL > peak) peak = absL;
      if (absR > peak) peak = absR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peak, 4),
      azimuthSkewSamples: 0,
      effectivePhaseSkewDeg: 0,
      hfHeadGapLossDb: 0,
      correlationBefore: roundTo(corrBefore, 3),
      correlationAfter: roundTo(corrBefore, 3),
      correlationDelta: 0,
      restoredPeakDbtp: roundTo(linearToDb(peak), 2),
      auditioningMonoSum: false,
    });
  }

  const totalDelaySamples = computeTotalDelaySamples(sanitized, sampleRate);
  const delayedL = new Float32Array(len);
  const delayedR = new Float32Array(len);

  // Positive totalDelaySamples delays right; negative delays left so both are causal
  const leftShift = totalDelaySamples < 0 ? -totalDelaySamples : 0;
  const rightShift = totalDelaySamples > 0 ? totalDelaySamples : 0;

  for (let i = 0; i < len; i++) {
    delayedL[i] = readFractionalHermite(leftInput, i - leftShift);
    delayedR[i] = readFractionalHermite(rightInput, i - rightShift);
  }

  // All-pass phase rotation coefficient derived from phaseRotationDeg and mode
  const rotRad = (sanitized.phaseRotationDeg * Math.PI) / 180;
  const baseCoeff = Math.sin(rotRad * 0.5) * 0.68;
  const rightCoeff =
    sanitized.mode === 'spectral-phase-linearizer'
      ? baseCoeff * 0.85
      : baseCoeff;
  const leftCoeff =
    sanitized.mode === 'spectral-phase-linearizer'
      ? -baseCoeff * 0.25
      : baseCoeff * 0.15;

  const phasedL = applyAllPassCascade(delayedL, leftCoeff, sanitized.allPassOrder);
  const phasedR = applyAllPassCascade(delayedR, rightCoeff, sanitized.allPassOrder);

  // High-frequency head-gap loss compensation
  const hfBoostL = applyHeadGapHighShelf(phasedL, sanitized.headGapHfCompDb, sampleRate);
  const hfBoostR = applyHeadGapHighShelf(phasedR, sanitized.headGapHfCompDb, sampleRate);

  // Low-end & stereo mono-compatibility phase lock
  const lockNorm = sanitized.monoCompatibilityLock / 100;
  const modeLockBoost = sanitized.mode === 'stereo-mono-phase-lock' ? 1.18 : 1.0;
  const effectiveLock = Math.min(0.95, lockNorm * 0.72 * modeLockBoost);
  const lpAlpha = Math.exp((-2 * Math.PI * 180) / sampleRate);

  const wetMix = sanitized.dryWetMix / 100;
  const dryMix = 1 - wetMix;

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  let lowMid = 0;
  let lowSide = 0;
  let peakAbs = 0;

  for (let i = 0; i < len; i++) {
    const mid = 0.5 * (hfBoostL[i] + hfBoostR[i]);
    const side = 0.5 * (hfBoostL[i] - hfBoostR[i]);

    lowMid = lpAlpha * lowMid + (1 - lpAlpha) * mid;
    lowSide = lpAlpha * lowSide + (1 - lpAlpha) * side;

    const highSide = side - lowSide;
    const lockedLowSide = lowSide * (1 - effectiveLock);
    const lockedHighSide = highSide * (1 - effectiveLock * 0.32);
    const newSide = lockedLowSide + lockedHighSide;

    let procL = mid + newSide;
    let procR = mid - newSide;

    if (sanitized.auditionMonoSum) {
      const mono = 0.5 * (procL + procR);
      procL = mono;
      procR = mono;
    }

    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    const finalL = softCeilingSample(dryL * dryMix + procL * wetMix);
    const finalR = softCeilingSample(dryR * dryMix + procR * wetMix);

    outL[i] = finalL;
    outR[i] = finalR;

    const absL = Math.abs(finalL);
    const absR = Math.abs(finalR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;
  }

  const corrAfter = computeStereoCorrelation(outL, outR);
  const corrDelta = roundTo(corrAfter - corrBefore, 3);

  // Estimate effective phase skew at 10 kHz and head-gap HF loss in dB
  const effectivePhaseSkewDeg = roundTo(
    sanitized.azimuthSkewDeg + sanitized.channelDelayUs * 3.6 * 0.1 + sanitized.phaseRotationDeg * 0.25,
    1,
  );
  // Theoretical azimuth comb loss approximation at 10 kHz: |cos(phi/2)| in dB + comp recovery
  const phiRad = (Math.abs(sanitized.azimuthSkewDeg) * Math.PI) / 180;
  const rawLossDb = -20 * Math.log10(Math.max(0.15, Math.abs(Math.cos(phiRad * 0.5))));
  const hfHeadGapLossDb = roundTo(
    Math.max(0, rawLossDb + sanitized.headGapHfCompDb * 0.45),
    2,
  );

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 4),
    azimuthSkewSamples: roundTo(totalDelaySamples, 2),
    effectivePhaseSkewDeg,
    hfHeadGapLossDb,
    correlationBefore: roundTo(corrBefore, 3),
    correlationAfter: roundTo(corrAfter, 3),
    correlationDelta: corrDelta,
    restoredPeakDbtp: roundTo(linearToDb(peakAbs), 2),
    auditioningMonoSum: sanitized.auditionMonoSum,
  });
}

function createSyntheticSkewedTapeProbe(length = 512): {
  readonly left: Float32Array;
  readonly right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  // Deterministic stereo tape probe with 1.8-sample right-channel azimuth lag
  for (let i = 0; i < length; i++) {
    const tL = i;
    const tR = i - 1.8;
    left[i] =
      0.42 * Math.sin((2 * Math.PI * tL * 6) / length) +
      0.24 * Math.sin((2 * Math.PI * tL * 29) / length) +
      0.14 * Math.sin((2 * Math.PI * tL * 71) / length);
    right[i] =
      0.41 * Math.sin((2 * Math.PI * tR * 6) / length) +
      0.23 * Math.sin((2 * Math.PI * tR * 29) / length) +
      0.13 * Math.sin((2 * Math.PI * tR * 71) / length);
  }
  return { left, right };
}

export function analyzeAudioAzimuthPhaseAlignTelemetry(
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
  sampleRate = AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.default,
): Readonly<AudioAzimuthPhaseAlignTelemetry> {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  const probe = createSyntheticSkewedTapeProbe(512);
  if (isAudioAzimuthPhaseAlignBypassed(sanitized)) {
    const baseCorr = roundTo(computeStereoCorrelation(probe.left, probe.right), 3);
    return Object.freeze({
      azimuthSkewSamples: 0,
      effectivePhaseSkewDeg: 0,
      hfHeadGapLossDb: 0,
      correlationBefore: baseCorr,
      correlationAfter: baseCorr,
      correlationDelta: 0,
      restoredPeakDbtp: -2.04,
      auditioningMonoSum: false,
    });
  }

  const res = processAudioAzimuthPhaseAlignStereo(
    probe.left,
    probe.right,
    sanitized,
    sampleRate,
  );

  return Object.freeze({
    azimuthSkewSamples: res.azimuthSkewSamples,
    effectivePhaseSkewDeg: res.effectivePhaseSkewDeg,
    hfHeadGapLossDb: res.hfHeadGapLossDb,
    correlationBefore: res.correlationBefore,
    correlationAfter: res.correlationAfter,
    correlationDelta: res.correlationDelta,
    restoredPeakDbtp: res.restoredPeakDbtp,
    auditioningMonoSum: res.auditioningMonoSum,
  });
}

export function buildAudioAzimuthPhaseAlignFiltergraph(
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
): string {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  if (isAudioAzimuthPhaseAlignBypassed(sanitized)) {
    return 'anull';
  }

  const azimuthUs = (sanitized.azimuthSkewDeg / 360) * 100;
  const totalDelayMs = roundTo((sanitized.channelDelayUs + azimuthUs) / 1000, 3);
  const stages: string[] = [];

  if (Math.abs(totalDelayMs) >= 0.005) {
    const absMs = Math.abs(totalDelayMs).toFixed(3);
    stages.push(
      totalDelayMs > 0 ? `adelay=0|${absMs}` : `adelay=${absMs}|0`,
    );
  }

  if (Math.abs(sanitized.phaseRotationDeg) >= 0.5) {
    const shiftNorm = roundTo(sanitized.phaseRotationDeg / 180, 3);
    stages.push(`aphaseshift=shift=${shiftNorm.toFixed(3)}:level=1.00`);
  }

  if (sanitized.headGapHfCompDb >= 0.1) {
    stages.push(`highshelf=f=5200:g=${sanitized.headGapHfCompDb.toFixed(1)}`);
  }

  if (sanitized.auditionMonoSum) {
    stages.push('pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1');
  }

  stages.push(
    `alimiter=limit=${AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK.toFixed(2)}:level=false`,
  );
  return stages.join(',');
}

export function buildAudioAzimuthPhaseAlignWebAudioGraph(
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
  sampleRate = AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS.sampleRate.default,
): readonly AudioAzimuthPhaseAlignWebAudioNodeSpec[] {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  const active = !isAudioAzimuthPhaseAlignBypassed(sanitized);
  const delaySamples = roundTo(computeTotalDelaySamples(sanitized, sampleRate), 2);

  return Object.freeze([
    Object.freeze({
      id: 'fractional-azimuth-delay',
      type: 'fractional-azimuth-delay',
      active,
      params: Object.freeze({
        mode: sanitized.mode,
        azimuthSkewDeg: sanitized.azimuthSkewDeg,
        channelDelayUs: sanitized.channelDelayUs,
        delaySamples,
      }),
    }),
    Object.freeze({
      id: 'allpass-phase-linearizer',
      type: 'allpass-phase-linearizer',
      active,
      params: Object.freeze({
        phaseRotationDeg: sanitized.phaseRotationDeg,
        allPassOrder: sanitized.allPassOrder,
      }),
    }),
    Object.freeze({
      id: 'head-gap-hf-shelf',
      type: 'biquad-highshelf',
      active,
      params: Object.freeze({
        frequencyHz: 5200,
        gainDb: sanitized.headGapHfCompDb,
      }),
    }),
    Object.freeze({
      id: 'mono-lock-and-mix',
      type: 'mono-lock-mix',
      active,
      params: Object.freeze({
        monoCompatibilityLock: sanitized.monoCompatibilityLock,
        dryWetMix: sanitized.dryWetMix,
        auditionMonoSum: sanitized.auditionMonoSum,
        ceiling: AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK,
      }),
    }),
  ]);
}

export function summarizeAudioAzimuthPhaseAlignConfig(
  config?: Partial<AudioAzimuthPhaseAlignConfig> | null,
): string {
  const sanitized = sanitizeAudioAzimuthPhaseAlignConfig(config);
  if (isAudioAzimuthPhaseAlignBypassed(sanitized)) {
    return 'Bypass (azimuth phase aligner off)';
  }
  const modeLabel = getAudioAzimuthPhaseAlignModeLabel(sanitized.mode);
  const skewSign = sanitized.azimuthSkewDeg >= 0 ? '+' : '';
  const delaySign = sanitized.channelDelayUs >= 0 ? '+' : '';
  const rotSign = sanitized.phaseRotationDeg >= 0 ? '+' : '';
  const monoSuffix = sanitized.auditionMonoSum ? ' · Mono Sum' : '';
  return `${modeLabel} · Skew ${skewSign}${sanitized.azimuthSkewDeg.toFixed(0)}° · Delay ${delaySign}${Math.round(sanitized.channelDelayUs)} µs · Phase ${rotSign}${Math.round(sanitized.phaseRotationDeg)}° · HF +${sanitized.headGapHfCompDb.toFixed(1)} dB · Lock ${Math.round(sanitized.monoCompatibilityLock)}% · Mix ${Math.round(sanitized.dryWetMix)}%${monoSuffix}`;
}

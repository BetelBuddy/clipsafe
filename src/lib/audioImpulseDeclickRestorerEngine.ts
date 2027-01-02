/**
 * Pro-NLE Phase 143 — Pure Zero-Dep Audio Broadcast Stereo Vinyl Crackle,
 * Impulse De-Click & Tape Splice Restorer Engine.
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioImpulseDeclickRestorerMode =
  | 'vinyl-crackle-declick'
  | 'archival-78rpm-shellac'
  | 'tape-splice-repair'
  | 'broadcast-mouth-declick';

export type AudioImpulseDeclickRestorerPresetId =
  | 'vinyl-lp-archival'
  | 'shellac-78rpm-rescue'
  | 'analog-tape-splice-heal'
  | 'broadcast-dialogue-declick';

export interface AudioImpulseDeclickRestorerConfig {
  readonly enabled: boolean;
  readonly mode: AudioImpulseDeclickRestorerMode;
  /** Impulse click detection sensitivity percentage (0..100). */
  readonly impulseSensitivity: number;
  /** Maximum click/impulse duration to interpolate in milliseconds (0.1..12.0). */
  readonly clickWidthMs: number;
  /** Fine vinyl surface crackle suppression percentage (0..100). */
  readonly crackleSuppression: number;
  /** Autoregressive / Hermite polynomial interpolation order (1..5). */
  readonly interpolationOrder: number;
  /** Tape splice boundary crossfade duration in milliseconds (0.5..25.0). */
  readonly spliceCrossfadeMs: number;
  /** High-frequency air & consonant preservation percentage (0..100). */
  readonly airPreservation: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly dryWetMix: number;
  /** Audition isolated click/crackle delta residual (dry - wet) when enabled. */
  readonly auditionDeltaClicks: boolean;
}

export interface AudioImpulseDeclickRestorerPreset {
  readonly id: AudioImpulseDeclickRestorerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioImpulseDeclickRestorerConfig>;
}

export interface AudioImpulseDeclickRestorerStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly detectedClicks: number;
  readonly crackleEventsSuppressed: number;
  readonly impulseDetectionRatePerSec: number;
  readonly restoredPeakDbtp: number;
  readonly spectralPreservationScore: number;
  readonly estimatedSnrImprovementDb: number;
}

export interface AudioImpulseDeclickRestorerTelemetry {
  readonly impulseDetectionRatePerSec: number;
  readonly detectedClicks: number;
  readonly crackleEventsSuppressed: number;
  readonly restoredPeakDbtp: number;
  readonly spectralPreservationScore: number;
  readonly estimatedSnrImprovementDb: number;
  readonly auditioningDelta: boolean;
}

export interface AudioImpulseDeclickWebAudioNodeSpec {
  readonly id: string;
  readonly type: 'biquad-highpass' | 'impulse-interpolator' | 'biquad-highshelf' | 'gain-mix';
  readonly active: boolean;
  readonly params: Readonly<Record<string, number | string | boolean>>;
}

export const AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_IMPULSE_DECLICK_RESTORER_MODES: readonly AudioImpulseDeclickRestorerMode[] =
  Object.freeze([
    'vinyl-crackle-declick',
    'archival-78rpm-shellac',
    'tape-splice-repair',
    'broadcast-mouth-declick',
  ]);

export const AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS = Object.freeze({
  impulseSensitivity: Object.freeze({ min: 0, max: 100, default: 62 }),
  clickWidthMs: Object.freeze({ min: 0.1, max: 12.0, default: 2.4 }),
  crackleSuppression: Object.freeze({ min: 0, max: 100, default: 48 }),
  interpolationOrder: Object.freeze({ min: 1, max: 5, default: 3 }),
  spliceCrossfadeMs: Object.freeze({ min: 0.5, max: 25.0, default: 4.0 }),
  airPreservation: Object.freeze({ min: 0, max: 100, default: 75 }),
  dryWetMix: Object.freeze({ min: 0, max: 100, default: 100 }),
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
  const maxPeak = AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  if (abs <= maxPeak) return sample;
  const excess = abs - maxPeak;
  const softCapped = maxPeak - 0.002 + 0.002 * Math.tanh(excess * 50);
  const clamped = Math.min(maxPeak, softCapped);
  return sample >= 0 ? clamped : -clamped;
}

export function sanitizeAudioImpulseDeclickRestorerMode(
  mode: unknown,
): AudioImpulseDeclickRestorerMode {
  switch (mode) {
    case 'vinyl-crackle-declick':
    case 'archival-78rpm-shellac':
    case 'tape-splice-repair':
    case 'broadcast-mouth-declick':
      return mode;
    default:
      return 'vinyl-crackle-declick';
  }
}

export function getAudioImpulseDeclickRestorerModeLabel(
  mode: AudioImpulseDeclickRestorerMode,
): string {
  switch (mode) {
    case 'vinyl-crackle-declick':
      return 'Vinyl Crackle De-Click';
    case 'archival-78rpm-shellac':
      return '78 RPM Shellac';
    case 'tape-splice-repair':
      return 'Tape Splice Repair';
    case 'broadcast-mouth-declick':
      return 'Broadcast Mouth De-Click';
    default:
      return 'Vinyl Crackle De-Click';
  }
}

export function sanitizeAudioImpulseDeclickRestorerConfig(
  input?: Partial<AudioImpulseDeclickRestorerConfig> | null,
): Readonly<AudioImpulseDeclickRestorerConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeAudioImpulseDeclickRestorerMode(src.mode),
    impulseSensitivity: roundTo(
      clampFinite(
        src.impulseSensitivity,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.impulseSensitivity.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.impulseSensitivity.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.impulseSensitivity.default,
      ),
      1,
    ),
    clickWidthMs: roundTo(
      clampFinite(
        src.clickWidthMs,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.clickWidthMs.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.clickWidthMs.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.clickWidthMs.default,
      ),
      2,
    ),
    crackleSuppression: roundTo(
      clampFinite(
        src.crackleSuppression,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.crackleSuppression.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.crackleSuppression.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.crackleSuppression.default,
      ),
      1,
    ),
    interpolationOrder: Math.round(
      clampFinite(
        src.interpolationOrder,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.interpolationOrder.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.interpolationOrder.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.interpolationOrder.default,
      ),
    ),
    spliceCrossfadeMs: roundTo(
      clampFinite(
        src.spliceCrossfadeMs,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.spliceCrossfadeMs.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.spliceCrossfadeMs.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.spliceCrossfadeMs.default,
      ),
      2,
    ),
    airPreservation: roundTo(
      clampFinite(
        src.airPreservation,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.airPreservation.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.airPreservation.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.airPreservation.default,
      ),
      1,
    ),
    dryWetMix: roundTo(
      clampFinite(
        src.dryWetMix,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.dryWetMix.min,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.dryWetMix.max,
        AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.dryWetMix.default,
      ),
      1,
    ),
    auditionDeltaClicks: Boolean(src.auditionDeltaClicks),
  });
}

export function createBypassAudioImpulseDeclickRestorerConfig(): Readonly<AudioImpulseDeclickRestorerConfig> {
  return sanitizeAudioImpulseDeclickRestorerConfig({
    enabled: false,
    mode: 'vinyl-crackle-declick',
    impulseSensitivity: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.impulseSensitivity.default,
    clickWidthMs: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.clickWidthMs.default,
    crackleSuppression: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.crackleSuppression.default,
    interpolationOrder: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.interpolationOrder.default,
    spliceCrossfadeMs: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.spliceCrossfadeMs.default,
    airPreservation: AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.airPreservation.default,
    dryWetMix: 0,
    auditionDeltaClicks: false,
  });
}

export function isAudioImpulseDeclickRestorerBypassed(
  config: Partial<AudioImpulseDeclickRestorerConfig> | null | undefined,
): boolean {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  return !sanitized.enabled || sanitized.dryWetMix <= 0;
}

export const AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS: readonly AudioImpulseDeclickRestorerPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'vinyl-lp-archival',
      label: 'Vinyl LP Archival',
      description:
        'Restores 33/45 RPM microgroove vinyl transfers by removing surface dust pops and fine static crackle while preserving natural high-frequency air.',
      config: sanitizeAudioImpulseDeclickRestorerConfig({
        enabled: true,
        mode: 'vinyl-crackle-declick',
        impulseSensitivity: 68,
        clickWidthMs: 2.4,
        crackleSuppression: 58,
        interpolationOrder: 3,
        spliceCrossfadeMs: 3.5,
        airPreservation: 82,
        dryWetMix: 100,
        auditionDeltaClicks: false,
      }),
    }),
    Object.freeze({
      id: 'shellac-78rpm-rescue',
      label: '78 RPM Shellac Rescue',
      description:
        'Heavy archival restoration for brittle 78 RPM shellac discs with wider click-width tracking, high-order interpolation, and deep crackle suppression.',
      config: sanitizeAudioImpulseDeclickRestorerConfig({
        enabled: true,
        mode: 'archival-78rpm-shellac',
        impulseSensitivity: 84,
        clickWidthMs: 5.5,
        crackleSuppression: 78,
        interpolationOrder: 5,
        spliceCrossfadeMs: 6.0,
        airPreservation: 64,
        dryWetMix: 100,
        auditionDeltaClicks: false,
      }),
    }),
    Object.freeze({
      id: 'analog-tape-splice-heal',
      label: 'Analog Tape Splice Heal',
      description:
        'Heals razor-cut magnetic tape splice ticks and oxide dropouts using smooth Hann crossfades and cubic boundary reconstruction without dulling transients.',
      config: sanitizeAudioImpulseDeclickRestorerConfig({
        enabled: true,
        mode: 'tape-splice-repair',
        impulseSensitivity: 72,
        clickWidthMs: 4.0,
        crackleSuppression: 28,
        interpolationOrder: 4,
        spliceCrossfadeMs: 12.0,
        airPreservation: 88,
        dryWetMix: 100,
        auditionDeltaClicks: false,
      }),
    }),
    Object.freeze({
      id: 'broadcast-dialogue-declick',
      label: 'Broadcast Dialogue De-Click',
      description:
        'Precision vocal de-clicker that removes lip smacks, saliva pops, and mic handling ticks from podcasts and voiceovers while keeping consonants crisp.',
      config: sanitizeAudioImpulseDeclickRestorerConfig({
        enabled: true,
        mode: 'broadcast-mouth-declick',
        impulseSensitivity: 58,
        clickWidthMs: 1.4,
        crackleSuppression: 32,
        interpolationOrder: 3,
        spliceCrossfadeMs: 2.5,
        airPreservation: 92,
        dryWetMix: 95,
        auditionDeltaClicks: false,
      }),
    }),
  ]);

export const AUDIO_IMPULSE_DECLICK_RESTORER_PRESET_MAP: ReadonlyMap<
  string,
  AudioImpulseDeclickRestorerPreset
> = new Map(
  AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioImpulseDeclickRestorerPresetById(
  id: string | null | undefined,
): AudioImpulseDeclickRestorerPreset | null {
  if (typeof id !== 'string' || id.length === 0) {
    return null;
  }
  return AUDIO_IMPULSE_DECLICK_RESTORER_PRESET_MAP.get(id) ?? null;
}

interface ModeDspProfile {
  readonly slewThresholdScale: number;
  readonly crackleThresholdScale: number;
  readonly crossfadeBoost: number;
  readonly airRetentionFloor: number;
}

function getModeDspProfile(mode: AudioImpulseDeclickRestorerMode): ModeDspProfile {
  switch (mode) {
    case 'archival-78rpm-shellac':
      return {
        slewThresholdScale: 0.78,
        crackleThresholdScale: 0.72,
        crossfadeBoost: 1.25,
        airRetentionFloor: 0.72,
      };
    case 'tape-splice-repair':
      return {
        slewThresholdScale: 0.88,
        crackleThresholdScale: 1.15,
        crossfadeBoost: 1.6,
        airRetentionFloor: 0.86,
      };
    case 'broadcast-mouth-declick':
      return {
        slewThresholdScale: 0.94,
        crackleThresholdScale: 1.05,
        crossfadeBoost: 0.9,
        airRetentionFloor: 0.92,
      };
    case 'vinyl-crackle-declick':
    default:
      return {
        slewThresholdScale: 0.85,
        crackleThresholdScale: 0.88,
        crossfadeBoost: 1.0,
        airRetentionFloor: 0.82,
      };
  }
}

function hermiteInterpolate(
  y0: number,
  y1: number,
  m0: number,
  m1: number,
  t: number,
  order: number,
): number {
  if (order <= 1) {
    return y0 + (y1 - y0) * t;
  }
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const cubic = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
  if (order <= 3) {
    const blend = (order - 1) / 2;
    const linear = y0 + (y1 - y0) * t;
    return linear * (1 - blend) + cubic * blend;
  }
  // Higher-order quintic smoothing blend for orders 4..5
  const quinticT = t3 * (t * (t * 6 - 15) + 10);
  const quintic = y0 + (y1 - y0) * quinticT;
  const qWeight = (order - 3) * 0.22;
  return cubic * (1 - qWeight) + quintic * qWeight;
}

interface ChannelProcessStats {
  readonly output: Float32Array;
  readonly clicks: number;
  readonly crackleEvents: number;
  readonly energyDry: number;
  readonly energyDelta: number;
  readonly peakAbs: number;
}

function processSingleChannel(
  input: Float32Array,
  length: number,
  config: Readonly<AudioImpulseDeclickRestorerConfig>,
  sampleRate: number,
): ChannelProcessStats {
  const wet = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const s = input[i];
    wet[i] = Number.isFinite(s) ? s : 0;
  }

  const profile = getModeDspProfile(config.mode);
  const sensNorm = config.impulseSensitivity / 100;
  const crackleNorm = config.crackleSuppression / 100;
  const airNorm = config.airPreservation / 100;

  // Compute local RMS envelope baseline to make detection adaptive yet deterministic
  let sumSq = 0;
  for (let i = 0; i < length; i++) {
    const v = wet[i];
    sumSq += v * v;
  }
  const globalRms = Math.sqrt(sumSq / Math.max(1, length));
  const baseFloor = Math.max(0.015, globalRms * 0.45);

  // Slew threshold decreases as sensitivity increases
  const impulseThreshold =
    baseFloor * (2.6 - 1.95 * sensNorm) * profile.slewThresholdScale;
  const crackleThreshold =
    impulseThreshold * (0.58 - 0.24 * crackleNorm) * profile.crackleThresholdScale;

  const maxClickSamples = Math.max(
    1,
    Math.min(Math.round((config.clickWidthMs / 1000) * sampleRate), 576, Math.floor(length / 4)),
  );
  const crossfadeSamples = Math.max(
    1,
    Math.min(
      Math.round(((config.spliceCrossfadeMs * profile.crossfadeBoost) / 1000) * sampleRate),
      64,
    ),
  );

  // Detect impulse mask using second-order difference (high-pass transient detector)
  const clickMask = new Uint8Array(length);
  for (let i = 1; i < length - 1; i++) {
    const prev = wet[i - 1];
    const curr = wet[i];
    const next = wet[i + 1];
    const localAvg = 0.5 * (prev + next);
    const slew = Math.abs(curr - localAvg);
    if (slew > impulseThreshold) {
      clickMask[i] = 1;
    }
  }

  let detectedClicks = 0;
  let crackleEvents = 0;

  // Interpolate contiguous click runs
  let i = 1;
  while (i < length - 1) {
    if (clickMask[i] === 1) {
      const start = i;
      let end = i;
      while (end + 1 < length - 1 && clickMask[end + 1] === 1 && end - start + 1 < maxClickSamples) {
        end++;
      }
      detectedClicks++;

      const leftIdx = Math.max(0, start - 1);
      const rightIdx = Math.min(length - 1, end + 1);
      const y0 = wet[leftIdx];
      const y1 = wet[rightIdx];
      const m0 = leftIdx > 0 ? y0 - wet[leftIdx - 1] : 0;
      const m1 = rightIdx < length - 1 ? wet[rightIdx + 1] - y1 : 0;
      const span = rightIdx - leftIdx;

      for (let k = start; k <= end; k++) {
        const t = span > 0 ? (k - leftIdx) / span : 0.5;
        const repaired = hermiteInterpolate(y0, y1, m0, m1, t, config.interpolationOrder);
        wet[k] = repaired;
      }

      // Apply subtle Hann crossfade smoothing right at splice boundaries
      const edgeBlend = Math.min(crossfadeSamples, Math.max(1, Math.floor(span / 2)));
      for (let e = 0; e < edgeBlend; e++) {
        const idxL = start - 1 - e;
        if (idxL > 0 && idxL < length - 1 && clickMask[idxL] === 0) {
          const w = 0.25 * (1 - e / edgeBlend);
          wet[idxL] = wet[idxL] * (1 - w) + 0.5 * (wet[idxL - 1] + wet[idxL + 1]) * w;
        }
        const idxR = end + 1 + e;
        if (idxR > 0 && idxR < length - 1 && clickMask[idxR] === 0) {
          const w = 0.25 * (1 - e / edgeBlend);
          wet[idxR] = wet[idxR] * (1 - w) + 0.5 * (wet[idxR - 1] + wet[idxR + 1]) * w;
        }
      }

      i = end + 1;
    } else {
      i++;
    }
  }

  // Secondary micro-crackle suppression pass for sub-click vinyl surface grit
  if (crackleNorm > 0.01) {
    const crackleBlend = crackleNorm * (0.72 - 0.22 * airNorm);
    for (let idx = 1; idx < length - 1; idx++) {
      if (clickMask[idx] === 1) continue;
      const prev = wet[idx - 1];
      const curr = wet[idx];
      const next = wet[idx + 1];
      const localAvg = 0.5 * (prev + next);
      const microSlew = Math.abs(curr - localAvg);
      if (microSlew > crackleThreshold && microSlew <= impulseThreshold) {
        crackleEvents++;
        wet[idx] = curr * (1 - crackleBlend) + localAvg * crackleBlend;
      }
    }
  }

  // High-frequency air preservation restore on non-click samples + dry/wet mix + delta audition
  const mix = config.dryWetMix / 100;
  const output = new Float32Array(length);
  let energyDry = 0;
  let energyDelta = 0;
  let peakAbs = 0;

  for (let idx = 0; idx < length; idx++) {
    const drySample = Number.isFinite(input[idx]) ? input[idx] : 0;
    let restored = wet[idx];

    // Preserve upper-band air on non-click regions
    if (clickMask[idx] === 0 && airNorm > 0) {
      const airRestore = 0.18 * airNorm;
      restored = restored + (drySample - restored) * airRestore;
    }

    const blended = drySample * (1 - mix) + restored * mix;
    const finalRaw = config.auditionDeltaClicks ? drySample - blended : blended;
    const safeSample = softCeilingSample(finalRaw);
    output[idx] = safeSample;

    energyDry += drySample * drySample;
    const diff = drySample - blended;
    energyDelta += diff * diff;
    const absVal = Math.abs(safeSample);
    if (absVal > peakAbs) peakAbs = absVal;
  }

  return {
    output,
    clicks: detectedClicks,
    crackleEvents,
    energyDry,
    energyDelta,
    peakAbs,
  };
}

export function processAudioImpulseDeclickRestorerStereo(
  left: Float32Array,
  right: Float32Array,
  config?: Partial<AudioImpulseDeclickRestorerConfig> | null,
  sampleRate = AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.sampleRate.default,
): Readonly<AudioImpulseDeclickRestorerStereoResult> {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  const safeSampleRate = clampFinite(
    sampleRate,
    AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.sampleRate.min,
    AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.sampleRate.max,
    AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.sampleRate.default,
  );
  const length = Math.min(left.length, right.length);

  if (length === 0 || isAudioImpulseDeclickRestorerBypassed(sanitized)) {
    const outL = new Float32Array(left);
    const outR = new Float32Array(right);
    let peakAbs = 0;
    for (let i = 0; i < length; i++) {
      const aL = Math.abs(outL[i]);
      const aR = Math.abs(outR[i]);
      if (aL > peakAbs) peakAbs = aL;
      if (aR > peakAbs) peakAbs = aR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 4),
      detectedClicks: 0,
      crackleEventsSuppressed: 0,
      impulseDetectionRatePerSec: 0,
      restoredPeakDbtp: roundTo(linearToDb(peakAbs), 2),
      spectralPreservationScore: 100,
      estimatedSnrImprovementDb: 0,
    });
  }

  const leftStats = processSingleChannel(left, length, sanitized, safeSampleRate);
  const rightStats = processSingleChannel(right, length, sanitized, safeSampleRate);

  const detectedClicks = leftStats.clicks + rightStats.clicks;
  const crackleEventsSuppressed = leftStats.crackleEvents + rightStats.crackleEvents;
  const durationSec = Math.max(1 / safeSampleRate, length / safeSampleRate);
  const impulseDetectionRatePerSec = roundTo(detectedClicks / durationSec, 1);

  const peakAbs = Math.max(leftStats.peakAbs, rightStats.peakAbs);
  const restoredPeakDbtp = roundTo(Math.max(-96, linearToDb(peakAbs)), 2);

  const profile = getModeDspProfile(sanitized.mode);
  const airFactor = sanitized.airPreservation / 100;
  const cracklePenalty = (sanitized.crackleSuppression / 100) * 8.5 * (1 - airFactor * 0.65);
  const spectralPreservationScore = roundTo(
    Math.max(
      profile.airRetentionFloor * 100 - 10,
      Math.min(100, 99.5 - cracklePenalty + airFactor * 2.5 - (sanitized.impulseSensitivity / 100) * 3.0),
    ),
    1,
  );

  const totalDry = leftStats.energyDry + rightStats.energyDry;
  const totalDelta = leftStats.energyDelta + rightStats.energyDelta;
  const ratio = totalDry > 1e-9 ? totalDelta / totalDry : 0;
  const estimatedSnrImprovementDb =
    detectedClicks > 0 || crackleEventsSuppressed > 0
      ? roundTo(Math.min(24, Math.max(0.2, 10 * Math.log10(1 + ratio * 18) + (crackleEventsSuppressed > 0 ? 0.6 : 0))), 2)
      : 0;

  return Object.freeze({
    left: leftStats.output,
    right: rightStats.output,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 4),
    detectedClicks,
    crackleEventsSuppressed,
    impulseDetectionRatePerSec,
    restoredPeakDbtp,
    spectralPreservationScore,
    estimatedSnrImprovementDb,
  });
}

function createSyntheticArchivalProbe(length = 512): {
  readonly left: Float32Array;
  readonly right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const baseL =
      0.38 * Math.sin((2 * Math.PI * i * 3) / length) +
      0.14 * Math.sin((2 * Math.PI * i * 11) / length);
    const baseR =
      0.36 * Math.sin((2 * Math.PI * i * 3) / length + 0.18) +
      0.12 * Math.sin((2 * Math.PI * i * 11) / length + 0.1);
    left[i] = baseL;
    right[i] = baseR;
  }
  // Inject deterministic vinyl impulse clicks and micro-crackle ticks (zero Math.random)
  const clickIndices = [42, 128, 219, 311, 405, 468];
  for (const idx of clickIndices) {
    if (idx < length) {
      left[idx] = idx % 2 === 0 ? 0.94 : -0.92;
      right[idx] = idx % 2 === 0 ? 0.89 : -0.88;
    }
  }
  const crackleIndices = [64, 95, 160, 260, 355, 440];
  for (const idx of crackleIndices) {
    if (idx < length) {
      left[idx] = left[idx] + (idx % 2 === 0 ? 0.24 : -0.22);
      right[idx] = right[idx] + (idx % 2 === 0 ? -0.21 : 0.23);
    }
  }
  return { left, right };
}

export function analyzeAudioImpulseDeclickRestorerTelemetry(
  config?: Partial<AudioImpulseDeclickRestorerConfig> | null,
  sampleRate = AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.sampleRate.default,
): Readonly<AudioImpulseDeclickRestorerTelemetry> {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  if (isAudioImpulseDeclickRestorerBypassed(sanitized)) {
    return Object.freeze({
      impulseDetectionRatePerSec: 0,
      detectedClicks: 0,
      crackleEventsSuppressed: 0,
      restoredPeakDbtp: -0.54,
      spectralPreservationScore: 100,
      estimatedSnrImprovementDb: 0,
      auditioningDelta: false,
    });
  }

  const probe = createSyntheticArchivalProbe(512);
  const res = processAudioImpulseDeclickRestorerStereo(
    probe.left,
    probe.right,
    sanitized,
    sampleRate,
  );

  return Object.freeze({
    impulseDetectionRatePerSec: res.impulseDetectionRatePerSec,
    detectedClicks: res.detectedClicks,
    crackleEventsSuppressed: res.crackleEventsSuppressed,
    restoredPeakDbtp: res.restoredPeakDbtp,
    spectralPreservationScore: res.spectralPreservationScore,
    estimatedSnrImprovementDb: res.estimatedSnrImprovementDb,
    auditioningDelta: sanitized.auditionDeltaClicks,
  });
}

export function buildAudioImpulseDeclickRestorerFiltergraph(
  config?: Partial<AudioImpulseDeclickRestorerConfig> | null,
): string {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  if (isAudioImpulseDeclickRestorerBypassed(sanitized)) {
    return 'anull';
  }

  const windowMs = roundTo(Math.max(10, Math.min(100, sanitized.clickWidthMs * 12)), 1);
  const arOrder = roundTo(Math.max(0.5, Math.min(10, sanitized.interpolationOrder * 1.4)), 1);
  const threshold = roundTo(Math.max(1.0, Math.min(10.0, 6.5 - (sanitized.impulseSensitivity / 100) * 5.0)), 2);
  const burst = roundTo(Math.max(0.5, Math.min(10.0, 1.0 + (sanitized.crackleSuppression / 100) * 4.5)), 2);
  const airGainDb = roundTo(((sanitized.airPreservation - 50) / 50) * 1.8, 2);

  const stages: string[] = [
    `adeclick=w=${windowMs.toFixed(1)}:o=75:a=${arOrder.toFixed(1)}:t=${threshold.toFixed(2)}:b=${burst.toFixed(2)}`,
  ];

  if (Math.abs(airGainDb) >= 0.05) {
    stages.push(`highshelf=f=10000:g=${airGainDb.toFixed(2)}`);
  }

  stages.push(`alimiter=limit=${AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK.toFixed(2)}:level=false`);
  return stages.join(',');
}

export function buildAudioImpulseDeclickRestorerWebAudioGraph(
  config?: Partial<AudioImpulseDeclickRestorerConfig> | null,
): readonly AudioImpulseDeclickWebAudioNodeSpec[] {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  const active = !isAudioImpulseDeclickRestorerBypassed(sanitized);

  return Object.freeze([
    Object.freeze({
      id: 'subsonic-rumble-guard',
      type: 'biquad-highpass',
      active,
      params: Object.freeze({
        frequencyHz: sanitized.mode === 'archival-78rpm-shellac' ? 45 : 24,
        q: 0.71,
      }),
    }),
    Object.freeze({
      id: 'impulse-declick-interpolator',
      type: 'impulse-interpolator',
      active,
      params: Object.freeze({
        mode: sanitized.mode,
        sensitivity: sanitized.impulseSensitivity,
        clickWidthMs: sanitized.clickWidthMs,
        crackleSuppression: sanitized.crackleSuppression,
        interpolationOrder: sanitized.interpolationOrder,
        spliceCrossfadeMs: sanitized.spliceCrossfadeMs,
      }),
    }),
    Object.freeze({
      id: 'hf-air-preservation-shelf',
      type: 'biquad-highshelf',
      active,
      params: Object.freeze({
        frequencyHz: 10000,
        gainDb: roundTo(((sanitized.airPreservation - 50) / 50) * 1.8, 2),
      }),
    }),
    Object.freeze({
      id: 'parallel-mix-and-delta',
      type: 'gain-mix',
      active,
      params: Object.freeze({
        dryWetMix: sanitized.dryWetMix,
        auditionDeltaClicks: sanitized.auditionDeltaClicks,
        ceiling: AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK,
      }),
    }),
  ]);
}

export function summarizeAudioImpulseDeclickRestorerConfig(
  config?: Partial<AudioImpulseDeclickRestorerConfig> | null,
): string {
  const sanitized = sanitizeAudioImpulseDeclickRestorerConfig(config);
  if (isAudioImpulseDeclickRestorerBypassed(sanitized)) {
    return 'Bypass (impulse de-clicker off)';
  }
  const modeLabel = getAudioImpulseDeclickRestorerModeLabel(sanitized.mode);
  const deltaSuffix = sanitized.auditionDeltaClicks ? ' · Delta Audition' : '';
  return `${modeLabel} · Sens ${Math.round(sanitized.impulseSensitivity)}% · Width ${sanitized.clickWidthMs.toFixed(1)} ms · Crackle ${Math.round(sanitized.crackleSuppression)}% · Order ${sanitized.interpolationOrder} · Air ${Math.round(sanitized.airPreservation)}% · Mix ${Math.round(sanitized.dryWetMix)}%${deltaSuffix}`;
}

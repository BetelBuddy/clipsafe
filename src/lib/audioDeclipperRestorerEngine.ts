/**
 * Pro-NLE Phase 141 — Pure Zero-Dep Audio Broadcast Stereo De-Clipper,
 * Peak Interpolator & Distorted Transient Restorer Engine.
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioDeclipperRestorerMode =
  | 'cubic-spline-repair'
  | 'broadcast-dialogue-declip'
  | 'music-transient-rebuild'
  | 'soft-peak-unclip';

export type AudioDeclipperRestorerPresetId =
  | 'lavalier-field-rescue'
  | 'podcast-mic-declip'
  | 'concert-transient-rebuild'
  | 'gentle-broadcast-unclip';

export interface AudioDeclipperRestorerConfig {
  readonly enabled: boolean;
  readonly mode: AudioDeclipperRestorerMode;
  /** Clipped-run detection threshold in dBFS (-6..0). */
  readonly thresholdDb: number;
  /** Cubic Hermite peak interpolation strength percentage (0..100). */
  readonly interpolationStrength: number;
  /** High-frequency harmonic de-harshing filter percentage (0..100). */
  readonly deHarshFilter: number;
  /** Post-restoration makeup headroom attenuation in dB (-12..0). */
  readonly headroomAttenuationDb: number;
  /** Stereo-linked clipped-run detection & restoration coupling percentage (0..100). */
  readonly stereoLink: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly dryWetMix: number;
}

export interface AudioDeclipperRestorerPreset {
  readonly id: AudioDeclipperRestorerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDeclipperRestorerConfig>;
}

export interface AudioDeclipperRestorerStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly detectedClippedSamples: number;
  readonly detectedClippedRuns: number;
  readonly peakHeadroomRecoveredDb: number;
}

export interface AudioDeclipperRestorerTelemetry {
  readonly detectedClippedSamples: number;
  readonly detectedClippedRuns: number;
  readonly peakHeadroomRecoveredDb: number;
  readonly deHarshAttenuationDb: number;
  readonly outputPeakDb: number;
}

export const AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_DECLIPPER_RESTORER_MODES: readonly AudioDeclipperRestorerMode[] =
  Object.freeze([
    'cubic-spline-repair',
    'broadcast-dialogue-declip',
    'music-transient-rebuild',
    'soft-peak-unclip',
  ]);

export const AUDIO_DECLIPPER_RESTORER_LIMITS = Object.freeze({
  thresholdDb: Object.freeze({ min: -6, max: 0, default: -0.5 }),
  interpolationStrength: Object.freeze({ min: 0, max: 100, default: 75 }),
  deHarshFilter: Object.freeze({ min: 0, max: 100, default: 40 }),
  headroomAttenuationDb: Object.freeze({ min: -12, max: 0, default: -3.0 }),
  stereoLink: Object.freeze({ min: 0, max: 100, default: 80 }),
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

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(linear);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const maxPeak = AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  if (abs <= maxPeak) return sample;
  const excess = abs - maxPeak;
  const softCapped = maxPeak - 0.002 + 0.002 * Math.tanh(excess * 50);
  const clamped = Math.min(maxPeak, softCapped);
  return sample >= 0 ? clamped : -clamped;
}

export function sanitizeAudioDeclipperRestorerMode(
  mode: unknown,
): AudioDeclipperRestorerMode {
  switch (mode) {
    case 'cubic-spline-repair':
    case 'broadcast-dialogue-declip':
    case 'music-transient-rebuild':
    case 'soft-peak-unclip':
      return mode;
    default:
      return 'cubic-spline-repair';
  }
}

export function getAudioDeclipperRestorerModeLabel(
  mode: AudioDeclipperRestorerMode,
): string {
  switch (mode) {
    case 'cubic-spline-repair':
      return 'Cubic Spline Repair';
    case 'broadcast-dialogue-declip':
      return 'Broadcast Dialogue';
    case 'music-transient-rebuild':
      return 'Music Transient Rebuild';
    case 'soft-peak-unclip':
      return 'Soft Peak Unclip';
    default:
      return 'Cubic Spline Repair';
  }
}

export function sanitizeAudioDeclipperRestorerConfig(
  input?: Partial<AudioDeclipperRestorerConfig> | null,
): Readonly<AudioDeclipperRestorerConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeAudioDeclipperRestorerMode(src.mode),
    thresholdDb: roundTo(
      clampFinite(
        src.thresholdDb,
        AUDIO_DECLIPPER_RESTORER_LIMITS.thresholdDb.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.thresholdDb.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.thresholdDb.default,
      ),
      2,
    ),
    interpolationStrength: roundTo(
      clampFinite(
        src.interpolationStrength,
        AUDIO_DECLIPPER_RESTORER_LIMITS.interpolationStrength.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.interpolationStrength.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.interpolationStrength.default,
      ),
      1,
    ),
    deHarshFilter: roundTo(
      clampFinite(
        src.deHarshFilter,
        AUDIO_DECLIPPER_RESTORER_LIMITS.deHarshFilter.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.deHarshFilter.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.deHarshFilter.default,
      ),
      1,
    ),
    headroomAttenuationDb: roundTo(
      clampFinite(
        src.headroomAttenuationDb,
        AUDIO_DECLIPPER_RESTORER_LIMITS.headroomAttenuationDb.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.headroomAttenuationDb.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.headroomAttenuationDb.default,
      ),
      2,
    ),
    stereoLink: roundTo(
      clampFinite(
        src.stereoLink,
        AUDIO_DECLIPPER_RESTORER_LIMITS.stereoLink.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.stereoLink.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.stereoLink.default,
      ),
      1,
    ),
    dryWetMix: roundTo(
      clampFinite(
        src.dryWetMix,
        AUDIO_DECLIPPER_RESTORER_LIMITS.dryWetMix.min,
        AUDIO_DECLIPPER_RESTORER_LIMITS.dryWetMix.max,
        AUDIO_DECLIPPER_RESTORER_LIMITS.dryWetMix.default,
      ),
      1,
    ),
  });
}

export function createBypassAudioDeclipperRestorerConfig(): Readonly<AudioDeclipperRestorerConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'cubic-spline-repair',
    thresholdDb: AUDIO_DECLIPPER_RESTORER_LIMITS.thresholdDb.default,
    interpolationStrength: AUDIO_DECLIPPER_RESTORER_LIMITS.interpolationStrength.default,
    deHarshFilter: AUDIO_DECLIPPER_RESTORER_LIMITS.deHarshFilter.default,
    headroomAttenuationDb: AUDIO_DECLIPPER_RESTORER_LIMITS.headroomAttenuationDb.default,
    stereoLink: AUDIO_DECLIPPER_RESTORER_LIMITS.stereoLink.default,
    dryWetMix: 0,
  });
}

export function isAudioDeclipperRestorerBypassed(
  config: Readonly<AudioDeclipperRestorerConfig>,
): boolean {
  return !config.enabled || config.dryWetMix <= 0;
}

export const AUDIO_DECLIPPER_RESTORER_PRESETS: readonly AudioDeclipperRestorerPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'lavalier-field-rescue' as const,
      label: 'Lavalier Field Rescue',
      description:
        'Aggressively reconstructs flat-topped wireless lavalier and field-recorder overs with cubic Hermite arcs, -4.0 dB headroom makeup, and harmonic de-harshing.',
      config: sanitizeAudioDeclipperRestorerConfig({
        enabled: true,
        mode: 'cubic-spline-repair',
        thresholdDb: -1.0,
        interpolationStrength: 88,
        deHarshFilter: 55,
        headroomAttenuationDb: -4.0,
        stereoLink: 85,
        dryWetMix: 100,
      }),
    }),
    Object.freeze({
      id: 'podcast-mic-declip' as const,
      label: 'Podcast Mic De-Clip',
      description:
        'Smoothly unclips shouted laughs and close-mic vocal plosives with speech-focused transient recovery, 60% de-harshing, and -3.0 dB headroom trim.',
      config: sanitizeAudioDeclipperRestorerConfig({
        enabled: true,
        mode: 'broadcast-dialogue-declip',
        thresholdDb: -0.8,
        interpolationStrength: 78,
        deHarshFilter: 60,
        headroomAttenuationDb: -3.0,
        stereoLink: 90,
        dryWetMix: 100,
      }),
    }),
    Object.freeze({
      id: 'concert-transient-rebuild' as const,
      label: 'Concert Transient Rebuild',
      description:
        'Rebuilds crushed snare hits, brass stabs, and live-concert recorder peaks using high-curvature Hermite overshoot and -5.0 dB headroom protection.',
      config: sanitizeAudioDeclipperRestorerConfig({
        enabled: true,
        mode: 'music-transient-rebuild',
        thresholdDb: -1.5,
        interpolationStrength: 92,
        deHarshFilter: 35,
        headroomAttenuationDb: -5.0,
        stereoLink: 75,
        dryWetMix: 95,
      }),
    }),
    Object.freeze({
      id: 'gentle-broadcast-unclip' as const,
      label: 'Gentle Broadcast Unclip',
      description:
        'Transparent soft-peak unclipping for lightly over-driven broadcast stems and mastered mixes with minimal coloration and -2.0 dB headroom margin.',
      config: sanitizeAudioDeclipperRestorerConfig({
        enabled: true,
        mode: 'soft-peak-unclip',
        thresholdDb: -0.3,
        interpolationStrength: 62,
        deHarshFilter: 25,
        headroomAttenuationDb: -2.0,
        stereoLink: 95,
        dryWetMix: 90,
      }),
    }),
  ]);

export const AUDIO_DECLIPPER_RESTORER_PRESET_MAP: ReadonlyMap<
  AudioDeclipperRestorerPresetId,
  AudioDeclipperRestorerPreset
> = new Map(AUDIO_DECLIPPER_RESTORER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioDeclipperRestorerPresetById(
  presetId: unknown,
): AudioDeclipperRestorerPreset | null {
  if (typeof presetId !== 'string') return null;
  return (
    AUDIO_DECLIPPER_RESTORER_PRESET_MAP.get(
      presetId as AudioDeclipperRestorerPresetId,
    ) ?? null
  );
}

interface ModeProfile {
  readonly archBoost: number;
  readonly slopeGain: number;
  readonly deHarshCutoffHz: number;
  readonly maxOvershootFactor: number;
}

function getModeProfile(mode: AudioDeclipperRestorerMode): ModeProfile {
  switch (mode) {
    case 'cubic-spline-repair':
      return {
        archBoost: 0.34,
        slopeGain: 1.0,
        deHarshCutoffHz: 7200,
        maxOvershootFactor: 1.65,
      };
    case 'broadcast-dialogue-declip':
      return {
        archBoost: 0.28,
        slopeGain: 0.9,
        deHarshCutoffHz: 5600,
        maxOvershootFactor: 1.5,
      };
    case 'music-transient-rebuild':
      return {
        archBoost: 0.48,
        slopeGain: 1.25,
        deHarshCutoffHz: 9400,
        maxOvershootFactor: 1.85,
      };
    case 'soft-peak-unclip':
      return {
        archBoost: 0.18,
        slopeGain: 0.72,
        deHarshCutoffHz: 8200,
        maxOvershootFactor: 1.32,
      };
    default:
      return {
        archBoost: 0.34,
        slopeGain: 1.0,
        deHarshCutoffHz: 7200,
        maxOvershootFactor: 1.65,
      };
  }
}

interface ChannelClipAnalysis {
  readonly mask: Uint8Array;
  readonly clippedSamples: number;
  readonly clippedRuns: number;
}

function detectClippedRuns(
  channel: Float32Array,
  other: Float32Array,
  thresholdLinear: number,
  stereoLinkFraction: number,
): ChannelClipAnalysis {
  const n = channel.length;
  const mask = new Uint8Array(n);
  const effectiveThreshold = Math.max(0.05, thresholdLinear * 0.995);

  for (let i = 0; i < n; i++) {
    const absSelf = Math.abs(channel[i] ?? 0);
    const absOther = Math.abs(other[i] ?? 0);
    const linkedAbs =
      absSelf + (Math.max(absSelf, absOther) - absSelf) * stereoLinkFraction;
    if (linkedAbs >= effectiveThreshold) {
      mask[i] = 1;
    }
  }

  // Bridge isolated 1-sample dips inside a clipped flat-top run for smooth Hermite arcs
  for (let i = 1; i < n - 1; i++) {
    if (mask[i] === 0 && mask[i - 1] === 1 && mask[i + 1] === 1) {
      const absSelf = Math.abs(channel[i] ?? 0);
      if (absSelf >= effectiveThreshold * 0.92) {
        mask[i] = 1;
      }
    }
  }

  let clippedSamples = 0;
  let clippedRuns = 0;
  let inRun = false;
  for (let i = 0; i < n; i++) {
    if (mask[i] === 1) {
      clippedSamples += 1;
      if (!inRun) {
        clippedRuns += 1;
        inRun = true;
      }
    } else {
      inRun = false;
    }
  }

  return { mask, clippedSamples, clippedRuns };
}

function cubicHermiteValue(
  y0: number,
  y1: number,
  m0: number,
  m1: number,
  t: number,
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
}

function restoreChannelDeclip(
  input: Float32Array,
  mask: Uint8Array,
  config: Readonly<AudioDeclipperRestorerConfig>,
  profile: ModeProfile,
  sampleRate: number,
): { readonly restored: Float32Array; readonly maxReconstructedPeak: number } {
  const n = input.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = input[i] ?? 0;
    out[i] = Number.isFinite(s) ? s : 0;
  }

  const strength = config.interpolationStrength / 100;
  const thresholdLinear = dbToLinear(config.thresholdDb);
  let maxReconstructedPeak = 0;

  let i = 0;
  while (i < n) {
    if (mask[i] === 0) {
      i += 1;
      continue;
    }

    const start = i;
    while (i < n && mask[i] === 1) {
      i += 1;
    }
    const end = i - 1;
    const runLen = end - start + 1;

    // Boundary anchors just outside the clipped run
    const leftIdx = Math.max(0, start - 1);
    const leftPrevIdx = Math.max(0, start - 2);
    const rightIdx = Math.min(n - 1, end + 1);
    const rightNextIdx = Math.min(n - 1, end + 2);

    const y0 = out[leftIdx] ?? 0;
    const y1 = out[rightIdx] ?? 0;

    // Determine polarity of the clipped plateau
    let sumPolarity = 0;
    for (let k = start; k <= end; k++) {
      sumPolarity += out[k] ?? 0;
    }
    const polarity = sumPolarity >= 0 ? 1 : -1;

    // Estimate incoming and outgoing slopes scaled across the span
    const rawSlope0 = leftIdx > leftPrevIdx ? y0 - (out[leftPrevIdx] ?? 0) : polarity * 0.04;
    const rawSlope1 = rightNextIdx > rightIdx ? (out[rightNextIdx] ?? 0) - y1 : -polarity * 0.04;
    const span = runLen + 1;

    // Ensure slopes point outward in the direction of the clipped peak so Hermite arches cleanly
    const directedSlope0 =
      polarity > 0 ? Math.max(0.015, rawSlope0) : Math.min(-0.015, rawSlope0);
    const directedSlope1 =
      polarity > 0 ? Math.min(-0.015, rawSlope1) : Math.max(0.015, rawSlope1);

    const m0 = directedSlope0 * span * profile.slopeGain;
    const m1 = directedSlope1 * span * profile.slopeGain;
    const maxCap = Math.max(thresholdLinear, Math.abs(y0), Math.abs(y1)) * profile.maxOvershootFactor;

    for (let k = start; k <= end; k++) {
      const orig = out[k] ?? 0;
      const t = (k - start + 1) / (runLen + 1);
      const hermite = cubicHermiteValue(y0, y1, m0, m1, t);
      // Smooth parabolic arch reinforcement proportional to run length and mode
      const archEnvelope = 4 * t * (1 - t);
      const runScale = Math.min(1, Math.sqrt(runLen) / 3.5);
      const archLift = polarity * thresholdLinear * profile.archBoost * runScale * archEnvelope;
      const candidate = hermite + archLift;
      const boundedCandidate = Math.max(-maxCap, Math.min(maxCap, candidate));
      const blended = orig + (boundedCandidate - orig) * strength;
      out[k] = blended;
      const absVal = Math.abs(blended);
      if (absVal > maxReconstructedPeak) {
        maxReconstructedPeak = absVal;
      }
    }
  }

  // High-frequency harmonic de-harshing filter (smooth one-pole low-pass weighted over clipped zones)
  const deHarshAmount = config.deHarshFilter / 100;
  if (deHarshAmount > 0 && n > 1) {
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * profile.deHarshCutoffHz);
    const alpha = dt / (rc + dt);
    let lpState = out[0] ?? 0;

    for (let idx = 0; idx < n; idx++) {
      const cur = out[idx] ?? 0;
      lpState = lpState + alpha * (cur - lpState);
      // Apply stronger de-harshing inside/adjacent to clipped runs, gentle elsewhere
      const nearClip =
        mask[idx] === 1 ||
        (idx > 0 && mask[idx - 1] === 1) ||
        (idx + 1 < n && mask[idx + 1] === 1);
      const localWeight = nearClip ? deHarshAmount : deHarshAmount * 0.25;
      out[idx] = cur + (lpState - cur) * localWeight;
    }
  }

  return { restored: out, maxReconstructedPeak };
}

export function processAudioDeclipperRestorerStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  configInput?: Partial<AudioDeclipperRestorerConfig> | null,
  sampleRateInput = AUDIO_DECLIPPER_RESTORER_LIMITS.sampleRate.default,
): Readonly<AudioDeclipperRestorerStereoResult> {
  const config = sanitizeAudioDeclipperRestorerConfig(configInput);
  const sampleRate = clampFinite(
    sampleRateInput,
    AUDIO_DECLIPPER_RESTORER_LIMITS.sampleRate.min,
    AUDIO_DECLIPPER_RESTORER_LIMITS.sampleRate.max,
    AUDIO_DECLIPPER_RESTORER_LIMITS.sampleRate.default,
  );
  const n = Math.min(leftInput.length, rightInput.length);

  if (n === 0 || isAudioDeclipperRestorerBypassed(config)) {
    const leftCopy = new Float32Array(n);
    const rightCopy = new Float32Array(n);
    let peakAbs = 0;
    for (let i = 0; i < n; i++) {
      const l = leftInput[i] ?? 0;
      const r = rightInput[i] ?? 0;
      leftCopy[i] = l;
      rightCopy[i] = r;
      const aL = Math.abs(l);
      const aR = Math.abs(r);
      if (Number.isFinite(aL) && aL > peakAbs) peakAbs = aL;
      if (Number.isFinite(aR) && aR > peakAbs) peakAbs = aR;
    }
    return Object.freeze({
      left: leftCopy,
      right: rightCopy,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 6),
      detectedClippedSamples: 0,
      detectedClippedRuns: 0,
      peakHeadroomRecoveredDb: 0,
    });
  }

  const thresholdLinear = dbToLinear(config.thresholdDb);
  const stereoLinkFraction = config.stereoLink / 100;
  const profile = getModeProfile(config.mode);

  const leftSlice = leftInput.length === n ? leftInput : leftInput.subarray(0, n);
  const rightSlice = rightInput.length === n ? rightInput : rightInput.subarray(0, n);

  const leftAnalysis = detectClippedRuns(
    leftSlice,
    rightSlice,
    thresholdLinear,
    stereoLinkFraction,
  );
  const rightAnalysis = detectClippedRuns(
    rightSlice,
    leftSlice,
    thresholdLinear,
    stereoLinkFraction,
  );

  const leftRestored = restoreChannelDeclip(
    leftSlice,
    leftAnalysis.mask,
    config,
    profile,
    sampleRate,
  );
  const rightRestored = restoreChannelDeclip(
    rightSlice,
    rightAnalysis.mask,
    config,
    profile,
    sampleRate,
  );

  const headroomGain = dbToLinear(config.headroomAttenuationDb);
  const wetMix = config.dryWetMix / 100;
  const dryMix = 1 - wetMix;

  const leftOut = new Float32Array(n);
  const rightOut = new Float32Array(n);
  let inputPeak = 0;
  let outputPeak = 0;

  for (let i = 0; i < n; i++) {
    const dryL = Number.isFinite(leftSlice[i]) ? (leftSlice[i] as number) : 0;
    const dryR = Number.isFinite(rightSlice[i]) ? (rightSlice[i] as number) : 0;
    const absDry = Math.max(Math.abs(dryL), Math.abs(dryR));
    if (absDry > inputPeak) inputPeak = absDry;

    const wetL = (leftRestored.restored[i] ?? 0) * headroomGain;
    const wetR = (rightRestored.restored[i] ?? 0) * headroomGain;

    const outL = softCeilingSample(dryL * dryMix + wetL * wetMix);
    const outR = softCeilingSample(dryR * dryMix + wetR * wetMix);

    leftOut[i] = outL;
    rightOut[i] = outR;

    const absOut = Math.max(Math.abs(outL), Math.abs(outR));
    if (absOut > outputPeak) outputPeak = absOut;
  }

  const totalClippedSamples =
    leftAnalysis.clippedSamples + rightAnalysis.clippedSamples;
  const totalClippedRuns = leftAnalysis.clippedRuns + rightAnalysis.clippedRuns;
  const reconstructedPeak = Math.max(
    leftRestored.maxReconstructedPeak,
    rightRestored.maxReconstructedPeak,
  );
  const recoveredDb =
    totalClippedSamples > 0 && reconstructedPeak > thresholdLinear
      ? Math.max(0, linearToDb(reconstructedPeak) - linearToDb(thresholdLinear))
      : 0;

  return Object.freeze({
    left: leftOut,
    right: rightOut,
    bypassed: false,
    peakAbs: roundTo(outputPeak, 6),
    detectedClippedSamples: totalClippedSamples,
    detectedClippedRuns: totalClippedRuns,
    peakHeadroomRecoveredDb: roundTo(recoveredDb, 2),
  });
}

function buildDeterministicClippedProbe(
  length = 256,
): { readonly left: Float32Array; readonly right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const phaseL = (2 * Math.PI * i * 3) / length;
    const phaseR = (2 * Math.PI * i * 3) / length + 0.15;
    // Simulate a +2.5 dB overdriven signal hard-clipped at ±0.98
    const rawL = Math.sin(phaseL) * 1.28;
    const rawR = Math.sin(phaseR) * 1.22;
    left[i] = Math.max(-0.98, Math.min(0.98, rawL));
    right[i] = Math.max(-0.98, Math.min(0.98, rawR));
  }
  return { left, right };
}

export function analyzeAudioDeclipperRestorerTelemetry(
  configInput?: Partial<AudioDeclipperRestorerConfig> | null,
  leftInput?: Float32Array,
  rightInput?: Float32Array,
  sampleRate = AUDIO_DECLIPPER_RESTORER_LIMITS.sampleRate.default,
): Readonly<AudioDeclipperRestorerTelemetry> {
  const config = sanitizeAudioDeclipperRestorerConfig(configInput);
  const probe =
    leftInput && rightInput ? { left: leftInput, right: rightInput } : buildDeterministicClippedProbe();

  if (isAudioDeclipperRestorerBypassed(config)) {
    let peak = 0;
    const n = Math.min(probe.left.length, probe.right.length);
    for (let i = 0; i < n; i++) {
      const a = Math.max(Math.abs(probe.left[i] ?? 0), Math.abs(probe.right[i] ?? 0));
      if (Number.isFinite(a) && a > peak) peak = a;
    }
    return Object.freeze({
      detectedClippedSamples: 0,
      detectedClippedRuns: 0,
      peakHeadroomRecoveredDb: 0,
      deHarshAttenuationDb: 0,
      outputPeakDb: roundTo(linearToDb(peak), 1),
    });
  }

  const result = processAudioDeclipperRestorerStereo(
    probe.left,
    probe.right,
    config,
    sampleRate,
  );
  const deHarshAttenuationDb = roundTo((config.deHarshFilter / 100) * 6.0, 1);

  return Object.freeze({
    detectedClippedSamples: result.detectedClippedSamples,
    detectedClippedRuns: result.detectedClippedRuns,
    peakHeadroomRecoveredDb: roundTo(result.peakHeadroomRecoveredDb, 1),
    deHarshAttenuationDb,
    outputPeakDb: roundTo(linearToDb(result.peakAbs), 1),
  });
}

export function buildAudioDeclipperRestorerFiltergraph(
  configInput?: Partial<AudioDeclipperRestorerConfig> | null,
): string {
  const config = sanitizeAudioDeclipperRestorerConfig(configInput);
  if (isAudioDeclipperRestorerBypassed(config)) {
    return 'anull';
  }

  const thresholdNorm = roundTo(
    clampFinite(dbToLinear(config.thresholdDb) * 10, 1, 10, 9.4),
    2,
  );
  const windowMs =
    config.mode === 'music-transient-rebuild'
      ? 45
      : config.mode === 'broadcast-dialogue-declip'
        ? 55
        : config.mode === 'soft-peak-unclip'
          ? 75
          : 55;
  const method = config.mode === 'soft-peak-unclip' ? 's' : 'a';

  const stages: string[] = [
    `adeclip=w=${windowMs}:o=75:a=8:t=${thresholdNorm}:n=1000:m=${method}`,
  ];

  if (config.deHarshFilter > 0) {
    const profile = getModeProfile(config.mode);
    const shelfGainDb = roundTo(-((config.deHarshFilter / 100) * 6.0), 2);
    stages.push(`highshelf=f=${profile.deHarshCutoffHz}:g=${shelfGainDb}:w=0.7`);
  }

  if (config.headroomAttenuationDb < 0) {
    stages.push(`volume=${config.headroomAttenuationDb.toFixed(2)}dB`);
  }

  stages.push('alimiter=limit=0.99:level=false');
  return stages.join(',');
}

export function summarizeAudioDeclipperRestorerConfig(
  configInput?: Partial<AudioDeclipperRestorerConfig> | null,
): string {
  const config = sanitizeAudioDeclipperRestorerConfig(configInput);
  if (isAudioDeclipperRestorerBypassed(config)) {
    return 'Bypass (audio de-clipper off)';
  }
  const modeLabel = getAudioDeclipperRestorerModeLabel(config.mode);
  return `${modeLabel} · Thr ${config.thresholdDb.toFixed(1)} dB · Interp ${Math.round(config.interpolationStrength)}% · De-Harsh ${Math.round(config.deHarshFilter)}% · Headroom ${config.headroomAttenuationDb.toFixed(1)} dB · Mix ${Math.round(config.dryWetMix)}%`;
}

/**
 * Pure, zero-dependency Audio Room-Ambience Reverb, Pitch-Shift & Stereo-Width Spatial DSP Engine.
 *
 * Designed for Pro-NLE browser audio post-production:
 * - Mid-Side stereo width control ([0, 2]) + equal-power stereo balance pan ([-1, 1])
 * - Deterministic 4-comb stereo Schroeder/Freeverb-style damped room-ambience reverb with pre-delay
 * - Linear-interpolated semitone pitch-shift resampler ([-12, +12] st) preserving buffer length
 * - Full stereo processing chain with smooth soft-clipping to [-1, 1] and exact identity bypass
 * - 4 deeply frozen studio presets backed by a ReadonlyMap with prototype-pollution-free lookup
 *
 * CodeQL-clean: zero dynamic bracket indexing on plain objects, zero regexes,
 * strict Number.isFinite validation/clamping, and deeply frozen outputs.
 */

export type SpatialAudioPresetId =
  | 'intimate-studio-booth'
  | 'cinematic-hall'
  | 'mono-dialogue-focus'
  | 'bypass-dry';

export interface SpatialAudioConfig {
  /** Mid-Side stereo width in [0, 2]: 0 = pure mono sum, 1 = natural stereo, 2 = wide spread. */
  readonly stereoWidth: number;
  /** Equal-power stereo balance pan in [-1, 1]: -1 = hard left, 0 = center, +1 = hard right. */
  readonly pan: number;
  /** Room-ambience reverb wet/dry mix in [0, 1]. */
  readonly reverbWet: number;
  /** Reverb RT60 decay time in seconds, clamped to [0.1, 4.0]. */
  readonly reverbDecaySec: number;
  /** Reverb pre-delay in milliseconds, clamped to [0, 120]. */
  readonly reverbPreDelayMs: number;
  /** High-frequency damping rolloff in [0, 1]. */
  readonly reverbDamping: number;
  /** Pitch shift in semitones, clamped to [-12, +12] (0 = bypass). */
  readonly pitchSemitones: number;
}

export interface SpatialAudioPreset {
  readonly id: SpatialAudioPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: SpatialAudioConfig;
}

export interface StereoBufferPair {
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export const SPATIAL_MIN_WIDTH = 0;
export const SPATIAL_MAX_WIDTH = 2;
export const SPATIAL_MIN_PAN = -1;
export const SPATIAL_MAX_PAN = 1;
export const SPATIAL_MIN_REVERB_WET = 0;
export const SPATIAL_MAX_REVERB_WET = 1;
export const SPATIAL_MIN_REVERB_DECAY_SEC = 0.1;
export const SPATIAL_MAX_REVERB_DECAY_SEC = 4.0;
export const SPATIAL_MIN_PREDELAY_MS = 0;
export const SPATIAL_MAX_PREDELAY_MS = 120;
export const SPATIAL_MIN_DAMPING = 0;
export const SPATIAL_MAX_DAMPING = 1;
export const SPATIAL_MIN_PITCH_SEMITONES = -12;
export const SPATIAL_MAX_PITCH_SEMITONES = 12;

export const DEFAULT_SPATIAL_AUDIO_PRESET_ID: SpatialAudioPresetId = 'bypass-dry';

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const SOFT_CLIP_KNEE = 0.95;
const SOFT_CLIP_HEADROOM = 1 - SOFT_CLIP_KNEE;

// Stereo-decorrelated comb filter delay times in milliseconds
const LEFT_COMB_DELAYS_MS: readonly number[] = Object.freeze([29.7, 37.1, 41.1, 43.7]);
const RIGHT_COMB_DELAYS_MS: readonly number[] = Object.freeze([30.9, 38.3, 42.3, 44.9]);

function clampFinite(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  if (sample > 1) return 1;
  if (sample < -1) return -1;
  return sample;
}

function softClipSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_CLIP_KNEE) return sample;
  const sign = sample < 0 ? -1 : 1;
  const excess = (abs - SOFT_CLIP_KNEE) / SOFT_CLIP_HEADROOM;
  return sign * (SOFT_CLIP_KNEE + SOFT_CLIP_HEADROOM * Math.tanh(excess));
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function freezeConfig(config: SpatialAudioConfig): SpatialAudioConfig {
  return Object.freeze({
    stereoWidth: roundTo(clampFinite(config.stereoWidth, SPATIAL_MIN_WIDTH, SPATIAL_MAX_WIDTH, 1), 3),
    pan: roundTo(clampFinite(config.pan, SPATIAL_MIN_PAN, SPATIAL_MAX_PAN, 0), 3),
    reverbWet: roundTo(clampFinite(config.reverbWet, SPATIAL_MIN_REVERB_WET, SPATIAL_MAX_REVERB_WET, 0), 3),
    reverbDecaySec: roundTo(
      clampFinite(config.reverbDecaySec, SPATIAL_MIN_REVERB_DECAY_SEC, SPATIAL_MAX_REVERB_DECAY_SEC, 0.35),
      2,
    ),
    reverbPreDelayMs: roundTo(
      clampFinite(config.reverbPreDelayMs, SPATIAL_MIN_PREDELAY_MS, SPATIAL_MAX_PREDELAY_MS, 0),
      1,
    ),
    reverbDamping: roundTo(
      clampFinite(config.reverbDamping, SPATIAL_MIN_DAMPING, SPATIAL_MAX_DAMPING, 0.45),
      3,
    ),
    pitchSemitones: roundTo(
      clampFinite(config.pitchSemitones, SPATIAL_MIN_PITCH_SEMITONES, SPATIAL_MAX_PITCH_SEMITONES, 0),
      2,
    ),
  });
}

function freezePreset(preset: SpatialAudioPreset): SpatialAudioPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

const INTIMATE_STUDIO_BOOTH_PRESET: SpatialAudioPreset = freezePreset({
  id: 'intimate-studio-booth',
  label: 'Studio Booth',
  shortLabel: 'Studio Booth',
  description: 'Natural stereo width (1.0) with subtle 12% short room glue (0.35s decay) and 0 st pitch.',
  config: {
    stereoWidth: 1.0,
    pan: 0,
    reverbWet: 0.12,
    reverbDecaySec: 0.35,
    reverbPreDelayMs: 6,
    reverbDamping: 0.45,
    pitchSemitones: 0,
  },
});

const CINEMATIC_HALL_PRESET: SpatialAudioPreset = freezePreset({
  id: 'cinematic-hall',
  label: 'Cinematic Hall',
  shortLabel: 'Cinematic Hall',
  description: 'Wide mid-side stereo spread (1.35) with lush 35% hall ambience (1.8s decay, 25 ms pre-delay).',
  config: {
    stereoWidth: 1.35,
    pan: 0,
    reverbWet: 0.35,
    reverbDecaySec: 1.8,
    reverbPreDelayMs: 25,
    reverbDamping: 0.35,
    pitchSemitones: 0,
  },
});

const MONO_DIALOGUE_FOCUS_PRESET: SpatialAudioPreset = freezePreset({
  id: 'mono-dialogue-focus',
  label: 'Mono Dialogue Focus',
  shortLabel: 'Mono Dialogue',
  description: 'Centered mono compatibility (width 0.0) with dry 0% reverb and 0 st pitch for crisp dialogue.',
  config: {
    stereoWidth: 0.0,
    pan: 0,
    reverbWet: 0.0,
    reverbDecaySec: 0.35,
    reverbPreDelayMs: 0,
    reverbDamping: 0.5,
    pitchSemitones: 0,
  },
});

const BYPASS_DRY_PRESET: SpatialAudioPreset = freezePreset({
  id: 'bypass-dry',
  label: 'Dry / Bypass',
  shortLabel: 'Dry',
  description: 'Exact identity pass-through: natural stereo width (1.0), center pan, 0% reverb, 0 st pitch.',
  config: {
    stereoWidth: 1.0,
    pan: 0,
    reverbWet: 0.0,
    reverbDecaySec: 0.35,
    reverbPreDelayMs: 0,
    reverbDamping: 0.5,
    pitchSemitones: 0,
  },
});

export const SPATIAL_AUDIO_PRESETS: readonly SpatialAudioPreset[] = Object.freeze([
  INTIMATE_STUDIO_BOOTH_PRESET,
  CINEMATIC_HALL_PRESET,
  MONO_DIALOGUE_FOCUS_PRESET,
  BYPASS_DRY_PRESET,
]);

export const SPATIAL_AUDIO_PRESET_MAP: ReadonlyMap<SpatialAudioPresetId, SpatialAudioPreset> =
  new Map<SpatialAudioPresetId, SpatialAudioPreset>(
    SPATIAL_AUDIO_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Safe prototype-pollution-free preset lookup backed by ReadonlyMap.
 * Falls back to the Dry / Bypass preset for unknown or invalid IDs.
 */
export function getSpatialAudioPreset(id: string | null | undefined): SpatialAudioPreset {
  if (typeof id !== 'string' || id.length === 0) {
    return BYPASS_DRY_PRESET;
  }
  const found = SPATIAL_AUDIO_PRESET_MAP.get(id as SpatialAudioPresetId);
  return found ?? BYPASS_DRY_PRESET;
}

export function createBypassSpatialAudioConfig(): SpatialAudioConfig {
  return BYPASS_DRY_PRESET.config;
}

export function sanitizeSpatialAudioConfig(
  config?: Partial<SpatialAudioConfig> | null,
): SpatialAudioConfig {
  if (!config || typeof config !== 'object') {
    return BYPASS_DRY_PRESET.config;
  }
  return freezeConfig({
    stereoWidth: config.stereoWidth ?? 1.0,
    pan: config.pan ?? 0,
    reverbWet: config.reverbWet ?? 0,
    reverbDecaySec: config.reverbDecaySec ?? 0.35,
    reverbPreDelayMs: config.reverbPreDelayMs ?? 0,
    reverbDamping: config.reverbDamping ?? 0.45,
    pitchSemitones: config.pitchSemitones ?? 0,
  });
}

function isBypassSpatialConfig(config: SpatialAudioConfig): boolean {
  return (
    config.stereoWidth === 1 &&
    config.pan === 0 &&
    config.reverbWet === 0 &&
    config.pitchSemitones === 0
  );
}

/**
 * Applies Mid-Side stereo width ([0, 2]) and equal-power stereo balance pan ([-1, 1]).
 * - width = 0 produces an exact mono sum (left === right).
 * - width = 1 and pan = 0 produces exact stereo identity (clamped to [-1, 1]).
 * - width = 2 widens the side component for broader stereo spread.
 */
export function applyMidSideStereoWidth(
  left: Float32Array,
  right: Float32Array,
  width: number,
  pan = 0,
): StereoBufferPair {
  const len = Math.min(left.length, right.length);
  if (len <= 0) {
    return { left: new Float32Array(0), right: new Float32Array(0) };
  }

  const safeWidth = clampFinite(width, SPATIAL_MIN_WIDTH, SPATIAL_MAX_WIDTH, 1);
  const safePan = clampFinite(pan, SPATIAL_MIN_PAN, SPATIAL_MAX_PAN, 0);

  // Equal-power pan law normalized so pan = 0 has exact unity gain (1.0, 1.0)
  let gainL = 1;
  let gainR = 1;
  if (safePan !== 0) {
    const angle = ((safePan + 1) * 0.5) * (Math.PI * 0.5);
    gainL = Math.cos(angle) * Math.SQRT2;
    gainR = Math.sin(angle) * Math.SQRT2;
  }

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  for (let i = 0; i < len; i += 1) {
    const l = sanitizeSample(left[i]);
    const r = sanitizeSample(right[i]);
    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r) * safeWidth;
    outL[i] = clampSample((mid + side) * gainL);
    outR[i] = clampSample((mid - side) * gainR);
  }

  return { left: outL, right: outR };
}

function runCombBankChannel(
  input: Float32Array,
  sampleRate: number,
  delaysMs: readonly number[],
  decaySec: number,
  preDelaySamples: number,
  damping: number,
): Float32Array {
  const len = input.length;
  const wetOut = new Float32Array(len);
  const dampCoeff = damping * 0.75;
  const oneMinusDamp = 1 - dampCoeff;
  const numCombs = delaysMs.length;
  const invNumCombs = 1 / numCombs;

  for (let c = 0; c < numCombs; c += 1) {
    const delayMs = delaysMs[c];
    const delaySamples = Math.max(1, Math.round((delayMs / 1000) * sampleRate));
    const delaySec = delaySamples / sampleRate;
    // RT60 feedback gain: g^(decaySec / delaySec) = 0.001 => g = 0.001^(delaySec / decaySec)
    const feedback = Math.min(0.96, Math.max(0, Math.pow(0.001, delaySec / decaySec)));
    const ring = new Float32Array(delaySamples);
    let writeIdx = 0;
    let lpState = 0;

    for (let i = 0; i < len; i += 1) {
      const srcIdx = i - preDelaySamples;
      const x = srcIdx >= 0 ? sanitizeSample(input[srcIdx]) : 0;
      const delayed = ring[writeIdx];
      lpState = delayed * oneMinusDamp + lpState * dampCoeff;
      ring[writeIdx] = x + lpState * feedback;
      writeIdx += 1;
      if (writeIdx >= delaySamples) {
        writeIdx = 0;
      }
      wetOut[i] += delayed * invNumCombs;
    }
  }

  return wetOut;
}

/**
 * Applies deterministic 4-comb stereo room-ambience reverb with pre-delay and high-frequency damping.
 * Safely guards empty buffers and invalid sample rates, returning finite samples clamped to [-1, 1].
 */
export function applyRoomReverb(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: Pick<SpatialAudioConfig, 'reverbWet' | 'reverbDecaySec' | 'reverbPreDelayMs' | 'reverbDamping'>,
): StereoBufferPair {
  const len = Math.min(left.length, right.length);
  if (len <= 0) {
    return { left: new Float32Array(0), right: new Float32Array(0) };
  }

  const wet = clampFinite(config.reverbWet, SPATIAL_MIN_REVERB_WET, SPATIAL_MAX_REVERB_WET, 0);
  const validRate =
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= MIN_VALID_SAMPLE_RATE &&
    sampleRate <= MAX_VALID_SAMPLE_RATE;

  if (wet === 0 || !validRate) {
    const dryL = new Float32Array(len);
    const dryR = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      dryL[i] = clampSample(left[i]);
      dryR[i] = clampSample(right[i]);
    }
    return { left: dryL, right: dryR };
  }

  const decaySec = clampFinite(
    config.reverbDecaySec,
    SPATIAL_MIN_REVERB_DECAY_SEC,
    SPATIAL_MAX_REVERB_DECAY_SEC,
    0.35,
  );
  const preDelayMs = clampFinite(
    config.reverbPreDelayMs,
    SPATIAL_MIN_PREDELAY_MS,
    SPATIAL_MAX_PREDELAY_MS,
    0,
  );
  const damping = clampFinite(config.reverbDamping, SPATIAL_MIN_DAMPING, SPATIAL_MAX_DAMPING, 0.45);
  const preDelaySamples = Math.max(0, Math.round((preDelayMs / 1000) * sampleRate));

  const trimmedL = left.length === len ? left : left.subarray(0, len);
  const trimmedR = right.length === len ? right : right.subarray(0, len);

  const wetL = runCombBankChannel(
    trimmedL,
    sampleRate,
    LEFT_COMB_DELAYS_MS,
    decaySec,
    preDelaySamples,
    damping,
  );
  const wetR = runCombBankChannel(
    trimmedR,
    sampleRate,
    RIGHT_COMB_DELAYS_MS,
    decaySec,
    preDelaySamples,
    damping,
  );

  const dryGain = 1 - wet;
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  for (let i = 0; i < len; i += 1) {
    const dl = sanitizeSample(trimmedL[i]);
    const dr = sanitizeSample(trimmedR[i]);
    // Gentle stereo cross-feed (15%) for cohesive natural room ambience
    const wl = wetL[i] * 0.85 + wetR[i] * 0.15;
    const wr = wetR[i] * 0.85 + wetL[i] * 0.15;
    outL[i] = clampSample(dl * dryGain + wl * wet);
    outR[i] = clampSample(dr * dryGain + wr * wet);
  }

  return { left: outL, right: outR };
}

/**
 * Linear-interpolated pitch-ratio resampler preserving buffer length.
 * Returns exact identity (clamped to [-1, 1]) when semitones === 0.
 */
export function applyPitchShiftBuffer(samples: Float32Array, semitones: number): Float32Array {
  const len = samples.length;
  if (len <= 0) {
    return new Float32Array(0);
  }

  const safeSemitones = clampFinite(
    semitones,
    SPATIAL_MIN_PITCH_SEMITONES,
    SPATIAL_MAX_PITCH_SEMITONES,
    0,
  );

  const out = new Float32Array(len);
  if (safeSemitones === 0) {
    for (let i = 0; i < len; i += 1) {
      out[i] = clampSample(samples[i]);
    }
    return out;
  }

  const ratio = Math.pow(2, safeSemitones / 12);
  for (let i = 0; i < len; i += 1) {
    const srcPos = (i * ratio) % len;
    const i0 = Math.floor(srcPos);
    const i1 = i0 + 1 < len ? i0 + 1 : 0;
    const frac = srcPos - i0;
    const s0 = sanitizeSample(samples[i0]);
    const s1 = sanitizeSample(samples[i1]);
    out[i] = clampSample(s0 + (s1 - s0) * frac);
  }

  return out;
}

/**
 * Full stereo spatial DSP chain:
 *   1. Pitch shift (if non-zero)
 *   2. Mid-Side stereo width & equal-power pan
 *   3. Room-ambience reverb
 *   4. Smooth soft-clip to [-1, 1]
 *
 * Safely handles empty, mismatched, invalid-sampleRate, and NaN/Infinity inputs.
 */
export function processSpatialAudioStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: SpatialAudioConfig,
): StereoBufferPair {
  const len = Math.min(left.length, right.length);
  if (len <= 0) {
    return { left: new Float32Array(0), right: new Float32Array(0) };
  }

  const safeConfig = sanitizeSpatialAudioConfig(config);
  const srcL = left.length === len ? left : left.subarray(0, len);
  const srcR = right.length === len ? right : right.subarray(0, len);

  if (isBypassSpatialConfig(safeConfig)) {
    const outL = new Float32Array(len);
    const outR = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      outL[i] = clampSample(srcL[i]);
      outR[i] = clampSample(srcR[i]);
    }
    return { left: outL, right: outR };
  }

  const pitchedL =
    safeConfig.pitchSemitones !== 0
      ? applyPitchShiftBuffer(srcL, safeConfig.pitchSemitones)
      : srcL;
  const pitchedR =
    safeConfig.pitchSemitones !== 0
      ? applyPitchShiftBuffer(srcR, safeConfig.pitchSemitones)
      : srcR;

  const widened = applyMidSideStereoWidth(
    pitchedL,
    pitchedR,
    safeConfig.stereoWidth,
    safeConfig.pan,
  );

  const reverbed = applyRoomReverb(widened.left, widened.right, sampleRate, safeConfig);

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    outL[i] = softClipSample(reverbed.left[i]);
    outR[i] = softClipSample(reverbed.right[i]);
  }

  return { left: outL, right: outR };
}

/**
 * Produces a concise human-readable readout for polite aria-live status displays.
 */
export function summarizeSpatialAudioConfig(config: SpatialAudioConfig): string {
  const safe = sanitizeSpatialAudioConfig(config);
  const widthPct = Math.round(safe.stereoWidth * 100);
  const wetPct = Math.round(safe.reverbWet * 100);
  const pitchRounded = roundTo(safe.pitchSemitones, 1);
  const pitchStr = `${pitchRounded > 0 ? '+' : ''}${pitchRounded} st`;

  let panStr = 'C';
  if (safe.pan < -0.005) {
    panStr = `L${Math.round(Math.abs(safe.pan) * 100)}`;
  } else if (safe.pan > 0.005) {
    panStr = `R${Math.round(safe.pan * 100)}`;
  }

  if (isBypassSpatialConfig(safe)) {
    return `Spatial: Dry (Bypass) · Width ${widthPct}% · Reverb ${wetPct}% · Pitch ${pitchStr}`;
  }

  const reverbStr =
    wetPct > 0
      ? `Reverb ${wetPct}% (${safe.reverbDecaySec.toFixed(2)}s)`
      : 'Reverb 0%';

  return `Spatial: Width ${widthPct}% · Pan ${panStr} · ${reverbStr} · Pitch ${pitchStr}`;
}

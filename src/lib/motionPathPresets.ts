/**
 * Pro-NLE Keyframe Easing & Motion Path Presets Library (Zero runtime dependencies).
 *
 * Provides curated, deeply frozen motion path presets (Ken Burns Zoom In/Out,
 * Smooth Pan Left, Punch-In Hook, Slide-Up Reveal, Cinema Fade Pop) that generate
 * finite-clamped, normalized keyframe tracks (`scale`, `positionX`, `positionY`,
 * `opacity`) compatible with `keyframeCurves.ts` and `keyframeStore.ts`.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies
 * - Zero dynamic `obj[key]` indexing or writes (Map/switch only)
 * - Strict `Number.isFinite` clamping on all numeric inputs and outputs
 * - Deeply frozen (`Object.freeze`) preset catalog and generated keyframe outputs
 */

import type { EasingPreset } from '@/lib/keyframeCurves';

export type MotionPathPresetId =
  | 'ken-burns-zoom-in'
  | 'ken-burns-zoom-out'
  | 'smooth-pan-left'
  | 'punch-in-hook'
  | 'slide-up-reveal'
  | 'cinema-fade-pop';

export type MotionPathCategory = 'camera' | 'reveal' | 'emphasis';

export interface MotionPathPreset {
  readonly id: MotionPathPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly category: MotionPathCategory;
  readonly description: string;
  readonly defaultEasing: Exclude<EasingPreset, 'cubic-bezier'>;
}

export interface MotionPathKeyframe {
  readonly time: number;
  readonly value: number;
  readonly easing: EasingPreset;
}

export interface MotionPathGenerateOptions {
  /** Multiplier for motion excursion, clamped to [0.25, 2.0]. Defaults to 1.0. */
  readonly intensity?: number;
}

export interface MotionPathKeyframeSet {
  readonly presetId: MotionPathPresetId;
  readonly clipDurationSec: number;
  readonly intensity: number;
  readonly scale: readonly MotionPathKeyframe[];
  readonly positionX: readonly MotionPathKeyframe[];
  readonly positionY: readonly MotionPathKeyframe[];
  readonly opacity: readonly MotionPathKeyframe[];
  readonly totalKeyframes: number;
}

export const DEFAULT_MOTION_PATH_PRESET_ID: MotionPathPresetId = 'ken-burns-zoom-in';
export const MIN_MOTION_INTENSITY = 0.25;
export const MAX_MOTION_INTENSITY = 2.0;
export const DEFAULT_MOTION_INTENSITY = 1.0;

const SCALE_MIN = 0.1;
const SCALE_MAX = 3.0;
const POSITION_MIN = -100;
const POSITION_MAX = 100;
const OPACITY_MIN = 0;
const OPACITY_MAX = 1;
const MAX_CLIP_DURATION_SEC = 86400; // 24h upper safety cap

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function freezeKeyframes(
  items: readonly MotionPathKeyframe[],
): readonly MotionPathKeyframe[] {
  const frozen: MotionPathKeyframe[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    frozen.push(
      Object.freeze({
        time: round3(item.time),
        value: round3(item.value),
        easing: item.easing,
      }),
    );
  }
  return Object.freeze(frozen);
}

function makeKf(
  time: number,
  clipDurationSec: number,
  value: number,
  minVal: number,
  maxVal: number,
  defaultVal: number,
  easing: EasingPreset,
): MotionPathKeyframe {
  return {
    time: clampFinite(time, 0, clipDurationSec, 0),
    value: clampFinite(value, minVal, maxVal, defaultVal),
    easing,
  };
}

export const MOTION_PATH_PRESETS: readonly MotionPathPreset[] = Object.freeze([
  Object.freeze({
    id: 'ken-burns-zoom-in' as const,
    label: 'Ken Burns Zoom In',
    shortLabel: 'Ken Burns In',
    category: 'camera' as const,
    description: 'Slow documentary push-in from 1.00x to 1.16x with subtle drift',
    defaultEasing: 'ease-in-out' as const,
  }),
  Object.freeze({
    id: 'ken-burns-zoom-out' as const,
    label: 'Ken Burns Zoom Out',
    shortLabel: 'Ken Burns Out',
    category: 'camera' as const,
    description: 'Smooth cinematic pull-back from 1.18x to 1.00x framing',
    defaultEasing: 'ease-out' as const,
  }),
  Object.freeze({
    id: 'smooth-pan-left' as const,
    label: 'Smooth Pan Left',
    shortLabel: 'Pan Left',
    category: 'camera' as const,
    description: 'Overscanned horizontal glide across the frame with ease-in-out',
    defaultEasing: 'ease-in-out' as const,
  }),
  Object.freeze({
    id: 'punch-in-hook' as const,
    label: 'Punch-In Hook',
    shortLabel: 'Punch-In',
    category: 'emphasis' as const,
    description: 'Fast opening 1.22x emphasis punch that settles smoothly back to 1.06x',
    defaultEasing: 'ease-out' as const,
  }),
  Object.freeze({
    id: 'slide-up-reveal' as const,
    label: 'Slide-Up Reveal',
    shortLabel: 'Slide Up',
    category: 'reveal' as const,
    description: 'Crisp upward entrance with opacity fade-in for titles and B-roll',
    defaultEasing: 'ease-out' as const,
  }),
  Object.freeze({
    id: 'cinema-fade-pop' as const,
    label: 'Cinema Fade Pop',
    shortLabel: 'Fade Pop',
    category: 'reveal' as const,
    description: 'Subtle scale pop with cinema fade-in and gentle end fade-out',
    defaultEasing: 'ease-in-out' as const,
  }),
]);

export const MOTION_PATH_PRESET_MAP: ReadonlyMap<MotionPathPresetId, MotionPathPreset> =
  new Map<MotionPathPresetId, MotionPathPreset>(
    MOTION_PATH_PRESETS.map((preset) => [preset.id, preset]),
  );

const FALLBACK_PRESET: MotionPathPreset = MOTION_PATH_PRESETS[0];

/**
 * Safely resolves a motion path preset by ID, falling back to `ken-burns-zoom-in`.
 */
export function getMotionPathPreset(id: string | null | undefined): MotionPathPreset {
  if (typeof id !== 'string') {
    return FALLBACK_PRESET;
  }
  return MOTION_PATH_PRESET_MAP.get(id as MotionPathPresetId) ?? FALLBACK_PRESET;
}

/**
 * Clamps an optional motion intensity value into `[0.25, 2.0]` safely.
 */
export function normalizeMotionIntensity(intensity: number | undefined): number {
  if (typeof intensity !== 'number' || !Number.isFinite(intensity)) {
    return DEFAULT_MOTION_INTENSITY;
  }
  return round3(clampFinite(intensity, MIN_MOTION_INTENSITY, MAX_MOTION_INTENSITY, DEFAULT_MOTION_INTENSITY));
}

/**
 * Generates deeply frozen, finite-clamped keyframe tracks (`scale`, `positionX`,
 * `positionY`, `opacity`) for the requested motion path preset over `clipDurationSec`.
 *
 * - Non-finite or `<= 0` durations return empty tracks safely.
 * - `options.intensity` is clamped into `[0.25, 2.0]` (NaN/Infinity-safe).
 * - Short clips clamp intermediate timestamps proportionally within `[0, clipDurationSec]`.
 */
export function generateMotionPathKeyframes(
  presetId: string | null | undefined,
  clipDurationSec: number,
  options?: MotionPathGenerateOptions,
): MotionPathKeyframeSet {
  const preset = getMotionPathPreset(presetId);
  const intensity = normalizeMotionIntensity(options?.intensity);

  if (!Number.isFinite(clipDurationSec) || clipDurationSec <= 0) {
    return Object.freeze({
      presetId: preset.id,
      clipDurationSec: 0,
      intensity,
      scale: Object.freeze([]),
      positionX: Object.freeze([]),
      positionY: Object.freeze([]),
      opacity: Object.freeze([]),
      totalKeyframes: 0,
    });
  }

  const dur = round3(clampFinite(clipDurationSec, 0.001, MAX_CLIP_DURATION_SEC, 0));
  let scaleRaw: MotionPathKeyframe[];
  let posXRaw: MotionPathKeyframe[];
  let posYRaw: MotionPathKeyframe[];
  let opacityRaw: MotionPathKeyframe[];

  switch (preset.id) {
    case 'ken-burns-zoom-in': {
      const endScale = 1 + 0.16 * intensity;
      const driftX = -2.5 * intensity;
      const driftY = -1.5 * intensity;
      scaleRaw = [
        makeKf(0, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
        makeKf(dur, dur, endScale, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
      ];
      posXRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
        makeKf(dur, dur, driftX, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
      ];
      posYRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
        makeKf(dur, dur, driftY, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
      ];
      opacityRaw = [
        makeKf(0, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
        makeKf(dur, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
      ];
      break;
    }

    case 'ken-burns-zoom-out': {
      const startScale = 1 + 0.18 * intensity;
      const startX = 2.5 * intensity;
      const startY = 1.5 * intensity;
      scaleRaw = [
        makeKf(0, dur, startScale, SCALE_MIN, SCALE_MAX, 1, 'ease-out'),
        makeKf(dur, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'ease-out'),
      ];
      posXRaw = [
        makeKf(0, dur, startX, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
      ];
      posYRaw = [
        makeKf(0, dur, startY, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
      ];
      opacityRaw = [
        makeKf(0, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
        makeKf(dur, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
      ];
      break;
    }

    case 'smooth-pan-left': {
      const overscanScale = 1 + 0.12 * intensity;
      const panOffset = 6 * intensity;
      scaleRaw = [
        makeKf(0, dur, overscanScale, SCALE_MIN, SCALE_MAX, 1, 'linear'),
        makeKf(dur, dur, overscanScale, SCALE_MIN, SCALE_MAX, 1, 'linear'),
      ];
      posXRaw = [
        makeKf(0, dur, panOffset, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
        makeKf(dur, dur, -panOffset, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
      ];
      posYRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      opacityRaw = [
        makeKf(0, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
        makeKf(dur, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
      ];
      break;
    }

    case 'punch-in-hook': {
      const punchTime = Math.min(dur * 0.22, 0.35);
      const settleTime = Math.min(dur * 0.55, Math.max(punchTime, 0.9));
      const peakScale = 1 + 0.22 * intensity;
      const settleScale = 1 + 0.06 * intensity;
      scaleRaw = [
        makeKf(0, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'ease-out'),
        makeKf(punchTime, dur, peakScale, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
        makeKf(settleTime, dur, settleScale, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
        makeKf(dur, dur, settleScale, SCALE_MIN, SCALE_MAX, 1, 'linear'),
      ];
      posXRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      posYRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
        makeKf(punchTime, dur, -1.5 * intensity, POSITION_MIN, POSITION_MAX, 0, 'ease-in-out'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      opacityRaw = [
        makeKf(0, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
        makeKf(dur, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
      ];
      break;
    }

    case 'slide-up-reveal': {
      const revealTime = Math.min(dur * 0.35, 0.6);
      const startY = 14 * intensity;
      scaleRaw = [
        makeKf(0, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'linear'),
        makeKf(dur, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'linear'),
      ];
      posXRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      posYRaw = [
        makeKf(0, dur, startY, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
        makeKf(revealTime, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'ease-out'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      opacityRaw = [
        makeKf(0, dur, 0, OPACITY_MIN, OPACITY_MAX, 1, 'ease-out'),
        makeKf(revealTime, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'ease-out'),
        makeKf(dur, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
      ];
      break;
    }

    case 'cinema-fade-pop':
    default: {
      const introTime = Math.min(dur * 0.25, 0.55);
      const outroStart = Math.max(introTime, dur - Math.min(dur * 0.2, 0.45));
      const startScale = Math.max(SCALE_MIN, 1 - 0.08 * intensity);
      const endScale = 1 + 0.04 * intensity;
      scaleRaw = [
        makeKf(0, dur, startScale, SCALE_MIN, SCALE_MAX, 1, 'ease-out'),
        makeKf(introTime, dur, 1, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
        makeKf(dur, dur, endScale, SCALE_MIN, SCALE_MAX, 1, 'ease-in-out'),
      ];
      posXRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      posYRaw = [
        makeKf(0, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
        makeKf(dur, dur, 0, POSITION_MIN, POSITION_MAX, 0, 'linear'),
      ];
      opacityRaw = [
        makeKf(0, dur, 0, OPACITY_MIN, OPACITY_MAX, 1, 'ease-out'),
        makeKf(introTime, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'linear'),
        makeKf(outroStart, dur, 1, OPACITY_MIN, OPACITY_MAX, 1, 'ease-in'),
        makeKf(dur, dur, 0, OPACITY_MIN, OPACITY_MAX, 1, 'ease-in'),
      ];
      break;
    }
  }

  const scale = freezeKeyframes(scaleRaw);
  const positionX = freezeKeyframes(posXRaw);
  const positionY = freezeKeyframes(posYRaw);
  const opacity = freezeKeyframes(opacityRaw);
  const totalKeyframes = scale.length + positionX.length + positionY.length + opacity.length;

  return Object.freeze({
    presetId: preset.id,
    clipDurationSec: dur,
    intensity,
    scale,
    positionX,
    positionY,
    opacity,
    totalKeyframes,
  });
}

/**
 * Formats a concise, accessible UI summary for the selected motion path preset.
 */
export function summarizeMotionPathPreset(
  presetId: string | null | undefined,
  clipDurationSec: number,
  options?: MotionPathGenerateOptions,
): string {
  const preset = getMotionPathPreset(presetId);
  const generated = generateMotionPathKeyframes(preset.id, clipDurationSec, options);
  if (generated.totalKeyframes === 0) {
    return `${preset.label} · select a clip with duration > 0s (${preset.defaultEasing})`;
  }
  return `${preset.label} · 4 tracks (${generated.totalKeyframes} kfs) over ${generated.clipDurationSec.toFixed(2)}s · ${preset.defaultEasing}`;
}

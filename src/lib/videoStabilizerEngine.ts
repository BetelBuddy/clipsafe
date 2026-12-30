/**
 * Pro-NLE Video Stabilization & Horizon Leveling Keyframe Engine (Zero runtime dependencies).
 *
 * Smooths 2D handheld camera trajectories (`dx`, `dy`, `rollDeg`) using a
 * Gaussian-weighted moving average, computes counter-motion compensation offsets
 * and auto horizon leveling, calculates the minimum border-safe auto-zoom scale
 * (`>= 1.0`, clamped to `maxCropZoom` in `[1.0, 1.35]`), and emits deeply frozen
 * `positionX`, `positionY`, `rotation`, and `scale` keyframes compatible with
 * `editorStore` and `useKeyframeStore`.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies
 * - Zero dynamic `obj[key]` bracket indexing or writes (`ReadonlyMap` / `switch` only)
 * - Strict `Number.isFinite` validation and clamping on all numeric inputs and outputs
 * - Deeply frozen (`Object.freeze`) presets, trajectory plans, and keyframe outputs
 */

import type { EasingPreset } from '@/lib/keyframeCurves';

export type StabilizerPresetId =
  | 'handheld-smooth'
  | 'walking-gimbal'
  | 'tripod-lock'
  | 'horizon-level-only';

export interface StabilizerPreset {
  readonly id: StabilizerPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  /** Half-window radius in samples for Gaussian trajectory smoothing. */
  readonly smoothingRadius: number;
  /** Maximum permitted border-safe auto-zoom scale, clamped to [1.0, 1.35]. */
  readonly maxCropZoom: number;
  /** When true, horizon roll is locked toward 0° instead of following slow roll drift. */
  readonly lockRotation: boolean;
  /** Compensation damping factor in [0, 1]. Higher = stronger stabilization. */
  readonly damping: number;
  /** When true, only roll/horizon is leveled; translational pan is left untouched. */
  readonly levelHorizonOnly: boolean;
}

export interface CameraMotionSample {
  readonly timeSec: number;
  readonly dx: number;
  readonly dy: number;
  readonly rollDeg: number;
}

export interface StabilizationOptions {
  /** Frame width in pixels for border-safe auto-zoom calculation. Defaults to 1920. */
  readonly frameWidth?: number;
  /** Frame height in pixels for border-safe auto-zoom calculation. Defaults to 1080. */
  readonly frameHeight?: number;
  /** Optional override for maxCropZoom, clamped to [1.0, 1.35]. */
  readonly maxCropZoom?: number;
}

export interface StabilizedTrajectoryPoint {
  readonly timeSec: number;
  readonly rawDx: number;
  readonly rawDy: number;
  readonly rawRollDeg: number;
  readonly compDx: number;
  readonly compDy: number;
  readonly compRollDeg: number;
}

export interface StabilizationPlan {
  readonly presetId: StabilizerPresetId;
  readonly presetLabel: string;
  readonly clipDurationSec: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly smoothingRadius: number;
  readonly maxCropZoom: number;
  readonly lockRotation: boolean;
  readonly damping: number;
  readonly autoZoomScale: number;
  readonly cropPercent: number;
  readonly maxShakeReducedPx: number;
  readonly maxRollCorrectedDeg: number;
  readonly points: readonly StabilizedTrajectoryPoint[];
}

export interface StabilizationKeyframe {
  readonly time: number;
  readonly value: number;
  readonly easing: EasingPreset;
}

export interface StabilizationKeyframeSet {
  readonly presetId: StabilizerPresetId;
  readonly clipDurationSec: number;
  readonly autoZoomScale: number;
  readonly cropPercent: number;
  readonly maxShakeReducedPx: number;
  readonly maxRollCorrectedDeg: number;
  readonly positionX: readonly StabilizationKeyframe[];
  readonly positionY: readonly StabilizationKeyframe[];
  readonly rotation: readonly StabilizationKeyframe[];
  readonly scale: readonly StabilizationKeyframe[];
  readonly totalKeyframes: number;
}

export const DEFAULT_STABILIZER_PRESET_ID: StabilizerPresetId = 'handheld-smooth';
export const MIN_CROP_ZOOM = 1.0;
export const MAX_CROP_ZOOM = 1.35;

const DEFAULT_FRAME_WIDTH = 1920;
const DEFAULT_FRAME_HEIGHT = 1080;
const MIN_FRAME_DIM = 64;
const MAX_FRAME_DIM = 7680;
const MAX_CLIP_DURATION_SEC = 86400;
const MAX_OFFSET_PX = 400;
const MAX_ROLL_DEG = 45;
const POSITION_PCT_MIN = -100;
const POSITION_PCT_MAX = 100;
const DEG_TO_RAD = Math.PI / 180;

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

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export const STABILIZER_PRESETS: readonly StabilizerPreset[] = Object.freeze([
  Object.freeze({
    id: 'handheld-smooth' as const,
    label: 'Handheld Smooth',
    shortLabel: 'Handheld Smooth',
    description: 'Gentle Gaussian damping for handheld micro-jitter while preserving natural camera pan',
    smoothingRadius: 3,
    maxCropZoom: 1.18,
    lockRotation: false,
    damping: 0.72,
    levelHorizonOnly: false,
  }),
  Object.freeze({
    id: 'walking-gimbal' as const,
    label: 'Walking Gimbal',
    shortLabel: 'Walking Gimbal',
    description: 'Wider smoothing window and stronger damping for walking/tracking shots',
    smoothingRadius: 5,
    maxCropZoom: 1.28,
    lockRotation: false,
    damping: 0.85,
    levelHorizonOnly: false,
  }),
  Object.freeze({
    id: 'tripod-lock' as const,
    label: 'Tripod Lock',
    shortLabel: 'Tripod Lock',
    description: 'Locks camera framing and horizon tightly like a static tripod shot',
    smoothingRadius: 8,
    maxCropZoom: 1.35,
    lockRotation: true,
    damping: 0.96,
    levelHorizonOnly: false,
  }),
  Object.freeze({
    id: 'horizon-level-only' as const,
    label: 'Horizon Level Only',
    shortLabel: 'Horizon Level',
    description: 'Auto-levels tilted horizon roll without altering translational camera pan',
    smoothingRadius: 4,
    maxCropZoom: 1.15,
    lockRotation: true,
    damping: 0.9,
    levelHorizonOnly: true,
  }),
]);

export const STABILIZER_PRESET_MAP: ReadonlyMap<StabilizerPresetId, StabilizerPreset> =
  new Map<StabilizerPresetId, StabilizerPreset>(
    STABILIZER_PRESETS.map((preset) => [preset.id, preset]),
  );

const FALLBACK_PRESET: StabilizerPreset = STABILIZER_PRESETS[0];

/**
 * Safely resolves a stabilization preset by ID, falling back to `handheld-smooth`.
 */
export function getStabilizerPreset(id: string | null | undefined): StabilizerPreset {
  if (typeof id !== 'string') {
    return FALLBACK_PRESET;
  }
  return STABILIZER_PRESET_MAP.get(id as StabilizerPresetId) ?? FALLBACK_PRESET;
}

/**
 * Computes the exact minimum uniform scale factor (>= 1.0) required so a frame
 * of `frameWidth x frameHeight` shifted by `(compDx, compDy)` and rotated by
 * `compRollDeg` has zero black border regions exposed.
 */
function computeRequiredBorderZoom(
  compDx: number,
  compDy: number,
  compRollDeg: number,
  frameWidth: number,
  frameHeight: number,
): number {
  const zoomX = 1 + (2 * Math.abs(compDx)) / frameWidth;
  const zoomY = 1 + (2 * Math.abs(compDy)) / frameHeight;
  const thetaRad = Math.abs(compRollDeg) * DEG_TO_RAD;
  const aspectRatio = Math.max(frameWidth / frameHeight, frameHeight / frameWidth);
  const zoomRot = Math.cos(thetaRad) + Math.sin(thetaRad) * aspectRatio;
  const required = Math.max(zoomX, zoomY) * zoomRot;
  return Number.isFinite(required) ? Math.max(MIN_CROP_ZOOM, required) : MIN_CROP_ZOOM;
}

/**
 * Computes a 2D camera trajectory smoothing & auto horizon leveling plan.
 *
 * - Smooths translational jitter (`dx`, `dy`) and roll drift (`rollDeg`) via a
 *   Gaussian-weighted moving average (or global lock for `tripod-lock`, and
 *   roll-only horizon leveling for `horizon-level-only`).
 * - Computes counter-motion compensation offsets and the minimum border-safe
 *   auto-zoom scale (`>= 1.0`, clamped to `maxCropZoom` in `[1.0, 1.35]`).
 * - Safely handles empty, single-sample, zero-duration, negative, or NaN/Infinity inputs.
 */
export function computeStabilizationPlan(
  samples: readonly CameraMotionSample[] | null | undefined,
  presetId: string | null | undefined,
  clipDurationSec: number,
  options?: StabilizationOptions,
): StabilizationPlan {
  const preset = getStabilizerPreset(presetId);
  const frameWidth = round3(
    clampFinite(options?.frameWidth ?? DEFAULT_FRAME_WIDTH, MIN_FRAME_DIM, MAX_FRAME_DIM, DEFAULT_FRAME_WIDTH),
  );
  const frameHeight = round3(
    clampFinite(options?.frameHeight ?? DEFAULT_FRAME_HEIGHT, MIN_FRAME_DIM, MAX_FRAME_DIM, DEFAULT_FRAME_HEIGHT),
  );
  const effectiveMaxCropZoom = round3(
    clampFinite(options?.maxCropZoom ?? preset.maxCropZoom, MIN_CROP_ZOOM, MAX_CROP_ZOOM, preset.maxCropZoom),
  );

  if (!Number.isFinite(clipDurationSec) || clipDurationSec <= 0 || !Array.isArray(samples) || samples.length === 0) {
    return Object.freeze({
      presetId: preset.id,
      presetLabel: preset.label,
      clipDurationSec: Number.isFinite(clipDurationSec) && clipDurationSec > 0
        ? round3(clampFinite(clipDurationSec, 0.001, MAX_CLIP_DURATION_SEC, 0))
        : 0,
      frameWidth,
      frameHeight,
      smoothingRadius: preset.smoothingRadius,
      maxCropZoom: effectiveMaxCropZoom,
      lockRotation: preset.lockRotation,
      damping: preset.damping,
      autoZoomScale: MIN_CROP_ZOOM,
      cropPercent: 0,
      maxShakeReducedPx: 0,
      maxRollCorrectedDeg: 0,
      points: Object.freeze([]),
    });
  }

  const dur = round3(clampFinite(clipDurationSec, 0.001, MAX_CLIP_DURATION_SEC, 0));

  // Sanitize and sort valid samples by timeSec ascending
  const cleanSamples: Array<{ timeSec: number; dx: number; dy: number; rollDeg: number }> = [];
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i];
    if (!raw || !Number.isFinite(raw.timeSec)) {
      continue;
    }
    cleanSamples.push({
      timeSec: round3(clampFinite(raw.timeSec, 0, dur, 0)),
      dx: clampFinite(raw.dx, -MAX_OFFSET_PX, MAX_OFFSET_PX, 0),
      dy: clampFinite(raw.dy, -MAX_OFFSET_PX, MAX_OFFSET_PX, 0),
      rollDeg: clampFinite(raw.rollDeg, -MAX_ROLL_DEG, MAX_ROLL_DEG, 0),
    });
  }

  if (cleanSamples.length === 0) {
    return Object.freeze({
      presetId: preset.id,
      presetLabel: preset.label,
      clipDurationSec: dur,
      frameWidth,
      frameHeight,
      smoothingRadius: preset.smoothingRadius,
      maxCropZoom: effectiveMaxCropZoom,
      lockRotation: preset.lockRotation,
      damping: preset.damping,
      autoZoomScale: MIN_CROP_ZOOM,
      cropPercent: 0,
      maxShakeReducedPx: 0,
      maxRollCorrectedDeg: 0,
      points: Object.freeze([]),
    });
  }

  cleanSamples.sort((a, b) => a.timeSec - b.timeSec);

  const count = cleanSamples.length;
  const radius = Math.max(1, Math.round(preset.smoothingRadius));
  const sigma = Math.max(0.5, radius / 2);
  const twoSigmaSq = 2 * sigma * sigma;

  // Global mean for tripod-lock mode
  let meanDx = 0;
  let meanDy = 0;
  for (let i = 0; i < count; i += 1) {
    meanDx += cleanSamples[i].dx;
    meanDy += cleanSamples[i].dy;
  }
  meanDx /= count;
  meanDy /= count;

  const frozenPoints: StabilizedTrajectoryPoint[] = [];
  let maxRequiredZoom = MIN_CROP_ZOOM;
  let maxShakeReducedPx = 0;
  let maxRollCorrectedDeg = 0;

  for (let i = 0; i < count; i += 1) {
    const sample = cleanSamples[i];

    let smoothDx = sample.dx;
    let smoothDy = sample.dy;
    let smoothRoll = sample.rollDeg;

    if (count > 1) {
      const startIdx = Math.max(0, i - radius);
      const endIdx = Math.min(count - 1, i + radius);
      let weightSum = 0;
      let accDx = 0;
      let accDy = 0;
      let accRoll = 0;

      for (let j = startIdx; j <= endIdx; j += 1) {
        const dist = j - i;
        const w = Math.exp(-(dist * dist) / twoSigmaSq);
        const neighbor = cleanSamples[j];
        accDx += neighbor.dx * w;
        accDy += neighbor.dy * w;
        accRoll += neighbor.rollDeg * w;
        weightSum += w;
      }

      if (weightSum > 0) {
        smoothDx = accDx / weightSum;
        smoothDy = accDy / weightSum;
        smoothRoll = accRoll / weightSum;
      }
    }

    let compDx = 0;
    let compDy = 0;
    let compRollDeg = 0;

    if (preset.levelHorizonOnly) {
      // Horizon-level-only mode: preserve pan, auto-level roll toward 0°
      compDx = 0;
      compDy = 0;
      compRollDeg = -sample.rollDeg * preset.damping;
    } else if (preset.id === 'tripod-lock') {
      // Tripod-lock mode: pull camera toward global mean & lock horizon at 0°
      compDx = (meanDx - sample.dx) * preset.damping;
      compDy = (meanDy - sample.dy) * preset.damping;
      compRollDeg = -sample.rollDeg * preset.damping;
    } else {
      // Handheld / Walking Gimbal: damp high-frequency deviations from Gaussian curve
      compDx = (smoothDx - sample.dx) * preset.damping;
      compDy = (smoothDy - sample.dy) * preset.damping;
      compRollDeg = preset.lockRotation
        ? -sample.rollDeg * preset.damping
        : (smoothRoll - sample.rollDeg) * preset.damping;
    }

    compDx = round3(clampFinite(compDx, -MAX_OFFSET_PX, MAX_OFFSET_PX, 0));
    compDy = round3(clampFinite(compDy, -MAX_OFFSET_PX, MAX_OFFSET_PX, 0));
    compRollDeg = round3(clampFinite(compRollDeg, -MAX_ROLL_DEG, MAX_ROLL_DEG, 0));

    const shakePx = Math.hypot(compDx, compDy);
    if (shakePx > maxShakeReducedPx) {
      maxShakeReducedPx = shakePx;
    }
    const absRoll = Math.abs(compRollDeg);
    if (absRoll > maxRollCorrectedDeg) {
      maxRollCorrectedDeg = absRoll;
    }

    const reqZoom = computeRequiredBorderZoom(compDx, compDy, compRollDeg, frameWidth, frameHeight);
    if (reqZoom > maxRequiredZoom) {
      maxRequiredZoom = reqZoom;
    }

    frozenPoints.push(
      Object.freeze({
        timeSec: sample.timeSec,
        rawDx: round3(sample.dx),
        rawDy: round3(sample.dy),
        rawRollDeg: round3(sample.rollDeg),
        compDx,
        compDy,
        compRollDeg,
      }),
    );
  }

  const autoZoomScale = round3(
    clampFinite(maxRequiredZoom, MIN_CROP_ZOOM, effectiveMaxCropZoom, MIN_CROP_ZOOM),
  );
  const cropPercent = round2(Math.max(0, (autoZoomScale - 1) * 100));

  return Object.freeze({
    presetId: preset.id,
    presetLabel: preset.label,
    clipDurationSec: dur,
    frameWidth,
    frameHeight,
    smoothingRadius: preset.smoothingRadius,
    maxCropZoom: effectiveMaxCropZoom,
    lockRotation: preset.lockRotation,
    damping: preset.damping,
    autoZoomScale,
    cropPercent,
    maxShakeReducedPx: round2(maxShakeReducedPx),
    maxRollCorrectedDeg: round2(maxRollCorrectedDeg),
    points: Object.freeze(frozenPoints),
  });
}

function freezeKeyframes(items: readonly StabilizationKeyframe[]): readonly StabilizationKeyframe[] {
  const frozen: StabilizationKeyframe[] = [];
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

/**
 * Converts a `StabilizationPlan` into deeply frozen, finite-clamped `positionX`,
 * `positionY`, `rotation`, and `scale` keyframe tracks compatible with
 * `editorStore` and `useKeyframeStore`.
 */
export function generateStabilizationKeyframes(
  plan: StabilizationPlan | null | undefined,
): StabilizationKeyframeSet {
  if (!plan || !Number.isFinite(plan.clipDurationSec) || plan.clipDurationSec <= 0 || plan.points.length === 0) {
    const fallbackPreset = getStabilizerPreset(plan?.presetId);
    return Object.freeze({
      presetId: fallbackPreset.id,
      clipDurationSec: 0,
      autoZoomScale: MIN_CROP_ZOOM,
      cropPercent: 0,
      maxShakeReducedPx: 0,
      maxRollCorrectedDeg: 0,
      positionX: Object.freeze([]),
      positionY: Object.freeze([]),
      rotation: Object.freeze([]),
      scale: Object.freeze([]),
      totalKeyframes: 0,
    });
  }

  const dur = round3(clampFinite(plan.clipDurationSec, 0.001, MAX_CLIP_DURATION_SEC, 0));
  const frameWidth = clampFinite(plan.frameWidth, MIN_FRAME_DIM, MAX_FRAME_DIM, DEFAULT_FRAME_WIDTH);
  const frameHeight = clampFinite(plan.frameHeight, MIN_FRAME_DIM, MAX_FRAME_DIM, DEFAULT_FRAME_HEIGHT);
  const safeZoom = round3(clampFinite(plan.autoZoomScale, MIN_CROP_ZOOM, MAX_CROP_ZOOM, MIN_CROP_ZOOM));

  const posXRaw: StabilizationKeyframe[] = [];
  const posYRaw: StabilizationKeyframe[] = [];
  const rotRaw: StabilizationKeyframe[] = [];

  for (let i = 0; i < plan.points.length; i += 1) {
    const pt = plan.points[i];
    const t = clampFinite(pt.timeSec, 0, dur, 0);
    const pctX = clampFinite((pt.compDx / frameWidth) * 100, POSITION_PCT_MIN, POSITION_PCT_MAX, 0);
    const pctY = clampFinite((pt.compDy / frameHeight) * 100, POSITION_PCT_MIN, POSITION_PCT_MAX, 0);
    const rot = clampFinite(pt.compRollDeg, -MAX_ROLL_DEG, MAX_ROLL_DEG, 0);

    posXRaw.push({ time: t, value: pctX, easing: 'ease-in-out' });
    posYRaw.push({ time: t, value: pctY, easing: 'ease-in-out' });
    rotRaw.push({ time: t, value: rot, easing: 'ease-in-out' });
  }

  // Constant border-safe scale across the clip prevents distracting zoom pumping
  const scaleRaw: StabilizationKeyframe[] =
    dur > 0
      ? [
          { time: 0, value: safeZoom, easing: 'linear' },
          { time: dur, value: safeZoom, easing: 'linear' },
        ]
      : [{ time: 0, value: safeZoom, easing: 'linear' }];

  const positionX = freezeKeyframes(posXRaw);
  const positionY = freezeKeyframes(posYRaw);
  const rotation = freezeKeyframes(rotRaw);
  const scale = freezeKeyframes(scaleRaw);
  const totalKeyframes = positionX.length + positionY.length + rotation.length + scale.length;

  return Object.freeze({
    presetId: getStabilizerPreset(plan.presetId).id,
    clipDurationSec: dur,
    autoZoomScale: safeZoom,
    cropPercent: round2(Math.max(0, (safeZoom - 1) * 100)),
    maxShakeReducedPx: round2(clampFinite(plan.maxShakeReducedPx, 0, MAX_OFFSET_PX * 2, 0)),
    maxRollCorrectedDeg: round2(clampFinite(plan.maxRollCorrectedDeg, 0, MAX_ROLL_DEG, 0)),
    positionX,
    positionY,
    rotation,
    scale,
    totalKeyframes,
  });
}

/**
 * Formats a concise, human-readable stabilization plan summary showing preset mode,
 * border-safe auto-zoom crop %, max shake reduced (px), and max roll corrected (deg).
 */
export function summarizeStabilizationPlan(plan: StabilizationPlan | null | undefined): string {
  const preset = getStabilizerPreset(plan?.presetId);
  if (!plan || plan.points.length === 0 || plan.clipDurationSec <= 0) {
    return `${preset.label} · select a clip with duration > 0s (max crop ${Math.round((preset.maxCropZoom - 1) * 100)}%)`;
  }
  const cropPct = round2(Math.max(0, plan.cropPercent)).toFixed(1);
  const shakePx = round2(Math.max(0, plan.maxShakeReducedPx)).toFixed(1);
  const rollDeg = round2(Math.max(0, plan.maxRollCorrectedDeg)).toFixed(1);
  return `${preset.label} · auto-zoom ${plan.autoZoomScale.toFixed(2)}x (${cropPct}% crop) · ${shakePx}px shake · ${rollDeg}° roll`;
}

/**
 * Generates deterministic handheld camera motion samples over `clipDurationSec`
 * for instant, zero-upload UI preview and 1-click stabilization keyframe synthesis.
 */
export function buildPreviewMotionSamples(clipDurationSec: number): readonly CameraMotionSample[] {
  if (!Number.isFinite(clipDurationSec) || clipDurationSec <= 0) {
    return Object.freeze([]);
  }
  const dur = clampFinite(clipDurationSec, 0.05, MAX_CLIP_DURATION_SEC, 0);
  const sampleCount = Math.min(16, Math.max(5, Math.round(dur * 2) + 1));
  const out: CameraMotionSample[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const ratio = sampleCount > 1 ? i / (sampleCount - 1) : 0;
    const t = round3(ratio * dur);
    const phase = ratio * Math.PI * 2;
    // Deterministic multi-frequency handheld micro-shake + subtle horizon tilt
    const dx = round3(Math.sin(phase * 3.1) * 16 + Math.cos(phase * 1.4) * 7);
    const dy = round3(Math.cos(phase * 2.7) * 12 + Math.sin(phase * 4.3) * 5);
    const rollDeg = round3(2.4 + Math.sin(phase * 2.2) * 1.3);
    out.push(Object.freeze({ timeSec: t, dx, dy, rollDeg }));
  }

  return Object.freeze(out);
}

/**
 * Pro Keyframe Cubic-Bezier Curve Engine (Zero runtime dependencies).
 *
 * Provides accurate Newton-Raphson + bisection fallback cubic-bezier solving,
 * multi-mode keyframe track evaluation (linear, ease-in, ease-out, ease-in-out,
 * hold/step, custom cubic-bezier), and curve polyline sampling for SVG graphs.
 */

export type EasingPreset =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'hold'
  | 'cubic-bezier';

export interface KeyframePoint {
  id: string;
  timeSec: number;
  value: number;
  easing: EasingPreset;
  handleOut?: [number, number];
  handleIn?: [number, number];
}

export interface SampledCurvePoint {
  t: number;
  value: number;
}

export type KeyframeGraphProperty =
  | 'opacity'
  | 'scale'
  | 'positionX'
  | 'positionY'
  | 'rotation'
  | 'volume';

export interface KeyframePropertyMeta {
  id: KeyframeGraphProperty;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit: string;
}

export const KEYFRAME_GRAPH_PROPERTIES: readonly KeyframePropertyMeta[] = [
  { id: 'opacity', label: 'Opacity', defaultValue: 1, min: 0, max: 1, step: 0.05, unit: '' },
  { id: 'scale', label: 'Scale', defaultValue: 1, min: 0.1, max: 3, step: 0.05, unit: 'x' },
  { id: 'positionX', label: 'Pos X', defaultValue: 0, min: -100, max: 100, step: 1, unit: '%' },
  { id: 'positionY', label: 'Pos Y', defaultValue: 0, min: -100, max: 100, step: 1, unit: '%' },
  { id: 'rotation', label: 'Rotation', defaultValue: 0, min: -360, max: 360, step: 5, unit: '°' },
  { id: 'volume', label: 'Volume', defaultValue: 1, min: 0, max: 2, step: 0.05, unit: 'x' },
] as const;

export const KEYFRAME_PROPERTY_META_MAP: ReadonlyMap<KeyframeGraphProperty, KeyframePropertyMeta> =
  new Map(KEYFRAME_GRAPH_PROPERTIES.map((item) => [item.id, item]));

export interface EasingPresetOption {
  id: Exclude<EasingPreset, 'cubic-bezier'>;
  label: string;
  title: string;
}

export const EASING_PRESET_OPTIONS: readonly EasingPresetOption[] = [
  { id: 'linear', label: 'Linear', title: 'Constant velocity linear interpolation' },
  { id: 'ease-in', label: 'Ease In', title: 'Accelerate smoothly out of keyframe (0.42, 0, 1, 1)' },
  { id: 'ease-out', label: 'Ease Out', title: 'Decelerate smoothly into next keyframe (0, 0, 0.58, 1)' },
  { id: 'ease-in-out', label: 'Ease In-Out', title: 'Smooth S-curve acceleration and deceleration (0.42, 0, 0.58, 1)' },
  { id: 'hold', label: 'Hold', title: 'Step / constant hold until next keyframe' },
] as const;

const EASING_CONTROL_POINTS: ReadonlyMap<EasingPreset, readonly [number, number, number, number]> =
  new Map([
    ['linear', [0, 0, 1, 1]],
    ['ease-in', [0.42, 0, 1, 1]],
    ['ease-out', [0, 0, 0.58, 1]],
    ['ease-in-out', [0.42, 0, 0.58, 1]],
    ['cubic-bezier', [0.25, 0.1, 0.25, 1]],
  ]);

const DEFAULT_CUBIC_BEZIER: readonly [number, number, number, number] = [0.25, 0.1, 0.25, 1];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Evaluates Y(x) on a unit cubic-bezier curve with endpoints (0,0) and (1,1)
 * and control points (x1, y1), (x2, y2).
 *
 * Uses Newton-Raphson iteration with a guaranteed-convergent bisection fallback
 * when the slope approaches zero or Newton overshoots.
 */
export function evaluateCubicBezierY(
  x: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const clampedX = clamp01(x);
  if (clampedX === 0) return 0;
  if (clampedX === 1) return 1;

  const cx1 = clamp01(x1);
  const cx2 = clamp01(x2);
  const cy1 = Number.isFinite(y1) ? y1 : 0;
  const cy2 = Number.isFinite(y2) ? y2 : 1;

  if (cx1 === cy1 && cx2 === cy2) {
    return clampedX;
  }

  // Polynomial coefficients for B_x(t) = ((ax * t + bx) * t + cx) * t
  const cx = 3 * cx1;
  const bx = 3 * (cx2 - cx1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * cy1;
  const by = 3 * (cy2 - cy1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number): number => ((ax * t + bx) * t + cx) * t;
  const sampleDX = (t: number): number => (3 * ax * t + 2 * bx) * t + cx;
  const sampleY = (t: number): number => ((ay * t + by) * t + cy) * t;

  // Newton-Raphson solver
  let t = clampedX;
  for (let i = 0; i < 8; i += 1) {
    const err = sampleX(t) - clampedX;
    if (Math.abs(err) < 1e-6) {
      return sampleY(t);
    }
    const dx = sampleDX(t);
    if (Math.abs(dx) < 1e-6) {
      break;
    }
    t -= err / dx;
    if (t < 0 || t > 1) {
      break;
    }
  }

  // Bisection fallback for guaranteed convergence on monotonic B_x(t)
  if (t < 0 || t > 1 || Math.abs(sampleX(t) - clampedX) >= 1e-6) {
    let lo = 0;
    let hi = 1;
    t = clampedX;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) * 0.5;
      const xEst = sampleX(mid);
      const err = xEst - clampedX;
      if (Math.abs(err) < 1e-7) {
        t = mid;
        break;
      }
      if (err < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
      t = mid;
    }
  }

  return sampleY(t);
}

/**
 * Evaluates a keyframe track at `timeSec`.
 * - Returns `defaultValue` when no finite keyframes exist.
 * - Clamps to the first keyframe value before the first keyframe and to the
 *   last keyframe value after the last keyframe.
 * - Supports `linear`, `ease-in`, `ease-out`, `ease-in-out`, `hold` (step),
 *   and custom `cubic-bezier` curves via `handleOut` / `handleIn`.
 */
export function evaluateKeyframeTrack(
  keyframes: readonly KeyframePoint[],
  timeSec: number,
  defaultValue = 0,
): number {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    return defaultValue;
  }

  const valid = keyframes.filter(
    (kf) => Number.isFinite(kf.timeSec) && Number.isFinite(kf.value),
  );
  if (valid.length === 0) {
    return defaultValue;
  }

  if (valid.length === 1) {
    return valid[0].value;
  }

  const sorted = [...valid].sort((a, b) => a.timeSec - b.timeSec || a.id.localeCompare(b.id));
  const queryTime = Number.isFinite(timeSec) ? timeSec : sorted[0].timeSec;

  if (queryTime <= sorted[0].timeSec) {
    return sorted[0].value;
  }
  const last = sorted[sorted.length - 1];
  if (queryTime >= last.timeSec) {
    return last.value;
  }

  // Binary search for smallest hi in [1, sorted.length - 1] with sorted[hi].timeSec >= queryTime
  let lo = 1;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid].timeSec < queryTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const prev = sorted[lo - 1];
  const next = sorted[lo];

  if (queryTime >= next.timeSec) {
    return next.value;
  }

  const span = next.timeSec - prev.timeSec;
  if (span <= 0) {
    return prev.value;
  }

  if (prev.easing === 'hold') {
    return prev.value;
  }

  const u = (queryTime - prev.timeSec) / span;
  if (prev.easing === 'linear') {
    return prev.value + (next.value - prev.value) * u;
  }

  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;

  if (prev.easing === 'cubic-bezier') {
    const outHandle = prev.handleOut ?? [DEFAULT_CUBIC_BEZIER[0], DEFAULT_CUBIC_BEZIER[1]];
    const inHandle = next.handleIn ?? prev.handleIn ?? [DEFAULT_CUBIC_BEZIER[2], DEFAULT_CUBIC_BEZIER[3]];
    x1 = outHandle[0];
    y1 = outHandle[1];
    x2 = inHandle[0];
    y2 = inHandle[1];
  } else {
    const pts = EASING_CONTROL_POINTS.get(prev.easing) ?? DEFAULT_CUBIC_BEZIER;
    x1 = pts[0];
    y1 = pts[1];
    x2 = pts[2];
    y2 = pts[3];
  }

  const eased = evaluateCubicBezierY(u, x1, y1, x2, y2);
  return prev.value + (next.value - prev.value) * eased;
}

/**
 * Samples a keyframe curve uniformly between `startSec` and `endSec` into
 * `steps + 1` points (`{ t, value }[]`) ready for SVG polyline rendering.
 */
export function sampleKeyframeCurve(
  keyframes: readonly KeyframePoint[],
  startSec: number,
  endSec: number,
  steps = 64,
  defaultValue = 0,
): SampledCurvePoint[] {
  const safeSteps = Number.isFinite(steps) ? Math.max(2, Math.min(1024, Math.floor(steps))) : 64;
  const safeStart = Number.isFinite(startSec) ? startSec : 0;
  const safeEnd = Number.isFinite(endSec) ? endSec : safeStart;

  if (safeEnd <= safeStart) {
    const value = evaluateKeyframeTrack(keyframes, safeStart, defaultValue);
    return [
      { t: safeStart, value },
      { t: safeStart, value },
    ];
  }

  const points: SampledCurvePoint[] = [];
  const span = safeEnd - safeStart;
  for (let i = 0; i <= safeSteps; i += 1) {
    const t = safeStart + (span * i) / safeSteps;
    points.push({
      t,
      value: evaluateKeyframeTrack(keyframes, t, defaultValue),
    });
  }
  return points;
}

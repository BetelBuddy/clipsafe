/**
 * Pure, zero-dependency, 100% browser-side Speed Ramp / Retiming Curves Engine.
 *
 * Evaluates smoothstep/linear speed curves, numerically integrates timeline
 * time into source media timestamps via the trapezoidal rule, and solves
 * retimed timeline durations for variable-speed clips.
 */

export type SpeedRampEasing = 'linear' | 'smooth';

export interface SpeedRampPoint {
  timeSeconds: number;
  speed: number;
  easing?: SpeedRampEasing;
}

export type SpeedRampPresetId =
  | 'hero-slow-mo'
  | 'flash-cut'
  | 'montage-ramp'
  | 'bullet-time';

export interface SpeedRampPreset {
  readonly id: SpeedRampPresetId;
  readonly label: string;
  readonly description: string;
  readonly points: readonly SpeedRampPoint[];
}

export const MIN_RAMP_SPEED = 0.1;
export const MAX_RAMP_SPEED = 8.0;

/** Curated Pro-NLE speed ramp presets (normalized over a 4-second reference span). */
export const SPEED_RAMP_PRESETS: readonly SpeedRampPreset[] = Object.freeze([
  Object.freeze({
    id: 'hero-slow-mo',
    label: 'Hero Slow-Mo',
    description: '1x entry smoothly dipping into dramatic 0.25x slow motion, then ramping back to 1x.',
    points: Object.freeze([
      Object.freeze({ timeSeconds: 0, speed: 1, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 1, speed: 0.25, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 3, speed: 0.25, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 4, speed: 1, easing: 'smooth' as const }),
    ]),
  }),
  Object.freeze({
    id: 'flash-cut',
    label: 'Flash Cut',
    description: '1x entry surging into a punchy 4x speed burst before settling back to 1x.',
    points: Object.freeze([
      Object.freeze({ timeSeconds: 0, speed: 1, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 1.2, speed: 4, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 2.8, speed: 4, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 4, speed: 1, easing: 'smooth' as const }),
    ]),
  }),
  Object.freeze({
    id: 'montage-ramp',
    label: 'Montage Ramp',
    description: 'Energetic 2.5x intro dropping into a 0.4x highlight hold and exiting at 2x.',
    points: Object.freeze([
      Object.freeze({ timeSeconds: 0, speed: 2.5, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 1.5, speed: 0.4, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 2.8, speed: 0.4, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 4, speed: 2, easing: 'smooth' as const }),
    ]),
  }),
  Object.freeze({
    id: 'bullet-time',
    label: 'Bullet Time',
    description: '1x motion gliding into an ultra-slow 0.15x freeze-like pan before returning to 1x.',
    points: Object.freeze([
      Object.freeze({ timeSeconds: 0, speed: 1, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 0.8, speed: 0.15, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 3.2, speed: 0.15, easing: 'smooth' as const }),
      Object.freeze({ timeSeconds: 4, speed: 1, easing: 'smooth' as const }),
    ]),
  }),
]);

export const SPEED_RAMP_PRESET_MAP: ReadonlyMap<string, SpeedRampPreset> = new Map(
  SPEED_RAMP_PRESETS.map((preset) => [preset.id, preset]),
);

export function getSpeedRampPreset(id: string): SpeedRampPreset | undefined {
  return SPEED_RAMP_PRESET_MAP.get(id);
}

/** Clamps a speed multiplier safely into [0.1, 8.0], defaulting to 1 on non-finite input. */
export function clampRampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  return Math.max(MIN_RAMP_SPEED, Math.min(MAX_RAMP_SPEED, speed));
}

/**
 * Normalizes speed ramp control points: filters invalid entries, clamps speeds
 * to [0.1, 8.0], sorts ascending by `timeSeconds`, and deduplicates identical timestamps.
 */
export function normalizeSpeedRampPoints(points: readonly SpeedRampPoint[]): SpeedRampPoint[] {
  if (!Array.isArray(points) || points.length === 0) return [];

  const valid: SpeedRampPoint[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt || !Number.isFinite(pt.timeSeconds) || !Number.isFinite(pt.speed)) continue;
    valid.push({
      timeSeconds: Math.max(0, pt.timeSeconds),
      speed: clampRampSpeed(pt.speed),
      easing: pt.easing === 'linear' ? 'linear' : 'smooth',
    });
  }

  if (valid.length === 0) return [];
  valid.sort((a, b) => a.timeSeconds - b.timeSeconds);

  const deduped: SpeedRampPoint[] = [];
  for (let i = 0; i < valid.length; i += 1) {
    const curr = valid[i];
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(curr.timeSeconds - prev.timeSeconds) <= 1e-6) {
      deduped[deduped.length - 1] = curr;
    } else {
      deduped.push(curr);
    }
  }
  return deduped;
}

function evaluateNormalizedSpeed(sorted: readonly SpeedRampPoint[], timeSeconds: number): number {
  if (sorted.length === 0) return 1;
  const first = sorted[0];
  if (timeSeconds <= first.timeSeconds) return first.speed;

  const last = sorted[sorted.length - 1];
  if (timeSeconds >= last.timeSeconds) return last.speed;

  // Binary search for bracketing segment [lo, lo + 1]
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].timeSeconds <= timeSeconds) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const p0 = sorted[lo];
  const p1 = sorted[hi];
  const span = p1.timeSeconds - p0.timeSeconds;
  if (span <= 1e-9) return p1.speed;

  const u = Math.max(0, Math.min(1, (timeSeconds - p0.timeSeconds) / span));
  const t = p0.easing === 'linear' ? u : u * u * (3 - 2 * u);
  return clampRampSpeed(p0.speed + (p1.speed - p0.speed) * t);
}

/**
 * Evaluates the speed multiplier at `timeSeconds`, clamped to `[0.1, 8.0]`,
 * using smoothstep (default) or linear interpolation. Returns `1` on empty points.
 */
export function evaluateSpeedAtTime(
  points: readonly SpeedRampPoint[],
  timeSeconds: number,
): number {
  if (!Number.isFinite(timeSeconds)) return 1;
  const sorted = normalizeSpeedRampPoints(points);
  if (sorted.length === 0) return 1;
  return evaluateNormalizedSpeed(sorted, timeSeconds);
}

function integrateNormalized(
  sorted: readonly SpeedRampPoint[],
  timelineSeconds: number,
  steps: number,
): number {
  const dt = timelineSeconds / steps;
  let sum = 0;
  let prevSpeed = evaluateNormalizedSpeed(sorted, 0);
  for (let i = 1; i <= steps; i += 1) {
    const t = i === steps ? timelineSeconds : i * dt;
    const currSpeed = evaluateNormalizedSpeed(sorted, t);
    sum += 0.5 * (prevSpeed + currSpeed) * dt;
    prevSpeed = currSpeed;
  }
  return Math.max(0, sum);
}

/**
 * Numerically integrates the speed curve from `0` to `timelineSeconds` using
 * the trapezoidal rule so playback and export know the exact source media
 * timestamp for any timeline offset (`>= 0`, finite-safe).
 */
export function mapTimelineToSourceTime(
  points: readonly SpeedRampPoint[],
  timelineSeconds: number,
  steps = 128,
): number {
  if (!Number.isFinite(timelineSeconds) || timelineSeconds <= 0) return 0;
  const sorted = normalizeSpeedRampPoints(points);
  if (sorted.length === 0) return timelineSeconds;

  const safeSteps = Number.isFinite(steps)
    ? Math.max(1, Math.min(4096, Math.round(steps)))
    : 128;
  return integrateNormalized(sorted, timelineSeconds, safeSteps);
}

/**
 * Computes the effective timeline clip duration required to consume
 * `sourceDurationSeconds` of source media under the given speed ramp curve.
 */
export function computeRetimedDuration(
  sourceDurationSeconds: number,
  points: readonly SpeedRampPoint[],
): number {
  if (!Number.isFinite(sourceDurationSeconds) || sourceDurationSeconds <= 0) return 0;
  const sorted = normalizeSpeedRampPoints(points);
  if (sorted.length === 0) return sourceDurationSeconds;

  // Since speed is strictly clamped to [MIN_RAMP_SPEED, MAX_RAMP_SPEED],
  // sourceTime(T) is strictly monotonically increasing on [lo, hi].
  let lo = sourceDurationSeconds / MAX_RAMP_SPEED;
  let hi = sourceDurationSeconds / MIN_RAMP_SPEED;

  for (let iter = 0; iter < 48; iter += 1) {
    const mid = 0.5 * (lo + hi);
    const sourceAtMid = integrateNormalized(sorted, mid, 128);
    if (sourceAtMid < sourceDurationSeconds) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const result = 0.5 * (lo + hi);
  return Math.round(result * 10000) / 10000;
}

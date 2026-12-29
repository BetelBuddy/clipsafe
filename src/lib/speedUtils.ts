/**
 * Pure, zero-dependency speed & audio tempo helpers for the Pro NLE timeline,
 * FFmpeg.wasm export pipeline, and standalone Speed Change tool.
 */

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const DEFAULT_SPEED = 1;
export const MIN_CLIP_DURATION = 0.1;

export const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4] as const;
export type SpeedPreset = (typeof SPEED_PRESETS)[number];

const MAX_ATEMPO_STAGES = 16;

/**
 * Clamp a playback speed to [min, max] (default [0.25, 4]).
 * Returns 1 for non-numeric, non-finite, or non-positive values.
 */
export function clampSpeed(
  speed: unknown,
  min: number = MIN_SPEED,
  max: number = MAX_SPEED,
): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0) {
    return DEFAULT_SPEED;
  }
  const safeMin = Number.isFinite(min) && min > 0 ? min : MIN_SPEED;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : MAX_SPEED;
  return Math.min(safeMax, Math.max(safeMin, speed));
}

/**
 * Recalculate timeline clip duration proportionally when playback speed changes:
 * `(currentDuration * currentSpeed) / nextSpeed`, clamped safely to >= 0.1s.
 */
export function calculateRescaledClipDuration(
  currentDuration: number,
  currentSpeed: number,
  nextSpeed: number,
): number {
  if (!Number.isFinite(currentDuration) || currentDuration <= 0) {
    return MIN_CLIP_DURATION;
  }
  const safeCurrentSpeed = clampSpeed(currentSpeed);
  const safeNextSpeed = clampSpeed(nextSpeed);
  const rescaled = (currentDuration * safeCurrentSpeed) / safeNextSpeed;
  if (!Number.isFinite(rescaled)) {
    return MIN_CLIP_DURATION;
  }
  return Math.max(MIN_CLIP_DURATION, Number(rescaled.toFixed(3)));
}

/**
 * Build a valid FFmpeg `atempo` filter chain where every stage stays within [0.5, 2.0].
 * Returns an empty string for normal 1x playback speed.
 *
 * Examples:
 * - `0.25` -> `'atempo=0.5,atempo=0.5000'`
 * - `0.5`  -> `'atempo=0.5000'`
 * - `1`    -> `''`
 * - `2`    -> `'atempo=2.0000'`
 * - `4`    -> `'atempo=2.0,atempo=2.0000'`
 */
export function buildAtempoFilterChain(
  speed: number,
  options?: { min?: number; max?: number },
): string {
  const safeSpeed = clampSpeed(speed, options?.min ?? MIN_SPEED, options?.max ?? MAX_SPEED);
  if (Math.abs(safeSpeed - 1) < 1e-6) {
    return '';
  }

  const stages: string[] = [];
  let remaining = safeSpeed;
  let iterations = 0;

  while (remaining > 2.0 && iterations < MAX_ATEMPO_STAGES) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
    iterations++;
  }

  while (remaining < 0.5 && iterations < MAX_ATEMPO_STAGES) {
    stages.push('atempo=0.5');
    remaining *= 2.0;
    iterations++;
  }

  if (Math.abs(remaining - 1.0) > 1e-6) {
    stages.push(`atempo=${remaining.toFixed(4)}`);
  }

  return stages.join(',');
}

/**
 * Format a compact duration label like `0:15`, `1:30`, or `1:05:00` for live status readouts.
 */
export function formatCompactDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

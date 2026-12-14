export const MIN_CLIP_SPEED = 0.25;
export const MAX_CLIP_SPEED = 4.0;
export const DEFAULT_CLIP_SPEED = 1;

/**
 * Sanitize and clamp a clip playback speed to the safe finite range [0.25, 4.0].
 * Returns 1 (normal playback speed) for non-numeric, non-finite, or non-positive values.
 */
export function clampClipSpeed(speed: unknown): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0) {
    return DEFAULT_CLIP_SPEED;
  }
  return Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, speed));
}

/**
 * Pure timeline navigation helpers for jumping between clip edit boundaries.
 *
 * Zero React/DOM dependencies — safe for unit testing and tree-shaking.
 */

export interface TimelineClipBounds {
  startOnTimeline: number;
  duration: number;
}

export const CLIP_BOUNDARY_EPSILON = 0.005;

/**
 * Collect all unique finite clip edit boundaries (`startOnTimeline` and
 * `startOnTimeline + duration`) plus `0` and `duration`, sorted ascending.
 */
export function collectClipBoundaryTimes(
  clips: readonly TimelineClipBounds[] | Record<string, TimelineClipBounds>,
  duration: number,
): number[] {
  const points = new Set<number>();
  points.add(0);

  if (Number.isFinite(duration) && duration > 0) {
    points.add(duration);
  }

  const clipList = Array.isArray(clips) ? clips : Object.values(clips ?? {});
  for (const clip of clipList) {
    if (!clip) continue;
    const start = Number.isFinite(clip.startOnTimeline) ? Math.max(0, clip.startOnTimeline) : null;
    if (start !== null) {
      points.add(start);
      if (Number.isFinite(clip.duration) && clip.duration > 0) {
        points.add(Math.max(0, start + clip.duration));
      }
    }
  }

  return Array.from(points).sort((a, b) => a - b);
}

/**
 * Find the nearest strictly earlier (`< currentTime - 0.005`) or strictly later
 * (`> currentTime + 0.005`) clip edit boundary across all clips plus `0` and `duration`.
 * Returns `null` when no boundary exists in the requested direction.
 */
export function findAdjacentClipBoundaryTime(
  clips: readonly TimelineClipBounds[] | Record<string, TimelineClipBounds>,
  currentTime: number,
  direction: 'prev' | 'next',
  duration: number,
): number | null {
  const boundaries = collectClipBoundaryTimes(clips, duration);
  if (boundaries.length === 0) return null;

  const safeCurrent = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;

  if (direction === 'next') {
    for (const point of boundaries) {
      if (point > safeCurrent + CLIP_BOUNDARY_EPSILON) {
        return point;
      }
    }
    return null;
  }

  for (let i = boundaries.length - 1; i >= 0; i--) {
    if (boundaries[i] < safeCurrent - CLIP_BOUNDARY_EPSILON) {
      return boundaries[i];
    }
  }
  return null;
}

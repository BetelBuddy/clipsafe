/**
 * Virtualized O(visible) giant-project timeline engine.
 *
 * Designed to handle 1,000+ clips and multi-hour sequences at 60/120fps
 * with zero DOM bloat, adaptive SMPTE ruler ticks, and fast magnetic snapping.
 */

export interface VisibleTimeWindow {
  startTimeSec: number;
  endTimeSec: number;
  totalVisibleSec: number;
}

export interface VirtualClipInput {
  id: string;
  startOnTimeline: number;
  duration: number;
}

export interface FilterVisibleClipsResult<T extends VirtualClipInput> {
  visible: T[];
  totalClips: number;
  renderedClips: number;
  culledClips: number;
}

export type SnapGuideSource = 'clip-edge' | 'playhead' | 'marker' | null;

export interface SnapPointResult {
  snappedTimeSec: number;
  guideTimeSec: number | null;
  guideSource: SnapGuideSource;
}

export interface RulerTick {
  timeSec: number;
  isMajor: boolean;
  label: string;
}

function sanitizeNonNegative(value: number, fallback = 0): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Computes the visible timeline window in seconds including horizontal overscan.
 */
export function computeVisibleTimeWindow(
  scrollLeftPx: number,
  viewportWidthPx: number,
  pixelsPerSecond: number,
  overscanPx = 320,
): VisibleTimeWindow {
  const safeZoom = Number.isFinite(pixelsPerSecond) && pixelsPerSecond > 0 ? pixelsPerSecond : 1;
  const safeScroll = sanitizeNonNegative(scrollLeftPx, 0);
  const safeViewport = sanitizeNonNegative(viewportWidthPx, 0);
  const safeOverscan = sanitizeNonNegative(overscanPx, 0);

  const startTimeSec = Math.max(0, (safeScroll - safeOverscan) / safeZoom);
  const endTimeSec = Math.max(startTimeSec, (safeScroll + safeViewport + safeOverscan) / safeZoom);
  const totalVisibleSec = Math.max(0, endTimeSec - startTimeSec);

  return {
    startTimeSec: Number(startTimeSec.toFixed(4)),
    endTimeSec: Number(endTimeSec.toFixed(4)),
    totalVisibleSec: Number(totalVisibleSec.toFixed(4)),
  };
}

/**
 * Viewport-culls clips to only those intersecting `[window.startTimeSec, window.endTimeSec]`.
 * Preserves input order and returns summary culling metrics.
 */
export function filterVisibleClips<T extends VirtualClipInput>(
  clips: readonly T[],
  window: VisibleTimeWindow,
): FilterVisibleClipsResult<T> {
  const totalClips = clips.length;
  if (totalClips === 0) {
    return {
      visible: [],
      totalClips: 0,
      renderedClips: 0,
      culledClips: 0,
    };
  }

  const startSec = sanitizeNonNegative(window.startTimeSec, 0);
  const endSec = Math.max(startSec, sanitizeNonNegative(window.endTimeSec, startSec));
  const visible: T[] = [];

  for (let i = 0; i < totalClips; i++) {
    const clip = clips[i];
    const clipStart = sanitizeNonNegative(clip.startOnTimeline, 0);
    const clipDur = sanitizeNonNegative(clip.duration, 0);
    const clipEnd = clipStart + clipDur;
    if (clipEnd >= startSec && clipStart <= endSec) {
      visible.push(clip);
    }
  }

  const renderedClips = visible.length;
  return {
    visible,
    totalClips,
    renderedClips,
    culledClips: totalClips - renderedClips,
  };
}

/**
 * Fast magnetic snap-guide solver.
 *
 * When `targetTimeSec` is provided, snaps `targetTimeSec` to the nearest playhead,
 * marker, or other clip edge within `thresholdSec`. When omitted, snaps `playheadSec`
 * against markers and clip edges.
 */
export function computeSnapPoints(
  clips: readonly VirtualClipInput[],
  playheadSec: number,
  markers: readonly number[],
  activeClipId: string | null,
  thresholdSec: number,
  targetTimeSec?: number,
): SnapPointResult {
  const hasExplicitTarget = typeof targetTimeSec === 'number' && Number.isFinite(targetTimeSec);
  const target = hasExplicitTarget ? Math.max(0, targetTimeSec) : sanitizeNonNegative(playheadSec, 0);
  const safeThreshold = Number.isFinite(thresholdSec) && thresholdSec > 0 ? thresholdSec : 0;

  if (safeThreshold <= 0) {
    return {
      snappedTimeSec: target,
      guideTimeSec: null,
      guideSource: null,
    };
  }

  const best: {
    time: number | null;
    dist: number;
    source: SnapGuideSource;
    priority: number;
  } = {
    time: null,
    dist: safeThreshold + 1e-9,
    source: null,
    priority: 99,
  };

  // Lower priority number wins on exact distance ties: playhead (0) < marker (1) < clip-edge (2)
  const consider = (candidateTime: number, source: Exclude<SnapGuideSource, null>, priority: number) => {
    if (!Number.isFinite(candidateTime) || candidateTime < 0) return;
    const dist = Math.abs(candidateTime - target);
    if (dist > safeThreshold + 1e-9) return;
    if (
      dist < best.dist - 1e-9 ||
      (Math.abs(dist - best.dist) <= 1e-9 &&
        (priority < best.priority || (priority === best.priority && (best.time === null || candidateTime < best.time))))
    ) {
      best.dist = dist;
      best.time = candidateTime;
      best.source = source;
      best.priority = priority;
    }
  };

  if (hasExplicitTarget && Number.isFinite(playheadSec) && playheadSec >= 0) {
    consider(playheadSec, 'playhead', 0);
  }

  for (let i = 0; i < markers.length; i++) {
    consider(markers[i], 'marker', 1);
  }

  // Timeline origin is always a gentle clip-edge snap anchor
  consider(0, 'clip-edge', 2);

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (activeClipId !== null && clip.id === activeClipId) continue;
    const start = sanitizeNonNegative(clip.startOnTimeline, 0);
    const dur = sanitizeNonNegative(clip.duration, 0);
    consider(start, 'clip-edge', 2);
    consider(start + dur, 'clip-edge', 2);
  }

  if (best.time === null || best.source === null) {
    return {
      snappedTimeSec: target,
      guideTimeSec: null,
      guideSource: null,
    };
  }

  const rounded = Number(best.time.toFixed(4));
  return {
    snappedTimeSec: rounded,
    guideTimeSec: rounded,
    guideSource: best.source,
  };
}

/**
 * Formats seconds into SMPTE non-drop-frame timecode (`HH:MM:SS:FF`).
 */
export function formatSmpteTimecode(seconds: number, fps = 30): string {
  const safeFps = Number.isFinite(fps) && fps >= 1 ? Math.round(fps) : 30;
  const clamped = sanitizeNonNegative(seconds, 0);
  const totalFrames = Math.round(clamped * safeFps);
  const frames = totalFrames % safeFps;
  const totalSeconds = Math.floor(totalFrames / safeFps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(mins).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')}:` +
    `${String(frames).padStart(2, '0')}`
  );
}

interface RulerStepSpec {
  majorSec: number;
  subdivisions: number;
}

const RULER_STEP_LADDER: readonly RulerStepSpec[] = [
  { majorSec: 0.25, subdivisions: 5 },
  { majorSec: 0.5, subdivisions: 5 },
  { majorSec: 1, subdivisions: 5 },
  { majorSec: 2, subdivisions: 4 },
  { majorSec: 5, subdivisions: 5 },
  { majorSec: 10, subdivisions: 5 },
  { majorSec: 15, subdivisions: 3 },
  { majorSec: 30, subdivisions: 6 },
  { majorSec: 60, subdivisions: 4 },
  { majorSec: 120, subdivisions: 4 },
  { majorSec: 300, subdivisions: 5 },
  { majorSec: 600, subdivisions: 6 },
  { majorSec: 1800, subdivisions: 6 },
  { majorSec: 3600, subdivisions: 6 },
];

const MIN_MAJOR_TICK_PX = 96;
const MAX_GENERATED_TICKS = 600;

/**
 * Generates adaptive visible-only SMPTE ruler ticks (`HH:MM:SS:FF`) for any zoom level,
 * from frame-level inspection up to 4+ hour timelines.
 */
export function computeRulerTicks(
  window: VisibleTimeWindow,
  pixelsPerSecond: number,
  fps = 30,
): RulerTick[] {
  const safeZoom = Number.isFinite(pixelsPerSecond) && pixelsPerSecond > 0 ? pixelsPerSecond : 1;
  const startSec = sanitizeNonNegative(window.startTimeSec, 0);
  const endSec = Math.max(startSec, sanitizeNonNegative(window.endTimeSec, startSec));
  if (endSec <= startSec) {
    return [
      {
        timeSec: Number(startSec.toFixed(4)),
        isMajor: true,
        label: formatSmpteTimecode(startSec, fps),
      },
    ];
  }

  let chosen = RULER_STEP_LADDER[RULER_STEP_LADDER.length - 1];
  for (let i = 0; i < RULER_STEP_LADDER.length; i++) {
    const candidate = RULER_STEP_LADDER[i];
    if (candidate.majorSec * safeZoom >= MIN_MAJOR_TICK_PX) {
      chosen = candidate;
      break;
    }
  }

  const minorSec = chosen.majorSec / chosen.subdivisions;
  const firstIndex = Math.max(0, Math.floor(startSec / minorSec));
  const lastIndex = Math.ceil(endSec / minorSec);
  const spanCount = lastIndex - firstIndex + 1;
  const indexStride = spanCount > MAX_GENERATED_TICKS ? Math.ceil(spanCount / MAX_GENERATED_TICKS) : 1;

  const ticks: RulerTick[] = [];
  for (let idx = firstIndex; idx <= lastIndex; idx += indexStride) {
    const timeSec = Number((idx * minorSec).toFixed(4));
    if (timeSec < startSec - 1e-6 || timeSec > endSec + 1e-6) continue;
    const isMajor = idx % chosen.subdivisions === 0;
    ticks.push({
      timeSec,
      isMajor,
      label: isMajor ? formatSmpteTimecode(timeSec, fps) : '',
    });
  }

  return ticks;
}

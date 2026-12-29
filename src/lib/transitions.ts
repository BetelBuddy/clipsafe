/**
 * Canonical clip transition definitions, duration clamping, and FFmpeg xfade mappings.
 * Leaf module with zero store runtime dependencies.
 */

export type TransitionType =
  | 'dissolve'
  | 'fade-black'
  | 'fade-white'
  | 'wipe-left'
  | 'wipe-right'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'zoom-out'
  | 'circle-open';

export interface TransitionPreset {
  id: TransitionType;
  label: string;
  xfade: string;
}

export const DEFAULT_TRANSITION_DURATION = 0.5;
export const MIN_TRANSITION_DURATION = 0.1;
export const TRANSITION_DURATION_PRESETS = [0.3, 0.5, 1.0, 1.5] as const;

export interface TrackClipTransitionLike {
  id: string;
  trackId: string;
  type?: string;
  startOnTimeline: number;
  duration: number;
  transitionIn?: string;
  transitionOut?: string;
  transitionDuration?: number;
}

export interface TrackClipTransitionUpdate {
  clipId: string;
  transitionIn: string | undefined;
  transitionOut: string | undefined;
  transitionDuration: number | undefined;
}

/**
 * Pure helper to compute valid transition updates across all applicable (non-audio) clips on a track.
 * - Skips clips on other tracks and audio-only clips (where visual transitions do not apply).
 * - Clamps duration safely against each clip's duration and adjacent clip durations on the track.
 * - Clears transitions when `transitionType` normalizes to `undefined` (e.g. `'none'`).
 * - Returns only clips whose transition fields actually change.
 */
export function computeTrackTransitionUpdates(
  clips: readonly TrackClipTransitionLike[],
  trackId: string,
  transitionType: TransitionType | 'none' | string | undefined,
  requestedDuration?: number,
): TrackClipTransitionUpdate[] {
  const normalized = normalizeTransitionType(transitionType);
  const trackClips = clips
    .filter((c) => c.trackId === trackId && c.type !== 'audio')
    .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));

  const updates: TrackClipTransitionUpdate[] = [];

  for (let i = 0; i < trackClips.length; i++) {
    const clip = trackClips[i];
    if (!normalized) {
      if (clip.transitionIn || clip.transitionOut || clip.transitionDuration !== undefined) {
        updates.push({
          clipId: clip.id,
          transitionIn: undefined,
          transitionOut: undefined,
          transitionDuration: undefined,
        });
      }
      continue;
    }

    const prevClip = i > 0 ? trackClips[i - 1] : undefined;
    const nextClip = i < trackClips.length - 1 ? trackClips[i + 1] : undefined;
    let limitingAdjacentDuration: number | undefined;
    if (prevClip && nextClip) {
      limitingAdjacentDuration = Math.min(prevClip.duration, nextClip.duration);
    } else if (prevClip) {
      limitingAdjacentDuration = prevClip.duration;
    } else if (nextClip) {
      limitingAdjacentDuration = nextClip.duration;
    }

    const desired = requestedDuration ?? clip.transitionDuration ?? DEFAULT_TRANSITION_DURATION;
    const clampedDuration = clampTransitionDuration(clip.duration, limitingAdjacentDuration, desired);
    if (clampedDuration <= 0) continue;

    const alreadyMatches =
      normalizeTransitionType(clip.transitionIn) === normalized &&
      normalizeTransitionType(clip.transitionOut) === normalized &&
      clip.transitionDuration !== undefined &&
      Math.abs(clip.transitionDuration - clampedDuration) < 0.001;

    if (!alreadyMatches) {
      updates.push({
        clipId: clip.id,
        transitionIn: normalized,
        transitionOut: normalized,
        transitionDuration: clampedDuration,
      });
    }
  }

  return updates;
}

export const TRANSITION_PRESETS: readonly TransitionPreset[] = [
  { id: 'dissolve', label: 'Dissolve', xfade: 'fade' },
  { id: 'fade-black', label: 'Fade Black', xfade: 'fadeblack' },
  { id: 'fade-white', label: 'Fade White', xfade: 'fadewhite' },
  { id: 'wipe-left', label: 'Wipe Left', xfade: 'wipeleft' },
  { id: 'wipe-right', label: 'Wipe Right', xfade: 'wiperight' },
  { id: 'slide-left', label: 'Slide Left', xfade: 'slideleft' },
  { id: 'slide-right', label: 'Slide Right', xfade: 'slideright' },
  { id: 'slide-up', label: 'Slide Up', xfade: 'slideup' },
  { id: 'slide-down', label: 'Slide Down', xfade: 'slidedown' },
  { id: 'zoom-in', label: 'Zoom In', xfade: 'zoomin' },
  { id: 'zoom-out', label: 'Zoom Out', xfade: 'squeezeh' },
  { id: 'circle-open', label: 'Circle Open', xfade: 'circleopen' },
];

const XFADE_MAP = new Map<string, string>(
  TRANSITION_PRESETS.map((preset) => [preset.id, preset.xfade]),
);
XFADE_MAP.set('fade', 'fade');
XFADE_MAP.set('crossfade', 'fade');

const LABEL_MAP = new Map<string, string>(
  TRANSITION_PRESETS.map((preset) => [preset.id, preset.label]),
);
LABEL_MAP.set('fade', 'Dissolve');
LABEL_MAP.set('crossfade', 'Dissolve');

/**
 * Normalize an incoming transition string; returns undefined for empty or `'none'`.
 */
export function normalizeTransitionType(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'none') return undefined;
  return trimmed;
}

/**
 * Resolve an editor transition ID to a safe FFmpeg `xfade` transition name.
 */
export function resolveXfadeTransition(transition?: string | null): string {
  const normalized = normalizeTransitionType(transition);
  if (!normalized) return 'fade';
  return XFADE_MAP.get(normalized) ?? 'fade';
}

/**
 * Resolve a human-readable label for a transition ID.
 */
export function getTransitionLabel(transition?: string | null): string {
  const normalized = normalizeTransitionType(transition);
  if (!normalized) return 'None';
  return LABEL_MAP.get(normalized) ?? normalized;
}

/**
 * Clamp a transition duration so it never exceeds half the shorter adjacent clip's duration.
 */
export function clampTransitionDuration(
  clipDuration: number,
  adjacentClipDuration?: number,
  requestedDuration: number = DEFAULT_TRANSITION_DURATION,
): number {
  const safeClipDur = Number.isFinite(clipDuration) && clipDuration > 0 ? clipDuration : 0;
  const safeAdjDur =
    adjacentClipDuration !== undefined && Number.isFinite(adjacentClipDuration) && adjacentClipDuration > 0
      ? adjacentClipDuration
      : safeClipDur;
  const maxAllowed = Math.min(safeClipDur, safeAdjDur) / 2;
  if (maxAllowed <= 0) return 0;

  const requested =
    Number.isFinite(requestedDuration) && requestedDuration > 0
      ? requestedDuration
      : DEFAULT_TRANSITION_DURATION;

  const minAllowed = Math.min(MIN_TRANSITION_DURATION, maxAllowed);
  const clamped = Math.max(minAllowed, Math.min(maxAllowed, requested));
  return Number(clamped.toFixed(3));
}

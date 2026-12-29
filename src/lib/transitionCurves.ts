/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean Multi-Track Transition &
 * Crossfade Curve Presets Engine.
 *
 * Uses explicit typed properties and ReadonlyMap lookups (zero dynamic bracket
 * indexing), zero regexes, and finite numeric bounds clamping throughout.
 */

export type TransitionCurveType = 'linear' | 'equal-power' | 's-curve' | 'dip-to-black';

export type TransitionPresetId =
  | 'film-dissolve'
  | 'constant-power-audio'
  | 'dip-to-black'
  | 'fast-cut-blend';

export interface TransitionPreset {
  readonly id: TransitionPresetId;
  readonly label: string;
  readonly curve: TransitionCurveType;
  readonly durationSec: number;
  readonly audioCurve: TransitionCurveType;
  readonly transitionType: 'dissolve' | 'fade-black';
  readonly description: string;
}

export interface TransitionWeights {
  readonly outgoingWeight: number;
  readonly incomingWeight: number;
  readonly blackDipOpacity: number;
}

export interface TransitionPlanClip {
  readonly id: string;
  readonly name?: string;
  readonly startTime: number;
  readonly duration: number;
}

export interface TransitionPlanTrack {
  readonly id: string;
  readonly label?: string;
  readonly locked?: boolean;
  readonly clips: readonly TransitionPlanClip[];
}

export interface AdjacentTransitionPlanOptions {
  readonly toleranceSec?: number;
  readonly minClipDurationSec?: number;
  readonly durationOverrideSec?: number;
  readonly respectLockedTracks?: boolean;
}

export interface PlannedAdjacentTransition {
  readonly trackId: string;
  readonly outgoingClipId: string;
  readonly incomingClipId: string;
  readonly cutTimeSec: number;
  readonly presetId: TransitionPresetId;
  readonly curve: TransitionCurveType;
  readonly audioCurve: TransitionCurveType;
  readonly transitionType: 'dissolve' | 'fade-black';
  readonly durationSec: number;
  readonly clamped: boolean;
}

export interface AdjacentTransitionPlan {
  readonly presetId: TransitionPresetId;
  readonly transitions: readonly PlannedAdjacentTransition[];
  readonly appliedCount: number;
  readonly skippedShortCount: number;
  readonly skippedLockedTrackIds: readonly string[];
  readonly summary: string;
}

export const DEFAULT_ADJACENT_TOLERANCE_SEC = 0.05;
export const DEFAULT_MIN_TRANSITION_CLIP_DURATION_SEC = 0.1;

const MAX_REASONABLE_TIME_SEC = 359_999.999; // 99:59:59.999
const FLOAT_ZERO_EPSILON = 1e-12;

export const TRANSITION_PRESETS: readonly TransitionPreset[] = Object.freeze([
  Object.freeze({
    id: 'film-dissolve',
    label: 'Film Dissolve',
    curve: 's-curve',
    durationSec: 0.75,
    audioCurve: 'equal-power',
    transitionType: 'dissolve',
    description: 'Smooth S-curve optical film dissolve (0.75s) with equal-power audio crossfade.',
  }),
  Object.freeze({
    id: 'constant-power-audio',
    label: 'Constant-Power Audio',
    curve: 'equal-power',
    durationSec: 0.5,
    audioCurve: 'equal-power',
    transitionType: 'dissolve',
    description: 'Zero-dip constant-power audio/video crossfade (0.5s) keeping perceived loudness steady.',
  }),
  Object.freeze({
    id: 'dip-to-black',
    label: 'Dip to Black',
    curve: 'dip-to-black',
    durationSec: 1.0,
    audioCurve: 'equal-power',
    transitionType: 'fade-black',
    description: 'Cinematic scene break fading outgoing clip to black and incoming clip from black (1.0s).',
  }),
  Object.freeze({
    id: 'fast-cut-blend',
    label: 'Fast Cut Blend',
    curve: 'linear',
    durationSec: 0.2,
    audioCurve: 'linear',
    transitionType: 'dissolve',
    description: 'Snappy 0.2s linear micro-dissolve that softens jump cuts without slowing pacing.',
  }),
]);

export const TRANSITION_PRESET_MAP: ReadonlyMap<TransitionPresetId, TransitionPreset> = new Map(
  TRANSITION_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Safely resolves a transition preset by ID using ReadonlyMap lookup.
 */
export function getTransitionPreset(id: string | TransitionPresetId): TransitionPreset | undefined {
  if (typeof id !== 'string') return undefined;
  return TRANSITION_PRESET_MAP.get(id as TransitionPresetId);
}

function roundMillis(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function clampUnitInterval(value: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 0;
  }
  if (!Number.isFinite(value)) {
    return value > 0 ? 1 : 0;
  }
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function snapNearZero(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) < FLOAT_ZERO_EPSILON) {
    return 0;
  }
  return value;
}

function clampNonNegativeTime(seconds: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return 0;
  }
  if (seconds > MAX_REASONABLE_TIME_SEC) {
    return MAX_REASONABLE_TIME_SEC;
  }
  return roundMillis(seconds);
}

function resolveNonNegativeFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function resolvePositiveFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value;
}

/**
 * Evaluates normalized outgoing/incoming weights and black-dip opacity for a
 * transition progress in `[0, 1]` (clamped safely on NaN, Infinity, or out-of-range inputs).
 */
export function evaluateTransitionWeights(
  progress: number,
  curve: TransitionCurveType,
): TransitionWeights {
  const t = clampUnitInterval(progress);

  switch (curve) {
    case 'equal-power': {
      const angle = (t * Math.PI) / 2;
      return Object.freeze({
        outgoingWeight: snapNearZero(Math.cos(angle)),
        incomingWeight: snapNearZero(Math.sin(angle)),
        blackDipOpacity: 0,
      });
    }
    case 's-curve': {
      const smooth = t * t * (3 - 2 * t);
      return Object.freeze({
        outgoingWeight: snapNearZero(1 - smooth),
        incomingWeight: snapNearZero(smooth),
        blackDipOpacity: 0,
      });
    }
    case 'dip-to-black': {
      if (t <= 0.5) {
        const dip = t * 2;
        return Object.freeze({
          outgoingWeight: snapNearZero(1 - dip),
          incomingWeight: 0,
          blackDipOpacity: snapNearZero(dip),
        });
      }
      const emerge = (t - 0.5) * 2;
      return Object.freeze({
        outgoingWeight: 0,
        incomingWeight: snapNearZero(emerge),
        blackDipOpacity: snapNearZero(1 - emerge),
      });
    }
    case 'linear':
    default: {
      return Object.freeze({
        outgoingWeight: snapNearZero(1 - t),
        incomingWeight: snapNearZero(t),
        blackDipOpacity: 0,
      });
    }
  }
}

interface NormalizedPlanClip {
  readonly id: string;
  readonly startTime: number;
  readonly duration: number;
}

function normalizeAndSortClips(clips: readonly TransitionPlanClip[]): NormalizedPlanClip[] {
  const normalized: NormalizedPlanClip[] = [];
  for (const clip of clips) {
    if (!clip || typeof clip.id !== 'string' || clip.id.length === 0) continue;
    normalized.push({
      id: clip.id,
      startTime: clampNonNegativeTime(clip.startTime),
      duration: clampNonNegativeTime(clip.duration),
    });
  }
  normalized.sort((a, b) => {
    if (a.startTime !== b.startTime) return a.startTime - b.startTime;
    return a.id.localeCompare(b.id);
  });
  return normalized;
}

/**
 * Scans tracks for adjacent touching/near-touching clip pairs on unlocked tracks,
 * clamping each transition duration safely to `<= min(prev.duration, next.duration) / 2`,
 * and returns a deeply frozen immutable transition plan.
 */
export function computeAdjacentTransitionPlan(
  tracks: readonly TransitionPlanTrack[],
  presetId: TransitionPresetId,
  options: AdjacentTransitionPlanOptions = {},
): AdjacentTransitionPlan {
  const preset = getTransitionPreset(presetId) ?? TRANSITION_PRESETS[0];

  if (!Array.isArray(tracks) || tracks.length === 0) {
    return Object.freeze({
      presetId: preset.id,
      transitions: Object.freeze([]),
      appliedCount: 0,
      skippedShortCount: 0,
      skippedLockedTrackIds: Object.freeze([]),
      summary: `0 adjacent cuts ready · ${preset.label} (${preset.curve}, ${preset.durationSec}s)`,
    });
  }

  const toleranceSec = resolveNonNegativeFinite(
    options.toleranceSec,
    DEFAULT_ADJACENT_TOLERANCE_SEC,
  );
  const minClipDurationSec = resolvePositiveFinite(
    options.minClipDurationSec,
    DEFAULT_MIN_TRANSITION_CLIP_DURATION_SEC,
  );
  const requestedDuration = resolvePositiveFinite(
    options.durationOverrideSec,
    preset.durationSec,
  );
  const respectLockedTracks = options.respectLockedTracks !== false;

  const transitions: PlannedAdjacentTransition[] = [];
  const skippedLockedTrackIds: string[] = [];
  let skippedShortCount = 0;

  for (const track of tracks) {
    if (!track || typeof track.id !== 'string' || !Array.isArray(track.clips)) continue;

    if (Boolean(track.locked) && respectLockedTracks) {
      skippedLockedTrackIds.push(track.id);
      continue;
    }

    const sorted = normalizeAndSortClips(track.clips);
    if (sorted.length < 2) continue;

    for (let i = 0; i < sorted.length - 1; i += 1) {
      const prev = sorted[i];
      const next = sorted[i + 1];
      const prevEnd = roundMillis(prev.startTime + prev.duration);
      const cutDelta = Math.abs(next.startTime - prevEnd);

      if (cutDelta > toleranceSec + 1e-6) {
        continue;
      }

      const minPairDuration = Math.min(prev.duration, next.duration);
      const maxSafeDuration = roundMillis(minPairDuration / 2);

      if (minPairDuration < minClipDurationSec || maxSafeDuration <= 0) {
        skippedShortCount += 1;
        continue;
      }

      const clampedDuration = roundMillis(Math.min(requestedDuration, maxSafeDuration));
      const clamped = clampedDuration < roundMillis(requestedDuration) - 0.0005;

      transitions.push(
        Object.freeze({
          trackId: track.id,
          outgoingClipId: prev.id,
          incomingClipId: next.id,
          cutTimeSec: prevEnd,
          presetId: preset.id,
          curve: preset.curve,
          audioCurve: preset.audioCurve,
          transitionType: preset.transitionType,
          durationSec: clampedDuration,
          clamped,
        }),
      );
    }
  }

  const appliedCount = transitions.length;
  const cutLabel = appliedCount === 1 ? 'adjacent cut' : 'adjacent cuts';
  const summary = `${appliedCount} ${cutLabel} ready · ${preset.label} (${preset.curve}, ${preset.durationSec}s)`;

  return Object.freeze({
    presetId: preset.id,
    transitions: Object.freeze(transitions),
    appliedCount,
    skippedShortCount,
    skippedLockedTrackIds: Object.freeze(skippedLockedTrackIds),
    summary,
  });
}

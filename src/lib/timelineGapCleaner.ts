/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean Timeline Gap &
 * Flash-Frame Cleaner + Ripple Close-All-Gaps Engine.
 *
 * Uses explicit typed properties and Map/Set structures (zero dynamic bracket
 * indexing), linear-time sanitization (no ReDoS regexes), and finite numeric
 * bounds validation throughout.
 */

export const DEFAULT_MIN_GAP_SEC = 0.001;
export const DEFAULT_FLASH_FRAME_MAX_SEC = 0.1;

const MAX_REASONABLE_TIME_SEC = 359_999.999; // 99:59:59.999

export interface GapCleanerClip {
  readonly id: string;
  readonly name?: string;
  readonly startTime: number;
  readonly duration: number;
}

export interface GapCleanerTrack {
  readonly id: string;
  readonly label?: string;
  readonly locked?: boolean;
  readonly clips: readonly GapCleanerClip[];
}

export interface DetectTimelineGapsOptions {
  readonly minGapSec?: number;
  readonly microGapThresholdSec?: number;
  readonly includeLeadingGap?: boolean;
}

export interface DetectedTimelineGap {
  readonly trackId: string;
  readonly startTime: number;
  readonly endTime: number;
  readonly duration: number;
  readonly isMicroGap: boolean;
  readonly isLeadingGap: boolean;
  readonly locked: boolean;
  readonly beforeClipId: string | null;
  readonly afterClipId: string;
}

export interface DetectFlashFramesOptions {
  readonly flashFrameThresholdSec?: number;
}

export interface DetectedFlashFrame {
  readonly trackId: string;
  readonly clipId: string;
  readonly clipName: string;
  readonly startTime: number;
  readonly duration: number;
  readonly locked: boolean;
}

export interface RippleCloseGapsOptions {
  readonly minGapSec?: number;
  readonly flashFrameThresholdSec?: number;
  readonly respectLockedTracks?: boolean;
  readonly removeFlashFrames?: boolean;
  readonly includeLeadingGap?: boolean;
}

export interface RippleCloseGapsPlan {
  readonly updatedTracks: readonly GapCleanerTrack[];
  readonly closedGapCount: number;
  readonly totalTimeRemovedSec: number;
  readonly removedFlashFrameCount: number;
  readonly removedClipIds: readonly string[];
  readonly skippedLockedTrackIds: readonly string[];
}

export interface GapReportSummary {
  readonly totalGaps: number;
  readonly totalGapDurationSec: number;
  readonly flashFrameCount: number;
  readonly affectedTrackCount: number;
  readonly headline: string;
}

function roundMillis(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function resolvePositiveFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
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

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += raw.charAt(i);
    } else if (code === 9 || code === 10 || code === 13) {
      out += ' ';
    }
  }
  const trimmed = out.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

interface NormalizedClip {
  readonly id: string;
  readonly name: string;
  readonly startTime: number;
  readonly duration: number;
}

function normalizeAndSortClips(clips: readonly GapCleanerClip[]): NormalizedClip[] {
  const normalized: NormalizedClip[] = [];
  for (const clip of clips) {
    if (!clip || typeof clip.id !== 'string' || clip.id.length === 0) continue;
    normalized.push({
      id: clip.id,
      name: sanitizeLabel(clip.name, clip.id),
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

function formatDurationCompact(seconds: number): string {
  const safe = clampNonNegativeTime(seconds);
  if (safe < 1) {
    return `${Math.round(safe * 1000)}ms`;
  }
  const rounded = Number(safe.toFixed(2));
  return `${rounded}s`;
}

/**
 * Scans each track's clips sorted by `startTime` and detects unintended
 * silent/black gaps (`gapDuration >= minGapSec`) between consecutive clips,
 * plus an optional leading gap from `0` when `includeLeadingGap` is true.
 */
export function detectTimelineGaps(
  tracks: readonly GapCleanerTrack[],
  options: DetectTimelineGapsOptions = {},
): readonly DetectedTimelineGap[] {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return Object.freeze([]);
  }

  const minGapSec = resolvePositiveFinite(options.minGapSec, DEFAULT_MIN_GAP_SEC);
  const microGapThresholdSec = resolvePositiveFinite(
    options.microGapThresholdSec,
    DEFAULT_FLASH_FRAME_MAX_SEC,
  );
  const includeLeadingGap = Boolean(options.includeLeadingGap);

  const gaps: DetectedTimelineGap[] = [];

  for (const track of tracks) {
    if (!track || typeof track.id !== 'string' || !Array.isArray(track.clips)) continue;
    const sorted = normalizeAndSortClips(track.clips);
    if (sorted.length === 0) continue;

    const locked = Boolean(track.locked);
    const first = sorted[0];

    if (includeLeadingGap && first.startTime >= minGapSec) {
      const duration = roundMillis(first.startTime);
      gaps.push(
        Object.freeze({
          trackId: track.id,
          startTime: 0,
          endTime: first.startTime,
          duration,
          isMicroGap: duration < microGapThresholdSec,
          isLeadingGap: true,
          locked,
          beforeClipId: null,
          afterClipId: first.id,
        }),
      );
    }

    let cursor = roundMillis(first.startTime + first.duration);
    let lastClipId = first.id;

    for (let i = 1; i < sorted.length; i += 1) {
      const clip = sorted[i];
      const gapDuration = roundMillis(clip.startTime - cursor);
      if (gapDuration >= minGapSec) {
        gaps.push(
          Object.freeze({
            trackId: track.id,
            startTime: cursor,
            endTime: clip.startTime,
            duration: gapDuration,
            isMicroGap: gapDuration < microGapThresholdSec,
            isLeadingGap: false,
            locked,
            beforeClipId: lastClipId,
            afterClipId: clip.id,
          }),
        );
      }
      const clipEnd = roundMillis(clip.startTime + clip.duration);
      if (clipEnd >= cursor) {
        cursor = clipEnd;
        lastClipId = clip.id;
      }
    }
  }

  return Object.freeze(gaps);
}

/**
 * Detects accidental micro-clips / flash frames whose duration is strictly
 * greater than `0` and less than or equal to `flashFrameThresholdSec`
 * (default `0.1` seconds / ~3 frames at 30fps).
 */
export function detectFlashFrames(
  tracks: readonly GapCleanerTrack[],
  options: DetectFlashFramesOptions = {},
): readonly DetectedFlashFrame[] {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return Object.freeze([]);
  }

  const thresholdSec = resolvePositiveFinite(
    options.flashFrameThresholdSec,
    DEFAULT_FLASH_FRAME_MAX_SEC,
  );

  const flashFrames: DetectedFlashFrame[] = [];

  for (const track of tracks) {
    if (!track || typeof track.id !== 'string' || !Array.isArray(track.clips)) continue;
    const sorted = normalizeAndSortClips(track.clips);
    const locked = Boolean(track.locked);

    for (const clip of sorted) {
      if (clip.duration > 0 && clip.duration <= thresholdSec) {
        flashFrames.push(
          Object.freeze({
            trackId: track.id,
            clipId: clip.id,
            clipName: clip.name,
            startTime: clip.startTime,
            duration: clip.duration,
            locked,
          }),
        );
      }
    }
  }

  return Object.freeze(flashFrames);
}

/**
 * Computes a deterministic, deeply frozen ripple close-all-gaps plan across
 * tracks without mutating inputs. Locked tracks are skipped by default
 * (`respectLockedTracks: true`). When `removeFlashFrames` is true, accidental
 * flash-frame micro-clips on unlocked tracks are removed prior to ripple-closing.
 */
export function computeRippleCloseAllGapsPlan(
  tracks: readonly GapCleanerTrack[],
  options: RippleCloseGapsOptions = {},
): RippleCloseGapsPlan {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return Object.freeze({
      updatedTracks: Object.freeze([]),
      closedGapCount: 0,
      totalTimeRemovedSec: 0,
      removedFlashFrameCount: 0,
      removedClipIds: Object.freeze([]),
      skippedLockedTrackIds: Object.freeze([]),
    });
  }

  const minGapSec = resolvePositiveFinite(options.minGapSec, DEFAULT_MIN_GAP_SEC);
  const flashFrameThresholdSec = resolvePositiveFinite(
    options.flashFrameThresholdSec,
    DEFAULT_FLASH_FRAME_MAX_SEC,
  );
  const respectLockedTracks = options.respectLockedTracks !== false;
  const removeFlashFrames = Boolean(options.removeFlashFrames);
  const includeLeadingGap = Boolean(options.includeLeadingGap);

  const updatedTracks: GapCleanerTrack[] = [];
  const removedClipIds: string[] = [];
  const skippedLockedTrackIds: string[] = [];

  let closedGapCount = 0;
  let totalTimeRemovedSec = 0;
  let removedFlashFrameCount = 0;

  for (const track of tracks) {
    if (!track || typeof track.id !== 'string' || !Array.isArray(track.clips)) continue;

    const locked = Boolean(track.locked);
    if (locked && respectLockedTracks) {
      skippedLockedTrackIds.push(track.id);
      const frozenClips = Object.freeze(
        track.clips.map((c: GapCleanerClip) =>
          Object.freeze({
            id: c.id,
            ...(c.name !== undefined ? { name: c.name } : {}),
            startTime: c.startTime,
            duration: c.duration,
          }),
        ),
      );
      updatedTracks.push(
        Object.freeze({
          id: track.id,
          ...(track.label !== undefined ? { label: track.label } : {}),
          locked: true,
          clips: frozenClips,
        }),
      );
      continue;
    }

    const sorted = normalizeAndSortClips(track.clips);
    if (sorted.length === 0) {
      updatedTracks.push(
        Object.freeze({
          id: track.id,
          ...(track.label !== undefined ? { label: track.label } : {}),
          ...(track.locked !== undefined ? { locked: track.locked } : {}),
          clips: Object.freeze([]),
        }),
      );
      continue;
    }

    // Track the original end and anchor so trailing flash-frame removals
    // accurately reflect time removed without double-counting interior ripples.
    const originalAnchor = includeLeadingGap ? 0 : sorted[0].startTime;
    let originalSpanEnd = 0;
    for (const c of sorted) {
      originalSpanEnd = Math.max(originalSpanEnd, roundMillis(c.startTime + c.duration));
    }

    const keptClips: NormalizedClip[] = [];
    let trackRemovedFlashFrames = 0;
    for (const clip of sorted) {
      const isFlashFrame =
        removeFlashFrames && clip.duration > 0 && clip.duration <= flashFrameThresholdSec;
      if (isFlashFrame) {
        removedFlashFrameCount += 1;
        trackRemovedFlashFrames += 1;
        removedClipIds.push(clip.id);
      } else {
        keptClips.push(clip);
      }
    }

    const nextClips: GapCleanerClip[] = [];
    let cursor = originalAnchor;
    let prevOriginalEnd = originalAnchor;
    let trackGapTimeRemoved = 0;

    for (const clip of keptClips) {
      const rawGap = roundMillis(clip.startTime - prevOriginalEnd);
      if (rawGap >= minGapSec) {
        closedGapCount += 1;
        trackGapTimeRemoved = roundMillis(trackGapTimeRemoved + rawGap);
        totalTimeRemovedSec = roundMillis(totalTimeRemovedSec + rawGap);
      }

      const shift = roundMillis(clip.startTime - cursor);
      const nextStart = shift >= minGapSec ? cursor : clip.startTime;

      nextClips.push(
        Object.freeze({
          id: clip.id,
          name: clip.name,
          startTime: nextStart,
          duration: clip.duration,
        }),
      );

      prevOriginalEnd = Math.max(prevOriginalEnd, roundMillis(clip.startTime + clip.duration));
      cursor = Math.max(cursor, roundMillis(nextStart + clip.duration));
    }

    // Account for trailing flash-frame removals (or tracks containing only flash frames)
    // without double-counting interior ripple gaps.
    if (trackRemovedFlashFrames > 0) {
      const newSpanEnd = keptClips.length > 0 ? cursor : originalAnchor;
      const tailDelta = roundMillis(originalSpanEnd - newSpanEnd - trackGapTimeRemoved);
      if (tailDelta > 0) {
        totalTimeRemovedSec = roundMillis(totalTimeRemovedSec + tailDelta);
      }
    }

    updatedTracks.push(
      Object.freeze({
        id: track.id,
        ...(track.label !== undefined ? { label: track.label } : {}),
        ...(track.locked !== undefined ? { locked: track.locked } : {}),
        clips: Object.freeze(nextClips),
      }),
    );
  }

  return Object.freeze({
    updatedTracks: Object.freeze(updatedTracks),
    closedGapCount,
    totalTimeRemovedSec: roundMillis(totalTimeRemovedSec),
    removedFlashFrameCount,
    removedClipIds: Object.freeze(removedClipIds),
    skippedLockedTrackIds: Object.freeze(skippedLockedTrackIds),
  });
}

/**
 * Produces a concise, deeply frozen summary of detected timeline gaps and
 * flash frames for UI status badges and accessibility live regions.
 */
export function summarizeGapReport(
  gaps: readonly DetectedTimelineGap[],
  flashFrames: readonly DetectedFlashFrame[],
): GapReportSummary {
  const safeGaps = Array.isArray(gaps) ? gaps : [];
  const safeFlashFrames = Array.isArray(flashFrames) ? flashFrames : [];

  const affectedTracks = new Set<string>();
  let totalGapDurationSec = 0;

  for (const gap of safeGaps) {
    affectedTracks.add(gap.trackId);
    totalGapDurationSec = roundMillis(totalGapDurationSec + clampNonNegativeTime(gap.duration));
  }
  for (const flash of safeFlashFrames) {
    affectedTracks.add(flash.trackId);
  }

  const totalGaps = safeGaps.length;
  const flashFrameCount = safeFlashFrames.length;
  const affectedTrackCount = affectedTracks.size;

  const parts: string[] = [];
  if (totalGaps > 0) {
    parts.push(
      `${totalGaps} ${totalGaps === 1 ? 'gap' : 'gaps'} (${formatDurationCompact(totalGapDurationSec)})`,
    );
  }
  if (flashFrameCount > 0) {
    parts.push(`${flashFrameCount} ${flashFrameCount === 1 ? 'flash frame' : 'flash frames'}`);
  }

  const headline =
    parts.length === 0
      ? 'Timeline clean — no gaps or flash frames detected'
      : `${parts.join(' · ')} across ${affectedTrackCount} ${affectedTrackCount === 1 ? 'track' : 'tracks'}`;

  return Object.freeze({
    totalGaps,
    totalGapDurationSec,
    flashFrameCount,
    affectedTrackCount,
    headline,
  });
}

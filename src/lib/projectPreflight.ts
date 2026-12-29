/**
 * Project Health, Missing-Asset Relink & Export Preflight Engine (Wave 79)
 *
 * Pure, zero-dependency diagnostics and missing-media relink scoring helpers.
 * CodeQL-clean: uses Map/Set/Object.freeze, validates finite numbers with
 * Number.isFinite, and avoids dynamic bracket indexing.
 */

export type PreflightSeverity = 'error' | 'warning' | 'info';

export type PreflightIssueCode =
  | 'empty-timeline'
  | 'missing-media'
  | 'muted-track'
  | 'hidden-track'
  | 'flash-gap'
  | 'invalid-clip-bounds';

export interface PreflightIssue {
  readonly id: string;
  readonly severity: PreflightSeverity;
  readonly code: PreflightIssueCode;
  readonly message: string;
  readonly affectedIds: readonly string[];
}

export interface ProjectPreflightReport {
  readonly ready: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly infoCount: number;
  readonly issues: readonly PreflightIssue[];
  readonly summary: string;
}

export interface PreflightClipInput {
  readonly id: string;
  readonly trackId?: string;
  readonly type?: string;
  readonly mediaId?: string;
  readonly sourceFileId?: string;
  readonly startTime?: number;
  readonly startOnTimeline?: number;
  readonly duration: number;
  readonly disabled?: boolean;
  readonly label?: string;
}

export interface PreflightTrackInput {
  readonly id: string;
  readonly type: string;
  readonly label?: string;
  readonly name?: string;
  readonly muted?: boolean;
  readonly visible?: boolean;
  readonly clips?: readonly PreflightClipInput[];
}

export interface PreflightMediaInput {
  readonly id: string;
  readonly name?: string;
  readonly url?: string;
  readonly file?: unknown;
  readonly proxyUrl?: string;
  readonly isOffline?: boolean;
  readonly duration?: number;
  readonly type?: string;
}

export interface ProjectPreflightInput {
  readonly tracks: readonly PreflightTrackInput[];
  readonly mediaLibrary: readonly PreflightMediaInput[];
  readonly totalDuration: number;
  readonly clips?: readonly PreflightClipInput[] | Readonly<Record<string, PreflightClipInput>>;
}

export interface RelinkCandidateInput {
  readonly id: string;
  readonly name: string;
  readonly duration?: number;
  readonly type?: string;
}

export interface RelinkCandidateMatch {
  readonly id: string;
  readonly name: string;
  readonly score: number;
  readonly reason: string;
}

const FLASH_GAP_MIN_SECONDS = 0.001;
const FLASH_GAP_MAX_SECONDS = 0.1;

function getClipMediaId(clip: PreflightClipInput): string {
  const raw = typeof clip.mediaId === 'string' ? clip.mediaId : clip.sourceFileId;
  return typeof raw === 'string' ? raw.trim() : '';
}

function getClipStartTime(clip: PreflightClipInput): number {
  if (typeof clip.startTime === 'number') return clip.startTime;
  if (typeof clip.startOnTimeline === 'number') return clip.startOnTimeline;
  return 0;
}

function isMediaItemUsable(item: PreflightMediaInput | undefined): boolean {
  if (!item) return false;
  if (item.isOffline === true) return false;
  const hasUrl = typeof item.url === 'string' && item.url.trim().length > 0;
  const hasFile = item.file !== null && item.file !== undefined;
  const hasProxyUrl = typeof item.proxyUrl === 'string' && item.proxyUrl.trim().length > 0;
  return hasUrl || hasFile || hasProxyUrl;
}

function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}

function collectClipsByTrack(
  tracks: readonly PreflightTrackInput[],
  flatClipsInput: ProjectPreflightInput['clips'],
): {
  readonly allClips: readonly PreflightClipInput[];
  readonly clipsByTrackId: ReadonlyMap<string, readonly PreflightClipInput[]>;
} {
  const clipsByTrackId = new Map<string, PreflightClipInput[]>();
  const allClips: PreflightClipInput[] = [];
  const seenClipIds = new Set<string>();

  for (const track of tracks) {
    const list: PreflightClipInput[] = [];
    if (Array.isArray(track.clips)) {
      for (const clip of track.clips) {
        if (!clip || typeof clip.id !== 'string') continue;
        list.push(clip);
        if (!seenClipIds.has(clip.id)) {
          seenClipIds.add(clip.id);
          allClips.push(clip);
        }
      }
    }
    clipsByTrackId.set(track.id, list);
  }

  if (flatClipsInput) {
    const flatList: readonly PreflightClipInput[] = Array.isArray(flatClipsInput)
      ? flatClipsInput
      : Object.values(flatClipsInput);

    for (const clip of flatList) {
      if (!clip || typeof clip.id !== 'string' || seenClipIds.has(clip.id)) continue;
      seenClipIds.add(clip.id);
      allClips.push(clip);
      if (typeof clip.trackId === 'string') {
        const trackBucket = clipsByTrackId.get(clip.trackId);
        if (trackBucket) {
          trackBucket.push(clip);
        }
      }
    }
  }

  return { allClips, clipsByTrackId };
}

/**
 * Runs a pure, deterministic export preflight audit across timeline tracks,
 * clips, and media library assets.
 */
export function runProjectPreflightCheck(input: ProjectPreflightInput): ProjectPreflightReport {
  const tracks = Array.isArray(input?.tracks) ? input.tracks : [];
  const mediaLibrary = Array.isArray(input?.mediaLibrary) ? input.mediaLibrary : [];
  const totalDuration = typeof input?.totalDuration === 'number' ? input.totalDuration : 0;

  const { allClips, clipsByTrackId } = collectClipsByTrack(tracks, input?.clips);

  const mediaMap = new Map<string, PreflightMediaInput>();
  for (const item of mediaLibrary) {
    if (item && typeof item.id === 'string' && item.id.trim().length > 0) {
      mediaMap.set(item.id.trim(), item);
    }
  }

  const issues: PreflightIssue[] = [];

  // 1. Empty timeline check (error)
  const hasValidDuration = Number.isFinite(totalDuration) && totalDuration > 0;
  if (allClips.length === 0 || !hasValidDuration) {
    issues.push(
      Object.freeze({
        id: 'preflight-empty-timeline',
        severity: 'error',
        code: 'empty-timeline',
        message:
          allClips.length === 0
            ? 'Timeline has no clips to export. Add at least one media or text clip.'
            : 'Timeline duration is zero or invalid. Ensure at least one active clip has positive duration.',
        affectedIds: Object.freeze([]),
      }),
    );
  }

  // 2. Missing or offline media check (error)
  const missingMediaClipIds: string[] = [];
  for (const clip of allClips) {
    if (clip.type === 'text') continue;
    const mediaId = getClipMediaId(clip);
    if (mediaId.length === 0) continue;
    const mediaItem = mediaMap.get(mediaId);
    if (!isMediaItemUsable(mediaItem)) {
      missingMediaClipIds.push(clip.id);
    }
  }
  if (missingMediaClipIds.length > 0) {
    issues.push(
      Object.freeze({
        id: 'preflight-missing-media',
        severity: 'error',
        code: 'missing-media',
        message: `${missingMediaClipIds.length} ${pluralize(missingMediaClipIds.length, 'clip')} reference missing or offline media. Relink assets before exporting.`,
        affectedIds: Object.freeze(missingMediaClipIds),
      }),
    );
  }

  // 3. Invalid clip bounds check (warning)
  const invalidBoundsClipIds: string[] = [];
  for (const clip of allClips) {
    const startTime = getClipStartTime(clip);
    const hasValidClipDuration = Number.isFinite(clip.duration) && clip.duration > 0;
    const hasValidStart = Number.isFinite(startTime) && startTime >= 0;
    if (!hasValidClipDuration || !hasValidStart) {
      invalidBoundsClipIds.push(clip.id);
    }
  }
  if (invalidBoundsClipIds.length > 0) {
    issues.push(
      Object.freeze({
        id: 'preflight-invalid-clip-bounds',
        severity: 'warning',
        code: 'invalid-clip-bounds',
        message: `${invalidBoundsClipIds.length} ${pluralize(invalidBoundsClipIds.length, 'clip')} have invalid timing bounds (negative start time or non-positive duration).`,
        affectedIds: Object.freeze(invalidBoundsClipIds),
      }),
    );
  }

  // 4. Muted tracks containing audio/video clips (warning)
  const mutedTrackIds: string[] = [];
  for (const track of tracks) {
    if (track.muted !== true) continue;
    const trackClips = clipsByTrackId.get(track.id) ?? [];
    const hasAvClip = trackClips.some((clip) => {
      const effectiveType = clip.type ?? track.type;
      return effectiveType === 'audio' || effectiveType === 'video';
    });
    if (hasAvClip) {
      mutedTrackIds.push(track.id);
    }
  }
  if (mutedTrackIds.length > 0) {
    issues.push(
      Object.freeze({
        id: 'preflight-muted-track',
        severity: 'warning',
        code: 'muted-track',
        message: `${mutedTrackIds.length} muted ${pluralize(mutedTrackIds.length, 'track')} contain audio/video clips that will be silent in export.`,
        affectedIds: Object.freeze(mutedTrackIds),
      }),
    );
  }

  // 5. Hidden video tracks containing clips (warning)
  const hiddenTrackIds: string[] = [];
  for (const track of tracks) {
    if (track.type !== 'video' || track.visible !== false) continue;
    const trackClips = clipsByTrackId.get(track.id) ?? [];
    if (trackClips.length > 0) {
      hiddenTrackIds.push(track.id);
    }
  }
  if (hiddenTrackIds.length > 0) {
    issues.push(
      Object.freeze({
        id: 'preflight-hidden-track',
        severity: 'warning',
        code: 'hidden-track',
        message: `${hiddenTrackIds.length} hidden video ${pluralize(hiddenTrackIds.length, 'track')} contain clips that will not render in export.`,
        affectedIds: Object.freeze(hiddenTrackIds),
      }),
    );
  }

  // 6. Flash-frame micro-gaps (> 0.001s and < 0.1s) between consecutive clips on video tracks (warning)
  const flashGapAffectedSet = new Set<string>();
  let flashGapCount = 0;
  for (const track of tracks) {
    if (track.type !== 'video') continue;
    const trackClips = (clipsByTrackId.get(track.id) ?? [])
      .filter((clip) => {
        if (clip.disabled === true) return false;
        const start = getClipStartTime(clip);
        return Number.isFinite(start) && start >= 0 && Number.isFinite(clip.duration) && clip.duration > 0;
      })
      .slice()
      .sort((a, b) => getClipStartTime(a) - getClipStartTime(b));

    for (let i = 1; i < trackClips.length; i += 1) {
      const prev = trackClips[i - 1];
      const next = trackClips[i];
      const prevEnd = getClipStartTime(prev) + prev.duration;
      const gap = getClipStartTime(next) - prevEnd;
      if (gap > FLASH_GAP_MIN_SECONDS && gap < FLASH_GAP_MAX_SECONDS) {
        flashGapCount += 1;
        flashGapAffectedSet.add(prev.id);
        flashGapAffectedSet.add(next.id);
      }
    }
  }
  if (flashGapCount > 0) {
    issues.push(
      Object.freeze({
        id: 'preflight-flash-gap',
        severity: 'warning',
        code: 'flash-gap',
        message: `Detected ${flashGapCount} flash-frame ${pluralize(flashGapCount, 'gap')} (<0.1s) between consecutive video clips.`,
        affectedIds: Object.freeze(Array.from(flashGapAffectedSet)),
      }),
    );
  }

  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') errorCount += 1;
    else if (issue.severity === 'warning') warningCount += 1;
    else infoCount += 1;
  }

  const ready = errorCount === 0;
  let summary: string;
  if (issues.length === 0) {
    summary = 'Preflight passed — project is ready to export.';
  } else if (!ready) {
    const parts = [`${errorCount} ${pluralize(errorCount, 'error')}`];
    if (warningCount > 0) {
      parts.push(`${warningCount} ${pluralize(warningCount, 'warning')}`);
    }
    summary = `Export blocked: ${parts.join(', ')} found.`;
  } else {
    summary = `Ready with ${warningCount} ${pluralize(warningCount, 'warning')} — review before exporting.`;
  }

  return Object.freeze({
    ready,
    errorCount,
    warningCount,
    infoCount,
    issues: Object.freeze(issues),
    summary,
  });
}

function extractFilenameParts(rawName: string): {
  readonly fullLower: string;
  readonly basenameLower: string;
  readonly compactAlnum: string;
  readonly tokens: readonly string[];
} {
  const trimmed = rawName.trim();
  const segments = trimmed.split(/[/\\]/);
  const lastSegment = (segments[segments.length - 1] ?? '').trim();
  const fullLower = lastSegment.toLowerCase();
  const lastDot = fullLower.lastIndexOf('.');
  const basenameLower = lastDot > 0 ? fullLower.slice(0, lastDot) : fullLower;
  const compactAlnum = basenameLower.replace(/[^a-z0-9]/g, '');
  const tokens = basenameLower
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);
  return { fullLower, basenameLower, compactAlnum, tokens };
}

/**
 * Scores candidate local media files for relinking a missing asset based on
 * normalized basename match and duration proximity (<= 0.5s bonus).
 */
export function findRelinkCandidates(
  missingMediaName: string,
  missingDuration: number,
  candidates: readonly RelinkCandidateInput[],
): readonly RelinkCandidateMatch[] {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return Object.freeze([]);
  }

  const safeMissingName = typeof missingMediaName === 'string' ? missingMediaName.trim() : '';
  const hasMissingName = safeMissingName.length > 0;
  const hasMissingDuration = Number.isFinite(missingDuration) && missingDuration > 0;

  if (!hasMissingName && !hasMissingDuration) {
    return Object.freeze([]);
  }

  const target = extractFilenameParts(safeMissingName);
  const targetTokenSet = new Set(target.tokens);
  const matches: RelinkCandidateMatch[] = [];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== 'string' || typeof candidate.name !== 'string') {
      continue;
    }
    const candidateName = candidate.name.trim();
    if (candidateName.length === 0) continue;

    const parsed = extractFilenameParts(candidateName);
    let score = 0;
    const reasons: string[] = [];

    if (hasMissingName && target.basenameLower.length > 0) {
      if (parsed.fullLower === target.fullLower) {
        score += 70;
        reasons.push('exact filename match');
      } else if (parsed.basenameLower === target.basenameLower) {
        score += 60;
        reasons.push('matching basename');
      } else if (
        target.compactAlnum.length >= 3 &&
        parsed.compactAlnum === target.compactAlnum
      ) {
        score += 50;
        reasons.push('normalized basename match');
      } else if (
        target.basenameLower.length >= 3 &&
        parsed.basenameLower.length >= 3 &&
        (parsed.basenameLower.includes(target.basenameLower) ||
          target.basenameLower.includes(parsed.basenameLower))
      ) {
        score += 30;
        reasons.push('partial filename match');
      } else if (targetTokenSet.size > 0 && parsed.tokens.length > 0) {
        let overlap = 0;
        for (const token of parsed.tokens) {
          if (targetTokenSet.has(token)) overlap += 1;
        }
        if (overlap > 0) {
          const tokenScore = Math.min(20, Math.round((overlap / targetTokenSet.size) * 20));
          if (tokenScore > 0) {
            score += tokenScore;
            reasons.push('similar filename tokens');
          }
        }
      }
    }

    if (
      hasMissingDuration &&
      typeof candidate.duration === 'number' &&
      Number.isFinite(candidate.duration) &&
      candidate.duration > 0
    ) {
      const diff = Math.abs(candidate.duration - missingDuration);
      if (diff <= 0.1 + 1e-9) {
        score += 30;
        reasons.push('exact duration match');
      } else if (diff <= 0.5 + 1e-9) {
        score += 25;
        reasons.push('duration within 0.5s');
      } else if (diff <= 2.0 + 1e-9) {
        score += 10;
        reasons.push('close duration');
      }
    }

    if (score > 0) {
      matches.push(
        Object.freeze({
          id: candidate.id,
          name: candidateName,
          score,
          reason: reasons.join(' + '),
        }),
      );
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });

  return Object.freeze(matches);
}

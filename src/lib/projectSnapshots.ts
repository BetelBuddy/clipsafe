import type { Clip, Track } from '@/stores/editorStore';

export const PROJECT_SNAPSHOTS_STORAGE_KEY = 'clipsafe-project-snapshots';
export const DEFAULT_MAX_PROJECT_SNAPSHOTS = 20;

const DIFF_EPSILON_SECONDS = 0.001;
const MAX_LABEL_LENGTH = 120;
const MAX_ID_LENGTH = 128;

export interface ProjectSnapshotClip {
  readonly id: string;
  readonly name: string;
  readonly trackId: string;
  readonly startTime: number;
  readonly duration: number;
}

export interface ProjectSnapshot {
  readonly id: string;
  readonly label: string;
  readonly createdAt: string;
  readonly trackCount: number;
  readonly clipCount: number;
  readonly totalDuration: number;
  readonly clips: readonly ProjectSnapshotClip[];
}

export interface ProjectSnapshotDiff {
  readonly addedClipIds: readonly string[];
  readonly removedClipIds: readonly string[];
  readonly movedOrResizedClipIds: readonly string[];
  readonly durationDeltaSeconds: number;
  readonly trackCountDelta: number;
  readonly summary: string;
}

export type SnapshotClipInput = {
  readonly id: string;
  readonly name?: string;
  readonly label?: string;
  readonly sourceFileName?: string;
  readonly trackId?: string;
  readonly startTime?: number;
  readonly startOnTimeline?: number;
  readonly duration: number;
};

export type SnapshotTrackInput = Track & {
  readonly clips?: readonly SnapshotClipInput[];
};

export interface CreateProjectSnapshotInput {
  readonly id: string;
  readonly label?: string;
  readonly tracks: readonly SnapshotTrackInput[];
  readonly clips?: Readonly<Record<string, Clip | SnapshotClipInput>> | readonly (Clip | SnapshotClipInput)[];
  readonly totalDuration: number;
  readonly createdAt?: string;
}

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      out += ' ';
    } else {
      out += value[i];
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function sanitizeText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = stripControlChars(value).slice(0, maxLength).trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function clampNonNegativeFinite(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.round(value * 1000) / 1000;
}

function roundMillis(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

function formatSignedSeconds(delta: number): string {
  const rounded = Math.round(delta * 100) / 100;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded}s`;
}

function normalizeClipInput(
  raw: SnapshotClipInput,
  fallbackTrackId: string,
  index: number,
): ProjectSnapshotClip {
  const id = sanitizeText(raw.id, `clip-${index + 1}`, MAX_ID_LENGTH);
  const name = sanitizeText(
    raw.name ?? raw.label ?? raw.sourceFileName ?? id,
    id,
    MAX_LABEL_LENGTH,
  );
  const trackId = sanitizeText(raw.trackId ?? fallbackTrackId, fallbackTrackId || 'track-0', MAX_ID_LENGTH);
  const startTime = clampNonNegativeFinite(raw.startTime ?? raw.startOnTimeline);
  const duration = clampNonNegativeFinite(raw.duration);

  return Object.freeze({
    id,
    name,
    trackId,
    startTime,
    duration,
  });
}

function collectSnapshotClips(input: CreateProjectSnapshotInput): ProjectSnapshotClip[] {
  const normalized: ProjectSnapshotClip[] = [];

  if (input.clips !== undefined) {
    const rawList = Array.isArray(input.clips) ? input.clips : Object.values(input.clips);
    for (let i = 0; i < rawList.length; i += 1) {
      const clip = rawList[i];
      if (!clip || typeof clip !== 'object') continue;
      normalized.push(normalizeClipInput(clip, '', i));
    }
    return normalized;
  }

  let clipIndex = 0;
  for (const track of input.tracks) {
    if (!track || !Array.isArray(track.clips)) continue;
    for (const clip of track.clips) {
      if (!clip || typeof clip !== 'object') continue;
      normalized.push(normalizeClipInput(clip, track.id, clipIndex));
      clipIndex += 1;
    }
  }
  return normalized;
}

export function createProjectSnapshot(input: CreateProjectSnapshotInput): ProjectSnapshot {
  const safeTracks = Array.isArray(input.tracks) ? input.tracks : [];
  const clips = collectSnapshotClips(input);
  const frozenClips = Object.freeze(clips);

  const id = sanitizeText(input.id, 'snapshot-0', MAX_ID_LENGTH);
  const label = sanitizeText(input.label, 'Snapshot', MAX_LABEL_LENGTH);
  const createdAt = sanitizeText(input.createdAt, new Date().toISOString(), 64);
  const totalDuration = clampNonNegativeFinite(input.totalDuration);

  return Object.freeze({
    id,
    label,
    createdAt,
    trackCount: safeTracks.length,
    clipCount: frozenClips.length,
    totalDuration,
    clips: frozenClips,
  });
}

export function diffProjectSnapshots(
  older: ProjectSnapshot,
  newer: ProjectSnapshot,
): ProjectSnapshotDiff {
  const olderClips = Array.isArray(older.clips) ? older.clips : [];
  const newerClips = Array.isArray(newer.clips) ? newer.clips : [];

  const olderById = new Map<string, ProjectSnapshotClip>();
  for (const clip of olderClips) {
    olderById.set(clip.id, clip);
  }

  const newerById = new Map<string, ProjectSnapshotClip>();
  for (const clip of newerClips) {
    newerById.set(clip.id, clip);
  }

  const addedClipIds: string[] = [];
  const removedClipIds: string[] = [];
  const movedOrResizedClipIds: string[] = [];

  for (const clip of newerClips) {
    const prev = olderById.get(clip.id);
    if (!prev) {
      addedClipIds.push(clip.id);
      continue;
    }
    const oldStart = clampNonNegativeFinite(prev.startTime);
    const newStart = clampNonNegativeFinite(clip.startTime);
    const oldDur = clampNonNegativeFinite(prev.duration);
    const newDur = clampNonNegativeFinite(clip.duration);

    if (
      Math.abs(newStart - oldStart) > DIFF_EPSILON_SECONDS ||
      Math.abs(newDur - oldDur) > DIFF_EPSILON_SECONDS ||
      prev.trackId !== clip.trackId
    ) {
      movedOrResizedClipIds.push(clip.id);
    }
  }

  for (const clip of olderClips) {
    if (!newerById.has(clip.id)) {
      removedClipIds.push(clip.id);
    }
  }

  const olderDuration = clampNonNegativeFinite(older.totalDuration);
  const newerDuration = clampNonNegativeFinite(newer.totalDuration);
  const durationDeltaSeconds = roundMillis(newerDuration - olderDuration);

  const olderTracks = Number.isFinite(older.trackCount) ? Math.max(0, Math.trunc(older.trackCount)) : 0;
  const newerTracks = Number.isFinite(newer.trackCount) ? Math.max(0, Math.trunc(newer.trackCount)) : 0;
  const trackCountDelta = newerTracks - olderTracks;

  const parts: string[] = [];
  if (addedClipIds.length > 0) {
    parts.push(`+${addedClipIds.length} added`);
  }
  if (removedClipIds.length > 0) {
    parts.push(`-${removedClipIds.length} removed`);
  }
  if (movedOrResizedClipIds.length > 0) {
    parts.push(`${movedOrResizedClipIds.length} moved`);
  }
  if (trackCountDelta !== 0) {
    const sign = trackCountDelta > 0 ? '+' : '';
    const unit = Math.abs(trackCountDelta) === 1 ? 'track' : 'tracks';
    parts.push(`${sign}${trackCountDelta} ${unit}`);
  }

  const hasDurationDelta = Math.abs(durationDeltaSeconds) > DIFF_EPSILON_SECONDS;
  let summary: string;
  if (parts.length === 0 && !hasDurationDelta) {
    summary = 'No timeline changes';
  } else if (parts.length > 0 && hasDurationDelta) {
    summary = `${parts.join(', ')} (${formatSignedSeconds(durationDeltaSeconds)})`;
  } else if (parts.length > 0) {
    summary = parts.join(', ');
  } else {
    summary = `Duration ${formatSignedSeconds(durationDeltaSeconds)}`;
  }

  return Object.freeze({
    addedClipIds: Object.freeze(addedClipIds),
    removedClipIds: Object.freeze(removedClipIds),
    movedOrResizedClipIds: Object.freeze(movedOrResizedClipIds),
    durationDeltaSeconds,
    trackCountDelta,
    summary,
  });
}

function parseSnapshotClip(raw: unknown): ProjectSnapshotClip | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.name !== 'string' ||
    typeof candidate.trackId !== 'string' ||
    typeof candidate.startTime !== 'number' ||
    typeof candidate.duration !== 'number'
  ) {
    return null;
  }
  const id = sanitizeText(candidate.id, '', MAX_ID_LENGTH);
  if (!id) return null;

  return Object.freeze({
    id,
    name: sanitizeText(candidate.name, id, MAX_LABEL_LENGTH),
    trackId: sanitizeText(candidate.trackId, 'track-0', MAX_ID_LENGTH),
    startTime: clampNonNegativeFinite(candidate.startTime),
    duration: clampNonNegativeFinite(candidate.duration),
  });
}

function parseSnapshotRecord(raw: unknown): ProjectSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.label !== 'string' ||
    typeof candidate.createdAt !== 'string' ||
    typeof candidate.trackCount !== 'number' ||
    !Number.isFinite(candidate.trackCount) ||
    candidate.trackCount < 0 ||
    typeof candidate.totalDuration !== 'number' ||
    !Array.isArray(candidate.clips)
  ) {
    return null;
  }

  const id = sanitizeText(candidate.id, '', MAX_ID_LENGTH);
  if (!id) return null;

  const parsedClips: ProjectSnapshotClip[] = [];
  for (const item of candidate.clips) {
    const parsedClip = parseSnapshotClip(item);
    if (!parsedClip) return null;
    parsedClips.push(parsedClip);
  }

  const frozenClips = Object.freeze(parsedClips);
  return Object.freeze({
    id,
    label: sanitizeText(candidate.label, 'Snapshot', MAX_LABEL_LENGTH),
    createdAt: sanitizeText(candidate.createdAt, new Date(0).toISOString(), 64),
    trackCount: Math.trunc(candidate.trackCount),
    clipCount: frozenClips.length,
    totalDuration: clampNonNegativeFinite(candidate.totalDuration),
    clips: frozenClips,
  });
}

export function loadProjectSnapshots(): readonly ProjectSnapshot[] {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return Object.freeze([]);
    }
    const raw = globalThis.localStorage.getItem(PROJECT_SNAPSHOTS_STORAGE_KEY);
    if (!raw) {
      return Object.freeze([]);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return Object.freeze([]);
    }
    const valid: ProjectSnapshot[] = [];
    for (const item of parsed) {
      const snap = parseSnapshotRecord(item);
      if (snap) {
        valid.push(snap);
      }
    }
    return Object.freeze(valid);
  } catch {
    return Object.freeze([]);
  }
}

export function saveProjectSnapshots(
  snapshots: readonly ProjectSnapshot[],
  maxSnapshots = DEFAULT_MAX_PROJECT_SNAPSHOTS,
): readonly ProjectSnapshot[] {
  const safeMax =
    typeof maxSnapshots === 'number' && Number.isFinite(maxSnapshots) && maxSnapshots >= 1
      ? Math.trunc(maxSnapshots)
      : DEFAULT_MAX_PROJECT_SNAPSHOTS;

  const safeList = Array.isArray(snapshots) ? snapshots : [];
  const trimmed = Object.freeze(safeList.slice(-safeMax));

  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(PROJECT_SNAPSHOTS_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Gracefully ignore storage quota / private browsing errors
  }

  return trimmed;
}

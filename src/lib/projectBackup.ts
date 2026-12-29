/**
 * Portable local project JSON backup & restore (`.clipsafe.json`).
 *
 * Exports timeline state, tracks, clips, keyframes, captions, and a lightweight
 * metadata-only `mediaManifest` (no binary blobs or base64 payloads).
 * Enforces strict runtime validation, payload size limits, and prototype-pollution
 * protection on import.
 */

import {
  CLIP_COLOR_LABELS,
  useEditorStore,
  type AspectRatio,
  type BeatMarker,
  type Clip,
  type ClipColorLabel,
  type MediaFile,
  type SerializableProjectState,
  type TimelineChapter,
  type Track,
  type TrackType,
} from '@/stores/editorStore';
import { sortChapters } from '@/lib/chapters';
import { useKeyframeStore, type Keyframe } from '@/stores/keyframeStore';
import { useCaptionsStore, type CaptionSegment } from '@/stores/captionsStore';
import { loadProjectById, saveProjectToIndexedDB } from '@/lib/projectPersistence';

export const PROJECT_BACKUP_SCHEMA_VERSION = 1 as const;
export const MAX_BACKUP_JSON_BYTES = 5 * 1024 * 1024; // 5 MiB
const MAX_JSON_DEPTH = 32;
const MAX_PROJECT_NAME_LENGTH = 160;
const MAX_TRACKS = 64;
const MAX_CLIPS = 2000;
const MAX_MEDIA_MANIFEST = 1000;
const MAX_CHAPTERS = 500;
const MAX_CHAPTER_ID_LENGTH = 120;
const MAX_CHAPTER_LABEL_LENGTH = 120;
const MAX_CHAPTER_COLOR_LENGTH = 40;
const MAX_CHAPTER_TIME_SECONDS = 86400 * 7; // 7 days upper bound
const SAFE_CHAPTER_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([0-9.,%\s/]+\)|[a-zA-Z]{3,24})$/;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_ASPECT_RATIOS = new Set<AspectRatio>(['16:9', '9:16', '1:1', '4:5']);
const VALID_TRACK_TYPES = new Set<TrackType>(['video', 'audio', 'text', 'overlay']);
const VALID_MEDIA_TYPES = new Set<MediaFile['type']>(['video', 'audio', 'image']);
const VALID_CLIP_COLOR_LABELS = new Set<ClipColorLabel>(CLIP_COLOR_LABELS);

export interface BackupMediaManifestEntry {
  id: string;
  name: string;
  type: MediaFile['type'];
  duration: number;
  width: number;
  height: number;
}

export interface ProjectBackupV1 {
  schemaVersion: typeof PROJECT_BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  tracks: Track[];
  clips: Record<string, Clip>;
  duration: number;
  playhead: number;
  zoom: number;
  beatMarkers: BeatMarker[];
  bpm: number;
  rippleMode: boolean;
  chapters: TimelineChapter[];
  inPoint: number | null;
  outPoint: number | null;
  keyframes: Keyframe[];
  captions: CaptionSegment[];
  captionSourceClipId: string | null;
  mediaManifest: BackupMediaManifestEntry[];
}

export interface ProjectBackupInput {
  projectName: string;
  aspectRatio: AspectRatio;
  fps: number;
  tracks: Track[];
  clips: Record<string, Clip>;
  duration: number;
  playhead?: number;
  zoom?: number;
  beatMarkers?: BeatMarker[];
  bpm?: number;
  rippleMode?: boolean;
  chapters?: TimelineChapter[];
  inPoint?: number | null;
  outPoint?: number | null;
  keyframes?: Keyframe[];
  captions?: CaptionSegment[];
  captionSourceClipId?: string | null;
  mediaFiles?: ReadonlyArray<Pick<MediaFile, 'id' | 'name' | 'type' | 'duration' | 'width' | 'height'>>;
  mediaManifest?: readonly BackupMediaManifestEntry[];
}

export interface ExportProjectBackupResult {
  filename: string;
  json: string;
  backup: ProjectBackupV1;
}

export interface ImportProjectBackupResult {
  projectId: string;
  projectName: string;
  missingMediaNames: string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively validates that no object in the parsed JSON tree contains
 * prototype-pollution keys (`__proto__`, `constructor`, `prototype`), and
 * copies all safe own properties into clean plain objects.
 */
function sanitizeParsedJson(value: unknown, depth = 0): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Project backup JSON exceeds maximum nesting depth.');
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeParsedJson(item, depth + 1));
  }

  const record = value as Record<string, unknown>;
  const safeObj: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`Project backup contains forbidden key "${key}".`);
    }
    const sanitizedVal = sanitizeParsedJson(record[key], depth + 1);
    Object.defineProperty(safeObj, key, {
      value: sanitizedVal,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return safeObj;
}

function sanitizeFilenameSegment(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'clipsafe-project';
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toMediaManifestEntry(
  item: Pick<MediaFile, 'id' | 'name' | 'type' | 'duration' | 'width' | 'height'>,
): BackupMediaManifestEntry {
  return {
    id: String(item.id),
    name: String(item.name),
    type: VALID_MEDIA_TYPES.has(item.type) ? item.type : 'video',
    duration: Math.max(0, toFiniteNumber(item.duration, 0)),
    width: Math.max(0, Math.round(toFiniteNumber(item.width, 0))),
    height: Math.max(0, Math.round(toFiniteNumber(item.height, 0))),
  };
}

/**
 * Serialize a ClipSafe project into a portable versioned `.clipsafe.json` string.
 * Intentionally omits binary media blobs and base64 thumbnails.
 */
export function serializeProjectBackup(project: ProjectBackupInput): string {
  const manifestSource = project.mediaManifest ?? project.mediaFiles ?? [];
  const backup: ProjectBackupV1 = {
    schemaVersion: PROJECT_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    projectName: (project.projectName || 'Untitled Project').trim().slice(0, MAX_PROJECT_NAME_LENGTH) || 'Untitled Project',
    aspectRatio: VALID_ASPECT_RATIOS.has(project.aspectRatio) ? project.aspectRatio : '16:9',
    fps: Math.max(1, Math.min(240, toFiniteNumber(project.fps, 30))),
    tracks: Array.isArray(project.tracks)
      ? project.tracks.map((t) => ({
          ...t,
          ...(typeof t.volume === 'number' && Number.isFinite(t.volume)
            ? { volume: Math.round(Math.max(0, Math.min(2, t.volume)) * 100) / 100 }
            : {}),
        }))
      : [],
    clips: isPlainRecord(project.clips) ? project.clips : {},
    duration: Math.max(0, toFiniteNumber(project.duration, 0)),
    playhead: Math.max(0, toFiniteNumber(project.playhead, 0)),
    zoom: Math.max(5, toFiniteNumber(project.zoom, 80)),
    beatMarkers: Array.isArray(project.beatMarkers) ? project.beatMarkers : [],
    bpm: Math.max(0, toFiniteNumber(project.bpm, 0)),
    rippleMode: Boolean(project.rippleMode),
    chapters: Array.isArray(project.chapters)
      ? sortChapters(
          project.chapters.slice(0, MAX_CHAPTERS).map((c) => ({
            id: String(c.id).slice(0, MAX_CHAPTER_ID_LENGTH),
            time: Math.max(0, Math.min(MAX_CHAPTER_TIME_SECONDS, toFiniteNumber(c.time, 0))),
            label: String(c.label ?? '').trim().slice(0, MAX_CHAPTER_LABEL_LENGTH) || 'Chapter',
            ...(typeof c.color === 'string' && c.color.trim().length > 0
              ? { color: c.color.trim().slice(0, MAX_CHAPTER_COLOR_LENGTH) }
              : {}),
          })),
        )
      : [],
    inPoint:
      typeof project.inPoint === 'number' && Number.isFinite(project.inPoint) && project.inPoint >= 0
        ? Math.min(MAX_CHAPTER_TIME_SECONDS, Number(project.inPoint.toFixed(3)))
        : null,
    outPoint:
      typeof project.outPoint === 'number' && Number.isFinite(project.outPoint) && project.outPoint >= 0
        ? Math.min(MAX_CHAPTER_TIME_SECONDS, Number(project.outPoint.toFixed(3)))
        : null,
    keyframes: Array.isArray(project.keyframes) ? project.keyframes : [],
    captions: Array.isArray(project.captions) ? project.captions : [],
    captionSourceClipId: typeof project.captionSourceClipId === 'string' ? project.captionSourceClipId : null,
    mediaManifest: manifestSource.map(toMediaManifestEntry),
  };

  return JSON.stringify(backup, null, 2);
}

/**
 * Parse and strictly validate a `.clipsafe.json` backup string.
 * Throws a descriptive Error if the payload is malformed, oversized,
 * unsupported, or contains prototype-pollution keys.
 */
export function parseAndValidateProjectBackup(rawJson: string): ProjectBackupV1 {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    throw new Error('Project backup file is empty.');
  }

  const byteSize = new TextEncoder().encode(rawJson).byteLength;
  if (byteSize > MAX_BACKUP_JSON_BYTES) {
    throw new Error(
      `Project backup exceeds the maximum allowed size (${Math.round(MAX_BACKUP_JSON_BYTES / (1024 * 1024))} MB).`,
    );
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON format in project backup file.');
  }

  const sanitized = sanitizeParsedJson(parsedUnknown);
  if (!isPlainRecord(sanitized)) {
    throw new Error('Project backup root must be a JSON object.');
  }

  if (sanitized.schemaVersion !== PROJECT_BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported project backup schemaVersion (${String(sanitized.schemaVersion ?? 'missing')}). Expected version ${PROJECT_BACKUP_SCHEMA_VERSION}.`,
    );
  }

  if (typeof sanitized.projectName !== 'string' || sanitized.projectName.trim().length === 0) {
    throw new Error('Project backup is missing a valid "projectName".');
  }
  const projectName = sanitized.projectName.trim().slice(0, MAX_PROJECT_NAME_LENGTH);

  if (typeof sanitized.aspectRatio !== 'string' || !VALID_ASPECT_RATIOS.has(sanitized.aspectRatio as AspectRatio)) {
    throw new Error('Project backup has an invalid "aspectRatio".');
  }
  const aspectRatio = sanitized.aspectRatio as AspectRatio;

  if (typeof sanitized.fps !== 'number' || !Number.isFinite(sanitized.fps) || sanitized.fps <= 0 || sanitized.fps > 240) {
    throw new Error('Project backup has an invalid "fps" value.');
  }

  if (!Array.isArray(sanitized.tracks) || sanitized.tracks.length > MAX_TRACKS) {
    throw new Error('Project backup has an invalid "tracks" list.');
  }
  const tracks: Track[] = sanitized.tracks.map((entry, idx) => {
    if (!isPlainRecord(entry)) {
      throw new Error(`Track at index ${idx} is not an object.`);
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`Track at index ${idx} is missing a valid "id".`);
    }
    if (typeof entry.type !== 'string' || !VALID_TRACK_TYPES.has(entry.type as TrackType)) {
      throw new Error(`Track "${entry.id}" has an invalid "type".`);
    }
    if (entry.volume !== undefined && (typeof entry.volume !== 'number' || !Number.isFinite(entry.volume))) {
      throw new Error(`Track "${entry.id}" has an invalid "volume".`);
    }
    const normalizedVolume =
      typeof entry.volume === 'number'
        ? Math.round(Math.max(0, Math.min(2, entry.volume)) * 100) / 100
        : undefined;
    return {
      id: entry.id,
      type: entry.type as TrackType,
      label: typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim().slice(0, 60) : entry.id,
      muted: Boolean(entry.muted),
      solo: Boolean(entry.solo),
      locked: Boolean(entry.locked),
      visible: entry.visible === undefined ? true : Boolean(entry.visible),
      height: Math.max(32, Math.min(240, toFiniteNumber(entry.height, 64))),
      ...(normalizedVolume !== undefined ? { volume: normalizedVolume } : {}),
    };
  });

  if (!isPlainRecord(sanitized.clips)) {
    throw new Error('Project backup is missing a valid "clips" map.');
  }
  const clipEntries = Object.entries(sanitized.clips);
  if (clipEntries.length > MAX_CLIPS) {
    throw new Error(`Project backup exceeds the maximum of ${MAX_CLIPS} clips.`);
  }

  const clips: Record<string, Clip> = {};
  for (const [clipKey, rawClip] of clipEntries) {
    if (FORBIDDEN_KEYS.has(clipKey)) {
      throw new Error(`Project backup contains forbidden key "${clipKey}".`);
    }
    if (!isPlainRecord(rawClip)) {
      throw new Error(`Clip "${clipKey}" is not an object.`);
    }
    if (typeof rawClip.id !== 'string' || typeof rawClip.trackId !== 'string') {
      throw new Error(`Clip "${clipKey}" is missing required "id" or "trackId".`);
    }
    const startOnTimeline = toFiniteNumber(rawClip.startOnTimeline, NaN);
    const duration = toFiniteNumber(rawClip.duration, NaN);
    if (!Number.isFinite(startOnTimeline) || startOnTimeline < 0 || !Number.isFinite(duration) || duration <= 0) {
      throw new Error(`Clip "${clipKey}" has invalid timing ("startOnTimeline" or "duration").`);
    }
    if (
      rawClip.colorLabel !== undefined &&
      (typeof rawClip.colorLabel !== 'string' ||
        !VALID_CLIP_COLOR_LABELS.has(rawClip.colorLabel as ClipColorLabel))
    ) {
      throw new Error(`Clip "${clipKey}" has an invalid "colorLabel" value.`);
    }
    if (rawClip.disabled !== undefined && typeof rawClip.disabled !== 'boolean') {
      throw new Error(`Clip "${clipKey}" has an invalid "disabled" value.`);
    }
    Object.defineProperty(clips, clipKey, {
      value: rawClip as unknown as Clip,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  const duration = toFiniteNumber(sanitized.duration, NaN);
  if (!Number.isFinite(duration) || duration < 0) {
    throw new Error('Project backup has an invalid "duration".');
  }

  const playhead = Math.max(0, toFiniteNumber(sanitized.playhead, 0));
  const zoom = Math.max(5, Math.min(500, toFiniteNumber(sanitized.zoom, 80)));
  const bpm = Math.max(0, Math.min(400, toFiniteNumber(sanitized.bpm, 0)));
  const rippleMode = Boolean(sanitized.rippleMode);

  const beatMarkers: BeatMarker[] = Array.isArray(sanitized.beatMarkers)
    ? sanitized.beatMarkers
        .filter((m): m is Record<string, unknown> => isPlainRecord(m))
        .map((m) => ({
          time: Math.max(0, toFiniteNumber(m.time, 0)),
          strength: Math.max(0, Math.min(1, toFiniteNumber(m.strength, 0.5))),
        }))
    : [];

  if (sanitized.chapters !== undefined && !Array.isArray(sanitized.chapters)) {
    throw new Error('Project backup "chapters" must be an array.');
  }
  const rawChapters = Array.isArray(sanitized.chapters) ? sanitized.chapters : [];
  if (rawChapters.length > MAX_CHAPTERS) {
    throw new Error(`Project backup exceeds the maximum of ${MAX_CHAPTERS} chapters.`);
  }
  const chapters: TimelineChapter[] = sortChapters(
    rawChapters.map((entry, idx) => {
      if (!isPlainRecord(entry)) {
        throw new Error(`Chapter at index ${idx} is not an object.`);
      }
      if (typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > MAX_CHAPTER_ID_LENGTH) {
        throw new Error(`Chapter at index ${idx} is missing a valid "id".`);
      }
      if (
        typeof entry.time !== 'number' ||
        !Number.isFinite(entry.time) ||
        entry.time < 0 ||
        entry.time > MAX_CHAPTER_TIME_SECONDS
      ) {
        throw new Error(`Chapter "${entry.id}" has an invalid "time" value.`);
      }
      if (typeof entry.label !== 'string' || !entry.label.trim()) {
        throw new Error(`Chapter "${entry.id}" is missing a valid "label".`);
      }
      let color: string | undefined;
      if (entry.color !== undefined) {
        if (
          typeof entry.color !== 'string' ||
          entry.color.trim().length === 0 ||
          entry.color.trim().length > MAX_CHAPTER_COLOR_LENGTH ||
          !SAFE_CHAPTER_COLOR_RE.test(entry.color.trim())
        ) {
          throw new Error(`Chapter "${entry.id}" has an invalid "color" value.`);
        }
        color = entry.color.trim();
      }
      return {
        id: entry.id.trim(),
        time: entry.time,
        label: entry.label.trim().slice(0, MAX_CHAPTER_LABEL_LENGTH),
        ...(color ? { color } : {}),
      };
    }),
  );

  const keyframes: Keyframe[] = Array.isArray(sanitized.keyframes)
    ? (sanitized.keyframes.filter((k) => isPlainRecord(k)) as unknown as Keyframe[])
    : [];

  const captions: CaptionSegment[] = Array.isArray(sanitized.captions)
    ? (sanitized.captions.filter((c) => isPlainRecord(c)) as unknown as CaptionSegment[])
    : [];

  const captionSourceClipId =
    typeof sanitized.captionSourceClipId === 'string' ? sanitized.captionSourceClipId : null;

  let inPoint: number | null = null;
  if (sanitized.inPoint !== undefined && sanitized.inPoint !== null) {
    if (
      typeof sanitized.inPoint !== 'number' ||
      !Number.isFinite(sanitized.inPoint) ||
      sanitized.inPoint < 0 ||
      sanitized.inPoint > MAX_CHAPTER_TIME_SECONDS
    ) {
      throw new Error('Project backup has an invalid "inPoint" value.');
    }
    inPoint = Number(sanitized.inPoint.toFixed(3));
  }

  let outPoint: number | null = null;
  if (sanitized.outPoint !== undefined && sanitized.outPoint !== null) {
    if (
      typeof sanitized.outPoint !== 'number' ||
      !Number.isFinite(sanitized.outPoint) ||
      sanitized.outPoint < 0 ||
      sanitized.outPoint > MAX_CHAPTER_TIME_SECONDS
    ) {
      throw new Error('Project backup has an invalid "outPoint" value.');
    }
    outPoint = Number(sanitized.outPoint.toFixed(3));
  }
  if (inPoint !== null && outPoint !== null && outPoint <= inPoint) {
    outPoint = null;
  }

  if (sanitized.mediaManifest !== undefined && !Array.isArray(sanitized.mediaManifest)) {
    throw new Error('Project backup "mediaManifest" must be an array.');
  }
  const rawManifest = Array.isArray(sanitized.mediaManifest) ? sanitized.mediaManifest : [];
  if (rawManifest.length > MAX_MEDIA_MANIFEST) {
    throw new Error(`Project backup exceeds the maximum of ${MAX_MEDIA_MANIFEST} media manifest entries.`);
  }

  const mediaManifest: BackupMediaManifestEntry[] = rawManifest.map((entry, idx) => {
    if (!isPlainRecord(entry)) {
      throw new Error(`mediaManifest entry at index ${idx} is not an object.`);
    }
    if (typeof entry.id !== 'string' || !entry.id.trim() || typeof entry.name !== 'string' || !entry.name.trim()) {
      throw new Error(`mediaManifest entry at index ${idx} must have non-empty "id" and "name".`);
    }
    if (typeof entry.type !== 'string' || !VALID_MEDIA_TYPES.has(entry.type as MediaFile['type'])) {
      throw new Error(`mediaManifest entry "${entry.name}" has an invalid "type".`);
    }
    return {
      id: entry.id,
      name: entry.name,
      type: entry.type as MediaFile['type'],
      duration: Math.max(0, toFiniteNumber(entry.duration, 0)),
      width: Math.max(0, Math.round(toFiniteNumber(entry.width, 0))),
      height: Math.max(0, Math.round(toFiniteNumber(entry.height, 0))),
    };
  });

  return {
    schemaVersion: PROJECT_BACKUP_SCHEMA_VERSION,
    exportedAt: typeof sanitized.exportedAt === 'string' ? sanitized.exportedAt : new Date().toISOString(),
    projectName,
    aspectRatio,
    fps: sanitized.fps,
    tracks,
    clips,
    duration,
    playhead,
    zoom,
    beatMarkers,
    bpm,
    rippleMode,
    chapters,
    inPoint,
    outPoint,
    keyframes,
    captions,
    captionSourceClipId,
    mediaManifest,
  };
}

/**
 * Load a project (by IndexedDB ID or from the active editor store) and serialize
 * it as a portable `.clipsafe.json` backup payload.
 */
export async function exportProjectBackup(
  projectId?: string,
): Promise<ExportProjectBackupResult | null> {
  const editor = useEditorStore.getState();
  const activeId = editor.activeProjectId || editor.projectId;
  let input: ProjectBackupInput | null = null;

  if (projectId) {
    const loaded = await loadProjectById(projectId);
    if (loaded) {
      try {
        input = {
          projectName: loaded.state.projectName,
          aspectRatio: loaded.state.aspectRatio,
          fps: loaded.state.fps,
          tracks: loaded.state.tracks,
          clips: loaded.state.clips,
          duration: loaded.state.duration,
          playhead: loaded.state.playhead,
          zoom: loaded.state.zoom,
          beatMarkers: loaded.state.beatMarkers,
          bpm: loaded.state.bpm,
          rippleMode: loaded.state.rippleMode,
          chapters: loaded.state.chapters,
          inPoint: loaded.state.inPoint ?? null,
          outPoint: loaded.state.outPoint ?? null,
          keyframes: loaded.keyframes,
          captions: loaded.captions,
          captionSourceClipId: loaded.captionSourceClipId,
          mediaFiles: loaded.mediaFiles,
        };
      } finally {
        if (typeof URL.revokeObjectURL === 'function') {
          for (const media of loaded.mediaFiles) {
            if (media.url.startsWith('blob:')) {
              URL.revokeObjectURL(media.url);
            }
          }
        }
      }
    } else if (projectId !== activeId) {
      return null;
    }
  }

  if (!input) {
    const keyframes = useKeyframeStore.getState().keyframes;
    const captions = useCaptionsStore.getState();
    input = {
      projectName: editor.projectName,
      aspectRatio: editor.aspectRatio,
      fps: editor.fps,
      tracks: editor.tracks,
      clips: editor.clips,
      duration: editor.duration,
      playhead: editor.playhead,
      zoom: editor.zoom,
      beatMarkers: editor.beatMarkers,
      bpm: editor.bpm,
      rippleMode: editor.rippleMode,
      chapters: editor.chapters,
      inPoint: editor.inPoint,
      outPoint: editor.outPoint,
      keyframes,
      captions: captions.segments,
      captionSourceClipId: captions.sourceClipId,
      mediaFiles: editor.mediaFiles,
    };
  }

  const json = serializeProjectBackup(input);
  const backup = parseAndValidateProjectBackup(json);
  const filename = `${sanitizeFilenameSegment(backup.projectName)}.clipsafe.json`;
  return { filename, json, backup };
}

/**
 * Trigger a browser download for a serialized `.clipsafe.json` backup file.
 */
export function triggerProjectBackupDownload(filename: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    document.body.removeChild(anchor);
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * Validate a `.clipsafe.json` string and save it as a new local project in
 * `clipsafe_nle_db`. Returns the new project ID, name, and any referenced
 * local media filenames that the user will need to re-import.
 */
export async function importProjectBackupToIndexedDB(
  rawJson: string,
): Promise<ImportProjectBackupResult> {
  const backup = parseAndValidateProjectBackup(rawJson);
  const projectId = `proj-${crypto.randomUUID().slice(0, 8)}`;

  const state: SerializableProjectState = {
    projectName: backup.projectName,
    aspectRatio: backup.aspectRatio,
    fps: backup.fps,
    tracks: backup.tracks,
    clips: backup.clips,
    duration: backup.duration,
    playhead: backup.playhead,
    zoom: backup.zoom,
    beatMarkers: backup.beatMarkers,
    bpm: backup.bpm,
    rippleMode: backup.rippleMode,
    chapters: backup.chapters,
    inPoint: backup.inPoint,
    outPoint: backup.outPoint,
    updatedAt: Date.now(),
  };

  const now = Date.now();
  const placeholderMap = new Map<string, MediaFile>();
  for (const entry of backup.mediaManifest) {
    placeholderMap.set(entry.id, {
      id: entry.id,
      file: undefined,
      url: '',
      name: entry.name,
      duration: entry.duration,
      width: entry.width,
      height: entry.height,
      size: 0,
      type: entry.type,
      addedAt: now,
      isOffline: true,
    });
  }
  for (const clip of Object.values(backup.clips)) {
    if (clip.type === 'text' || !clip.sourceFileId) continue;
    if (!placeholderMap.has(clip.sourceFileId)) {
      const inferredType: MediaFile['type'] =
        clip.type === 'audio' ? 'audio' : clip.type === 'image' ? 'image' : 'video';
      placeholderMap.set(clip.sourceFileId, {
        id: clip.sourceFileId,
        file: undefined,
        url: '',
        name: clip.sourceFileName || `Missing media (${clip.sourceFileId.slice(0, 8)})`,
        duration: clip.sourceDuration || clip.duration || 0,
        width: 0,
        height: 0,
        size: 0,
        type: inferredType,
        addedAt: now,
        isOffline: true,
      });
    }
  }
  const offlinePlaceholders = Array.from(placeholderMap.values());

  const savedAt = await saveProjectToIndexedDB(
    projectId,
    state,
    offlinePlaceholders,
    backup.keyframes,
    backup.captions,
    backup.captionSourceClipId,
  );
  if (savedAt === null) {
    throw new Error('Could not save imported project to local browser storage (IndexedDB unavailable).');
  }

  const missingSet = new Set<string>();
  for (const entry of backup.mediaManifest) {
    if (entry.name.trim()) {
      missingSet.add(entry.name.trim());
    }
  }
  for (const clip of Object.values(backup.clips)) {
    if (clip.type !== 'text' && typeof clip.sourceFileName === 'string' && clip.sourceFileName.trim()) {
      missingSet.add(clip.sourceFileName.trim());
    }
  }

  return {
    projectId,
    projectName: backup.projectName,
    missingMediaNames: Array.from(missingSet),
  };
}

import { openDB, type IDBPDatabase } from 'idb';
import type { MediaFile, SerializableProjectState } from '@/stores/editorStore';
import type { Keyframe } from '@/stores/keyframeStore';
import type { CaptionSegment } from '@/stores/captionsStore';
import {
  clearDraft,
  isQuotaExceededError,
  loadDraftSummary,
  loadHydratedDraft,
  type DraftSummary,
} from '@/lib/draftStorage';

export { isQuotaExceededError };

const DB_NAME = 'clipsafe_nle_db';
const DB_VERSION = 1;
const PROJECT_STORE = 'projects';
const MEDIA_STORE = 'media';

export const DEFAULT_PROJECT_ID = 'default-project';
export const LEGACY_CURRENT_PROJECT_ID = 'current';

interface StoredProjectRecord {
  id: string;
  state: SerializableProjectState;
  keyframes: Keyframe[];
  captions: CaptionSegment[];
  captionSourceClipId: string | null;
  mediaIds: string[];
}

interface StoredMediaRecord {
  id: string;
  projectId: string;
  file?: Blob;
  name: string;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  type: 'video' | 'audio' | 'image';
  addedAt: number;
  thumbnailUrl?: string;
  waveform?: number[];
  isOffline?: boolean;
}

export interface ProjectSummary extends DraftSummary {
  captionCount?: number;
}

export interface SavedProjectMeta {
  id: string;
  projectName: string;
  updatedAt: number;
  clipCount: number;
  mediaCount: number;
  duration: number;
}

export interface LoadedProjectData {
  state: SerializableProjectState;
  mediaFiles: MediaFile[];
  keyframes: Keyframe[];
  captions: CaptionSegment[];
  captionSourceClipId: string | null;
}

export interface SaveProjectInput {
  activeProjectId?: string;
  projectId?: string;
  state: SerializableProjectState;
  mediaFiles?: MediaFile[];
  keyframes?: Keyframe[];
  captions?: CaptionSegment[];
  captionSourceClipId?: string | null;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function resetPersistenceDbForTesting(): void {
  dbPromise = null;
}

async function getDb(): Promise<IDBPDatabase | null> {
  if (!isIndexedDBAvailable()) return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(PROJECT_STORE)) {
          db.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        }
      },
    });
  }
  try {
    return await dbPromise;
  } catch {
    dbPromise = null;
    return null;
  }
}

function toSavedProjectMeta(record: StoredProjectRecord): SavedProjectMeta {
  const clips = record.state?.clips || {};
  const clipCount = Object.keys(clips).length;
  const mediaCount = Array.isArray(record.mediaIds) ? record.mediaIds.length : 0;
  const duration = Number.isFinite(record.state?.duration) ? record.state.duration : 0;
  return {
    id: record.id,
    projectName: record.state?.projectName || 'Untitled Project',
    updatedAt: record.state?.updatedAt || 0,
    clipCount,
    mediaCount,
    duration,
  };
}

function normalizeTracksForPersistence(tracks: SerializableProjectState['tracks']): SerializableProjectState['tracks'] {
  if (!Array.isArray(tracks)) return [];
  return tracks.map((track) => {
    if (track.volume === undefined) return track;
    if (typeof track.volume !== 'number' || !Number.isFinite(track.volume)) {
      const { volume: _ignored, ...rest } = track;
      void _ignored;
      return rest;
    }
    return {
      ...track,
      volume: Math.round(Math.max(0, Math.min(2, track.volume)) * 100) / 100,
    };
  });
}

function cloneJsonData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Backwards-compatibility helper: if a user has a pre-multi-project draft stored
 * under the legacy `'current'` key and no record under `targetProjectId`,
 * migrate `'current'` to `targetProjectId` seamlessly.
 */
async function migrateLegacyCurrentSlotIfNeeded(
  db: IDBPDatabase,
  targetProjectId: string,
): Promise<boolean> {
  if (!targetProjectId || targetProjectId === LEGACY_CURRENT_PROJECT_ID) {
    return false;
  }
  try {
    const existing = (await db.get(PROJECT_STORE, targetProjectId)) as StoredProjectRecord | undefined;
    if (existing) return false;

    const legacyCurrent = (await db.get(PROJECT_STORE, LEGACY_CURRENT_PROJECT_ID)) as
      | StoredProjectRecord
      | undefined;
    if (!legacyCurrent || !legacyCurrent.state) return false;

    const tx = db.transaction([PROJECT_STORE], 'readwrite');
    const projectStore = tx.objectStore(PROJECT_STORE);
    await projectStore.put({
      ...legacyCurrent,
      id: targetProjectId,
    });
    await projectStore.delete(LEGACY_CURRENT_PROJECT_ID);
    await tx.done;
    return true;
  } catch {
    return false;
  }
}

export async function saveProjectToIndexedDB(input: SaveProjectInput): Promise<number | null>;
export async function saveProjectToIndexedDB(
  projectId: string,
  state: SerializableProjectState,
  mediaFiles: MediaFile[],
  keyframes: Keyframe[],
  captions: CaptionSegment[],
  captionSourceClipId: string | null,
): Promise<number | null>;
export async function saveProjectToIndexedDB(
  projectIdOrInput: string | SaveProjectInput,
  stateArg?: SerializableProjectState,
  mediaFilesArg?: MediaFile[],
  keyframesArg?: Keyframe[],
  captionsArg?: CaptionSegment[],
  captionSourceClipIdArg?: string | null,
): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;

  const isInputObj = typeof projectIdOrInput === 'object' && projectIdOrInput !== null;
  const projectId = isInputObj
    ? projectIdOrInput.activeProjectId || projectIdOrInput.projectId || DEFAULT_PROJECT_ID
    : projectIdOrInput;
  const state = isInputObj ? projectIdOrInput.state : stateArg!;
  const mediaFiles = isInputObj ? projectIdOrInput.mediaFiles ?? [] : mediaFilesArg ?? [];
  const keyframes = isInputObj ? projectIdOrInput.keyframes ?? [] : keyframesArg ?? [];
  const captions = isInputObj ? projectIdOrInput.captions ?? [] : captionsArg ?? [];
  const captionSourceClipId = isInputObj
    ? projectIdOrInput.captionSourceClipId ?? null
    : captionSourceClipIdArg ?? null;

  const savedAt = state.updatedAt || Date.now();
  const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
  const projectStore = tx.objectStore(PROJECT_STORE);
  const mediaStore = tx.objectStore(MEDIA_STORE);

  // Reference-counted GC across ALL saved projects so editing one project
  // never deletes media blobs still referenced by another saved project.
  const allProjects = (await projectStore.getAll()) as StoredProjectRecord[];
  const referencedMediaIds = new Set<string>(mediaFiles.map((m) => m.id));
  for (const other of allProjects) {
    if (other.id === projectId) continue;
    for (const mediaId of other.mediaIds || []) {
      referencedMediaIds.add(mediaId);
    }
  }

  const existingMedia = (await mediaStore.getAll()) as StoredMediaRecord[];
  const existingMediaMap = new Map<string, StoredMediaRecord>();
  for (const record of existingMedia) {
    if (!referencedMediaIds.has(record.id)) {
      await mediaStore.delete(record.id);
    } else {
      existingMediaMap.set(record.id, record);
    }
  }

  // Persist deduplicated media blobs (including offline placeholders and relink upgrades)
  for (const m of mediaFiles) {
    const existing = existingMediaMap.get(m.id);
    const isOffline = Boolean(m.isOffline || !m.file);
    const existingOffline = Boolean(!existing || existing.isOffline || !(existing.file instanceof Blob));

    if (!existing || (!isOffline && existingOffline)) {
      const record: StoredMediaRecord = {
        id: m.id,
        projectId,
        file: isOffline ? undefined : m.file,
        name: m.name,
        mimeType: !isOffline && m.file ? m.file.type || 'application/octet-stream' : '',
        duration: m.duration,
        width: m.width,
        height: m.height,
        size: m.size,
        type: m.type,
        addedAt: m.addedAt,
        thumbnailUrl: m.thumbnailUrl,
        waveform: m.waveform,
        isOffline,
      };
      await mediaStore.put(record);
    } else if (
      (m.waveform && !existing.waveform) ||
      (m.thumbnailUrl && !existing.thumbnailUrl)
    ) {
      await mediaStore.put({
        ...existing,
        thumbnailUrl: m.thumbnailUrl ?? existing.thumbnailUrl,
        waveform: m.waveform ?? existing.waveform,
      });
    }
  }

  const projectRecord: StoredProjectRecord = {
    id: projectId,
    state: {
      ...state,
      tracks: normalizeTracksForPersistence(state.tracks),
      updatedAt: savedAt,
    },
    keyframes,
    captions,
    captionSourceClipId,
    mediaIds: mediaFiles.map((m) => m.id),
  };
  await projectStore.put(projectRecord);

  await tx.done;
  return savedAt;
}

export async function listSavedProjects(): Promise<SavedProjectMeta[]> {
  const db = await getDb();
  if (!db) return [];

  try {
    const records = (await db.getAll(PROJECT_STORE)) as StoredProjectRecord[];
    return records
      .filter((r): r is StoredProjectRecord => Boolean(r && r.id && r.state))
      .map(toSavedProjectMeta)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadProjectSummary(projectId: string): Promise<ProjectSummary | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    if (projectId === DEFAULT_PROJECT_ID) {
      await migrateLegacyCurrentSlotIfNeeded(db, projectId);
    }
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!record || !record.state) return null;

    const clipCount = Object.keys(record.state.clips || {}).length;
    const mediaCount = Array.isArray(record.mediaIds) ? record.mediaIds.length : 0;
    const captionCount = Array.isArray(record.captions) ? record.captions.length : 0;

    if (clipCount === 0 && mediaCount === 0 && captionCount === 0) {
      return null;
    }

    return {
      projectName: record.state.projectName || 'Untitled Project',
      savedAt: record.state.updatedAt || Date.now(),
      clipCount,
      mediaCount,
      trackCount: Array.isArray(record.state.tracks) ? record.state.tracks.length : 0,
      captionCount,
    };
  } catch {
    return null;
  }
}

export async function loadProjectFromIndexedDB(projectId: string): Promise<LoadedProjectData | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    if (projectId === DEFAULT_PROJECT_ID) {
      await migrateLegacyCurrentSlotIfNeeded(db, projectId);
    }
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!record || !record.state) return null;

    const mediaFiles: MediaFile[] = [];
    const loadedMediaIds = new Set<string>();
    for (const mediaId of record.mediaIds || []) {
      const m = (await db.get(MEDIA_STORE, mediaId)) as StoredMediaRecord | undefined;
      if (!m) continue;
      loadedMediaIds.add(m.id);
      if (m.isOffline || !(m.file instanceof Blob)) {
        mediaFiles.push({
          id: m.id,
          file: undefined,
          url: '',
          name: m.name,
          duration: m.duration,
          width: m.width,
          height: m.height,
          size: m.size || 0,
          type: m.type,
          addedAt: m.addedAt,
          thumbnailUrl: m.thumbnailUrl,
          waveform: m.waveform,
          isOffline: true,
        });
        continue;
      }
      const file = m.file instanceof File && m.file.name === m.name
        ? m.file
        : new File([m.file], m.name, { type: m.mimeType });
      const url = URL.createObjectURL(file);
      mediaFiles.push({
        id: m.id,
        file,
        url,
        name: m.name,
        duration: m.duration,
        width: m.width,
        height: m.height,
        size: m.size,
        type: m.type,
        addedAt: m.addedAt,
        thumbnailUrl: m.thumbnailUrl,
        waveform: m.waveform,
        isOffline: false,
      });
    }

    // Preserve offline placeholders for any non-text timeline clips whose source media
    // is missing from IndexedDB (e.g., backups imported before placeholder storage).
    for (const clip of Object.values(record.state.clips || {})) {
      if (clip.type === 'text' || !clip.sourceFileId || loadedMediaIds.has(clip.sourceFileId)) {
        continue;
      }
      loadedMediaIds.add(clip.sourceFileId);
      const inferredType: MediaFile['type'] =
        clip.type === 'audio' ? 'audio' : clip.type === 'image' ? 'image' : 'video';
      mediaFiles.push({
        id: clip.sourceFileId,
        file: undefined,
        url: '',
        name: clip.sourceFileName || `Missing media (${clip.sourceFileId.slice(0, 8)})`,
        duration: clip.sourceDuration || clip.duration || 0,
        width: 0,
        height: 0,
        size: 0,
        type: inferredType,
        addedAt: record.state.updatedAt || Date.now(),
        isOffline: true,
      });
    }

    return {
      state: {
        ...record.state,
        tracks: normalizeTracksForPersistence(record.state.tracks),
      },
      mediaFiles,
      keyframes: record.keyframes || [],
      captions: record.captions || [],
      captionSourceClipId: record.captionSourceClipId || null,
    };
  } catch {
    return null;
  }
}

export async function loadProjectById(projectId: string): Promise<LoadedProjectData | null> {
  return loadProjectFromIndexedDB(projectId);
}

export async function duplicateSavedProject(
  projectId: string,
  newName?: string,
): Promise<SavedProjectMeta | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    const source = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!source || !source.state) return null;

    const now = Date.now();
    const newId = `proj-${crypto.randomUUID().slice(0, 8)}`;
    const baseName = source.state.projectName || 'Untitled Project';
    const duplicatedName = newName?.trim() || `${baseName} (Copy)`;

    const clonedRecord: StoredProjectRecord = {
      id: newId,
      state: {
        ...cloneJsonData(source.state),
        projectName: duplicatedName,
        updatedAt: now,
      },
      keyframes: cloneJsonData(source.keyframes || []),
      captions: cloneJsonData(source.captions || []),
      captionSourceClipId: source.captionSourceClipId || null,
      // Share mediaIds by reference so large blobs are not duplicated in IndexedDB
      mediaIds: [...(source.mediaIds || [])],
    };

    await db.put(PROJECT_STORE, clonedRecord);
    return toSavedProjectMeta(clonedRecord);
  } catch {
    return null;
  }
}

export async function renameSavedProject(projectId: string, newName: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  try {
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!record || !record.state) return false;

    const trimmed = newName.trim() || 'Untitled Project';
    const updated: StoredProjectRecord = {
      ...record,
      state: {
        ...record.state,
        projectName: trimmed,
        updatedAt: Date.now(),
      },
    };
    await db.put(PROJECT_STORE, updated);
    return true;
  } catch {
    return false;
  }
}

export async function deleteSavedProject(projectId: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  try {
    const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
    const projectStore = tx.objectStore(PROJECT_STORE);
    const mediaStore = tx.objectStore(MEDIA_STORE);

    await projectStore.delete(projectId);

    // Reference-counted GC: only remove media blobs not referenced by any remaining project
    const remainingProjects = (await projectStore.getAll()) as StoredProjectRecord[];
    const referencedIds = new Set<string>();
    for (const proj of remainingProjects) {
      for (const mediaId of proj.mediaIds || []) {
        referencedIds.add(mediaId);
      }
    }

    const allMedia = (await mediaStore.getAll()) as StoredMediaRecord[];
    for (const media of allMedia) {
      if (!referencedIds.has(media.id)) {
        await mediaStore.delete(media.id);
      }
    }

    await tx.done;
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function deleteProjectMediaBlob(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  try {
    const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
    const projectStore = tx.objectStore(PROJECT_STORE);
    const mediaStore = tx.objectStore(MEDIA_STORE);

    const allProjects = (await projectStore.getAll()) as StoredProjectRecord[];
    const isStillReferenced = allProjects.some(
      (proj) => Array.isArray(proj.mediaIds) && proj.mediaIds.includes(id),
    );
    if (!isStillReferenced) {
      await mediaStore.delete(id);
    }
    await tx.done;
  } catch {
    // Non-fatal cleanup error
  }
}

export async function clearProjectFromIndexedDB(projectId: string): Promise<void> {
  await deleteSavedProject(projectId);

  // Also clear legacy clipsafe-drafts store so no stale recovery banner reappears
  await clearDraft().catch(() => {});
}

/**
 * One-time migration:
 * 1. Migrate legacy `'current'` slot inside `clipsafe_nle_db` to `projectId` if present.
 * 2. If `clipsafe_nle_db` is empty for this project and legacy `clipsafe-drafts` has data,
 *    import it into `clipsafe_nle_db` and clear `clipsafe-drafts`.
 */
export async function migrateLegacyDraftIfNeeded(projectId: string): Promise<boolean> {
  const db = await getDb();
  if (db) {
    const migratedCurrent = await migrateLegacyCurrentSlotIfNeeded(db, projectId);
    if (migratedCurrent) {
      return true;
    }
  }

  const existing = await loadProjectSummary(projectId);
  if (existing) {
    return false;
  }

  const legacySummary = await loadDraftSummary();
  if (!legacySummary) {
    return false;
  }

  const legacyDraft = await loadHydratedDraft();
  if (!legacyDraft) {
    await clearDraft().catch(() => {});
    return false;
  }

  try {
    await saveProjectToIndexedDB(
      projectId,
      {
        projectName: legacyDraft.projectName,
        aspectRatio: '16:9',
        fps: 30,
        tracks: legacyDraft.tracks,
        clips: legacyDraft.clips,
        duration: legacyDraft.duration,
        playhead: legacyDraft.playhead,
        zoom: legacyDraft.zoom,
        beatMarkers: legacyDraft.beatMarkers,
        bpm: legacyDraft.bpm,
        rippleMode: legacyDraft.rippleMode,
        updatedAt: legacySummary.savedAt,
      },
      legacyDraft.mediaFiles,
      [],
      [],
      null,
    );
    await clearDraft().catch(() => {});
    return true;
  } catch {
    return false;
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      for (const file of legacyDraft.mediaFiles) {
        if (file.url.startsWith('blob:')) {
          URL.revokeObjectURL(file.url);
        }
      }
    }
  }
}

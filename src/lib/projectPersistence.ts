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
  file: Blob;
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
}

export interface ProjectSummary extends DraftSummary {
  captionCount?: number;
}

export interface LoadedProjectData {
  state: SerializableProjectState;
  mediaFiles: MediaFile[];
  keyframes: Keyframe[];
  captions: CaptionSegment[];
  captionSourceClipId: string | null;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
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

export async function saveProjectToIndexedDB(
  projectId: string,
  state: SerializableProjectState,
  mediaFiles: MediaFile[],
  keyframes: Keyframe[],
  captions: CaptionSegment[],
  captionSourceClipId: string | null,
): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;

  const savedAt = state.updatedAt || Date.now();
  const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
  const projectStore = tx.objectStore(PROJECT_STORE);
  const mediaStore = tx.objectStore(MEDIA_STORE);

  const activeIds = new Set(mediaFiles.map((m) => m.id));

  // Garbage-collect orphaned media blobs belonging to this project
  const existingMedia = (await mediaStore.getAll()) as StoredMediaRecord[];
  const existingIds = new Set<string>();
  for (const record of existingMedia) {
    if ((!record.projectId || record.projectId === projectId) && !activeIds.has(record.id)) {
      await mediaStore.delete(record.id);
    } else {
      existingIds.add(record.id);
    }
  }

  // Persist deduplicated media blobs (skip already-stored blobs)
  for (const m of mediaFiles) {
    if (!existingIds.has(m.id)) {
      const record: StoredMediaRecord = {
        id: m.id,
        projectId,
        file: m.file,
        name: m.name,
        mimeType: m.file.type || 'application/octet-stream',
        duration: m.duration,
        width: m.width,
        height: m.height,
        size: m.size,
        type: m.type,
        addedAt: m.addedAt,
        thumbnailUrl: m.thumbnailUrl,
        waveform: m.waveform,
      };
      await mediaStore.put(record);
    }
  }

  const projectRecord: StoredProjectRecord = {
    id: projectId,
    state: { ...state, updatedAt: savedAt },
    keyframes,
    captions,
    captionSourceClipId,
    mediaIds: mediaFiles.map((m) => m.id),
  };
  await projectStore.put(projectRecord);

  await tx.done;
  return savedAt;
}

export async function loadProjectSummary(projectId: string): Promise<ProjectSummary | null> {
  const db = await getDb();
  if (!db) return null;

  try {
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
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!record || !record.state) return null;

    const mediaFiles: MediaFile[] = [];
    for (const mediaId of record.mediaIds || []) {
      const m = (await db.get(MEDIA_STORE, mediaId)) as StoredMediaRecord | undefined;
      if (!m || !(m.file instanceof Blob)) continue;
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
      });
    }

    return {
      state: record.state,
      mediaFiles,
      keyframes: record.keyframes || [],
      captions: record.captions || [],
      captionSourceClipId: record.captionSourceClipId || null,
    };
  } catch {
    return null;
  }
}

export async function deleteProjectMediaBlob(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  try {
    await db.delete(MEDIA_STORE, id);
  } catch {
    // Non-fatal cleanup error
  }
}

export async function clearProjectFromIndexedDB(projectId: string): Promise<void> {
  const db = await getDb();
  if (db) {
    try {
      const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
      const projectStore = tx.objectStore(PROJECT_STORE);
      const mediaStore = tx.objectStore(MEDIA_STORE);
      const record = (await projectStore.get(projectId)) as StoredProjectRecord | undefined;
      await projectStore.delete(projectId);

      const idsToDelete = new Set<string>(record?.mediaIds || []);
      const allMedia = (await mediaStore.getAll()) as StoredMediaRecord[];
      for (const m of allMedia) {
        if (!m.projectId || m.projectId === projectId) {
          idsToDelete.add(m.id);
        }
      }
      for (const mediaId of idsToDelete) {
        await mediaStore.delete(mediaId);
      }
      await tx.done;
    } catch {
      // Ignore storage cleanup errors
    }
  }

  // Also clear legacy clipsafe-drafts store so no stale recovery banner reappears
  await clearDraft().catch(() => {});
}

/**
 * One-time migration: if clipsafe_nle_db is empty for this project and legacy
 * clipsafe-drafts has data, import it into clipsafe_nle_db and clear clipsafe-drafts.
 */
export async function migrateLegacyDraftIfNeeded(projectId: string): Promise<boolean> {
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

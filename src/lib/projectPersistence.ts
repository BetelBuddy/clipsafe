import { openDB, type IDBPDatabase } from 'idb';
import type { MediaFile, SerializableProjectState } from '@/stores/editorStore';
import type { Keyframe } from '@/stores/keyframeStore';
import type { CaptionSegment } from '@/stores/captionsStore';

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
): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  try {
    const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
    const projectRecord: StoredProjectRecord = {
      id: projectId,
      state,
      keyframes,
      captions,
      captionSourceClipId,
      mediaIds: mediaFiles.map((m) => m.id),
    };
    await tx.objectStore(PROJECT_STORE).put(projectRecord);

    const mediaStore = tx.objectStore(MEDIA_STORE);
    for (const m of mediaFiles) {
      const existing = await mediaStore.get(m.id);
      if (!existing) {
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

    await tx.done;
    return true;
  } catch {
    return false;
  }
}

export async function loadProjectFromIndexedDB(projectId: string): Promise<{
  state: SerializableProjectState;
  mediaFiles: MediaFile[];
  keyframes: Keyframe[];
  captions: CaptionSegment[];
  captionSourceClipId: string | null;
} | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    if (!record) return null;

    const mediaFiles: MediaFile[] = [];
    for (const mediaId of record.mediaIds || []) {
      const m = (await db.get(MEDIA_STORE, mediaId)) as StoredMediaRecord | undefined;
      if (!m) continue;
      const file = new File([m.file], m.name, { type: m.mimeType });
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

export async function clearProjectFromIndexedDB(projectId: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  try {
    const record = (await db.get(PROJECT_STORE, projectId)) as StoredProjectRecord | undefined;
    const tx = db.transaction([PROJECT_STORE, MEDIA_STORE], 'readwrite');
    await tx.objectStore(PROJECT_STORE).delete(projectId);
    if (record?.mediaIds) {
      for (const mediaId of record.mediaIds) {
        await tx.objectStore(MEDIA_STORE).delete(mediaId);
      }
    }
    await tx.done;
  } catch {
    // Ignore storage cleanup errors
  }
}

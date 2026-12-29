import type { BeatMarker, Clip, MediaFile, Track } from '@/stores/editorStore';
import { rehydrateMediaFile, type PersistedMediaMetadata } from '@/lib/mediaImport';

const DB_NAME = 'clipsafe-drafts';
const DB_VERSION = 1;
const DRAFTS_STORE = 'drafts';
const MEDIA_BLOBS_STORE = 'mediaBlobs';
const CURRENT_DRAFT_ID = 'current';

export interface PersistedDraft {
  id: typeof CURRENT_DRAFT_ID;
  version: 1;
  savedAt: number;
  projectName: string;
  tracks: Track[];
  clips: Record<string, Clip>;
  playhead: number;
  zoom: number;
  duration: number;
  beatMarkers: BeatMarker[];
  bpm: number;
  rippleMode: boolean;
  media: PersistedMediaMetadata[];
}

export interface PersistedMediaBlobRecord {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  lastModified: number;
}

export interface DraftSummary {
  projectName: string;
  savedAt: number;
  clipCount: number;
  mediaCount: number;
  trackCount: number;
}

export interface HydratedDraft {
  projectName: string;
  mediaFiles: MediaFile[];
  tracks: Track[];
  clips: Record<string, Clip>;
  playhead: number;
  zoom: number;
  duration: number;
  beatMarkers: BeatMarker[];
  bpm: number;
  rippleMode: boolean;
}

export interface DraftSavePayload {
  projectName: string;
  mediaFiles: MediaFile[];
  tracks: Track[];
  clips: Record<string, Clip>;
  playhead: number;
  zoom: number;
  duration: number;
  beatMarkers: BeatMarker[];
  bpm: number;
  rippleMode: boolean;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  if (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  ) {
    return true;
  }
  return typeof e.message === 'string' && e.message.toLowerCase().includes('quota');
}

function getIndexedDB(): IDBFactory | null {
  if (typeof globalThis === 'undefined' || !('indexedDB' in globalThis)) {
    return null;
  }
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

function openDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb = getIndexedDB();
    if (!idb) {
      reject(new Error('IndexedDB is not available'));
      return;
    }

    const request = idb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
        db.createObjectStore(DRAFTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MEDIA_BLOBS_STORE)) {
        db.createObjectStore(MEDIA_BLOBS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open draft database'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function isValidTrack(value: unknown): value is Track {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    (t.type === 'video' || t.type === 'audio' || t.type === 'text') &&
    typeof t.label === 'string' &&
    typeof t.muted === 'boolean' &&
    typeof t.locked === 'boolean' &&
    typeof t.height === 'number'
  );
}

function isValidClip(value: unknown): value is Clip {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.trackId === 'string' &&
    typeof c.sourceFileId === 'string' &&
    typeof c.sourceFileName === 'string' &&
    typeof c.startOnTimeline === 'number' &&
    typeof c.trimStart === 'number' &&
    typeof c.trimEnd === 'number' &&
    typeof c.duration === 'number' &&
    Array.isArray(c.filters) &&
    typeof c.color === 'string' &&
    typeof c.label === 'string'
  );
}

function isValidMediaMetadata(value: unknown): value is PersistedMediaMetadata {
  if (!value || typeof value !== 'object') return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.name === 'string' &&
    (m.type === 'video' || m.type === 'audio' || m.type === 'image') &&
    typeof m.size === 'number'
  );
}

function isValidPersistedDraft(value: unknown): value is PersistedDraft {
  if (!value || typeof value !== 'object') return false;
  const d = value as Record<string, unknown>;
  if (d.id !== CURRENT_DRAFT_ID) return false;
  if (typeof d.projectName !== 'string') return false;
  if (typeof d.savedAt !== 'number' || !Number.isFinite(d.savedAt)) return false;
  if (!Array.isArray(d.tracks) || !d.tracks.every(isValidTrack)) return false;
  if (!d.clips || typeof d.clips !== 'object' || Array.isArray(d.clips)) return false;
  if (!Object.values(d.clips as Record<string, unknown>).every(isValidClip)) return false;
  if (typeof d.playhead !== 'number' || !Number.isFinite(d.playhead)) return false;
  if (typeof d.zoom !== 'number' || !Number.isFinite(d.zoom)) return false;
  if (typeof d.duration !== 'number' || !Number.isFinite(d.duration)) return false;
  if (!Array.isArray(d.beatMarkers)) return false;
  if (typeof d.bpm !== 'number' || !Number.isFinite(d.bpm)) return false;
  if (typeof d.rippleMode !== 'boolean') return false;
  if (!Array.isArray(d.media) || !d.media.every(isValidMediaMetadata)) return false;
  return true;
}

function toFile(record: PersistedMediaBlobRecord, meta: PersistedMediaMetadata): File {
  const name = meta.name || record.name || 'media';
  const type = meta.mimeType || record.type || record.blob.type || '';
  const lastModified = meta.lastModified ?? record.lastModified ?? Date.now();
  if (record.blob instanceof File && record.blob.name === name) {
    return record.blob;
  }
  return new File([record.blob], name, { type, lastModified });
}

export async function saveDraft(payload: DraftSavePayload): Promise<number> {
  const db = await openDraftDatabase();
  const savedAt = Date.now();

  try {
    const tx = db.transaction([DRAFTS_STORE, MEDIA_BLOBS_STORE], 'readwrite');
    const draftStore = tx.objectStore(DRAFTS_STORE);
    const blobStore = tx.objectStore(MEDIA_BLOBS_STORE);
    const done = transactionDone(tx);

    const activeIds = new Set(payload.mediaFiles.map((m) => m.id));
    const keysReq = blobStore.getAllKeys();

    keysReq.onsuccess = () => {
      const existingKeys = (keysReq.result as IDBValidKey[]).map(String);
      const existingKeySet = new Set(existingKeys);

      // Remove orphaned blobs no longer referenced by the project
      for (const key of existingKeySet) {
        if (!activeIds.has(key)) {
          blobStore.delete(key);
        }
      }

      // Persist newly added media blobs
      for (const media of payload.mediaFiles) {
        if (!existingKeySet.has(media.id) && media.file) {
          const blobRecord: PersistedMediaBlobRecord = {
            id: media.id,
            blob: media.file,
            name: media.name,
            type: media.file.type,
            lastModified: media.file.lastModified,
          };
          blobStore.put(blobRecord);
        }
      }

      const record: PersistedDraft = {
        id: CURRENT_DRAFT_ID,
        version: 1,
        savedAt,
        projectName: payload.projectName,
        tracks: payload.tracks,
        clips: payload.clips,
        playhead: payload.playhead,
        zoom: payload.zoom,
        duration: payload.duration,
        beatMarkers: payload.beatMarkers,
        bpm: payload.bpm,
        rippleMode: payload.rippleMode,
        media: payload.mediaFiles.map((m) => ({
          id: m.id,
          name: m.name,
          duration: m.duration,
          width: m.width,
          height: m.height,
          size: m.size,
          type: m.type,
          addedAt: m.addedAt,
          thumbnailUrl: m.thumbnailUrl,
          mimeType: m.file?.type ?? '',
          lastModified: m.file?.lastModified ?? 0,
        })),
      };

      draftStore.put(record);
    };

    await done;
    return savedAt;
  } finally {
    db.close();
  }
}

export async function loadDraftSummary(): Promise<DraftSummary | null> {
  if (!getIndexedDB()) return null;

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();
    const tx = db.transaction(DRAFTS_STORE, 'readonly');
    const done = transactionDone(tx);
    const raw = await requestToPromise(tx.objectStore(DRAFTS_STORE).get(CURRENT_DRAFT_ID));
    await done;

    if (!raw) return null;
    if (!isValidPersistedDraft(raw)) {
      await clearDraft().catch(() => {});
      return null;
    }

    return {
      projectName: raw.projectName,
      savedAt: raw.savedAt,
      clipCount: Object.keys(raw.clips).length,
      mediaCount: raw.media.length,
      trackCount: raw.tracks.length,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function loadHydratedDraft(): Promise<HydratedDraft | null> {
  if (!getIndexedDB()) return null;

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();

    // First read the draft metadata
    const draftTx = db.transaction(DRAFTS_STORE, 'readonly');
    const draftDone = transactionDone(draftTx);
    const rawDraft = await requestToPromise(draftTx.objectStore(DRAFTS_STORE).get(CURRENT_DRAFT_ID));
    await draftDone;

    if (!rawDraft || !isValidPersistedDraft(rawDraft)) {
      await clearDraft().catch(() => {});
      return null;
    }

    // Then read all referenced media blobs in a fresh readonly transaction
    const blobTx = db.transaction(MEDIA_BLOBS_STORE, 'readonly');
    const blobDone = transactionDone(blobTx);
    const blobStore = blobTx.objectStore(MEDIA_BLOBS_STORE);
    const blobEntries = await Promise.all(
      rawDraft.media.map(async (meta) => {
        const record = (await requestToPromise(blobStore.get(meta.id))) as PersistedMediaBlobRecord | undefined;
        return { meta, record };
      }),
    );
    await blobDone;

    const mediaFiles: MediaFile[] = [];
    for (const { meta, record } of blobEntries) {
      if (!record || !(record.blob instanceof Blob)) {
        // Missing or corrupted blob: skip safely without crashing
        continue;
      }
      const file = toFile(record, meta);
      mediaFiles.push(rehydrateMediaFile(file, meta));
    }

    return {
      projectName: rawDraft.projectName,
      mediaFiles,
      tracks: rawDraft.tracks,
      clips: rawDraft.clips,
      playhead: rawDraft.playhead,
      zoom: rawDraft.zoom,
      duration: rawDraft.duration,
      beatMarkers: rawDraft.beatMarkers,
      bpm: rawDraft.bpm,
      rippleMode: rawDraft.rippleMode,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function deleteMediaBlob(id: string): Promise<void> {
  if (!getIndexedDB()) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();
    const tx = db.transaction(MEDIA_BLOBS_STORE, 'readwrite');
    tx.objectStore(MEDIA_BLOBS_STORE).delete(id);
    await transactionDone(tx);
  } catch {
    // Non-fatal cleanup error
  } finally {
    db?.close();
  }
}

export async function clearDraft(): Promise<void> {
  if (!getIndexedDB()) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openDraftDatabase();
    const tx = db.transaction([DRAFTS_STORE, MEDIA_BLOBS_STORE], 'readwrite');
    tx.objectStore(DRAFTS_STORE).clear();
    tx.objectStore(MEDIA_BLOBS_STORE).clear();
    await transactionDone(tx);
  } catch {
    // Non-fatal cleanup error
  } finally {
    db?.close();
  }
}

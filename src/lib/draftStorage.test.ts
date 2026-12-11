import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDraft,
  deleteMediaBlob,
  isQuotaExceededError,
  loadDraftSummary,
  loadHydratedDraft,
  saveDraft,
  type DraftSavePayload,
} from './draftStorage';
import type { MediaFile } from '@/stores/editorStore';

interface MockStore {
  data: Map<string, unknown>;
}

function createMockIndexedDB(options?: { failPutWithError?: Error }) {
  const stores = new Map<string, MockStore>();

  const makeRequest = <T>(executor: () => T): IDBRequest<T> => {
    const req = {
      result: undefined as unknown as T,
      error: null as DOMException | null,
      onsuccess: null as ((ev: Event) => void) | null,
      onerror: null as ((ev: Event) => void) | null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.(new Event('success'));
      } catch (err) {
        req.error = err as DOMException;
        req.onerror?.(new Event('error'));
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  const factory = {
    open: () => {
      const req = {
        result: null as unknown as IDBDatabase,
        error: null as DOMException | null,
        onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => void) | null,
        onsuccess: null as ((ev: Event) => void) | null,
        onerror: null as ((ev: Event) => void) | null,
      };

      const db = {
        objectStoreNames: {
          contains: (name: string) => stores.has(name),
        },
        createObjectStore: (name: string) => {
          if (!stores.has(name)) stores.set(name, { data: new Map() });
          return {};
        },
        transaction: () => {
          let pendingRequests = 0;
          let finished = false;

          const tx = {
            error: null as DOMException | null,
            oncomplete: null as ((ev: Event) => void) | null,
            onerror: null as ((ev: Event) => void) | null,
            onabort: null as ((ev: Event) => void) | null,
            objectStore: (name: string) => {
              const store = stores.get(name)!;
              const wrapReq = <T>(executor: () => T) => {
                pendingRequests += 1;
                const req = makeRequest(executor);
                const origSuccess = () => {
                  pendingRequests -= 1;
                  maybeFinish();
                };
                const origError = () => {
                  pendingRequests -= 1;
                  maybeFinish();
                };
                const baseOnSuccess = Object.getOwnPropertyDescriptor(req, 'onsuccess');
                void baseOnSuccess;
                queueMicrotask(() => {
                  // Wait for makeRequest's microtask to invoke user handler first
                  queueMicrotask(() => {
                    if (req.error) origError();
                    else origSuccess();
                  });
                });
                return req;
              };
              return {
                get: (key: string) => wrapReq(() => store.data.get(key)),
                getAllKeys: () => wrapReq(() => Array.from(store.data.keys())),
                put: (value: { id: string }) =>
                  wrapReq(() => {
                    if (options?.failPutWithError) {
                      tx.error = options.failPutWithError as unknown as DOMException;
                      throw options.failPutWithError;
                    }
                    store.data.set(value.id, value);
                    return value.id;
                  }),
                delete: (key: string) =>
                  wrapReq(() => {
                    store.data.delete(key);
                    return undefined;
                  }),
                clear: () =>
                  wrapReq(() => {
                    store.data.clear();
                    return undefined;
                  }),
              };
            },
          };

          const maybeFinish = () => {
            if (finished || pendingRequests > 0) return;
            finished = true;
            if (tx.error) {
              tx.onerror?.(new Event('error'));
            } else {
              tx.oncomplete?.(new Event('complete'));
            }
          };

          queueMicrotask(() => {
            if (pendingRequests === 0) maybeFinish();
          });

          return tx as unknown as IDBTransaction;
        },
        close: () => {},
      } as unknown as IDBDatabase;

      req.result = db;

      queueMicrotask(() => {
        if (stores.size === 0) {
          req.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent);
        }
        req.onsuccess?.(new Event('success'));
      });

      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return { factory, stores };
}

function makeMediaFile(id: string, name = 'video.mp4'): MediaFile {
  const file = new File(['video-bytes'], name, { type: 'video/mp4', lastModified: 1700000000000 });
  return {
    id,
    file,
    url: `blob:old-${id}`,
    name,
    duration: 12.5,
    width: 1920,
    height: 1080,
    size: file.size,
    type: 'video',
    addedAt: 1700000000000,
    thumbnailUrl: 'data:image/jpeg;base64,abc',
  };
}

function makePayload(mediaFiles: MediaFile[]): DraftSavePayload {
  return {
    projectName: 'My Vacation Cut',
    mediaFiles,
    tracks: [{ id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 }],
    clips: {
      'clip-1': {
        id: 'clip-1',
        trackId: 'v1',
        sourceFileId: mediaFiles[0]?.id ?? 'm1',
        sourceFileName: mediaFiles[0]?.name ?? 'video.mp4',
        startOnTimeline: 3.5,
        trimStart: 1,
        trimEnd: 9,
        duration: 8,
        filters: [{ id: 'f1', type: 'blur', params: { intensity: 4 } }],
        color: 'hsl(0 100% 62%)',
        label: 'video',
        opacity: 0.9,
        volume: 0.8,
        speed: 1.25,
      },
    },
    playhead: 4.2,
    zoom: 120,
    duration: 90,
    beatMarkers: [{ time: 1.5, strength: 0.9 }],
    bpm: 120,
    rippleMode: true,
  };
}

describe('draftStorage IndexedDB persistence', () => {
  let mock: ReturnType<typeof createMockIndexedDB>;
  let urlCounter = 0;
  let originalCreateObjectURL: typeof URL.createObjectURL | undefined;

  beforeEach(() => {
    urlCounter = 0;
    mock = createMockIndexedDB();
    vi.stubGlobal('indexedDB', mock.factory);
    originalCreateObjectURL = URL.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => `blob:fresh-${++urlCounter}`),
    });
  });

  afterEach(() => {
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
    } else {
      delete (URL as Partial<typeof URL>).createObjectURL;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('persists metadata and media blobs and rehydrates fresh blob URLs', async () => {
    const media = makeMediaFile('m1', 'intro.mp4');
    await saveDraft(makePayload([media]));

    const summary = await loadDraftSummary();
    expect(summary).not.toBeNull();
    expect(summary?.projectName).toBe('My Vacation Cut');
    expect(summary?.clipCount).toBe(1);
    expect(summary?.mediaCount).toBe(1);

    const hydrated = await loadHydratedDraft();
    expect(hydrated).not.toBeNull();
    expect(hydrated?.projectName).toBe('My Vacation Cut');
    expect(hydrated?.playhead).toBe(4.2);
    expect(hydrated?.zoom).toBe(120);
    expect(hydrated?.bpm).toBe(120);
    expect(hydrated?.rippleMode).toBe(true);
    expect(hydrated?.mediaFiles).toHaveLength(1);
    expect(hydrated?.mediaFiles[0].url).toBe('blob:fresh-1');
    expect(hydrated?.mediaFiles[0].url).not.toBe(media.url);
    expect(hydrated?.mediaFiles[0].file).toBeInstanceOf(File);
    expect(hydrated?.mediaFiles[0].name).toBe('intro.mp4');
  });

  it('deletes orphaned media blobs when saving after media removal and on clearDraft', async () => {
    const m1 = makeMediaFile('m1', 'one.mp4');
    const m2 = makeMediaFile('m2', 'two.mp4');
    await saveDraft(makePayload([m1, m2]));
    expect(mock.stores.get('mediaBlobs')?.data.size).toBe(2);

    // Save with only m1 remaining -> m2 should be pruned
    await saveDraft(makePayload([m1]));
    expect(mock.stores.get('mediaBlobs')?.data.has('m1')).toBe(true);
    expect(mock.stores.get('mediaBlobs')?.data.has('m2')).toBe(false);

    // Explicit deleteMediaBlob removes m1
    await deleteMediaBlob('m1');
    expect(mock.stores.get('mediaBlobs')?.data.size).toBe(0);

    // Re-save and clearDraft clears both stores
    await saveDraft(makePayload([m1]));
    await clearDraft();
    expect(mock.stores.get('drafts')?.data.size).toBe(0);
    expect(mock.stores.get('mediaBlobs')?.data.size).toBe(0);
    expect(await loadDraftSummary()).toBeNull();
  });

  it('falls back safely to null on corrupted draft records without throwing', async () => {
    await saveDraft(makePayload([makeMediaFile('m1')]));
    mock.stores.get('drafts')?.data.set('current', { id: 'current', broken: true });

    const summary = await loadDraftSummary();
    expect(summary).toBeNull();
    expect(mock.stores.get('drafts')?.data.size).toBe(0);
  });

  it('detects and propagates QuotaExceededError on storage full', async () => {
    const quotaErr = new DOMException('Quota exceeded', 'QuotaExceededError');
    const quotaMock = createMockIndexedDB({ failPutWithError: quotaErr });
    vi.stubGlobal('indexedDB', quotaMock.factory);

    let caught: unknown;
    try {
      await saveDraft(makePayload([makeMediaFile('m1')]));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
    expect(isQuotaExceededError(caught)).toBe(true);
  });
});

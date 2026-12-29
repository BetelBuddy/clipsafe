import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';

// In-memory mock for idb.openDB so projectPersistence & projectBackup run real IDB logic.
const mockStores = new Map<string, Map<string, unknown>>();

function getStoreMap(name: string): Map<string, unknown> {
  let map = mockStores.get(name);
  if (!map) {
    map = new Map<string, unknown>();
    mockStores.set(name, map);
  }
  return map;
}

function createStoreHandle(name: string) {
  const map = getStoreMap(name);
  return {
    get: async (key: string) => map.get(key),
    getAll: async () => Array.from(map.values()),
    put: async (value: { id: string }) => {
      map.set(value.id, value);
      return value.id;
    },
    delete: async (key: string) => {
      map.delete(key);
    },
  };
}

vi.mock('idb', () => ({
  openDB: vi.fn(async () => ({
    objectStoreNames: { contains: () => true },
    get: async (storeName: string, key: string) => getStoreMap(storeName).get(key),
    getAll: async (storeName: string) => Array.from(getStoreMap(storeName).values()),
    put: async (storeName: string, value: { id: string }) => {
      getStoreMap(storeName).set(value.id, value);
      return value.id;
    },
    delete: async (storeName: string, key: string) => {
      getStoreMap(storeName).delete(key);
    },
    transaction: (storeNames: string[]) => ({
      objectStore: (name: string) => {
        if (!storeNames.includes(name)) {
          throw new Error(`Store ${name} not in transaction`);
        }
        return createStoreHandle(name);
      },
      done: Promise.resolve(),
    }),
  })),
}));

import { computeWaveformPeaks, downmixAndResampleTo16k } from '@/lib/pcmProcessing';
import {
  PcmWorkerClient,
  computeWaveformPeaksOffThread,
  downmixAndResampleTo16kOffThread,
  resetPcmWorkerClientForTesting,
  type PcmWorkerLike,
} from '@/lib/pcmWorkerClient';
import {
  MAX_BACKUP_JSON_BYTES,
  PROJECT_BACKUP_SCHEMA_VERSION,
  importProjectBackupToIndexedDB,
  parseAndValidateProjectBackup,
  serializeProjectBackup,
} from '@/lib/projectBackup';
import {
  DEFAULT_PROJECT_ID,
  listSavedProjects,
  loadProjectById,
  resetPersistenceDbForTesting,
  saveProjectToIndexedDB,
} from '@/lib/projectPersistence';
import {
  useEditorStore,
  type Clip,
  type MediaFile,
  type SerializableProjectState,
} from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { ProjectsModal } from '@/components/editor/ProjectsModal';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import { getProgrammaticPageSEO, loadProgrammaticPage } from '@/lib/seo/seoUtils';
import type { PcmWorkerRequest } from '@/workers/pcmAudio.worker';

const WAVE14_GUIDE_SLUGS = [
  'remove-background-noise-from-video-free',
  'trim-and-cut-mp4-without-re-encoding',
  'extract-audio-mp3-from-video-in-browser',
  'merge-videos-online-without-uploading',
] as const;

function makeClip(id: string, sourceFileId: string, sourceFileName: string): Clip {
  return {
    id,
    trackId: 'v1',
    type: 'video',
    sourceFileId,
    sourceFileName,
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 12,
    duration: 12,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: id,
    opacity: 1,
    volume: 1,
    speed: 1,
  };
}

function makeMedia(id: string, name: string): MediaFile {
  const file = new File([new Uint8Array([1, 2, 3, 4])], name, { type: 'video/mp4' });
  return {
    id,
    file,
    url: `blob:mock/${id}`,
    name,
    duration: 12,
    width: 1920,
    height: 1080,
    size: file.size,
    type: 'video',
    addedAt: 1700000000000,
    thumbnailUrl: 'data:image/jpeg;base64,AAAA_HUGE_THUMBNAIL_PAYLOAD',
    waveform: [0.1, 0.5, 1.0],
  };
}

function makeState(
  projectName: string,
  clips: Record<string, Clip>,
  updatedAt = 1000,
): SerializableProjectState {
  return {
    projectName,
    aspectRatio: '16:9',
    fps: 30,
    tracks: [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 68 },
    ],
    clips,
    duration: 12,
    playhead: 2.5,
    zoom: 90,
    beatMarkers: [{ time: 1.5, strength: 0.8 }],
    bpm: 120,
    rippleMode: true,
    updatedAt,
  };
}

describe('Wave 14: PCM Audio Processing & Web Worker Client', () => {
  afterEach(() => {
    resetPcmWorkerClientForTesting();
    vi.restoreAllMocks();
  });

  it('computes normalized waveform peaks across mono and stereo channels and handles edge cases', () => {
    expect(computeWaveformPeaks([], 8)).toEqual([]);
    expect(computeWaveformPeaks([new Float32Array(0)], 8)).toEqual([]);
    expect(computeWaveformPeaks([new Float32Array([0.5, 0.5])], 0)).toEqual([]);

    // Mono: 4 blocks of 2 samples each: [0.25, 0.5, 1.0, 0.0]
    const mono = new Float32Array([0.25, -0.25, 0.5, -0.5, 1.0, -1.0, 0, 0]);
    expect(computeWaveformPeaks([mono], 4)).toEqual([0.25, 0.5, 1, 0]);

    // Stereo: left = 1.0, right = 0.0 -> mixed amplitude = 0.5 across all bars -> normalized to 1
    const left = new Float32Array([1, 1, 0, 0]);
    const right = new Float32Array([0, 0, 0.5, 0.5]);
    // Block 0: avg(|(1+0)/2|) = 0.5; Block 1: avg(|(0+0.5)/2|) = 0.25 -> normalized [1, 0.5]
    expect(computeWaveformPeaks([left, right], 2)).toEqual([1, 0.5]);
  });

  it('downmixes stereo to mono and linearly resamples to 16 kHz accurately', () => {
    expect(downmixAndResampleTo16k([], 48000).length).toBe(0);
    expect(downmixAndResampleTo16k([new Float32Array([1, 2])], 0).length).toBe(0);

    // 16 kHz passthrough with stereo downmix
    const chL = new Float32Array([1.0, 0.0, -1.0, 0.5]);
    const chR = new Float32Array([0.0, 1.0, -1.0, 0.5]);
    const sameRate = downmixAndResampleTo16k([chL, chR], 16000);
    expect(Array.from(sameRate)).toEqual([0.5, 0.5, -1.0, 0.5]);

    // 48 kHz -> 16 kHz (3:1 downsampling): 9 samples -> 3 samples
    const ramp48k = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const resampled = downmixAndResampleTo16k([ramp48k], 48000);
    expect(resampled.length).toBe(3);
    expect(resampled[0]).toBeCloseTo(0, 5);
    expect(resampled[1]).toBeCloseTo(3, 5);
    expect(resampled[2]).toBeCloseTo(6, 5);
  });

  it('falls back deterministically to main-thread PCM functions when Worker is unavailable or fails', async () => {
    // In jsdom, Worker is undefined by default -> should seamlessly fall back
    const peaks = await computeWaveformPeaksOffThread(
      [new Float32Array([0.2, 0.2, 0.8, 0.8])],
      2,
    );
    expect(peaks).toEqual([0.25, 1]);

    const resampled = await downmixAndResampleTo16kOffThread(
      [new Float32Array([1, 1, 1, 1, 1, 1])],
      32000,
    );
    expect(resampled.length).toBe(3);
    expect(resampled[0]).toBeCloseTo(1, 5);

    // Worker factory throwing should also fall back without rejecting
    const throwingClient = PcmWorkerClient.createWithFactory(() => {
      throw new Error('Worker blocked by CSP');
    });
    const fallbackPeaks = await throwingClient.computeWaveformPeaks(
      [new Float32Array([0.5, 1.0])],
      2,
    );
    expect(fallbackPeaks).toEqual([0.5, 1]);
  });

  it('transfers ArrayBuffers to a mock Web Worker when available', async () => {
    const listeners = new Map<string, Set<EventListener>>();
    const postedTransfers: Transferable[][] = [];

    const mockWorker: PcmWorkerLike = {
      addEventListener: (type, listener) => {
        const set = listeners.get(type) ?? new Set<EventListener>();
        set.add(listener as EventListener);
        listeners.set(type, set);
      },
      removeEventListener: (type, listener) => {
        listeners.get(type)?.delete(listener as EventListener);
      },
      terminate: vi.fn(),
      postMessage: (msg, transfer) => {
        if (transfer) postedTransfers.push(transfer);
        const req = msg as PcmWorkerRequest;
        const floatChannels = req.channels.map((b) => new Float32Array(b));
        if (req.type === 'waveform') {
          const peaks = computeWaveformPeaks(floatChannels, req.barCount);
          const ev = { data: { type: 'waveform', requestId: req.requestId, peaks } } as MessageEvent;
          listeners.get('message')?.forEach((fn) => fn(ev));
        } else if (req.type === 'downmix16k') {
          const out = downmixAndResampleTo16k(floatChannels, req.sourceSampleRate);
          const ev = {
            data: { type: 'downmix16k', requestId: req.requestId, samples: out.buffer },
          } as MessageEvent;
          listeners.get('message')?.forEach((fn) => fn(ev));
        }
      },
    };

    const client = PcmWorkerClient.createWithFactory(() => mockWorker);
    const ch = new Float32Array([0.25, 0.25, 1.0, 1.0]);
    const peaks = await client.computeWaveformPeaks([ch], 2);
    expect(peaks).toEqual([0.25, 1]);
    expect(postedTransfers[0]).toHaveLength(1);
    expect(postedTransfers[0][0]).toBeInstanceOf(ArrayBuffer);

    const resampled = await client.downmixAndResampleTo16k(
      [new Float32Array([0, 2, 4, 6])],
      32000,
    );
    expect(resampled.length).toBe(2);
    expect(resampled[0]).toBeCloseTo(0, 5);
    expect(resampled[1]).toBeCloseTo(4, 5);
    client.terminate();
  });
});

describe('Wave 14: Portable Project JSON Backup & Restore + ProjectsModal UI', () => {
  beforeEach(() => {
    mockStores.clear();
    resetPersistenceDbForTesting();
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock/backup'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    useKeyframeStore.setState({ keyframes: [] });
    useCaptionsStore.getState().clear();
    useEditorStore.getState().resetProject(DEFAULT_PROJECT_ID);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('round-trips serializeProjectBackup -> parseAndValidateProjectBackup without base64 blobs', () => {
    const media = makeMedia('m1', 'interview-camA.mp4');
    const clip = makeClip('c1', 'm1', 'interview-camA.mp4');
    const state = makeState('Podcast Ep 14', { c1: clip }, 2000);

    const json = serializeProjectBackup({
      ...state,
      keyframes: [{ id: 'kf1', clipId: 'c1', property: 'opacity', time: 1, value: 0.5, easing: 'linear' }],
      captions: [],
      captionSourceClipId: null,
      mediaFiles: [media],
    });

    // Must not include huge base64 thumbnail or raw file data
    expect(json).not.toContain('AAAA_HUGE_THUMBNAIL_PAYLOAD');
    expect(json).not.toContain('thumbnailUrl');

    const parsed = parseAndValidateProjectBackup(json);
    expect(parsed.schemaVersion).toBe(PROJECT_BACKUP_SCHEMA_VERSION);
    expect(parsed.projectName).toBe('Podcast Ep 14');
    expect(parsed.aspectRatio).toBe('16:9');
    expect(parsed.fps).toBe(30);
    expect(parsed.bpm).toBe(120);
    expect(parsed.rippleMode).toBe(true);
    expect(parsed.keyframes).toHaveLength(1);
    expect(parsed.mediaManifest).toEqual([
      {
        id: 'm1',
        name: 'interview-camA.mp4',
        type: 'video',
        duration: 12,
        width: 1920,
        height: 1080,
      },
    ]);
  });

  it('rejects malformed JSON, unsupported schemaVersion, oversized payloads, and prototype-pollution keys', () => {
    expect(() => parseAndValidateProjectBackup('')).toThrow(/empty/i);
    expect(() => parseAndValidateProjectBackup('{bad json')).toThrow(/Invalid JSON/i);
    expect(() => parseAndValidateProjectBackup('{"schemaVersion": 99}')).toThrow(/schemaVersion/i);

    // Oversized payload (> 5 MiB)
    const oversized = `{"schemaVersion":1,"projectName":"${'a'.repeat(MAX_BACKUP_JSON_BYTES + 100)}"}`;
    expect(() => parseAndValidateProjectBackup(oversized)).toThrow(/maximum allowed size/i);

    // Prototype pollution keys at root and nested levels
    const protoRoot = '{"__proto__":{"polluted":true},"schemaVersion":1,"projectName":"Bad"}';
    expect(() => parseAndValidateProjectBackup(protoRoot)).toThrow(/forbidden key/i);

    const ctorNested = JSON.stringify({
      schemaVersion: 1,
      projectName: 'Bad',
      aspectRatio: '16:9',
      fps: 30,
      tracks: [],
      clips: { constructor: { id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 5 } },
      duration: 5,
    });
    expect(() => parseAndValidateProjectBackup(ctorNested)).toThrow(/forbidden key/i);

    const prototypeNested = '{"schemaVersion":1,"projectName":"Bad","aspectRatio":"16:9","fps":30,"tracks":[],"clips":{},"duration":5,"extra":{"prototype":{}}}';
    expect(() => parseAndValidateProjectBackup(prototypeNested)).toThrow(/forbidden key/i);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('imports a validated backup into IndexedDB and reports missing local media names', async () => {
    const media = makeMedia('m1', 'broll-drone.mp4');
    const clip = makeClip('c1', 'm1', 'broll-drone.mp4');
    const json = serializeProjectBackup({
      ...makeState('Travel Reel', { c1: clip }),
      mediaFiles: [media],
    });

    const result = await importProjectBackupToIndexedDB(json);
    expect(result.projectId).toMatch(/^proj-/);
    expect(result.projectName).toBe('Travel Reel');
    expect(result.missingMediaNames).toEqual(['broll-drone.mp4']);

    const loaded = await loadProjectById(result.projectId);
    expect(loaded).not.toBeNull();
    expect(loaded?.state.projectName).toBe('Travel Reel');
    expect(Object.keys(loaded?.state.clips ?? {})).toEqual(['c1']);
    expect(loaded?.mediaFiles).toHaveLength(1);
    expect(loaded?.mediaFiles[0]).toMatchObject({
      id: 'm1',
      name: 'broll-drone.mp4',
      type: 'video',
      isOffline: true,
      url: '',
      file: undefined,
    });
  });

  it('supports Export JSON and Import Project JSON controls in ProjectsModal with missing-media notice', async () => {
    const media = makeMedia('m-orig', 'client-demo.mp4');
    const clip = makeClip('c-orig', 'm-orig', 'client-demo.mp4');
    await saveProjectToIndexedDB(
      'proj-existing',
      makeState('Existing Cut', { 'c-orig': clip }, 5000),
      [media],
      [],
      [],
      null,
    );

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <TooltipProvider>
        <ProjectsModal open onOpenChange={() => {}} />
      </TooltipProvider>,
    );

    // Wait for saved project row and Export JSON button
    const exportBtn = await screen.findByLabelText('Export Existing Cut as JSON');
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });

    // Now import a portable JSON backup file referencing a local clip
    const importJson = serializeProjectBackup({
      ...makeState('Imported Backup Project', {
        'c-imp': makeClip('c-imp', 'm-imp', 'raw-interview.mov'),
      }),
      mediaManifest: [
        {
          id: 'm-imp',
          name: 'raw-interview.mov',
          type: 'video',
          duration: 12,
          width: 1920,
          height: 1080,
        },
      ],
    });

    const importFile = new File([importJson], 'imported-backup.clipsafe.json', {
      type: 'application/json',
    });
    const fileInput = screen.getByTestId('import-project-json-input') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [importFile] } });

    const notice = await screen.findByTestId('import-missing-media-notice');
    expect(notice.textContent).toContain('Imported Backup Project');
    expect(notice.textContent).toContain('raw-interview.mov');

    const saved = await listSavedProjects();
    expect(saved.some((p) => p.projectName === 'Imported Backup Project')).toBe(true);
  });
});

describe('Wave 14: Programmatic /guides/* SEO/AEO/GEO Expansion', () => {
  it('registers all 4 new /guides/* pages with zero duplicate slugs or paths', async () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    const paths = programmaticIndex.map((entry) => entry.path);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(paths).size).toBe(paths.length);

    for (const slug of WAVE14_GUIDE_SLUGS) {
      expect(slugs).toContain(slug);
      const page = await loadProgrammaticPage('guides', slug);
      expect(page).toBeDefined();
      expect(page?.path).toBe(`/guides/${slug}`);
      expect(page?.faqs.length).toBeGreaterThanOrEqual(3);
      expect(page?.howTo.length).toBeGreaterThanOrEqual(3);
      const seo = getProgrammaticPageSEO(page!);
      expect(seo.title).toContain('ClipSafe');
      expect(seo.description.length).toBeGreaterThan(60);
    }
  });
});

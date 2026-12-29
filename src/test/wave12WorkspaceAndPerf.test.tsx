import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';

// In-memory mock for idb.openDB so projectPersistence.ts runs its real
// transaction & reference-counted GC logic without external packages.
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
    objectStoreNames: {
      contains: () => true,
    },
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

import {
  DEFAULT_PROJECT_ID,
  LEGACY_CURRENT_PROJECT_ID,
  deleteSavedProject,
  duplicateSavedProject,
  listSavedProjects,
  loadProjectById,
  renameSavedProject,
  resetPersistenceDbForTesting,
  saveProjectToIndexedDB,
} from '@/lib/projectPersistence';
import { buildMediaFile } from '@/lib/mediaImport';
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
import {
  buildGraphJsonLd,
  getProgrammaticPageSEO,
  loadProgrammaticPage,
} from '@/lib/seo/seoUtils';

const REPO_ROOT = path.resolve(__dirname, '../..');

const WAVE12_GUIDE_SLUGS = [
  'edit-video-offline-in-browser',
  'add-transitions-and-text-to-video-free',
  'compress-large-video-for-discord-and-email',
  'burn-srt-subtitles-into-mp4-privately',
] as const;

function makeClip(id: string, sourceFileId: string): Clip {
  return {
    id,
    trackId: 'v1',
    sourceFileId,
    sourceFileName: `${sourceFileId}.mp4`,
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 8,
    duration: 8,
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
    duration: 8,
    width: 1280,
    height: 720,
    size: file.size,
    type: 'video',
    addedAt: Date.now(),
  };
}

function makeState(
  projectName: string,
  clips: Record<string, Clip>,
  updatedAt: number,
  duration = 30,
): SerializableProjectState {
  return {
    projectName,
    aspectRatio: '16:9',
    fps: 30,
    tracks: [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 68 },
    ],
    clips,
    duration,
    playhead: 0,
    zoom: 80,
    beatMarkers: [],
    bpm: 0,
    rippleMode: false,
    updatedAt,
  };
}

describe('Wave 12: Multi-Project Local Workspace Manager in IndexedDB', () => {
  beforeEach(() => {
    mockStores.clear();
    resetPersistenceDbForTesting();
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock/hydrated'),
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

  it('supports multi-project CRUD, descending updatedAt sort, and reference-counted shared-blob preservation', async () => {
    const sharedMedia = makeMedia('m-shared', 'shared-broll.mp4');
    const alphaOnlyMedia = makeMedia('m-alpha', 'alpha-intro.mp4');
    const betaOnlyMedia = makeMedia('m-beta', 'beta-outro.mp4');

    await saveProjectToIndexedDB(
      'proj-alpha',
      makeState('Alpha Edit', { c1: makeClip('c1', 'm-shared') }, 1000, 45),
      [sharedMedia, alphaOnlyMedia],
      [],
      [],
      null,
    );

    await saveProjectToIndexedDB({
      activeProjectId: 'proj-beta',
      state: makeState(
        'Beta Edit',
        { c2: makeClip('c2', 'm-shared'), c3: makeClip('c3', 'm-beta') },
        2000,
        90,
      ),
      mediaFiles: [sharedMedia, betaOnlyMedia],
    });

    // Sorted by updatedAt desc
    const initialList = await listSavedProjects();
    expect(initialList).toHaveLength(2);
    expect(initialList[0]).toMatchObject({
      id: 'proj-beta',
      projectName: 'Beta Edit',
      updatedAt: 2000,
      clipCount: 2,
      mediaCount: 2,
      duration: 90,
    });
    expect(initialList[1]).toMatchObject({
      id: 'proj-alpha',
      projectName: 'Alpha Edit',
      updatedAt: 1000,
      clipCount: 1,
      mediaCount: 2,
      duration: 45,
    });

    // Duplicate Alpha -> shares m-shared & m-alpha without duplicating binary blobs
    const duplicated = await duplicateSavedProject('proj-alpha');
    expect(duplicated).not.toBeNull();
    expect(duplicated?.projectName).toBe('Alpha Edit (Copy)');
    expect(getStoreMap('media').size).toBe(3);

    // Rename Beta
    const renamed = await renameSavedProject('proj-beta', 'Beta Final Cut');
    expect(renamed).toBe(true);
    const loadedBeta = await loadProjectById('proj-beta');
    expect(loadedBeta?.state.projectName).toBe('Beta Final Cut');

    // Delete Alpha -> m-shared and m-alpha MUST survive because Alpha (Copy) still references them
    await deleteSavedProject('proj-alpha');
    expect(getStoreMap('media').has('m-shared')).toBe(true);
    expect(getStoreMap('media').has('m-alpha')).toBe(true);
    expect(getStoreMap('media').has('m-beta')).toBe(true);

    // Delete Beta -> m-beta is now unreferenced and MUST be GC'd, while m-shared stays for Alpha (Copy)
    await deleteSavedProject('proj-beta');
    expect(getStoreMap('media').has('m-beta')).toBe(false);
    expect(getStoreMap('media').has('m-shared')).toBe(true);
    expect(getStoreMap('media').has('m-alpha')).toBe(true);

    // Delete Alpha (Copy) -> all remaining blobs unreferenced and GC'd
    await deleteSavedProject(duplicated!.id);
    expect(getStoreMap('media').size).toBe(0);
    expect(await listSavedProjects()).toHaveLength(0);
  });

  it('preserves backwards compatibility with the legacy "current" slot', async () => {
    const legacyMedia = makeMedia('m-legacy', 'legacy.mp4');
    await saveProjectToIndexedDB(
      LEGACY_CURRENT_PROJECT_ID,
      makeState('Legacy Draft', { c1: makeClip('c1', 'm-legacy') }, 5000, 20),
      [legacyMedia],
      [],
      [],
      null,
    );

    const loaded = await loadProjectById(DEFAULT_PROJECT_ID);
    expect(loaded).not.toBeNull();
    expect(loaded?.state.projectName).toBe('Legacy Draft');
    expect(loaded?.mediaFiles).toHaveLength(1);
    expect(getStoreMap('projects').has(DEFAULT_PROJECT_ID)).toBe(true);
    expect(getStoreMap('projects').has(LEGACY_CURRENT_PROJECT_ID)).toBe(false);
  });

  it('switches, creates blank projects, and deletes with AlertDialog confirmation in ProjectsModal', async () => {
    const mediaA = makeMedia('m-1', 'clip1.mp4');
    await saveProjectToIndexedDB(
      'proj-1',
      makeState('Podcast Episode 1', { c1: makeClip('c1', 'm-1') }, 3000, 60),
      [mediaA],
      [],
      [],
      null,
    );
    await saveProjectToIndexedDB(
      'proj-2',
      makeState('Trailer Teaser', { c2: makeClip('c2', 'm-1') }, 4000, 15),
      [mediaA],
      [],
      [],
      null,
    );

    useEditorStore.getState().setActiveProjectId('proj-1');
    useEditorStore.getState().setProjectName('Podcast Episode 1');

    const onOpenChange = vi.fn();
    render(
      <TooltipProvider>
        <ProjectsModal open={true} onOpenChange={onOpenChange} />
      </TooltipProvider>,
    );

    // Both saved projects render
    await waitFor(() => {
      expect(screen.getByText('Trailer Teaser')).toBeInTheDocument();
      expect(screen.getByText('Podcast Episode 1')).toBeInTheDocument();
    });

    // Switch to Trailer Teaser
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(useEditorStore.getState().activeProjectId).toBe('proj-2');
      expect(useEditorStore.getState().projectName).toBe('Trailer Teaser');
    });

    // Delete Podcast Episode 1 via accessible AlertDialog confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Delete Podcast Episode 1' }));
    await waitFor(() => {
      expect(screen.getByText(/Delete “Podcast Episode 1”\?/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }));

    await waitFor(() => {
      expect(screen.queryByText('Podcast Episode 1')).not.toBeInTheDocument();
    });
    // Shared media blob m-1 is still preserved for Trailer Teaser
    expect(getStoreMap('media').has('m-1')).toBe(true);
  });
});

describe('Wave 12: Non-Blocking Background Waveform Peak Extraction', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject(DEFAULT_PROJECT_ID);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock/audio'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('resolves buildMediaFile before slow decodeAudioData completes and hydrates waveform in background', async () => {
    let resolveDecode!: (buf: { getChannelData: (ch: number) => Float32Array }) => void;
    const decodePromise = new Promise<{ getChannelData: (ch: number) => Float32Array }>((res) => {
      resolveDecode = res;
    });
    const closeSpy = vi.fn(async () => {});

    class MockAudioContext {
      decodeAudioData = vi.fn(() => decodePromise);
      close = closeSpy;
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'audio') {
        Object.defineProperty(el, 'duration', { value: 12.5, configurable: true });
        queueMicrotask(() => {
          el.dispatchEvent(new Event('loadedmetadata'));
        });
      }
      return el;
    });

    const audioFile = new File([new Uint8Array(256)], 'voiceover.wav', { type: 'audio/wav' });
    Object.defineProperty(audioFile, 'arrayBuffer', {
      value: vi.fn(async () => new ArrayBuffer(256)),
    });

    // buildMediaFile MUST resolve immediately without waiting for decodePromise
    const media = await buildMediaFile(audioFile);
    expect(media.name).toBe('voiceover.wav');
    expect(media.duration).toBe(12.5);
    expect(media.waveform).toBeUndefined();

    useEditorStore.getState().addMediaFile(media);
    expect(useEditorStore.getState().mediaFiles[0].waveform).toBeUndefined();

    // Now resolve slow decodeAudioData in the background
    const samples = new Float32Array(480);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (i % 10) / 10;
    }
    resolveDecode({
      getChannelData: () => samples,
    });

    await waitFor(() => {
      const updated = useEditorStore.getState().mediaFiles.find((m) => m.id === media.id);
      expect(updated?.waveform).toBeDefined();
      expect(updated?.waveform?.length).toBe(48);
    });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('silently ignores background waveform completion if the media item was removed from the store', async () => {
    let resolveDecode!: (buf: { getChannelData: (ch: number) => Float32Array }) => void;
    const decodePromise = new Promise<{ getChannelData: (ch: number) => Float32Array }>((res) => {
      resolveDecode = res;
    });

    class MockAudioContext {
      decodeAudioData = vi.fn(() => decodePromise);
      close = vi.fn(async () => {});
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'audio') {
        Object.defineProperty(el, 'duration', { value: 4, configurable: true });
        queueMicrotask(() => {
          el.dispatchEvent(new Event('loadedmetadata'));
        });
      }
      return el;
    });

    const audioFile = new File([new Uint8Array(64)], 'removed.mp3', { type: 'audio/mpeg' });
    Object.defineProperty(audioFile, 'arrayBuffer', {
      value: vi.fn(async () => new ArrayBuffer(64)),
    });

    const media = await buildMediaFile(audioFile);
    useEditorStore.getState().addMediaFile(media);
    useEditorStore.getState().removeMediaFile(media.id);

    resolveDecode({
      getChannelData: () => new Float32Array(96).fill(0.5),
    });

    // Flush microtasks and confirm store stays cleanly empty
    await new Promise((r) => setTimeout(r, 20));
    expect(useEditorStore.getState().mediaFiles).toHaveLength(0);
  });
});

describe('Wave 12: Programmatic SEO/AEO/GEO Guides & llms.txt Freshness', () => {
  it('registers and lazy-loads all 4 new /guides/* pages with complete JSON-LD schema', async () => {
    for (const slug of WAVE12_GUIDE_SLUGS) {
      const indexEntry = programmaticIndex.find((entry) => entry.slug === slug);
      expect(indexEntry, `Missing programmaticIndex entry for ${slug}`).toBeDefined();
      expect(indexEntry?.routeType).toBe('guides');
      expect(indexEntry?.path).toBe(`/guides/${slug}`);

      const page = await loadProgrammaticPage('guides', slug);
      expect(page, `Failed to load programmatic page ${slug}`).toBeDefined();
      expect(page?.path).toBe(`/guides/${slug}`);
      expect(page?.routeType).toBe('guides');
      expect(page?.directAnswer.length).toBeGreaterThan(80);
      expect(page?.howTo.length).toBeGreaterThanOrEqual(3);
      expect(page?.faqs.length).toBeGreaterThanOrEqual(3);
      expect(page?.comparison.length).toBeGreaterThanOrEqual(3);
      expect(page?.pitfalls.length).toBeGreaterThanOrEqual(2);
      expect(page?.relatedPaths.length).toBeGreaterThanOrEqual(3);

      const seo = getProgrammaticPageSEO(page!);
      const graph = buildGraphJsonLd(seo) as { '@graph': Array<Record<string, unknown>> };
      const types = graph['@graph'].map((node) => node['@type']);
      expect(types).toContain('WebApplication');
      expect(types).toContain('HowTo');
      expect(types).toContain('FAQPage');
      expect(types).toContain('BreadcrumbList');
    }
  });

  it('reflects Wave 12 guides and latest capabilities in public/llms.txt and public/llms-full.txt', () => {
    const llmsTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', 'llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', 'llms-full.txt'), 'utf8');

    for (const slug of WAVE12_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }

    for (const text of [llmsTxt, llmsFullTxt]) {
      expect(text).toContain('Multi-Project Local IndexedDB Workspace');
      expect(text).toContain('Continue in Tool');
      expect(text).toContain('sample video');
      expect(text).toContain('large-file memory guards');
      expect(text).toContain('On-Device Whisper');
      expect(text).toContain('SmartCrop Auto-Reframe');
      expect(text).toContain('WCAG 2.2 AA');
    }
  });
});

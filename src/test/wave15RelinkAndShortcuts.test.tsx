import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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

vi.mock('@/lib/mediaImport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mediaImport')>();
  return {
    ...actual,
    buildMediaFile: vi.fn(async (file: File, existingId?: string) => ({
      id: existingId || 'generated-id',
      file,
      url: `blob:relinked/${existingId || file.name}`,
      name: file.name,
      duration: 14.5,
      width: 1920,
      height: 1080,
      size: file.size,
      type: file.type.startsWith('audio/')
        ? ('audio' as const)
        : file.type.startsWith('image/')
          ? ('image' as const)
          : ('video' as const),
      addedAt: Date.now(),
      isOffline: false,
    })),
  };
});

import {
  importProjectBackupToIndexedDB,
  serializeProjectBackup,
} from '@/lib/projectBackup';
import {
  DEFAULT_PROJECT_ID,
  loadProjectById,
  resetPersistenceDbForTesting,
  saveProjectToIndexedDB,
} from '@/lib/projectPersistence';
import {
  isMediaFileOffline,
  useEditorStore,
  type Clip,
  type SerializableProjectState,
} from '@/stores/editorStore';
import { MediaBin } from '@/components/editor/MediaBin';
import { ExportModal } from '@/components/editor/ExportModal';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { setSingleCharShortcutsEnabled } from '@/lib/shortcutPreferences';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import { getProgrammaticPageSEO, loadProgrammaticPage } from '@/lib/seo/seoUtils';

const WAVE15_GUIDE_SLUGS = [
  'rotate-or-flip-video-online-privately',
  'speed-up-or-slow-down-video-in-browser',
  'convert-mov-to-mp4-without-uploading',
  'make-gif-from-mp4-offline',
] as const;

function makeClip(
  id: string,
  sourceFileId: string,
  sourceFileName: string,
  startOnTimeline = 0,
  duration = 10,
  trackId = 'v1',
): Clip {
  return {
    id,
    trackId,
    type: 'video',
    sourceFileId,
    sourceFileName,
    startOnTimeline,
    trimStart: 0,
    trimEnd: duration,
    duration,
    sourceDuration: duration,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: id,
    opacity: 1,
    volume: 1,
    speed: 1,
  };
}

function makeState(
  projectName: string,
  clips: Record<string, Clip>,
  duration = 60,
): SerializableProjectState {
  return {
    projectName,
    aspectRatio: '16:9',
    fps: 25,
    tracks: [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 68 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 52 },
    ],
    clips,
    duration,
    playhead: 0,
    zoom: 80,
    beatMarkers: [],
    bpm: 0,
    rippleMode: false,
    updatedAt: 2000,
  };
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <input data-testid="text-input" />
      <div data-testid="editable-div" contentEditable suppressContentEditableWarning />
    </div>
  );
}

describe('Wave 15: Relink Missing Media Workflow', () => {
  beforeEach(() => {
    mockStores.clear();
    resetPersistenceDbForTesting();
    vi.stubGlobal('indexedDB', {});
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn((file: File) => `blob:mock/${file?.name ?? 'item'}`),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    useEditorStore.getState().resetProject(DEFAULT_PROJECT_ID);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('preserves offline placeholders on .clipsafe.json import and relinks in place via relinkMediaFile & relinkMediaFiles', async () => {
    const clipA = makeClip('clip-a', 'media-a', 'interview-a.mp4', 0, 12);
    const clipB = makeClip('clip-b', 'media-b', 'voiceover.wav', 12, 8, 'a1');
    const json = serializeProjectBackup({
      ...makeState('Documentary Cut', { 'clip-a': clipA, 'clip-b': clipB }),
      mediaManifest: [
        { id: 'media-a', name: 'interview-a.mp4', type: 'video', duration: 12, width: 1920, height: 1080 },
        { id: 'media-b', name: 'voiceover.wav', type: 'audio', duration: 8, width: 0, height: 0 },
      ],
    });

    const imported = await importProjectBackupToIndexedDB(json);
    const loaded = await loadProjectById(imported.projectId);
    expect(loaded).not.toBeNull();
    expect(loaded!.mediaFiles).toHaveLength(2);
    expect(loaded!.mediaFiles.every((m) => isMediaFileOffline(m))).toBe(true);

    // Hydrate into editor store
    useEditorStore.getState().hydrateProject(loaded!.state, loaded!.mediaFiles, imported.projectId);
    expect(useEditorStore.getState().mediaFiles).toHaveLength(2);

    // 1. Relink single item explicitly by mediaId (even with a renamed file)
    const fileA = new File([new Uint8Array([1, 2, 3])], 'interview-a-recovered.mp4', { type: 'video/mp4' });
    const relinkedSingle = await useEditorStore.getState().relinkMediaFile('media-a', fileA);
    expect(relinkedSingle).toBe(true);

    const updatedA = useEditorStore.getState().mediaFiles.find((m) => m.id === 'media-a');
    expect(updatedA).toBeDefined();
    expect(updatedA?.id).toBe('media-a');
    expect(updatedA?.isOffline).toBe(false);
    expect(updatedA?.file).toBe(fileA);
    expect(updatedA?.url).toBe('blob:relinked/media-a');
    // Existing timeline clip still points to media-a with trims preserved
    expect(useEditorStore.getState().clips['clip-a'].sourceFileId).toBe('media-a');
    expect(useEditorStore.getState().clips['clip-a'].duration).toBe(12);

    // 2. Batch relink remaining offline media by filename
    const fileB = new File([new Uint8Array([4, 5, 6])], 'voiceover.wav', { type: 'audio/wav' });
    const extraFile = new File([new Uint8Array([7])], 'unrelated.mp4', { type: 'video/mp4' });
    const batchResult = await useEditorStore.getState().relinkMediaFiles([fileB, extraFile]);
    expect(batchResult.relinkedIds).toEqual(['media-b']);
    expect(batchResult.unmatchedFiles).toEqual([extraFile]);

    const updatedB = useEditorStore.getState().mediaFiles.find((m) => m.id === 'media-b');
    expect(updatedB?.isOffline).toBe(false);
    expect(updatedB?.file).toBe(fileB);
    expect(useEditorStore.getState().mediaFiles.every((m) => !isMediaFileOffline(m))).toBe(true);

    // 3. Persist relinked media to IndexedDB and verify it reloads online
    const st = useEditorStore.getState();
    await saveProjectToIndexedDB(
      imported.projectId,
      makeState(st.projectName, st.clips, st.duration),
      st.mediaFiles,
      [],
      [],
      null,
    );
    const reloaded = await loadProjectById(imported.projectId);
    expect(reloaded?.mediaFiles).toHaveLength(2);
    expect(reloaded?.mediaFiles.every((m) => !isMediaFileOffline(m))).toBe(true);
    expect(reloaded?.mediaFiles.every((m) => m.file instanceof File)).toBe(true);
  });

  it('renders Missing Media UI in MediaBin and warns/blocks export in ExportModal until relinked', async () => {
    const clip = makeClip('clip-1', 'media-1', 'missing-shot.mp4', 0, 10);
    useEditorStore.getState().hydrateProject(
      makeState('Offline Edit', { 'clip-1': clip }),
      [
        {
          id: 'media-1',
          file: undefined,
          url: '',
          name: 'missing-shot.mp4',
          duration: 10,
          width: 1920,
          height: 1080,
          size: 0,
          type: 'video',
          addedAt: 1000,
          isOffline: true,
        },
      ],
      'proj-offline',
    );

    // ExportModal should show warning and disable Export button while offline
    const { unmount: unmountExport } = render(
      <TooltipProvider>
        <ExportModal onClose={() => {}} />
      </TooltipProvider>,
    );
    const exportWarning = screen.getByTestId('export-offline-media-warning');
    expect(exportWarning.textContent).toContain('Missing Media (1)');
    expect(exportWarning.textContent).toContain('missing-shot.mp4');
    const exportBtn = screen.getByRole('button', { name: /Export MP4/i }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(true);
    unmountExport();

    // MediaBin should show Missing Media (1) banner, per-item Missing badge, and Relink All...
    render(
      <TooltipProvider>
        <MediaBin />
      </TooltipProvider>,
    );
    expect(screen.getByTestId('media-bin-missing-banner').textContent).toContain('Missing Media (1)');
    expect(screen.getByTestId('media-offline-badge-media-1')).toBeTruthy();

    const relinkAllInput = screen.getByTestId('relink-all-media-input') as HTMLInputElement;
    const replacement = new File([new Uint8Array([9, 8, 7])], 'missing-shot.mp4', { type: 'video/mp4' });
    fireEvent.change(relinkAllInput, { target: { files: [replacement] } });

    await waitFor(() => {
      expect(screen.queryByTestId('media-bin-missing-banner')).toBeNull();
    });
    const status = screen.getByTestId('relink-status-message');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Relinked 1 missing media file');
  });
});

describe('Wave 15: Pro NLE Keyboard Shortcuts', () => {
  beforeEach(() => {
    setSingleCharShortcutsEnabled(true);
    useEditorStore.getState().resetProject(DEFAULT_PROJECT_ID);
  });

  afterEach(() => {
    setSingleCharShortcutsEnabled(true);
  });

  it('steps playhead by 1/fps with , and . (clamped to [0, duration]), honors WCAG 2.1.4 toggle, and skips inputs', () => {
    useEditorStore.setState({ fps: 25, duration: 2, playhead: 0.04 });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // Step forward 1 frame (1/25 = 0.04s) -> 0.08s
    fireEvent.keyDown(window, { key: '.' });
    expect(useEditorStore.getState().playhead).toBeCloseTo(0.08, 5);

    // Step backward 1 frame -> 0.04s
    fireEvent.keyDown(window, { key: ',' });
    expect(useEditorStore.getState().playhead).toBeCloseTo(0.04, 5);

    // Clamp at 0
    fireEvent.keyDown(window, { key: ',' });
    fireEvent.keyDown(window, { key: ',' });
    expect(useEditorStore.getState().playhead).toBe(0);

    // Clamp at duration
    useEditorStore.setState({ playhead: 1.98 });
    fireEvent.keyDown(window, { key: '.' });
    expect(useEditorStore.getState().playhead).toBe(2);

    // Skip when focused inside text input or contenteditable
    useEditorStore.setState({ playhead: 1 });
    const input = screen.getByTestId('text-input');
    fireEvent.keyDown(input, { key: '.' });
    expect(useEditorStore.getState().playhead).toBe(1);

    const editable = screen.getByTestId('editable-div');
    fireEvent.keyDown(editable, { key: ',' });
    expect(useEditorStore.getState().playhead).toBe(1);

    // Honor WCAG 2.1.4 single-character shortcuts toggle
    act(() => {
      setSingleCharShortcutsEnabled(false);
    });
    fireEvent.keyDown(window, { key: '.' });
    fireEvent.keyDown(window, { key: ',' });
    expect(useEditorStore.getState().playhead).toBe(1);
  });

  it('zooms timeline to fit project duration on Shift+Z within valid zoom bounds', () => {
    useEditorStore.setState({ duration: 40, zoom: 120 });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // Default fallback width in jsdom (no timeline viewport mounted) is 800px -> 800 / 40 = 20 px/s
    fireEvent.keyDown(window, { key: 'Z', shiftKey: true });
    expect(useEditorStore.getState().zoom).toBe(20);

    // Very long duration clamps to minimum zoom (10)
    useEditorStore.setState({ duration: 1000, zoom: 80 });
    fireEvent.keyDown(window, { key: 'Z', shiftKey: true });
    expect(useEditorStore.getState().zoom).toBe(10);

    // Very short duration clamps to maximum zoom (500)
    useEditorStore.setState({ duration: 1, zoom: 80 });
    fireEvent.keyDown(window, { key: 'Z', shiftKey: true });
    expect(useEditorStore.getState().zoom).toBe(500);
  });

  it('ripple-deletes selected clip on Shift+Backspace / Shift+Delete with single undo snapshot and locked-track protection', () => {
    const c1 = makeClip('c1', 'm1', 'a.mp4', 0, 5, 'v1');
    const c2 = makeClip('c2', 'm2', 'b.mp4', 5, 6, 'v1');
    const c3 = makeClip('c3', 'm3', 'c.mp4', 11, 4, 'v1');

    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 68 },
      ],
      clips: { c1, c2, c3 },
      selection: ['c2'],
      history: [],
      past: [],
      future: [],
    });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // Shift+Backspace ripple-deletes c2 and pulls c3 from 11s -> 5s
    fireEvent.keyDown(window, { key: 'Backspace', shiftKey: true });
    const after = useEditorStore.getState();
    expect(after.clips.c2).toBeUndefined();
    expect(after.clips.c1.startOnTimeline).toBe(0);
    expect(after.clips.c3.startOnTimeline).toBe(5);
    expect(after.past).toHaveLength(1);

    // Single undo restores c2 and moves c3 back to 11s
    after.undo();
    const undone = useEditorStore.getState();
    expect(undone.clips.c2).toBeDefined();
    expect(undone.clips.c3.startOnTimeline).toBe(11);

    // Locked track protects against Shift+Delete
    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: true, visible: true, height: 68 },
      ],
      selection: ['c2'],
      past: [],
      history: [],
    });
    fireEvent.keyDown(window, { key: 'Delete', shiftKey: true });
    expect(useEditorStore.getState().clips.c2).toBeDefined();
    expect(useEditorStore.getState().clips.c3.startOnTimeline).toBe(11);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('documents all 3 new shortcuts in KeyboardShortcutsModal', () => {
    render(<KeyboardShortcutsModal open onOpenChange={() => {}} />);
    expect(screen.getByText('Step backward / forward 1 frame')).toBeTruthy();
    expect(screen.getByText('Zoom timeline to fit project')).toBeTruthy();
    expect(screen.getByText('Ripple delete selected clip')).toBeTruthy();
  });
});

describe('Wave 15: Programmatic /guides/* SEO/AEO/GEO Expansion', () => {
  it('registers all 4 new /guides/* pages with zero duplicate slugs or paths', async () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    const paths = programmaticIndex.map((entry) => entry.path);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(paths).size).toBe(paths.length);

    for (const slug of WAVE15_GUIDE_SLUGS) {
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

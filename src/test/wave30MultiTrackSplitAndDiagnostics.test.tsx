import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { SHORTCUTS, useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import {
  computeProjectMediaBreakdown,
  formatStorageQuotaSummary,
  getStorageQuotaEstimate,
} from '@/lib/storageDiagnostics';
import { ProjectSettingsModal } from '@/components/editor/ProjectSettingsModal';
import MergeTool from '@/pages/MergeTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaFile> & { id: string }): MediaFile {
  return {
    file: new File(['abc'], 'sample.mp4', { type: 'video/mp4' }),
    url: 'blob:http://localhost/sample',
    name: 'sample.mp4',
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024 * 1024,
    type: 'video',
    addedAt: Date.now(),
    ...overrides,
  };
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return <input aria-label="Test input" />;
}

describe('Wave 30: Multi-Track Split, Select Forward, Storage Diagnostics, Merge & Rotate, 300 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('splitAllAtPlayhead splits all unlocked tracks in one undo step, skips locked tracks, and preserves clip properties', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
      { id: 'a2', type: 'audio', label: 'Music (Locked)', muted: false, locked: true, height: 48 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({
        id: 'c1',
        trackId: 'v1',
        startOnTimeline: 0,
        duration: 10,
        trimStart: 2,
        trimEnd: 22,
        speed: 2,
        colorLabel: 'emerald',
        filters: [{ id: 'f1', type: 'brightness', params: { value: 1.2 } }],
        transform: { x: 10, y: -5, scale: 1.1, rotation: 0, flipH: false, flipV: false },
        label: 'A-Roll',
      }),
      c2: makeClip({
        id: 'c2',
        trackId: 'a1',
        type: 'audio',
        startOnTimeline: 2,
        duration: 8,
        trimStart: 0,
        trimEnd: 8,
        label: 'Voiceover',
      }),
      c3: makeClip({
        id: 'c3',
        trackId: 'a2',
        type: 'audio',
        startOnTimeline: 0,
        duration: 12,
        trimStart: 0,
        trimEnd: 12,
        label: 'Locked Music',
      }),
      c4: makeClip({
        id: 'c4',
        trackId: 'v1',
        startOnTimeline: 12,
        duration: 5,
        trimStart: 0,
        trimEnd: 5,
        label: 'Later Clip',
      }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      playhead: 5,
      past: [],
      future: [],
      selection: [],
    });

    const splitCount = useEditorStore.getState().splitAllAtPlayhead();
    expect(splitCount).toBe(2);

    const state = useEditorStore.getState();
    // Single undoable snapshot
    expect(state.past).toHaveLength(1);
    // 4 original + 2 newly created right-hand clips = 6
    expect(Object.keys(state.clips)).toHaveLength(6);
    // Locked clip c3 and out-of-range clip c4 untouched
    expect(state.clips.c3.duration).toBe(12);
    expect(state.clips.c4.duration).toBe(5);
    // c1 left half (speed=2, relSplit=5 -> sourceOffset=10 -> trimEnd=2+10=12)
    expect(state.clips.c1.duration).toBe(5);
    expect(state.clips.c1.trimStart).toBe(2);
    expect(state.clips.c1.trimEnd).toBe(12);
    // Newly created right-hand clips selected
    expect(state.selection).toHaveLength(2);
    const rightV1 = state.selection
      .map((id) => state.clips[id])
      .find((c) => c.trackId === 'v1');
    expect(rightV1).toBeDefined();
    expect(rightV1!.startOnTimeline).toBe(5);
    expect(rightV1!.duration).toBe(5);
    expect(rightV1!.trimStart).toBe(12);
    expect(rightV1!.speed).toBe(2);
    expect(rightV1!.colorLabel).toBe('emerald');
    expect(rightV1!.filters[0].id).not.toBe('f1');
    expect(rightV1!.transform).toEqual({ x: 10, y: -5, scale: 1.1, rotation: 0, flipH: false, flipV: false });
    expect(state.liveAnnouncement).toBe('Split 2 clips at 00:05.0');

    // Single undo reverts both splits cleanly
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips)).toHaveLength(4);
    expect(afterUndo.clips.c1.duration).toBe(10);
    expect(afterUndo.clips.c2.duration).toBe(8);
  });

  it('splitAllAtPlayhead is a no-op when playhead does not strictly span any unlocked clip', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 5, duration: 5 }),
    };
    useEditorStore.setState({ tracks, clips, playhead: 5.05, past: [] });

    expect(useEditorStore.getState().splitAllAtPlayhead()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);
  });

  it('selectClipsFromPlayhead selects unlocked clips at or after playhead and skips locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
      { id: 'a2', type: 'audio', label: 'Locked', muted: false, locked: true, height: 48 },
    ];
    const clips: Record<string, Clip> = {
      before: makeClip({ id: 'before', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      spanning: makeClip({ id: 'spanning', trackId: 'v1', startOnTimeline: 4, duration: 6 }),
      after: makeClip({ id: 'after', trackId: 'a1', startOnTimeline: 12, duration: 5 }),
      lockedAfter: makeClip({ id: 'lockedAfter', trackId: 'a2', startOnTimeline: 10, duration: 8 }),
    };

    useEditorStore.setState({ tracks, clips, playhead: 6, selection: [] });

    const count = useEditorStore.getState().selectClipsFromPlayhead();
    expect(count).toBe(2);
    expect(useEditorStore.getState().selection).toEqual(['spanning', 'after']);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 2 clips from playhead forward');

    // Track-scoped selection
    const trackCount = useEditorStore.getState().selectClipsFromPlayhead('a1');
    expect(trackCount).toBe(1);
    expect(useEditorStore.getState().selection).toEqual(['after']);

    // Locked trackId returns 0 and announces
    const lockedCount = useEditorStore.getState().selectClipsFromPlayhead('a2');
    expect(lockedCount).toBe(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Track Locked is locked');
  });

  it('documents and wires Ctrl/Cmd+Shift+K and Alt+A shortcuts on /editor with input guard', () => {
    expect(SHORTCUTS.some((s) => s.keys.join('+') === 'Ctrl/Cmd+Shift+K')).toBe(true);
    expect(SHORTCUTS.some((s) => s.keys.join('+') === 'Alt+A')).toBe(true);

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10 }),
    };
    useEditorStore.setState({ tracks, clips, playhead: 4, selection: [] });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // Guarded when target is an input
    const input = screen.getByLabelText('Test input');
    fireEvent.keyDown(input, { key: 'k', ctrlKey: true, shiftKey: true });
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);

    // Fires on window
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, shiftKey: true });
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);

    // Alt+A selects clips forward from playhead
    useEditorStore.setState({ selection: [], playhead: 0 });
    fireEvent.keyDown(window, { key: 'a', altKey: true });
    expect(useEditorStore.getState().selection).toHaveLength(2);
  });

  it('storageDiagnostics computes quota estimate (supported & fallback) and project media breakdown', async () => {
    // Supported case
    const originalStorage = navigator.storage;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({
          usage: 50 * 1024 * 1024,
          quota: 1000 * 1024 * 1024,
        }),
      },
    });

    const supported = await getStorageQuotaEstimate();
    expect(supported.supported).toBe(true);
    expect(supported.percentUsed).toBe(5);
    expect(formatStorageQuotaSummary(supported)).toContain('(5%)');

    // Unsupported fallback case
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });
    const fallback = await getStorageQuotaEstimate();
    expect(fallback.supported).toBe(false);
    expect(formatStorageQuotaSummary(fallback)).toBe('On-device IndexedDB storage active');

    // Restore navigator.storage
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: originalStorage,
    });

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
      { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, height: 48 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'm1', size: 2_000_000, type: 'video' }),
      makeMedia({ id: 'm2', size: 500_000, type: 'audio', isOffline: true, url: '', file: undefined }),
      makeMedia({ id: 'm3', size: 250_000, type: 'image' }),
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', type: 'video', sourceFileId: 'm1' }),
      c2: makeClip({ id: 'c2', trackId: 'a1', type: 'audio', sourceFileId: 'm2' }),
      c3: makeClip({ id: 'c3', trackId: 'v1', type: 'image', sourceFileId: 'm3' }),
      c4: makeClip({
        id: 'c4',
        trackId: 't1',
        type: 'text',
        sourceFileId: 'text',
        textContent: {
          text: 'Title',
          fontSize: 48,
          fontFamily: 'Inter',
          color: '#ffffff',
          backgroundColor: 'transparent',
          align: 'center',
          bold: true,
        },
      }),
    };

    const breakdown = computeProjectMediaBreakdown({
      mediaFiles,
      tracks,
      clips,
      chapters: [],
    });
    expect(breakdown.totalMediaBytes).toBe(2_750_000);
    expect(breakdown.onlineMediaCount).toBe(2);
    expect(breakdown.offlineMediaCount).toBe(1);
    expect(breakdown.videoClipCount).toBe(1);
    expect(breakdown.audioClipCount).toBe(1);
    expect(breakdown.imageClipCount).toBe(1);
    expect(breakdown.textClipCount).toBe(1);
  });

  it('ProjectSettingsModal renders Local Storage & Project Diagnostics with accessible progressbar', async () => {
    const originalStorage = navigator.storage;
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({
          usage: 100 * 1024 * 1024,
          quota: 1024 * 1024 * 1024,
        }),
      },
    });

    useEditorStore.setState({
      mediaFiles: [makeMedia({ id: 'm1', size: 4 * 1024 * 1024 })],
      clips: {
        c1: makeClip({ id: 'c1', trackId: 'video-1', type: 'video', sourceFileId: 'm1' }),
      },
    });

    render(<ProjectSettingsModal open={true} onOpenChange={vi.fn()} />);

    await waitFor(() => {
      const progressbar = screen.getByRole('progressbar', { name: /browser storage usage/i });
      expect(progressbar).toHaveAttribute('aria-valuenow', '10');
      expect(progressbar).toHaveAttribute('aria-valuemin', '0');
      expect(progressbar).toHaveAttribute('aria-valuemax', '100');
    });

    expect(screen.getByTestId('diagnostics-media-bytes')).toHaveTextContent('4 MB');
    expect(screen.getByTestId('diagnostics-media-status')).toHaveTextContent('1 online');
    expect(screen.getByTestId('diagnostics-clip-types')).toHaveTextContent('Video: 1 · Audio: 0 · Image: 0 · Text: 0');

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: originalStorage,
    });
  });

  it('MergeTool renders polite role="status" live summary readout switching between Re-encode and Fast stream copy', async () => {
    const origCreateObjectURL = URL.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:http://localhost/mock-clip'),
    });

    const createdVideos: HTMLVideoElement[] = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'video') {
        Object.defineProperty(el, 'duration', { configurable: true, value: 30 });
        Object.defineProperty(el, 'videoWidth', { configurable: true, value: 1920 });
        Object.defineProperty(el, 'videoHeight', { configurable: true, value: 1080 });
        createdVideos.push(el as HTMLVideoElement);
      }
      return el;
    }) as typeof document.createElement);

    render(
      <MemoryRouter>
        <MergeTool />
      </MemoryRouter>,
    );

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();

    const f1 = new File([new Uint8Array(1024 * 1024)], 'clip1.mp4', { type: 'video/mp4' });
    const f2 = new File([new Uint8Array(2 * 1024 * 1024)], 'clip2.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput!, { target: { files: [f1, f2] } });

    await act(async () => {
      for (const vid of createdVideos) {
        vid.onloadedmetadata?.(new Event('loadedmetadata'));
      }
    });

    const summary = await screen.findByTestId('merge-live-summary');
    expect(summary).toHaveAttribute('role', 'status');
    expect(summary).toHaveTextContent('2 clips');
    expect(summary).toHaveTextContent('1:00');
    expect(summary).toHaveTextContent('3 MB');
    expect(summary).toHaveTextContent('Re-encode & normalize');

    // Uncheck Safe normalize & re-encode -> Fast stream copy
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(summary).toHaveTextContent('Fast stream copy');

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: origCreateObjectURL,
    });
  });

  it('RotateTool defines 4 quick presets including Flip Horizontal and a live status readout', () => {
    const rotate = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RotateTool;
    expect(rotate.presets).toHaveLength(4);
    expect(rotate.presets?.map((p) => p.label)).toEqual([
      '90° Clockwise',
      '90° Counter-Clockwise',
      '180° Upside Down',
      'Flip Horizontal',
    ]);

    const ctx = {
      duration: 10,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    const status90 = rotate.getLiveStatus?.({ angle: '90' }, ctx);
    expect(status90).toBe('Rotate 90° Clockwise · Output: 1080×1920');

    const statusFlip = rotate.getLiveStatus?.({ angle: 'hflip' }, ctx);
    expect(statusFlip).toBe('Flip Horizontal (Mirror) · Output: 1920×1080');

    expect(rotate.getPreviewStyle?.({ angle: 'hflip' })).toEqual({ transform: 'scaleX(-1)' });
    const builtFlip = rotate.buildArgs({ angle: 'hflip', crf: 23, format: 'mp4' }, 'mp4', ctx);
    expect(builtFlip.args.join(' ')).toContain('hflip');
  });

  it('registers all 4 Wave 30 SEO guides and reaches the 300-route milestone in sitemap.xml', () => {
    const slugs = new Set(programmaticIndex.map((p) => p.slug));
    const wave30Slugs = [
      'multi-track-video-editor-in-browser-no-upload',
      'split-all-video-and-audio-tracks-at-once-online',
      'merge-mp4-clips-without-re-encoding-free',
      'check-browser-storage-and-edit-offline-video-safely',
    ];
    for (const slug of wave30Slugs) {
      expect(slugs.has(slug)).toBe(true);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(300);
  });
});

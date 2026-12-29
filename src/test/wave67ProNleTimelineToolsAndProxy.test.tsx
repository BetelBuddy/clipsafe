import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

const webcodecsMocks = vi.hoisted(() => ({
  detectWebCodecsCapabilities: vi.fn(),
  extractFrameThumbnails: vi.fn(),
  transcodeWithWebCodecs: vi.fn(),
}));

vi.mock('@/lib/webcodecsEngine', () => ({
  detectWebCodecsCapabilities: webcodecsMocks.detectWebCodecsCapabilities,
  extractFrameThumbnails: webcodecsMocks.extractFrameThumbnails,
  transcodeWithWebCodecs: webcodecsMocks.transcodeWithWebCodecs,
}));

import {
  computeRulerTicks,
  computeSnapPoints,
  computeVisibleTimeWindow,
  filterVisibleClips,
  formatSmpteTimecode,
} from '@/lib/timelineVirtualizer';
import {
  FilmstripCache,
  buildFilmstripCacheKey,
  requestClipFilmstrip,
} from '@/lib/filmstripCache';
import {
  generateProxyMedia,
  getActiveProxyCount,
  getProxyObjectUrl,
  revokeAllProxyMedia,
  revokeProxyMedia,
} from '@/lib/proxyMediaEngine';
import {
  useEditorStore,
  type Clip,
  type EditorToolMode,
  type MediaFile,
  type Track,
} from '@/stores/editorStore';
import { Timeline } from '@/components/editor/Timeline';
import { StudioWorkspace } from '@/components/editor/StudioWorkspace';
import EditorLayout from '@/components/editor/EditorLayout';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'v1',
    type: overrides.type ?? 'video',
    label: overrides.label ?? 'V1',
    muted: false,
    solo: false,
    locked: false,
    visible: true,
    height: 68,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'c1',
    trackId: overrides.trackId ?? 'v1',
    type: overrides.type ?? 'video',
    sourceFileId: overrides.sourceFileId ?? 'media-1',
    sourceFileName: overrides.sourceFileName ?? 'clip.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 0,
    trimStart: overrides.trimStart ?? 0,
    trimEnd: overrides.trimEnd ?? 5,
    duration: overrides.duration ?? 5,
    sourceDuration: overrides.sourceDuration ?? 20,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.label ?? 'Clip 1',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: overrides.id ?? 'media-1',
    file: overrides.file ?? new File(['video-bytes'], '4k-master.mp4', { type: 'video/mp4' }),
    url: overrides.url ?? 'blob:original-4k',
    name: overrides.name ?? '4k-master.mp4',
    duration: overrides.duration ?? 30,
    width: overrides.width ?? 3840,
    height: overrides.height ?? 2160,
    size: overrides.size ?? 512_000_000,
    type: overrides.type ?? 'video',
    addedAt: overrides.addedAt ?? 1000,
    ...overrides,
  };
}

function resetEditorState() {
  useEditorStore.setState({
    projectId: 'wave67-project',
    activeProjectId: 'wave67-project',
    projectName: 'Wave 67 Pro NLE',
    fps: 30,
    tracks: [makeTrack({ id: 'v1', label: 'V1' }), makeTrack({ id: 'vLocked', label: 'V2', locked: true })],
    clips: {},
    mediaFiles: [],
    playhead: 0,
    zoom: 80,
    duration: 60,
    selection: [],
    isPlaying: false,
    snapEnabled: true,
    rippleMode: false,
    activeTool: 'select',
    skimmerTime: null,
    skimmerEnabled: true,
    proxyMode: false,
    chapters: [],
    beatMarkers: [],
    inPoint: null,
    outPoint: null,
    history: [],
    past: [],
    future: [],
    historyIndex: -1,
    activeHistoryTransaction: null,
    liveAnnouncement: '',
  });
}

describe('Wave 67 — Virtualized Timeline, Filmstrip LRU Cache, Pro NLE Edit Tools & 4K Proxy Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetEditorState();
    revokeAllProxyMedia();
    webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
      supported: false,
      videoDecode: false,
      videoEncode: false,
      audioDecode: false,
      audioEncode: false,
      recommendedEngine: 'ffmpeg',
    });
  });

  afterEach(() => {
    revokeAllProxyMedia();
  });

  describe('1. Virtualized O(visible) Giant-Project Timeline Engine', () => {
    it('culls 1,500 clips down to O(visible) window with accurate summary stats', () => {
      const clips = Array.from({ length: 1500 }, (_, i) => ({
        id: `clip-${i}`,
        startOnTimeline: i * 5,
        duration: 4.5,
      }));

      // Scrolled to 500s at 80 px/s, 1000px viewport, 320px overscan => [496s, 516.5s]
      const win = computeVisibleTimeWindow(500 * 80, 1000, 80, 320);
      expect(win.startTimeSec).toBeCloseTo(496, 3);
      expect(win.endTimeSec).toBeCloseTo(516.5, 3);
      expect(win.totalVisibleSec).toBeCloseTo(20.5, 3);

      const result = filterVisibleClips(clips, win);
      expect(result.totalClips).toBe(1500);
      expect(result.renderedClips).toBeLessThan(10);
      expect(result.renderedClips).toBeGreaterThan(0);
      expect(result.culledClips).toBe(1500 - result.renderedClips);

      for (const clip of result.visible) {
        expect(clip.startOnTimeline + clip.duration).toBeGreaterThanOrEqual(win.startTimeSec);
        expect(clip.startOnTimeline).toBeLessThanOrEqual(win.endTimeSec);
      }
    });

    it('solves magnetic snap points across clip edges, playhead, and chapter markers while ignoring active clip', () => {
      const clips = [
        { id: 'c1', startOnTimeline: 0, duration: 10 },
        { id: 'c2', startOnTimeline: 15, duration: 5 },
      ];
      const markers = [12.5];

      // Snap to playhead (priority over clip edge when closer)
      const playheadSnap = computeSnapPoints(clips, 7.2, markers, 'c2', 0.25, 7.1);
      expect(playheadSnap).toEqual({
        snappedTimeSec: 7.2,
        guideTimeSec: 7.2,
        guideSource: 'playhead',
      });

      // Snap to chapter marker
      const markerSnap = computeSnapPoints(clips, 0, markers, 'c2', 0.25, 12.6);
      expect(markerSnap).toEqual({
        snappedTimeSec: 12.5,
        guideTimeSec: 12.5,
        guideSource: 'marker',
      });

      // Snap to other clip end edge (10s), ignoring activeClipId ('c2' at 15s)
      const clipEdgeSnap = computeSnapPoints(clips, 0, markers, 'c2', 0.25, 10.12);
      expect(clipEdgeSnap).toEqual({
        snappedTimeSec: 10,
        guideTimeSec: 10,
        guideSource: 'clip-edge',
      });

      // Does not self-snap to activeClipId's own edge (15s)
      const noSelfSnap = computeSnapPoints(clips, 0, markers, 'c2', 0.25, 15.05);
      expect(noSelfSnap).toEqual({
        snappedTimeSec: 15.05,
        guideTimeSec: null,
        guideSource: null,
      });
    });

    it('generates adaptive visible-only SMPTE HH:MM:SS:FF ruler ticks from frame-level to 4-hour timelines', () => {
      expect(formatSmpteTimecode(0, 30)).toBe('00:00:00:00');
      expect(formatSmpteTimecode(3661.5, 30)).toBe('01:01:01:15');

      // Frame-level zoom
      const zoomedWindow = computeVisibleTimeWindow(10 * 400, 800, 400, 100);
      const zoomedTicks = computeRulerTicks(zoomedWindow, 400, 30);
      expect(zoomedTicks.length).toBeGreaterThan(5);
      expect(zoomedTicks.length).toBeLessThan(120);
      expect(zoomedTicks.every((t) => t.timeSec >= zoomedWindow.startTimeSec - 1e-4 && t.timeSec <= zoomedWindow.endTimeSec + 1e-4)).toBe(true);
      expect(zoomedTicks.some((t) => t.isMajor && /^\d{2}:\d{2}:\d{2}:\d{2}$/.test(t.label))).toBe(true);

      // 4-hour sequence (14,400 seconds)
      const fourHourWindow = computeVisibleTimeWindow(0, 1200, 0.08, 200);
      const longTicks = computeRulerTicks(fourHourWindow, 0.08, 30);
      expect(longTicks.length).toBeGreaterThan(3);
      expect(longTicks.length).toBeLessThan(120);
      expect(longTicks.some((t) => t.isMajor && t.label.startsWith('01:'))).toBe(true);
    });

    it('mounts only O(visible) clip DOM nodes in Timeline for a 1,500-clip giant project', () => {
      const giantClips: Record<string, Clip> = {};
      for (let i = 0; i < 1500; i++) {
        const id = `giant-${i}`;
        giantClips[id] = makeClip({
          id,
          trackId: 'v1',
          startOnTimeline: i * 5,
          duration: 4.5,
          label: `Shot ${i}`,
        });
      }
      useEditorStore.setState({
        clips: giantClips,
        duration: 7500,
        zoom: 80,
      });

      const { container } = render(
        <TooltipProvider>
          <Timeline />
        </TooltipProvider>,
      );

      const mountedClipNodes = container.querySelectorAll('[data-clip-id]');
      expect(mountedClipNodes.length).toBeGreaterThan(0);
      expect(mountedClipNodes.length).toBeLessThan(15);
    });
  });

  describe('2. Mediabunny LRU Thumbnail Filmstrip Cache', () => {
    it('enforces maxEntries LRU eviction and auto-revokes ObjectURLs and closes ImageBitmaps', () => {
      const revokeSpy = vi.fn();
      const origRevoke = URL.revokeObjectURL;
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeSpy,
      });

      try {
        const cache = new FilmstripCache(3);
        const closeA = vi.fn();
        const closeB = vi.fn();

        cache.set({
          key: buildFilmstripCacheKey('m1', 0, 120),
          mediaId: 'm1',
          timestampSec: 0,
          url: 'blob:frame-0',
          width: 120,
          height: 68,
          isObjectUrl: true,
          bitmap: { close: closeA } as unknown as ImageBitmap,
        });
        cache.set({
          key: buildFilmstripCacheKey('m1', 1, 120),
          mediaId: 'm1',
          timestampSec: 1,
          url: 'blob:frame-1',
          width: 120,
          height: 68,
          isObjectUrl: true,
          bitmap: { close: closeB } as unknown as ImageBitmap,
        });
        cache.set({
          key: buildFilmstripCacheKey('m1', 2, 120),
          mediaId: 'm1',
          timestampSec: 2,
          url: 'blob:frame-2',
          width: 120,
          height: 68,
          isObjectUrl: true,
        });

        // Touch frame-0 so frame-1 becomes the least-recently-used entry
        expect(cache.get(buildFilmstripCacheKey('m1', 0, 120))?.url).toBe('blob:frame-0');

        // Inserting frame-3 evicts frame-1 (not frame-0)
        cache.set({
          key: buildFilmstripCacheKey('m1', 3, 120),
          mediaId: 'm1',
          timestampSec: 3,
          url: 'blob:frame-3',
          width: 120,
          height: 68,
          isObjectUrl: true,
        });

        expect(cache.size).toBe(3);
        expect(cache.has(buildFilmstripCacheKey('m1', 0, 120))).toBe(true);
        expect(cache.has(buildFilmstripCacheKey('m1', 1, 120))).toBe(false);
        expect(revokeSpy).toHaveBeenCalledWith('blob:frame-1');
        expect(closeB).toHaveBeenCalledTimes(1);
        expect(closeA).not.toHaveBeenCalled();

        const stats = cache.getStats();
        expect(stats.hits).toBe(1);
        expect(stats.evictions).toBe(1);

        cache.clear();
        expect(cache.size).toBe(0);
        expect(closeA).toHaveBeenCalledTimes(1);
        expect(revokeSpy).toHaveBeenCalledWith('blob:frame-0');
      } finally {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          writable: true,
          value: origRevoke,
        });
      }
    });

    it('supports AbortSignal cancellation and lazy Mediabunny extraction without throwing', async () => {
      webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
        supported: true,
        videoDecode: true,
        videoEncode: true,
        audioDecode: true,
        audioEncode: true,
        recommendedEngine: 'webcodecs',
      });
      webcodecsMocks.extractFrameThumbnails.mockResolvedValue([
        { timestamp: 1, dataUrl: 'data:image/jpeg;base64,AAA', width: 96, height: 54 },
        { timestamp: 3, dataUrl: 'data:image/jpeg;base64,BBB', width: 96, height: 54 },
      ]);

      const cache = new FilmstripCache(16);
      const file = new File(['demo'], 'demo.mp4', { type: 'video/mp4' });

      // Pre-aborted request exits cleanly without calling extractor
      const aborted = new AbortController();
      aborted.abort();
      const empty = await requestClipFilmstrip({
        mediaId: 'm1',
        file,
        timestampsSec: [1, 3],
        signal: aborted.signal,
        cache,
      });
      expect(empty).toEqual([]);
      expect(webcodecsMocks.extractFrameThumbnails).not.toHaveBeenCalled();

      // Active request populates cache; second request hits cache without re-extracting
      const frames = await requestClipFilmstrip({
        mediaId: 'm1',
        file,
        timestampsSec: [1, 3],
        maxWidth: 96,
        cache,
      });
      expect(frames).toHaveLength(2);
      expect(frames[0].url).toBe('data:image/jpeg;base64,AAA');
      expect(webcodecsMocks.extractFrameThumbnails).toHaveBeenCalledTimes(1);

      const cachedFrames = await requestClipFilmstrip({
        mediaId: 'm1',
        file,
        timestampsSec: [1, 3],
        maxWidth: 96,
        cache,
      });
      expect(cachedFrames).toHaveLength(2);
      expect(webcodecsMocks.extractFrameThumbnails).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. Pro NLE Edit Actions (Slip, Slide, Roll), Tool Modes & Hover Skimmer', () => {
    it('slipClip shifts trimStart/trimEnd within source bounds, respects locked tracks, and supports single-snapshot Undo/Redo', () => {
      const clip = makeClip({
        id: 'c1',
        trackId: 'v1',
        startOnTimeline: 4,
        trimStart: 3,
        trimEnd: 8,
        duration: 5,
        sourceDuration: 15,
      });
      const lockedClip = makeClip({
        id: 'cLocked',
        trackId: 'vLocked',
        startOnTimeline: 0,
        trimStart: 2,
        trimEnd: 7,
        duration: 5,
        sourceDuration: 15,
      });
      useEditorStore.setState({ clips: { c1: clip, cLocked: lockedClip } });

      // Locked track is protected
      expect(useEditorStore.getState().slipClip('cLocked', 2)).toBe(false);
      expect(useEditorStore.getState().past).toHaveLength(0);

      // Slip +2s shifts trim window without changing timeline position or duration
      expect(useEditorStore.getState().slipClip('c1', 2)).toBe(true);
      let updated = useEditorStore.getState().clips.c1;
      expect(updated.startOnTimeline).toBe(4);
      expect(updated.duration).toBe(5);
      expect(updated.trimStart).toBe(5);
      expect(updated.trimEnd).toBe(10);
      expect(useEditorStore.getState().past).toHaveLength(1);

      // Single Undo restores exact pre-slip trim bounds
      useEditorStore.getState().undo();
      updated = useEditorStore.getState().clips.c1;
      expect(updated.trimStart).toBe(3);
      expect(updated.trimEnd).toBe(8);

      // Single Redo restores slipped bounds
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().clips.c1.trimStart).toBe(5);

      // Clamps cleanly to source upper bound (max trimStart = 15 - 5 = 10)
      expect(useEditorStore.getState().slipClip('c1', 99)).toBe(true);
      expect(useEditorStore.getState().clips.c1.trimStart).toBe(10);
      expect(useEditorStore.getState().clips.c1.trimEnd).toBe(15);

      // Further positive slip is a no-op without pushing history
      const pastBefore = useEditorStore.getState().past.length;
      expect(useEditorStore.getState().slipClip('c1', 1)).toBe(false);
      expect(useEditorStore.getState().past.length).toBe(pastBefore);
    });

    it('slideClip moves clip while proportionally adjusting touching neighbors and preserving total sequence length', () => {
      const a = makeClip({ id: 'a', trackId: 'v1', startOnTimeline: 0, trimStart: 0, trimEnd: 5, duration: 5, sourceDuration: 15 });
      const b = makeClip({ id: 'b', trackId: 'v1', startOnTimeline: 5, trimStart: 2, trimEnd: 7, duration: 5, sourceDuration: 15 });
      const c = makeClip({ id: 'c', trackId: 'v1', startOnTimeline: 10, trimStart: 4, trimEnd: 9, duration: 5, sourceDuration: 15 });
      const locked = makeClip({ id: 'locked', trackId: 'vLocked', startOnTimeline: 0, duration: 5 });

      useEditorStore.setState({ clips: { a, b, c, locked } });

      // Locked track rejected
      expect(useEditorStore.getState().slideClip('locked', 1)).toBe(false);

      // Slide middle clip B by +2s: A extends 5->7, B moves 5->7 (dur 5), C trims 10->12 (dur 3, trimStart 6)
      expect(useEditorStore.getState().slideClip('b', 2)).toBe(true);
      const state = useEditorStore.getState();
      expect(state.clips.a.duration).toBe(7);
      expect(state.clips.a.trimEnd).toBe(7);
      expect(state.clips.b.startOnTimeline).toBe(7);
      expect(state.clips.b.duration).toBe(5);
      expect(state.clips.c.startOnTimeline).toBe(12);
      expect(state.clips.c.duration).toBe(3);
      expect(state.clips.c.trimStart).toBe(6);

      // Total sequence length remains 15s
      expect(state.clips.c.startOnTimeline + state.clips.c.duration).toBe(15);
      expect(state.past).toHaveLength(1);

      // Single Undo restores all 3 clips atomically
      useEditorStore.getState().undo();
      const undone = useEditorStore.getState();
      expect(undone.clips.a.duration).toBe(5);
      expect(undone.clips.b.startOnTimeline).toBe(5);
      expect(undone.clips.c.startOnTimeline).toBe(10);
      expect(undone.clips.c.duration).toBe(5);
    });

    it('rollEdit moves the shared edit point between two adjacent clips within bounds with single-snapshot Undo/Redo', () => {
      const left = makeClip({ id: 'left', trackId: 'v1', startOnTimeline: 0, trimStart: 0, trimEnd: 6, duration: 6, sourceDuration: 10 });
      const right = makeClip({ id: 'right', trackId: 'v1', startOnTimeline: 6, trimStart: 3, trimEnd: 9, duration: 6, sourceDuration: 12 });
      const lockedLeft = makeClip({ id: 'l1', trackId: 'vLocked', startOnTimeline: 0, duration: 5 });
      const lockedRight = makeClip({ id: 'l2', trackId: 'vLocked', startOnTimeline: 5, duration: 5 });

      useEditorStore.setState({ clips: { left, right, l1: lockedLeft, l2: lockedRight } });

      // Locked track rejected
      expect(useEditorStore.getState().rollEdit('l1', 'l2', 1)).toBe(false);

      // Roll edit +1.5s: left extends to 7.5s, right starts at 7.5s with duration 4.5s and trimStart 4.5s
      expect(useEditorStore.getState().rollEdit('left', 'right', 1.5)).toBe(true);
      let s = useEditorStore.getState();
      expect(s.clips.left.duration).toBe(7.5);
      expect(s.clips.left.trimEnd).toBe(7.5);
      expect(s.clips.right.startOnTimeline).toBe(7.5);
      expect(s.clips.right.duration).toBe(4.5);
      expect(s.clips.right.trimStart).toBe(4.5);
      expect(s.past).toHaveLength(1);

      // Single Undo restores seam to 6s
      useEditorStore.getState().undo();
      s = useEditorStore.getState();
      expect(s.clips.left.duration).toBe(6);
      expect(s.clips.right.startOnTimeline).toBe(6);
      expect(s.clips.right.duration).toBe(6);
      expect(s.clips.right.trimStart).toBe(3);

      // Roll negative beyond right.trimStart (3s) clamps at -3s
      expect(useEditorStore.getState().rollEdit('left', 'right', -10)).toBe(true);
      s = useEditorStore.getState();
      expect(s.clips.left.duration).toBe(3);
      expect(s.clips.right.startOnTimeline).toBe(3);
      expect(s.clips.right.duration).toBe(9);
      expect(s.clips.right.trimStart).toBe(0);
    });

    it('switches Pro NLE tool modes via toolbar buttons & keyboard shortcuts (V/B/R/N/Y/U/G) and renders hover skimmer without disturbing playhead', () => {
      useEditorStore.setState({ playhead: 4.5, duration: 60, zoom: 80 });

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <TooltipProvider>
            <EditorLayout />
          </TooltipProvider>
        </MemoryRouter>,
      );

      const modePairs: Array<[string, EditorToolMode]> = [
        ['b', 'blade'],
        ['r', 'ripple'],
        ['n', 'roll'],
        ['y', 'slip'],
        ['u', 'slide'],
        ['g', 'range'],
        ['v', 'select'],
      ];

      // Keyboard shortcut switching
      for (const [key, expected] of modePairs) {
        fireEvent.keyDown(window, { key });
        expect(useEditorStore.getState().activeTool).toBe(expected);
        expect(screen.getByTestId(`tool-mode-${expected}`)).toHaveAttribute('aria-pressed', 'true');
      }

      // Toolbar button click switching
      fireEvent.click(screen.getByTestId('tool-mode-slip'));
      expect(useEditorStore.getState().activeTool).toBe('slip');
      expect(screen.getByTestId('tool-mode-slip')).toHaveAttribute('aria-pressed', 'true');

      // Hover skimmer updates skimmerTime + renders SMPTE timecode without changing playhead
      const viewport = document.querySelector('[data-timeline-viewport="true"]') as HTMLElement;
      expect(viewport).toBeTruthy();
      vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 1200,
        bottom: 300,
        width: 1200,
        height: 300,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      // 148px track header + 240px (3.0s at 80px/s) = 388px
      fireEvent.mouseMove(viewport, { clientX: 388, clientY: 80 });
      expect(useEditorStore.getState().skimmerTime).toBeCloseTo(3, 2);
      expect(useEditorStore.getState().playhead).toBe(4.5);
      expect(screen.getByTestId('timeline-skimmer-line')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-skimmer-timecode')).toHaveTextContent('00:00:03:00');

      // Toggling skimmer off clears skimmer line
      fireEvent.click(screen.getByTestId('skimmer-toggle'));
      expect(useEditorStore.getState().skimmerEnabled).toBe(false);
      expect(useEditorStore.getState().skimmerTime).toBeNull();
      expect(screen.queryByTestId('timeline-skimmer-line')).not.toBeInTheDocument();
    });
  });

  describe('4. Background 4K Proxy Media Generator & 1-Click Proxy/Original Toggle', () => {
    it('returns unavailable status gracefully when WebCodecs is unsupported', async () => {
      const statusChanges: string[] = [];
      const res = await generateProxyMedia({
        mediaId: 'm-4k',
        file: new File(['4k'], '4k.mp4', { type: 'video/mp4' }),
        resolution: '540p',
        onStatusChange: (s) => statusChanges.push(s),
      });

      expect(res.status).toBe('unavailable');
      expect(statusChanges).toContain('error');
    });

    it('generates a 540p/720p proxy, tracks progress, manages ObjectURL lifecycle, and handles AbortSignal cancellation', async () => {
      webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
        supported: true,
        videoDecode: true,
        videoEncode: true,
        audioDecode: true,
        audioEncode: true,
        recommendedEngine: 'webcodecs',
      });

      let urlSeq = 0;
      const createSpy = vi.fn(() => `blob:proxy-${++urlSeq}`);
      const revokeSpy = vi.fn();
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createSpy });
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeSpy });

      try {
        // Cancellation before starting
        const abortCtrl = new AbortController();
        abortCtrl.abort();
        const cancelled = await generateProxyMedia({
          mediaId: 'm-cancel',
          file: new File(['4k'], '4k.mp4', { type: 'video/mp4' }),
          signal: abortCtrl.signal,
        });
        expect(cancelled).toEqual({ status: 'cancelled', mediaId: 'm-cancel' });

        // Successful 720p proxy generation
        webcodecsMocks.transcodeWithWebCodecs.mockImplementation(async (opts: { onProgress?: (p: number) => void }) => {
          opts.onProgress?.(0.5);
          return {
            status: 'success',
            blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' }),
            mimeType: 'video/mp4',
            engine: 'webcodecs',
          };
        });

        const progresses: number[] = [];
        const statuses: string[] = [];
        const ready = await generateProxyMedia({
          mediaId: 'm-4k',
          file: new File(['4k'], '4k.mp4', { type: 'video/mp4' }),
          resolution: '720p',
          onProgress: (p) => progresses.push(p),
          onStatusChange: (s) => statuses.push(s),
        });

        expect(ready.status).toBe('ready');
        if (ready.status === 'ready') {
          expect(ready.proxyUrl).toBe('blob:proxy-1');
          expect(ready.resolution).toBe('720p');
          expect(ready.sizeBytes).toBe(4);
        }
        expect(progresses).toEqual([0, 0.5, 1]);
        expect(statuses).toEqual(['generating', 'ready']);
        expect(getProxyObjectUrl('m-4k')).toBe('blob:proxy-1');
        expect(getActiveProxyCount()).toBe(1);

        // Revoking cleans up ObjectURL
        expect(revokeProxyMedia('m-4k')).toBe(true);
        expect(revokeSpy).toHaveBeenCalledWith('blob:proxy-1');
        expect(getActiveProxyCount()).toBe(0);
      } finally {
        Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: origCreate });
        Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: origRevoke });
      }
    });

    it('exposes a 1-click Proxy/Original toggle in StudioWorkspace and updates store proxyMode', () => {
      useEditorStore.setState({
        mediaFiles: [
          makeMedia({
            id: 'm1',
            proxyStatus: 'ready',
            proxyResolution: '540p',
            proxyUrl: 'blob:proxy-ready',
          }),
        ],
        proxyMode: false,
      });

      render(
        <TooltipProvider>
          <StudioWorkspace mediaBinFallback={<div>Media Bin</div>} />
        </TooltipProvider>,
      );

      const toggle = screen.getByTestId('proxy-mode-toggle');
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(toggle).toHaveTextContent('Original');
      expect(toggle).toHaveTextContent('(1)');

      act(() => {
        fireEvent.click(toggle);
      });

      expect(useEditorStore.getState().proxyMode).toBe(true);
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
      expect(toggle).toHaveTextContent('Proxy');
    });
  });
});

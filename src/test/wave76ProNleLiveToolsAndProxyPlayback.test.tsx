import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Timeline } from '@/components/editor/Timeline';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { StudioWorkspace } from '@/components/editor/StudioWorkspace';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import {
  ensureProxiesForMediaLibrary,
  resolveMediaPlaybackUrl,
  revokeAllProxyMedia,
} from '@/lib/proxyMediaEngine';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';

const webcodecsMocks = vi.hoisted(() => ({
  detectWebCodecsCapabilities: vi.fn((): {
    supported: boolean;
    videoDecode: boolean;
    videoEncode: boolean;
    audioDecode: boolean;
    audioEncode: boolean;
    recommendedEngine: 'ffmpeg' | 'webcodecs';
  } => ({
    supported: false,
    videoDecode: false,
    videoEncode: false,
    audioDecode: false,
    audioEncode: false,
    recommendedEngine: 'ffmpeg',
  })),
  transcodeWithWebCodecs: vi.fn(),
}));

vi.mock('@/lib/webcodecsEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/webcodecsEngine')>();
  return {
    ...actual,
    detectWebCodecsCapabilities: webcodecsMocks.detectWebCodecsCapabilities,
    transcodeWithWebCodecs: webcodecsMocks.transcodeWithWebCodecs,
  };
});

function makeTrack(overrides: Partial<Track> & { id: string }): Track {
  return {
    type: 'video',
    label: 'V1',
    muted: false,
    locked: false,
    visible: true,
    height: 64,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'clip.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 20,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaFile> & { id: string }): MediaFile {
  const file = new File(['video-bytes'], `${overrides.id}.mp4`, { type: 'video/mp4' });
  return {
    file,
    url: `blob:original-${overrides.id}`,
    name: `${overrides.id}.mp4`,
    duration: 20,
    width: 3840,
    height: 2160,
    size: 4096,
    type: 'video',
    addedAt: Date.now(),
    ...overrides,
  };
}

describe('Wave 76 — Live Pro-NLE Pointer Tools, Background 4K Proxy Playback & Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
      supported: false,
      videoDecode: false,
      videoEncode: false,
      audioDecode: false,
      audioEncode: false,
      recommendedEngine: 'ffmpeg',
    });
    webcodecsMocks.transcodeWithWebCodecs.mockReset();
    revokeAllProxyMedia();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    revokeAllProxyMedia();
    useVideoStore.getState().clearFile();
  });

  describe('1. Live Pro-NLE Tool Pointer Interactions in Timeline', () => {
    it('Blade mode (B) shows crosshair cursor, splits unlocked clip at clicked timestamp, respects locked tracks, and restores on single Undo', () => {
      const v1 = makeTrack({ id: 'v1', label: 'V1', locked: false });
      const v2 = makeTrack({ id: 'v2', label: 'V2 Locked', locked: true });
      const clip1 = makeClip({ id: 'clip-1', trackId: 'v1', startOnTimeline: 0, duration: 10, trimStart: 0, trimEnd: 10, label: 'Hero Shot' });
      const clipLocked = makeClip({ id: 'clip-locked', trackId: 'v2', startOnTimeline: 0, duration: 10, trimStart: 0, trimEnd: 10, label: 'Locked Shot' });

      useEditorStore.setState({
        tracks: [v1, v2],
        clips: { 'clip-1': clip1, 'clip-locked': clipLocked },
        zoom: 50,
        duration: 20,
        activeTool: 'blade',
      });

      const { container } = render(<Timeline />);
      const clip1El = container.querySelector('[data-clip-id="clip-1"] [role="button"]') as HTMLElement;
      const lockedEl = container.querySelector('[data-clip-id="clip-locked"] [role="button"]') as HTMLElement;

      expect(clip1El.className).toContain('cursor-crosshair');
      expect(lockedEl.className).toContain('cursor-not-allowed');

      // Mock bounding rect so click at clientX=300 is 200px into the clip (200 / 50 = 4.0s)
      vi.spyOn(clip1El, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        top: 0,
        right: 600,
        bottom: 60,
        width: 500,
        height: 60,
        x: 100,
        y: 0,
        toJSON: () => ({}),
      });

      fireEvent.click(clip1El, { clientX: 300 });

      const afterSplitClips = Object.values(useEditorStore.getState().clips).filter((c) => c.trackId === 'v1');
      expect(afterSplitClips).toHaveLength(2);
      const sorted = afterSplitClips.sort((a, b) => a.startOnTimeline - b.startOnTimeline);
      expect(sorted[0].startOnTimeline).toBe(0);
      expect(sorted[0].duration).toBeCloseTo(4, 2);
      expect(sorted[1].startOnTimeline).toBeCloseTo(4, 2);
      expect(sorted[1].duration).toBeCloseTo(6, 2);
      expect(useEditorStore.getState().liveAnnouncement).toContain('Split clip into 2 segments');

      // Clicking locked track clip in Blade mode must NOT split it
      fireEvent.click(lockedEl, { clientX: 250 });
      const lockedClips = Object.values(useEditorStore.getState().clips).filter((c) => c.trackId === 'v2');
      expect(lockedClips).toHaveLength(1);

      // Single Undo restores original clip cleanly
      act(() => {
        useEditorStore.getState().undo();
      });
      const restored = Object.values(useEditorStore.getState().clips).filter((c) => c.trackId === 'v1');
      expect(restored).toHaveLength(1);
      expect(restored[0].duration).toBe(10);
    });

    it('Slip mode (Y) pointer drag shifts trimStart/trimEnd without moving startOnTimeline and restores on single Undo', () => {
      const v1 = makeTrack({ id: 'v1', label: 'V1' });
      const media = makeMedia({ id: 'media-1', duration: 20 });
      const clip1 = makeClip({
        id: 'clip-slip',
        trackId: 'v1',
        sourceFileId: 'media-1',
        startOnTimeline: 2,
        trimStart: 3,
        trimEnd: 9,
        duration: 6,
        sourceDuration: 20,
        label: 'Slip Clip',
      });

      useEditorStore.setState({
        tracks: [v1],
        mediaFiles: [media],
        clips: { 'clip-slip': clip1 },
        zoom: 50,
        duration: 20,
        activeTool: 'slip',
      });

      const { container } = render(<Timeline />);
      const clipBody = container.querySelector('[data-clip-id="clip-slip"] [role="button"]') as HTMLElement;
      expect(clipBody.className).toContain('cursor-ew-resize');

      // Drag right by +100px at zoom 50 => +2.0s slip
      fireEvent.mouseDown(clipBody, { button: 0, clientX: 100 });
      fireEvent.mouseMove(window, { clientX: 200 });
      fireEvent.mouseUp(window, { clientX: 200 });

      const slipped = useEditorStore.getState().clips['clip-slip'];
      expect(slipped.startOnTimeline).toBe(2);
      expect(slipped.duration).toBe(6);
      expect(slipped.trimStart).toBeCloseTo(5, 2);
      expect(slipped.trimEnd).toBeCloseTo(11, 2);

      act(() => {
        useEditorStore.getState().undo();
      });
      const undone = useEditorStore.getState().clips['clip-slip'];
      expect(undone.trimStart).toBe(3);
      expect(undone.trimEnd).toBe(9);
    });

    it('Slide mode (U) and Roll mode (N) pointer drags invoke slideClip and rollEdit cleanly with single-snapshot Undo', () => {
      const v1 = makeTrack({ id: 'v1', label: 'V1' });
      const media = makeMedia({ id: 'media-1', duration: 20 });
      const left = makeClip({
        id: 'clip-a',
        trackId: 'v1',
        sourceFileId: 'media-1',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 5,
        duration: 5,
        sourceDuration: 20,
        label: 'Clip A',
      });
      const mid = makeClip({
        id: 'clip-b',
        trackId: 'v1',
        sourceFileId: 'media-1',
        startOnTimeline: 5,
        trimStart: 2,
        trimEnd: 7,
        duration: 5,
        sourceDuration: 20,
        label: 'Clip B',
      });
      const right = makeClip({
        id: 'clip-c',
        trackId: 'v1',
        sourceFileId: 'media-1',
        startOnTimeline: 10,
        trimStart: 4,
        trimEnd: 9,
        duration: 5,
        sourceDuration: 20,
        label: 'Clip C',
      });

      useEditorStore.setState({
        tracks: [v1],
        mediaFiles: [media],
        clips: { 'clip-a': left, 'clip-b': mid, 'clip-c': right },
        zoom: 50,
        duration: 20,
        activeTool: 'slide',
      });

      const { container } = render(<Timeline />);
      const midBody = container.querySelector('[data-clip-id="clip-b"] [role="button"]') as HTMLElement;

      // Slide Clip B right by +50px (+1.0s)
      fireEvent.mouseDown(midBody, { button: 0, clientX: 250 });
      fireEvent.mouseMove(window, { clientX: 300 });
      fireEvent.mouseUp(window, { clientX: 300 });

      expect(useEditorStore.getState().clips['clip-b'].startOnTimeline).toBeCloseTo(6, 2);
      expect(useEditorStore.getState().clips['clip-a'].duration).toBeCloseTo(6, 2);
      expect(useEditorStore.getState().clips['clip-c'].startOnTimeline).toBeCloseTo(11, 2);
      expect(useEditorStore.getState().clips['clip-c'].duration).toBeCloseTo(4, 2);

      // Single Undo restores all 3 clips
      act(() => {
        useEditorStore.getState().undo();
      });
      expect(useEditorStore.getState().clips['clip-b'].startOnTimeline).toBe(5);
      expect(useEditorStore.getState().clips['clip-a'].duration).toBe(5);

      // Switch to Roll mode (N) and roll the boundary between Clip A and Clip B right by +50px (+1.0s)
      act(() => {
        useEditorStore.getState().setActiveTool('roll');
      });

      const leftBody = container.querySelector('[data-clip-id="clip-a"] [role="button"]') as HTMLElement;
      expect(leftBody.className).toContain('cursor-col-resize');

      fireEvent.mouseDown(leftBody, { button: 0, clientX: 245 });
      fireEvent.mouseMove(window, { clientX: 295 });
      fireEvent.mouseUp(window, { clientX: 295 });

      expect(useEditorStore.getState().clips['clip-a'].duration).toBeCloseTo(6, 2);
      expect(useEditorStore.getState().clips['clip-b'].startOnTimeline).toBeCloseTo(6, 2);
      expect(useEditorStore.getState().clips['clip-b'].duration).toBeCloseTo(4, 2);

      act(() => {
        useEditorStore.getState().undo();
      });
      expect(useEditorStore.getState().clips['clip-a'].duration).toBe(5);
      expect(useEditorStore.getState().clips['clip-b'].startOnTimeline).toBe(5);
    });
  });

  describe('2. Background 4K Proxy Generation & Proxy Preview Playback Wiring', () => {
    it('resolveMediaPlaybackUrl selects proxyUrl only when proxyMode is active and proxyStatus is ready', () => {
      const readyAsset = {
        url: 'blob:orig-4k',
        proxyUrl: 'blob:proxy-540p',
        proxyStatus: 'ready' as const,
      };
      const idleAsset = {
        url: 'blob:orig-4k',
        proxyUrl: undefined,
        proxyStatus: 'idle' as const,
      };
      const unavailableAsset = {
        url: 'blob:orig-4k',
        proxyUrl: 'blob:stale',
        proxyStatus: 'unavailable' as const,
      };

      expect(resolveMediaPlaybackUrl(readyAsset, 'proxy')).toBe('blob:proxy-540p');
      expect(resolveMediaPlaybackUrl(readyAsset, true)).toBe('blob:proxy-540p');
      expect(resolveMediaPlaybackUrl(readyAsset, 'original')).toBe('blob:orig-4k');
      expect(resolveMediaPlaybackUrl(readyAsset, false)).toBe('blob:orig-4k');
      expect(resolveMediaPlaybackUrl(idleAsset, 'proxy')).toBe('blob:orig-4k');
      expect(resolveMediaPlaybackUrl(unavailableAsset, true)).toBe('blob:orig-4k');
      expect(resolveMediaPlaybackUrl(null, true)).toBe('');
    });

    it('PreviewPlayer swaps active video src between Original and Proxy without losing playhead position', () => {
      const v1 = makeTrack({ id: 'v1', label: 'V1' });
      const media = makeMedia({
        id: 'media-4k',
        url: 'blob:original-4k',
        proxyUrl: 'blob:proxy-540p',
        proxyStatus: 'ready',
        proxyResolution: '540p',
      });
      const clip = makeClip({
        id: 'clip-4k',
        trackId: 'v1',
        sourceFileId: 'media-4k',
        startOnTimeline: 0,
        duration: 10,
      });

      useEditorStore.setState({
        tracks: [v1],
        mediaFiles: [media],
        clips: { 'clip-4k': clip },
        playhead: 3.25,
        proxyMode: false,
      });

      const { container } = render(<PreviewPlayer />);
      const videoEl = container.querySelector('video') as HTMLVideoElement;
      expect(videoEl).toBeTruthy();
      expect(videoEl.getAttribute('src')).toBe('blob:original-4k');

      act(() => {
        useEditorStore.getState().setProxyMode(true);
      });

      expect(videoEl.getAttribute('src')).toBe('blob:proxy-540p');
      expect(useEditorStore.getState().playhead).toBe(3.25);

      act(() => {
        useEditorStore.getState().setProxyMode(false);
      });

      expect(videoEl.getAttribute('src')).toBe('blob:original-4k');
      expect(useEditorStore.getState().playhead).toBe(3.25);
    });

    it('ensureProxiesForMediaLibrary transitions idle -> generating -> unavailable or ready and deduplicates concurrent jobs', async () => {
      const media = makeMedia({ id: 'm-unavail', proxyStatus: 'idle' });
      const audio = makeMedia({ id: 'a-skip', type: 'audio', proxyStatus: undefined });
      const patches: Array<{ id: string; status?: string; url?: string; resolution?: string }> = [];

      // Non-WebCodecs browser gracefully transitions idle -> generating -> unavailable
      const unavailRes = await ensureProxiesForMediaLibrary(
        [media, audio],
        (id, patch) => {
          patches.push({
            id,
            status: patch.proxyStatus,
            url: patch.proxyUrl,
            resolution: patch.proxyResolution,
          });
        },
      );

      expect(unavailRes).toHaveLength(1);
      expect(unavailRes[0].status).toBe('unavailable');
      expect(patches.map((p) => p.status)).toEqual(['generating', 'unavailable']);

      // WebCodecs-capable browser transitions idle -> generating -> ready and deduplicates concurrent calls
      webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
        supported: true,
        videoDecode: true,
        videoEncode: true,
        audioDecode: true,
        audioEncode: true,
        recommendedEngine: 'webcodecs',
      });

      let resolveTranscode!: (val: { status: 'success'; blob: Blob; mimeType: string; sizeBytes: number }) => void;
      webcodecsMocks.transcodeWithWebCodecs.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveTranscode = resolve;
          }),
      );

      const origCreateObjectURL = URL.createObjectURL;
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:generated-540p-proxy'),
      });

      try {
        const readyMedia = makeMedia({ id: 'm-ready', proxyStatus: undefined });
        const readyPatches: Array<{ id: string; status?: string; url?: string; resolution?: string }> = [];
        const setter = (id: string, patch: { proxyStatus?: string; proxyUrl?: string; proxyResolution?: string }) => {
          readyPatches.push({ id, status: patch.proxyStatus, url: patch.proxyUrl, resolution: patch.proxyResolution });
        };

        const p1 = ensureProxiesForMediaLibrary([readyMedia], setter);
        const p2 = ensureProxiesForMediaLibrary([readyMedia], setter);

        // Deduplicated: only 1 transcode job started
        expect(webcodecsMocks.transcodeWithWebCodecs).toHaveBeenCalledTimes(1);

        resolveTranscode({
          status: 'success',
          blob: new Blob(['mp4-proxy'], { type: 'video/mp4' }),
          mimeType: 'video/mp4',
          sizeBytes: 9,
        });

        const [r1, r2] = await Promise.all([p1, p2]);
        expect(r1[0].status).toBe('ready');
        expect(r2[0].status).toBe('ready');
        expect(readyPatches.some((p) => p.status === 'generating')).toBe(true);
        expect(
          readyPatches.some(
            (p) => p.status === 'ready' && p.url === 'blob:generated-540p-proxy' && p.resolution === '540p',
          ),
        ).toBe(true);
      } finally {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          writable: true,
          value: origCreateObjectURL,
        });
      }
    });

    it('StudioWorkspace Proxy toggle automatically triggers background proxy generation for idle video assets', async () => {
      webcodecsMocks.detectWebCodecsCapabilities.mockReturnValue({
        supported: true,
        videoDecode: true,
        videoEncode: true,
        audioDecode: true,
        audioEncode: true,
        recommendedEngine: 'webcodecs',
      });
      webcodecsMocks.transcodeWithWebCodecs.mockResolvedValue({
        status: 'success',
        blob: new Blob(['proxy-mp4'], { type: 'video/mp4' }),
        mimeType: 'video/mp4',
        sizeBytes: 9,
      });

      const origCreateObjectURL = URL.createObjectURL;
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:studio-proxy-540p'),
      });

      try {
        const media = makeMedia({ id: 'studio-v1', proxyStatus: 'idle' });
        useEditorStore.setState({
          mediaFiles: [media],
          proxyMode: false,
        });

        render(<StudioWorkspace mediaBinFallback={<div>Media Bin</div>} />);
        const proxyBtn = screen.getByTestId('proxy-mode-toggle');
        expect(proxyBtn).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(proxyBtn);

        await waitFor(() => {
          const updated = useEditorStore.getState().mediaFiles.find((m) => m.id === 'studio-v1');
          expect(updated?.proxyStatus).toBe('ready');
          expect(updated?.proxyUrl).toBe('blob:studio-proxy-540p');
          expect(updated?.proxyResolution).toBe('540p');
        });
      } finally {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          writable: true,
          value: origCreateObjectURL,
        });
      }
    });
  });

  describe('3. Upgraded Standalone Tools (SdrToHdrTool & ColorMatchTool)', () => {
    it('SdrToHdrTool renders 4 curated aria-pressed presets and a Map-based role="status" live readout', () => {
      const dummyFile = new File(['sample'], 'clip.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:sample-sdr-hdr',
        name: 'clip.mp4',
        duration: 12,
        width: 1920,
        height: 1080,
        size: 1024,
      });

      const config = PRO_COLOR_CONFIGS.SdrToHdrTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetButtons = config.presets!.map((p) =>
        screen.getByRole('button', { name: p.label }),
      );
      expect(presetButtons).toHaveLength(4);

      const statusEl = screen.getByRole('status');
      expect(statusEl.textContent).toContain('SDR to HDR Look');

      fireEvent.click(screen.getByRole('button', { name: 'OLED Vivid Peak' }));
      expect(screen.getByRole('button', { name: 'OLED Vivid Peak' })).toHaveAttribute('aria-pressed', 'true');
      expect(statusEl.textContent).toContain('High-Peak OLED Pop');
      expect(statusEl.textContent).toContain('Vivid Wide Gamut');
    });

    it('ColorMatchTool renders 4 curated aria-pressed presets and a Map-based role="status" live readout', () => {
      const dummyFile = new File(['sample'], 'clip.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:sample-color-match',
        name: 'clip.mp4',
        duration: 12,
        width: 1920,
        height: 1080,
        size: 1024,
      });

      const config = PRO_COLOR_CONFIGS.ColorMatchTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetButtons = config.presets!.map((p) =>
        screen.getByRole('button', { name: p.label }),
      );
      expect(presetButtons).toHaveLength(4);

      const statusEl = screen.getByRole('status');
      expect(statusEl.textContent).toContain('Color Match');

      fireEvent.click(screen.getByRole('button', { name: 'High-Key Commercial' }));
      expect(screen.getByRole('button', { name: 'High-Key Commercial' })).toHaveAttribute('aria-pressed', 'true');
      expect(statusEl.textContent).toContain('High-Key Bright');
      expect(statusEl.textContent).toContain('Strong Match (75%)');
    });
  });
});

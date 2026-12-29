import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

const mediabunnyMocks = vi.hoisted(() => {
  const dispose = vi.fn();
  const canRead = vi.fn().mockResolvedValue(true);
  const computeDuration = vi.fn().mockResolvedValue(12.5);
  const getDurationFromMetadata = vi.fn().mockResolvedValue(12.5);
  const getPrimaryVideoTrack = vi.fn();
  const getPrimaryAudioTrack = vi.fn();
  const canvasesAtTimestamps = vi.fn();
  const conversionInit = vi.fn();
  const conversionExecute = vi.fn();
  const conversionCancel = vi.fn();

  class MockBlobSource {
    file: Blob;
    constructor(file: Blob) {
      this.file = file;
    }
  }

  class MockInput {
    options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
    canRead = canRead;
    computeDuration = computeDuration;
    getDurationFromMetadata = getDurationFromMetadata;
    getPrimaryVideoTrack = getPrimaryVideoTrack;
    getPrimaryAudioTrack = getPrimaryAudioTrack;
    dispose = dispose;
  }

  class MockCanvasSink {
    track: unknown;
    options: unknown;
    constructor(track: unknown, options?: unknown) {
      this.track = track;
      this.options = options;
    }
    canvasesAtTimestamps = canvasesAtTimestamps;
  }

  class MockBufferTarget {
    buffer: ArrayBuffer | null = new Uint8Array([1, 2, 3, 4]).buffer;
  }

  class MockMp4OutputFormat {
    options: unknown;
    constructor(options?: unknown) {
      this.options = options;
    }
  }

  class MockWebMOutputFormat {}

  class MockOutput {
    format: unknown;
    target: MockBufferTarget;
    constructor(options: { format: unknown; target: MockBufferTarget }) {
      this.format = options.format;
      this.target = options.target;
    }
  }

  return {
    dispose,
    canRead,
    computeDuration,
    getDurationFromMetadata,
    getPrimaryVideoTrack,
    getPrimaryAudioTrack,
    canvasesAtTimestamps,
    conversionInit,
    conversionExecute,
    conversionCancel,
    MockBlobSource,
    MockInput,
    MockCanvasSink,
    MockBufferTarget,
    MockMp4OutputFormat,
    MockWebMOutputFormat,
    MockOutput,
  };
});

vi.mock('mediabunny', () => ({
  ALL_FORMATS: ['mp4', 'webm'],
  BlobSource: mediabunnyMocks.MockBlobSource,
  Input: mediabunnyMocks.MockInput,
  CanvasSink: mediabunnyMocks.MockCanvasSink,
  BufferTarget: mediabunnyMocks.MockBufferTarget,
  Mp4OutputFormat: mediabunnyMocks.MockMp4OutputFormat,
  WebMOutputFormat: mediabunnyMocks.MockWebMOutputFormat,
  Output: mediabunnyMocks.MockOutput,
  Conversion: {
    init: mediabunnyMocks.conversionInit,
  },
}));

const ffmpegMocks = vi.hoisted(() => ({
  runFFmpegSession: vi.fn().mockResolvedValue({ status: 'ok' }),
  cancelActiveJob: vi.fn(),
  fetchFile: vi.fn().mockResolvedValue(new Uint8Array([0])),
  triggerDownload: vi.fn(),
  ensureCaptionFont: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/ffmpeg', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ffmpeg')>('@/lib/ffmpeg');
  return {
    ...actual,
    runFFmpegSession: ffmpegMocks.runFFmpegSession,
    cancelActiveJob: ffmpegMocks.cancelActiveJob,
    fetchFile: ffmpegMocks.fetchFile,
    triggerDownload: ffmpegMocks.triggerDownload,
    ensureCaptionFont: ffmpegMocks.ensureCaptionFont,
  };
});

import {
  detectWebCodecsCapabilities,
  extractFrameThumbnails,
  probeMediaWithMediabunny,
  transcodeWithWebCodecs,
} from '@/lib/webcodecsEngine';
import {
  STUDIO_WORKSPACE_STORAGE_KEY,
  loadStudioWorkspaceState,
} from '@/lib/studioWorkspacePresets';
import { ExportModal } from '@/components/editor/ExportModal';
import EditorLayout from '@/components/editor/EditorLayout';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';

const ROOT_DIR = path.resolve(__dirname, '../..');

function stubWebCodecsGlobals(enabled: boolean) {
  const g = globalThis as Record<string, unknown>;
  if (enabled) {
    g.VideoDecoder = function VideoDecoder() {};
    g.VideoEncoder = function VideoEncoder() {};
    g.AudioDecoder = function AudioDecoder() {};
    g.AudioEncoder = function AudioEncoder() {};
  } else {
    delete g.VideoDecoder;
    delete g.VideoEncoder;
    delete g.AudioDecoder;
    delete g.AudioEncoder;
  }
}

describe('Wave 66 — Pro-NLE WebCodecs Engine, Resizable Studio Workspace & Dependabot SHAs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubWebCodecsGlobals(false);
    localStorage.clear();
    useEditorStore.getState().resetProject();
    useCaptionsStore.setState({ segments: [] });

    mediabunnyMocks.canRead.mockResolvedValue(true);
    mediabunnyMocks.computeDuration.mockResolvedValue(12.5);
    mediabunnyMocks.getPrimaryVideoTrack.mockResolvedValue({
      getDisplayWidth: vi.fn().mockResolvedValue(1920),
      getDisplayHeight: vi.fn().mockResolvedValue(1080),
      getCodec: vi.fn().mockResolvedValue('avc'),
      computePacketStats: vi.fn().mockResolvedValue({ averagePacketRate: 29.97, packetCount: 120, averageBitrate: 5_000_000 }),
    });
    mediabunnyMocks.getPrimaryAudioTrack.mockResolvedValue({
      getCodec: vi.fn().mockResolvedValue('aac'),
    });
  });

  afterEach(() => {
    stubWebCodecsGlobals(false);
  });

  describe('1. Hardware-Accelerated WebCodecs Engine (src/lib/webcodecsEngine.ts)', () => {
    it('detectWebCodecsCapabilities reports unavailable in jsdom and webcodecs when APIs exist', () => {
      const unsupported = detectWebCodecsCapabilities();
      expect(unsupported).toEqual({
        supported: false,
        videoDecode: false,
        videoEncode: false,
        audioDecode: false,
        audioEncode: false,
        recommendedEngine: 'ffmpeg',
      });

      stubWebCodecsGlobals(true);
      const supported = detectWebCodecsCapabilities();
      expect(supported).toEqual({
        supported: true,
        videoDecode: true,
        videoEncode: true,
        audioDecode: true,
        audioEncode: true,
        recommendedEngine: 'webcodecs',
      });
    });

    it('probeMediaWithMediabunny extracts metadata and always disposes input (with null fallback on unsupported files)', async () => {
      const sampleFile = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
      const probe = await probeMediaWithMediabunny(sampleFile);

      expect(probe).toEqual({
        duration: 12.5,
        width: 1920,
        height: 1080,
        fps: 29.97,
        videoCodec: 'avc',
        audioCodec: 'aac',
        hasAudio: true,
      });
      expect(mediabunnyMocks.dispose).toHaveBeenCalledTimes(1);

      // Unsupported file -> returns null and still disposes
      mediabunnyMocks.canRead.mockResolvedValueOnce(false);
      const unsupportedProbe = await probeMediaWithMediabunny(sampleFile);
      expect(unsupportedProbe).toBeNull();
      expect(mediabunnyMocks.dispose).toHaveBeenCalledTimes(2);
    });

    it('extractFrameThumbnails extracts frame data URLs, respects AbortSignal, and disposes input', async () => {
      mediabunnyMocks.canvasesAtTimestamps.mockImplementation(async function* () {
        yield {
          timestamp: 0.5,
          duration: 0.033,
          canvas: {
            width: 320,
            height: 180,
            toDataURL: () => 'data:image/jpeg;base64,FRAME_1',
          },
        };
        yield {
          timestamp: 2.0,
          duration: 0.033,
          canvas: {
            width: 320,
            height: 180,
            toDataURL: () => 'data:image/jpeg;base64,FRAME_2',
          },
        };
      });

      const sampleFile = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
      const thumbs = await extractFrameThumbnails(sampleFile, [2.0, 0.5], {
        maxWidth: 320,
        quality: 0.8,
      });

      expect(thumbs).toHaveLength(2);
      expect(thumbs[0]).toEqual({
        timestamp: 0.5,
        dataUrl: 'data:image/jpeg;base64,FRAME_1',
        width: 320,
        height: 180,
      });
      expect(mediabunnyMocks.dispose).toHaveBeenCalledTimes(1);

      // AbortSignal cancellation
      const controller = new AbortController();
      controller.abort();
      await expect(
        extractFrameThumbnails(sampleFile, [0.5], { signal: controller.signal }),
      ).rejects.toThrow(/aborted/i);
    });

    it('transcodeWithWebCodecs returns structured fallback when unsupported, succeeds with progress when supported, and supports AbortSignal cancellation', async () => {
      const sampleFile = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });

      // 1. Unsupported browser -> structured fallback
      const fallbackResult = await transcodeWithWebCodecs({
        file: sampleFile,
        format: 'mp4',
      });
      expect(fallbackResult.status).toBe('fallback');
      if (fallbackResult.status === 'fallback') {
        expect(fallbackResult.engine).toBe('ffmpeg');
      }

      // 2. Supported browser -> hardware WebCodecs success + progress callback
      stubWebCodecsGlobals(true);
      const progressEvents: number[] = [];
      mediabunnyMocks.conversionInit.mockImplementationOnce(async () => {
        const conversionObj: {
          isValid: boolean;
          onProgress?: (p: number) => void;
          execute: () => Promise<void>;
          cancel: () => Promise<void>;
        } = {
          isValid: true,
          execute: async () => {
            conversionObj.onProgress?.(0.5);
            conversionObj.onProgress?.(0.95);
          },
          cancel: mediabunnyMocks.conversionCancel,
        };
        return conversionObj;
      });

      const okResult = await transcodeWithWebCodecs({
        file: sampleFile,
        format: 'mp4',
        width: 1280,
        height: 720,
        fps: 30,
        onProgress: (p) => progressEvents.push(p),
      });

      expect(okResult.status).toBe('success');
      if (okResult.status === 'success') {
        expect(okResult.engine).toBe('webcodecs');
        expect(okResult.mimeType).toBe('video/mp4');
        expect(okResult.blob.size).toBeGreaterThan(0);
      }
      expect(progressEvents).toEqual([0.5, 0.95, 1]);
      expect(mediabunnyMocks.dispose).toHaveBeenCalled();

      // 3. Invalid conversion -> structured fallback
      mediabunnyMocks.conversionInit.mockResolvedValueOnce({
        isValid: false,
        execute: vi.fn(),
        cancel: vi.fn(),
      });
      const invalidFallback = await transcodeWithWebCodecs({
        file: sampleFile,
        format: 'webm',
      });
      expect(invalidFallback.status).toBe('fallback');

      // 4. AbortSignal pre-aborted -> cancelled
      const controller = new AbortController();
      controller.abort();
      const cancelled = await transcodeWithWebCodecs({
        file: sampleFile,
        format: 'mp4',
        signal: controller.signal,
      });
      expect(cancelled).toEqual({ status: 'cancelled', engine: 'webcodecs' });
    });
  });

  describe('2. ExportModal Engine Selector & WebCodecs/FFmpeg.wasm Fallback', () => {
    function seedSingleVideoClip() {
      const file = new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' });
      const store = useEditorStore.getState();
      store.addMediaFile({
        id: 'media-1',
        name: 'demo.mp4',
        type: 'video',
        url: 'blob:demo',
        duration: 5,
        width: 1920,
        height: 1080,
        size: file.size,
        file,
        addedAt: Date.now(),
      });
      const videoTrack = useEditorStore.getState().tracks.find((t) => t.type === 'video');
      store.addClip({
        id: 'clip-1',
        trackId: videoTrack?.id ?? 'track-v1',
        type: 'video',
        sourceFileId: 'media-1',
        sourceFileName: 'demo.mp4',
        label: 'demo.mp4',
        startOnTimeline: 0,
        duration: 5,
        trimStart: 0,
        trimEnd: 5,
        volume: 1,
        muted: false,
        speed: 1,
        opacity: 1,
        color: '#3b82f6',
        filters: [],
      });
    }

    it('shows FFmpeg.wasm Fallback badge when WebCodecs is unavailable and WebCodecs Hardware Active when supported', () => {
      seedSingleVideoClip();

      // Unavailable in browser -> FFmpeg.wasm Fallback
      const { unmount } = render(<ExportModal onClose={vi.fn()} />);
      expect(screen.getByTestId('export-engine-select')).toBeInTheDocument();
      expect(screen.getByTestId('export-engine-badge')).toHaveTextContent(/FFmpeg\.wasm Fallback/i);
      expect(screen.getByTestId('export-engine-status')).toHaveTextContent(/falls back seamlessly to FFmpeg\.wasm/i);
      unmount();

      // Available in browser -> WebCodecs Hardware Active
      stubWebCodecsGlobals(true);
      render(<ExportModal onClose={vi.fn()} />);
      expect(screen.getByTestId('export-engine-badge')).toHaveTextContent(/WebCodecs Hardware Active/i);
      expect(screen.getByTestId('export-engine-status')).toHaveTextContent(/Hardware-accelerated WebCodecs/i);
    });

    it('executes WebCodecs fast-path when supported and seamlessly falls back to FFmpeg.wasm if WebCodecs returns fallback', async () => {
      stubWebCodecsGlobals(true);
      seedSingleVideoClip();

      // Mock URL.createObjectURL for download trigger
      const origCreateObjectURL = URL.createObjectURL;
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:webcodecs-output'),
      });

      try {
        mediabunnyMocks.conversionInit.mockResolvedValueOnce({
          isValid: false,
          execute: vi.fn(),
          cancel: vi.fn(),
        });

        render(<ExportModal onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /export mp4/i }));

        await waitFor(() => {
          expect(ffmpegMocks.runFFmpegSession).toHaveBeenCalledTimes(1);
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

  describe('3. Resizable Pro-NLE Studio Workspace Presets, Persistence & Collapse/Expand', () => {
    it('switches between Edit, Assembly, Color, and Audio presets, persists to localStorage, and collapses/expands panels', () => {
      render(
        <MemoryRouter initialEntries={['/editor']}>
          <TooltipProvider>
            <EditorLayout />
          </TooltipProvider>
        </MemoryRouter>,
      );

      const presetGroup = screen.getByRole('group', { name: /studio workspace presets/i });
      const editBtn = within(presetGroup).getByRole('button', { name: 'Edit' });
      const assemblyBtn = within(presetGroup).getByRole('button', { name: 'Assembly' });
      const colorBtn = within(presetGroup).getByRole('button', { name: 'Color' });
      const audioBtn = within(presetGroup).getByRole('button', { name: 'Audio' });

      expect(editBtn).toHaveAttribute('aria-pressed', 'true');
      expect(assemblyBtn).toHaveAttribute('aria-pressed', 'false');

      // Accessible resize handles with aria-labels
      expect(screen.getByLabelText('Resize Media Bin and Monitor')).toBeInTheDocument();
      expect(screen.getByLabelText('Resize Monitor and Inspector')).toBeInTheDocument();
      expect(screen.getByLabelText('Resize Studio Monitor and Timeline')).toBeInTheDocument();

      // Switch to Assembly -> Inspector collapsed, Media Bin visible
      fireEvent.click(assemblyBtn);
      expect(assemblyBtn).toHaveAttribute('aria-pressed', 'true');
      expect(editBtn).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('toggle-right-panel')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('toggle-left-panel')).toHaveAttribute('aria-pressed', 'true');
      expect(loadStudioWorkspaceState()).toEqual({
        presetId: 'assembly',
        leftCollapsed: false,
        rightCollapsed: true,
      });

      // Switch to Color -> Media Bin collapsed, Inspector visible
      fireEvent.click(colorBtn);
      expect(colorBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('toggle-left-panel')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('toggle-right-panel')).toHaveAttribute('aria-pressed', 'true');

      // Switch to Audio -> Both side panels expanded
      fireEvent.click(audioBtn);
      expect(audioBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('toggle-left-panel')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('toggle-right-panel')).toHaveAttribute('aria-pressed', 'true');

      // Manual collapse/expand of Media Bin
      fireEvent.click(screen.getByTestId('toggle-left-panel'));
      expect(screen.getByTestId('toggle-left-panel')).toHaveAttribute('aria-pressed', 'false');
      expect(loadStudioWorkspaceState().leftCollapsed).toBe(true);

      fireEvent.click(screen.getByTestId('toggle-left-panel'));
      expect(screen.getByTestId('toggle-left-panel')).toHaveAttribute('aria-pressed', 'true');
      expect(loadStudioWorkspaceState().leftCollapsed).toBe(false);
    });

    it('recovers safely from corrupted localStorage workspace state', () => {
      localStorage.setItem(STUDIO_WORKSPACE_STORAGE_KEY, '{corrupt-json');
      expect(loadStudioWorkspaceState()).toEqual({
        presetId: 'edit',
        leftCollapsed: false,
        rightCollapsed: false,
      });

      localStorage.setItem(
        STUDIO_WORKSPACE_STORAGE_KEY,
        JSON.stringify({ presetId: 'unknown-mode', leftCollapsed: 'nope' }),
      );
      expect(loadStudioWorkspaceState()).toEqual({
        presetId: 'edit',
        leftCollapsed: false,
        rightCollapsed: false,
      });
    });
  });

  describe('4. Dependabot #56–#59 Pinned GitHub Actions SHAs', () => {
    it('pins exact updated SHAs in .github/workflows/{ci,security,codeql}.yml', () => {
      const ciYml = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/ci.yml'), 'utf-8');
      const securityYml = fs.readFileSync(
        path.join(ROOT_DIR, '.github/workflows/security.yml'),
        'utf-8',
      );
      const codeqlYml = fs.readFileSync(
        path.join(ROOT_DIR, '.github/workflows/codeql.yml'),
        'utf-8',
      );

      const CHECKOUT_SHA = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
      const SETUP_NODE_SHA = 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0';
      const CODEQL_INIT_SHA =
        'github/codeql-action/init@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7';
      const CODEQL_ANALYZE_SHA =
        'github/codeql-action/analyze@536ab0cf61cdc964bbc218ac93b5274e7c297b2c # v4.39.7';

      expect(ciYml).toContain(CHECKOUT_SHA);
      expect(ciYml).toContain(SETUP_NODE_SHA);

      expect(securityYml).toContain(CHECKOUT_SHA);
      expect(securityYml).toContain(SETUP_NODE_SHA);

      expect(codeqlYml).toContain(CHECKOUT_SHA);
      expect(codeqlYml).toContain(CODEQL_INIT_SHA);
      expect(codeqlYml).toContain(CODEQL_ANALYZE_SHA);
    });
  });
});

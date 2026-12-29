import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPORT_PRESET_PROFILES,
  estimateExportFileSizeBytes,
  isAudioOnlyExportFormat,
  resolveExportPresetSettings,
} from '@/lib/exportPresets';
import { buildExportArgs } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ExportModal } from '@/components/editor/ExportModal';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import TrimTool from '@/pages/TrimTool';

const mockRunFFmpegCommand = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
  };
});

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'track-v1',
    sourceFileId: 'media-1',
    sourceFileName: 'demo.mp4',
    type: 'video',
    label: 'Demo Clip',
    startOnTimeline: 2,
    duration: 10,
    trimStart: 1,
    trimEnd: 11,
    opacity: 1,
    volume: 1,
    speed: 1,
    color: 'hsl(217 91% 60%)',
    filters: [],
    ...overrides,
  };
}

function makeTracks(locked = false): Track[] {
  return [
    { id: 'track-v1', type: 'video', label: 'V1', muted: false, locked, visible: true, height: 64, volume: 1 },
    { id: 'track-a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 48, volume: 1.5 },
  ];
}

describe('Wave 23 — Export Presets, Timing & Trim Precision, TrimTool & SEO', () => {
  beforeEach(() => {
    mockRunFFmpegCommand.mockClear();
    useEditorStore.getState().resetProject();
  });

  describe('1. exportPresets.ts & exportPipeline.ts (WAV + Discord 10 MB bitrate)', () => {
    it('defines all 5 export preset profiles and resolves duration-aware Discord 10 MB sizing', () => {
      const ids = EXPORT_PRESET_PROFILES.map((p) => p.id);
      expect(ids).toEqual([
        'youtube-1080p',
        'tiktok-reels-9-16',
        'discord-10mb',
        'podcast-mp3',
        'lossless-wav',
      ]);

      const yt = resolveExportPresetSettings('youtube-1080p', 60);
      expect(yt.format).toBe('mp4');
      expect(yt.resolution).toBe('1920x1080');
      expect(yt.crf).toBe(18);

      const tiktok = resolveExportPresetSettings('tiktok-reels-9-16', 30);
      expect(tiktok.format).toBe('mp4');
      expect(tiktok.resolution).toBe('1080x1920');
      expect(tiktok.framingMode).toBe('center-crop');

      const discordShort = resolveExportPresetSettings('discord-10mb', 15);
      const discordMedium = resolveExportPresetSettings('discord-10mb', 90);
      const discordLong = resolveExportPresetSettings('discord-10mb', 240);

      expect(discordShort.videoBitrateKbps).toBeGreaterThan(discordMedium.videoBitrateKbps!);
      expect(discordMedium.videoBitrateKbps).toBeGreaterThan(discordLong.videoBitrateKbps!);
      expect(discordMedium.resolution).toBe('1280x720');
      expect(discordLong.resolution).toBe('854x480');

      const estMedium = estimateExportFileSizeBytes(90, {
        format: discordMedium.format,
        resolution: discordMedium.resolution,
        fps: discordMedium.fps,
        crf: discordMedium.crf,
        videoBitrateKbps: discordMedium.videoBitrateKbps,
        audioBitrateKbps: discordMedium.audioBitrateKbps,
      });
      expect(estMedium).toBeGreaterThan(0);
      expect(estMedium).toBeLessThanOrEqual(10 * 1024 * 1024);

      expect(isAudioOnlyExportFormat('mp3')).toBe(true);
      expect(isAudioOnlyExportFormat('wav')).toBe(true);
      expect(isAudioOnlyExportFormat('mp4')).toBe(false);
    });

    it('estimates output file sizes accurately across WAV, MP3, and MP4 CRF/resolution changes', () => {
      expect(estimateExportFileSizeBytes(0, { format: 'mp4', resolution: '1920x1080', fps: 30, crf: 20 })).toBe(0);
      expect(estimateExportFileSizeBytes(-5, { format: 'wav', resolution: 'original', fps: 30, crf: 20 })).toBe(0);

      // 10s of 48 kHz 16-bit stereo PCM WAV = 1,920,044 bytes
      const wav10s = estimateExportFileSizeBytes(10, {
        format: 'wav',
        resolution: 'original',
        fps: 30,
        crf: 20,
      });
      expect(wav10s).toBe(1_920_044);

      // 60s of 192 kbps MP3 = 1,440,000 bytes
      const mp360s = estimateExportFileSizeBytes(60, {
        format: 'mp3',
        resolution: 'original',
        fps: 30,
        crf: 20,
        audioBitrateKbps: 192,
      });
      expect(mp360s).toBe(1_440_000);

      const mp4High = estimateExportFileSizeBytes(30, { format: 'mp4', resolution: '1920x1080', fps: 30, crf: 16 });
      const mp4Low = estimateExportFileSizeBytes(30, { format: 'mp4', resolution: '1920x1080', fps: 30, crf: 28 });
      const mp4720 = estimateExportFileSizeBytes(30, { format: 'mp4', resolution: '1280x720', fps: 30, crf: 20 });
      const mp41080 = estimateExportFileSizeBytes(30, { format: 'mp4', resolution: '1920x1080', fps: 30, crf: 20 });

      expect(mp4High).toBeGreaterThan(mp4Low);
      expect(mp41080).toBeGreaterThan(mp4720);
    });

    it('builds clean audio-only WAV and bitrate-targeted Discord MP4 FFmpeg args', () => {
      const clip = makeClip({ volume: 0.8, fadeIn: 0.5, trackId: 'track-a1', type: 'audio' });
      const tracks = makeTracks(false);

      const wavResult = buildExportArgs({
        clips: [clip],
        tracks,
        format: 'wav',
        quality: 'high',
        resolution: 'original',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
      });
      expect(wavResult.outputFileName).toBe('output.wav');
      expect(wavResult.args).toContain('-vn');
      expect(wavResult.args).toContain('pcm_s16le');
      expect(wavResult.args).toContain('48000');
      expect(wavResult.args).toContain('output.wav');
      // 0.8 * 1.5 track volume = 1.20
      expect(wavResult.args.join(' ')).toContain('volume=1.20');
      expect(wavResult.args.join(' ')).toContain('afade=t=in');

      const discordResult = buildExportArgs({
        clips: [makeClip()],
        tracks,
        format: 'mp4',
        quality: 'medium',
        crf: 28,
        videoBitrateKbps: 750,
        audioBitrateKbps: 96,
        fps: 30,
        resolution: '1280x720',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
      });
      expect(discordResult.outputFileName).toBe('output.mp4');
      expect(discordResult.args).toContain('-b:v');
      expect(discordResult.args).toContain('750k');
      expect(discordResult.args).toContain('-maxrate');
      expect(discordResult.args).toContain('-bufsize');
      expect(discordResult.args).toContain('-b:a');
      expect(discordResult.args).toContain('96k');
    });

    it('renders ExportModal preset chips with aria-pressed and live Estimated size updates', () => {
      useEditorStore.setState({
        tracks: makeTracks(false),
        clips: { 'clip-1': makeClip({ startOnTimeline: 0, duration: 60, trimStart: 0, trimEnd: 60 }) },
        mediaFiles: [
          {
            id: 'media-1',
            name: 'demo.mp4',
            type: 'video',
            url: 'blob:demo',
            duration: 60,
            width: 1920,
            height: 1080,
            size: 1024,
            addedAt: Date.now(),
            file: new File(['abc'], 'demo.mp4', { type: 'video/mp4' }),
          },
        ],
        inPoint: 10,
        outPoint: 20,
      });

      render(<ExportModal onClose={vi.fn()} />);

      const sizeEl = screen.getByTestId('export-estimated-size');
      expect(sizeEl.textContent).toMatch(/Estimated size:\s+~/);

      const wavBtn = screen.getByTestId('export-preset-lossless-wav');
      const mp3Btn = screen.getByTestId('export-preset-podcast-mp3');
      const discordBtn = screen.getByTestId('export-preset-discord-10mb');

      fireEvent.click(wavBtn);
      expect(wavBtn).toHaveAttribute('aria-pressed', 'true');
      expect(mp3Btn).toHaveAttribute('aria-pressed', 'false');
      // 10s (In/Out 10..20) WAV is ~1.8 MB
      expect(sizeEl.textContent).toContain('1.8 MB');

      fireEvent.click(mp3Btn);
      expect(mp3Btn).toHaveAttribute('aria-pressed', 'true');
      expect(wavBtn).toHaveAttribute('aria-pressed', 'false');
      // 10s 192k MP3 is ~234.4 KB
      expect(sizeEl.textContent).toContain('KB');

      // Toggle off Export In/Out range only -> full 60s duration -> MP3 becomes ~1.4 MB
      const rangeToggle = screen.getByRole('switch', { name: /Export In\/Out range only/i });
      fireEvent.click(rangeToggle);
      expect(sizeEl.textContent).toContain('1.4 MB');

      fireEvent.click(discordBtn);
      expect(discordBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(/auto-sized under 10 MB/i)).toBeInTheDocument();
    });
  });

  describe('2. PropertiesPanel Timing & Trim numeric/timecode controls', () => {
    it('commits human-friendly timecodes, nudges by 1 frame, clamps to media bounds, and supports undo/redo', () => {
      useEditorStore.setState({
        fps: 25,
        tracks: makeTracks(false),
        selection: ['clip-1'],
        clips: {
          'clip-1': makeClip({ startOnTimeline: 5, duration: 10, trimStart: 2, trimEnd: 12 }),
        },
        mediaFiles: [
          {
            id: 'media-1',
            name: 'demo.mp4',
            type: 'video',
            url: 'blob:demo',
            duration: 20,
            width: 1920,
            height: 1080,
            size: 1024,
            addedAt: Date.now(),
          },
        ],
      });

      render(<PropertiesPanel />);

      const startInput = screen.getByTestId('clip-start-input');
      const durationInput = screen.getByTestId('clip-duration-input');
      const trimStartInput = screen.getByTestId('clip-trim-start-input');

      // Type MM:SS.ms into Start Time and press Enter
      fireEvent.focus(startInput);
      fireEvent.change(startInput, { target: { value: '1:23.5' } });
      fireEvent.keyDown(startInput, { key: 'Enter' });
      expect(useEditorStore.getState().clips['clip-1'].startOnTimeline).toBeCloseTo(83.5, 3);

      // Undo restores startOnTimeline to 5
      act(() => {
        useEditorStore.getState().undo();
      });
      expect(useEditorStore.getState().clips['clip-1'].startOnTimeline).toBeCloseTo(5, 3);

      // Redo reapplies 83.5
      act(() => {
        useEditorStore.getState().redo();
      });
      expect(useEditorStore.getState().clips['clip-1'].startOnTimeline).toBeCloseTo(83.5, 3);

      // 1-frame nudge at 25 fps (+0.04s)
      fireEvent.click(screen.getByTestId('clip-start-inc'));
      expect(useEditorStore.getState().clips['clip-1'].startOnTimeline).toBeCloseTo(83.54, 3);

      // Duration clamped to mediaDuration - trimStart (20 - 2 = 18s)
      fireEvent.focus(durationInput);
      fireEvent.change(durationInput, { target: { value: '99' } });
      fireEvent.blur(durationInput);
      expect(useEditorStore.getState().clips['clip-1'].duration).toBeCloseTo(18, 3);
      expect(useEditorStore.getState().clips['clip-1'].trimEnd).toBeCloseTo(20, 3);

      // Set duration back to 10s, then test Trim Start clamping (max = 20 - 10 = 10s)
      fireEvent.focus(durationInput);
      fireEvent.change(durationInput, { target: { value: '10' } });
      fireEvent.blur(durationInput);
      expect(useEditorStore.getState().clips['clip-1'].duration).toBeCloseTo(10, 3);

      fireEvent.focus(trimStartInput);
      fireEvent.change(trimStartInput, { target: { value: '15' } });
      fireEvent.blur(trimStartInput);
      expect(useEditorStore.getState().clips['clip-1'].trimStart).toBeCloseTo(10, 3);
      expect(useEditorStore.getState().clips['clip-1'].trimEnd).toBeCloseTo(20, 3);
    });

    it('disables Timing & Trim inputs and nudge buttons when the clip track is locked', () => {
      useEditorStore.setState({
        fps: 30,
        tracks: makeTracks(true),
        selection: ['clip-1'],
        clips: { 'clip-1': makeClip() },
        mediaFiles: [
          {
            id: 'media-1',
            name: 'demo.mp4',
            type: 'video',
            url: 'blob:demo',
            duration: 20,
            width: 1920,
            height: 1080,
            size: 1024,
            addedAt: Date.now(),
          },
        ],
      });

      render(<PropertiesPanel />);

      expect(screen.getByTestId('clip-start-input')).toBeDisabled();
      expect(screen.getByTestId('clip-start-inc')).toBeDisabled();
      expect(screen.getByTestId('clip-duration-input')).toBeDisabled();
      expect(screen.getByTestId('clip-trim-start-input')).toBeDisabled();
    });
  });

  describe('3. TrimTool flexible timecode input & quick-nudge controls', () => {
    it('parses MM:SS and HH:MM:SS timecodes, clamps on blur, and nudges by ±0.5s', () => {
      useVideoStore.setState({
        file: new File(['video'], 'sample.mp4', { type: 'video/mp4' }),
        fileUrl: 'blob:sample',
        fileDuration: 120,
        isProcessing: false,
      });

      render(
        <MemoryRouter>
          <TrimTool />
        </MemoryRouter>,
      );

      const startInput = screen.getByLabelText(/Start Time \(s\)/i) as HTMLInputElement;
      const endInput = screen.getByLabelText(/End Time \(s\)/i) as HTMLInputElement;

      // Type MM:SS into Start Time
      fireEvent.focus(startInput);
      fireEvent.change(startInput, { target: { value: '0:15.5' } });
      fireEvent.blur(startInput);
      expect(startInput.value).toBe('15.50');

      // Type HH:MM:SS into End Time
      fireEvent.focus(endInput);
      fireEvent.change(endInput, { target: { value: '00:01:05' } });
      fireEvent.blur(endInput);
      expect(endInput.value).toBe('1:05.00');

      // Selected duration summary reflects 65 - 15.5 = 49.5s
      expect(screen.getByText(/Selected Duration: 0:49 \(49\.5s\)/i)).toBeInTheDocument();

      // Quick nudge Start +0.5s -> 16.00, End -0.5s -> 1:04.50 (48.5s)
      fireEvent.click(screen.getByTestId('trim-start-nudge-forward'));
      fireEvent.click(screen.getByTestId('trim-end-nudge-back'));
      expect(startInput.value).toBe('16.00');
      expect(endInput.value).toBe('1:04.50');
      expect(screen.getByText(/Selected Duration: 0:48 \(48\.5s\)/i)).toBeInTheDocument();

      // Invalid text reverts cleanly on blur
      fireEvent.focus(startInput);
      fireEvent.change(startInput, { target: { value: 'not-a-time' } });
      fireEvent.blur(startInput);
      expect(startInput.value).toBe('16.00');
    });
  });

  describe('4. Wave 23 SEO guides registration & zero slug duplication', () => {
    it('registers all 4 new Wave 23 guides with unique slugs and valid JSON files', () => {
      const repoRoot = process.cwd();
      const indexPath = path.join(repoRoot, 'src/lib/seo/data/programmaticIndex.json');
      const entries = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Array<{
        path: string;
        slug: string;
      }>;

      const slugs = entries.map((e) => e.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave23Slugs = [
        'export-video-for-youtube-tiktok-discord-presets',
        'extract-lossless-wav-audio-from-video-free',
        'trim-video-frame-by-frame-in-browser',
        'convert-3gp-or-wmv-to-mp4-privately-offline',
      ];

      for (const slug of wave23Slugs) {
        expect(entries.some((e) => e.path === `/guides/${slug}`)).toBe(true);
        const guidePath = path.join(repoRoot, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guidePath)).toBe(true);
        const guide = JSON.parse(fs.readFileSync(guidePath, 'utf8')) as {
          path: string;
          faqs: unknown[];
          howTo: unknown[];
        };
        expect(guide.path).toBe(`/guides/${slug}`);
        expect(guide.faqs.length).toBeGreaterThanOrEqual(3);
        expect(guide.howTo.length).toBeGreaterThanOrEqual(3);
      }
    });
  });
});

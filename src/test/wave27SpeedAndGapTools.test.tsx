import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  SPEED_PRESETS,
  buildAtempoFilterChain,
  calculateRescaledClipDuration,
  clampSpeed,
  formatCompactDuration,
} from '@/lib/speedUtils';
import { buildExportArgs } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import SpeedChangeTool from '@/components/tools/configs/SpeedChangeTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'V1',
    muted: false,
    solo: false,
    locked: false,
    visible: true,
    height: 60,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    filters: [],
    color: 'hsl(210 100% 56%)',
    label: 'Clip 1',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 27 — Speed Presets, Chained atempo, Gap Cleanup & SEO', () => {
  describe('1. Pure speedUtils (presets, duration rescaling, chained atempo)', () => {
    it('exports standard presets [0.25..4] and clamps invalid/out-of-range values safely', () => {
      expect([...SPEED_PRESETS]).toEqual([0.25, 0.5, 1, 1.5, 2, 4]);
      expect(clampSpeed(0)).toBe(1);
      expect(clampSpeed(-2)).toBe(1);
      expect(clampSpeed(NaN)).toBe(1);
      expect(clampSpeed(0.1)).toBe(0.25);
      expect(clampSpeed(8)).toBe(4);
      expect(clampSpeed(1.5)).toBe(1.5);
    });

    it('recalculates clip duration proportionally and clamps to >= 0.1s', () => {
      expect(calculateRescaledClipDuration(10, 1, 2)).toBe(5);
      expect(calculateRescaledClipDuration(5, 2, 0.5)).toBe(20);
      expect(calculateRescaledClipDuration(10, 1, 0.25)).toBe(40);
      expect(calculateRescaledClipDuration(0.2, 1, 4)).toBe(0.1);
      expect(calculateRescaledClipDuration(0, 1, 2)).toBe(0.1);
    });

    it('builds valid chained FFmpeg atempo filters for all speeds in [0.25, 4]', () => {
      expect(buildAtempoFilterChain(1)).toBe('');
      expect(buildAtempoFilterChain(0.5)).toBe('atempo=0.5000');
      expect(buildAtempoFilterChain(2)).toBe('atempo=2.0000');
      expect(buildAtempoFilterChain(0.25)).toBe('atempo=0.5,atempo=0.5000');
      expect(buildAtempoFilterChain(4)).toBe('atempo=2.0,atempo=2.0000');

      for (const speed of [0.25, 0.35, 0.5, 0.75, 1.25, 1.5, 2, 3, 4]) {
        const chain = buildAtempoFilterChain(speed);
        const stages = [...chain.matchAll(/atempo=([\d.]+)/g)].map((m) => Number(m[1]));
        expect(stages.length).toBeGreaterThanOrEqual(1);
        for (const stage of stages) {
          expect(stage).toBeGreaterThanOrEqual(0.5);
          expect(stage).toBeLessThanOrEqual(2.0);
        }
        const product = stages.reduce((acc, n) => acc * n, 1);
        expect(product).toBeCloseTo(speed, 2);
      }
    });

    it('wires chained atempo into exportPipeline for both MP4 and audio-only MP3 exports', () => {
      for (const format of ['mp4', 'mp3'] as const) {
        const slow = buildExportArgs({
          clips: [makeClip({ speed: 0.25 })],
          tracks: [makeTrack()],
          format,
          quality: 'medium',
          resolution: 'original',
          burnCaptions: false,
          captions: [],
          captionStyle: DEFAULT_CAPTION_STYLE,
          mediaDuration: 10,
        });
        expect(slow.args[slow.args.indexOf('-af') + 1]).toBe('atempo=0.5,atempo=0.5000');

        const fast = buildExportArgs({
          clips: [makeClip({ speed: 4 })],
          tracks: [makeTrack()],
          format,
          quality: 'medium',
          resolution: 'original',
          burnCaptions: false,
          captions: [],
          captionStyle: DEFAULT_CAPTION_STYLE,
          mediaDuration: 10,
        });
        expect(fast.args[fast.args.indexOf('-af') + 1]).toBe('atempo=2.0,atempo=2.0000');
      }
    });

    it('formats compact durations for live readouts', () => {
      expect(formatCompactDuration(15)).toBe('0:15');
      expect(formatCompactDuration(30)).toBe('0:30');
      expect(formatCompactDuration(90)).toBe('1:30');
      expect(formatCompactDuration(3661)).toBe('1:01:01');
    });
  });

  describe('2. editorStore setClipSpeed, closeGapBeforeClip & closeAllGapsOnTrack', () => {
    beforeEach(() => {
      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', label: 'V1', locked: false })],
        clips: {
          c1: makeClip({ id: 'c1', startOnTimeline: 2, duration: 10, speed: 1 }),
          c2: makeClip({ id: 'c2', startOnTimeline: 16, duration: 6, speed: 1 }),
          c3: makeClip({ id: 'c3', startOnTimeline: 25, duration: 5, speed: 1 }),
        },
        selection: ['c2'],
        duration: 30,
        history: [],
        past: [],
        future: [],
        historyIndex: -1,
      });
    });

    it('rescales clip & timeline duration in setClipSpeed with single undo/redo snapshot and respects locked tracks', () => {
      const store = useEditorStore.getState();
      store.setClipSpeed('c1', 2);
      expect(useEditorStore.getState().clips.c1.speed).toBe(2);
      expect(useEditorStore.getState().clips.c1.duration).toBe(5);
      expect(useEditorStore.getState().history).toHaveLength(1);

      // Same speed is a clean no-op
      useEditorStore.getState().setClipSpeed('c1', 2);
      expect(useEditorStore.getState().history).toHaveLength(1);

      // Slow down to 0.25x expands clip to 40s and timeline duration to 42s
      useEditorStore.getState().setClipSpeed('c1', 0.25);
      expect(useEditorStore.getState().clips.c1.duration).toBe(40);
      expect(useEditorStore.getState().duration).toBe(42);

      // Undo restores previous speed and duration
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c1.speed).toBe(2);
      expect(useEditorStore.getState().clips.c1.duration).toBe(5);

      // Locked track blocks setClipSpeed
      useEditorStore.getState().toggleTrackLock('v1');
      useEditorStore.getState().setClipSpeed('c1', 4);
      expect(useEditorStore.getState().clips.c1.speed).toBe(2);
    });

    it('closes gap before selected clip and shifts downstream clips left in a single undoable step', () => {
      // c1: 2..12, c2: 16..22 (gap = 4s), c3: 25..30
      expect(useEditorStore.getState().closeGapBeforeClip('c2')).toBe(true);
      const after = useEditorStore.getState();
      expect(after.clips.c1.startOnTimeline).toBe(2);
      expect(after.clips.c2.startOnTimeline).toBe(12);
      expect(after.clips.c3.startOnTimeline).toBe(21);
      expect(after.duration).toBe(26);
      expect(after.history).toHaveLength(1);

      // Calling again when already flush is a clean no-op
      expect(useEditorStore.getState().closeGapBeforeClip('c2')).toBe(false);
      expect(useEditorStore.getState().history).toHaveLength(1);

      // Undo restores original positions
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(16);
      expect(useEditorStore.getState().clips.c3.startOnTimeline).toBe(25);
    });

    it('packs all clips on an unlocked track from 0 in closeAllGapsOnTrack and respects track lock', () => {
      // Locked track no-op
      useEditorStore.getState().toggleTrackLock('v1');
      expect(useEditorStore.getState().closeAllGapsOnTrack('v1')).toBe(false);
      useEditorStore.getState().toggleTrackLock('v1');

      expect(useEditorStore.getState().closeAllGapsOnTrack('v1')).toBe(true);
      const after = useEditorStore.getState();
      expect(after.clips.c1.startOnTimeline).toBe(0);
      expect(after.clips.c2.startOnTimeline).toBe(10);
      expect(after.clips.c3.startOnTimeline).toBe(16);
      expect(after.duration).toBe(21);
      expect(after.history).toHaveLength(1);

      // Second call is a clean no-op
      expect(useEditorStore.getState().closeAllGapsOnTrack('v1')).toBe(false);

      // Undo restores all gaps
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(16);
      expect(useEditorStore.getState().clips.c3.startOnTimeline).toBe(25);
    });
  });

  describe('3. PropertiesPanel Speed Presets & Gap Cleanup UI', () => {
    beforeEach(() => {
      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', label: 'V1', locked: false })],
        clips: {
          c1: makeClip({ id: 'c1', startOnTimeline: 0, duration: 10, speed: 1 }),
          c2: makeClip({ id: 'c2', startOnTimeline: 15, duration: 8, speed: 1 }),
        },
        selection: ['c2'],
        duration: 23,
        history: [],
        past: [],
        future: [],
        historyIndex: -1,
      });
    });

    it('renders accessible speed presets and gap cleanup buttons and applies them on click', () => {
      render(<PropertiesPanel />);

      const preset1x = screen.getByTestId('speed-preset-1');
      const preset2x = screen.getByTestId('speed-preset-2');
      expect(preset1x).toHaveAttribute('aria-pressed', 'true');
      expect(preset2x).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(preset2x);
      expect(useEditorStore.getState().clips.c2.speed).toBe(2);
      expect(useEditorStore.getState().clips.c2.duration).toBe(4);
      expect(screen.getByTestId('speed-preset-2')).toHaveAttribute('aria-pressed', 'true');

      const closeGapBtn = screen.getByTestId('close-gap-btn');
      const closeTrackGapsBtn = screen.getByTestId('close-track-gaps-btn');
      expect(closeGapBtn).not.toBeDisabled();
      expect(closeTrackGapsBtn).not.toBeDisabled();

      fireEvent.click(closeGapBtn);
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(10);
      expect(screen.getByTestId('close-gap-btn')).toBeDisabled();
      expect(screen.getByTestId('close-track-gaps-btn')).toBeDisabled();
    });

    it('disables speed presets and gap buttons when track is locked', () => {
      useEditorStore.getState().toggleTrackLock('v1');
      render(<PropertiesPanel />);

      expect(screen.getByTestId('speed-preset-2')).toBeDisabled();
      expect(screen.getByTestId('close-gap-btn')).toBeDisabled();
      expect(screen.getByTestId('close-track-gaps-btn')).toBeDisabled();
    });
  });

  describe('4. Standalone SpeedChangeTool Presets & Live Output Duration Readout', () => {
    beforeEach(() => {
      localStorage.clear();
      const mockFile = new File([new Uint8Array([0, 1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
      useVideoStore.setState({
        file: mockFile,
        fileUrl: 'blob:mock-speed-clip',
        fileName: 'clip.mp4',
        fileSize: 4,
        fileDuration: 30,
        fileWidth: 1280,
        fileHeight: 720,
        isProcessing: false,
      });
    });

    it('renders one-click aria-pressed speed preset chips and live projected output duration readout', () => {
      render(
        <MemoryRouter initialEntries={['/app/speed-change']}>
          <SpeedChangeTool />
        </MemoryRouter>,
      );

      for (const label of ['0.5x Slow-Mo', '1.25x Crisp', '1.5x Fast', '2x Timelapse', '4x Hyperlapse']) {
        expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
      }

      const timelapseBtn = screen.getByRole('button', { name: '2x Timelapse' });
      fireEvent.click(timelapseBtn);
      expect(timelapseBtn).toHaveAttribute('aria-pressed', 'true');

      const status = screen.getByTestId('tool-live-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveTextContent('Output duration: 0:15 (from 0:30 at 2x)');

      const slowMoBtn = screen.getByRole('button', { name: '0.5x Slow-Mo' });
      fireEvent.click(slowMoBtn);
      expect(slowMoBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('tool-live-status')).toHaveTextContent(
        'Output duration: 1:00 (from 0:30 at 0.5x)',
      );
    });

    it('uses buildAtempoFilterChain in SpeedChangeTool.buildArgs for 0.25x and 4x', () => {
      const slow = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SpeedChangeTool.buildArgs(
        { speed: 0.25, keepAudio: true, crf: 22, format: 'mp4' },
        'mp4',
      );
      expect(slow.args[slow.args.indexOf('-af') + 1]).toBe('atempo=0.5,atempo=0.5000');

      const fast = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SpeedChangeTool.buildArgs(
        { speed: 4, keepAudio: true, crf: 22, format: 'mp4' },
        'mp4',
      );
      expect(fast.args[fast.args.indexOf('-af') + 1]).toBe('atempo=2.0,atempo=2.0000');
    });
  });

  describe('5. Wave 27 SEO Guide Registration (288 Routes)', () => {
    it('registers all 4 new non-duplicate /guides/* routes and includes them in public/sitemap.xml', () => {
      const expectedPaths = [
        '/guides/make-slow-motion-video-in-browser-free',
        '/guides/create-timelapse-or-hyperlapse-video-offline',
        '/guides/remove-gaps-between-video-clips-on-timeline',
        '/guides/convert-mts-or-m2ts-to-mp4-privately-offline',
      ];
      const registered = new Set(programmaticIndex.map((p) => p.path));
      for (const p of expectedPaths) {
        expect(registered.has(p)).toBe(true);
      }

      const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
      const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
      for (const p of expectedPaths) {
        expect(sitemapXml).toContain(p);
      }
      const locCount = (sitemapXml.match(/<loc>/g) || []).length;
      expect(locCount).toBeGreaterThanOrEqual(288);
    });
  });
});

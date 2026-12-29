import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  TRANSITION_DURATION_PRESETS,
  computeTrackTransitionUpdates,
} from '@/lib/transitions';
import { searchTimelineItems } from '@/lib/timelineSearch';
import {
  CROP_ASPECT_PRESETS,
  computeCenteredAspectCrop,
  formatCropLiveStatus,
} from '@/lib/cropPresets';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { TimelineSearchModal } from '@/components/editor/TimelineSearchModal';
import CropTool from '@/components/tools/configs/CropTool';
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

describe('Wave 28 — Transition Track Presets, Timeline Search Modal, Crop Presets & SEO', () => {
  describe('1. Transition Duration Presets & applyTransitionToTrack', () => {
    beforeEach(() => {
      useEditorStore.getState().resetProject();
    });

    it('exports standard quick duration presets and computes clamped track transition updates', () => {
      expect([...TRANSITION_DURATION_PRESETS]).toEqual([0.3, 0.5, 1.0, 1.5]);

      const clips = [
        makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 6 }),
        makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 6, duration: 1.0 }),
        makeClip({ id: 'a1', trackId: 'v1', type: 'audio', startOnTimeline: 0, duration: 6 }),
        makeClip({ id: 'other', trackId: 'v2', startOnTimeline: 0, duration: 8 }),
      ];

      const updates = computeTrackTransitionUpdates(clips, 'v1', 'dissolve', 1.5);
      // Skips audio clip and clip on v2
      expect(updates.map((u) => u.clipId)).toEqual(['c1', 'c2']);
      // Both c1 and c2 are adjacent to 1.0s clip -> clamped to 0.5s
      expect(updates[0]).toMatchObject({
        clipId: 'c1',
        transitionIn: 'dissolve',
        transitionOut: 'dissolve',
        transitionDuration: 0.5,
      });
      expect(updates[1]).toMatchObject({
        clipId: 'c2',
        transitionIn: 'dissolve',
        transitionOut: 'dissolve',
        transitionDuration: 0.5,
      });
    });

    it('applyTransitionToTrack respects locked tracks, clamps durations, and undoes in one step', () => {
      const c1 = makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 8 });
      const c2 = makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 8, duration: 1.2 });
      const c3 = makeClip({ id: 'c3', trackId: 'v1', startOnTimeline: 9.2, duration: 6 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: true })],
        clips: { c1, c2, c3 },
        past: [],
        future: [],
      });

      // Locked track guard: no-op
      const lockedCount = useEditorStore.getState().applyTransitionToTrack('v1', 'fade-black', 1.0);
      expect(lockedCount).toBe(0);
      expect(useEditorStore.getState().clips.c1.transitionIn).toBeUndefined();
      expect(useEditorStore.getState().past).toHaveLength(0);

      // Unlock and apply
      useEditorStore.setState({ tracks: [makeTrack({ id: 'v1', locked: false })] });
      const applied = useEditorStore.getState().applyTransitionToTrack('v1', 'fade-black', 1.0);
      expect(applied).toBe(3);
      expect(useEditorStore.getState().past).toHaveLength(1);
      expect(useEditorStore.getState().clips.c1.transitionIn).toBe('fade-black');
      expect(useEditorStore.getState().clips.c2.transitionDuration).toBe(0.6); // clamped to 1.2 / 2
      expect(useEditorStore.getState().clips.c3.transitionDuration).toBe(0.6); // adjacent to c2 (1.2s)

      // Single undo step reverts all 3 clips
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c1.transitionIn).toBeUndefined();
      expect(useEditorStore.getState().clips.c2.transitionIn).toBeUndefined();
      expect(useEditorStore.getState().clips.c3.transitionIn).toBeUndefined();

      // Redo restores, then clearing with 'none' clears all in a single step
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().clips.c2.transitionIn).toBe('fade-black');
      const cleared = useEditorStore.getState().applyTransitionToTrack('v1', 'none');
      expect(cleared).toBe(3);
      expect(useEditorStore.getState().clips.c1.transitionIn).toBeUndefined();
      expect(useEditorStore.getState().clips.c2.transitionDuration).toBeUndefined();
    });

    it('renders quick duration preset chips and Apply to Track button in PropertiesPanel', () => {
      const c1 = makeClip({
        id: 'c1',
        trackId: 'v1',
        startOnTimeline: 0,
        duration: 6,
        transitionIn: 'dissolve',
        transitionDuration: 0.5,
      });
      const c2 = makeClip({
        id: 'c2',
        trackId: 'v1',
        startOnTimeline: 6,
        duration: 6,
      });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: false })],
        clips: { c1, c2 },
        selection: ['c1'],
        past: [],
        future: [],
      });

      render(
        <MemoryRouter>
          <PropertiesPanel />
        </MemoryRouter>,
      );

      const chip05 = screen.getByRole('button', { name: '0.5s' });
      const chip10 = screen.getByRole('button', { name: '1.0s' });
      expect(chip05).toHaveAttribute('aria-pressed', 'true');
      expect(chip10).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(chip10);
      expect(useEditorStore.getState().clips.c1.transitionDuration).toBe(1.0);

      const applyBtn = screen.getByRole('button', { name: 'Apply to Track' });
      expect(applyBtn).not.toBeDisabled();
      fireEvent.click(applyBtn);

      expect(useEditorStore.getState().clips.c2.transitionIn).toBe('dissolve');
      expect(useEditorStore.getState().clips.c2.transitionDuration).toBe(1.0);
    });
  });

  describe('2. Timeline Search Helper & Lazy TimelineSearchModal', () => {
    const tracks = [
      makeTrack({ id: 'v1', label: 'Main Video', type: 'video' }),
      makeTrack({ id: 'a1', label: 'Voiceover', type: 'audio' }),
    ];
    const clips = [
      makeClip({
        id: 'c1',
        trackId: 'v1',
        label: 'Opening Drone Shot',
        sourceFileName: 'drone_4k.mp4',
        type: 'video',
        colorLabel: 'emerald',
        startOnTimeline: 0,
      }),
      makeClip({
        id: 'c2',
        trackId: 'a1',
        label: 'Podcast Intro',
        sourceFileName: 'intro_mic.wav',
        type: 'audio',
        colorLabel: 'rose',
        startOnTimeline: 12,
      }),
    ];
    const chapters = [
      { id: 'ch1', time: 5, label: 'Hook & Overview', color: '#f59e0b' },
      { id: 'ch2', time: 65, label: 'Deep Dive Demo', color: '#0ea5e9' },
    ];

    it('filters clips by name, filename, track, type, colorLabel, and chapters case-insensitively without regex injection', () => {
      // Empty query returns all sorted chronologically
      const all = searchTimelineItems(clips, tracks, chapters, '', 'all');
      expect(all.map((r) => `${r.kind}:${r.id}`)).toEqual([
        'clip:c1',
        'chapter:ch1',
        'clip:c2',
        'chapter:ch2',
      ]);
      expect(all[3].formattedTime).toBe('1:05');

      // Case-insensitive match by color label
      const emerald = searchTimelineItems(clips, tracks, chapters, 'EMERALD', 'clips');
      expect(emerald.map((r) => r.id)).toEqual(['c1']);

      // Match by clip type
      const audioOnly = searchTimelineItems(clips, tracks, chapters, 'audio', 'all');
      expect(audioOnly.map((r) => r.id)).toEqual(['c2']);

      // Match by chapter title
      const ch = searchTimelineItems(clips, tracks, chapters, 'deep dive', 'chapters');
      expect(ch.map((r) => r.id)).toEqual(['ch2']);

      // Regex special characters do not throw
      expect(() => searchTimelineItems(clips, tracks, chapters, '([.*+?^${}|\\])', 'all')).not.toThrow();
      expect(searchTimelineItems(clips, tracks, chapters, '([.*+?^${}|\\])', 'all')).toEqual([]);
    });

    it('renders TimelineSearchModal, filters by pills, and jumps playhead/selection on Enter or click', () => {
      useEditorStore.getState().resetProject();
      useEditorStore.setState({
        tracks,
        clips: { c1: clips[0], c2: clips[1] },
        chapters,
        selection: [],
        playhead: 0,
      });

      const onOpenChange = vi.fn();
      render(<TimelineSearchModal open={true} onOpenChange={onOpenChange} />);

      const input = screen.getByLabelText('Search timeline clips and chapters');
      const chaptersPill = screen.getByRole('button', { name: 'Chapters' });
      fireEvent.click(chaptersPill);
      expect(chaptersPill).toHaveAttribute('aria-pressed', 'true');

      // Press ArrowDown then Enter to jump to second chapter (65s)
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(useEditorStore.getState().playhead).toBe(65);
      expect(onOpenChange).toHaveBeenCalledWith(false);

      // Click a clip result to select it and seek playhead
      onOpenChange.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Clips' }));
      fireEvent.change(input, { target: { value: 'Podcast' } });
      fireEvent.click(screen.getByRole('option', { name: /Podcast Intro/i }));

      expect(useEditorStore.getState().selection).toEqual(['c2']);
      expect(useEditorStore.getState().playhead).toBe(12);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('3. Standalone CropTool Dynamic Aspect Presets & Live Status Readout', () => {
    it('computes centered even-pixel crop regions for 16:9, 9:16, 1:1, 4:5, and 4:3', () => {
      expect(CROP_ASPECT_PRESETS).toHaveLength(5);

      // 1920x1080 source
      expect(computeCenteredAspectCrop(1920, 1080, 16, 9)).toEqual({
        w: 1920,
        h: 1080,
        x: 0,
        y: 0,
        center: true,
      });
      const verticalFrom1080p = computeCenteredAspectCrop(1920, 1080, 9, 16);
      expect(verticalFrom1080p.w % 2).toBe(0);
      expect(verticalFrom1080p.h).toBe(1080);
      expect(verticalFrom1080p.w).toBe(606);

      const square = computeCenteredAspectCrop(1920, 1080, 1, 1);
      expect(square).toEqual({ w: 1080, h: 1080, x: 420, y: 0, center: true });

      const portrait = computeCenteredAspectCrop(1920, 1080, 4, 5);
      expect(portrait).toEqual({ w: 864, h: 1080, x: 528, y: 0, center: true });

      const classic = computeCenteredAspectCrop(1920, 1080, 4, 3);
      expect(classic).toEqual({ w: 1440, h: 1080, x: 240, y: 0, center: true });

      // Live status readout formatting
      expect(formatCropLiveStatus(1080, 1920, 1080, 1920)).toBe('Output: 1080×1920 (9:16)');
      expect(formatCropLiveStatus(1080, 1080, 1920, 1080)).toBe('Output: 1080×1080 (1:1)');
      expect(formatCropLiveStatus(864, 1080, 1920, 1080)).toBe('Output: 864×1080 (4:5)');
    });

    it('renders 5 accessible presets and updates role="status" live resolution readout in CropTool', () => {
      const dummyFile = new File(['video'], 'demo.mp4', { type: 'video/mp4' });
      useVideoStore.setState({
        file: dummyFile,
        fileUrl: 'blob:demo',
        fileDuration: 15,
        fileWidth: 1920,
        fileHeight: 1080,
      });

      render(
        <MemoryRouter>
          <CropTool />
        </MemoryRouter>,
      );

      const squareBtn = screen.getByRole('button', { name: '1:1 Square' });
      const portraitBtn = screen.getByRole('button', { name: '4:5 Portrait' });
      expect(squareBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(squareBtn);
      expect(squareBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('tool-live-status')).toHaveTextContent('Output: 1080×1080 (1:1)');

      fireEvent.click(portraitBtn);
      expect(portraitBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('tool-live-status')).toHaveTextContent('Output: 864×1080 (4:5)');
    });
  });

  describe('4. Wave 28 SEO Guides Registration', () => {
    const wave28Slugs = [
      'add-smooth-transitions-between-video-clips-online',
      'crop-video-without-losing-quality-in-browser',
      'extract-high-quality-audio-from-mp4-offline',
      'edit-4k-video-privately-in-browser-without-uploading',
    ];

    it('registers all 4 non-duplicate /guides/* pages in programmaticIndex.json with matching JSON files', () => {
      const indexSlugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(indexSlugs).size).toBe(indexSlugs.length);

      for (const slug of wave28Slugs) {
        expect(indexSlugs).toContain(slug);
        const filePath = path.resolve(
          process.cwd(),
          'src/lib/seo/data/programmatic',
          `${slug}.json`,
        );
        expect(fs.existsSync(filePath)).toBe(true);
      }
    });
  });
});

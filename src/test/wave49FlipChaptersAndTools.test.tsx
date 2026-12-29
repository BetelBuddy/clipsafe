import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipFlip,
  useEditorStore,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    type: 'video',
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
    transform: { ...DEFAULT_CLIP_TRANSFORM },
    ...overrides,
  };
}

describe('Wave 49: selectFlippedClips, resetAllClipFlips, conditional Clear All Chapters, NightVision/FreezeFrame Presets & 376 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hasModifiedClipFlip & selectFlippedClips select unlocked flipped clips chronologically, skip locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateFlipV: makeClip({
        id: 'lateFlipV',
        trackId: 'v1',
        startOnTimeline: 18,
        transform: { ...DEFAULT_CLIP_TRANSFORM, flipV: true },
      }),
      tieV2Both: makeClip({
        id: 'tieV2Both',
        trackId: 'v2',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: true, flipV: true },
      }),
      tieV1FlipH: makeClip({
        id: 'tieV1FlipH',
        trackId: 'v1',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: true },
      }),
      normalClip: makeClip({
        id: 'normalClip',
        trackId: 'v1',
        startOnTimeline: 0,
        transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: false, flipV: false },
      }),
      lockedFlipped: makeClip({
        id: 'lockedFlipped',
        trackId: 'v3',
        startOnTimeline: 1,
        transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: true },
      }),
    };

    expect(hasModifiedClipFlip(clips.lateFlipV)).toBe(true);
    expect(hasModifiedClipFlip(clips.tieV1FlipH)).toBe(true);
    expect(hasModifiedClipFlip(clips.tieV2Both)).toBe(true);
    expect(hasModifiedClipFlip(clips.normalClip)).toBe(false);
    expect(hasModifiedClipFlip({ ...clips.normalClip, transform: undefined })).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['normalClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectFlippedClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1FlipH', 'tieV2Both', 'lateFlipV']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 flipped clips');

    // No-op when only unflipped or locked clips remain
    useEditorStore.setState({
      clips: {
        normalClip: makeClip({ id: 'normalClip', trackId: 'v1', startOnTimeline: 0 }),
        lockedFlipped: makeClip({
          id: 'lockedFlipped',
          trackId: 'v3',
          startOnTimeline: 1,
          transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: true },
        }),
      },
      selection: ['normalClip'],
    });
    expect(useEditorStore.getState().selectFlippedClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['normalClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No flipped clips on unlocked tracks');
  });

  it('resetAllClipFlips restores flipH and flipV to false on unlocked clips in a single undo snapshot, preserves x/y/scale/rotation/opacity, skips locked tracks, and no-ops when empty', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      flippedA: makeClip({
        id: 'flippedA',
        trackId: 'v1',
        opacity: 0.72,
        transform: { x: 48, y: -32, scale: 1.25, rotation: 22, flipH: true, flipV: false },
      }),
      flippedB: makeClip({
        id: 'flippedB',
        trackId: 'v1',
        startOnTimeline: 10,
        opacity: 0.85,
        transform: { x: -16, y: 64, scale: 0.6, rotation: -90, flipH: true, flipV: true },
      }),
      normalC: makeClip({
        id: 'normalC',
        trackId: 'v1',
        startOnTimeline: 20,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.1 },
      }),
      lockedD: makeClip({
        id: 'lockedD',
        trackId: 'v2',
        opacity: 0.65,
        transform: { x: -120, y: 80, scale: 1.4, rotation: 30, flipH: true, flipV: true },
      }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipFlips();
    expect(resetCount).toBe(2);

    const after = useEditorStore.getState();
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toBe('Reset flip on 2 clips');

    // flipH/flipV restored to false while x, y, scale, rotation, and opacity preserved
    expect(after.clips.flippedA.transform).toEqual({
      x: 48,
      y: -32,
      scale: 1.25,
      rotation: 22,
      flipH: false,
      flipV: false,
    });
    expect(after.clips.flippedA.opacity).toBe(0.72);
    expect(after.clips.flippedB.transform).toEqual({
      x: -16,
      y: 64,
      scale: 0.6,
      rotation: -90,
      flipH: false,
      flipV: false,
    });
    expect(after.clips.flippedB.opacity).toBe(0.85);

    // Locked track untouched
    expect(after.clips.lockedD.transform?.flipH).toBe(true);
    expect(after.clips.lockedD.transform?.flipV).toBe(true);

    // Second call no-ops without pushing another undo snapshot
    expect(useEditorStore.getState().resetAllClipFlips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo & redo restore exact flip flags in one step
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.flippedA.transform?.flipH).toBe(true);
    expect(useEditorStore.getState().clips.flippedA.transform?.flipV).toBe(false);
    expect(useEditorStore.getState().clips.flippedB.transform?.flipH).toBe(true);
    expect(useEditorStore.getState().clips.flippedB.transform?.flipV).toBe(true);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.flippedA.transform?.flipH).toBe(false);
    expect(useEditorStore.getState().clips.flippedA.transform?.flipV).toBe(false);
    expect(useEditorStore.getState().clips.flippedB.transform?.flipH).toBe(false);
    expect(useEditorStore.getState().clips.flippedB.transform?.flipV).toBe(false);
  });

  it('ToolBarOverflowMenu conditionally renders Select Flipped Clips, Reset All Clip Flips, and Clear All Chapters', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    useEditorStore.setState({
      tracks,
      clips: {
        unlockedFlipped: makeClip({
          id: 'unlockedFlipped',
          trackId: 'v1',
          transform: { ...DEFAULT_CLIP_TRANSFORM, x: 24, flipH: true },
        }),
        lockedFlipped: makeClip({
          id: 'lockedFlipped',
          trackId: 'v2',
          transform: { ...DEFAULT_CLIP_TRANSFORM, flipV: true },
        }),
      },
      chapters: [
        { id: 'ch-1', time: 0, label: 'Intro' },
        { id: 'ch-2', time: 12, label: 'Demo' },
      ],
      selection: [],
      past: [],
      future: [],
    });

    const noop = () => {};
    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowResetConfirm={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const selectFlippedItem = screen.getByText('Select Flipped Clips');
    const resetFlipsItem = screen.getByText('Reset All Clip Flips');
    const clearChaptersItem = screen.getByText('Clear All Chapters');
    expect(selectFlippedItem).toBeTruthy();
    expect(resetFlipsItem).toBeTruthy();
    expect(clearChaptersItem).toBeTruthy();

    fireEvent.click(selectFlippedItem);
    expect(useEditorStore.getState().selection).toEqual(['unlockedFlipped']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetFlipsItem);
    expect(useEditorStore.getState().clips.unlockedFlipped.transform?.flipH).toBe(false);
    expect(useEditorStore.getState().clips.unlockedFlipped.transform?.x).toBe(24);
    expect(useEditorStore.getState().clips.lockedFlipped.transform?.flipV).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(1);

    fireEvent.click(clearChaptersItem);
    expect(useEditorStore.getState().chapters).toHaveLength(0);
    expect(useEditorStore.getState().past).toHaveLength(2);

    // Undo restores cleared chapters
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().chapters).toHaveLength(2);

    // Clear chapters again and verify all 3 conditional menu items disappear
    act(() => {
      useEditorStore.getState().clearChapters();
    });

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowResetConfirm={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Select Flipped Clips')).toBeNull();
    expect(screen.queryByText('Reset All Clip Flips')).toBeNull();
    expect(screen.queryByText('Clear All Chapters')).toBeNull();
  });

  it('NightVisionTool and FreezeFrameTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 376-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.NightVisionTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.NightVisionTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FreezeFrameTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FreezeFrameTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 64,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.NightVisionTool} />
      </MemoryRouter>,
    );

    const heavyBtn = screen.getByRole('button', { name: 'Heavy Grain NVG' });
    expect(heavyBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(heavyBtn);
    expect(heavyBtn.getAttribute('aria-pressed')).toBe('true');

    const nvStatus = screen.getByTestId('tool-live-status');
    expect(nvStatus.getAttribute('role')).toBe('status');
    expect(nvStatus.textContent).toContain('1.55× gain');
    expect(nvStatus.textContent).toContain('38 grain');
    expect(nvStatus.textContent).toContain('0.95 rad vignette');
    expect(nvStatus.textContent).toContain('Heavy Grain NVG');

    const brightBtn = screen.getByRole('button', { name: 'Full-Frame Bright' });
    fireEvent.click(brightBtn);
    expect(brightBtn.getAttribute('aria-pressed')).toBe('true');
    expect(nvStatus.textContent).toContain('1.75× gain');
    expect(nvStatus.textContent).toContain('No vignette');
    expect(nvStatus.textContent).toContain('Full-Frame Bright');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FreezeFrameTool} />
      </MemoryRouter>,
    );

    const cinemaBtn = screen.getByRole('button', { name: 'Cinema Hold (3s / 24fps)' });
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(cinemaBtn);
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('true');

    const ffStatus = screen.getByTestId('tool-live-status');
    expect(ffStatus.getAttribute('role')).toBe('status');
    expect(ffStatus.textContent).toContain('Hold 3.0s');
    expect(ffStatus.textContent).toContain('24 fps');
    expect(ffStatus.textContent).toContain('72 frames');

    const smoothBtn = screen.getByRole('button', { name: 'Smooth 60fps Hold (4s)' });
    fireEvent.click(smoothBtn);
    expect(smoothBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ffStatus.textContent).toContain('Hold 4.0s');
    expect(ffStatus.textContent).toContain('60 fps');
    expect(ffStatus.textContent).toContain('240 frames');

    // Verify 376-route sitemap & 4 new Wave 49 guide slugs
    const newSlugs = [
      'select-flipped-clips-browser-video-editor',
      'reset-all-clip-flips-and-clear-all-chapters-browser-video-editor',
      'add-night-vision-effect-to-video-online-privately',
      'create-freeze-frame-video-presets-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(376);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

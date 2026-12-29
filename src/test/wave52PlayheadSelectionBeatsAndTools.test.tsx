import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipAtPlayhead,
  useEditorStore,
  type BeatMarker,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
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

describe('Wave 52: isClipAtPlayhead, selectClipsAtPlayhead, selectClipsBeforePlayhead, clearBeatMarkers, PencilSketch/ApngMaker Presets & 388 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isClipAtPlayhead handles interior, boundary epsilon tolerance, outside, and non-finite inputs', () => {
    const clip = makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 5, duration: 10 }); // [5, 15]

    expect(isClipAtPlayhead(clip, 5)).toBe(true);
    expect(isClipAtPlayhead(clip, 10)).toBe(true);
    expect(isClipAtPlayhead(clip, 15)).toBe(true);

    // Within default 0.005s epsilon
    expect(isClipAtPlayhead(clip, 4.996)).toBe(true);
    expect(isClipAtPlayhead(clip, 15.004)).toBe(true);

    // Outside default 0.005s epsilon
    expect(isClipAtPlayhead(clip, 4.99)).toBe(false);
    expect(isClipAtPlayhead(clip, 15.01)).toBe(false);

    // Custom epsilon
    expect(isClipAtPlayhead(clip, 4.95, 0.1)).toBe(true);
    expect(isClipAtPlayhead(clip, 4.85, 0.1)).toBe(false);

    // Non-finite playhead or epsilon
    expect(isClipAtPlayhead(clip, Number.NaN)).toBe(false);
    expect(isClipAtPlayhead(clip, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isClipAtPlayhead(clip, 10, Number.NaN)).toBe(false);
  });

  it('selectClipsAtPlayhead and selectClipsBeforePlayhead order chronologically, skip locked tracks, partition cleanly with selectClipsFromPlayhead, and push no undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      beforeEarly: makeClip({ id: 'beforeEarly', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      beforeTieV2: makeClip({ id: 'beforeTieV2', trackId: 'v2', startOnTimeline: 4, duration: 4 }),
      beforeTieV1: makeClip({ id: 'beforeTieV1', trackId: 'v1', startOnTimeline: 4, duration: 4 }),
      beforeLocked: makeClip({ id: 'beforeLocked', trackId: 'v3', startOnTimeline: 1, duration: 3 }),
      atPlayheadV2: makeClip({ id: 'atPlayheadV2', trackId: 'v2', startOnTimeline: 8, duration: 5 }),
      atPlayheadV1: makeClip({ id: 'atPlayheadV1', trackId: 'v1', startOnTimeline: 8, duration: 5 }),
      atPlayheadLocked: makeClip({ id: 'atPlayheadLocked', trackId: 'v3', startOnTimeline: 9, duration: 4 }),
      afterClip: makeClip({ id: 'afterClip', trackId: 'v1', startOnTimeline: 14, duration: 4 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      playhead: 10,
      duration: 20,
      selection: ['afterClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // selectClipsAtPlayhead
    const atCount = useEditorStore.getState().selectClipsAtPlayhead();
    expect(atCount).toBe(2);
    expect(useEditorStore.getState().selection).toEqual(['atPlayheadV1', 'atPlayheadV2']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 2 clips at playhead');

    // selectClipsBeforePlayhead
    const beforeCount = useEditorStore.getState().selectClipsBeforePlayhead();
    expect(beforeCount).toBe(3);
    const beforeIds = [...useEditorStore.getState().selection];
    expect(beforeIds).toEqual(['beforeEarly', 'beforeTieV1', 'beforeTieV2']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 3 clips before playhead');

    // Clean exact partition with selectClipsFromPlayhead across all unlocked clips
    const fromCount = useEditorStore.getState().selectClipsFromPlayhead();
    expect(fromCount).toBe(3);
    const fromIds = [...useEditorStore.getState().selection];
    const union = new Set([...beforeIds, ...fromIds]);
    const overlap = beforeIds.filter((id) => fromIds.includes(id));
    expect(overlap).toHaveLength(0);
    expect(union.size).toBe(6); // all 6 unlocked clips

    // No match preserves selection and pushes no history
    useEditorStore.setState({ playhead: 0, selection: ['afterClip'], past: [] });
    expect(useEditorStore.getState().selectClipsBeforePlayhead()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['afterClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    useEditorStore.setState({ playhead: 19, selection: ['afterClip'], past: [] });
    expect(useEditorStore.getState().selectClipsAtPlayhead()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['afterClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('clearBeatMarkers no-ops when empty and is single-snapshot undoable/redoable when non-empty', () => {
    useEditorStore.setState({
      beatMarkers: [],
      bpm: 0,
      past: [],
      future: [],
    });

    // Empty -> returns 0 and pushes no history
    expect(useEditorStore.getState().clearBeatMarkers()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Populated -> clears markers + bpm in a single undoable snapshot
    const markers: BeatMarker[] = [
      { time: 0.5, strength: 0.9 },
      { time: 1.0, strength: 0.85 },
      { time: 1.5, strength: 0.95 },
    ];
    useEditorStore.getState().setBeatMarkers(markers, 120);
    expect(useEditorStore.getState().beatMarkers).toHaveLength(3);
    expect(useEditorStore.getState().bpm).toBe(120);

    const cleared = useEditorStore.getState().clearBeatMarkers();
    expect(cleared).toBe(3);
    expect(useEditorStore.getState().beatMarkers).toHaveLength(0);
    expect(useEditorStore.getState().bpm).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Cleared 3 beat markers');

    // Undo restores beat markers and BPM
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().beatMarkers).toEqual(markers);
    expect(useEditorStore.getState().bpm).toBe(120);

    // Redo clears them again
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().beatMarkers).toHaveLength(0);
    expect(useEditorStore.getState().bpm).toBe(0);
  });

  it('ToolBarOverflowMenu renders conditional playhead selection and clear beat markers actions with counts and toast feedback', () => {
    const successSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      before1: makeClip({ id: 'before1', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      at1: makeClip({ id: 'at1', trackId: 'v1', startOnTimeline: 6, duration: 6 }),
      lockedAt: makeClip({ id: 'lockedAt', trackId: 'v2', startOnTimeline: 6, duration: 6 }),
    };
    const markers: BeatMarker[] = [
      { time: 1.0, strength: 0.9 },
      { time: 2.0, strength: 0.8 },
    ];

    useEditorStore.setState({
      tracks,
      clips,
      playhead: 8,
      duration: 15,
      beatMarkers: markers,
      bpm: 120,
      selection: [],
      past: [],
      future: [],
    });

    const renderMenu = () =>
      render(
        <MemoryRouter>
          <DropdownMenu open>
            <ToolBarOverflowMenu
              isCloudAiActive={false}
              onTogglePlay={() => {}}
              onShowImportModal={() => {}}
              onShowProjectsModal={() => {}}
              onShowResetConfirm={() => {}}
            />
          </DropdownMenu>
        </MemoryRouter>,
      );

    const { rerender } = renderMenu();

    const atItem = screen.getByText('Select Clips at Playhead (1)');
    const beforeItem = screen.getByText('Select Clips Before Playhead (1)');
    const clearBeatsItem = screen.getByText('Clear Beat Markers (2)');

    fireEvent.click(atItem);
    expect(useEditorStore.getState().selection).toEqual(['at1']);
    expect(successSpy).toHaveBeenCalledWith('Selected 1 clip at playhead');

    fireEvent.click(beforeItem);
    expect(useEditorStore.getState().selection).toEqual(['before1']);
    expect(successSpy).toHaveBeenCalledWith('Selected 1 clip before playhead');

    fireEvent.click(clearBeatsItem);
    expect(useEditorStore.getState().beatMarkers).toHaveLength(0);
    expect(successSpy).toHaveBeenCalledWith('Cleared 2 beat markers');

    // Move playhead to 0 where no clips are before playhead and beat markers are cleared
    act(() => {
      useEditorStore.setState({ playhead: 20 });
    });
    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={() => {}}
            onShowImportModal={() => {}}
            onShowProjectsModal={() => {}}
            onShowResetConfirm={() => {}}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Select Clips at Playhead/)).toBeNull();
    expect(screen.queryByText(/Clear Beat Markers/)).toBeNull();
    expect(screen.getByText('Select Clips Before Playhead (2)')).toBeTruthy();
  });

  it('PencilSketchTool and ApngMakerTool render 4 accessible aria-pressed presets and polite live status readouts, and sitemap reaches 388 routes', () => {
    const mockFile = new File(['dummy'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/clip',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024 * 1024,
      name: 'clip.mp4',
    });

    // 1. PencilSketchTool
    const sketchView = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.PencilSketchTool} />
      </MemoryRouter>,
    );

    const fineBtn = screen.getByRole('button', { name: 'Fine Graphite' });
    const classicBtn = screen.getByRole('button', { name: 'Classic Sketch' });
    const charcoalBtn = screen.getByRole('button', { name: 'Bold Charcoal' });
    const archBtn = screen.getByRole('button', { name: 'Light Architectural' });
    expect([fineBtn, classicBtn, charcoalBtn, archBtn]).toHaveLength(4);
    expect(classicBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(charcoalBtn);
    expect(charcoalBtn.getAttribute('aria-pressed')).toBe('true');
    const sketchStatus = screen.getByRole('status');
    expect(sketchStatus.textContent).toContain('Pencil Sketch');
    expect(sketchStatus.textContent).toContain('0.12 line detail');
    expect(sketchStatus.textContent).toContain('1.90× darkness');
    expect(sketchStatus.textContent).toContain('Bold Charcoal');
    sketchView.unmount();

    // 2. ApngMakerTool
    const apngView = render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.ApngMakerTool} />
      </MemoryRouter>,
    );

    const stickerBtn = screen.getByRole('button', { name: 'Sticker Loop (12 fps)' });
    const standardBtn = screen.getByRole('button', { name: 'Standard Web (12 fps)' });
    const hdBtn = screen.getByRole('button', { name: 'Smooth HD (24 fps)' });
    const playOnceBtn = screen.getByRole('button', { name: 'Play Once (15 fps)' });
    expect([stickerBtn, standardBtn, hdBtn, playOnceBtn]).toHaveLength(4);
    expect(standardBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(playOnceBtn);
    expect(playOnceBtn.getAttribute('aria-pressed')).toBe('true');
    const apngStatus = screen.getByRole('status');
    expect(apngStatus.textContent).toContain('APNG');
    expect(apngStatus.textContent).toContain('15 fps');
    expect(apngStatus.textContent).toContain('480px wide');
    expect(apngStatus.textContent).toContain('Play Once');
    expect(apngStatus.textContent).toContain('Lossless 24-bit');
    apngView.unmount();

    // 3. SEO / Sitemap 388-route parity
    const slugs = new Set(programmaticIndex.map((entry) => entry.slug));
    expect(slugs.size).toBe(programmaticIndex.length);
    expect(slugs.has('select-clips-at-and-before-playhead-browser-video-editor')).toBe(true);
    expect(slugs.has('clear-and-undo-beat-markers-browser-video-editor')).toBe(true);
    expect(slugs.has('turn-video-into-pencil-sketch-online-privately')).toBe(true);
    expect(slugs.has('convert-video-to-animated-png-apng-online-privately')).toBe(true);

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(388);
  });
});

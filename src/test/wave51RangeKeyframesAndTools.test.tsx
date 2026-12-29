import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipOverlappingRange,
  useEditorStore,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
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

describe('Wave 51: isClipOverlappingRange, selectClipsInRange, selectClipsWithKeyframes, clearKeyframesForClips, Cartoon/Deinterlace Presets & 384 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isClipOverlappingRange handles closed, In-only, Out-only, boundary tolerance, and empty/invalid ranges', () => {
    const clip = makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 5, duration: 10 }); // [5, 15]

    // Both null -> false
    expect(isClipOverlappingRange(clip, null, null, 30)).toBe(false);
    // Invalid / empty range -> false
    expect(isClipOverlappingRange(clip, 10, 10, 30)).toBe(false);
    expect(isClipOverlappingRange(clip, 12, 8, 30)).toBe(false);
    expect(isClipOverlappingRange(clip, 10, 10.004, 30)).toBe(false);

    // Closed range [inPoint, outPoint]
    expect(isClipOverlappingRange(clip, 0, 5, 30)).toBe(false); // touches start only
    expect(isClipOverlappingRange(clip, 15, 25, 30)).toBe(false); // touches end only
    expect(isClipOverlappingRange(clip, 0, 5.004, 30)).toBe(false); // within 0.005 tolerance
    expect(isClipOverlappingRange(clip, 0, 5.02, 30)).toBe(true);
    expect(isClipOverlappingRange(clip, 8, 12, 30)).toBe(true);
    expect(isClipOverlappingRange(clip, 14.98, 20, 30)).toBe(true);

    // Open-ended In-only [inPoint, duration]
    expect(isClipOverlappingRange(clip, 12, null, 30)).toBe(true);
    expect(isClipOverlappingRange(clip, 15, null, 30)).toBe(false);
    expect(isClipOverlappingRange(clip, 30, null, 30)).toBe(false);

    // Open-ended Out-only [0, outPoint]
    expect(isClipOverlappingRange(clip, null, 8, 30)).toBe(true);
    expect(isClipOverlappingRange(clip, null, 5, 30)).toBe(false);
    expect(isClipOverlappingRange(clip, null, 0, 30)).toBe(false);
  });

  it('selectClipsInRange selects unlocked overlapping clips chronologically without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      before: makeClip({ id: 'before', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
      lateOverlap: makeClip({ id: 'lateOverlap', trackId: 'v1', startOnTimeline: 12, duration: 8 }),
      tieV2: makeClip({ id: 'tieV2', trackId: 'v2', startOnTimeline: 6, duration: 5 }),
      tieV1: makeClip({ id: 'tieV1', trackId: 'v1', startOnTimeline: 6, duration: 5 }),
      after: makeClip({ id: 'after', trackId: 'v1', startOnTimeline: 20, duration: 5 }),
      lockedInside: makeClip({ id: 'lockedInside', trackId: 'v3', startOnTimeline: 7, duration: 5 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      duration: 25,
      inPoint: 5,
      outPoint: 15,
      selection: ['before'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsInRange();
    expect(count).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1', 'tieV2', 'lateOverlap']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips in In/Out range');

    // No range set -> returns 0 and preserves selection
    useEditorStore.setState({ inPoint: null, outPoint: null, selection: ['before'] });
    expect(useEditorStore.getState().selectClipsInRange()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['before']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No In/Out range set');
  });

  it('selectClipsWithKeyframes selects unlocked keyframed clips chronologically without pushing undo history, and clearKeyframesForClips removes targeted clip keyframes only', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateKf: makeClip({ id: 'lateKf', trackId: 'v1', startOnTimeline: 18 }),
      tieV2Kf: makeClip({ id: 'tieV2Kf', trackId: 'v2', startOnTimeline: 4 }),
      tieV1Kf: makeClip({ id: 'tieV1Kf', trackId: 'v1', startOnTimeline: 4 }),
      plain: makeClip({ id: 'plain', trackId: 'v1', startOnTimeline: 0 }),
      lockedKf: makeClip({ id: 'lockedKf', trackId: 'v3', startOnTimeline: 2 }),
    };

    const kfSelectedId = useKeyframeStore.getState().addKeyframe({
      clipId: 'tieV1Kf',
      property: 'opacity',
      time: 5,
      value: 0.5,
      easing: 'linear',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'tieV1Kf',
      property: 'scale',
      time: 6,
      value: 1.2,
      easing: 'ease-in-out',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'tieV2Kf',
      property: 'rotation',
      time: 5,
      value: 45,
      easing: 'linear',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'lateKf',
      property: 'volume',
      time: 20,
      value: 0.8,
      easing: 'linear',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'lockedKf',
      property: 'opacity',
      time: 3,
      value: 0.7,
      easing: 'linear',
    });
    useKeyframeStore.getState().selectKeyframe(kfSelectedId);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['plain'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsWithKeyframes();
    expect(count).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1Kf', 'tieV2Kf', 'lateKf']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 keyframed clips');

    // clearKeyframesForClips no-ops when no matching clips exist
    expect(useKeyframeStore.getState().clearKeyframesForClips(['plain'])).toBe(0);
    expect(useKeyframeStore.getState().clearKeyframesForClips([])).toBe(0);

    // clearKeyframesForClips clears only specified clips and resets selectedKeyframeId if cleared
    const cleared = useKeyframeStore.getState().clearKeyframesForClips(['tieV1Kf', 'tieV2Kf']);
    expect(cleared).toBe(2);
    expect(useKeyframeStore.getState().selectedKeyframeId).toBeNull();
    expect(useKeyframeStore.getState().getClipKeyframes('tieV1Kf')).toHaveLength(0);
    expect(useKeyframeStore.getState().getClipKeyframes('tieV2Kf')).toHaveLength(0);
    expect(useKeyframeStore.getState().getClipKeyframes('lateKf')).toHaveLength(1);
    expect(useKeyframeStore.getState().getClipKeyframes('lockedKf')).toHaveLength(1);
  });

  it('ToolBarOverflowMenu conditionally renders Select Clips in In/Out Range (N), Select Keyframed Clips (N), and Clear All Keyframes (N) with locked-track safety & toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    useEditorStore.setState({
      tracks,
      clips: {
        inRangeA: makeClip({ id: 'inRangeA', trackId: 'v1', startOnTimeline: 2, duration: 8 }),
        inRangeB: makeClip({ id: 'inRangeB', trackId: 'v1', startOnTimeline: 10, duration: 6 }),
        lockedClip: makeClip({ id: 'lockedClip', trackId: 'v2', startOnTimeline: 4, duration: 8 }),
      },
      duration: 16,
      inPoint: 3,
      outPoint: 12,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    useKeyframeStore.getState().addKeyframe({
      clipId: 'inRangeA',
      property: 'scale',
      time: 4,
      value: 1.25,
      easing: 'ease-out',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'lockedClip',
      property: 'opacity',
      time: 6,
      value: 0.4,
      easing: 'linear',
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

    const selectInRangeItem = screen.getByText('Select Clips in In/Out Range (2)');
    const selectKeyframedItem = screen.getByText('Select Keyframed Clips (1)');
    const clearKeyframesItem = screen.getByText('Clear All Keyframes (1)');
    expect(selectInRangeItem).toBeTruthy();
    expect(selectKeyframedItem).toBeTruthy();
    expect(clearKeyframesItem).toBeTruthy();

    fireEvent.click(selectInRangeItem);
    expect(useEditorStore.getState().selection).toEqual(['inRangeA', 'inRangeB']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips in In/Out range');

    fireEvent.click(selectKeyframedItem);
    expect(useEditorStore.getState().selection).toEqual(['inRangeA']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 keyframed clip');

    fireEvent.click(clearKeyframesItem);
    expect(useKeyframeStore.getState().getClipKeyframes('inRangeA')).toHaveLength(0);
    // Locked track clip keyframes remain untouched
    expect(useKeyframeStore.getState().getClipKeyframes('lockedClip')).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Cleared keyframes on 1 clip');
    expect(toastSpy).toHaveBeenCalledWith('Cleared keyframes on 1 clip');

    act(() => {
      useEditorStore.getState().clearInOutRange();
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

    expect(screen.queryByText(/Select Clips in In\/Out Range/)).toBeNull();
    expect(screen.queryByText(/Select Keyframed Clips/)).toBeNull();
    expect(screen.queryByText(/Clear All Keyframes/)).toBeNull();
  });

  it('CartoonTool and DeinterlaceTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 384-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.CartoonTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.CartoonTool.getLiveStatus).toBe('function');
    expect(FORMAT_SOCIAL_CONFIGS.DeinterlaceTool.presets).toHaveLength(4);
    expect(typeof FORMAT_SOCIAL_CONFIGS.DeinterlaceTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 42,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.CartoonTool} />
      </MemoryRouter>,
    );

    const popArtBtn = screen.getByRole('button', { name: 'Bold Pop Art' });
    expect(popArtBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(popArtBtn);
    expect(popArtBtn.getAttribute('aria-pressed')).toBe('true');

    const cartoonStatus = screen.getByTestId('tool-live-status');
    expect(cartoonStatus.getAttribute('role')).toBe('status');
    expect(cartoonStatus.textContent).toContain('3 color levels');
    expect(cartoonStatus.textContent).toContain('smooth 4');
    expect(cartoonStatus.textContent).toContain('1.90× vibrance');
    expect(cartoonStatus.textContent).toContain('Bold Cel');

    const pastelBtn = screen.getByRole('button', { name: 'Soft Pastel' });
    fireEvent.click(pastelBtn);
    expect(pastelBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cartoonStatus.textContent).toContain('9 color levels');
    expect(cartoonStatus.textContent).toContain('1.05× vibrance');
    expect(cartoonStatus.textContent).toContain('Subtle Stylized');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.DeinterlaceTool} />
      </MemoryRouter>,
    );

    const bobBtn = screen.getByRole('button', { name: 'Smooth 2× Bob' });
    expect(bobBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bobBtn);
    expect(bobBtn.getAttribute('aria-pressed')).toBe('true');

    const deinterlaceStatus = screen.getByTestId('tool-live-status');
    expect(deinterlaceStatus.getAttribute('role')).toBe('status');
    expect(deinterlaceStatus.textContent).toContain('Send Field (2× Bob)');
    expect(deinterlaceStatus.textContent).toContain('Auto Field Order');
    expect(deinterlaceStatus.textContent).toContain('All Frames');

    const dvBtn = screen.getByRole('button', { name: 'DV Camcorder BFF (2×)' });
    fireEvent.click(dvBtn);
    expect(dvBtn.getAttribute('aria-pressed')).toBe('true');
    expect(deinterlaceStatus.textContent).toContain('Send Field (2× Bob)');
    expect(deinterlaceStatus.textContent).toContain('Bottom Field First (BFF)');
    expect(deinterlaceStatus.textContent).toContain('Interlaced Only');

    // Verify 384-route sitemap & 4 new Wave 51 guide slugs
    const newSlugs = [
      'select-clips-in-in-out-range-browser-video-editor',
      'select-and-clear-keyframed-clips-browser-video-editor',
      'add-cartoon-cel-shade-effect-to-video-online-privately',
      'deinterlace-video-yadif-presets-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(384);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

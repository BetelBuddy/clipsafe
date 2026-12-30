import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  useEditorStore,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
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

describe('Wave 59 (416 Routes): selectClipsWithoutFilters, selectClipsWithoutTransitions, removeVideoClips, ThumbnailGenerator/Curves Presets & 416 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithoutFilters excludes filtered clips, skips locked tracks, sorts deterministically by track/start/id, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2Unfiltered: makeClip({ id: 'v2Unfiltered', trackId: 'v2', startOnTimeline: 0, duration: 4, filters: [] }),
      v1UnfilteredB: makeClip({ id: 'v1UnfilteredB', trackId: 'v1', startOnTimeline: 2, duration: 4, filters: [] }),
      v1UnfilteredA: makeClip({ id: 'v1UnfilteredA', trackId: 'v1', startOnTimeline: 2, duration: 4, filters: [] }),
      v1Filtered: makeClip({
        id: 'v1Filtered',
        trackId: 'v1',
        startOnTimeline: 0,
        duration: 4,
        filters: [{ id: 'f1', type: 'brightness', params: { value: 0.2 } }],
      }),
      lockedUnfiltered: makeClip({ id: 'lockedUnfiltered', trackId: 'vLocked', startOnTimeline: 0, duration: 5, filters: [] }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1Filtered'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithoutFilters();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1UnfilteredA', 'v1UnfilteredB', 'v2Unfiltered']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 unfiltered clips');

    // 0-match no-op when only filtered unlocked clips + locked unfiltered clips remain
    useEditorStore.setState({
      clips: {
        v1Filtered: clips.v1Filtered,
        lockedUnfiltered: clips.lockedUnfiltered,
      },
      selection: ['v1Filtered'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsWithoutFilters();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Filtered']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips without filters');
  });

  it('selectClipsWithoutTransitions excludes transitionIn/transitionOut clips, includes none/empty transitions, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2None: makeClip({ id: 'v2None', trackId: 'v2', startOnTimeline: 1, duration: 4, transitionIn: 'none', transitionOut: '' }),
      v1PlainB: makeClip({ id: 'v1PlainB', trackId: 'v1', startOnTimeline: 5, duration: 4 }),
      v1PlainA: makeClip({ id: 'v1PlainA', trackId: 'v1', startOnTimeline: 1, duration: 4 }),
      v1HasIn: makeClip({ id: 'v1HasIn', trackId: 'v1', startOnTimeline: 0, duration: 4, transitionIn: 'fade' }),
      v1HasOut: makeClip({ id: 'v1HasOut', trackId: 'v1', startOnTimeline: 3, duration: 4, transitionOut: 'dissolve' }),
      lockedPlain: makeClip({ id: 'lockedPlain', trackId: 'vLocked', startOnTimeline: 0, duration: 5 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1HasIn'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithoutTransitions();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1PlainA', 'v1PlainB', 'v2None']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 clips without transitions');

    // Verify exact complement of selectClipsWithTransitions on unlocked clips
    const withCount = useEditorStore.getState().selectClipsWithTransitions();
    expect(withCount).toBe(2);
    expect(withCount + count).toBe(5);

    // 0-match no-op
    useEditorStore.setState({
      clips: {
        v1HasIn: clips.v1HasIn,
        v1HasOut: clips.v1HasOut,
        lockedPlain: clips.lockedPlain,
      },
      selection: ['v1HasIn'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsWithoutTransitions();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1HasIn']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips without transitions');
  });

  it('removeVideoClips deletes unlocked video clips in a single undoable snapshot, preserves locked tracks and non-video clips, restores exact state on Undo/Redo, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 't1', label: 'T1', type: 'text', muted: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      vid1: makeClip({ id: 'vid1', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 12 }),
      vid2: makeClip({ id: 'vid2', trackId: 'v1', type: 'video', startOnTimeline: 15, duration: 10 }),
      vidLocked: makeClip({ id: 'vidLocked', trackId: 'vLocked', type: 'video', startOnTimeline: 0, duration: 6 }),
      aud1: makeClip({ id: 'aud1', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 8 }),
      txt1: makeClip({ id: 'txt1', trackId: 't1', type: 'text', startOnTimeline: 1, duration: 4 }),
      img1: makeClip({ id: 'img1', trackId: 'v1', type: 'image', startOnTimeline: 0, duration: 5 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['vid1', 'aud1', 'vid2'],
      duration: 25,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeVideoClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['aud1', 'img1', 'txt1', 'vidLocked']);
    expect(afterDelete.selection).toEqual(['aud1']);
    expect(afterDelete.duration).toBe(10); // Math.max(10, 8)
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toContain('Deleted 2 video clips');

    // Single Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual(['aud1', 'img1', 'txt1', 'vid1', 'vid2', 'vidLocked']);
    expect(afterUndo.selection).toEqual(['vid1', 'aud1', 'vid2']);
    expect(afterUndo.duration).toBe(25);
    expect(afterUndo.past).toHaveLength(0);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['aud1', 'img1', 'txt1', 'vidLocked']);
    expect(afterRedo.selection).toEqual(['aud1']);
    expect(afterRedo.duration).toBe(10);

    // 0-match no-op (only locked video + non-video clips remain) does not push history
    const pastBeforeNoOp = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeVideoClips();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeNoOp);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No video clips to delete');
  });

  it('ToolBarOverflowMenu conditionally renders and invokes Select Unfiltered Clips, Select Clips Without Transitions, and Delete Video Clips', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      vid1: makeClip({ id: 'vid1', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 5, filters: [] }),
      vid2: makeClip({
        id: 'vid2',
        trackId: 'v1',
        type: 'video',
        startOnTimeline: 5,
        duration: 5,
        filters: [{ id: 'f1', type: 'contrast', params: { value: 1.2 } }],
        transitionIn: 'fade',
      }),
      aud1: makeClip({ id: 'aud1', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 4, filters: [] }),
    };

    useEditorStore.setState({ tracks, clips, selection: [], past: [], future: [] });

    const { rerender } = render(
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

    const unfilteredItem = screen.getByRole('menuitem', { name: /Select Unfiltered Clips \(2\)/i });
    const noTransItem = screen.getByRole('menuitem', { name: /Select Clips Without Transitions \(2\)/i });
    const deleteVideoItem = screen.getByRole('menuitem', { name: /Delete Video Clips \(2\)/i });

    expect(unfilteredItem).toBeTruthy();
    expect(noTransItem).toBeTruthy();
    expect(deleteVideoItem).toBeTruthy();

    fireEvent.click(unfilteredItem);
    expect(useEditorStore.getState().selection).toEqual(['vid1', 'aud1']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 unfiltered clips');

    fireEvent.click(noTransItem);
    expect(useEditorStore.getState().selection).toEqual(['vid1', 'aud1']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips without transitions');

    fireEvent.click(deleteVideoItem);
    expect(Object.keys(useEditorStore.getState().clips)).toEqual(['aud1']);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 2 video clips');

    // When all 3 counts become 0, none of the items render
    act(() => {
      useEditorStore.setState({
        clips: {
          onlyAudFilteredWithTrans: makeClip({
            id: 'onlyAudFilteredWithTrans',
            trackId: 'a1',
            type: 'audio',
            startOnTimeline: 0,
            duration: 4,
            filters: [{ id: 'f2', type: 'brightness', params: { value: 0.1 } }],
            transitionOut: 'fade',
          }),
        },
      });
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

    expect(screen.queryByRole('menuitem', { name: /Select Unfiltered Clips/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Select Clips Without Transitions/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Delete Video Clips/i })).toBeNull();
  });

  it('ThumbnailGeneratorTool and CurvesTool render 4 curated aria-pressed presets and polite role="status" live readouts', () => {
    const mockFile = new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:https://clipsafe.local/demo',
      name: 'demo.mp4',
      size: 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. ThumbnailGeneratorTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.ThumbnailGeneratorTool} />
      </MemoryRouter>,
    );

    const thumbPresets = [
      'YouTube HD (16:9)',
      'Full HD 1080p PNG',
      'Reels / Shorts (9:16)',
      'Square Post (1:1)',
    ];
    for (const label of thumbPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const fullHdPngBtn = screen.getByRole('button', { name: 'Full HD 1080p PNG' });
    fireEvent.click(fullHdPngBtn);
    expect(fullHdPngBtn.getAttribute('aria-pressed')).toBe('true');

    const thumbStatus = screen.getByRole('status');
    expect(thumbStatus.textContent).toContain('Social Thumbnail');
    expect(thumbStatus.textContent).toContain('1920×1080 Full HD');
    expect(thumbStatus.textContent).toContain('Lossless PNG');
    expect(thumbStatus.textContent).toContain('Pop Enhance On');
    unmount();

    // 2. CurvesTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.CurvesTool} />
      </MemoryRouter>,
    );

    const curvePresets = [
      'Vintage Film Look',
      'Cinematic Punch',
      'Cross-Process Pop',
      'Bright Airy Lift',
    ];
    for (const label of curvePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const punchBtn = screen.getByRole('button', { name: 'Cinematic Punch' });
    fireEvent.click(punchBtn);
    expect(punchBtn.getAttribute('aria-pressed')).toBe('true');

    const curveStatus = screen.getByRole('status');
    expect(curveStatus.textContent).toContain('Tone Curves');
    expect(curveStatus.textContent).toContain('Strong Contrast');
    expect(curveStatus.textContent).toContain('Saturation 1.15×');
  });

  it('registers all 4 Wave 59 SEO guides without duplicates, reaches 416 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave59Slugs = [
      'select-unfiltered-and-transition-free-clips-browser-video-editor',
      'delete-all-video-clips-browser-video-editor',
      'generate-youtube-reels-video-thumbnail-online-privately',
      'apply-cinematic-tone-curves-color-grading-video-online-privately',
    ];
    for (const slug of wave59Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(416);
    for (const slug of wave59Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/[4-9]\d\d static SEO\/AEO routes/);
  });
});

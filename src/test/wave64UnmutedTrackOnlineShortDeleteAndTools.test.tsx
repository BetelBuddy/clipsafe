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
  type MediaFile,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-online',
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

function makeMedia(overrides: Partial<MediaFile> & { id: string; name: string }): MediaFile {
  return {
    type: 'video',
    size: 1_000_000,
    duration: 10,
    width: 1280,
    height: 720,
    addedAt: 0,
    url: `blob:https://clipsafe.local/${overrides.id}`,
    file: new File(['dummy'], overrides.name, { type: 'video/mp4' }),
    isOffline: false,
    ...overrides,
  };
}

describe('Wave 64 (436 Routes): selectClipsOnUnmutedTracks, selectClipsWithOnlineMedia, removeShortClips, HalftoneTool/FaceTrackZoomTool Presets & 436 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsOnUnmutedTracks selects unlocked clips on unmuted tracks in deterministic track/start/id order, skips muted & locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMuted', label: 'A1 Muted', type: 'audio', muted: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a2', label: 'A2', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      a2Clip: makeClip({ id: 'a2Clip', trackId: 'a2', type: 'audio', startOnTimeline: 0 }),
      v1ClipB: makeClip({ id: 'v1ClipB', trackId: 'v1', startOnTimeline: 5 }),
      v1ClipA: makeClip({ id: 'v1ClipA', trackId: 'v1', startOnTimeline: 5 }),
      v1Early: makeClip({ id: 'v1Early', trackId: 'v1', startOnTimeline: 1 }),
      mutedTrackClip: makeClip({ id: 'mutedTrackClip', trackId: 'aMuted', type: 'audio', startOnTimeline: 0 }),
      lockedUnmutedTrackClip: makeClip({ id: 'lockedUnmutedTrackClip', trackId: 'vLocked', startOnTimeline: 0 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['mutedTrackClip'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsOnUnmutedTracks();
    const state = useEditorStore.getState();
    expect(count).toBe(4);
    expect(state.selection).toEqual(['v1Early', 'v1ClipA', 'v1ClipB', 'a2Clip']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 4 clips on unmuted tracks');

    // No-op when all unlocked tracks are muted (or unmuted tracks are locked)
    useEditorStore.setState({
      tracks: [
        { id: 'aMuted', label: 'A1 Muted', type: 'audio', muted: true, locked: false, visible: true, volume: 1, height: 64 },
        { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
      ],
      clips: {
        mutedTrackClip: makeClip({ id: 'mutedTrackClip', trackId: 'aMuted', type: 'audio', startOnTimeline: 0 }),
        lockedUnmutedTrackClip: makeClip({ id: 'lockedUnmutedTrackClip', trackId: 'vLocked', startOnTimeline: 0 }),
      },
      selection: ['mutedTrackClip'],
      past: [],
    });

    const zeroCount = useEditorStore.getState().selectClipsOnUnmutedTracks();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['mutedTrackClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips on unmuted tracks');
  });

  it('selectClipsWithOnlineMedia selects unlocked non-text clips with online media in deterministic track/start/id order, skips offline/missing/text/locked clips, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'm-online-1', name: 'online1.mp4', isOffline: false }),
      makeMedia({ id: 'm-online-2', name: 'online2.mp3', type: 'audio', isOffline: false }),
      makeMedia({ id: 'm-offline', name: 'offline.mp4', isOffline: true, url: '', file: undefined }),
    ];
    const clips: Record<string, Clip> = {
      a1Online: makeClip({ id: 'a1Online', trackId: 'a1', type: 'audio', sourceFileId: 'm-online-2', startOnTimeline: 0 }),
      v1OnlineB: makeClip({ id: 'v1OnlineB', trackId: 'v1', sourceFileId: 'm-online-1', startOnTimeline: 3 }),
      v1OnlineA: makeClip({ id: 'v1OnlineA', trackId: 'v1', sourceFileId: 'm-online-1', startOnTimeline: 3 }),
      v1Offline: makeClip({ id: 'v1Offline', trackId: 'v1', sourceFileId: 'm-offline', startOnTimeline: 1 }),
      v1Missing: makeClip({ id: 'v1Missing', trackId: 'v1', sourceFileId: 'm-missing', startOnTimeline: 2 }),
      v1Text: makeClip({ id: 'v1Text', trackId: 'v1', type: 'text', sourceFileId: '', startOnTimeline: 0 }),
      vLockedOnline: makeClip({ id: 'vLockedOnline', trackId: 'vLocked', sourceFileId: 'm-online-1', startOnTimeline: 0 }),
    };

    useEditorStore.setState({ tracks, mediaFiles, clips, selection: ['v1Text'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithOnlineMedia();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1OnlineA', 'v1OnlineB', 'a1Online']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 online media clips');

    // No-op when only offline, text, and locked clips remain
    useEditorStore.setState({
      clips: {
        v1Offline: clips.v1Offline,
        v1Text: clips.v1Text,
        vLockedOnline: clips.vLockedOnline,
      },
      selection: ['v1Text'],
      past: [],
    });

    const zeroCount = useEditorStore.getState().selectClipsWithOnlineMedia();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Text']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips with online media');
  });

  it('removeShortClips removes unlocked short clips (<=1s), protects locked tracks, cleans selection, recalculates duration, supports single-snapshot Undo/Redo, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      shortA: makeClip({ id: 'shortA', trackId: 'v1', startOnTimeline: 0, duration: 0.4 }),
      normalClip: makeClip({ id: 'normalClip', trackId: 'v1', startOnTimeline: 2, duration: 12 }),
      shortTail: makeClip({ id: 'shortTail', trackId: 'v1', startOnTimeline: 25, duration: 1.0 }),
      lockedShort: makeClip({ id: 'lockedShort', trackId: 'vLocked', startOnTimeline: 4, duration: 0.5 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['shortA', 'normalClip', 'shortTail'],
      duration: 26,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeShortClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['lockedShort', 'normalClip']);
    expect(afterDelete.selection).toEqual(['normalClip']);
    expect(afterDelete.duration).toBe(14);
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toContain('Deleted 2 short clips (≤1s)');

    // Single-step Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual(['lockedShort', 'normalClip', 'shortA', 'shortTail']);
    expect(afterUndo.selection).toEqual(['shortA', 'normalClip', 'shortTail']);
    expect(afterUndo.duration).toBe(26);

    // Single-step Redo reapplies exact deletion
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['lockedShort', 'normalClip']);
    expect(afterRedo.selection).toEqual(['normalClip']);
    expect(afterRedo.duration).toBe(14);

    // Calling removeShortClips again when only lockedShort & normalClip remain is a 0-match no-op without pushing history
    const pastBeforeNoop = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeShortClips();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeNoop);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked short clips (≤1s) to delete');
  });

  it('wires Select Unmuted-Track Clips (N), Select Online Media Clips (N), and Delete Short Clips (≤1s) (N) conditionally in ToolBarOverflowMenu with toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMuted', label: 'A1 Muted', type: 'audio', muted: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'm-online', name: 'online.mp4', isOffline: false }),
      makeMedia({ id: 'm-offline', name: 'offline.mp4', isOffline: true, url: '', file: undefined }),
    ];
    const clips: Record<string, Clip> = {
      cOnlineNormal: makeClip({ id: 'cOnlineNormal', trackId: 'v1', sourceFileId: 'm-online', startOnTimeline: 0, duration: 6 }),
      cOnlineShort: makeClip({ id: 'cOnlineShort', trackId: 'v1', sourceFileId: 'm-online', startOnTimeline: 7, duration: 0.5 }),
      cMutedTrackOffline: makeClip({ id: 'cMutedTrackOffline', trackId: 'aMuted', type: 'audio', sourceFileId: 'm-offline', startOnTimeline: 0, duration: 0.8 }),
      cLockedShort: makeClip({ id: 'cLockedShort', trackId: 'vLocked', sourceFileId: 'm-online', startOnTimeline: 0, duration: 0.4 }),
    };
    useEditorStore.setState({ tracks, mediaFiles, clips, selection: [] });

    const noop = () => {};
    render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowHistoryModal={noop}
            onShowSettingsModal={noop}
            onShowResetConfirm={noop}
            onShowShortcuts={noop}
            onShowTimelineSearch={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const unmutedTrackItem = screen.getByRole('menuitem', { name: /Select Unmuted-Track Clips \(2\)/i });
    const onlineMediaItem = screen.getByRole('menuitem', { name: /Select Online Media Clips \(2\)/i });
    const deleteShortItem = screen.getByRole('menuitem', { name: /Delete Short Clips \(≤1s\) \(2\)/i });

    act(() => {
      fireEvent.click(unmutedTrackItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cOnlineNormal', 'cOnlineShort']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips on unmuted tracks');

    act(() => {
      fireEvent.click(onlineMediaItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cOnlineNormal', 'cOnlineShort']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 online media clips');

    act(() => {
      fireEvent.click(deleteShortItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cLockedShort',
      'cOnlineNormal',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 2 short clips (≤1s)');

    // Delete Short Clips item disappears when 0 unlocked short clips remain
    expect(screen.queryByRole('menuitem', { name: /Delete Short Clips \(≤1s\)/i })).toBeNull();
  });

  it('renders 4 curated aria-pressed presets and polite role="status" live readouts for HalftoneTool and FaceTrackZoomTool', () => {
    const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/sample',
      name: 'sample.mp4',
      size: 2_000_000,
      duration: 12,
      width: 1280,
      height: 720,
    });

    // 1. HalftoneTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.HalftoneTool} />
      </MemoryRouter>,
    );

    const halftonePresets = [
      'Fine Newspaper Print',
      'Classic Halftone',
      'Bold Comic Screen',
      'Heavy Pop-Art Dots',
    ];
    for (const label of halftonePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const popArtBtn = screen.getByRole('button', { name: 'Heavy Pop-Art Dots' });
    fireEvent.click(popArtBtn);
    expect(popArtBtn.getAttribute('aria-pressed')).toBe('true');

    const halftoneStatus = screen.getByRole('status');
    expect(halftoneStatus.textContent).toContain('Halftone Print');
    expect(halftoneStatus.textContent).toContain('14px dots (Bold Poster)');
    expect(halftoneStatus.textContent).toContain('Contrast 2.3×');
    expect(halftoneStatus.textContent).toContain('Color CMYK Screen');
    expect(halftoneStatus.textContent).toContain('Quality CRF 18');
    unmount();

    // 2. FaceTrackZoomTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.FaceTrackZoomTool} />
      </MemoryRouter>,
    );

    const zoomPresets = [
      'Subtle Punch-In (1.15×)',
      'Talking Head Center (1.35×)',
      'Close-Up Interview (1.65×)',
      'Off-Center Left Subject (1.5×)',
    ];
    for (const label of zoomPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const leftBtn = screen.getByRole('button', { name: 'Off-Center Left Subject (1.5×)' });
    fireEvent.click(leftBtn);
    expect(leftBtn.getAttribute('aria-pressed')).toBe('true');

    const zoomStatus = screen.getByRole('status');
    expect(zoomStatus.textContent).toContain('Dynamic Subject Zoom');
    expect(zoomStatus.textContent).toContain('1.50× (Medium Framing)');
    expect(zoomStatus.textContent).toContain('Anchor 35%, 40% (Left Third)');
    expect(zoomStatus.textContent).toContain('Quality CRF 19');
  });

  it('registers all 4 Wave 64 SEO guides without duplicates, reaches 436 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave64Slugs = [
      'select-unmuted-track-and-online-media-clips-browser-editor',
      'delete-short-clips-under-1-second-browser-video-editor',
      'apply-retro-halftone-print-effect-to-video-online-privately',
      'dynamic-subject-zoom-punch-in-video-online-privately',
    ];
    for (const slug of wave64Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(436);
    for (const slug of wave64Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/\b4\d\d prerendered routes\b/);
    expect(llmsFullTxt).toMatch(/\b4\d\d static SEO\/AEO routes\b/);
  });
});

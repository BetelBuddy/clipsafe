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
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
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

describe('Wave 63 (432 Routes): selectUnmutedClips, selectClipsOnVisibleTracks, removeClipsOutsideRange, AudioClickRemove/DitherTool Presets & 432 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectUnmutedClips selects unlocked unmuted clips in deterministic track/start/id order, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      a1Unmuted: makeClip({ id: 'a1Unmuted', trackId: 'a1', type: 'audio', startOnTimeline: 0, muted: false }),
      v1UnmutedB: makeClip({ id: 'v1UnmutedB', trackId: 'v1', startOnTimeline: 4 }),
      v1UnmutedA: makeClip({ id: 'v1UnmutedA', trackId: 'v1', startOnTimeline: 4 }),
      v1Muted: makeClip({ id: 'v1Muted', trackId: 'v1', startOnTimeline: 1, muted: true }),
      a1Muted: makeClip({ id: 'a1Muted', trackId: 'a1', type: 'audio', startOnTimeline: 8, muted: true }),
      lockedUnmuted: makeClip({ id: 'lockedUnmuted', trackId: 'vLocked', startOnTimeline: 0, muted: false }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1Muted'], past: [], future: [] });

    const count = useEditorStore.getState().selectUnmutedClips();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1UnmutedA', 'v1UnmutedB', 'a1Unmuted']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 unmuted clips');

    // Exact complement of selectMutedClips on unlocked clips (when volume > 0)
    const mutedCount = useEditorStore.getState().selectMutedClips();
    expect(mutedCount).toBe(2);
    expect(mutedCount + count).toBe(5);

    // 0-match no-op when only muted unlocked clips + locked unmuted clips remain
    useEditorStore.setState({
      clips: {
        v1Muted: clips.v1Muted,
        lockedUnmuted: clips.lockedUnmuted,
      },
      selection: ['v1Muted'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectUnmutedClips();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Muted']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unmuted clips on unlocked tracks');
  });

  it('selectClipsOnVisibleTracks selects unlocked visible-track clips in deterministic track/start/id order, skips hidden & locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1 Visible', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2Hidden', label: 'V2 Hidden', type: 'video', muted: false, locked: false, visible: false, volume: 1, height: 64 },
      { id: 'v3Visible', label: 'V3 Visible', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v4Locked', label: 'V4 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v3Clip: makeClip({ id: 'v3Clip', trackId: 'v3Visible', startOnTimeline: 0 }),
      v1ClipB: makeClip({ id: 'v1ClipB', trackId: 'v1', startOnTimeline: 5 }),
      v1ClipA: makeClip({ id: 'v1ClipA', trackId: 'v1', startOnTimeline: 5 }),
      v2HiddenClip: makeClip({ id: 'v2HiddenClip', trackId: 'v2Hidden', startOnTimeline: 2 }),
      v4LockedClip: makeClip({ id: 'v4LockedClip', trackId: 'v4Locked', startOnTimeline: 0 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v2HiddenClip'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsOnVisibleTracks();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1ClipA', 'v1ClipB', 'v3Clip']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 clips on visible tracks');

    // Exact complement of selectClipsOnHiddenTracks on unlocked clips
    const hiddenCount = useEditorStore.getState().selectClipsOnHiddenTracks();
    expect(hiddenCount).toBe(1);
    expect(hiddenCount + count).toBe(4);

    // 0-match no-op when only hidden-track + locked-track clips remain
    useEditorStore.setState({
      clips: {
        v2HiddenClip: clips.v2HiddenClip,
        v4LockedClip: clips.v4LockedClip,
      },
      selection: ['v2HiddenClip'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsOnVisibleTracks();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v2HiddenClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips on visible tracks');
  });

  it('removeClipsOutsideRange removes unlocked clips outside active In/Out range in one undoable snapshot, preserves in-range & locked clips, cleans selection, recalculates duration, and supports Undo/Redo', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      beforeRange: makeClip({ id: 'beforeRange', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
      overlapStart: makeClip({ id: 'overlapStart', trackId: 'v1', startOnTimeline: 8, duration: 5 }),
      insideRange: makeClip({ id: 'insideRange', trackId: 'v1', startOnTimeline: 12, duration: 6 }),
      afterRange: makeClip({ id: 'afterRange', trackId: 'v1', startOnTimeline: 25, duration: 10 }),
      lockedOutside: makeClip({ id: 'lockedOutside', trackId: 'vLocked', startOnTimeline: 22, duration: 4 }),
    };

    // 1. No-op when both inPoint and outPoint are null
    useEditorStore.setState({
      tracks,
      clips,
      inPoint: null,
      outPoint: null,
      selection: ['beforeRange', 'insideRange'],
      duration: 35,
      past: [],
      future: [],
    });
    const noRangeRemoved = useEditorStore.getState().removeClipsOutsideRange();
    expect(noRangeRemoved).toBe(0);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(5);
    expect(useEditorStore.getState().selection).toEqual(['beforeRange', 'insideRange']);
    expect(useEditorStore.getState().duration).toBe(35);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No In/Out range set');

    // 2. Active In/Out range [10, 20] removes unlocked clips outside [10, 20] in one snapshot
    useEditorStore.setState({
      inPoint: 10,
      outPoint: 20,
      selection: ['beforeRange', 'insideRange', 'afterRange'],
      duration: 35,
      past: [],
      future: [],
    });
    const removed = useEditorStore.getState().removeClipsOutsideRange();
    const after = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(after.clips).sort()).toEqual(['insideRange', 'lockedOutside', 'overlapStart']);
    expect(after.selection).toEqual(['insideRange']);
    expect(after.duration).toBe(26);
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toContain('Deleted 2 clips outside In/Out range');

    // Single-snapshot Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const undone = useEditorStore.getState();
    expect(Object.keys(undone.clips).sort()).toEqual([
      'afterRange',
      'beforeRange',
      'insideRange',
      'lockedOutside',
      'overlapStart',
    ]);
    expect(undone.selection).toEqual(['beforeRange', 'insideRange', 'afterRange']);
    expect(undone.duration).toBe(35);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const redone = useEditorStore.getState();
    expect(Object.keys(redone.clips).sort()).toEqual(['insideRange', 'lockedOutside', 'overlapStart']);
    expect(redone.selection).toEqual(['insideRange']);
    expect(redone.duration).toBe(26);

    // 3. 0-match no-op when only in-range unlocked + locked outside clips remain
    const pastBefore = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeClipsOutsideRange();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBefore);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips outside In/Out range to delete');
  });

  it('conditionally renders Wave 63 actions in ToolBarOverflowMenu with unlocked counts and toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', label: 'V1 Visible', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vHidden', label: 'V2 Hidden', type: 'video', muted: false, locked: false, visible: false, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cInRangeUnmuted: makeClip({ id: 'cInRangeUnmuted', trackId: 'v1', startOnTimeline: 5, duration: 5, muted: false }),
      cOutMuted: makeClip({ id: 'cOutMuted', trackId: 'v1', startOnTimeline: 20, duration: 5, muted: true }),
      cHiddenOutUnmuted: makeClip({ id: 'cHiddenOutUnmuted', trackId: 'vHidden', startOnTimeline: 25, duration: 5, muted: false }),
      cLockedOutUnmuted: makeClip({ id: 'cLockedOutUnmuted', trackId: 'vLocked', startOnTimeline: 25, duration: 5, muted: false }),
    };
    useEditorStore.setState({ tracks, clips, inPoint: 4, outPoint: 12, selection: [] });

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

    const unmutedItem = screen.getByRole('menuitem', { name: /Select Unmuted Clips \(2\)/i });
    const visibleItem = screen.getByRole('menuitem', { name: /Select Visible-Track Clips \(2\)/i });
    const deleteOutsideItem = screen.getByRole('menuitem', { name: /Delete Clips Outside In\/Out Range \(2\)/i });

    act(() => {
      fireEvent.click(unmutedItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cInRangeUnmuted', 'cHiddenOutUnmuted']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 unmuted clips');

    act(() => {
      fireEvent.click(visibleItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cInRangeUnmuted', 'cOutMuted']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips on visible tracks');

    act(() => {
      fireEvent.click(deleteOutsideItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cInRangeUnmuted',
      'cLockedOutUnmuted',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 2 clips outside In/Out range');

    // Delete outside-range item disappears when 0 unlocked clips remain outside In/Out range
    expect(screen.queryByRole('menuitem', { name: /Delete Clips Outside In\/Out Range/i })).toBeNull();
  });

  it('renders 4 curated aria-pressed presets and polite role="status" live readouts for AudioClickRemoveTool and DitherTool', () => {
    const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/sample',
      name: 'sample.mp4',
      size: 2_000_000,
      duration: 12,
      width: 1280,
      height: 720,
    });

    // 1. AudioClickRemoveTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.AudioClickRemoveTool} />
      </MemoryRouter>,
    );

    const clickPresets = [
      'Light Voice Pops',
      'Balanced De-Click',
      'Vinyl Crackle Repair',
      'Studio Master 320k',
    ];
    for (const label of clickPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const vinylBtn = screen.getByRole('button', { name: 'Vinyl Crackle Repair' });
    fireEvent.click(vinylBtn);
    expect(vinylBtn.getAttribute('aria-pressed')).toBe('true');

    const clickStatus = screen.getByRole('status');
    expect(clickStatus.textContent).toContain('Audio Click & Pop Remover');
    expect(clickStatus.textContent).toContain('Threshold 1.5 (Aggressive)');
    expect(clickStatus.textContent).toContain('70 ms window');
    expect(clickStatus.textContent).toContain('192 kbps');
    unmount();

    // 2. DitherTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.DitherTool} />
      </MemoryRouter>,
    );

    const ditherPresets = [
      'Subtle Print Grain',
      'Classic 16-Bit Dither',
      'Chunky 8-Bit Arcade',
      '1-Bit Newspaper Lo-Fi',
    ];
    for (const label of ditherPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const lofiBtn = screen.getByRole('button', { name: '1-Bit Newspaper Lo-Fi' });
    fireEvent.click(lofiBtn);
    expect(lofiBtn.getAttribute('aria-pressed')).toBe('true');

    const ditherStatus = screen.getByRole('status');
    expect(ditherStatus.textContent).toContain('Retro Dither');
    expect(ditherStatus.textContent).toContain('2 levels (1-Bit Lo-Fi)');
    expect(ditherStatus.textContent).toContain('Grain 36');
    expect(ditherStatus.textContent).toContain('3× pixel scale');
    expect(ditherStatus.textContent).toContain('Quality CRF 18');
  });

  it('registers all 4 Wave 63 SEO guides without duplicates, reaches 432 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave63Slugs = [
      'select-unmuted-and-visible-track-clips-browser-editor',
      'delete-clips-outside-in-out-range-browser-video-editor',
      'remove-audio-clicks-pops-from-video-online-privately',
      'add-retro-dither-pixel-art-effect-to-video-online-privately',
    ];
    for (const slug of wave63Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(432);
    for (const slug of wave63Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/[4-9]\d\d static SEO\/AEO routes/);
  });
});

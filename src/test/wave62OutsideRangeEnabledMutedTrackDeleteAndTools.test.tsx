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

describe('Wave 62 (428 Routes): selectClipsOutsideRange, selectEnabledClips, removeClipsOnMutedTracks, AudioHumRemove/SolarizeTool Presets & 428 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsOutsideRange selects unlocked clips outside active In/Out range in deterministic track/start/id order, skips locked tracks, pushes no history, and no-ops when range unset or unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2After: makeClip({ id: 'v2After', trackId: 'v2', startOnTimeline: 25, duration: 5 }),
      v1BeforeB: makeClip({ id: 'v1BeforeB', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      v1BeforeA: makeClip({ id: 'v1BeforeA', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      v1OverlapStart: makeClip({ id: 'v1OverlapStart', trackId: 'v1', startOnTimeline: 8, duration: 5 }),
      v1Inside: makeClip({ id: 'v1Inside', trackId: 'v1', startOnTimeline: 12, duration: 6 }),
      v1After: makeClip({ id: 'v1After', trackId: 'v1', startOnTimeline: 22, duration: 5 }),
      lockedOutside: makeClip({ id: 'lockedOutside', trackId: 'vLocked', startOnTimeline: 0, duration: 4 }),
    };

    // 1. No-op when both inPoint and outPoint are null
    useEditorStore.setState({
      tracks,
      clips,
      inPoint: null,
      outPoint: null,
      selection: ['v1Inside'],
      past: [],
      future: [],
    });
    const noRangeCount = useEditorStore.getState().selectClipsOutsideRange();
    expect(noRangeCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Inside']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No In/Out range set');

    // 2. Active In/Out range [10, 20] selects unlocked clips completely outside [10, 20]
    useEditorStore.setState({ inPoint: 10, outPoint: 20, selection: ['v1Inside'], past: [] });
    const outsideCount = useEditorStore.getState().selectClipsOutsideRange();
    const state = useEditorStore.getState();
    expect(outsideCount).toBe(4);
    expect(state.selection).toEqual(['v1BeforeA', 'v1BeforeB', 'v1After', 'v2After']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 4 clips outside In/Out range');

    // Exact complement of selectClipsInRange on unlocked clips
    const insideCount = useEditorStore.getState().selectClipsInRange();
    expect(insideCount).toBe(2);
    expect(insideCount + outsideCount).toBe(6);

    // 3. 0-match no-op when all unlocked clips overlap the range (and only locked clip is outside)
    useEditorStore.setState({
      clips: {
        v1Inside: clips.v1Inside,
        lockedOutside: clips.lockedOutside,
      },
      inPoint: 10,
      outPoint: 20,
      selection: ['v1Inside'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsOutsideRange();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Inside']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No clips outside In/Out range on unlocked tracks');
  });

  it('selectEnabledClips selects unlocked non-bypassed clips in deterministic track/start/id order, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2Active: makeClip({ id: 'v2Active', trackId: 'v2', startOnTimeline: 0, disabled: false }),
      v1ActiveB: makeClip({ id: 'v1ActiveB', trackId: 'v1', startOnTimeline: 4 }),
      v1ActiveA: makeClip({ id: 'v1ActiveA', trackId: 'v1', startOnTimeline: 4 }),
      v1Disabled: makeClip({ id: 'v1Disabled', trackId: 'v1', startOnTimeline: 1, disabled: true }),
      v2Disabled: makeClip({ id: 'v2Disabled', trackId: 'v2', startOnTimeline: 8, disabled: true }),
      lockedActive: makeClip({ id: 'lockedActive', trackId: 'vLocked', startOnTimeline: 0, disabled: false }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1Disabled'], past: [], future: [] });

    const count = useEditorStore.getState().selectEnabledClips();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1ActiveA', 'v1ActiveB', 'v2Active']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 active (non-bypassed) clips');

    // Exact complement of selectDisabledClips on unlocked clips
    const disabledCount = useEditorStore.getState().selectDisabledClips();
    expect(disabledCount).toBe(2);
    expect(disabledCount + count).toBe(5);

    // 0-match no-op when only bypassed unlocked clips + locked active clips remain
    useEditorStore.setState({
      clips: {
        v1Disabled: clips.v1Disabled,
        lockedActive: clips.lockedActive,
      },
      selection: ['v1Disabled'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectEnabledClips();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Disabled']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No active (non-bypassed) clips on unlocked tracks');
  });

  it('removeClipsOnMutedTracks removes unlocked muted-track clips in one undoable snapshot, preserves unmuted & locked muted tracks, cleans selection, recalculates duration, and supports Undo/Redo', () => {
    const tracks: Track[] = [
      { id: 'a1', label: 'A1 Unmuted', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMuted', label: 'A2 Muted', type: 'audio', muted: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMutedLocked', label: 'A3 Muted Locked', type: 'audio', muted: true, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      unmutedClip: makeClip({ id: 'unmutedClip', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 8 }),
      mutedClipA: makeClip({ id: 'mutedClipA', trackId: 'aMuted', type: 'audio', startOnTimeline: 5, duration: 15 }),
      mutedClipB: makeClip({ id: 'mutedClipB', trackId: 'aMuted', type: 'audio', startOnTimeline: 20, duration: 10 }),
      mutedLockedClip: makeClip({ id: 'mutedLockedClip', trackId: 'aMutedLocked', type: 'audio', startOnTimeline: 0, duration: 12 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['unmutedClip', 'mutedClipA', 'mutedClipB'],
      duration: 30,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeClipsOnMutedTracks();
    const after = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(after.clips).sort()).toEqual(['mutedLockedClip', 'unmutedClip']);
    expect(after.selection).toEqual(['unmutedClip']);
    expect(after.duration).toBe(12);
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toContain('Deleted 2 muted-track clips');

    // Single-snapshot Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const undone = useEditorStore.getState();
    expect(Object.keys(undone.clips).sort()).toEqual([
      'mutedClipA',
      'mutedClipB',
      'mutedLockedClip',
      'unmutedClip',
    ]);
    expect(undone.selection).toEqual(['unmutedClip', 'mutedClipA', 'mutedClipB']);
    expect(undone.duration).toBe(30);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const redone = useEditorStore.getState();
    expect(Object.keys(redone.clips).sort()).toEqual(['mutedLockedClip', 'unmutedClip']);
    expect(redone.selection).toEqual(['unmutedClip']);
    expect(redone.duration).toBe(12);

    // 0-match no-op when only unmuted + locked muted clips remain
    const pastBefore = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeClipsOnMutedTracks();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBefore);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked muted-track clips to delete');
  });

  it('conditionally renders Wave 62 actions in ToolBarOverflowMenu with unlocked counts and toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMuted', label: 'A2 Muted', type: 'audio', muted: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aMutedLocked', label: 'A3 Muted Locked', type: 'audio', muted: true, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cInRange: makeClip({ id: 'cInRange', trackId: 'v1', startOnTimeline: 5, duration: 5, disabled: false }),
      cOutBypassed: makeClip({ id: 'cOutBypassed', trackId: 'v1', startOnTimeline: 20, duration: 5, disabled: true }),
      cMutedOut: makeClip({ id: 'cMutedOut', trackId: 'aMuted', type: 'audio', startOnTimeline: 25, duration: 5, disabled: false }),
      cMutedLocked: makeClip({ id: 'cMutedLocked', trackId: 'aMutedLocked', type: 'audio', startOnTimeline: 25, duration: 5, disabled: false }),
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

    const outsideItem = screen.getByRole('menuitem', { name: /Select Clips Outside In\/Out Range \(2\)/i });
    const activeItem = screen.getByRole('menuitem', { name: /Select Active \(Non-Bypassed\) Clips \(2\)/i });
    const deleteMutedItem = screen.getByRole('menuitem', { name: /Delete Muted-Track Clips \(1\)/i });

    act(() => {
      fireEvent.click(outsideItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cOutBypassed', 'cMutedOut']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips outside In/Out range');

    act(() => {
      fireEvent.click(activeItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cInRange', 'cMutedOut']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 active (non-bypassed) clips');

    act(() => {
      fireEvent.click(deleteMutedItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cInRange',
      'cMutedLocked',
      'cOutBypassed',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 muted-track clip');

    // Muted-track delete item disappears when 0 unlocked muted-track clips remain
    expect(screen.queryByRole('menuitem', { name: /Delete Muted-Track Clips/i })).toBeNull();
  });

  it('renders 4 curated aria-pressed presets and polite role="status" live readouts for AudioHumRemoveTool and SolarizeTool', () => {
    const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/sample',
      name: 'sample.mp4',
      size: 2_000_000,
      duration: 12,
      width: 1280,
      height: 720,
    });

    // 1. AudioHumRemoveTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.AudioHumRemoveTool} />
      </MemoryRouter>,
    );

    const humPresets = [
      '60 Hz Full Notch',
      '50 Hz Full Notch',
      '60 Hz Fundamental Only',
      '50 Hz Studio 320k',
    ];
    for (const label of humPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const studioBtn = screen.getByRole('button', { name: '50 Hz Studio 320k' });
    fireEvent.click(studioBtn);
    expect(studioBtn.getAttribute('aria-pressed')).toBe('true');

    const humStatus = screen.getByRole('status');
    expect(humStatus.textContent).toContain('Audio Hum Remover');
    expect(humStatus.textContent).toContain('50 Hz (EU/Asia)');
    expect(humStatus.textContent).toContain('Notch + 2nd & 3rd Harmonics');
    expect(humStatus.textContent).toContain('320 kbps');
    unmount();

    // 2. SolarizeTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.SolarizeTool} />
      </MemoryRouter>,
    );

    const solarizePresets = [
      'Subtle Highlight Invert',
      'Classic Sabattier',
      'Neon Acid Pop',
      'Deep Shadow Flip',
    ];
    for (const label of solarizePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const deepBtn = screen.getByRole('button', { name: 'Deep Shadow Flip' });
    fireEvent.click(deepBtn);
    expect(deepBtn.getAttribute('aria-pressed')).toBe('true');

    const solarizeStatus = screen.getByRole('status');
    expect(solarizeStatus.textContent).toContain('Solarize');
    expect(solarizeStatus.textContent).toContain('Threshold 64 (Deep Inversion)');
    expect(solarizeStatus.textContent).toContain('Saturation 1.5×');
    expect(solarizeStatus.textContent).toContain('Quality CRF 18');
  });

  it('registers all 4 Wave 62 SEO guides without duplicates, reaches 428 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave62Slugs = [
      'select-clips-outside-in-out-range-and-active-clips-browser-editor',
      'delete-muted-track-clips-browser-video-editor',
      'remove-50hz-60hz-audio-hum-from-video-online-privately',
      'add-solarize-sabattier-effect-to-video-online-privately',
    ];
    for (const slug of wave62Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(428);
    for (const slug of wave62Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/[4-9]\d\d static SEO\/AEO routes/);
  });
});

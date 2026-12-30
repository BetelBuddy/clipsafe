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

describe('Wave 61 (424 Routes): selectClipsWithoutAudioFades, selectClipsAtDefaultVolume, removeClipsOnHiddenTracks, UpscaleAi/EmbossTool Presets & 424 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithoutAudioFades selects unlocked clips with fadeIn/fadeOut <= 0.005 in deterministic track/start/id order, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2Plain: makeClip({ id: 'v2Plain', trackId: 'v2', startOnTimeline: 0, fadeIn: 0, fadeOut: 0 }),
      v1PlainB: makeClip({ id: 'v1PlainB', trackId: 'v1', startOnTimeline: 2, fadeIn: 0.004, fadeOut: 0.005 }),
      v1PlainA: makeClip({ id: 'v1PlainA', trackId: 'v1', startOnTimeline: 2 }),
      v1FadeIn: makeClip({ id: 'v1FadeIn', trackId: 'v1', startOnTimeline: 0, fadeIn: 0.5, fadeOut: 0 }),
      v1FadeOut: makeClip({ id: 'v1FadeOut', trackId: 'v1', startOnTimeline: 6, fadeIn: 0, fadeOut: 0.25 }),
      lockedPlain: makeClip({ id: 'lockedPlain', trackId: 'vLocked', startOnTimeline: 0, fadeIn: 0, fadeOut: 0 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1FadeIn'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithoutAudioFades();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1PlainA', 'v1PlainB', 'v2Plain']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 clips without audio fades');

    // Exact complement of selectClipsWithAudioFades on unlocked clips
    const withCount = useEditorStore.getState().selectClipsWithAudioFades();
    expect(withCount).toBe(2);
    expect(withCount + count).toBe(5);

    // 0-match no-op when only faded unlocked clips + locked plain clips exist
    useEditorStore.setState({
      clips: {
        v1FadeIn: clips.v1FadeIn,
        lockedPlain: clips.lockedPlain,
      },
      selection: ['v1FadeIn'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsWithoutAudioFades();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1FadeIn']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No clips without audio fades on unlocked tracks');
  });

  it('selectClipsAtDefaultVolume matches |volume - 1| <= 0.005, skips locked tracks, sorts deterministically, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a2', label: 'A2', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aLocked', label: 'A3 Locked', type: 'audio', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      a2Default: makeClip({ id: 'a2Default', trackId: 'a2', type: 'audio', startOnTimeline: 0, volume: 1 }),
      a1Tolerance: makeClip({ id: 'a1Tolerance', trackId: 'a1', type: 'audio', startOnTimeline: 3, volume: 1.004 }),
      a1Exact: makeClip({ id: 'a1Exact', trackId: 'a1', type: 'audio', startOnTimeline: 1, volume: 0.996 }),
      a1Boosted: makeClip({ id: 'a1Boosted', trackId: 'a1', type: 'audio', startOnTimeline: 5, volume: 1.5 }),
      a1Ducked: makeClip({ id: 'a1Ducked', trackId: 'a1', type: 'audio', startOnTimeline: 8, volume: 0.4 }),
      lockedDefault: makeClip({ id: 'lockedDefault', trackId: 'aLocked', type: 'audio', startOnTimeline: 0, volume: 1 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['a1Boosted'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsAtDefaultVolume();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['a1Exact', 'a1Tolerance', 'a2Default']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 default-volume clips');

    // Exact complement of selectClipsWithModifiedVolume on unlocked clips
    const modCount = useEditorStore.getState().selectClipsWithModifiedVolume();
    expect(modCount).toBe(2);
    expect(modCount + count).toBe(5);

    // 0-match no-op when only modified-volume unlocked clips + locked default-volume clips remain
    useEditorStore.setState({
      clips: {
        a1Boosted: clips.a1Boosted,
        lockedDefault: clips.lockedDefault,
      },
      selection: ['a1Boosted'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsAtDefaultVolume();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['a1Boosted']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No default-volume clips on unlocked tracks');
  });

  it('removeClipsOnHiddenTracks removes unlocked hidden-track clips in one undoable snapshot, preserves visible & locked hidden tracks, cleans selection, recalculates duration, and supports Undo/Redo', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1 Visible', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vHidden', label: 'V2 Hidden', type: 'video', muted: false, locked: false, visible: false, volume: 1, height: 64 },
      { id: 'vHiddenLocked', label: 'V3 Hidden Locked', type: 'video', muted: false, locked: true, visible: false, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      visibleClip: makeClip({ id: 'visibleClip', trackId: 'v1', startOnTimeline: 0, duration: 8 }),
      hiddenClipA: makeClip({ id: 'hiddenClipA', trackId: 'vHidden', startOnTimeline: 5, duration: 15 }),
      hiddenClipB: makeClip({ id: 'hiddenClipB', trackId: 'vHidden', startOnTimeline: 20, duration: 10 }),
      hiddenLockedClip: makeClip({ id: 'hiddenLockedClip', trackId: 'vHiddenLocked', startOnTimeline: 0, duration: 12 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['visibleClip', 'hiddenClipA', 'hiddenClipB'],
      duration: 30,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeClipsOnHiddenTracks();
    const after = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(after.clips).sort()).toEqual(['hiddenLockedClip', 'visibleClip']);
    expect(after.selection).toEqual(['visibleClip']);
    expect(after.duration).toBe(12);
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toContain('Deleted 2 hidden-track clips');

    // Single-snapshot Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const undone = useEditorStore.getState();
    expect(Object.keys(undone.clips).sort()).toEqual([
      'hiddenClipA',
      'hiddenClipB',
      'hiddenLockedClip',
      'visibleClip',
    ]);
    expect(undone.selection).toEqual(['visibleClip', 'hiddenClipA', 'hiddenClipB']);
    expect(undone.duration).toBe(30);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const redone = useEditorStore.getState();
    expect(Object.keys(redone.clips).sort()).toEqual(['hiddenLockedClip', 'visibleClip']);
    expect(redone.selection).toEqual(['visibleClip']);
    expect(redone.duration).toBe(12);

    // 0-match no-op when only visible + locked hidden clips exist
    const pastBefore = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeClipsOnHiddenTracks();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBefore);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked hidden-track clips to delete');
  });

  it('conditionally renders Wave 61 actions in ToolBarOverflowMenu with unlocked counts and toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vHidden', label: 'V2 Hidden', type: 'video', muted: false, locked: false, visible: false, volume: 1, height: 64 },
      { id: 'vHiddenLocked', label: 'V3 Hidden Locked', type: 'video', muted: false, locked: true, visible: false, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cPlain: makeClip({ id: 'cPlain', trackId: 'v1', startOnTimeline: 0, volume: 1, fadeIn: 0, fadeOut: 0 }),
      cFadedMod: makeClip({ id: 'cFadedMod', trackId: 'v1', startOnTimeline: 10, volume: 0.5, fadeIn: 1, fadeOut: 0 }),
      cHidden: makeClip({ id: 'cHidden', trackId: 'vHidden', startOnTimeline: 0, volume: 1, fadeIn: 0, fadeOut: 0 }),
      cHiddenLocked: makeClip({ id: 'cHiddenLocked', trackId: 'vHiddenLocked', startOnTimeline: 0, volume: 1, fadeIn: 0, fadeOut: 0 }),
    };
    useEditorStore.setState({ tracks, clips, selection: [] });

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

    const noFadeItem = screen.getByRole('menuitem', { name: /Select Clips Without Audio Fades \(2\)/i });
    const defaultVolItem = screen.getByRole('menuitem', { name: /Select Default-Volume Clips \(2\)/i });
    const deleteHiddenItem = screen.getByRole('menuitem', { name: /Delete Hidden-Track Clips \(1\)/i });

    act(() => {
      fireEvent.click(noFadeItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cPlain', 'cHidden']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips without audio fades');

    act(() => {
      fireEvent.click(defaultVolItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cPlain', 'cHidden']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 default-volume clips');

    act(() => {
      fireEvent.click(deleteHiddenItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cFadedMod',
      'cHiddenLocked',
      'cPlain',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 hidden-track clip');

    // Hidden-track delete item disappears when 0 unlocked hidden-track clips remain
    expect(screen.queryByRole('menuitem', { name: /Delete Hidden-Track Clips/i })).toBeNull();
  });

  it('renders 4 curated aria-pressed presets and polite role="status" live readouts for UpscaleAiTool and EmbossTool', () => {
    const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/sample',
      name: 'sample.mp4',
      size: 2_000_000,
      duration: 12,
      width: 1280,
      height: 720,
    });

    // 1. UpscaleAiTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.UpscaleAiTool} />
      </MemoryRouter>,
    );

    const upscalePresets = [
      'Subtle 1.5× Clean',
      'Balanced 2× HD',
      'Crisp 2× Detail',
      'Rescue Noisy 2×',
    ];
    for (const label of upscalePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const rescueBtn = screen.getByRole('button', { name: 'Rescue Noisy 2×' });
    fireEvent.click(rescueBtn);
    expect(rescueBtn.getAttribute('aria-pressed')).toBe('true');

    const upscaleStatus = screen.getByRole('status');
    expect(upscaleStatus.textContent).toContain('Sharpened Upscale');
    expect(upscaleStatus.textContent).toContain('2× Lanczos');
    expect(upscaleStatus.textContent).toContain('Detail 1.1');
    expect(upscaleStatus.textContent).toContain('Denoise 5.5');
    expect(upscaleStatus.textContent).toContain('Quality CRF 19');
    unmount();

    // 2. EmbossTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.EmbossTool} />
      </MemoryRouter>,
    );

    const embossPresets = [
      'Subtle Color Relief',
      'Classic 3D Emboss',
      'Stone Carving B&W',
      'Deep Sculpted B&W',
    ];
    for (const label of embossPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const deepBtn = screen.getByRole('button', { name: 'Deep Sculpted B&W' });
    fireEvent.click(deepBtn);
    expect(deepBtn.getAttribute('aria-pressed')).toBe('true');

    const embossStatus = screen.getByRole('status');
    expect(embossStatus.textContent).toContain('Emboss Relief');
    expect(embossStatus.textContent).toContain('Deep Sculpted');
    expect(embossStatus.textContent).toContain('Grayscale Stone');
    expect(embossStatus.textContent).toContain('Quality CRF 18');
  });

  it('registers all 4 Wave 61 SEO guides without duplicates, reaches 424 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave61Slugs = [
      'select-clips-without-audio-fades-and-default-volume-browser-editor',
      'delete-hidden-track-clips-browser-video-editor',
      'upscale-low-res-video-lanczos-sharpen-online-privately',
      'add-3d-emboss-relief-effect-to-video-online-privately',
    ];
    for (const slug of wave61Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(424);
    for (const slug of wave61Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/[4-9]\d\d static SEO\/AEO routes/);
  });
});

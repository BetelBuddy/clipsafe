import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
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
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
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

describe('Wave 41: clearAllTransitions, resetAllClipTransforms, selectClipsWithFilters, AudioDelay/Fade Presets & 344 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clearAllTransitions clears transitions on unlocked clips in one undo snapshot, skips locked tracks, no-ops when none exist, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cIn: makeClip({
        id: 'cIn',
        trackId: 'v1',
        startOnTimeline: 0,
        transitionIn: 'fade',
        transitionDuration: 0.8,
      }),
      cOut: makeClip({
        id: 'cOut',
        trackId: 'v1',
        startOnTimeline: 10,
        transitionOut: 'wipeleft',
        transitionDuration: 0.5,
      }),
      cClean: makeClip({ id: 'cClean', trackId: 'v1', startOnTimeline: 20 }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        startOnTimeline: 0,
        transitionIn: 'dissolve',
        transitionOut: 'fade',
        transitionDuration: 1.0,
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cIn'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const cleared = useEditorStore.getState().clearAllTransitions();
    expect(cleared).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cIn.transitionIn).toBeUndefined();
    expect(state.clips.cIn.transitionOut).toBeUndefined();
    expect(state.clips.cIn.transitionDuration).toBeUndefined();
    expect(state.clips.cOut.transitionIn).toBeUndefined();
    expect(state.clips.cOut.transitionOut).toBeUndefined();
    expect(state.clips.cOut.transitionDuration).toBeUndefined();
    // Locked track clip preserves its transitions
    expect(state.clips.cLocked.transitionIn).toBe('dissolve');
    expect(state.clips.cLocked.transitionOut).toBe('fade');
    expect(state.clips.cLocked.transitionDuration).toBe(1.0);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Cleared transitions from 2 clips');

    // No-op when no unlocked clips have transitions (undo stack untouched)
    expect(useEditorStore.getState().clearAllTransitions()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores transitions in one step; Redo clears them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cIn.transitionIn).toBe('fade');
    expect(useEditorStore.getState().clips.cOut.transitionOut).toBe('wipeleft');

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cIn.transitionIn).toBeUndefined();
    expect(useEditorStore.getState().clips.cOut.transitionOut).toBeUndefined();
  });

  it('resetAllClipTransforms resets non-default transforms and opacity on unlocked clips in one undo snapshot, skips locked tracks, and no-ops when already default', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cScaled: makeClip({
        id: 'cScaled',
        trackId: 'v1',
        startOnTimeline: 0,
        transform: { x: 12, y: -8, scale: 1.4, rotation: 90, flipH: true, flipV: false },
        opacity: 0.85,
      }),
      cOpacityOnly: makeClip({
        id: 'cOpacityOnly',
        trackId: 'v1',
        startOnTimeline: 10,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        opacity: 0.5,
      }),
      cDefault: makeClip({
        id: 'cDefault',
        trackId: 'v1',
        startOnTimeline: 20,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        opacity: 1,
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        startOnTimeline: 0,
        transform: { x: 25, y: 10, scale: 0.5, rotation: 180, flipH: false, flipV: true },
        opacity: 0.6,
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cScaled'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipTransforms();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cScaled.transform).toEqual(DEFAULT_CLIP_TRANSFORM);
    expect(state.clips.cScaled.opacity).toBe(1);
    expect(state.clips.cOpacityOnly.transform).toEqual(DEFAULT_CLIP_TRANSFORM);
    expect(state.clips.cOpacityOnly.opacity).toBe(1);
    // Locked track clip keeps its modified transform and opacity
    expect(state.clips.cLocked.transform).toEqual({
      x: 25,
      y: 10,
      scale: 0.5,
      rotation: 180,
      flipH: false,
      flipV: true,
    });
    expect(state.clips.cLocked.opacity).toBe(0.6);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset transforms on 2 clips');

    // No-op when all unlocked clips are already default
    expect(useEditorStore.getState().resetAllClipTransforms()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores prior transforms/opacity in one step; Redo resets them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cScaled.transform?.scale).toBe(1.4);
    expect(useEditorStore.getState().clips.cOpacityOnly.opacity).toBe(0.5);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cScaled.transform).toEqual(DEFAULT_CLIP_TRANSFORM);
    expect(useEditorStore.getState().clips.cOpacityOnly.opacity).toBe(1);
  });

  it('selectClipsWithFilters selects unlocked filtered clips chronologically without pushing undo history and skips locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const sampleFilter = { id: 'f1', type: 'blur', params: { sigma: 4 } };
    const clips: Record<string, Clip> = {
      cLate: makeClip({ id: 'cLate', trackId: 'v1', startOnTimeline: 20, filters: [sampleFilter] }),
      cTieV2: makeClip({ id: 'cTieV2', trackId: 'v2', startOnTimeline: 5, filters: [sampleFilter] }),
      cTieV1: makeClip({ id: 'cTieV1', trackId: 'v1', startOnTimeline: 5, filters: [sampleFilter] }),
      cUnfiltered: makeClip({ id: 'cUnfiltered', trackId: 'v1', startOnTimeline: 0, filters: [] }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 1, filters: [sampleFilter] }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cUnfiltered'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithFilters();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['cTieV1', 'cTieV2', 'cLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with filters');

    // No-op when no unlocked clips have filters
    useEditorStore.setState({
      clips: {
        cUnfiltered: makeClip({ id: 'cUnfiltered', trackId: 'v1', startOnTimeline: 0, filters: [] }),
        cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 1, filters: [sampleFilter] }),
      },
      selection: ['cUnfiltered'],
    });
    expect(useEditorStore.getState().selectClipsWithFilters()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cUnfiltered']);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('ToolBarOverflowMenu conditionally renders Clear All Transitions, Reset All Clip Transforms, and Select Clips with Filters only when matching unlocked clips exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const sampleFilter = { id: 'f1', type: 'sepia', params: { intensity: 0.8 } };
    const clips: Record<string, Clip> = {
      cActive: makeClip({
        id: 'cActive',
        trackId: 'v1',
        transitionIn: 'fade',
        transitionDuration: 0.5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.25 },
        filters: [sampleFilter],
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        transitionOut: 'dissolve',
        transitionDuration: 0.5,
        opacity: 0.5,
        filters: [sampleFilter],
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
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

    const selectFiltersItem = screen.getByText('Select Clips with Filters');
    const clearTransitionsItem = screen.getByText('Clear All Transitions');
    const resetTransformsItem = screen.getByText('Reset All Clip Transforms');
    expect(selectFiltersItem).toBeTruthy();
    expect(clearTransitionsItem).toBeTruthy();
    expect(resetTransformsItem).toBeTruthy();

    fireEvent.click(selectFiltersItem);
    expect(useEditorStore.getState().selection).toEqual(['cActive']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(clearTransitionsItem);
    expect(useEditorStore.getState().clips.cActive.transitionIn).toBeUndefined();
    expect(useEditorStore.getState().clips.cLocked.transitionOut).toBe('dissolve');

    fireEvent.click(resetTransformsItem);
    expect(useEditorStore.getState().clips.cActive.transform).toEqual(DEFAULT_CLIP_TRANSFORM);
    expect(useEditorStore.getState().clips.cLocked.opacity).toBe(0.5);

    act(() => {
      useEditorStore.getState().clearAllClipFilters();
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

    // Locked-only clips must not keep any of the three conditional items visible
    expect(screen.queryByText('Select Clips with Filters')).toBeNull();
    expect(screen.queryByText('Clear All Transitions')).toBeNull();
    expect(screen.queryByText('Reset All Clip Transforms')).toBeNull();
  });

  it('AudioDelayTool and FadeTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 344-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.AudioDelayTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.AudioDelayTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.FadeTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.FadeTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'interview.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/interview',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'interview.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.AudioDelayTool} />
      </MemoryRouter>,
    );

    const bluetoothBtn = screen.getByRole('button', { name: 'Bluetooth Sync (-200 ms)' });
    expect(bluetoothBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bluetoothBtn);
    expect(bluetoothBtn.getAttribute('aria-pressed')).toBe('true');

    const delayStatus = screen.getByTestId('tool-live-status');
    expect(delayStatus.getAttribute('role')).toBe('status');
    expect(delayStatus.textContent).toContain('-200 ms');
    expect(delayStatus.textContent).toContain('Advance Audio');
    expect(delayStatus.textContent).toContain('Bluetooth / Wireless Sync');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.FadeTool} />
      </MemoryRouter>,
    );

    const whiteFlashBtn = screen.getByRole('button', { name: 'White Flash (1.0s)' });
    expect(whiteFlashBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(whiteFlashBtn);
    expect(whiteFlashBtn.getAttribute('aria-pressed')).toBe('true');

    const fadeStatus = screen.getByTestId('tool-live-status');
    expect(fadeStatus.getAttribute('role')).toBe('status');
    expect(fadeStatus.textContent).toContain('Fade In & Out');
    expect(fadeStatus.textContent).toContain('1.0s');
    expect(fadeStatus.textContent).toContain('Color: White');
    expect(fadeStatus.textContent).toContain('Audio Synced');
    expect(fadeStatus.textContent).toContain('Clip: 24.0s');

    // Verify 344-route sitemap & 4 new Wave 41 guide slugs
    const newSlugs = [
      'clear-all-transitions-and-reset-transforms-browser-video-editor',
      'select-clips-with-filters-in-browser-video-editor',
      'fix-audio-video-sync-delay-in-video-online-privately',
      'add-fade-in-and-fade-out-to-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(344);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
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
    ...overrides,
  };
}

describe('Wave 39: clearAllClipFilters, unmuteAllClips, Quick Fade In/Out Presets, TrebleBoost/BlackWhite Presets & 336-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clearAllClipFilters clears filters on unlocked tracks in one undo snapshot, skips locked tracks, no-ops when none exist, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cBlur: makeClip({
        id: 'cBlur',
        trackId: 'v1',
        startOnTimeline: 0,
        filters: [{ id: 'f1', type: 'blur', label: 'Blur', params: { intensity: 5 } }],
      }),
      cSepia: makeClip({
        id: 'cSepia',
        trackId: 'v1',
        startOnTimeline: 10,
        filters: [
          { id: 'f2', type: 'sepia', label: 'Sepia', params: {} },
          { id: 'f3', type: 'vignette', label: 'Vignette', params: { intensity: 0.5 } },
        ],
      }),
      cClean: makeClip({ id: 'cClean', trackId: 'v1', startOnTimeline: 20, filters: [] }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        startOnTimeline: 0,
        filters: [{ id: 'f4', type: 'grayscale', label: 'Black & White', params: {} }],
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cBlur'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const cleared = useEditorStore.getState().clearAllClipFilters();
    expect(cleared).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cBlur.filters).toEqual([]);
    expect(state.clips.cSepia.filters).toEqual([]);
    expect(state.clips.cClean.filters).toEqual([]);
    // Locked track clip remains untouched
    expect(state.clips.cLocked.filters).toHaveLength(1);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Cleared filters on 2 clips');

    // No-op when no unlocked clip has filters (no extra history entry)
    expect(useEditorStore.getState().clearAllClipFilters()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores prior filters in one step; Redo clears them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cBlur.filters).toHaveLength(1);
    expect(useEditorStore.getState().clips.cSepia.filters).toHaveLength(2);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cBlur.filters).toEqual([]);
    expect(useEditorStore.getState().clips.cSepia.filters).toEqual([]);
  });

  it('unmuteAllClips unmutes only unlocked muted clips in one undo snapshot, skips locked tracks, no-ops when none exist, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1 Locked', muted: false, locked: true, height: 48 },
    ];
    const clips: Record<string, Clip> = {
      cMuted1: makeClip({ id: 'cMuted1', trackId: 'v1', startOnTimeline: 0, muted: true }),
      cMuted2: makeClip({ id: 'cMuted2', trackId: 'v1', startOnTimeline: 10, muted: true }),
      cAudible: makeClip({ id: 'cAudible', trackId: 'v1', startOnTimeline: 20, muted: false }),
      cLockedMuted: makeClip({ id: 'cLockedMuted', trackId: 'a1', type: 'audio', startOnTimeline: 0, muted: true }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cMuted1'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const unmuted = useEditorStore.getState().unmuteAllClips();
    expect(unmuted).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cMuted1.muted).toBe(false);
    expect(state.clips.cMuted2.muted).toBe(false);
    expect(state.clips.cAudible.muted).toBe(false);
    // Locked track clip remains muted
    expect(state.clips.cLockedMuted.muted).toBe(true);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Unmuted 2 clips');

    // No-op when no unlocked muted clips remain
    expect(useEditorStore.getState().unmuteAllClips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores muted state; Redo unmutes again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cMuted1.muted).toBe(true);
    expect(useEditorStore.getState().clips.cMuted2.muted).toBe(true);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cMuted1.muted).toBe(false);
    expect(useEditorStore.getState().clips.cMuted2.muted).toBe(false);
  });

  it('ToolBarOverflowMenu conditionally shows Clear All Clip Filters and Unmute All Clips and invokes store actions', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cFilteredMuted: makeClip({
        id: 'cFilteredMuted',
        trackId: 'v1',
        muted: true,
        filters: [{ id: 'f1', type: 'blur', label: 'Blur', params: { intensity: 4 } }],
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        muted: true,
        filters: [{ id: 'f2', type: 'sepia', label: 'Sepia', params: {} }],
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cFilteredMuted'],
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

    const clearFiltersItem = screen.getByText('Clear All Clip Filters');
    const unmuteClipsItem = screen.getByText('Unmute All Clips');
    expect(clearFiltersItem).toBeTruthy();
    expect(unmuteClipsItem).toBeTruthy();

    fireEvent.click(clearFiltersItem);
    expect(useEditorStore.getState().clips.cFilteredMuted.filters).toEqual([]);
    expect(useEditorStore.getState().clips.cLocked.filters).toHaveLength(1);

    fireEvent.click(unmuteClipsItem);
    expect(useEditorStore.getState().clips.cFilteredMuted.muted).toBe(false);
    expect(useEditorStore.getState().clips.cLocked.muted).toBe(true);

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

    // Locked-only filtered/muted clips must not show the conditional items
    expect(screen.queryByText('Clear All Clip Filters')).toBeNull();
    expect(screen.queryByText('Unmute All Clips')).toBeNull();
  });

  it('PropertiesPanel renders accessible Quick Fade In / Fade Out presets (0s, 0.5s, 1s, 2s), clamps to duration / 2, records single undo snapshots, and respects locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLong: makeClip({ id: 'cLong', trackId: 'v1', duration: 10, fadeIn: 0, fadeOut: 0 }),
      cShort: makeClip({ id: 'cShort', trackId: 'v1', duration: 1.6, fadeIn: 0, fadeOut: 0 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', duration: 10, fadeIn: 0, fadeOut: 0 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cLong'],
      past: [],
      future: [],
    });

    const { rerender } = render(<PropertiesPanel />);
    const fadePresets = [0, 0.5, 1, 2] as const;
    for (const preset of fadePresets) {
      expect(screen.getByTestId(`fade-in-preset-${preset}`)).toBeTruthy();
      expect(screen.getByTestId(`fade-out-preset-${preset}`)).toBeTruthy();
    }

    expect(screen.getByTestId('fade-in-preset-0').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('fade-out-preset-0').getAttribute('aria-pressed')).toBe('true');

    // Click 1s Fade In and 2s Fade Out on a 10s clip -> exact values, 1 undo snapshot each
    fireEvent.click(screen.getByTestId('fade-in-preset-1'));
    expect(useEditorStore.getState().clips.cLong.fadeIn).toBe(1);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(screen.getByTestId('fade-in-preset-1').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('fade-out-preset-2'));
    expect(useEditorStore.getState().clips.cLong.fadeOut).toBe(2);
    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(screen.getByTestId('fade-out-preset-2').getAttribute('aria-pressed')).toBe('true');

    // Short 1.6s clip clamps 2s preset to duration / 2 = 0.8s
    act(() => {
      useEditorStore.setState({ selection: ['cShort'] });
    });
    rerender(<PropertiesPanel />);
    fireEvent.click(screen.getByTestId('fade-in-preset-2'));
    expect(useEditorStore.getState().clips.cShort.fadeIn).toBe(0.8);
    fireEvent.click(screen.getByTestId('fade-out-preset-1'));
    expect(useEditorStore.getState().clips.cShort.fadeOut).toBe(0.8);

    // Locked track disables all Quick Fade In / Fade Out preset buttons
    act(() => {
      useEditorStore.setState({ selection: ['cLocked'] });
    });
    rerender(<PropertiesPanel />);
    for (const preset of fadePresets) {
      expect((screen.getByTestId(`fade-in-preset-${preset}`) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByTestId(`fade-out-preset-${preset}`) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('TrebleBoostTool and BlackWhiteTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 336-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.TrebleBoostTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.TrebleBoostTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.BlackWhiteTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.BlackWhiteTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'podcast.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/podcast',
      duration: 20,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'podcast.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.TrebleBoostTool} />
      </MemoryRouter>,
    );

    const podcastClarityBtn = screen.getByRole('button', { name: 'Podcast Clarity (+4 dB)' });
    expect(podcastClarityBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(podcastClarityBtn);
    expect(podcastClarityBtn.getAttribute('aria-pressed')).toBe('true');

    const trebleStatus = screen.getByTestId('tool-live-status');
    expect(trebleStatus.getAttribute('role')).toBe('status');
    expect(trebleStatus.textContent).toContain('+4 dB');
    expect(trebleStatus.textContent).toContain('4.50 kHz');
    expect(trebleStatus.textContent).toContain('Podcast Clarity');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.BlackWhiteTool} />
      </MemoryRouter>,
    );

    const noirBtn = screen.getByRole('button', { name: 'Noir High Contrast' });
    expect(noirBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(noirBtn);
    expect(noirBtn.getAttribute('aria-pressed')).toBe('true');

    const bwStatus = screen.getByTestId('tool-live-status');
    expect(bwStatus.getAttribute('role')).toBe('status');
    expect(bwStatus.textContent).toContain('Monochrome (Noir High Contrast)');
    expect(bwStatus.textContent).toContain('Contrast: 1.55×');
    expect(bwStatus.textContent).toContain('Grain: 12');

    // Verify 336-route sitemap & 4 new Wave 39 guide slugs
    const newSlugs = [
      'clear-all-clip-filters-and-unmute-all-clips-browser-editor',
      'quick-fade-in-and-fade-out-presets-browser-video-editor',
      'boost-treble-and-vocal-clarity-in-video-audio-online-privately',
      'convert-video-to-black-and-white-monochrome-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(336);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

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

describe('Wave 43: selectClipsWithTransitions, selectClipsWithModifiedSpeed, closeAllGapsAllTracks, AudioVisualizer/FilmGrain Presets & 352 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithTransitions selects unlocked clips with active transitionIn/transitionOut chronologically, skips locked tracks and "none", without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLateOut: makeClip({ id: 'cLateOut', trackId: 'v1', startOnTimeline: 20, transitionOut: 'wipeleft' }),
      cTieV2: makeClip({ id: 'cTieV2', trackId: 'v2', startOnTimeline: 5, transitionIn: 'fade' }),
      cTieV1: makeClip({ id: 'cTieV1', trackId: 'v1', startOnTimeline: 5, transitionIn: 'dissolve' }),
      cNone: makeClip({ id: 'cNone', trackId: 'v1', startOnTimeline: 0, transitionIn: 'none', transitionOut: '' }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 1, transitionIn: 'fade' }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cNone'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithTransitions();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['cTieV1', 'cTieV2', 'cLateOut']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with transitions');

    // No-op when only locked or 'none' transitions exist
    useEditorStore.setState({
      clips: {
        cNone: makeClip({ id: 'cNone', trackId: 'v1', startOnTimeline: 0, transitionIn: 'none' }),
        cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 1, transitionIn: 'fade' }),
      },
      selection: ['cNone'],
    });
    expect(useEditorStore.getState().selectClipsWithTransitions()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cNone']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No clips with transitions on unlocked tracks');
  });

  it('selectClipsWithModifiedSpeed selects unlocked speed-adjusted clips chronologically without pushing undo history and skips locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cFastLate: makeClip({ id: 'cFastLate', trackId: 'v1', startOnTimeline: 15, speed: 2.0 }),
      cTieA1: makeClip({ id: 'cTieA1', trackId: 'a1', type: 'audio', startOnTimeline: 4, speed: 0.5 }),
      cTieV1: makeClip({ id: 'cTieV1', trackId: 'v1', startOnTimeline: 4, speed: 1.5 }),
      cNormal: makeClip({ id: 'cNormal', trackId: 'v1', startOnTimeline: 0, speed: 1.0 }),
      cLockedSlow: makeClip({ id: 'cLockedSlow', trackId: 'v2', startOnTimeline: 2, speed: 0.25 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cNormal'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithModifiedSpeed();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['cTieV1', 'cTieA1', 'cFastLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 speed-adjusted clips');

    // No-op when no unlocked clips have modified speed
    useEditorStore.setState({
      clips: {
        cNormal: makeClip({ id: 'cNormal', trackId: 'v1', startOnTimeline: 0, speed: 1.0 }),
        cLockedSlow: makeClip({ id: 'cLockedSlow', trackId: 'v2', startOnTimeline: 2, speed: 0.5 }),
      },
      selection: ['cNormal'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedSpeed()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cNormal']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No speed-adjusted clips on unlocked tracks');
  });

  it('closeAllGapsAllTracks compacts every unlocked track in one undo snapshot, skips locked tracks, recalculates duration, no-ops when flush, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v1a: makeClip({ id: 'v1a', trackId: 'v1', startOnTimeline: 2, duration: 5 }),
      v1b: makeClip({ id: 'v1b', trackId: 'v1', startOnTimeline: 12, duration: 6 }),
      a1a: makeClip({ id: 'a1a', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 4 }),
      a1b: makeClip({ id: 'a1b', trackId: 'a1', type: 'audio', startOnTimeline: 9, duration: 4 }),
      v2Locked: makeClip({ id: 'v2Locked', trackId: 'v2', startOnTimeline: 10, duration: 5 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      duration: 25,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const shifted = useEditorStore.getState().closeAllGapsAllTracks();
    expect(shifted).toBe(3);

    const state = useEditorStore.getState();
    expect(state.clips.v1a.startOnTimeline).toBe(0);
    expect(state.clips.v1b.startOnTimeline).toBe(5);
    expect(state.clips.a1a.startOnTimeline).toBe(0);
    expect(state.clips.a1b.startOnTimeline).toBe(4);
    // Locked track clip stays untouched
    expect(state.clips.v2Locked.startOnTimeline).toBe(10);
    // Duration recalculated to maxEnd (locked clip ends at 15)
    expect(state.duration).toBe(15);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Closed gaps across 2 unlocked tracks');

    // No-op when unlocked tracks are already packed flush (undo stack untouched)
    expect(useEditorStore.getState().closeAllGapsAllTracks()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores all gaps in one step; Redo closes them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.v1a.startOnTimeline).toBe(2);
    expect(useEditorStore.getState().clips.v1b.startOnTimeline).toBe(12);
    expect(useEditorStore.getState().clips.a1b.startOnTimeline).toBe(9);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.v1a.startOnTimeline).toBe(0);
    expect(useEditorStore.getState().clips.v1b.startOnTimeline).toBe(5);
    expect(useEditorStore.getState().clips.a1b.startOnTimeline).toBe(4);
  });

  it('ToolBarOverflowMenu conditionally renders Select Clips with Transitions, Select Speed-Adjusted Clips, and Close All Timeline Gaps only when matching unlocked clips/gaps exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cActive: makeClip({
        id: 'cActive',
        trackId: 'v1',
        startOnTimeline: 3,
        duration: 5,
        speed: 1.5,
        transitionIn: 'fade',
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        startOnTimeline: 4,
        duration: 5,
        speed: 2.0,
        transitionOut: 'dissolve',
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

    const selectTransitionsItem = screen.getByText('Select Clips with Transitions');
    const selectSpeedItem = screen.getByText('Select Speed-Adjusted Clips');
    const closeAllGapsItem = screen.getByText('Close All Timeline Gaps');
    expect(selectTransitionsItem).toBeTruthy();
    expect(selectSpeedItem).toBeTruthy();
    expect(closeAllGapsItem).toBeTruthy();

    fireEvent.click(selectTransitionsItem);
    expect(useEditorStore.getState().selection).toEqual(['cActive']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectSpeedItem);
    expect(useEditorStore.getState().selection).toEqual(['cActive']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(closeAllGapsItem);
    expect(useEditorStore.getState().clips.cActive.startOnTimeline).toBe(0);
    expect(useEditorStore.getState().clips.cLocked.startOnTimeline).toBe(4);

    // Clear unlocked transition & speed so only locked track has transition/speed/gap
    act(() => {
      useEditorStore.getState().clearAllTransitions();
      useEditorStore.getState().resetAllClipSpeeds();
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

    expect(screen.queryByText('Select Clips with Transitions')).toBeNull();
    expect(screen.queryByText('Select Speed-Adjusted Clips')).toBeNull();
    expect(screen.queryByText('Close All Timeline Gaps')).toBeNull();
  });

  it('AudioVisualizerTool and FilmGrainTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 352-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.AudioVisualizerTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.AudioVisualizerTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.FilmGrainTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.FilmGrainTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.AudioVisualizerTool} />
      </MemoryRouter>,
    );

    const spectrumBtn = screen.getByRole('button', { name: 'Music Spectrum (1080p)' });
    expect(spectrumBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(spectrumBtn);
    expect(spectrumBtn.getAttribute('aria-pressed')).toBe('true');

    const vizStatus = screen.getByTestId('tool-live-status');
    expect(vizStatus.getAttribute('role')).toBe('status');
    expect(vizStatus.textContent).toContain('Frequency Spectrum (MP4)');
    expect(vizStatus.textContent).toContain('1920×600px');
    expect(vizStatus.textContent).toContain('#ec4899');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.FilmGrainTool} />
      </MemoryRouter>,
    );

    const docBtn = screen.getByRole('button', { name: 'Soft Documentary' });
    expect(docBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(docBtn);
    expect(docBtn.getAttribute('aria-pressed')).toBe('true');

    const grainStatus = screen.getByTestId('tool-live-status');
    expect(grainStatus.getAttribute('role')).toBe('status');
    expect(grainStatus.textContent).toContain('Grain Strength: 14');
    expect(grainStatus.textContent).toContain('Averaged Soft');
    expect(grainStatus.textContent).toContain('Soft Documentary');

    // Verify 352-route sitemap & 4 new Wave 43 guide slugs
    const newSlugs = [
      'select-clips-with-transitions-and-speed-changes-browser-editor',
      'close-all-timeline-gaps-across-all-tracks-browser-video-editor',
      'create-audio-visualizer-waveform-spectrum-video-online-privately',
      'add-film-grain-16mm-35mm-texture-to-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(352);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

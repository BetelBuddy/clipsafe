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

describe('Wave 35: selectClipsOnTrack, Jump to Clip Start/End, removeEmptyTracks, ColorBalance/HueShift Presets & 320-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsOnTrack selects all clips on an unlocked track sorted by startOnTimeline, guards locked tracks, and handles empty/missing tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 (Empty)', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLate: makeClip({ id: 'cLate', trackId: 'v1', label: 'Late', startOnTimeline: 12, duration: 4 }),
      cEarly: makeClip({ id: 'cEarly', trackId: 'v1', label: 'Early', startOnTimeline: 1.5, duration: 3 }),
      cMid: makeClip({ id: 'cMid', trackId: 'v1', label: 'Mid', startOnTimeline: 6, duration: 4 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', label: 'Locked', startOnTimeline: 0, duration: 5 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['cLate'], liveAnnouncement: '' });

    // Selects all clips on v1 sorted chronologically (first clip = selection[0])
    expect(useEditorStore.getState().selectClipsOnTrack('v1')).toBe(3);
    expect(useEditorStore.getState().selection).toEqual(['cEarly', 'cMid', 'cLate']);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 3 clips on V1');

    // Locked-track guard: no-op on selection, polite announcement
    expect(useEditorStore.getState().selectClipsOnTrack('v2')).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cEarly', 'cMid', 'cLate']);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Track V2 (Locked) is locked');

    // Empty track & missing track -> 0 without altering selection
    expect(useEditorStore.getState().selectClipsOnTrack('v3')).toBe(0);
    expect(useEditorStore.getState().selectClipsOnTrack('does-not-exist')).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cEarly', 'cMid', 'cLate']);
  });

  it('PropertiesPanel renders Jump to Start, Jump to End, and Select Track Clips with disabled guards', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Single)', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'First', startOnTimeline: 2.3456, duration: 5.1234 }),
      c2: makeClip({ id: 'c2', trackId: 'v1', label: 'Second', startOnTimeline: 10, duration: 4 }),
      cSingle: makeClip({ id: 'cSingle', trackId: 'v2', label: 'Only', startOnTimeline: 1, duration: 3 }),
      cLocked1: makeClip({ id: 'cLocked1', trackId: 'v3', label: 'Locked 1', startOnTimeline: 0, duration: 3 }),
      cLocked2: makeClip({ id: 'cLocked2', trackId: 'v3', label: 'Locked 2', startOnTimeline: 4, duration: 3 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], playhead: 0 });

    const { rerender } = render(<PropertiesPanel />);

    // Jump to Start & Jump to End move playhead to rounded timestamps
    fireEvent.click(screen.getByTestId('jump-to-clip-start-btn'));
    expect(useEditorStore.getState().playhead).toBe(2.346);

    fireEvent.click(screen.getByTestId('jump-to-clip-end-btn'));
    expect(useEditorStore.getState().playhead).toBe(7.469);

    // Select Track Clips is enabled on unlocked track with >1 clips
    const selectTrackBtn = screen.getByTestId('select-track-clips-btn') as HTMLButtonElement;
    expect(selectTrackBtn.disabled).toBe(false);
    fireEvent.click(selectTrackBtn);
    expect(useEditorStore.getState().selection).toEqual(['c1', 'c2']);

    // Single-clip track disables Select Track Clips
    act(() => {
      useEditorStore.setState({ selection: ['cSingle'] });
    });
    rerender(<PropertiesPanel />);
    expect((screen.getByTestId('select-track-clips-btn') as HTMLButtonElement).disabled).toBe(true);

    // Locked track with >1 clips also disables Select Track Clips
    act(() => {
      useEditorStore.setState({ selection: ['cLocked1'] });
    });
    rerender(<PropertiesPanel />);
    expect((screen.getByTestId('select-track-clips-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('removeEmptyTracks removes unlocked empty tracks in a single undo snapshot, preserves locked tracks and >= 1 track, and renders conditionally in ToolBarOverflowMenu', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Empty Unlocked)', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 (Empty Locked)', muted: false, locked: true, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1 (Empty Unlocked)', muted: false, locked: false, height: 48 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Clip 1' }),
    };
    useEditorStore.setState({ tracks, clips, past: [], future: [], liveAnnouncement: '' });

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

    // Conditional menu item visible while empty unlocked tracks exist
    expect(screen.getByText('Remove Empty Tracks')).toBeTruthy();

    // Removes v2 and a1 in a single undo snapshot, preserves v1 (has clip) and v3 (locked)
    act(() => {
      expect(useEditorStore.getState().removeEmptyTracks()).toBe(2);
    });
    expect(useEditorStore.getState().tracks.map((t) => t.id)).toEqual(['v1', 'v3']);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Removed 2 empty tracks');

    // No-op when no removable empty tracks remain
    expect(useEditorStore.getState().removeEmptyTracks()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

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
    expect(screen.queryByText('Remove Empty Tracks')).toBeNull();

    // Undo restores all removed tracks, Redo removes them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().tracks.map((t) => t.id)).toEqual(['v1', 'v2', 'v3', 'a1']);
    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().tracks.map((t) => t.id)).toEqual(['v1', 'v3']);

    // Always preserves at least 1 track overall when every track is empty & unlocked
    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
        { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      ],
      clips: {},
      past: [],
      future: [],
    });
    expect(useEditorStore.getState().removeEmptyTracks()).toBe(1);
    expect(useEditorStore.getState().tracks).toHaveLength(1);
    expect(useEditorStore.getState().tracks[0].id).toBe('v1');
    expect(useEditorStore.getState().removeEmptyTracks()).toBe(0);
  });

  it('HueShiftTool and ColorBalanceTool render 4 accessible aria-pressed presets and polite role="status" live status readouts', () => {
    const file = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/sample',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });

    // HueShiftTool
    const hueConfig = COLOR_FILTERS_CONFIGS.HueShiftTool;
    expect(hueConfig.presets).toHaveLength(4);
    expect(typeof hueConfig.getLiveStatus).toBe('function');

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={hueConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Warm Shift', 'Cool Teal', 'Cyber Neon', 'Color Invert']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const hueStatus = screen.getByTestId('tool-live-status');
    expect(hueStatus.getAttribute('role')).toBe('status');

    const coolTealBtn = screen.getByRole('button', { name: 'Cool Teal' });
    fireEvent.click(coolTealBtn);
    expect(coolTealBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hueStatus.textContent).toContain('Hue: -35° · Saturation: 110% (Cool Teal)');

    unmount();

    // ColorBalanceTool
    const balanceConfig = COLOR_FILTERS_CONFIGS.ColorBalanceTool;
    expect(balanceConfig.presets).toHaveLength(4);
    expect(typeof balanceConfig.getLiveStatus).toBe('function');

    render(
      <MemoryRouter>
        <GenericFilterTool config={balanceConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Warm Sunset', 'Cool Moonlight', 'Matrix Green', 'Teal & Orange']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const balanceStatus = screen.getByTestId('tool-live-status');
    expect(balanceStatus.getAttribute('role')).toBe('status');

    const tealOrangeBtn = screen.getByRole('button', { name: 'Teal & Orange' });
    fireEvent.click(tealOrangeBtn);
    expect(tealOrangeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(balanceStatus.textContent).toContain('(Teal & Orange)');
  });

  it('registers 4 new non-duplicate Wave 35 SEO guides and reaches the 320-route milestone in public/sitemap.xml', () => {
    const wave35Slugs = [
      'shift-video-hue-and-color-wheel-online-privately',
      'balance-video-shadows-and-midtones-color-privately-in-browser',
      'select-all-clips-on-video-track-and-jump-to-clip-edges',
      'clean-up-empty-tracks-in-browser-video-timeline',
    ];
    const allSlugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);
    for (const slug of wave35Slugs) {
      expect(allSlugs).toContain(slug);
      const jsonPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(jsonPath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(320);
    for (const slug of wave35Slugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
  });
});

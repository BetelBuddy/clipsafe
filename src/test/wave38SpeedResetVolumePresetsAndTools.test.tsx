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

describe('Wave 38: resetAllClipSpeeds, selectDisabledClips, Quick Volume Presets, DeEsser/Denoise Presets & 332-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resetAllClipSpeeds rescales durations proportionally in one undo snapshot, skips locked tracks, no-ops when all 1x, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cFast: makeClip({ id: 'cFast', trackId: 'v1', startOnTimeline: 0, duration: 5, speed: 2 }),
      cSlow: makeClip({ id: 'cSlow', trackId: 'v1', startOnTimeline: 10, duration: 12, speed: 0.5 }),
      cNormal: makeClip({ id: 'cNormal', trackId: 'v1', startOnTimeline: 25, duration: 4, speed: 1 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', startOnTimeline: 0, duration: 5, speed: 2 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cFast'],
      duration: 30,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipSpeeds();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cFast.speed).toBe(1);
    expect(state.clips.cFast.duration).toBe(10); // 5s * 2 / 1
    expect(state.clips.cSlow.speed).toBe(1);
    expect(state.clips.cSlow.duration).toBe(6); // 12s * 0.5 / 1
    expect(state.clips.cNormal.speed).toBe(1);
    expect(state.clips.cNormal.duration).toBe(4);
    // Locked track clip remains untouched
    expect(state.clips.cLocked.speed).toBe(2);
    expect(state.clips.cLocked.duration).toBe(5);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset speed to 1x on 2 clips');

    // No-op when no unlocked clip has non-1x speed (no extra history entry)
    expect(useEditorStore.getState().resetAllClipSpeeds()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores prior speeds and durations in one step; Redo reapplies
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cFast.speed).toBe(2);
    expect(useEditorStore.getState().clips.cFast.duration).toBe(5);
    expect(useEditorStore.getState().clips.cSlow.speed).toBe(0.5);
    expect(useEditorStore.getState().clips.cSlow.duration).toBe(12);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cFast.speed).toBe(1);
    expect(useEditorStore.getState().clips.cFast.duration).toBe(10);
    expect(useEditorStore.getState().clips.cSlow.speed).toBe(1);
    expect(useEditorStore.getState().clips.cSlow.duration).toBe(6);
  });

  it('selectDisabledClips selects only unlocked bypassed clips sorted chronologically and ToolBarOverflowMenu exposes conditional items', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLateDisabled: makeClip({ id: 'cLateDisabled', trackId: 'v1', startOnTimeline: 15, disabled: true, speed: 1 }),
      cEarlyDisabled: makeClip({ id: 'cEarlyDisabled', trackId: 'v1', startOnTimeline: 2, disabled: true, speed: 1 }),
      cActiveFast: makeClip({ id: 'cActiveFast', trackId: 'v1', startOnTimeline: 8, disabled: false, speed: 2 }),
      cLockedDisabled: makeClip({ id: 'cLockedDisabled', trackId: 'v2', startOnTimeline: 0, disabled: true, speed: 2 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cActiveFast'],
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

    const selectBypassedItem = screen.getByText('Select Bypassed Clips');
    const resetSpeedsItem = screen.getByText('Reset All Clip Speeds');
    expect(selectBypassedItem).toBeTruthy();
    expect(resetSpeedsItem).toBeTruthy();

    fireEvent.click(selectBypassedItem);
    expect(useEditorStore.getState().selection).toEqual(['cEarlyDisabled', 'cLateDisabled']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 2 bypassed clips');

    fireEvent.click(resetSpeedsItem);
    expect(useEditorStore.getState().clips.cActiveFast.speed).toBe(1);
    expect(useEditorStore.getState().clips.cLockedDisabled.speed).toBe(2);

    // When all unlocked clips are active and 1x speed, both conditional items disappear
    act(() => {
      useEditorStore.getState().enableAllDisabledClips();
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
    expect(screen.queryByText('Select Bypassed Clips')).toBeNull();
    expect(screen.queryByText('Reset All Clip Speeds')).toBeNull();
    expect(useEditorStore.getState().selectDisabledClips()).toBe(0);
  });

  it('PropertiesPanel renders accessible Quick Volume presets (0%, 50%, 100%, 150%, 200%), auto-unmutes >0%, records single undo snapshots, and respects locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cVid: makeClip({ id: 'cVid', trackId: 'v1', volume: 1, muted: true }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', volume: 1, muted: false }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cVid'],
      past: [],
      future: [],
    });

    const { rerender } = render(<PropertiesPanel />);
    const presets = [0, 50, 100, 150, 200] as const;
    for (const pct of presets) {
      expect(screen.getByTestId(`volume-preset-${pct}`)).toBeTruthy();
    }

    // Clip starts muted -> 0% preset reflects effective 0% active state
    expect(screen.getByTestId('volume-preset-0').getAttribute('aria-pressed')).toBe('true');

    // Clicking 150% sets volume to 1.5, unmutes, and records 1 undo snapshot
    fireEvent.click(screen.getByTestId('volume-preset-150'));
    expect(useEditorStore.getState().clips.cVid.volume).toBe(1.5);
    expect(useEditorStore.getState().clips.cVid.muted).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(screen.getByTestId('volume-preset-150').getAttribute('aria-pressed')).toBe('true');

    // Clicking 0% sets volume to 0 cleanly in a single undo snapshot
    fireEvent.click(screen.getByTestId('volume-preset-0'));
    expect(useEditorStore.getState().clips.cVid.volume).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(screen.getByTestId('volume-preset-0').getAttribute('aria-pressed')).toBe('true');

    // Locked track disables all Quick Volume preset buttons
    act(() => {
      useEditorStore.setState({ selection: ['cLocked'] });
    });
    rerender(<PropertiesPanel />);
    for (const pct of presets) {
      expect((screen.getByTestId(`volume-preset-${pct}`) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('DeEsserTool and DenoiseTool expose 4 accessible aria-pressed presets and polite role="status" live readouts', () => {
    expect(AUDIO_CONFIGS.DeEsserTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.DeEsserTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.DenoiseTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.DenoiseTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'interview.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/interview',
      duration: 15,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'interview.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.DeEsserTool} />
      </MemoryRouter>,
    );

    const malePresetBtn = screen.getByRole('button', { name: 'Male Voice (5.8 kHz)' });
    expect(malePresetBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(malePresetBtn);
    expect(malePresetBtn.getAttribute('aria-pressed')).toBe('true');

    const deEsserStatus = screen.getByTestId('tool-live-status');
    expect(deEsserStatus.getAttribute('role')).toBe('status');
    expect(deEsserStatus.textContent).toContain('-6 dB');
    expect(deEsserStatus.textContent).toContain('5.8 kHz');
    expect(deEsserStatus.textContent).toContain('Male Voice');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.DenoiseTool} />
      </MemoryRouter>,
    );

    const nlMeansBtn = screen.getByRole('button', { name: 'Studio NL-Means' });
    expect(nlMeansBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(nlMeansBtn);
    expect(nlMeansBtn.getAttribute('aria-pressed')).toBe('true');

    const denoiseStatus = screen.getByTestId('tool-live-status');
    expect(denoiseStatus.getAttribute('role')).toBe('status');
    expect(denoiseStatus.textContent).toContain('Non-Local Means (nlmeans)');
    expect(denoiseStatus.textContent).toContain('Studio NL-Means');

    // Verify 332-route sitemap & 4 new Wave 38 guide slugs
    const newSlugs = [
      'reset-all-clip-speeds-and-select-bypassed-clips-browser-editor',
      'quick-clip-volume-presets-browser-video-editor',
      'remove-vocal-sibilance-de-esser-video-audio-online-privately',
      'denoise-grainy-low-light-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(332);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

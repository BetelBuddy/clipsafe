import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type ClipColorLabel, type Track } from '@/stores/editorStore';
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

describe('Wave 40: clearAllClipColorLabels, selectClipsByColorLabel, StereoWiden/Sepia Presets & 340-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clearAllClipColorLabels clears non-default labels on unlocked tracks in one undo snapshot, skips locked tracks, no-ops when none exist, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cBlue: makeClip({ id: 'cBlue', trackId: 'v1', startOnTimeline: 0, colorLabel: 'blue' }),
      cRose: makeClip({ id: 'cRose', trackId: 'v1', startOnTimeline: 10, colorLabel: 'rose' }),
      cDefault: makeClip({ id: 'cDefault', trackId: 'v1', startOnTimeline: 20, colorLabel: 'default' }),
      cUnlabeled: makeClip({ id: 'cUnlabeled', trackId: 'v1', startOnTimeline: 30 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', startOnTimeline: 0, colorLabel: 'amber' }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cBlue'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const cleared = useEditorStore.getState().clearAllClipColorLabels();
    expect(cleared).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cBlue.colorLabel).toBeUndefined();
    expect(state.clips.cRose.colorLabel).toBeUndefined();
    expect(state.clips.cDefault.colorLabel).toBe('default');
    expect(state.clips.cUnlabeled.colorLabel).toBeUndefined();
    // Locked track clip preserves its colorLabel
    expect(state.clips.cLocked.colorLabel).toBe('amber');
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Cleared color labels from 2 clips');

    // No-op when no unlocked labeled clips remain (undo stack untouched)
    expect(useEditorStore.getState().clearAllClipColorLabels()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores prior labels in one step; Redo clears them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cBlue.colorLabel).toBe('blue');
    expect(useEditorStore.getState().clips.cRose.colorLabel).toBe('rose');
    expect(useEditorStore.getState().clips.cLocked.colorLabel).toBe('amber');

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cBlue.colorLabel).toBeUndefined();
    expect(useEditorStore.getState().clips.cRose.colorLabel).toBeUndefined();
  });

  it('selectClipsByColorLabel selects unlocked matching clips chronologically without pushing undo history and skips locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLate: makeClip({ id: 'cLate', trackId: 'v1', startOnTimeline: 20, colorLabel: 'emerald' }),
      cTieV2: makeClip({ id: 'cTieV2', trackId: 'v2', startOnTimeline: 5, colorLabel: 'emerald' }),
      cTieV1: makeClip({ id: 'cTieV1', trackId: 'v1', startOnTimeline: 5, colorLabel: 'emerald' }),
      cOther: makeClip({ id: 'cOther', trackId: 'v1', startOnTimeline: 0, colorLabel: 'blue' }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 1, colorLabel: 'emerald' }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cOther'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsByColorLabel('emerald');
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    // Chronological order (t=5 V1, t=5 V2, t=20 V1), locked track skipped
    expect(state.selection).toEqual(['cTieV1', 'cTieV2', 'cLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with emerald color label');

    // No-op when no unlocked clips match or invalid label passed
    expect(useEditorStore.getState().selectClipsByColorLabel('violet')).toBe(0);
    expect(useEditorStore.getState().selectClipsByColorLabel('invalid' as ClipColorLabel)).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cTieV1', 'cTieV2', 'cLate']);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('ToolBarOverflowMenu conditionally shows Clear All Color Labels only when unlocked labeled clips exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLabeled: makeClip({ id: 'cLabeled', trackId: 'v1', colorLabel: 'amber' }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', colorLabel: 'rose' }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cLabeled'],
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

    const clearLabelsItem = screen.getByText('Clear All Color Labels');
    expect(clearLabelsItem).toBeTruthy();

    fireEvent.click(clearLabelsItem);
    expect(useEditorStore.getState().clips.cLabeled.colorLabel).toBeUndefined();
    expect(useEditorStore.getState().clips.cLocked.colorLabel).toBe('rose');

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

    // Locked-only labeled clips must not show the conditional item
    expect(screen.queryByText('Clear All Color Labels')).toBeNull();
  });

  it('PropertiesPanel shows Select Same Color only when selected clip has a non-default colorLabel and selects matching unlocked clips', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cUnlabeled: makeClip({ id: 'cUnlabeled', trackId: 'v1', startOnTimeline: 0 }),
      cBlueLate: makeClip({ id: 'cBlueLate', trackId: 'v1', startOnTimeline: 15, colorLabel: 'blue' }),
      cBlueEarly: makeClip({ id: 'cBlueEarly', trackId: 'v1', startOnTimeline: 3, colorLabel: 'blue' }),
      cBlueLocked: makeClip({ id: 'cBlueLocked', trackId: 'v2', startOnTimeline: 1, colorLabel: 'blue' }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cUnlabeled'],
      past: [],
      future: [],
    });

    const { rerender } = render(<PropertiesPanel />);
    // Hidden when selected clip has no color label
    expect(screen.queryByTestId('select-same-color-btn')).toBeNull();

    // Shown when selected clip has a non-default colorLabel
    act(() => {
      useEditorStore.setState({ selection: ['cBlueLate'] });
    });
    rerender(<PropertiesPanel />);

    const selectSameBtn = screen.getByTestId('select-same-color-btn');
    expect(selectSameBtn.textContent).toContain('Select Same Color');
    fireEvent.click(selectSameBtn);

    expect(useEditorStore.getState().selection).toEqual(['cBlueEarly', 'cBlueLate']);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('StereoWidenTool and SepiaTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 340-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.StereoWidenTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.StereoWidenTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.SepiaTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.SepiaTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'cinema.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/cinema',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'cinema.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.StereoWidenTool} />
      </MemoryRouter>,
    );

    const wideCinemaBtn = screen.getByRole('button', { name: 'Wide Cinema (1.8×)' });
    expect(wideCinemaBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(wideCinemaBtn);
    expect(wideCinemaBtn.getAttribute('aria-pressed')).toBe('true');

    const stereoStatus = screen.getByTestId('tool-live-status');
    expect(stereoStatus.getAttribute('role')).toBe('status');
    expect(stereoStatus.textContent).toContain('1.8×');
    expect(stereoStatus.textContent).toContain('Wide Cinema');
    expect(stereoStatus.textContent).toContain('Center');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.SepiaTool} />
      </MemoryRouter>,
    );

    const daguerreotypeBtn = screen.getByRole('button', { name: 'Deep Daguerreotype' });
    expect(daguerreotypeBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(daguerreotypeBtn);
    expect(daguerreotypeBtn.getAttribute('aria-pressed')).toBe('true');

    const sepiaStatus = screen.getByTestId('tool-live-status');
    expect(sepiaStatus.getAttribute('role')).toBe('status');
    expect(sepiaStatus.textContent).toContain('Sepia Tone (Deep Daguerreotype)');
    expect(sepiaStatus.textContent).toContain('Intensity: 100%');
    expect(sepiaStatus.textContent).toContain('Contrast: 1.30×');

    // Verify 340-route sitemap & 4 new Wave 40 guide slugs
    const newSlugs = [
      'select-clips-by-color-label-in-browser-video-editor',
      'clear-all-clip-color-labels-in-browser-video-editor',
      'widen-stereo-audio-soundstage-in-video-online-privately',
      'add-sepia-tone-filter-to-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(340);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

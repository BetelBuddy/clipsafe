import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipVolume,
  useEditorStore,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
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

describe('Wave 50: hasModifiedClipVolume, selectClipsWithColorLabels, selectClipsWithModifiedVolume, Clear In/Out Range, Thermal/Scale2x Presets & 380 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hasModifiedClipVolume enforces > 0.005 tolerance matching resetAllClipVolumes semantics', () => {
    expect(hasModifiedClipVolume(makeClip({ id: 'c1', trackId: 'v1', volume: 1 }))).toBe(false);
    expect(hasModifiedClipVolume(makeClip({ id: 'c2', trackId: 'v1', volume: undefined }))).toBe(false);
    expect(hasModifiedClipVolume(makeClip({ id: 'c3', trackId: 'v1', volume: 1.004 }))).toBe(false);
    expect(hasModifiedClipVolume(makeClip({ id: 'c4', trackId: 'v1', volume: 0.996 }))).toBe(false);
    expect(hasModifiedClipVolume(makeClip({ id: 'c5', trackId: 'v1', volume: 0.5 }))).toBe(true);
    expect(hasModifiedClipVolume(makeClip({ id: 'c6', trackId: 'v1', volume: 1.5 }))).toBe(true);
    expect(hasModifiedClipVolume(makeClip({ id: 'c7', trackId: 'v1', volume: 0 }))).toBe(true);
    expect(hasModifiedClipVolume(makeClip({ id: 'c8', trackId: 'v1', volume: 1.01 }))).toBe(true);
  });

  it('selectClipsWithColorLabels selects unlocked color-labeled clips chronologically, skips locked tracks and default labels, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateBlue: makeClip({ id: 'lateBlue', trackId: 'v1', startOnTimeline: 20, colorLabel: 'blue' }),
      tieV2Rose: makeClip({ id: 'tieV2Rose', trackId: 'v2', startOnTimeline: 6, colorLabel: 'rose' }),
      tieV1Amber: makeClip({ id: 'tieV1Amber', trackId: 'v1', startOnTimeline: 6, colorLabel: 'amber' }),
      unlabeled: makeClip({ id: 'unlabeled', trackId: 'v1', startOnTimeline: 0, colorLabel: undefined }),
      defaultLabel: makeClip({ id: 'defaultLabel', trackId: 'v1', startOnTimeline: 2, colorLabel: 'default' }),
      lockedEmerald: makeClip({ id: 'lockedEmerald', trackId: 'v3', startOnTimeline: 1, colorLabel: 'emerald' }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['unlabeled'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsWithColorLabels();
    expect(count).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1Amber', 'tieV2Rose', 'lateBlue']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 color-labeled clips');

    // No-op when only unlabeled or locked clips remain
    useEditorStore.setState({
      clips: {
        unlabeled: makeClip({ id: 'unlabeled', trackId: 'v1', startOnTimeline: 0 }),
        defaultLabel: makeClip({ id: 'defaultLabel', trackId: 'v1', startOnTimeline: 2, colorLabel: 'default' }),
        lockedEmerald: makeClip({ id: 'lockedEmerald', trackId: 'v3', startOnTimeline: 1, colorLabel: 'emerald' }),
      },
      selection: ['unlabeled'],
    });
    expect(useEditorStore.getState().selectClipsWithColorLabels()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['unlabeled']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No color-labeled clips on unlocked tracks');
  });

  it('selectClipsWithModifiedVolume selects unlocked modified-volume clips chronologically, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateBoost: makeClip({ id: 'lateBoost', trackId: 'v1', startOnTimeline: 15, volume: 1.4 }),
      tieV2Quiet: makeClip({ id: 'tieV2Quiet', trackId: 'v2', startOnTimeline: 4, volume: 0.35 }),
      tieV1Zero: makeClip({ id: 'tieV1Zero', trackId: 'v1', startOnTimeline: 4, volume: 0 }),
      unityClip: makeClip({ id: 'unityClip', trackId: 'v1', startOnTimeline: 0, volume: 1 }),
      withinTol: makeClip({ id: 'withinTol', trackId: 'v1', startOnTimeline: 2, volume: 1.003 }),
      lockedLoud: makeClip({ id: 'lockedLoud', trackId: 'v3', startOnTimeline: 1, volume: 1.8 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['unityClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsWithModifiedVolume();
    expect(count).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1Zero', 'tieV2Quiet', 'lateBoost']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with modified volume');

    // No-op when only unity/tolerance or locked clips remain
    useEditorStore.setState({
      clips: {
        unityClip: makeClip({ id: 'unityClip', trackId: 'v1', startOnTimeline: 0, volume: 1 }),
        lockedLoud: makeClip({ id: 'lockedLoud', trackId: 'v3', startOnTimeline: 1, volume: 1.8 }),
      },
      selection: ['unityClip'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedVolume()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['unityClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No clips with modified volume on unlocked tracks');
  });

  it('ToolBarOverflowMenu conditionally renders Select Color-Labeled Clips (N), Select Modified Volume Clips (N), and Clear In/Out Range with toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    useEditorStore.setState({
      tracks,
      clips: {
        labeledA: makeClip({ id: 'labeledA', trackId: 'v1', startOnTimeline: 2, colorLabel: 'blue', volume: 1 }),
        labeledAndLoudB: makeClip({ id: 'labeledAndLoudB', trackId: 'v1', startOnTimeline: 12, colorLabel: 'rose', volume: 1.5 }),
        lockedBoth: makeClip({ id: 'lockedBoth', trackId: 'v2', startOnTimeline: 0, colorLabel: 'emerald', volume: 0.4 }),
      },
      inPoint: 2,
      outPoint: 14,
      selection: [],
      past: [],
      future: [],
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

    const selectColorItem = screen.getByText('Select Color-Labeled Clips (2)');
    const selectVolumeItem = screen.getByText('Select Modified Volume Clips (1)');
    const clearInOutItem = screen.getByText('Clear In/Out Range');
    expect(selectColorItem).toBeTruthy();
    expect(selectVolumeItem).toBeTruthy();
    expect(clearInOutItem).toBeTruthy();

    fireEvent.click(selectColorItem);
    expect(useEditorStore.getState().selection).toEqual(['labeledA', 'labeledAndLoudB']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 color-labeled clips');

    fireEvent.click(selectVolumeItem);
    expect(useEditorStore.getState().selection).toEqual(['labeledAndLoudB']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 clip with modified volume');

    fireEvent.click(clearInOutItem);
    expect(useEditorStore.getState().inPoint).toBeNull();
    expect(useEditorStore.getState().outPoint).toBeNull();
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(toastSpy).toHaveBeenCalledWith('Cleared In/Out range');

    // Undo restores In/Out range
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().inPoint).toBe(2);
    expect(useEditorStore.getState().outPoint).toBe(14);

    // Clear all conditions and verify all 3 items disappear
    act(() => {
      useEditorStore.getState().clearInOutRange();
      useEditorStore.getState().clearAllClipColorLabels();
      useEditorStore.getState().resetAllClipVolumes();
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

    expect(screen.queryByText(/Select Color-Labeled Clips/)).toBeNull();
    expect(screen.queryByText(/Select Modified Volume Clips/)).toBeNull();
    expect(screen.queryByText('Clear In/Out Range')).toBeNull();
  });

  it('ThermalTool and Scale2xTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 380-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.ThermalTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.ThermalTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.Scale2xTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.Scale2xTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 42,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.ThermalTool} />
      </MemoryRouter>,
    );

    const plasmaBtn = screen.getByRole('button', { name: 'High-Contrast Plasma' });
    expect(plasmaBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(plasmaBtn);
    expect(plasmaBtn.getAttribute('aria-pressed')).toBe('true');

    const thermalStatus = screen.getByTestId('tool-live-status');
    expect(thermalStatus.getAttribute('role')).toBe('status');
    expect(thermalStatus.textContent).toContain('Plasma palette');
    expect(thermalStatus.textContent).toContain('1.55× contrast');
    expect(thermalStatus.textContent).toContain('High Contrast');

    const viridisBtn = screen.getByRole('button', { name: 'Scientific Viridis' });
    fireEvent.click(viridisBtn);
    expect(viridisBtn.getAttribute('aria-pressed')).toBe('true');
    expect(thermalStatus.textContent).toContain('Viridis palette');
    expect(thermalStatus.textContent).toContain('1.05× contrast');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.Scale2xTool} />
      </MemoryRouter>,
    );

    const gentleBtn = screen.getByRole('button', { name: '1.5× Gentle Boost' });
    expect(gentleBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(gentleBtn);
    expect(gentleBtn.getAttribute('aria-pressed')).toBe('true');

    const scaleStatus = screen.getByTestId('tool-live-status');
    expect(scaleStatus.getAttribute('role')).toBe('status');
    expect(scaleStatus.textContent).toContain('Upscale 1.5×');
    expect(scaleStatus.textContent).toContain('1920×1080');
    expect(scaleStatus.textContent).toContain('Bicubic');
    expect(scaleStatus.textContent).toContain('0.2 sharpen');

    const maxDetailBtn = screen.getByRole('button', { name: '3× Max Detail' });
    fireEvent.click(maxDetailBtn);
    expect(maxDetailBtn.getAttribute('aria-pressed')).toBe('true');
    expect(scaleStatus.textContent).toContain('Upscale 3×');
    expect(scaleStatus.textContent).toContain('3840×2160');
    expect(scaleStatus.textContent).toContain('Lanczos');
    expect(scaleStatus.textContent).toContain('0.8 sharpen');

    // Verify 380-route sitemap & 4 new Wave 50 guide slugs
    const newSlugs = [
      'select-color-labeled-and-modified-volume-clips-browser-video-editor',
      'clear-in-out-export-range-browser-video-editor',
      'add-thermal-heat-map-effect-to-video-online-privately',
      'upscale-video-2x-lanczos-presets-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(380);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

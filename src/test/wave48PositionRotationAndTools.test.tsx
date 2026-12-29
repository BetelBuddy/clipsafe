import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipPosition,
  hasModifiedClipRotation,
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

describe('Wave 48: selectClipsWithModifiedPosition, selectClipsWithModifiedRotation, resetAllClipPositions, Duotone/Timelapse Presets & 372 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithModifiedPosition selects unlocked clips with non-zero X/Y chronologically using hasModifiedClipPosition, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateShiftY: makeClip({
        id: 'lateShiftY',
        trackId: 'v1',
        startOnTimeline: 16,
        transform: { ...DEFAULT_CLIP_TRANSFORM, y: -40 },
      }),
      tieV2: makeClip({
        id: 'tieV2',
        trackId: 'v2',
        startOnTimeline: 6,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: 25, y: 10 },
      }),
      tieV1: makeClip({
        id: 'tieV1',
        trackId: 'v1',
        startOnTimeline: 6,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: -18 },
      }),
      nearCenter: makeClip({
        id: 'nearCenter',
        trackId: 'v1',
        startOnTimeline: 0,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: 0.002, y: -0.003 },
      }),
      lockedShift: makeClip({
        id: 'lockedShift',
        trackId: 'v3',
        startOnTimeline: 2,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: 100, y: 50 },
      }),
    };

    expect(hasModifiedClipPosition(clips.lateShiftY)).toBe(true);
    expect(hasModifiedClipPosition(clips.tieV1)).toBe(true);
    expect(hasModifiedClipPosition(clips.nearCenter)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['nearCenter'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithModifiedPosition();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1', 'tieV2', 'lateShiftY']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with modified position');

    // No-op when only centered or locked clips remain
    useEditorStore.setState({
      clips: {
        nearCenter: makeClip({ id: 'nearCenter', trackId: 'v1', startOnTimeline: 0 }),
        lockedShift: makeClip({
          id: 'lockedShift',
          trackId: 'v3',
          startOnTimeline: 2,
          transform: { ...DEFAULT_CLIP_TRANSFORM, x: 100, y: 50 },
        }),
      },
      selection: ['nearCenter'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedPosition()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['nearCenter']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe(
      'No clips with modified position on unlocked tracks',
    );
  });

  it('selectClipsWithModifiedRotation selects unlocked rotated clips chronologically using hasModifiedClipRotation, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateRot: makeClip({
        id: 'lateRot',
        trackId: 'v1',
        startOnTimeline: 18,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 90 },
      }),
      tieV2: makeClip({
        id: 'tieV2',
        trackId: 'v2',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: -15 },
      }),
      tieV1: makeClip({
        id: 'tieV1',
        trackId: 'v1',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 45 },
      }),
      nearLevel: makeClip({
        id: 'nearLevel',
        trackId: 'v1',
        startOnTimeline: 0,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 0.002 },
      }),
      lockedRot: makeClip({
        id: 'lockedRot',
        trackId: 'v3',
        startOnTimeline: 1,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 180 },
      }),
    };

    expect(hasModifiedClipRotation(clips.lateRot)).toBe(true);
    expect(hasModifiedClipRotation(clips.nearLevel)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['nearLevel'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithModifiedRotation();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1', 'tieV2', 'lateRot']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with modified rotation');

    // No-op when only unrotated or locked clips remain
    useEditorStore.setState({
      clips: {
        nearLevel: makeClip({ id: 'nearLevel', trackId: 'v1', startOnTimeline: 0 }),
        lockedRot: makeClip({
          id: 'lockedRot',
          trackId: 'v3',
          startOnTimeline: 1,
          transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 180 },
        }),
      },
      selection: ['nearLevel'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedRotation()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['nearLevel']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe(
      'No clips with modified rotation on unlocked tracks',
    );
  });

  it('resetAllClipPositions restores x and y to 0 on unlocked clips in a single undo snapshot, preserves scale/rotation/flip/opacity, skips locked tracks, and no-ops when empty', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      shiftedA: makeClip({
        id: 'shiftedA',
        trackId: 'v1',
        opacity: 0.72,
        transform: { x: 48, y: -32, scale: 1.25, rotation: 22, flipH: true, flipV: false },
      }),
      shiftedB: makeClip({
        id: 'shiftedB',
        trackId: 'v1',
        startOnTimeline: 10,
        opacity: 0.85,
        transform: { x: 0, y: 64, scale: 0.6, rotation: -90, flipH: false, flipV: true },
      }),
      centeredC: makeClip({
        id: 'centeredC',
        trackId: 'v1',
        startOnTimeline: 20,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: 0, y: 0, scale: 1.1 },
      }),
      lockedD: makeClip({
        id: 'lockedD',
        trackId: 'v2',
        opacity: 0.65,
        transform: { x: -120, y: 80, scale: 1.4, rotation: 30, flipH: false, flipV: false },
      }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipPositions();
    expect(resetCount).toBe(2);

    const after = useEditorStore.getState();
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toBe('Reset position on 2 clips');

    // Position restored to (0, 0) while scale, rotation, flip, and opacity preserved
    expect(after.clips.shiftedA.transform).toEqual({
      x: 0,
      y: 0,
      scale: 1.25,
      rotation: 22,
      flipH: true,
      flipV: false,
    });
    expect(after.clips.shiftedA.opacity).toBe(0.72);
    expect(after.clips.shiftedB.transform).toEqual({
      x: 0,
      y: 0,
      scale: 0.6,
      rotation: -90,
      flipH: false,
      flipV: true,
    });
    expect(after.clips.shiftedB.opacity).toBe(0.85);

    // Locked track untouched
    expect(after.clips.lockedD.transform?.x).toBe(-120);
    expect(after.clips.lockedD.transform?.y).toBe(80);

    // Second call no-ops without pushing another undo snapshot
    expect(useEditorStore.getState().resetAllClipPositions()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo & redo restore exact positions in one step
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.shiftedA.transform?.x).toBe(48);
    expect(useEditorStore.getState().clips.shiftedA.transform?.y).toBe(-32);
    expect(useEditorStore.getState().clips.shiftedB.transform?.y).toBe(64);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.shiftedA.transform?.x).toBe(0);
    expect(useEditorStore.getState().clips.shiftedA.transform?.y).toBe(0);
    expect(useEditorStore.getState().clips.shiftedB.transform?.y).toBe(0);
  });

  it('ToolBarOverflowMenu conditionally renders Select Clips with Modified Position, Select Clips with Modified Rotation, and Reset All Clip Positions', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    useEditorStore.setState({
      tracks,
      clips: {
        unlockedModified: makeClip({
          id: 'unlockedModified',
          trackId: 'v1',
          transform: { ...DEFAULT_CLIP_TRANSFORM, x: 32, y: -16, rotation: 30 },
        }),
        lockedModified: makeClip({
          id: 'lockedModified',
          trackId: 'v2',
          transform: { ...DEFAULT_CLIP_TRANSFORM, x: 90, y: 45, rotation: 90 },
        }),
      },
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

    const selectPositionItem = screen.getByText('Select Clips with Modified Position');
    const selectRotationItem = screen.getByText('Select Clips with Modified Rotation');
    const resetPositionsItem = screen.getByText('Reset All Clip Positions');
    expect(selectPositionItem).toBeTruthy();
    expect(selectRotationItem).toBeTruthy();
    expect(resetPositionsItem).toBeTruthy();

    fireEvent.click(selectPositionItem);
    expect(useEditorStore.getState().selection).toEqual(['unlockedModified']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectRotationItem);
    expect(useEditorStore.getState().selection).toEqual(['unlockedModified']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetPositionsItem);
    expect(useEditorStore.getState().clips.unlockedModified.transform?.x).toBe(0);
    expect(useEditorStore.getState().clips.unlockedModified.transform?.y).toBe(0);
    expect(useEditorStore.getState().clips.unlockedModified.transform?.rotation).toBe(30);
    expect(useEditorStore.getState().clips.lockedModified.transform?.x).toBe(90);

    // Lock v1 so no unlocked matching clips remain
    act(() => {
      useEditorStore.setState({
        tracks: tracks.map((t) => (t.id === 'v1' ? { ...t, locked: true } : t)),
      });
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

    expect(screen.queryByText('Select Clips with Modified Position')).toBeNull();
    expect(screen.queryByText('Select Clips with Modified Rotation')).toBeNull();
    expect(screen.queryByText('Reset All Clip Positions')).toBeNull();
  });

  it('DuotoneTool and TimelapseTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 372-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.DuotoneTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.DuotoneTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.TimelapseTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.TimelapseTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 64,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.DuotoneTool} />
      </MemoryRouter>,
    );

    const sunsetBtn = screen.getByRole('button', { name: 'Sunset Poster' });
    expect(sunsetBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(sunsetBtn);
    expect(sunsetBtn.getAttribute('aria-pressed')).toBe('true');

    const duotoneStatus = screen.getByTestId('tool-live-status');
    expect(duotoneStatus.getAttribute('role')).toBe('status');
    expect(duotoneStatus.textContent).toContain('Sunset Navy & Orange');
    expect(duotoneStatus.textContent).toContain('1.30× contrast');

    const crimsonBtn = screen.getByRole('button', { name: 'Crimson Print' });
    fireEvent.click(crimsonBtn);
    expect(crimsonBtn.getAttribute('aria-pressed')).toBe('true');
    expect(duotoneStatus.textContent).toContain('Crimson & Cream');
    expect(duotoneStatus.textContent).toContain('1.45× contrast');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.TimelapseTool} />
      </MemoryRouter>,
    );

    const hyperlapseBtn = screen.getByRole('button', { name: '16× Hyperlapse 60fps' });
    expect(hyperlapseBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(hyperlapseBtn);
    expect(hyperlapseBtn.getAttribute('aria-pressed')).toBe('true');

    const timelapseStatus = screen.getByTestId('tool-live-status');
    expect(timelapseStatus.getAttribute('role')).toBe('status');
    expect(timelapseStatus.textContent).toContain('16× speedup');
    expect(timelapseStatus.textContent).toContain('60 fps');
    expect(timelapseStatus.textContent).toContain('muted');
    expect(timelapseStatus.textContent).toContain('Est. 4.0s output');

    const cloudBtn = screen.getByRole('button', { name: '32× Cloud / Sunset' });
    fireEvent.click(cloudBtn);
    expect(cloudBtn.getAttribute('aria-pressed')).toBe('true');
    expect(timelapseStatus.textContent).toContain('32× speedup');
    expect(timelapseStatus.textContent).toContain('30 fps');
    expect(timelapseStatus.textContent).toContain('Est. 2.0s output');

    // Verify 372-route sitemap & 4 new Wave 48 guide slugs
    const newSlugs = [
      'select-clips-with-modified-position-and-rotation-browser-video-editor',
      'reset-all-clip-positions-to-center-browser-video-editor',
      'apply-duotone-color-effect-to-video-online-privately',
      'create-fast-timelapse-video-presets-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(372);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

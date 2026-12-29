import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipOpacity,
  hasModifiedClipScale,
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

describe('Wave 47: selectClipsWithModifiedOpacity, selectClipsWithModifiedScale, resetAllClipScales, MotionBlur/SlowMotion Presets & 368 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithModifiedOpacity selects unlocked clips with non-default opacity chronologically, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateSemi: makeClip({ id: 'lateSemi', trackId: 'v1', startOnTimeline: 14, opacity: 0.5 }),
      tieV2: makeClip({ id: 'tieV2', trackId: 'v2', startOnTimeline: 4, opacity: 0.75 }),
      tieV1: makeClip({ id: 'tieV1', trackId: 'v1', startOnTimeline: 4, opacity: 0.25 }),
      nearFull: makeClip({ id: 'nearFull', trackId: 'v1', startOnTimeline: 0, opacity: 0.998 }),
      lockedSemi: makeClip({ id: 'lockedSemi', trackId: 'v3', startOnTimeline: 1, opacity: 0.4 }),
    };

    expect(hasModifiedClipOpacity(clips.lateSemi)).toBe(true);
    expect(hasModifiedClipOpacity(clips.nearFull)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['nearFull'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithModifiedOpacity();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1', 'tieV2', 'lateSemi']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with modified opacity');

    // No-op when only full-opacity or locked clips remain
    useEditorStore.setState({
      clips: {
        nearFull: makeClip({ id: 'nearFull', trackId: 'v1', startOnTimeline: 0, opacity: 1 }),
        lockedSemi: makeClip({ id: 'lockedSemi', trackId: 'v3', startOnTimeline: 1, opacity: 0.4 }),
      },
      selection: ['nearFull'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedOpacity()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['nearFull']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe(
      'No clips with modified opacity on unlocked tracks',
    );
  });

  it('selectClipsWithModifiedScale selects unlocked clips with non-default scale chronologically using hasModifiedClipScale, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      lateZoom: makeClip({
        id: 'lateZoom',
        trackId: 'v1',
        startOnTimeline: 15,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.3 },
      }),
      tieV2: makeClip({
        id: 'tieV2',
        trackId: 'v2',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 0.5 },
      }),
      tieV1: makeClip({
        id: 'tieV1',
        trackId: 'v1',
        startOnTimeline: 5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.15 },
      }),
      nearUnit: makeClip({
        id: 'nearUnit',
        trackId: 'v1',
        startOnTimeline: 0,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.003 },
      }),
      lockedZoom: makeClip({
        id: 'lockedZoom',
        trackId: 'v3',
        startOnTimeline: 2,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.5 },
      }),
    };

    expect(hasModifiedClipScale(clips.lateZoom)).toBe(true);
    expect(hasModifiedClipScale(clips.nearUnit)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['nearUnit'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithModifiedScale();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['tieV1', 'tieV2', 'lateZoom']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with modified scale');

    // No-op when only unit-scale or locked clips remain
    useEditorStore.setState({
      clips: {
        nearUnit: makeClip({ id: 'nearUnit', trackId: 'v1', startOnTimeline: 0 }),
        lockedZoom: makeClip({
          id: 'lockedZoom',
          trackId: 'v3',
          startOnTimeline: 2,
          transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.5 },
        }),
      },
      selection: ['nearUnit'],
    });
    expect(useEditorStore.getState().selectClipsWithModifiedScale()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['nearUnit']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe(
      'No clips with modified scale on unlocked tracks',
    );
  });

  it('resetAllClipScales restores scale to 1 on unlocked clips in a single undo snapshot, preserves x/y/rotation/flip/opacity, skips locked tracks, and no-ops when empty', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      zoomedA: makeClip({
        id: 'zoomedA',
        trackId: 'v1',
        opacity: 0.7,
        transform: { x: 40, y: -25, scale: 1.35, rotation: 18, flipH: true, flipV: false },
      }),
      pipB: makeClip({
        id: 'pipB',
        trackId: 'v1',
        startOnTimeline: 10,
        opacity: 0.85,
        transform: { x: -12, y: 16, scale: 0.5, rotation: -90, flipH: false, flipV: true },
      }),
      unitC: makeClip({
        id: 'unitC',
        trackId: 'v1',
        startOnTimeline: 20,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1 },
      }),
      lockedD: makeClip({
        id: 'lockedD',
        trackId: 'v2',
        opacity: 0.6,
        transform: { x: 5, y: 5, scale: 1.8, rotation: 45, flipH: false, flipV: false },
      }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipScales();
    expect(resetCount).toBe(2);

    const after = useEditorStore.getState();
    expect(after.past).toHaveLength(1);
    expect(after.liveAnnouncement).toBe('Reset scale on 2 clips');

    // Scale restored to 1 while all other transform fields & opacity preserved
    expect(after.clips.zoomedA.transform).toEqual({
      x: 40,
      y: -25,
      scale: 1,
      rotation: 18,
      flipH: true,
      flipV: false,
    });
    expect(after.clips.zoomedA.opacity).toBe(0.7);
    expect(after.clips.pipB.transform).toEqual({
      x: -12,
      y: 16,
      scale: 1,
      rotation: -90,
      flipH: false,
      flipV: true,
    });
    expect(after.clips.pipB.opacity).toBe(0.85);

    // Locked track untouched
    expect(after.clips.lockedD.transform?.scale).toBe(1.8);

    // Second call no-ops without pushing another undo snapshot
    expect(useEditorStore.getState().resetAllClipScales()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo & redo restore exact scales in one step
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.zoomedA.transform?.scale).toBe(1.35);
    expect(useEditorStore.getState().clips.pipB.transform?.scale).toBe(0.5);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.zoomedA.transform?.scale).toBe(1);
    expect(useEditorStore.getState().clips.pipB.transform?.scale).toBe(1);
  });

  it('ToolBarOverflowMenu conditionally renders Select Clips with Modified Opacity, Select Clips with Modified Scale, and Reset All Clip Scales', () => {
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
          opacity: 0.6,
          transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.25 },
        }),
        lockedModified: makeClip({
          id: 'lockedModified',
          trackId: 'v2',
          opacity: 0.5,
          transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.5 },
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

    const selectOpacityItem = screen.getByText('Select Clips with Modified Opacity');
    const selectScaleItem = screen.getByText('Select Clips with Modified Scale');
    const resetScalesItem = screen.getByText('Reset All Clip Scales');
    expect(selectOpacityItem).toBeTruthy();
    expect(selectScaleItem).toBeTruthy();
    expect(resetScalesItem).toBeTruthy();

    fireEvent.click(selectOpacityItem);
    expect(useEditorStore.getState().selection).toEqual(['unlockedModified']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectScaleItem);
    expect(useEditorStore.getState().selection).toEqual(['unlockedModified']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetScalesItem);
    expect(useEditorStore.getState().clips.unlockedModified.transform?.scale).toBe(1);
    expect(useEditorStore.getState().clips.lockedModified.transform?.scale).toBe(1.5);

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

    expect(screen.queryByText('Select Clips with Modified Opacity')).toBeNull();
    expect(screen.queryByText('Select Clips with Modified Scale')).toBeNull();
    expect(screen.queryByText('Reset All Clip Scales')).toBeNull();
  });

  it('MotionBlurTool and SlowMotionTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 368-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.MotionBlurTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.MotionBlurTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SlowMotionTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SlowMotionTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 6,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.MotionBlurTool} />
      </MemoryRouter>,
    );

    const silkyTrailBtn = screen.getByRole('button', { name: 'Silky Long Trail' });
    expect(silkyTrailBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(silkyTrailBtn);
    expect(silkyTrailBtn.getAttribute('aria-pressed')).toBe('true');

    const motionStatus = screen.getByTestId('tool-live-status');
    expect(motionStatus.getAttribute('role')).toBe('status');
    expect(motionStatus.textContent).toContain('Frame Average (tmix)');
    expect(motionStatus.textContent).toContain('8-frame trail');

    const neonTrailsBtn = screen.getByRole('button', { name: 'Neon Light Trails' });
    fireEvent.click(neonTrailsBtn);
    expect(neonTrailsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(motionStatus.textContent).toContain('Lighten Trails (tblend)');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SlowMotionTool} />
      </MemoryRouter>,
    );

    const silky60Btn = screen.getByRole('button', { name: 'Silky 60fps 0.5×' });
    expect(silky60Btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(silky60Btn);
    expect(silky60Btn.getAttribute('aria-pressed')).toBe('true');

    const slowMoStatus = screen.getByTestId('tool-live-status');
    expect(slowMoStatus.getAttribute('role')).toBe('status');
    expect(slowMoStatus.textContent).toContain('0.5× speed');
    expect(slowMoStatus.textContent).toContain('60 fps frame blend');
    expect(slowMoStatus.textContent).toContain('pitch-preserved audio');
    expect(slowMoStatus.textContent).toContain('Est. 12.0s output');

    const dramaticBtn = screen.getByRole('button', { name: 'Dramatic 0.25×' });
    fireEvent.click(dramaticBtn);
    expect(dramaticBtn.getAttribute('aria-pressed')).toBe('true');
    expect(slowMoStatus.textContent).toContain('0.25× speed');
    expect(slowMoStatus.textContent).toContain('muted');
    expect(slowMoStatus.textContent).toContain('Est. 24.0s output');

    // Verify 368-route sitemap & 4 new Wave 47 guide slugs
    const newSlugs = [
      'select-clips-with-modified-opacity-and-scale-browser-video-editor',
      'reset-all-clip-scales-to-100-percent-browser-video-editor',
      'add-temporal-motion-blur-to-video-online-privately',
      'create-silky-60fps-slow-motion-video-presets-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(368);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

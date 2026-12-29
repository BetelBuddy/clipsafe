import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipRotation,
  useEditorStore,
  type Clip,
  type MediaFile,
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

function makeMediaFile(overrides: Partial<MediaFile> & { id: string }): MediaFile {
  return {
    file: new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' }),
    name: 'sample.mp4',
    type: 'video',
    size: 1024,
    duration: 10,
    width: 1920,
    height: 1080,
    url: 'blob:http://localhost/sample',
    addedAt: 0,
    ...overrides,
  };
}

describe('Wave 46: selectClipsWithAudioFades, selectTrimmedClips, resetAllClipRotations, TiltShift/Boomerang Presets & 364 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithAudioFades selects unlocked clips with fadeIn/fadeOut > 0.005 chronologically, skips locked tracks, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'a2', type: 'audio', label: 'A2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      fadeLate: makeClip({ id: 'fadeLate', trackId: 'v1', startOnTimeline: 12, fadeOut: 1.5 }),
      fadeTieA1: makeClip({ id: 'fadeTieA1', trackId: 'a1', type: 'audio', startOnTimeline: 3, fadeIn: 0.5 }),
      fadeTieV1: makeClip({ id: 'fadeTieV1', trackId: 'v1', startOnTimeline: 3, fadeIn: 0.25 }),
      noFade: makeClip({ id: 'noFade', trackId: 'v1', startOnTimeline: 0, fadeIn: 0, fadeOut: 0.002 }),
      lockedFade: makeClip({ id: 'lockedFade', trackId: 'a2', type: 'audio', startOnTimeline: 1, fadeIn: 2 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['noFade'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectClipsWithAudioFades();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['fadeTieV1', 'fadeTieA1', 'fadeLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 clips with audio fades');

    // No-op when only locked or unfaded clips exist
    useEditorStore.setState({
      clips: {
        noFade: makeClip({ id: 'noFade', trackId: 'v1', startOnTimeline: 0, fadeIn: 0, fadeOut: 0 }),
        lockedFade: makeClip({ id: 'lockedFade', trackId: 'a2', type: 'audio', startOnTimeline: 1, fadeIn: 2 }),
      },
      selection: ['noFade'],
    });
    expect(useEditorStore.getState().selectClipsWithAudioFades()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['noFade']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No clips with audio fades on unlocked tracks');
  });

  it('selectTrimmedClips selects unlocked trimmed clips chronologically using isClipTrimmed, skips locked tracks and untrimmed clips, without pushing undo history', () => {
    const mediaFiles: MediaFile[] = [makeMediaFile({ id: 'media-1', duration: 10 })];
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      trimLate: makeClip({
        id: 'trimLate',
        trackId: 'v1',
        startOnTimeline: 14,
        trimStart: 0,
        trimEnd: 6,
        duration: 6,
      }),
      trimTieV2: makeClip({
        id: 'trimTieV2',
        trackId: 'v2',
        startOnTimeline: 4,
        trimStart: 2,
        trimEnd: 10,
        duration: 8,
      }),
      trimTieV1: makeClip({
        id: 'trimTieV1',
        trackId: 'v1',
        startOnTimeline: 4,
        trimStart: 1,
        trimEnd: 9,
        duration: 8,
      }),
      fullClip: makeClip({
        id: 'fullClip',
        trackId: 'v1',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 10,
        duration: 10,
      }),
      lockedTrim: makeClip({
        id: 'lockedTrim',
        trackId: 'v3',
        startOnTimeline: 1,
        trimStart: 1,
        trimEnd: 5,
        duration: 4,
      }),
    };

    useEditorStore.setState({
      mediaFiles,
      tracks,
      clips,
      selection: ['fullClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectTrimmedClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['trimTieV1', 'trimTieV2', 'trimLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 trimmed clips');

    // No-op when only full or locked trimmed clips exist
    useEditorStore.setState({
      clips: {
        fullClip: clips.fullClip,
        lockedTrim: clips.lockedTrim,
      },
      selection: ['fullClip'],
    });
    expect(useEditorStore.getState().selectTrimmedClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['fullClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No trimmed clips on unlocked tracks');
  });

  it('resetAllClipRotations resets modified unlocked clip rotations to 0 in one undo snapshot while preserving position, scale, flip, and opacity, and skipping locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      tiltedVid: makeClip({
        id: 'tiltedVid',
        trackId: 'v1',
        opacity: 0.75,
        transform: { x: 24, y: -12, scale: 1.3, rotation: 90, flipH: true, flipV: false },
      }),
      angledImg: makeClip({
        id: 'angledImg',
        trackId: 'v1',
        type: 'image',
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: -15.5, flipV: true },
      }),
      levelVid: makeClip({
        id: 'levelVid',
        trackId: 'v1',
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 0 },
      }),
      lockedRotated: makeClip({
        id: 'lockedRotated',
        trackId: 'v2',
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 180 },
      }),
    };

    expect(hasModifiedClipRotation(clips.tiltedVid)).toBe(true);
    expect(hasModifiedClipRotation(clips.angledImg)).toBe(true);
    expect(hasModifiedClipRotation(clips.levelVid)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipRotations();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.tiltedVid.transform?.rotation).toBe(0);
    // Position, scale, flip, and opacity must stay intact
    expect(state.clips.tiltedVid.transform?.x).toBe(24);
    expect(state.clips.tiltedVid.transform?.y).toBe(-12);
    expect(state.clips.tiltedVid.transform?.scale).toBe(1.3);
    expect(state.clips.tiltedVid.transform?.flipH).toBe(true);
    expect(state.clips.tiltedVid.transform?.flipV).toBe(false);
    expect(state.clips.tiltedVid.opacity).toBe(0.75);

    expect(state.clips.angledImg.transform?.rotation).toBe(0);
    expect(state.clips.angledImg.transform?.flipV).toBe(true);
    expect(state.clips.levelVid.transform?.rotation).toBe(0);
    // Locked track clip stays untouched
    expect(state.clips.lockedRotated.transform?.rotation).toBe(180);

    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset rotation on 2 clips');

    // No-op when no unlocked clips have modified rotation
    expect(useEditorStore.getState().resetAllClipRotations()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores all rotations in one step; Redo resets them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.tiltedVid.transform?.rotation).toBe(90);
    expect(useEditorStore.getState().clips.angledImg.transform?.rotation).toBe(-15.5);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.tiltedVid.transform?.rotation).toBe(0);
    expect(useEditorStore.getState().clips.angledImg.transform?.rotation).toBe(0);
  });

  it('ToolBarOverflowMenu conditionally renders Select Clips with Audio Fades, Select Trimmed Clips, and Reset All Clip Rotations only when matching unlocked clips exist', () => {
    const mediaFiles: MediaFile[] = [makeMediaFile({ id: 'media-1', duration: 10 })];
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      fadedTrimmedRotated: makeClip({
        id: 'fadedTrimmedRotated',
        trackId: 'v1',
        fadeIn: 1,
        trimStart: 1,
        trimEnd: 8,
        duration: 7,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 45 },
      }),
      lockedClip: makeClip({
        id: 'lockedClip',
        trackId: 'v2',
        fadeOut: 1.5,
        trimStart: 2,
        trimEnd: 6,
        duration: 4,
        transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 90 },
      }),
    };

    useEditorStore.setState({
      mediaFiles,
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

    const selectFadesItem = screen.getByText('Select Clips with Audio Fades');
    const selectTrimmedItem = screen.getByText('Select Trimmed Clips');
    const resetRotationsItem = screen.getByText('Reset All Clip Rotations');
    expect(selectFadesItem).toBeTruthy();
    expect(selectTrimmedItem).toBeTruthy();
    expect(resetRotationsItem).toBeTruthy();

    fireEvent.click(selectFadesItem);
    expect(useEditorStore.getState().selection).toEqual(['fadedTrimmedRotated']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectTrimmedItem);
    expect(useEditorStore.getState().selection).toEqual(['fadedTrimmedRotated']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetRotationsItem);
    expect(useEditorStore.getState().clips.fadedTrimmedRotated.transform?.rotation).toBe(0);
    expect(useEditorStore.getState().clips.lockedClip.transform?.rotation).toBe(90);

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

    expect(screen.queryByText('Select Clips with Audio Fades')).toBeNull();
    expect(screen.queryByText('Select Trimmed Clips')).toBeNull();
    expect(screen.queryByText('Reset All Clip Rotations')).toBeNull();
  });

  it('TiltShiftTool and BoomerangTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 364-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.TiltShiftTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.TiltShiftTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.BoomerangTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.BoomerangTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 3,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.TiltShiftTool} />
      </MemoryRouter>,
    );

    const toyTownBtn = screen.getByRole('button', { name: 'Toy Town Strong' });
    expect(toyTownBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toyTownBtn);
    expect(toyTownBtn.getAttribute('aria-pressed')).toBe('true');

    const tiltStatus = screen.getByTestId('tool-live-status');
    expect(tiltStatus.getAttribute('role')).toBe('status');
    expect(tiltStatus.textContent).toContain('Center 55%');
    expect(tiltStatus.textContent).toContain('Sharp Band 20%');
    expect(tiltStatus.textContent).toContain('Blur 18px');
    expect(tiltStatus.textContent).toContain('Saturation 1.60×');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.BoomerangTool} />
      </MemoryRouter>,
    );

    const slowMoDreamBtn = screen.getByRole('button', { name: 'Slow-Mo Dream' });
    expect(slowMoDreamBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(slowMoDreamBtn);
    expect(slowMoDreamBtn.getAttribute('aria-pressed')).toBe('true');

    const boomerangStatus = screen.getByTestId('tool-live-status');
    expect(boomerangStatus.getAttribute('role')).toBe('status');
    expect(boomerangStatus.textContent).toContain('2 cycles (4 passes)');
    expect(boomerangStatus.textContent).toContain('0.75× speed');
    expect(boomerangStatus.textContent).toContain('Est. 16.0s output');

    // Verify 364-route sitemap & 4 new Wave 46 guide slugs
    const newSlugs = [
      'select-clips-with-audio-fades-and-trimmed-clips-browser-video-editor',
      'reset-all-clip-rotations-to-zero-browser-video-editor',
      'add-tilt-shift-miniature-effect-to-video-online-privately',
      'make-boomerang-loop-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(364);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

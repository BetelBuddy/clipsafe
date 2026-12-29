import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  hasModifiedClipOpacity,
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

describe('Wave 45: selectVideoClips, selectImageClips, resetAllClipOpacities, ChromaKey/KenBurns Presets & 360 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectVideoClips selects unlocked video clips chronologically, skips locked tracks and non-video clips, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      vidLate: makeClip({ id: 'vidLate', trackId: 'v1', type: 'video', startOnTimeline: 15 }),
      vidTieV2: makeClip({ id: 'vidTieV2', trackId: 'v2', type: 'video', startOnTimeline: 4 }),
      vidTieV1: makeClip({ id: 'vidTieV1', trackId: 'v1', type: 'video', startOnTimeline: 4 }),
      imgClip: makeClip({ id: 'imgClip', trackId: 'v1', type: 'image', startOnTimeline: 0 }),
      audClip: makeClip({ id: 'audClip', trackId: 'a1', type: 'audio', startOnTimeline: 0 }),
      vidLocked: makeClip({ id: 'vidLocked', trackId: 'v3', type: 'video', startOnTimeline: 1 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['audClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectVideoClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['vidTieV1', 'vidTieV2', 'vidLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 video clips');

    // No-op when only locked or non-video clips exist
    useEditorStore.setState({
      clips: {
        imgClip: makeClip({ id: 'imgClip', trackId: 'v1', type: 'image', startOnTimeline: 0 }),
        vidLocked: makeClip({ id: 'vidLocked', trackId: 'v3', type: 'video', startOnTimeline: 1 }),
      },
      selection: ['imgClip'],
    });
    expect(useEditorStore.getState().selectVideoClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['imgClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No video clips on unlocked tracks');
  });

  it('selectImageClips selects unlocked image clips chronologically, skips locked tracks and non-image clips, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      imgLate: makeClip({ id: 'imgLate', trackId: 'v1', type: 'image', startOnTimeline: 20 }),
      imgTieV2: makeClip({ id: 'imgTieV2', trackId: 'v2', type: 'image', startOnTimeline: 6 }),
      imgTieV1: makeClip({ id: 'imgTieV1', trackId: 'v1', type: 'image', startOnTimeline: 6 }),
      vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
      imgLocked: makeClip({ id: 'imgLocked', trackId: 'v3', type: 'image', startOnTimeline: 2 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['vidClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectImageClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['imgTieV1', 'imgTieV2', 'imgLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 image clips');

    // No-op when no unlocked image clips exist
    useEditorStore.setState({
      clips: {
        vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
        imgLocked: makeClip({ id: 'imgLocked', trackId: 'v3', type: 'image', startOnTimeline: 2 }),
      },
      selection: ['vidClip'],
    });
    expect(useEditorStore.getState().selectImageClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['vidClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No image clips on unlocked tracks');
  });

  it('resetAllClipOpacities resets modified unlocked clip opacities to 1 in one undo snapshot while preserving transforms and skipping locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      dimmedVid: makeClip({
        id: 'dimmedVid',
        trackId: 'v1',
        type: 'video',
        opacity: 0.5,
        transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.25, rotation: 90, x: 10 },
      }),
      dimmedImg: makeClip({
        id: 'dimmedImg',
        trackId: 'v1',
        type: 'image',
        opacity: 0.25,
      }),
      opaqueVid: makeClip({
        id: 'opaqueVid',
        trackId: 'v1',
        type: 'video',
        opacity: 1,
      }),
      lockedWatermark: makeClip({
        id: 'lockedWatermark',
        trackId: 'v2',
        type: 'image',
        opacity: 0.35,
      }),
    };

    expect(hasModifiedClipOpacity(clips.dimmedVid)).toBe(true);
    expect(hasModifiedClipOpacity(clips.dimmedImg)).toBe(true);
    expect(hasModifiedClipOpacity(clips.opaqueVid)).toBe(false);

    useEditorStore.setState({
      tracks,
      clips,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipOpacities();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.dimmedVid.opacity).toBe(1);
    // Transform framing must stay intact
    expect(state.clips.dimmedVid.transform?.scale).toBe(1.25);
    expect(state.clips.dimmedVid.transform?.rotation).toBe(90);
    expect(state.clips.dimmedVid.transform?.x).toBe(10);
    expect(state.clips.dimmedImg.opacity).toBe(1);
    expect(state.clips.opaqueVid.opacity).toBe(1);
    // Locked track watermark stays untouched
    expect(state.clips.lockedWatermark.opacity).toBe(0.35);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset opacity on 2 clips');

    // No-op when no unlocked clips remain modified (undo stack untouched)
    expect(useEditorStore.getState().resetAllClipOpacities()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores all opacities in one step; Redo resets them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.dimmedVid.opacity).toBe(0.5);
    expect(useEditorStore.getState().clips.dimmedImg.opacity).toBe(0.25);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.dimmedVid.opacity).toBe(1);
    expect(useEditorStore.getState().clips.dimmedImg.opacity).toBe(1);
  });

  it('ToolBarOverflowMenu conditionally renders Select Video Clips, Select Image Clips, and Reset All Clip Opacities only when matching unlocked clips exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      vClip: makeClip({ id: 'vClip', trackId: 'v1', type: 'video', opacity: 0.6 }),
      iClip: makeClip({ id: 'iClip', trackId: 'v1', type: 'image', opacity: 1 }),
      lockedImg: makeClip({ id: 'lockedImg', trackId: 'v2', type: 'image', opacity: 0.4 }),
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

    const selectVideoItem = screen.getByText('Select Video Clips');
    const selectImageItem = screen.getByText('Select Image Clips');
    const resetOpacitiesItem = screen.getByText('Reset All Clip Opacities');
    expect(selectVideoItem).toBeTruthy();
    expect(selectImageItem).toBeTruthy();
    expect(resetOpacitiesItem).toBeTruthy();

    fireEvent.click(selectVideoItem);
    expect(useEditorStore.getState().selection).toEqual(['vClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectImageItem);
    expect(useEditorStore.getState().selection).toEqual(['iClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetOpacitiesItem);
    expect(useEditorStore.getState().clips.vClip.opacity).toBe(1);
    expect(useEditorStore.getState().clips.lockedImg.opacity).toBe(0.4);

    // Lock v1 so no unlocked video/image/modified-opacity clips remain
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

    expect(screen.queryByText('Select Video Clips')).toBeNull();
    expect(screen.queryByText('Select Image Clips')).toBeNull();
    expect(screen.queryByText('Reset All Clip Opacities')).toBeNull();
  });

  it('ChromaKeyTool and KenBurnsTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 360-route sitemap parity', () => {
    expect(COLOR_FILTERS_CONFIGS.ChromaKeyTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.ChromaKeyTool.getLiveStatus).toBe('function');
    expect(CUT_TRIM_TRANSFORM_SPEED_CONFIGS.KenBurnsTool.presets).toHaveLength(4);
    expect(typeof CUT_TRIM_TRANSFORM_SPEED_CONFIGS.KenBurnsTool.getLiveStatus).toBe('function');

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
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.ChromaKeyTool} />
      </MemoryRouter>,
    );

    const studioKeyBtn = screen.getByRole('button', { name: 'Studio Soft Key' });
    expect(studioKeyBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(studioKeyBtn);
    expect(studioKeyBtn.getAttribute('aria-pressed')).toBe('true');

    const chromaStatus = screen.getByTestId('tool-live-status');
    expect(chromaStatus.getAttribute('role')).toBe('status');
    expect(chromaStatus.textContent).toContain('YUV Chroma Key');
    expect(chromaStatus.textContent).toContain('Similarity 0.28');
    expect(chromaStatus.textContent).toContain('Green Despill');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.KenBurnsTool} />
      </MemoryRouter>,
    );

    const verticalPanBtn = screen.getByRole('button', { name: 'Vertical 9:16 Pan' });
    expect(verticalPanBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(verticalPanBtn);
    expect(verticalPanBtn.getAttribute('aria-pressed')).toBe('true');

    const kenBurnsStatus = screen.getByTestId('tool-live-status');
    expect(kenBurnsStatus.getAttribute('role')).toBe('status');
    expect(kenBurnsStatus.textContent).toContain('Pan Left → Right');
    expect(kenBurnsStatus.textContent).toContain('1.20×');
    expect(kenBurnsStatus.textContent).toContain('1080×1920');

    // Verify 360-route sitemap milestone & 4 new Wave 45 guide slugs
    const newSlugs = [
      'select-video-and-image-clips-by-type-browser-video-editor',
      'reset-all-clip-opacities-to-full-browser-video-editor',
      'remove-green-screen-chroma-key-video-online-privately',
      'add-ken-burns-zoom-and-pan-motion-to-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(360);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

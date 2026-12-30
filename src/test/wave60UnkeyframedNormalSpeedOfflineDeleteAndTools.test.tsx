import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  useEditorStore,
  type Clip,
  type MediaFile,
  type Track,
} from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-online',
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

function makeMedia(overrides: Partial<MediaFile> & { id: string; name: string }): MediaFile {
  return {
    type: 'video',
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024,
    addedAt: 1,
    url: 'blob:https://clipsafe.local/online-media',
    file: new File(['bytes'], overrides.name, { type: 'video/mp4' }),
    ...overrides,
  };
}

describe('Wave 60 (60th Wave & 420-Route Milestone): selectClipsWithoutKeyframes, selectClipsAtDefaultSpeed, removeOfflineMediaClips, AutoColorCorrect/MirrorTool Presets & 420 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useKeyframeStore.setState({ keyframes: [] });
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithoutKeyframes selects unlocked clips with zero keyframes in deterministic track/start/id order, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2Plain: makeClip({ id: 'v2Plain', trackId: 'v2', startOnTimeline: 0, duration: 4 }),
      v1PlainB: makeClip({ id: 'v1PlainB', trackId: 'v1', startOnTimeline: 2, duration: 4 }),
      v1PlainA: makeClip({ id: 'v1PlainA', trackId: 'v1', startOnTimeline: 2, duration: 4 }),
      v1Keyframed: makeClip({ id: 'v1Keyframed', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
      lockedPlain: makeClip({ id: 'lockedPlain', trackId: 'vLocked', startOnTimeline: 0, duration: 5 }),
    };

    useKeyframeStore.setState({
      keyframes: [
        { id: 'kf-1', clipId: 'v1Keyframed', property: 'opacity', time: 1, value: 0.5, easing: 'linear' },
      ],
    });
    useEditorStore.setState({ tracks, clips, selection: ['v1Keyframed'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithoutKeyframes();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1PlainA', 'v1PlainB', 'v2Plain']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 unkeyframed clips');

    // Exact complement of selectClipsWithKeyframes on unlocked clips
    const withCount = useEditorStore.getState().selectClipsWithKeyframes();
    expect(withCount).toBe(1);
    expect(withCount + count).toBe(4);

    // 0-match no-op when only keyframed unlocked clips + locked unkeyframed clips remain
    useEditorStore.setState({
      clips: {
        v1Keyframed: clips.v1Keyframed,
        lockedPlain: clips.lockedPlain,
      },
      selection: ['v1Keyframed'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsWithoutKeyframes();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Keyframed']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unkeyframed clips on unlocked tracks');
  });

  it('selectClipsAtDefaultSpeed matches |speed - 1| <= 0.005, skips locked tracks, sorts deterministically, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2Tolerance: makeClip({ id: 'v2Tolerance', trackId: 'v2', startOnTimeline: 1, duration: 4, speed: 1.004 }),
      v1DefaultB: makeClip({ id: 'v1DefaultB', trackId: 'v1', startOnTimeline: 2, duration: 4, speed: 1 }),
      v1DefaultA: makeClip({ id: 'v1DefaultA', trackId: 'v1', startOnTimeline: 2, duration: 4, speed: undefined }),
      v1Fast: makeClip({ id: 'v1Fast', trackId: 'v1', startOnTimeline: 0, duration: 4, speed: 1.5 }),
      v1Slow: makeClip({ id: 'v1Slow', trackId: 'v1', startOnTimeline: 6, duration: 4, speed: 0.99 }),
      lockedDefault: makeClip({ id: 'lockedDefault', trackId: 'vLocked', startOnTimeline: 0, duration: 5, speed: 1 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1Fast'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsAtDefaultSpeed();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['v1DefaultA', 'v1DefaultB', 'v2Tolerance']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 normal-speed clips');

    // Exact complement of selectClipsWithModifiedSpeed on unlocked clips
    const modCount = useEditorStore.getState().selectClipsWithModifiedSpeed();
    expect(modCount).toBe(2);
    expect(modCount + count).toBe(5);

    // 0-match no-op
    useEditorStore.setState({
      clips: {
        v1Fast: clips.v1Fast,
        v1Slow: clips.v1Slow,
        lockedDefault: clips.lockedDefault,
      },
      selection: ['v1Fast'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsAtDefaultSpeed();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Fast']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No normal-speed clips on unlocked tracks');
  });

  it('removeOfflineMediaClips removes unlocked offline-media clips only, skips locked tracks and text clips, cleans selection, recalculates duration, supports single-snapshot Undo/Redo, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
      { id: 't1', label: 'T1', type: 'text', muted: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'media-online', name: 'online.mp4' }),
      makeMedia({ id: 'media-offline-flag', name: 'missing.mp4', isOffline: true, url: '' }),
    ];
    const clips: Record<string, Clip> = {
      onlineClip: makeClip({ id: 'onlineClip', trackId: 'v1', sourceFileId: 'media-online', startOnTimeline: 0, duration: 8 }),
      offlineMissingEntry: makeClip({ id: 'offlineMissingEntry', trackId: 'v1', sourceFileId: 'media-nonexistent', startOnTimeline: 10, duration: 12 }),
      offlineFlagged: makeClip({ id: 'offlineFlagged', trackId: 'v1', sourceFileId: 'media-offline-flag', startOnTimeline: 22, duration: 8 }),
      lockedOffline: makeClip({ id: 'lockedOffline', trackId: 'vLocked', sourceFileId: 'media-nonexistent', startOnTimeline: 0, duration: 6 }),
      textClip: makeClip({ id: 'textClip', trackId: 't1', type: 'text', sourceFileId: 'media-nonexistent', startOnTimeline: 1, duration: 4 }),
    };

    useEditorStore.setState({
      tracks,
      mediaFiles,
      clips,
      selection: ['offlineMissingEntry', 'onlineClip', 'offlineFlagged'],
      duration: 30,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeOfflineMediaClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['lockedOffline', 'onlineClip', 'textClip']);
    expect(afterDelete.selection).toEqual(['onlineClip']);
    expect(afterDelete.duration).toBe(10); // Math.max(10, 8)
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toContain('Deleted 2 offline media clips');

    // Single Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual([
      'lockedOffline',
      'offlineFlagged',
      'offlineMissingEntry',
      'onlineClip',
      'textClip',
    ]);
    expect(afterUndo.selection).toEqual(['offlineMissingEntry', 'onlineClip', 'offlineFlagged']);
    expect(afterUndo.duration).toBe(30);
    expect(afterUndo.past).toHaveLength(0);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['lockedOffline', 'onlineClip', 'textClip']);
    expect(afterRedo.selection).toEqual(['onlineClip']);
    expect(afterRedo.duration).toBe(10);

    // 0-match no-op (only online + locked offline + text clips remain) does not push history
    const pastBeforeNoOp = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeOfflineMediaClips();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeNoOp);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No offline media clips to delete');
  });

  it('ToolBarOverflowMenu conditionally renders and invokes Select Unkeyframed Clips, Select Normal-Speed Clips, and Delete Offline Media Clips', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'media-online', name: 'online.mp4' }),
    ];
    const clips: Record<string, Clip> = {
      onlineNormal: makeClip({ id: 'onlineNormal', trackId: 'v1', sourceFileId: 'media-online', startOnTimeline: 0, duration: 5, speed: 1 }),
      offlineFastKf: makeClip({ id: 'offlineFastKf', trackId: 'v1', sourceFileId: 'media-missing', startOnTimeline: 5, duration: 5, speed: 2 }),
      offlineNormal: makeClip({ id: 'offlineNormal', trackId: 'v1', sourceFileId: 'media-missing', startOnTimeline: 10, duration: 4, speed: 1 }),
    };

    useKeyframeStore.setState({
      keyframes: [
        { id: 'kf-1', clipId: 'offlineFastKf', property: 'scale', time: 1, value: 1.2, easing: 'linear' },
      ],
    });
    useEditorStore.setState({ tracks, mediaFiles, clips, selection: [], past: [], future: [] });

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

    const unkeyframedItem = screen.getByRole('menuitem', { name: /Select Unkeyframed Clips \(2\)/i });
    const normalSpeedItem = screen.getByRole('menuitem', { name: /Select Normal-Speed Clips \(2\)/i });
    const deleteOfflineItem = screen.getByRole('menuitem', { name: /Delete Offline Media Clips \(2\)/i });

    expect(unkeyframedItem).toBeTruthy();
    expect(normalSpeedItem).toBeTruthy();
    expect(deleteOfflineItem).toBeTruthy();

    fireEvent.click(unkeyframedItem);
    expect(useEditorStore.getState().selection).toEqual(['onlineNormal', 'offlineNormal']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 unkeyframed clips');

    fireEvent.click(normalSpeedItem);
    expect(useEditorStore.getState().selection).toEqual(['onlineNormal', 'offlineNormal']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 normal-speed clips');

    fireEvent.click(deleteOfflineItem);
    expect(Object.keys(useEditorStore.getState().clips)).toEqual(['onlineNormal']);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 2 offline media clips');

    // When all 3 counts become 0, none of the items render
    act(() => {
      useKeyframeStore.setState({
        keyframes: [
          { id: 'kf-only', clipId: 'onlyOnlineFastKf', property: 'opacity', time: 0, value: 1, easing: 'linear' },
        ],
      });
      useEditorStore.setState({
        clips: {
          onlyOnlineFastKf: makeClip({
            id: 'onlyOnlineFastKf',
            trackId: 'v1',
            sourceFileId: 'media-online',
            startOnTimeline: 0,
            duration: 4,
            speed: 1.5,
          }),
        },
      });
    });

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

    expect(screen.queryByRole('menuitem', { name: /Select Unkeyframed Clips/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Select Normal-Speed Clips/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Delete Offline Media Clips/i })).toBeNull();
  });

  it('AutoColorCorrectAiTool and MirrorTool render 4 curated aria-pressed presets and polite role="status" live readouts', () => {
    const mockFile = new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:https://clipsafe.local/demo',
      name: 'demo.mp4',
      size: 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. AutoColorCorrectAiTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.AutoColorCorrectAiTool} />
      </MemoryRouter>,
    );

    const autoColorPresets = [
      'Subtle Recovery',
      'Balanced Daylight',
      'Vivid Punch',
      'Rescue Flat Log',
    ];
    for (const label of autoColorPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const rescueBtn = screen.getByRole('button', { name: 'Rescue Flat Log' });
    fireEvent.click(rescueBtn);
    expect(rescueBtn.getAttribute('aria-pressed')).toBe('true');

    const autoColorStatus = screen.getByRole('status');
    expect(autoColorStatus.textContent).toContain('Auto Color Correct');
    expect(autoColorStatus.textContent).toContain('Strong Rescue');
    expect(autoColorStatus.textContent).toContain('75% equalization');
    expect(autoColorStatus.textContent).toContain('Vibrance 1.36×');
    unmount();

    // 2. MirrorTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.MirrorTool} />
      </MemoryRouter>,
    );

    const mirrorPresets = [
      'Left → Right Mirror',
      'Top → Bottom Reflection',
      '4-Way Kaleidoscope',
      'Crisp Master Quad',
    ];
    for (const label of mirrorPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const crispQuadBtn = screen.getByRole('button', { name: 'Crisp Master Quad' });
    fireEvent.click(crispQuadBtn);
    expect(crispQuadBtn.getAttribute('aria-pressed')).toBe('true');

    const mirrorStatus = screen.getByRole('status');
    expect(mirrorStatus.textContent).toContain('Mirror Symmetry');
    expect(mirrorStatus.textContent).toContain('4-Way Kaleidoscope Quad');
    expect(mirrorStatus.textContent).toContain('Quality CRF 18');
  });

  it('registers all 4 Wave 60 SEO guides without duplicates, reaches 420 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave60Slugs = [
      'select-unkeyframed-and-normal-speed-clips-browser-video-editor',
      'delete-offline-media-clips-browser-video-editor',
      'auto-color-correct-video-histogram-online-privately',
      'create-mirror-kaleidoscope-symmetry-video-online-privately',
    ];
    for (const slug of wave60Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(420);
    for (const slug of wave60Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/[4-9]\d\d static SEO\/AEO routes/);
  });
});

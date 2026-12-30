import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipUntrimmed,
  isLongClip,
  useEditorStore,
  type Clip,
  type MediaFile,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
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

function makeMedia(overrides: Partial<MediaFile> & { id: string; type: MediaFile['type'] }): MediaFile {
  return {
    file: new File(['mock'], `${overrides.id}.bin`),
    url: `blob:https://clipsafe.local/${overrides.id}`,
    name: `${overrides.id}.mp4`,
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024,
    addedAt: Date.now(),
    ...overrides,
  };
}

describe('Wave 57 (408 Routes): isLongClip, selectLongClips, selectUntrimmedClips, removeImageClips, DeadPixelFix/ProResExport Presets & 408 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isLongClip validates finite durations with 5ms epsilon and rejects non-finite or negative thresholds', () => {
    expect(isLongClip(makeClip({ id: 'c1', trackId: 'v1', duration: 15 }))).toBe(true);
    expect(isLongClip(makeClip({ id: 'c2', trackId: 'v1', duration: 10 }))).toBe(true);
    expect(isLongClip(makeClip({ id: 'c3', trackId: 'v1', duration: 9.996 }))).toBe(true);
    expect(isLongClip(makeClip({ id: 'c4', trackId: 'v1', duration: 9.98 }))).toBe(false);
    expect(isLongClip(makeClip({ id: 'c5', trackId: 'v1', duration: 5 }), 5)).toBe(true);
    expect(isLongClip(makeClip({ id: 'c6', trackId: 'v1', duration: Number.NaN }))).toBe(false);
    expect(isLongClip(makeClip({ id: 'c7', trackId: 'v1', duration: Number.POSITIVE_INFINITY }))).toBe(false);
    expect(isLongClip(makeClip({ id: 'c8', trackId: 'v1', duration: 12 }), Number.NaN)).toBe(false);
    expect(isLongClip(makeClip({ id: 'c9', trackId: 'v1', duration: 12 }), -1)).toBe(false);
  });

  it('selectLongClips sorts deterministically, skips locked tracks, pushes no history, announces politely, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLate: makeClip({ id: 'cLate', trackId: 'v1', startOnTimeline: 12, duration: 14, sourceDuration: 14 }),
      cSameB: makeClip({ id: 'cSameB', trackId: 'v1', startOnTimeline: 2, duration: 10, sourceDuration: 10 }),
      cSameA: makeClip({ id: 'cSameA', trackId: 'v1', startOnTimeline: 2, duration: 10.5, sourceDuration: 10.5 }),
      cTrack2: makeClip({ id: 'cTrack2', trackId: 'v2', startOnTimeline: 2, duration: 9.997, sourceDuration: 10 }),
      cShort: makeClip({ id: 'cShort', trackId: 'v1', startOnTimeline: 0, duration: 4, sourceDuration: 4 }),
      cLockedLong: makeClip({ id: 'cLockedLong', trackId: 'vLocked', startOnTimeline: 0, duration: 25, sourceDuration: 25 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['cShort'], past: [], future: [] });

    const count = useEditorStore.getState().selectLongClips();
    const state = useEditorStore.getState();
    expect(count).toBe(4);
    expect(state.selection).toEqual(['cSameA', 'cSameB', 'cTrack2', 'cLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 4 long clips (≥10s)');

    // 0-match no-op with higher threshold
    const zeroCount = useEditorStore.getState().selectLongClips(60);
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cSameA', 'cSameB', 'cTrack2', 'cLate']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked long clips (≥60s)');
  });

  it('selectUntrimmedClips skips trimmed, text, image, freeze-frame, and locked-track clips; pushes no history; and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 48 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'mVid', type: 'video', duration: 10 }),
      makeMedia({ id: 'mAud', type: 'audio', duration: 8 }),
      makeMedia({ id: 'mImg', type: 'image', duration: 0, name: 'freeze-frame-1.00s.png' }),
    ];
    const clips: Record<string, Clip> = {
      cUntrimmedVid: makeClip({
        id: 'cUntrimmedVid',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mVid',
        startOnTimeline: 4,
        trimStart: 0,
        duration: 10,
        sourceDuration: 10,
      }),
      cUntrimmedAud: makeClip({
        id: 'cUntrimmedAud',
        trackId: 'a1',
        type: 'audio',
        sourceFileId: 'mAud',
        startOnTimeline: 1,
        trimStart: 0,
        duration: 8,
        sourceDuration: 8,
      }),
      cTrimmedStart: makeClip({
        id: 'cTrimmedStart',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mVid',
        startOnTimeline: 0,
        trimStart: 2,
        duration: 8,
        sourceDuration: 10,
      }),
      cTrimmedEnd: makeClip({
        id: 'cTrimmedEnd',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mVid',
        startOnTimeline: 15,
        trimStart: 0,
        duration: 6,
        sourceDuration: 10,
      }),
      cText: makeClip({
        id: 'cText',
        trackId: 'v1',
        type: 'text',
        sourceFileId: '',
        startOnTimeline: 0,
        duration: 4,
        sourceDuration: 0,
      }),
      cImage: makeClip({
        id: 'cImage',
        trackId: 'v1',
        type: 'image',
        sourceFileId: 'mImg',
        startOnTimeline: 2,
        duration: 3,
        sourceDuration: 3,
      }),
      cFreezeVideoBackedByImg: makeClip({
        id: 'cFreezeVideoBackedByImg',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mImg',
        startOnTimeline: 3,
        duration: 3,
        sourceDuration: 3,
      }),
      cLockedUntrimmed: makeClip({
        id: 'cLockedUntrimmed',
        trackId: 'vLocked',
        type: 'video',
        sourceFileId: 'mVid',
        startOnTimeline: 0,
        trimStart: 0,
        duration: 10,
        sourceDuration: 10,
      }),
    };

    expect(isClipUntrimmed(clips.cUntrimmedVid, mediaFiles)).toBe(true);
    expect(isClipUntrimmed(clips.cUntrimmedAud, mediaFiles)).toBe(true);
    expect(isClipUntrimmed(clips.cTrimmedStart, mediaFiles)).toBe(false);
    expect(isClipUntrimmed(clips.cTrimmedEnd, mediaFiles)).toBe(false);
    expect(isClipUntrimmed(clips.cText, mediaFiles)).toBe(false);
    expect(isClipUntrimmed(clips.cImage, mediaFiles)).toBe(false);
    expect(isClipUntrimmed(clips.cFreezeVideoBackedByImg, mediaFiles)).toBe(false);

    useEditorStore.setState({ tracks, mediaFiles, clips, selection: ['cTrimmedStart'], past: [], future: [] });

    const count = useEditorStore.getState().selectUntrimmedClips();
    const state = useEditorStore.getState();
    expect(count).toBe(2);
    expect(state.selection).toEqual(['cUntrimmedAud', 'cUntrimmedVid']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 2 untrimmed clips');

    // 0-match no-op when only trimmed/text/image/locked clips exist
    useEditorStore.setState({
      clips: {
        cTrimmedStart: clips.cTrimmedStart,
        cText: clips.cText,
        cImage: clips.cImage,
        cLockedUntrimmed: clips.cLockedUntrimmed,
      },
      selection: ['cTrimmedStart'],
      past: [],
    });
    expect(useEditorStore.getState().selectUntrimmedClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cTrimmedStart']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked untrimmed media clips');
  });

  it('removeImageClips deletes unlocked image clips in a single undoable snapshot, preserves locked tracks, updates selection & duration, and restores exact state on Undo/Redo', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cVid: makeClip({ id: 'cVid', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 8 }),
      cImg1: makeClip({ id: 'cImg1', trackId: 'v1', type: 'image', startOnTimeline: 10, duration: 5 }),
      cImg2: makeClip({ id: 'cImg2', trackId: 'v1', type: 'image', startOnTimeline: 20, duration: 10 }),
      cLockedImg: makeClip({ id: 'cLockedImg', trackId: 'vLocked', type: 'image', startOnTimeline: 0, duration: 12 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cVid', 'cImg1', 'cImg2'],
      duration: 30,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeImageClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['cLockedImg', 'cVid']);
    expect(afterDelete.selection).toEqual(['cVid']);
    expect(afterDelete.duration).toBe(12);
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toBe('Deleted 2 image clips');

    // Undo restores exact clips, selection, and duration in 1 step
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual(['cImg1', 'cImg2', 'cLockedImg', 'cVid']);
    expect(afterUndo.selection).toEqual(['cVid', 'cImg1', 'cImg2']);
    expect(afterUndo.duration).toBe(30);

    // Redo re-applies exact deletion
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['cLockedImg', 'cVid']);
    expect(afterRedo.selection).toEqual(['cVid']);
    expect(afterRedo.duration).toBe(12);

    // 0-match no-op (only locked image clip remains) does not push history
    const pastBeforeNoop = useEditorStore.getState().past.length;
    expect(useEditorStore.getState().removeImageClips()).toBe(0);
    expect(useEditorStore.getState().past.length).toBe(pastBeforeNoop);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No image clips to delete');
  });

  it('ToolBarOverflowMenu conditionally renders Wave 57 actions with unlocked counts and triggers selection/delete + toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');
    const noop = () => {};

    // Empty timeline: none of the 3 actions should appear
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
    expect(screen.queryByText(/Select Long Clips/)).toBeNull();
    expect(screen.queryByText(/Select Untrimmed Clips/)).toBeNull();
    expect(screen.queryByText(/Delete Image Clips/)).toBeNull();

    // Populate timeline with unlocked + locked clips
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'mLong', type: 'video', duration: 15 }),
      makeMedia({ id: 'mShort', type: 'video', duration: 6 }),
      makeMedia({ id: 'mImg', type: 'image', duration: 0 }),
    ];
    const clips: Record<string, Clip> = {
      cLongUntrimmed: makeClip({
        id: 'cLongUntrimmed',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mLong',
        startOnTimeline: 0,
        trimStart: 0,
        duration: 15,
        sourceDuration: 15,
      }),
      cShortTrimmed: makeClip({
        id: 'cShortTrimmed',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'mShort',
        startOnTimeline: 15,
        trimStart: 1,
        duration: 4,
        sourceDuration: 6,
      }),
      cImgLong: makeClip({
        id: 'cImgLong',
        trackId: 'v1',
        type: 'image',
        sourceFileId: 'mImg',
        startOnTimeline: 20,
        duration: 12,
        sourceDuration: 12,
      }),
      cLockedImgLong: makeClip({
        id: 'cLockedImgLong',
        trackId: 'vLocked',
        type: 'image',
        sourceFileId: 'mImg',
        startOnTimeline: 0,
        duration: 20,
        sourceDuration: 20,
      }),
    };

    act(() => {
      useEditorStore.setState({ tracks, mediaFiles, clips, selection: [], past: [], future: [] });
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

    const longBtn = screen.getByText('Select Long Clips (≥10s) (2)');
    const untrimmedBtn = screen.getByText('Select Untrimmed Clips (1)');
    const deleteImgBtn = screen.getByText('Delete Image Clips (1)');

    act(() => {
      fireEvent.click(longBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cLongUntrimmed', 'cImgLong']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 long clips (≥10s)');

    act(() => {
      fireEvent.click(untrimmedBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cLongUntrimmed']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 untrimmed clip');

    act(() => {
      fireEvent.click(deleteImgBtn);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cLockedImgLong',
      'cLongUntrimmed',
      'cShortTrimmed',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 image clip');
    expect(screen.queryByText(/Delete Image Clips/)).toBeNull();
  });

  it('DeadPixelFixTool and ProResExportTool render 4 aria-pressed presets and polite role="status" live readouts', () => {
    const sampleFile = new File(['mock-video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:https://clipsafe.local/clip',
      name: 'clip.mp4',
      size: 1024 * 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. DeadPixelFixTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.DeadPixelFixTool} />
      </MemoryRouter>,
    );

    const deadPixelPresets = [
      'Light Hot Pixel (1px, 0)',
      'Standard Sensor Fix (1px, 3)',
      'Heavy Speckle (2px, 5)',
      'Aggressive Night Sensor (3px, 8)',
    ];
    for (const label of deadPixelPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const nightBtn = screen.getByRole('button', { name: 'Aggressive Night Sensor (3px, 8)' });
    fireEvent.click(nightBtn);
    expect(nightBtn.getAttribute('aria-pressed')).toBe('true');

    const dpStatus = screen.getByRole('status');
    expect(dpStatus.textContent).toContain('Hot / Dead Pixel Fix');
    expect(dpStatus.textContent).toContain('3px median radius');
    expect(dpStatus.textContent).toContain('hqdn3d polish 8/10');
    unmount();

    // 2. ProResExportTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.ProResExportTool} />
      </MemoryRouter>,
    );

    const proresPresets = [
      'All-Intra HQ + PCM',
      'Fast Proxy 720p + PCM',
      'Near-Lossless CRF 12 + PCM',
      'Compact HQ + AAC 320k',
    ];
    for (const label of proresPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const proxyBtn = screen.getByRole('button', { name: 'Fast Proxy 720p + PCM' });
    fireEvent.click(proxyBtn);
    expect(proxyBtn.getAttribute('aria-pressed')).toBe('true');

    const proresStatus = screen.getByRole('status');
    expect(proresStatus.textContent).toContain('Editing Master Export');
    expect(proresStatus.textContent).toContain('All-Intra Proxy (720p MOV)');
    expect(proresStatus.textContent).toContain('PCM 16-bit WAV');
  });

  it('registers all 4 Wave 57 SEO guides without duplicates, reaches 408 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave57Slugs = [
      'select-long-and-untrimmed-clips-browser-video-editor',
      'delete-all-image-clips-browser-video-editor',
      'fix-hot-and-dead-pixels-video-online-privately',
      'export-all-intra-editing-master-mov-online-privately',
    ];
    for (const slug of wave57Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(408);
    for (const slug of wave57Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/\b[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/\b[4-9]\d\d static SEO\/AEO routes/);
  });
});

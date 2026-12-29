import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  getUnusedMediaIds,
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

function makeMedia(overrides: Partial<MediaFile> & { id: string; name: string }): MediaFile {
  return {
    file: new File(['data'], overrides.name, { type: 'video/mp4' }),
    url: `blob:https://clipsafe.local/${overrides.id}`,
    duration: 10,
    width: 1920,
    height: 1080,
    size: 2048,
    type: 'video',
    addedAt: 1000,
    isOffline: false,
    ...overrides,
  };
}

describe('Wave 53: getUnusedMediaIds, removeUnusedMedia, selectClipsWithOfflineMedia, selectClipsOnHiddenTracks, HorizonLevel/ExtractFrames Presets & 392 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getUnusedMediaIds returns unreferenced media IDs in order and removeUnusedMedia is a no-op when empty and single-snapshot undoable/redoable without revoking blob URLs', () => {
    const origRevoke = URL.revokeObjectURL;
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeSpy,
    });

    try {
      const mUsed = makeMedia({ id: 'm-used', name: 'used.mp4' });
      const mUnused1 = makeMedia({ id: 'm-unused-1', name: 'unused1.mp4' });
      const mUnused2 = makeMedia({ id: 'm-unused-2', name: 'unused2.mp3', type: 'audio' });
      const clipUsed = makeClip({ id: 'c1', trackId: 'v1', sourceFileId: 'm-used' });

      expect(getUnusedMediaIds([mUsed, mUnused1, mUnused2], { c1: clipUsed })).toEqual([
        'm-unused-1',
        'm-unused-2',
      ]);
      expect(getUnusedMediaIds([mUsed], { c1: clipUsed })).toEqual([]);

      // No-op when all media is used -> does not push undo history
      useEditorStore.setState({
        mediaFiles: [mUsed],
        clips: { c1: clipUsed },
        past: [],
        future: [],
        liveAnnouncement: '',
      });
      expect(useEditorStore.getState().removeUnusedMedia()).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(0);
      expect(useEditorStore.getState().liveAnnouncement).toBe('No unused media to remove');

      // Remove 2 unused items in a single undoable snapshot
      useEditorStore.setState({
        mediaFiles: [mUsed, mUnused1, mUnused2],
        clips: { c1: clipUsed },
        past: [],
        future: [],
        liveAnnouncement: '',
      });

      const removed = useEditorStore.getState().removeUnusedMedia();
      expect(removed).toBe(2);
      expect(useEditorStore.getState().mediaFiles.map((m) => m.id)).toEqual(['m-used']);
      expect(useEditorStore.getState().past).toHaveLength(1);
      expect(useEditorStore.getState().past[0].description).toBe('Remove unused media');
      expect(useEditorStore.getState().liveAnnouncement).toBe('Removed 2 unused media items');
      // Must NOT revoke blob URLs so Undo restores playable previews cleanly
      expect(revokeSpy).not.toHaveBeenCalled();

      // Undo restores all 3 media items with intact blob URLs & File objects
      useEditorStore.getState().undo();
      const restored = useEditorStore.getState().mediaFiles;
      expect(restored.map((m) => m.id)).toEqual(['m-used', 'm-unused-1', 'm-unused-2']);
      expect(restored[1].url).toBe(mUnused1.url);
      expect(restored[1].file).toBe(mUnused1.file);
      expect(useEditorStore.getState().future).toHaveLength(1);

      // Redo removes them again
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().mediaFiles.map((m) => m.id)).toEqual(['m-used']);
    } finally {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: origRevoke,
      });
    }
  });

  it('selectClipsWithOfflineMedia and selectClipsOnHiddenTracks order chronologically, skip locked tracks & text clips for offline check, and push no undo history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Hidden', muted: false, locked: false, visible: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Hidden', muted: false, locked: false, visible: false, height: 64 },
      { id: 'v4', type: 'video', label: 'V4 Locked Hidden', muted: false, locked: true, visible: false, height: 64 },
    ];
    const mOnline = makeMedia({ id: 'm-online', name: 'online.mp4', isOffline: false });
    const mOffline = makeMedia({ id: 'm-offline', name: 'offline.mp4', isOffline: true, url: '', file: undefined });

    const clips: Record<string, Clip> = {
      onlineClip: makeClip({ id: 'onlineClip', trackId: 'v1', sourceFileId: 'm-online', startOnTimeline: 0 }),
      textClip: makeClip({ id: 'textClip', trackId: 'v1', type: 'text', sourceFileId: '', startOnTimeline: 1 }),
      offlineLate: makeClip({ id: 'offlineLate', trackId: 'v1', sourceFileId: 'm-offline', startOnTimeline: 8 }),
      offlineMissingV2: makeClip({ id: 'offlineMissingV2', trackId: 'v2', sourceFileId: 'm-deleted', startOnTimeline: 4 }),
      offlineTieV1: makeClip({ id: 'offlineTieV1', trackId: 'v1', sourceFileId: 'm-offline', startOnTimeline: 4 }),
      offlineLocked: makeClip({ id: 'offlineLocked', trackId: 'v4', sourceFileId: 'm-offline', startOnTimeline: 2 }),
      hiddenEarlyV3: makeClip({ id: 'hiddenEarlyV3', trackId: 'v3', sourceFileId: 'm-online', startOnTimeline: 1 }),
      hiddenTieV3: makeClip({ id: 'hiddenTieV3', trackId: 'v3', sourceFileId: 'm-online', startOnTimeline: 4 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      mediaFiles: [mOnline, mOffline],
      selection: ['onlineClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // selectClipsWithOfflineMedia
    const offlineCount = useEditorStore.getState().selectClipsWithOfflineMedia();
    expect(offlineCount).toBe(3);
    expect(useEditorStore.getState().selection).toEqual([
      'offlineTieV1',
      'offlineMissingV2',
      'offlineLate',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 3 offline media clips');

    // selectClipsOnHiddenTracks
    const hiddenCount = useEditorStore.getState().selectClipsOnHiddenTracks();
    expect(hiddenCount).toBe(3);
    expect(useEditorStore.getState().selection).toEqual([
      'hiddenEarlyV3',
      'offlineMissingV2',
      'hiddenTieV3',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 3 clips on hidden tracks');

    // Empty states
    useEditorStore.setState({
      tracks: [{ id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 }],
      clips: { onlineClip: clips.onlineClip },
      mediaFiles: [mOnline],
    });
    expect(useEditorStore.getState().selectClipsWithOfflineMedia()).toBe(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked clips with offline media');
    expect(useEditorStore.getState().selectClipsOnHiddenTracks()).toBe(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked clips on hidden tracks');
  });

  it('ToolBarOverflowMenu conditionally shows Wave 53 actions with accurate counts and triggers store updates + toasts', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Hidden', muted: false, locked: false, visible: false, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, visible: false, height: 64 },
    ];
    const mOnline = makeMedia({ id: 'm-online', name: 'online.mp4' });
    const mOffline = makeMedia({ id: 'm-offline', name: 'offline.mp4', isOffline: true, url: '', file: undefined });
    const mUnused = makeMedia({ id: 'm-unused', name: 'unused.mp4' });

    const clips: Record<string, Clip> = {
      cOnline: makeClip({ id: 'cOnline', trackId: 'v1', sourceFileId: 'm-online', startOnTimeline: 0 }),
      cHiddenOffline: makeClip({ id: 'cHiddenOffline', trackId: 'v2', sourceFileId: 'm-offline', startOnTimeline: 5 }),
      cLockedHiddenOffline: makeClip({ id: 'cLockedHiddenOffline', trackId: 'v3', sourceFileId: 'm-offline', startOnTimeline: 2 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      mediaFiles: [mOnline, mOffline, mUnused],
      selection: [],
      past: [],
      future: [],
    });

    const noop = vi.fn();
    render(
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

    const hiddenBtn = screen.getByText('Select Clips on Hidden Tracks (1)');
    const offlineBtn = screen.getByText('Select Offline Media Clips (1)');
    const unusedBtn = screen.getByText('Remove Unused Media (1)');

    act(() => {
      fireEvent.click(hiddenBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cHiddenOffline']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 clip on hidden tracks');

    act(() => {
      fireEvent.click(offlineBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cHiddenOffline']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 offline media clip');

    act(() => {
      fireEvent.click(unusedBtn);
    });
    expect(useEditorStore.getState().mediaFiles.map((m) => m.id)).toEqual(['m-online', 'm-offline']);
    expect(toastSpy).toHaveBeenCalledWith('Removed 1 unused media item');
    expect(screen.queryByText(/Remove Unused Media/)).toBeNull();
  });

  it('HorizonLevelTool and ExtractFramesTool render 4 aria-pressed presets and polite role="status" live readouts', () => {
    const sampleFile = new File(['mock-video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:https://clipsafe.local/clip',
      name: 'clip.mp4',
      size: 1024 * 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. HorizonLevelTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.HorizonLevelTool} />
      </MemoryRouter>,
    );

    const horizonPresets = [
      'Subtle Tilt (+1.5°)',
      'Level Right (+3°)',
      'Level Left (-3°)',
      'Dutch Angle (+8°, No Crop)',
    ];
    for (const label of horizonPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const dutchBtn = screen.getByRole('button', { name: 'Dutch Angle (+8°, No Crop)' });
    fireEvent.click(dutchBtn);
    expect(dutchBtn.getAttribute('aria-pressed')).toBe('true');

    const horizonStatus = screen.getByRole('status');
    expect(horizonStatus.textContent).toContain('Horizon Level');
    expect(horizonStatus.textContent).toContain('+8.0°');
    expect(horizonStatus.textContent).toContain('No auto-crop');
    unmount();

    // 2. ExtractFramesTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.ExtractFramesTool} />
      </MemoryRouter>,
    );

    const extractPresets = [
      'Storyboard (0.5 fps JPG)',
      '1 Frame / Sec (PNG)',
      'Action Burst (4 fps PNG)',
      'Compact Web (2 fps JPG)',
    ];
    for (const label of extractPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const burstBtn = screen.getByRole('button', { name: 'Action Burst (4 fps PNG)' });
    fireEvent.click(burstBtn);
    expect(burstBtn.getAttribute('aria-pressed')).toBe('true');

    const extractStatus = screen.getByRole('status');
    expect(extractStatus.textContent).toContain('Frame Export');
    expect(extractStatus.textContent).toContain('4.0 fps');
    expect(extractStatus.textContent).toContain('Lossless PNG');
    expect(extractStatus.textContent).toContain('1920px max width');
  });

  it('registers all 4 Wave 53 SEO guides without duplicates and matches 392 sitemap routes', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave53Slugs = [
      'remove-unused-media-browser-video-editor',
      'select-offline-media-and-hidden-track-clips-browser-video-editor',
      'straighten-tilted-horizon-video-online-privately',
      'extract-video-frames-to-zip-online-privately',
    ];
    for (const slug of wave53Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(392);
    for (const slug of wave53Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }
  });
});

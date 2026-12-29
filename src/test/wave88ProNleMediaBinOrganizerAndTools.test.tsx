import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  HIGH_RES_MIN_HEIGHT,
  HIGH_RES_MIN_WIDTH,
  MEDIA_COLOR_TAGS,
  MEDIA_COLOR_TAG_MAP,
  SMART_BINS,
  SMART_BIN_MAP,
  computeMediaBinStats,
  filterMediaBySmartBin,
  findUnusedMediaAssets,
  findUsedMediaIds,
  getMediaColorTag,
  getSmartBin,
  type MediaColorTagId,
  type OrganizerMediaAsset,
  type OrganizerTrack,
} from '@/lib/mediaBinOrganizer';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';

const MOCK_CTX: BuildArgsContext = {
  duration: 30,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasExtraFile: false,
  extraFileName: undefined,
  hasAudio: true,
};

function buildToolParams(tool: FilterToolConfig, overrides: Partial<ParamRecord> = {}): ParamRecord {
  const entries: Array<[string, string | number | boolean]> = tool.params.map((param) => [
    param.id,
    param.defaultValue,
  ]);
  for (const [key, val] of Object.entries(overrides)) {
    if (val !== undefined) {
      entries.push([key, val]);
    }
  }
  return Object.fromEntries(entries);
}

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'V1',
    muted: false,
    locked: false,
    visible: true,
    height: 64,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'a-roll.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 5,
    filters: [],
    color: '#3b82f6',
    label: 'A-Roll Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeMediaFile(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'media-1',
    url: 'blob:https://clipsafe.local/media-1',
    name: 'a-roll-4k.mp4',
    duration: 12.5,
    width: 3840,
    height: 2160,
    size: 2048000,
    type: 'video',
    addedAt: 1700000000000,
    ...overrides,
  };
}

describe('Wave 88 — Media Bin Smart Folders, Color Tagging & Unused-Asset Cleanup Engine + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 88 Project',
      tracks: [
        makeTrack({ id: 'v1', label: 'V1', locked: false }),
        makeTrack({ id: 'a1', type: 'audio', label: 'A1', locked: false }),
      ],
      mediaFiles: [],
      clips: {},
      selection: [],
      past: [],
      future: [],
      duration: 10,
      liveAnnouncement: '',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. mediaBinOrganizer.ts — pure zero-dep engine', () => {
    const sampleMedia: readonly OrganizerMediaAsset[] = Object.freeze([
      Object.freeze({
        id: 'm-aroll',
        name: 'Interview_CamA_4K.mp4',
        type: 'video',
        duration: 42.5,
        width: 3840,
        height: 2160,
      }),
      Object.freeze({
        id: 'm-broll-hd',
        name: 'City_Drone_1080p.mp4',
        type: 'video',
        duration: 15.25,
        width: 1920,
        height: 1080,
      }),
      Object.freeze({
        id: 'm-broll-sd',
        name: 'Archive_Take02_720p.mp4',
        type: 'video',
        duration: 8,
        width: 1280,
        height: 720,
      }),
      Object.freeze({
        id: 'm-vertical-hd',
        name: 'Reel_Vertical_1080x1920.mp4',
        type: 'video',
        duration: 6,
        width: 1080,
        height: 1920,
      }),
      Object.freeze({
        id: 'm-music',
        name: 'Ambient_Bed_Master.wav',
        type: 'audio',
        duration: 60,
        width: 0,
        height: 0,
      }),
      Object.freeze({
        id: 'm-logo',
        name: 'Brand_Logo_Overlay.png',
        type: 'image',
        duration: 0,
        width: 512,
        height: 512,
      }),
    ]);

    const sampleTracks: readonly OrganizerTrack[] = Object.freeze([
      Object.freeze({
        id: 'v1',
        clips: Object.freeze([
          Object.freeze({ id: 'c1', mediaId: 'm-aroll' }),
          Object.freeze({ id: 'c2', sourceFileId: 'm-logo' }),
          Object.freeze({ id: 'c3', mediaId: '  m-aroll  ' }),
          Object.freeze({ id: 'c4', mediaId: '   ' }),
          Object.freeze({ id: 'c5', mediaId: null }),
        ]),
      }),
      Object.freeze({
        id: 'a1',
        clips: Object.freeze([Object.freeze({ id: 'c6', mediaId: 'm-music' })]),
      }),
    ]);

    it('exports deeply frozen color tags, smart bins, and safe ReadonlyMap lookups', () => {
      expect(HIGH_RES_MIN_WIDTH).toBe(1920);
      expect(HIGH_RES_MIN_HEIGHT).toBe(1080);

      expect(Object.isFrozen(MEDIA_COLOR_TAGS)).toBe(true);
      expect(MEDIA_COLOR_TAGS).toHaveLength(5);
      for (const tag of MEDIA_COLOR_TAGS) {
        expect(Object.isFrozen(tag)).toBe(true);
        expect(MEDIA_COLOR_TAG_MAP.get(tag.id)).toBe(tag);
        expect(getMediaColorTag(tag.id)).toBe(tag);
      }
      expect(getMediaColorTag('unknown-tag')).toBeUndefined();

      expect(Object.isFrozen(SMART_BINS)).toBe(true);
      expect(SMART_BINS).toHaveLength(7);
      for (const bin of SMART_BINS) {
        expect(Object.isFrozen(bin)).toBe(true);
        expect(SMART_BIN_MAP.get(bin.id)).toBe(bin);
        expect(getSmartBin(bin.id)).toBe(bin);
      }
      expect(getSmartBin('unknown-bin')).toBeUndefined();
    });

    it('findUsedMediaIds collects trimmed mediaId and sourceFileId references across tracks', () => {
      const used = findUsedMediaIds(sampleTracks);
      expect(used.size).toBe(3);
      expect(used.has('m-aroll')).toBe(true);
      expect(used.has('m-logo')).toBe(true);
      expect(used.has('m-music')).toBe(true);
      expect(used.has('m-broll-hd')).toBe(false);
    });

    it('findUnusedMediaAssets returns deeply frozen unreferenced assets without mutating inputs', () => {
      const beforeNames = sampleMedia.map((m) => m.name);
      const unused = findUnusedMediaAssets(sampleMedia, sampleTracks);

      expect(Object.isFrozen(unused)).toBe(true);
      expect(unused.map((m) => m.id)).toEqual(['m-broll-hd', 'm-broll-sd', 'm-vertical-hd']);
      expect(sampleMedia.map((m) => m.name)).toEqual(beforeNames);
      expect(findUnusedMediaAssets([], sampleTracks)).toEqual([]);
    });

    it('filterMediaBySmartBin filters all 7 smart bins, case-insensitive queries, and ReadonlyMap color tags without mutation', () => {
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'all').map((m) => m.id)).toEqual(
        sampleMedia.map((m) => m.id),
      );
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'video').map((m) => m.id)).toEqual([
        'm-aroll',
        'm-broll-hd',
        'm-broll-sd',
        'm-vertical-hd',
      ]);
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'audio').map((m) => m.id)).toEqual([
        'm-music',
      ]);
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'images').map((m) => m.id)).toEqual([
        'm-logo',
      ]);
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'used').map((m) => m.id)).toEqual([
        'm-aroll',
        'm-music',
        'm-logo',
      ]);
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'unused').map((m) => m.id)).toEqual([
        'm-broll-hd',
        'm-broll-sd',
        'm-vertical-hd',
      ]);
      // High-res includes width >= 1920 OR height >= 1080 (including vertical 1080x1920)
      expect(filterMediaBySmartBin(sampleMedia, sampleTracks, 'high-res').map((m) => m.id)).toEqual([
        'm-aroll',
        'm-broll-hd',
        'm-vertical-hd',
      ]);

      // Case-insensitive substring query
      const queryResult = filterMediaBySmartBin(sampleMedia, sampleTracks, 'video', {
        query: '  dRoNe ',
      });
      expect(Object.isFrozen(queryResult)).toBe(true);
      expect(queryResult.map((m) => m.id)).toEqual(['m-broll-hd']);

      // Color tag filtering via ReadonlyMap
      const tagMap: ReadonlyMap<string, MediaColorTagId> = new Map<string, MediaColorTagId>([
        ['m-aroll', 'a-roll'],
        ['m-broll-hd', 'b-roll'],
        ['m-broll-sd', 'b-roll'],
        ['m-music', 'audio-bed'],
        ['m-logo', 'graphics'],
      ]);

      expect(
        filterMediaBySmartBin(sampleMedia, sampleTracks, 'unused', {
          colorTag: 'b-roll',
          colorTagMap: tagMap,
        }).map((m) => m.id),
      ).toEqual(['m-broll-hd', 'm-broll-sd']);

      // Assets missing from colorTagMap default to 'none'
      expect(
        filterMediaBySmartBin(sampleMedia, sampleTracks, 'all', {
          colorTag: 'none',
          colorTagMap: tagMap,
        }).map((m) => m.id),
      ).toEqual(['m-vertical-hd']);

      // Combined bin + query + colorTag
      expect(
        filterMediaBySmartBin(sampleMedia, sampleTracks, 'unused', {
          query: '720p',
          colorTag: 'b-roll',
          colorTagMap: tagMap,
        }).map((m) => m.id),
      ).toEqual(['m-broll-sd']);

      // 'any' ignores color tag restriction
      expect(
        filterMediaBySmartBin(sampleMedia, sampleTracks, 'images', {
          colorTag: 'any',
          colorTagMap: tagMap,
        }).map((m) => m.id),
      ).toEqual(['m-logo']);
    });

    it('computeMediaBinStats handles empty library and clamps NaN/Infinity/negative durations safely', () => {
      const emptyStats = computeMediaBinStats([], []);
      expect(Object.isFrozen(emptyStats)).toBe(true);
      expect(emptyStats).toEqual({
        totalCount: 0,
        videoCount: 0,
        audioCount: 0,
        imageCount: 0,
        usedCount: 0,
        unusedCount: 0,
        totalDurationSec: 0,
        unusedDurationSec: 0,
        summary: 'Media bin is empty (0 assets)',
      });

      const stats = computeMediaBinStats(sampleMedia, sampleTracks);
      expect(Object.isFrozen(stats)).toBe(true);
      expect(stats.totalCount).toBe(6);
      expect(stats.videoCount).toBe(4);
      expect(stats.audioCount).toBe(1);
      expect(stats.imageCount).toBe(1);
      expect(stats.usedCount).toBe(3);
      expect(stats.unusedCount).toBe(3);
      expect(stats.totalDurationSec).toBe(131.75);
      expect(stats.unusedDurationSec).toBe(29.25);
      expect(stats.summary).toBe('6 assets · 3 used · 3 unused');

      const corruptedMedia: OrganizerMediaAsset[] = [
        { id: 'bad-1', name: 'nan.mp4', type: 'video', duration: Number.NaN },
        { id: 'bad-2', name: 'neg.wav', type: 'audio', duration: -45 },
        { id: 'bad-3', name: 'inf.mp4', type: 'video', duration: Number.POSITIVE_INFINITY },
        { id: 'ok-4', name: 'ok.mp4', type: 'video', duration: 10.125 },
      ];
      const safeStats = computeMediaBinStats(corruptedMedia, []);
      expect(safeStats.totalCount).toBe(4);
      expect(safeStats.unusedCount).toBe(4);
      expect(Number.isFinite(safeStats.totalDurationSec)).toBe(true);
      expect(Number.isFinite(safeStats.unusedDurationSec)).toBe(true);
      expect(safeStats.totalDurationSec).toBe(10.125);
      expect(safeStats.unusedDurationSec).toBe(10.125);
    });
  });

  describe('2. ToolBarOverflowMenu — lazy Media Bin Smart Cleanup panel', () => {
    it('renders live used/unused counts and removes unused media while preserving in-use timeline assets', () => {
      const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', label: 'V1' })],
        mediaFiles: [
          makeMediaFile({ id: 'm-used', name: 'Used_Take.mp4', duration: 10 }),
          makeMediaFile({ id: 'm-unused-1', name: 'Unused_Take1.mp4', duration: 6 }),
          makeMediaFile({ id: 'm-unused-2', name: 'Unused_Take2.wav', type: 'audio', duration: 4.5 }),
        ],
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'v1', sourceFileId: 'm-used' }),
        },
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

      expect(screen.getByTestId('media-bin-cleanup-panel')).toBeInTheDocument();
      const statusEl = screen.getByTestId('media-bin-cleanup-status');
      expect(statusEl).toHaveAttribute('role', 'status');
      expect(statusEl).toHaveAttribute('aria-live', 'polite');
      expect(statusEl.textContent).toContain('3 assets · 1 used · 2 unused');
      expect(statusEl.textContent).toContain('1 in timeline · 2 unused (10.5s)');

      const cleanupBtn = screen.getByTestId('media-bin-remove-unused');
      expect(cleanupBtn).not.toHaveAttribute('data-disabled');

      fireEvent.click(cleanupBtn);

      const state = useEditorStore.getState();
      expect(state.mediaFiles.map((m) => m.id)).toEqual(['m-used']);
      expect(state.liveAnnouncement).toBe('Removed 2 unused media assets');
      expect(statusEl.textContent).toContain('Removed 2 unused media assets');
      expect(toastSpy).toHaveBeenCalledWith('Removed 2 unused media assets');
      expect(cleanupBtn).toHaveAttribute('data-disabled');
    });

    it('disables the cleanup button when all media assets are in use or bin is empty', () => {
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

      expect(screen.getByTestId('media-bin-cleanup-status').textContent).toContain(
        'Media bin is empty (0 assets)',
      );
      expect(screen.getByTestId('media-bin-remove-unused')).toHaveAttribute('data-disabled');
    });
  });

  describe('3. Standalone Tool Upgrades — CaptionOutlineTool & CaptionShadowTool', () => {
    it('CaptionOutlineTool defines 4 curated presets, ReadonlyMap-backed getLiveStatus, and valid FFmpeg args', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CaptionOutlineTool;
      expect(tool).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const defaultParams = buildToolParams(tool);
      expect(tool.getLiveStatus?.(defaultParams, MOCK_CTX)).toBe(
        'Bottom-Center · 52px · 4px outline · CRF 22',
      );

      for (const preset of tool.presets ?? []) {
        const merged = buildToolParams(tool, preset.values);
        const status = tool.getLiveStatus?.(merged, MOCK_CTX) ?? '';
        expect(status).toContain('outline');
        expect(status).toContain('CRF');
        const built = tool.buildArgs(merged, 'mp4', MOCK_CTX);
        expect(built.args.join(' ')).toContain('drawtext=');
      }

      // Unknown position falls back safely via ReadonlyMap
      expect(
        tool.getLiveStatus?.(buildToolParams(tool, { position: 'invalid-pos', size: 999 }), MOCK_CTX),
      ).toBe('Bottom-Center · 120px · 4px outline · CRF 22');
    });

    it('CaptionShadowTool defines 4 curated presets, ReadonlyMap-backed getLiveStatus, and valid FFmpeg args', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CaptionShadowTool;
      expect(tool).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const defaultParams = buildToolParams(tool);
      expect(tool.getLiveStatus?.(defaultParams, MOCK_CTX)).toBe(
        'Bottom-Center · 48px · shadow (+4px, +4px) · CRF 22',
      );

      const retroPreset = (tool.presets ?? []).find((p) => p.label === 'Retro Offset Left');
      expect(retroPreset).toBeDefined();
      expect(tool.getLiveStatus?.(buildToolParams(tool, retroPreset?.values), MOCK_CTX)).toBe(
        'Top-Center · 52px · shadow (-6px, +6px) · CRF 20',
      );

      for (const preset of tool.presets ?? []) {
        const merged = buildToolParams(tool, preset.values);
        const built = tool.buildArgs(merged, 'mp4', MOCK_CTX);
        expect(built.args.join(' ')).toContain('drawtext=');
      }
    });

    it('GenericFilterTool renders 4 aria-pressed presets and updates polite role="status" for CaptionOutlineTool & CaptionShadowTool', () => {
      const sampleFile = new File(['mock-video'], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(sampleFile, {
        url: 'blob:https://clipsafe.local/sample',
        name: 'sample.mp4',
        size: 1024 * 1024,
        duration: 15,
        width: 1920,
        height: 1080,
      });

      const outlineView = render(
        <MemoryRouter>
          <GenericFilterTool config={TEXT_CAPTIONS_CONFIGS.CaptionOutlineTool} />
        </MemoryRouter>,
      );

      const shortsBtn = screen.getByRole('button', { name: 'Shorts Impact' });
      expect(shortsBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(shortsBtn);
      expect(shortsBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('status').textContent).toContain('Center · 68px · 7px outline · CRF 18');

      outlineView.unmount();

      render(
        <MemoryRouter>
          <GenericFilterTool config={TEXT_CAPTIONS_CONFIGS.CaptionShadowTool} />
        </MemoryRouter>,
      );

      const retroBtn = screen.getByRole('button', { name: 'Retro Offset Left' });
      expect(retroBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(retroBtn);
      expect(retroBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('status').textContent).toContain(
        'Top-Center · 52px · shadow (-6px, +6px) · CRF 20',
      );
    });
  });
});

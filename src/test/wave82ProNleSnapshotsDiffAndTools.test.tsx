import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  PROJECT_SNAPSHOTS_STORAGE_KEY,
  createProjectSnapshot,
  diffProjectSnapshots,
  loadProjectSnapshots,
  saveProjectSnapshots,
} from '@/lib/projectSnapshots';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import type { BuildArgsContext, FilterToolConfig, ParamRecord } from '@/components/tools/GenericFilterTool';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';

const MOCK_CTX: BuildArgsContext = {
  duration: 60,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasExtraFile: true,
  extraFileName: 'logo.png',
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
    sourceFileName: 'intro.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Intro Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 82 — Project Snapshot Versioning, Timeline Diff Manager & 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    window.localStorage.removeItem(PROJECT_SNAPSHOTS_STORAGE_KEY);
    useEditorStore.setState({
      projectName: 'Demo Edit',
      tracks: [makeTrack({ id: 'v1', label: 'V1' }), makeTrack({ id: 'a1', type: 'audio', label: 'A1' })],
      mediaFiles: [],
      clips: {},
      selection: [],
      duration: 0,
      liveAnnouncement: '',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. projectSnapshots.ts — creation, sanitization, diffing & storage', () => {
    it('creates deeply frozen snapshots, strips control characters, and clamps non-finite/negative numbers to 0', () => {
      const v1 = makeTrack({ id: 'v1', label: 'Video 1' });
      const a1 = makeTrack({ id: 'a1', type: 'audio', label: 'Audio 1' });
      const clip1 = makeClip({
        id: 'c1',
        trackId: 'v1',
        label: 'Opening\r\nScene\u0007\tCut',
        startOnTimeline: Number.NaN,
        duration: -5,
      });
      const clip2 = makeClip({
        id: 'c2',
        trackId: 'a1',
        label: 'Voiceover',
        startOnTimeline: 2.5,
        duration: Number.POSITIVE_INFINITY,
      });

      const snapshot = createProjectSnapshot({
        id: 'snap-1\u0000',
        label: '  Rough\nCut\t#1\u001F  ',
        tracks: [v1, a1],
        clips: { c1: clip1, c2: clip2 },
        totalDuration: Number.NaN,
        createdAt: '2026-12-29T12:00:00.000Z',
      });

      expect(Object.isFrozen(snapshot)).toBe(true);
      expect(Object.isFrozen(snapshot.clips)).toBe(true);
      expect(Object.isFrozen(snapshot.clips[0])).toBe(true);
      expect(snapshot.id).toBe('snap-1');
      expect(snapshot.label).toBe('Rough Cut #1');
      expect(snapshot.trackCount).toBe(2);
      expect(snapshot.clipCount).toBe(2);
      expect(snapshot.totalDuration).toBe(0);
      expect(snapshot.clips[0]).toEqual({
        id: 'c1',
        name: 'Opening Scene Cut',
        trackId: 'v1',
        startTime: 0,
        duration: 0,
      });
      expect(snapshot.clips[1]).toEqual({
        id: 'c2',
        name: 'Voiceover',
        trackId: 'a1',
        startTime: 2.5,
        duration: 0,
      });
    });

    it('diffs added, removed, moved, resized, and track-reassigned clips with concise summary', () => {
      const tracksBefore = [makeTrack({ id: 'v1' }), makeTrack({ id: 'v2' })];
      const tracksAfter = [makeTrack({ id: 'v1' }), makeTrack({ id: 'v2' }), makeTrack({ id: 'a1', type: 'audio' })];

      const older = createProjectSnapshot({
        id: 'snap-old',
        label: 'v1',
        tracks: tracksBefore,
        clips: [
          makeClip({ id: 'c-keep', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
          makeClip({ id: 'c-move', trackId: 'v1', startOnTimeline: 5, duration: 4 }),
          makeClip({ id: 'c-remove', trackId: 'v2', startOnTimeline: 1, duration: 3 }),
        ],
        totalDuration: 9,
        createdAt: '2026-12-29T12:00:00.000Z',
      });

      const newer = createProjectSnapshot({
        id: 'snap-new',
        label: 'v2',
        tracks: tracksAfter,
        clips: [
          makeClip({ id: 'c-keep', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
          makeClip({ id: 'c-move', trackId: 'v2', startOnTimeline: 6.5, duration: 4 }),
          makeClip({ id: 'c-add-1', trackId: 'v1', startOnTimeline: 10.5, duration: 3 }),
          makeClip({ id: 'c-add-2', trackId: 'a1', startOnTimeline: 0, duration: 13.5 }),
        ],
        totalDuration: 13.5,
        createdAt: '2026-12-29T12:05:00.000Z',
      });

      const diff = diffProjectSnapshots(older, newer);
      expect(Object.isFrozen(diff)).toBe(true);
      expect(diff.addedClipIds).toEqual(['c-add-1', 'c-add-2']);
      expect(diff.removedClipIds).toEqual(['c-remove']);
      expect(diff.movedOrResizedClipIds).toEqual(['c-move']);
      expect(diff.durationDeltaSeconds).toBe(4.5);
      expect(diff.trackCountDelta).toBe(1);
      expect(diff.summary).toBe('+2 added, -1 removed, 1 moved, +1 track (+4.5s)');

      // Unchanged snapshot diff
      const unchanged = diffProjectSnapshots(older, older);
      expect(unchanged.addedClipIds).toEqual([]);
      expect(unchanged.removedClipIds).toEqual([]);
      expect(unchanged.movedOrResizedClipIds).toEqual([]);
      expect(unchanged.durationDeltaSeconds).toBe(0);
      expect(unchanged.trackCountDelta).toBe(0);
      expect(unchanged.summary).toBe('No timeline changes');
    });

    it('detects clip resize within same startTime and trackId', () => {
      const tracks = [makeTrack({ id: 'v1' })];
      const older = createProjectSnapshot({
        id: 's1',
        tracks,
        clips: [makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10 })],
        totalDuration: 10,
      });
      const newer = createProjectSnapshot({
        id: 's2',
        tracks,
        clips: [makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 7.5 })],
        totalDuration: 7.5,
      });

      const diff = diffProjectSnapshots(older, newer);
      expect(diff.movedOrResizedClipIds).toEqual(['c1']);
      expect(diff.durationDeltaSeconds).toBe(-2.5);
      expect(diff.summary).toBe('1 moved (-2.5s)');
    });

    it('safely saves, caps, loads, validates schema, and handles corrupt JSON or throwing localStorage', () => {
      const tracks = [makeTrack({ id: 'v1' })];
      const snaps = Array.from({ length: 5 }, (_, i) =>
        createProjectSnapshot({
          id: `s-${i + 1}`,
          label: `Snap ${i + 1}`,
          tracks,
          clips: [makeClip({ id: `c-${i + 1}`, duration: i + 1 })],
          totalDuration: i + 1,
          createdAt: `2026-12-29T12:0${i}:00.000Z`,
        }),
      );

      const saved = saveProjectSnapshots(snaps, 3);
      expect(saved).toHaveLength(3);
      expect(saved.map((s) => s.id)).toEqual(['s-3', 's-4', 's-5']);

      const loaded = loadProjectSnapshots();
      expect(loaded).toHaveLength(3);
      expect(loaded.map((s) => s.id)).toEqual(['s-3', 's-4', 's-5']);
      expect(Object.isFrozen(loaded)).toBe(true);

      // Corrupt JSON falls back cleanly to []
      window.localStorage.setItem(PROJECT_SNAPSHOTS_STORAGE_KEY, '{not-valid-json');
      expect(loadProjectSnapshots()).toEqual([]);

      // Invalid schema entries are filtered out
      window.localStorage.setItem(
        PROJECT_SNAPSHOTS_STORAGE_KEY,
        JSON.stringify([{ bad: true }, snaps[0]]),
      );
      const filtered = loadProjectSnapshots();
      expect(filtered).toHaveLength(1);
      expect(filtered[0].id).toBe('s-1');

      // Throwing storage never crashes
      const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError');
      });
      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
      expect(loadProjectSnapshots()).toEqual([]);
      expect(saveProjectSnapshots(snaps, 2)).toHaveLength(2);
      getSpy.mockRestore();
      setSpy.mockRestore();
    });
  });

  describe('2. Lazy ToolBarOverflowMenu — Save Project Snapshot action', () => {
    it('saves a snapshot, persists it, and announces diff on subsequent snapshots via toast + liveAnnouncement', () => {
      const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');
      const clip1 = makeClip({ id: 'clip-1', trackId: 'v1', startOnTimeline: 0, duration: 8 });
      useEditorStore.setState({
        projectName: 'Launch Trailer',
        clips: { 'clip-1': clip1 },
        duration: 8,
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

      const saveSnapshotItem = screen.getByTestId('menu-save-project-snapshot');
      expect(saveSnapshotItem).toHaveTextContent('Save Project Snapshot');

      // First snapshot
      fireEvent.click(saveSnapshotItem);
      expect(loadProjectSnapshots()).toHaveLength(1);
      expect(useEditorStore.getState().liveAnnouncement).toContain('Launch Trailer #1');
      expect(useEditorStore.getState().liveAnnouncement).toContain('1 clip');
      expect(toastSpy).toHaveBeenCalledTimes(1);

      // Edit timeline (add a clip & increase duration) and save second snapshot
      const clip2 = makeClip({ id: 'clip-2', trackId: 'v1', startOnTimeline: 8, duration: 4.5 });
      act(() => {
        useEditorStore.setState({
          clips: { 'clip-1': clip1, 'clip-2': clip2 },
          duration: 12.5,
        });
      });

      fireEvent.click(saveSnapshotItem);
      expect(loadProjectSnapshots()).toHaveLength(2);
      expect(useEditorStore.getState().liveAnnouncement).toContain('Launch Trailer #2');
      expect(useEditorStore.getState().liveAnnouncement).toContain('+1 added (+4.5s)');
      expect(toastSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('3. Upgraded standalone tools (ImageOverlayTool & CountdownTimerTool)', () => {
    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on ImageOverlayTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.ImageOverlayTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![0].values), MOCK_CTX);
      expect(presetStatus).toContain('Top-Right');
      expect(presetStatus).toContain('160px wide');
      expect(presetStatus).toContain('85% opacity');
      expect(presetStatus).toContain('24px margin');
      expect(presetStatus).toContain('CRF 20');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { position: 'unknown', width: 240, opacity: 0.5 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('Top-Right');
      expect(fallbackStatus).toContain('240px wide');
      expect(fallbackStatus).toContain('50% opacity');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![2].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('overlay=(W-w)/2:(H-h)/2');
    });

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on CountdownTimerTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CountdownTimerTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![1].values), MOCK_CTX);
      expect(presetStatus).toContain('30s countdown');
      expect(presetStatus).toContain('Top-Right');
      expect(presetStatus).toContain('72px');
      expect(presetStatus).toContain('Box 65%');
      expect(presetStatus).toContain('CRF 20');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { start: 15, position: 'invalid', fontSize: 64 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('15s countdown');
      expect(fallbackStatus).toContain('Center');
      expect(fallbackStatus).toContain('64px');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![0].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawtext');
    });
  });
});

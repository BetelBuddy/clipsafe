import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  DEFAULT_FLASH_FRAME_MAX_SEC,
  DEFAULT_MIN_GAP_SEC,
  computeRippleCloseAllGapsPlan,
  detectFlashFrames,
  detectTimelineGaps,
  summarizeGapReport,
  type GapCleanerTrack,
} from '@/lib/timelineGapCleaner';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import type { BuildArgsContext, FilterToolConfig, ParamRecord } from '@/components/tools/GenericFilterTool';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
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
    sourceFileName: 'scene.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 5,
    filters: [],
    color: '#3b82f6',
    label: 'Scene Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 86 — Timeline Gap & Flash-Frame Cleaner + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 86 Project',
      tracks: [
        makeTrack({ id: 'v1', label: 'V1', locked: false }),
        makeTrack({ id: 'v2', label: 'V2 Locked', locked: true }),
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

  describe('1. timelineGapCleaner.ts — pure zero-dep engine', () => {
    it('exports expected defaults and handles empty tracks and contiguous clips', () => {
      expect(DEFAULT_MIN_GAP_SEC).toBe(0.001);
      expect(DEFAULT_FLASH_FRAME_MAX_SEC).toBe(0.1);

      expect(detectTimelineGaps([])).toEqual([]);
      const emptyTrack: GapCleanerTrack[] = [{ id: 'v1', clips: [] }];
      expect(detectTimelineGaps(emptyTrack)).toEqual([]);

      const contiguous: GapCleanerTrack[] = [
        {
          id: 'v1',
          clips: [
            { id: 'c1', startTime: 0, duration: 4 },
            { id: 'c2', startTime: 4, duration: 3 },
            { id: 'c3', startTime: 7, duration: 2 },
          ],
        },
      ];
      const gaps = detectTimelineGaps(contiguous, { includeLeadingGap: true });
      expect(gaps).toEqual([]);
      expect(Object.isFrozen(gaps)).toBe(true);
    });

    it('detects multiple gaps, classifies micro vs standard gaps, respects includeLeadingGap, flags locked tracks, and sanitizes NaN/negative inputs', () => {
      const tracks: GapCleanerTrack[] = [
        {
          id: 'v1',
          locked: false,
          clips: [
            { id: 'c2', startTime: 6.05, duration: 2 },
            { id: 'c1', startTime: 1.5, duration: 4.5 }, // ends at 6.0 -> 0.05s micro-gap before c2
            { id: 'c3', startTime: 10.05, duration: 3 }, // 2.0s standard gap after c2 (ends 8.05)
          ],
        },
        {
          id: 'v2-locked',
          locked: true,
          clips: [
            { id: 'l1', startTime: Number.NaN, duration: 2 }, // clamped to 0..2
            { id: 'l2', startTime: 3.5, duration: -4 }, // duration clamped to 0, 1.5s gap
          ],
        },
      ];

      const withoutLeading = detectTimelineGaps(tracks);
      expect(withoutLeading).toHaveLength(3);
      expect(Object.isFrozen(withoutLeading)).toBe(true);
      expect(Object.isFrozen(withoutLeading[0])).toBe(true);

      // Micro-gap on v1
      expect(withoutLeading[0]).toEqual({
        trackId: 'v1',
        startTime: 6,
        endTime: 6.05,
        duration: 0.05,
        isMicroGap: true,
        isLeadingGap: false,
        locked: false,
        beforeClipId: 'c1',
        afterClipId: 'c2',
      });

      // Standard gap on v1
      expect(withoutLeading[1]).toEqual({
        trackId: 'v1',
        startTime: 8.05,
        endTime: 10.05,
        duration: 2,
        isMicroGap: false,
        isLeadingGap: false,
        locked: false,
        beforeClipId: 'c2',
        afterClipId: 'c3',
      });

      // Locked track gap with sanitized NaN startTime
      expect(withoutLeading[2]).toEqual({
        trackId: 'v2-locked',
        startTime: 2,
        endTime: 3.5,
        duration: 1.5,
        isMicroGap: false,
        isLeadingGap: false,
        locked: true,
        beforeClipId: 'l1',
        afterClipId: 'l2',
      });

      // Including leading gap picks up 0 -> 1.5 on v1
      const withLeading = detectTimelineGaps(tracks, { includeLeadingGap: true });
      expect(withLeading).toHaveLength(4);
      expect(withLeading[0]).toEqual({
        trackId: 'v1',
        startTime: 0,
        endTime: 1.5,
        duration: 1.5,
        isMicroGap: false,
        isLeadingGap: true,
        locked: false,
        beforeClipId: null,
        afterClipId: 'c1',
      });
    });

    it('detects flash frames at and below threshold while ignoring normal, zero, negative, and NaN durations', () => {
      const tracks: GapCleanerTrack[] = [
        {
          id: 'v1',
          locked: false,
          clips: [
            { id: 'sliver-1', name: 'Accidental\nSliver', startTime: 0, duration: 0.033 },
            { id: 'boundary', name: 'Exact Boundary', startTime: 1, duration: 0.1 },
            { id: 'normal', name: 'Normal Clip', startTime: 2, duration: 0.101 },
            { id: 'zero', name: 'Zero', startTime: 3, duration: 0 },
            { id: 'neg', name: 'Neg', startTime: 4, duration: -0.05 },
            { id: 'nan', name: 'NaN', startTime: 5, duration: Number.NaN },
          ],
        },
        {
          id: 'v2',
          locked: true,
          clips: [{ id: 'locked-sliver', startTime: 0, duration: 0.04 }],
        },
      ];

      const flashFrames = detectFlashFrames(tracks);
      expect(Object.isFrozen(flashFrames)).toBe(true);
      expect(flashFrames).toHaveLength(3);
      expect(flashFrames[0]).toEqual({
        trackId: 'v1',
        clipId: 'sliver-1',
        clipName: 'Accidental Sliver',
        startTime: 0,
        duration: 0.033,
        locked: false,
      });
      expect(flashFrames[1].clipId).toBe('boundary');
      expect(flashFrames[1].duration).toBe(0.1);
      expect(flashFrames[2]).toEqual({
        trackId: 'v2',
        clipId: 'locked-sliver',
        clipName: 'locked-sliver',
        startTime: 0,
        duration: 0.04,
        locked: true,
      });
    });

    it('computes immutable ripple close-all-gaps plans respecting locked tracks and optional flash-frame removal', () => {
      const inputTracks: GapCleanerTrack[] = [
        {
          id: 'v1',
          locked: false,
          clips: [
            { id: 'c1', name: 'A', startTime: 0, duration: 4 },
            { id: 'f1', name: 'Flash', startTime: 4, duration: 0.05 },
            { id: 'c2', name: 'B', startTime: 6.05, duration: 3 },
            { id: 'f2', name: 'Tail Flash', startTime: 9.05, duration: 0.04 },
          ],
        },
        {
          id: 'v2',
          locked: true,
          clips: [
            { id: 'l1', name: 'Locked 1', startTime: 1, duration: 2 },
            { id: 'l2', name: 'Locked 2', startTime: 5, duration: 2 },
          ],
        },
      ];

      // Close gaps only (keep flash frames)
      const gapOnlyPlan = computeRippleCloseAllGapsPlan(inputTracks, {
        respectLockedTracks: true,
        removeFlashFrames: false,
      });
      expect(Object.isFrozen(gapOnlyPlan)).toBe(true);
      expect(Object.isFrozen(gapOnlyPlan.updatedTracks)).toBe(true);
      expect(gapOnlyPlan.closedGapCount).toBe(1);
      expect(gapOnlyPlan.totalTimeRemovedSec).toBe(2);
      expect(gapOnlyPlan.removedFlashFrameCount).toBe(0);
      expect(gapOnlyPlan.skippedLockedTrackIds).toEqual(['v2']);
      expect(gapOnlyPlan.updatedTracks[0].clips.map((c) => [c.id, c.startTime])).toEqual([
        ['c1', 0],
        ['f1', 4],
        ['c2', 4.05],
        ['f2', 7.05],
      ]);
      // Locked track untouched
      expect(gapOnlyPlan.updatedTracks[1].clips.map((c) => [c.id, c.startTime])).toEqual([
        ['l1', 1],
        ['l2', 5],
      ]);
      // Original input untouched (immutability)
      expect(inputTracks[0].clips[2].startTime).toBe(6.05);

      // Remove flash frames & close all gaps
      const cleanAllPlan = computeRippleCloseAllGapsPlan(inputTracks, {
        respectLockedTracks: true,
        removeFlashFrames: true,
      });
      expect(cleanAllPlan.removedFlashFrameCount).toBe(2);
      expect(cleanAllPlan.removedClipIds).toEqual(['f1', 'f2']);
      expect(cleanAllPlan.closedGapCount).toBe(1);
      // 2.05s interior gap + 0.04s tail flash frame = 2.09s
      expect(cleanAllPlan.totalTimeRemovedSec).toBe(2.09);
      expect(cleanAllPlan.updatedTracks[0].clips.map((c) => [c.id, c.startTime])).toEqual([
        ['c1', 0],
        ['c2', 4],
      ]);

      // Zero-gap no-op
      const noOpPlan = computeRippleCloseAllGapsPlan([
        { id: 'v1', clips: [{ id: 'a', startTime: 0, duration: 5 }] },
      ]);
      expect(noOpPlan.closedGapCount).toBe(0);
      expect(noOpPlan.totalTimeRemovedSec).toBe(0);
      expect(noOpPlan.removedFlashFrameCount).toBe(0);
    });

    it('summarizes gap and flash-frame reports cleanly', () => {
      const cleanSummary = summarizeGapReport([], []);
      expect(Object.isFrozen(cleanSummary)).toBe(true);
      expect(cleanSummary).toEqual({
        totalGaps: 0,
        totalGapDurationSec: 0,
        flashFrameCount: 0,
        affectedTrackCount: 0,
        headline: 'Timeline clean — no gaps or flash frames detected',
      });

      const tracks: GapCleanerTrack[] = [
        {
          id: 'v1',
          clips: [
            { id: 'c1', startTime: 0, duration: 2 },
            { id: 'c2', startTime: 3.5, duration: 0.05 },
          ],
        },
        {
          id: 'a1',
          clips: [
            { id: 'a1-1', startTime: 0, duration: 1 },
            { id: 'a1-2', startTime: 2, duration: 2 },
          ],
        },
      ];
      const gaps = detectTimelineGaps(tracks);
      const flashes = detectFlashFrames(tracks);
      const summary = summarizeGapReport(gaps, flashes);
      expect(summary.totalGaps).toBe(2);
      expect(summary.totalGapDurationSec).toBe(2.5);
      expect(summary.flashFrameCount).toBe(1);
      expect(summary.affectedTrackCount).toBe(2);
      expect(summary.headline).toContain('2 gaps (2.5s)');
      expect(summary.headline).toContain('1 flash frame');
      expect(summary.headline).toContain('2 tracks');
    });
  });

  describe('2. Lazy ToolBarOverflowMenu — Timeline Gap & Flash-Frame Cleaner UI', () => {
    it('renders live gap/flash-frame counts and applies single-snapshot ripple close-all-gaps while preserving locked tracks', () => {
      const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

      useEditorStore.setState({
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
          c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 6, duration: 3 }),
          l1: makeClip({ id: 'l1', trackId: 'v2', startOnTimeline: 0, duration: 2 }),
          l2: makeClip({ id: 'l2', trackId: 'v2', startOnTimeline: 5, duration: 2 }),
        },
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

      const status = screen.getByTestId('gap-cleaner-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).toHaveTextContent('2 gaps (5s)');

      const closeAllBtn = screen.getByTestId('gap-cleaner-close-all');
      expect(closeAllBtn).toHaveTextContent('Close All Gaps (1)');

      fireEvent.click(closeAllBtn);

      const stateAfter = useEditorStore.getState();
      // Single undoable history snapshot
      expect(stateAfter.past).toHaveLength(1);
      // Unlocked track gap closed
      expect(stateAfter.clips.c1.startOnTimeline).toBe(0);
      expect(stateAfter.clips.c2.startOnTimeline).toBe(4);
      // Locked track preserved
      expect(stateAfter.clips.l2.startOnTimeline).toBe(5);
      expect(status).toHaveTextContent('closed 1 gap (2s)');
      expect(toastSpy).toHaveBeenCalledTimes(1);

      // Single undo restores previous timeline position
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(6);
    });

    it('removes unlocked flash frames and closes gaps in a single undoable snapshot while preserving locked flash frames', () => {
      vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

      useEditorStore.setState({
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 3 }),
          flash1: makeClip({ id: 'flash1', trackId: 'v1', startOnTimeline: 3, duration: 0.05 }),
          c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 4.05, duration: 2 }),
          lockedFlash: makeClip({ id: 'lockedFlash', trackId: 'v2', startOnTimeline: 0, duration: 0.04 }),
        },
        selection: ['flash1', 'c2'],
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

      const removeFlashBtn = screen.getByTestId('gap-cleaner-remove-flash-and-close');
      expect(removeFlashBtn).toHaveTextContent('Remove Flash Frames & Close Gaps (1)');

      fireEvent.click(removeFlashBtn);

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past).toHaveLength(1);
      expect(stateAfter.clips.flash1).toBeUndefined();
      expect(stateAfter.clips.c2.startOnTimeline).toBe(3);
      expect(stateAfter.clips.lockedFlash).toBeDefined();
      expect(stateAfter.selection).toEqual(['c2']);

      // Single undo restores removed flash frame and original gap
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.flash1).toBeDefined();
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(4.05);
    });
  });

  describe('3. Upgraded standalone tools (ProgressBarTool & CaptionFadeInTool)', () => {
    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on ProgressBarTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.ProgressBarTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![1].values), MOCK_CTX);
      expect(presetStatus).toBe('Neon Cyan · 8px · Top Edge · CRF 20');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { color: '#123456', height: 14, position: 'invalid', crf: 22 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toBe('Custom Color · 14px · Bottom Edge · CRF 22');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![0].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('overlay=');
    });

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on CaptionFadeInTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CaptionFadeInTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![1].values), MOCK_CTX);
      expect(presetStatus).toBe('Center · 64px · Starts 0.2s · Fade 0.4s · CRF 18');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { position: 'unknown-pos', size: 36, startTime: 1.5, fadeDur: 0.6, crf: 24 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toBe('Bottom-Center · 36px · Starts 1.5s · Fade 0.6s · CRF 24');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![2].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawtext=');
    });
  });
});

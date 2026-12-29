import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  computeFrameHistogramDiff,
  detectSceneCutTimestamps,
  detectAudioBeatMarkers,
  buildTextBasedEditCuts,
} from '@/lib/sceneAndBeatEngine';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

function makeSolidRgbaFrame(
  pixelCount: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(pixelCount * 4);
  for (let i = 0; i < pixelCount * 4; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

function makeSyntheticClickTrack(
  durationSec: number,
  sampleRate: number,
  bpm: number,
): Float32Array {
  const totalSamples = Math.round(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);
  const intervalSec = 60 / bpm;
  const clickLen = Math.round(0.025 * sampleRate);

  for (let t = 0.5; t < durationSec - 0.1; t += intervalSec) {
    const startIdx = Math.round(t * sampleRate);
    for (let i = 0; i < clickLen; i += 1) {
      const idx = startIdx + i;
      if (idx >= 0 && idx < totalSamples) {
        const env = Math.exp((-i / clickLen) * 5);
        samples[idx] += Math.sin((2 * Math.PI * 1000 * i) / sampleRate) * env;
      }
    }
  }
  return samples;
}

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  const duration = overrides.duration ?? 10;
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'scene.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: duration,
    duration,
    sourceDuration: Math.max(duration, 30),
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: 'Scene Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

describe('Wave 72 — Pro-NLE Local Scene-Cut Detection, Audio Beat-Marker Engine, Text-Based Editing & Tool Upgrades', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useEditorStore.getState().resetProject();
  });

  it('computes normalized RGB/luma histogram diff and detects synthetic hard scene cuts with refractory suppression and empty/mismatched safety', () => {
    const darkFrame = makeSolidRgbaFrame(64, 10, 12, 16);
    const darkFrameClone = makeSolidRgbaFrame(64, 10, 12, 16);
    const brightRedFrame = makeSolidRgbaFrame(64, 240, 20, 20);
    const brightBlueFrame = makeSolidRgbaFrame(64, 20, 40, 245);
    const brightGreenFrame = makeSolidRgbaFrame(64, 20, 235, 30);

    // Identical frames -> 0, completely disjoint frames -> ~1
    expect(computeFrameHistogramDiff(darkFrame, darkFrameClone)).toBe(0);
    const diffDarkToRed = computeFrameHistogramDiff(darkFrame, brightRedFrame);
    expect(diffDarkToRed).toBeGreaterThan(0.7);
    expect(diffDarkToRed).toBeLessThanOrEqual(1);

    // Empty / mismatched buffer safety
    expect(computeFrameHistogramDiff(new Uint8ClampedArray(0), darkFrame)).toBe(0);
    expect(computeFrameHistogramDiff(darkFrame, new Uint8ClampedArray(8))).toBe(0);

    // < 2 frames -> []
    expect(detectSceneCutTimestamps([])).toEqual([]);
    expect(detectSceneCutTimestamps([{ timeSeconds: 0, rgba: darkFrame }])).toEqual([]);

    // Hard cuts at 2.0s (dark -> red), 2.2s (red -> blue, suppressed by 0.5s refractory), and 5.0s (blue -> green)
    const cuts = detectSceneCutTimestamps(
      [
        { timeSeconds: 0.0, rgba: darkFrame },
        { timeSeconds: 1.0, rgba: darkFrameClone },
        { timeSeconds: 2.0, rgba: brightRedFrame },
        { timeSeconds: 2.2, rgba: brightBlueFrame },
        { timeSeconds: 4.0, rgba: brightBlueFrame },
        { timeSeconds: 5.0, rgba: brightGreenFrame },
      ],
      { threshold: 0.35, minSceneDurationSeconds: 0.5 },
    );

    expect(cuts).toHaveLength(2);
    expect(cuts[0].timeSeconds).toBe(2);
    expect(cuts[0].score).toBeGreaterThan(0.7);
    expect(cuts[1].timeSeconds).toBe(5);
    expect(cuts[1].score).toBeGreaterThan(0.7);
  });

  it('recovers synthetic 120 BPM click track via detectAudioBeatMarkers and returns empty result on silent/invalid inputs', () => {
    const sampleRate = 8000;
    const clickTrack = makeSyntheticClickTrack(6.0, sampleRate, 120);

    const result = detectAudioBeatMarkers(clickTrack, sampleRate, {
      minBpm: 60,
      maxBpm: 180,
      sensitivity: 1.35,
    });

    expect(result.bpm).toBeGreaterThanOrEqual(116);
    expect(result.bpm).toBeLessThanOrEqual(124);
    expect(result.beats.length).toBeGreaterThanOrEqual(8);

    // Sorted ascending & finite strengths in (0, 1]
    for (let i = 0; i < result.beats.length; i += 1) {
      expect(result.beats[i].strength).toBeGreaterThan(0);
      expect(result.beats[i].strength).toBeLessThanOrEqual(1);
      if (i > 0) {
        expect(result.beats[i].timeSeconds).toBeGreaterThan(result.beats[i - 1].timeSeconds);
      }
    }

    // Silent / empty / invalid sampleRate safety
    expect(detectAudioBeatMarkers(new Float32Array(sampleRate * 2), sampleRate)).toEqual({
      bpm: 0,
      beats: [],
    });
    expect(detectAudioBeatMarkers(new Float32Array(0), sampleRate)).toEqual({
      bpm: 0,
      beats: [],
    });
    expect(detectAudioBeatMarkers(clickTrack, 0)).toEqual({
      bpm: 0,
      beats: [],
    });
  });

  it('merges contiguous deleted transcript words into clean extract ranges via buildTextBasedEditCuts', () => {
    const words = [
      { id: 'w1', text: 'Hello', startSeconds: 0.0, endSeconds: 0.5, deleted: false },
      { id: 'w2', text: 'um', startSeconds: 0.5, endSeconds: 0.85, deleted: true },
      { id: 'w3', text: 'uh', startSeconds: 0.88, endSeconds: 1.2, deleted: true },
      { id: 'w4', text: 'welcome', startSeconds: 1.3, endSeconds: 2.0, deleted: false },
      { id: 'w5', text: 'like', startSeconds: 2.5, endSeconds: 2.9, deleted: true },
      { id: 'w6', text: 'literally', startSeconds: 2.92, endSeconds: 3.4, deleted: true },
      { id: 'w7', text: 'today', startSeconds: 3.6, endSeconds: 4.1, deleted: false },
    ];

    const cuts = buildTextBasedEditCuts(words, 0.05);
    expect(cuts).toEqual([
      { startSeconds: 0.5, endSeconds: 1.2 },
      { startSeconds: 2.5, endSeconds: 3.4 },
    ]);

    expect(buildTextBasedEditCuts([])).toEqual([]);
    expect(
      buildTextBasedEditCuts([
        { id: 'k1', text: 'keep', startSeconds: 0, endSeconds: 1, deleted: false },
      ]),
    ).toEqual([]);
  });

  it('executes single-snapshot undoable splitClipAtTimestamps with locked-track protection and out-of-range skipping', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 10, trimStart: 1, trimEnd: 11 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'vLocked', startOnTimeline: 0, duration: 10 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [] });

    // Locked track clip cannot be split
    expect(useEditorStore.getState().splitClipAtTimestamps('cLocked', [3, 6])).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Multi-cut split on c1 ([2..12]): skips -1, 1.5, 12.5, and near-duplicate 5.02; splits at 5 and 8 -> 3 segments
    const cutCount = useEditorStore.getState().splitClipAtTimestamps('c1', [-1, 1.5, 8, 5, 5.02, 12.5]);
    expect(cutCount).toBe(2);

    const afterSplit = useEditorStore.getState();
    expect(afterSplit.past).toHaveLength(1);
    const v1Clips = Object.values(afterSplit.clips)
      .filter((c) => c.trackId === 'v1')
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline);
    expect(v1Clips).toHaveLength(3);
    expect(v1Clips.map((c) => [c.startOnTimeline, c.duration, c.trimStart, c.trimEnd])).toEqual([
      [2, 3, 1, 4],
      [5, 3, 4, 7],
      [8, 4, 7, 11],
    ]);

    // Single Undo restores original clip
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips)).toHaveLength(2);
    expect(afterUndo.clips.c1.duration).toBe(10);
    expect(afterUndo.clips.c1.trimEnd).toBe(11);

    // Redo reapplies all 3 segments
    useEditorStore.getState().redo();
    const v1AfterRedo = Object.values(useEditorStore.getState().clips).filter((c) => c.trackId === 'v1');
    expect(v1AfterRedo).toHaveLength(3);
  });

  it('executes single-snapshot undoable addBeatMarkers with 0.05s deduplication and Undo/Redo', () => {
    useEditorStore.setState({
      beatMarkers: [{ time: 1.0, strength: 0.9 }],
      past: [],
      future: [],
    });

    // 1.03 is within 0.05s of 1.0 (deduped); 2.04 is within 0.05s of 2.0 (deduped); -0.5 ignored
    const added = useEditorStore.getState().addBeatMarkers(
      [
        { timeSeconds: 1.03, label: 'Dup Existing' },
        { timeSeconds: 2.0, label: 'Beat 2', strength: 0.85 },
        { timeSeconds: 2.04, label: 'Dup Incoming' },
        { timeSeconds: 3.5, label: 'Beat 3' },
        { timeSeconds: -0.5, label: 'Invalid' },
      ],
      '#f59e0b',
    );
    expect(added).toBe(2);

    const afterAdd = useEditorStore.getState();
    expect(afterAdd.past).toHaveLength(1);
    expect(afterAdd.beatMarkers).toHaveLength(3);
    expect(afterAdd.beatMarkers.map((m) => m.time)).toEqual([1, 2, 3.5]);
    expect(afterAdd.beatMarkers[1].label).toBe('Beat 2');
    expect(afterAdd.beatMarkers[1].color).toBe('#f59e0b');

    // Undo restores original single marker
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().beatMarkers).toHaveLength(1);
    expect(useEditorStore.getState().beatMarkers[0].time).toBe(1);

    // Redo reapplies added markers
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().beatMarkers).toHaveLength(3);
  });

  it('executes single-snapshot undoable applyTranscriptDeletions in reverse chronological order with locked-track protection', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cMain: makeClip({ id: 'cMain', trackId: 'v1', startOnTimeline: 0, duration: 12 }),
      cTail: makeClip({ id: 'cTail', trackId: 'v1', startOnTimeline: 14, duration: 4 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'vLocked', startOnTimeline: 0, duration: 12 }),
    };
    useEditorStore.setState({ tracks, clips, past: [], future: [] });

    // Delete [2..4] (2s) and [8..10] (2s) -> total 4s extracted in 1 undo snapshot
    // cMain splits into [0..2], [2..6] (orig 4..8), [6..8] (orig 10..12); cTail shifts 14 -> 10; cLocked untouched
    const affected = useEditorStore.getState().applyTranscriptDeletions([
      { startSeconds: 2, endSeconds: 4 },
      { startSeconds: 8, endSeconds: 10 },
    ]);
    expect(affected).toBeGreaterThan(0);

    const afterDelete = useEditorStore.getState();
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.clips.cLocked.startOnTimeline).toBe(0);
    expect(afterDelete.clips.cLocked.duration).toBe(12);
    expect(afterDelete.clips.cTail.startOnTimeline).toBe(10);

    const v1MainSegments = Object.values(afterDelete.clips)
      .filter((c) => c.trackId === 'v1' && c.id !== 'cTail')
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline);
    expect(v1MainSegments.map((c) => [c.startOnTimeline, c.duration])).toEqual([
      [0, 2],
      [2, 4],
      [6, 2],
    ]);

    // Single Undo restores everything cleanly
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips)).toHaveLength(3);
    expect(afterUndo.clips.cMain.duration).toBe(12);
    expect(afterUndo.clips.cTail.startOnTimeline).toBe(14);

    // Single Redo reapplies both deletions
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.cTail.startOnTimeline).toBe(10);
  });

  it('wires Add Beat Markers and Split Clip at Markers conditionally in ToolBarOverflowMenu with toast and liveAnnouncement', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['c1'],
      beatMarkers: [],
      past: [],
      future: [],
    });

    const noop = () => {};
    render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowHistoryModal={noop}
            onShowSettingsModal={noop}
            onShowResetConfirm={noop}
            onShowShortcuts={noop}
            onShowTimelineSearch={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    // Initially Add Beat Markers is shown, Split Clip at Markers is hidden (0 markers)
    const addBeatItem = screen.getByRole('menuitem', { name: /Add Beat Markers/i });
    expect(addBeatItem).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Split Clip at Markers/i })).toBeNull();

    // Clicking Add Beat Markers populates beatMarkers and announces
    act(() => {
      fireEvent.click(addBeatItem);
    });
    expect(useEditorStore.getState().beatMarkers.length).toBeGreaterThan(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Added');
    expect(toastSpy).toHaveBeenCalled();

    // Now Split Clip at Markers appears with the count inside c1's range
    const splitItem = screen.getByRole('menuitem', { name: /Split Clip at Markers/i });
    expect(splitItem).toBeTruthy();

    act(() => {
      fireEvent.click(splitItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).length).toBeGreaterThan(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Split clip into');
  });

  it('renders 4 curated aria-pressed presets and CodeQL-clean Map-based role="status" live readouts for FujiVelviaTool and KodachromeTool', () => {
    const file = new File(['dummy-video-bytes'], 'slide.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/slide',
      name: 'slide.mp4',
      size: 3_500_000,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. FujiVelviaTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.FujiVelviaTool} />
      </MemoryRouter>,
    );

    const velviaPresets = [
      'Vivid Landscape 50',
      'Emerald Forest',
      'Alpine Golden Hour',
      'Ultra-Punchy Slide',
    ];
    for (const label of velviaPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const emeraldBtn = screen.getByRole('button', { name: 'Emerald Forest' });
    fireEvent.click(emeraldBtn);
    expect(emeraldBtn.getAttribute('aria-pressed')).toBe('true');

    const velviaStatus = screen.getByRole('status');
    expect(velviaStatus.textContent).toContain('Fuji Velvia 50');
    expect(velviaStatus.textContent).toContain('Velvia 50 Vivid');
    expect(velviaStatus.textContent).toContain('Deep Emerald');
    expect(velviaStatus.textContent).toContain('Quality CRF 19');
    unmount();

    // 2. KodachromeTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.KodachromeTool} />
      </MemoryRouter>,
    );

    const k64Presets = [
      'Archival Kodachrome 64',
      'Street Documentary',
      'Warm Nostalgia',
      'Clean Museum Slide',
    ];
    for (const label of k64Presets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const nostalgiaBtn = screen.getByRole('button', { name: 'Warm Nostalgia' });
    fireEvent.click(nostalgiaBtn);
    expect(nostalgiaBtn.getAttribute('aria-pressed')).toBe('true');

    const k64Status = screen.getByRole('status');
    expect(k64Status.textContent).toContain('Kodachrome 64');
    expect(k64Status.textContent).toContain('Deep Kodachrome Reds');
    expect(k64Status.textContent).toContain('Slide Fine Grain');
    expect(k64Status.textContent).toContain('Quality CRF 19');
  });
});

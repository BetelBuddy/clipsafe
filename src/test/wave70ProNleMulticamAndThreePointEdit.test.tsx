import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  computeAudioOnsetEnvelope,
  estimateAudioOffsetSeconds,
  computeMulticamAlignment,
} from '@/lib/multicamSync';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  const duration = overrides.duration ?? 5;
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'cam.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: duration,
    duration,
    sourceDuration: Math.max(duration, 20),
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: 'Cam Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

function makeSyntheticClapSignal(
  durationSec: number,
  sampleRate: number,
  clapTimesSec: number[],
): Float32Array {
  const totalSamples = Math.round(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);
  const burstLen = Math.round(0.06 * sampleRate);

  for (const clapSec of clapTimesSec) {
    const startIdx = Math.round(clapSec * sampleRate);
    for (let i = 0; i < burstLen; i += 1) {
      const idx = startIdx + i;
      if (idx >= 0 && idx < totalSamples) {
        const decay = Math.exp((-i / burstLen) * 4);
        samples[idx] += Math.sin((2 * Math.PI * 440 * i) / sampleRate) * decay;
      }
    }
  }

  return samples;
}

describe('Wave 70 — Pro-NLE Multi-Cam Sync, 3-Point Editing, Gang Sync & Standalone Tool Polish', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useEditorStore.getState().resetProject();
  });

  it('recovers known synthetic audio lag accurately via computeAudioOnsetEnvelope & estimateAudioOffsetSeconds and handles silent/empty buffers safely', () => {
    const sampleRate = 8000;
    const hopSeconds = 0.02;
    const trueLagSec = 1.2;

    // Master records claps at 2.0s and 4.5s; secondary camera started 1.2s later so claps occur at 0.8s and 3.3s
    const masterSamples = makeSyntheticClapSignal(6, sampleRate, [2.0, 4.5]);
    const camBSamples = makeSyntheticClapSignal(6, sampleRate, [2.0 - trueLagSec, 4.5 - trueLagSec]);

    const refEnv = computeAudioOnsetEnvelope(masterSamples, sampleRate, hopSeconds);
    const targetEnv = computeAudioOnsetEnvelope(camBSamples, sampleRate, hopSeconds);

    expect(refEnv.length).toBeGreaterThan(50);
    expect(targetEnv.length).toBeGreaterThan(50);

    const estimate = estimateAudioOffsetSeconds(refEnv, targetEnv, hopSeconds, 4);
    expect(Math.abs(estimate.offsetSeconds - trueLagSec)).toBeLessThanOrEqual(0.04);
    expect(estimate.peakCorrelation).toBeGreaterThan(0.8);
    expect(estimate.confidence).toBeGreaterThan(0.6);

    // Silent & empty buffers return zero offset/confidence with zero NaN/Infinity
    const silent = computeAudioOnsetEnvelope(new Float32Array(sampleRate), sampleRate, hopSeconds);
    const silentEstimate = estimateAudioOffsetSeconds(refEnv, silent, hopSeconds, 4);
    expect(silentEstimate).toEqual({ offsetSeconds: 0, confidence: 0, peakCorrelation: 0 });

    const emptyEstimate = estimateAudioOffsetSeconds(new Float32Array(0), targetEnv, hopSeconds, 4);
    expect(emptyEstimate).toEqual({ offsetSeconds: 0, confidence: 0, peakCorrelation: 0 });

    const invalidHopEstimate = estimateAudioOffsetSeconds(refEnv, targetEnv, 0, 4);
    expect(invalidHopEstimate).toEqual({ offsetSeconds: 0, confidence: 0, peakCorrelation: 0 });
  });

  it('aligns 2+ camera angles via computeMulticamAlignment and shifts group forward to clamp negative starts while preserving relative offsets', () => {
    const sampleRate = 8000;
    const hopSeconds = 0.02;

    // Master clap at 2.0s; Cam B started 1.5s earlier (clap at 3.5s -> offset -1.5s); Cam C started 0.5s later (clap at 1.5s -> offset +0.5s)
    const envMaster = computeAudioOnsetEnvelope(makeSyntheticClapSignal(6, sampleRate, [2.0, 4.0]), sampleRate, hopSeconds);
    const envCamB = computeAudioOnsetEnvelope(makeSyntheticClapSignal(6, sampleRate, [3.5, 5.5]), sampleRate, hopSeconds);
    const envCamC = computeAudioOnsetEnvelope(makeSyntheticClapSignal(6, sampleRate, [1.5, 3.5]), sampleRate, hopSeconds);

    // Master starts at 0.5s -> Cam B raw start would be 0.5 - 1.5 = -1.0s, so entire group shifts forward by +1.0s
    const aligned = computeMulticamAlignment(
      [
        { clipId: 'camA', startTime: 0.5, envelope: envMaster },
        { clipId: 'camB', startTime: 0.5, envelope: envCamB },
        { clipId: 'camC', startTime: 0.5, envelope: envCamC },
      ],
      hopSeconds,
      4,
    );

    expect(aligned).toHaveLength(3);
    const byId = new Map(aligned.map((a) => [a.clipId, a]));
    const a = byId.get('camA')!;
    const b = byId.get('camB')!;
    const c = byId.get('camC')!;

    // No clip goes negative
    expect(a.alignedStartTime).toBeGreaterThanOrEqual(0);
    expect(b.alignedStartTime).toBeGreaterThanOrEqual(0);
    expect(c.alignedStartTime).toBeGreaterThanOrEqual(0);

    // Cam B is clamped to 0, Cam A shifted to ~1.5s, Cam C shifted to ~2.0s (preserving relative sync)
    expect(b.alignedStartTime).toBeCloseTo(0, 1);
    expect(a.alignedStartTime - b.alignedStartTime).toBeCloseTo(1.5, 1);
    expect(c.alignedStartTime - a.alignedStartTime).toBeCloseTo(0.5, 1);
    expect(a.confidence).toBe(1);
    expect(b.confidence).toBeGreaterThan(0.6);
    expect(c.confidence).toBeGreaterThan(0.6);
  });

  it('executes single-snapshot undoable syncMulticamClips with locked-track protection, negative-start clamping, and activeMulticamAngle switching', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'Cam A', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'Cam B', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'Cam Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      camA: makeClip({ id: 'camA', trackId: 'v1', startOnTimeline: 1, duration: 8 }),
      camB: makeClip({ id: 'camB', trackId: 'v2', startOnTimeline: 1, duration: 8 }),
      camLocked: makeClip({ id: 'camLocked', trackId: 'vLocked', startOnTimeline: 4, duration: 8 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['camA', 'camB', 'camLocked'], past: [], future: [] });

    // Cam B offset -2.5s would go to -1.5s -> group shifts forward by +1.5s so Cam B = 0, Cam A = 2.5, Cam Locked untouched at 4
    const moved = useEditorStore.getState().syncMulticamClips(
      ['camA', 'camB', 'camLocked'],
      { camA: 0, camB: -2.5, camLocked: 3 },
    );
    expect(moved).toBe(2);

    const afterSync = useEditorStore.getState();
    expect(afterSync.clips.camA.startOnTimeline).toBe(2.5);
    expect(afterSync.clips.camB.startOnTimeline).toBe(0);
    expect(afterSync.clips.camLocked.startOnTimeline).toBe(4);
    expect(afterSync.past).toHaveLength(1);

    // Single-snapshot Undo restores exact original positions
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(afterUndo.clips.camA.startOnTimeline).toBe(1);
    expect(afterUndo.clips.camB.startOnTimeline).toBe(1);
    expect(afterUndo.clips.camLocked.startOnTimeline).toBe(4);

    // Redo reapplies synced positions
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(afterRedo.clips.camA.startOnTimeline).toBe(2.5);
    expect(afterRedo.clips.camB.startOnTimeline).toBe(0);

    // Active multicam angle switching
    expect(useEditorStore.getState().activeMulticamAngle).toBe(0);
    useEditorStore.getState().setActiveMulticamAngle(2);
    expect(useEditorStore.getState().activeMulticamAngle).toBe(2);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Multi-Cam Angle 3');
  });

  it('supports Pro 3-point editing (In/Out points, liftRange, extractRange, insertGapOrRippleShift) with locked-track protection, single-snapshot undo/redo, and gangSyncEnabled toggle', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cSpan: makeClip({ id: 'cSpan', trackId: 'v1', startOnTimeline: 0, duration: 10 }),
      cAfter: makeClip({ id: 'cAfter', trackId: 'v1', startOnTimeline: 12, duration: 5 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'vLocked', startOnTimeline: 2, duration: 8 }),
    };
    useEditorStore.setState({ tracks, clips, duration: 60, past: [], future: [] });

    // In/Out points & clearInOutPoints
    useEditorStore.getState().setInPoint(3);
    useEditorStore.getState().setOutPoint(6);
    expect(useEditorStore.getState().inPoint).toBe(3);
    expect(useEditorStore.getState().outPoint).toBe(6);

    // 1. liftRange(3, 6): splits cSpan into [0..3] and [6..10] leaving a 3s gap; cAfter stays at 12; cLocked untouched
    const pastBeforeLift = useEditorStore.getState().past.length;
    const lifted = useEditorStore.getState().liftRange(3, 6);
    expect(lifted).toBe(1);
    const afterLift = useEditorStore.getState();
    expect(afterLift.past).toHaveLength(pastBeforeLift + 1);
    expect(afterLift.clips.cSpan.startOnTimeline).toBe(0);
    expect(afterLift.clips.cSpan.duration).toBe(3);
    const rightSegment = Object.values(afterLift.clips).find(
      (c) => c.trackId === 'v1' && c.id !== 'cSpan' && c.id !== 'cAfter',
    );
    expect(rightSegment).toBeDefined();
    expect(rightSegment!.startOnTimeline).toBe(6);
    expect(rightSegment!.duration).toBe(4);
    expect(afterLift.clips.cAfter.startOnTimeline).toBe(12);
    expect(afterLift.clips.cLocked.startOnTimeline).toBe(2);
    expect(afterLift.clips.cLocked.duration).toBe(8);

    // Single-snapshot Undo restores cSpan intact
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.cSpan.duration).toBe(10);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(3);

    // 2. extractRange(3, 6): splits cSpan into [0..3] and [3..7] (gap closed!) and ripples cAfter from 12 -> 9; cLocked untouched
    const pastBeforeExtract = useEditorStore.getState().past.length;
    const extracted = useEditorStore.getState().extractRange(3, 6);
    expect(extracted).toBe(2);
    const afterExtract = useEditorStore.getState();
    expect(afterExtract.past).toHaveLength(pastBeforeExtract + 1);
    expect(afterExtract.clips.cSpan.startOnTimeline).toBe(0);
    expect(afterExtract.clips.cSpan.duration).toBe(3);
    const extractedRight = Object.values(afterExtract.clips).find(
      (c) => c.trackId === 'v1' && c.id !== 'cSpan' && c.id !== 'cAfter',
    );
    expect(extractedRight).toBeDefined();
    expect(extractedRight!.startOnTimeline).toBe(3);
    expect(extractedRight!.duration).toBe(4);
    expect(afterExtract.clips.cAfter.startOnTimeline).toBe(9);
    expect(afterExtract.clips.cLocked.startOnTimeline).toBe(2);

    // Undo restores before extract
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.cAfter.startOnTimeline).toBe(12);

    // 3. insertGapOrRippleShift(10, 4): shifts cAfter from 12 -> 16, leaves cSpan (0) and cLocked (2) untouched
    const shifted = useEditorStore.getState().insertGapOrRippleShift(10, 4);
    expect(shifted).toBe(1);
    expect(useEditorStore.getState().clips.cAfter.startOnTimeline).toBe(16);
    expect(useEditorStore.getState().clips.cSpan.startOnTimeline).toBe(0);
    expect(useEditorStore.getState().clips.cLocked.startOnTimeline).toBe(2);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.cAfter.startOnTimeline).toBe(12);

    // clearInOutPoints clears both In and Out
    useEditorStore.getState().clearInOutPoints();
    expect(useEditorStore.getState().inPoint).toBeNull();
    expect(useEditorStore.getState().outPoint).toBeNull();

    // Gang Sync toggle
    expect(useEditorStore.getState().gangSyncEnabled).toBe(false);
    useEditorStore.getState().toggleGangSync();
    expect(useEditorStore.getState().gangSyncEnabled).toBe(true);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Gang Sync enabled');
    useEditorStore.getState().toggleGangSync();
    expect(useEditorStore.getState().gangSyncEnabled).toBe(false);
  });

  it('wires Sync Multi-Cam Angles, Lift In/Out Range, and Extract In/Out Range conditionally in ToolBarOverflowMenu', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10 }),
      c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 12, duration: 6 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['c1', 'c2'],
      inPoint: 2,
      outPoint: 5,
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

    const syncItem = screen.getByRole('menuitem', { name: /Sync Multi-Cam Angles \(2\)/i });
    const liftItem = screen.getByRole('menuitem', { name: /Lift In\/Out Range/i });
    const extractItem = screen.getByRole('menuitem', { name: /Extract In\/Out Range/i });

    expect(syncItem).toBeTruthy();
    expect(liftItem).toBeTruthy();
    expect(extractItem).toBeTruthy();

    act(() => {
      fireEvent.click(syncItem);
    });
    expect(toastSpy).toHaveBeenCalled();
    // Sync Multi-Cam aligned c2 to master c1's start (0s)
    expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(0);

    act(() => {
      fireEvent.click(extractItem);
    });
    expect(useEditorStore.getState().clips.c1.duration).toBe(2);
    expect(useEditorStore.getState().clips.c2.duration).toBe(2);
  });

  it('renders 4 curated aria-pressed presets and CodeQL-clean Map-based role="status" live readouts for FilmPrintTool and KodakPortraTool', () => {
    const file = new File(['dummy-video-bytes'], 'cinema.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/cinema',
      name: 'cinema.mp4',
      size: 4_000_000,
      duration: 15,
      width: 1920,
      height: 1080,
    });

    // 1. FilmPrintTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.FilmPrintTool} />
      </MemoryRouter>,
    );

    const filmPresets = [
      '2383 Cinema Print',
      'Clean Kodak Stock',
      'Gritty Indie 35mm',
      'Faded Archival Print',
    ];
    for (const label of filmPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const grittyBtn = screen.getByRole('button', { name: 'Gritty Indie 35mm' });
    fireEvent.click(grittyBtn);
    expect(grittyBtn.getAttribute('aria-pressed')).toBe('true');

    const filmStatus = screen.getByRole('status');
    expect(filmStatus.textContent).toContain('35mm Film Print');
    expect(filmStatus.textContent).toContain('High-Contrast Print');
    expect(filmStatus.textContent).toContain('Grain 22 (Heavy Indie Grain)');
    expect(filmStatus.textContent).toContain('Quality CRF 20');
    unmount();

    // 2. KodakPortraTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.KodakPortraTool} />
      </MemoryRouter>,
    );

    const portraPresets = [
      'Warm Editorial 400',
      'Soft Pastel Daylight',
      'Golden Hour Portrait',
      'Rich Sunset Glow',
    ];
    for (const label of portraPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const sunsetBtn = screen.getByRole('button', { name: 'Rich Sunset Glow' });
    fireEvent.click(sunsetBtn);
    expect(sunsetBtn.getAttribute('aria-pressed')).toBe('true');

    const portraStatus = screen.getByRole('status');
    expect(portraStatus.textContent).toContain('Kodak Portra 400');
    expect(portraStatus.textContent).toContain('Golden Sunset');
    expect(portraStatus.textContent).toContain('Grain 12 (Textured Analog)');
    expect(portraStatus.textContent).toContain('Quality CRF 20');
  });
});

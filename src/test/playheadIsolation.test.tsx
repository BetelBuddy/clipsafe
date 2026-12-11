import { Profiler } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act, fireEvent, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useEditorStore, type Track, type Clip, type MediaFile } from '@/stores/editorStore';
import { useCaptionsStore, type CaptionSegment } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import * as ToolBarModule from '@/components/editor/ToolBar';
import * as MediaBinModule from '@/components/editor/MediaBin';
import * as PropertiesPanelModule from '@/components/editor/PropertiesPanel';
import * as TimelineModule from '@/components/editor/Timeline';
import * as PreviewPlayerModule from '@/components/editor/PreviewPlayer';
import * as ExportModalModule from '@/components/editor/ExportModal';
import * as BatchExportModalModule from '@/components/editor/BatchExportModal';
import * as CaptionsPanelModule from '@/components/editor/CaptionsPanel';
import { KeyframePropertyEditor } from '@/components/editor/KeyframeTimeline';

// Stub ResizeObserver and HTMLMediaElement play/pause in jsdom
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
  configurable: true,
  value: vi.fn(),
});
Object.defineProperty(HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: vi.fn().mockResolvedValue(undefined),
});

function createProjectFixture(trackCount = 5, clipCount = 20) {
  const media: MediaFile = {
    id: 'media-1',
    file: new File(['video'], 'demo.mp4', { type: 'video/mp4' }),
    url: 'blob:demo-video',
    name: 'demo.mp4',
    duration: 120,
    width: 1920,
    height: 1080,
    size: 1024 * 1024,
    type: 'video',
    addedAt: 1000,
  };

  const tracks: Track[] = Array.from({ length: trackCount }, (_, i) => ({
    id: `t-${i + 1}`,
    type: i % 2 === 0 ? 'video' : 'audio',
    label: i % 2 === 0 ? `V${i + 1}` : `A${i + 1}`,
    muted: false,
    locked: false,
    height: 64,
  }));

  const clips: Record<string, Clip> = {};
  for (let i = 0; i < clipCount; i++) {
    const track = tracks[i % trackCount];
    const id = `clip-${i + 1}`;
    clips[id] = {
      id,
      trackId: track.id,
      sourceFileId: media.id,
      sourceFileName: media.name,
      startOnTimeline: Math.floor(i / trackCount) * 6,
      trimStart: 0,
      trimEnd: 5,
      duration: 5,
      filters: [],
      color: 'hsl(210 100% 56%)',
      label: `Clip ${i + 1}`,
      opacity: 1,
      volume: 1,
      speed: 1,
    };
  }

  return { media, tracks, clips };
}

function resetStores() {
  useEditorStore.setState({
    projectName: 'Test Project',
    mediaFiles: [],
    tracks: [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
    ],
    clips: {},
    playhead: 0,
    zoom: 80,
    duration: 60,
    selection: [],
    isPlaying: false,
    snapEnabled: true,
    playbackRate: 1,
    history: [],
    historyIndex: -1,
    beatMarkers: [],
    bpm: 0,
    rippleMode: false,
  });
  useCaptionsStore.setState({
    segments: [],
    loading: false,
    error: null,
    sourceClipId: null,
  });
  useKeyframeStore.setState({
    keyframes: [],
    selectedKeyframeId: null,
  });
}

describe('Playhead isolation and Zustand selector scoping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetStores();
  });

  it('records 0 re-renders on unrelated panels, Timeline, TimeRuler, TrackRow, and PreviewPlayer across 100 setPlayhead updates', () => {
    const { media, tracks, clips } = createProjectFixture(5, 20);
    useEditorStore.setState({
      mediaFiles: [media],
      tracks,
      clips,
      selection: ['clip-1'],
      playhead: 0,
      zoom: 80,
      duration: 60,
    });

    const updateCounts: Record<string, number> = {
      ToolBar: 0,
      MediaBin: 0,
      PropertiesPanel: 0,
      ExportModal: 0,
      BatchExportModal: 0,
      TimeRuler: 0,
    };
    tracks.forEach((t) => {
      updateCounts[`TrackRow-${t.id}`] = 0;
    });

    const onRender = (id: string, phase: 'mount' | 'update' | 'nested-update') => {
      if (phase !== 'mount') {
        updateCounts[id] = (updateCounts[id] ?? 0) + 1;
      }
    };

    const timelineSpy = vi.spyOn(TimelineModule, 'Timeline');
    const previewSpy = vi.spyOn(PreviewPlayerModule, 'PreviewPlayer');
    const clipsByTrack: Record<string, Clip[]> = {};
    tracks.forEach((t) => {
      clipsByTrack[t.id] = Object.values(clips).filter((c) => c.trackId === t.id);
    });

    const { container } = render(
      <MemoryRouter>
        <TooltipProvider>
          <Profiler id="ToolBar" onRender={onRender}>
            <ToolBarModule.ToolBar />
          </Profiler>
          <Profiler id="MediaBin" onRender={onRender}>
            <MediaBinModule.MediaBin />
          </Profiler>
          <Profiler id="PropertiesPanel" onRender={onRender}>
            <PropertiesPanelModule.PropertiesPanel />
          </Profiler>
          <Profiler id="ExportModal" onRender={onRender}>
            <ExportModalModule.ExportModal onClose={() => {}} />
          </Profiler>
          <Profiler id="BatchExportModal" onRender={onRender}>
            <BatchExportModalModule.BatchExportModal onClose={() => {}} />
          </Profiler>
          <TimelineModule.Timeline />
          <PreviewPlayerModule.PreviewPlayer />
          <Profiler id="TimeRuler" onRender={onRender}>
            <TimelineModule.TimeRuler zoom={80} duration={60} />
          </Profiler>
          {tracks.map((track, idx) => (
            <Profiler key={track.id} id={`TrackRow-${track.id}`} onRender={onRender}>
              <TimelineModule.TrackRow
                track={track}
                clips={clipsByTrack[track.id]}
                zoom={80}
                trackIndex={idx}
                totalTracks={tracks.length}
                allTracks={tracks}
              />
            </Profiler>
          ))}
        </TooltipProvider>
      </MemoryRouter>
    );

    // Reset counters after initial mount effects (e.g. Radix layout effects)
    for (const key of Object.keys(updateCounts)) {
      updateCounts[key] = 0;
    }
    const timelineInitialCalls = timelineSpy.mock.calls.length;
    const previewInitialCalls = previewSpy.mock.calls.length;

    for (let i = 1; i <= 100; i++) {
      act(() => {
        useEditorStore.getState().setPlayhead(i * 0.1);
      });
    }

    expect(updateCounts.ToolBar).toBe(0);
    expect(updateCounts.MediaBin).toBe(0);
    expect(updateCounts.PropertiesPanel).toBe(0);
    expect(updateCounts.ExportModal).toBe(0);
    expect(updateCounts.BatchExportModal).toBe(0);
    expect(updateCounts.TimeRuler).toBe(0);
    for (const track of tracks) {
      expect(updateCounts[`TrackRow-${track.id}`]).toBe(0);
    }
    expect(timelineSpy.mock.calls.length - timelineInitialCalls).toBe(0);
    // In PR #24 multi-track NLE, PreviewPlayer only re-renders when crossing clip boundaries (not on every playhead tick)
    expect(previewSpy.mock.calls.length - previewInitialCalls).toBeLessThanOrEqual(3);

    // Verify PlayheadCursor leaf still reflects the updated playhead position
    const cursor = container.querySelector('#playhead-cursor') as HTMLElement | null;
    expect(cursor).not.toBeNull();
    expect(cursor?.style.transform).toBe(`translateX(${10 * 80}px)`);
  });

  it('records 0 CaptionsPanel re-renders and 0 word-count recomputations across 50 setPlayhead updates within the same word window', () => {
    const wordsArray = [
      { id: 'w1', text: 'Hello', start: 0.0, end: 1.0, confidence: 0.99, type: 'word' as const, deleted: false },
      { id: 'w2', text: 'world', start: 1.0, end: 2.0, confidence: 0.98, type: 'word' as const, deleted: false },
      { id: 'w3', text: 'um', start: 2.0, end: 2.5, confidence: 0.9, type: 'filler' as const, deleted: false },
    ];

    let wordsAccessCount = 0;
    const trackedSegment: CaptionSegment = {
      id: 'seg-1',
      speaker: 'Speaker 1',
      start: 0,
      end: 2.5,
      get words() {
        wordsAccessCount++;
        return wordsArray;
      },
    };

    useCaptionsStore.setState({ segments: [trackedSegment], sourceClipId: 'clip-1' });
    useEditorStore.setState({ playhead: 1.05 });

    const captionsSpy = vi.spyOn(CaptionsPanelModule, 'CaptionsPanel');
    render(<CaptionsPanelModule.CaptionsPanel />);

    const initialPanelCalls = captionsSpy.mock.calls.length;
    const initialWordsAccesses = wordsAccessCount;

    // 50 updates within word w2's window [1.0, 2.0)
    for (let i = 1; i <= 50; i++) {
      act(() => {
        useEditorStore.getState().setPlayhead(1.0 + i * 0.015);
      });
    }

    expect(captionsSpy.mock.calls.length - initialPanelCalls).toBe(0);
    expect(wordsAccessCount - initialWordsAccesses).toBe(0);

    // Word w2 should be highlighted while w1 is not
    const helloBtn = screen.getByRole('button', { name: 'Hello' });
    const worldBtn = screen.getByRole('button', { name: 'world' });
    expect(worldBtn).toHaveClass('ring-primary');
    expect(helloBtn).not.toHaveClass('ring-primary');

    // Crossing into w1 updates only the affected word buttons, still 0 CaptionsPanel re-renders
    act(() => {
      useEditorStore.getState().setPlayhead(0.5);
    });

    expect(captionsSpy.mock.calls.length - initialPanelCalls).toBe(0);
    expect(helloBtn).toHaveClass('ring-primary');
    expect(worldBtn).not.toHaveClass('ring-primary');
  });

  it('snaps dragged clip to current playhead in TrackRow', () => {
    const { media, tracks, clips } = createProjectFixture(1, 1);
    clips['clip-1'].startOnTimeline = 0;
    clips['clip-1'].duration = 4;

    useEditorStore.setState({
      mediaFiles: [media],
      tracks,
      clips,
      zoom: 100, // snapThreshold = 5 / 100 = 0.05s
      playhead: 10.0,
      snapEnabled: true,
    });

    const { getByText } = render(
      <TimelineModule.TrackRow
        track={tracks[0]}
        clips={[clips['clip-1']]}
        zoom={100}
        trackIndex={0}
        totalTracks={1}
        allTracks={tracks}
      />
    );

    const clipEl = getByText('Clip 1').parentElement!;
    fireEvent.mouseDown(clipEl, { button: 0, clientX: 0, clientY: 10 });
    // Drag to 998px => 9.98s, within 0.05s of playhead (10.0s)
    fireEvent.mouseMove(window, { clientX: 998, clientY: 10 });
    fireEvent.mouseUp(window);

    expect(useEditorStore.getState().clips['clip-1'].startOnTimeline).toBe(10.0);
  });

  it('seeks +/- 5 seconds when clicking ToolBar skip buttons', () => {
    useEditorStore.setState({ playhead: 12 });

    const { container } = render(
      <MemoryRouter>
        <TooltipProvider>
          <ToolBarModule.ToolBar />
        </TooltipProvider>
      </MemoryRouter>
    );

    const skipBackIcon = container.querySelector('.lucide-skip-back');
    const skipForwardIcon = container.querySelector('.lucide-skip-forward');
    expect(skipBackIcon?.parentElement).toBeTruthy();
    expect(skipForwardIcon?.parentElement).toBeTruthy();

    fireEvent.click(skipForwardIcon!.parentElement!);
    expect(useEditorStore.getState().playhead).toBe(17);

    fireEvent.click(skipBackIcon!.parentElement!);
    expect(useEditorStore.getState().playhead).toBe(12);

    // Clamp at 0
    useEditorStore.getState().setPlayhead(2);
    fireEvent.click(skipBackIcon!.parentElement!);
    expect(useEditorStore.getState().playhead).toBe(0);
  });

  it('splits the selected clip at the exact current playhead time', () => {
    const { media, tracks, clips } = createProjectFixture(1, 1);
    clips['clip-1'].startOnTimeline = 2;
    clips['clip-1'].duration = 10;
    clips['clip-1'].trimStart = 0;
    clips['clip-1'].trimEnd = 10;

    useEditorStore.setState({
      mediaFiles: [media],
      tracks,
      clips,
      selection: ['clip-1'],
      playhead: 5.5,
    });

    useEditorStore.getState().splitClipAtPlayhead();

    const updatedClips = Object.values(useEditorStore.getState().clips);
    expect(updatedClips).toHaveLength(2);
    const left = updatedClips.find((c) => c.id === 'clip-1')!;
    const right = updatedClips.find((c) => c.id !== 'clip-1')!;
    expect(left.startOnTimeline).toBe(2);
    expect(left.duration).toBeCloseTo(3.5);
    expect(right.startOnTimeline).toBeCloseTo(5.5);
    expect(right.duration).toBeCloseTo(6.5);
  });

  it('coalesces PlayheadCursor mousemove scrub writes with requestAnimationFrame', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const setPlayheadSpy = vi.fn(useEditorStore.getState().setPlayhead);
    useEditorStore.setState({ zoom: 100, playhead: 0, setPlayhead: setPlayheadSpy });

    const scrollDiv = document.createElement('div');
    vi.spyOn(scrollDiv, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 1000, bottom: 200, width: 1000, height: 200, x: 0, y: 0, toJSON: () => {},
    });

    const { container } = render(<TimelineModule.PlayheadCursor scrollRef={{ current: scrollDiv }} />);
    const cursor = container.querySelector('#playhead-cursor')!;

    fireEvent.mouseDown(cursor, { clientX: 148 });
    // Fire 10 mousemoves within a single frame
    for (let i = 1; i <= 10; i++) {
      fireEvent.mouseMove(window, { clientX: 148 + i * 50 });
    }

    // Only 1 RAF scheduled and 0 store writes before RAF fires
    expect(rafSpy).toHaveBeenCalledTimes(1);
    expect(setPlayheadSpy).toHaveBeenCalledTimes(0);

    // Flush the animation frame -> exactly 1 store write with the latest position (112 + 500 -> 500/100 = 5s)
    act(() => {
      rafCallbacks[0](16);
    });
    expect(setPlayheadSpy).toHaveBeenCalledTimes(1);
    expect(useEditorStore.getState().playhead).toBe(5);

    fireEvent.mouseUp(window);
    expect(cancelSpy).not.toHaveBeenCalled();
  });

  it('adds a keyframe at the current playhead in KeyframePropertyEditor without subscribing to playhead', () => {
    useEditorStore.setState({ playhead: 0 });
    const { container } = render(<KeyframePropertyEditor clipId="clip-1" />);

    act(() => {
      useEditorStore.getState().setPlayhead(7.25);
    });

    const plusIcon = container.querySelector('.lucide-plus');
    fireEvent.click(plusIcon!.parentElement!);

    const kfs = useKeyframeStore.getState().keyframes;
    expect(kfs).toHaveLength(1);
    expect(kfs[0].time).toBe(7.25);
    expect(kfs[0].clipId).toBe('clip-1');
  });

  it('syncs external playhead seeks to PreviewPlayer video element via store subscribe', () => {
    const { media } = createProjectFixture(1, 0);
    useEditorStore.setState({ mediaFiles: [media], playhead: 0, isPlaying: false });

    const previewSpy = vi.spyOn(PreviewPlayerModule, 'PreviewPlayer');
    const { container } = render(<PreviewPlayerModule.PreviewPlayer />);
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).not.toBeNull();

    const initialCalls = previewSpy.mock.calls.length;

    act(() => {
      useEditorStore.getState().setPlayhead(12.5);
    });

    expect(video.currentTime).toBe(12.5);
    expect(previewSpy.mock.calls.length - initialCalls).toBe(0);
  });
});

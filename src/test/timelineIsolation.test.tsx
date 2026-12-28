import { Profiler } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { Timeline, TrackRow, TimelineClip } from '@/components/editor/Timeline';
import { ClipKeyframeDiamonds } from '@/components/editor/KeyframeTimeline';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useKeyframeStore, selectClipKeyframes } from '@/stores/keyframeStore';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'v1',
    type: overrides.type ?? 'video',
    label: overrides.label ?? 'V1',
    muted: false,
    solo: false,
    locked: false,
    visible: true,
    height: overrides.height ?? 68,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'c1',
    trackId: overrides.trackId ?? 'v1',
    type: overrides.type ?? 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'demo.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 2,
    trimStart: 0,
    trimEnd: 5,
    duration: overrides.duration ?? 5,
    sourceDuration: 20,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.label ?? 'Clip 1',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 3 Workstream 5: Scoped Timeline & Keyframe render isolation', () => {
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }>;
  let nextRafId: number;
  let origRaf: typeof window.requestAnimationFrame;
  let origCaf: typeof window.cancelAnimationFrame;

  const flushRaf = () => {
    act(() => {
      const pending = rafQueue.splice(0, rafQueue.length);
      for (const item of pending) {
        item.cb(performance.now());
      }
    });
  };

  beforeEach(() => {
    rafQueue = [];
    nextRafId = 1;
    origRaf = window.requestAnimationFrame;
    origCaf = window.cancelAnimationFrame;

    window.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    window.cancelAnimationFrame = vi.fn((id: number) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });

    const tracks = [
      makeTrack({ id: 'v1', label: 'V1' }),
      makeTrack({ id: 'v2', label: 'V2' }),
    ];
    const c1 = makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 4, label: 'Clip 1' });
    const c2 = makeClip({ id: 'c2', trackId: 'v2', startOnTimeline: 10, duration: 4, label: 'Clip 2' });

    useEditorStore.setState({
      tracks,
      clips: { c1, c2 },
      playhead: 0,
      zoom: 80,
      duration: 60,
      selection: [],
      isPlaying: false,
      snapEnabled: true,
      history: [],
      past: [],
      future: [],
      historyIndex: -1,
      activeHistoryTransaction: null,
      mediaFiles: [],
    });

    useKeyframeStore.setState({
      keyframes: [],
      selectedKeyframeId: null,
    });
  });

  afterEach(() => {
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCaf;
  });

  it('triggers 0 re-renders on unaffected TrackRow and unaffected TimelineClip during drag and snap-line updates', () => {
    const track2Renders = vi.fn();
    const clip2Renders = vi.fn();

    const state = useEditorStore.getState();

    const { getByRole } = render(
      <>
        <Timeline />
        <Profiler id="track-v2" onRender={track2Renders}>
          <TrackRow
            track={state.tracks[1]}
            zoom={80}
            duration={60}
            trackIndex={1}
            allTracks={state.tracks}
          />
        </Profiler>
        <Profiler id="clip-c2" onRender={clip2Renders}>
          <TimelineClip
            clipId="c2"
            trackLabel="V2"
            zoom={80}
            duration={60}
            locked={false}
            onSelect={() => {}}
            onOpenContextMenu={() => {}}
            onDragStart={() => {}}
          />
        </Profiler>
      </>,
    );

    track2Renders.mockClear();
    clip2Renders.mockClear();

    const clip1Btn = getByRole('button', { name: /Clip 1 on track V1/i });
    fireEvent.mouseDown(clip1Btn, { button: 0, clientX: 160, clientY: 30 });

    // Drag across several frames, including snapping to c2's start edge (10s -> start=6s -> dx=+4s=+320px)
    for (let step = 1; step <= 8; step++) {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 + step * 40, clientY: 30 }));
      flushRaf();
    }
    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup', { clientX: 480, clientY: 30 }));
    });

    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(6);
    expect(track2Renders).toHaveBeenCalledTimes(0);
    expect(clip2Renders).toHaveBeenCalledTimes(0);
  });

  it('triggers 0 re-renders on unaffected ClipKeyframeDiamonds and preserves array identity when another clip keyframe updates', () => {
    const kf1 = useKeyframeStore.getState().addKeyframe({
      clipId: 'c1',
      property: 'opacity',
      time: 1,
      value: 1,
      easing: 'linear',
    });
    useKeyframeStore.getState().addKeyframe({
      clipId: 'c2',
      property: 'opacity',
      time: 2,
      value: 0.5,
      easing: 'linear',
    });

    const c2ArrayBefore = selectClipKeyframes(useKeyframeStore.getState(), 'c2');
    const c1DiamondRenders = vi.fn();
    const c2DiamondRenders = vi.fn();

    render(
      <>
        <Profiler id="kf-c1" onRender={c1DiamondRenders}>
          <ClipKeyframeDiamonds clipId="c1" zoom={80} />
        </Profiler>
        <Profiler id="kf-c2" onRender={c2DiamondRenders}>
          <ClipKeyframeDiamonds clipId="c2" zoom={80} />
        </Profiler>
      </>,
    );

    c1DiamondRenders.mockClear();
    c2DiamondRenders.mockClear();

    act(() => {
      useKeyframeStore.getState().updateKeyframe(kf1, { value: 0.25 });
      useKeyframeStore.getState().selectKeyframe(kf1);
    });

    const c2ArrayAfter = selectClipKeyframes(useKeyframeStore.getState(), 'c2');
    expect(c2ArrayAfter).toBe(c2ArrayBefore);
    expect(c1DiamondRenders.mock.calls.length).toBeGreaterThan(0);
    expect(c2DiamondRenders).toHaveBeenCalledTimes(0);
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { TrackRow } from './Timeline';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';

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
    trimStart: overrides.trimStart ?? 1,
    trimEnd: overrides.trimEnd ?? 6,
    duration: overrides.duration ?? 5,
    sourceDuration: overrides.sourceDuration ?? 20,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.label ?? 'Clip 1',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Timeline TrackRow drag history batching & rAF coalescing', () => {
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

  const dispatchMouseUp = (init?: MouseEventInit) => {
    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup', init));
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
      makeTrack({ id: 'v1', label: 'V1', height: 68 }),
      makeTrack({ id: 'v2', label: 'V2', height: 68 }),
    ];
    useEditorStore.setState({
      tracks,
      clips: {},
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
  });

  afterEach(() => {
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCaf;
  });

  it('records 1 history entry for a 60-move drag, preserves prior undo entries, and restores pre-drag state in 1 undo', () => {
    const clip = makeClip({ id: 'c1', startOnTimeline: 2, duration: 5 });
    useEditorStore.getState().addClip(clip);
    expect(useEditorStore.getState().past).toHaveLength(1);

    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
      />,
    );

    const clipButton = getByRole('button', { name: /Clip 1 on track V1/i });

    let notifications = 0;
    const unsub = useEditorStore.subscribe(() => {
      notifications++;
    });

    try {
      fireEvent.mouseDown(clipButton, { button: 0, clientX: 200, clientY: 30 });

      // Simulate 60 pointer moves across 20 animation frames (3 moves coalesced per frame)
      for (let i = 1; i <= 60; i++) {
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: 200 + i * 4, clientY: 30 }));
        if (i % 3 === 0) {
          flushRaf();
        }
      }
      dispatchMouseUp({ clientX: 440, clientY: 30 });

      // Coalesced to 20 frames -> at most 20 notifications (far below 60 or 120)
      expect(notifications).toBe(20);
      expect(useEditorStore.getState().past).toHaveLength(2);
      expect(useEditorStore.getState().past[0].description).toBe('Add clip');
      // 60 * 4px / 80px/s = 3s -> 2 + 3 = 5s
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5, 5);

      // Single undo restores exact pre-drag position
      act(() => {
        useEditorStore.getState().undo();
      });
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
      expect(useEditorStore.getState().past).toHaveLength(1);

      // Single redo restores final dragged position
      act(() => {
        useEditorStore.getState().redo();
      });
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5, 5);
    } finally {
      unsub();
    }
  });

  it('records 1 history entry for a 60-move left and right trim drag and restores exact pre-trim state in 1 undo', () => {
    const clip = makeClip({ id: 'c1', startOnTimeline: 2, trimStart: 1, trimEnd: 6, duration: 5, sourceDuration: 20 });
    useEditorStore.getState().addClip(clip);
    useEditorStore.getState().selectClip('c1');

    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
      />,
    );

    const leftHandle = getByRole('slider', { name: /Trim start of Clip 1/i });
    const rightHandle = getByRole('slider', { name: /Trim end of Clip 1/i });

    // Left trim: 60 moves
    fireEvent.mouseDown(leftHandle, { button: 0, clientX: 160, clientY: 30 });
    for (let i = 1; i <= 60; i++) {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 + i * 2, clientY: 30 }));
      flushRaf();
    }
    dispatchMouseUp();

    expect(useEditorStore.getState().past).toHaveLength(2);
    // +120px / 80 = +1.5s
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(3.5, 5);
    expect(useEditorStore.getState().clips.c1.duration).toBeCloseTo(3.5, 5);

    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
    expect(useEditorStore.getState().clips.c1.duration).toBe(5);
    expect(useEditorStore.getState().clips.c1.trimStart).toBe(1);

    // Right trim: 60 moves
    fireEvent.mouseDown(rightHandle, { button: 0, clientX: 560, clientY: 30 });
    for (let i = 1; i <= 60; i++) {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 560 + i * 2, clientY: 30 }));
      flushRaf();
    }
    dispatchMouseUp();

    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(useEditorStore.getState().clips.c1.duration).toBeCloseTo(6.5, 5);

    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.duration).toBe(5);
  });

  it('records zero history entries and emits zero notifications on click-only or movement clamped at 0', () => {
    const clip = makeClip({ id: 'c1', startOnTimeline: 0, duration: 5 });
    useEditorStore.getState().addClip(clip);
    const initialHistoryLen = useEditorStore.getState().past.length;

    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
      />,
    );

    const clipButton = getByRole('button', { name: /Clip 1 on track V1/i });

    let notifications = 0;
    const unsub = useEditorStore.subscribe(() => {
      notifications++;
    });

    try {
      // Click-only (no mousemove)
      fireEvent.mouseDown(clipButton, { button: 0, clientX: 100, clientY: 30 });
      dispatchMouseUp({ clientX: 100, clientY: 30 });
      expect(notifications).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(initialHistoryLen);

      // Drag left while already at startOnTimeline = 0 (clamped at 0)
      fireEvent.mouseDown(clipButton, { button: 0, clientX: 100, clientY: 30 });
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 30 }));
      flushRaf();
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 10, clientY: 30 }));
      flushRaf();
      dispatchMouseUp({ clientX: 10, clientY: 30 });
      expect(notifications).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(initialHistoryLen);
    } finally {
      unsub();
    }
  });

  it('flushes pending pointer position synchronously on mouseup before the next animation frame', () => {
    const clip = makeClip({ id: 'c1', startOnTimeline: 2, duration: 5 });
    useEditorStore.getState().addClip(clip);

    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
      />,
    );

    const clipButton = getByRole('button', { name: /Clip 1 on track V1/i });

    // Quick drag: mousemove then mouseup without flushRaf()
    fireEvent.mouseDown(clipButton, { button: 0, clientX: 100, clientY: 30 });
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 260, clientY: 30 }));
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2); // not flushed yet

    dispatchMouseUp({ clientX: 260, clientY: 30 });
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    // +160px / 80 = +2s -> 4s
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(4, 5);
    expect(useEditorStore.getState().past).toHaveLength(2);
  });

  it('preserves snapping to 0, playhead, and other clip edges during drag', () => {
    const c1 = makeClip({ id: 'c1', startOnTimeline: 2, duration: 4 });
    const c2 = makeClip({ id: 'c2', startOnTimeline: 10, duration: 3, label: 'Clip 2' });
    useEditorStore.getState().addClip(c1);
    useEditorStore.getState().addClip(c2);
    useEditorStore.getState().setPlayhead(7);

    const onSnapLine = vi.fn();
    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1, state.clips.c2]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
        onSnapLine={onSnapLine}
      />,
    );

    const clipButton = getByRole('button', { name: /Clip 1 on track V1/i });
    fireEvent.mouseDown(clipButton, { button: 0, clientX: 160, clientY: 30 });

    // Snap left edge to playhead (7s): dx needed = 5s = 400px, off by 3px (within 8px threshold)
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 + 397, clientY: 30 }));
    flushRaf();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(7);
    expect(onSnapLine).toHaveBeenLastCalledWith(7);

    // Snap right edge (start + 4) to c2.startOnTimeline (10s -> start = 6s): dx = 4s = 320px, off by 2px
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 + 322, clientY: 30 }));
    flushRaf();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(6);
    expect(onSnapLine).toHaveBeenLastCalledWith(10);

    // Snap left edge to 0: dx = -2s = -160px, off by +4px
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 - 156, clientY: 30 }));
    flushRaf();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(0);
    expect(onSnapLine).toHaveBeenLastCalledWith(0);

    dispatchMouseUp();
    expect(onSnapLine).toHaveBeenLastCalledWith(null);
    // Entire drag recorded only 1 history entry
    expect(useEditorStore.getState().past).toHaveLength(3);
  });

  it('preserves track-switching during drag and restores original track in 1 undo', () => {
    const clip = makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 4 });
    useEditorStore.getState().addClip(clip);

    const state = useEditorStore.getState();
    const { getByRole } = render(
      <TrackRow
        track={state.tracks[0]}
        clips={[state.clips.c1]}
        zoom={80}
        duration={60}
        trackIndex={0}
        allTracks={state.tracks}
      />,
    );

    const clipButton = getByRole('button', { name: /Clip 1 on track V1/i });
    fireEvent.mouseDown(clipButton, { button: 0, clientX: 160, clientY: 30 });

    // Drag down by one track height (68px) to v2 and right by 80px (+1s)
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 240, clientY: 98 }));
    flushRaf();
    expect(useEditorStore.getState().clips.c1.trackId).toBe('v2');
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(3, 5);

    dispatchMouseUp({ clientX: 240, clientY: 98 });
    expect(useEditorStore.getState().past).toHaveLength(2);

    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.trackId).toBe('v1');
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
  });
});

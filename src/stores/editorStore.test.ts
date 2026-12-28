import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_HISTORY_ENTRIES, useEditorStore, type Clip, type Track } from './editorStore';

function makeTrack(id = 'v1'): Track {
  return { id, type: 'video', label: 'V1', muted: false, locked: false, height: 64 };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'clip-1',
    trackId: overrides.trackId ?? 'v1',
    sourceFileId: overrides.sourceFileId ?? 'media-1',
    sourceFileName: overrides.sourceFileName ?? 'demo.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 0,
    trimStart: overrides.trimStart ?? 0,
    trimEnd: overrides.trimEnd ?? 10,
    duration: overrides.duration ?? 10,
    filters: overrides.filters ?? [],
    color: overrides.color ?? 'hsl(0 100% 62%)',
    label: overrides.label ?? 'demo',
    opacity: overrides.opacity ?? 1,
    volume: overrides.volume ?? 1,
    speed: overrides.speed ?? 1,
  };
}

describe('editorStore transactional undo/redo history', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Untitled Project',
      mediaFiles: [],
      tracks: [makeTrack('v1'), { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 }],
      clips: {},
      playhead: 0,
      zoom: 80,
      duration: 60,
      selection: [],
      isPlaying: false,
      snapEnabled: true,
      playbackRate: 1,
      past: [],
      future: [],
      activeHistoryTransaction: null,
      saveStatus: 'idle',
      hasUnsavedChanges: false,
      beatMarkers: [],
      bpm: 0,
      rippleMode: false,
    });
  });

  it('restores exact pre-edit and post-edit state across move, trim, split, and filter undo/redo', () => {
    const store = useEditorStore.getState();
    const initialClip = makeClip({ id: 'c1', startOnTimeline: 2, duration: 10 });
    store.addClip(initialClip);

    // Move
    useEditorStore.getState().moveClip('c1', 8);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(8);

    // Trim
    useEditorStore.getState().updateClip('c1', { duration: 6, trimEnd: 6 });
    expect(useEditorStore.getState().clips.c1.duration).toBe(6);

    // Filter
    useEditorStore.getState().addFilterToClip('c1', { id: 'f1', type: 'blur', params: { intensity: 5 } });
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(1);

    // Split at playhead
    useEditorStore.getState().selectClip('c1');
    useEditorStore.getState().setPlayhead(11);
    useEditorStore.getState().splitClipAtPlayhead();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);

    // Undo split -> back to 1 clip with blur filter
    useEditorStore.getState().undo();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(1);
    expect(useEditorStore.getState().future).toHaveLength(1);

    // Undo filter -> 0 filters
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(0);

    // Undo trim -> duration 10
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.duration).toBe(10);

    // Undo move -> startOnTimeline 2
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
    expect(useEditorStore.getState().future).toHaveLength(4);

    // Redo all 4 steps and verify exact post-edit state at each step
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(8);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.duration).toBe(6);

    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(1);
    expect(useEditorStore.getState().clips.c1.filters[0].type).toBe('blur');

    useEditorStore.getState().redo();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);
    expect(useEditorStore.getState().future).toHaveLength(0);
  });

  it('records exactly one history entry for a continuous drag transaction and preserves prior history', () => {
    useEditorStore.getState().addClip(makeClip({ id: 'c1', startOnTimeline: 1 }));
    useEditorStore.getState().updateClip('c1', { label: 'Intro' });
    expect(useEditorStore.getState().past).toHaveLength(2);

    // Simulate 100 mousemove frames dragging a clip across 200px
    useEditorStore.getState().beginHistoryTransaction('Move clip');
    for (let i = 1; i <= 100; i++) {
      useEditorStore.getState().moveClip('c1', 1 + i * 0.05);
    }
    useEditorStore.getState().commitHistoryTransaction();

    expect(useEditorStore.getState().past).toHaveLength(3);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(6);

    // Single undo reverts the entire drag gesture
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(1);
    expect(useEditorStore.getState().clips.c1.label).toBe('Intro');

    // Single redo restores the final dragged position
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(6);
  });

  it('does not push a history entry or clear future when a transaction makes no changes', () => {
    useEditorStore.getState().addClip(makeClip({ id: 'c1', startOnTimeline: 0 }));
    useEditorStore.getState().moveClip('c1', 5);
    useEditorStore.getState().undo();

    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().future).toHaveLength(1);

    useEditorStore.getState().beginHistoryTransaction('Move clip');
    useEditorStore.getState().commitHistoryTransaction();

    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().future).toHaveLength(1);
  });

  it('caps past and future stacks at 50 entries and clears future on new edit', () => {
    useEditorStore.getState().addClip(makeClip({ id: 'c1', startOnTimeline: 0 }));
    for (let i = 1; i <= 65; i++) {
      useEditorStore.getState().moveClip('c1', i);
    }

    expect(useEditorStore.getState().past).toHaveLength(MAX_HISTORY_ENTRIES);

    // Undo all 50 entries
    for (let i = 0; i < MAX_HISTORY_ENTRIES; i++) {
      useEditorStore.getState().undo();
    }
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().future).toHaveLength(MAX_HISTORY_ENTRIES);

    // New edit clears future stack
    useEditorStore.getState().moveClip('c1', 99);
    expect(useEditorStore.getState().future).toHaveLength(0);
    expect(useEditorStore.getState().past).toHaveLength(1);
  });

  it('emits at most 1 notification per updateClip/moveClip call and supports { recordHistory } option', () => {
    useEditorStore.getState().addClip(makeClip({ id: 'c1', startOnTimeline: 2, duration: 10 }));
    expect(useEditorStore.getState().past).toHaveLength(1);

    let notifications = 0;
    const unsub = useEditorStore.subscribe(() => {
      notifications++;
    });

    try {
      // Atomic updateClip with default recordHistory=true -> 1 notification, +1 history
      useEditorStore.getState().updateClip('c1', { label: 'Renamed' });
      expect(notifications).toBe(1);
      expect(useEditorStore.getState().past).toHaveLength(2);

      // updateClip with { recordHistory: false } -> 1 notification, 0 history added
      notifications = 0;
      useEditorStore.getState().updateClip('c1', { label: 'Renamed Again' }, { recordHistory: false });
      expect(notifications).toBe(1);
      expect(useEditorStore.getState().past).toHaveLength(2);

      // Atomic moveClip with { recordHistory: true } -> 1 notification, +1 history
      notifications = 0;
      useEditorStore.getState().moveClip('c1', 5, undefined, { recordHistory: true });
      expect(notifications).toBe(1);
      expect(useEditorStore.getState().past).toHaveLength(3);

      // moveClip with { recordHistory: false } -> 1 notification, 0 history added
      notifications = 0;
      useEditorStore.getState().moveClip('c1', 6, undefined, { recordHistory: false });
      expect(notifications).toBe(1);
      expect(useEditorStore.getState().past).toHaveLength(3);

      // Missing clip ID -> 0 notifications, 0 history added
      notifications = 0;
      useEditorStore.getState().updateClip('nonexistent', { label: 'Ghost' });
      useEditorStore.getState().moveClip('nonexistent', 10);
      expect(notifications).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(3);

      // No-op moveClip (same position & track, or clamped at 0) -> 0 notifications, 0 history
      useEditorStore.getState().moveClip('c1', 0, undefined, { recordHistory: false });
      notifications = 0;
      useEditorStore.getState().moveClip('c1', -5, undefined, { recordHistory: true });
      expect(notifications).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(3);
    } finally {
      unsub();
    }
  });

  it('batches 60 moves into 1 history entry, preserves prior undo entries, and emits at most 60 notifications', () => {
    useEditorStore.getState().addClip(makeClip({ id: 'c1', startOnTimeline: 2, duration: 5 }));
    expect(useEditorStore.getState().past).toHaveLength(1);

    let notifications = 0;
    const unsub = useEditorStore.subscribe(() => {
      notifications++;
    });

    try {
      for (let i = 1; i <= 60; i++) {
        useEditorStore.getState().moveClip('c1', 2 + i * 0.1, undefined, { recordHistory: i === 1 });
      }
      expect(notifications).toBeLessThanOrEqual(60);
      expect(useEditorStore.getState().past).toHaveLength(2);
      expect(useEditorStore.getState().past[0].description).toBe('Add clip');
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(8, 5);

      // Single undo restores exact pre-drag position
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
      expect(useEditorStore.getState().past).toHaveLength(1);
    } finally {
      unsub();
    }
  });

  it('revokes blob URL on removeMediaFile', () => {
    const originalRevoke = URL.revokeObjectURL;
    const revokeMock = vi.fn();
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeMock,
    });
    try {
      const file = new File(['abc'], 'clip.mp4', { type: 'video/mp4' });
      useEditorStore.getState().addMediaFile({
        id: 'm1',
        file,
        url: 'blob:http://localhost/m1',
        name: 'clip.mp4',
        duration: 5,
        width: 1280,
        height: 720,
        size: 3,
        type: 'video',
        addedAt: Date.now(),
      });

      useEditorStore.getState().removeMediaFile('m1');
      expect(revokeMock).toHaveBeenCalledWith('blob:http://localhost/m1');
      expect(useEditorStore.getState().mediaFiles).toHaveLength(0);
    } finally {
      if (originalRevoke) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          writable: true,
          value: originalRevoke,
        });
      } else {
        delete (URL as Partial<typeof URL>).revokeObjectURL;
      }
    }
  });
});

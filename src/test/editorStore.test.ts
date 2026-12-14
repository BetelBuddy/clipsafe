import { describe, it, expect, beforeEach } from 'vitest';
import { useEditorStore, type Clip } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id || 'clip-1',
    trackId: overrides.trackId || 'v1',
    type: overrides.type || 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 10,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: 'Sample Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('editorStore (multi-track timeline & history)', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  it('supports adding video, audio, text, and overlay tracks with mute/solo/lock', () => {
    const store = useEditorStore.getState();
    const initialCount = store.tracks.length;

    const fxId = store.addTrack('overlay');
    const a2Id = store.addTrack('audio');
    expect(useEditorStore.getState().tracks.length).toBe(initialCount + 2);

    store.toggleTrackMute(a2Id);
    store.toggleTrackSolo(fxId);
    store.toggleTrackLock(fxId);

    const tracks = useEditorStore.getState().tracks;
    expect(tracks.find((t) => t.id === a2Id)?.muted).toBe(true);
    expect(tracks.find((t) => t.id === fxId)?.solo).toBe(true);
    expect(tracks.find((t) => t.id === fxId)?.locked).toBe(true);

    // Locked track cannot be removed
    store.removeTrack(fxId);
    expect(useEditorStore.getState().tracks.find((t) => t.id === fxId)).toBeDefined();
  });

  it('adds, splits at playhead, trims, duplicates, and deletes clips', () => {
    const store = useEditorStore.getState();
    store.addClip(makeClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
    store.selectClip('c1');
    store.setPlayhead(4);
    store.splitClipAtPlayhead();

    const afterSplit = Object.values(useEditorStore.getState().clips);
    expect(afterSplit.length).toBe(2);
    const left = useEditorStore.getState().clips['c1'];
    const right = afterSplit.find((c) => c.id !== 'c1')!;
    expect(left.duration).toBeCloseTo(4, 2);
    expect(right.startOnTimeline).toBeCloseTo(4, 2);
    expect(right.duration).toBeCloseTo(6, 2);
    expect(right.trimStart).toBeCloseTo(4, 2);

    // Trim right clip left edge forward by 1s
    store.trimClipLeft(right.id, 5);
    const trimmedRight = useEditorStore.getState().clips[right.id];
    expect(trimmedRight.startOnTimeline).toBeCloseTo(5, 2);
    expect(trimmedRight.duration).toBeCloseTo(5, 2);

    // Trim right edge
    store.trimClipRight(right.id, 3.5);
    expect(useEditorStore.getState().clips[right.id].duration).toBeCloseTo(3.5, 2);

    // Duplicate selected
    store.selectClip(right.id);
    store.duplicateSelected();
    expect(Object.keys(useEditorStore.getState().clips).length).toBe(3);

    // Delete selected
    store.deleteSelected();
    expect(Object.keys(useEditorStore.getState().clips).length).toBe(2);
  });

  it('performs ripple delete by closing gaps on the same track', () => {
    const store = useEditorStore.getState();
    store.addClip(makeClip({ id: 'c1', startOnTimeline: 0, duration: 4 }));
    store.addClip(makeClip({ id: 'c2', startOnTimeline: 4, duration: 5 }));
    store.addClip(makeClip({ id: 'c3', startOnTimeline: 9, duration: 3 }));

    store.rippleDeleteClip('c2');
    const state = useEditorStore.getState();
    expect(state.clips['c2']).toBeUndefined();
    expect(state.clips['c1'].startOnTimeline).toBe(0);
    expect(state.clips['c3'].startOnTimeline).toBeCloseTo(4, 2);
  });

  it('supports lossless undo and redo across edits', () => {
    const store = useEditorStore.getState();
    store.addClip(makeClip({ id: 'c1', startOnTimeline: 0, duration: 8 }));
    expect(Object.keys(useEditorStore.getState().clips).length).toBe(1);

    store.updateClip('c1', { label: 'Renamed Clip' });
    expect(useEditorStore.getState().clips['c1'].label).toBe('Renamed Clip');

    store.addFilterToClip('c1', { id: 'f1', type: 'blur', params: { intensity: 5 } });
    expect(useEditorStore.getState().clips['c1'].filters.length).toBe(1);

    // Undo filter
    store.undo();
    expect(useEditorStore.getState().clips['c1'].filters.length).toBe(0);
    expect(useEditorStore.getState().clips['c1'].label).toBe('Renamed Clip');

    // Undo rename
    store.undo();
    expect(useEditorStore.getState().clips['c1'].label).toBe('Sample Clip');

    // Redo rename
    store.redo();
    expect(useEditorStore.getState().clips['c1'].label).toBe('Renamed Clip');

    // Redo filter
    store.redo();
    expect(useEditorStore.getState().clips['c1'].filters.length).toBe(1);
  });

  it('adds text clips and updates canvas aspect ratio', () => {
    const store = useEditorStore.getState();
    store.setAspectRatio('9:16');
    expect(useEditorStore.getState().aspectRatio).toBe('9:16');

    const textId = store.addTextClip('Subscribe Now', 2.5);
    const clip = useEditorStore.getState().clips[textId];
    expect(clip.type).toBe('text');
    expect(clip.startOnTimeline).toBe(2.5);
    expect(clip.textContent?.text).toBe('Subscribe Now');
  });

  it('interpolates keyframes across linear and easing curves', () => {
    const kf = useKeyframeStore.getState();
    kf.addKeyframe({ clipId: 'c1', property: 'opacity', time: 0, value: 0, easing: 'linear' });
    kf.addKeyframe({ clipId: 'c1', property: 'opacity', time: 2, value: 1, easing: 'linear' });

    expect(kf.getInterpolatedValue('c1', 'opacity', 0)).toBeCloseTo(0, 3);
    expect(kf.getInterpolatedValue('c1', 'opacity', 1)).toBeCloseTo(0.5, 2);
    expect(kf.getInterpolatedValue('c1', 'opacity', 2)).toBeCloseTo(1, 3);

    kf.addKeyframe({ clipId: 'c1', property: 'scale', time: 0, value: 1, easing: 'ease-in-out' });
    kf.addKeyframe({ clipId: 'c1', property: 'scale', time: 4, value: 2, easing: 'ease-in-out' });
    const mid = kf.getInterpolatedValue('c1', 'scale', 2);
    expect(mid).toBeGreaterThan(1.3);
    expect(mid).toBeLessThan(1.7);
  });
});

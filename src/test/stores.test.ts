import { describe, it, expect, beforeEach } from 'vitest';
import { loadLayout, useLayoutStore } from '@/stores/layoutStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useAiStore } from '@/stores/aiStore';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';

const DEFAULT_PANEL_SIZES = { mediaBin: 18, preview: 52, properties: 30, timeline: 35 };

describe('layoutStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useLayoutStore.setState({
      panelSizes: { ...DEFAULT_PANEL_SIZES },
      activeMobileTab: 'preview',
      showMediaBin: true,
      showProperties: true,
      showCaptions: false,
      theaterMode: false,
    });
  });

  it('returns default panelSizes when localStorage is empty', () => {
    expect(loadLayout()).toEqual(DEFAULT_PANEL_SIZES);
  });

  it('reads panelSizes safely from legacy localStorage entries containing preset', () => {
    localStorage.setItem(
      'clipsafe_layout',
      JSON.stringify({
        preset: 'wide-preview',
        panelSizes: { mediaBin: 15, preview: 65, properties: 20, timeline: 30 },
      }),
    );
    expect(loadLayout()).toEqual({ mediaBin: 15, preview: 65, properties: 20, timeline: 30 });
  });

  it('falls back to defaults on corrupted JSON or missing/partial panelSizes', () => {
    localStorage.setItem('clipsafe_layout', '{not-valid-json');
    expect(loadLayout()).toEqual(DEFAULT_PANEL_SIZES);

    localStorage.setItem('clipsafe_layout', JSON.stringify({ preset: 'compact' }));
    expect(loadLayout()).toEqual(DEFAULT_PANEL_SIZES);

    localStorage.setItem(
      'clipsafe_layout',
      JSON.stringify({ panelSizes: { mediaBin: 22, preview: 'invalid' } }),
    );
    expect(loadLayout()).toEqual({ mediaBin: 22, preview: 52, properties: 30, timeline: 35 });
  });

  it('supports active panel and mode toggles', () => {
    const store = useLayoutStore.getState();

    store.setActiveMobileTab('timeline');
    expect(useLayoutStore.getState().activeMobileTab).toBe('timeline');

    store.toggleShowMediaBin();
    expect(useLayoutStore.getState().showMediaBin).toBe(false);

    store.toggleShowProperties();
    expect(useLayoutStore.getState().showProperties).toBe(false);

    // Re-enable properties, then opening captions hides properties
    store.toggleShowProperties();
    expect(useLayoutStore.getState().showProperties).toBe(true);
    store.toggleShowCaptions();
    expect(useLayoutStore.getState().showCaptions).toBe(true);
    expect(useLayoutStore.getState().showProperties).toBe(false);

    // Theater mode hides mediaBin and properties when turned on, restores them when turned off
    store.toggleTheaterMode();
    expect(useLayoutStore.getState().theaterMode).toBe(true);
    expect(useLayoutStore.getState().showMediaBin).toBe(false);
    expect(useLayoutStore.getState().showProperties).toBe(false);

    store.toggleTheaterMode();
    expect(useLayoutStore.getState().theaterMode).toBe(false);
    expect(useLayoutStore.getState().showMediaBin).toBe(true);
    expect(useLayoutStore.getState().showProperties).toBe(true);
  });
});

describe('keyframeStore', () => {
  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [] });
  });

  it('returns property defaultValue when no keyframes exist', () => {
    const { getInterpolatedValue } = useKeyframeStore.getState();
    expect(getInterpolatedValue('clip-1', 'opacity', 2)).toBe(1);
    expect(getInterpolatedValue('clip-1', 'rotation', 2)).toBe(0);
    expect(getInterpolatedValue('clip-1', 'unknownProp', 2)).toBe(0);
  });

  it('adds keyframes, filters by clip, and interpolates sorted by time', () => {
    const { addKeyframe, getClipKeyframes, getInterpolatedValue } = useKeyframeStore.getState();

    // Insert out of chronological order to verify internal sorting
    const idLate = addKeyframe({ clipId: 'clip-1', property: 'opacity', time: 10, value: 0, easing: 'linear' });
    const idEarly = addKeyframe({ clipId: 'clip-1', property: 'opacity', time: 0, value: 1, easing: 'linear' });
    addKeyframe({ clipId: 'clip-2', property: 'opacity', time: 5, value: 0.2, easing: 'linear' });

    expect(idLate).toBeTruthy();
    expect(idEarly).toBeTruthy();
    expect(getClipKeyframes('clip-1')).toHaveLength(2);
    expect(getClipKeyframes('clip-2')).toHaveLength(1);

    // Clamping outside keyframe range
    expect(getInterpolatedValue('clip-1', 'opacity', -2)).toBe(1);
    expect(getInterpolatedValue('clip-1', 'opacity', 15)).toBe(0);

    // Midpoint linear interpolation
    expect(getInterpolatedValue('clip-1', 'opacity', 5)).toBeCloseTo(0.5, 4);

    // Single keyframe on clip-2 returns its constant value
    expect(getInterpolatedValue('clip-2', 'opacity', 0)).toBe(0.2);
    expect(getInterpolatedValue('clip-2', 'opacity', 99)).toBe(0.2);
  });

  it('applies non-linear easing curves', () => {
    const { addKeyframe, getInterpolatedValue } = useKeyframeStore.getState();
    addKeyframe({ clipId: 'clip-ease', property: 'scale', time: 0, value: 1, easing: 'ease-in' });
    addKeyframe({ clipId: 'clip-ease', property: 'scale', time: 2, value: 2, easing: 'linear' });

    const mid = getInterpolatedValue('clip-ease', 'scale', 1);
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(1.5);
  });
});

describe('aiStore', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useAiStore.setState({
      keys: { openai: '', gemini: '', anthropic: '', openrouter: '', custom: '' },
      persistKeys: false,
      storageMode: 'session',
      selectedModel: 'gemini-3-flash-preview',
      messages: [],
      isStreaming: false,
      activeToolCalls: [],
      isPanelOpen: false,
    });
  });

  it('persists API keys and manages model, messages, tool calls, and panel toggle', () => {
    const store = useAiStore.getState();

    store.setKey('openai', 'sk-test-123');
    expect(useAiStore.getState().getKey('openai')).toBe('sk-test-123');
    expect(JSON.parse(sessionStorage.getItem('clipsafe_ai_keys_session') || '{}')).toMatchObject({
      openai: 'sk-test-123',
    });

    store.setSelectedModel('gpt-4o');
    expect(useAiStore.getState().selectedModel).toBe('gpt-4o');

    store.addMessage({ id: 'm1', role: 'user', content: 'Trim clip', timestamp: 1 });
    store.updateLastAssistant('Working on it');
    expect(useAiStore.getState().messages).toHaveLength(2);
    expect(useAiStore.getState().messages[1].content).toBe('Working on it');

    store.updateLastAssistant('Done!');
    expect(useAiStore.getState().messages).toHaveLength(2);
    expect(useAiStore.getState().messages[1].content).toBe('Done!');

    store.setStreaming(true);
    expect(useAiStore.getState().isStreaming).toBe(true);

    store.addToolCall({ id: 'tc1', name: 'split_clip', args: {}, status: 'calling' });
    store.updateToolCall('tc1', { status: 'done', result: 'ok' });
    expect(useAiStore.getState().activeToolCalls[0]).toMatchObject({ status: 'done', result: 'ok' });

    store.clearActiveToolCalls();
    expect(useAiStore.getState().activeToolCalls).toHaveLength(0);

    store.clearMessages();
    expect(useAiStore.getState().messages).toHaveLength(0);

    store.togglePanel();
    expect(useAiStore.getState().isPanelOpen).toBe(true);
  });
});

describe('videoStore', () => {
  beforeEach(() => {
    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      file: null,
      fileUrl: null,
      fileDuration: 0,
      fileWidth: 0,
      fileHeight: 0,
      fileSize: 0,
      fileName: '',
      isProcessing: false,
      processingProgress: 0,
      processingLog: [],
      processingLabel: '',
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });
  });

  it('tracks FFmpeg state, file metadata, processing progress, logs, and output', () => {
    const store = useVideoStore.getState();

    store.setFFmpegState(true, false);
    expect(useVideoStore.getState().ffmpegLoaded).toBe(true);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);

    const file = new File(['abc'], 'demo.mp4', { type: 'video/mp4' });
    store.setFile(file, {
      url: 'blob:demo',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 3,
      name: 'demo.mp4',
    });
    expect(useVideoStore.getState().fileName).toBe('demo.mp4');

    store.setProcessing(true, 'Trimming');
    store.setProgress(0.5);
    store.appendLog('frame=10');
    expect(useVideoStore.getState().processingProgress).toBe(0.5);
    expect(useVideoStore.getState().processingLog).toEqual(['frame=10']);

    store.setOutput('blob:out', 1024, 'out.mp4');
    expect(useVideoStore.getState().isProcessing).toBe(false);
    expect(useVideoStore.getState().outputFileName).toBe('out.mp4');

    store.resetOutput();
    expect(useVideoStore.getState().outputUrl).toBeNull();

    store.clearFile();
    expect(useVideoStore.getState().file).toBeNull();
  });
});

describe('editorStore', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Untitled Project',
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
    });
  });

  it('imports media to timeline, edits/splits/duplicates/deletes clips, and supports undo/redo', () => {
    const store = useEditorStore.getState();

    const media: MediaFile = {
      id: 'media-1',
      file: new File(['video'], 'clip.mp4', { type: 'video/mp4' }),
      url: 'blob:clip',
      name: 'clip.mp4',
      duration: 10,
      width: 1280,
      height: 720,
      size: 5,
      type: 'video',
      addedAt: Date.now(),
    };

    store.importAndAddToTimeline(media);
    expect(useEditorStore.getState().mediaFiles).toHaveLength(1);
    const clipIds = Object.keys(useEditorStore.getState().clips);
    expect(clipIds).toHaveLength(1);

    const clipId = clipIds[0];
    store.selectClip(clipId);
    store.setPlayhead(4);
    store.splitClipAtPlayhead();

    const splitClips = Object.values(useEditorStore.getState().clips);
    expect(splitClips).toHaveLength(2);
    expect(splitClips.map((c: Clip) => c.duration).sort((a, b) => a - b)).toEqual([4, 6]);

    // Undo restores single clip
    store.undo();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);

    // Filter, clip property updates, and zoom clamping
    store.addFilterToClip(clipId, { id: 'f1', type: 'blur', params: { radius: 4 } });
    expect(useEditorStore.getState().clips[clipId].filters).toHaveLength(1);
    store.removeFilterFromClip(clipId, 'f1');
    expect(useEditorStore.getState().clips[clipId].filters).toHaveLength(0);

    store.setClipOpacity(clipId, 0.5);
    store.setClipVolume(clipId, 0.8);
    store.setClipSpeed(clipId, 1.5);
    expect(useEditorStore.getState().clips[clipId]).toMatchObject({
      opacity: 0.5,
      volume: 0.8,
      speed: 1.5,
    });

    store.setZoom(999);
    expect(useEditorStore.getState().zoom).toBe(500);
    store.toggleSnap();
    expect(useEditorStore.getState().snapEnabled).toBe(false);

    store.selectClip(clipId);
    store.duplicateSelected();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);
    store.deleteSelected();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);

    store.removeMediaFile('media-1');
    expect(useEditorStore.getState().mediaFiles).toHaveLength(0);
  });
});

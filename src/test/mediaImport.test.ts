import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildMediaFile, buildMediaFiles } from '@/lib/mediaImport';
import { useEditorStore, type MediaFile } from '@/stores/editorStore';

interface MockVideoBehavior {
  metadataDelayMs?: number;
  seekDelayMs?: number;
  duration?: number;
  width?: number;
  height?: number;
  shouldError?: boolean;
}

interface MediaMockTracker {
  videoCount: number;
  audioCount: number;
  activeDecoders: number;
  maxConcurrentDecoders: number;
  videoElements: Array<{
    mutedBeforeSrc: boolean;
    crossOriginBeforeSrc: string | null;
    loadCalled: boolean;
    finalSrc: string;
    finalSrcAttr: string | null;
    seekCount: number;
  }>;
}

function setupMediaDomMocks(getBehavior: (url: string) => MockVideoBehavior) {
  const tracker: MediaMockTracker = {
    videoCount: 0,
    audioCount: 0,
    activeDecoders: 0,
    maxConcurrentDecoders: 0,
    videoElements: [],
  };

  const urlByFile = new Map<string, File>();
  let urlCounter = 0;

  const createObjectURLSpy = vi.fn((blob: Blob) => {
    const file = blob as File;
    const url = `blob:mock/${++urlCounter}/${file.name || 'file'}`;
    urlByFile.set(url, file);
    return url;
  });
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: createObjectURLSpy,
  });

  const originalCreateElement = document.createElement.bind(document);
  const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string, options?: ElementCreationOptions) => {
    if (tagName === 'canvas') {
      const canvas = originalCreateElement('canvas', options) as HTMLCanvasElement;
      vi.spyOn(canvas, 'getContext').mockReturnValue({
        drawImage: vi.fn(),
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/jpeg;base64,mock-thumb');
      return canvas;
    }

    if (tagName === 'video' || tagName === 'audio') {
      const el = originalCreateElement(tagName, options) as HTMLMediaElement;
      const isVideo = tagName === 'video';
      if (isVideo) tracker.videoCount++;
      else tracker.audioCount++;

      const record = {
        mutedBeforeSrc: false,
        crossOriginBeforeSrc: null as string | null,
        loadCalled: false,
        finalSrc: '',
        finalSrcAttr: null as string | null,
        seekCount: 0,
      };
      if (isVideo) tracker.videoElements.push(record);

      let currentSrc = '';
      let currentTimeVal = 0;
      let durationVal = 0;
      let widthVal = 0;
      let heightVal = 0;
      let isActive = false;

      const releaseDecoder = () => {
        if (isActive) {
          isActive = false;
          tracker.activeDecoders--;
        }
      };

      Object.defineProperty(el, 'duration', {
        configurable: true,
        get: () => durationVal,
      });

      if (isVideo) {
        Object.defineProperty(el, 'videoWidth', {
          configurable: true,
          get: () => widthVal,
        });
        Object.defineProperty(el, 'videoHeight', {
          configurable: true,
          get: () => heightVal,
        });
      }

      Object.defineProperty(el, 'currentTime', {
        configurable: true,
        get: () => currentTimeVal,
        set: (val: number) => {
          currentTimeVal = val;
          record.seekCount++;
          const behavior = getBehavior(currentSrc);
          const delay = behavior.seekDelayMs ?? 5;
          window.setTimeout(() => {
            if (typeof el.onseeked === 'function') {
              el.onseeked(new Event('seeked'));
            }
            el.dispatchEvent(new Event('seeked'));
          }, delay);
        },
      });

      Object.defineProperty(el, 'src', {
        configurable: true,
        get: () => currentSrc,
        set: (val: string) => {
          currentSrc = val;
          record.finalSrc = val;
          if (!val) {
            releaseDecoder();
            return;
          }

          el.setAttribute('src', val);
          if (isVideo) {
            record.mutedBeforeSrc = el.muted;
            record.crossOriginBeforeSrc = el.crossOrigin;
          }

          isActive = true;
          tracker.activeDecoders++;
          if (tracker.activeDecoders > tracker.maxConcurrentDecoders) {
            tracker.maxConcurrentDecoders = tracker.activeDecoders;
          }

          const behavior = getBehavior(val);
          const delay = behavior.metadataDelayMs ?? 5;
          window.setTimeout(() => {
            if (behavior.shouldError) {
              el.dispatchEvent(new Event('error'));
              return;
            }
            durationVal = behavior.duration ?? 10;
            widthVal = behavior.width ?? 1920;
            heightVal = behavior.height ?? 1080;
            el.dispatchEvent(new Event('loadedmetadata'));
          }, delay);
        },
      });

      const originalRemoveAttribute = el.removeAttribute.bind(el);
      el.removeAttribute = (name: string) => {
        originalRemoveAttribute(name);
        if (name === 'src') {
          record.finalSrcAttr = el.getAttribute('src');
        }
      };

      el.load = vi.fn(() => {
        record.loadCalled = true;
        record.finalSrc = currentSrc;
        record.finalSrcAttr = el.getAttribute('src');
        releaseDecoder();
      });

      return el;
    }

    return originalCreateElement(tagName, options);
  });

  return { tracker, createElementSpy, createObjectURLSpy };
}

function makeFile(name: string, type = 'video/mp4', size = 1024): File {
  return new File([new Uint8Array(size)], name, { type });
}

function makeMediaFile(overrides: Partial<MediaFile> & { name: string; type: MediaFile['type'] }): MediaFile {
  return {
    id: crypto.randomUUID(),
    file: makeFile(overrides.name, overrides.type === 'audio' ? 'audio/mp3' : overrides.type === 'image' ? 'image/png' : 'video/mp4'),
    url: `blob:mock/${overrides.name}`,
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024,
    addedAt: Date.now(),
    ...overrides,
  };
}

function resetEditorStore() {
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
    beatMarkers: [],
    bpm: 0,
    rippleMode: false,
  });
}

describe('mediaImport', () => {
  beforeEach(() => {
    resetEditorStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates only a single video element per video file, reuses it for thumbnails, and releases decoder resources', async () => {
    const { tracker } = setupMediaDomMocks(() => ({
      metadataDelayMs: 5,
      seekDelayMs: 5,
      duration: 12.5,
      width: 1280,
      height: 720,
    }));

    const file = makeFile('clip1.mp4', 'video/mp4');
    const media = await buildMediaFile(file);

    expect(tracker.videoCount).toBe(1);
    expect(tracker.videoElements).toHaveLength(1);
    expect(tracker.videoElements[0].mutedBeforeSrc).toBe(true);
    expect(tracker.videoElements[0].crossOriginBeforeSrc).toBe('anonymous');
    expect(tracker.videoElements[0].seekCount).toBe(1);
    expect(tracker.videoElements[0].loadCalled).toBe(true);
    expect(tracker.videoElements[0].finalSrc).toBe('');
    expect(tracker.videoElements[0].finalSrcAttr).toBeNull();
    expect(tracker.activeDecoders).toBe(0);

    expect(media.name).toBe('clip1.mp4');
    expect(media.type).toBe('video');
    expect(media.duration).toBe(12.5);
    expect(media.width).toBe(1280);
    expect(media.height).toBe(720);
    expect(media.thumbnailUrl).toBe('data:image/jpeg;base64,mock-thumb');
  });

  it('preserves input file order even when files resolve out of order', async () => {
    const delaysByName: Record<string, number> = {
      'first.mp4': 45,
      'second.mp4': 5,
      'third.mp4': 30,
      'fourth.mp4': 10,
    };

    setupMediaDomMocks((url) => {
      const matched = Object.entries(delaysByName).find(([name]) => url.includes(name));
      return {
        metadataDelayMs: matched ? matched[1] : 5,
        seekDelayMs: 5,
        duration: 6,
      };
    });

    const files = [
      makeFile('first.mp4'),
      makeFile('second.mp4'),
      makeFile('third.mp4'),
      makeFile('fourth.mp4'),
    ];

    const result = await buildMediaFiles(files, 4);
    expect(result.map((m) => m.name)).toEqual(['first.mp4', 'second.mp4', 'third.mp4', 'fourth.mp4']);
  });

  it('bounds concurrent video decoding at 4 by default', async () => {
    const { tracker } = setupMediaDomMocks(() => ({
      metadataDelayMs: 15,
      seekDelayMs: 15,
      duration: 8,
    }));

    const files = Array.from({ length: 8 }, (_, idx) => makeFile(`video-${idx + 1}.mp4`));
    const results = await buildMediaFiles(files);

    expect(results).toHaveLength(8);
    expect(tracker.videoCount).toBe(8);
    expect(tracker.maxConcurrentDecoders).toBe(4);
    expect(tracker.activeDecoders).toBe(0);
  });

  it('falls back cleanly on error without blocking other files in the batch', async () => {
    const { tracker } = setupMediaDomMocks((url) => {
      if (url.includes('corrupt.mp4')) {
        return { metadataDelayMs: 5, shouldError: true };
      }
      return { metadataDelayMs: 5, seekDelayMs: 5, duration: 9, width: 640, height: 360 };
    });

    const files = [
      makeFile('good-1.mp4', 'video/mp4'),
      makeFile('corrupt.mp4', 'video/mp4'),
      makeFile('track.mp3', 'audio/mpeg'),
      makeFile('photo.png', 'image/png'),
      makeFile('good-2.mp4', 'video/mp4'),
    ];

    const results = await buildMediaFiles(files);

    expect(results.map((r) => r.name)).toEqual(['good-1.mp4', 'corrupt.mp4', 'track.mp3', 'photo.png', 'good-2.mp4']);

    const corrupt = results[1];
    expect(corrupt.duration).toBe(0);
    expect(corrupt.width).toBe(0);
    expect(corrupt.height).toBe(0);
    expect(corrupt.thumbnailUrl).toBeUndefined();

    // Corrupt video must skip thumbnail seek
    const corruptEl = tracker.videoElements[1];
    expect(corruptEl.seekCount).toBe(0);
    expect(corruptEl.loadCalled).toBe(true);

    // Valid video, audio, and image siblings succeeded
    expect(results[0].duration).toBe(9);
    expect(results[0].thumbnailUrl).toBe('data:image/jpeg;base64,mock-thumb');
    expect(results[2].type).toBe('audio');
    expect(results[2].duration).toBe(9);
    expect(results[2].thumbnailUrl).toBeUndefined();
    expect(results[3].type).toBe('image');
    expect(results[3].duration).toBe(5);
    expect(results[3].thumbnailUrl).toBe('blob:mock/4/photo.png');
    expect(results[4].duration).toBe(9);
    expect(results[4].thumbnailUrl).toBe('data:image/jpeg;base64,mock-thumb');
    expect(tracker.videoCount).toBe(3);
    expect(tracker.audioCount).toBe(1);
  });

  it('commits a mixed batch in a single store update and single undo history entry', () => {
    const notifications = vi.fn();
    const unsubscribe = useEditorStore.subscribe(notifications);

    // Empty batch is a no-op
    useEditorStore.getState().importMediaBatchToTimeline([]);
    expect(notifications).not.toHaveBeenCalled();
    expect(useEditorStore.getState().history).toHaveLength(0);

    const batch: MediaFile[] = [
      makeMediaFile({ name: 'intro.mp4', type: 'video', duration: 10 }),
      makeMediaFile({ name: 'bgm.mp3', type: 'audio', duration: 20 }),
      makeMediaFile({ name: 'title.png', type: 'image', duration: 0 }),
      makeMediaFile({ name: 'outro.mp4', type: 'video', duration: 15 }),
    ];

    useEditorStore.getState().importMediaBatchToTimeline(batch);

    expect(notifications).toHaveBeenCalledTimes(1);

    const state = useEditorStore.getState();
    expect(state.mediaFiles).toHaveLength(4);
    expect(state.history).toHaveLength(1);
    expect(state.historyIndex).toBe(0);

    const clips = Object.values(state.clips);
    expect(clips).toHaveLength(4);

    const videoClips = clips
      .filter((c) => c.trackId === 'v1')
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline);
    const audioClips = clips.filter((c) => c.trackId === 'a1');

    expect(videoClips.map((c) => ({ name: c.sourceFileName, start: c.startOnTimeline, dur: c.duration }))).toEqual([
      { name: 'intro.mp4', start: 0, dur: 10 },
      { name: 'title.png', start: 10, dur: 5 },
      { name: 'outro.mp4', start: 15, dur: 15 },
    ]);
    expect(audioClips.map((c) => ({ name: c.sourceFileName, start: c.startOnTimeline, dur: c.duration }))).toEqual([
      { name: 'bgm.mp3', start: 0, dur: 20 },
    ]);

    // Undo restores pre-batch clips in one step
    useEditorStore.getState().undo();
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(0);

    unsubscribe();
  });

  it('creates missing tracks once and preserves importAndAddToTimeline single-file contract', () => {
    useEditorStore.setState({ tracks: [] });
    const notifications = vi.fn();
    const unsubscribe = useEditorStore.subscribe(notifications);

    const single = makeMediaFile({ name: 'solo.mp4', type: 'video', duration: 0 });
    useEditorStore.getState().importAndAddToTimeline(single);

    expect(notifications).toHaveBeenCalledTimes(1);
    const state = useEditorStore.getState();
    expect(state.tracks).toHaveLength(1);
    expect(state.tracks[0].type).toBe('video');
    expect(state.tracks[0].label).toBe('V1');
    expect(state.mediaFiles).toHaveLength(1);
    const clip = Object.values(state.clips)[0];
    expect(clip.duration).toBe(5);
    expect(clip.startOnTimeline).toBe(0);

    unsubscribe();
  });

  it('benchmark: 8 simulated video files decode significantly faster with single-pass bounded concurrency than serial double-decode baseline', async () => {
    const METADATA_DELAY_MS = 25;
    const SEEK_DELAY_MS = 25;
    const FILE_COUNT = 8;

    const { tracker } = setupMediaDomMocks(() => ({
      metadataDelayMs: METADATA_DELAY_MS,
      seekDelayMs: SEEK_DELAY_MS,
      duration: 12,
    }));

    const files = Array.from({ length: FILE_COUNT }, (_, idx) => makeFile(`bench-${idx + 1}.mp4`));

    // Simulate the legacy serial double-decode baseline (2 video elements per file, processed one by one)
    const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
    const serialStart = performance.now();
    for (let i = 0; i < FILE_COUNT; i++) {
      await wait(METADATA_DELAY_MS); // 1st video element: loadedmetadata
      await wait(METADATA_DELAY_MS); // 2nd video element: loadedmetadata
      await wait(SEEK_DELAY_MS);     // 2nd video element: seeked
    }
    const serialBaselineMs = performance.now() - serialStart;

    const batchStart = performance.now();
    const batchResults = await buildMediaFiles(files, 4);
    const batchConcurrentMs = performance.now() - batchStart;

    expect(batchResults).toHaveLength(FILE_COUNT);
    expect(tracker.videoCount).toBe(FILE_COUNT);
    expect(tracker.maxConcurrentDecoders).toBe(4);
    // 8 files * 75ms serial (~600ms) vs 2 waves * 50ms concurrent (~100ms)
    expect(batchConcurrentMs).toBeLessThan(serialBaselineMs / 2.5);
  });
});

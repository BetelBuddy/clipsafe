import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import {
  captureVideoFrameToPngBlob,
  downloadPngBlob,
  formatSnapshotTimecode,
  parseTimecodeInput,
  sanitizeSnapshotFilename,
} from '@/lib/frameSnapshot';
import { loadProgrammaticPage } from '@/lib/seo/seoUtils';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeMedia(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'media-1',
    file: new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' }),
    url: 'blob:https://clipsafe.local/media-1',
    name: 'demo.mp4',
    duration: 20,
    width: 1920,
    height: 1080,
    size: 1024,
    type: 'video',
    addedAt: Date.now(),
    isOffline: false,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'demo.mp4',
    startOnTimeline: 2,
    trimStart: 1.5,
    trimEnd: 9.5,
    duration: 8,
    sourceDuration: 20,
    filters: [{ id: 'f-1', type: 'blur', label: 'Blur', params: { intensity: 5 } }],
    color: 'hsl(217 91% 60%)',
    label: 'Intro Shot',
    opacity: 1,
    volume: 0.85,
    speed: 1.25,
    fadeIn: 0.5,
    fadeOut: 0.75,
    transform: { x: 10, y: -5, scale: 1.2, rotation: 15, flipH: false, flipV: false },
    ...overrides,
  };
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <input data-testid="shortcut-input" aria-label="Text input" />
    </div>
  );
}

describe('Wave 17: Pro NLE Detach Audio, Duplicate Clip, Frame Snapshot & Click-to-Jump Timecode', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('detachAudioFromClip', () => {
    it('mutes video clip, creates synced audio clip on unlocked audio track, preserves trims/timing, and restores both in a single undo', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeMedia());
      store.addClip(makeClip());
      const historyBefore = useEditorStore.getState().past.length;

      const audioId = useEditorStore.getState().detachAudioFromClip('clip-1');
      expect(audioId).toBeTruthy();

      const after = useEditorStore.getState();
      expect(after.past.length).toBe(historyBefore + 1);

      const videoClip = after.clips['clip-1'];
      expect(videoClip.muted).toBe(true);
      expect(videoClip.volume).toBe(0);

      const audioClip = after.clips[audioId!];
      expect(audioClip).toBeDefined();
      expect(audioClip.type).toBe('audio');
      expect(audioClip.trackId).toBe('a1');
      expect(audioClip.sourceFileId).toBe('media-1');
      expect(audioClip.startOnTimeline).toBe(2);
      expect(audioClip.duration).toBe(8);
      expect(audioClip.trimStart).toBe(1.5);
      expect(audioClip.trimEnd).toBe(9.5);
      expect(audioClip.speed).toBe(1.25);
      expect(audioClip.fadeIn).toBe(0.5);
      expect(audioClip.fadeOut).toBe(0.75);
      expect(audioClip.volume).toBeCloseTo(0.85, 4);
      expect(after.selection).toEqual([audioId]);

      // Single undo restores unmuted video clip and removes detached audio clip
      after.undo();
      const undone = useEditorStore.getState();
      expect(undone.clips[audioId!]).toBeUndefined();
      expect(undone.clips['clip-1'].muted).toBeUndefined();
      expect(undone.clips['clip-1'].volume).toBeCloseTo(0.85, 4);
    });

    it('creates a new unlocked audio track if existing audio tracks are locked and falls back volume to 1 when source volume is 0', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeMedia());
      store.addClip(makeClip({ volume: 0 }));
      store.toggleTrackLock('a1');

      const audioId = useEditorStore.getState().detachAudioFromClip('clip-1');
      expect(audioId).toBeTruthy();

      const after = useEditorStore.getState();
      const audioClip = after.clips[audioId!];
      expect(audioClip.trackId).not.toBe('a1');
      const createdTrack = after.tracks.find((t) => t.id === audioClip.trackId);
      expect(createdTrack?.type).toBe('audio');
      expect(createdTrack?.locked).toBe(false);
      expect(audioClip.volume).toBe(1);

      // Single undo also removes the newly created audio track
      after.undo();
      expect(useEditorStore.getState().tracks.find((t) => t.id === audioClip.trackId)).toBeUndefined();
    });

    it('rejects locked source tracks, non-video clips, and offline media', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeMedia({ id: 'offline-media', isOffline: true, file: undefined, url: '' }));
      store.addMediaFile(makeMedia({ id: 'online-media' }));

      store.addClip(makeClip({ id: 'offline-vid', sourceFileId: 'offline-media' }));
      expect(useEditorStore.getState().detachAudioFromClip('offline-vid')).toBeNull();

      store.addClip(makeClip({ id: 'audio-only', type: 'audio', trackId: 'a1', sourceFileId: 'online-media' }));
      expect(useEditorStore.getState().detachAudioFromClip('audio-only')).toBeNull();

      store.addClip(makeClip({ id: 'locked-vid', sourceFileId: 'online-media' }));
      store.toggleTrackLock('v1');
      expect(useEditorStore.getState().detachAudioFromClip('locked-vid')).toBeNull();
    });
  });

  describe('duplicateClip', () => {
    it('places clone immediately after source clip, deep-clones filters/text/transform, updates duration, and respects locked tracks', () => {
      const store = useEditorStore.getState();
      store.addClip(
        makeClip({
          id: 'text-1',
          trackId: 't1',
          type: 'text',
          startOnTimeline: 55,
          duration: 10,
          textContent: {
            text: 'Chapter Title',
            fontSize: 48,
            fontFamily: 'Inter, system-ui, sans-serif',
            color: '#ffffff',
            backgroundColor: 'rgba(0,0,0,0.45)',
            align: 'center',
            bold: true,
          },
        }),
      );

      const cloneId = useEditorStore.getState().duplicateClip('text-1');
      expect(cloneId).toBeTruthy();

      const after = useEditorStore.getState();
      const source = after.clips['text-1'];
      const clone = after.clips[cloneId!];

      expect(clone.trackId).toBe('t1');
      expect(clone.startOnTimeline).toBe(65);
      expect(clone.duration).toBe(10);
      expect(after.selection).toEqual([cloneId]);
      expect(after.duration).toBeGreaterThanOrEqual(75);

      // Deep clone independence
      expect(clone.filters[0].id).not.toBe(source.filters[0].id);
      expect(clone.filters[0].params).not.toBe(source.filters[0].params);
      expect(clone.transform).not.toBe(source.transform);
      expect(clone.textContent).not.toBe(source.textContent);
      expect(clone.textContent?.text).toBe('Chapter Title');

      // Locked track refuses duplicate
      after.toggleTrackLock('t1');
      expect(useEditorStore.getState().duplicateClip('text-1')).toBeNull();
    });
  });

  describe('Ctrl+D / Cmd+D keyboard shortcut', () => {
    it('duplicates selected clip, calls preventDefault, and is ignored inside <input>', () => {
      const store = useEditorStore.getState();
      store.addClip(makeClip({ id: 'c1', startOnTimeline: 0, duration: 5 }));
      store.selectClip('c1');

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <ShortcutHarness />
        </MemoryRouter>,
      );

      // Ctrl+D duplicates and prevents browser bookmark dialog
      const ctrlEvent = new KeyboardEvent('keydown', {
        key: 'd',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(ctrlEvent);
      expect(ctrlEvent.defaultPrevented).toBe(true);
      expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);

      // Cmd+D also duplicates
      const metaEvent = new KeyboardEvent('keydown', {
        key: 'd',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(metaEvent);
      expect(metaEvent.defaultPrevented).toBe(true);
      expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(3);

      // Ignored inside <input>
      const input = screen.getByTestId('shortcut-input');
      const inputEvent = new KeyboardEvent('keydown', {
        key: 'd',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(inputEvent);
      expect(inputEvent.defaultPrevented).toBe(false);
      expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(3);
    });
  });

  describe('parseTimecodeInput', () => {
    it('parses SS, SS.ms, MM:SS, MM:SS.ms, HH:MM:SS, HH:MM:SS.ms, and HH:MM:SS:FF with clamping', () => {
      expect(parseTimecodeInput('42', 30, 120)).toBe(42);
      expect(parseTimecodeInput('12.5', 30, 120)).toBeCloseTo(12.5, 4);
      expect(parseTimecodeInput('01:30', 30, 120)).toBe(90);
      expect(parseTimecodeInput('1:05.250', 30, 120)).toBeCloseTo(65.25, 4);
      expect(parseTimecodeInput('01:02:03', 30, 5000)).toBe(3723);
      expect(parseTimecodeInput('00:01:05.500', 30, 5000)).toBeCloseTo(65.5, 4);
      expect(parseTimecodeInput('00:00:10:15', 30, 120)).toBeCloseTo(10.5, 4);
      expect(parseTimecodeInput('00:00:01:06', 24, 120)).toBeCloseTo(1.25, 4);

      // Clamping to maxDuration
      expect(parseTimecodeInput('999', 30, 60)).toBe(60);
      expect(parseTimecodeInput('02:00', 30, 45)).toBe(45);
    });

    it('returns null for invalid, negative, or out-of-range timecode strings', () => {
      expect(parseTimecodeInput('', 30, 120)).toBeNull();
      expect(parseTimecodeInput('   ', 30, 120)).toBeNull();
      expect(parseTimecodeInput('-5', 30, 120)).toBeNull();
      expect(parseTimecodeInput('abc', 30, 120)).toBeNull();
      expect(parseTimecodeInput('01:60', 30, 120)).toBeNull();
      expect(parseTimecodeInput('00:60:00', 30, 120)).toBeNull();
      expect(parseTimecodeInput('00:00:10:30', 30, 120)).toBeNull();
      expect(parseTimecodeInput('1:2:3:4:5', 30, 120)).toBeNull();
    });
  });

  describe('captureVideoFrameToPngBlob & filename sanitization', () => {
    it('returns null cleanly when video element is missing, zero-sized, or canvas context is unavailable', async () => {
      expect(await captureVideoFrameToPngBlob(null)).toBeNull();

      const zeroVideo = document.createElement('video');
      expect(await captureVideoFrameToPngBlob(zeroVideo)).toBeNull();

      const sizedVideo = document.createElement('video');
      Object.defineProperty(sizedVideo, 'videoWidth', { value: 640 });
      Object.defineProperty(sizedVideo, 'videoHeight', { value: 360 });
      const origCreate = document.createElement.bind(document);
      const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => null,
          } as unknown as HTMLCanvasElement;
        }
        return origCreate(tag);
      }) as typeof document.createElement);

      expect(await captureVideoFrameToPngBlob(sizedVideo)).toBeNull();
      createSpy.mockRestore();
    });

    it('draws video frame with optional filter onto offscreen canvas and resolves a PNG Blob', async () => {
      const video = document.createElement('video');
      Object.defineProperty(video, 'videoWidth', { value: 1280 });
      Object.defineProperty(video, 'videoHeight', { value: 720 });

      const drawImage = vi.fn();
      const mockCtx = { filter: 'none', drawImage };
      const pngBlob = new Blob(['png-data'], { type: 'image/png' });
      const origCreate = document.createElement.bind(document);
      const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () => mockCtx,
            toBlob: (cb: BlobCallback) => cb(pngBlob),
          } as unknown as HTMLCanvasElement;
        }
        return origCreate(tag);
      }) as typeof document.createElement);

      const blob = await captureVideoFrameToPngBlob(video, { filter: 'contrast(1.2)' });
      expect(blob).toBe(pngBlob);
      expect(mockCtx.filter).toBe('contrast(1.2)');
      expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 1280, 720);
      createSpy.mockRestore();
    });

    it('sanitizes snapshot filenames and validates blob URLs safely', () => {
      expect(sanitizeSnapshotFilename('My Project / #1! frame')).toBe('My-Project-1-frame.png');
      expect(sanitizeSnapshotFilename('   ')).toBe('clipsafe-frame.png');
      expect(formatSnapshotTimecode(65.25)).toBe('00-01-05-250');

      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'javascript:alert(1)'),
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
      expect(downloadPngBlob(new Blob(['x'], { type: 'image/png' }), 'test.png')).toBe(false);

      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: origCreate,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: origRevoke,
      });
    });
  });

  describe('PropertiesPanel & PreviewPlayer UI integration', () => {
    it('renders accessible Duplicate and Detach Audio buttons in PropertiesPanel and disables them on locked tracks', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeMedia());
      store.addClip(makeClip());
      store.selectClip('clip-1');

      const { rerender } = render(<PropertiesPanel />);
      const dupBtn = screen.getByRole('button', { name: 'Duplicate clip' });
      const detachBtn = screen.getByRole('button', { name: 'Detach audio from clip' });
      expect(dupBtn).not.toBeDisabled();
      expect(detachBtn).not.toBeDisabled();

      act(() => {
        useEditorStore.getState().toggleTrackLock('v1');
      });
      rerender(<PropertiesPanel />);
      expect(screen.getByRole('button', { name: 'Duplicate clip' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Detach audio from clip' })).toBeDisabled();
    });

    it('supports click-to-jump timecode input and renders Snapshot button in PreviewPlayer', async () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeMedia({ duration: 120 }));
      store.addClip(makeClip({ startOnTimeline: 0, duration: 120 }));

      render(<PreviewPlayer />);

      expect(screen.getByRole('button', { name: 'Capture current frame as PNG' })).toBeInTheDocument();

      const tcButton = screen.getByRole('button', { name: 'Jump to timecode' });
      fireEvent.click(tcButton);

      const input = screen.getByTestId('timecode-jump-input');
      fireEvent.change(input, { target: { value: '01:15' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(useEditorStore.getState().playhead).toBeCloseTo(75, 2);
      });
    });
  });

  describe('Wave 17 SEO /guides/* expansion', () => {
    const newSlugs = [
      'detach-audio-from-video-in-browser',
      'extract-thumbnail-frame-from-video-free',
      'resize-video-to-1080p-or-720p-offline',
      'loop-video-online-without-watermark',
    ];

    it('registers 4 unique non-duplicate /guides/* pages that load cleanly', async () => {
      const allSlugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(allSlugs).size).toBe(allSlugs.length);

      for (const slug of newSlugs) {
        const idxEntry = programmaticIndex.find((entry) => entry.slug === slug);
        expect(idxEntry).toBeDefined();
        expect(idxEntry?.path).toBe(`/guides/${slug}`);

        const loaded = await loadProgrammaticPage('guides', slug);
        expect(loaded).toBeDefined();
        expect(loaded?.slug).toBe(slug);
        expect(loaded?.howTo.length).toBeGreaterThanOrEqual(3);
        expect(loaded?.faqs.length).toBeGreaterThanOrEqual(3);
      }
    });
  });
});

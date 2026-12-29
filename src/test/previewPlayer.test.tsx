import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';

// Stub ResizeObserver required by Radix Slider in jsdom
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub);

function TestHarness() {
  useKeyboardShortcuts();
  return <PreviewPlayer />;
}

const resetStores = () => {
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
  });
  useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
};

const addTwoVideoClips = () => {
  const m1: MediaFile = {
    id: 'm1',
    file: new File([''], 'intro.mp4', { type: 'video/mp4' }),
    url: 'blob:intro',
    name: 'intro.mp4',
    duration: 8,
    width: 1920,
    height: 1080,
    size: 1000,
    type: 'video',
    addedAt: 1,
  };
  const m2: MediaFile = {
    id: 'm2',
    file: new File([''], 'broll.mp4', { type: 'video/mp4' }),
    url: 'blob:broll',
    name: 'broll.mp4',
    duration: 7,
    width: 1920,
    height: 1080,
    size: 1000,
    type: 'video',
    addedAt: 2,
  };
  const c1: Clip = {
    id: 'c1',
    trackId: 'v1',
    sourceFileId: 'm1',
    sourceFileName: 'intro.mp4',
    startOnTimeline: 0,
    trimStart: 1,
    trimEnd: 7,
    duration: 6,
    filters: [
      { id: 'f-bright', type: 'brightness', params: { value: 0.25 } },
      { id: 'f-text', type: 'text-overlay', params: { text: 'Summer Highlights' } },
      { id: 'f-export', type: 'pixelate', params: { size: 10 } },
    ],
    color: 'hsl(210 100% 56%)',
    label: 'intro',
    opacity: 0.85,
    volume: 1.5,
    speed: 1,
  };
  const c2: Clip = {
    id: 'c2',
    trackId: 'v1',
    sourceFileId: 'm2',
    sourceFileName: 'broll.mp4',
    startOnTimeline: 8,
    trimStart: 0,
    trimEnd: 7,
    duration: 7,
    filters: [],
    color: 'hsl(142 72% 46%)',
    label: 'broll',
    opacity: 1,
    volume: 1,
    speed: 1,
  };

  useEditorStore.setState({
    mediaFiles: [m1, m2],
    clips: { c1, c2 },
    selection: ['c2'], // intentionally select c2 while playhead is on c1
    playhead: 2,
  });
};

describe('PreviewPlayer timeline-driven DOM engine', () => {
  beforeEach(() => {
    resetStores();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });

  it('renders active clip with CSS filters, opacity, export-only badge, and non-selected clip text overlay inside bounds', () => {
    addTwoVideoClips();

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TestHarness />
      </MemoryRouter>,
    );

    // Active clip c1 is rendered even though c2 is selected
    const clipWrapper = screen.getByTestId('preview-visual-clip-c1');
    const videoEl = clipWrapper.querySelector('video') as HTMLVideoElement;
    expect(videoEl).toBeTruthy();
    expect(videoEl.getAttribute('src')).toBe('blob:intro');
    expect(videoEl.style.opacity).toBe('0.85');
    expect(videoEl.style.filter).toContain('brightness(1.250)');

    // DOM volume clamped to 1.0 even when clip volume is 1.5
    expect(videoEl.volume).toBe(1);

    // Text overlay from c1 renders visibly inside frame bounds (x: 50%, y: 80%) even though c2 is selected
    const overlay = screen.getByTestId('preview-text-overlay');
    expect(overlay).toHaveTextContent('Summer Highlights');
    expect(overlay.style.left).toBe('50%');
    expect(overlay.style.top).toBe('80%');

    // Export-only filter badge shown in preview info bar
    const badge = screen.getByTestId('export-only-filter-badge');
    expect(badge).toHaveTextContent('1 export-only filter');

    // Timeline duration is 15s (c2 ends at 8 + 7 = 15s)
    expect(screen.getByTestId('preview-timecode')).toHaveTextContent('/ 00:00:15.000');
  });

  it('shows a black canvas frame during timeline gaps and switches to second clip after the gap', () => {
    addTwoVideoClips();

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TestHarness />
      </MemoryRouter>,
    );

    // Move playhead into gap between c1 (0..6) and c2 (8..15)
    act(() => {
      useEditorStore.getState().setPlayhead(7);
    });
    expect(screen.getByTestId('preview-black-frame')).toBeInTheDocument();
    expect(screen.queryByTestId('preview-text-overlay')).not.toBeInTheDocument();
    expect(screen.queryByTestId('export-only-filter-badge')).not.toBeInTheDocument();

    // Move playhead into c2 (t = 10)
    act(() => {
      useEditorStore.getState().setPlayhead(10);
    });
    const clip2 = screen.getByTestId('preview-visual-clip-c2');
    const videoEl = clip2.querySelector('video') as HTMLVideoElement;
    expect(videoEl.getAttribute('src')).toBe('blob:broll');
  });

  it('mutes active video element immediately when its track is muted', () => {
    addTwoVideoClips();

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TestHarness />
      </MemoryRouter>,
    );

    const videoEl = screen.getByTestId('preview-visual-clip-c1').querySelector('video') as HTMLVideoElement;
    expect(videoEl.muted).toBe(false);

    act(() => {
      useEditorStore.getState().toggleTrackMute('v1');
    });

    expect(videoEl.muted).toBe(true);
    expect(videoEl.volume).toBe(0);
  });

  it('handles J, K, and L shuttle shortcuts safely without negative playbackRate errors or breaking rate selector', () => {
    addTwoVideoClips();

    // Throw NotSupportedError if anything attempts to assign negative playbackRate
    const rateSetter = vi.fn((val: number) => {
      if (val < 0) {
        throw new DOMException('Negative playbackRate is not supported', 'NotSupportedError');
      }
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
      configurable: true,
      get() {
        return 1;
      },
      set: rateSetter,
    });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TestHarness />
      </MemoryRouter>,
    );

    // Press J -> -1x, J -> -2x, J -> -4x, J -> stays -4x (Wave 19 shuttle cap)
    fireEvent.keyDown(window, { key: 'j' });
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(useEditorStore.getState().playbackRate).toBe(-1);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('◀ 1×');

    fireEvent.keyDown(window, { key: 'j' });
    expect(useEditorStore.getState().playbackRate).toBe(-2);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('◀ 2×');

    fireEvent.keyDown(window, { key: 'j' });
    expect(useEditorStore.getState().playbackRate).toBe(-4);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('◀ 4×');

    fireEvent.keyDown(window, { key: 'j' });
    expect(useEditorStore.getState().playbackRate).toBe(-4);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('◀ 4×');

    // Rate selector stays valid (not blank) during reverse shuttle
    const rateSelect = screen.getByLabelText('Playback rate') as HTMLSelectElement;
    expect(rateSelect.value).toBe('1');

    // Press K -> stop and reset rate to 1x
    fireEvent.keyDown(window, { key: 'k' });
    expect(useEditorStore.getState().isPlaying).toBe(false);
    expect(useEditorStore.getState().playbackRate).toBe(1);
    expect(screen.queryByTestId('shuttle-speed-badge')).not.toBeInTheDocument();

    // Press L -> 1x, L -> 2x, L -> 4x
    fireEvent.keyDown(window, { key: 'l' });
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(useEditorStore.getState().playbackRate).toBe(1);

    fireEvent.keyDown(window, { key: 'l' });
    expect(useEditorStore.getState().playbackRate).toBe(2);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('2× ▶');
    expect(rateSelect.value).toBe('2');

    fireEvent.keyDown(window, { key: 'l' });
    expect(useEditorStore.getState().playbackRate).toBe(4);
    expect(screen.getByTestId('shuttle-speed-badge')).toHaveTextContent('4× ▶');
    expect(rateSelect.value).toBe('4');

    // Confirm negative playbackRate was never passed to HTMLMediaElement
    for (const [val] of rateSetter.mock.calls) {
      expect(val).toBeGreaterThan(0);
    }
  });

  it('steps playhead backward during reverse shuttle via rAF, throttles video seeks, and stops cleanly at 00:00:00', () => {
    addTwoVideoClips();
    useEditorStore.setState({ playhead: 0.25 });

    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TestHarness />
      </MemoryRouter>,
    );

    const videoEl = screen.getByTestId('preview-visual-clip-c1').querySelector('video') as HTMLVideoElement;
    Object.defineProperty(videoEl, 'readyState', { configurable: true, value: 4 });
    let currentTimeVal = 1.25;
    const seekSpy = vi.fn((t: number) => {
      currentTimeVal = t;
    });
    Object.defineProperty(videoEl, 'currentTime', {
      configurable: true,
      get: () => currentTimeVal,
      set: seekSpy,
    });

    // Start reverse shuttle at -2x (press J twice)
    fireEvent.keyDown(window, { key: 'j' });
    fireEvent.keyDown(window, { key: 'j' });
    expect(useEditorStore.getState().playbackRate).toBe(-2);
    expect(useEditorStore.getState().isPlaying).toBe(true);

    seekSpy.mockClear();

    // Drive rAF ticks: t=1000, t=1016 (16ms), t=1032 (32ms), t=1080 (80ms), t=1180 (180ms -> reaches 0)
    const runNextFrame = (ts: number) => {
      const cb = rafCallbacks.shift();
      if (cb) {
        act(() => {
          cb(ts);
        });
      }
    };

    runNextFrame(1000);
    runNextFrame(1016);
    runNextFrame(1040);
    // Playhead should have stepped backward (~0.25 - 0.040*2 = ~0.17)
    expect(useEditorStore.getState().playhead).toBeLessThan(0.25);

    runNextFrame(1080);
    runNextFrame(1180);

    // Should have stopped cleanly at 00:00:00 and reset playbackRate to 1
    expect(useEditorStore.getState().playhead).toBe(0);
    expect(useEditorStore.getState().isPlaying).toBe(false);
    expect(useEditorStore.getState().playbackRate).toBe(1);

    // Throttled seeks: fewer seeks than total rAF frames
    expect(seekSpy.mock.calls.length).toBeLessThanOrEqual(3);

    rafSpy.mockRestore();
    cafSpy.mockRestore();
  });
});

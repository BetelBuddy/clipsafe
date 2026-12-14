import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, fireEvent } from '@testing-library/react';
import { PreviewPlayer } from './PreviewPlayer';
import { useEditorStore } from '@/stores/editorStore';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('PreviewPlayer reverse shuttle and playbackRate guards', () => {
  const originalState = useEditorStore.getState();

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});

    useEditorStore.setState(
      {
        ...originalState,
        mediaFiles: [
          {
            id: 'media-1',
            name: 'sample.mp4',
            type: 'video',
            url: 'blob:sample-video',
            file: new File([''], 'sample.mp4', { type: 'video/mp4' }),
            duration: 10,
            width: 1920,
            height: 1080,
            size: 1024,
            addedAt: 0,
          },
        ],
        playhead: 4,
        duration: 10,
        isPlaying: false,
        playbackRate: 1,
        selection: [],
        clips: {},
      },
      true,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    useEditorStore.setState(originalState, true);
  });

  it('never assigns negative playbackRate to HTMLVideoElement and steps playhead backward safely to 0', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { container } = render(<PreviewPlayer />);
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).toBeTruthy();

    const playMock = vi.fn().mockResolvedValue(undefined);
    const pauseMock = vi.fn();
    Object.defineProperty(video, 'play', { value: playMock, configurable: true });
    Object.defineProperty(video, 'pause', { value: pauseMock, configurable: true });

    let currentPlaybackRate = 1;
    const assignedRates: number[] = [];
    Object.defineProperty(video, 'playbackRate', {
      configurable: true,
      get: () => currentPlaybackRate,
      set: (val: number) => {
        assignedRates.push(val);
        if (val < 0) {
          throw new DOMException('Negative playbackRate is not supported', 'NotSupportedError');
        }
        currentPlaybackRate = val;
      },
    });

    // Trigger reverse shuttle at -2x
    act(() => {
      useEditorStore.setState({ playbackRate: -2, isPlaying: true, playhead: 3 });
    });

    // Negative rate must never reach HTMLVideoElement, and native video playback must pause
    expect(assignedRates.every((r) => r > 0)).toBe(true);
    expect(pauseMock).toHaveBeenCalled();
    expect(playMock).not.toHaveBeenCalled();

    // First RAF initializes timestamp
    act(() => {
      rafCallbacks.shift()?.(1000);
    });
    expect(useEditorStore.getState().playhead).toBe(3);

    // 500ms later at -2x => decrements 1.0s (3 -> 2)
    act(() => {
      rafCallbacks.shift()?.(1500);
    });
    expect(useEditorStore.getState().playhead).toBeCloseTo(2, 5);
    expect(video.currentTime).toBeCloseTo(2, 5);
    expect(useEditorStore.getState().isPlaying).toBe(true);

    // 1500ms later at -2x => decrements 3.0s, clamped to 0 and stops + resets rate to 1
    act(() => {
      rafCallbacks.shift()?.(3000);
    });
    expect(useEditorStore.getState().playhead).toBe(0);
    expect(video.currentTime).toBe(0);
    expect(useEditorStore.getState().isPlaying).toBe(false);
    expect(useEditorStore.getState().playbackRate).toBe(1);
    expect(assignedRates.every((r) => r > 0)).toBe(true);
  });

  it('clamps out-of-range positive playbackRate and catches browser setter errors', () => {
    const { container } = render(<PreviewPlayer />);
    const video = container.querySelector('video') as HTMLVideoElement;

    const assignedRates: number[] = [];
    Object.defineProperty(video, 'playbackRate', {
      configurable: true,
      get: () => assignedRates[assignedRates.length - 1] ?? 1,
      set: (val: number) => {
        assignedRates.push(val);
      },
    });

    act(() => {
      useEditorStore.setState({ playbackRate: 32 });
    });
    expect(assignedRates[assignedRates.length - 1]).toBe(16);

    act(() => {
      useEditorStore.setState({ playbackRate: 0.01 });
    });
    expect(assignedRates[assignedRates.length - 1]).toBe(0.0625);

    // Simulate a browser throwing when setting playbackRate
    Object.defineProperty(video, 'playbackRate', {
      configurable: true,
      get: () => 1,
      set: () => {
        throw new DOMException('Unsupported rate', 'NotSupportedError');
      },
    });

    expect(() => {
      act(() => {
        useEditorStore.setState({ playbackRate: 2 });
      });
    }).not.toThrow();
  });

  it('stops reverse shuttle and resumes positive speed when selecting a speed from the dropdown', () => {
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 42);

    const { container } = render(<PreviewPlayer />);
    const video = container.querySelector('video') as HTMLVideoElement;
    const playMock = vi.fn().mockResolvedValue(undefined);
    const pauseMock = vi.fn();
    Object.defineProperty(video, 'play', { value: playMock, configurable: true });
    Object.defineProperty(video, 'pause', { value: pauseMock, configurable: true });

    act(() => {
      useEditorStore.setState({ playbackRate: -1, isPlaying: true, playhead: 5 });
    });

    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.value).toBe('1');

    act(() => {
      fireEvent.change(select, { target: { value: '2' } });
    });

    expect(cancelSpy).toHaveBeenCalledWith(42);
    expect(useEditorStore.getState().playbackRate).toBe(2);
    expect(playMock).toHaveBeenCalled();
  });
});

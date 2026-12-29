import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEditorStore, type MediaFile, type Clip } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { ReorderButtons } from '@/components/ui/ReorderButtons';
import { MediaBin } from '@/components/editor/MediaBin';
import { Timeline } from '@/components/editor/Timeline';
import { CaptionOverlay } from '@/components/editor/CaptionOverlay';
import { KeyframePropertyEditor, ClipKeyframeDiamonds } from '@/components/editor/KeyframeTimeline';
import MergeTool from '@/pages/MergeTool';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';

// Polyfill ResizeObserver for Radix Slider / ScrollArea in jsdom
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
}

function createSampleMedia(overrides: Partial<MediaFile> = {}): MediaFile {
  const file = new File(['video'], overrides.name ?? 'intro_clip.mp4', { type: 'video/mp4' });
  return {
    id: overrides.id ?? 'media-1',
    file,
    url: 'blob:intro',
    name: overrides.name ?? 'intro_clip.mp4',
    duration: overrides.duration ?? 12,
    width: 1920,
    height: 1080,
    size: 1024 * 1024,
    type: overrides.type ?? 'video',
    addedAt: Date.now(),
    ...overrides,
  };
}

function createSampleClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'clip-1',
    trackId: overrides.trackId ?? 'v1',
    sourceFileId: 'media-1',
    sourceFileName: 'intro_clip.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 2,
    trimStart: overrides.trimStart ?? 1,
    trimEnd: overrides.trimEnd ?? 11,
    duration: overrides.duration ?? 10,
    filters: [],
    color: 'hsl(210 100% 56%)',
    label: overrides.label ?? 'intro_clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

beforeEach(() => {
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
    snapEnabled: false,
    playbackRate: 1,
    history: [],
    historyIndex: -1,
    beatMarkers: [],
    bpm: 0,
    rippleMode: false,
    liveAnnouncement: '',
  });
  useCaptionsStore.setState({ segments: [] });
  useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
});

describe('useAccessibleNudge', () => {
  function NudgeHarness({ requireAlt, onLeft, onRight, onUp, onDown }: {
    requireAlt?: boolean;
    onLeft?: (fine: boolean) => void;
    onRight?: (fine: boolean) => void;
    onUp?: (fine: boolean) => void;
    onDown?: (fine: boolean) => void;
  }) {
    const { onKeyDown } = useAccessibleNudge({ requireAlt, onLeft, onRight, onUp, onDown });
    return <div tabIndex={0} data-testid="nudge-target" onKeyDown={onKeyDown} />;
  }

  it('requires Alt modifier when requireAlt is true and passes Shift as fine', () => {
    const onLeft = vi.fn();
    const onUp = vi.fn();
    render(<NudgeHarness requireAlt onLeft={onLeft} onUp={onUp} />);
    const target = screen.getByTestId('nudge-target');

    fireEvent.keyDown(target, { key: 'ArrowLeft' });
    expect(onLeft).not.toHaveBeenCalled();

    fireEvent.keyDown(target, { key: 'ArrowLeft', altKey: true });
    expect(onLeft).toHaveBeenCalledWith(false);

    fireEvent.keyDown(target, { key: 'ArrowLeft', altKey: true, shiftKey: true });
    expect(onLeft).toHaveBeenCalledWith(true);

    fireEvent.keyDown(target, { key: 'ArrowUp', altKey: true });
    expect(onUp).toHaveBeenCalledWith(false);
  });

  it('handles bare arrow keys when requireAlt is false', () => {
    const onRight = vi.fn();
    render(<NudgeHarness requireAlt={false} onRight={onRight} />);
    const target = screen.getByTestId('nudge-target');

    fireEvent.keyDown(target, { key: 'ArrowRight', shiftKey: true });
    expect(onRight).toHaveBeenCalledWith(true);
  });
});

describe('ReorderButtons', () => {
  it('disables buttons at boundaries and labels item name and position', () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    const { rerender } = render(
      <ReorderButtons index={0} total={3} itemLabel="clip_a.mp4" onMoveUp={onMoveUp} onMoveDown={onMoveDown} />,
    );

    const upBtn = screen.getByRole('button', { name: /Move clip_a\.mp4 up \(position 1 of 3\)/i });
    const downBtn = screen.getByRole('button', { name: /Move clip_a\.mp4 down \(position 1 of 3\)/i });
    expect(upBtn).toBeDisabled();
    expect(downBtn).not.toBeDisabled();

    fireEvent.click(downBtn);
    expect(onMoveDown).toHaveBeenCalledTimes(1);

    rerender(
      <ReorderButtons index={2} total={3} itemLabel="clip_a.mp4" onMoveUp={onMoveUp} onMoveDown={onMoveDown} />,
    );
    expect(screen.getByRole('button', { name: /Move clip_a\.mp4 up \(position 3 of 3\)/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /Move clip_a\.mp4 down \(position 3 of 3\)/i })).toBeDisabled();
  });
});

describe('editorStore accessible actions', () => {
  it('supports addMediaToTimeline, nudgeClip, trimClipEdge, moveClipToAdjacentTrack, and selectAdjacentClip', () => {
    const media = createSampleMedia({ id: 'm1', name: 'scene1.mp4', duration: 8 });
    useEditorStore.getState().addMediaFile(media);
    useEditorStore.getState().addMediaToTimeline('m1');

    let state = useEditorStore.getState();
    const clipIds = Object.keys(state.clips);
    expect(clipIds).toHaveLength(1);
    const clipId = clipIds[0];
    expect(state.selection).toEqual([clipId]);
    expect(state.liveAnnouncement).toContain('Added scene1.mp4');

    // Nudge right
    state.nudgeClip(clipId, 2.5);
    state = useEditorStore.getState();
    expect(state.clips[clipId].startOnTimeline).toBe(2.5);
    expect(state.liveAnnouncement).toContain('2.50s');

    // Trim left inward by 1s
    state.trimClipEdge(clipId, 'left', 1);
    state = useEditorStore.getState();
    expect(state.clips[clipId].startOnTimeline).toBe(3.5);
    expect(state.clips[clipId].duration).toBe(7);

    // Trim right inward by 2s
    state.trimClipEdge(clipId, 'right', -2);
    state = useEditorStore.getState();
    expect(state.clips[clipId].duration).toBe(5);

    // Move to adjacent track down (V1 -> A1)
    state.moveClipToAdjacentTrack(clipId, 'down');
    state = useEditorStore.getState();
    expect(state.clips[clipId].trackId).toBe('a1');
    expect(state.liveAnnouncement).toContain('track A1');

    // Select adjacent clip
    const secondClip = createSampleClip({ id: 'clip-2', startOnTimeline: 10, label: 'scene2' });
    state.addClip(secondClip);
    state.selectAdjacentClip('next');
    expect(useEditorStore.getState().selection).toEqual(['clip-2']);
    useEditorStore.getState().selectAdjacentClip('prev');
    expect(useEditorStore.getState().selection).toEqual([clipId]);
  });
});

describe('MediaBin accessibility', () => {
  it('inserts media onto timeline with one click in both grid and list views', () => {
    const media = createSampleMedia({ id: 'm1', name: 'intro_clip.mp4', duration: 12 });
    useEditorStore.setState({ mediaFiles: [media] });

    render(<MemoryRouter><MediaBin /></MemoryRouter>);

    const addBtn = screen.getByRole('button', { name: 'Add intro_clip.mp4 to timeline' });
    expect(addBtn).toBeVisible();
    fireEvent.click(addBtn);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(1);

    const removeBtn = screen.getByRole('button', { name: 'Remove intro_clip.mp4' });
    expect(removeBtn.className).toContain('focus-visible:opacity-100');
    expect(removeBtn.className).toContain('group-focus-within:opacity-100');
    expect(removeBtn.className).toContain('focus-visible:ring-2');
    expect(removeBtn.className).toContain('focus-visible:ring-ring');
    expect(removeBtn.className).toContain('focus-visible:ring-offset-2');

    // Switch to list view and insert again
    fireEvent.click(screen.getByRole('button', { name: 'Switch to list view' }));
    const listAddBtn = screen.getByRole('button', { name: 'Add intro_clip.mp4 to timeline' });
    fireEvent.click(listAddBtn);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);

    const listRemoveBtn = screen.getByRole('button', { name: 'Remove intro_clip.mp4' });
    expect(listRemoveBtn.className).toContain('focus-visible:opacity-100');
    expect(listRemoveBtn.className).toContain('group-focus-within:opacity-100');
    expect(listRemoveBtn.className).toContain('focus-visible:ring-2');
    expect(listRemoveBtn.className).toContain('focus-visible:ring-ring');
    expect(listRemoveBtn.className).toContain('focus-visible:ring-offset-2');

    fireEvent.click(listRemoveBtn);
    expect(useEditorStore.getState().mediaFiles).toHaveLength(0);
  });
});

describe('Timeline accessibility', () => {
  it('supports keyboard clip selection, Alt+Arrow moving, trim handle sliders, inline header controls, and playhead slider', () => {
    const clip = createSampleClip({ id: 'c1', label: 'intro_clip', startOnTimeline: 2, trimStart: 1, duration: 10 });
    useEditorStore.setState({ clips: { c1: clip }, selection: [] });

    render(<Timeline />);

    // Clip is focusable button
    const clipBtn = screen.getByRole('button', { name: /intro_clip on track V1/i });
    expect(clipBtn).toHaveAttribute('tabindex', '0');
    expect(clipBtn).toHaveAttribute('aria-pressed', 'false');

    // Select with Enter
    fireEvent.keyDown(clipBtn, { key: 'Enter' });
    expect(useEditorStore.getState().selection).toEqual(['c1']);
    expect(clipBtn).toHaveAttribute('aria-pressed', 'true');

    // Inline header controls appear when selected
    fireEvent.click(screen.getByRole('button', { name: 'Move clip right' }));
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2.5);

    fireEvent.click(screen.getByRole('button', { name: 'Move clip to track below' }));
    expect(useEditorStore.getState().clips.c1.trackId).toBe('a1');

    fireEvent.click(screen.getByRole('button', { name: 'Trim clip end' }));
    expect(useEditorStore.getState().clips.c1.duration).toBe(9.5);

    // Alt+Arrow keyboard movement on clip
    const updatedClipBtn = screen.getByRole('button', { name: /intro_clip on track A1/i });
    fireEvent.keyDown(updatedClipBtn, { key: 'ArrowLeft', altKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);

    // Shift+F10 opens context menu
    fireEvent.keyDown(updatedClipBtn, { key: 'F10', shiftKey: true });
    expect(screen.getByRole('menu', { name: 'Clip actions' })).toBeInTheDocument();

    // Trim handles are focusable sliders
    const leftTrim = screen.getByRole('slider', { name: 'Trim start of intro_clip' });
    const rightTrim = screen.getByRole('slider', { name: 'Trim end of intro_clip' });
    expect(leftTrim).toHaveAttribute('tabindex', '0');
    expect(leftTrim).toHaveAttribute('aria-valuenow', '2');

    fireEvent.keyDown(leftTrim, { key: 'ArrowRight' });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2.5);
    expect(useEditorStore.getState().clips.c1.duration).toBe(9);

    fireEvent.keyDown(rightTrim, { key: 'ArrowLeft' });
    expect(useEditorStore.getState().clips.c1.duration).toBe(8.5);

    // Playhead cursor is a focusable slider
    const playhead = screen.getByRole('slider', { name: 'Timeline playhead' });
    expect(playhead).toHaveAttribute('id', 'playhead-cursor');
    expect(playhead).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(playhead, { key: 'ArrowRight' });
    expect(useEditorStore.getState().playhead).toBe(1);
    fireEvent.keyDown(playhead, { key: 'End' });
    expect(useEditorStore.getState().playhead).toBe(60);
    fireEvent.keyDown(playhead, { key: 'Home' });
    expect(useEditorStore.getState().playhead).toBe(0);
  });
});

describe('CaptionOverlay accessibility', () => {
  it('supports keyboard positioning, Shift fine step, Enter to open style panel, and single-pointer buttons', () => {
    useCaptionsStore.setState({
      segments: [
        {
          id: 'seg-1',
          speaker: 'Speaker 1',
          start: 0,
          end: 5,
          words: [
            { id: 'w1', text: 'Welcome', start: 0, end: 2, confidence: 1, type: 'word', deleted: false },
            { id: 'w2', text: 'ClipSafe', start: 2, end: 5, confidence: 1, type: 'word', deleted: false },
          ],
        },
      ],
    });
    useEditorStore.setState({ playhead: 1 });

    const onStyleChange = vi.fn();
    const onCaptionClick = vi.fn();
    const containerRef = { current: document.createElement('div') };

    render(
      <CaptionOverlay
        captionStyle={{ ...DEFAULT_CAPTION_STYLE, x: 50, y: 80 }}
        onStyleChange={onStyleChange}
        onCaptionClick={onCaptionClick}
        containerRef={containerRef}
      />,
    );

    const overlay = screen.getByRole('region', { name: 'Caption position overlay' });
    expect(overlay).toHaveAttribute('tabindex', '0');

    // Focus reveals single-pointer controls
    fireEvent.focus(overlay);
    expect(screen.getByRole('button', { name: 'Nudge caption left' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open caption style properties' })).toBeInTheDocument();

    // Arrow key moves by 5%
    fireEvent.keyDown(overlay, { key: 'ArrowLeft' });
    expect(onStyleChange).toHaveBeenLastCalledWith(expect.objectContaining({ x: 45, y: 80 }));

    // Shift+Arrow moves by 1%
    fireEvent.keyDown(overlay, { key: 'ArrowUp', shiftKey: true });
    expect(onStyleChange).toHaveBeenLastCalledWith(expect.objectContaining({ x: 50, y: 79 }));

    // Enter opens CaptionPropertiesPanel
    fireEvent.keyDown(overlay, { key: 'Enter' });
    expect(onCaptionClick).toHaveBeenCalledTimes(1);

    // Single-pointer nudge button works
    fireEvent.click(screen.getByRole('button', { name: 'Nudge caption right' }));
    expect(onStyleChange).toHaveBeenLastCalledWith(expect.objectContaining({ x: 55, y: 80 }));
  });
});

describe('KeyframeTimeline accessibility', () => {
  it('renders semantic buttons for KeyframeRow and ClipKeyframeDiamonds with ARIA attributes', () => {
    useKeyframeStore.setState({
      keyframes: [
        { id: 'kf-1', clipId: 'c1', property: 'opacity', time: 1.5, value: 0.75, easing: 'linear' },
      ],
      selectedKeyframeId: null,
    });

    render(
      <div>
        <KeyframePropertyEditor clipId="c1" />
        <ClipKeyframeDiamonds clipId="c1" zoom={80} />
      </div>,
    );

    // KeyframeRow explicit button with aria-labelledby and aria-pressed
    const rowBtn = screen.getByRole('button', { name: /Opacity keyframe at 1\.50s, value 0\.75/i });
    expect(rowBtn.tagName).toBe('BUTTON');
    expect(rowBtn).toHaveAttribute('aria-pressed', 'false');
    expect(rowBtn).toHaveAttribute('aria-labelledby', 'keyframe-label-kf-1');

    // ClipKeyframeDiamonds button with aria-label and aria-pressed
    const diamondBtn = screen.getByRole('button', { name: 'Opacity keyframe: 0.75 at 1.50s' });
    expect(diamondBtn.tagName).toBe('BUTTON');
    expect(diamondBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(diamondBtn);
    expect(useKeyframeStore.getState().selectedKeyframeId).toBe('kf-1');
    expect(diamondBtn).toHaveAttribute('aria-pressed', 'true');
    expect(rowBtn).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('MergeTool accessibility', () => {
  it('reorders videos with Move Up / Move Down buttons and Alt+Arrow keys while preserving focus and announcing changes', async () => {
    const createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name}`);
    vi.stubGlobal('URL', { ...URL, createObjectURL });

    // Trigger onloadedmetadata automatically when src is assigned to created <video> elements
    const origCreateElement = document.createElement.bind(document);
    const createElSpy = vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'video') {
        Object.defineProperty(el, 'duration', { value: 5, configurable: true });
        Object.defineProperty(el, 'videoWidth', { value: 1920, configurable: true });
        Object.defineProperty(el, 'videoHeight', { value: 1080, configurable: true });
        Object.defineProperty(el, 'src', {
          set() {
            queueMicrotask(() => {
              el.onloadedmetadata?.(new Event('loadedmetadata'));
            });
          },
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    try {
      const { container } = render(<MemoryRouter><MergeTool /></MemoryRouter>);
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      const f1 = new File(['a'], 'alpha.mp4', { type: 'video/mp4' });
      const f2 = new File(['b'], 'beta.mp4', { type: 'video/mp4' });
      const f3 = new File(['c'], 'gamma.mp4', { type: 'video/mp4' });

      fireEvent.change(fileInput, { target: { files: [f1, f2, f3] } });

      await waitFor(() => {
        expect(screen.getAllByRole('listitem')).toHaveLength(3);
      });

      // Boundary checks
      expect(screen.getByRole('button', { name: /Move alpha\.mp4 up/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Move gamma\.mp4 down/i })).toBeDisabled();

      // Click Move Down on alpha.mp4
      const alphaDown = screen.getByRole('button', { name: /Move alpha\.mp4 down/i });
      fireEvent.click(alphaDown);

      await waitFor(() => {
        const items = screen.getAllByRole('listitem');
        expect(items[0]).toHaveAttribute('aria-label', 'beta.mp4, position 1 of 3');
        expect(items[1]).toHaveAttribute('aria-label', 'alpha.mp4, position 2 of 3');
      });

      expect(screen.getByRole('status')).toHaveTextContent('Moved alpha.mp4 to position 2 of 3');
      // Focus preserved on alpha.mp4 Move Down button
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /Move alpha\.mp4 down/i }));

      // Keyboard Alt+ArrowUp on gamma.mp4 row
      const gammaRow = screen.getByRole('listitem', { name: 'gamma.mp4, position 3 of 3' });
      gammaRow.focus();
      fireEvent.keyDown(gammaRow, { key: 'ArrowUp', altKey: true });

      await waitFor(() => {
        const items = screen.getAllByRole('listitem');
        expect(items[1]).toHaveAttribute('aria-label', 'gamma.mp4, position 2 of 3');
      });
      expect(screen.getByRole('status')).toHaveTextContent('Moved gamma.mp4 to position 2 of 3');
      expect(document.activeElement).toBe(screen.getByRole('listitem', { name: 'gamma.mp4, position 2 of 3' }));
    } finally {
      createElSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe('useKeyboardShortcuts coordination', () => {
  function ShortcutHarness() {
    useKeyboardShortcuts();
    return (
      <div>
        <div role="slider" tabIndex={0} aria-label="Test slider" aria-valuenow={0} data-testid="slider" />
        <div tabIndex={0} data-testid="neutral" />
      </div>
    );
  }

  it('seeks playhead on bare arrows outside sliders but ignores Alt+Arrow and arrows inside sliders', () => {
    useEditorStore.setState({ playhead: 10, duration: 60 });
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    const neutral = screen.getByTestId('neutral');
    const slider = screen.getByTestId('slider');

    // Bare ArrowRight on neutral element seeks playhead +5s
    fireEvent.keyDown(neutral, { key: 'ArrowRight' });
    expect(useEditorStore.getState().playhead).toBe(15);

    // Alt+ArrowRight does NOT seek playhead
    fireEvent.keyDown(neutral, { key: 'ArrowRight', altKey: true });
    expect(useEditorStore.getState().playhead).toBe(15);

    // ArrowRight on a role="slider" does NOT trigger global +5s seek
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(useEditorStore.getState().playhead).toBe(15);
  });
});

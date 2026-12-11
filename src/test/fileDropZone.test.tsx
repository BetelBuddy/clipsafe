import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FileDropZone } from '@/components/FileDropZone';
import MergeTool from '@/pages/MergeTool';
import AudioTool from '@/pages/AudioTool';
import SubtitlesTool from '@/pages/SubtitlesTool';
import UtilitiesTool from '@/pages/UtilitiesTool';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';

function resetVideoStore() {
  useVideoStore.setState({
    file: null,
    fileUrl: null,
    fileDuration: 0,
    fileWidth: 0,
    fileHeight: 0,
    fileSize: 0,
    fileName: '',
    isProcessing: false,
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
  });
}

function loadMockVideoInStore() {
  const mockVideo = new File(['video-bytes'], 'sample.mp4', { type: 'video/mp4' });
  useVideoStore.setState({
    file: mockVideo,
    fileUrl: 'blob:mock-video',
    fileDuration: 12,
    fileWidth: 1920,
    fileHeight: 1080,
    fileSize: 1024 * 1024,
    fileName: 'sample.mp4',
  });
}

describe('FileDropZone accessibility and behavior', () => {
  beforeEach(() => {
    resetVideoStore();
    vi.restoreAllMocks();
  });

  it('renders a keyboard-accessible native button and excludes hidden input from tab order in default mode', () => {
    const { container } = render(<FileDropZone />);

    const button = screen.getByRole('button', { name: 'Choose Video' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button.className).toContain('focus-visible:ring-2');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input).toHaveAttribute('accept', 'video/*');
    expect(input).toHaveAttribute('tabindex', '-1');
    expect(input).toHaveAttribute('aria-hidden', 'true');
  });

  it('triggers the file picker exactly once on button click and once on container click', () => {
    const { container } = render(<FileDropZone />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});

    const button = screen.getByRole('button', { name: 'Choose Video' });
    fireEvent.click(button);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(container.firstElementChild as HTMLElement);
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });

  it('stays rendered as an uploader in custom compact mode even when a primary video is loaded', () => {
    loadMockVideoInStore();
    const onFilesSelected = vi.fn();

    const { container } = render(
      <FileDropZone
        accept="audio/*"
        compact
        onFilesSelected={onFilesSelected}
        title="Drop replacement audio"
        buttonLabel="Choose Audio File"
      />,
    );

    const button = screen.getByRole('button', { name: 'Choose Audio File' });
    expect(button).toHaveAttribute('type', 'button');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toHaveAttribute('accept', 'audio/*');
    expect(input).toHaveAttribute('tabindex', '-1');

    const audioFile = new File(['audio'], 'track.mp3', { type: 'audio/mpeg' });
    fireEvent.change(input, { target: { files: [audioFile] } });
    expect(onFilesSelected).toHaveBeenCalledTimes(1);
  });
});

describe('Migrated tool pages use shared accessible FileDropZone', () => {
  beforeEach(() => {
    resetVideoStore();
    vi.restoreAllMocks();
  });

  it('MergeTool exposes Choose Videos button with multiple video/* accept', () => {
    const { container } = render(<MemoryRouter><MergeTool /></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Choose Videos' });
    expect(button).toHaveAttribute('type', 'button');

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toHaveAttribute('accept', 'video/*');
    expect(input).toHaveAttribute('multiple');
    expect(input).toHaveAttribute('tabindex', '-1');
  });

  it('AudioTool Replace tab exposes Choose Audio File button with audio/* accept', () => {
    loadMockVideoInStore();
    const { container } = render(<MemoryRouter><AudioTool /></MemoryRouter>);

    const replaceTab = screen.getByRole('tab', { name: 'Replace Audio' });
    fireEvent.mouseDown(replaceTab);
    fireEvent.click(replaceTab);

    const button = screen.getByRole('button', { name: 'Choose Audio File' });
    expect(button).toHaveAttribute('type', 'button');

    const input = container.querySelector('input[type="file"][accept="audio/*"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input).toHaveAttribute('tabindex', '-1');
  });

  it('SubtitlesTool exposes Choose Subtitle File button with .srt,.vtt accept', () => {
    loadMockVideoInStore();
    const { container } = render(<MemoryRouter><SubtitlesTool /></MemoryRouter>);

    const button = screen.getByRole('button', { name: 'Choose Subtitle File' });
    expect(button).toHaveAttribute('type', 'button');

    const input = container.querySelector('input[type="file"][accept=".srt,.vtt"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input).toHaveAttribute('tabindex', '-1');
  });

  it('UtilitiesTool watermark card exposes Choose Watermark Image button with image/* accept', () => {
    loadMockVideoInStore();
    const { container } = render(<MemoryRouter><UtilitiesTool /></MemoryRouter>);

    const button = screen.getByRole('button', { name: 'Choose Watermark Image' });
    expect(button).toHaveAttribute('type', 'button');

    const input = container.querySelector('input[type="file"][accept="image/*"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input).toHaveAttribute('tabindex', '-1');
  });
});

describe('PreviewPlayer empty state accessibility', () => {
  beforeEach(() => {
    useEditorStore.setState({ mediaFiles: [], isPlaying: false });
    vi.restoreAllMocks();
  });

  it('renders Choose File button outside of a label without pointer-events-none and triggers picker once', () => {
    const { container } = render(<PreviewPlayer />);

    const button = screen.getByRole('button', { name: /Import Media|Choose File/i });
    expect(button).toHaveAttribute('type', 'button');
    expect(button.classList.contains('pointer-events-none')).toBe(false);
    expect(button.closest('label')).toBeNull();

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('accept')).toContain('video/*,audio/*,image/*');
    expect(input).toHaveAttribute('tabindex', '-1');

    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(button);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});

function ShortcutHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <button type="button">Trigger Upload</button>
      <a href="#test">Test Link</a>
      <div role="button" tabIndex={0}>Custom Role Button</div>
      <input type="file" tabIndex={-1} />
    </div>
  );
}

describe('useKeyboardShortcuts interactive control guard', () => {
  beforeEach(() => {
    resetVideoStore();
    useEditorStore.setState({ isPlaying: false });
    vi.restoreAllMocks();
  });

  it('does not preventDefault or toggle playback on Space when focus is on button, link, or role="button" in /editor', () => {
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    const targets = [
      screen.getByRole('button', { name: 'Trigger Upload' }),
      screen.getByRole('link', { name: 'Test Link' }),
      screen.getByRole('button', { name: 'Custom Role Button' }),
    ];

    for (const el of targets) {
      el.focus();
      const event = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(useEditorStore.getState().isPlaying).toBe(false);
    }

    // Space on body still toggles playback
    const bodyEvent = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
    document.body.dispatchEvent(bodyEvent);
    expect(bodyEvent.defaultPrevented).toBe(true);
    expect(useEditorStore.getState().isPlaying).toBe(true);
  });

  it('preserves O shortcut to open file picker in tool routes', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/app/trim']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});

    const event = new KeyboardEvent('keydown', { key: 'o', code: 'KeyO', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});

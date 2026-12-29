import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEditorStore } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import {
  formatChapterTimestamp,
  formatYouTubeChapters,
  findAdjacentChapterTime,
} from '@/lib/chapters';
import {
  serializeProjectBackup,
  parseAndValidateProjectBackup,
} from '@/lib/projectBackup';
import {
  TARGET_SIZE_PRESETS,
  calculateTargetCompressionPlan,
  buildTargetSizeCompressArgs,
} from '@/lib/compressPresets';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { ChapterMarkerBar, CopyChaptersButton } from '@/components/editor/ChapterMarkerBar';
import { setSingleCharShortcutsEnabled } from '@/lib/shortcutPreferences';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import { loadProgrammaticPage } from '@/lib/seo/seoUtils';
import CompressTool from '@/pages/CompressTool';

const mockRunFFmpegCommand = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
  };
});

function ShortcutHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <input aria-label="Chapter title input" type="text" />
      <textarea aria-label="Notes textarea" />
      <div contentEditable="true" suppressContentEditableWarning data-testid="editable-div">
        Editable
      </div>
    </div>
  );
}

describe('Wave 16 — Timeline Chapter Markers, YouTube Export & Target-Size Compression Presets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEditorStore.getState().resetProject('wave16-test-project');
    useVideoStore.setState({
      file: null,
      fileUrl: null,
      fileName: '',
      fileSize: 0,
      fileDuration: 0,
      isProcessing: false,
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });
    setSingleCharShortcutsEnabled(true);
  });

  describe('Pure chapter formatting & navigation helpers', () => {
    it('formats M:SS under 1 hour and H:MM:SS at or above 1 hour', () => {
      expect(formatChapterTimestamp(-5)).toBe('0:00');
      expect(formatChapterTimestamp(0)).toBe('0:00');
      expect(formatChapterTimestamp(9.8)).toBe('0:09');
      expect(formatChapterTimestamp(65)).toBe('1:05');
      expect(formatChapterTimestamp(3599)).toBe('59:59');
      expect(formatChapterTimestamp(3600)).toBe('1:00:00');
      expect(formatChapterTimestamp(3725)).toBe('1:02:05');
    });

    it('formats YouTube chapters sorted by time and auto-prepends 0:00 Intro when needed', () => {
      expect(formatYouTubeChapters([])).toBe('');

      const formattedWithIntro = formatYouTubeChapters([
        { id: 'b', time: 125, label: 'Deep Dive' },
        { id: 'a', time: 18, label: 'Setup' },
      ]);
      expect(formattedWithIntro).toBe('0:00 Intro\n0:18 Setup\n2:05 Deep Dive');

      const formattedStartingAtZero = formatYouTubeChapters([
        { id: 'b', time: 60, label: 'Demo' },
        { id: 'a', time: 0, label: 'Welcome' },
      ]);
      expect(formattedStartingAtZero).toBe('0:00 Welcome\n1:00 Demo');
    });

    it('finds adjacent chapter times cleanly in both directions', () => {
      const chapters = [
        { id: 'c3', time: 45, label: 'Outro' },
        { id: 'c1', time: 0, label: 'Intro' },
        { id: 'c2', time: 15, label: 'Main' },
      ];
      expect(findAdjacentChapterTime([], 10, 'next')).toBeNull();
      expect(findAdjacentChapterTime(chapters, 0, 'next')).toBe(15);
      expect(findAdjacentChapterTime(chapters, 15, 'next')).toBe(45);
      expect(findAdjacentChapterTime(chapters, 45, 'next')).toBeNull();
      expect(findAdjacentChapterTime(chapters, 45, 'prev')).toBe(15);
      expect(findAdjacentChapterTime(chapters, 15, 'prev')).toBe(0);
      expect(findAdjacentChapterTime(chapters, 0, 'prev')).toBeNull();
    });
  });

  describe('Editor store chapter CRUD, sorting, undo/redo & .clipsafe.json round-trip', () => {
    it('supports add, update, remove, clear, sorting, clamping, and undo/redo', () => {
      const store = useEditorStore.getState();
      const id2 = store.addChapter(32.5, 'Demo');
      const id1 = store.addChapter(-4, 'Opening');
      const id3 = store.addChapter(12, 'Overview');

      let chapters = useEditorStore.getState().chapters;
      expect(chapters.map((c) => [c.label, c.time])).toEqual([
        ['Opening', 0],
        ['Overview', 12],
        ['Demo', 32.5],
      ]);

      // Update label & time -> re-sorts ascending
      useEditorStore.getState().updateChapter(id3, { label: 'Late Section', time: 50 });
      chapters = useEditorStore.getState().chapters;
      expect(chapters.map((c) => [c.label, c.time])).toEqual([
        ['Opening', 0],
        ['Demo', 32.5],
        ['Late Section', 50],
      ]);

      // Undo update -> restores previous order & label
      useEditorStore.getState().undo();
      chapters = useEditorStore.getState().chapters;
      expect(chapters.map((c) => [c.label, c.time])).toEqual([
        ['Opening', 0],
        ['Overview', 12],
        ['Demo', 32.5],
      ]);

      // Redo update
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().chapters.find((c) => c.id === id3)?.label).toBe('Late Section');

      // Remove one & undo
      useEditorStore.getState().removeChapter(id2);
      expect(useEditorStore.getState().chapters.map((c) => c.id)).toEqual([id1, id3]);
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().chapters).toHaveLength(3);

      // Clear all & undo
      useEditorStore.getState().clearChapters();
      expect(useEditorStore.getState().chapters).toHaveLength(0);
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().chapters).toHaveLength(3);
    });

    it('round-trips chapters in .clipsafe.json and rejects malformed or polluted chapter payloads', () => {
      const json = serializeProjectBackup({
        projectName: 'Chaptered Tutorial',
        aspectRatio: '16:9',
        fps: 30,
        tracks: [],
        clips: {},
        duration: 120,
        chapters: [
          { id: 'ch-2', time: 45, label: 'Walkthrough', color: '#0ea5e9' },
          { id: 'ch-1', time: 0, label: 'Intro', color: '#f59e0b' },
        ],
      });

      const parsed = parseAndValidateProjectBackup(json);
      expect(parsed.chapters).toEqual([
        { id: 'ch-1', time: 0, label: 'Intro', color: '#f59e0b' },
        { id: 'ch-2', time: 45, label: 'Walkthrough', color: '#0ea5e9' },
      ]);

      // Reject negative time
      const negativeTimeJson = json.replace('"time": 45', '"time": -10');
      expect(() => parseAndValidateProjectBackup(negativeTimeJson)).toThrow(/invalid "time"/i);

      // Reject non-array chapters
      const badTypeJson = JSON.stringify({ ...parsed, chapters: 'not-an-array' });
      expect(() => parseAndValidateProjectBackup(badTypeJson)).toThrow(/"chapters" must be an array/i);

      // Reject unsafe color value
      const badColorJson = JSON.stringify({
        ...parsed,
        chapters: [{ id: 'c1', time: 5, label: 'Bad', color: 'url(javascript:alert(1))' }],
      });
      expect(() => parseAndValidateProjectBackup(badColorJson)).toThrow(/invalid "color"/i);

      // Reject prototype-pollution keys inside chapters
      const pollutedJson =
        '{"schemaVersion":1,"projectName":"Polluted","aspectRatio":"16:9","fps":30,"tracks":[],"clips":{},"duration":60,"chapters":[{"id":"c1","time":5,"label":"Safe","__proto__":{"polluted":true}}]}';
      expect(() => parseAndValidateProjectBackup(pollutedJson)).toThrow(/forbidden key/i);
    });
  });

  describe('Chapter keyboard shortcuts & UI controls', () => {
    it('supports M (respecting WCAG 2.1.4 & input focus) and Alt+ArrowLeft/Right navigation', () => {
      useEditorStore.getState().setDuration(120);
      useEditorStore.getState().setPlayhead(10);

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <ShortcutHarness />
        </MemoryRouter>,
      );

      // M adds chapter at current playhead (10s)
      fireEvent.keyDown(window, { key: 'm' });
      expect(useEditorStore.getState().chapters).toHaveLength(1);
      expect(useEditorStore.getState().chapters[0].time).toBe(10);

      // M ignored when focused inside <input>, <textarea>, or contenteditable
      const input = screen.getByLabelText('Chapter title input');
      const textarea = screen.getByLabelText('Notes textarea');
      const editable = screen.getByTestId('editable-div');
      fireEvent.keyDown(input, { key: 'm' });
      fireEvent.keyDown(textarea, { key: 'm' });
      fireEvent.keyDown(editable, { key: 'm' });
      expect(useEditorStore.getState().chapters).toHaveLength(1);

      // Disable WCAG 2.1.4 single-character shortcuts -> M ignored
      act(() => {
        setSingleCharShortcutsEnabled(false);
      });
      useEditorStore.getState().setPlayhead(30);
      fireEvent.keyDown(window, { key: 'm' });
      expect(useEditorStore.getState().chapters).toHaveLength(1);

      // Re-enable and add second chapter at 30s
      act(() => {
        setSingleCharShortcutsEnabled(true);
      });
      fireEvent.keyDown(window, { key: 'm' });
      expect(useEditorStore.getState().chapters).toHaveLength(2);

      // Alt+ArrowLeft jumps from 30s -> 10s; Alt+ArrowRight jumps 10s -> 30s
      fireEvent.keyDown(window, { key: 'ArrowLeft', altKey: true });
      expect(useEditorStore.getState().playhead).toBe(10);

      fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true });
      expect(useEditorStore.getState().playhead).toBe(30);
    });

    it('renders ChapterMarkerBar pins, allows seeking/renaming/copying, and documents shortcuts in modal', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      const id = useEditorStore.getState().addChapter(25, 'Feature Demo');

      const { unmount } = render(
        <div>
          <ChapterMarkerBar zoom={20} duration={120} />
          <CopyChaptersButton />
        </div>,
      );

      // Clicking pin seeks playhead to 25s
      fireEvent.click(screen.getByTestId(`chapter-pin-${id}`));
      expect(useEditorStore.getState().playhead).toBe(25);

      // Open sibling chapter editor and rename
      fireEvent.click(screen.getByRole('button', { name: /Edit chapter Feature Demo/i }));
      const labelInput = screen.getByLabelText('Chapter label');
      fireEvent.change(labelInput, { target: { value: 'Live Walkthrough' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(useEditorStore.getState().chapters[0].label).toBe('Live Walkthrough');

      // Copy Chapters copies YouTube-formatted string with 0:00 Intro prefix
      fireEvent.click(screen.getByTestId('copy-chapters-btn'));
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith('0:00 Intro\n0:25 Live Walkthrough');
      });
      expect(screen.getByRole('status')).toHaveTextContent(/Copied 2 YouTube chapters/i);

      unmount();

      // KeyboardShortcutsModal documents M and Alt+Arrow
      render(<KeyboardShortcutsModal open onOpenChange={() => {}} />);
      expect(screen.getByText(/Add chapter marker at playhead/i)).toBeInTheDocument();
      expect(screen.getByText(/Jump to prev \/ next chapter/i)).toBeInTheDocument();
    });
  });

  describe('One-click target-size compression presets & CompressTool UI', () => {
    it('calculates safe target compression plans across edge cases', () => {
      expect(TARGET_SIZE_PRESETS.map((p) => p.targetMb)).toEqual([10, 16, 25, 50]);

      // Already under target (5 MB file with 10 MB Discord target)
      const underTarget = calculateTargetCompressionPlan(10, 30, 5 * 1024 * 1024);
      expect(underTarget.alreadyUnderTarget).toBe(true);
      expect(underTarget.targetVideoBitrateKbps).toBeGreaterThan(150);

      // Short clip (15s for 10 MB) -> high bitrate, no downscale needed
      const shortClip = calculateTargetCompressionPlan(10, 15, 40 * 1024 * 1024);
      expect(shortClip.alreadyUnderTarget).toBe(false);
      expect(shortClip.recommendedMaxHeight).toBeNull();
      expect(shortClip.targetAudioBitrateKbps).toBe(128);
      expect(shortClip.estimatedOutputBytes).toBeLessThanOrEqual(10 * 1024 * 1024);

      // Medium-long clip (90s for 10 MB) -> recommends 720p downscale
      const mediumClip = calculateTargetCompressionPlan(10, 90, 80 * 1024 * 1024);
      expect(mediumClip.recommendedMaxHeight).toBe(720);

      // Very long clip (600s for 10 MB) -> hits bitrate floor & recommends 480p downscale
      const longClip = calculateTargetCompressionPlan(10, 600, 300 * 1024 * 1024);
      expect(longClip.recommendedMaxHeight).toBe(480);
      expect(longClip.targetVideoBitrateKbps).toBeGreaterThanOrEqual(150);

      // FFmpeg CLI args include real -b:v / -maxrate / -bufsize / -b:a flags
      const { args } = buildTargetSizeCompressArgs(mediumClip, 90, false);
      expect(args).toContain('-b:v');
      expect(args).toContain('-maxrate');
      expect(args).toContain('-bufsize');
      expect(args).toContain('-b:a');
    });

    it('wires accessible one-click preset buttons and FFmpeg args in CompressTool', async () => {
      const dummyFile = new File(['mock-video-bytes'], 'demo.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.setState({
        file: dummyFile,
        fileUrl: 'blob:demo',
        fileName: 'demo.mp4',
        fileSize: 25 * 1024 * 1024,
        fileDuration: 60,
        fileWidth: 1920,
        fileHeight: 1080,
        isProcessing: false,
        outputUrl: null,
        outputSize: 0,
        outputFileName: '',
      });

      render(
        <MemoryRouter>
          <CompressTool />
        </MemoryRouter>,
      );

      const discordBtn = screen.getByTestId('target-preset-target-discord-10mb');
      expect(discordBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(discordBtn);
      expect(discordBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('target-preset-status')).toHaveTextContent(/Discord \(10 MB\)/i);

      // Switching to Slack (50 MB) when file is 25 MB shows already-under-target notice
      const slackBtn = screen.getByTestId('target-preset-target-slack-50mb');
      fireEvent.click(slackBtn);
      expect(slackBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('target-preset-status')).toHaveTextContent(
        /Already under 50 MB — no re-encoding needed/i,
      );

      // Switch back to Discord (10 MB) and trigger compression
      fireEvent.click(discordBtn);
      fireEvent.click(screen.getByRole('button', { name: 'Compress Video' }));

      await waitFor(() => {
        expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1);
      });
      const [, ffmpegArgs] = mockRunFFmpegCommand.mock.calls[0] as [File, string[]];
      expect(ffmpegArgs).toContain('-b:v');
      expect(ffmpegArgs).toContain('-maxrate');
      expect(ffmpegArgs).toContain('-bufsize');
      expect(ffmpegArgs).toContain('-b:a');
    });
  });

  describe('Wave 16 SEO / AEO / GEO programmatic guides', () => {
    it('registers 4 new unique non-duplicate /guides/* pages loadable at runtime', async () => {
      const newSlugs = [
        'add-chapters-and-timestamps-to-video',
        'crop-video-for-instagram-reels-tiktok',
        'mute-or-remove-audio-from-video-free',
        'convert-webm-to-mp4-in-browser',
      ];

      const paths = programmaticIndex.map((entry) => entry.path);
      expect(new Set(paths).size).toBe(paths.length);

      for (const slug of newSlugs) {
        const page = await loadProgrammaticPage('guides', slug);
        expect(page).not.toBeNull();
        expect(page?.slug).toBe(slug);
        expect(page?.path).toBe(`/guides/${slug}`);
        expect(page?.directAnswer.length).toBeGreaterThan(40);
      }
    });
  });
});

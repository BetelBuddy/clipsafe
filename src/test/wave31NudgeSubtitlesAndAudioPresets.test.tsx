import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useCaptionsStore, type CaptionSegment } from '@/stores/captionsStore';
import { useVideoStore } from '@/stores/videoStore';
import { SHORTCUTS, useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { setSingleCharShortcutsEnabled } from '@/lib/shortcutPreferences';
import { serializeCaptionsToSRT, serializeCaptionsToVTT } from '@/lib/subtitleUtils';
import { ExportModal } from '@/components/editor/ExportModal';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeCaptionSegments(): CaptionSegment[] {
  return [
    {
      id: 'seg-1',
      speaker: 'Host',
      start: 0.5,
      end: 3.2,
      words: [
        { id: 'w1', text: 'Hello', start: 0.5, end: 1.0, confidence: 0.99, type: 'word', deleted: false },
        { id: 'w2', text: 'um', start: 1.0, end: 1.2, confidence: 0.8, type: 'filler', deleted: true },
        { id: 'w3', text: 'world!', start: 1.2, end: 2.0, confidence: 0.99, type: 'word', deleted: false },
      ],
    },
  ];
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return <input aria-label="Test input" />;
}

describe('Wave 31: Clip Nudge Shortcuts, Track Audio Resets, Sidecar Subtitles, Audio Normalize Presets & 304 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useCaptionsStore.getState().clear();
    useVideoStore.getState().clearFile();
    setSingleCharShortcutsEnabled(true);
  });

  afterEach(() => {
    setSingleCharShortcutsEnabled(true);
    vi.restoreAllMocks();
  });

  it('nudgeSelectedClips moves unlocked selected clips with clamping, skips locked tracks, updates duration, and uses a single undo snapshot', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
      { id: 'a2', type: 'audio', label: 'Music (Locked)', muted: false, locked: true, height: 48 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2.0, duration: 10 }),
      c2: makeClip({ id: 'c2', trackId: 'a1', type: 'audio', startOnTimeline: 0.5, duration: 8 }),
      c3: makeClip({ id: 'c3', trackId: 'a2', type: 'audio', startOnTimeline: 4.0, duration: 6 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['c1', 'c2', 'c3'],
      duration: 30,
      past: [],
      future: [],
    });

    // Nudge forward by 25s -> c1 moves to 27 (end 37 -> duration becomes 47), c2 moves to 25.5, locked c3 untouched
    const movedForward = useEditorStore.getState().nudgeSelectedClips(25);
    expect(movedForward).toBe(2);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(27);
    expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(25.5);
    expect(useEditorStore.getState().clips.c3.startOnTimeline).toBe(4);
    expect(useEditorStore.getState().duration).toBe(47);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Single undo restores both clips
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
    expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(0.5);

    // Nudge backward past 0 clamps at 0
    const movedBack = useEditorStore.getState().nudgeSelectedClips(-1);
    expect(movedBack).toBe(2);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(1);
    expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(0);

    // No-op when already at 0 and nudged backward
    useEditorStore.setState({ selection: ['c2'], past: [] });
    expect(useEditorStore.getState().nudgeSelectedClips(-1)).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('clearAllTrackSolos and unmuteAllTracks reset track audio states in single undoable steps and no-op when clean', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: true, solo: true, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: true, solo: false, locked: false, height: 48 },
      { id: 'a2', type: 'audio', label: 'A2', muted: false, solo: true, locked: false, height: 48 },
    ];
    useEditorStore.setState({ tracks, past: [], future: [] });

    expect(useEditorStore.getState().clearAllTrackSolos()).toBe(2);
    expect(useEditorStore.getState().tracks.some((t) => t.solo)).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // No-op if none soloed
    expect(useEditorStore.getState().clearAllTrackSolos()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    expect(useEditorStore.getState().unmuteAllTracks()).toBe(2);
    expect(useEditorStore.getState().tracks.some((t) => t.muted)).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(2);

    // No-op if none muted
    expect(useEditorStore.getState().unmuteAllTracks()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(2);

    // Undo restores muted tracks
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().tracks.filter((t) => t.muted)).toHaveLength(2);
  });

  it('wires Shift+, / Shift+. (±1 frame) and Alt+, / Alt+. (±1s) nudge shortcuts with WCAG 2.1.4 and input guards', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 5.0, duration: 10 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], fps: 25, playhead: 2 });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // Shift+. nudges +1 frame (+0.04s at 25fps)
    fireEvent.keyDown(window, { key: '>', code: 'Period', shiftKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.04, 3);

    // Shift+, nudges -1 frame (-0.04s at 25fps)
    fireEvent.keyDown(window, { key: '<', code: 'Comma', shiftKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.0, 3);

    // Alt+. nudges +1s
    fireEvent.keyDown(window, { key: '.', code: 'Period', altKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(6.0, 3);

    // Alt+, nudges -1s
    fireEvent.keyDown(window, { key: ',', code: 'Comma', altKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.0, 3);

    // Plain '.' still steps playhead without moving clips
    fireEvent.keyDown(window, { key: '.', code: 'Period' });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.0, 3);
    expect(useEditorStore.getState().playhead).toBeGreaterThan(2);

    // Input focus guard prevents nudging while typing
    const input = screen.getByLabelText('Test input');
    fireEvent.keyDown(input, { key: '.', code: 'Period', altKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.0, 3);

    // WCAG 2.1.4: disabling single-character shortcuts disables Shift+. but keeps Alt+. active
    act(() => {
      setSingleCharShortcutsEnabled(false);
    });
    fireEvent.keyDown(window, { key: '>', code: 'Period', shiftKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(5.0, 3);
    fireEvent.keyDown(window, { key: '.', code: 'Period', altKey: true });
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBeCloseTo(6.0, 3);

    // Documented in SHORTCUTS
    expect(SHORTCUTS.some((s) => s.action.includes('Nudge selected clips -/+ 1 frame'))).toBe(true);
    expect(SHORTCUTS.some((s) => s.action.includes('Nudge selected clips -/+ 1 second'))).toBe(true);
  });

  it('ToolBarOverflowMenu conditionally exposes Clear All Solos and Unmute All Tracks', () => {
    const baseTracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, solo: false, locked: false, height: 64 },
    ];
    useEditorStore.setState({ tracks: baseTracks });

    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={vi.fn()}
            onShowImportModal={vi.fn()}
            onShowProjectsModal={vi.fn()}
            onShowResetConfirm={vi.fn()}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Clear All Solos')).toBeNull();
    expect(screen.queryByText('Unmute All Tracks')).toBeNull();

    act(() => {
      useEditorStore.setState({
        tracks: [
          { id: 'v1', type: 'video', label: 'V1', muted: true, solo: true, locked: false, height: 64 },
        ],
      });
    });

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={vi.fn()}
            onShowImportModal={vi.fn()}
            onShowProjectsModal={vi.fn()}
            onShowResetConfirm={vi.fn()}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Clear All Solos'));
    expect(useEditorStore.getState().tracks[0].solo).toBe(false);

    fireEvent.click(screen.getByText('Unmute All Tracks'));
    expect(useEditorStore.getState().tracks[0].muted).toBe(false);
  });

  it('ExportModal renders Sidecar Subtitles (.SRT / .VTT) download buttons when captions exist and revokes blob URLs safely', () => {
    const segments = makeCaptionSegments();
    expect(serializeCaptionsToSRT(segments)).toContain('00:00:00,500 --> 00:00:02,000\nHello world!');
    expect(serializeCaptionsToSRT(segments)).not.toContain('um');
    expect(serializeCaptionsToVTT(segments)).toContain('WEBVTT');
    expect(serializeCaptionsToVTT(segments)).toContain('00:00:00.500 --> 00:00:02.000\nHello world!');

    // Without captions, row is hidden
    const { rerender } = render(<ExportModal onClose={vi.fn()} />);
    expect(screen.queryByTestId('export-sidecar-subtitles-row')).toBeNull();

    // With captions, row is visible and triggers safe blob downloads
    act(() => {
      useEditorStore.setState({ projectName: 'My Demo Video' });
      useCaptionsStore.getState().setSegments(segments, 'clip-1');
    });
    rerender(<ExportModal onClose={vi.fn()} />);

    const row = screen.getByTestId('export-sidecar-subtitles-row');
    expect(row).toBeTruthy();

    const createObjectURL = vi.fn(() => 'blob:https://clipsafe.local/subtitles-1');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByRole('button', { name: /Download \.SRT/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download \.VTT/i }));

    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });

  it('VolumeNormalizeTool & LoudnormTool render 4 accessible aria-pressed presets and polite role="status" live readout', () => {
    const file = new File(['dummy'], 'podcast.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/podcast',
      duration: 60,
      width: 1920,
      height: 1080,
      size: 4096,
      name: 'podcast.mp4',
      decodeFailed: false,
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.VolumeNormalizeTool} />
      </MemoryRouter>,
    );

    const youtubeBtn = screen.getByRole('button', { name: 'YouTube (-14 LUFS)' });
    const podcastBtn = screen.getByRole('button', { name: 'Podcast (-16 LUFS)' });
    const broadcastBtn = screen.getByRole('button', { name: 'Broadcast (-23 LUFS)' });
    const socialBtn = screen.getByRole('button', { name: 'Loud Social (-11 LUFS)' });

    expect(youtubeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(podcastBtn.getAttribute('aria-pressed')).toBe('false');
    expect(broadcastBtn.getAttribute('aria-pressed')).toBe('false');
    expect(socialBtn.getAttribute('aria-pressed')).toBe('false');

    const status = screen.getByTestId('tool-live-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('-14 LUFS');

    fireEvent.click(podcastBtn);
    expect(podcastBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-16 LUFS');

    fireEvent.click(broadcastBtn);
    expect(broadcastBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-23 LUFS');

    fireEvent.click(socialBtn);
    expect(socialBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-11 LUFS');

    // LoudnormTool also exposes 4 presets + live status
    expect(AUDIO_CONFIGS.LoudnormTool.presets).toHaveLength(4);
    expect(
      AUDIO_CONFIGS.LoudnormTool.getLiveStatus?.(
        { target: -16, tp: -1.5, lra: 11, bitrate: '192k' },
        { duration: 60, width: 1920, height: 1080, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: false, hasAudio: true },
      ),
    ).toContain('-16 LUFS');
  });

  it('registers all 4 Wave 31 SEO guides and reaches 304 routes in sitemap.xml', () => {
    const expectedSlugs = [
      'export-srt-and-vtt-subtitles-from-video-in-browser',
      'normalize-podcast-and-youtube-audio-lufs-offline',
      'nudge-and-sync-video-audio-clips-frame-by-frame',
      'convert-ogg-or-flac-audio-and-video-locally-in-browser',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of expectedSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
      const filePath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(filePath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    for (const slug of expectedSlugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(304);
  });
});

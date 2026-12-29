import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipTrimmed,
  useEditorStore,
  type Clip,
  type MediaFile,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    type: 'video',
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
    transform: { ...DEFAULT_CLIP_TRANSFORM },
    ...overrides,
  };
}

function makeMediaFile(overrides: Partial<MediaFile> & { id: string }): MediaFile {
  return {
    name: 'sample.mp4',
    type: 'video',
    size: 1024,
    duration: 10,
    width: 1920,
    height: 1080,
    addedAt: 0,
    url: 'blob:http://localhost/sample',
    ...overrides,
  };
}

describe('Wave 44: selectTextClips, selectAudioClips, resetAllClipTrims, AudioReverse/Glitch Presets & 356 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectTextClips selects unlocked text clips chronologically, skips locked tracks and non-text clips, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, height: 64 },
      { id: 't2', type: 'text', label: 'T2', muted: false, locked: false, height: 64 },
      { id: 't3', type: 'text', label: 'T3 Locked', muted: false, locked: true, height: 64 },
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      txtLate: makeClip({ id: 'txtLate', trackId: 't1', type: 'text', startOnTimeline: 12 }),
      txtTieT2: makeClip({ id: 'txtTieT2', trackId: 't2', type: 'text', startOnTimeline: 4 }),
      txtTieT1: makeClip({ id: 'txtTieT1', trackId: 't1', type: 'text', startOnTimeline: 4 }),
      vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
      txtLocked: makeClip({ id: 'txtLocked', trackId: 't3', type: 'text', startOnTimeline: 1 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['vidClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectTextClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['txtTieT1', 'txtTieT2', 'txtLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 text clips');

    // No-op when only locked or non-text clips exist
    useEditorStore.setState({
      clips: {
        vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
        txtLocked: makeClip({ id: 'txtLocked', trackId: 't3', type: 'text', startOnTimeline: 1 }),
      },
      selection: ['vidClip'],
    });
    expect(useEditorStore.getState().selectTextClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['vidClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No text clips on unlocked tracks');
  });

  it('selectAudioClips selects unlocked audio clips chronologically, skips locked tracks and non-audio clips, without pushing undo history', () => {
    const tracks: Track[] = [
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'a2', type: 'audio', label: 'A2', muted: false, locked: false, height: 64 },
      { id: 'a3', type: 'audio', label: 'A3 Locked', muted: false, locked: true, height: 64 },
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      audLate: makeClip({ id: 'audLate', trackId: 'a1', type: 'audio', startOnTimeline: 18 }),
      audTieA2: makeClip({ id: 'audTieA2', trackId: 'a2', type: 'audio', startOnTimeline: 3 }),
      audTieA1: makeClip({ id: 'audTieA1', trackId: 'a1', type: 'audio', startOnTimeline: 3 }),
      vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
      audLocked: makeClip({ id: 'audLocked', trackId: 'a3', type: 'audio', startOnTimeline: 1 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['vidClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectAudioClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['audTieA1', 'audTieA2', 'audLate']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 audio clips');

    // No-op when no unlocked audio clips exist
    useEditorStore.setState({
      clips: {
        vidClip: makeClip({ id: 'vidClip', trackId: 'v1', type: 'video', startOnTimeline: 0 }),
        audLocked: makeClip({ id: 'audLocked', trackId: 'a3', type: 'audio', startOnTimeline: 1 }),
      },
      selection: ['vidClip'],
    });
    expect(useEditorStore.getState().selectAudioClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['vidClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No audio clips on unlocked tracks');
  });

  it('resetAllClipTrims restores speed-adjusted full source duration in one undo snapshot, skips locked/text/image/untrimmed clips, recalculates duration, no-ops cleanly, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMediaFile({ id: 'm-vid', type: 'video', duration: 20 }),
      makeMediaFile({ id: 'm-aud', type: 'audio', duration: 12 }),
      makeMediaFile({ id: 'm-img', type: 'image', duration: 5 }),
    ];
    const clips: Record<string, Clip> = {
      vTrimmed2x: makeClip({
        id: 'vTrimmed2x',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'm-vid',
        startOnTimeline: 5,
        trimStart: 4,
        trimEnd: 12,
        duration: 4,
        sourceDuration: 20,
        speed: 2, // full speed-adjusted duration = 20 / 2 = 10s
      }),
      aTrimmed: makeClip({
        id: 'aTrimmed',
        trackId: 'a1',
        type: 'audio',
        sourceFileId: 'm-aud',
        startOnTimeline: 0,
        trimStart: 2,
        trimEnd: 8,
        duration: 6,
        sourceDuration: 12,
        speed: 1, // full duration = 12s
      }),
      vUntrimmed: makeClip({
        id: 'vUntrimmed',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'm-vid',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 20,
        duration: 20,
        sourceDuration: 20,
        speed: 1,
      }),
      freezeFrame: makeClip({
        id: 'freezeFrame',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'm-img',
        startOnTimeline: 0,
        trimStart: 1,
        trimEnd: 3,
        duration: 2,
        sourceDuration: 5,
      }),
      textOverlay: makeClip({
        id: 'textOverlay',
        trackId: 't1',
        type: 'text',
        sourceFileId: 'text',
        startOnTimeline: 0,
        trimStart: 1,
        trimEnd: 4,
        duration: 3,
        sourceDuration: 10,
      }),
      lockedTrimmed: makeClip({
        id: 'lockedTrimmed',
        trackId: 'v2',
        type: 'video',
        sourceFileId: 'm-vid',
        startOnTimeline: 2,
        trimStart: 3,
        trimEnd: 9,
        duration: 6,
        sourceDuration: 20,
      }),
    };

    expect(isClipTrimmed(clips.vTrimmed2x, mediaFiles)).toBe(true);
    expect(isClipTrimmed(clips.aTrimmed, mediaFiles)).toBe(true);
    expect(isClipTrimmed(clips.vUntrimmed, mediaFiles)).toBe(false);
    expect(isClipTrimmed(clips.freezeFrame, mediaFiles)).toBe(false);
    expect(isClipTrimmed(clips.textOverlay, mediaFiles)).toBe(false);

    useEditorStore.setState({
      tracks,
      mediaFiles,
      clips,
      duration: 10,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipTrims();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.vTrimmed2x.trimStart).toBe(0);
    expect(state.clips.vTrimmed2x.trimEnd).toBe(20);
    expect(state.clips.vTrimmed2x.duration).toBe(10);
    expect(state.clips.aTrimmed.trimStart).toBe(0);
    expect(state.clips.aTrimmed.trimEnd).toBe(12);
    expect(state.clips.aTrimmed.duration).toBe(12);
    // Locked, text, and freeze-frame clips stay untouched
    expect(state.clips.lockedTrimmed.trimStart).toBe(3);
    expect(state.clips.lockedTrimmed.duration).toBe(6);
    expect(state.clips.freezeFrame.duration).toBe(2);
    expect(state.clips.textOverlay.duration).toBe(3);
    // Duration recalculated to maxEnd (vUntrimmed ends at 20)
    expect(state.duration).toBe(20);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset trim on 2 clips');

    // No-op when no unlocked clips remain trimmed (undo stack untouched)
    expect(useEditorStore.getState().resetAllClipTrims()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores all trims in one step; Redo resets them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.vTrimmed2x.trimStart).toBe(4);
    expect(useEditorStore.getState().clips.vTrimmed2x.duration).toBe(4);
    expect(useEditorStore.getState().clips.aTrimmed.trimStart).toBe(2);
    expect(useEditorStore.getState().clips.aTrimmed.duration).toBe(6);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.vTrimmed2x.trimStart).toBe(0);
    expect(useEditorStore.getState().clips.vTrimmed2x.duration).toBe(10);
    expect(useEditorStore.getState().clips.aTrimmed.trimStart).toBe(0);
    expect(useEditorStore.getState().clips.aTrimmed.duration).toBe(12);
  });

  it('ToolBarOverflowMenu conditionally renders Select Text Clips, Select Audio Clips, and Reset All Clip Trims only when matching unlocked clips exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMediaFile({ id: 'm-vid', type: 'video', duration: 15 }),
      makeMediaFile({ id: 'm-aud', type: 'audio', duration: 10 }),
    ];
    const clips: Record<string, Clip> = {
      vTrim: makeClip({
        id: 'vTrim',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'm-vid',
        trimStart: 2,
        trimEnd: 8,
        duration: 6,
        sourceDuration: 15,
      }),
      aClip: makeClip({
        id: 'aClip',
        trackId: 'a1',
        type: 'audio',
        sourceFileId: 'm-aud',
        duration: 10,
        sourceDuration: 10,
      }),
      tClip: makeClip({
        id: 'tClip',
        trackId: 't1',
        type: 'text',
        sourceFileId: 'text',
        duration: 4,
      }),
      lockedTrim: makeClip({
        id: 'lockedTrim',
        trackId: 'v2',
        type: 'video',
        sourceFileId: 'm-vid',
        trimStart: 3,
        trimEnd: 7,
        duration: 4,
        sourceDuration: 15,
      }),
    };

    useEditorStore.setState({
      tracks,
      mediaFiles,
      clips,
      selection: [],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const noop = () => {};
    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowResetConfirm={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const selectTextItem = screen.getByText('Select Text Clips');
    const selectAudioItem = screen.getByText('Select Audio Clips');
    const resetTrimsItem = screen.getByText('Reset All Clip Trims');
    expect(selectTextItem).toBeTruthy();
    expect(selectAudioItem).toBeTruthy();
    expect(resetTrimsItem).toBeTruthy();

    fireEvent.click(selectTextItem);
    expect(useEditorStore.getState().selection).toEqual(['tClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(selectAudioItem);
    expect(useEditorStore.getState().selection).toEqual(['aClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(resetTrimsItem);
    expect(useEditorStore.getState().clips.vTrim.trimStart).toBe(0);
    expect(useEditorStore.getState().clips.vTrim.duration).toBe(15);
    expect(useEditorStore.getState().clips.lockedTrim.trimStart).toBe(3);

    // Lock text and audio tracks so no unlocked text/audio/trimmed clips remain
    act(() => {
      useEditorStore.setState({
        tracks: tracks.map((t) =>
          t.id === 'a1' || t.id === 't1' ? { ...t, locked: true } : t,
        ),
      });
    });

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowResetConfirm={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Select Text Clips')).toBeNull();
    expect(screen.queryByText('Select Audio Clips')).toBeNull();
    expect(screen.queryByText('Reset All Clip Trims')).toBeNull();
  });

  it('AudioReverseTool and GlitchTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 356-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.AudioReverseTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.AudioReverseTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.GlitchTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.GlitchTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/demo',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'demo.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.AudioReverseTool} />
      </MemoryRouter>,
    );

    const mp3StudioBtn = screen.getByRole('button', { name: 'Reversed MP3 (320k)' });
    expect(mp3StudioBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mp3StudioBtn);
    expect(mp3StudioBtn.getAttribute('aria-pressed')).toBe('true');

    const revStatus = screen.getByTestId('tool-live-status');
    expect(revStatus.getAttribute('role')).toBe('status');
    expect(revStatus.textContent).toContain('Audio Only (MP3)');
    expect(revStatus.textContent).toContain('areverse');
    expect(revStatus.textContent).toContain('320k');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.GlitchTool} />
      </MemoryRouter>,
    );

    const arcadeBtn = screen.getByRole('button', { name: 'Arcade CRT' });
    expect(arcadeBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(arcadeBtn);
    expect(arcadeBtn.getAttribute('aria-pressed')).toBe('true');

    const glitchStatus = screen.getByTestId('tool-live-status');
    expect(glitchStatus.getAttribute('role')).toBe('status');
    expect(glitchStatus.textContent).toContain('Arcade CRT');
    expect(glitchStatus.textContent).toContain('Shift: 8px');
    expect(glitchStatus.textContent).toContain('CRT Scanlines: On');

    // Verify 356-route sitemap & 4 new Wave 44 guide slugs
    const newSlugs = [
      'select-text-and-audio-clips-by-type-browser-video-editor',
      'reset-all-clip-trims-to-full-duration-browser-video-editor',
      'reverse-audio-track-in-video-or-mp3-online-privately',
      'add-rgb-glitch-and-crt-scanlines-to-video-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(356);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

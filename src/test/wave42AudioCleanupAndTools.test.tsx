import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLIP_TRANSFORM,
  useEditorStore,
  type Clip,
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

describe('Wave 42: clearAllAudioFades, resetAllClipVolumes, selectMutedClips, AudioSpeed/Invert Presets & 348 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clearAllAudioFades resets fadeIn/fadeOut to 0 on unlocked clips in one undo snapshot, skips locked tracks, no-ops when none exist, and supports undo/redo', () => {
    const tracks: Track[] = [
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'a2', type: 'audio', label: 'A2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cFadeIn: makeClip({
        id: 'cFadeIn',
        trackId: 'a1',
        type: 'audio',
        startOnTimeline: 0,
        fadeIn: 1.5,
        fadeOut: 0,
      }),
      cFadeOut: makeClip({
        id: 'cFadeOut',
        trackId: 'a1',
        type: 'audio',
        startOnTimeline: 10,
        fadeIn: 0,
        fadeOut: 2.0,
      }),
      cClean: makeClip({
        id: 'cClean',
        trackId: 'a1',
        type: 'audio',
        startOnTimeline: 20,
        fadeIn: 0,
        fadeOut: 0,
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'a2',
        type: 'audio',
        startOnTimeline: 0,
        fadeIn: 1.0,
        fadeOut: 1.5,
      }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cFadeIn'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const cleared = useEditorStore.getState().clearAllAudioFades();
    expect(cleared).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cFadeIn.fadeIn).toBe(0);
    expect(state.clips.cFadeIn.fadeOut).toBe(0);
    expect(state.clips.cFadeOut.fadeIn).toBe(0);
    expect(state.clips.cFadeOut.fadeOut).toBe(0);
    // Locked track clip preserves its fades
    expect(state.clips.cLocked.fadeIn).toBe(1.0);
    expect(state.clips.cLocked.fadeOut).toBe(1.5);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Cleared audio fades on 2 clips');

    // No-op when no unlocked clips have fades (undo stack untouched)
    expect(useEditorStore.getState().clearAllAudioFades()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores fades in one step; Redo clears them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cFadeIn.fadeIn).toBe(1.5);
    expect(useEditorStore.getState().clips.cFadeOut.fadeOut).toBe(2.0);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cFadeIn.fadeIn).toBe(0);
    expect(useEditorStore.getState().clips.cFadeOut.fadeOut).toBe(0);
  });

  it('resetAllClipVolumes resets volume !== 1 to 1 on unlocked clips in one undo snapshot, skips locked tracks, and no-ops when all are already 1', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cQuiet: makeClip({ id: 'cQuiet', trackId: 'v1', startOnTimeline: 0, volume: 0.4 }),
      cLoud: makeClip({ id: 'cLoud', trackId: 'v1', startOnTimeline: 10, volume: 1.75 }),
      cUnity: makeClip({ id: 'cUnity', trackId: 'v1', startOnTimeline: 20, volume: 1 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', startOnTimeline: 0, volume: 0.25 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cQuiet'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const resetCount = useEditorStore.getState().resetAllClipVolumes();
    expect(resetCount).toBe(2);

    const state = useEditorStore.getState();
    expect(state.clips.cQuiet.volume).toBe(1);
    expect(state.clips.cLoud.volume).toBe(1);
    expect(state.clips.cUnity.volume).toBe(1);
    // Locked track clip retains its volume
    expect(state.clips.cLocked.volume).toBe(0.25);
    expect(state.past).toHaveLength(1);
    expect(state.liveAnnouncement).toBe('Reset volume on 2 clips');

    // No-op when all unlocked clips are already at volume 1
    expect(useEditorStore.getState().resetAllClipVolumes()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores prior volumes in one step; Redo resets them again
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cQuiet.volume).toBe(0.4);
    expect(useEditorStore.getState().clips.cLoud.volume).toBe(1.75);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cQuiet.volume).toBe(1);
    expect(useEditorStore.getState().clips.cLoud.volume).toBe(1);
  });

  it('selectMutedClips selects unlocked muted or zero-volume clips chronologically without pushing undo history and skips locked tracks', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 64 },
      { id: 'a2', type: 'audio', label: 'A2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cLateZero: makeClip({ id: 'cLateZero', trackId: 'v1', startOnTimeline: 18, volume: 0, muted: false }),
      cTieA1: makeClip({ id: 'cTieA1', trackId: 'a1', startOnTimeline: 4, volume: 1, muted: true }),
      cTieV1: makeClip({ id: 'cTieV1', trackId: 'v1', startOnTimeline: 4, volume: 0, muted: false }),
      cAudible: makeClip({ id: 'cAudible', trackId: 'v1', startOnTimeline: 0, volume: 0.8, muted: false }),
      cLockedMuted: makeClip({ id: 'cLockedMuted', trackId: 'a2', startOnTimeline: 1, volume: 0, muted: true }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cAudible'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const selected = useEditorStore.getState().selectMutedClips();
    expect(selected).toBe(3);

    const state = useEditorStore.getState();
    expect(state.selection).toEqual(['cTieV1', 'cTieA1', 'cLateZero']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toBe('Selected 3 muted clips');

    // No-op when no unlocked clips are muted or zero-volume
    useEditorStore.setState({
      clips: {
        cAudible: makeClip({ id: 'cAudible', trackId: 'v1', startOnTimeline: 0, volume: 1, muted: false }),
        cLockedMuted: makeClip({ id: 'cLockedMuted', trackId: 'a2', startOnTimeline: 1, volume: 0, muted: true }),
      },
      selection: ['cAudible'],
    });
    expect(useEditorStore.getState().selectMutedClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['cAudible']);
    expect(useEditorStore.getState().past).toHaveLength(0);
  });

  it('ToolBarOverflowMenu conditionally renders Select Muted Clips, Clear All Audio Fades, and Reset All Clip Volumes only when matching unlocked clips exist', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cActive: makeClip({
        id: 'cActive',
        trackId: 'v1',
        fadeIn: 1.0,
        volume: 0,
        muted: false,
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        fadeOut: 1.5,
        volume: 0.5,
        muted: true,
      }),
    };
    useEditorStore.setState({
      tracks,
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

    const selectMutedItem = screen.getByText('Select Muted Clips');
    const clearFadesItem = screen.getByText('Clear All Audio Fades');
    const resetVolumesItem = screen.getByText('Reset All Clip Volumes');
    expect(selectMutedItem).toBeTruthy();
    expect(clearFadesItem).toBeTruthy();
    expect(resetVolumesItem).toBeTruthy();

    fireEvent.click(selectMutedItem);
    expect(useEditorStore.getState().selection).toEqual(['cActive']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    fireEvent.click(clearFadesItem);
    expect(useEditorStore.getState().clips.cActive.fadeIn).toBe(0);
    expect(useEditorStore.getState().clips.cLocked.fadeOut).toBe(1.5);

    fireEvent.click(resetVolumesItem);
    expect(useEditorStore.getState().clips.cActive.volume).toBe(1);
    expect(useEditorStore.getState().clips.cLocked.volume).toBe(0.5);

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

    // Locked-only clips must not keep any of the three conditional items visible
    expect(screen.queryByText('Select Muted Clips')).toBeNull();
    expect(screen.queryByText('Clear All Audio Fades')).toBeNull();
    expect(screen.queryByText('Reset All Clip Volumes')).toBeNull();
  });

  it('AudioSpeedTool and InvertTool expose 4 accessible aria-pressed presets, polite role="status" live readouts, and 348-route sitemap parity', () => {
    expect(AUDIO_CONFIGS.AudioSpeedTool.presets).toHaveLength(4);
    expect(typeof AUDIO_CONFIGS.AudioSpeedTool.getLiveStatus).toBe('function');
    expect(COLOR_FILTERS_CONFIGS.InvertTool.presets).toHaveLength(4);
    expect(typeof COLOR_FILTERS_CONFIGS.InvertTool.getLiveStatus).toBe('function');

    const mockFile = new File([new Uint8Array(1024)], 'lecture.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:http://localhost/lecture',
      duration: 30,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'lecture.mp4',
      decodeFailed: false,
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.AudioSpeedTool} />
      </MemoryRouter>,
    );

    const studyBtn = screen.getByRole('button', { name: '1.5× Study / Lecture' });
    expect(studyBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(studyBtn);
    expect(studyBtn.getAttribute('aria-pressed')).toBe('true');

    const speedStatus = screen.getByTestId('tool-live-status');
    expect(speedStatus.getAttribute('role')).toBe('status');
    expect(speedStatus.textContent).toContain('1.5×');
    expect(speedStatus.textContent).toContain('Study / Lecture');
    expect(speedStatus.textContent).toContain('Output: ~20.0s');
    expect(speedStatus.textContent).toContain('Pitch Preserved');
    unmount();

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.InvertTool} />
      </MemoryRouter>,
    );

    const xrayBtn = screen.getByRole('button', { name: 'X-Ray Monochrome' });
    expect(xrayBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(xrayBtn);
    expect(xrayBtn.getAttribute('aria-pressed')).toBe('true');

    const invertStatus = screen.getByTestId('tool-live-status');
    expect(invertStatus.getAttribute('role')).toBe('status');
    expect(invertStatus.textContent).toContain('Grayscale Negative');
    expect(invertStatus.textContent).toContain('X-Ray Monochrome');
    expect(invertStatus.textContent).toContain('Contrast: 1.25×');

    // Verify 348-route sitemap & 4 new Wave 42 guide slugs
    const newSlugs = [
      'clear-all-audio-fades-and-reset-clip-volumes-browser-video-editor',
      'select-muted-clips-in-browser-video-editor',
      'change-audio-speed-and-tempo-without-pitch-shift-online-privately',
      'invert-video-colors-negative-effect-online-privately',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of newSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
    }
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemapXml.match(/<url>/g) ?? []).length;
    expect(urlCount).toBeGreaterThanOrEqual(348);
    for (const slug of newSlugs) {
      expect(sitemapXml).toContain(`/guides/${slug}`);
    }
  });
});

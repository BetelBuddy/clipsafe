import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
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
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaFile> & { id: string }): MediaFile {
  return {
    url: 'blob:http://localhost/sample',
    name: 'sample.mp4',
    duration: 20,
    width: 1920,
    height: 1080,
    size: 1024,
    type: 'video',
    addedAt: 1,
    ...overrides,
  };
}

describe('Wave 37: resetClipTrim, invertClipSelection, PitchShift/Echo Presets & 328-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resetClipTrim restores full speed-adjusted duration in a single undo snapshot, guards locked/non-media/untrimmed clips, and wires to PropertiesPanel', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
      { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, height: 48 },
    ];
    const mediaFiles: MediaFile[] = [
      makeMedia({ id: 'media-20', duration: 20 }),
      makeMedia({ id: 'media-img', duration: 5, type: 'image', name: 'freeze.png' }),
    ];
    const clips: Record<string, Clip> = {
      cTrimmed: makeClip({
        id: 'cTrimmed',
        trackId: 'v1',
        sourceFileId: 'media-20',
        label: 'Interview Take',
        startOnTimeline: 5,
        trimStart: 4,
        trimEnd: 14,
        duration: 5,
        sourceDuration: 20,
        speed: 2, // full speed-adjusted duration = 20 / 2 = 10s
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        sourceFileId: 'media-20',
        label: 'Locked Clip',
        trimStart: 3,
        duration: 5,
        sourceDuration: 20,
      }),
      cText: makeClip({
        id: 'cText',
        trackId: 't1',
        type: 'text',
        sourceFileId: '',
        label: 'Title Card',
        trimStart: 0,
        duration: 4,
        sourceDuration: undefined,
      }),
      cFreeze: makeClip({
        id: 'cFreeze',
        trackId: 'v1',
        type: 'image',
        sourceFileId: 'media-img',
        label: 'Freeze Frame',
        trimStart: 0,
        duration: 3,
        sourceDuration: 5,
      }),
    };
    useEditorStore.setState({
      tracks,
      mediaFiles,
      clips,
      selection: ['cTrimmed'],
      duration: 12,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // Guards: missing clip, locked track, text clip, image/freeze-frame clip -> no-op, no history snapshot
    expect(useEditorStore.getState().resetClipTrim('missing')).toBe(false);
    expect(useEditorStore.getState().resetClipTrim('cLocked')).toBe(false);
    expect(useEditorStore.getState().resetClipTrim('cText')).toBe(false);
    expect(useEditorStore.getState().resetClipTrim('cFreeze')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Click Reset Trim button in PropertiesPanel Timing & Trim
    render(<PropertiesPanel />);
    const resetBtn = screen.getByTestId('reset-clip-trim-btn') as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    expect(resetBtn.getAttribute('aria-label')).toBe('Reset clip trim to full source duration');
    fireEvent.click(resetBtn);

    const updated = useEditorStore.getState().clips.cTrimmed;
    expect(updated.trimStart).toBe(0);
    expect(updated.trimEnd).toBe(20);
    expect(updated.duration).toBe(10); // 20s / 2x speed
    expect(useEditorStore.getState().duration).toBeGreaterThanOrEqual(15);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Reset trim for Interview Take to full duration');

    // Now already untrimmed -> button disabled & store action no-ops without adding history
    expect((screen.getByTestId('reset-clip-trim-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(useEditorStore.getState().resetClipTrim('cTrimmed')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores previous trim; Redo reapplies full duration
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.cTrimmed.trimStart).toBe(4);
    expect(useEditorStore.getState().clips.cTrimmed.duration).toBe(5);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.cTrimmed.trimStart).toBe(0);
    expect(useEditorStore.getState().clips.cTrimmed.duration).toBe(10);
  });

  it('invertClipSelection flips unlocked clip selection without history snapshots, skips locked tracks, and renders conditionally in ToolBarOverflowMenu', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Clip 1', startOnTimeline: 0 }),
      c2: makeClip({ id: 'c2', trackId: 'v1', label: 'Clip 2', startOnTimeline: 10 }),
      c3: makeClip({ id: 'c3', trackId: 'v1', label: 'Clip 3', startOnTimeline: 20 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', label: 'Locked', startOnTimeline: 0 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['c1'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={() => {}}
            onShowImportModal={() => {}}
            onShowProjectsModal={() => {}}
            onShowResetConfirm={() => {}}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.getByText('Invert Clip Selection')).toBeTruthy();

    // Invert from [c1] -> [c2, c3] (skips cLocked, no undo snapshot)
    act(() => {
      expect(useEditorStore.getState().invertClipSelection()).toBe(2);
    });
    expect(useEditorStore.getState().selection).toEqual(['c2', 'c3']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Inverted selection: 2 clips selected');

    // Select all unlocked clips, then invert -> clears selection
    act(() => {
      useEditorStore.setState({ selection: ['c1', 'c2', 'c3'] });
      expect(useEditorStore.getState().invertClipSelection()).toBe(0);
    });
    expect(useEditorStore.getState().selection).toEqual([]);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selection cleared');

    // Invert from empty selection -> selects all unlocked clips [c1, c2, c3]
    act(() => {
      expect(useEditorStore.getState().invertClipSelection()).toBe(3);
    });
    expect(useEditorStore.getState().selection).toEqual(['c1', 'c2', 'c3']);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Inverted selection: 3 clips selected');

    // When only locked clips remain, menu item is hidden
    act(() => {
      useEditorStore.setState({ clips: { cLocked: clips.cLocked }, selection: [] });
    });
    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={() => {}}
            onShowImportModal={() => {}}
            onShowProjectsModal={() => {}}
            onShowResetConfirm={() => {}}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Invert Clip Selection')).toBeNull();
  });

  it('PitchShiftTool and EchoTool render 4 accessible aria-pressed presets and polite role="status" live status readouts', () => {
    const file = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/sample',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });

    // PitchShiftTool
    const pitchConfig = AUDIO_CONFIGS.PitchShiftTool;
    expect(pitchConfig.presets).toHaveLength(4);
    expect(typeof pitchConfig.getLiveStatus).toBe('function');

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={pitchConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Deep Voice (-5 st)', 'Warm Baritone (-2 st)', 'Subtle Bright (+2 st)', 'Chipmunk (+7 st)']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const pitchStatus = screen.getByTestId('tool-live-status');
    expect(pitchStatus.getAttribute('role')).toBe('status');

    const deepVoiceBtn = screen.getByRole('button', { name: 'Deep Voice (-5 st)' });
    fireEvent.click(deepVoiceBtn);
    expect(deepVoiceBtn.getAttribute('aria-pressed')).toBe('true');
    expect(pitchStatus.textContent).toContain('Pitch: -5 semitones (Deep Voice)');

    unmount();

    // EchoTool
    const echoConfig = AUDIO_CONFIGS.EchoTool;
    expect(echoConfig.presets).toHaveLength(4);
    expect(typeof echoConfig.getLiveStatus).toBe('function');

    render(
      <MemoryRouter>
        <GenericFilterTool config={echoConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Slapback Studio', 'Medium Room', 'Large Hall', 'Canyon Repeat']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const echoStatus = screen.getByTestId('tool-live-status');
    expect(echoStatus.getAttribute('role')).toBe('status');

    const hallBtn = screen.getByRole('button', { name: 'Large Hall' });
    fireEvent.click(hallBtn);
    expect(hallBtn.getAttribute('aria-pressed')).toBe('true');
    expect(echoStatus.textContent).toContain('Echo: 450 ms (Large Hall)');
    expect(echoStatus.textContent).toContain('Decay: 55%');
  });

  it('registers 4 new non-duplicate Wave 37 SEO guides and reaches 328 routes in public/sitemap.xml', () => {
    const wave37Slugs = [
      'reset-clip-trim-to-full-duration-in-browser-video-editor',
      'invert-clip-selection-batch-cleanup-browser-video-timeline',
      'shift-video-audio-pitch-semitones-online-privately',
      'add-echo-and-reverb-to-video-audio-online-privately',
    ];
    const allSlugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);
    for (const slug of wave37Slugs) {
      expect(allSlugs).toContain(slug);
      const jsonPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(jsonPath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(328);
    for (const slug of wave37Slugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
  });
});

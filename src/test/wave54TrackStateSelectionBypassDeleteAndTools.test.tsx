import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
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
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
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

describe('Wave 54: selectClipsOnMutedTracks, selectClipsOnSoloTracks, removeDisabledClips, FlickerRemove/AutoLevels Presets & 396 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsOnMutedTracks and selectClipsOnSoloTracks sort deterministically, skip locked tracks, push no history, announce politely, and no-op when empty', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1 Normal', muted: false, solo: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Muted', muted: true, solo: false, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Muted & Solo', muted: true, solo: true, locked: false, visible: true, height: 64 },
      { id: 'v4', type: 'video', label: 'V4 Locked Muted+Solo', muted: true, solo: true, locked: true, visible: true, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1 Solo', muted: false, solo: true, locked: false, visible: true, height: 52 },
    ];

    const clips: Record<string, Clip> = {
      normalClip: makeClip({ id: 'normalClip', trackId: 'v1', startOnTimeline: 0 }),
      mutedLateV2: makeClip({ id: 'mutedLateV2', trackId: 'v2', startOnTimeline: 8 }),
      mutedTieV3: makeClip({ id: 'mutedTieV3', trackId: 'v3', startOnTimeline: 4 }),
      mutedTieV2B: makeClip({ id: 'mutedTieV2B', trackId: 'v2', startOnTimeline: 4 }),
      mutedTieV2A: makeClip({ id: 'mutedTieV2A', trackId: 'v2', startOnTimeline: 4 }),
      lockedMutedSolo: makeClip({ id: 'lockedMutedSolo', trackId: 'v4', startOnTimeline: 1 }),
      soloEarlyA1: makeClip({ id: 'soloEarlyA1', trackId: 'a1', type: 'audio', startOnTimeline: 2 }),
      soloTieA1: makeClip({ id: 'soloTieA1', trackId: 'a1', type: 'audio', startOnTimeline: 4 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['normalClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // selectClipsOnMutedTracks: chronological -> track order (v2 before v3) -> id localeCompare
    const mutedCount = useEditorStore.getState().selectClipsOnMutedTracks();
    expect(mutedCount).toBe(4);
    expect(useEditorStore.getState().selection).toEqual([
      'mutedTieV2A',
      'mutedTieV2B',
      'mutedTieV3',
      'mutedLateV2',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 4 clips on muted tracks');

    // selectClipsOnSoloTracks: chronological -> track order (v3 before a1) -> id localeCompare
    const soloCount = useEditorStore.getState().selectClipsOnSoloTracks();
    expect(soloCount).toBe(3);
    expect(useEditorStore.getState().selection).toEqual([
      'soloEarlyA1',
      'mutedTieV3',
      'soloTieA1',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 3 clips on solo tracks');

    // 0-match no-op preserves existing selection and pushes no history
    useEditorStore.setState({
      tracks: [{ id: 'v1', type: 'video', label: 'V1', muted: false, solo: false, locked: false, visible: true, height: 64 }],
      clips: { normalClip: clips.normalClip },
      selection: ['normalClip'],
      past: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().selectClipsOnMutedTracks()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['normalClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked clips on muted tracks');

    expect(useEditorStore.getState().selectClipsOnSoloTracks()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['normalClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked clips on solo tracks');
  });

  it('removeDisabledClips deletes unlocked bypassed clips in a single undoable snapshot, protects locked tracks, updates selection & duration, and restores cleanly on undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const cKeep = makeClip({ id: 'cKeep', trackId: 'v1', startOnTimeline: 0, duration: 12, disabled: false });
    const cBypass1 = makeClip({ id: 'cBypass1', trackId: 'v1', startOnTimeline: 12, duration: 8, disabled: true });
    const cBypass2 = makeClip({ id: 'cBypass2', trackId: 'v1', startOnTimeline: 30, duration: 15, disabled: true });
    const cLockedBypass = makeClip({ id: 'cLockedBypass', trackId: 'v2', startOnTimeline: 2, duration: 14, disabled: true });

    // No-op when only locked track has disabled clip
    useEditorStore.setState({
      tracks,
      clips: { cKeep, cLockedBypass },
      selection: ['cKeep'],
      duration: 20,
      past: [],
      future: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().removeDisabledClips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No bypassed clips to delete');
    expect(Object.keys(useEditorStore.getState().clips)).toEqual(['cKeep', 'cLockedBypass']);

    // Delete 2 unlocked bypassed clips in a single undoable snapshot
    useEditorStore.setState({
      tracks,
      clips: { cKeep, cBypass1, cBypass2, cLockedBypass },
      selection: ['cBypass1', 'cKeep', 'cBypass2'],
      duration: 45,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const removed = useEditorStore.getState().removeDisabledClips();
    expect(removed).toBe(2);
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['cKeep', 'cLockedBypass']);
    expect(useEditorStore.getState().selection).toEqual(['cKeep']);
    // Remaining max clip end is cLockedBypass (2 + 14 = 16)
    expect(useEditorStore.getState().duration).toBe(16);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().past[0].description).toBe('Delete 2 bypassed clips');
    expect(useEditorStore.getState().liveAnnouncement).toBe('Deleted 2 bypassed clips');

    // Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cBypass1',
      'cBypass2',
      'cKeep',
      'cLockedBypass',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cBypass1', 'cKeep', 'cBypass2']);
    expect(useEditorStore.getState().duration).toBe(45);
    expect(useEditorStore.getState().future).toHaveLength(1);

    // Redo re-applies deletion, selection cleanup, and recalculated duration
    useEditorStore.getState().redo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['cKeep', 'cLockedBypass']);
    expect(useEditorStore.getState().selection).toEqual(['cKeep']);
    expect(useEditorStore.getState().duration).toBe(16);
  });

  it('ToolBarOverflowMenu conditionally renders Wave 54 actions with accurate counts and triggers store actions + toasts', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1 Muted', muted: true, solo: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Solo', muted: false, solo: true, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: true, solo: true, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      cMuted: makeClip({ id: 'cMuted', trackId: 'v1', startOnTimeline: 0, disabled: false }),
      cSoloBypassed: makeClip({ id: 'cSoloBypassed', trackId: 'v2', startOnTimeline: 5, disabled: true }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v3', startOnTimeline: 2, disabled: true }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: [],
      duration: 20,
      past: [],
      future: [],
    });

    const noop = vi.fn();
    render(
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

    const mutedBtn = screen.getByText('Select Clips on Muted Tracks (1)');
    const soloBtn = screen.getByText('Select Clips on Solo Tracks (1)');
    const deleteBypassedBtn = screen.getByText('Delete Bypassed Clips (1)');

    act(() => {
      fireEvent.click(mutedBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cMuted']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 clip on muted tracks');

    act(() => {
      fireEvent.click(soloBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cSoloBypassed']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 1 clip on solo tracks');

    act(() => {
      fireEvent.click(deleteBypassedBtn);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['cLocked', 'cMuted']);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 bypassed clip');
    expect(screen.queryByText(/Delete Bypassed Clips/)).toBeNull();
  });

  it('FlickerRemoveTool and AutoLevelsTool render 4 aria-pressed presets and polite role="status" live readouts', () => {
    const sampleFile = new File(['mock-video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:https://clipsafe.local/clip',
      name: 'clip.mp4',
      size: 1024 * 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. FlickerRemoveTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.FlickerRemoveTool} />
      </MemoryRouter>,
    );

    const flickerPresets = [
      'LED / Indoor (5f Mean)',
      'Fluorescent 60Hz (7f Smooth)',
      'Timelapse Smooth (15f Smooth)',
      'Heavy Spike Guard (11f Median)',
    ];
    for (const label of flickerPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const spikeBtn = screen.getByRole('button', { name: 'Heavy Spike Guard (11f Median)' });
    fireEvent.click(spikeBtn);
    expect(spikeBtn.getAttribute('aria-pressed')).toBe('true');

    const flickerStatus = screen.getByRole('status');
    expect(flickerStatus.textContent).toContain('Deflicker');
    expect(flickerStatus.textContent).toContain('11-frame window');
    expect(flickerStatus.textContent).toContain('Median (Spike Resistant)');
    unmount();

    // 2. AutoLevelsTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.AutoLevelsTool} />
      </MemoryRouter>,
    );

    const levelsPresets = [
      'Subtle Balance (20%)',
      'Natural Pop (35%)',
      'Punchy Contrast (60%)',
      'High-Contrast Rescue (85%)',
    ];
    for (const label of levelsPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const rescueBtn = screen.getByRole('button', { name: 'High-Contrast Rescue (85%)' });
    fireEvent.click(rescueBtn);
    expect(rescueBtn.getAttribute('aria-pressed')).toBe('true');

    const levelsStatus = screen.getByRole('status');
    expect(levelsStatus.textContent).toContain('Auto Levels');
    expect(levelsStatus.textContent).toContain('85% equalization');
    expect(levelsStatus.textContent).toContain('65% blend');
  });

  it('registers all 4 Wave 54 SEO guides without duplicates and matches 396 sitemap routes', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave54Slugs = [
      'select-clips-on-muted-and-solo-tracks-browser-video-editor',
      'delete-bypassed-clips-browser-video-editor',
      'remove-video-flicker-led-fluorescent-online-privately',
      'auto-levels-balance-video-exposure-online-privately',
    ];
    for (const slug of wave54Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(396);
    for (const slug of wave54Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }
  });
});

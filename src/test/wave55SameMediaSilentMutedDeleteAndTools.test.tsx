import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipWithoutAudio,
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

describe('Wave 55 (400-Route Milestone): selectClipsUsingSameMedia, selectClipsWithoutAudio, removeMutedClips, ShakeReduce/EdgeDetect Presets & 400 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsUsingSameMedia sorts deterministically, skips locked tracks, pushes no history, announces politely, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      m1LateV1: makeClip({ id: 'm1LateV1', trackId: 'v1', sourceFileId: 'media-A', startOnTimeline: 10 }),
      m1TieV2: makeClip({ id: 'm1TieV2', trackId: 'v2', sourceFileId: 'media-A', startOnTimeline: 4 }),
      m1TieV1B: makeClip({ id: 'm1TieV1B', trackId: 'v1', sourceFileId: 'media-A', startOnTimeline: 4 }),
      m1TieV1A: makeClip({ id: 'm1TieV1A', trackId: 'v1', sourceFileId: 'media-A', startOnTimeline: 4 }),
      m1Locked: makeClip({ id: 'm1Locked', trackId: 'v3', sourceFileId: 'media-A', startOnTimeline: 1 }),
      otherMedia: makeClip({ id: 'otherMedia', trackId: 'v1', sourceFileId: 'media-B', startOnTimeline: 2 }),
      textNoMedia: makeClip({ id: 'textNoMedia', trackId: 'v2', type: 'text', sourceFileId: '', startOnTimeline: 0 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['m1LateV1'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // Resolves from active selection[0] -> selects all 4 unlocked media-A clips in deterministic order
    const count = useEditorStore.getState().selectClipsUsingSameMedia();
    expect(count).toBe(4);
    expect(useEditorStore.getState().selection).toEqual([
      'm1TieV1A',
      'm1TieV1B',
      'm1TieV2',
      'm1LateV1',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 4 clips using the same media');

    // Explicit clipId argument works even when another clip is selected
    const otherCount = useEditorStore.getState().selectClipsUsingSameMedia('otherMedia');
    expect(otherCount).toBe(1);
    expect(useEditorStore.getState().selection).toEqual(['otherMedia']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 1 clip using the same media');

    // No-op when target clip has empty sourceFileId (e.g., text clip)
    expect(useEditorStore.getState().selectClipsUsingSameMedia('textNoMedia')).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['otherMedia']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked clips using the same media');

    // No-op when only locked clip uses that media
    useEditorStore.setState({
      tracks,
      clips: { m1Locked: clips.m1Locked, otherMedia: clips.otherMedia },
      selection: ['otherMedia'],
      past: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().selectClipsUsingSameMedia('m1Locked')).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['otherMedia']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // No-op when no active selection and no clipId
    useEditorStore.setState({ selection: [], liveAnnouncement: '' });
    expect(useEditorStore.getState().selectClipsUsingSameMedia()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual([]);
  });

  it('selectClipsWithoutAudio selects text, image, muted, and near-zero volume unlocked clips deterministically without pushing history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, visible: true, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 52 },
    ];

    const clips: Record<string, Clip> = {
      audibleVideo: makeClip({ id: 'audibleVideo', trackId: 'v1', type: 'video', volume: 1, muted: false, startOnTimeline: 0 }),
      audibleAudio: makeClip({ id: 'audibleAudio', trackId: 'a1', type: 'audio', volume: 0.5, muted: false, startOnTimeline: 1 }),
      textClip: makeClip({ id: 'textClip', trackId: 'v2', type: 'text', sourceFileId: '', startOnTimeline: 4 }),
      imageClip: makeClip({ id: 'imageClip', trackId: 'v1', type: 'image', startOnTimeline: 4 }),
      mutedVideo: makeClip({ id: 'mutedVideo', trackId: 'v1', type: 'video', muted: true, volume: 1, startOnTimeline: 8 }),
      zeroVolAudio: makeClip({ id: 'zeroVolAudio', trackId: 'a1', type: 'audio', muted: false, volume: 0.004, startOnTimeline: 4 }),
      lockedSilent: makeClip({ id: 'lockedSilent', trackId: 'v3', type: 'image', muted: true, startOnTimeline: 0 }),
    };

    expect(isClipWithoutAudio(clips.audibleVideo)).toBe(false);
    expect(isClipWithoutAudio(clips.textClip)).toBe(true);
    expect(isClipWithoutAudio(clips.imageClip)).toBe(true);
    expect(isClipWithoutAudio(clips.mutedVideo)).toBe(true);
    expect(isClipWithoutAudio(clips.zeroVolAudio)).toBe(true);

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['audibleVideo'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsWithoutAudio();
    expect(count).toBe(4);
    // At t=4: v1 (imageClip), v2 (textClip), a1 (zeroVolAudio); then t=8: v1 (mutedVideo)
    expect(useEditorStore.getState().selection).toEqual([
      'imageClip',
      'textClip',
      'zeroVolAudio',
      'mutedVideo',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 4 silent or muted clips');

    // 0-match no-op preserves existing selection and pushes no history
    useEditorStore.setState({
      tracks,
      clips: { audibleVideo: clips.audibleVideo, lockedSilent: clips.lockedSilent },
      selection: ['audibleVideo'],
      past: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().selectClipsWithoutAudio()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['audibleVideo']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked silent or muted clips');
  });

  it('removeMutedClips deletes unlocked muted clips in a single undoable snapshot, protects locked tracks, updates selection & duration, and restores cleanly on undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const cAudible = makeClip({ id: 'cAudible', trackId: 'v1', startOnTimeline: 0, duration: 12, muted: false, volume: 1 });
    const cZeroVolNotMuted = makeClip({ id: 'cZeroVolNotMuted', trackId: 'v1', startOnTimeline: 12, duration: 6, muted: false, volume: 0 });
    const cMuted1 = makeClip({ id: 'cMuted1', trackId: 'v1', startOnTimeline: 18, duration: 8, muted: true });
    const cMuted2 = makeClip({ id: 'cMuted2', trackId: 'v1', startOnTimeline: 30, duration: 15, muted: true });
    const cLockedMuted = makeClip({ id: 'cLockedMuted', trackId: 'v2', startOnTimeline: 4, duration: 16, muted: true });

    // No-op when only locked track has a muted clip (or unmuted zero-vol clip)
    useEditorStore.setState({
      tracks,
      clips: { cAudible, cZeroVolNotMuted, cLockedMuted },
      selection: ['cAudible'],
      duration: 20,
      past: [],
      future: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().removeMutedClips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No muted clips to delete');
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cAudible',
      'cLockedMuted',
      'cZeroVolNotMuted',
    ]);

    // Delete 2 unlocked muted clips in a single undoable snapshot
    useEditorStore.setState({
      tracks,
      clips: { cAudible, cZeroVolNotMuted, cMuted1, cMuted2, cLockedMuted },
      selection: ['cMuted1', 'cAudible', 'cMuted2'],
      duration: 45,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const removed = useEditorStore.getState().removeMutedClips();
    expect(removed).toBe(2);
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cAudible',
      'cLockedMuted',
      'cZeroVolNotMuted',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cAudible']);
    // Remaining max clip end is cLockedMuted (4 + 16 = 20)
    expect(useEditorStore.getState().duration).toBe(20);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().past[0].description).toBe('Delete 2 muted clips');
    expect(useEditorStore.getState().liveAnnouncement).toBe('Deleted 2 muted clips');

    // Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cAudible',
      'cLockedMuted',
      'cMuted1',
      'cMuted2',
      'cZeroVolNotMuted',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cMuted1', 'cAudible', 'cMuted2']);
    expect(useEditorStore.getState().duration).toBe(45);
    expect(useEditorStore.getState().future).toHaveLength(1);

    // Redo re-applies deletion, selection cleanup, and recalculated duration
    useEditorStore.getState().redo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cAudible',
      'cLockedMuted',
      'cZeroVolNotMuted',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cAudible']);
    expect(useEditorStore.getState().duration).toBe(20);
  });

  it('ToolBarOverflowMenu conditionally renders Wave 55 actions with accurate counts and triggers store actions + toasts', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      cA1: makeClip({ id: 'cA1', trackId: 'v1', sourceFileId: 'media-A', startOnTimeline: 0, muted: false }),
      cA2: makeClip({ id: 'cA2', trackId: 'v1', sourceFileId: 'media-A', startOnTimeline: 10, muted: true }),
      cImg: makeClip({ id: 'cImg', trackId: 'v1', type: 'image', sourceFileId: 'media-IMG', startOnTimeline: 20, muted: false }),
      cLockedA: makeClip({ id: 'cLockedA', trackId: 'v2', sourceFileId: 'media-A', startOnTimeline: 5, muted: true }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cA1'],
      duration: 30,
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

    const sameMediaBtn = screen.getByText('Select Same-Media Clips (2)');
    const silentBtn = screen.getByText('Select Silent / Muted Clips (2)');
    const deleteMutedBtn = screen.getByText('Delete Muted Clips (1)');

    act(() => {
      fireEvent.click(sameMediaBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cA1', 'cA2']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 clips using the same media');

    act(() => {
      fireEvent.click(silentBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cA2', 'cImg']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 silent or muted clips');

    act(() => {
      fireEvent.click(deleteMutedBtn);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['cA1', 'cImg', 'cLockedA']);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 muted clip');
    expect(screen.queryByText(/Delete Muted Clips/)).toBeNull();
  });

  it('ShakeReduceTool and EdgeDetectTool render 4 aria-pressed presets and polite role="status" live readouts', () => {
    const sampleFile = new File(['mock-video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:https://clipsafe.local/clip',
      name: 'clip.mp4',
      size: 1024 * 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. ShakeReduceTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.ShakeReduceTool} />
      </MemoryRouter>,
    );

    const shakePresets = [
      'Tripod Wind (8px, 1.02×)',
      'Phone Mount (16px, 1.05×)',
      'Drone Vibration (28px, 1.08×)',
      'Heavy Jitter (40px, 1.12×)',
    ];
    for (const label of shakePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const droneBtn = screen.getByRole('button', { name: 'Drone Vibration (28px, 1.08×)' });
    fireEvent.click(droneBtn);
    expect(droneBtn.getAttribute('aria-pressed')).toBe('true');

    const shakeStatus = screen.getByRole('status');
    expect(shakeStatus.textContent).toContain('Micro-Shake Reduce');
    expect(shakeStatus.textContent).toContain('28px damping');
    expect(shakeStatus.textContent).toContain('1.08× edge crop');
    unmount();

    // 2. EdgeDetectTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.EdgeDetectTool} />
      </MemoryRouter>,
    );

    const edgePresets = [
      'Wireframe Clean',
      'Neon Color Glow',
      'Fine Detail Canny',
      'Bold Sketch Outline',
    ];
    for (const label of edgePresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const neonBtn = screen.getByRole('button', { name: 'Neon Color Glow' });
    fireEvent.click(neonBtn);
    expect(neonBtn.getAttribute('aria-pressed')).toBe('true');

    const edgeStatus = screen.getByRole('status');
    expect(edgeStatus.textContent).toContain('Edge Detect');
    expect(edgeStatus.textContent).toContain('Color Mix (Neon Glow)');
    expect(edgeStatus.textContent).toContain('0.08–0.25');
  });

  it('registers all 4 Wave 55 SEO guides without duplicates, hits the 400-route milestone, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave55Slugs = [
      'select-same-media-and-silent-clips-browser-video-editor',
      'delete-muted-clips-browser-video-editor',
      'reduce-video-micro-shake-drone-tripod-online-privately',
      'video-edge-detect-wireframe-neon-online-privately',
    ];
    for (const slug of wave55Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(400);
    for (const slug of wave55Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/\b[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/\b[4-9]\d\d static SEO\/AEO routes/);
  });
});

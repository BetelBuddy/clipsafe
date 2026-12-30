import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isShortClip,
  useEditorStore,
  type Clip,
  type Track,
} from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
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

describe('Wave 56 (404 Routes): isShortClip, selectShortClips, selectClipsWithoutColorLabel, removeTextClips, RollingShutterFix/WebpMaker Presets & 404 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isShortClip validates finite durations with 5ms epsilon and rejects non-finite or negative thresholds', () => {
    expect(isShortClip(makeClip({ id: 'c1', trackId: 'v1', duration: 0.25 }))).toBe(true);
    expect(isShortClip(makeClip({ id: 'c2', trackId: 'v1', duration: 1.0 }))).toBe(true);
    expect(isShortClip(makeClip({ id: 'c3', trackId: 'v1', duration: 1.004 }))).toBe(true);
    expect(isShortClip(makeClip({ id: 'c4', trackId: 'v1', duration: 1.02 }))).toBe(false);
    expect(isShortClip(makeClip({ id: 'c5', trackId: 'v1', duration: 2.0 }), 2)).toBe(true);
    expect(isShortClip(makeClip({ id: 'c6', trackId: 'v1', duration: Number.NaN }))).toBe(false);
    expect(isShortClip(makeClip({ id: 'c7', trackId: 'v1', duration: Number.POSITIVE_INFINITY }))).toBe(false);
    expect(isShortClip(makeClip({ id: 'c8', trackId: 'v1', duration: 0.5 }), Number.NaN)).toBe(false);
    expect(isShortClip(makeClip({ id: 'c9', trackId: 'v1', duration: 0.5 }), -1)).toBe(false);
  });

  it('selectShortClips sorts deterministically, skips locked tracks, pushes no history, announces politely, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      longClip: makeClip({ id: 'longClip', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
      shortLate: makeClip({ id: 'shortLate', trackId: 'v1', startOnTimeline: 12, duration: 0.8 }),
      shortTieV2: makeClip({ id: 'shortTieV2', trackId: 'v2', startOnTimeline: 4, duration: 0.5 }),
      shortTieV1B: makeClip({ id: 'shortTieV1B', trackId: 'v1', startOnTimeline: 4, duration: 1.0 }),
      shortTieV1A: makeClip({ id: 'shortTieV1A', trackId: 'v1', startOnTimeline: 4, duration: 0.25 }),
      shortLocked: makeClip({ id: 'shortLocked', trackId: 'v3', startOnTimeline: 1, duration: 0.4 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['longClip'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectShortClips();
    expect(count).toBe(4);
    expect(useEditorStore.getState().selection).toEqual([
      'shortTieV1A',
      'shortTieV1B',
      'shortTieV2',
      'shortLate',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 4 short clips (≤1s)');

    // Custom threshold (<=0.5s) selects only 0.25s and 0.5s clips
    const customCount = useEditorStore.getState().selectShortClips(0.5);
    expect(customCount).toBe(2);
    expect(useEditorStore.getState().selection).toEqual(['shortTieV1A', 'shortTieV2']);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // 0-match no-op when only locked short clips or long clips exist
    useEditorStore.setState({
      tracks,
      clips: { longClip: clips.longClip, shortLocked: clips.shortLocked },
      selection: ['longClip'],
      past: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().selectShortClips()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['longClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked short clips (≤1s)');
  });

  it('selectClipsWithoutColorLabel selects unlocked clips with undefined or default colorLabel deterministically without pushing history', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v3', type: 'video', label: 'V3 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      labeledBlue: makeClip({ id: 'labeledBlue', trackId: 'v1', startOnTimeline: 0, colorLabel: 'blue' }),
      unlabeledLate: makeClip({ id: 'unlabeledLate', trackId: 'v1', startOnTimeline: 10 }),
      defaultLabelV2: makeClip({ id: 'defaultLabelV2', trackId: 'v2', startOnTimeline: 4, colorLabel: 'default' }),
      unlabeledV1B: makeClip({ id: 'unlabeledV1B', trackId: 'v1', startOnTimeline: 4 }),
      unlabeledV1A: makeClip({ id: 'unlabeledV1A', trackId: 'v1', startOnTimeline: 4 }),
      lockedUnlabeled: makeClip({ id: 'lockedUnlabeled', trackId: 'v3', startOnTimeline: 1 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['labeledBlue'],
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const count = useEditorStore.getState().selectClipsWithoutColorLabel();
    expect(count).toBe(4);
    expect(useEditorStore.getState().selection).toEqual([
      'unlabeledV1A',
      'unlabeledV1B',
      'defaultLabelV2',
      'unlabeledLate',
    ]);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Selected 4 unlabeled clips');

    // 0-match no-op when only labeled unlocked clips and locked unlabeled clips exist
    useEditorStore.setState({
      tracks,
      clips: { labeledBlue: clips.labeledBlue, lockedUnlabeled: clips.lockedUnlabeled },
      selection: ['labeledBlue'],
      past: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().selectClipsWithoutColorLabel()).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['labeledBlue']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No unlocked unlabeled clips');
  });

  it('removeTextClips deletes unlocked text clips in a single undoable snapshot, protects locked tracks, updates selection & duration, and restores cleanly on undo/redo', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const cVideo = makeClip({ id: 'cVideo', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 12 });
    const cImage = makeClip({ id: 'cImage', trackId: 'v1', type: 'image', startOnTimeline: 12, duration: 6 });
    const cText1 = makeClip({ id: 'cText1', trackId: 'v1', type: 'text', sourceFileId: '', startOnTimeline: 18, duration: 8 });
    const cText2 = makeClip({ id: 'cText2', trackId: 'v1', type: 'text', sourceFileId: '', startOnTimeline: 30, duration: 15 });
    const cLockedText = makeClip({ id: 'cLockedText', trackId: 'v2', type: 'text', sourceFileId: '', startOnTimeline: 4, duration: 16 });

    // No-op when only locked track has a text clip
    useEditorStore.setState({
      tracks,
      clips: { cVideo, cImage, cLockedText },
      selection: ['cVideo'],
      duration: 20,
      past: [],
      future: [],
      liveAnnouncement: '',
    });
    expect(useEditorStore.getState().removeTextClips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toBe('No text clips to delete');
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cImage',
      'cLockedText',
      'cVideo',
    ]);

    // Delete 2 unlocked text clips in a single undoable snapshot
    useEditorStore.setState({
      tracks,
      clips: { cVideo, cImage, cText1, cText2, cLockedText },
      selection: ['cText1', 'cVideo', 'cText2'],
      duration: 45,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    const removed = useEditorStore.getState().removeTextClips();
    expect(removed).toBe(2);
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cImage',
      'cLockedText',
      'cVideo',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cVideo']);
    // Remaining max clip end is cLockedText (4 + 16 = 20)
    expect(useEditorStore.getState().duration).toBe(20);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().past[0].description).toBe('Delete 2 text clips');
    expect(useEditorStore.getState().liveAnnouncement).toBe('Deleted 2 text clips');

    // Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cImage',
      'cLockedText',
      'cText1',
      'cText2',
      'cVideo',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cText1', 'cVideo', 'cText2']);
    expect(useEditorStore.getState().duration).toBe(45);
    expect(useEditorStore.getState().future).toHaveLength(1);

    // Redo re-applies deletion, selection cleanup, and recalculated duration
    useEditorStore.getState().redo();
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cImage',
      'cLockedText',
      'cVideo',
    ]);
    expect(useEditorStore.getState().selection).toEqual(['cVideo']);
    expect(useEditorStore.getState().duration).toBe(20);
  });

  it('ToolBarOverflowMenu conditionally renders Wave 56 actions with accurate counts and triggers store actions + toasts', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 Locked', muted: false, locked: true, visible: true, height: 64 },
    ];

    const clips: Record<string, Clip> = {
      cShortUnlabeled: makeClip({ id: 'cShortUnlabeled', trackId: 'v1', startOnTimeline: 0, duration: 0.6 }),
      cLongLabeled: makeClip({ id: 'cLongLabeled', trackId: 'v1', startOnTimeline: 2, duration: 8, colorLabel: 'emerald' }),
      cTextShort: makeClip({ id: 'cTextShort', trackId: 'v1', type: 'text', sourceFileId: '', startOnTimeline: 10, duration: 1.0 }),
      cLockedTextShort: makeClip({ id: 'cLockedTextShort', trackId: 'v2', type: 'text', sourceFileId: '', startOnTimeline: 1, duration: 0.4 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['cLongLabeled'],
      duration: 11,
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

    const shortBtn = screen.getByText('Select Short Clips (≤1s) (2)');
    const unlabeledBtn = screen.getByText('Select Unlabeled Clips (2)');
    const deleteTextBtn = screen.getByText('Delete Text Clips (1)');

    act(() => {
      fireEvent.click(shortBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cShortUnlabeled', 'cTextShort']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 short clips (≤1s)');

    act(() => {
      fireEvent.click(unlabeledBtn);
    });
    expect(useEditorStore.getState().selection).toEqual(['cShortUnlabeled', 'cTextShort']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 unlabeled clips');

    act(() => {
      fireEvent.click(deleteTextBtn);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cLockedTextShort',
      'cLongLabeled',
      'cShortUnlabeled',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 text clip');
    expect(screen.queryByText(/Delete Text Clips/)).toBeNull();
  });

  it('RollingShutterFixTool and WebpMakerTool render 4 aria-pressed presets and polite role="status" live readouts', () => {
    const sampleFile = new File(['mock-video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:https://clipsafe.local/clip',
      name: 'clip.mp4',
      size: 1024 * 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. RollingShutterFixTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.RollingShutterFixTool} />
      </MemoryRouter>,
    );

    const rsPresets = [
      'Phone Panning (0.08, 12px)',
      'Action Cam Jello (0.14, 16px)',
      'Drone Prop Wobble (0.22, 24px)',
      'Heavy CMOS Skew (0.32, 32px)',
    ];
    for (const label of rsPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const droneBtn = screen.getByRole('button', { name: 'Drone Prop Wobble (0.22, 24px)' });
    fireEvent.click(droneBtn);
    expect(droneBtn.getAttribute('aria-pressed')).toBe('true');

    const rsStatus = screen.getByRole('status');
    expect(rsStatus.textContent).toContain('Rolling Shutter Fix');
    expect(rsStatus.textContent).toContain('0.22 edge warp correction');
    expect(rsStatus.textContent).toContain('24px wobble damping');
    unmount();

    // 2. WebpMakerTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={FORMAT_SOCIAL_CONFIGS.WebpMakerTool} />
      </MemoryRouter>,
    );

    const webpPresets = [
      'Tiny Sticker (320px, 12fps)',
      'Web Banner (640px, 15fps)',
      'Smooth Social (720px, 24fps)',
      'Single-Play Preview (480px, 10fps)',
    ];
    for (const label of webpPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const previewBtn = screen.getByRole('button', { name: 'Single-Play Preview (480px, 10fps)' });
    fireEvent.click(previewBtn);
    expect(previewBtn.getAttribute('aria-pressed')).toBe('true');

    const webpStatus = screen.getByRole('status');
    expect(webpStatus.textContent).toContain('Animated WebP');
    expect(webpStatus.textContent).toContain('480px wide');
    expect(webpStatus.textContent).toContain('10 fps');
    expect(webpStatus.textContent).toContain('75% quality');
    expect(webpStatus.textContent).toContain('Play once');
  });

  it('registers all 4 Wave 56 SEO guides without duplicates, reaches 404 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave56Slugs = [
      'select-short-and-unlabeled-clips-browser-video-editor',
      'delete-all-text-clips-browser-video-editor',
      'fix-rolling-shutter-jello-video-online-privately',
      'convert-video-to-animated-webp-online-privately',
    ];
    for (const slug of wave56Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(404);
    for (const slug of wave56Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/\b[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/\b[4-9]\d\d static SEO\/AEO routes/);
  });
});

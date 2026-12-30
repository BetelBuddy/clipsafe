import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { toast } from 'sonner';
import {
  DEFAULT_CLIP_TRANSFORM,
  isClipOverlappingAnother,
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

describe('Wave 58 (412 Routes): isClipOverlappingAnother, selectOverlappingClips, selectClipsWithDefaultTransform, removeAudioClips, ObjectBlur/OilPaint Presets & 412 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('isClipOverlappingAnother handles adjacent epsilon tolerance, true overlaps, different tracks, self-exclusion, and invalid durations', () => {
    const a = makeClip({ id: 'a', trackId: 'v1', startOnTimeline: 0, duration: 5 });
    const touching = makeClip({ id: 'touching', trackId: 'v1', startOnTimeline: 5, duration: 5 });
    const tinyTouch = makeClip({ id: 'tiny', trackId: 'v1', startOnTimeline: 4.996, duration: 5 });
    const overlap = makeClip({ id: 'overlap', trackId: 'v1', startOnTimeline: 4.9, duration: 5 });
    const otherTrack = makeClip({ id: 'otherTrack', trackId: 'v2', startOnTimeline: 1, duration: 3 });
    const zeroDur = makeClip({ id: 'zero', trackId: 'v1', startOnTimeline: 1, duration: 0 });
    const nanDur = makeClip({ id: 'nan', trackId: 'v1', startOnTimeline: 1, duration: Number.NaN });

    // Self-exclusion
    expect(isClipOverlappingAnother(a, [a])).toBe(false);
    // Adjacent touching clips & within 5ms epsilon
    expect(isClipOverlappingAnother(a, [a, touching])).toBe(false);
    expect(isClipOverlappingAnother(a, [a, tinyTouch])).toBe(false);
    // Different tracks do not overlap
    expect(isClipOverlappingAnother(a, [a, otherTrack])).toBe(false);
    // Invalid durations guarded safely
    expect(isClipOverlappingAnother(a, [a, zeroDur, nanDur])).toBe(false);
    expect(isClipOverlappingAnother(zeroDur, [a, zeroDur])).toBe(false);
    expect(isClipOverlappingAnother(nanDur, [a, nanDur])).toBe(false);
    // Overlap strictly greater than epsilon
    expect(isClipOverlappingAnother(a, [a, overlap])).toBe(true);
    expect(isClipOverlappingAnother(overlap, [a, overlap])).toBe(true);
    // Custom epsilon
    expect(isClipOverlappingAnother(a, [a, overlap], 0.2)).toBe(false);
    expect(isClipOverlappingAnother(a, [a, overlap], 0.05)).toBe(true);
  });

  it('selectOverlappingClips sorts deterministically by track/start/id, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      v2b: makeClip({ id: 'v2b', trackId: 'v2', startOnTimeline: 1, duration: 4 }),
      v2a: makeClip({ id: 'v2a', trackId: 'v2', startOnTimeline: 0, duration: 3 }),
      v1b: makeClip({ id: 'v1b', trackId: 'v1', startOnTimeline: 2, duration: 4 }),
      v1a: makeClip({ id: 'v1a', trackId: 'v1', startOnTimeline: 2, duration: 5 }),
      v1clean: makeClip({ id: 'v1clean', trackId: 'v1', startOnTimeline: 10, duration: 3 }),
      lockedA: makeClip({ id: 'lockedA', trackId: 'vLocked', startOnTimeline: 0, duration: 5 }),
      lockedB: makeClip({ id: 'lockedB', trackId: 'vLocked', startOnTimeline: 2, duration: 5 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1clean'], past: [], future: [] });

    const count = useEditorStore.getState().selectOverlappingClips();
    const state = useEditorStore.getState();
    expect(count).toBe(4);
    expect(state.selection).toEqual(['v1a', 'v1b', 'v2a', 'v2b']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 4 overlapping clips');

    // 0-match no-op when only locked track has overlaps
    useEditorStore.setState({
      clips: {
        v1clean: clips.v1clean,
        lockedA: clips.lockedA,
        lockedB: clips.lockedB,
      },
      selection: ['v1clean'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectOverlappingClips();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1clean']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked overlapping clips');
  });

  it('selectClipsWithDefaultTransform excludes modified transforms, skips locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'v2', label: 'V2', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V3 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      defV2: makeClip({ id: 'defV2', trackId: 'v2', startOnTimeline: 0, duration: 4 }),
      defV1Late: makeClip({ id: 'defV1Late', trackId: 'v1', startOnTimeline: 8, duration: 4 }),
      defV1Early: makeClip({ id: 'defV1Early', trackId: 'v1', startOnTimeline: 1, duration: 4 }),
      modPos: makeClip({ id: 'modPos', trackId: 'v1', startOnTimeline: 2, duration: 3, transform: { ...DEFAULT_CLIP_TRANSFORM, x: 20 } }),
      modScale: makeClip({ id: 'modScale', trackId: 'v1', startOnTimeline: 3, duration: 3, transform: { ...DEFAULT_CLIP_TRANSFORM, scale: 1.25 } }),
      modRot: makeClip({ id: 'modRot', trackId: 'v1', startOnTimeline: 4, duration: 3, transform: { ...DEFAULT_CLIP_TRANSFORM, rotation: 90 } }),
      modFlip: makeClip({ id: 'modFlip', trackId: 'v1', startOnTimeline: 5, duration: 3, transform: { ...DEFAULT_CLIP_TRANSFORM, flipH: true } }),
      modOpacity: makeClip({ id: 'modOpacity', trackId: 'v1', startOnTimeline: 6, duration: 3, opacity: 0.5 }),
      lockedDef: makeClip({ id: 'lockedDef', trackId: 'vLocked', startOnTimeline: 0, duration: 5 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['modPos'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithDefaultTransform();
    const state = useEditorStore.getState();
    expect(count).toBe(3);
    expect(state.selection).toEqual(['defV1Early', 'defV1Late', 'defV2']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 3 default-transform clips');

    // 0-match no-op
    useEditorStore.setState({
      clips: { modPos: clips.modPos, lockedDef: clips.lockedDef },
      selection: ['modPos'],
      past: [],
    });
    const zeroCount = useEditorStore.getState().selectClipsWithDefaultTransform();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['modPos']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips with default transform');
  });

  it('removeAudioClips deletes unlocked audio clips in a single undoable snapshot, preserves locked tracks, restores exact state on Undo/Redo, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aLocked', label: 'A2 Locked', type: 'audio', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      vid1: makeClip({ id: 'vid1', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 8 }),
      aud1: makeClip({ id: 'aud1', trackId: 'a1', type: 'audio', startOnTimeline: 2, duration: 12 }),
      aud2: makeClip({ id: 'aud2', trackId: 'a1', type: 'audio', startOnTimeline: 15, duration: 10 }),
      audLocked: makeClip({ id: 'audLocked', trackId: 'aLocked', type: 'audio', startOnTimeline: 0, duration: 6 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['vid1', 'aud1', 'aud2'],
      duration: 25,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeAudioClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['audLocked', 'vid1']);
    expect(afterDelete.selection).toEqual(['vid1']);
    expect(afterDelete.duration).toBe(10); // Math.max(10, 8)
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toContain('Deleted 2 audio clips');

    // Single Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual(['aud1', 'aud2', 'audLocked', 'vid1']);
    expect(afterUndo.selection).toEqual(['vid1', 'aud1', 'aud2']);
    expect(afterUndo.duration).toBe(25);
    expect(afterUndo.past).toHaveLength(0);

    // Redo reapplies deletion cleanly
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['audLocked', 'vid1']);
    expect(afterRedo.selection).toEqual(['vid1']);
    expect(afterRedo.duration).toBe(10);

    // 0-match no-op (only locked audio remains) does not push history
    const pastBeforeNoOp = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeAudioClips();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeNoOp);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No audio clips to delete');
  });

  it('ToolBarOverflowMenu conditionally renders and invokes Select Overlapping Clips, Select Default-Transform Clips, and Delete Audio Clips', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      ov1: makeClip({ id: 'ov1', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 5 }),
      ov2: makeClip({ id: 'ov2', trackId: 'v1', type: 'video', startOnTimeline: 3, duration: 5, opacity: 0.7 }),
      aud1: makeClip({ id: 'aud1', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 4 }),
    };

    useEditorStore.setState({ tracks, clips, selection: [], past: [], future: [] });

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

    const overlapItem = screen.getByRole('menuitem', { name: /Select Overlapping Clips \(2\)/i });
    const defaultTransformItem = screen.getByRole('menuitem', { name: /Select Default-Transform Clips \(2\)/i });
    const deleteAudioItem = screen.getByRole('menuitem', { name: /Delete Audio Clips \(1\)/i });

    expect(overlapItem).toBeTruthy();
    expect(defaultTransformItem).toBeTruthy();
    expect(deleteAudioItem).toBeTruthy();

    fireEvent.click(overlapItem);
    expect(useEditorStore.getState().selection).toEqual(['ov1', 'ov2']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 overlapping clips');

    fireEvent.click(defaultTransformItem);
    expect(useEditorStore.getState().selection).toEqual(['ov1', 'aud1']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 2 default-transform clips');

    fireEvent.click(deleteAudioItem);
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['ov1', 'ov2']);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 1 audio clip');

    // When all 3 counts become 0, none of the items render
    act(() => {
      useEditorStore.setState({
        clips: {
          onlyMod: makeClip({ id: 'onlyMod', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 5, opacity: 0.6 }),
        },
      });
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

    expect(screen.queryByRole('menuitem', { name: /Select Overlapping Clips/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Select Default-Transform Clips/i })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Delete Audio Clips/i })).toBeNull();
  });

  it('ObjectBlurTool and OilPaintTool render 4 curated aria-pressed presets and polite role="status" live readouts', () => {
    const mockFile = new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(mockFile, {
      url: 'blob:https://clipsafe.local/demo',
      name: 'demo.mp4',
      size: 1024,
      duration: 12,
      width: 1920,
      height: 1080,
    });

    // 1. ObjectBlurTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.ObjectBlurTool} />
      </MemoryRouter>,
    );

    const blurPresets = [
      'Center Face Blur',
      'License Plate Mosaic',
      'Top-Right Logo Blur',
      'Lower-Third Privacy Bar',
    ];
    for (const label of blurPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const plateBtn = screen.getByRole('button', { name: 'License Plate Mosaic' });
    fireEvent.click(plateBtn);
    expect(plateBtn.getAttribute('aria-pressed')).toBe('true');

    const blurStatus = screen.getByRole('status');
    expect(blurStatus.textContent).toContain('Region Privacy Blur');
    expect(blurStatus.textContent).toContain('Mosaic Pixelate');
    expect(blurStatus.textContent).toContain('30%, 65% (40%×20%)');
    expect(blurStatus.textContent).toContain('14px intensity');
    unmount();

    // 2. OilPaintTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.OilPaintTool} />
      </MemoryRouter>,
    );

    const oilPresets = [
      'Subtle Canvas Wash',
      'Classic Oil Portrait',
      'Impressionist Brush',
      'Heavy Impasto Bold',
    ];
    for (const label of oilPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const impastoBtn = screen.getByRole('button', { name: 'Heavy Impasto Bold' });
    fireEvent.click(impastoBtn);
    expect(impastoBtn.getAttribute('aria-pressed')).toBe('true');

    const oilStatus = screen.getByRole('status');
    expect(oilStatus.textContent).toContain('Oil Paint');
    expect(oilStatus.textContent).toContain('Heavy Impasto (Radius 10)');
    expect(oilStatus.textContent).toContain('Pigment 1.90×');
    expect(oilStatus.textContent).toContain('Brush Detail 2.6');
  });

  it('registers all 4 Wave 58 SEO guides without duplicates, reaches 412 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave58Slugs = [
      'select-overlapping-and-default-transform-clips-browser-video-editor',
      'delete-all-audio-clips-browser-video-editor',
      'blur-face-license-plate-region-video-online-privately',
      'turn-video-into-oil-painting-effect-online-privately',
    ];
    for (const slug of wave58Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(412);
    for (const slug of wave58Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    expect(llmsTxt).toMatch(/\b[4-9]\d\d prerendered routes/);
    expect(llmsFullTxt).toMatch(/\b[4-9]\d\d static SEO\/AEO routes/);
  });
});

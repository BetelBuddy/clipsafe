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
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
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

describe('Wave 65 (440 Routes): selectClipsWithAudio, selectClipsOnNonSoloTracks, removeLongClips, SmartCropAiTool/BlurBackgroundTool Presets & 440 Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selectClipsWithAudio selects unlocked audio-capable unmuted positive-volume clips in deterministic track/start/id order, skips text/image/muted/0-volume/locked clips, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a1', label: 'A1', type: 'audio', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      a1Audio: makeClip({ id: 'a1Audio', trackId: 'a1', type: 'audio', startOnTimeline: 0, volume: 0.8 }),
      v1AudibleB: makeClip({ id: 'v1AudibleB', trackId: 'v1', type: 'video', startOnTimeline: 4, volume: 1 }),
      v1AudibleA: makeClip({ id: 'v1AudibleA', trackId: 'v1', type: 'video', startOnTimeline: 4, volume: 1 }),
      v1Early: makeClip({ id: 'v1Early', trackId: 'v1', type: 'video', startOnTimeline: 1, volume: 0.5 }),
      v1Muted: makeClip({ id: 'v1Muted', trackId: 'v1', type: 'video', startOnTimeline: 2, muted: true, volume: 1 }),
      v1ZeroVol: makeClip({ id: 'v1ZeroVol', trackId: 'v1', type: 'video', startOnTimeline: 3, volume: 0 }),
      v1Text: makeClip({ id: 'v1Text', trackId: 'v1', type: 'text', startOnTimeline: 0, volume: 1 }),
      v1Image: makeClip({ id: 'v1Image', trackId: 'v1', type: 'image', startOnTimeline: 0, volume: 1 }),
      lockedAudible: makeClip({ id: 'lockedAudible', trackId: 'vLocked', type: 'video', startOnTimeline: 0, volume: 1 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['v1Text'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsWithAudio();
    const state = useEditorStore.getState();
    expect(count).toBe(4);
    expect(state.selection).toEqual(['v1Early', 'v1AudibleA', 'v1AudibleB', 'a1Audio']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 4 clips with audio');

    // No-op when only silent/text/image/locked clips remain
    useEditorStore.setState({
      clips: {
        v1Muted: clips.v1Muted,
        v1ZeroVol: clips.v1ZeroVol,
        v1Text: clips.v1Text,
        v1Image: clips.v1Image,
        lockedAudible: clips.lockedAudible,
      },
      selection: ['v1Text'],
      past: [],
    });

    const zeroCount = useEditorStore.getState().selectClipsWithAudio();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['v1Text']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips with audio');
  });

  it('selectClipsOnNonSoloTracks selects unlocked clips on non-solo tracks in deterministic track/start/id order, skips solo & locked tracks, pushes no history, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aSolo', label: 'A1 Solo', type: 'audio', muted: false, solo: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'a2', label: 'A2', type: 'audio', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      a2Clip: makeClip({ id: 'a2Clip', trackId: 'a2', type: 'audio', startOnTimeline: 0 }),
      v1ClipB: makeClip({ id: 'v1ClipB', trackId: 'v1', startOnTimeline: 5 }),
      v1ClipA: makeClip({ id: 'v1ClipA', trackId: 'v1', startOnTimeline: 5 }),
      v1Early: makeClip({ id: 'v1Early', trackId: 'v1', startOnTimeline: 1 }),
      soloTrackClip: makeClip({ id: 'soloTrackClip', trackId: 'aSolo', type: 'audio', startOnTimeline: 0 }),
      lockedNonSoloClip: makeClip({ id: 'lockedNonSoloClip', trackId: 'vLocked', startOnTimeline: 0 }),
    };

    useEditorStore.setState({ tracks, clips, selection: ['soloTrackClip'], past: [], future: [] });

    const count = useEditorStore.getState().selectClipsOnNonSoloTracks();
    const state = useEditorStore.getState();
    expect(count).toBe(4);
    expect(state.selection).toEqual(['v1Early', 'v1ClipA', 'v1ClipB', 'a2Clip']);
    expect(state.past).toHaveLength(0);
    expect(state.liveAnnouncement).toContain('Selected 4 clips on non-solo tracks');

    // No-op when all unlocked tracks are soloed (or non-solo tracks are locked)
    useEditorStore.setState({
      tracks: [
        { id: 'aSolo', label: 'A1 Solo', type: 'audio', muted: false, solo: true, locked: false, visible: true, volume: 1, height: 64 },
        { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
      ],
      clips: {
        soloTrackClip: clips.soloTrackClip,
        lockedNonSoloClip: clips.lockedNonSoloClip,
      },
      selection: ['soloTrackClip'],
      past: [],
    });

    const zeroCount = useEditorStore.getState().selectClipsOnNonSoloTracks();
    expect(zeroCount).toBe(0);
    expect(useEditorStore.getState().selection).toEqual(['soloTrackClip']);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked clips on non-solo tracks');
  });

  it('removeLongClips removes unlocked long clips (>=10s), protects locked tracks, cleans selection, recalculates duration, supports single-snapshot Undo/Redo, and no-ops when unmatched', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      shortClip: makeClip({ id: 'shortClip', trackId: 'v1', startOnTimeline: 0, duration: 5 }),
      longA: makeClip({ id: 'longA', trackId: 'v1', startOnTimeline: 6, duration: 10 }),
      longTail: makeClip({ id: 'longTail', trackId: 'v1', startOnTimeline: 20, duration: 15 }),
      lockedLong: makeClip({ id: 'lockedLong', trackId: 'vLocked', startOnTimeline: 2, duration: 12 }),
    };

    useEditorStore.setState({
      tracks,
      clips,
      selection: ['shortClip', 'longA', 'longTail'],
      duration: 35,
      past: [],
      future: [],
    });

    const removed = useEditorStore.getState().removeLongClips();
    const afterDelete = useEditorStore.getState();
    expect(removed).toBe(2);
    expect(Object.keys(afterDelete.clips).sort()).toEqual(['lockedLong', 'shortClip']);
    expect(afterDelete.selection).toEqual(['shortClip']);
    expect(afterDelete.duration).toBe(14);
    expect(afterDelete.past).toHaveLength(1);
    expect(afterDelete.liveAnnouncement).toContain('Deleted 2 long clips (≥10s)');

    // Single-step Undo restores exact clips, selection, and duration
    useEditorStore.getState().undo();
    const afterUndo = useEditorStore.getState();
    expect(Object.keys(afterUndo.clips).sort()).toEqual(['lockedLong', 'longA', 'longTail', 'shortClip']);
    expect(afterUndo.selection).toEqual(['shortClip', 'longA', 'longTail']);
    expect(afterUndo.duration).toBe(35);

    // Single-step Redo reapplies exact deletion
    useEditorStore.getState().redo();
    const afterRedo = useEditorStore.getState();
    expect(Object.keys(afterRedo.clips).sort()).toEqual(['lockedLong', 'shortClip']);
    expect(afterRedo.selection).toEqual(['shortClip']);
    expect(afterRedo.duration).toBe(14);

    // Calling removeLongClips again when only lockedLong & shortClip remain is a 0-match no-op without pushing history
    const pastBeforeNoop = useEditorStore.getState().past.length;
    const zeroRemoved = useEditorStore.getState().removeLongClips();
    expect(zeroRemoved).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeNoop);
    expect(useEditorStore.getState().liveAnnouncement).toContain('No unlocked long clips (≥10s) to delete');
  });

  it('wires Select Clips With Audio (N), Select Non-Solo Track Clips (N), and Delete Long Clips (≥10s) (N) conditionally in ToolBarOverflowMenu with toast feedback', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'aSolo', label: 'A1 Solo', type: 'audio', muted: false, solo: true, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      cAudioShort: makeClip({ id: 'cAudioShort', trackId: 'v1', type: 'video', startOnTimeline: 0, duration: 4, volume: 1 }),
      cAudioLong: makeClip({ id: 'cAudioLong', trackId: 'v1', type: 'video', startOnTimeline: 5, duration: 12, volume: 1 }),
      cSilentText: makeClip({ id: 'cSilentText', trackId: 'v1', type: 'text', startOnTimeline: 1, duration: 3, volume: 1 }),
      cSoloLong: makeClip({ id: 'cSoloLong', trackId: 'aSolo', type: 'audio', startOnTimeline: 0, duration: 14, volume: 1 }),
      cLockedLong: makeClip({ id: 'cLockedLong', trackId: 'vLocked', type: 'video', startOnTimeline: 0, duration: 20, volume: 1 }),
    };
    useEditorStore.setState({ tracks, clips, selection: [] });

    const noop = () => {};
    render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowHistoryModal={noop}
            onShowSettingsModal={noop}
            onShowResetConfirm={noop}
            onShowShortcuts={noop}
            onShowTimelineSearch={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const withAudioItem = screen.getByRole('menuitem', { name: /Select Clips With Audio \(3\)/i });
    const nonSoloItem = screen.getByRole('menuitem', { name: /Select Non-Solo Track Clips \(3\)/i });
    const deleteLongItem = screen.getByRole('menuitem', { name: /Delete Long Clips \(≥10s\) \(2\)/i });

    act(() => {
      fireEvent.click(withAudioItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cAudioShort', 'cAudioLong', 'cSoloLong']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 3 clips with audio');

    act(() => {
      fireEvent.click(nonSoloItem);
    });
    expect(useEditorStore.getState().selection).toEqual(['cAudioShort', 'cSilentText', 'cAudioLong']);
    expect(toastSpy).toHaveBeenCalledWith('Selected 3 clips on non-solo tracks');

    act(() => {
      fireEvent.click(deleteLongItem);
    });
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual([
      'cAudioShort',
      'cLockedLong',
      'cSilentText',
    ]);
    expect(toastSpy).toHaveBeenCalledWith('Deleted 2 long clips (≥10s)');

    // Delete Long Clips item disappears when 0 unlocked long clips remain
    expect(screen.queryByRole('menuitem', { name: /Delete Long Clips \(≥10s\)/i })).toBeNull();
  });

  it('renders 4 curated aria-pressed presets and polite role="status" live readouts for SmartCropAiTool and BlurBackgroundTool', () => {
    const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/sample',
      name: 'sample.mp4',
      size: 2_000_000,
      duration: 12,
      width: 1280,
      height: 720,
    });

    // 1. SmartCropAiTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={STABILIZE_AI_CONFIGS.SmartCropAiTool} />
      </MemoryRouter>,
    );

    const cropPresets = [
      'TikTok / Reels 9:16 Center',
      'Square Feed 1:1 Center',
      'Instagram 4:5 Portrait',
      'Vertical 9:16 Left Subject',
    ];
    for (const label of cropPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const leftSubjectBtn = screen.getByRole('button', { name: 'Vertical 9:16 Left Subject' });
    fireEvent.click(leftSubjectBtn);
    expect(leftSubjectBtn.getAttribute('aria-pressed')).toBe('true');

    const cropStatus = screen.getByRole('status');
    expect(cropStatus.textContent).toContain('Center Aspect Crop');
    expect(cropStatus.textContent).toContain('9:16 Vertical (TikTok / Reels)');
    expect(cropStatus.textContent).toContain('Focus 30% (Left Third)');
    expect(cropStatus.textContent).toContain('Quality CRF 19');
    unmount();

    // 2. BlurBackgroundTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={TEXT_CAPTIONS_CONFIGS.BlurBackgroundTool} />
      </MemoryRouter>,
    );

    const blurPresets = [
      'YouTube 16:9 Soft Blur',
      'YouTube 16:9 Heavy Bokeh',
      'TikTok / Reels 9:16 Fill',
      'Square 1:1 Social Pad',
    ];
    for (const label of blurPresets) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const bokehBtn = screen.getByRole('button', { name: 'YouTube 16:9 Heavy Bokeh' });
    fireEvent.click(bokehBtn);
    expect(bokehBtn.getAttribute('aria-pressed')).toBe('true');

    const blurStatus = screen.getByRole('status');
    expect(blurStatus.textContent).toContain('Blurred Background Fill');
    expect(blurStatus.textContent).toContain('1920×1080 (Landscape 16:9)');
    expect(blurStatus.textContent).toContain('36px (Heavy Bokeh)');
    expect(blurStatus.textContent).toContain('Dim -25%');
    expect(blurStatus.textContent).toContain('Quality CRF 19');
  });

  it('registers all 4 Wave 65 SEO guides without duplicates, reaches 440 routes, and updates llms.txt & llms-full.txt', () => {
    const slugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    const wave65Slugs = [
      'select-clips-with-audio-and-non-solo-tracks-browser-editor',
      'delete-long-clips-over-10-seconds-browser-video-editor',
      'add-blurred-background-fill-vertical-to-landscape-video-privately',
      'center-aspect-crop-video-9-16-1-1-4-5-online-privately',
    ];
    for (const slug of wave65Slugs) {
      expect(slugs).toContain(slug);
    }

    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8');
    const locMatches = sitemap.match(/<loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(440);
    for (const slug of wave65Slugs) {
      expect(sitemap).toContain(`/guides/${slug}</loc>`);
    }

    const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
    const prerenderMatch = llmsTxt.match(/(\d+)\s+prerendered routes/);
    const staticMatch = llmsFullTxt.match(/(\d+)\s+static SEO\/AEO routes/);
    expect(Number(prerenderMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(440);
    expect(Number(staticMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(440);
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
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
    ...overrides,
  };
}

describe('Wave 34: moveClipToPlayhead, clearClipFilters, unlockAllTracks/showAllTracks, Sharpen/Vignette Presets & 316 SEO Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('moveClipToPlayhead moves clip to rounded playhead with single-step undo/redo, guards locked tracks, and no-ops when already at playhead', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Intro', startOnTimeline: 2, duration: 8 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', label: 'Locked Clip', startOnTimeline: 1, duration: 6 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], playhead: 25.3456, fps: 30, past: [], future: [], liveAnnouncement: '' });

    // Normal move
    expect(useEditorStore.getState().moveClipToPlayhead('c1')).toBe(true);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(25.346);
    expect(useEditorStore.getState().duration).toBeGreaterThanOrEqual(25.346 + 8 + 10);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Moved Intro to ');

    // No-op when already at playhead
    expect(useEditorStore.getState().moveClipToPlayhead('c1')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo / Redo
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(2);
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(25.346);

    // Locked-track guard
    expect(useEditorStore.getState().moveClipToPlayhead('cLocked')).toBe(false);
    expect(useEditorStore.getState().clips.cLocked.startOnTimeline).toBe(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('locked');
  });

  it('clearClipFilters clears filters in a single undo snapshot, guards locked tracks, and no-ops when empty', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const sampleFilters = [
      { id: 'f1', type: 'blur', label: 'Blur', params: { intensity: 5 } },
      { id: 'f2', type: 'vignette', label: 'Vignette', params: { intensity: 0.5 } },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Hero', filters: sampleFilters }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', label: 'Locked', filters: sampleFilters }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [], liveAnnouncement: '' });

    // Clears all filters in one snapshot
    expect(useEditorStore.getState().clearClipFilters('c1')).toBe(true);
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(0);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Cleared 2 filters from Hero');

    // No-op when empty
    expect(useEditorStore.getState().clearClipFilters('c1')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo / Redo
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(2);
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(0);

    // Locked-track guard
    expect(useEditorStore.getState().clearClipFilters('cLocked')).toBe(false);
    expect(useEditorStore.getState().clips.cLocked.filters).toHaveLength(2);
    expect(useEditorStore.getState().liveAnnouncement).toContain('locked');
  });

  it('PropertiesPanel renders Move to Playhead and conditional Clear All Filters buttons with disabled guards', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({
        id: 'c1',
        trackId: 'v1',
        startOnTimeline: 0,
        duration: 10,
        filters: [{ id: 'f1', type: 'sharpen', label: 'Sharpen', params: { intensity: 2 } }],
      }),
      cLocked: makeClip({
        id: 'cLocked',
        trackId: 'v2',
        startOnTimeline: 0,
        duration: 10,
        filters: [{ id: 'f2', type: 'blur', label: 'Blur', params: { intensity: 4 } }],
      }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], playhead: 0, past: [], future: [] });

    const { rerender } = render(<PropertiesPanel />);

    // Already at playhead -> Move to Playhead disabled
    const moveBtn = screen.getByTestId('move-to-playhead-btn') as HTMLButtonElement;
    expect(moveBtn.disabled).toBe(true);

    // Move playhead -> Move to Playhead becomes enabled and works on click
    act(() => {
      useEditorStore.getState().setPlayhead(7.5);
    });
    expect(moveBtn.disabled).toBe(false);
    fireEvent.click(moveBtn);
    expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(7.5);

    // Clear All Filters is shown when filters > 0 and clears them
    const clearBtn = screen.getByTestId('clear-all-filters-btn') as HTMLButtonElement;
    expect(clearBtn.disabled).toBe(false);
    fireEvent.click(clearBtn);
    expect(useEditorStore.getState().clips.c1.filters).toHaveLength(0);
    expect(screen.queryByTestId('clear-all-filters-btn')).toBeNull();

    // Locked track disables both buttons
    act(() => {
      useEditorStore.setState({ selection: ['cLocked'], playhead: 5 });
    });
    rerender(<PropertiesPanel />);
    expect((screen.getByTestId('move-to-playhead-btn') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('clear-all-filters-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('unlockAllTracks & showAllTracks record single-step undo/redo, no-op when clean, and render conditionally in ToolBarOverflowMenu', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: true, visible: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2', muted: false, locked: true, visible: true, height: 64 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: false, height: 48 },
    ];
    useEditorStore.setState({ tracks, past: [], future: [], liveAnnouncement: '' });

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

    // Both conditional menu items should be visible
    expect(screen.getByText('Unlock All Tracks')).toBeTruthy();
    expect(screen.getByText('Show All Tracks')).toBeTruthy();

    // Unlock all tracks (single undo snapshot)
    act(() => {
      expect(useEditorStore.getState().unlockAllTracks()).toBe(2);
    });
    expect(useEditorStore.getState().tracks.every((t) => !t.locked)).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Unlocked 2 tracks');
    expect(useEditorStore.getState().unlockAllTracks()).toBe(0);

    // Show all tracks (single undo snapshot)
    act(() => {
      expect(useEditorStore.getState().showAllTracks()).toBe(2);
    });
    expect(useEditorStore.getState().tracks.every((t) => t.visible !== false)).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Shown 2 hidden tracks');
    expect(useEditorStore.getState().showAllTracks()).toBe(0);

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

    // Conditional menu items hide once all tracks are unlocked & visible
    expect(screen.queryByText('Unlock All Tracks')).toBeNull();
    expect(screen.queryByText('Show All Tracks')).toBeNull();

    // Undo restores hidden tracks, second undo restores locked tracks
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().tracks.filter((t) => t.visible === false)).toHaveLength(2);
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().tracks.filter((t) => t.locked)).toHaveLength(2);
  });

  it('SharpenTool and VignetteTool render 4 accessible aria-pressed presets and polite role="status" live status readouts', () => {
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

    // SharpenTool
    const sharpenConfig = COLOR_FILTERS_CONFIGS.SharpenTool;
    expect(sharpenConfig.presets).toHaveLength(4);
    expect(typeof sharpenConfig.getLiveStatus).toBe('function');

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={sharpenConfig} />
      </MemoryRouter>,
    );

    const sharpenLabels = ['Subtle Clarity', 'Crisp Web', 'Punchy', 'Ultra Detail'];
    for (const label of sharpenLabels) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const sharpenStatus = screen.getByTestId('tool-live-status');
    expect(sharpenStatus.getAttribute('role')).toBe('status');

    const punchyBtn = screen.getByRole('button', { name: 'Punchy' });
    fireEvent.click(punchyBtn);
    expect(punchyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(sharpenStatus.textContent).toContain('Unsharp Mask · Amount: 1.8 · Kernel: 5×5 (Punchy)');

    unmount();

    // VignetteTool
    const vignetteConfig = COLOR_FILTERS_CONFIGS.VignetteTool;
    expect(vignetteConfig.presets).toHaveLength(4);
    expect(typeof vignetteConfig.getLiveStatus).toBe('function');

    render(
      <MemoryRouter>
        <GenericFilterTool config={vignetteConfig} />
      </MemoryRouter>,
    );

    const vignetteLabels = ['Subtle Film', 'Cinema Focus', 'Dramatic', 'Bright Halo'];
    for (const label of vignetteLabels) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const vignetteStatus = screen.getByTestId('tool-live-status');
    expect(vignetteStatus.getAttribute('role')).toBe('status');

    const haloBtn = screen.getByRole('button', { name: 'Bright Halo' });
    fireEvent.click(haloBtn);
    expect(haloBtn.getAttribute('aria-pressed')).toBe('true');
    expect(vignetteStatus.textContent).toContain('Brighten Edges · Strength: 0.50 rad (Bright Halo)');
  });

  it('registers 4 new non-duplicate Wave 34 SEO guides and reaches 316 URLs in public/sitemap.xml', () => {
    const wave34Slugs = [
      'sharpen-blurry-video-online-privately-in-browser',
      'add-cinematic-vignette-to-video-privately-offline',
      'snap-and-align-video-clips-to-playhead-in-browser',
      'organize-multi-track-timeline-with-locked-and-hidden-tracks',
    ];
    const allSlugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);
    for (const slug of wave34Slugs) {
      expect(allSlugs).toContain(slug);
      const jsonPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(jsonPath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(316);
    for (const slug of wave34Slugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
  });
});

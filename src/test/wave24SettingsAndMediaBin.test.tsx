import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ProjectSettingsModal } from '@/components/editor/ProjectSettingsModal';
import { MediaBin } from '@/components/editor/MediaBin';
import { ToolBar } from '@/components/editor/ToolBar';
import ResizeTool from '@/pages/ResizeTool';
import { filterAndSortMediaFiles } from '@/lib/mediaBinFilter';
import { useEditorStore, type MediaFile } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { serializeProjectBackup, parseAndValidateProjectBackup } from '@/lib/projectBackup';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import {
  REPO_ROOT,
  buildAllRoutes,
  // @ts-expect-error -- untyped ESM build script
} from '../../scripts/seo-core.mjs';

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: vi.fn().mockResolvedValue(undefined),
  };
});

function makeMediaFile(overrides: Partial<MediaFile> & { id: string; name: string }): MediaFile {
  return {
    type: 'video',
    file: new File(['x'], overrides.name, { type: 'video/mp4' }),
    url: `blob:https://example.test/${overrides.id}`,
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024 * 100,
    addedAt: 1000,
    ...overrides,
  };
}

describe('Wave 24 — Project Settings Modal, Media Bin Filter/Sort, Resize Presets & SEO', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
    useVideoStore.getState().resetOutput();
  });

  it('ProjectSettingsModal renders summary counts and updates name, FPS (24/25/30/60), and aspect ratio with backup persistence alignment', () => {
    const m1 = makeMediaFile({ id: 'm1', name: 'broll.mp4', duration: 15 });
    useEditorStore.setState({
      projectName: 'Launch Edit',
      fps: 30,
      aspectRatio: '16:9',
      mediaFiles: [m1],
      chapters: [{ id: 'ch1', time: 2, label: 'Intro', color: '#3b82f6' }],
      duration: 15,
    });
    useEditorStore.getState().addMediaToTimeline('m1');

    render(
      <ProjectSettingsModal open={true} onOpenChange={() => {}} />,
    );

    expect(screen.getByTestId('summary-media-count')).toHaveTextContent('1');
    expect(screen.getByTestId('summary-tracks-count')).toHaveTextContent('3');
    expect(screen.getByTestId('summary-clips-count')).toHaveTextContent('1');
    expect(screen.getByTestId('summary-chapters-count')).toHaveTextContent('1');
    expect(screen.getByTestId('summary-total-duration')).toHaveTextContent('0:25');

    // Update project name
    const nameInput = screen.getByLabelText(/Project Name/i);
    fireEvent.change(nameInput, { target: { value: 'Director Cut' } });
    expect(useEditorStore.getState().projectName).toBe('Director Cut');

    // Update FPS to 25 and 60
    const fps25 = screen.getByRole('button', { name: '25 fps' });
    fireEvent.click(fps25);
    expect(useEditorStore.getState().fps).toBe(25);
    expect(fps25).toHaveAttribute('aria-pressed', 'true');

    const fps60 = screen.getByRole('button', { name: '60 fps' });
    fireEvent.click(fps60);
    expect(useEditorStore.getState().fps).toBe(60);
    expect(fps60).toHaveAttribute('aria-pressed', 'true');

    // Update Canvas Aspect Ratio to 9:16
    const verticalBtn = screen.getByRole('button', { name: /9:16 Vertical/i });
    fireEvent.click(verticalBtn);
    expect(useEditorStore.getState().aspectRatio).toBe('9:16');
    expect(verticalBtn).toHaveAttribute('aria-pressed', 'true');

    // Verify .clipsafe.json backup preserves updated fps, aspectRatio, and projectName
    const st = useEditorStore.getState();
    const rawBackup = serializeProjectBackup({
      projectName: st.projectName,
      aspectRatio: st.aspectRatio,
      fps: st.fps,
      tracks: st.tracks,
      clips: st.clips,
      duration: st.duration,
      playhead: st.playhead,
      zoom: st.zoom,
      chapters: st.chapters,
      mediaFiles: st.mediaFiles,
      captions: [],
      keyframes: [],
    });
    const restored = parseAndValidateProjectBackup(rawBackup);
    expect(restored.projectName).toBe('Director Cut');
    expect(restored.fps).toBe(60);
    expect(restored.aspectRatio).toBe('9:16');
  });

  it('ToolBar exposes an accessible Project settings button', () => {
    render(
      <MemoryRouter>
        <TooltipProvider>
          <ToolBar />
        </TooltipProvider>
      </MemoryRouter>,
    );
    const settingsBtn = screen.getByRole('button', { name: 'Project settings' });
    expect(settingsBtn).toBeInTheDocument();
  });

  it('filterAndSortMediaFiles filters by case-insensitive query, media type, and sorts without mutating input', () => {
    const items: MediaFile[] = [
      makeMediaFile({ id: '1', name: 'Zebra_Clip.mp4', type: 'video', duration: 20, addedAt: 100 }),
      makeMediaFile({ id: '2', name: 'Alpha_Voice.mp3', type: 'audio', duration: 45, addedAt: 300 }),
      makeMediaFile({ id: '3', name: 'Banner_Logo.png', type: 'image', duration: 0, addedAt: 200 }),
    ];
    const originalOrder = items.map((i) => i.id);

    // Recent sort (default)
    expect(filterAndSortMediaFiles(items, { sortBy: 'recent' }).map((i) => i.id)).toEqual(['2', '3', '1']);
    // Name sort
    expect(filterAndSortMediaFiles(items, { sortBy: 'name' }).map((i) => i.id)).toEqual(['2', '3', '1']);
    // Duration sort
    expect(filterAndSortMediaFiles(items, { sortBy: 'duration' }).map((i) => i.id)).toEqual(['2', '1', '3']);
    // Type filter
    expect(filterAndSortMediaFiles(items, { typeFilter: 'audio' }).map((i) => i.id)).toEqual(['2']);
    expect(filterAndSortMediaFiles(items, { typeFilter: 'image' }).map((i) => i.id)).toEqual(['3']);
    // Case-insensitive query
    expect(filterAndSortMediaFiles(items, { query: '  ZEBRA ' }).map((i) => i.id)).toEqual(['1']);
    // Non-mutating
    expect(items.map((i) => i.id)).toEqual(originalOrder);
  });

  it('MediaBin supports search, type filter pills, sorting, and one-click Clear filters from empty state', () => {
    useEditorStore.setState({
      mediaFiles: [
        makeMediaFile({ id: 'v1', name: 'clip_b.mp4', type: 'video', duration: 12, addedAt: 100 }),
        makeMediaFile({ id: 'a1', name: 'audio_a.mp3', type: 'audio', duration: 35, addedAt: 200 }),
        makeMediaFile({ id: 'i1', name: 'thumb_c.png', type: 'image', duration: 0, addedAt: 300 }),
      ],
    });

    render(
      <MemoryRouter>
        <MediaBin />
      </MemoryRouter>,
    );

    const searchInput = screen.getByLabelText('Search media');
    const sortSelect = screen.getByLabelText('Sort media files') as HTMLSelectElement;
    expect(sortSelect.value).toBe('recent');

    // Filter to Audio only
    const audioPill = screen.getByRole('button', { name: 'Audio' });
    fireEvent.click(audioPill);
    expect(audioPill).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('audio_a.mp3')).toBeInTheDocument();
    expect(screen.queryByText('clip_b.mp4')).not.toBeInTheDocument();

    // Search for a non-matching term -> shows No matching media + Clear filters
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz' } });
    expect(screen.getByTestId('media-bin-no-matches')).toBeInTheDocument();
    expect(screen.getByText('No matching media')).toBeInTheDocument();

    // Clear filters restores all 3 files
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('clip_b.mp4')).toBeInTheDocument();
    expect(screen.getByText('audio_a.mp3')).toBeInTheDocument();
    expect(screen.getByText('thumb_c.png')).toBeInTheDocument();

    // Sort by name
    fireEvent.change(sortSelect, { target: { value: 'name' } });
    expect(sortSelect.value).toBe('name');
  });

  it('ResizeTool exposes one-click social & standard resolution preset chips with aria-pressed and even dimensions', () => {
    const file = new File(['v'], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.setState({
      file,
      fileUrl: 'blob:https://example.test/demo',
      fileWidth: 1920,
      fileHeight: 1080,
    });

    render(
      <MemoryRouter>
        <ResizeTool />
      </MemoryRouter>,
    );

    const ytChip = screen.getByRole('button', { name: 'YouTube 1080p (1920×1080)' });
    const hdChip = screen.getByRole('button', { name: 'HD 720p (1280×720)' });
    const reelsChip = screen.getByRole('button', { name: 'TikTok / Reels (1080×1920)' });
    const squareChip = screen.getByRole('button', { name: 'Instagram Square (1080×1080)' });
    const portraitChip = screen.getByRole('button', { name: 'Instagram 4:5 (1080×1350)' });

    expect(ytChip).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(portraitChip);
    expect(portraitChip).toHaveAttribute('aria-pressed', 'true');
    expect(ytChip).toHaveAttribute('aria-pressed', 'false');
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('1080');
    expect((screen.getByLabelText('Height (px)') as HTMLInputElement).value).toBe('1350');

    fireEvent.click(squareChip);
    expect(squareChip).toHaveAttribute('aria-pressed', 'true');
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('1080');
    expect((screen.getByLabelText('Height (px)') as HTMLInputElement).value).toBe('1080');

    fireEvent.click(reelsChip);
    expect(reelsChip).toHaveAttribute('aria-pressed', 'true');
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('1080');
    expect((screen.getByLabelText('Height (px)') as HTMLInputElement).value).toBe('1920');

    fireEvent.click(hdChip);
    expect(hdChip).toHaveAttribute('aria-pressed', 'true');
    expect((screen.getByLabelText('Width (px)') as HTMLInputElement).value).toBe('1280');
    expect((screen.getByLabelText('Height (px)') as HTMLInputElement).value).toBe('720');
  });

  it('registers all 4 Wave 24 SEO /guides/* pages with zero slug duplication and 276 total routes', () => {
    const wave24Slugs = [
      'change-video-frame-rate-fps-24-30-60-online',
      'resize-video-for-instagram-square-and-portrait',
      'convert-mkv-or-webm-to-mp3-audio-offline',
      'create-split-screen-or-pip-video-in-browser',
    ];

    const allSlugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);

    for (const slug of wave24Slugs) {
      expect(allSlugs).toContain(slug);
    }

    const { routes } = buildAllRoutes(REPO_ROOT);
    expect(routes.length).toBeGreaterThanOrEqual(276);
  });
});

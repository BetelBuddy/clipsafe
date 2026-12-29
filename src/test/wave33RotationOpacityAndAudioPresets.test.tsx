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
import AudioTool from '@/pages/AudioTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { formatTimecode } from '@/lib/formatBytes';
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

describe('Wave 33: Quick Rotation & Opacity Presets, Track Volume Reset & Copy Timecode, Audio Presets & 312 SEO Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('PropertiesPanel renders accessible aria-pressed Quick Rotation (0°/90°/180°/270°) and Quick Opacity (25%/50%/75%/100%) presets with single-step undo and locked-track protection', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', startOnTimeline: 0, duration: 10 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [] });

    const { rerender } = render(<PropertiesPanel />);

    // Rotation presets
    const rot0 = screen.getByTestId('rotation-preset-0');
    const rot90 = screen.getByTestId('rotation-preset-90');
    const rot180 = screen.getByTestId('rotation-preset-180');
    const rot270 = screen.getByTestId('rotation-preset-270');

    expect(rot0.textContent).toBe('0°');
    expect(rot90.textContent).toBe('90°');
    expect(rot180.textContent).toBe('180°');
    expect(rot270.textContent).toBe('270°');
    expect(rot0.getAttribute('aria-pressed')).toBe('true');
    expect(rot90.getAttribute('aria-pressed')).toBe('false');

    // Click 90° -> single undoable snapshot
    fireEvent.click(rot90);
    expect(useEditorStore.getState().clips.c1.transform?.rotation).toBe(90);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(screen.getByTestId('rotation-preset-90').getAttribute('aria-pressed')).toBe('true');

    // Click 270° -> single undoable snapshot
    fireEvent.click(rot270);
    expect(useEditorStore.getState().clips.c1.transform?.rotation).toBe(270);
    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(screen.getByTestId('rotation-preset-270').getAttribute('aria-pressed')).toBe('true');

    // Undo restores 90°
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.transform?.rotation).toBe(90);

    // Opacity presets
    const op25 = screen.getByTestId('opacity-preset-25');
    const op50 = screen.getByTestId('opacity-preset-50');
    const op75 = screen.getByTestId('opacity-preset-75');
    const op100 = screen.getByTestId('opacity-preset-100');

    expect(op25.textContent).toBe('25%');
    expect(op50.textContent).toBe('50%');
    expect(op75.textContent).toBe('75%');
    expect(op100.textContent).toBe('100%');
    expect(op100.getAttribute('aria-pressed')).toBe('true');

    const pastBeforeOpacity = useEditorStore.getState().past.length;
    fireEvent.click(op50);
    expect(useEditorStore.getState().clips.c1.opacity).toBeCloseTo(0.5, 3);
    expect(useEditorStore.getState().past).toHaveLength(pastBeforeOpacity + 1);
    expect(screen.getByTestId('opacity-preset-50').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(op25);
    expect(useEditorStore.getState().clips.c1.opacity).toBeCloseTo(0.25, 3);

    // Single undo restores 50%
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.opacity).toBeCloseTo(0.5, 3);

    // Locked track disables rotation and opacity presets
    act(() => {
      useEditorStore.setState({ selection: ['cLocked'] });
    });
    rerender(<PropertiesPanel />);
    expect((screen.getByTestId('rotation-preset-90') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('opacity-preset-50') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('rotation-preset-90'));
    fireEvent.click(screen.getByTestId('opacity-preset-50'));
    expect(useEditorStore.getState().clips.cLocked.transform?.rotation ?? 0).toBe(0);
    expect(useEditorStore.getState().clips.cLocked.opacity ?? 1).toBe(1);
  });

  it('resetAllTrackVolumes resets non-default track volumes in a single undo snapshot, no-ops when clean, and announces politely', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64, volume: 0.5 },
      { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48, volume: 1.5 },
      { id: 'a2', type: 'audio', label: 'A2', muted: false, locked: false, height: 48, volume: 1 },
    ];
    useEditorStore.setState({ tracks, past: [], future: [], liveAnnouncement: '' });

    const count = useEditorStore.getState().resetAllTrackVolumes();
    expect(count).toBe(2);
    expect(useEditorStore.getState().tracks.every((t) => (t.volume ?? 1) === 1)).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('2 tracks');

    // No-op when all tracks are already at volume 1
    expect(useEditorStore.getState().resetAllTrackVolumes()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Single undo restores previous volumes
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().tracks[0].volume).toBe(0.5);
    expect(useEditorStore.getState().tracks[1].volume).toBe(1.5);
  });

  it('formatTimecode supports optional fps SMPTE HH:MM:SS:FF and ToolBarOverflowMenu exposes Reset Track Volumes and Copy Playhead Timecode', async () => {
    expect(formatTimecode(10.5)).toBe('00:00:10.500');
    expect(formatTimecode(10.5, 30)).toBe('00:00:10:15');
    expect(formatTimecode(65.25, 24)).toBe('00:01:05:06');

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64, volume: 1 },
      ],
      playhead: 10.5,
      fps: 30,
    });

    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={vi.fn()}
            onShowImportModal={vi.fn()}
            onShowProjectsModal={vi.fn()}
            onShowResetConfirm={vi.fn()}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    // Conditional Reset Track Volumes is hidden when all tracks are at volume 1
    expect(screen.queryByText('Reset Track Volumes')).toBeNull();

    // Copy Playhead Timecode copies SMPTE HH:MM:SS:FF
    fireEvent.click(screen.getByText('Copy Playhead Timecode'));
    expect(writeText).toHaveBeenCalledWith('00:00:10:15');

    // Modify track volume -> Reset Track Volumes appears and resets volume
    act(() => {
      useEditorStore.setState({
        tracks: [
          { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64, volume: 1.75 },
        ],
      });
    });

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={vi.fn()}
            onShowImportModal={vi.fn()}
            onShowProjectsModal={vi.fn()}
            onShowResetConfirm={vi.fn()}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Reset Track Volumes'));
    expect(useEditorStore.getState().tracks[0].volume).toBe(1);
  });

  it('NoiseGateTool renders 4 accessible aria-pressed presets and polite role="status" live readout', () => {
    const file = new File(['dummy'], 'podcast.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/podcast',
      duration: 60,
      width: 1920,
      height: 1080,
      size: 10240,
      name: 'podcast.mp4',
      decodeFailed: false,
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.NoiseGateTool} />
      </MemoryRouter>,
    );

    const lightBtn = screen.getByRole('button', { name: 'Light Room Hum' });
    const podcastBtn = screen.getByRole('button', { name: 'Podcast Voice' });
    const heavyBtn = screen.getByRole('button', { name: 'Heavy Background Noise' });
    const aggressiveBtn = screen.getByRole('button', { name: 'Aggressive Clean' });

    const status = screen.getByTestId('tool-live-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('-35 dB');

    fireEvent.click(lightBtn);
    expect(lightBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-45 dB');
    expect(status.textContent).toContain('Light Room Hum');

    fireEvent.click(heavyBtn);
    expect(heavyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-26 dB');
    expect(status.textContent).toContain('Heavy Background Noise');

    fireEvent.click(aggressiveBtn);
    expect(aggressiveBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-18 dB');
    expect(status.textContent).toContain('Aggressive Clean');

    fireEvent.click(podcastBtn);
    expect(podcastBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-35 dB');
  });

  it('AudioTool Enhance & Mix renders accessible aria-pressed volume boost presets and polite role="status" live readout', () => {
    const file = new File(['dummy'], 'voiceover.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/voiceover',
      duration: 30,
      width: 1920,
      height: 1080,
      size: 8192,
      name: 'voiceover.mp4',
      decodeFailed: false,
    });

    render(
      <MemoryRouter>
        <AudioTool />
      </MemoryRouter>,
    );

    const quietBtn = screen.getByTestId('audio-enhance-preset-quieter-50');
    const boost150Btn = screen.getByTestId('audio-enhance-preset-boost-150');
    const loud200Btn = screen.getByTestId('audio-enhance-preset-loud-200');
    const max300Btn = screen.getByTestId('audio-enhance-preset-max-300');
    const status = screen.getByTestId('audio-enhance-live-status');

    expect(status.getAttribute('role')).toBe('status');

    fireEvent.click(quietBtn);
    expect(quietBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('-6.0 dB');

    fireEvent.click(boost150Btn);
    expect(boost150Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('+3.5 dB');

    fireEvent.click(loud200Btn);
    expect(loud200Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('+6.0 dB');

    fireEvent.click(max300Btn);
    expect(max300Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('+9.5 dB');
  });

  it('registers all 4 Wave 33 SEO guides and reaches 312 routes in sitemap.xml', () => {
    const expectedSlugs = [
      'adjust-video-overlay-opacity-and-transparency-in-browser',
      'clean-microphone-hum-and-background-noise-from-podcasts-offline',
      'rotate-sideways-iphone-and-android-videos-90-degrees-locally',
      'convert-mpg-or-divx-to-mp4-privately-offline',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of expectedSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
      const filePath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(filePath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    for (const slug of expectedSlugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(312);
  });
});

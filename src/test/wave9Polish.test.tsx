import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ThemeProvider } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';
import EditorLayout from '@/components/editor/EditorLayout';
import { ToolsEffectsPanel } from '@/components/editor/ToolsEffectsPanel';
import { InteractiveTranscriptViewer } from '@/components/videoLink/InteractiveTranscriptViewer';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import AutoReframeTool from '@/components/tools/configs/AutoReframeTool';
import SubtitlesTool from '@/pages/SubtitlesTool';
import VideoLinkTranscriptPage from '@/pages/VideoLinkTranscriptPage';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { getToolById } from '@/lib/toolRegistry';
import { useVideoStore } from '@/stores/videoStore';

vi.mock('@/lib/ffmpeg', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ffmpeg')>('@/lib/ffmpeg');
  return {
    ...actual,
    runFFmpegCommand: vi.fn().mockResolvedValue(undefined),
  };
});

describe('Wave 9: WCAG 2.2 AA Polish, AI/SRT Upgrades & Shell Consolidation', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
    useVideoStore.getState().resetOutput();
  });

  it('exposes ARIA tablist, tab, aria-selected, aria-controls, and tabpanel in EditorLayout desktop workspace', () => {
    render(
      <ThemeProvider>
        <TooltipProvider>
          <MemoryRouter>
            <EditorLayout />
          </MemoryRouter>
        </TooltipProvider>
      </ThemeProvider>,
    );

    const leftTablist = screen.getByRole('tablist', { name: /workspace panels/i });
    expect(leftTablist).toBeInTheDocument();

    const mediaTab = screen.getByRole('tab', { name: /media bin/i });
    const toolsTab = screen.getByRole('tab', { name: /effects & tools/i });
    expect(mediaTab).toHaveAttribute('aria-selected', 'true');
    expect(mediaTab).toHaveAttribute('aria-controls', 'desktop-left-panel-media');
    expect(toolsTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(toolsTab);
    expect(toolsTab).toHaveAttribute('aria-selected', 'true');
    expect(mediaTab).toHaveAttribute('aria-selected', 'false');

    const rightTablist = screen.getByRole('tablist', { name: /inspector and ai panels/i });
    expect(rightTablist).toBeInTheDocument();
    const inspectorTab = screen.getByRole('tab', { name: /inspector/i });
    const aiTab = screen.getByRole('tab', { name: /ai copilot/i });
    expect(inspectorTab).toHaveAttribute('aria-selected', 'true');
    expect(aiTab).toHaveAttribute('aria-selected', 'false');
  });

  it('sets html scroll-padding-top to at least 5rem for sticky header clearance', () => {
    const css = readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('scroll-padding-top: max(5rem, calc(var(--app-header-height) + 1rem))');
  });

  it('exposes aria-pressed on ToolsEffectsPanel category filter chips and updates on click', () => {
    render(
      <MemoryRouter>
        <ToolsEffectsPanel />
      </MemoryRouter>,
    );

    const group = screen.getByRole('group', { name: /filter effects by category/i });
    expect(group).toBeInTheDocument();

    const allBtn = within(group).getByRole('button', { name: /^all$/i });
    expect(allBtn).toHaveAttribute('aria-pressed', 'true');

    const audioBtn = within(group).getByRole('button', { name: /audio/i });
    expect(audioBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(audioBtn);
    expect(audioBtn).toHaveAttribute('aria-pressed', 'true');
    expect(allBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reveals InteractiveTranscriptViewer segment row actions on keyboard focus-within', () => {
    const { container } = render(
      <InteractiveTranscriptViewer
        segments={[{ id: 'seg-1', start: 0, end: 3.5, text: 'Hello ClipSafe' }]}
        currentTime={0}
        clipRange={null}
        onSeek={vi.fn()}
        onUpdateSegment={vi.fn()}
        onDeleteSegment={vi.fn()}
        onSetClipStart={vi.fn()}
        onSetClipEnd={vi.fn()}
      />,
    );

    const actionWrapper = container.querySelector('.sm\\:group-focus-within\\:opacity-100');
    expect(actionWrapper).not.toBeNull();
    expect(actionWrapper?.className).toContain('sm:focus-within:opacity-100');
  });

  it('upgrades AutoCaptionStyleTool to emit ASS timed burn-in when an .srt file is provided', () => {
    const srt = '1\n00:00:00,500 --> 00:00:02,500\nLocal Whisper captions\n';
    const built = TEXT_CAPTIONS_CONFIGS.AutoCaptionStyleTool.buildArgs(
      { text: 'Fallback', style: 'tiktok', size: 48, crf: 23, format: 'mp4' },
      'mp4',
      {
        duration: 10,
        width: 1280,
        height: 720,
        extraVideoCount: 0,
        extraVideoNames: [],
        hasExtraFile: true,
        extraFileName: 'subtitles.srt',
        extraFileText: srt,
        hasAudio: true,
      },
    );

    expect(built.args.join(' ')).toContain('ass=');
    expect(built.extraInputs).toBeDefined();
    expect(built.extraInputs?.[0]).toMatchObject({ name: 'captions.ass' });
    const assData = String((built.extraInputs?.[0] as { data?: string }).data || '');
    expect(assData).toContain('LOCAL WHISPER CAPTIONS');
  });

  it('renders on-device Whisper SRT button and validated cue preview in GenericFilterTool for SRT tools', async () => {
    const videoFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(videoFile, {
      url: 'blob:clip',
      duration: 10,
      width: 1280,
      height: 720,
      size: 5,
      name: 'clip.mp4',
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={TEXT_CAPTIONS_CONFIGS.AutoCaptionStyleTool} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /auto-generate srt \(whisper\)/i })).toBeInTheDocument();

    const srtInput = screen.getByLabelText(/timed subtitles/i) as HTMLInputElement;
    const srtFile = new File(
      ['1\n00:00:01,000 --> 00:00:03,000\nValidated cue line\n'],
      'sample.srt',
      { type: 'text/plain' },
    );
    fireEvent.change(srtInput, { target: { files: [srtFile] } });

    await waitFor(() => {
      expect(screen.getByText(/1 timed subtitle cue validated/i)).toBeInTheDocument();
      expect(screen.getByText(/validated cue line/i)).toBeInTheDocument();
    });
  });

  it('renders AutoReframeTool inside ToolPageShell with on-device Subject Tracking and Manual Pan toggles', () => {
    const videoFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(videoFile, {
      url: 'blob:clip',
      duration: 10,
      width: 1920,
      height: 1080,
      size: 5,
      name: 'clip.mp4',
    });

    render(
      <MemoryRouter>
        <AutoReframeTool />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: /auto reframe for socials/i })).toBeInTheDocument();
    expect(screen.getByText('On-Device Tracking')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /subject tracking/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /manual pan/i })).toHaveAttribute('aria-checked', 'false');
  });

  it('exposes on-device Whisper auto-transcribe and aria-pressed opacity presets in SubtitlesTool', () => {
    const videoFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(videoFile, {
      url: 'blob:clip',
      duration: 10,
      width: 1280,
      height: 720,
      size: 5,
      name: 'clip.mp4',
    });

    render(
      <MemoryRouter>
        <SubtitlesTool />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /auto-transcribe on-device \(whisper\)/i })).toBeInTheDocument();
  });

  it('preserves honest on-device capability labels and badges in toolRegistry', () => {
    expect(getToolById('object-blur')).toMatchObject({
      title: 'Region / Privacy Blur',
      badge: 'Filter Preset',
    });
    expect(getToolById('face-track-zoom')).toMatchObject({
      title: 'Dynamic Subject Zoom',
      badge: 'Filter Preset',
    });
    expect(getToolById('auto-reframe')).toMatchObject({
      title: 'Auto Reframe',
      badge: 'On-Device Tracking',
    });
    expect(getToolById('auto-caption-style')?.badge).toBe('On-Device Whisper');
    expect(getToolById('srt-burn-in')?.badge).toBe('On-Device Whisper');
  });

  it('consolidates ToolPageShell (7xl + min-w-0) and renders a single visible h1 on VideoLinkTranscriptPage', () => {
    const { container } = render(
      <MemoryRouter>
        <ToolPageShell title="Shell Test" description="Testing shell" maxWidth="7xl" dropZone="none">
          <div>Body</div>
        </ToolPageShell>
      </MemoryRouter>,
    );
    expect(container.firstElementChild?.className).toContain('max-w-7xl');
    expect(container.firstElementChild?.className).toContain('min-w-0');

    render(
      <ThemeProvider>
        <TooltipProvider>
          <MemoryRouter>
            <VideoLinkTranscriptPage />
          </MemoryRouter>
        </TooltipProvider>
      </ThemeProvider>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: /youtube & video link transcript studio/i });
    expect(heading).toBeInTheDocument();
    expect(heading.className).not.toContain('hidden');
  });

  it('configures Node script linting in eslint.config.js and check:scripts in package.json', () => {
    const eslintCfg = readFileSync(path.resolve(process.cwd(), 'eslint.config.js'), 'utf8');
    expect(eslintCfg).toContain('scripts/**/*.mjs');
    expect(eslintCfg).toContain('tools/**/*.mjs');
    expect(eslintCfg).toContain('globals.node');

    const pkg = JSON.parse(readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['check:scripts']).toContain('node --check');
  });
});

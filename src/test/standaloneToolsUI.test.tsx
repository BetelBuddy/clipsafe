import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useVideoStore } from '@/stores/videoStore';

const mockRunFFmpegCommand = vi.fn().mockResolvedValue({
  url: 'blob:out',
  size: 1024,
  logs: [
    "Input #0, mov,mp4, from 'input':",
    '  Duration: 00:00:30.00, start: 0.000000, bitrate: 2500 kb/s',
    '  Stream #0:0: Video: h264, yuv420p, 1920x1080 [SAR 1:1 DAR 16:9], 2300 kb/s, 30 fps',
    '  Stream #0:1: Audio: aac, 48000 Hz, stereo, 192 kb/s',
  ],
});
const mockRunFFmpegBatch = vi.fn().mockResolvedValue([
  { url: 'blob:seg1', name: 'segment_1.mp4', size: 512 },
  { url: 'blob:seg2', name: 'segment_2.mp4', size: 512 },
]);

vi.mock('@/lib/ffmpeg', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ffmpeg')>('@/lib/ffmpeg');
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
    runFFmpegBatch: (...args: unknown[]) => mockRunFFmpegBatch(...args),
  };
});

import CompressTool from '@/pages/CompressTool';
import ConvertTool from '@/pages/ConvertTool';
import TrimTool from '@/pages/TrimTool';
import ResizeTool from '@/pages/ResizeTool';
import GifMakerTool from '@/pages/GifMakerTool';
import AudioTool from '@/pages/AudioTool';
import ColorTool from '@/pages/ColorTool';
import SplitTool from '@/pages/SplitTool';
import SubtitlesTool from '@/pages/SubtitlesTool';
import FrameRateTool from '@/pages/FrameRateTool';
import LoopTool from '@/pages/LoopTool';
import ReverseTool from '@/pages/ReverseTool';
import UtilitiesTool from '@/pages/UtilitiesTool';
import MetadataTool from '@/components/tools/configs/MetadataTool';

function seedVideo(overrides: Partial<ReturnType<typeof useVideoStore.getState>> = {}) {
  const file = new File(['mock-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
  useVideoStore.setState({
    file,
    fileUrl: 'blob:sample',
    fileName: 'sample.mp4',
    fileSize: 20 * 1024 * 1024,
    fileDuration: 60,
    fileWidth: 1920,
    fileHeight: 1080,
    isProcessing: false,
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    ...overrides,
  });
}

describe('Standalone Tools UI & FFmpeg integration', () => {
  beforeEach(() => {
    mockRunFFmpegCommand.mockClear();
    mockRunFFmpegBatch.mockClear();
    seedVideo();
  });

  it('CompressTool selects Discord 8MB preset and invokes runFFmpegCommand with calculated bitrate', async () => {
    render(<MemoryRouter><CompressTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /Discord \(8 MB\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Compress Video/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args).toContain('-b:v');
    expect(args).toContain('yuv420p');
    expect(args).toContain('+faststart');
  });

  it('ConvertTool switches to FLAC and WebM VP8 and passes matching codec args', async () => {
    render(<MemoryRouter><ConvertTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /FLAC/i }));
    fireEvent.click(screen.getByRole('button', { name: /Convert to FLAC/i }));

    await waitFor(() => {
      expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1);
      expect(useVideoStore.getState().isProcessing).toBe(false);
    });
    const flacArgs = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(flacArgs).toContain('-vn');
    expect(flacArgs).toContain('flac');

    fireEvent.click(screen.getByRole('radio', { name: /WebM/i }));
    fireEvent.click(screen.getByRole('button', { name: /VP8 \+ Opus \(Faster\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Convert to WebM/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(2));
    const webmArgs = mockRunFFmpegCommand.mock.calls[1][1] as string[];
    expect(webmArgs).toContain('libvpx');
    expect(webmArgs).toContain('libopus');
  });

  it('TrimTool shows validation error when end <= start and runs frame-accurate trim when toggled', async () => {
    render(<MemoryRouter><TrimTool /></MemoryRouter>);
    const startInput = screen.getByLabelText(/Start Time \(s\)/i);
    const endInput = screen.getByLabelText(/End Time \(s\)/i);

    fireEvent.change(startInput, { target: { value: '20' } });
    fireEvent.change(endInput, { target: { value: '10' } });
    expect(screen.getByText(/End time must be greater than start time/i)).toBeInTheDocument();

    fireEvent.change(endInput, { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: /Frame-Accurate Re-encode/i }));
    fireEvent.click(screen.getByRole('button', { name: /Trim Video/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args).toContain('libx264');
    expect(args).toContain('10.000');
  });

  it('ResizeTool applies 9:16 Reels preset and guarantees even dimensions', async () => {
    render(<MemoryRouter><ResizeTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /9:16 Reels/i }));
    fireEvent.click(screen.getByRole('button', { name: /Fill \(Crop\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Resize to 1080×1920/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args.join(' ')).toContain('crop=1080:1920');
    expect(args).toContain('yuv420p');
  });

  it('GifMakerTool configures dithering and loop count for 2-pass palette GIF', async () => {
    render(<MemoryRouter><GifMakerTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Bayer Ordered/i }));
    fireEvent.click(screen.getByRole('button', { name: /3×/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create GIF/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args.join(' ')).toContain('palettegen');
    expect(args.join(' ')).toContain('dither=bayer');
    expect(args[args.indexOf('-loop') + 1]).toBe('2');
  });

  it('AudioTool applies Broadcast Loudnorm preset and runs loudnorm filter', async () => {
    render(<MemoryRouter><AudioTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Broadcast Loudnorm/i }));
    fireEvent.click(screen.getByRole('button', { name: /Apply Audio Adjustments/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args[args.indexOf('-af') + 1]).toContain('loudnorm');
  });

  it('ColorTool updates live CSS preview on preset click and resets cleanly', async () => {
    render(<MemoryRouter><ColorTool /></MemoryRouter>);
    const video = screen.getByTestId('color-preview-video') as HTMLVideoElement;
    expect(video.style.filter).toBe('none');

    fireEvent.click(screen.getByRole('radio', { name: /^Vintage$/i }));
    expect(video.style.filter).toContain('sepia(');

    fireEvent.click(screen.getByRole('button', { name: /Apply Adjustments/i }));
    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(args[args.indexOf('-vf') + 1]).toContain('vignette=');

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(video.style.filter).toBe('none');
  });

  it('SplitTool previews custom timestamps and runs batch split', async () => {
    render(<MemoryRouter><SplitTool /></MemoryRouter>);
    const timestampsTab = screen.getByRole('tab', { name: /Custom Timestamps/i });
    fireEvent.mouseDown(timestampsTab);
    fireEvent.click(timestampsTab);
    const textarea = screen.getByPlaceholderText(/0:15/i);
    fireEvent.change(textarea, { target: { value: '0:20, 0:40' } });

    expect(screen.getByText(/Planned Segments \(3\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Split into 3 Segments/i }));

    await waitFor(() => expect(mockRunFFmpegBatch).toHaveBeenCalledTimes(1));
    expect(mockRunFFmpegBatch.mock.calls[0][1]).toHaveLength(3);
  });

  it('SubtitlesTool parses pasted WebVTT and burns subtitles with single ASS filter', async () => {
    render(<MemoryRouter><SubtitlesTool /></MemoryRouter>);
    const pasteBox = screen.getByLabelText(/Paste SRT or VTT subtitles/i);
    fireEvent.change(pasteBox, {
      target: { value: 'WEBVTT\n\n00:01.000 --> 00:04.000\nHello ClipSafe!' },
    });

    expect(screen.getByText(/1 subtitle cues loaded/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Burn Subtitles into Video/i }));

    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    const opts = mockRunFFmpegCommand.mock.calls[0][3] as { extraInputs?: Array<{ name: string; data?: string }> };
    expect(args[args.indexOf('-vf') + 1]).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(opts.extraInputs).toHaveLength(1);
    expect(opts.extraInputs?.[0].name).toBe('captions.ass');
    expect(opts.extraInputs?.[0].data).toContain('Hello ClipSafe!');
  });

  it('FrameRateTool executes fps filter with preset selection', async () => {
    render(<MemoryRouter><FrameRateTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /24 FPS/i }));
    fireEvent.click(screen.getByRole('button', { name: /Change Frame Rate to 24 FPS/i }));
    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    expect((mockRunFFmpegCommand.mock.calls[0][1] as string[]).join(' ')).toContain('fps=fps=24');
  });

  it('LoopTool executes boomerang mode with reverse filter', async () => {
    render(<MemoryRouter><LoopTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Boomerang/i }));
    fireEvent.click(screen.getByRole('button', { name: /Loop Video/i }));
    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    expect((mockRunFFmpegCommand.mock.calls[0][1] as string[]).join(' ')).toContain('reverse');
  });

  it('ReverseTool executes audio-inclusive reverse command', async () => {
    render(<MemoryRouter><ReverseTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Reverse Video/i }));
    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    expect(mockRunFFmpegCommand.mock.calls[0][1] as string[]).toContain('areverse');
  });

  it('UtilitiesTool chains atempo filters for 0.25x speed', async () => {
    render(<MemoryRouter><UtilitiesTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: '0.25x' }));
    fireEvent.click(screen.getByRole('button', { name: /Apply 0.25x Speed/i }));
    await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));
    const speedArgs = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    expect(speedArgs[speedArgs.indexOf('-af') + 1]).toBe('atempo=0.5,atempo=0.5');
  });

  it('MetadataTool parses and displays deep probe metrics', async () => {
    render(<MemoryRouter><MetadataTool /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Analyze Media Metadata/i }));
    expect((await screen.findAllByText(/16:9/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/30 fps/).length).toBeGreaterThan(0);
  });
});

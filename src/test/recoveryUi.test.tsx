import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';

const {
  mockLoadFFmpeg,
  mockCancelActiveJob,
  mockRetryLastJob,
  mockRunFFmpegSession,
  mockTriggerDownload,
} = vi.hoisted(() => ({
  mockLoadFFmpeg: vi.fn(),
  mockCancelActiveJob: vi.fn(),
  mockRetryLastJob: vi.fn(),
  mockRunFFmpegSession: vi.fn(),
  mockTriggerDownload: vi.fn(),
}));

vi.mock('@/lib/ffmpeg', () => ({
  loadFFmpeg: mockLoadFFmpeg,
  cancelActiveJob: mockCancelActiveJob,
  retryLastJob: mockRetryLastJob,
  runFFmpegSession: mockRunFFmpegSession,
  ensureCaptionFont: vi.fn(async () => true),
  fetchFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
  triggerDownload: mockTriggerDownload,
}));

import { FFmpegLoader } from '@/components/FFmpegLoader';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { ExportModal } from '@/components/editor/ExportModal';
import { BatchExportModal } from '@/components/editor/BatchExportModal';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { classifyFFmpegError } from '@/lib/ffmpegErrors';

describe('FFmpeg cancel and recovery UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      ffmpegError: null,
      isProcessing: false,
      processingProgress: 0,
      processingLog: [],
      processingLabel: '',
      jobStatus: 'idle',
      jobError: null,
      lastJob: null,
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });

    const sampleFile = new File(['video-bytes'], 'demo.mp4', { type: 'video/mp4' });
    useEditorStore.setState({
      tracks: [
        { id: 't1', label: 'Video 1', type: 'video', muted: false, locked: false, solo: false, height: 64 },
      ],
      mediaFiles: [
        {
          id: 'm1',
          name: 'demo.mp4',
          type: 'video',
          url: 'blob:demo',
          file: sampleFile,
          duration: 10,
          width: 1920,
          height: 1080,
          size: 1024,
          addedAt: 0,
        },
      ],
      clips: {
        c1: {
          id: 'c1',
          trackId: 't1',
          sourceFileId: 'm1',
          sourceFileName: 'demo.mp4',
          label: 'demo.mp4',
          type: 'video',
          startOnTimeline: 0,
          duration: 10,
          trimStart: 0,
          trimEnd: 10,
          volume: 1,
          opacity: 1,
          speed: 1,
          color: '#3b82f6',
          filters: [],
          transform: { x: 0, y: 0, scale: 1, rotation: 0, flipH: false, flipV: false },
          transitionIn: 'none',
          transitionOut: 'none',
        },
      },
    });
    useCaptionsStore.setState({ segments: [] });
    URL.createObjectURL = vi.fn(() => 'blob:exported');
    URL.revokeObjectURL = vi.fn();
  });

  it('FFmpegLoader shows error screen with Retry Engine Load and keeps children mounted after post-load cancel', async () => {
    mockLoadFFmpeg.mockImplementationOnce(async () => {
      useVideoStore.getState().setFFmpegError(
        classifyFFmpegError(new TypeError('Failed to fetch'), [], 'load')
      );
      useVideoStore.getState().setFFmpegState(false, false);
      throw new TypeError('Failed to fetch');
    });

    function StatefulTool() {
      const [param, setParam] = useState('initial');
      return (
        <div>
          <span data-testid="tool-param">{param}</span>
          <button onClick={() => setParam('edited')}>Edit Param</button>
        </div>
      );
    }

    render(
      <FFmpegLoader>
        <StatefulTool />
      </FFmpegLoader>
    );

    expect(await screen.findByText(/Unable to load video engine/i)).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: /Retry Engine Load/i });

    mockLoadFFmpeg.mockImplementationOnce(async () => {
      useVideoStore.getState().setFFmpegError(null);
      useVideoStore.getState().setFFmpegState(true, false);
      return {};
    });

    fireEvent.click(retryBtn);

    expect(await screen.findByTestId('tool-param')).toHaveTextContent('initial');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Param' }));
    expect(screen.getByTestId('tool-param')).toHaveTextContent('edited');

    // Simulate cancelActiveJob resetting ffmpegLoaded = false: tool state must remain intact
    useVideoStore.getState().setFFmpegState(false, false);
    expect(screen.getByTestId('tool-param')).toHaveTextContent('edited');
  });

  it('ProcessingOverlay supports Cancel while running and shows recovery card with collapsible log, Dismiss, and Retry on error', () => {
    useVideoStore.setState({
      isProcessing: true,
      processingLabel: 'Trimming video...',
      processingProgress: 42,
      jobStatus: 'running',
    });

    const { rerender } = render(<ProcessingOverlay />);
    expect(screen.getByText('Trimming video...')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);
    expect(mockCancelActiveJob).toHaveBeenCalledTimes(1);

    // Transition to error state
    const err = classifyFFmpegError(
      new Error('Conversion failed (exit code 1)'),
      ['Error allocating WebAssembly memory buffer'],
      'job'
    );
    useVideoStore.setState({
      isProcessing: false,
      jobStatus: 'error',
      jobError: err,
      lastJob: { label: 'Trimming video...', retry: vi.fn() },
    });

    rerender(<ProcessingOverlay />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Browser memory limit reached/i)).toBeInTheDocument();

    // Technical log should be collapsed by default
    expect(screen.queryByText('Error allocating WebAssembly memory buffer')).not.toBeInTheDocument();

    // Expanding Technical log reveals raw FFmpeg output
    fireEvent.click(screen.getByRole('button', { name: /Technical log/i }));
    expect(screen.getByText('Error allocating WebAssembly memory buffer')).toBeInTheDocument();

    // Clicking Retry invokes retryLastJob
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mockRetryLastJob).toHaveBeenCalledTimes(1);

    // Clicking Dismiss clears jobError
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(useVideoStore.getState().jobError).toBeNull();
  });

  it('ExportModal keeps Cancel active during export, shows inline error banner on failure, and offers Retry Export', async () => {
    let resolveExport!: (val: unknown) => void;
    mockRunFFmpegSession.mockImplementationOnce(
      () => new Promise((resolve) => { resolveExport = resolve; })
    );

    const onClose = vi.fn();
    render(<ExportModal onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: /^Export MP4$/i }));

    // Cancel button must remain enabled during export and call cancelActiveJob
    const cancelBtn = await screen.findByRole('button', { name: 'Cancel' });
    expect(cancelBtn).not.toBeDisabled();
    fireEvent.click(cancelBtn);
    expect(mockCancelActiveJob).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    // Resolve cancelled session and ensure no error alert is displayed
    resolveExport({ status: 'cancelled' });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    // Next export fails -> inline error banner + Retry Export button
    const memError = classifyFFmpegError(
      new Error('Conversion failed (exit code 1)'),
      ['Error allocating WebAssembly memory buffer'],
      'job'
    );
    mockRunFFmpegSession.mockResolvedValueOnce({ status: 'error', error: memError });

    fireEvent.click(screen.getByRole('button', { name: /^Export MP4$/i }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Export failed: Browser memory limit reached/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Export/i })).toBeInTheDocument();
  });

  it('BatchExportModal displays per-platform errors and Retry Failed re-runs only failed platforms', async () => {
    const executedResolutions: string[] = [];
    let failTikTok = true;

    mockRunFFmpegSession.mockImplementation(async (_opts, task) => {
      const controller = new AbortController();
      const fakeFfmpeg = {
        writeFile: vi.fn(async () => true),
        readFile: vi.fn(async () => new Uint8Array([1, 2])),
        deleteFile: vi.fn(async () => true),
      };
      const exec = vi.fn(async (args: string[]) => {
        const vfIdx = args.indexOf('-vf');
        const vf = vfIdx >= 0 ? args[vfIdx + 1] : '';
        executedResolutions.push(vf);
        if (failTikTok && vf.includes('1080:1920')) {
          throw new Error('Error allocating WebAssembly memory buffer');
        }
      });
      try {
        await task({
          ffmpeg: fakeFfmpeg,
          signal: controller.signal,
          trackFile: vi.fn(),
          exec,
        });
        return { status: 'success', data: undefined };
      } catch (err) {
        return { status: 'error', error: classifyFFmpegError(err, [], 'job') };
      }
    });

    render(<BatchExportModal onClose={vi.fn()} />);

    // Select TikTok in addition to default YouTube
    fireEvent.click(screen.getByText('TikTok'));
    fireEvent.click(screen.getByRole('button', { name: /Export 2 Formats/i }));

    // TikTok should show failure reason and Retry Failed (1) button should appear
    expect(await screen.findByRole('button', { name: /Retry Failed \(1\)/i })).toBeInTheDocument();
    expect(screen.getByText(/TikTok failed: Browser memory limit reached/i)).toBeInTheDocument();
    expect(executedResolutions.length).toBe(2);

    // Retry Failed should re-run ONLY TikTok (not YouTube)
    executedResolutions.length = 0;
    failTikTok = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry Failed \(1\)/i }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Retry Failed/i })).not.toBeInTheDocument();
    });
    expect(executedResolutions.length).toBe(1);
    expect(executedResolutions[0]).toContain('1080:1920');
  });
});

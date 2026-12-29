import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GenericFilterTool, { type FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { useVideoStore } from '@/stores/videoStore';

const mockRunFFmpegCommand = vi.fn();
const mockCancelActiveJob = vi.fn();
const mockTriggerDownload = vi.fn();

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
    cancelActiveJob: (...args: unknown[]) => mockCancelActiveJob(...args),
    triggerDownload: (...args: unknown[]) => mockTriggerDownload(...args),
  };
});

const SAMPLE_CONFIG: FilterToolConfig = {
  id: 'test-blur',
  title: 'Test Blur',
  description: 'Apply configurable blur to your clip',
  badge: 'Fast',
  params: [
    {
      id: 'radius',
      label: 'Blur Radius',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 20,
      step: 1,
      unit: 'px',
      description: 'Controls blur strength',
    },
    {
      id: 'label',
      label: 'Label Text',
      type: 'text',
      defaultValue: 'Default',
      placeholder: 'Enter label...',
    },
    {
      id: 'keepAudio',
      label: 'Keep Audio',
      type: 'toggle',
      defaultValue: true,
    },
  ],
  presets: [
    {
      label: 'Subtle',
      description: 'Light soft-focus blur',
      values: { radius: 2, label: 'Soft' },
    },
    {
      label: 'Heavy Privacy',
      description: 'Strong anonymizing blur',
      values: { radius: 18, label: 'Private' },
    },
  ],
  buildArgs: (params) => ({
    args: ['-i', 'input', '-vf', `boxblur=${params.radius}:1`, '-y', 'blurred.mp4'],
    outputFileName: 'blurred.mp4',
  }),
};

function seedLoadedVideo() {
  const file = new File(['dummy-video-bytes'], 'sample.mp4', { type: 'video/mp4' });
  useVideoStore.setState({
    ffmpegLoaded: true,
    ffmpegLoading: false,
    isProcessing: false,
    file,
    fileUrl: 'blob:http://localhost/original-sample',
    fileName: 'sample.mp4',
    fileSize: 2_000_000,
    fileDuration: 12,
    fileWidth: 1280,
    fileHeight: 720,
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
    outputDuration: null,
    outputProcessingMs: null,
    jobStatus: 'idle',
    jobError: null,
  });
}

describe('GenericFilterTool UX & behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useVideoStore.getState().clearFile();
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/mock-out');
    URL.revokeObjectURL = vi.fn();
  });

  it('applies presets with active aria-pressed state, shows description, and resets to defaults', () => {
    seedLoadedVideo();
    render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_CONFIG} />
      </MemoryRouter>
    );

    // Initially no Reset Defaults button because params match defaults
    expect(screen.queryByRole('button', { name: /Reset Defaults/i })).not.toBeInTheDocument();

    const subtleBtn = screen.getByRole('button', { name: 'Subtle' });
    expect(subtleBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(subtleBtn);
    expect(subtleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Light soft-focus blur')).toBeInTheDocument();

    const radiusInput = screen.getByLabelText('Blur Radius') as HTMLInputElement;
    expect(radiusInput.value).toBe('2');

    // Reset Defaults button now appears and restores default values
    const resetBtn = screen.getByRole('button', { name: /Reset Defaults/i });
    fireEvent.click(resetBtn);

    expect(radiusInput.value).toBe('5');
    expect(subtleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: /Reset Defaults/i })).not.toBeInTheDocument();
  });

  it('clamps numeric inputs within [min, max] bounds and displays range hint', () => {
    seedLoadedVideo();
    render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_CONFIG} />
      </MemoryRouter>
    );

    expect(screen.getByText('1–20 px')).toBeInTheDocument();

    const radiusInput = screen.getByLabelText('Blur Radius') as HTMLInputElement;
    fireEvent.change(radiusInput, { target: { value: '999' } });
    expect(radiusInput.value).toBe('20');

    fireEvent.change(radiusInput, { target: { value: '-10' } });
    expect(radiusInput.value).toBe('1');
  });

  it('shows Required badge for required secondary input and blocks processing until uploaded', () => {
    seedLoadedVideo();
    const extraFileConfig: FilterToolConfig = {
      ...SAMPLE_CONFIG,
      id: 'lut-test',
      title: 'LUT Test',
      extraFile: {
        id: 'lut',
        label: '3D LUT File',
        accept: '.cube',
        mountName: 'grade.cube',
        required: true,
      },
    };

    render(
      <MemoryRouter>
        <GenericFilterTool config={extraFileConfig} />
      </MemoryRouter>
    );

    expect(screen.getByText('Required')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Apply LUT Test/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/Please upload a 3D LUT File first/i);
    expect(mockRunFFmpegCommand).not.toHaveBeenCalled();
  });

  it('displays Before/After output summary once processing completes', () => {
    seedLoadedVideo();
    useVideoStore.setState({
      outputUrl: 'blob:http://localhost/processed-sample',
      outputSize: 1_000_000,
      outputFileName: 'blurred.mp4',
      outputDuration: 12,
      outputProcessingMs: 1850,
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_CONFIG} />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: 'Side-by-Side' })).toBeInTheDocument();
    expect(screen.getByText(/50% smaller/i)).toBeInTheDocument();
    expect(screen.getByText('1.9s')).toBeInTheDocument();
  });

  it('surfaces inline error recovery with Retry and Dismiss when runFFmpegCommand rejects', async () => {
    seedLoadedVideo();
    mockRunFFmpegCommand.mockRejectedValueOnce(new Error('Unsupported codec in input'));

    render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_CONFIG} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Apply Test Blur/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unsupported codec in input');

    // Retry succeeds
    mockRunFFmpegCommand.mockResolvedValueOnce({ url: 'blob:ok', size: 1000 });
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('supports Batch Mode sequential processing, individual download, and Download All', async () => {
    mockRunFFmpegCommand
      .mockResolvedValueOnce({ url: 'blob:out-1', size: 500 })
      .mockResolvedValueOnce({ url: 'blob:out-2', size: 600 });

    render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_CONFIG} />
      </MemoryRouter>
    );

    // Switch to Batch Mode
    const batchBtn = screen.getByRole('button', { name: /Batch Mode/i });
    fireEvent.click(batchBtn);
    expect(batchBtn).toHaveAttribute('aria-pressed', 'true');

    const fileInput = screen.getByLabelText('Add files to batch queue') as HTMLInputElement;
    const f1 = new File(['aaaa'], 'clip1.mp4', { type: 'video/mp4' });
    const f2 = new File(['bbbb'], 'clip2.mp4', { type: 'video/mp4' });

    fireEvent.change(fileInput, { target: { files: [f1, f2] } });

    expect(screen.getByText('clip1.mp4')).toBeInTheDocument();
    expect(screen.getByText('clip2.mp4')).toBeInTheDocument();

    const processBatchBtn = screen.getByRole('button', { name: /Process Batch \(2 files\)/i });
    fireEvent.click(processBatchBtn);

    await waitFor(() => {
      expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(2);
    });

    // Both items finished -> Download All button appears
    const downloadAllBtn = await screen.findByRole('button', { name: /Download All \(2\)/i });
    fireEvent.click(downloadAllBtn);
    await waitFor(() => {
      expect(mockTriggerDownload).toHaveBeenCalledTimes(2);
    });
  });
});

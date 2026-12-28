import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BatchQueuePanel } from '@/components/tools/BatchQueuePanel';

const runFFmpegCommandMock = vi.fn();

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => runFFmpegCommandMock(...args),
  };
});

describe('BatchQueuePanel extraInputs forwarding', () => {
  beforeEach(() => {
    runFFmpegCommandMock.mockReset();
    runFFmpegCommandMock.mockResolvedValue({
      url: 'blob:mock-batch-out',
      size: 1024,
    });
  });

  it('forwards built.extraInputs (e.g. ASS caption files) to runFFmpegCommand', async () => {
    const extraInputs = [
      {
        name: 'captions.ass',
        data: new TextEncoder().encode('[Script Info]\nTitle: Karaoke'),
      },
    ];

    const buildArgs = vi.fn(() => ({
      args: ['-i', 'input', '-vf', 'ass=captions.ass:fontsdir=/fonts', 'output.mp4'],
      outputFileName: 'karaoke.mp4',
      extraInputs,
    }));

    const { container } = render(
      <BatchQueuePanel
        toolTitle="Karaoke Captions"
        values={{ style: 'karaoke' }}
        buildArgs={buildArgs}
      />,
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const file = new File(['video-bytes'], 'clip1.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const processBtn = screen.getByRole('button', { name: /Process Batch/i });
    fireEvent.click(processBtn);

    await waitFor(() => {
      expect(runFFmpegCommandMock).toHaveBeenCalledTimes(1);
    });

    const [, , , options] = runFFmpegCommandMock.mock.calls[0];
    expect(options).toMatchObject({
      extraInputs,
      showOverlay: false,
      updateStoreOutput: false,
    });
  });
});

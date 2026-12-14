import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DownloadOutput } from '@/components/DownloadOutput';
import { useVideoStore } from '@/stores/videoStore';

describe('DownloadOutput', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
  });

  it('renders before/after size and duration comparison plus Open Result in Editor button', () => {
    useVideoStore.setState({
      fileSize: 10 * 1024 * 1024,
      fileDuration: 20,
      outputUrl: 'blob:http://localhost/output-video',
      outputSize: 5 * 1024 * 1024,
      outputFileName: 'compressed.mp4',
      outputDuration: 20,
      outputFramePreviews: [],
      outputFrameCount: 0,
    });

    render(
      <MemoryRouter>
        <DownloadOutput />
      </MemoryRouter>
    );

    expect(screen.getByText(/Done[!—\-\s]+your file is ready/i)).toBeInTheDocument();
    expect(screen.getByText(/50% smaller/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download compressed\.mp4/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Result in Editor/i })).toBeInTheDocument();
  });

  it('renders frame preview gallery for ZIP frame exports without Open in Editor', () => {
    useVideoStore.setState({
      fileSize: 5 * 1024 * 1024,
      fileDuration: 10,
      outputUrl: 'blob:http://localhost/frames.zip',
      outputSize: 2 * 1024 * 1024,
      outputFileName: 'extracted_frames.zip',
      outputDuration: null,
      outputFramePreviews: ['blob:http://localhost/f1.png', 'blob:http://localhost/f2.png'],
      outputFrameCount: 10,
    });

    render(
      <MemoryRouter>
        <DownloadOutput />
      </MemoryRouter>
    );

    expect(screen.getByText(/Extracted 10 frames into ZIP/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open Result in Editor/i })).not.toBeInTheDocument();
  });
});

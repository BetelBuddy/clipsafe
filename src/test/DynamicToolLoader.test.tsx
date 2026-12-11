import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { DynamicToolLoader } from '@/components/DynamicToolLoader';
import { useVideoStore } from '@/stores/videoStore';

function TestNavigator() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate('/app/crop')}>
        Go Crop
      </button>
      <button type="button" onClick={() => navigate('/app/blur')}>
        Go Blur
      </button>
    </div>
  );
}

describe('DynamicToolLoader', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
    const mockFile = new File(['video-bytes'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.setState({
      file: mockFile,
      fileUrl: 'blob:mock-sample-video',
      fileName: 'sample.mp4',
      fileSize: mockFile.size,
    });
  });

  it('resets GenericFilterTool local parameter state when switching between filter tools', async () => {
    render(
      <MemoryRouter initialEntries={['/app/crop']}>
        <TestNavigator />
        <Routes>
          <Route path="/app/:toolId" element={<DynamicToolLoader />} />
        </Routes>
      </MemoryRouter>,
    );

    // Wait for Crop tool to load and verify default Width = 640
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Crop');
    });
    const widthInput = screen.getByPlaceholderText('640') as HTMLInputElement;
    expect(widthInput.value).toBe('640');

    // Mutate Width to 1280
    fireEvent.change(widthInput, { target: { value: '1280' } });
    expect(widthInput.value).toBe('1280');

    // Switch to /app/blur
    fireEvent.click(screen.getByRole('button', { name: 'Go Blur' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Blur');
    });
    expect(screen.queryByPlaceholderText('640')).not.toBeInTheDocument();

    // Switch back to /app/crop and verify Width was reset to default 640
    fireEvent.click(screen.getByRole('button', { name: 'Go Crop' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Crop');
    });
    const resetWidthInput = screen.getByPlaceholderText('640') as HTMLInputElement;
    expect(resetWidthInput.value).toBe('640');
  });
});

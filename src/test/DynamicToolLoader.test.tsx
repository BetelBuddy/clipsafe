import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { DynamicToolLoader } from '@/components/DynamicToolLoader';
import { useVideoStore } from '@/stores/videoStore';

function TestNavigator() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate('/app/text-overlay')}>
        Go Text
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
      <MemoryRouter initialEntries={['/app/text-overlay']}>
        <TestNavigator />
        <Routes>
          <Route path="/app/:toolId" element={<DynamicToolLoader />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Text Overlay/i);
      },
      { timeout: 5000 }
    );
    const textInput = screen.getByLabelText('Overlay Text') as HTMLInputElement;
    const defaultValue = textInput.value;

    fireEvent.change(textInput, { target: { value: 'Custom Overlay Text' } });
    expect(textInput.value).toBe('Custom Overlay Text');

    // Switch to /app/blur
    fireEvent.click(screen.getByRole('button', { name: 'Go Blur' }));
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Blur/i);
      },
      { timeout: 5000 }
    );

    // Switch back to /app/text-overlay and verify state was reset
    fireEvent.click(screen.getByRole('button', { name: 'Go Text' }));
    await waitFor(
      () => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Text Overlay/i);
      },
      { timeout: 5000 }
    );
    const resetInput = screen.getByLabelText('Overlay Text') as HTMLInputElement;
    expect(resetInput.value).toBe(defaultValue);
  });
});

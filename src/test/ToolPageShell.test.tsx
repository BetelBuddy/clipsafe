import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToolPageShell, type ToolPageShellProps } from '@/components/tools/ToolPageShell';
import { useVideoStore } from '@/stores/videoStore';

function renderShell(props: Partial<ToolPageShellProps> = {}) {
  return render(
    <MemoryRouter>
      <ToolPageShell
        title="Test Tool"
        description="Test tool description"
        {...props}
      >
        <div data-testid="tool-body">Tool Content</div>
      </ToolPageShell>
    </MemoryRouter>
  );
}

function setLoadedFile() {
  const mockFile = new File(['video'], 'sample.mp4', { type: 'video/mp4' });
  useVideoStore.getState().setFile(mockFile, {
    url: 'blob:http://localhost/sample',
    duration: 12,
    width: 1280,
    height: 720,
    size: mockFile.size,
    name: 'sample.mp4',
  });
}

describe('ToolPageShell', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
    useVideoStore.setState({
      isProcessing: false,
      processingProgress: 0,
      processingLabel: '',
      jobStatus: 'idle',
      jobError: null,
    });
  });

  it('renders relative container with default max-w-4xl, header, subtitleSize sm, and children', () => {
    const { container } = renderShell();
    const wrapper = container.firstElementChild as HTMLElement;

    expect(wrapper).toHaveClass('relative', 'mx-auto', 'space-y-6', 'max-w-4xl');
    expect(screen.getByRole('heading', { level: 1, name: 'Test Tool' })).toHaveClass('text-2xl', 'font-bold');

    const subtitle = screen.getByText('Test tool description');
    expect(subtitle).toHaveClass('text-sm', 'text-muted-foreground', 'mt-1');
    expect(screen.getByTestId('tool-body')).toBeInTheDocument();
  });

  it.each([
    ['3xl', 'max-w-3xl'],
    ['4xl', 'max-w-4xl'],
    ['5xl', 'max-w-5xl'],
    ['6xl', 'max-w-6xl'],
  ] as const)('applies %s maxWidth class (%s)', (maxWidth, expectedClass) => {
    const { container } = renderShell({ maxWidth });
    const wrapper = container.firstElementChild as HTMLElement;

    expect(wrapper).toHaveClass('relative', 'mx-auto', 'space-y-6', expectedClass);
  });

  it('applies base subtitleSize without text-sm class', () => {
    renderShell({ subtitleSize: 'base' });
    const subtitle = screen.getByText('Test tool description');

    expect(subtitle).toHaveClass('text-muted-foreground', 'mt-1');
    expect(subtitle).not.toHaveClass('text-sm');
  });

  it('supports hideHeader, badge, and headerAction props', () => {
    const { rerender } = renderShell({
      badge: 'Pro',
      headerAction: <button type="button">Reset Defaults</button>,
    });

    expect(screen.getByText('Pro')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset Defaults' })).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ToolPageShell title="Hidden" description="Hidden desc" hideHeader>
          <div data-testid="tool-body">Tool Content</div>
        </ToolPageShell>
      </MemoryRouter>
    );

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden desc')).not.toBeInTheDocument();
  });

  it('renders FileDropZone unconditionally when dropZone is always (default)', () => {
    const { unmount } = renderShell();
    expect(screen.getByRole('button', { name: /choose video/i })).toBeInTheDocument();
    unmount();

    act(() => {
      setLoadedFile();
    });
    renderShell({ dropZone: 'always' });
    expect(screen.getByText('sample.mp4')).toBeInTheDocument();
  });

  it('shows FileDropZone only when store file is empty when dropZone is when-empty', () => {
    renderShell({ dropZone: 'when-empty' });
    expect(screen.getByRole('button', { name: /choose video/i })).toBeInTheDocument();

    act(() => {
      setLoadedFile();
    });

    expect(screen.queryByRole('button', { name: /choose video/i })).not.toBeInTheDocument();
    expect(screen.queryByText('sample.mp4')).not.toBeInTheDocument();
  });

  it('omits FileDropZone when dropZone is none', () => {
    renderShell({ dropZone: 'none' });
    expect(screen.queryByRole('button', { name: /choose video/i })).not.toBeInTheDocument();
  });

  it('renders ProcessingOverlay inside the relative container by default and omits it when showProcessingOverlay is false', () => {
    useVideoStore.setState({
      isProcessing: true,
      processingProgress: 42,
      processingLabel: 'Encoding clip...',
      jobStatus: 'running',
    });

    const { container, unmount } = renderShell();
    const wrapper = container.firstElementChild as HTMLElement;
    const statusOverlay = screen.getByRole('status');

    expect(wrapper).toHaveClass('relative');
    expect(wrapper.contains(statusOverlay)).toBe(true);
    expect(screen.getByText('Encoding clip...')).toBeInTheDocument();
    unmount();

    renderShell({ showProcessingOverlay: false });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Encoding clip...')).not.toBeInTheDocument();
  });

  it('renders DownloadOutput when outputUrl is set by default and omits it when showDownloadOutput is false', () => {
    useVideoStore.setState({
      fileSize: 1024 * 1024,
      outputUrl: 'blob:http://localhost/result.mp4',
      outputSize: 512 * 1024,
      outputFileName: 'result.mp4',
    });

    const { unmount } = renderShell();
    expect(screen.getByRole('button', { name: /Download result\.mp4/i })).toBeInTheDocument();
    unmount();

    renderShell({ showDownloadOutput: false });
    expect(screen.queryByRole('button', { name: /Download result\.mp4/i })).not.toBeInTheDocument();
  });
});

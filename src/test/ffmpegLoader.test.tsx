import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const coreBytes = readFileSync(resolve(process.cwd(), 'node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'));
const wasmBytes = readFileSync(resolve(process.cwd(), 'node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm'));

class MockFFmpeg {
  on = vi.fn();
  off = vi.fn();
  load = vi.fn(async () => true);
  writeFile = vi.fn(async () => true);
  exec = vi.fn(async () => 0);
  readFile = vi.fn(async () => new Uint8Array([1, 2, 3, 4]));
  deleteFile = vi.fn(async () => true);
}

const fetchMock = vi.fn();
const fetchFileMock = vi.fn(async () => new Uint8Array([1, 2, 3]));

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: vi.fn(() => new MockFFmpeg()),
}));

vi.mock('@ffmpeg/util', () => ({
  toBlobURL: vi.fn(),
  fetchFile: (...args: unknown[]) => fetchFileMock(...args),
}));

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('FFmpegLoader and GenericFilterTool unblocked flow', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const { useVideoStore } = await import('@/stores/videoStore');
    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      ffmpegProgress: 0,
      file: null,
      fileUrl: null,
      fileDuration: 0,
      fileWidth: 0,
      fileHeight: 0,
      fileSize: 0,
      fileName: '',
      isProcessing: false,
      processingProgress: 0,
      processingLog: [],
      processingLabel: '',
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-output');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-output');
    }
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('renders children immediately while FFmpeg warms up in the background', async () => {
    const coreDeferred = deferred<Response>();
    const wasmDeferred = deferred<Response>();
    fetchMock.mockImplementation((input: RequestInfo | URL) =>
      String(input).endsWith('ffmpeg-core.js') ? coreDeferred.promise : wasmDeferred.promise
    );

    const { FFmpegLoader } = await import('@/components/FFmpegLoader');

    render(
      <FFmpegLoader>
        <div data-testid="tool-ui">Interactive Tool Page</div>
      </FFmpegLoader>
    );

    expect(screen.getByTestId('tool-ui')).toBeInTheDocument();
    expect(screen.queryByText('Loading video engine...')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    coreDeferred.resolve(new Response(coreBytes, { status: 200 }));
    wasmDeferred.resolve(new Response(wasmBytes, { status: 200 }));
  });

  it('handles background warmup rejection cleanly without breaking children', async () => {
    fetchMock.mockRejectedValue(new Error('Offline'));

    const { FFmpegLoader } = await import('@/components/FFmpegLoader');
    const { useVideoStore } = await import('@/stores/videoStore');

    render(
      <FFmpegLoader>
        <div data-testid="tool-ui">Interactive Tool Page</div>
      </FFmpegLoader>
    );

    await waitFor(() => {
      expect(useVideoStore.getState().ffmpegLoading).toBe(false);
    });

    expect(screen.getByTestId('tool-ui')).toBeInTheDocument();
    expect(useVideoStore.getState().ffmpegLoaded).toBe(false);
  });

  it('shows ProcessingOverlay immediately when clicking Apply in GenericFilterTool while FFmpeg is loading and completes once loaded', async () => {
    const coreDeferred = deferred<Response>();
    const wasmDeferred = deferred<Response>();
    fetchMock.mockImplementation((input: RequestInfo | URL) =>
      String(input).endsWith('ffmpeg-core.js') ? coreDeferred.promise : wasmDeferred.promise
    );

    const { useVideoStore } = await import('@/stores/videoStore');
    const { default: GenericFilterTool } = await import('@/components/tools/GenericFilterTool');

    const dummyFile = new File(['video-content'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(dummyFile, {
      url: 'blob:sample-input',
      duration: 5,
      width: 1280,
      height: 720,
      size: dummyFile.size,
      name: 'sample.mp4',
    });

    render(
      <MemoryRouter>
        <GenericFilterTool
          config={{
            title: 'Grayscale',
            description: 'Convert video to grayscale',
            params: [],
            buildArgs: (_params, ext) => ({
              args: ['-i', 'input', '-vf', 'format=gray', `output.${ext}`],
              outputFileName: `output.${ext}`,
            }),
          }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Apply Grayscale/i }));

    // ProcessingOverlay opens immediately while FFmpeg is still loading
    expect(await screen.findByText('Loading video engine...')).toBeInTheDocument();

    // Now finish downloading FFmpeg assets
    coreDeferred.resolve(new Response(coreBytes, { status: 200 }));
    wasmDeferred.resolve(new Response(wasmBytes, { status: 200 }));

    await waitFor(
      () => {
        expect(useVideoStore.getState().isProcessing).toBe(false);
        expect(useVideoStore.getState().outputUrl).toBe('blob:mock-output');
      },
      { timeout: 5000 },
    );
  });
});

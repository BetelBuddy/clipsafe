import { describe, it, expect, vi, beforeEach } from 'vitest';

type EventHandler = (payload: Record<string, unknown>) => void;

class MockFFmpeg {
  handlers: Record<string, EventHandler[]> = { progress: [], log: [] };
  on = vi.fn((event: string, cb: EventHandler) => {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(cb);
  });
  load = vi.fn(async () => true);
  writeFile = vi.fn(async () => true);
  exec = vi.fn(async () => 0);
  readFile = vi.fn(async () => new Uint8Array([1, 2, 3]));
  deleteFile = vi.fn(async () => true);

  emit(event: string, payload: Record<string, unknown>) {
    for (const cb of this.handlers[event] || []) {
      cb(payload);
    }
  }
}

let mockFFmpegInstance: MockFFmpeg;
const toBlobURLMock = vi.fn();
const fetchFileMock = vi.fn(async () => new Uint8Array([1, 2, 3]));

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: vi.fn(() => {
    mockFFmpegInstance = new MockFFmpeg();
    return mockFFmpegInstance;
  }),
}));

vi.mock('@ffmpeg/util', () => ({
  toBlobURL: (...args: unknown[]) => toBlobURLMock(...args),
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

describe('ffmpeg loader and command execution', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    const { useVideoStore } = await import('@/stores/videoStore');
    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      ffmpegProgress: 0,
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

  it('invokes toBlobURL for ffmpeg-core.js and ffmpeg-core.wasm concurrently before awaiting either', async () => {
    const coreDeferred = deferred<string>();
    const wasmDeferred = deferred<string>();

    toBlobURLMock.mockImplementation((url: string) => {
      if (url.endsWith('ffmpeg-core.js')) return coreDeferred.promise;
      if (url.endsWith('ffmpeg-core.wasm')) return wasmDeferred.promise;
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const { loadFFmpeg } = await import('@/lib/ffmpeg');
    const loadPromise = loadFFmpeg();

    // Both fetches MUST have started synchronously before either resolves.
    // This assertion fails if coreURL is awaited sequentially before wasmURL.
    expect(toBlobURLMock).toHaveBeenCalledTimes(2);
    expect(toBlobURLMock).toHaveBeenNthCalledWith(
      1,
      'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js',
      'text/javascript'
    );
    expect(toBlobURLMock).toHaveBeenNthCalledWith(
      2,
      'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm',
      'application/wasm'
    );

    coreDeferred.resolve('blob:core-js');
    wasmDeferred.resolve('blob:core-wasm');

    await loadPromise;

    expect(mockFFmpegInstance.load).toHaveBeenCalledWith({
      coreURL: 'blob:core-js',
      wasmURL: 'blob:core-wasm',
    });
  });

  it('deduplicates concurrent loadFFmpeg callers, rejects all on failure, and recovers on retry', async () => {
    const coreDeferred = deferred<string>();
    const wasmDeferred = deferred<string>();

    toBlobURLMock.mockImplementation((url: string) => {
      if (url.endsWith('ffmpeg-core.js')) return coreDeferred.promise;
      return wasmDeferred.promise;
    });

    const { loadFFmpeg } = await import('@/lib/ffmpeg');
    const { useVideoStore } = await import('@/stores/videoStore');

    const p1 = loadFFmpeg();
    const p2 = loadFFmpeg();

    expect(p1).toBe(p2);
    expect(toBlobURLMock).toHaveBeenCalledTimes(2);
    expect(useVideoStore.getState().ffmpegLoading).toBe(true);

    const networkError = new Error('Network drop');
    coreDeferred.reject(networkError);
    wasmDeferred.resolve('blob:core-wasm');

    await expect(p1).rejects.toThrow('Network drop');
    await expect(p2).rejects.toThrow('Network drop');
    expect(useVideoStore.getState().ffmpegLoaded).toBe(false);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);

    // Retry should succeed cleanly
    toBlobURLMock.mockResolvedValueOnce('blob:core-js-2').mockResolvedValueOnce('blob:core-wasm-2');
    const ffmpeg = await loadFFmpeg();
    expect(ffmpeg).toBe(mockFFmpegInstance);
    expect(useVideoStore.getState().ffmpegLoaded).toBe(true);
    expect(useVideoStore.getState().ffmpegLoading).toBe(false);
  });

  it('registers progress and log listeners only once per FFmpeg instance across failed attempt and retry', async () => {
    toBlobURLMock.mockRejectedValueOnce(new Error('Temporary failure')).mockResolvedValueOnce('blob:wasm');

    const { loadFFmpeg } = await import('@/lib/ffmpeg');
    const { useVideoStore } = await import('@/stores/videoStore');

    await expect(loadFFmpeg()).rejects.toThrow('Temporary failure');

    toBlobURLMock.mockResolvedValueOnce('blob:core').mockResolvedValueOnce('blob:wasm');
    await loadFFmpeg();

    const progressRegistrations = mockFFmpegInstance.on.mock.calls.filter(([ev]) => ev === 'progress');
    const logRegistrations = mockFFmpegInstance.on.mock.calls.filter(([ev]) => ev === 'log');
    expect(progressRegistrations).toHaveLength(1);
    expect(logRegistrations).toHaveLength(1);

    mockFFmpegInstance.emit('log', { message: 'frame=10' });
    mockFFmpegInstance.emit('progress', { progress: 0.42 });

    expect(useVideoStore.getState().processingLog).toEqual(['frame=10']);
    expect(useVideoStore.getState().processingProgress).toBe(42);
  });

  it('sets isProcessing before awaiting loadFFmpeg in runFFmpegCommand and clears it on failure', async () => {
    const coreDeferred = deferred<string>();
    const wasmDeferred = deferred<string>();
    toBlobURLMock.mockImplementation((url: string) =>
      url.endsWith('ffmpeg-core.js') ? coreDeferred.promise : wasmDeferred.promise
    );

    const { runFFmpegCommand } = await import('@/lib/ffmpeg');
    const { useVideoStore } = await import('@/stores/videoStore');

    const file = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const commandPromise = runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');

    // Immediately marked as processing with loading status while FFmpeg is still downloading
    expect(useVideoStore.getState().isProcessing).toBe(true);
    expect(useVideoStore.getState().processingLabel).toBe('Loading video engine...');

    coreDeferred.reject(new Error('CDN unreachable'));
    wasmDeferred.resolve('blob:wasm');

    await expect(commandPromise).rejects.toThrow('CDN unreachable');
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });

  it('transitions from loading label to caller processing label and completes once FFmpeg loads', async () => {
    const coreDeferred = deferred<string>();
    const wasmDeferred = deferred<string>();
    toBlobURLMock.mockImplementation((url: string) =>
      url.endsWith('ffmpeg-core.js') ? coreDeferred.promise : wasmDeferred.promise
    );

    const { runFFmpegCommand } = await import('@/lib/ffmpeg');
    const { useVideoStore } = await import('@/stores/videoStore');

    useVideoStore.getState().setProcessing(true, 'Trimming video...');
    const file = new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const commandPromise = runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');

    expect(useVideoStore.getState().isProcessing).toBe(true);
    expect(useVideoStore.getState().processingLabel).toBe('Loading video engine...');

    let labelDuringExec = '';
    mockFFmpegInstance.exec.mockImplementation(async () => {
      labelDuringExec = useVideoStore.getState().processingLabel;
      return 0;
    });

    coreDeferred.resolve('blob:core');
    wasmDeferred.resolve('blob:wasm');

    const result = await commandPromise;
    expect(labelDuringExec).toBe('Trimming video...');
    expect(result).toEqual({ url: 'blob:mock-output', size: 3 });
    expect(useVideoStore.getState().isProcessing).toBe(false);
    expect(useVideoStore.getState().outputUrl).toBe('blob:mock-output');
  });
});

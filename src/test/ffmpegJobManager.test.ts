import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createdInstances,
  stateRef,
  MockFFmpegInstance,
} = vi.hoisted(() => {
  const stateRef: {
    nextLoadError: Error | null;
    nextExecBehavior: ((args: string[]) => Promise<number>) | null;
  } = {
    nextLoadError: null,
    nextExecBehavior: null,
  };

  const createdInstances: Array<{
    listeners: Record<string, Array<(payload: unknown) => void>>;
    load: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    writeFile: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
    readFile: ReturnType<typeof vi.fn>;
    deleteFile: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  }> = [];

  class MockFFmpegInstance {
    listeners: Record<string, Array<(payload: unknown) => void>> = { progress: [], log: [] };
    load = vi.fn(async () => {
      if (stateRef.nextLoadError) {
        const err = stateRef.nextLoadError;
        stateRef.nextLoadError = null;
        throw err;
      }
      return true;
    });
    on = vi.fn((event: string, cb: (payload: unknown) => void) => {
      if (!this.listeners[event]) this.listeners[event] = [];
      this.listeners[event].push(cb);
    });
    off = vi.fn((event: string, cb: (payload: unknown) => void) => {
      if (!this.listeners[event]) return;
      this.listeners[event] = this.listeners[event].filter((fn) => fn !== cb);
    });
    writeFile = vi.fn(async () => true);
    exec = vi.fn(async (args: string[]) => {
      if (stateRef.nextExecBehavior) {
        return stateRef.nextExecBehavior(args);
      }
      return 0;
    });
    readFile = vi.fn(async () => new Uint8Array([1, 2, 3, 4]));
    deleteFile = vi.fn(async () => true);
    terminate = vi.fn();

    constructor() {
      createdInstances.push(this);
    }
  }

  return { createdInstances, stateRef, MockFFmpegInstance };
});

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: MockFFmpegInstance,
}));

vi.mock('@ffmpeg/util', () => ({
  toBlobURL: vi.fn(async (url: string) => `blob:${url}`),
  fetchFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
}));

vi.mock('@/lib/ffmpegCoreIntegrity', () => ({
  FFMPEG_CORE_ASSETS: {
    core: {
      relativePath: 'ffmpeg/ffmpeg-core.js',
      mimeType: 'text/javascript',
      sha256Hex: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      sri: 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
    },
    wasm: {
      relativePath: 'ffmpeg/ffmpeg-core.wasm',
      mimeType: 'application/wasm',
      sha256Hex: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      sri: 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
    },
  },
}));

import {
  loadFFmpeg,
  runFFmpegCommand,
  runFFmpegSession,
  cancelActiveJob,
  retryLastJob,
  __resetFFmpegManagerForTests,
} from '@/lib/ffmpeg';
import { useVideoStore } from '@/stores/videoStore';

describe('FFmpeg job lifecycle manager', () => {
  beforeEach(() => {
    createdInstances.length = 0;
    stateRef.nextLoadError = null;
    stateRef.nextExecBehavior = null;
    __resetFFmpegManagerForTests();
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
    URL.createObjectURL = vi.fn(() => 'blob:mock-output');
    URL.revokeObjectURL = vi.fn();
    globalThis.fetch = vi.fn(async () => new Response(new Uint8Array(), { status: 200 }));
  });

  it('catches loadFFmpeg failure, records ffmpegError, and retries cleanly without duplicate listeners', async () => {
    stateRef.nextLoadError = new TypeError('Failed to fetch ffmpeg-core.wasm');

    await expect(loadFFmpeg()).rejects.toThrow('Failed to fetch');

    const failedState = useVideoStore.getState();
    expect(failedState.ffmpegLoaded).toBe(false);
    expect(failedState.ffmpegLoading).toBe(false);
    expect(failedState.ffmpegError?.category).toBe('network');

    // Retry should succeed on a fresh instance with exactly 1 progress and 1 log listener
    await loadFFmpeg();
    const loadedState = useVideoStore.getState();
    expect(loadedState.ffmpegLoaded).toBe(true);
    expect(loadedState.ffmpegError).toBeNull();
    expect(createdInstances.length).toBe(2);
    expect(createdInstances[1].listeners.progress.length).toBe(1);
    expect(createdInstances[1].listeners.log.length).toBe(1);
  });

  it('resets isProcessing, cleans up temp files, and records classified jobError when runFFmpegCommand throws', async () => {
    stateRef.nextExecBehavior = async () => {
      useVideoStore.getState().appendLog('Error allocating WebAssembly memory buffer');
      throw new Error('RuntimeError: memory access out of bounds');
    };

    const file = new File(['dummy'], 'clip.mp4', { type: 'video/mp4' });
    await expect(
      runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4', {
        label: 'Applying filter...',
      })
    ).rejects.toThrow(/memory access out of bounds/i);

    const state = useVideoStore.getState();
    expect(state.isProcessing).toBe(false);
    expect(state.jobStatus).toBe('error');
    expect(state.jobError?.category).toBe('memory');
    expect(state.lastJob).not.toBeNull();

    // Verify virtual filesystem cleanup ran in finally
    const instance = createdInstances[0];
    expect(instance.deleteFile).toHaveBeenCalledWith('input');
    expect(instance.deleteFile).toHaveBeenCalledWith('output.mp4');

    // Retry should succeed when error clears
    stateRef.nextExecBehavior = async () => 0;
    await retryLastJob();
    const retried = useVideoStore.getState();
    expect(retried.isProcessing).toBe(false);
    expect(retried.jobStatus).toBe('idle');
    expect(retried.jobError).toBeNull();
    expect(retried.outputUrl).toBe('blob:mock-output');
  });

  it('terminates worker on cancelActiveJob without false error and allows clean subsequent job', async () => {
    let rejectExec!: (err: Error) => void;
    stateRef.nextExecBehavior = () =>
      new Promise<number>((_resolve, reject) => {
        rejectExec = reject;
      });

    const file = new File(['dummy'], 'clip.mp4', { type: 'video/mp4' });
    const jobPromise = runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');

    // Wait until exec is called
    await vi.waitFor(() => {
      expect(createdInstances.length).toBe(1);
      expect(createdInstances[0].exec).toHaveBeenCalled();
    });

    cancelActiveJob();
    // Simulate @ffmpeg/ffmpeg rejecting pending exec when terminated
    rejectExec(new Error('called FFmpeg.terminate()'));

    const res = await jobPromise;
    expect(res).toBeNull();

    const cancelledState = useVideoStore.getState();
    expect(createdInstances[0].terminate).toHaveBeenCalledTimes(1);
    expect(cancelledState.ffmpegLoaded).toBe(false);
    expect(cancelledState.isProcessing).toBe(false);
    expect(cancelledState.jobStatus).toBe('cancelled');
    expect(cancelledState.jobError).toBeNull();

    // Subsequent job creates a fresh FFmpeg instance, attaches listeners once, and completes
    stateRef.nextExecBehavior = async () => 0;
    const nextRes = await runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');
    expect(nextRes).toMatchObject({ url: 'blob:mock-output', size: 4 });
    expect(createdInstances.length).toBe(2);
    expect(createdInstances[1].listeners.progress.length).toBe(1);
    expect(createdInstances[1].listeners.log.length).toBe(1);
  });

  it('cleans up tracked multi-step files in runFFmpegSession on non-zero exit code', async () => {
    stateRef.nextExecBehavior = async () => 1;

    const result = await runFFmpegSession(
      { label: 'Merging...', showOverlay: true },
      async ({ ffmpeg, trackFile, exec }) => {
        trackFile('input0.mp4');
        trackFile('list.txt');
        trackFile('output.mp4');
        await ffmpeg.writeFile('input0.mp4', new Uint8Array([1]));
        await ffmpeg.writeFile('list.txt', "file 'input0.mp4'\n");
        await exec(['-f', 'concat', '-i', 'list.txt', 'output.mp4']);
      }
    );

    expect(result.status).toBe('error');
    const instance = createdInstances[0];
    expect(instance.deleteFile).toHaveBeenCalledWith('input0.mp4');
    expect(instance.deleteFile).toHaveBeenCalledWith('list.txt');
    expect(instance.deleteFile).toHaveBeenCalledWith('output.mp4');
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });
});

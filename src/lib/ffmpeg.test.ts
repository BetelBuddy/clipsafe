import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useVideoStore } from '@/stores/videoStore';

const coreBytes = readFileSync(resolve(process.cwd(), 'node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'));
const wasmBytes = readFileSync(resolve(process.cwd(), 'node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm'));

const mockFFmpeg = {
  on: vi.fn(),
  off: vi.fn(),
  load: vi.fn().mockResolvedValue(true),
  writeFile: vi.fn().mockResolvedValue(true),
  exec: vi.fn().mockResolvedValue(0),
  readFile: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4])),
  deleteFile: vi.fn().mockResolvedValue(true),
};

const mockFetchFile = vi.fn();
const mockToBlobURL = vi.fn().mockResolvedValue('blob:mock-core');

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: vi.fn(() => mockFFmpeg),
}));

vi.mock('@ffmpeg/util', () => ({
  fetchFile: (...args: unknown[]) => mockFetchFile(...args),
  toBlobURL: (...args: unknown[]) => mockToBlobURL(...args),
}));

import { runFFmpegBatch, runFFmpegCommand, type FFmpegBatchCommand } from '@/lib/ffmpeg';

function makeCommands(count: number): FFmpegBatchCommand[] {
  return Array.from({ length: count }, (_, i) => {
    const outName = `segment_${i + 1}.mp4`;
    return {
      args: ['-ss', String(i * 10), '-to', String((i + 1) * 10), '-i', 'input', '-c', 'copy', outName],
      outputFileName: outName,
    };
  });
}

describe('runFFmpegBatch', () => {
  let urlCounter = 0;
  let createObjectURLSpy: ReturnType<typeof vi.fn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.fn>;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    urlCounter = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('ffmpeg-core.js')) {
        return new Response(coreBytes, { status: 200, headers: { 'Content-Type': 'text/javascript' } });
      }
      if (url.endsWith('ffmpeg-core.wasm')) {
        return new Response(wasmBytes, { status: 200, headers: { 'Content-Type': 'application/wasm' } });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    createObjectURLSpy = vi.fn((blob: Blob) => {
      if (blob.type === 'text/javascript' || blob.type === 'application/wasm') {
        return 'blob:mock-core';
      }
      return `blob:mock-segment-${++urlCounter}`;
    });
    revokeObjectURLSpy = vi.fn();
    URL.createObjectURL = createObjectURLSpy;
    URL.revokeObjectURL = revokeObjectURLSpy;

    mockFFmpeg.load.mockResolvedValue(true);
    mockFFmpeg.writeFile.mockResolvedValue(true);
    mockFFmpeg.exec.mockResolvedValue(0);
    mockFFmpeg.readFile.mockResolvedValue(new Uint8Array([10, 20, 30, 40]));
    mockFFmpeg.deleteFile.mockResolvedValue(true);
    mockFetchFile.mockResolvedValue(new Uint8Array(1024));

    useVideoStore.setState({
      ffmpegLoaded: false,
      ffmpegLoading: false,
      isProcessing: false,
      processingLabel: '',
      processingProgress: 0,
      processingLog: [],
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    globalThis.fetch = originalFetch;
  });

  it('returns [] immediately without loading FFmpeg or staging input when commands is empty', async () => {
    const inputFile = new File([new Uint8Array(64)], 'sample.mp4', { type: 'video/mp4' });

    const results = await runFFmpegBatch(inputFile, [], 'Splitting video...');

    expect(results).toEqual([]);
    expect(mockFFmpeg.load).not.toHaveBeenCalled();
    expect(mockFetchFile).not.toHaveBeenCalled();
    expect(mockFFmpeg.writeFile).not.toHaveBeenCalled();
    expect(mockFFmpeg.exec).not.toHaveBeenCalled();
    expect(mockFFmpeg.deleteFile).not.toHaveBeenCalled();
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });

  it.each([10, 50])(
    'stages input once in Wasm MEMFS across %i segments and cleans up all files',
    async (segmentCount) => {
      const inputBytes = new Uint8Array(4096);
      mockFetchFile.mockResolvedValue(inputBytes);
      const inputFile = new File([inputBytes], 'video.mp4', { type: 'video/mp4' });
      const commands = makeCommands(segmentCount);

      let processingDuringExec = false;
      let labelDuringExec = '';
      mockFFmpeg.exec.mockImplementation(async () => {
        const state = useVideoStore.getState();
        processingDuringExec = state.isProcessing;
        labelDuringExec = state.processingLabel;
        return 0;
      });

      const results = await runFFmpegBatch(inputFile, commands, 'Splitting video...');

      expect(results).toHaveLength(segmentCount);
      expect(results[0]).toEqual({ url: 'blob:mock-segment-1', name: 'segment_1.mp4', size: 4 });
      expect(results[segmentCount - 1]).toEqual({
        url: `blob:mock-segment-${segmentCount}`,
        name: `segment_${segmentCount}.mp4`,
        size: 4,
      });

      // Input staged exactly once
      expect(mockFetchFile).toHaveBeenCalledTimes(1);
      expect(mockFetchFile).toHaveBeenCalledWith(inputFile);
      const inputWrites = mockFFmpeg.writeFile.mock.calls.filter(([name]) => name === 'input');
      expect(inputWrites).toHaveLength(1);
      expect(inputWrites[0][1]).toBe(inputBytes);

      // All commands executed and read
      expect(mockFFmpeg.exec).toHaveBeenCalledTimes(segmentCount);
      expect(mockFFmpeg.readFile).toHaveBeenCalledTimes(segmentCount);

      // Each output deleted once, input deleted once
      const inputDeletes = mockFFmpeg.deleteFile.mock.calls.filter(([name]) => name === 'input');
      expect(inputDeletes).toHaveLength(1);
      for (let i = 1; i <= segmentCount; i++) {
        expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith(`segment_${i}.mp4`);
      }

      // Processing state active during execution and reset afterward
      expect(processingDuringExec).toBe(true);
      expect(labelDuringExec).toBe('Splitting video...');
      expect(useVideoStore.getState().isProcessing).toBe(false);
    }
  );

  it('cleans up input, active output, partially created Blob URLs, and resets isProcessing when ffmpeg.exec throws mid-batch', async () => {
    const inputFile = new File([new Uint8Array(256)], 'video.mp4', { type: 'video/mp4' });
    const commands = makeCommands(5);

    mockFFmpeg.exec.mockImplementation(async (args: string[]) => {
      if (args.includes('segment_3.mp4')) {
        throw new Error('FFmpeg exec failed on segment 3');
      }
      return 0;
    });

    await expect(runFFmpegBatch(inputFile, commands, 'Splitting video...')).rejects.toThrow(
      'FFmpeg exec failed on segment 3'
    );

    // Input staged once and deleted once in finally
    expect(mockFetchFile).toHaveBeenCalledTimes(1);
    expect(mockFFmpeg.writeFile).toHaveBeenCalledTimes(1);
    const inputDeletes = mockFFmpeg.deleteFile.mock.calls.filter(([name]) => name === 'input');
    expect(inputDeletes).toHaveLength(1);

    // Output files cleaned up including the active failing segment
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('segment_1.mp4');
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('segment_2.mp4');
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('segment_3.mp4');

    // Partially created Blob URLs revoked
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(2);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-segment-1');
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-segment-2');

    // Processing state reset
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });

  it('cleans up input, active output, partially created Blob URLs, and resets isProcessing when ffmpeg.readFile throws mid-batch', async () => {
    const inputFile = new File([new Uint8Array(256)], 'video.mp4', { type: 'video/mp4' });
    const commands = makeCommands(4);

    mockFFmpeg.readFile.mockImplementation(async (filename: string) => {
      if (filename === 'segment_2.mp4') {
        throw new Error('FFmpeg readFile failed on segment 2');
      }
      return new Uint8Array([1, 2, 3]);
    });

    await expect(runFFmpegBatch(inputFile, commands, 'Splitting video...')).rejects.toThrow(
      'FFmpeg readFile failed on segment 2'
    );

    const inputDeletes = mockFFmpeg.deleteFile.mock.calls.filter(([name]) => name === 'input');
    expect(inputDeletes).toHaveLength(1);
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('segment_1.mp4');
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('segment_2.mp4');
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-segment-1');
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });

  it('benchmark: reduces Wasm MEMFS input write bytes by 20x and improves runtime across 20 segments', async () => {
    const segmentCount = 20;
    const payloadSize = 2 * 1024 * 1024; // 2 MB simulated video payload
    const sourceBuffer = new Uint8Array(payloadSize);
    sourceBuffer.fill(42);
    const inputFile = new File([sourceBuffer], 'benchmark.mp4', { type: 'video/mp4' });
    const commands = makeCommands(segmentCount);

    // Simulate realistic per-call allocation and MEMFS copy cost
    mockFetchFile.mockImplementation(async () => {
      const copy = new Uint8Array(payloadSize);
      copy.set(sourceBuffer);
      return copy;
    });

    let totalInputBytesWritten = 0;
    let inputWriteCalls = 0;
    mockFFmpeg.writeFile.mockImplementation(async (name: string, data: Uint8Array) => {
      if (name === 'input') {
        inputWriteCalls += 1;
        totalInputBytesWritten += data.byteLength;
        // Simulate copying buffer into Wasm MEMFS
        const memfsCopy = new Uint8Array(data.byteLength);
        memfsCopy.set(data);
      }
      return true;
    });

    // Before: looped runFFmpegCommand
    const beforeStart = performance.now();
    for (const cmd of commands) {
      await runFFmpegCommand(inputFile, cmd.args, cmd.outputFileName);
    }
    const beforeMs = performance.now() - beforeStart;
    const beforeBytes = totalInputBytesWritten;
    const beforeWrites = inputWriteCalls;

    // Reset counters for batch run
    totalInputBytesWritten = 0;
    inputWriteCalls = 0;

    // After: single-stage runFFmpegBatch
    const afterStart = performance.now();
    const batchResults = await runFFmpegBatch(inputFile, commands, 'Splitting video...');
    const afterMs = performance.now() - afterStart;
    const afterBytes = totalInputBytesWritten;
    const afterWrites = inputWriteCalls;

    expect(batchResults).toHaveLength(segmentCount);
    expect(beforeWrites).toBe(segmentCount);
    expect(afterWrites).toBe(1);
    expect(beforeBytes).toBe(payloadSize * segmentCount);
    expect(afterBytes).toBe(payloadSize);
    expect(beforeBytes / afterBytes).toBe(segmentCount);
    expect(afterMs).toBeLessThan(beforeMs);

    console.info(
      `[Benchmark 20 segments] Looped runFFmpegCommand: ${(beforeBytes / (1024 * 1024)).toFixed(1)} MB written in ${beforeMs.toFixed(2)} ms | runFFmpegBatch: ${(afterBytes / (1024 * 1024)).toFixed(1)} MB written in ${afterMs.toFixed(2)} ms`
    );
  }, 30000);
});

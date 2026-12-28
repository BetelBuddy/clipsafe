import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useVideoStore } from '@/stores/videoStore';

const mockFFmpegInstance = {
  on: vi.fn(),
  load: vi.fn(),
  writeFile: vi.fn(),
  exec: vi.fn(),
  readFile: vi.fn(),
  deleteFile: vi.fn(),
};

const mockFetchFile = vi.fn();
const mockToBlobURL = vi.fn();

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: vi.fn(() => mockFFmpegInstance),
}));

vi.mock('@ffmpeg/util', () => ({
  fetchFile: (...args: unknown[]) => mockFetchFile(...args),
  toBlobURL: (...args: unknown[]) => mockToBlobURL(...args),
}));

import { runFFmpegCommand } from '@/lib/ffmpeg';

describe('ffmpeg helpers', () => {
  let createdBlobs: Blob[];
  let createObjectURLSpy: ReturnType<typeof vi.fn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    createdBlobs = [];

    useVideoStore.setState({
      ffmpegLoaded: true,
      ffmpegLoading: false,
      isProcessing: false,
      processingProgress: 0,
      processingLog: [],
      processingLabel: '',
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });

    mockFetchFile.mockImplementation(async (file: File) => new Uint8Array([file.name.length]));
    mockFFmpegInstance.writeFile.mockResolvedValue(true);
    mockFFmpegInstance.exec.mockResolvedValue(0);
    mockFFmpegInstance.readFile.mockResolvedValue(new Uint8Array([1, 2, 3, 4]));
    mockFFmpegInstance.deleteFile.mockResolvedValue(true);

    createObjectURLSpy = vi.fn((blob: Blob) => {
      createdBlobs.push(blob);
      return `blob:mock-${createdBlobs.length}`;
    });
    revokeObjectURLSpy = vi.fn();

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectURLSpy,
      revokeObjectURL: revokeObjectURLSpy,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('runFFmpegCommand', () => {
    it('executes command and updates videoStore on success', async () => {
      const file = new File(['video'], 'test.mp4');

      const result = await runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');

      expect(result).toMatchObject({ url: 'blob:mock-1', size: 4 });
      const state = useVideoStore.getState();
      expect(state.isProcessing).toBe(false);
      expect(state.outputUrl).toBe('blob:mock-1');
      expect(state.outputSize).toBe(4);
      expect(state.outputFileName).toBe('output.mp4');
    });

    it('resets isProcessing to false and cleans up files when execution fails', async () => {
      const file = new File(['video'], 'test.mp4');
      mockFFmpegInstance.exec.mockRejectedValueOnce(new Error('boom'));

      await expect(
        runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4')
      ).rejects.toThrow('boom');

      const state = useVideoStore.getState();
      expect(state.isProcessing).toBe(false);
      expect(state.outputUrl).toBeNull();
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mp4');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
    });
  });
});

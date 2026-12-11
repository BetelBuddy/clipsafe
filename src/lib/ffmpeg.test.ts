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

import {
  executeFFmpeg,
  withFFmpegInputs,
  runFFmpegCommand,
  runFFmpegToolCommand,
  downloadBlob,
} from './ffmpeg';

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
      ffmpegProgress: 0,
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

  describe('executeFFmpeg', () => {
    it('executes with a single File input, resolves MIME type, and cleans up virtual files', async () => {
      const videoFile = new File(['video'], 'clip.mov', { type: 'video/quicktime' });
      const args = ['-i', 'input', 'output.mov'];

      const result = await executeFFmpeg({ input: videoFile }, args, 'output.mov');

      expect(mockFetchFile).toHaveBeenCalledWith(videoFile);
      expect(mockFFmpegInstance.writeFile).toHaveBeenCalledWith('input', new Uint8Array([8]));
      expect(mockFFmpegInstance.exec).toHaveBeenCalledWith(args);
      expect(mockFFmpegInstance.readFile).toHaveBeenCalledWith('output.mov');
      expect(result).toEqual({ url: 'blob:mock-1', size: 4 });
      expect(createdBlobs[0].type).toBe('video/quicktime');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mov');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
    });

    it('supports multiple inputs of File, string, and Uint8Array types', async () => {
      const videoFile = new File(['video'], 'input.mp4', { type: 'video/mp4' });
      const srtText = '1\n00:00:00,000 --> 00:00:01,000\nHello\n';
      const rawBytes = new Uint8Array([9, 8, 7]);
      const args = ['-i', 'input', '-i', 'subs.srt', 'output.mp4'];

      const result = await executeFFmpeg(
        {
          input: videoFile,
          'subs.srt': srtText,
          'extra.bin': rawBytes,
        },
        args,
        'output.mp4'
      );

      expect(mockFetchFile).toHaveBeenCalledTimes(1);
      expect(mockFetchFile).toHaveBeenCalledWith(videoFile);
      expect(mockFFmpegInstance.writeFile).toHaveBeenNthCalledWith(1, 'input', new Uint8Array([9]));
      expect(mockFFmpegInstance.writeFile).toHaveBeenNthCalledWith(2, 'subs.srt', srtText);
      expect(mockFFmpegInstance.writeFile).toHaveBeenNthCalledWith(3, 'extra.bin', rawBytes);
      expect(result).toEqual({ url: 'blob:mock-1', size: 4 });
      expect(createdBlobs[0].type).toBe('video/mp4');

      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mp4');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('subs.srt');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('extra.bin');
    });

    it('cleans up written inputs and output file in finally when exec fails', async () => {
      const videoFile = new File(['video'], 'a.mp4');
      const audioFile = new File(['audio'], 'b.mp3');
      mockFFmpegInstance.exec.mockRejectedValueOnce(new Error('ffmpeg exec failed'));

      await expect(
        executeFFmpeg(
          { input: videoFile, audio_input: audioFile },
          ['-i', 'input', '-i', 'audio_input', 'output.mp4'],
          'output.mp4'
        )
      ).rejects.toThrow('ffmpeg exec failed');

      expect(mockFFmpegInstance.readFile).not.toHaveBeenCalled();
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mp4');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('audio_input');
    });

    it('cleans up written inputs and output file in finally when readFile fails', async () => {
      const videoFile = new File(['video'], 'a.mp4');
      mockFFmpegInstance.readFile.mockRejectedValueOnce(new Error('readFile failed'));

      await expect(
        executeFFmpeg({ input: videoFile, 'subs.srt': '1\n...' }, ['-i', 'input', 'output.mp4'], 'output.mp4')
      ).rejects.toThrow('readFile failed');

      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mp4');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('subs.srt');
    });

    it('cleans up already-written inputs when a later writeFile fails', async () => {
      const videoFile = new File(['video'], 'a.mp4');
      mockFFmpegInstance.writeFile
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('writeFile failed'));

      await expect(
        executeFFmpeg({ input: videoFile, 'list.txt': "file 'input0.mp4'\n" }, ['-i', 'list.txt'], 'output.mp4')
      ).rejects.toThrow('writeFile failed');

      expect(mockFFmpegInstance.exec).not.toHaveBeenCalled();
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledTimes(1);
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
    });

    it('continues cleaning up remaining files even if deleteFile throws', async () => {
      const videoFile = new File(['video'], 'a.mp4');
      mockFFmpegInstance.deleteFile.mockRejectedValueOnce(new Error('ENOENT'));

      await executeFFmpeg({ input: videoFile }, ['-i', 'input', 'output.mp4'], 'output.mp4');

      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('output.mp4');
      expect(mockFFmpegInstance.deleteFile).toHaveBeenCalledWith('input');
    });
  });

  describe('withFFmpegInputs', () => {
    it('writes shared inputs once for batch runs and cleans up per-run outputs and shared inputs', async () => {
      const mediaFile = new File(['media'], 'source.mp4');
      const results: Array<{ url: string; size: number }> = [];

      await withFFmpegInputs({ input: mediaFile }, async (run) => {
        results.push(await run(['-i', 'input', '-s', '1920x1080', 'out_yt.mp4'], 'out_yt.mp4'));
        results.push(await run(['-i', 'input', '-s', '1080x1920', 'out_tt.webm'], 'out_tt.webm'));
      });

      expect(mockFFmpegInstance.writeFile).toHaveBeenCalledTimes(1);
      expect(mockFFmpegInstance.writeFile).toHaveBeenCalledWith('input', new Uint8Array([10]));
      expect(mockFFmpegInstance.exec).toHaveBeenCalledTimes(2);
      expect(results).toEqual([
        { url: 'blob:mock-1', size: 4 },
        { url: 'blob:mock-2', size: 4 },
      ]);
      expect(createdBlobs[0].type).toBe('video/mp4');
      expect(createdBlobs[1].type).toBe('video/webm');

      expect(mockFFmpegInstance.deleteFile.mock.calls).toEqual([
        ['out_yt.mp4'],
        ['out_tt.webm'],
        ['input'],
      ]);
    });

    it('cleans up failed run output and still allows subsequent batch runs before deleting shared input', async () => {
      const mediaFile = new File(['media'], 'source.mp4');
      mockFFmpegInstance.exec
        .mockRejectedValueOnce(new Error('first platform failed'))
        .mockResolvedValueOnce(0);

      const outcomes: string[] = [];

      await withFFmpegInputs({ input: mediaFile }, async (run) => {
        try {
          await run(['-i', 'input', 'out_fail.mp4'], 'out_fail.mp4');
          outcomes.push('ok');
        } catch {
          outcomes.push('err');
        }

        await run(['-i', 'input', 'out_ok.mp4'], 'out_ok.mp4');
        outcomes.push('ok');
      });

      expect(outcomes).toEqual(['err', 'ok']);
      expect(mockFFmpegInstance.writeFile).toHaveBeenCalledTimes(1);
      expect(mockFFmpegInstance.deleteFile.mock.calls).toEqual([
        ['out_fail.mp4'],
        ['out_ok.mp4'],
        ['input'],
      ]);
    });
  });

  describe('runFFmpegCommand and runFFmpegToolCommand', () => {
    it('runFFmpegCommand delegates to executeFFmpeg and updates videoStore on success', async () => {
      const file = new File(['video'], 'test.mp4');

      const result = await runFFmpegCommand(file, ['-i', 'input', 'output.mp4'], 'output.mp4');

      expect(result).toEqual({ url: 'blob:mock-1', size: 4 });
      const state = useVideoStore.getState();
      expect(state.isProcessing).toBe(false);
      expect(state.outputUrl).toBe('blob:mock-1');
      expect(state.outputSize).toBe(4);
      expect(state.outputFileName).toBe('output.mp4');
    });

    it('runFFmpegCommand resets isProcessing to false when execution fails', async () => {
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

    it('runFFmpegToolCommand sets processing label, publishes custom downloadFileName, and resets on error', async () => {
      const videoFile = new File(['video'], 'v.mp4');
      const wmFile = new File(['png'], 'wm.png');

      let labelDuringExec = '';
      mockFFmpegInstance.exec.mockImplementationOnce(async () => {
        labelDuringExec = useVideoStore.getState().processingLabel;
        expect(useVideoStore.getState().isProcessing).toBe(true);
        return 0;
      });

      const result = await runFFmpegToolCommand({
        inputs: { input: videoFile, 'wm.png': wmFile },
        args: ['-i', 'input', '-i', 'wm.png', 'output.mp4'],
        outputFileName: 'output.mp4',
        downloadFileName: 'watermarked_video.mp4',
        processingLabel: 'Adding watermark...',
      });

      expect(labelDuringExec).toBe('Adding watermark...');
      expect(result).toEqual({ url: 'blob:mock-1', size: 4 });
      const state = useVideoStore.getState();
      expect(state.isProcessing).toBe(false);
      expect(state.outputFileName).toBe('watermarked_video.mp4');

      // Verify error resets isProcessing
      mockFFmpegInstance.readFile.mockRejectedValueOnce(new Error('read error'));
      await expect(
        runFFmpegToolCommand({
          inputs: { input: videoFile, 'wm.png': wmFile },
          args: ['-i', 'input', '-i', 'wm.png', 'output.mp4'],
          outputFileName: 'output.mp4',
          downloadFileName: 'watermarked_video.mp4',
          processingLabel: 'Adding watermark...',
        })
      ).rejects.toThrow('read error');

      expect(useVideoStore.getState().isProcessing).toBe(false);
    });
  });

  describe('downloadBlob', () => {
    it('creates an object URL, triggers anchor download, and revokes URL after 60000ms', () => {
      vi.useFakeTimers();

      const clickSpy = vi.fn();
      const fakeAnchor = {
        href: '',
        download: '',
        click: clickSpy,
      } as unknown as HTMLAnchorElement;
      const createElementSpy = vi.spyOn(document, 'createElement').mockReturnValue(fakeAnchor);

      const blob = new Blob(['1\n00:00:00,000 --> 00:00:01,000\nHi\n'], { type: 'text/srt' });
      downloadBlob(blob, 'captions.srt');

      expect(createObjectURLSpy).toHaveBeenCalledWith(blob);
      expect(createElementSpy).toHaveBeenCalledWith('a');
      expect(fakeAnchor.href).toBe('blob:mock-1');
      expect(fakeAnchor.download).toBe('captions.srt');
      expect(clickSpy).toHaveBeenCalledTimes(1);

      // Must not revoke synchronously
      expect(revokeObjectURLSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(59999);
      expect(revokeObjectURLSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-1');

      createElementSpy.mockRestore();
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  NO_AUDIO_STREAM_ERROR,
  adaptArgsForSilentClip,
  buildAtempoFilter,
  commandRequiresAudioProbe,
  commandUsesDrawtext,
  injectDrawtextFont,
  makeOptionalAudioMaps,
  resolveVirtualOutputFileName,
} from '@/lib/ffmpegHelpers';
import { useVideoStore } from '@/stores/videoStore';

type LogCallback = (event: { type?: string; message: string }) => void;

const mockState = {
  logListeners: new Set<LogCallback>(),
  writtenFiles: new Map<string, Uint8Array>(),
  deletedFiles: [] as string[],
  execCalls: [] as string[][],
  execImpl: async (_args: string[]) => 0,
  readFileImpl: async (_path: string) => new Uint8Array([1, 2, 3, 4]),
};

vi.mock('@ffmpeg/ffmpeg', () => {
  class MockFFmpeg {
    loaded = true;
    on(event: string, cb: LogCallback) {
      if (event === 'log') mockState.logListeners.add(cb);
    }
    off(event: string, cb: LogCallback) {
      if (event === 'log') mockState.logListeners.delete(cb);
    }
    async load() {
      return true;
    }
    async writeFile(path: string, data: Uint8Array) {
      mockState.writtenFiles.set(path, data);
      return true;
    }
    async exec(args: string[]) {
      mockState.execCalls.push(args);
      return mockState.execImpl(args);
    }
    async readFile(path: string) {
      return mockState.readFileImpl(path);
    }
    async deleteFile(path: string) {
      mockState.deletedFiles.push(path);
      mockState.writtenFiles.delete(path);
      return true;
    }
  }
  return { FFmpeg: MockFFmpeg };
});

const mockFetchFile = vi.fn(async (_input: unknown) => new Uint8Array([9, 8, 7]));

vi.mock('@ffmpeg/util', () => ({
  toBlobURL: vi.fn(async (url: string) => url),
  fetchFile: (input: unknown) => mockFetchFile(input),
}));

import { runFFmpegCommand } from '@/lib/ffmpeg';

describe('ffmpegHelpers', () => {
  describe('buildAtempoFilter', () => {
    it('keeps every stage within [0.5, 2.0] and matches target speed', () => {
      const testSpeeds = [0.125, 0.25, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 32];
      for (const speed of testSpeeds) {
        const filter = buildAtempoFilter(speed);
        const stages = filter.split(',').map((s) => {
          const match = s.match(/^atempo=([0-9.]+)$/);
          expect(match).not.toBeNull();
          return Number(match![1]);
        });
        for (const stage of stages) {
          expect(stage).toBeGreaterThanOrEqual(0.5);
          expect(stage).toBeLessThanOrEqual(2.0);
        }
        const product = stages.reduce((acc, v) => acc * v, 1);
        expect(product).toBeCloseTo(speed, 3);
      }
    });

    it('throws on non-positive speed', () => {
      expect(() => buildAtempoFilter(0)).toThrow();
      expect(() => buildAtempoFilter(-1)).toThrow();
      expect(() => buildAtempoFilter(Number.NaN)).toThrow();
    });
  });

  describe('injectDrawtextFont', () => {
    it('injects fontfile=/font.ttf: into every drawtext filter missing fontfile', () => {
      const args = [
        '-i',
        'input',
        '-vf',
        "drawtext=text='Hello':fontsize=24,drawtext=text='World':enable='between(t\\,0\\,5)'",
        'output.mp4',
      ];
      expect(commandUsesDrawtext(args)).toBe(true);
      const result = injectDrawtextFont(args);
      expect(result[3]).toBe(
        "drawtext=fontfile=/font.ttf:text='Hello':fontsize=24,drawtext=fontfile=/font.ttf:text='World':enable='between(t\\,0\\,5)'"
      );
    });

    it('does not duplicate fontfile when already present', () => {
      const args = ['-i', 'input', '-vf', "drawtext=fontfile=/custom.ttf:text='Hi'", 'output.mp4'];
      const result = injectDrawtextFont(args);
      expect(result[3]).toBe("drawtext=fontfile=/custom.ttf:text='Hi'");
    });

    it('leaves non-drawtext commands untouched', () => {
      const args = ['-i', 'input', '-vf', 'scale=640:360', 'output.mp4'];
      expect(commandUsesDrawtext(args)).toBe(false);
      expect(injectDrawtextFont(args)).toEqual(args);
    });
  });

  describe('adaptArgsForSilentClip', () => {
    it('strips audio filters and adds -an for mixed video+audio tools', () => {
      const args = [
        '-i',
        'input',
        '-vf',
        'setpts=4.0000*PTS',
        '-af',
        'atempo=0.5,atempo=0.5',
        'output.mp4',
      ];
      expect(commandRequiresAudioProbe(args)).toBe(true);
      expect(adaptArgsForSilentClip(args)).toEqual([
        '-i',
        'input',
        '-vf',
        'setpts=4.0000*PTS',
        '-an',
        'output.mp4',
      ]);
    });

    it('throws a clear user-facing error for audio-only tools', () => {
      const args = ['-i', 'input', '-af', 'bass=g=5:f=100', '-c:v', 'copy', 'output.mp4'];
      expect(() => adaptArgsForSilentClip(args)).toThrow(NO_AUDIO_STREAM_ERROR);
    });

    it('throws a clear user-facing error for audio visualizers on silent clips', () => {
      const args = [
        '-i',
        'input',
        '-filter_complex',
        'showwaves=s=1280x720:mode=line:colors=0xff3b3b',
        '-y',
        'audio_visualizer.mp4',
      ];
      expect(commandRequiresAudioProbe(args)).toBe(true);
      expect(() => adaptArgsForSilentClip(args)).toThrow(NO_AUDIO_STREAM_ERROR);
    });

    it('throws NO_AUDIO_STREAM_ERROR for -vn audio-only extraction on silent clips', () => {
      const args = ['-i', 'input', '-vn', '-acodec', 'libmp3lame', 'output.mp3'];
      expect(commandRequiresAudioProbe(args)).toBe(true);
      expect(() => adaptArgsForSilentClip(args)).toThrow(NO_AUDIO_STREAM_ERROR);
    });

    it('strips explicit -map 0:a and audio flags for mixed video+audio commands', () => {
      const args = [
        '-i',
        'input',
        '-vf',
        'scale=640:360',
        '-map',
        '0:v',
        '-map',
        '0:a',
        '-c:a',
        'aac',
        'output.mp4',
      ];
      expect(commandRequiresAudioProbe(args)).toBe(true);
      const adapted = adaptArgsForSilentClip(args);
      expect(adapted).toContain('-an');
      expect(adapted).not.toContain('0:a');
      expect(adapted).not.toContain('-c:a');
      expect(adapted).toContain('0:v');
    });
  });

  describe('makeOptionalAudioMaps', () => {
    it('appends ? to required audio stream maps and leaves optional/video maps unchanged', () => {
      const args = [
        '-i',
        'input',
        '-map',
        '0:v',
        '-map',
        '0:a',
        '-map',
        '0:a:0',
        '-map',
        '0:a?',
        'output.mp4',
      ];
      expect(makeOptionalAudioMaps(args)).toEqual([
        '-i',
        'input',
        '-map',
        '0:v',
        '-map',
        '0:a?',
        '-map',
        '0:a:0?',
        '-map',
        '0:a?',
        'output.mp4',
      ]);
    });
  });

  describe('resolveVirtualOutputFileName', () => {
    it('extracts the last non-flag arg or falls back for empty/sequence patterns', () => {
      expect(resolveVirtualOutputFileName(['-i', 'input', 'output.webp'], 'animated.webp')).toBe(
        'output.webp'
      );
      expect(resolveVirtualOutputFileName(['-i', 'input', 'frame_%04d.png'], 'frame_0001.png')).toBe(
        'frame_0001.png'
      );
      expect(resolveVirtualOutputFileName([], 'fallback.mp4')).toBe('fallback.mp4');
    });
  });
});

describe('runFFmpegCommand', () => {
  beforeEach(() => {
    mockState.logListeners.clear();
    mockState.writtenFiles.clear();
    mockState.deletedFiles = [];
    mockState.execCalls = [];
    mockState.execImpl = async () => 0;
    mockState.readFileImpl = async () => new Uint8Array([1, 2, 3, 4]);
    mockFetchFile.mockClear();

    useVideoStore.setState({
      ffmpegLoaded: true,
      ffmpegLoading: false,
      isProcessing: false,
      outputUrl: null,
      outputSize: 0,
      outputFileName: '',
    });

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    }
  });

  it('throws on non-zero exit code, cleans up files, and resets isProcessing to false', async () => {
    mockState.execImpl = async () => {
      for (const cb of mockState.logListeners) {
        cb({ message: 'Invalid argument in filtergraph' });
      }
      return 1;
    };

    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    await expect(
      runFFmpegCommand(file, ['-i', 'input', '-vf', 'invalid', 'output.mp4'], 'output.mp4')
    ).rejects.toThrow(/FFmpeg failed \(exit code 1\): Invalid argument/);

    expect(useVideoStore.getState().isProcessing).toBe(false);
    expect(mockState.deletedFiles).toContain('input');
    expect(mockState.deletedFiles).toContain('output.mp4');
  });

  it('separates virtual output filename from downloaded filename and writes/cleans extraInputs', async () => {
    const readPaths: string[] = [];
    mockState.readFileImpl = async (path: string) => {
      readPaths.push(path);
      return new Uint8Array([1, 2, 3]);
    };

    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    const overlay = new Uint8Array([10, 20]);
    const result = await runFFmpegCommand(
      file,
      ['-i', 'input', '-i', 'overlay.png', '-y', 'virtual.webp'],
      'animated.webp',
      { extraInputs: [{ name: 'overlay.png', data: overlay }] }
    );

    expect(result.url).toBe('blob:mock-url');
    expect(readPaths).toEqual(['virtual.webp']);
    expect(useVideoStore.getState().outputFileName).toBe('animated.webp');
    expect(mockState.deletedFiles).toContain('overlay.png');
    expect(mockState.deletedFiles).toContain('virtual.webp');
  });

  it('lazy-loads /font.ttf once when drawtext is used and injects fontfile=/font.ttf:', async () => {
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' });

    await runFFmpegCommand(
      file,
      ['-i', 'input', '-vf', "drawtext=text='Hello':fontsize=24", 'output.mp4'],
      'output.mp4'
    );

    expect(mockState.execCalls[0][3]).toContain('fontfile=/font.ttf:');
    const fontFetchCalls = mockFetchFile.mock.calls.filter(([arg]) => arg === '/fonts/default.ttf');
    expect(fontFetchCalls.length).toBe(1);

    // Second drawtext call reuses cached font without re-fetching
    await runFFmpegCommand(
      file,
      ['-i', 'input', '-vf', "drawtext=text='Again':fontsize=24", 'output.mp4'],
      'output.mp4'
    );
    const fontFetchCallsAfter = mockFetchFile.mock.calls.filter(
      ([arg]) => arg === '/fonts/default.ttf'
    );
    expect(fontFetchCallsAfter.length).toBe(1);
  });

  it('probes audio once per File, strips audio filters on silent clips for mixed tools, and errors on audio-only tools', async () => {
    const silentFile = new File(['silent-video'], 'silent.mp4', { type: 'video/mp4' });
    let probeCount = 0;

    mockState.execImpl = async (args: string[]) => {
      if (args[0] === '-hide_banner') {
        probeCount++;
        for (const cb of mockState.logListeners) {
          cb({ message: '  Stream #0:0(und): Video: h264 (High), yuv420p, 1280x720' });
        }
        return 1;
      }
      return 0;
    };

    // Mixed video+audio tool should strip -af and add -an
    await runFFmpegCommand(
      silentFile,
      ['-i', 'input', '-vf', 'setpts=4.0000*PTS', '-af', 'atempo=0.5,atempo=0.5', 'output.mp4'],
      'output.mp4'
    );
    expect(probeCount).toBe(1);
    const mainExecArgs = mockState.execCalls[mockState.execCalls.length - 1];
    expect(mainExecArgs).toContain('-an');
    expect(mainExecArgs).not.toContain('-af');

    // Audio-only tool on same cached File should not re-probe and should throw clear error
    await expect(
      runFFmpegCommand(
        silentFile,
        ['-i', 'input', '-af', 'bass=g=6:f=100', '-c:v', 'copy', 'output.mp4'],
        'output.mp4'
      )
    ).rejects.toThrow(NO_AUDIO_STREAM_ERROR);
    expect(probeCount).toBe(1);
    expect(useVideoStore.getState().isProcessing).toBe(false);
  });
});

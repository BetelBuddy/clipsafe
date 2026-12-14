import { describe, it, expect } from 'vitest';
import {
  classifyFFmpegError,
  JobCancelledError,
  isJobCancelledError,
} from '@/lib/ffmpegErrors';

describe('classifyFFmpegError', () => {
  it('classifies network load failures', () => {
    const err = classifyFFmpegError(
      new TypeError('Failed to fetch https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm'),
      [],
      'load'
    );
    expect(err.category).toBe('network');
    expect(err.title).toContain('engine failed to load');
    expect(err.suggestion).toMatch(/internet connection|Retry/i);
    expect(err.technicalLogs.length).toBeGreaterThan(0);
  });

  it('classifies browser WebAssembly memory limit errors', () => {
    const err = classifyFFmpegError(
      new Error('Conversion failed (exit code 1)'),
      ['Error allocating WebAssembly memory buffer'],
      'job'
    );
    expect(err.category).toBe('memory');
    expect(err.title).toBe('Browser memory limit reached');
    expect(err.suggestion).toMatch(/720p|Medium/i);
    expect(err.technicalLogs).toContain('Error allocating WebAssembly memory buffer');
  });

  it('classifies invalid codec or container errors', () => {
    const err = classifyFFmpegError(
      new Error('Conversion failed (exit code 1)'),
      ['[mp4 @ 0x1] Could not find tag for codec vp9 in stream #0'],
      'job'
    );
    expect(err.category).toBe('codec');
    expect(err.title).toContain('Unsupported codec');
    expect(err.suggestion).toMatch(/MP4/i);
  });

  it('classifies filter syntax and filtergraph errors', () => {
    const err = classifyFFmpegError(
      new Error('Conversion failed (exit code 1)'),
      ['[AVFilterGraph] No such filter: "badfilter"'],
      'job'
    );
    expect(err.category).toBe('filter');
    expect(err.title).toContain('filter');
    expect(err.suggestion).toMatch(/filter|settings/i);
  });

  it('classifies missing audio stream errors accurately', () => {
    const err = classifyFFmpegError(
      new Error('This clip has no audio track. Please upload a file that contains audio to use this tool.'),
      [],
      'job'
    );
    expect(err.category).toBe('audio');
    expect(err.title).toBe('Missing audio track');
    expect(err.suggestion).toMatch(/audio track/i);
  });

  it('classifies invalid parameter errors accurately', () => {
    const err = classifyFFmpegError(
      new Error('End time must be greater than start time.'),
      [],
      'job'
    );
    expect(err.category).toBe('params');
    expect(err.title).toBe('Invalid tool parameters');
    expect(err.suggestion).toMatch(/Reset Defaults/i);
  });

  it('falls back to unknown category for unrecognized errors', () => {
    const err = classifyFFmpegError(new Error('Something unexpected happened'), ['raw line'], 'job');
    expect(err.category).toBe('unknown');
    expect(err.title).toBe('Video processing failed');
    expect(err.technicalLogs).toEqual(['raw line', 'Something unexpected happened']);
  });

  it('identifies cancellation errors accurately', () => {
    expect(isJobCancelledError(new JobCancelledError())).toBe(true);
    expect(isJobCancelledError(new DOMException('Aborted', 'AbortError'))).toBe(true);
    expect(isJobCancelledError(new Error('called FFmpeg.terminate()'))).toBe(true);
    expect(isJobCancelledError(new Error('Random failure'))).toBe(false);
  });
});

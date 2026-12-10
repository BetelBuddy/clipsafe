import { describe, it, expect } from 'vitest';
import { ALL_TOOL_CONFIGS } from '@/lib/toolConfigs';
import { stripAudioArgs, parseSRT } from '@/lib/ffmpegHelpers';

describe('Tool Edge Cases', () => {
  it('safely escapes special characters in text overlay & caption tools', () => {
    const nastyText = `50% Off: "Bob's" [Special]; C:\\video`;
    const textTool = ALL_TOOL_CONFIGS.TextOverlayTool;
    const res = textTool.buildArgs(
      { text: nastyText, size: 48, color: '#ffffff', position: 'bottom-center', borderW: 2, box: true, crf: 22, format: 'mp4' },
      'mp4'
    );
    const vf = res.args[res.args.indexOf('-vf') + 1];
    expect(vf).toContain('fontfile=/font.ttf');
    expect(vf).toContain("\\%");
    expect(vf).toContain("\\:");
    expect(vf).toContain("\\'");
    expect(vf).toContain("\\[");
    expect(vf).toContain("\\;");
  });

  it('rejects invalid time ranges cleanly via tool validators', () => {
    const extract = ALL_TOOL_CONFIGS.ExtractSegmentTool;
    expect(extract.validate?.({ start: 10, end: 5 }, { duration: 20, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: false, hasAudio: true })).toMatch(/greater/i);
    expect(extract.validate?.({ start: -2, end: 5 }, { duration: 20, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: false, hasAudio: true })).toMatch(/negative/i);
    expect(extract.validate?.({ start: 2, end: 8 }, { duration: 20, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: false, hasAudio: true })).toBeNull();

    const frameAt = ALL_TOOL_CONFIGS.FrameAtTimeTool;
    expect(frameAt.validate?.({ time: 25 }, { duration: 10, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: false, hasAudio: true })).toMatch(/exceeds/i);
  });

  it('handles multi-file video inputs accurately across layout & transition tools', () => {
    const grid2x2 = ALL_TOOL_CONFIGS.Grid2x2Tool.buildArgs(
      { cellWidth: 640, cellHeight: 360, crf: 22, format: 'mp4' },
      'mp4',
      { duration: 10, width: 1280, height: 720, extraVideoCount: 3, extraVideoNames: ['input_1', 'input_2', 'input_3'], hasExtraFile: false, hasAudio: true }
    );
    expect(grid2x2.args.filter((a) => a === '-i')).toHaveLength(4);
    expect(grid2x2.args.join(' ')).toContain('[3:v]');

    const grid3x3 = ALL_TOOL_CONFIGS.Grid3x3Tool.buildArgs(
      { cellWidth: 320, cellHeight: 180, crf: 22, format: 'mp4' },
      'mp4',
      { duration: 10, width: 1280, height: 720, extraVideoCount: 8, extraVideoNames: ['input_1', 'input_2', 'input_3', 'input_4', 'input_5', 'input_6', 'input_7', 'input_8'], hasExtraFile: false, hasAudio: true }
    );
    expect(grid3x3.args.filter((a) => a === '-i')).toHaveLength(9);
    expect(grid3x3.args.join(' ')).toContain('[8:v]');

    const wipe = ALL_TOOL_CONFIGS.WipeLeftTransitionTool.buildArgs(
      { duration: 1.2, offset: 3, resolution: '1280x720', bgColor: '#000000', crf: 22, format: 'mp4' },
      'mp4',
      { duration: 10, width: 1280, height: 720, extraVideoCount: 1, extraVideoNames: ['input_1'], hasExtraFile: false, hasAudio: true }
    );
    expect(wipe.args.filter((a) => a === '-i')).toHaveLength(2);
    expect(wipe.args.join(' ')).toContain('xfade=transition=wipeleft');

    const imgOverlay = ALL_TOOL_CONFIGS.ImageOverlayTool.buildArgs(
      { position: 'top-right', width: 200, opacity: 0.85, margin: 20, crf: 22, format: 'mp4' },
      'mp4',
      { duration: 10, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: true, extraFileName: 'overlay_img', hasAudio: true }
    );
    expect(imgOverlay.args).toContain('overlay_img');

    const lut = ALL_TOOL_CONFIGS.LutImportTool.buildArgs(
      { fallbackPreset: 'cinema', contrast: 1.05, saturation: 1.05, crf: 22, format: 'mp4' },
      'mp4',
      { duration: 10, width: 1280, height: 720, extraVideoCount: 0, extraVideoNames: [], hasExtraFile: true, extraFileName: 'custom.cube', hasAudio: true }
    );
    expect(lut.args.join(' ')).toContain('lut3d=file=custom.cube');
  });

  it('produces valid ZIP extraction patterns for ExtractFramesTool and EveryNthFrameTool', () => {
    const ef = ALL_TOOL_CONFIGS.ExtractFramesTool.buildArgs({ fps: 2, format: 'png', width: 0 }, 'mp4');
    expect(ef.outputFileName).toBe('extracted_frames.zip');
    expect(ef.outputPattern).toEqual({ prefix: 'frame_', ext: 'png', maxPreviews: 12 });

    const nth = ALL_TOOL_CONFIGS.EveryNthFrameTool.buildArgs({ n: 10, format: 'jpg', width: 640 }, 'mp4');
    expect(nth.outputFileName).toBe('every_10th_frames.zip');
    expect(nth.outputPattern).toEqual({ prefix: 'nth_', ext: 'jpg', maxPreviews: 12 });
  });

  it('produces zero-audio-safe commands via stripAudioArgs fallback', () => {
    const speed = ALL_TOOL_CONFIGS.SpeedChangeTool.buildArgs({ speed: 2, keepAudio: true, crf: 22, format: 'mp4' }, 'mp4');
    const silentArgs = stripAudioArgs(speed.args);
    expect(silentArgs).not.toContain('-af');
    expect(silentArgs).toContain('-an');
  });

  it('parses standard SRT and WebVTT cues accurately', () => {
    const srt = `1\r\n00:00:01,000 --> 00:00:03,500\r\n<b>Hello</b> world!\r\n\r\n2\r\n00:00:04.000 --> 00:00:06.250\r\nSecond cue`;
    const cues = parseSRT(srt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toEqual({ id: 1, start: 1, end: 3.5, text: 'Hello world!' });
    expect(cues[1]).toEqual({ id: 2, start: 4, end: 6.25, text: 'Second cue' });
  });
});

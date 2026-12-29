import { describe, it, expect } from 'vitest';
import {
  COMPRESS_PRESETS,
  calculateTargetBitrate,
  estimateCompressedSizeBytes,
  buildCompressArgs,
  CONVERT_FORMATS,
  buildConvertArgs,
  clampTrimRange,
  buildTrimArgs,
  RESIZE_PRESETS,
  buildResizeArgs,
  buildCropArgs,
  estimateGifSizeBytes,
  buildGifArgs,
  buildAudioEnhanceArgs,
  buildAudioExtractArgs,
  buildAudioRemoveArgs,
  buildAudioReplaceArgs,
  COLOR_PRESETS,
  DEFAULT_COLOR_ADJUSTMENTS,
  buildColorCssFilter,
  buildColorFFmpegArgs,
  buildMergeNormalizedArgs,
  parseTimestampToken,
  parseSplitTimestamps,
  computeSplitSegments,
  buildSplitCommands,
  parseSubtitlesRobust,
  serializeSrtCues,
  serializeVttCues,
  buildSubtitlesBurnInArgs,
  buildSubtitlesSoftMuxArgs,
  buildFrameRateArgs,
  buildLoopArgs,
  buildReverseArgs,
  buildRotateArgs,
  buildSpeedArgs,
  buildWatermarkArgs,
  buildStripMetadataArgs,
  computeAspectRatio,
  parseDetailedMediaProbe,
} from '@/lib/standaloneToolBuilders';

describe('standaloneToolBuilders — CompressTool', () => {
  it('includes Discord 8MB, WhatsApp 16MB, Email/Discord 25MB, and backward-compatible SEO presets', () => {
    const ids = COMPRESS_PRESETS.map((p) => p.id);
    expect(ids).toContain('discord-8mb');
    expect(ids).toContain('whatsapp-16mb');
    expect(ids).toContain('discord-25mb');
    expect(ids).toContain('max');
    expect(ids).toContain('balanced');
    expect(ids).toContain('social');
    expect(ids).toContain('tiny');
  });

  it('calculates accurate video & audio bitrates for target MB and duration', () => {
    // 8 MB over 60 seconds -> ~1026 kbps total (with 6% margin)
    const res = calculateTargetBitrate(8, 60, false);
    expect(res.usedTargetSize).toBe(true);
    expect(res.videoBitrateKbps).toBeGreaterThan(700);
    expect(res.videoBitrateKbps).toBeLessThan(1100);
    expect(res.audioBitrateKbps).toBe(96);
    expect(res.maxHeight).toBe(720);

    // Muted video gets full bitrate budget
    const muted = calculateTargetBitrate(8, 60, true);
    expect(muted.audioBitrateKbps).toBe(0);
    expect(muted.videoBitrateKbps).toBeGreaterThan(res.videoBitrateKbps);
  });

  it('auto-downscales to 480p when target bitrate is very low and handles zero duration safely', () => {
    const tight = calculateTargetBitrate(8, 300, false);
    expect(tight.maxHeight).toBe(480);
    expect(tight.videoBitrateKbps).toBeGreaterThanOrEqual(150);

    const zeroDur = calculateTargetBitrate(8, 0, false);
    expect(zeroDur.usedTargetSize).toBe(false);
    expect(Number.isFinite(zeroDur.videoBitrateKbps)).toBe(true);
  });

  it('builds audio-safe, web-compatible MP4 args with yuv420p, faststart, and even dimensions', () => {
    const { args } = buildCompressArgs({ presetId: 'discord-8mb', durationSec: 30 });
    expect(args).toContain('-map');
    expect(args).toContain('0:a:0?');
    expect(args).toContain('-b:v');
    expect(args).toContain('yuv420p');
    expect(args).toContain('+faststart');

    const muted = buildCompressArgs({ presetId: 'balanced', durationSec: 30, removeAudio: true });
    expect(muted.args).toContain('-an');
    expect(muted.args).not.toContain('0:a:0?');
    expect(muted.args).toContain('-crf');

    expect(estimateCompressedSizeBytes({ presetId: 'discord-8mb', durationSec: 30, originalSizeBytes: 50_000_000 })).toBeLessThan(8 * 1024 * 1024);
  });
});

describe('standaloneToolBuilders — ConvertTool', () => {
  it('supports full codec/container matrix (MP4, WebM VP9/VP8, MOV, MKV, GIF, MP3, WAV, AAC, FLAC)', () => {
    const ids = CONVERT_FORMATS.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['mp4', 'webm', 'mov', 'mkv', 'gif', 'mp3', 'wav', 'aac', 'flac']));

    const mp4 = buildConvertArgs({ formatId: 'mp4', quality: 'high' });
    expect(mp4.args).toContain('libx264');
    expect(mp4.args).toContain('yuv420p');
    expect(mp4.args).toContain('+faststart');
    expect(mp4.args).toContain('0:a:0?');

    const vp9 = buildConvertArgs({ formatId: 'webm', webmCodec: 'vp9' });
    expect(vp9.args).toContain('libvpx-vp9');
    expect(vp9.args).toContain('libopus');

    const vp8 = buildConvertArgs({ formatId: 'webm', webmCodec: 'vp8' });
    expect(vp8.args).toContain('libvpx');
    expect(vp8.args).toContain('libopus');

    const gif = buildConvertArgs({ formatId: 'gif', quality: 'balanced' });
    expect(gif.args.join(' ')).toContain('palettegen');
    expect(gif.args.join(' ')).toContain('paletteuse');

    const flac = buildConvertArgs({ formatId: 'flac' });
    expect(flac.args).toContain('-vn');
    expect(flac.args).toContain('flac');
    expect(flac.outputFileName).toBe('output.flac');

    const wav = buildConvertArgs({ formatId: 'wav' });
    expect(wav.args).toContain('pcm_s16le');
  });
});

describe('standaloneToolBuilders — TrimTool', () => {
  it('validates and clamps start/end ranges against video duration', () => {
    expect(clampTrimRange(5, 2, 10).error).toMatch(/greater than start/i);
    expect(clampTrimRange(12, 15, 10).error).toBeTruthy();
    const valid = clampTrimRange(2, 20, 10);
    expect(valid.error).toBeNull();
    expect(valid.end).toBe(10);
  });

  it('builds fast stream-copy vs frame-accurate re-encode trim commands', () => {
    const fast = buildTrimArgs({ startTime: 2, endTime: 8, duration: 10, fastCopy: true, inputExt: 'mov' });
    expect(fast.error).toBeNull();
    expect(fast.outputFileName).toBe('trimmed.mov');
    expect(fast.args).toContain('-c');
    expect(fast.args).toContain('copy');
    expect(fast.args).toContain('-avoid_negative_ts');

    const accurate = buildTrimArgs({ startTime: 1.5, endTime: 4.5, duration: 10, fastCopy: false });
    expect(accurate.error).toBeNull();
    expect(accurate.args).toContain('libx264');
    expect(accurate.args).toContain('yuv420p');
    expect(accurate.args).toContain('+faststart');
    expect(accurate.args[accurate.args.indexOf('-t') + 1]).toBe('3.000');
  });
});

describe('standaloneToolBuilders — ResizeTool', () => {
  it('enforces even dimensions for H.264 compatibility and supports pad/crop/stretch fit modes', () => {
    expect(RESIZE_PRESETS.some((p) => p.id === 'reels' && p.w === 1080 && p.h === 1920)).toBe(true);
    expect(RESIZE_PRESETS.some((p) => p.id === 'portrait-4-5' && p.w === 1080 && p.h === 1350)).toBe(true);

    const odd = buildResizeArgs({ width: 853, height: 479, fitMode: 'pad', padColor: '#18181b' });
    expect(odd.safeWidth % 2).toBe(0);
    expect(odd.safeHeight % 2).toBe(0);
    const vf = odd.args[odd.args.indexOf('-vf') + 1];
    expect(vf).toContain('pad=');
    expect(vf).toContain('0x18181b');
    expect(vf).toContain('setsar=1');

    const cropFit = buildResizeArgs({ width: 1080, height: 1920, fitMode: 'crop' });
    expect(cropFit.args[cropFit.args.indexOf('-vf') + 1]).toContain('crop=1080:1920');
  });

  it('validates crop bounds and snaps odd crop dimensions to even', () => {
    expect(buildCropArgs({ cropW: 10, cropH: 10, cropX: 0, cropY: 0 }).error).toBeTruthy();
    expect(buildCropArgs({ cropW: 200, cropH: 200, cropX: 1920, cropY: 0, sourceWidth: 1920, sourceHeight: 1080 }).error).toBeTruthy();

    const ok = buildCropArgs({ cropW: 501, cropH: 503, cropX: 10, cropY: 20, sourceWidth: 1920, sourceHeight: 1080 });
    expect(ok.error).toBeNull();
    expect(ok.args[ok.args.indexOf('-vf') + 1]).toContain('crop=500:502:10:20');
  });
});

describe('standaloneToolBuilders — GifMakerTool', () => {
  it('builds 2-pass palettegen/paletteuse args with dithering and loop mapping', () => {
    const inf = buildGifArgs({ startTime: 0, endTime: 4, duration: 10, fps: 15, width: 480, dither: 'bayer', loopCount: 0 });
    expect(inf.error).toBeNull();
    const vf = inf.args[inf.args.indexOf('-vf') + 1];
    expect(vf).toContain('palettegen=stats_mode=diff');
    expect(vf).toContain('paletteuse=dither=bayer:bayer_scale=3');
    expect(inf.args[inf.args.indexOf('-loop') + 1]).toBe('0');

    const once = buildGifArgs({ startTime: 0, endTime: 3, duration: 10, fps: 10, width: 360, loopCount: 1 });
    expect(once.args[once.args.indexOf('-loop') + 1]).toBe('-1');

    expect(estimateGifSizeBytes({ durationSec: 5, fps: 15, width: 480, dither: 'floyd_steinberg' }))
      .toBeGreaterThan(estimateGifSizeBytes({ durationSec: 5, fps: 15, width: 480, dither: 'none' }));
  });
});

describe('standaloneToolBuilders — AudioTool', () => {
  it('builds gain, EBU R128 loudnorm, and fade in/out filters cleanly', () => {
    const { args } = buildAudioEnhanceArgs({
      volumeDb: 4.5,
      loudnorm: true,
      fadeInSec: 1.5,
      fadeOutSec: 2,
      durationSec: 20,
    });
    const af = args[args.indexOf('-af') + 1];
    expect(af).toContain('volume=4.5dB');
    expect(af).toContain('loudnorm=I=-16:TP=-1.5:LRA=11');
    expect(af).toContain('afade=t=in:st=0:d=1.50');
    expect(af).toContain('afade=t=out:st=18.00:d=2.00');
  });

  it('builds extract, remove, and replace audio commands', () => {
    expect(buildAudioExtractArgs('flac').args).toContain('flac');
    expect(buildAudioExtractArgs('mp3', '320k').args).toContain('320k');
    expect(buildAudioRemoveArgs().args).toContain('-an');
    const rep = buildAudioReplaceArgs();
    expect(rep.args).toContain('aac');
    expect(rep.args).toContain('-shortest');
  });
});

describe('standaloneToolBuilders — ColorTool', () => {
  it('synchronizes CSS filter preview with FFmpeg eq/hue/colorbalance/vignette/unsharp', () => {
    expect(buildColorCssFilter(DEFAULT_COLOR_ADJUSTMENTS)).toBe('none');
    expect(buildColorFFmpegArgs(DEFAULT_COLOR_ADJUSTMENTS).vf).toBe('null');

    const vintage = COLOR_PRESETS.find((p) => p.id === 'vintage')!;
    const adj = { ...vintage.values, presetId: vintage.id };
    const css = buildColorCssFilter(adj);
    expect(css).toContain('brightness(');
    expect(css).toContain('contrast(');
    expect(css).toContain('saturate(');
    expect(css).toContain('sepia(');

    const { vf } = buildColorFFmpegArgs({ ...adj, sharpen: 1.2 });
    expect(vf).toContain('eq=');
    expect(vf).toContain('hue=');
    expect(vf).toContain('colorbalance=');
    expect(vf).toContain('vignette=');
    expect(vf).toContain('unsharp=');
  });
});

describe('standaloneToolBuilders — MergeTool', () => {
  it('normalizes mismatched resolutions, fps, and mixed silent/audio clips with anullsrc', () => {
    const { args } = buildMergeNormalizedArgs({
      clips: [
        { inputName: 'input0.mp4', duration: 5, width: 1920, height: 1080, hasAudio: true },
        { inputName: 'input1.mp4', duration: 3, width: 1080, height: 1920, hasAudio: false },
      ],
      targetWidth: 1280,
      targetHeight: 720,
      targetFps: 30,
      fitMode: 'pad',
    });
    const fc = args[args.indexOf('-filter_complex') + 1];
    expect(fc).toContain('setsar=1');
    expect(fc).toContain('fps=30');
    expect(fc).toContain('anullsrc=r=48000:cl=stereo:d=3.000[a1]');
    expect(fc).toContain('concat=n=2:v=1:a=1[outv][outa]');
    expect(args).toContain('-map');
    expect(args).toContain('[outa]');
  });

  it('concatenates video-only cleanly when no clip has audio', () => {
    const { args } = buildMergeNormalizedArgs({
      clips: [
        { inputName: 'input0.mp4', duration: 4, width: 640, height: 480, hasAudio: false },
        { inputName: 'input1.mp4', duration: 6, width: 1280, height: 720, hasAudio: false },
      ],
      targetWidth: 1280,
      targetHeight: 720,
    });
    const fc = args[args.indexOf('-filter_complex') + 1];
    expect(fc).toContain('concat=n=2:v=1:a=0[outv]');
    expect(args).toContain('-an');
  });
});

describe('standaloneToolBuilders — SplitTool', () => {
  it('parses SS, MM:SS, and HH:MM:SS timestamps and computes segments cleanly', () => {
    expect(parseTimestampToken('45')).toBe(45);
    expect(parseTimestampToken('1:30')).toBe(90);
    expect(parseTimestampToken('01:02:03.5')).toBe(3723.5);
    expect(parseTimestampToken('bad')).toBeNull();

    const parsed = parseSplitTimestamps('1:00, 15, 30, 15, 999', 120);
    expect(parsed.points).toEqual([15, 30, 60]);
    expect(parsed.invalidTokens).toEqual([]);

    const plan = computeSplitSegments({ mode: 'timestamps', totalDuration: 100, timestampsText: '0:25, 1:10' });
    expect(plan.error).toBeNull();
    expect(plan.segments).toHaveLength(3);
    expect(plan.segments[0]).toMatchObject({ start: 0, end: 25, duration: 25 });
    expect(plan.segments[1]).toMatchObject({ start: 25, end: 70, duration: 45 });
    expect(plan.segments[2]).toMatchObject({ start: 70, end: 100, duration: 30 });

    const cmds = buildSplitCommands(plan.segments, false);
    expect(cmds).toHaveLength(3);
    expect(cmds[0].args).toContain('libx264');
  });

  it('rejects invalid timestamps and zero duration', () => {
    expect(computeSplitSegments({ mode: 'equal', totalDuration: 0, parts: 2 }).error).toBeTruthy();
    expect(computeSplitSegments({ mode: 'timestamps', totalDuration: 60, timestampsText: 'abc' }).error).toMatch(/Invalid timestamp/i);
  });
});

describe('standaloneToolBuilders — SubtitlesTool', () => {
  it('parses SRT and WebVTT including short MM:SS.mmm timestamps, BOM, NOTE blocks, and cue settings', () => {
    const vtt = `\uFEFFWEBVTT\n\nNOTE comment block\n\n00:01.500 --> 00:04.250 align:start\nHello <b>world</b>!\n\n00:05.000 --> 00:03.000\nInvalid reversed cue\n\n00:06.000 --> 00:09.500\nSecond cue: 100% safe`;
    const { cues, warnings } = parseSubtitlesRobust(vtt);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ start: 1.5, end: 4.25, text: 'Hello world!' });
    expect(cues[1].text).toBe('Second cue: 100% safe');
    expect(warnings).toHaveLength(1);

    const srt = serializeSrtCues(cues);
    expect(srt).toContain('00:00:01,500 --> 00:00:04,250');
    const outVtt = serializeVttCues(cues);
    expect(outVtt.startsWith('WEBVTT')).toBe(true);

    const burn = buildSubtitlesBurnInArgs(cues, {
      fontSize: 32,
      position: 'bottom',
      fontColor: 'yellow',
      outlineWidth: 2,
      outlineColor: 'black',
      boxEnabled: true,
      boxColor: 'black@0.65',
    });
    const vf = burn.args[burn.args.indexOf('-vf') + 1];
    expect(vf).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(burn.extraInputs).toHaveLength(1);
    expect(burn.extraInputs[0].name).toBe('captions.ass');
    const assData = String(burn.extraInputs[0].data);
    expect(assData).toContain('[Events]');
    expect(assData).toContain('Dialogue: 0,0:00:01.50,0:00:04.25,Default,,0,0,0,,Hello world!');
    expect(assData).toContain('Second cue: 100% safe');

    const soft = buildSubtitlesSoftMuxArgs();
    expect(soft.outputFileName).toBe('subtitled_soft.mkv');
    expect(soft.args).toContain('-c:s');
  });
});

describe('standaloneToolBuilders — FrameRate, Loop, Reverse, Utilities, Metadata', () => {
  it('clamps FrameRate FPS and supports frame blending', () => {
    const clamped = buildFrameRateArgs({ fps: 999, mode: 'blend' });
    expect(clamped.safeFps).toBe(120);
    expect(clamped.args[clamped.args.indexOf('-vf') + 1]).toContain('tblend=all_mode=average');
  });

  it('clamps Loop count and supports copy, reencode, and boomerang modes', () => {
    const clamped = buildLoopArgs({ loops: 500, mode: 'copy' });
    expect(clamped.safeLoops).toBe(50);
    expect(clamped.args).toContain('+genpts');

    const boom = buildLoopArgs({ loops: 3, mode: 'boomerang' });
    expect(boom.args.join(' ')).toContain('reverse');
  });

  it('builds audio-safe Reverse and Boomerang commands', () => {
    const revAudio = buildReverseArgs({ includeAudio: true, mode: 'reverse' });
    expect(revAudio.args).toContain('-af');
    expect(revAudio.args).toContain('areverse');
    expect(revAudio.args).toContain('yuv420p');

    const boom = buildReverseArgs({ includeAudio: false, mode: 'boomerang' });
    expect(boom.args.join(' ')).toContain('concat=n=2:v=1:a=0');
  });

  it('chains atempo safely for 0.25x and 4x speeds in UtilitiesTool', () => {
    const slow = buildSpeedArgs({ speed: 0.25 });
    expect(slow.args[slow.args.indexOf('-af') + 1]).toBe('atempo=0.5,atempo=0.5');

    const fast = buildSpeedArgs({ speed: 4 });
    expect(fast.args[fast.args.indexOf('-af') + 1]).toBe('atempo=2.0,atempo=2');

    const muted = buildSpeedArgs({ speed: 2, muteAudio: true });
    expect(muted.args).toContain('-an');
    expect(muted.args).not.toContain('-af');

    expect(buildRotateArgs('vflip').args.join(' ')).toContain('vflip');
    expect(buildWatermarkArgs({ position: 'tr', scalePct: 25, opacity: 75 }).args.join(' ')).toContain('colorchannelmixer=aa=0.75');
    expect(buildStripMetadataArgs().args).toContain('-map_metadata');
  });

  it('parses detailed container, aspect ratio, codecs, and bitrates from FFmpeg probe logs', () => {
    const logs = [
      "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'input':",
      '  Duration: 00:01:30.50, start: 0.000000, bitrate: 3450 kb/s',
      '  Stream #0:0(und): Video: h264 (High), yuv420p, 1920x1080 [SAR 1:1 DAR 16:9], 3250 kb/s, 30 fps',
      '  Stream #0:1(und): Audio: aac (LC), 48000 Hz, stereo, fltp, 192 kb/s',
    ];
    const probe = parseDetailedMediaProbe(logs);
    expect(probe.containerFormat).toContain('mp4');
    expect(probe.aspectRatio).toBe('16:9');
    expect(probe.videoCodec).toBe('h264');
    expect(probe.videoBitrate).toBe('3250 kb/s');
    expect(probe.audioCodec).toBe('aac');
    expect(probe.audioBitrate).toBe('192 kb/s');
    expect(probe.streamCount).toBe(2);
    expect(computeAspectRatio(1080, 1350)).toBe('4:5');
  });
});

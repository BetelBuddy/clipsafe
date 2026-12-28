import { describe, it, expect } from 'vitest';
import {
  escapeDrawtext,
  buildDrawtextFilter,
  buildAtempoChain,
  sanitizeColor,
  ensureEven,
  buildFitScaleFilter,
  getVideoEncodeArgs,
  getMimeType,
  validateTimeRange,
  stripAudioArgs,
  buildPosterizeFilter,
  parseSilenceDetectLogs,
  parseSceneDetectLogs,
  parseFFmpegMetadataLogs,
  createZipBlob,
  FFMPEG_FONT_PATH,
} from '@/lib/ffmpegHelpers';

describe('ffmpegHelpers', () => {
  it('escapes dangerous characters in drawtext strings safely', () => {
    const raw = `Hello: 'World' 100% [test]; C:\\path\nLine2`;
    const escaped = escapeDrawtext(raw);
    expect(escaped).toContain('\\\\');
    expect(escaped).toContain("\\'");
    expect(escaped).toContain('\\:');
    expect(escaped).toContain('\\%');
    expect(escaped).toContain('\\;');
    expect(escaped).toContain('\\[');
    expect(escaped).toContain('\\]');
    expect(escaped).toContain('\\n');
  });

  it('always includes fontfile=/font.ttf in buildDrawtextFilter', () => {
    const f = buildDrawtextFilter({
      text: "It's 50% off: now!",
      fontSize: 42,
      fontColor: '#ffcc00',
      borderW: 3,
      box: true,
    });
    expect(f).toContain(`fontfile=${FFMPEG_FONT_PATH}`);
    expect(f).toContain('fontsize=42');
    expect(f).toContain('fontcolor=0xffcc00');
    expect(f).toContain('borderw=3');
    expect(f).toContain('box=1');
    expect(f).toContain("\\'");
    expect(f).toContain('%%');
  });

  it('chains atempo strictly within [0.5, 2.0] for extreme speeds', () => {
    const speeds = [0.25, 0.35, 0.5, 1, 1.5, 2, 4, 8, 16, 32];
    for (const s of speeds) {
      const chain = buildAtempoChain(s);
      const parts = chain.split(',');
      let product = 1;
      for (const part of parts) {
        const m = part.match(/^atempo=([\d.]+)$/);
        expect(m, `Invalid atempo token: ${part}`).toBeTruthy();
        const val = parseFloat(m![1]);
        expect(val).toBeGreaterThanOrEqual(0.5);
        expect(val).toBeLessThanOrEqual(2.0);
        product *= val;
      }
      expect(product).toBeCloseTo(s, 2);
    }
  });

  it('sanitizes FFmpeg colors and rejects injection payloads', () => {
    expect(sanitizeColor('#ff00aa')).toBe('0xff00aa');
    expect(sanitizeColor('white@0.5')).toBe('white@0.5');
    expect(sanitizeColor('red;drawbox=0')).toBe('white');
    expect(sanitizeColor('', 'black')).toBe('black');
  });

  it('ensures even dimensions for libx264 compatibility', () => {
    expect(ensureEven(1279)).toBe(1280);
    expect(ensureEven(720)).toBe(720);
    expect(ensureEven(1, 64)).toBe(64);
  });

  it('builds fit/crop/stretch scale filters with even output dimensions', () => {
    expect(buildFitScaleFilter(1081, 1921, 'pad')).toContain('1082:1922');
    expect(buildFitScaleFilter(1080, 1080, 'crop')).toContain('crop=1080:1080');
    expect(buildFitScaleFilter(1280, 720, 'stretch')).toContain('scale=1280:720');
  });

  it('returns valid browser-supported codec args for all formats', () => {
    expect(getVideoEncodeArgs('mp4', 22).args).toContain('libx264');
    expect(getVideoEncodeArgs('webm', 28).args).toContain('libvpx');
    expect(getVideoEncodeArgs('avi', 24).args).toContain('mpeg4');
    expect(getVideoEncodeArgs('mp4', 22, 'fast', false).args).toContain('-an');
  });

  it('maps all expected media, image, archive, and text MIME types', () => {
    expect(getMimeType('clip.mp4')).toBe('video/mp4');
    expect(getMimeType('clip.webm')).toBe('video/webm');
    expect(getMimeType('clip.mov')).toBe('video/quicktime');
    expect(getMimeType('clip.mkv')).toBe('video/x-matroska');
    expect(getMimeType('anim.gif')).toBe('image/gif');
    expect(getMimeType('anim.webp')).toBe('image/webp');
    expect(getMimeType('anim.apng')).toBe('image/apng');
    expect(getMimeType('frame.png')).toBe('image/png');
    expect(getMimeType('frame.jpg')).toBe('image/jpeg');
    expect(getMimeType('track.mp3')).toBe('audio/mpeg');
    expect(getMimeType('track.wav')).toBe('audio/wav');
    expect(getMimeType('track.ogg')).toBe('audio/ogg');
    expect(getMimeType('track.flac')).toBe('audio/flac');
    expect(getMimeType('track.aac')).toBe('audio/aac');
    expect(getMimeType('track.m4a')).toBe('audio/mp4');
    expect(getMimeType('subs.srt')).toBe('application/x-subrip');
    expect(getMimeType('subs.vtt')).toBe('text/vtt');
    expect(getMimeType('report.json')).toBe('application/json');
    expect(getMimeType('notes.txt')).toBe('text/plain');
    expect(getMimeType('frames.zip')).toBe('application/zip');
    expect(getMimeType('CLIP.MP4?download=1')).toBe('video/mp4');
    expect(getMimeType('unknown.xyz')).toBe('application/octet-stream');
  });

  it('validates time ranges accurately', () => {
    expect(validateTimeRange(0, 5, 10)).toBeNull();
    expect(validateTimeRange(-1, 5, 10)).toMatch(/negative/i);
    expect(validateTimeRange(5, 5, 10)).toMatch(/greater/i);
    expect(validateTimeRange(8, 3, 10)).toMatch(/greater/i);
    expect(validateTimeRange(12, 15, 10)).toMatch(/duration/i);
  });

  it('strips audio flags cleanly for zero-audio videos', () => {
    const args = ['-i', 'input', '-vf', 'setpts=0.5*PTS', '-af', 'atempo=2.0', '-c:v', 'libx264', '-c:a', 'aac', '-y', 'out.mp4'];
    const stripped = stripAudioArgs(args);
    expect(stripped).not.toContain('-af');
    expect(stripped).not.toContain('atempo=2.0');
    expect(stripped).not.toContain('-c:a');
    expect(stripped).toContain('-an');
    expect(stripped[stripped.length - 1]).toBe('out.mp4');
  });

  it('builds valid lutrgb posterize filter', () => {
    const f = buildPosterizeFilter(4);
    expect(f).toContain('lutrgb=');
    expect(f).not.toContain('posterize=');
  });

  it('parses FFmpeg silence, scene, and metadata logs', () => {
    const silences = parseSilenceDetectLogs([
      '[silencedetect @ 0x1] silence_start: 1.25',
      '[silencedetect @ 0x1] silence_end: 3.75 | silence_duration: 2.5',
    ]);
    expect(silences).toHaveLength(1);
    expect(silences[0]).toEqual({ index: 1, start: 1.25, end: 3.75, duration: 2.5 });

    const scenes = parseSceneDetectLogs([
      '[Parsed_showinfo_1 @ 0x1] n:  45 pts: 1500 pts_time:1.500 pos:1234',
      '[Parsed_showinfo_1 @ 0x1] n: 120 pts: 4000 pts_time:4.000 pos:5678',
    ]);
    expect(scenes).toHaveLength(2);
    expect(scenes[1]).toEqual({ index: 2, frame: 120, time: 4 });

    const probe = parseFFmpegMetadataLogs([
      '  Duration: 00:01:30.50, start: 0.000000, bitrate: 2450 kb/s',
      '  Stream #0:0(und): Video: h264 (High), yuv420p, 1920x1080, 2300 kb/s, 30 fps',
      '  Stream #0:1(und): Audio: aac (LC), 48000 Hz, stereo, fltp, 128 kb/s',
    ]);
    expect(probe.durationSec).toBeCloseTo(90.5, 1);
    expect(probe.resolution).toBe('1920x1080');
    expect(probe.videoCodec).toBe('h264');
    expect(probe.fps).toBe(30);
    expect(probe.hasAudio).toBe(true);
    expect(probe.audioCodec).toBe('aac');
    expect(probe.sampleRate).toBe('48000 Hz');
  });

  it('creates a valid PKZIP archive blob from in-memory files', async () => {
    const blob = createZipBlob([
      { name: 'frame_0001.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
      { name: 'frame_0002.png', data: new Uint8Array([137, 80, 78, 71, 4, 5, 6]) },
    ]);
    expect(blob.type).toBe('application/zip');
    expect(blob.size).toBeGreaterThan(80);
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    // PK\x03\x04 local file header signature
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
  });
});

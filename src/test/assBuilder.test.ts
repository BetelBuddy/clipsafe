import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildAssFilter,
  buildAssScript,
  CAPTIONS_ASS_FILE,
  colorToAss,
  colorToAssInline,
  escapeAssText,
  formatAssTimestamp,
  parseColorWithAlpha,
} from '@/lib/assBuilder';
import { commandUsesAss } from '@/lib/ffmpegHelpers';
import { ALL_TOOL_CONFIGS } from '@/lib/toolConfigs';

describe('assBuilder shared module', () => {
  it('parses FFmpeg color@alpha strings and converts them to ASS &HAABBGGRR', () => {
    expect(parseColorWithAlpha('black@0.65')).toEqual({ color: 'black', opacity: 0.65 });
    expect(colorToAss('black@0.6')).toBe('&H66000000');
    expect(colorToAss('0xFF8800')).toBe('&H000088FF');
    expect(colorToAss('cyan', 1)).toBe('&H00FFFF00');
    expect(colorToAssInline('#facc15')).toBe('&H15CCFA&');
  });

  it('builds a valid ASS script with escaped user text and multi-segment karaoke tags', () => {
    const ass = buildAssScript(
      {
        fontSize: 48,
        primaryColor: 'white',
        outlineWidth: 3,
        outlineColor: 'black',
        bgEnabled: false,
        bold: true,
        alignment: 2,
        marginV: 40,
      },
      [
        {
          start: 0.5,
          end: 2.0,
          text: 'Hello {\\b1}world{\\b0}\nline2',
          overrideTags: '\\fad(200,200)',
        },
        {
          start: 2.0,
          end: 3.5,
          segments: [
            { text: 'One ', tags: '\\c&H888888&' },
            { text: '{Two}', tags: '\\c&H00FFFF&' },
          ],
        },
      ],
    );

    expect(ass).toContain('[Script Info]');
    expect(ass).toContain('[V4+ Styles]');
    expect(ass).toContain('[Events]');
    expect(ass).toContain('{\\fad(200,200)}Hello \\{\\\u200Bb1\\}world\\{\\\u200Bb0\\}\\Nline2');
    expect(ass).toContain('{\\c&H888888&}One {\\c&H00FFFF&}\\{Two\\}');
    expect(buildAssFilter()).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(formatAssTimestamp(61.25)).toBe('0:01:01.25');
    expect(escapeAssText('a\\b{c}')).toBe('a\\\u200Bb\\{c\\}');
    expect(escapeAssText('\\{\\b1\\}\\N\r\nnext')).toBe('\\\u200B\\{\\\u200Bb1\\\u200B\\}\\\u200BN\\Nnext');
  });

  it('detects ass= filters via commandUsesAss without false positives', () => {
    expect(commandUsesAss(['-i', 'input', '-vf', 'ass=captions.ass:fontsdir=/fonts', 'out.mp4'])).toBe(true);
    expect(commandUsesAss(['-i', 'input', '-vf', 'scale=1280:720,ass=captions.ass:fontsdir=/fonts', 'out.mp4'])).toBe(true);
    expect(commandUsesAss(['-i', 'input', '-vf', 'boxblur=5', 'out.mp4'])).toBe(false);
    expect(commandUsesAss(['-i', 'input', '-vf', 'drawtext=text=class=1', 'out.mp4'])).toBe(false);
  });

  it('KaraokeCaptionsTool emits a single ass= filter and captions.ass extraInput with per-word events', () => {
    const built = ALL_TOOL_CONFIGS.KaraokeCaptionsTool.buildArgs(
      {
        text: 'Hello {\\b1}world clip',
        wordDur: 0.5,
        size: 56,
        position: 'bottom-center',
        activeColor: '#facc15',
        crf: 22,
        format: 'mp4',
      },
      'mp4',
    );

    const vf = built.args[built.args.indexOf('-vf') + 1];
    expect(vf).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(built.extraInputs).toHaveLength(1);
    expect(built.extraInputs?.[0].name).toBe(CAPTIONS_ASS_FILE);

    const ass = String(built.extraInputs?.[0].data ?? '');
    const dialogues = ass.split('\n').filter((line) => line.startsWith('Dialogue:'));
    expect(dialogues).toHaveLength(3);
    expect(dialogues[0]).toContain('0:00:00.00,0:00:00.50');
    expect(dialogues[0]).toContain('HELLO');
    expect(dialogues[1]).toContain('0:00:00.50,0:00:01.00');
    expect(dialogues[1]).not.toContain('{\\B1}');
    expect(dialogues[2]).toContain('0:00:01.00,0:00:01.50');
    expect(dialogues[2]).toContain('CLIP');
  });
});

describe('runFFmpegCommand auto-provisions /fonts for ass= filters', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.resetModules();
    URL.createObjectURL = vi.fn(() => 'blob:mock-ass-out');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('creates /fonts and writes Poppins-Bold.ttf before exec when args contain ass=', async () => {
    const createDir = vi.fn().mockResolvedValue(undefined);
    const writeFile = vi.fn().mockResolvedValue(undefined);
    const exec = vi.fn().mockResolvedValue(0);
    const readFile = vi.fn().mockResolvedValue(new Uint8Array([0, 0, 0, 24]));
    const deleteFile = vi.fn().mockResolvedValue(undefined);
    const on = vi.fn();
    const off = vi.fn();

    vi.doMock('@ffmpeg/ffmpeg', () => ({
      FFmpeg: class {
        load = vi.fn().mockResolvedValue(undefined);
        createDir = createDir;
        writeFile = writeFile;
        exec = exec;
        readFile = readFile;
        deleteFile = deleteFile;
        on = on;
        off = off;
        terminate = vi.fn();
      },
    }));
    vi.doMock('@ffmpeg/util', () => ({
      fetchFile: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
    }));

    const { useVideoStore } = await import('@/stores/videoStore');
    useVideoStore.setState({ ffmpegLoaded: true });

    const { runFFmpegCommand, FFMPEG_FONTS_DIR, FFMPEG_DEFAULT_FONT_FILE, __resetFFmpegManagerForTests } =
      await import('@/lib/ffmpeg');
    __resetFFmpegManagerForTests();

    const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: 'video/mp4' });
    await runFFmpegCommand(
      file,
      ['-i', 'input', '-vf', 'ass=captions.ass:fontsdir=/fonts', '-y', 'out.mp4'],
      'out.mp4',
      {
        showOverlay: false,
        updateStoreOutput: false,
        extraInputs: [{ name: 'captions.ass', data: '[Script Info]\n' }],
      },
    );

    expect(createDir).toHaveBeenCalledWith(FFMPEG_FONTS_DIR);
    expect(writeFile).toHaveBeenCalledWith(
      `${FFMPEG_FONTS_DIR}/${FFMPEG_DEFAULT_FONT_FILE}`,
      expect.any(Uint8Array),
    );
    expect(writeFile).toHaveBeenCalledWith('captions.ass', '[Script Info]\n');
    expect(exec).toHaveBeenCalledTimes(1);
  });
});

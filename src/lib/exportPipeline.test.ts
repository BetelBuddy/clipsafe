import { describe, it, expect } from 'vitest';
import {
  buildCaptionsAss,
  buildExportArgs,
  colorToAss,
  escapeAssText,
  formatAssTimestamp,
  getExportSummary,
  groupCaptionWords,
  type ExportOptions,
} from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import type { CaptionSegment, CaptionWord } from '@/stores/captionsStore';
import type { Clip } from '@/stores/editorStore';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 60,
    duration: 60,
    filters: [],
    color: '#ff0000',
    label: 'sample',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

/**
 * Generate continuous speech captions at 150 words/min (0.4s per word, no gaps > 0.5s).
 * At 10 words per group, each minute produces 15 groups (30 minutes => 450 groups).
 */
function makeContinuousSpeechCaptions(durationMinutes: number, wordsPerMinute = 150): CaptionSegment[] {
  const totalWords = Math.round(durationMinutes * wordsPerMinute);
  const wordDuration = 60 / wordsPerMinute; // 0.4s at 150 wpm
  const words: CaptionWord[] = [];

  for (let i = 0; i < totalWords; i++) {
    const start = i * wordDuration;
    const end = start + wordDuration - 0.02; // 0.02s gap (<= 0.5s)
    words.push({
      id: `w-${i}`,
      text: `word${i + 1}`,
      start,
      end,
      confidence: 0.99,
      type: 'word',
      deleted: false,
    });
  }

  return [
    {
      id: 'seg-1',
      speaker: 'Speaker 1',
      words,
      start: 0,
      end: durationMinutes * 60,
    },
  ];
}

function makeBaseOptions(overrides: Partial<ExportOptions> = {}): ExportOptions {
  return {
    clips: [makeClip()],
    format: 'mp4',
    quality: 'medium',
    resolution: 'original',
    burnCaptions: true,
    captions: [],
    captionStyle: DEFAULT_CAPTION_STYLE,
    mediaDuration: 60,
    ...overrides,
  };
}

function getVfArg(args: string[]): string | undefined {
  const idx = args.indexOf('-vf');
  return idx >= 0 ? args[idx + 1] : undefined;
}

describe('colorToAss', () => {
  it('converts #RRGGBB colors with inverted alpha to &HAABBGGRR', () => {
    expect(colorToAss('#ffffff', 1)).toBe('&H00FFFFFF');
    expect(colorToAss('#000000', 1)).toBe('&H00000000');
    expect(colorToAss('#ff0000', 1)).toBe('&H000000FF');
    expect(colorToAss('#00ff00', 1)).toBe('&H0000FF00');
    expect(colorToAss('#0000ff', 1)).toBe('&H00FF0000');
    expect(colorToAss('#facc15', 1)).toBe('&H0015CCFA');
  });

  it('maps bgOpacity to ASS inverted alpha channel', () => {
    // opacity 0.6 => alpha = round((1 - 0.6) * 255) = 102 = 0x66
    expect(colorToAss('#000000', 0.6)).toBe('&H66000000');
    expect(colorToAss('#000000', 0)).toBe('&HFF000000');
    expect(colorToAss('#abc', 1)).toBe('&H00CCBBAA');
    expect(colorToAss('white', 1)).toBe('&H00FFFFFF');
  });
});

describe('formatAssTimestamp', () => {
  it('formats timestamps to centisecond precision H:MM:SS.CC', () => {
    expect(formatAssTimestamp(0)).toBe('0:00:00.00');
    expect(formatAssTimestamp(1.25)).toBe('0:00:01.25');
    expect(formatAssTimestamp(65.5)).toBe('0:01:05.50');
    expect(formatAssTimestamp(3661.07)).toBe('1:01:01.07');
  });

  it('handles rounding rollovers and negative values safely', () => {
    expect(formatAssTimestamp(59.996)).toBe('0:01:00.00');
    expect(formatAssTimestamp(-3.5)).toBe('0:00:00.00');
  });
});

describe('escapeAssText', () => {
  it('escapes ASS control characters and line breaks while preserving punctuation', () => {
    const escaped = escapeAssText("Hello {\\b1}world{\\b0}: 100%; it's a\\Ntest\nline2\r\nline3");
    expect(escaped).not.toContain('{\\b1}');
    expect(escaped).toContain('\\{');
    expect(escaped).toContain('\\}');
    expect(escaped).toContain('\\\u200B');
    expect(escaped).toContain(':');
    expect(escaped).toContain(';');
    expect(escaped).toContain("'");
    expect(escaped).toContain('%');
    expect(escaped).toContain('line2\\Nline3');
  });
});

describe('groupCaptionWords', () => {
  it('excludes deleted and silence words, splits on >0.5s pause and at 10 words max', () => {
    const words: CaptionWord[] = [
      // 11 consecutive words -> should split 10 + 1
      ...Array.from({ length: 11 }, (_, i) => ({
        id: `a-${i}`,
        text: `w${i}`,
        start: i * 0.3,
        end: i * 0.3 + 0.25,
        confidence: 1,
        type: 'word' as const,
        deleted: false,
      })),
      // deleted word should be excluded
      {
        id: 'del',
        text: 'REMOVED',
        start: 3.4,
        end: 3.5,
        confidence: 1,
        type: 'word',
        deleted: true,
      },
      // silence word should be excluded
      {
        id: 'sil',
        text: '...',
        start: 3.5,
        end: 3.6,
        confidence: 1,
        type: 'silence',
        deleted: false,
      },
      // word after >0.5s pause -> starts new group
      {
        id: 'after-pause',
        text: 'paused',
        start: 5.0,
        end: 5.4,
        confidence: 1,
        type: 'word',
        deleted: false,
      },
    ];

    const groups = groupCaptionWords([
      { id: 's1', speaker: 'S1', words, start: 0, end: 6 },
    ]);

    expect(groups).toHaveLength(3);
    expect(groups[0]).toHaveLength(10);
    expect(groups[1]).toHaveLength(1);
    expect(groups[1][0].text).toBe('w10');
    expect(groups[2]).toHaveLength(1);
    expect(groups[2][0].text).toBe('paused');
  });
});

describe('buildCaptionsAss', () => {
  it('generates valid ASS with BorderStyle=3 when bgOpacity > 0', () => {
    const groups = [[{ text: 'Hello world', start: 0.5, end: 1.75 }]];
    const ass = buildCaptionsAss(groups, DEFAULT_CAPTION_STYLE);

    expect(ass).toContain('[Script Info]');
    expect(ass).toContain('[V4+ Styles]');
    expect(ass).toContain('[Events]');
    // BorderStyle=3, OutlineColour=&H66000000 (bgColor #000000 @ 0.6), Alignment=2, MarginV=108 (y=85% of 720)
    expect(ass).toContain(
      'Style: Default,Poppins,28,&H00FFFFFF,&H00FFFFFF,&H66000000,&H00000000,-1,0,0,0,100,100,0,0,3,8,2,2,32,32,108,1',
    );
    expect(ass).toContain('Dialogue: 0,0:00:00.50,0:00:01.75,Default,,0,0,0,,Hello world');
  });

  it('uses BorderStyle=1 with outlineColor and outlineWidth when bgOpacity is 0, and top alignment when y < 50', () => {
    const style: CaptionStyle = {
      ...DEFAULT_CAPTION_STYLE,
      bgOpacity: 0,
      outlineColor: '#ff0000',
      outlineWidth: 4,
      shadowX: 3,
      shadowY: 4, // hypot(3, 4) = 5
      y: 15,
      fontWeight: 400,
    };
    const ass = buildCaptionsAss([[{ text: 'Top text', start: 0, end: 1 }]], style);
    // BorderStyle=1, OutlineColour=&H000000FF (red), Outline=4, Shadow=5, Bold=0, Alignment=8, MarginV=108
    expect(ass).toContain(
      'Style: Default,Poppins,28,&H00FFFFFF,&H00FFFFFF,&H000000FF,&H00000000,0,0,0,0,100,100,0,0,1,4,5,8,32,32,108,1',
    );
  });
});

describe('buildExportArgs caption ASS regression tests', () => {
  it.each([1, 5, 10, 30])(
    'emits exactly 1 ass= caption filter node and 0 caption drawtext= nodes for %d-minute continuous speech',
    (minutes) => {
      const captions = makeContinuousSpeechCaptions(minutes, 150);
      const expectedGroups = groupCaptionWords(captions);
      const result = buildExportArgs(
        makeBaseOptions({
          clips: [makeClip({ trimEnd: minutes * 60, duration: minutes * 60 })],
          captions,
          burnCaptions: true,
          mediaDuration: minutes * 60,
        }),
      );

      const vf = getVfArg(result.args);
      expect(vf).toBeDefined();

      const assMatches = vf!.match(/\bass=/g) ?? [];
      const drawtextMatches = vf!.match(/\bdrawtext=/g) ?? [];

      expect(assMatches).toHaveLength(1);
      expect(drawtextMatches).toHaveLength(0);
      expect(vf!.length).toBeLessThan(60);

      expect(result.virtualFiles).toHaveLength(1);
      expect(result.virtualFiles[0].name).toBe('captions.ass');

      const dialogueLines = result.virtualFiles[0].content
        .split('\n')
        .filter((line) => line.startsWith('Dialogue:'));
      expect(dialogueLines).toHaveLength(expectedGroups.length);

      if (minutes === 30) {
        expect(dialogueLines).toHaveLength(450);
      }

      // Spot-check first and last timestamps match groupCaptionWords to centisecond precision
      const firstGroup = expectedGroups[0];
      const lastGroup = expectedGroups[expectedGroups.length - 1];
      expect(dialogueLines[0]).toContain(
        `Dialogue: 0,${formatAssTimestamp(firstGroup[0].start)},${formatAssTimestamp(firstGroup[firstGroup.length - 1].end)},`,
      );
      expect(dialogueLines[dialogueLines.length - 1]).toContain(
        `Dialogue: 0,${formatAssTimestamp(lastGroup[0].start)},${formatAssTimestamp(lastGroup[lastGroup.length - 1].end)},`,
      );
    },
  );

  it('places the ass filter after clip filters and after resolution scaling', () => {
    const captions = makeContinuousSpeechCaptions(1);
    const clip = makeClip({
      speed: 1.5,
      filters: [
        { id: 'f1', type: 'blur', params: { radius: 4 } },
        { id: 'f2', type: 'text-overlay', params: { text: 'Watermark', size: 24, color: 'white', x: 10, y: 10 } },
      ],
    });

    const { args } = buildExportArgs(
      makeBaseOptions({
        clips: [clip],
        captions,
        burnCaptions: true,
        resolution: '1280x720',
      }),
    );

    const vf = getVfArg(args)!;
    const setptsIdx = vf.indexOf('setpts=');
    const blurIdx = vf.indexOf('boxblur=');
    const watermarkIdx = vf.indexOf('drawtext=');
    const assIdx = vf.indexOf('ass=captions.ass');
    const scaleIdx = vf.indexOf('scale=1280:720');

    expect(setptsIdx).toBeGreaterThanOrEqual(0);
    expect(blurIdx).toBeGreaterThan(setptsIdx);
    expect(watermarkIdx).toBeGreaterThan(blurIdx);
    expect(scaleIdx).toBeGreaterThan(watermarkIdx);
    expect(assIdx).toBeGreaterThan(scaleIdx);
  });

  it('emits no ass filter and no virtualFiles when burnCaptions is false or captions are empty/deleted', () => {
    const captions = makeContinuousSpeechCaptions(1);

    const disabled = buildExportArgs(makeBaseOptions({ captions, burnCaptions: false }));
    expect(getVfArg(disabled.args)).toBeUndefined();
    expect(disabled.virtualFiles).toEqual([]);

    const empty = buildExportArgs(makeBaseOptions({ captions: [], burnCaptions: true }));
    expect(getVfArg(empty.args)).toBeUndefined();
    expect(empty.virtualFiles).toEqual([]);

    const allDeleted = buildExportArgs(
      makeBaseOptions({
        burnCaptions: true,
        captions: [
          {
            id: 's1',
            speaker: 'S1',
            start: 0,
            end: 2,
            words: [
              { id: '1', text: 'gone', start: 0, end: 1, confidence: 1, type: 'word', deleted: true },
              { id: '2', text: '...', start: 1, end: 2, confidence: 1, type: 'silence', deleted: false },
            ],
          },
        ],
      }),
    );
    expect(getVfArg(allDeleted.args)).toBeUndefined();
    expect(allDeleted.virtualFiles).toEqual([]);
  });

  it('preserves non-caption export args and getExportSummary behavior', () => {
    const clip = makeClip({
      trimStart: 2.5,
      trimEnd: 20,
      speed: 2,
      volume: 0.75,
      filters: [{ id: 'f1', type: 'grayscale', params: {} }],
    });
    const captions = makeContinuousSpeechCaptions(1);
    const options = makeBaseOptions({
      clips: [clip],
      format: 'webm',
      quality: 'high',
      resolution: '1920x1080',
      captions,
      burnCaptions: true,
      mediaDuration: 60,
    });

    const { args, outputFileName } = buildExportArgs(options);
    expect(outputFileName).toBe('output.webm');
    const ssIdx = args.indexOf('-ss');
    const tIdx = args.indexOf('-t');
    const inputIdx = args.indexOf('-i');
    expect(ssIdx).toBeGreaterThanOrEqual(0);
    expect(tIdx).toBeGreaterThan(ssIdx);
    expect(inputIdx).toBeGreaterThan(tIdx);
    expect(args[ssIdx + 1]).toBe('2.500');
    expect(args[tIdx + 1]).toBe('17.500');
    expect(args).not.toContain('-to');
    expect(args).toContain('-af');
    expect(args[args.indexOf('-af') + 1]).toBe('atempo=2.0000,volume=0.75');
    expect(args).toContain('libvpx-vp9');
    expect(args).toContain('18');

    const summary = getExportSummary(options);
    expect(summary).toEqual([
      '1 filter(s)',
      '2x speed',
      '75% volume',
      '150 caption words',
      '1920x1080',
      'WEBM',
    ]);
  });

  it('places -ss and -t before -i for trimmed exports and handles untrimmed / zero-start edge cases', () => {
    // Untrimmed: neither -ss nor -t
    const untrimmed = buildExportArgs(
      makeBaseOptions({
        clips: [makeClip({ trimStart: 0, trimEnd: 60 })],
        mediaDuration: 60,
      }),
    );
    expect(untrimmed.args.slice(0, 2)).toEqual(['-i', 'input']);
    expect(untrimmed.args).not.toContain('-ss');
    expect(untrimmed.args).not.toContain('-t');

    // trimStart === 0, trimEnd < mediaDuration: only -t before -i
    const endOnly = buildExportArgs(
      makeBaseOptions({
        clips: [makeClip({ trimStart: 0, trimEnd: 12.5 })],
        mediaDuration: 60,
      }),
    );
    expect(endOnly.args.slice(0, 4)).toEqual(['-t', '12.500', '-i', 'input']);
    expect(endOnly.args).not.toContain('-ss');

    // trimStart > 0, trimEnd === mediaDuration: only -ss before -i
    const startOnly = buildExportArgs(
      makeBaseOptions({
        clips: [makeClip({ trimStart: 10, trimEnd: 60 })],
        mediaDuration: 60,
      }),
    );
    expect(startOnly.args.slice(0, 4)).toEqual(['-ss', '10.000', '-i', 'input']);
    expect(startOnly.args).not.toContain('-t');

    // Both trimStart > 0 and trimEnd < mediaDuration: -ss and -t before -i
    const both = buildExportArgs(
      makeBaseOptions({
        clips: [makeClip({ trimStart: 5, trimEnd: 20 })],
        mediaDuration: 60,
      }),
    );
    expect(both.args.slice(0, 6)).toEqual(['-ss', '5.000', '-t', '15.000', '-i', 'input']);
  });

  it('shifts ASS caption timestamps by -trimStart and clamps/filters to [0, trimDuration]', () => {
    const groups = [
      [{ text: 'Before trim', start: 1, end: 4 }],
      [{ text: 'Overlap start', start: 4, end: 7 }],
      [{ text: 'Inside trim', start: 8, end: 12 }],
      [{ text: 'Overlap end', start: 14, end: 18 }],
      [{ text: 'After trim', start: 16, end: 20 }],
    ];

    const ass = buildCaptionsAss(groups, DEFAULT_CAPTION_STYLE, {
      trimStart: 5,
      trimDuration: 10, // [5, 15] -> [0, 10]
    });

    const dialogues = ass.split('\n').filter((line) => line.startsWith('Dialogue:'));
    expect(dialogues).toHaveLength(3);
    expect(dialogues[0]).toContain('Dialogue: 0,0:00:00.00,0:00:02.00,Default,,0,0,0,,Overlap start');
    expect(dialogues[1]).toContain('Dialogue: 0,0:00:03.00,0:00:07.00,Default,,0,0,0,,Inside trim');
    expect(dialogues[2]).toContain('Dialogue: 0,0:00:09.00,0:00:10.00,Default,,0,0,0,,Overlap end');
    expect(ass).not.toContain('Before trim');
    expect(ass).not.toContain('After trim');
  });

  it('omits ass filter and captions.ass when all captions fall outside the trimmed window', () => {
    const captions: CaptionSegment[] = [
      {
        id: 'seg-1',
        speaker: 'S1',
        start: 0,
        end: 3,
        words: [
          { id: 'w1', text: 'early', start: 0.5, end: 2.5, confidence: 1, type: 'word', deleted: false },
        ],
      },
    ];

    const result = buildExportArgs(
      makeBaseOptions({
        clips: [makeClip({ trimStart: 10, trimEnd: 20 })],
        captions,
        burnCaptions: true,
        mediaDuration: 60,
      }),
    );

    expect(getVfArg(result.args)).toBeUndefined();
    expect(result.virtualFiles).toEqual([]);
  });
});

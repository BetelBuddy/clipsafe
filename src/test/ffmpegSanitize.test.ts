import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import {
  escapeDrawtext,
  sanitizeColor,
  sanitizeNumber,
  stripControlChars,
  sanitizeFontPath,
  sanitizeFilePath,
  sanitizeExpression,
  EVEN_DIMENSIONS_SCALE_FILTER,
  buildEvenScaleFilter,
} from '@/lib/ffmpegSanitize';
import { buildExportArgs } from '@/lib/exportPipeline';
import { executeToolCall } from '@/lib/ai';
import { useEditorStore } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';

// Capture GenericFilterTool configs for all 22 tool components
let capturedConfig: FilterToolConfig | null = null;
vi.mock('@/components/tools/GenericFilterTool', () => ({
  default: ({ config }: { config: FilterToolConfig }) => {
    capturedConfig = config;
    return null;
  },
}));

const mockRunFFmpegCommand = vi.fn().mockResolvedValue({ url: 'blob:test', size: 123 });
vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
  };
});

import TextOverlayTool from '@/components/tools/configs/TextOverlayTool';
import SrtBurnInTool from '@/components/tools/configs/SrtBurnInTool';
import ScrollingTextTool from '@/components/tools/configs/ScrollingTextTool';
import AnimatedCaptionSlideTool from '@/components/tools/configs/AnimatedCaptionSlideTool';
import KaraokeCaptionsTool from '@/components/tools/configs/KaraokeCaptionsTool';
import LowerThirdTool from '@/components/tools/configs/LowerThirdTool';
import MultiLineCaptionsTool from '@/components/tools/configs/MultiLineCaptionsTool';
import CaptionBoxTool from '@/components/tools/configs/CaptionBoxTool';
import CaptionColorTool from '@/components/tools/configs/CaptionColorTool';
import CaptionFadeInTool from '@/components/tools/configs/CaptionFadeInTool';
import CaptionGradientBgTool from '@/components/tools/configs/CaptionGradientBgTool';
import CaptionOutlineTool from '@/components/tools/configs/CaptionOutlineTool';
import CaptionPositionTool from '@/components/tools/configs/CaptionPositionTool';
import CaptionShadowTool from '@/components/tools/configs/CaptionShadowTool';
import CaptionSizeTool from '@/components/tools/configs/CaptionSizeTool';
import CaptionStrokeTool from '@/components/tools/configs/CaptionStrokeTool';
import UppercaseCaptionsTool from '@/components/tools/configs/UppercaseCaptionsTool';
import AutoCaptionStyleTool from '@/components/tools/configs/AutoCaptionStyleTool';
import BackgroundRemoveTool from '@/components/tools/configs/BackgroundRemoveTool';
import BorderFrameTool from '@/components/tools/configs/BorderFrameTool';
import CountdownTimerTool from '@/components/tools/configs/CountdownTimerTool';
import FitToCanvasTool from '@/components/tools/configs/FitToCanvasTool';
import CaptionsProTool from '@/components/tools/configs/CaptionsProTool';

/**
 * Faithful TypeScript implementation of FFmpeg's `av_get_token` (libavutil/avstring.c).
 * Inside single quotes `'...'`, backslashes are treated literally and the next `'` closes quoting.
 * Outside single quotes, `\` escapes the immediately following character.
 */
function avGetToken(input: string, startIndex: number, terminators: string): { token: string; nextIndex: number } {
  let i = startIndex;
  while (i < input.length && /\s/.test(input[i])) i++;

  let out = '';
  let end = 0;

  while (i < input.length && !terminators.includes(input[i])) {
    const c = input[i++];
    if (c === '\\' && i < input.length) {
      out += input[i++];
      end = out.length;
    } else if (c === "'") {
      while (i < input.length && input[i] !== "'") {
        out += input[i++];
      }
      if (i < input.length) {
        i++; // consume closing quote
        end = out.length;
      }
    } else {
      out += c;
      if (!/\s/.test(c)) {
        end = out.length;
      }
    }
  }

  return { token: out.slice(0, end), nextIndex: i };
}

/**
 * Pass 1: Split a `-vf` filtergraph string into top-level filters using FFmpeg's `av_get_token`.
 */
function splitTopLevelFilters(vf: string): { name: string; rawArgs: string }[] {
  const filters: { name: string; rawArgs: string }[] = [];
  let i = 0;
  while (i < vf.length) {
    while (i < vf.length && /[\s,;]/.test(vf[i])) i++;
    if (i >= vf.length) break;
    const { token: name, nextIndex: afterName } = avGetToken(vf, i, '=,;[]');
    i = afterName;
    let rawArgs = '';
    if (i < vf.length && vf[i] === '=') {
      i++; // consume '='
      const res = avGetToken(vf, i, ',;[]');
      rawArgs = res.token;
      i = res.nextIndex;
    }
    filters.push({ name, rawArgs });
    if (i < vf.length && (vf[i] === ',' || vf[i] === ';' || vf[i] === '[' || vf[i] === ']')) {
      i++;
    }
  }
  return filters;
}

/**
 * Pass 2: Parse a filter's option string (`k=v:k2=v2`) using FFmpeg's `av_get_token`.
 */
function parseFilterOptions(rawArgs: string): Record<string, string> {
  const options: Record<string, string> = {};
  let i = 0;
  while (i < rawArgs.length) {
    const { token: key, nextIndex: afterKey } = avGetToken(rawArgs, i, '=:');
    i = afterKey;
    if (i < rawArgs.length && rawArgs[i] === '=') {
      i++;
      const { token: val, nextIndex: afterVal } = avGetToken(rawArgs, i, ':');
      options[key] = val;
      i = afterVal;
    } else if (key) {
      options[key] = '';
    }
    if (i < rawArgs.length && rawArgs[i] === ':') i++;
  }
  return options;
}

/**
 * Pass 3: Simulate FFmpeg drawtext `%%` unescaping and verify no unescaped `%{...}` expansion remains.
 */
function simulateDrawtextExpand(val: string): { rendered: string; hasExpansion: boolean } {
  let rendered = '';
  let hasExpansion = false;
  for (let i = 0; i < val.length; i++) {
    if (val[i] === '%') {
      if (val[i + 1] === '%') {
        rendered += '%';
        i++;
      } else if (val[i + 1] === '{') {
        hasExpansion = true;
        rendered += '%';
      } else {
        rendered += '%';
      }
    } else {
      rendered += val[i];
    }
  }
  return { rendered, hasExpansion };
}

const ADVERSARIAL_TEXT = "MARKER':box=1:boxcolor=red,negate,drawtext=text='END;[0:v]%{eif:1+1:d}\nnewline\r\0";
const ADVERSARIAL_COLOR = 'white:box=1,negate';
const ADVERSARIAL_NUM = '48:box=1,negate';

describe('ffmpegSanitize helpers', () => {
  it('escapes backslashes and metacharacters in a single pass', () => {
    expect(escapeDrawtext('a\\b')).toBe('a\\\\\\\\b');
    expect(escapeDrawtext("a\\'b:c,d;e[f]g%h")).toBe("a\\\\\\\\\\\\\\'b\\\\:c\\,d\\;e\\[f\\]g%%h");
  });

  it('round-trips punctuation safely through FFmpeg two-pass av_get_token + drawtext expansion', () => {
    const samples = [
      "It's 10:30, ready; [yes] 100% \\ done!",
      "Don't break: a,b;c[0] \\' \\: \\,",
      '%{eif:1+1:d} and %{pts:hms} and 50%% off',
      ADVERSARIAL_TEXT,
    ];

    for (const sample of samples) {
      const vf = `drawtext=text=${escapeDrawtext(sample)}:fontsize=48:fontcolor=white:x=10:y=10`;
      const filters = splitTopLevelFilters(vf);
      expect(filters).toHaveLength(1);
      expect(filters[0].name).toBe('drawtext');

      const opts = parseFilterOptions(filters[0].rawArgs);
      expect(Object.keys(opts)).toEqual(['text', 'fontsize', 'fontcolor', 'x', 'y']);
      expect(opts.fontsize).toBe('48');
      expect(opts.fontcolor).toBe('white');
      expect(opts.box).toBeUndefined();

      const expanded = simulateDrawtextExpand(opts.text);
      expect(expanded.hasExpansion).toBe(false);
      expect(expanded.rendered).toBe(stripControlChars(sample));
    }
  });

  it('never emits newlines or control characters in escapeDrawtext', () => {
    const escaped = escapeDrawtext('line1\nline2\r\nline3\x00\x07\x1f\x7f');
    expect(escaped).not.toMatch(/[\r\n]/);
    for (let i = 0; i < escaped.length; i++) {
      expect(escaped.charCodeAt(i)).toBeGreaterThanOrEqual(0x20);
      expect(escaped.charCodeAt(i)).not.toBe(0x7f);
    }
  });

  it('validates colors strictly against allowlist and hex/alpha patterns', () => {
    expect(sanitizeColor('white', 'black')).toBe('white');
    expect(sanitizeColor('YELLOW', 'black')).toBe('yellow');
    expect(sanitizeColor('black@0.6', 'white')).toBe('black@0.6');
    expect(sanitizeColor('0x00FF00', 'white')).toBe('0x00FF00');
    expect(sanitizeColor('0x003366@0.85', 'white')).toBe('0x003366@0.85');
    expect(sanitizeColor('#ffffff', 'black')).toBe('#ffffff');
    expect(sanitizeColor('#facc15@1.0', 'black')).toBe('#facc15@1.0');
    expect(sanitizeColor('white@0', 'black')).toBe('white@0');
    expect(sanitizeColor('white@1', 'black')).toBe('white@1');

    // Invalid / injection attempts
    expect(sanitizeColor('white:box=1,negate', 'black')).toBe('black');
    expect(sanitizeColor('white@1.5', 'black')).toBe('black');
    expect(sanitizeColor('white@0.5@0.5', 'black')).toBe('black');
    expect(sanitizeColor('0xGGGGGG', 'black')).toBe('black');
    expect(sanitizeColor('#fff', 'black')).toBe('black');
    expect(sanitizeColor('notacolor', 'black')).toBe('black');
    expect(sanitizeColor('', 'black')).toBe('black');
    expect(sanitizeColor(null, 'black')).toBe('black');
    expect(sanitizeColor(123, 'black')).toBe('black');
  });

  it('coerces and clamps numbers strictly', () => {
    expect(sanitizeNumber(48, 10, 8, 200)).toBe(48);
    expect(sanitizeNumber('48.5', 10, 8, 200)).toBe(48.5);
    expect(sanitizeNumber(-5, 10, 0, 100)).toBe(0);
    expect(sanitizeNumber(999, 10, 0, 100)).toBe(100);

    // Invalid inputs fall back
    expect(sanitizeNumber(NaN, 10, 0, 100)).toBe(10);
    expect(sanitizeNumber(Infinity, 10, 0, 100)).toBe(10);
    expect(sanitizeNumber(-Infinity, 10, 0, 100)).toBe(10);
    expect(sanitizeNumber('', 10, 0, 100)).toBe(10);
    expect(sanitizeNumber('   ', 10, 0, 100)).toBe(10);
    expect(sanitizeNumber('48:box=1,negate', 10, 0, 100)).toBe(10);
    expect(sanitizeNumber(true, 10, 0, 100)).toBe(10);
    expect(sanitizeNumber(null, 10, 0, 100)).toBe(10);
    expect(sanitizeNumber(undefined, 10, 0, 100)).toBe(10);
  });

  it('handles unicode, spaces, and empty strings cleanly in escapeDrawtext', () => {
    expect(escapeDrawtext('')).toBe('');
    expect(escapeDrawtext('   ')).toBe('');
    expect(escapeDrawtext('Café 日本語 🎬')).toBe('Café 日本語 🎬');
    expect(escapeDrawtext("It's 10:00 — café")).toBe("It\\\\\\'s 10\\\\:00 — café");
  });

  it('validates font paths, file paths, math expressions, and even-dimension scaling', () => {
    expect(sanitizeFontPath('/font.ttf')).toBe('/font.ttf');
    expect(sanitizeFontPath('/fonts/Poppins-Bold.ttf')).toBe('/fonts/Poppins-Bold.ttf');
    expect(sanitizeFontPath('/fonts/../etc/passwd.ttf')).toBe('/font.ttf');
    expect(sanitizeFontPath('/font.ttf:box=1,negate')).toBe('/font.ttf');
    expect(sanitizeFontPath('relative.ttf')).toBe('/font.ttf');

    expect(sanitizeFilePath('input_1')).toBe('input_1');
    expect(sanitizeFilePath('overlay.png')).toBe('overlay.png');
    expect(sanitizeFilePath('../secret.mp4')).toBe('input');
    expect(sanitizeFilePath('a.mp4;negate')).toBe('input');

    expect(sanitizeExpression('(w-text_w)/2')).toBe('(w-text_w)/2');
    expect(sanitizeExpression('trunc(iw/2)*2')).toBe('trunc(iw/2)*2');
    expect(sanitizeExpression('min(w,h)/2')).toBe('min(w,h)/2');
    expect(sanitizeExpression('10:box=1,negate')).toBe('0');
    expect(sanitizeExpression('((w-10)')).toBe('0');
    expect(sanitizeExpression('system(1)')).toBe('0');

    expect(EVEN_DIMENSIONS_SCALE_FILTER).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    expect(buildEvenScaleFilter()).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    expect(buildEvenScaleFilter(1279, 719)).toBe('scale=1280:720');
    expect(buildEvenScaleFilter('trunc(iw/2)*2', 'bad;negate')).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  });
});

describe('AI executeToolCall + buildExportArgs end-to-end verification', () => {
  const clipId = 'test-clip-1';

  beforeEach(() => {
    useEditorStore.setState({
      clips: {
        [clipId]: {
          id: clipId,
          trackId: 'v1',
          sourceFileId: 'src-1',
          sourceFileName: 'video.mp4',
          startOnTimeline: 0,
          trimStart: 0,
          trimEnd: 10,
          duration: 10,
          filters: [],
          color: 'hsl(0 100% 62%)',
          label: 'Test Clip',
          opacity: 1,
          volume: 1,
          speed: 1,
        },
      },
      selection: [clipId],
    });
  });

  it('blocks filtergraph injection from executeToolCall add_text into buildExportArgs', () => {
    const inertText = "MARKER':box=1:boxcolor=red,negate,drawtext=text='END";
    executeToolCall('add_text', {
      text: inertText,
      color: 'white:box=1,negate',
      size: 48,
      x: 10,
      y: 10,
    });

    // PR #24: add_text creates a dedicated text clip on the text track with sanitized color
    const allClips = Object.values(useEditorStore.getState().clips);
    const textClip = allClips.find((c) => c.type === 'text');
    expect(textClip).toBeDefined();
    expect(textClip!.textContent?.color).toBe('#ffffff');

    // Also verify legacy text filter on video clip is fully escaped in buildExportArgs
    useEditorStore.getState().addFilterToClip(clipId, {
      id: 'text-filter-1',
      type: 'text-overlay',
      label: 'Text',
      params: { text: inertText, color: 'white:box=1,negate', size: 48, x: 10, y: 10 },
    });

    const { args } = buildExportArgs({
      clips: [useEditorStore.getState().clips[clipId]],
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });

    const vf = args[args.indexOf('-vf') + 1];
    const filters = splitTopLevelFilters(vf);

    expect(filters.map((f) => f.name)).toEqual(['drawtext']);
    expect(filters.map((f) => f.name)).not.toContain('negate');

    const opts = parseFilterOptions(filters[0].rawArgs);
    expect(opts.box).toBeUndefined();
    expect(opts.boxcolor).toBeUndefined();
    expect(opts.fontcolor).toBe('white');
    expect(opts.fontsize).toBe('48');
    expect(opts.x).toBe('10');
    expect(opts.y).toBe('10');
    expect(simulateDrawtextExpand(opts.text).rendered).toBe(inertText);
  });

  it('blocks injection in caption burn-in words and CaptionStyle fields', () => {
    const { args, virtualFiles } = buildExportArgs({
      clips: [useEditorStore.getState().clips[clipId]],
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: true,
      captions: [
        {
          id: 'seg-1',
          speaker: 'Speaker 1',
          start: 0,
          end: 2,
          words: [
            { id: 'w1', text: ADVERSARIAL_TEXT, start: 0, end: 2, confidence: 1, type: 'word', deleted: false },
          ],
        },
      ],
      captionStyle: {
        ...DEFAULT_CAPTION_STYLE,
        color: ADVERSARIAL_COLOR,
        outlineColor: ADVERSARIAL_COLOR,
        shadowColor: ADVERSARIAL_COLOR,
        bgColor: ADVERSARIAL_COLOR,
        fontSize: Number.NaN,
      },
      mediaDuration: 10,
    });

    // PR #20 uses ASS subtitle burn-in via virtual file, eliminating drawtext filtergraph injection
    const vf = args[args.indexOf('-vf') + 1];
    const filters = splitTopLevelFilters(vf);
    expect(filters).toHaveLength(1);
    expect(filters[0].name).toBe('ass');
    expect(filters.map((f) => f.name)).not.toContain('negate');
    expect(virtualFiles?.some((f) => f.name === 'captions.ass')).toBe(true);
  });

  it('validates AI tool call arguments for other tools before storing', () => {
    executeToolCall('add_fade', { type: 'in,negate', duration: 'bad' });
    executeToolCall('rotate_video', { degrees: 45 });
    executeToolCall('flip_video', { direction: 'diagonal,negate' });
    executeToolCall('denoise', { strength: 'ultra,negate' });
    executeToolCall('add_styled_text', {
      text: 'Hi\nThere',
      color: 'red:box=1,negate',
      outlineColor: 'blue,negate',
      bgColor: 'black,negate',
      animation: 'hack,negate',
      extraMaliciousKey: 'negate',
    });

    const filters = useEditorStore.getState().clips[clipId].filters;
    expect(filters[0]).toMatchObject({ type: 'fade-in', params: { duration: 1 } });
    expect(filters[1]).toMatchObject({ type: 'rotate', params: { degrees: 90 } });
    expect(filters[2]).toMatchObject({ type: 'flip', params: { direction: 'horizontal' } });
    expect(filters[3]).toMatchObject({ type: 'denoise', params: { strength: 'medium' } });
    expect(filters[4].params).toMatchObject({
      text: 'Hi There',
      color: 'white',
      outlineColor: 'black',
      bgColor: 'black@0.6',
      animation: 'none',
    });
    expect(filters[4].params.extraMaliciousKey).toBeUndefined();
  });
});

describe('All 22 GenericFilterTool configs prevent filtergraph injection', () => {
  const toolEntries: { name: string; Component: React.ComponentType; expectedMaxFilters: number }[] = [
    { name: 'TextOverlayTool', Component: TextOverlayTool, expectedMaxFilters: 1 },
    { name: 'SrtBurnInTool', Component: SrtBurnInTool, expectedMaxFilters: 1 },
    { name: 'ScrollingTextTool', Component: ScrollingTextTool, expectedMaxFilters: 1 },
    { name: 'AnimatedCaptionSlideTool', Component: AnimatedCaptionSlideTool, expectedMaxFilters: 2 },
    { name: 'KaraokeCaptionsTool', Component: KaraokeCaptionsTool, expectedMaxFilters: 1 },
    { name: 'LowerThirdTool', Component: LowerThirdTool, expectedMaxFilters: 3 },
    { name: 'MultiLineCaptionsTool', Component: MultiLineCaptionsTool, expectedMaxFilters: 3 },
    { name: 'CaptionBoxTool', Component: CaptionBoxTool, expectedMaxFilters: 1 },
    { name: 'CaptionColorTool', Component: CaptionColorTool, expectedMaxFilters: 1 },
    { name: 'CaptionFadeInTool', Component: CaptionFadeInTool, expectedMaxFilters: 1 },
    { name: 'CaptionGradientBgTool', Component: CaptionGradientBgTool, expectedMaxFilters: 4 },
    { name: 'CaptionOutlineTool', Component: CaptionOutlineTool, expectedMaxFilters: 1 },
    { name: 'CaptionPositionTool', Component: CaptionPositionTool, expectedMaxFilters: 1 },
    { name: 'CaptionShadowTool', Component: CaptionShadowTool, expectedMaxFilters: 1 },
    { name: 'CaptionSizeTool', Component: CaptionSizeTool, expectedMaxFilters: 1 },
    { name: 'CaptionStrokeTool', Component: CaptionStrokeTool, expectedMaxFilters: 1 },
    { name: 'UppercaseCaptionsTool', Component: UppercaseCaptionsTool, expectedMaxFilters: 1 },
    { name: 'AutoCaptionStyleTool', Component: AutoCaptionStyleTool, expectedMaxFilters: 2 },
    { name: 'BackgroundRemoveTool', Component: BackgroundRemoveTool, expectedMaxFilters: 12 },
    { name: 'BorderFrameTool', Component: BorderFrameTool, expectedMaxFilters: 2 },
    { name: 'CountdownTimerTool', Component: CountdownTimerTool, expectedMaxFilters: 1 },
    { name: 'FitToCanvasTool', Component: FitToCanvasTool, expectedMaxFilters: 3 },
  ];

  for (const { name, Component, expectedMaxFilters } of toolEntries) {
    it(`${name} blocks injected filters and options`, () => {
      capturedConfig = null;
      render(React.createElement(Component));
      expect(capturedConfig).not.toBeNull();

      const maliciousParams: Record<string, number | string | boolean> = {};
      for (const param of capturedConfig!.params) {
        if (param.id.toLowerCase().includes('color')) {
          maliciousParams[param.id] = ADVERSARIAL_COLOR;
        } else if (param.type === 'text') {
          maliciousParams[param.id] = ADVERSARIAL_TEXT;
        } else if (param.type === 'number' || param.type === 'slider') {
          maliciousParams[param.id] = ADVERSARIAL_NUM;
        } else if (param.type === 'select') {
          maliciousParams[param.id] = 'invalid,negate';
        } else {
          maliciousParams[param.id] = param.defaultValue;
        }
      }

      const { args } = capturedConfig!.buildArgs(maliciousParams, 'mp4');
      const vfIdx = args.indexOf('-vf') !== -1 ? args.indexOf('-vf') : args.indexOf('-filter_complex');
      expect(vfIdx).toBeGreaterThan(-1);
      const vf = args[vfIdx + 1];

      const filters = splitTopLevelFilters(vf);
      expect(filters.length).toBeGreaterThan(0);
      expect(filters.length).toBeLessThanOrEqual(expectedMaxFilters);
      expect(filters.map((f) => f.name)).not.toContain('negate');

      for (const f of filters) {
        const opts = parseFilterOptions(f.rawArgs);
        if (f.name === 'drawtext' && name !== 'CountdownTimerTool') {
          expect(simulateDrawtextExpand(opts.text ?? '').hasExpansion).toBe(false);
        }
        // Injected ':boxcolor=red' must never appear as a filter option
        expect(opts.boxcolor).not.toBe('red');
      }
    });
  }
});

describe('CaptionsProTool prevents filtergraph injection', () => {
  beforeEach(() => {
    mockRunFFmpegCommand.mockClear();
    useVideoStore.setState({
      file: new File(['dummy'], 'test.mp4', { type: 'video/mp4' }),
      fileUrl: 'blob:dummy',
      fileName: 'test.mp4',
      isProcessing: false,
      outputUrl: null,
    });
  });

  it('escapes adversarial caption text in captions.ass and emits a single ass= filter', async () => {
    const { getByPlaceholderText, getByRole } = render(React.createElement(CaptionsProTool));
    const textarea = getByPlaceholderText('Caption text...');
    fireEvent.change(textarea, { target: { value: `${ADVERSARIAL_TEXT} {\\b1}override{\\b0}` } });

    const applyBtn = getByRole('button', { name: /Apply Captions Pro/i });
    fireEvent.click(applyBtn);

    expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1);
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    const opts = mockRunFFmpegCommand.mock.calls[0][3] as { extraInputs?: Array<{ name: string; data?: string }> };
    const vf = args[args.indexOf('-vf') + 1];

    const filters = splitTopLevelFilters(vf);
    expect(filters).toHaveLength(1);
    expect(filters[0].name).toBe('ass');
    expect(vf).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(filters.map((f) => f.name)).not.toContain('negate');

    expect(opts.extraInputs).toHaveLength(1);
    expect(opts.extraInputs?.[0].name).toBe('captions.ass');
    const assContent = String(opts.extraInputs?.[0].data ?? '');
    expect(assContent).toContain('[Events]');
    expect(assContent).not.toContain('{\\b1}');
    expect(assContent).toContain('\\{');
    expect(assContent).toContain('\\}');
  });
});

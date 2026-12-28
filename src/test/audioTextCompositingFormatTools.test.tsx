import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { FFMPEG_FONT_PATH } from '@/lib/ffmpegHelpers';
import type { FilterToolConfig, ParamRecord, ToolParam } from '@/components/tools/GenericFilterTool';
import { useVideoStore } from '@/stores/videoStore';

const mockRunFFmpegCommand = vi.fn().mockResolvedValue({ url: 'blob:test', size: 256 });
vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
  };
});

import CaptionsProTool from '@/components/tools/configs/CaptionsProTool';

const ALL_SCOPED_CONFIGS: Record<string, FilterToolConfig> = {
  ...AUDIO_CONFIGS,
  ...TEXT_CAPTIONS_CONFIGS,
  ...COMBINE_EXTRACT_CONFIGS,
  ...FORMAT_SOCIAL_CONFIGS,
};

function buildDefaults(params: ToolParam[]): ParamRecord {
  const out: ParamRecord = {};
  for (const p of params) out[p.id] = p.defaultValue;
  return out;
}

function buildExtremeValues(params: ToolParam[], mode: 'min' | 'max'): ParamRecord {
  const out: ParamRecord = {};
  for (const p of params) {
    if (p.type === 'slider' || p.type === 'number') {
      const bound = mode === 'min' ? (p.min ?? 0) : (p.max ?? 100);
      // Push past bounds to verify clamping handles out-of-range inputs safely
      out[p.id] = mode === 'min' ? bound - 50 : bound + 50;
    } else if (p.type === 'select' && p.options && p.options.length > 0) {
      out[p.id] = mode === 'min' ? p.options[0].value : p.options[p.options.length - 1].value;
    } else if (p.type === 'toggle') {
      out[p.id] = mode === 'max';
    } else if (p.type === 'color') {
      out[p.id] = mode === 'min' ? '#000000' : '#ff00ff';
    } else if (p.type === 'text' || p.type === 'textarea') {
      out[p.id] = mode === 'min' ? 'A' : "Line 1: 100% 'quoted' \\ slash\nLine 2";
    } else {
      out[p.id] = p.defaultValue;
    }
  }
  return out;
}

function makeCtx(cfg: FilterToolConfig) {
  const extraCount = cfg.multiInput ? Math.max(1, Math.min(3, cfg.multiInput.maxExtra)) : 0;
  return {
    duration: 12,
    width: 1280,
    height: 720,
    extraVideoCount: extraCount,
    extraVideoNames: Array.from({ length: extraCount }, (_, i) => `input_${i + 1}`),
    hasExtraFile: Boolean(cfg.extraFile),
    extraFileName: cfg.extraFile?.mountName,
    hasAudio: true,
  };
}

function assertOutputContract(name: string, variant: string, args: string[], outputFileName: string, analyzeOnly?: boolean, outputPattern?: { prefix: string; ext: string }) {
  expect(args.length, `${name} (${variant}) args empty`).toBeGreaterThan(2);
  const iIdx = args.indexOf('-i');
  expect(iIdx, `${name} (${variant}) missing -i`).toBeGreaterThanOrEqual(0);
  expect(args[iIdx + 1], `${name} (${variant}) input must be 'input'`).toBe('input');

  const joined = args.join(' ');
  expect(joined, `${name} (${variant}) emitted NaN`).not.toMatch(/\bNaN\b/);
  expect(joined, `${name} (${variant}) emitted undefined`).not.toMatch(/\bundefined\b/);
  expect(joined, `${name} (${variant}) emitted Infinity`).not.toMatch(/\bInfinity\b/);

  if (analyzeOnly) {
    expect(args).toContain('-f');
    expect(args[args.indexOf('-f') + 1]).toBe('null');
    expect(outputFileName).toMatch(/\.json$/);
    return;
  }

  if (outputPattern) {
    expect(outputFileName).toMatch(/\.zip$/);
    expect(args[args.length - 1]).toContain(outputPattern.prefix);
    expect(args[args.length - 1]).toMatch(new RegExp(`\\.${outputPattern.ext}$`));
    return;
  }

  expect(args[args.length - 1], `${name} (${variant}) last arg must match outputFileName`).toBe(outputFileName);

  const ext = outputFileName.split('.').pop()?.toLowerCase() || '';
  if (ext === 'mp4' || ext === 'mov' || ext === 'mkv') {
    const cvIdx = args.indexOf('-c:v');
    expect(cvIdx, `${name} (${variant}) missing -c:v`).toBeGreaterThan(-1);
    if (args[cvIdx + 1] === 'libx264') {
      expect(args, `${name} (${variant}) libx264 must specify -pix_fmt yuv420p`).toContain('-pix_fmt');
      expect(args[args.indexOf('-pix_fmt') + 1]).toBe('yuv420p');
    }
  } else if (ext === 'webm') {
    const cvIdx = args.indexOf('-c:v');
    if (cvIdx !== -1 && args[cvIdx + 1] !== 'copy') {
      expect(args[cvIdx + 1]).toBe('libvpx');
    }
  } else if (ext === 'webp') {
    expect(args).toContain('libwebp');
  } else if (ext === 'apng') {
    expect(args).toContain('-f');
    expect(args[args.indexOf('-f') + 1]).toBe('apng');
  } else if (ext === 'mp3') {
    expect(args).toContain('libmp3lame');
  } else if (ext === 'wav') {
    expect(args).toContain('pcm_s16le');
  } else if (ext === 'flac') {
    expect(args).toContain('flac');
  } else if (ext === 'm4a') {
    expect(args).toContain('aac');
  } else if (ext === 'ogg') {
    expect(args).toContain('libvorbis');
  }
}

describe('Deep Audit: Audio, Text/Captions, Compositing/Extract, and Format Tools', () => {
  const entries = Object.entries(ALL_SCOPED_CONFIGS);

  it('covers all 75 config-driven tools across the 4 assigned modules', () => {
    expect(Object.keys(AUDIO_CONFIGS)).toHaveLength(16);
    expect(Object.keys(TEXT_CAPTIONS_CONFIGS)).toHaveLength(24);
    expect(Object.keys(COMBINE_EXTRACT_CONFIGS)).toHaveLength(18);
    expect(Object.keys(FORMAT_SOCIAL_CONFIGS)).toHaveLength(17);
    expect(entries).toHaveLength(75);
  });

  it('produces valid, finite, contract-compliant args for default, extreme-min, and extreme-max params on EVERY tool', () => {
    for (const [name, cfg] of entries) {
      const ctx = makeCtx(cfg);
      const variants: [string, ParamRecord][] = [
        ['default', buildDefaults(cfg.params)],
        ['extreme-min', buildExtremeValues(cfg.params, 'min')],
        ['extreme-max', buildExtremeValues(cfg.params, 'max')],
      ];

      for (const [variant, params] of variants) {
        const res = cfg.buildArgs(params, 'mp4', ctx);
        assertOutputContract(name, variant, res.args, res.outputFileName, res.analyzeOnly, res.outputPattern);

        const joined = res.args.join(' ');
        // Every drawtext must specify bundled fontfile=/font.ttf
        if (joined.includes('drawtext=')) {
          const dtCount = (joined.match(/drawtext=/g) || []).length;
          const fontCount = (joined.match(new RegExp(`fontfile=${FFMPEG_FONT_PATH}`, 'g')) || []).length;
          expect(fontCount, `${name} (${variant}) missing fontfile=${FFMPEG_FONT_PATH}`).toBe(dtCount);
        }

        // All atempo stages must remain in [0.5, 2.0]
        for (const m of joined.matchAll(/atempo=([\d.]+)/g)) {
          const v = parseFloat(m[1]);
          expect(v, `${name} (${variant}) atempo out of range`).toBeGreaterThanOrEqual(0.5);
          expect(v, `${name} (${variant}) atempo out of range`).toBeLessThanOrEqual(2.0);
        }

        // Never double-@ color alpha (e.g. black@0.5@0.8)
        expect(joined, `${name} (${variant}) emitted double-@ color`).not.toMatch(/@[0-9.]+@[0-9.]+/);
      }
    }
  });

  it('escapes special characters (:, \', %, \\, newlines) and uses bundled font on EVERY drawtext tool', () => {
    const specialText = "It's 12:30 — 100% \\ %{pts:hms}\nSecond line";

    for (const [name, cfg] of entries) {
      const hasTextParam = cfg.params.some((p) => p.type === 'text' || p.type === 'textarea');
      if (!hasTextParam) continue;

      const params = buildDefaults(cfg.params);
      for (const p of cfg.params) {
        if (p.type === 'text' || p.type === 'textarea') {
          params[p.id] = specialText;
        }
      }

      const res = cfg.buildArgs(params, 'mp4', makeCtx(cfg));
      const vfIdx = res.args.indexOf('-vf');
      const filterStr = vfIdx !== -1 ? res.args[vfIdx + 1] : '';
      if (filterStr.includes('ass=')) {
        // Migrated ASS caption tools (e.g. KaraokeCaptionsTool) emit a single ass= filter
        // with fontsdir=/fonts and escape text inside captions.ass extraInput.
        expect(filterStr, `${name} must reference fontsdir=/fonts`).toContain('fontsdir=/fonts');
        expect(filterStr, `${name} should not leak literal newline`).not.toMatch(/[\r\n]/);
        const assInput = res.extraInputs?.find((f) => f.name.endsWith('.ass'));
        expect(assInput, `${name} must attach captions.ass extraInput`).toBeDefined();
        const assContent = typeof assInput!.data === 'string' ? assInput!.data : '';
        expect(assContent).toContain('[Events]');
        expect(assContent).toContain('Dialogue:');
        continue;
      }
      expect(filterStr, `${name} should emit drawtext filter`).toContain('drawtext=');
      expect(filterStr, `${name} must use bundled font`).toContain(`fontfile=${FFMPEG_FONT_PATH}`);
      // No literal newlines
      expect(filterStr, `${name} leaked literal newline`).not.toMatch(/[\r\n]/);
      // Percent signs must be doubled to %% so %{...} cannot expand
      expect(filterStr, `${name} leaked unescaped %{ expansion`).not.toMatch(/(?<!%)%\{pts/i);
      expect(filterStr, `${name} must double % to %%`).toMatch(/%%\{pts/i);
      // Colons and single quotes must be escaped
      expect(filterStr).toContain('\\:');
      expect(filterStr).toContain("\\'");
    }
  });

  it('normalizes scale, setsar=1, setpts=PTS-STARTPTS and declares [1:v] / extraInputs on EVERY multi-input compositing tool', () => {
    const multiInputTools = entries.filter(
      ([, cfg]) => Boolean(cfg.multiInput || (cfg.extraFile && !cfg.extraFile.accept.includes('.srt')))
    );
    expect(multiInputTools.length).toBeGreaterThanOrEqual(7);

    for (const [name, cfg] of multiInputTools) {
      const ctx = makeCtx(cfg);
      const res = cfg.buildArgs(buildDefaults(cfg.params), 'mp4', ctx);

      // Must pass at least two -i inputs
      const inputFlags = res.args.filter((a) => a === '-i');
      expect(inputFlags.length, `${name} must declare secondary -i input`).toBeGreaterThanOrEqual(2);

      const fcIdx = res.args.indexOf('-filter_complex');
      expect(fcIdx, `${name} must use -filter_complex`).toBeGreaterThan(-1);
      const fc = res.args[fcIdx + 1];

      expect(fc, `${name} must reference [1:v]`).toContain('[1:v]');
      expect(fc, `${name} must normalize dimensions with scale=`).toContain('scale=');
      expect(fc, `${name} must normalize SAR with setsar=1`).toContain('setsar=1');
      expect(fc, `${name} must normalize timestamps with setpts=PTS-STARTPTS`).toContain('setpts=PTS-STARTPTS');
    }
  });

  it('wires StereoWidenTool balance into pan filter when non-zero', () => {
    const cfg = AUDIO_CONFIGS.StereoWidenTool;
    const centered = cfg.buildArgs({ width: 1.6, balance: 0, bitrate: '192k' }, 'mp4');
    expect(centered.args[centered.args.indexOf('-af') + 1]).toBe('extrastereo=m=1.6');

    const panned = cfg.buildArgs({ width: 2.0, balance: 0.3, bitrate: '192k' }, 'mp4');
    expect(panned.args[panned.args.indexOf('-af') + 1]).toBe('extrastereo=m=2,pan=stereo|c0=0.70*c0|c1=1.00*c1');
  });

  it('uses all-channel adelay for positive AudioDelayTool offset and atrim+asetpts for negative offset', () => {
    const cfg = AUDIO_CONFIGS.AudioDelayTool;
    const pos = cfg.buildArgs({ delayMs: 250, bitrate: '192k' }, 'mp4');
    expect(pos.args[pos.args.indexOf('-af') + 1]).toBe('adelay=250:all=1');

    const neg = cfg.buildArgs({ delayMs: -500, bitrate: '192k' }, 'mp4');
    expect(neg.args[neg.args.indexOf('-af') + 1]).toBe('atrim=start=0.500,asetpts=PTS-STARTPTS');
  });

  it('blocks unallowlisted filter injection in SplitScreenTool', () => {
    const cfg = COMBINE_EXTRACT_CONFIGS.SplitScreenTool;
    const res = cfg.buildArgs({ filter: 'negate,boxblur=99', divider: true, crf: 22, format: 'mp4' }, 'mp4');
    const fc = res.args[res.args.indexOf('-filter_complex') + 1];
    expect(fc).not.toContain('boxblur=99');
    expect(fc).toContain('eq=saturation=0:contrast=1.2');
  });

  it('prevents double-@ alpha corruption on LowerThirdTool, CaptionShadowTool, and CaptionBoxTool', () => {
    const lt = TEXT_CAPTIONS_CONFIGS.LowerThirdTool.buildArgs(
      { name: 'Host', subtitle: 'Guest', accentColor: 'blue@0.5', boxOpacity: 0.8, fontSize: 30, startTime: 0, duration: 5, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(lt.args.join(' ')).toContain('color=blue@0.8');
    expect(lt.args.join(' ')).not.toContain('@0.5@');

    const sh = TEXT_CAPTIONS_CONFIGS.CaptionShadowTool.buildArgs(
      { text: 'Hi', size: 48, position: 'bottom-center', shadowx: 4, shadowy: 4, color: '#ffffff', shadowcolor: 'black@0.4', crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(sh.args.join(' ')).toContain('shadowcolor=black@0.8');

    const bx = TEXT_CAPTIONS_CONFIGS.CaptionBoxTool.buildArgs(
      { text: 'Hi', size: 44, position: 'bottom-center', color: '#ffffff', boxcolor: 'black@0.3', boxOpacity: 0.75, boxborderw: 14, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(bx.args.join(' ')).toContain('boxcolor=black@0.75');
  });

  it('enforces even dimensions and yuv420p on Av1EncodeTool, ProResExportTool, and DeinterlaceTool', () => {
    const av1 = FORMAT_SOCIAL_CONFIGS.Av1EncodeTool.buildArgs({ encoder: 'h264-max', crf: 28, speed: 'medium' }, 'mp4');
    expect(av1.args).toContain('-vf');
    expect(av1.args[av1.args.indexOf('-vf') + 1]).toContain('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    expect(av1.args[av1.args.indexOf('-pix_fmt') + 1]).toBe('yuv420p');

    const prores = FORMAT_SOCIAL_CONFIGS.ProResExportTool.buildArgs({ profile: 'all-intra-hq', audioCodec: 'pcm' }, 'mp4');
    expect(prores.args[prores.args.indexOf('-vf') + 1]).toContain('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    expect(prores.args[prores.args.indexOf('-pix_fmt') + 1]).toBe('yuv420p');

    const deint = FORMAT_SOCIAL_CONFIGS.DeinterlaceTool.buildArgs({ mode: '0', parity: '-1', crf: 22, format: 'mp4' }, 'mp4');
    expect(deint.args[deint.args.indexOf('-vf') + 1]).toContain('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  });

  it('verifies AudioOnlyExportTool matches codec and extension for all 5 audio formats', () => {
    const cases: [string, string, string][] = [
      ['mp3', 'audio.mp3', 'libmp3lame'],
      ['wav', 'audio.wav', 'pcm_s16le'],
      ['flac', 'audio.flac', 'flac'],
      ['aac', 'audio.m4a', 'aac'],
      ['ogg', 'audio.ogg', 'libvorbis'],
    ];
    for (const [format, expectedFile, expectedCodec] of cases) {
      const res = FORMAT_SOCIAL_CONFIGS.AudioOnlyExportTool.buildArgs({ format, bitrate: '192k', sampleRate: '48000' }, 'mp4');
      expect(res.outputFileName).toBe(expectedFile);
      expect(res.args[res.args.length - 1]).toBe(expectedFile);
      expect(res.args).toContain(expectedCodec);
    }
  });
});

describe('CaptionsProTool container codec matching', () => {
  beforeEach(() => {
    mockRunFFmpegCommand.mockClear();
  });

  it('uses libvpx + libvorbis when exporting a .webm input instead of libx264 + aac', () => {
    useVideoStore.setState({
      file: new File(['dummy'], 'clip.webm', { type: 'video/webm' }),
      fileUrl: 'blob:dummy',
      fileName: 'clip.webm',
      isProcessing: false,
      outputUrl: null,
    });

    const { getByRole } = render(React.createElement(CaptionsProTool));
    fireEvent.click(getByRole('button', { name: /Apply Captions Pro/i }));

    expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1);
    const args = mockRunFFmpegCommand.mock.calls[0][1] as string[];
    const outputFile = mockRunFFmpegCommand.mock.calls[0][2] as string;
    const opts = mockRunFFmpegCommand.mock.calls[0][3] as { extraInputs?: Array<{ name: string; data?: string }> };
    expect(outputFile).toBe('captions_pro.webm');
    expect(args[args.indexOf('-vf') + 1]).toBe('ass=captions.ass:fontsdir=/fonts');
    expect(opts.extraInputs?.[0].name).toBe('captions.ass');
    expect(opts.extraInputs?.[0].data).toContain('Your Caption Here');
    expect(args).toContain('libvpx');
    expect(args).toContain('libvorbis');
    expect(args).not.toContain('libx264');
  });
});

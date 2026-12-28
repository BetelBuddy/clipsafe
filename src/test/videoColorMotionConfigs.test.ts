import { describe, it, expect } from 'vitest';
import type { FilterToolConfig, ParamRecord, ToolParam } from '@/components/tools/GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import {
  buildBlurPadFilter,
  clampNum,
  EVEN_SCALE_FILTER,
  sanitizeOption,
  withEvenDimensions,
} from '@/lib/toolConfigs/videoFilterHelpers';

const TRANSFORM_SPEED_KEYS = [
  'CropTool',
  'RotateTool',
  'FlipTool',
  'PadTool',
  'AspectRatioTool',
  'Scale2xTool',
  'FitToCanvasTool',
  'LensCorrectionTool',
  'SpeedChangeTool',
  'SlowMotionTool',
  'TimelapseTool',
  'BoomerangTool',
  'FreezeFrameTool',
  'StepPrintTool',
  'KenBurnsTool',
] as const;

const STABILIZE_VIDEO_KEYS = [
  'VideoStabilizeTool',
  'ShakeReduceTool',
  'RollingShutterFixTool',
  'HorizonLevelTool',
  'AutoRotateFixTool',
  'FlickerRemoveTool',
  'DeadPixelFixTool',
  'AutoEnhanceTool',
  'SmartCropAiTool',
  'AutoColorCorrectAiTool',
  'ObjectBlurTool',
  'FaceTrackZoomTool',
  'AutoReframeTool',
  'BackgroundRemoveTool',
  'UpscaleAiTool',
] as const;

const SOCIAL_AND_DEINTERLACE_KEYS = [
  'DeinterlaceTool',
  'TikTok916Tool',
  'InstagramReelsTool',
  'YouTubeShortsTool',
  'StoriesExportTool',
  'TwitterXVideoTool',
  'LinkedInVideoTool',
  'FacebookCoverTool',
  'PinterestPinTool',
  'SquareExportTool',
  'ThumbnailGeneratorTool',
] as const;

const ALL_UPGRADED_TOOLS: [string, FilterToolConfig][] = [
  ...TRANSFORM_SPEED_KEYS.map((k): [string, FilterToolConfig] => [k, CUT_TRIM_TRANSFORM_SPEED_CONFIGS[k]]),
  ...Object.entries(COLOR_FILTERS_CONFIGS),
  ...Object.entries(PRO_COLOR_CONFIGS),
  ...STABILIZE_VIDEO_KEYS.map((k): [string, FilterToolConfig] => [k, STABILIZE_AI_CONFIGS[k]]),
  ...SOCIAL_AND_DEINTERLACE_KEYS.map((k): [string, FilterToolConfig] => [k, FORMAT_SOCIAL_CONFIGS[k]]),
];

function defaultsFor(params: ToolParam[]): ParamRecord {
  const out: ParamRecord = {};
  for (const p of params) out[p.id] = p.defaultValue;
  return out;
}

function extremeValuesFor(params: ToolParam[], mode: 'min' | 'max'): ParamRecord {
  const out: ParamRecord = {};
  for (const p of params) {
    if (p.type === 'slider' || p.type === 'number') {
      out[p.id] = mode === 'min' ? (p.min ?? 0) : (p.max ?? 100);
    } else if (p.type === 'select' && p.options && p.options.length > 0) {
      out[p.id] = mode === 'min' ? p.options[0].value : p.options[p.options.length - 1].value;
    } else if (p.type === 'toggle') {
      out[p.id] = mode === 'max';
    } else if (p.type === 'color') {
      out[p.id] = mode === 'min' ? '#000000' : '#ffffff';
    } else {
      out[p.id] = p.defaultValue;
    }
  }
  return out;
}

function adversarialValuesFor(params: ToolParam[]): ParamRecord {
  const out: ParamRecord = {};
  for (const p of params) {
    if (p.type === 'slider' || p.type === 'number') {
      out[p.id] = '999999:box=1,negate';
    } else if (p.type === 'select') {
      out[p.id] = 'bogus,negate';
    } else if (p.type === 'color') {
      out[p.id] = 'white:box=1,negate';
    } else if (p.type === 'toggle') {
      out[p.id] = true;
    } else {
      out[p.id] = 'bad,negate';
    }
  }
  return out;
}

function extractFilterString(args: string[]): string {
  const vfIdx = args.indexOf('-vf');
  if (vfIdx !== -1) return args[vfIdx + 1] ?? '';
  const fcIdx = args.indexOf('-filter_complex');
  if (fcIdx !== -1) return args[fcIdx + 1] ?? '';
  return '';
}

function guaranteesEvenDimensions(filter: string): boolean {
  if (!filter) return false;
  if (filter.includes('trunc(iw/2)*2:trunc(ih/2)*2')) return true;
  if (/trunc\(.+\/(?:2|4)\)\*2/.test(filter)) return true;
  // Explicit even scale=W:H or zoompan ...:s=WxH
  for (const m of filter.matchAll(/scale=(\d+):(\d+)/g)) {
    const w = Number(m[1]);
    const h = Number(m[2]);
    if (w >= 2 && h >= 2 && w % 2 === 0 && h % 2 === 0) return true;
  }
  for (const m of filter.matchAll(/:s=(\d+)x(\d+)/g)) {
    const w = Number(m[1]);
    const h = Number(m[2]);
    if (w >= 2 && h >= 2 && w % 2 === 0 && h % 2 === 0) return true;
  }
  return false;
}

describe('videoFilterHelpers unit tests', () => {
  it('withEvenDimensions appends even scale filter without duplicating', () => {
    expect(withEvenDimensions('gblur=sigma=5')).toBe(`gblur=sigma=5,${EVEN_SCALE_FILTER}`);
    expect(withEvenDimensions(`gblur=sigma=5,${EVEN_SCALE_FILTER}`)).toBe(`gblur=sigma=5,${EVEN_SCALE_FILTER}`);
    expect(withEvenDimensions('')).toBe(EVEN_SCALE_FILTER);
  });

  it('sanitizeOption strictly enforces allowlists', () => {
    const allowed = ['a', 'b', 'c'] as const;
    expect(sanitizeOption('b', allowed, 'a')).toBe('b');
    expect(sanitizeOption('b,negate', allowed, 'a')).toBe('a');
    expect(sanitizeOption(null, allowed, 'c')).toBe('c');
  });

  it('clampNum clamps extremes and rejects NaN / non-numeric strings', () => {
    expect(clampNum(-100, 5, 0, 10)).toBe(0);
    expect(clampNum(100, 5, 0, 10)).toBe(10);
    expect(clampNum(NaN, 5, 0, 10)).toBe(5);
    expect(clampNum('5,negate', 5, 0, 10)).toBe(5);
    expect(clampNum(3.14159, 5, 0, 10, 2)).toBe(3.14);
  });

  it('buildBlurPadFilter emits valid split/scale/crop/gblur/overlay graph with even dimensions', () => {
    const fc = buildBlurPadFilter(1081, 1921, 24, 30);
    expect(fc).toContain('[0:v]split=2[bg][fg]');
    expect(fc).toContain('scale=1082:1922:force_original_aspect_ratio=increase:flags=lanczos,crop=1082:1922,gblur=sigma=24');
    expect(fc).toContain('scale=1082:1922:force_original_aspect_ratio=decrease:flags=lanczos,setsar=1[fgf]');
    expect(fc).toContain('[bgb][fgf]overlay=(W-w)/2:(H-h)/2,fps=30');
  });
});

describe(`Deep audit of all ${ALL_UPGRADED_TOOLS.length} upgraded Video, Color, Transform, Effects, Motion, Stabilize & Social tools`, () => {
  it('covers all 94 expected tools in the assigned categories', () => {
    expect(ALL_UPGRADED_TOOLS.length).toBe(94);
    for (const [name, cfg] of ALL_UPGRADED_TOOLS) {
      expect(cfg, `Missing config for ${name}`).toBeDefined();
      expect(cfg.title.length, `${name} empty title`).toBeGreaterThan(0);
      expect(cfg.description.length, `${name} empty description`).toBeGreaterThan(0);
    }
  });

  it('generates valid FFmpeg args for defaults, min extremes, and max extremes on EVERY tool', () => {
    for (const [name, cfg] of ALL_UPGRADED_TOOLS) {
      const variants: [string, ParamRecord][] = [
        ['default', defaultsFor(cfg.params)],
        ['min', extremeValuesFor(cfg.params, 'min')],
        ['max', extremeValuesFor(cfg.params, 'max')],
      ];

      for (const [variant, vals] of variants) {
        const res = cfg.buildArgs(vals, 'mp4', {
          duration: 12,
          width: 853, // intentionally odd input dimensions!
          height: 481,
          hasExtraFile: Boolean(cfg.extraFile),
          extraFileName: cfg.extraFile?.mountName,
          hasAudio: true,
        });

        // Valid -i input and output filename match
        const iIdx = res.args.indexOf('-i');
        expect(iIdx, `${name} (${variant}) missing -i`).toBeGreaterThanOrEqual(0);
        expect(res.args[iIdx + 1], `${name} (${variant}) input must be 'input'`).toBe('input');
        expect(res.args[res.args.length - 1], `${name} (${variant}) output filename mismatch`).toBe(res.outputFileName);

        // Zero NaN / undefined / Infinity leakage
        const joined = res.args.join(' ');
        expect(joined, `${name} (${variant}) leaked NaN`).not.toContain('NaN');
        expect(joined, `${name} (${variant}) leaked undefined`).not.toContain('undefined');
        expect(joined, `${name} (${variant}) leaked Infinity`).not.toContain('Infinity');

        // libx264 must always pair with yuv420p and guaranteed even dimensions
        if (res.args.includes('libx264')) {
          const pixIdx = res.args.indexOf('-pix_fmt');
          expect(pixIdx, `${name} (${variant}) libx264 missing -pix_fmt`).toBeGreaterThan(-1);
          expect(res.args[pixIdx + 1], `${name} (${variant}) libx264 must use yuv420p`).toBe('yuv420p');

          const filter = extractFilterString(res.args);
          expect(
            guaranteesEvenDimensions(filter),
            `${name} (${variant}) libx264 filter lacks even-dimension guarantee: ${filter}`
          ).toBe(true);
        }

        // All atempo stages must stay in [0.5, 2.0]
        for (const m of joined.matchAll(/atempo=([\d.]+)/g)) {
          const val = parseFloat(m[1]);
          expect(val, `${name} (${variant}) atempo=${val} < 0.5`).toBeGreaterThanOrEqual(0.5);
          expect(val, `${name} (${variant}) atempo=${val} > 2.0`).toBeLessThanOrEqual(2.0);
        }

        // Balanced square brackets in filtergraphs
        const filter = extractFilterString(res.args);
        if (filter) {
          const opens = (filter.match(/\[/g) || []).length;
          const closes = (filter.match(/\]/g) || []).length;
          expect(opens, `${name} (${variant}) unbalanced brackets in ${filter}`).toBe(closes);
        }
      }
    }
  });

  it('safely clamps and sanitizes adversarial / out-of-range inputs on EVERY tool', () => {
    const legitimateNegateTools = new Set(['InvertTool', 'PencilSketchTool']);

    for (const [name, cfg] of ALL_UPGRADED_TOOLS) {
      const adv = adversarialValuesFor(cfg.params);
      const res = cfg.buildArgs(adv, 'mp4', { duration: 10, width: 1280, height: 720 });
      const joined = res.args.join(' ');
      expect(joined, `${name} adversarial leaked NaN`).not.toContain('NaN');
      expect(joined, `${name} adversarial leaked undefined`).not.toContain('undefined');
      expect(joined, `${name} adversarial leaked box=1`).not.toContain('box=1');
      if (!legitimateNegateTools.has(name)) {
        expect(joined, `${name} adversarial injected negate`).not.toContain('negate');
      }
    }
  });

  it('exercises every select option on every upgraded tool without errors', () => {
    for (const [name, cfg] of ALL_UPGRADED_TOOLS) {
      const base = defaultsFor(cfg.params);
      for (const param of cfg.params) {
        if (param.type !== 'select' || !param.options) continue;
        for (const opt of param.options) {
          const vals = { ...base, [param.id]: opt.value };
          const res = cfg.buildArgs(vals, 'mp4', {
            duration: 15,
            width: 1280,
            height: 720,
            hasExtraFile: Boolean(cfg.extraFile),
            extraFileName: cfg.extraFile?.mountName,
          });
          expect(res.args.length, `${name} (${param.id}=${opt.value}) empty args`).toBeGreaterThan(2);
          expect(res.args.join(' '), `${name} (${param.id}=${opt.value}) leaked NaN`).not.toContain('NaN');
        }
      }
    }
  });
});

describe('Feature-specific FFmpeg filtergraph verification', () => {
  it('chains multi-stage atempo accurately across SpeedChangeTool, SlowMotionTool, and TimelapseTool', () => {
    const checkProduct = (args: string[], expectedSpeed: number) => {
      const afIdx = args.indexOf('-af');
      expect(afIdx).toBeGreaterThan(-1);
      const af = args[afIdx + 1];
      const stages = [...af.matchAll(/atempo=([\d.]+)/g)].map((m) => parseFloat(m[1]));
      expect(stages.length).toBeGreaterThanOrEqual(1);
      for (const s of stages) {
        expect(s).toBeGreaterThanOrEqual(0.5);
        expect(s).toBeLessThanOrEqual(2.0);
      }
      const product = stages.reduce((a, b) => a * b, 1);
      expect(product).toBeCloseTo(expectedSpeed, 2);
    };

    for (const speed of [0.25, 0.5, 1, 1.5, 2, 4, 8]) {
      const res = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SpeedChangeTool.buildArgs(
        { speed, keepAudio: true, crf: 22, format: 'mp4' },
        'mp4'
      );
      checkProduct(res.args, speed);
    }

    for (const speed of ['0.25', '0.5', '0.75']) {
      const res = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SlowMotionTool.buildArgs(
        { speed, smoothBlend: true, outFps: '60', keepAudio: true, crf: 22, format: 'mp4' },
        'mp4'
      );
      checkProduct(res.args, Number(speed));
      expect(extractFilterString(res.args)).toContain('fps=60,tblend=all_mode=average');
    }

    for (const speed of ['4', '8', '16', '32']) {
      const res = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.TimelapseTool.buildArgs(
        { speed, fps: '30', keepAudio: true, crf: 22, format: 'mp4' },
        'mp4'
      );
      checkProduct(res.args, Number(speed));
    }
  });

  it('CropTool escapes commas in crop expressions and clamps offsets cleanly', () => {
    const centered = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.CropTool.buildArgs(
      { w: 640, h: 480, x: 0, y: 0, center: true, crf: 22, format: 'mp4' },
      'mp4'
    );
    const vfCenter = extractFilterString(centered.args);
    expect(vfCenter).toContain('crop=min(iw\\,640):min(ih\\,480):(iw-ow)/2:(ih-oh)/2');
    expect(vfCenter).not.toMatch(/min\(iw,\d+/); // never unescaped comma

    const manual = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.CropTool.buildArgs(
      { w: 640, h: 480, x: 100, y: 50, center: false, crf: 22, format: 'mp4' },
      'mp4'
    );
    const vfManual = extractFilterString(manual.args);
    expect(vfManual).toContain('min(100\\,max(0\\,iw-ow))');
    expect(vfManual).toContain('min(50\\,max(0\\,ih-oh))');
  });

  it('supports real blurred-pillarbox social verticalization (blur-pad) across AspectRatio, Pad, FitToCanvas, and all 9 Social Export presets', () => {
    const socialKeys = [
      'TikTok916Tool',
      'InstagramReelsTool',
      'YouTubeShortsTool',
      'StoriesExportTool',
      'TwitterXVideoTool',
      'LinkedInVideoTool',
      'FacebookCoverTool',
      'PinterestPinTool',
      'SquareExportTool',
    ] as const;

    for (const key of socialKeys) {
      const cfg = FORMAT_SOCIAL_CONFIGS[key];
      const res = cfg.buildArgs({ ...defaultsFor(cfg.params), fitMode: 'blur-pad', blurStrength: 28 }, 'mp4');
      expect(res.args).toContain('-filter_complex');
      const fc = extractFilterString(res.args);
      expect(fc).toContain('[0:v]split=2[bg][fg]');
      expect(fc).toContain('gblur=sigma=28');
      expect(fc).toContain('overlay=(W-w)/2:(H-h)/2');
    }

    const aspectRes = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.AspectRatioTool.buildArgs(
      { ratio: '9:16', fitMode: 'blur-pad', blurStrength: 20, color: '#000000', crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(aspectRes.args)).toContain('scale=1080:1920');
    expect(extractFilterString(aspectRes.args)).toContain('gblur=sigma=20');

    const padRes = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.PadTool.buildArgs(
      { w: 1080, h: 1920, bgMode: 'blur', blurStrength: 30, color: '#000000', crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(padRes.args)).toContain('gblur=sigma=30');
  });

  it('LutImportTool applies real .cube lut3d with selectable interpolation and falls back when no file is uploaded', () => {
    const withLut = PRO_COLOR_CONFIGS.LutImportTool.buildArgs(
      { interp: 'trilinear', fallbackPreset: 'cinema', contrast: 1.1, saturation: 1.05, crf: 22, format: 'mp4' },
      'mp4',
      { hasExtraFile: true, extraFileName: 'custom.cube' }
    );
    expect(extractFilterString(withLut.args)).toContain('lut3d=file=custom.cube:interp=trilinear');

    const withoutLut = PRO_COLOR_CONFIGS.LutImportTool.buildArgs(
      { interp: 'tetrahedral', fallbackPreset: 'nordic', contrast: 1.0, saturation: 1.0, crf: 22, format: 'mp4' },
      'mp4',
      { hasExtraFile: false }
    );
    expect(extractFilterString(withoutLut.args)).not.toContain('lut3d=');
    expect(extractFilterString(withoutLut.args)).toContain('colorbalance=');
  });

  it('LogToRec709Tool produces distinct tone curves for each camera Log profile', () => {
    const profiles = ['slog3', 'clog', 'vlog', 'dlog'] as const;
    const filters = profiles.map((profile) =>
      extractFilterString(
        PRO_COLOR_CONFIGS.LogToRec709Tool.buildArgs(
          { profile, contrast: 1.32, saturation: 1.35, gamma: 0.92, crf: 22, format: 'mp4' },
          'mp4'
        ).args
      )
    );
    expect(new Set(filters).size).toBe(4);
  });

  it('DenoiseTool supports both hqdn3d and nlmeans algorithms', () => {
    const hq = COLOR_FILTERS_CONFIGS.DenoiseTool.buildArgs(
      { method: 'hqdn3d', lumaSpatial: 4, chromaSpatial: 3, lumaTemporal: 6, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(hq.args)).toContain('hqdn3d=4:3:6:4.5');

    const nl = COLOR_FILTERS_CONFIGS.DenoiseTool.buildArgs(
      { method: 'nlmeans', lumaSpatial: 5, chromaSpatial: 3, lumaTemporal: 6, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(nl.args)).toContain('nlmeans=s=6:p=5:r=9');
  });

  it('ChromaKeyTool and BackgroundRemoveTool support chromakey/colorkey + despill', () => {
    const ck = COLOR_FILTERS_CONFIGS.ChromaKeyTool.buildArgs(
      { keyMode: 'colorkey', keyColor: '#00ff00', similarity: 0.2, blend: 0.08, despill: 'green', bgColor: '#111827', crf: 22, format: 'mp4' },
      'mp4',
      { width: 1280, height: 720 }
    );
    const ckFc = extractFilterString(ck.args);
    expect(ckFc).toContain('colorkey=0x00ff00:0.2:0.08,despill=type=green');

    const bgNoDespill = STABILIZE_AI_CONFIGS.BackgroundRemoveTool.buildArgs(
      { keyMode: 'chromakey', keyColor: '#0000ff', similarity: 0.25, blend: 0.1, despill: 'off', replaceColor: '#ffffff', crf: 22, format: 'mp4' },
      'mp4',
      { width: 1280, height: 720 }
    );
    const bgFc = extractFilterString(bgNoDespill.args);
    expect(bgFc).toContain('chromakey=0x0000ff:0.25:0.1[fg]');
    expect(bgFc).not.toContain('despill');
  });

  it('TiltShiftTool and ObjectBlurTool use crash-proof gblur instead of boxblur', () => {
    const ts = COLOR_FILTERS_CONFIGS.TiltShiftTool.buildArgs(
      { focusPos: 50, bandHeight: 30, blur: 20, saturation: 1.3, crf: 22, format: 'mp4' },
      'mp4'
    );
    const tsFc = extractFilterString(ts.args);
    expect(tsFc).toContain('gblur=sigma=20');
    expect(tsFc).not.toContain('boxblur');

    const obBlur = STABILIZE_AI_CONFIGS.ObjectBlurTool.buildArgs(
      { style: 'blur', xPct: 20, yPct: 20, wPct: 10, hPct: 10, blur: 35, crf: 22, format: 'mp4' },
      'mp4',
      { width: 320, height: 240 }
    );
    expect(extractFilterString(obBlur.args)).toContain('gblur=sigma=35');

    const obPix = STABILIZE_AI_CONFIGS.ObjectBlurTool.buildArgs(
      { style: 'pixelate', xPct: 20, yPct: 20, wPct: 30, hPct: 30, blur: 16, crf: 22, format: 'mp4' },
      'mp4',
      { width: 640, height: 360 }
    );
    expect(extractFilterString(obPix.args)).toContain('flags=neighbor');
  });

  it('EdgeDetectTool enforces 0.01 <= low < high even when inverted thresholds are passed', () => {
    const res = COLOR_FILTERS_CONFIGS.EdgeDetectTool.buildArgs(
      { mode: 'canny', low: 0.4, high: 0.1, crf: 22, format: 'mp4' },
      'mp4'
    );
    const vf = extractFilterString(res.args);
    const m = vf.match(/edgedetect=mode=canny:low=([\d.]+):high=([\d.]+)/);
    expect(m).not.toBeNull();
    expect(parseFloat(m![1])).toBeGreaterThanOrEqual(0.01);
    expect(parseFloat(m![1])).toBeLessThan(parseFloat(m![2]));
  });

  it('FreezeFrameTool captures exactly 1 frame via trim=end_frame=1', () => {
    const res = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FreezeFrameTool.buildArgs(
      { time: 2.5, duration: 4, fps: '60', crf: 22, format: 'mp4' },
      'mp4'
    );
    const vf = extractFilterString(res.args);
    expect(vf).toContain('trim=start=2.5,setpts=PTS-STARTPTS,trim=end_frame=1,tpad=stop_mode=clone:stop_duration=4,fps=60');
  });

  it('GlitchTool and VintageTool emit CRT/VHS scanlines when toggled on', () => {
    const glitch = COLOR_FILTERS_CONFIGS.GlitchTool.buildArgs(
      { offset: 12, noise: 16, contrast: 1.2, scanlines: true, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(glitch.args)).toContain('drawgrid=h=4:t=1:c=black@0.25');

    const vintage = COLOR_FILTERS_CONFIGS.VintageTool.buildArgs(
      { intensity: 0.75, grain: 20, vignette: 0.5, vhsScanlines: true, crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(vintage.args)).toContain('drawgrid=h=4:t=1:c=black@0.22');
  });

  it('DeinterlaceTool includes yadif mode, parity, deint, and even dimensions', () => {
    const res = FORMAT_SOCIAL_CONFIGS.DeinterlaceTool.buildArgs(
      { mode: '1', parity: '0', deint: 'interlaced', crf: 22, format: 'mp4' },
      'mp4'
    );
    expect(extractFilterString(res.args)).toBe(`yadif=mode=1:parity=0:deint=interlaced,${EVEN_SCALE_FILTER}`);
  });

  it('uses honest, non-misleading capability labels on enhancement/filter tools', () => {
    for (const key of ['AutoEnhanceTool', 'SmartCropAiTool', 'UpscaleAiTool'] as const) {
      const cfg = STABILIZE_AI_CONFIGS[key];
      expect(cfg.title).not.toMatch(/\bAI\b/i);
      expect(cfg.description).not.toMatch(/\bAI\b|\bneural\b|\bSuper Resolution\b/i);
      for (const p of cfg.params) {
        for (const opt of p.options ?? []) {
          expect(opt.label).not.toMatch(/\bSuper Resolution\b/i);
        }
      }
    }
  });
});

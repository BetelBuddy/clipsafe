import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { buildPosterizeFilter, ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';

export const COLOR_FILTERS_CONFIGS: Record<string, FilterToolConfig> = {
  BlurTool: {
    id: 'blur',
    title: 'Blur Video',
    description: 'Apply smooth Gaussian or Box blur with real-time live preview.',
    params: [
      { id: 'type', label: 'Blur Algorithm', type: 'select', defaultValue: 'gblur', options: [
        { label: 'Gaussian Blur (Smooth)', value: 'gblur' },
        { label: 'Box Blur (Fast)', value: 'boxblur' },
        { label: 'Horizontal Motion Blur', value: 'hblur' },
      ] },
      { id: 'intensity', label: 'Blur Strength', type: 'slider', defaultValue: 6, min: 1, max: 30, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Soft Focus', values: { type: 'gblur', intensity: 3 } },
      { label: 'Privacy Heavy', values: { type: 'boxblur', intensity: 18 } },
      { label: 'Dreamy Glow', values: { type: 'gblur', intensity: 10 } },
    ],
    getPreviewStyle: (p) => ({ filter: `blur(${Math.min(18, Number(p.intensity) * 0.6)}px)` }),
    buildArgs: (p, ext) => {
      const r = Math.max(1, Number(p.intensity) || 6);
      const vf = p.type === 'boxblur'
        ? `boxblur=${r}:1`
        : p.type === 'hblur'
        ? `gblur=sigma=${r}:sigmaV=0.5`
        : `gblur=sigma=${r}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'blurred' });
    },
  },

  SharpenTool: {
    id: 'sharpen',
    title: 'Sharpen Video',
    description: 'Enhance fine edges and clarity using an unsharp mask filter.',
    params: [
      { id: 'intensity', label: 'Sharpen Amount', type: 'slider', defaultValue: 1.2, min: 0.2, max: 3.5, step: 0.1 },
      { id: 'radius', label: 'Kernel Size', type: 'select', defaultValue: '5', options: [
        { label: 'Fine Detail (3×3)', value: '3' },
        { label: 'Standard (5×5)', value: '5' },
        { label: 'Broad Clarity (7×7)', value: '7' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Crisp Web', values: { intensity: 0.9, radius: '3' } },
      { label: 'Punchy', values: { intensity: 1.8, radius: '5' } },
      { label: 'Ultra Detail', values: { intensity: 2.8, radius: '7' } },
    ],
    buildArgs: (p, ext) => {
      const r = Number(p.radius) || 5;
      const vf = `unsharp=${r}:${r}:${p.intensity}:${r}:${r}:0`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sharpened' });
    },
  },

  DenoiseTool: {
    id: 'denoise',
    title: 'Denoise Video',
    description: 'Reduce low-light sensor noise and compression grain using 3D spatial-temporal denoising (hqdn3d).',
    params: [
      { id: 'lumaSpatial', label: 'Spatial Luma Denoise', type: 'slider', defaultValue: 4, min: 0, max: 16, step: 0.5 },
      { id: 'chromaSpatial', label: 'Spatial Chroma Denoise', type: 'slider', defaultValue: 3, min: 0, max: 16, step: 0.5 },
      { id: 'lumaTemporal', label: 'Temporal Smoothness', type: 'slider', defaultValue: 6, min: 0, max: 20, step: 0.5 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Light Clean', values: { lumaSpatial: 2, chromaSpatial: 1.5, lumaTemporal: 3 } },
      { label: 'Balanced', values: { lumaSpatial: 4, chromaSpatial: 3, lumaTemporal: 6 } },
      { label: 'Heavy Low-Light', values: { lumaSpatial: 9, chromaSpatial: 7, lumaTemporal: 12 } },
    ],
    buildArgs: (p, ext) => {
      const vf = `hqdn3d=${p.lumaSpatial}:${p.chromaSpatial}:${p.lumaTemporal}:${Number(p.lumaTemporal) * 0.75}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'denoised' });
    },
  },

  VignetteTool: {
    id: 'vignette',
    title: 'Vignette',
    description: 'Add cinematic darkened edges to focus attention toward the center of the frame.',
    params: [
      { id: 'angle', label: 'Vignette Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1.4, step: 0.05 },
      { id: 'mode', label: 'Vignette Mode', type: 'select', defaultValue: 'forward', options: [
        { label: 'Darken Edges (Classic)', value: 'forward' },
        { label: 'Brighten Edges (Reverse)', value: 'backward' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Subtle Film', values: { angle: 0.35, mode: 'forward' } },
      { label: 'Dramatic', values: { angle: 0.85, mode: 'forward' } },
      { label: 'Bright Halo', values: { angle: 0.5, mode: 'backward' } },
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`vignette=angle=${p.angle}:mode=${p.mode}`, p, ext, { prefix: 'vignette' }),
  },

  FadeTool: {
    id: 'fade',
    title: 'Fade In / Out',
    description: 'Apply smooth fade-in, fade-out, or both to your video with customizable color and audio fade.',
    params: [
      { id: 'type', label: 'Fade Direction', type: 'select', defaultValue: 'both', options: [
        { label: 'Fade In at Start', value: 'in' },
        { label: 'Fade Out at End', value: 'out' },
        { label: 'Both Fade In & Fade Out', value: 'both' },
      ] },
      { id: 'duration', label: 'Fade Duration', type: 'slider', defaultValue: 1.5, min: 0.2, max: 8, step: 0.1, unit: 's' },
      { id: 'color', label: 'Fade Color', type: 'color', defaultValue: '#000000' },
      { id: 'fadeAudio', label: 'Sync Audio Fade', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext, ctx) => {
      const d = Number(p.duration) || 1.5;
      const total = Math.max(d * 2, ctx?.duration || 10);
      const outStart = Math.max(0, Number((total - d).toFixed(2)));
      const color = sanitizeColor(String(p.color), 'black');
      const vParts: string[] = [];
      const aParts: string[] = [];
      if (p.type === 'in' || p.type === 'both') {
        vParts.push(`fade=t=in:st=0:d=${d}:color=${color}`);
        aParts.push(`afade=t=in:st=0:d=${d}`);
      }
      if (p.type === 'out' || p.type === 'both') {
        vParts.push(`fade=t=out:st=${outStart}:d=${d}:color=${color}`);
        aParts.push(`afade=t=out:st=${outStart}:d=${d}`);
      }
      return buildVideoFilterArgs(vParts.join(','), p, ext, {
        audioArgs: p.fadeAudio ? ['-af', aParts.join(',')] : undefined,
        prefix: 'faded',
      });
    },
  },

  VintageTool: {
    id: 'vintage',
    title: 'Vintage Film',
    description: 'Classic retro look combining warm tonal shift, film grain, and vignette.',
    params: [
      { id: 'intensity', label: 'Vintage Warmth', type: 'slider', defaultValue: 0.7, min: 0.1, max: 1, step: 0.05 },
      { id: 'grain', label: 'Film Grain', type: 'slider', defaultValue: 12, min: 0, max: 40, step: 2 },
      { id: 'vignette', label: 'Edge Vignette', type: 'slider', defaultValue: 0.45, min: 0, max: 1.2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: '70s Super 8', values: { intensity: 0.85, grain: 22, vignette: 0.65 } },
      { label: 'Soft Nostalgia', values: { intensity: 0.5, grain: 8, vignette: 0.3 } },
      { label: 'Faded Polaroid', values: { intensity: 0.9, grain: 14, vignette: 0.5 } },
    ],
    getPreviewStyle: (p) => ({
      filter: `sepia(${Number(p.intensity) * 0.65}) contrast(1.06) saturate(${1 - Number(p.intensity) * 0.25})`,
    }),
    buildArgs: (p, ext) => {
      const k = Number(p.intensity) || 0.7;
      const sat = (1 - k * 0.35).toFixed(2);
      const parts = [
        `eq=saturation=${sat}:gamma=${(1 + k * 0.12).toFixed(2)}:contrast=1.06`,
        `colorbalance=rs=${(k * 0.18).toFixed(2)}:gs=${(-k * 0.04).toFixed(2)}:bs=${(-k * 0.18).toFixed(2)}`,
      ];
      if (Number(p.grain) > 0) parts.push(`noise=alls=${p.grain}:allf=t`);
      if (Number(p.vignette) > 0) parts.push(`vignette=angle=${p.vignette}`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'vintage' });
    },
  },

  BlackWhiteTool: {
    id: 'bw',
    title: 'Black & White',
    description: 'Convert video to crisp monochrome with contrast, brightness, and optional film grain.',
    params: [
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.15, min: 0.5, max: 2.2, step: 0.05 },
      { id: 'brightness', label: 'Brightness', type: 'slider', defaultValue: 0, min: -0.3, max: 0.3, step: 0.02 },
      { id: 'grain', label: 'Monochrome Grain', type: 'slider', defaultValue: 0, min: 0, max: 30, step: 2 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Noir High Contrast', values: { contrast: 1.55, brightness: -0.04, grain: 12 } },
      { label: 'Clean Classic', values: { contrast: 1.1, brightness: 0, grain: 0 } },
      { label: 'Silver Halide', values: { contrast: 1.3, brightness: 0.02, grain: 18 } },
    ],
    getPreviewStyle: (p) => ({
      filter: `grayscale(1) contrast(${p.contrast}) brightness(${1 + Number(p.brightness)})`,
    }),
    buildArgs: (p, ext) => {
      const parts = [`eq=saturation=0:contrast=${p.contrast}:brightness=${p.brightness}`];
      if (Number(p.grain) > 0) parts.push(`noise=alls=${p.grain}:allf=t`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'bw' });
    },
  },

  MirrorTool: {
    id: 'mirror',
    title: 'Mirror Symmetry',
    description: 'Create kaleidoscopic left/right, top/bottom, or 4-way quad mirror reflections.',
    params: [
      { id: 'direction', label: 'Mirror Axis', type: 'select', defaultValue: 'left-right', options: [
        { label: 'Left → Right Mirror', value: 'left-right' },
        { label: 'Top → Bottom Mirror', value: 'top-bottom' },
        { label: '4-Way Kaleidoscope Quad', value: 'quad' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      let fc = '[0:v]crop=trunc(iw/4)*2:trunc(ih/2)*2:0:0,split[l][r];[r]hflip[rf];[l][rf]hstack';
      if (p.direction === 'top-bottom') {
        fc = '[0:v]crop=trunc(iw/2)*2:trunc(ih/4)*2:0:0,split[t][b];[b]vflip[bf];[t][bf]vstack';
      } else if (p.direction === 'quad') {
        fc = '[0:v]crop=trunc(iw/4)*2:trunc(ih/4)*2:0:0,split[a][b];[b]hflip[bf];[a][bf]hstack,split[top][bot];[bot]vflip[botf];[top][botf]vstack';
      }
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'mirror' });
    },
  },

  EdgeDetectTool: {
    id: 'edge-detect',
    title: 'Edge Detect',
    description: 'Extract glowing neon, wireframe, or color-mixed edges from your video.',
    params: [
      { id: 'mode', label: 'Edge Style', type: 'select', defaultValue: 'wires', options: [
        { label: 'Wireframe (White on Black)', value: 'wires' },
        { label: 'Color Mix (Neon Glow)', value: 'colormix' },
        { label: 'Canny Clean', value: 'canny' },
      ] },
      { id: 'low', label: 'Low Threshold', type: 'slider', defaultValue: 0.1, min: 0.02, max: 0.4, step: 0.02 },
      { id: 'high', label: 'High Threshold', type: 'slider', defaultValue: 0.3, min: 0.1, max: 0.9, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const low = Math.min(Number(p.low), Number(p.high) - 0.02);
      const vf = `edgedetect=mode=${p.mode}:low=${low.toFixed(2)}:high=${p.high}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'edges' });
    },
  },

  PosterizeTool: {
    id: 'posterize',
    title: 'Posterize',
    description: 'Reduce color levels for bold graphic-novel and pop-art posterization using RGB LUT quantization.',
    params: [
      { id: 'levels', label: 'Color Levels per Channel', type: 'slider', defaultValue: 5, min: 2, max: 16, step: 1, unit: 'levels' },
      { id: 'saturation', label: 'Color Boost', type: 'slider', defaultValue: 1.2, min: 0.5, max: 2.2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Pop Art (3 Levels)', values: { levels: 3, saturation: 1.5 } },
      { label: 'Comic Book (5 Levels)', values: { levels: 5, saturation: 1.25 } },
      { label: 'Subtle Banding (8)', values: { levels: 8, saturation: 1.1 } },
    ],
    getPreviewStyle: (p) => ({ filter: `contrast(${1 + (16 - Number(p.levels)) * 0.05}) saturate(${p.saturation})` }),
    buildArgs: (p, ext) => {
      const vf = `eq=saturation=${p.saturation},${buildPosterizeFilter(Number(p.levels))}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'posterized' });
    },
  },

  PixelateTool: {
    id: 'pixelate',
    title: 'Pixelate / Mosaic',
    description: 'Apply retro 8-bit pixelation or censor mosaic effect across the frame.',
    params: [
      { id: 'size', label: 'Pixel Block Size', type: 'slider', defaultValue: 12, min: 2, max: 48, step: 2, unit: 'px' },
      { id: 'retroPalette', label: 'Quantize Colors (8-bit Look)', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Subtle Mosaic', values: { size: 8, retroPalette: false } },
      { label: '8-Bit Game', values: { size: 16, retroPalette: true } },
      { label: 'Heavy Censor', values: { size: 32, retroPalette: false } },
    ],
    buildArgs: (p, ext) => {
      const s = Math.max(2, Math.round(Number(p.size) || 12));
      const quant = p.retroPalette ? `,${buildPosterizeFilter(6)}` : '';
      const vf = `scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor${quant}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'pixelated' });
    },
  },

  GlitchTool: {
    id: 'glitch',
    title: 'RGB Glitch',
    description: 'Digital glitch aesthetic combining RGB channel shift, scanline noise, and color distortion.',
    params: [
      { id: 'offset', label: 'RGB Shift Offset', type: 'slider', defaultValue: 10, min: 2, max: 40, step: 1, unit: 'px' },
      { id: 'noise', label: 'Static Noise', type: 'slider', defaultValue: 12, min: 0, max: 50, step: 2 },
      { id: 'contrast', label: 'Glitch Contrast', type: 'slider', defaultValue: 1.15, min: 0.8, max: 1.8, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'VHS Subtle', values: { offset: 5, noise: 10, contrast: 1.05 } },
      { label: 'Cyberpunk', values: { offset: 14, noise: 18, contrast: 1.25 } },
      { label: 'Corrupted Signal', values: { offset: 28, noise: 35, contrast: 1.4 } },
    ],
    buildArgs: (p, ext) => {
      const o = Math.round(Number(p.offset) || 10);
      const v = Math.round(o / 2);
      const parts = [`rgbashift=rh=${o}:bh=-${o}:rv=${v}:bv=-${v}`, `eq=contrast=${p.contrast}`];
      if (Number(p.noise) > 0) parts.push(`noise=alls=${p.noise}:allf=t`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'glitch' });
    },
  },

  SepiaTool: {
    id: 'sepia',
    title: 'Sepia Tone',
    description: 'Apply warm brown antique sepia toning with real adjustable blend intensity.',
    params: [
      { id: 'intensity', label: 'Sepia Intensity', type: 'slider', defaultValue: 0.85, min: 0.1, max: 1, step: 0.05 },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.05, min: 0.7, max: 1.6, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({ filter: `sepia(${p.intensity}) contrast(${p.contrast})` }),
    buildArgs: (p, ext) => {
      const k = Math.max(0, Math.min(1, Number(p.intensity) || 0.85));
      const inv = 1 - k;
      // Linearly interpolate identity matrix -> sepia matrix by k
      const rr = (inv + k * 0.393).toFixed(3);
      const rg = (k * 0.769).toFixed(3);
      const rb = (k * 0.189).toFixed(3);
      const gr = (k * 0.349).toFixed(3);
      const gg = (inv + k * 0.686).toFixed(3);
      const gb = (k * 0.168).toFixed(3);
      const br = (k * 0.272).toFixed(3);
      const bg = (k * 0.534).toFixed(3);
      const bb = (inv + k * 0.131).toFixed(3);
      const vf = `colorchannelmixer=${rr}:${rg}:${rb}:0:${gr}:${gg}:${gb}:0:${br}:${bg}:${bb}:0,eq=contrast=${p.contrast}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sepia' });
    },
  },

  InvertTool: {
    id: 'invert',
    title: 'Invert / Negative',
    description: 'Invert all RGB color channels or luminance for a film-negative look.',
    params: [
      { id: 'mode', label: 'Invert Mode', type: 'select', defaultValue: 'all', options: [
        { label: 'Full Color Negative', value: 'all' },
        { label: 'Grayscale Negative', value: 'gray' },
      ] },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.0, min: 0.6, max: 1.8, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({
      filter: `${p.mode === 'gray' ? 'grayscale(1) ' : ''}invert(1) contrast(${p.contrast})`,
    }),
    buildArgs: (p, ext) => {
      const vf = p.mode === 'gray'
        ? `eq=saturation=0:contrast=${p.contrast},negate`
        : `negate,eq=contrast=${p.contrast}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'inverted' });
    },
  },

  ColorBalanceTool: {
    id: 'color-balance',
    title: 'Color Balance',
    description: 'Fine-tune Red, Green, and Blue balance independently across shadows and midtones.',
    params: [
      { id: 'rs', label: 'Shadow Red', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'gs', label: 'Shadow Green', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'bs', label: 'Shadow Blue', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'rm', label: 'Midtone Red', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'gm', label: 'Midtone Green', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'bm', label: 'Midtone Blue', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Warm Sunset', values: { rs: 0.15, gs: 0.03, bs: -0.15, rm: 0.12, gm: 0.02, bm: -0.1 } },
      { label: 'Cool Moonlight', values: { rs: -0.12, gs: 0, bs: 0.2, rm: -0.08, gm: 0.02, bm: 0.14 } },
      { label: 'Matrix Green', values: { rs: -0.1, gs: 0.18, bs: -0.1, rm: -0.05, gm: 0.12, bm: -0.05 } },
    ],
    buildArgs: (p, ext) => {
      const vf = `colorbalance=rs=${p.rs}:gs=${p.gs}:bs=${p.bs}:rm=${p.rm}:gm=${p.gm}:bm=${p.bm}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'color_balance' });
    },
  },

  HueShiftTool: {
    id: 'hue-shift',
    title: 'Hue Shift',
    description: 'Rotate the color wheel by any degree and adjust saturation with real-time preview.',
    params: [
      { id: 'angle', label: 'Hue Rotation', type: 'slider', defaultValue: 45, min: -180, max: 180, step: 5, unit: '°' },
      { id: 'saturation', label: 'Saturation', type: 'slider', defaultValue: 1.0, min: 0, max: 2.5, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({ filter: `hue-rotate(${p.angle}deg) saturate(${p.saturation})` }),
    buildArgs: (p, ext) => buildVideoFilterArgs(`hue=h=${p.angle}:s=${p.saturation}`, p, ext, { prefix: 'hue' }),
  },

  CurvesTool: {
    id: 'curves',
    title: 'Tone Curves',
    description: 'Apply studio color grading tone curve presets with adjustable intensity.',
    params: [
      { id: 'preset', label: 'Curve Preset', type: 'select', defaultValue: 'vintage', options: [
        { label: 'Vintage Film', value: 'vintage' },
        { label: 'Strong Contrast', value: 'strong_contrast' },
        { label: 'Medium Contrast', value: 'medium_contrast' },
        { label: 'Cross Process', value: 'cross_process' },
        { label: 'Lighter', value: 'lighter' },
        { label: 'Darker', value: 'darker' },
        { label: 'Linear Contrast', value: 'linear_contrast' },
      ] },
      { id: 'saturation', label: 'Saturation', type: 'slider', defaultValue: 1.0, min: 0.2, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`curves=preset=${p.preset},eq=saturation=${p.saturation}`, p, ext, { prefix: 'curves' }),
  },

  ChromaticAberrationTool: {
    id: 'chromatic-aberration',
    title: 'Chromatic Aberration',
    description: 'Shift Red and Blue channels horizontally and vertically for a retro lens fringe look.',
    params: [
      { id: 'rh', label: 'Red Horizontal Shift', type: 'slider', defaultValue: 8, min: -30, max: 30, step: 1, unit: 'px' },
      { id: 'bh', label: 'Blue Horizontal Shift', type: 'slider', defaultValue: -8, min: -30, max: 30, step: 1, unit: 'px' },
      { id: 'rv', label: 'Vertical Fringe', type: 'slider', defaultValue: 2, min: -15, max: 15, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Subtle Lens', values: { rh: 3, bh: -3, rv: 0 } },
      { label: 'Music Video', values: { rh: 10, bh: -10, rv: 3 } },
      { label: 'Extreme 3D', values: { rh: 22, bh: -22, rv: 6 } },
    ],
    buildArgs: (p, ext) => {
      const vf = `rgbashift=rh=${p.rh}:bh=${p.bh}:rv=${p.rv}:bv=${-Number(p.rv)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'chromatic' });
    },
  },

  FilmGrainTool: {
    id: 'film-grain',
    title: 'Film Grain',
    description: 'Add organic temporal 16mm/35mm film grain texture to digital footage.',
    params: [
      { id: 'strength', label: 'Grain Strength', type: 'slider', defaultValue: 16, min: 2, max: 60, step: 2 },
      { id: 'flags', label: 'Grain Character', type: 'select', defaultValue: 't+u', options: [
        { label: 'Organic Uniform (35mm)', value: 't+u' },
        { label: 'Gritty Fine (16mm)', value: 't' },
        { label: 'Averaged Soft', value: 't+a' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Fine 35mm', values: { strength: 10, flags: 't+u' } },
      { label: 'Classic 16mm', values: { strength: 22, flags: 't' } },
      { label: 'Heavy Gritty', values: { strength: 40, flags: 't' } },
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`noise=alls=${p.strength}:allf=${p.flags}`, p, ext, { prefix: 'grain' }),
  },

  EmbossTool: {
    id: 'emboss',
    title: 'Emboss Relief',
    description: 'Apply a 3D sculptural emboss convolution filter with adjustable relief depth.',
    params: [
      { id: 'strength', label: 'Emboss Depth', type: 'select', defaultValue: 'medium', options: [
        { label: 'Subtle Relief', value: 'subtle' },
        { label: 'Standard 3D Emboss', value: 'medium' },
        { label: 'Deep Sculpted', value: 'strong' },
      ] },
      { id: 'grayscale', label: 'Grayscale Stone Look', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const k = p.strength === 'subtle'
        ? '-1 0 0 0 1 0 0 0 1'
        : p.strength === 'strong'
        ? '-3 -2 0 -2 1 2 0 2 3'
        : '-2 -1 0 -1 1 1 0 1 2';
      const conv = `convolution=${k}:${k}:${k}:${k}`;
      const vf = p.grayscale ? `format=gray,${conv},format=yuv420p` : conv;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'emboss' });
    },
  },

  ThermalTool: {
    id: 'thermal',
    title: 'Thermal / Heat Map',
    description: 'Transform luminance into false-color infrared heat-map palettes.',
    params: [
      { id: 'preset', label: 'Thermal Palette', type: 'select', defaultValue: 'inferno', options: [
        { label: 'Inferno (Black → Purple → Orange → Yellow)', value: 'inferno' },
        { label: 'Magma (Infrared)', value: 'magma' },
        { label: 'Plasma (High Contrast)', value: 'plasma' },
        { label: 'Viridis (Scientific)', value: 'viridis' },
        { label: 'Turbo (Rainbow Thermal)', value: 'turbo' },
      ] },
      { id: 'contrast', label: 'Thermal Contrast', type: 'slider', defaultValue: 1.15, min: 0.6, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`eq=contrast=${p.contrast},pseudocolor=preset=${p.preset}`, p, ext, { prefix: 'thermal' }),
  },

  SolarizeTool: {
    id: 'solarize',
    title: 'Solarize',
    description: 'Invert pixel intensities above a chosen luminance threshold (Sabattier darkroom effect).',
    params: [
      { id: 'threshold', label: 'Inversion Threshold', type: 'slider', defaultValue: 128, min: 32, max: 224, step: 4 },
      { id: 'saturation', label: 'Color Intensity', type: 'slider', defaultValue: 1.2, min: 0.5, max: 2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const th = Math.round(Number(p.threshold) || 128);
      const expr = `if(gt(val\\,${th})\\,255-val\\,val)`;
      const vf = `lutrgb=r=${expr}:g=${expr}:b=${expr},eq=saturation=${p.saturation}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'solarize' });
    },
  },

  CartoonTool: {
    id: 'cartoon',
    title: 'Cartoon / Cel Shade',
    description: 'Stylized comic-book & cel-shaded look using color quantization, smoothing, and contrast boost.',
    params: [
      { id: 'levels', label: 'Color Quantization Levels', type: 'slider', defaultValue: 6, min: 3, max: 12, step: 1, unit: 'levels' },
      { id: 'smooth', label: 'Surface Smoothing', type: 'slider', defaultValue: 2, min: 1, max: 6, step: 1 },
      { id: 'saturation', label: 'Vibrance', type: 'slider', defaultValue: 1.35, min: 0.8, max: 2.2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const vf = `hqdn3d=${Number(p.smooth) * 3}:${Number(p.smooth) * 2}:4:4,eq=saturation=${p.saturation}:contrast=1.18,${buildPosterizeFilter(Number(p.levels))}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'cartoon' });
    },
  },

  DitherTool: {
    id: 'dither',
    title: 'Retro Dither',
    description: 'Apply retro ordered-dither & limited-palette pixel-art aesthetic.',
    params: [
      { id: 'levels', label: 'Palette Depth', type: 'slider', defaultValue: 4, min: 2, max: 12, step: 1, unit: 'levels' },
      { id: 'grain', label: 'Dither Pattern Noise', type: 'slider', defaultValue: 18, min: 4, max: 45, step: 2 },
      { id: 'pixelScale', label: 'Retro Pixelation', type: 'slider', defaultValue: 2, min: 1, max: 8, step: 1, unit: '×' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const s = Math.max(1, Math.round(Number(p.pixelScale) || 2));
      const scalePart = s > 1
        ? `scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor,`
        : '';
      const vf = `${scalePart}noise=alls=${p.grain}:allf=u,${buildPosterizeFilter(Number(p.levels))}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'dither' });
    },
  },

  DuotoneTool: {
    id: 'duotone',
    title: 'Duotone',
    description: 'Map shadows and highlights to two contrasting artistic colors (Spotify / poster style).',
    params: [
      { id: 'preset', label: 'Color Pair', type: 'select', defaultValue: 'cyber', options: [
        { label: 'Cyber Purple & Cyan', value: 'cyber' },
        { label: 'Sunset Navy & Orange', value: 'sunset' },
        { label: 'Emerald & Gold', value: 'emerald' },
        { label: 'Crimson & Cream', value: 'crimson' },
        { label: 'Indigo & Pink', value: 'indigo' },
      ] },
      { id: 'contrast', label: 'Tonal Contrast', type: 'slider', defaultValue: 1.25, min: 0.8, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const map: Record<string, string> = {
        cyber: 'rs=0.18:gs=-0.12:bs=0.35:rh=-0.15:gh=0.28:bh=0.35',
        sunset: 'rs=-0.15:gs=-0.05:bs=0.3:rh=0.38:gh=0.14:bh=-0.2',
        emerald: 'rs=-0.2:gs=0.22:bs=0.05:rh=0.32:gh=0.24:bh=-0.18',
        crimson: 'rs=0.35:gs=-0.18:bs=-0.12:rh=0.22:gh=0.16:bh=0.05',
        indigo: 'rs=0.1:gs=-0.1:bs=0.35:rh=0.35:gh=-0.05:bh=0.25',
      };
      const bal = map[String(p.preset)] || map.cyber;
      const vf = `eq=saturation=0:contrast=${p.contrast},colorbalance=${bal}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'duotone' });
    },
  },

  NightVisionTool: {
    id: 'night-vision',
    title: 'Night Vision',
    description: 'Green phosphor military night-vision camera look with sensor noise and vignette.',
    params: [
      { id: 'gain', label: 'Green Phosphor Gain', type: 'slider', defaultValue: 1.2, min: 0.6, max: 2, step: 0.05 },
      { id: 'noise', label: 'Sensor Grain', type: 'slider', defaultValue: 22, min: 5, max: 50, step: 2 },
      { id: 'vignette', label: 'Scope Vignette', type: 'slider', defaultValue: 0.65, min: 0, max: 1.3, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: () => ({ filter: 'sepia(1) hue-rotate(70deg) saturate(2.5) contrast(1.2)' }),
    buildArgs: (p, ext) => {
      const g = Number(p.gain) || 1.2;
      const parts = [
        `colorchannelmixer=rr=0:rg=0:rb=0:gr=0.3:gg=${g.toFixed(2)}:gb=0.3:br=0:bg=0:bb=0`,
        `noise=alls=${p.noise}:allf=t`,
      ];
      if (Number(p.vignette) > 0) parts.push(`vignette=angle=${p.vignette}`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'night_vision' });
    },
  },

  HalftoneTool: {
    id: 'halftone',
    title: 'Halftone Print',
    description: 'High-contrast retro newspaper halftone print effect.',
    params: [
      { id: 'dotSize', label: 'Dot Coarseness', type: 'slider', defaultValue: 6, min: 2, max: 20, step: 1, unit: 'px' },
      { id: 'contrast', label: 'Ink Contrast', type: 'slider', defaultValue: 1.6, min: 1, max: 2.5, step: 0.1 },
      { id: 'monochrome', label: 'Black & White Newspaper', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const s = Math.max(2, Math.round(Number(p.dotSize) || 6));
      const sat = p.monochrome ? 0 : 1.1;
      const vf = `eq=saturation=${sat}:contrast=${p.contrast},scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor,${buildPosterizeFilter(3)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'halftone' });
    },
  },

  OilPaintTool: {
    id: 'oil-paint',
    title: 'Oil Paint',
    description: 'Painterly brushstroke smoothing with rich saturated pigment and crisp canvas edges.',
    params: [
      { id: 'radius', label: 'Brush Smoothness', type: 'slider', defaultValue: 4, min: 1, max: 12, step: 1 },
      { id: 'saturation', label: 'Pigment Richness', type: 'slider', defaultValue: 1.35, min: 0.8, max: 2.2, step: 0.05 },
      { id: 'edgeBoost', label: 'Brushstroke Detail', type: 'slider', defaultValue: 1.5, min: 0.5, max: 3, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const r = Math.max(1, Math.round(Number(p.radius) || 4));
      const vf = `hqdn3d=${r * 2.5}:${r * 2}:4:4,boxblur=${Math.min(6, r)}:1,unsharp=5:5:${p.edgeBoost}:5:5:0,eq=saturation=${p.saturation}:contrast=1.08`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'oil_paint' });
    },
  },

  PencilSketchTool: {
    id: 'pencil-sketch',
    title: 'Pencil Sketch',
    description: 'Transform video into a hand-drawn graphite pencil sketch on paper.',
    params: [
      { id: 'detail', label: 'Line Detail', type: 'slider', defaultValue: 0.08, min: 0.02, max: 0.25, step: 0.01 },
      { id: 'darkness', label: 'Pencil Darkness', type: 'slider', defaultValue: 1.3, min: 0.8, max: 2.2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const low = Number(p.detail) || 0.08;
      const high = Math.min(0.95, low * 3);
      const vf = `edgedetect=low=${low.toFixed(2)}:high=${high.toFixed(2)},negate,eq=saturation=0:contrast=${p.darkness}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sketch' });
    },
  },

  TiltShiftTool: {
    id: 'tilt-shift',
    title: 'Tilt Shift Miniature',
    description: 'Create a miniature diorama effect by keeping a sharp horizontal band and blurring top & bottom.',
    params: [
      { id: 'focusPos', label: 'Focus Band Center', type: 'slider', defaultValue: 50, min: 20, max: 80, step: 5, unit: '%' },
      { id: 'bandHeight', label: 'Sharp Band Height', type: 'slider', defaultValue: 30, min: 15, max: 60, step: 5, unit: '%' },
      { id: 'blur', label: 'Blur Radius', type: 'slider', defaultValue: 10, min: 3, max: 25, step: 1, unit: 'px' },
      { id: 'saturation', label: 'Toy Saturation Boost', type: 'slider', defaultValue: 1.35, min: 1, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      // Real FFmpeg crop-blur-overlay tilt-shift (fixes broken enable='between(y/h,...)')
      const center = Number(p.focusPos) / 100;
      const half = (Number(p.bandHeight) / 100) / 2;
      const topH = Math.max(0.05, Math.min(0.85, center - half));
      const botStart = Math.max(topH + 0.1, Math.min(0.95, center + half));
      const botH = Math.max(0.05, 1 - botStart);
      const r = Math.max(2, Math.round(Number(p.blur) || 10));
      const fc = `[0:v]eq=saturation=${p.saturation}:contrast=1.06,split=3[base][t_in][b_in];[t_in]crop=iw:trunc(ih*${topH.toFixed(2)}):0:0,boxblur=${r}:1[topb];[b_in]crop=iw:trunc(ih*${botH.toFixed(2)}):0:trunc(ih*${botStart.toFixed(2)}),boxblur=${r}:1[botb];[base][topb]overlay=0:0[mid];[mid][botb]overlay=0:trunc(H*${botStart.toFixed(2)})`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'tilt_shift' });
    },
  },

  MotionBlurTool: {
    id: 'motion-blur',
    title: 'Temporal Motion Blur',
    description: 'Blend consecutive frames for smooth cinematic motion trails.',
    params: [
      { id: 'frames', label: 'Trail Length (Frames)', type: 'slider', defaultValue: 4, min: 2, max: 12, step: 1, unit: 'frames' },
      { id: 'mode', label: 'Blend Style', type: 'select', defaultValue: 'tmix', options: [
        { label: 'Smooth Frame Average (tmix)', value: 'tmix' },
        { label: 'Lighten Trails (tblend)', value: 'lighten' },
        { label: 'Screen Glow (tblend)', value: 'screen' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const vf = p.mode === 'tmix'
        ? `tmix=frames=${Math.max(2, Math.round(Number(p.frames) || 4))}`
        : `tblend=all_mode=${p.mode}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'motion_blur' });
    },
  },

  AutoLevelsTool: {
    id: 'auto-levels',
    title: 'Auto Levels',
    description: 'Automatically balance shadows and highlights using histogram equalization.',
    params: [
      { id: 'strength', label: 'Equalization Strength', type: 'slider', defaultValue: 0.3, min: 0.05, max: 1, step: 0.05 },
      { id: 'intensity', label: 'Blend Intensity', type: 'slider', defaultValue: 0.25, min: 0.05, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`histeq=strength=${p.strength}:intensity=${p.intensity}`, p, ext, { prefix: 'auto_levels' }),
  },

  ChromaKeyTool: {
    id: 'chroma-key',
    title: 'Chroma Key (Green Screen)',
    description: 'Key out green/blue screen and composite over a clean replacement background color.',
    params: [
      { id: 'keyColor', label: 'Key Color to Remove', type: 'color', defaultValue: '#00ff00' },
      { id: 'similarity', label: 'Color Similarity', type: 'slider', defaultValue: 0.22, min: 0.02, max: 0.6, step: 0.02 },
      { id: 'blend', label: 'Edge Softness (Blend)', type: 'slider', defaultValue: 0.08, min: 0, max: 0.4, step: 0.02 },
      { id: 'bgColor', label: 'Replacement Background', type: 'color', defaultValue: '#111827' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Green Screen → Dark', values: { keyColor: '#00ff00', similarity: 0.22, blend: 0.08, bgColor: '#111827' } },
      { label: 'Blue Screen → White', values: { keyColor: '#0000ff', similarity: 0.22, blend: 0.08, bgColor: '#ffffff' } },
    ],
    buildArgs: (p, ext, ctx) => {
      const key = sanitizeColor(String(p.keyColor), '0x00ff00');
      const bg = sanitizeColor(String(p.bgColor), '0x111827');
      const w = ensureEven(ctx?.width || 1280, 64);
      const h = ensureEven(ctx?.height || 720, 64);
      const fc = `color=c=${bg}:s=${w}x${h}[bg];[0:v]scale=${w}:${h},chromakey=${key}:${p.similarity}:${p.blend}[fg];[bg][fg]overlay=shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'chroma_key' });
    },
  },
};

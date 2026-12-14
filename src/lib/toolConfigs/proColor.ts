import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';

export const PRO_COLOR_CONFIGS: Record<string, FilterToolConfig> = {
  LutImportTool: {
    id: 'lut-import',
    title: 'LUT Import (.cube)',
    description: 'Apply a real 3D .cube LUT file to your video, or choose from built-in cinematic studio grades.',
    extraFile: {
      id: 'lut',
      label: '3D LUT File (.cube)',
      description: 'Optional: upload a standard .cube LUT file. If omitted, the selected built-in grade preset is applied.',
      accept: '.cube,.3dl',
      mountName: 'custom.cube',
      required: false,
    },
    params: [
      { id: 'fallbackPreset', label: 'Built-in Grade (when no .cube uploaded)', type: 'select', defaultValue: 'cinema', options: [
        { label: 'Cinema Teal & Gold', value: 'cinema' },
        { label: 'Moody Nordic', value: 'nordic' },
        { label: 'Warm Blockbuster', value: 'blockbuster' },
        { label: 'Clean Commercial', value: 'commercial' },
      ] },
      { id: 'contrast', label: 'Contrast Fine-Tune', type: 'slider', defaultValue: 1.05, min: 0.7, max: 1.6, step: 0.05 },
      { id: 'saturation', label: 'Saturation Fine-Tune', type: 'slider', defaultValue: 1.05, min: 0.5, max: 1.8, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext, ctx) => {
      const post = `,eq=contrast=${p.contrast}:saturation=${p.saturation}`;
      if (ctx?.hasExtraFile && ctx.extraFileName) {
        return buildVideoFilterArgs(`lut3d=file=${ctx.extraFileName}${post}`, p, ext, { prefix: 'lut_graded' });
      }
      const presetMap: Record<string, string> = {
        cinema: 'colorbalance=rs=-0.08:gs=0.02:bs=0.14:rh=0.16:gh=0.05:bh=-0.12',
        nordic: 'colorbalance=rs=-0.1:gs=0.02:bs=0.16:rm=-0.04:bm=0.08',
        blockbuster: 'colorbalance=rs=-0.12:bs=0.18:rh=0.22:gh=0.08:bh=-0.14',
        commercial: 'curves=preset=medium_contrast',
      };
      const base = presetMap[String(p.fallbackPreset)] || presetMap.cinema;
      return buildVideoFilterArgs(`${base}${post}`, p, ext, { prefix: 'lut_graded' });
    },
  },

  CinematicOrangeTealTool: {
    id: 'cinematic-orange-teal',
    title: 'Cinematic Orange & Teal',
    description: 'Hollywood blockbuster color grade pushing shadows toward cool teal and highlights toward warm orange.',
    params: [
      { id: 'tealShadows', label: 'Teal Shadows', type: 'slider', defaultValue: 0.16, min: 0, max: 0.4, step: 0.02 },
      { id: 'orangeHighlights', label: 'Orange Highlights', type: 'slider', defaultValue: 0.18, min: 0, max: 0.4, step: 0.02 },
      { id: 'contrast', label: 'Filmic Contrast', type: 'slider', defaultValue: 1.12, min: 0.8, max: 1.6, step: 0.04 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Subtle Cinema', values: { tealShadows: 0.1, orangeHighlights: 0.12, contrast: 1.06 } },
      { label: 'Action Blockbuster', values: { tealShadows: 0.22, orangeHighlights: 0.24, contrast: 1.2 } },
      { label: 'Neon Night', values: { tealShadows: 0.28, orangeHighlights: 0.16, contrast: 1.15 } },
    ],
    buildArgs: (p, ext) => {
      const t = Number(p.tealShadows) || 0.16;
      const o = Number(p.orangeHighlights) || 0.18;
      const vf = `colorbalance=rs=${(-t).toFixed(2)}:gs=${(t * 0.25).toFixed(2)}:bs=${t.toFixed(2)}:rh=${o.toFixed(2)}:gh=${(o * 0.35).toFixed(2)}:bh=${(-o).toFixed(2)},eq=contrast=${p.contrast}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'orange_teal' });
    },
  },

  FilmPrintTool: {
    id: 'film-print',
    title: '35mm Film Print',
    description: 'Authentic 2383-inspired film print emulation with S-curve contrast, rich blacks, and organic grain.',
    params: [
      { id: 'contrast', label: 'Print Contrast', type: 'slider', defaultValue: 1.12, min: 0.85, max: 1.6, step: 0.04 },
      { id: 'saturation', label: 'Dye Saturation', type: 'slider', defaultValue: 1.1, min: 0.6, max: 1.6, step: 0.05 },
      { id: 'grain', label: '35mm Grain', type: 'slider', defaultValue: 10, min: 0, max: 35, step: 2 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const parts = [
        `curves=preset=medium_contrast`,
        `eq=contrast=${p.contrast}:saturation=${p.saturation}`,
        `colorbalance=rs=-0.04:bs=0.05:rh=0.06:bh=-0.04`,
      ];
      if (Number(p.grain) > 0) parts.push(`noise=alls=${p.grain}:allf=t+u`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'film_print' });
    },
  },

  KodakPortraTool: {
    id: 'kodak-portra',
    title: 'Kodak Portra 400',
    description: 'Soft golden highlights, flattering skin tones, and gentle pastel contrast inspired by Portra 400.',
    params: [
      { id: 'warmth', label: 'Golden Warmth', type: 'slider', defaultValue: 0.12, min: 0, max: 0.35, step: 0.02 },
      { id: 'saturation', label: 'Color Richness', type: 'slider', defaultValue: 1.06, min: 0.7, max: 1.5, step: 0.04 },
      { id: 'grain', label: 'Fine Grain', type: 'slider', defaultValue: 8, min: 0, max: 25, step: 2 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const w = Number(p.warmth) || 0.12;
      const parts = [
        `eq=saturation=${p.saturation}:contrast=1.04:gamma=1.04`,
        `colorbalance=rm=${w.toFixed(2)}:gm=${(w * 0.3).toFixed(2)}:bm=${(-w * 0.8).toFixed(2)}:rh=${(w * 0.8).toFixed(2)}:bh=${(-w * 0.5).toFixed(2)}`,
      ];
      if (Number(p.grain) > 0) parts.push(`noise=alls=${p.grain}:allf=t+u`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'portra' });
    },
  },

  FujiVelviaTool: {
    id: 'fuji-velvia',
    title: 'Fuji Velvia 50',
    description: 'Vivid landscape slide-film emulation with deep greens, crisp contrast, and punchy magentas.',
    params: [
      { id: 'saturation', label: 'Vivid Saturation', type: 'slider', defaultValue: 1.38, min: 1.0, max: 2.0, step: 0.04 },
      { id: 'contrast', label: 'Slide Contrast', type: 'slider', defaultValue: 1.14, min: 0.9, max: 1.6, step: 0.04 },
      { id: 'greenBoost', label: 'Emerald Foliage Boost', type: 'slider', defaultValue: 0.08, min: 0, max: 0.25, step: 0.02 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({ filter: `saturate(${p.saturation}) contrast(${p.contrast})` }),
    buildArgs: (p, ext) => {
      const g = Number(p.greenBoost) || 0.08;
      const vf = `eq=saturation=${p.saturation}:contrast=${p.contrast},colorbalance=gm=${g.toFixed(2)}:rm=${(g * 0.4).toFixed(2)}:bs=0.05`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'velvia' });
    },
  },

  KodachromeTool: {
    id: 'kodachrome',
    title: 'Kodachrome 64',
    description: 'Iconic archival slide-film look with deep reds, rich contrast, and timeless warm midtones.',
    params: [
      { id: 'contrast', label: 'Archival Contrast', type: 'slider', defaultValue: 1.18, min: 0.9, max: 1.7, step: 0.04 },
      { id: 'redRichness', label: 'Kodachrome Red Depth', type: 'slider', defaultValue: 0.14, min: 0, max: 0.35, step: 0.02 },
      { id: 'grain', label: 'Slide Grain', type: 'slider', defaultValue: 6, min: 0, max: 24, step: 2 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const r = Number(p.redRichness) || 0.14;
      const parts = [
        `eq=contrast=${p.contrast}:saturation=1.12`,
        `colorbalance=rm=${r.toFixed(2)}:bm=${(-r * 0.5).toFixed(2)}:rs=0.05:bs=-0.06`,
      ];
      if (Number(p.grain) > 0) parts.push(`noise=alls=${p.grain}:allf=t+u`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'kodachrome' });
    },
  },

  AcesConvertTool: {
    id: 'aces-convert',
    title: 'ACES Filmic Tone Map',
    description: 'Apply an ACES-inspired filmic S-curve with highlight roll-off and balanced shadow contrast (browser-safe).',
    params: [
      { id: 'highlightRolloff', label: 'Highlight Roll-Off', type: 'slider', defaultValue: 0.85, min: 0.5, max: 1.2, step: 0.05 },
      { id: 'contrast', label: 'Filmic Contrast', type: 'slider', defaultValue: 1.12, min: 0.8, max: 1.6, step: 0.04 },
      { id: 'saturation', label: 'Color Saturation', type: 'slider', defaultValue: 1.08, min: 0.5, max: 1.6, step: 0.04 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const gamma = Number(p.highlightRolloff) || 0.85;
      const vf = `curves=m='0/0 0.25/0.21 0.5/0.52 0.8/0.86 1/0.97',eq=contrast=${p.contrast}:saturation=${p.saturation}:gamma=${gamma.toFixed(2)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'aces' });
    },
  },

  LogToRec709Tool: {
    id: 'log-to-rec709',
    title: 'Log to Rec.709',
    description: 'Convert flat camera Log footage (S-Log, C-Log, V-Log, D-Log) into punchy Rec.709 broadcast color.',
    params: [
      { id: 'profile', label: 'Camera Log Profile', type: 'select', defaultValue: 'slog3', options: [
        { label: 'Sony S-Log3', value: 'slog3' },
        { label: 'Canon C-Log', value: 'clog' },
        { label: 'Panasonic V-Log', value: 'vlog' },
        { label: 'DJI D-Log', value: 'dlog' },
      ] },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.32, min: 1.0, max: 1.8, step: 0.04 },
      { id: 'saturation', label: 'Saturation', type: 'slider', defaultValue: 1.35, min: 1.0, max: 2.0, step: 0.05 },
      { id: 'gamma', label: 'Midtone Gamma', type: 'slider', defaultValue: 0.92, min: 0.65, max: 1.35, step: 0.03 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'S-Log3 Standard', values: { profile: 'slog3', contrast: 1.38, saturation: 1.4, gamma: 0.88 } },
      { label: 'C-Log Natural', values: { profile: 'clog', contrast: 1.25, saturation: 1.28, gamma: 0.94 } },
      { label: 'D-Log Vivid', values: { profile: 'dlog', contrast: 1.35, saturation: 1.45, gamma: 0.9 } },
    ],
    buildArgs: (p, ext) => {
      const vf = `curves=m='0/0 0.15/0.07 0.5/0.5 0.85/0.92 1/1',eq=contrast=${p.contrast}:saturation=${p.saturation}:gamma=${p.gamma}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'rec709' });
    },
  },

  HdrToSdrTool: {
    id: 'hdr-to-sdr',
    title: 'HDR to SDR Tone Map',
    description: 'Compress washed-out HDR/HLG highlights and restore natural SDR contrast & saturation for standard displays.',
    params: [
      { id: 'highlightCompress', label: 'Highlight Compression', type: 'slider', defaultValue: 0.88, min: 0.65, max: 1.1, step: 0.03 },
      { id: 'contrast', label: 'SDR Contrast', type: 'slider', defaultValue: 1.22, min: 0.9, max: 1.7, step: 0.04 },
      { id: 'saturation', label: 'SDR Color Recovery', type: 'slider', defaultValue: 1.28, min: 0.8, max: 1.8, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const vf = `curves=m='0/0 0.2/0.14 0.5/0.52 0.85/0.9 1/0.98',eq=gamma=${p.highlightCompress}:contrast=${p.contrast}:saturation=${p.saturation}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sdr' });
    },
  },

  SdrToHdrTool: {
    id: 'sdr-to-hdr',
    title: 'SDR to HDR Look',
    description: 'Expand dynamic range contrast, specular brightness, and color gamut vibrancy for an HDR-like pop.',
    params: [
      { id: 'contrast', label: 'Dynamic Contrast', type: 'slider', defaultValue: 1.24, min: 1.0, max: 1.7, step: 0.04 },
      { id: 'brightness', label: 'Peak Luminance Boost', type: 'slider', defaultValue: 0.04, min: 0, max: 0.2, step: 0.01 },
      { id: 'saturation', label: 'Gamut Vibrance', type: 'slider', defaultValue: 1.26, min: 1.0, max: 1.8, step: 0.04 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({
      filter: `contrast(${p.contrast}) brightness(${1 + Number(p.brightness)}) saturate(${p.saturation})`,
    }),
    buildArgs: (p, ext) => {
      const vf = `eq=contrast=${p.contrast}:brightness=${p.brightness}:saturation=${p.saturation},unsharp=5:5:0.5:5:5:0`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'hdr_look' });
    },
  },

  ColorMatchTool: {
    id: 'color-match',
    title: 'Color Match & Normalize',
    description: 'Balance tonal distribution, contrast, and saturation to match a consistent target look across clips.',
    params: [
      { id: 'targetLook', label: 'Target Profile', type: 'select', defaultValue: 'neutral', options: [
        { label: 'Neutral Broadcast', value: 'neutral' },
        { label: 'Warm Daylight', value: 'warm' },
        { label: 'Cool Studio', value: 'cool' },
        { label: 'High-Key Bright', value: 'bright' },
      ] },
      { id: 'strength', label: 'Match Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const s = Number(p.strength) || 0.5;
      let bal = 'rm=0:gm=0:bm=0';
      if (p.targetLook === 'warm') bal = `rm=${(s * 0.14).toFixed(2)}:bm=${(-s * 0.12).toFixed(2)}`;
      else if (p.targetLook === 'cool') bal = `rm=${(-s * 0.1).toFixed(2)}:bm=${(s * 0.16).toFixed(2)}`;
      else if (p.targetLook === 'bright') bal = `rh=${(s * 0.1).toFixed(2)}:gh=${(s * 0.1).toFixed(2)}:bh=${(s * 0.1).toFixed(2)}`;
      const vf = `histeq=strength=${(s * 0.35).toFixed(2)}:intensity=${(s * 0.25).toFixed(2)},colorbalance=${bal}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'color_matched' });
    },
  },

  WhiteBalanceAutoTool: {
    id: 'white-balance-auto',
    title: 'White Balance Fix',
    description: 'Correct warm tungsten or cool fluorescent color casts with Kelvin temperature and tint controls.',
    params: [
      { id: 'warmth', label: 'Temperature (Cool ← 0 → Warm)', type: 'slider', defaultValue: 0, min: -0.4, max: 0.4, step: 0.02 },
      { id: 'tint', label: 'Tint (Green ← 0 → Magenta)', type: 'slider', defaultValue: 0, min: -0.3, max: 0.3, step: 0.02 },
      { id: 'autoBalance', label: 'Auto Gray-World Normalize', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Fix Tungsten (Cool Down)', values: { warmth: -0.18, tint: 0, autoBalance: false } },
      { label: 'Fix Fluorescent (Add Magenta)', values: { warmth: 0.04, tint: 0.12, autoBalance: false } },
      { label: 'Warm Daylight', values: { warmth: 0.14, tint: 0.02, autoBalance: false } },
    ],
    buildArgs: (p, ext) => {
      const w = Number(p.warmth) || 0;
      const t = Number(p.tint) || 0;
      const parts: string[] = [];
      if (p.autoBalance) parts.push('histeq=strength=0.18:intensity=0.15');
      parts.push(`colorbalance=rm=${w.toFixed(2)}:gm=${(-t).toFixed(2)}:bm=${(-w).toFixed(2)}:rh=${(w * 0.7).toFixed(2)}:bh=${(-w * 0.7).toFixed(2)}`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'white_balance' });
    },
  },

  SkinToneFixTool: {
    id: 'skin-tone-fix',
    title: 'Skin Tone Fix',
    description: 'Warm up pale skin tones or reduce excessive redness while keeping natural midtone gamma.',
    params: [
      { id: 'warmth', label: 'Healthy Warmth', type: 'slider', defaultValue: 0.08, min: -0.2, max: 0.25, step: 0.02 },
      { id: 'saturation', label: 'Skin Saturation', type: 'slider', defaultValue: 1.06, min: 0.7, max: 1.5, step: 0.03 },
      { id: 'soften', label: 'Subtle Skin Smoothing', type: 'slider', defaultValue: 1.5, min: 0, max: 5, step: 0.5 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const w = Number(p.warmth) || 0.08;
      const parts = [
        `eq=saturation=${p.saturation}:gamma=1.03`,
        `colorbalance=rm=${w.toFixed(2)}:gm=${(w * 0.25).toFixed(2)}:bm=${(-w * 0.6).toFixed(2)}`,
      ];
      if (Number(p.soften) > 0) parts.push(`hqdn3d=${p.soften}:${p.soften}:2:2`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'skin_tone' });
    },
  },

  RgbParadeTool: {
    id: 'rgb-parade',
    title: 'RGB Parade Scope',
    description: 'Render a broadcast RGB Parade video scope alongside or instead of your footage for color grading.',
    badge: 'Scope',
    params: [
      { id: 'layout', label: 'Display Layout', type: 'select', defaultValue: 'overlay', options: [
        { label: 'Picture-in-Picture Overlay', value: 'overlay' },
        { label: 'Full-Screen RGB Parade', value: 'fullscreen' },
      ] },
      { id: 'opacity', label: 'Scope Scale', type: 'select', defaultValue: '360x200', options: [
        { label: 'Compact (360×200)', value: '360x200' },
        { label: 'Large (540×300)', value: '540x300' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      if (p.layout === 'fullscreen') {
        return buildVideoFilterArgs('histogram=display_mode=parade:components=7,scale=trunc(iw/2)*2:trunc(ih/2)*2', p, ext, { prefix: 'rgb_parade' });
      }
      const [w, h] = String(p.opacity).split('x');
      const fc = `[0:v]split[main][sc];[sc]histogram=display_mode=parade:components=7,scale=${w}:${h}[scope];[main][scope]overlay=W-w-16:H-h-16`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'rgb_parade' });
    },
  },

  VectorscopeTool: {
    id: 'vectorscope',
    title: 'Vectorscope',
    description: 'Analyze chrominance hue and saturation using a broadcast color vectorscope.',
    badge: 'Scope',
    params: [
      { id: 'mode', label: 'Vectorscope Color Mode', type: 'select', defaultValue: 'color3', options: [
        { label: 'Color 3 (Vivid)', value: 'color3' },
        { label: 'Color 2 (Balanced)', value: 'color2' },
        { label: 'Grayscale Trace', value: 'gray' },
      ] },
      { id: 'layout', label: 'Display Layout', type: 'select', defaultValue: 'overlay', options: [
        { label: 'Corner Overlay on Video', value: 'overlay' },
        { label: 'Full-Screen Vectorscope', value: 'fullscreen' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      if (p.layout === 'fullscreen') {
        return buildVideoFilterArgs(`vectorscope=m=${p.mode}:g=color,scale=512:512`, p, ext, { prefix: 'vectorscope' });
      }
      const fc = `[0:v]split[main][sc];[sc]vectorscope=m=${p.mode}:g=color,scale=260:260[scope];[main][scope]overlay=W-w-16:H-h-16`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'vectorscope' });
    },
  },

  WaveformMonitorTool: {
    id: 'waveform-monitor',
    title: 'Waveform Monitor',
    description: 'Inspect exposure luminance across the frame with a real-time luma waveform scope.',
    badge: 'Scope',
    params: [
      { id: 'mode', label: 'Waveform Orientation', type: 'select', defaultValue: 'column', options: [
        { label: 'Column (Standard Luma)', value: 'column' },
        { label: 'Row (Horizontal Scan)', value: 'row' },
      ] },
      { id: 'layout', label: 'Display Layout', type: 'select', defaultValue: 'overlay', options: [
        { label: 'Corner Overlay on Video', value: 'overlay' },
        { label: 'Full-Screen Waveform', value: 'fullscreen' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      if (p.layout === 'fullscreen') {
        return buildVideoFilterArgs(`waveform=m=${p.mode}:c=1,scale=trunc(iw/2)*2:trunc(ih/2)*2`, p, ext, { prefix: 'waveform' });
      }
      const fc = `[0:v]split[main][sc];[sc]waveform=m=${p.mode}:c=1,scale=360:200[scope];[main][scope]overlay=W-w-16:H-h-16`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'waveform' });
    },
  },

  FalseColorTool: {
    id: 'false-color',
    title: 'False Color Exposure',
    description: 'Visualize exposure IRE zones using color-coded luminance palettes.',
    badge: 'Scope',
    params: [
      { id: 'preset', label: 'Exposure Palette', type: 'select', defaultValue: 'viridis', options: [
        { label: 'Viridis (Exposure Zones)', value: 'viridis' },
        { label: 'Turbo (High Precision)', value: 'turbo' },
        { label: 'Magma (Shadow Detail)', value: 'magma' },
      ] },
      { id: 'contrast', label: 'Gain', type: 'slider', defaultValue: 1.0, min: 0.7, max: 1.5, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => buildVideoFilterArgs(`eq=contrast=${p.contrast},pseudocolor=preset=${p.preset}`, p, ext, { prefix: 'false_color' }),
  },

  ZebraStripesTool: {
    id: 'zebra-stripes',
    title: 'Zebra Clipping Monitor',
    description: 'Highlight overexposed clipped pixels above a chosen IRE threshold.',
    badge: 'Scope',
    params: [
      { id: 'ire', label: 'Clipping Threshold', type: 'slider', defaultValue: 90, min: 65, max: 100, step: 5, unit: '% IRE' },
      { id: 'highlightMode', label: 'Clip Indicator', type: 'select', defaultValue: 'red', options: [
        { label: 'Bright Red Clipping Alert', value: 'red' },
        { label: 'Pure White Blowout', value: 'white' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const th = Math.round((Number(p.ire) / 100) * 255);
      const vf = p.highlightMode === 'red'
        ? `lutrgb=r='if(gte(val\\,${th})\\,255\\,val)':g='if(gte(val\\,${th})\\,0\\,val)':b='if(gte(val\\,${th})\\,0\\,val)'`
        : `lut=y='if(gte(val\\,${th})\\,255\\,val)'`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'zebra' });
    },
  },

  ExposureFixTool: {
    id: 'exposure-fix',
    title: 'Exposure Fix',
    description: 'Recover underexposed or overexposed footage with EV stops, gamma, and contrast controls.',
    params: [
      { id: 'ev', label: 'Exposure Compensation', type: 'slider', defaultValue: 0.5, min: -2.5, max: 2.5, step: 0.1, unit: 'EV' },
      { id: 'gamma', label: 'Shadow Recovery (Gamma)', type: 'slider', defaultValue: 1.05, min: 0.5, max: 2.0, step: 0.05 },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.0, min: 0.7, max: 1.5, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => ({
      filter: `brightness(${Math.max(0.2, 1 + Number(p.ev) * 0.22)}) contrast(${p.contrast})`,
    }),
    buildArgs: (p, ext) => {
      const b = (Number(p.ev) * 0.08).toFixed(3);
      return buildVideoFilterArgs(`eq=brightness=${b}:gamma=${p.gamma}:contrast=${p.contrast}`, p, ext, { prefix: 'exposure' });
    },
  },

  SplitToneTool: {
    id: 'split-tone',
    title: 'Split Toning',
    description: 'Independently tint highlights and shadows with complementary artistic hues.',
    params: [
      { id: 'highlightWarmth', label: 'Highlight Warmth', type: 'slider', defaultValue: 0.18, min: -0.4, max: 0.4, step: 0.02 },
      { id: 'shadowCool', label: 'Shadow Coolness', type: 'slider', defaultValue: 0.16, min: -0.4, max: 0.4, step: 0.02 },
      { id: 'saturation', label: 'Overall Saturation', type: 'slider', defaultValue: 1.05, min: 0.5, max: 1.6, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Gold & Indigo', values: { highlightWarmth: 0.22, shadowCool: 0.2, saturation: 1.08 } },
      { label: 'Mint & Peach', values: { highlightWarmth: 0.14, shadowCool: 0.12, saturation: 1.12 } },
      { label: 'Reverse Cool/Warm', values: { highlightWarmth: -0.18, shadowCool: -0.15, saturation: 1.0 } },
    ],
    buildArgs: (p, ext) => {
      const hw = Number(p.highlightWarmth) || 0.18;
      const sc = Number(p.shadowCool) || 0.16;
      const vf = `colorbalance=rh=${hw.toFixed(2)}:bh=${(-hw).toFixed(2)}:rs=${(-sc).toFixed(2)}:bs=${sc.toFixed(2)},eq=saturation=${p.saturation}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'split_tone' });
    },
  },
};

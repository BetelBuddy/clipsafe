import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import { buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';
import {
  clampNum,
  EVEN_SCALE_FILTER,
  sanitizeOption,
  withEvenDimensions,
} from './videoFilterHelpers';

function freezeToolPresets(presets: ReadonlyArray<ToolPreset>): ToolPreset[] {
  return Object.freeze(
    presets.map((preset) =>
      Object.freeze({
        ...preset,
        values: Object.freeze({ ...preset.values }),
      }),
    ),
  ) as unknown as ToolPreset[];
}

const LOG_PROFILE_CURVES: Record<'slog3' | 'clog' | 'vlog' | 'dlog', string> = {
  slog3: '0/0 0.14/0.05 0.42/0.46 0.78/0.88 1/1',
  clog: '0/0 0.16/0.08 0.5/0.52 0.84/0.91 1/1',
  vlog: '0/0 0.12/0.04 0.45/0.48 0.8/0.9 1/1',
  dlog: '0/0 0.18/0.07 0.5/0.51 0.85/0.93 1/1',
};

const HDR_TO_SDR_KNEE_LABELS: ReadonlyMap<string, string> = new Map([
  ['strong', 'Strong Highlight Recovery'],
  ['broadcast', 'Broadcast Rec.709 Knee'],
  ['open', 'Open SDR Highlights'],
]);

const HDR_TO_SDR_SAT_LABELS: ReadonlyMap<string, string> = new Map([
  ['natural', 'Natural Color'],
  ['balanced', 'Balanced Recovery'],
  ['vivid', 'Vivid Gamut'],
]);

const EXPOSURE_FIX_EV_LABELS: ReadonlyMap<string, string> = new Map([
  ['tame', 'Highlight Tame'],
  ['balanced', 'Balanced Exposure'],
  ['rescue', 'Low-Light Rescue'],
]);

const EXPOSURE_FIX_GAMMA_LABELS: ReadonlyMap<string, string> = new Map([
  ['deep', 'Deep Shadows'],
  ['natural', 'Natural Gamma'],
  ['lifted', 'Shadow Lift'],
]);

const FILM_PRINT_GRAIN_LABELS: ReadonlyMap<string, string> = new Map([
  ['none', 'Grain-Free'],
  ['fine', 'Fine Grain'],
  ['classic', '35mm Classic'],
  ['gritty', 'Heavy Indie Grain'],
]);

const FILM_PRINT_TONE_LABELS: ReadonlyMap<string, string> = new Map([
  ['faded', 'Soft Archival'],
  ['balanced', '2383 Balanced'],
  ['punchy', 'High-Contrast Print'],
]);

const KODAK_PORTRA_WARMTH_LABELS: ReadonlyMap<string, string> = new Map([
  ['pastel', 'Soft Pastel'],
  ['editorial', 'Editorial Warmth'],
  ['golden', 'Golden Sunset'],
]);

const FALSE_COLOR_PALETTE_LABELS: ReadonlyMap<string, string> = new Map([
  ['viridis', 'Viridis (Exposure Zones)'],
  ['turbo', 'Turbo (High Precision)'],
  ['magma', 'Magma (Shadow Detail)'],
]);

const FALSE_COLOR_GAIN_LABELS: ReadonlyMap<string, string> = new Map([
  ['soft', 'Soft Gain'],
  ['neutral', 'Neutral Gain'],
  ['boosted', 'High-Gain Clip Check'],
]);

const ZEBRA_ZONE_LABELS: ReadonlyMap<string, string> = new Map([
  ['skin', 'Skin Highlight Guard'],
  ['broadcast', 'Broadcast Safe'],
  ['peak', 'Peak Clipping Alert'],
]);

const ZEBRA_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['red', 'Bright Red Alert'],
  ['white', 'Pure White Blowout'],
]);

const KODAK_PORTRA_GRAIN_LABELS: ReadonlyMap<string, string> = new Map([
  ['clean', 'Clean Digital'],
  ['fine', 'Portra 400 Fine'],
  ['textured', 'Textured Analog'],
]);

const FUJI_VELVIA_SAT_LABELS: ReadonlyMap<string, string> = new Map([
  ['balanced', 'Balanced Slide'],
  ['vivid', 'Velvia 50 Vivid'],
  ['ultra', 'Ultra-Punchy Slide'],
]);

const FUJI_VELVIA_FOLIAGE_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Greens'],
  ['lush', 'Lush Foliage'],
  ['emerald', 'Deep Emerald'],
]);

const KODACHROME_RED_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Clean Archival'],
  ['classic', 'Classic K64 Reds'],
  ['deep', 'Deep Kodachrome Reds'],
]);

const KODACHROME_GRAIN_LABELS: ReadonlyMap<string, string> = new Map([
  ['clean', 'Museum Clean'],
  ['fine', 'Slide Fine Grain'],
  ['textured', 'Documentary Grain'],
]);

const RGB_PARADE_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map([
  ['overlay', 'PiP Overlay'],
  ['fullscreen', 'Full-Screen RGB Parade'],
]);

const RGB_PARADE_SIZE_LABELS: ReadonlyMap<string, string> = new Map([
  ['360x200', 'Compact (360×200)'],
  ['540x300', 'Large (540×300)'],
]);

const VECTORSCOPE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['color3', 'Color 3 (Vivid)'],
  ['color2', 'Color 2 (Balanced)'],
  ['gray', 'Grayscale Trace'],
]);

const VECTORSCOPE_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map([
  ['overlay', 'Corner Overlay (260×260)'],
  ['fullscreen', 'Full-Screen (512×512)'],
]);

const WAVEFORM_MONITOR_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['column', 'Column (Standard Luma)'],
  ['row', 'Row (Horizontal Scan)'],
]);

const WAVEFORM_MONITOR_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map([
  ['overlay', 'Corner Overlay (360×200)'],
  ['fullscreen', 'Full-Screen Waveform'],
]);

const SPLIT_TONE_HIGHLIGHT_LABELS: ReadonlyMap<string, string> = new Map([
  ['warm', 'Warm Highlights'],
  ['cool', 'Cool Highlights'],
  ['neutral', 'Neutral Highlights'],
]);

const SPLIT_TONE_SHADOW_LABELS: ReadonlyMap<string, string> = new Map([
  ['cool', 'Cool Shadows'],
  ['warm', 'Warm Shadows'],
  ['neutral', 'Neutral Shadows'],
]);

const LOG_TO_REC709_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['slog3', 'Sony S-Log3'],
  ['clog', 'Canon C-Log'],
  ['vlog', 'Panasonic V-Log'],
  ['dlog', 'DJI D-Log'],
]);

const WHITE_BALANCE_TEMP_LABELS: ReadonlyMap<string, string> = new Map([
  ['cool', 'Cool Tungsten Fix'],
  ['neutral', 'Neutral Temp'],
  ['warm', 'Warm Daylight'],
]);

const WHITE_BALANCE_AUTO_LABELS: ReadonlyMap<string, string> = new Map([
  ['auto', 'Auto Gray-World On'],
  ['manual', 'Manual Cast Fix'],
]);

const ACES_ROLLOFF_LABELS: ReadonlyMap<string, string> = new Map([
  ['soft', 'Soft Highlight Compression'],
  ['filmic', 'ACES Filmic Roll-Off'],
  ['bright', 'Bright Specular Curve'],
]);

const ACES_CONTRAST_LABELS: ReadonlyMap<string, string> = new Map([
  ['gentle', 'Gentle S-Curve'],
  ['balanced', 'Rec.709 Balanced'],
  ['punchy', 'Cinema Contrast'],
]);

const SDR_TO_HDR_PEAK_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Peak Lift'],
  ['cinema', 'Cinema Specular Boost'],
  ['vivid', 'High-Peak OLED Pop'],
]);

const SDR_TO_HDR_GAMUT_LABELS: ReadonlyMap<string, string> = new Map([
  ['natural', 'Natural Gamut'],
  ['expanded', 'Expanded Gamut'],
  ['vivid', 'Vivid Wide Gamut'],
]);

const COLOR_MATCH_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['neutral', 'Neutral Broadcast'],
  ['warm', 'Warm Daylight'],
  ['cool', 'Cool Studio'],
  ['bright', 'High-Key Bright'],
]);

const COLOR_MATCH_INTENSITY_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Match'],
  ['balanced', 'Balanced Match'],
  ['strong', 'Strong Match'],
]);

const SKIN_TONE_TONE_LABELS: ReadonlyMap<string, string> = new Map([
  ['cool', 'Redness Reduce'],
  ['natural', 'Natural Portrait'],
  ['golden', 'Golden Warmth'],
]);

const SKIN_TONE_SMOOTH_LABELS: ReadonlyMap<string, string> = new Map([
  ['crisp', 'Crisp Texture'],
  ['subtle', 'Subtle Smoothing'],
  ['soft', 'Soft Retouch'],
]);

const LUT_IMPORT_INTERP_LABELS: ReadonlyMap<string, string> = new Map([
  ['tetrahedral', 'Tetrahedral'],
  ['trilinear', 'Trilinear'],
  ['nearest', 'Nearest'],
]);

const LUT_IMPORT_LOOK_LABELS: ReadonlyMap<string, string> = new Map([
  ['cinema', 'Cinema Teal & Gold'],
  ['nordic', 'Moody Nordic'],
  ['blockbuster', 'Warm Blockbuster'],
  ['commercial', 'Clean Commercial'],
]);

const LUT_IMPORT_FALLBACK_FILTERS: ReadonlyMap<string, string> = new Map([
  ['cinema', 'colorbalance=rs=-0.08:gs=0.02:bs=0.14:rh=0.16:gh=0.05:bh=-0.12'],
  ['nordic', 'colorbalance=rs=-0.1:gs=0.02:bs=0.16:rm=-0.04:bm=0.08'],
  ['blockbuster', 'colorbalance=rs=-0.12:bs=0.18:rh=0.22:gh=0.08:bh=-0.14'],
  ['commercial', 'curves=preset=medium_contrast'],
]);

const ORANGE_TEAL_LOOK_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Cinema'],
  ['cinema', 'Balanced Blockbuster'],
  ['blockbuster', 'Bold Orange & Teal'],
  ['neon', 'Deep Teal Shadows'],
]);

export const PRO_COLOR_CONFIGS: Record<string, FilterToolConfig> = {
  LutImportTool: {
    id: 'lut-import',
    title: 'LUT Import (.cube)',
    description: 'Apply a real 3D .cube or .3dl LUT file to grade your video with selectable interpolation and contrast/saturation fine-tuning.',
    extraFile: {
      id: 'lut',
      label: '3D LUT File (.cube / .3dl)',
      description: 'Supports standard .cube and .3dl 3D LUT files.',
      accept: '.cube,.3dl',
      mountName: 'custom.cube',
      required: true,
    },
    params: [
      { id: 'interp', label: '3D LUT Interpolation (.cube)', type: 'select', defaultValue: 'tetrahedral', options: [
        { label: 'Tetrahedral (Highest Accuracy)', value: 'tetrahedral' },
        { label: 'Trilinear (Balanced)', value: 'trilinear' },
        { label: 'Nearest (Fastest)', value: 'nearest' },
      ] },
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
    presets: freezeToolPresets([
      {
        label: 'Cinema Teal & Gold',
        description:
          'High-precision tetrahedral 3D LUT interpolation paired with balanced teal shadow and warm gold highlight cinema fine-tuning.',
        values: { interp: 'tetrahedral', fallbackPreset: 'cinema', contrast: 1.08, saturation: 1.1, crf: 19 },
      },
      {
        label: 'Moody Nordic',
        description:
          'Cool desaturated Nordic look with 1.12 contrast, 0.92 muted color saturation, and tetrahedral .cube LUT accuracy.',
        values: { interp: 'tetrahedral', fallbackPreset: 'nordic', contrast: 1.12, saturation: 0.92, crf: 19 },
      },
      {
        label: 'Warm Blockbuster',
        description:
          'Punchy 1.16 blockbuster contrast and 1.15 rich saturation with fast trilinear 3D LUT interpolation for action footage.',
        values: { interp: 'trilinear', fallbackPreset: 'blockbuster', contrast: 1.16, saturation: 1.15, crf: 20 },
      },
      {
        label: 'Clean Commercial',
        description:
          'Near-lossless CRF 18 commercial color pipeline with subtle 1.04 contrast and tetrahedral LUT precision for broadcast delivery.',
        values: { interp: 'tetrahedral', fallbackPreset: 'commercial', contrast: 1.04, saturation: 1.05, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const interp = sanitizeOption(p.interp, ['tetrahedral', 'trilinear', 'nearest'] as const, 'tetrahedral');
      const fallbackPreset = sanitizeOption(p.fallbackPreset, ['cinema', 'nordic', 'blockbuster', 'commercial'] as const, 'cinema');
      const contrast = clampNum(p.contrast, 1.05, 0.7, 1.6, 2);
      const sat = clampNum(p.saturation, 1.05, 0.5, 1.8, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const interpLabel = LUT_IMPORT_INTERP_LABELS.get(interp) ?? 'Tetrahedral';
      const lookLabel = LUT_IMPORT_LOOK_LABELS.get(fallbackPreset) ?? 'Cinema Teal & Gold';
      return `LUT Import (.cube) · ${lookLabel} · ${interpLabel} · Contrast ${contrast} · Sat ${sat} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const interp = sanitizeOption(p.interp, ['tetrahedral', 'trilinear', 'nearest'] as const, 'tetrahedral');
      const contrast = clampNum(p.contrast, 1.05, 0.7, 1.6, 2);
      const sat = clampNum(p.saturation, 1.05, 0.5, 1.8, 2);
      const post = `,eq=contrast=${contrast}:saturation=${sat}`;
      if (ctx?.hasExtraFile && ctx.extraFileName) {
        return buildVideoFilterArgs(
          withEvenDimensions(`lut3d=file=${ctx.extraFileName}:interp=${interp}${post}`),
          p,
          ext,
          { prefix: 'lut_graded' }
        );
      }
      const fallbackPreset = sanitizeOption(p.fallbackPreset, ['cinema', 'nordic', 'blockbuster', 'commercial'] as const, 'cinema');
      const presetFilter = LUT_IMPORT_FALLBACK_FILTERS.get(fallbackPreset) ?? 'colorbalance=rs=-0.08:gs=0.02:bs=0.14:rh=0.16:gh=0.05:bh=-0.12';
      return buildVideoFilterArgs(withEvenDimensions(`${presetFilter}${post}`), p, ext, { prefix: 'lut_graded' });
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
    presets: freezeToolPresets([
      {
        label: 'Subtle Cinema',
        description:
          'Gentle 0.10 teal shadow tint and 0.12 warm highlight push with natural 1.06 contrast for narrative interviews and drama.',
        values: { tealShadows: 0.1, orangeHighlights: 0.12, contrast: 1.06, crf: 20 },
      },
      {
        label: 'Action Blockbuster',
        description:
          'Bold Hollywood 0.22 teal shadows and 0.24 orange skin-tone highlights with punchy 1.20 theatrical contrast.',
        values: { tealShadows: 0.22, orangeHighlights: 0.24, contrast: 1.2, crf: 19 },
      },
      {
        label: 'Neon Night',
        description:
          'Deep 0.28 cyan-teal night shadows paired with 0.16 amber streetlamp highlights for urban and cyberpunk exteriors.',
        values: { tealShadows: 0.28, orangeHighlights: 0.16, contrast: 1.15, crf: 19 },
      },
      {
        label: 'Golden Desert Teal',
        description:
          'Radiant 0.28 golden-orange desert sunlight highlights balanced by 0.16 cool shadow separation at near-lossless CRF 18.',
        values: { tealShadows: 0.16, orangeHighlights: 0.28, contrast: 1.16, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const t = clampNum(p.tealShadows, 0.16, 0, 0.4, 2);
      const o = clampNum(p.orangeHighlights, 0.18, 0, 0.4, 2);
      const contrast = clampNum(p.contrast, 1.12, 0.8, 1.6, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const lookKey = t >= 0.24 ? 'neon' : o >= 0.24 ? 'blockbuster' : t <= 0.12 ? 'subtle' : 'cinema';
      const lookLabel = ORANGE_TEAL_LOOK_LABELS.get(lookKey) ?? 'Balanced Blockbuster';
      return `Orange & Teal · ${lookLabel} (Teal ${t.toFixed(2)}, Orange ${o.toFixed(2)}) · Contrast ${contrast} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const t = clampNum(p.tealShadows, 0.16, 0, 0.4, 2);
      const o = clampNum(p.orangeHighlights, 0.18, 0, 0.4, 2);
      const contrast = clampNum(p.contrast, 1.12, 0.8, 1.6, 2);
      const vf = withEvenDimensions(
        `colorbalance=rs=${(-t).toFixed(2)}:gs=${(t * 0.25).toFixed(2)}:bs=${t.toFixed(2)}:rh=${o.toFixed(2)}:gh=${(o * 0.35).toFixed(2)}:bh=${(-o).toFixed(2)},eq=contrast=${contrast}`
      );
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
    presets: freezeToolPresets([
      {
        label: '2383 Cinema Print',
        description:
          'Balanced Kodak 2383 theatrical print S-curve with 1.12 contrast, 1.10 rich dye saturation, and classic 35mm fine grain.',
        values: { contrast: 1.12, saturation: 1.1, grain: 10, crf: 20 },
      },
      {
        label: 'Clean Kodak Stock',
        description:
          'Crisp near-lossless CRF 18 studio film emulation with gentle 1.08 print contrast and ultra-fine grain for commercial delivery.',
        values: { contrast: 1.08, saturation: 1.05, grain: 4, crf: 18 },
      },
      {
        label: 'Gritty Indie 35mm',
        description:
          'High-contrast 1.24 independent cinema print look with 1.15 punchy color dye response and textured 22-strength 35mm grain.',
        values: { contrast: 1.24, saturation: 1.15, grain: 22, crf: 20 },
      },
      {
        label: 'Faded Archival Print',
        description:
          'Soft 0.96 low-contrast vintage print emulation with 0.85 muted archival dyes and organic 16-strength nostalgia film grain.',
        values: { contrast: 0.96, saturation: 0.85, grain: 16, crf: 21 },
      },
    ]),
    getLiveStatus: (p) => {
      const contrast = clampNum(p.contrast, 1.12, 0.85, 1.6, 2);
      const sat = clampNum(p.saturation, 1.1, 0.6, 1.6, 2);
      const grain = Math.round(clampNum(p.grain, 10, 0, 35, 0));
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const grainKey = grain === 0 ? 'none' : grain <= 8 ? 'fine' : grain <= 16 ? 'classic' : 'gritty';
      const grainLabel = FILM_PRINT_GRAIN_LABELS.get(grainKey) ?? '35mm Classic';
      const toneKey = contrast < 1 ? 'faded' : contrast >= 1.2 ? 'punchy' : 'balanced';
      const toneLabel = FILM_PRINT_TONE_LABELS.get(toneKey) ?? '2383 Balanced';
      return `35mm Film Print · ${toneLabel} (Contrast ${contrast}, Sat ${sat}) · Grain ${grain} (${grainLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const contrast = clampNum(p.contrast, 1.12, 0.85, 1.6, 2);
      const sat = clampNum(p.saturation, 1.1, 0.6, 1.6, 2);
      const grain = Math.round(clampNum(p.grain, 10, 0, 35, 0));
      const parts = [
        `curves=preset=medium_contrast`,
        `eq=contrast=${contrast}:saturation=${sat}`,
        `colorbalance=rs=-0.04:bs=0.05:rh=0.06:bh=-0.04`,
      ];
      if (grain > 0) parts.push(`noise=alls=${grain}:allf=t+u`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'film_print' });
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
    presets: freezeToolPresets([
      {
        label: 'Warm Editorial 400',
        description:
          'Signature Portra 400 editorial warmth (+0.12) with flattering 1.06 skin-tone saturation and subtle 8-strength analog fine grain.',
        values: { warmth: 0.12, saturation: 1.06, grain: 8, crf: 20 },
      },
      {
        label: 'Soft Pastel Daylight',
        description:
          'Airy outdoor pastel daylight look at CRF 19 with restrained 0.98 saturation, gentle +0.08 warmth, and whisper-fine grain.',
        values: { warmth: 0.08, saturation: 0.98, grain: 6, crf: 19 },
      },
      {
        label: 'Golden Hour Portrait',
        description:
          'Sun-kissed +0.18 golden-hour portrait grade with 1.10 warm skin radiance and balanced Portra 400 fine grain.',
        values: { warmth: 0.18, saturation: 1.1, grain: 8, crf: 20 },
      },
      {
        label: 'Rich Sunset Glow',
        description:
          'Deep +0.26 amber sunset warmth paired with 1.18 lush color richness and textured 12-strength medium-format analog grain.',
        values: { warmth: 0.26, saturation: 1.18, grain: 12, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const warmth = clampNum(p.warmth, 0.12, 0, 0.35, 2);
      const sat = clampNum(p.saturation, 1.06, 0.7, 1.5, 2);
      const grain = Math.round(clampNum(p.grain, 8, 0, 25, 0));
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const warmthKey = warmth <= 0.08 ? 'pastel' : warmth <= 0.16 ? 'editorial' : 'golden';
      const warmthLabel = KODAK_PORTRA_WARMTH_LABELS.get(warmthKey) ?? 'Editorial Warmth';
      const grainKey = grain === 0 ? 'clean' : grain <= 8 ? 'fine' : 'textured';
      const grainLabel = KODAK_PORTRA_GRAIN_LABELS.get(grainKey) ?? 'Portra 400 Fine';
      return `Kodak Portra 400 · ${warmthLabel} (Warmth ${warmth}, Sat ${sat}) · Grain ${grain} (${grainLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const w = clampNum(p.warmth, 0.12, 0, 0.35, 2);
      const sat = clampNum(p.saturation, 1.06, 0.7, 1.5, 2);
      const grain = Math.round(clampNum(p.grain, 8, 0, 25, 0));
      const parts = [
        `eq=saturation=${sat}:contrast=1.04:gamma=1.04`,
        `colorbalance=rm=${w.toFixed(2)}:gm=${(w * 0.3).toFixed(2)}:bm=${(-w * 0.8).toFixed(2)}:rh=${(w * 0.8).toFixed(2)}:bh=${(-w * 0.5).toFixed(2)}`,
      ];
      if (grain > 0) parts.push(`noise=alls=${grain}:allf=t+u`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'portra' });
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
    presets: freezeToolPresets([
      {
        label: 'Vivid Landscape 50',
        description:
          'Signature Fuji Velvia 50 slide-film richness with 1.38 vivid saturation, 1.14 crisp contrast, and +0.08 emerald foliage lift.',
        values: { saturation: 1.38, contrast: 1.14, greenBoost: 0.08, crf: 20 },
      },
      {
        label: 'Emerald Forest',
        description:
          'Lush botanical slide emulation boosting foliage greens (+0.18) with 1.46 saturation and 1.18 canopy contrast at CRF 19.',
        values: { saturation: 1.46, contrast: 1.18, greenBoost: 0.18, crf: 19 },
      },
      {
        label: 'Alpine Golden Hour',
        description:
          'Balanced 1.32 mountain daylight saturation and gentle 1.10 contrast with subtle +0.04 foliage lift for clean alpine horizons.',
        values: { saturation: 1.32, contrast: 1.1, greenBoost: 0.04, crf: 19 },
      },
      {
        label: 'Ultra-Punchy Slide',
        description:
          'Maximum 1.64 hyper-saturated Velvia 50 slide punch with deep 1.28 contrast and +0.14 foliage separation for dramatic landscapes.',
        values: { saturation: 1.64, contrast: 1.28, greenBoost: 0.14, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const sat = clampNum(p.saturation, 1.38, 1.0, 2.0, 2);
      const contrast = clampNum(p.contrast, 1.14, 0.9, 1.6, 2);
      const greenBoost = clampNum(p.greenBoost, 0.08, 0, 0.25, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const satKey = sat <= 1.32 ? 'balanced' : sat <= 1.5 ? 'vivid' : 'ultra';
      const satLabel = FUJI_VELVIA_SAT_LABELS.get(satKey) ?? 'Velvia 50 Vivid';
      const foliageKey = greenBoost <= 0.05 ? 'subtle' : greenBoost <= 0.12 ? 'lush' : 'emerald';
      const foliageLabel = FUJI_VELVIA_FOLIAGE_LABELS.get(foliageKey) ?? 'Lush Foliage';
      return `Fuji Velvia 50 · ${satLabel} (Sat ${sat}, Contrast ${contrast}) · Foliage +${greenBoost} (${foliageLabel}) · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `saturate(${clampNum(p.saturation, 1.38, 1, 2, 2)}) contrast(${clampNum(p.contrast, 1.14, 0.9, 1.6, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const sat = clampNum(p.saturation, 1.38, 1.0, 2.0, 2);
      const contrast = clampNum(p.contrast, 1.14, 0.9, 1.6, 2);
      const g = clampNum(p.greenBoost, 0.08, 0, 0.25, 2);
      const vf = withEvenDimensions(`eq=saturation=${sat}:contrast=${contrast},colorbalance=gm=${g.toFixed(2)}:rm=${(g * 0.4).toFixed(2)}:bs=0.05`);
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
    presets: freezeToolPresets([
      {
        label: 'Archival Kodachrome 64',
        description:
          'Timeless Kodachrome 64 slide-film look combining 1.18 archival contrast, +0.14 signature crimson depth, and fine 6-strength slide grain.',
        values: { contrast: 1.18, redRichness: 0.14, grain: 6, crf: 20 },
      },
      {
        label: 'Street Documentary',
        description:
          'Gritty 1.26 photojournalism contrast with +0.18 bold Kodachrome reds and organic 10-strength documentary film grain.',
        values: { contrast: 1.26, redRichness: 0.18, grain: 10, crf: 20 },
      },
      {
        label: 'Warm Nostalgia',
        description:
          'Deep +0.24 vintage crimson midtone glow paired with gentle 1.10 contrast and classic 8-strength warm slide texture at CRF 19.',
        values: { contrast: 1.1, redRichness: 0.24, grain: 8, crf: 19 },
      },
      {
        label: 'Clean Museum Slide',
        description:
          'Near-lossless CRF 18 preservation grade with restrained +0.10 archival red richness, 1.14 contrast, and whisper-fine 2-strength grain.',
        values: { contrast: 1.14, redRichness: 0.1, grain: 2, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const contrast = clampNum(p.contrast, 1.18, 0.9, 1.7, 2);
      const redRichness = clampNum(p.redRichness, 0.14, 0, 0.35, 2);
      const grain = Math.round(clampNum(p.grain, 6, 0, 24, 0));
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const redKey = redRichness <= 0.1 ? 'subtle' : redRichness <= 0.2 ? 'classic' : 'deep';
      const redLabel = KODACHROME_RED_LABELS.get(redKey) ?? 'Classic K64 Reds';
      const grainKey = grain <= 2 ? 'clean' : grain <= 8 ? 'fine' : 'textured';
      const grainLabel = KODACHROME_GRAIN_LABELS.get(grainKey) ?? 'Slide Fine Grain';
      return `Kodachrome 64 · ${redLabel} (Contrast ${contrast}, Red +${redRichness}) · Grain ${grain} (${grainLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const contrast = clampNum(p.contrast, 1.18, 0.9, 1.7, 2);
      const r = clampNum(p.redRichness, 0.14, 0, 0.35, 2);
      const grain = Math.round(clampNum(p.grain, 6, 0, 24, 0));
      const parts = [
        `eq=contrast=${contrast}:saturation=1.12`,
        `colorbalance=rm=${r.toFixed(2)}:bm=${(-r * 0.5).toFixed(2)}:rs=0.05:bs=-0.06`,
      ];
      if (grain > 0) parts.push(`noise=alls=${grain}:allf=t+u`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'kodachrome' });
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
    presets: freezeToolPresets([
      {
        label: 'ACES Rec.709 Standard',
        description: 'Balanced 0.85 ACES filmic highlight roll-off with Rec.709 S-curve contrast and natural color',
        values: { highlightRolloff: 0.85, contrast: 1.12, saturation: 1.08, crf: 20 },
      },
      {
        label: 'Soft Highlight Roll-Off',
        description: 'Gentle 0.70 highlight compression preserving bright sky and studio specular detail',
        values: { highlightRolloff: 0.7, contrast: 1.04, saturation: 1.0, crf: 19 },
      },
      {
        label: 'High-Contrast Cinema',
        description: 'Punchy 1.28 theatrical S-curve with deep blacks and rich cinema highlight roll-off',
        values: { highlightRolloff: 0.9, contrast: 1.28, saturation: 1.12, crf: 20 },
      },
      {
        label: 'Vivid Commercial',
        description: 'Crisp 0.95 specular curve with 1.28× vibrant commercial color saturation',
        values: { highlightRolloff: 0.95, contrast: 1.16, saturation: 1.28, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const rolloff = clampNum(p.highlightRolloff, 0.85, 0.5, 1.2, 2);
      const contrast = clampNum(p.contrast, 1.12, 0.8, 1.6, 2);
      const sat = clampNum(p.saturation, 1.08, 0.5, 1.6, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const rolloffKey = rolloff <= 0.75 ? 'soft' : rolloff <= 0.9 ? 'filmic' : 'bright';
      const rolloffLabel = ACES_ROLLOFF_LABELS.get(rolloffKey) ?? 'ACES Filmic Roll-Off';
      const contrastKey = contrast <= 1.08 ? 'gentle' : contrast <= 1.2 ? 'balanced' : 'punchy';
      const contrastLabel = ACES_CONTRAST_LABELS.get(contrastKey) ?? 'Rec.709 Balanced';
      return `ACES Filmic Tone Map · ${rolloffLabel} (Roll-Off ${rolloff}) · ${contrastLabel} (Contrast ${contrast}, Sat ${sat}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const gamma = clampNum(p.highlightRolloff, 0.85, 0.5, 1.2, 2);
      const contrast = clampNum(p.contrast, 1.12, 0.8, 1.6, 2);
      const sat = clampNum(p.saturation, 1.08, 0.5, 1.6, 2);
      const vf = withEvenDimensions(`curves=m='0/0 0.25/0.21 0.5/0.52 0.8/0.86 1/0.97',eq=contrast=${contrast}:saturation=${sat}:gamma=${gamma.toFixed(2)}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'aces' });
    },
  },

  LogToRec709Tool: {
    id: 'log-to-rec709',
    title: 'Log to Rec.709',
    description: 'Convert flat camera Log footage (S-Log3, C-Log, V-Log, D-Log) into punchy Rec.709 broadcast color using profile-specific tone curves.',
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
    presets: freezeToolPresets([
      {
        label: 'S-Log3 Standard',
        description:
          'Standard Sony S-Log3 to Rec.709 S-curve normalization with 1.38 contrast, 1.40 saturation, and 0.88 gamma for balanced highlights.',
        values: { profile: 'slog3', contrast: 1.38, saturation: 1.4, gamma: 0.88, crf: 19 },
      },
      {
        label: 'C-Log Natural',
        description:
          'Natural Canon C-Log to Rec.709 tone mapping with gentle 1.25 contrast and accurate skin-tone midtone gamma at 0.94.',
        values: { profile: 'clog', contrast: 1.25, saturation: 1.28, gamma: 0.94, crf: 19 },
      },
      {
        label: 'V-Log Cinema',
        description:
          'Cinema-ready Panasonic V-Log conversion at near-lossless CRF 18 with 1.32 contrast and 1.36 broadcast color recovery.',
        values: { profile: 'vlog', contrast: 1.32, saturation: 1.36, gamma: 0.9, crf: 18 },
      },
      {
        label: 'D-Log Vivid',
        description:
          'Punchy DJI D-Log aerial Rec.709 conversion with 1.45 landscape saturation lift and crisp 1.35 daylight contrast.',
        values: { profile: 'dlog', contrast: 1.35, saturation: 1.45, gamma: 0.9, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const profile = sanitizeOption(p.profile, ['slog3', 'clog', 'vlog', 'dlog'] as const, 'slog3');
      const contrast = clampNum(p.contrast, 1.32, 1.0, 1.8, 2);
      const sat = clampNum(p.saturation, 1.35, 1.0, 2.0, 2);
      const gamma = clampNum(p.gamma, 0.92, 0.65, 1.35, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const profileLabel = LOG_TO_REC709_PROFILE_LABELS.get(profile) ?? 'Sony S-Log3';
      return `Log to Rec.709 · ${profileLabel} · Contrast ${contrast} · Sat ${sat} · Gamma ${gamma} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const profile = sanitizeOption(p.profile, ['slog3', 'clog', 'vlog', 'dlog'] as const, 'slog3');
      const contrast = clampNum(p.contrast, 1.32, 1.0, 1.8, 2);
      const sat = clampNum(p.saturation, 1.35, 1.0, 2.0, 2);
      const gamma = clampNum(p.gamma, 0.92, 0.65, 1.35, 2);
      const curve = LOG_PROFILE_CURVES[profile];
      const vf = withEvenDimensions(`curves=m='${curve}',eq=contrast=${contrast}:saturation=${sat}:gamma=${gamma}`);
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
    presets: freezeToolPresets([
      {
        label: 'Broadcast SDR Rec.709',
        description:
          'Balanced 0.88 Rec.709 highlight knee with 1.22 SDR contrast and 1.28 color recovery for clean standard-display delivery.',
        values: { highlightCompress: 0.88, contrast: 1.22, saturation: 1.28, crf: 20 },
      },
      {
        label: 'Soft Highlight Recovery',
        description:
          'Strong 0.74 highlight compression preserving bright sky and specular HDR detail with natural 1.10 contrast at CRF 19.',
        values: { highlightCompress: 0.74, contrast: 1.1, saturation: 1.15, crf: 19 },
      },
      {
        label: 'Punchy Web SDR',
        description:
          'Crisp 1.34 web-ready SDR contrast and 1.35 balanced saturation recovery paired with a 0.91 highlight roll-off knee.',
        values: { highlightCompress: 0.91, contrast: 1.34, saturation: 1.35, crf: 20 },
      },
      {
        label: 'Vivid Social SDR',
        description:
          'Open 0.94 HDR highlight roll-off with 1.38 high-impact contrast and 1.50 vivid gamut recovery for social feeds.',
        values: { highlightCompress: 0.94, contrast: 1.38, saturation: 1.5, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const hc = clampNum(p.highlightCompress, 0.88, 0.65, 1.1, 2);
      const contrast = clampNum(p.contrast, 1.22, 0.9, 1.7, 2);
      const sat = clampNum(p.saturation, 1.28, 0.8, 1.8, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const hcKey = hc <= 0.8 ? 'strong' : hc <= 0.92 ? 'broadcast' : 'open';
      const hcLabel = HDR_TO_SDR_KNEE_LABELS.get(hcKey) ?? 'Broadcast Rec.709 Knee';
      const satKey = sat <= 1.18 ? 'natural' : sat <= 1.38 ? 'balanced' : 'vivid';
      const satLabel = HDR_TO_SDR_SAT_LABELS.get(satKey) ?? 'Balanced Recovery';
      return `HDR to SDR Tone Map · ${hcLabel} (Knee ${hc}) · ${satLabel} (Contrast ${contrast}, Sat ${sat}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const hc = clampNum(p.highlightCompress, 0.88, 0.65, 1.1, 2);
      const contrast = clampNum(p.contrast, 1.22, 0.9, 1.7, 2);
      const sat = clampNum(p.saturation, 1.28, 0.8, 1.8, 2);
      const vf = withEvenDimensions(`curves=m='0/0 0.2/0.14 0.5/0.52 0.85/0.9 1/0.98',eq=gamma=${hc}:contrast=${contrast}:saturation=${sat}`);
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
    presets: freezeToolPresets([
      {
        label: 'Natural HDR Lift',
        description: 'Subtle +3% peak luminance lift and natural 1.18× gamut vibrance for clean SDR expansion',
        values: { contrast: 1.16, brightness: 0.03, saturation: 1.18, crf: 19 },
      },
      {
        label: 'Cinema HDR Pop',
        description: 'Balanced 1.24 dynamic contrast and +4% specular boost for rich theatrical HDR impact',
        values: { contrast: 1.24, brightness: 0.04, saturation: 1.26, crf: 20 },
      },
      {
        label: 'OLED Vivid Peak',
        description: 'High-impact 1.40 contrast, +8% peak luminance, and 1.46× wide gamut pop for OLED displays',
        values: { contrast: 1.4, brightness: 0.08, saturation: 1.46, crf: 20 },
      },
      {
        label: 'Specular Sports HDR',
        description: 'Bright +11% specular highlight lift and crisp 1.32 contrast for outdoor sports and action clips',
        values: { contrast: 1.32, brightness: 0.11, saturation: 1.34, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const contrast = clampNum(p.contrast, 1.24, 1.0, 1.7, 2);
      const brightness = clampNum(p.brightness, 0.04, 0, 0.2, 2);
      const sat = clampNum(p.saturation, 1.26, 1.0, 1.8, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const peakKey = brightness <= 0.03 ? 'subtle' : brightness <= 0.07 ? 'cinema' : 'vivid';
      const peakLabel = SDR_TO_HDR_PEAK_LABELS.get(peakKey) ?? 'Cinema Specular Boost';
      const gamutKey = sat <= 1.2 ? 'natural' : sat <= 1.38 ? 'expanded' : 'vivid';
      const gamutLabel = SDR_TO_HDR_GAMUT_LABELS.get(gamutKey) ?? 'Expanded Gamut';
      return `SDR to HDR Look · ${peakLabel} (+${Math.round(brightness * 100)}% Peak) · ${gamutLabel} (Contrast ${contrast}, Sat ${sat}) · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `contrast(${clampNum(p.contrast, 1.24, 1, 1.7, 2)}) brightness(${(1 + clampNum(p.brightness, 0.04, 0, 0.2, 2)).toFixed(2)}) saturate(${clampNum(p.saturation, 1.26, 1, 1.8, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const contrast = clampNum(p.contrast, 1.24, 1.0, 1.7, 2);
      const brightness = clampNum(p.brightness, 0.04, 0, 0.2, 3);
      const sat = clampNum(p.saturation, 1.26, 1.0, 1.8, 2);
      const vf = withEvenDimensions(`eq=contrast=${contrast}:brightness=${brightness}:saturation=${sat},unsharp=5:5:0.5:5:5:0`);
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
    presets: freezeToolPresets([
      {
        label: 'Neutral Broadcast Match',
        description: 'Balanced 50% tonal histogram normalization for clean multi-camera broadcast shot matching',
        values: { targetLook: 'neutral', strength: 0.5, crf: 20 },
      },
      {
        label: 'Warm Daylight Grade',
        description: 'Cohesive 65% warm golden-daylight midtone shift for outdoor and lifestyle B-roll continuity',
        values: { targetLook: 'warm', strength: 0.65, crf: 19 },
      },
      {
        label: 'Cool Studio Balance',
        description: 'Crisp 60% cool studio color-temperature alignment for tech reviews and indoor interviews',
        values: { targetLook: 'cool', strength: 0.6, crf: 20 },
      },
      {
        label: 'High-Key Commercial',
        description: 'Bright 75% high-key highlight lift and uniform tonal distribution for product and ad spots',
        values: { targetLook: 'bright', strength: 0.75, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const targetLook = sanitizeOption(p.targetLook, ['neutral', 'warm', 'cool', 'bright'] as const, 'neutral');
      const strength = clampNum(p.strength, 0.5, 0.1, 1, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const profileLabel = COLOR_MATCH_PROFILE_LABELS.get(targetLook) ?? 'Neutral Broadcast';
      const intensityKey = strength <= 0.35 ? 'subtle' : strength <= 0.7 ? 'balanced' : 'strong';
      const intensityLabel = COLOR_MATCH_INTENSITY_LABELS.get(intensityKey) ?? 'Balanced Match';
      return `Color Match · ${profileLabel} · ${intensityLabel} (${Math.round(strength * 100)}%) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const targetLook = sanitizeOption(p.targetLook, ['neutral', 'warm', 'cool', 'bright'] as const, 'neutral');
      const s = clampNum(p.strength, 0.5, 0.1, 1, 2);
      let bal = 'rm=0:gm=0:bm=0';
      if (targetLook === 'warm') bal = `rm=${(s * 0.14).toFixed(2)}:bm=${(-s * 0.12).toFixed(2)}`;
      else if (targetLook === 'cool') bal = `rm=${(-s * 0.1).toFixed(2)}:bm=${(s * 0.16).toFixed(2)}`;
      else if (targetLook === 'bright') bal = `rh=${(s * 0.1).toFixed(2)}:gh=${(s * 0.1).toFixed(2)}:bh=${(s * 0.1).toFixed(2)}`;
      const vf = withEvenDimensions(`histeq=strength=${(s * 0.35).toFixed(2)}:intensity=${(s * 0.25).toFixed(2)},colorbalance=${bal}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'color_matched' });
    },
  },

  WhiteBalanceAutoTool: {
    id: 'white-balance-auto',
    title: 'White Balance Fix',
    description: 'Correct warm tungsten or cool fluorescent color casts with temperature and tint controls.',
    params: [
      { id: 'warmth', label: 'Temperature (Cool ← 0 → Warm)', type: 'slider', defaultValue: 0, min: -0.4, max: 0.4, step: 0.02 },
      { id: 'tint', label: 'Tint (Green ← 0 → Magenta)', type: 'slider', defaultValue: 0, min: -0.3, max: 0.3, step: 0.02 },
      { id: 'autoBalance', label: 'Auto Gray-World Normalize', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Fix Tungsten (Cool Down)',
        description:
          'Neutralizes heavy orange indoor tungsten bulbs with a -0.18 cool temperature shift while preserving natural skin tones.',
        values: { warmth: -0.18, tint: 0, autoBalance: false, crf: 20 },
      },
      {
        label: 'Fix Fluorescent (Add Magenta)',
        description:
          'Counteracts sickly green office fluorescent casts using +0.12 magenta tint compensation and gentle +0.04 warmth.',
        values: { warmth: 0.04, tint: 0.12, autoBalance: false, crf: 20 },
      },
      {
        label: 'Warm Daylight',
        description:
          'Adds +0.14 golden sunlight warmth and +0.02 subtle tint polish at CRF 19 for overcast or cool shaded exteriors.',
        values: { warmth: 0.14, tint: 0.02, autoBalance: false, crf: 19 },
      },
      {
        label: 'Neutral Studio Auto',
        description:
          'Applies automatic gray-world histogram normalization at CRF 18 with zero manual bias for clean multi-camera studio balance.',
        values: { warmth: 0, tint: 0, autoBalance: true, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const w = clampNum(p.warmth, 0, -0.4, 0.4, 2);
      const t = clampNum(p.tint, 0, -0.3, 0.3, 2);
      const autoKey = p.autoBalance ? 'auto' : 'manual';
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const tempKey = w < -0.02 ? 'cool' : w > 0.02 ? 'warm' : 'neutral';
      const tempLabel = WHITE_BALANCE_TEMP_LABELS.get(tempKey) ?? 'Neutral Temp';
      const autoLabel = WHITE_BALANCE_AUTO_LABELS.get(autoKey) ?? 'Auto Gray-World On';
      const wStr = w >= 0 ? `+${w.toFixed(2)}` : w.toFixed(2);
      const tStr = t >= 0 ? `+${t.toFixed(2)}` : t.toFixed(2);
      return `White Balance · ${tempLabel} (Temp ${wStr}, Tint ${tStr}) · ${autoLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const w = clampNum(p.warmth, 0, -0.4, 0.4, 2);
      const t = clampNum(p.tint, 0, -0.3, 0.3, 2);
      const parts: string[] = [];
      if (p.autoBalance) parts.push('histeq=strength=0.18:intensity=0.15');
      parts.push(`colorbalance=rm=${w.toFixed(2)}:gm=${(-t).toFixed(2)}:bm=${(-w).toFixed(2)}:rh=${(w * 0.7).toFixed(2)}:bh=${(-w * 0.7).toFixed(2)}`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'white_balance' });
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
    presets: freezeToolPresets([
      {
        label: 'Natural Portrait Warmth',
        description: 'Healthy +0.08 portrait warmth with 1.06× natural skin saturation and subtle 1.5 smoothing',
        values: { warmth: 0.08, saturation: 1.06, soften: 1.5, crf: 20 },
      },
      {
        label: 'Reduce Redness & Cool',
        description: 'Calms flushed skin with -0.08 cool correction, 0.96× restrained saturation, and light smoothing',
        values: { warmth: -0.08, saturation: 0.96, soften: 1.0, crf: 19 },
      },
      {
        label: 'Golden Hour Glow',
        description: 'Sunlit +0.16 golden warmth with 1.14× vibrant skin tone and 2.0 soft retouching',
        values: { warmth: 0.16, saturation: 1.14, soften: 2.0, crf: 19 },
      },
      {
        label: 'Crisp Studio Interview',
        description: 'Clean +0.04 studio warmth, 1.02× broadcast-accurate skin color, and crisp 0.5 texture retention',
        values: { warmth: 0.04, saturation: 1.02, soften: 0.5, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const warmth = clampNum(p.warmth, 0.08, -0.2, 0.25, 2);
      const sat = clampNum(p.saturation, 1.06, 0.7, 1.5, 2);
      const soften = clampNum(p.soften, 1.5, 0, 5, 1);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const toneKey = warmth < -0.02 ? 'cool' : warmth <= 0.1 ? 'natural' : 'golden';
      const smoothKey = soften <= 0.5 ? 'crisp' : soften <= 2 ? 'subtle' : 'soft';
      const toneLabel = SKIN_TONE_TONE_LABELS.get(toneKey) ?? 'Natural Portrait';
      const smoothLabel = SKIN_TONE_SMOOTH_LABELS.get(smoothKey) ?? 'Subtle Smoothing';
      const warmthStr = warmth >= 0 ? `+${warmth.toFixed(2)}` : warmth.toFixed(2);
      return `Skin Tone Fix · ${toneLabel} (Warmth ${warmthStr}, Sat ${sat}) · ${smoothLabel} (${soften}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const w = clampNum(p.warmth, 0.08, -0.2, 0.25, 2);
      const sat = clampNum(p.saturation, 1.06, 0.7, 1.5, 2);
      const soften = clampNum(p.soften, 1.5, 0, 5, 1);
      const parts = [
        `eq=saturation=${sat}:gamma=1.03`,
        `colorbalance=rm=${w.toFixed(2)}:gm=${(w * 0.25).toFixed(2)}:bm=${(-w * 0.6).toFixed(2)}`,
      ];
      if (soften > 0) parts.push(`hqdn3d=${soften}:${soften}:2:2`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'skin_tone' });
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
    presets: freezeToolPresets([
      {
        label: 'PiP Compact (360×200)',
        description:
          'Corner picture-in-picture RGB parade overlay for live channel balance checks without obstructing the main frame.',
        values: { layout: 'overlay', opacity: '360x200', crf: 22 },
      },
      {
        label: 'PiP Large (540×300)',
        description:
          'Expanded high-detail RGB parade overlay for spotting subtle shadow tints and highlight channel clipping.',
        values: { layout: 'overlay', opacity: '540x300', crf: 19 },
      },
      {
        label: 'Full-Screen Parade (CRF 18)',
        description:
          'Dedicated full-frame RGB parade scope export at near-lossless CRF 18 for colorist QC and grading sign-off.',
        values: { layout: 'fullscreen', opacity: '540x300', crf: 18 },
      },
      {
        label: 'Quick Review Overlay (CRF 25)',
        description:
          'Lightweight compact parade burn-in at fast CRF 25 for quick client review dailies and social checks.',
        values: { layout: 'overlay', opacity: '360x200', crf: 25 },
      },
    ]),
    getLiveStatus: (p) => {
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      const scopeSize = sanitizeOption(p.opacity, ['360x200', '540x300'] as const, '360x200');
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const layoutLabel = RGB_PARADE_LAYOUT_LABELS.get(layout) ?? 'PiP Overlay';
      const sizeLabel =
        layout === 'fullscreen'
          ? 'Full Frame'
          : (RGB_PARADE_SIZE_LABELS.get(scopeSize) ?? 'Compact (360×200)');
      return `RGB Parade Scope · ${layoutLabel} · ${sizeLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      const scopeSize = sanitizeOption(p.opacity, ['360x200', '540x300'] as const, '360x200');
      if (layout === 'fullscreen') {
        return buildVideoFilterArgs(withEvenDimensions('histogram=display_mode=parade:components=7'), p, ext, { prefix: 'rgb_parade' });
      }
      const [w, h] = scopeSize.split('x');
      const fc = `[0:v]${EVEN_SCALE_FILTER},split[main][sc];[sc]histogram=display_mode=parade:components=7,scale=${w}:${h}[scope];[main][scope]overlay=W-w-16:H-h-16`;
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
    presets: freezeToolPresets([
      {
        label: 'Vivid Corner Overlay',
        description:
          'Vivid Color 3 chrominance vectorscope pinned to the corner for instant skin-tone I-line and hue checks.',
        values: { mode: 'color3', layout: 'overlay', crf: 22 },
      },
      {
        label: 'Balanced Corner Overlay',
        description:
          'Balanced Color 2 vectorscope corner overlay at CRF 19 for clean broadcast saturation verification.',
        values: { mode: 'color2', layout: 'overlay', crf: 19 },
      },
      {
        label: 'Full-Screen Vivid Scope',
        description:
          'Full 512×512 Color 3 vectorscope export at CRF 18 for dedicated chroma gamut and color-matching analysis.',
        values: { mode: 'color3', layout: 'fullscreen', crf: 18 },
      },
      {
        label: 'Grayscale Trace Full-Screen',
        description:
          'High-contrast monochrome vectorscope trace showing raw pixel density distribution across the hue wheel.',
        values: { mode: 'gray', layout: 'fullscreen', crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['color3', 'color2', 'gray'] as const, 'color3');
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const modeLabel = VECTORSCOPE_MODE_LABELS.get(mode) ?? 'Color 3 (Vivid)';
      const layoutLabel = VECTORSCOPE_LAYOUT_LABELS.get(layout) ?? 'Corner Overlay (260×260)';
      return `Vectorscope · ${modeLabel} · ${layoutLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['color3', 'color2', 'gray'] as const, 'color3');
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      if (layout === 'fullscreen') {
        return buildVideoFilterArgs(`vectorscope=m=${mode}:g=color,scale=512:512`, p, ext, { prefix: 'vectorscope' });
      }
      const fc = `[0:v]${EVEN_SCALE_FILTER},split[main][sc];[sc]vectorscope=m=${mode}:g=color,scale=260:260[scope];[main][scope]overlay=W-w-16:H-h-16`;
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
    presets: freezeToolPresets([
      {
        label: 'Column Luma Overlay',
        description:
          'Standard vertical column luma waveform pinned to the corner for real-time highlight clipping and shadow exposure checks.',
        values: { mode: 'column', layout: 'overlay', crf: 22 },
      },
      {
        label: 'Row Scan Overlay',
        description:
          'Horizontal row-scan luma waveform corner overlay at CRF 20 for evaluating top-to-bottom sky and foreground gradients.',
        values: { mode: 'row', layout: 'overlay', crf: 20 },
      },
      {
        label: 'Full-Screen Column Scope',
        description:
          'Dedicated full-frame column luminance waveform export at near-lossless CRF 18 for broadcast IRE exposure QC.',
        values: { mode: 'column', layout: 'fullscreen', crf: 18 },
      },
      {
        label: 'Full-Screen Row Scan',
        description:
          'Full-frame horizontal row-scan luminance scope at CRF 19 for analyzing vertical lighting falloff and studio uniformity.',
        values: { mode: 'row', layout: 'fullscreen', crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['column', 'row'] as const, 'column');
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const modeLabel = WAVEFORM_MONITOR_MODE_LABELS.get(mode) ?? 'Column (Standard Luma)';
      const layoutLabel = WAVEFORM_MONITOR_LAYOUT_LABELS.get(layout) ?? 'Corner Overlay (360×200)';
      return `Waveform Monitor · ${modeLabel} · ${layoutLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['column', 'row'] as const, 'column');
      const layout = sanitizeOption(p.layout, ['overlay', 'fullscreen'] as const, 'overlay');
      if (layout === 'fullscreen') {
        return buildVideoFilterArgs(withEvenDimensions(`waveform=m=${mode}:c=1`), p, ext, { prefix: 'waveform' });
      }
      const fc = `[0:v]${EVEN_SCALE_FILTER},split[main][sc];[sc]waveform=m=${mode}:c=1,scale=360:200[scope];[main][scope]overlay=W-w-16:H-h-16`;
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
    presets: freezeToolPresets([
      {
        label: 'Standard IRE (Viridis)',
        description:
          'Balanced Viridis false-color exposure map at unity gain for quick broadcast IRE checks.',
        values: { preset: 'viridis', contrast: 1.0, crf: 20 },
      },
      {
        label: 'High-Precision Turbo',
        description:
          'High-contrast Turbo spectrum palette that separates subtle midtone and skin-tone IRE bands.',
        values: { preset: 'turbo', contrast: 1.05, crf: 19 },
      },
      {
        label: 'Shadow Detail (Magma)',
        description:
          'Magma thermal luminance palette tuned to inspect crushed shadows and low-key roll-off.',
        values: { preset: 'magma', contrast: 1.15, crf: 19 },
      },
      {
        label: 'High-Gain Clip Check',
        description:
          'Boosted 1.35× Turbo false-color gain to immediately spot specular clipping and hot highlights.',
        values: { preset: 'turbo', contrast: 1.35, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const preset = sanitizeOption(p.preset, ['viridis', 'turbo', 'magma'] as const, 'viridis');
      const contrast = clampNum(p.contrast, 1.0, 0.7, 1.5, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const gainKey = contrast < 0.95 ? 'soft' : contrast <= 1.15 ? 'neutral' : 'boosted';
      const paletteLabel = FALSE_COLOR_PALETTE_LABELS.get(preset) ?? 'Viridis (Exposure Zones)';
      const gainLabel = FALSE_COLOR_GAIN_LABELS.get(gainKey) ?? 'Neutral Gain';
      return `False Color Exposure · ${paletteLabel} · ${gainLabel} (${contrast.toFixed(2)}×) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const preset = sanitizeOption(p.preset, ['viridis', 'turbo', 'magma'] as const, 'viridis');
      const contrast = clampNum(p.contrast, 1.0, 0.7, 1.5, 2);
      return buildVideoFilterArgs(withEvenDimensions(`eq=contrast=${contrast},pseudocolor=preset=${preset}`), p, ext, { prefix: 'false_color' });
    },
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
    presets: freezeToolPresets([
      {
        label: 'Broadcast Safe (90% IRE)',
        description:
          'Flags highlights above 90% IRE in bright red to keep Rec.709 broadcast headroom clean.',
        values: { ire: 90, highlightMode: 'red', crf: 20 },
      },
      {
        label: 'Skin Highlight Guard (75% IRE)',
        description:
          'Protects portrait skin highlights at 75% IRE before facial roll-off clips on bright sets.',
        values: { ire: 75, highlightMode: 'red', crf: 19 },
      },
      {
        label: 'Strict Clip Alert (95% IRE)',
        description:
          'Tight 95% IRE red alert threshold for HDR-to-SDR mastering and bright outdoor daylight.',
        values: { ire: 95, highlightMode: 'red', crf: 19 },
      },
      {
        label: 'Pure White Blowout (100% IRE)',
        description:
          'Marks absolute 100% IRE sensor blowout pixels in pure white for final legalizer QC.',
        values: { ire: 100, highlightMode: 'white', crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const ire = Math.round(clampNum(p.ire, 90, 65, 100, 0));
      const mode = sanitizeOption(p.highlightMode, ['red', 'white'] as const, 'red');
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const zoneKey = ire <= 75 ? 'skin' : ire <= 90 ? 'broadcast' : 'peak';
      const zoneLabel = ZEBRA_ZONE_LABELS.get(zoneKey) ?? 'Broadcast Safe';
      const modeLabel = ZEBRA_MODE_LABELS.get(mode) ?? 'Bright Red Alert';
      return `Zebra Clipping Monitor · ${ire}% IRE (${zoneLabel}) · ${modeLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const ire = clampNum(p.ire, 90, 65, 100, 0);
      const mode = sanitizeOption(p.highlightMode, ['red', 'white'] as const, 'red');
      const th = Math.round((ire / 100) * 255);
      const vf = mode === 'red'
        ? `lutrgb=r='if(gte(val\\,${th})\\,255\\,val)':g='if(gte(val\\,${th})\\,0\\,val)':b='if(gte(val\\,${th})\\,0\\,val)'`
        : `lut=y='if(gte(val\\,${th})\\,255\\,val)'`;
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'zebra' });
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
    presets: freezeToolPresets([
      {
        label: 'Shadow Lift (+0.7 EV)',
        description:
          'Gentle +0.7 EV exposure lift with 1.15 shadow-recovery gamma and 1.04 contrast for mildly underexposed indoor clips.',
        values: { ev: 0.7, gamma: 1.15, contrast: 1.04, crf: 20 },
      },
      {
        label: 'Low-Light Rescue (+1.5 EV)',
        description:
          'Deep +1.5 EV low-light exposure rescue with 1.35 lifted shadow gamma and 1.08 midtone contrast at CRF 19.',
        values: { ev: 1.5, gamma: 1.35, contrast: 1.08, crf: 19 },
      },
      {
        label: 'Highlight Tame (-0.8 EV)',
        description:
          'Pulls back overexposed highlights by -0.8 EV with grounded 0.92 deep-shadow gamma and 1.05 crisp contrast at CRF 19.',
        values: { ev: -0.8, gamma: 0.92, contrast: 1.05, crf: 19 },
      },
      {
        label: 'Balanced Daylight (+0.3 EV)',
        description:
          'Subtle +0.3 EV daylight exposure polish with natural 1.05 gamma and near-lossless CRF 18 broadcast-clean contrast.',
        values: { ev: 0.3, gamma: 1.05, contrast: 1.02, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const ev = clampNum(p.ev, 0.5, -2.5, 2.5, 1);
      const gamma = clampNum(p.gamma, 1.05, 0.5, 2.0, 2);
      const contrast = clampNum(p.contrast, 1.0, 0.7, 1.5, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const evKey = ev < -0.2 ? 'tame' : ev <= 0.8 ? 'balanced' : 'rescue';
      const gammaKey = gamma < 0.98 ? 'deep' : gamma <= 1.18 ? 'natural' : 'lifted';
      const evLabel = EXPOSURE_FIX_EV_LABELS.get(evKey) ?? 'Balanced Exposure';
      const gammaLabel = EXPOSURE_FIX_GAMMA_LABELS.get(gammaKey) ?? 'Natural Gamma';
      const evStr = ev >= 0 ? `+${ev.toFixed(1)}` : ev.toFixed(1);
      return `Exposure Fix · ${evLabel} (${evStr} EV) · ${gammaLabel} (Gamma ${gamma}, Contrast ${contrast}) · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `brightness(${Math.max(0.2, 1 + clampNum(p.ev, 0.5, -2.5, 2.5, 1) * 0.22).toFixed(2)}) contrast(${clampNum(p.contrast, 1.0, 0.7, 1.5, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const ev = clampNum(p.ev, 0.5, -2.5, 2.5, 2);
      const gamma = clampNum(p.gamma, 1.05, 0.5, 2.0, 2);
      const contrast = clampNum(p.contrast, 1.0, 0.7, 1.5, 2);
      const b = (ev * 0.08).toFixed(3);
      return buildVideoFilterArgs(withEvenDimensions(`eq=brightness=${b}:gamma=${gamma}:contrast=${contrast}`), p, ext, { prefix: 'exposure' });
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
    presets: freezeToolPresets([
      {
        label: 'Gold & Indigo',
        description:
          'Warm golden highlights paired with deep indigo shadows and gentle saturation lift for dramatic cinema contrast.',
        values: { highlightWarmth: 0.22, shadowCool: 0.2, saturation: 1.08, crf: 20 },
      },
      {
        label: 'Mint & Peach',
        description:
          'Soft peach highlights balanced with cool mint shadows and vibrant 1.12 saturation for stylized editorial visuals.',
        values: { highlightWarmth: 0.14, shadowCool: 0.12, saturation: 1.12, crf: 20 },
      },
      {
        label: 'Reverse Cool/Warm',
        description:
          'Inverted cool cyan highlights with warm amber shadows at neutral saturation for sci-fi and twilight grading.',
        values: { highlightWarmth: -0.18, shadowCool: -0.15, saturation: 1.0, crf: 19 },
      },
      {
        label: 'Subtle Editorial Split',
        description:
          'Restrained warm-highlight and cool-shadow separation at CRF 18 for polished documentary and commercial delivery.',
        values: { highlightWarmth: 0.1, shadowCool: 0.1, saturation: 1.04, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const hw = clampNum(p.highlightWarmth, 0.18, -0.4, 0.4, 2);
      const sc = clampNum(p.shadowCool, 0.16, -0.4, 0.4, 2);
      const sat = clampNum(p.saturation, 1.05, 0.5, 1.6, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const hiKey = hw > 0.02 ? 'warm' : hw < -0.02 ? 'cool' : 'neutral';
      const shKey = sc > 0.02 ? 'cool' : sc < -0.02 ? 'warm' : 'neutral';
      const hiLabel = SPLIT_TONE_HIGHLIGHT_LABELS.get(hiKey) ?? 'Warm Highlights';
      const shLabel = SPLIT_TONE_SHADOW_LABELS.get(shKey) ?? 'Cool Shadows';
      const hwStr = hw >= 0 ? `+${hw.toFixed(2)}` : hw.toFixed(2);
      const scStr = sc >= 0 ? `+${sc.toFixed(2)}` : sc.toFixed(2);
      return `Split Toning · ${hiLabel} (${hwStr}) · ${shLabel} (${scStr}) · Sat ${sat} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const hw = clampNum(p.highlightWarmth, 0.18, -0.4, 0.4, 2);
      const sc = clampNum(p.shadowCool, 0.16, -0.4, 0.4, 2);
      const sat = clampNum(p.saturation, 1.05, 0.5, 1.6, 2);
      const vf = withEvenDimensions(`colorbalance=rh=${hw.toFixed(2)}:bh=${(-hw).toFixed(2)}:rs=${(-sc).toFixed(2)}:bs=${sc.toFixed(2)},eq=saturation=${sat}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'split_tone' });
    },
  },
};

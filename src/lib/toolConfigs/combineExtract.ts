import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import {
  buildDrawtextFilter,
  ensureEven,
  parseFFmpegMetadataLogs,
  parseSilenceDetectLogs,
} from '@/lib/ffmpegHelpers';
import { sanitizeNumber } from '@/lib/ffmpegSanitize';
import {
  buildVideoFilterArgs,
  OUTPUT_FORMAT_PARAM,
  POSITION_SELECT_OPTIONS,
  positionToXY,
  QUALITY_CRF_PARAM,
} from './shared';

const ALLOWED_SPLIT_FILTERS = new Set([
  'eq=saturation=0:contrast=1.2',
  'colorbalance=rs=-0.1:bs=0.14:rh=0.18:bh=-0.12',
  'negate',
  'gblur=sigma=8',
  'edgedetect=mode=colormix',
]);

const ALLOWED_BLEND_MODES = new Set(['screen', 'multiply', 'overlay', 'addition', 'difference']);
const ALLOWED_HIST_MODES = new Set(['stack', 'parade', 'overlay']);

const SPLIT_FILTER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['eq=saturation=0:contrast=1.2', 'Black & White'],
  ['colorbalance=rs=-0.1:bs=0.14:rh=0.18:bh=-0.12', 'Cinema Warm Grade'],
  ['negate', 'Negative / Invert'],
  ['gblur=sigma=8', 'Gaussian Blur'],
  ['edgedetect=mode=colormix', 'Edge Detect'],
]);

const BLEND_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['screen', 'Screen (Light Leaks / Glow)'],
  ['multiply', 'Multiply (Darken / Texture)'],
  ['overlay', 'Overlay (Contrast Blend)'],
  ['addition', 'Addition (Brighten)'],
  ['difference', 'Difference (Abstract)'],
]);

const BITRATE_PLATFORM_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['youtube-1080', 'YouTube 1080p (8,000 kbps)'],
  ['tiktok', 'TikTok / Reels (5,000 kbps)'],
  ['web', 'Web Streaming (2,500 kbps)'],
]);

const BITRATE_UNIT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['kbps', 'kbps'],
  ['mbps', 'Mbps'],
]);

const HIST_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['stack', 'Stacked RGB Channels'],
  ['parade', 'Parade Side-by-Side'],
  ['overlay', 'Overlaid RGB'],
]);

const HIST_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['overlay', 'Corner Overlay'],
  ['fullscreen', 'Full-Screen Scope'],
]);

const PIP_POSITION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['bottom-right', 'Bottom Right'],
  ['bottom-left', 'Bottom Left'],
  ['top-right', 'Top Right'],
  ['top-left', 'Top Left'],
]);

const SIDE_BY_SIDE_HEIGHT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['480', '480p Fast'],
  ['720', '720p HD'],
  ['1080', '1080p Full HD'],
]);

const STACK_VERTICAL_WIDTH_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['720', '720px Fast Vertical'],
  ['1080', '1080px Full HD Vertical'],
  ['1280', '1280px Widescreen'],
]);

const GRID_2X2_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['640x360', 'HD 16:9 Quad'],
  ['960x540', 'Full HD 16:9 Quad'],
  ['540x540', 'Square Social 2×2'],
  ['360x640', 'Vertical Reels Quad'],
]);

const GRID_3X3_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['426x240', '720p 16:9 Wall'],
  ['640x360', '1080p Full HD Wall'],
  ['360x360', 'Square Social 3×3'],
  ['240x426', 'Vertical Reels Wall'],
]);

const CROSS_DISSOLVE_PACE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['fast', 'Quick Cut Dissolve'],
  ['cinema', 'Cinema Standard'],
  ['dreamy', 'Dreamy Slow Blend'],
  ['epic', 'Long Title Dissolve'],
]);

const THUMBNAIL_GRID_LAYOUT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['4x3', 'Standard 4×3 Sheet'],
  ['3x3', 'Square 3×3 Preview'],
  ['5x4', 'Detailed 5×4 Overview'],
  ['6x4', 'Archive 6×4 High-Density'],
]);

const FRAME_COUNT_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['analyze', 'Analyze Frame Count & FPS'],
  ['burn', 'Burn Frame Counter'],
]);

const FRAME_COUNT_POSITION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['bottom-center', 'Bottom Center'],
  ['top-center', 'Top Center'],
  ['center', 'Center'],
  ['top-left', 'Top Left'],
  ['top-right', 'Top Right'],
  ['bottom-left', 'Bottom Left'],
  ['bottom-right', 'Bottom Right'],
]);

const FRAME_EXTRACT_FORMAT_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['png', 'PNG (Lossless)'],
  ['jpg', 'JPEG (Compact)'],
]);

const FIRST_FRAME_WIDTH_LABELS: ReadonlyMap<number, string> = new Map<number, string>([
  [0, 'Original Resolution'],
  [1920, 'Full HD 1920px'],
  [1280, 'HD Thumbnail 1280px'],
  [640, 'Web Preview 640px'],
]);

const LAST_FRAME_OFFSET_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['final', 'Final Frame'],
  ['clean', 'Clean Tail'],
  ['pre-fade', 'Pre-Fade Safety'],
  ['endcard', 'End-Card Capture'],
]);

const FRAME_AT_TIME_CUE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['opening', 'Opening Still'],
  ['intro', 'Intro Hook'],
  ['mid', 'Mid-Clip Preview'],
  ['chapter', 'Chapter Cue'],
]);

const EVERY_NTH_CADENCE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['dense', 'Dense Motion Study'],
  ['storyboard', 'Standard Storyboard'],
  ['social', 'Compact Social Pack'],
  ['overview', 'Fast Overview ZIP'],
]);

const DURATION_INFO_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['analyze', 'Structured Stream Report'],
  ['burn', 'Timecode Burn-In'],
]);

const SILENCE_DETECT_PROFILE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['jumpcut', 'Fast Jump-Cut'],
  ['strict', 'Strict Podcast'],
  ['standard', 'Standard Speech'],
  ['deadair', 'Dead Air Only'],
]);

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

export const COMBINE_EXTRACT_CONFIGS: Record<string, FilterToolConfig> = {
  // ==================== COMBINE & LAYOUT ====================
  PipTool: {
    id: 'pip',
    title: 'Picture in Picture (PiP)',
    description: 'Overlay a second video clip in any corner of your main video with size, margin, and border controls.',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Overlay / Inset Video Clip',
      description: 'Upload a second video clip to place inside the main video.',
      accept: 'video/*',
      minExtra: 1,
      maxExtra: 1,
    },
    params: [
      { id: 'position', label: 'Inset Corner', type: 'select', defaultValue: 'bottom-right', options: [
        { label: 'Bottom Right', value: 'bottom-right' },
        { label: 'Bottom Left', value: 'bottom-left' },
        { label: 'Top Right', value: 'top-right' },
        { label: 'Top Left', value: 'top-left' },
      ] },
      { id: 'scale', label: 'Inset Size (% of Main Width)', type: 'slider', defaultValue: 30, min: 15, max: 55, step: 5, unit: '%' },
      { id: 'margin', label: 'Edge Margin', type: 'slider', defaultValue: 24, min: 0, max: 100, step: 4, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Podcast Corner (BR 30%)',
        description: 'Classic bottom-right speaker webcam inset at 30% width with 24px margin',
        values: { position: 'bottom-right', scale: 30, margin: 24, crf: 20 },
      },
      {
        label: 'Gaming Facecam (TL 25%)',
        description: 'Compact top-left facecam overlay keeping bottom HUD unobstructed',
        values: { position: 'top-left', scale: 25, margin: 16, crf: 20 },
      },
      {
        label: 'Reaction Large (BL 40%)',
        description: 'Larger bottom-left reaction inset at 40% width for commentary videos',
        values: { position: 'bottom-left', scale: 40, margin: 20, crf: 20 },
      },
      {
        label: 'Tutorial Presenter (TR 35%)',
        description: 'Top-right presenter inset with generous 32px safe margin',
        values: { position: 'top-right', scale: 35, margin: 32, crf: 18 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const posLabel = PIP_POSITION_LABELS.get(String(p.position)) ?? 'Bottom Right';
      const scalePct = Math.round(sanitizeNumber(p.scale, 30, 15, 55));
      const marginPx = Math.round(sanitizeNumber(p.margin, 24, 0, 100));
      const clipStatus = (ctx?.extraVideoCount || 0) > 0 ? '2 Clips Ready' : 'Waiting for Inset Clip';
      return `PiP · ${posLabel} · ${scalePct}% Width · ${marginPx}px Margin · ${clipStatus}`;
    },
    buildArgs: (p, ext, ctx) => {
      const m = Math.round(sanitizeNumber(p.margin, 24, 0, 100));
      const frac = sanitizeNumber(p.scale, 30, 15, 55) / 100;
      const pipW = ensureEven(Math.round((ctx?.width || 1280) * frac), 120);
      const posMap: Record<string, string> = {
        'top-left': `${m}:${m}`,
        'top-right': `W-w-${m}:${m}`,
        'bottom-left': `${m}:H-h-${m}`,
        'bottom-right': `W-w-${m}:H-h-${m}`,
      };
      const xy = posMap[String(p.position)] || posMap['bottom-right'];
      const secondInput = ctx?.extraVideoNames?.[0] || 'input_1';
      const fc = `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,setpts=PTS-STARTPTS[base];[1:v]scale=${pipW}:-2,setsar=1,setpts=PTS-STARTPTS[pip];[base][pip]overlay=${xy}:shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { extraInputs: [secondInput], filterComplex: true, prefix: 'pip' });
    },
  },

  SideBySideTool: {
    id: 'side-by-side',
    title: 'Side by Side Comparison',
    description: 'Place two videos side-by-side horizontally with matched height and aspect ratio.',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Right-Side Video Clip',
      description: 'Add a 2nd video for the right pane (or leave empty to compare the primary clip against itself).',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'height', label: 'Row Height', type: 'select', defaultValue: '720', options: [
        { label: '480p (Fast)', value: '480' },
        { label: '720p HD', value: '720' },
        { label: '1080p Full HD', value: '1080' },
      ] },
      { id: 'mirrorRight', label: 'Flip Right Clip Horizontally', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'HD Comparison (720p)',
        description: 'Balanced 720p HD side-by-side comparison for web and review',
        values: { height: '720', mirrorRight: false, crf: 20 },
      },
      {
        label: 'Full HD Master (1080p)',
        description: 'Crisp 1080p Full HD side-by-side master for color and VFX inspection',
        values: { height: '1080', mirrorRight: false, crf: 18 },
      },
      {
        label: 'Mirrored Symmetry (720p)',
        description: 'Horizontally flips the right clip for mirrored dance or symmetry edits',
        values: { height: '720', mirrorRight: true, crf: 20 },
      },
      {
        label: 'Fast Preview (480p)',
        description: 'Lightweight 480p draft export for quick side-by-side checks',
        values: { height: '480', mirrorRight: false, crf: 24 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const heightLabel = SIDE_BY_SIDE_HEIGHT_LABELS.get(String(p.height)) ?? '720p HD';
      const mirrorLabel = p.mirrorRight ? 'Right Mirrored' : 'Standard Orientation';
      const pairLabel = (ctx?.extraVideoCount || 0) > 0 ? '2-Clip Pair' : 'Self-Compare';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 36));
      return `Side by Side · ${heightLabel} · ${mirrorLabel} · ${pairLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const h = ensureEven(sanitizeNumber(p.height, 720, 240, 1080), 240);
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && ctx?.extraVideoNames?.[0];
      const extraInputs = hasSecond ? [ctx!.extraVideoNames![0]] : undefined;
      const rightSrc = hasSecond ? '[1:v]' : '[0:v]';
      const flip = p.mirrorRight ? ',hflip' : '';
      const fc = `[0:v]scale=-2:${h},setsar=1,setpts=PTS-STARTPTS[left];${rightSrc}scale=-2:${h}${flip},setsar=1,setpts=PTS-STARTPTS[right];[left][right]hstack=inputs=2:shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { extraInputs, filterComplex: true, prefix: 'side_by_side' });
    },
  },

  StackVerticalTool: {
    id: 'stack-vertical',
    title: 'Stack Vertical (Top / Bottom)',
    description: 'Stack two videos vertically (great for split-screen reaction & TikTok vertical layouts).',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Bottom Video Clip',
      description: 'Add a 2nd video for the bottom half (or leave empty to stack the primary clip).',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'width', label: 'Column Width', type: 'select', defaultValue: '720', options: [
        { label: '720px (Fast Vertical)', value: '720' },
        { label: '1080px (Full HD Vertical)', value: '1080' },
        { label: '1280px (Widescreen)', value: '1280' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'TikTok / Reels Split (720px)',
        description: 'Fast 720px vertical split-screen stack tuned for short-form social feeds',
        values: { width: '720', crf: 20 },
      },
      {
        label: 'Full HD Vertical (1080px)',
        description: 'Crisp 1080px Full HD vertical stack for reaction and tutorial masters',
        values: { width: '1080', crf: 18 },
      },
      {
        label: 'Widescreen Stack (1280px)',
        description: 'Wide 1280px top/bottom comparison layout for desktop playback',
        values: { width: '1280', crf: 20 },
      },
      {
        label: 'Fast Draft Stack (720px)',
        description: 'Lightweight 720px draft export for quick vertical framing previews',
        values: { width: '720', crf: 26 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const widthLabel = STACK_VERTICAL_WIDTH_LABELS.get(String(p.width)) ?? '720px Fast Vertical';
      const pairLabel = (ctx?.extraVideoCount || 0) > 0 ? '2-Clip Stack' : 'Self-Stack';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 36));
      return `Stack Vertical · ${widthLabel} · ${pairLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const w = ensureEven(sanitizeNumber(p.width, 720, 240, 1920), 240);
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && ctx?.extraVideoNames?.[0];
      const extraInputs = hasSecond ? [ctx!.extraVideoNames![0]] : undefined;
      const botSrc = hasSecond ? '[1:v]' : '[0:v]';
      const fc = `[0:v]scale=${w}:-2,setsar=1,setpts=PTS-STARTPTS[top];${botSrc}scale=${w}:-2,setsar=1,setpts=PTS-STARTPTS[bottom];[top][bottom]vstack=inputs=2:shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { extraInputs, filterComplex: true, prefix: 'stacked_vertical' });
    },
  },

  Grid2x2Tool: {
    id: 'grid-2x2',
    title: '2×2 Video Grid',
    description: 'Compose up to 4 separate videos into a synchronized 2×2 mosaic grid.',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Additional Grid Clips (up to 3 more)',
      description: 'Add up to 3 additional videos to fill all 4 quadrants. Any unfilled quadrant repeats Clip 1.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 3,
    },
    params: [
      { id: 'cellWidth', label: 'Cell Width', type: 'number', defaultValue: 640, min: 160, max: 1920, step: 2, unit: 'px' },
      { id: 'cellHeight', label: 'Cell Height', type: 'number', defaultValue: 360, min: 120, max: 1080, step: 2, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'HD 16:9 Quad (640×360)',
        description: 'Balanced 1280×720 output mosaic with four 16:9 HD cells',
        values: { cellWidth: 640, cellHeight: 360, crf: 20 },
      },
      {
        label: 'Full HD 16:9 Quad (960×540)',
        description: 'Sharp 1920×1080 Full HD 2×2 multicam mosaic master',
        values: { cellWidth: 960, cellHeight: 540, crf: 18 },
      },
      {
        label: 'Square Social 2×2 (540×540)',
        description: '1080×1080 square social collage with four equal square tiles',
        values: { cellWidth: 540, cellHeight: 540, crf: 20 },
      },
      {
        label: 'Vertical Reels Quad (360×640)',
        description: '720×1280 vertical quad-split layout for mobile feeds',
        values: { cellWidth: 360, cellHeight: 640, crf: 20 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const cw = ensureEven(sanitizeNumber(p.cellWidth, 640, 160, 1920), 160);
      const ch = ensureEven(sanitizeNumber(p.cellHeight, 360, 120, 1080), 120);
      const layoutLabel = GRID_2X2_LAYOUT_LABELS.get(`${cw}x${ch}`) ?? 'Custom Mosaic';
      const clipCount = Math.min(4, 1 + Math.max(0, ctx?.extraVideoCount || 0));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 36));
      return `2×2 Grid · ${layoutLabel} (${cw * 2}×${ch * 2}) · ${clipCount}/4 Clips · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const cw = ensureEven(sanitizeNumber(p.cellWidth, 640, 160, 1920), 160);
      const ch = ensureEven(sanitizeNumber(p.cellHeight, 360, 120, 1080), 120);
      const extras = ctx?.extraVideoNames || [];
      const scale = `scale=${cw}:${ch}:force_original_aspect_ratio=decrease,pad=${cw}:${ch}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,setpts=PTS-STARTPTS`;
      const s0 = '[0:v]';
      const s1 = extras[0] ? '[1:v]' : '[0:v]';
      const s2 = extras[1] ? '[2:v]' : '[0:v]';
      const s3 = extras[2] ? '[3:v]' : '[0:v]';
      const fc = `${s0}${scale}[v0];${s1}${scale}[v1];${s2}${scale}[v2];${s3}${scale}[v3];[v0][v1]hstack=inputs=2:shortest=1[top];[v2][v3]hstack=inputs=2:shortest=1[bot];[top][bot]vstack=inputs=2:shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, {
        extraInputs: extras.length > 0 ? extras : undefined,
        filterComplex: true,
        prefix: 'grid_2x2',
      });
    },
  },

  Grid3x3Tool: {
    id: 'grid-3x3',
    title: '3×3 Video Grid',
    description: 'Compose up to 9 video clips into a 3×3 Brady-Bunch / video-wall mosaic.',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Additional Grid Clips (up to 8 more)',
      description: 'Add up to 8 additional clips to populate the 3×3 grid. Unfilled tiles cycle through uploaded clips.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 8,
    },
    params: [
      { id: 'cellWidth', label: 'Tile Width', type: 'number', defaultValue: 426, min: 120, max: 960, step: 2, unit: 'px' },
      { id: 'cellHeight', label: 'Tile Height', type: 'number', defaultValue: 240, min: 90, max: 540, step: 2, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '720p 16:9 Wall (1278×720)',
        description: 'Balanced 3×3 widescreen mosaic with 426×240 tiles for fast browser rendering',
        values: { cellWidth: 426, cellHeight: 240, crf: 22 },
      },
      {
        label: '1080p Full HD Wall (1920×1080)',
        description: 'Crisp Full HD 9-tile showcase with 640×360 tiles at high visual fidelity',
        values: { cellWidth: 640, cellHeight: 360, crf: 18 },
      },
      {
        label: 'Square Social 3×3 (1080×1080)',
        description: '1:1 Instagram and feed mosaic with 360×360 square video tiles',
        values: { cellWidth: 360, cellHeight: 360, crf: 20 },
      },
      {
        label: 'Vertical Reels Wall (720×1278)',
        description: '9:16 portrait 3×3 grid built for TikTok, Shorts, and Reels collages',
        values: { cellWidth: 240, cellHeight: 426, crf: 20 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const cw = ensureEven(sanitizeNumber(p.cellWidth, 426, 120, 960), 120);
      const ch = ensureEven(sanitizeNumber(p.cellHeight, 240, 90, 540), 90);
      const layoutLabel = GRID_3X3_LAYOUT_LABELS.get(`${cw}x${ch}`) ?? 'Custom 3×3 Wall';
      const totalClips = 1 + (ctx?.extraVideoCount || 0);
      const clipLabel = totalClips > 1 ? `${totalClips}-Clip Mosaic` : '1-Clip Tiled Wall';
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      return `3×3 Grid · ${layoutLabel} · ${cw * 3}×${ch * 3} · ${clipLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const cw = ensureEven(sanitizeNumber(p.cellWidth, 426, 120, 960), 120);
      const ch = ensureEven(sanitizeNumber(p.cellHeight, 240, 90, 540), 90);
      const extras = ctx?.extraVideoNames || [];
      const totalInputs = 1 + extras.length;
      const scale = `scale=${cw}:${ch}:force_original_aspect_ratio=decrease,pad=${cw}:${ch}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,setpts=PTS-STARTPTS`;
      const parts: string[] = [];
      for (let i = 0; i < 9; i++) {
        const idx = i % totalInputs;
        parts.push(`[${idx}:v]${scale}[v${i}]`);
      }
      parts.push('[v0][v1][v2]hstack=inputs=3:shortest=1[r0]');
      parts.push('[v3][v4][v5]hstack=inputs=3:shortest=1[r1]');
      parts.push('[v6][v7][v8]hstack=inputs=3:shortest=1[r2]');
      parts.push('[r0][r1][r2]vstack=inputs=3:shortest=1');
      return buildVideoFilterArgs(parts.join(';'), p, ext, {
        extraInputs: extras.length > 0 ? extras : undefined,
        filterComplex: true,
        prefix: 'grid_3x3',
      });
    },
  },

  SplitScreenTool: {
    id: 'split-screen',
    title: 'Before / After Split Screen',
    description: 'Compare original video on the left against a filtered version on the right side-by-side.',
    params: [
      { id: 'filter', label: 'Right-Side Filter', type: 'select', defaultValue: 'eq=saturation=0:contrast=1.2', options: [
        { label: 'Black & White', value: 'eq=saturation=0:contrast=1.2' },
        { label: 'Cinema Warm Grade', value: 'colorbalance=rs=-0.1:bs=0.14:rh=0.18:bh=-0.12' },
        { label: 'Negative / Invert', value: 'negate' },
        { label: 'Gaussian Blur', value: 'gblur=sigma=8' },
        { label: 'Edge Detect', value: 'edgedetect=mode=colormix' },
      ] },
      { id: 'divider', label: 'Include White Center Divider', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'B&W Comparison',
        description: 'Classic left original vs. right high-contrast monochrome with center divider',
        values: { filter: 'eq=saturation=0:contrast=1.2', divider: true },
      },
      {
        label: 'Cinema Warm Grade',
        description: 'Side-by-side color-grade preview with warm highlights and cool shadows',
        values: { filter: 'colorbalance=rs=-0.1:bs=0.14:rh=0.18:bh=-0.12', divider: true },
      },
      {
        label: 'Gaussian Blur Split',
        description: 'Sharp original vs. soft Gaussian blur comparison',
        values: { filter: 'gblur=sigma=8', divider: true },
      },
      {
        label: 'Edge Detect Clean',
        description: 'Stylized color-mix edge detect comparison without center divider line',
        values: { filter: 'edgedetect=mode=colormix', divider: false },
      },
    ]),
    getLiveStatus: (p) => {
      const rawFilter = String(p.filter ?? '');
      const filterKey = ALLOWED_SPLIT_FILTERS.has(rawFilter)
        ? rawFilter
        : 'eq=saturation=0:contrast=1.2';
      const filterLabel = SPLIT_FILTER_LABELS.get(filterKey) ?? 'Black & White';
      const dividerLabel = p.divider ? 'White Divider On' : 'No Divider';
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      return `Split Screen · ${filterLabel} · ${dividerLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const rightFilter = ALLOWED_SPLIT_FILTERS.has(String(p.filter))
        ? String(p.filter)
        : 'eq=saturation=0:contrast=1.2';
      const div = p.divider ? ',drawbox=x=iw/2-2:y=0:w=4:h=ih:color=white:t=fill' : '';
      const fc = `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,split[l][r];[l]crop=iw/2:ih:0:0[left];[r]crop=iw/2:ih:iw/2:0,${rightFilter}[right];[left][right]hstack${div}`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'split_screen' });
    },
  },

  OverlayBlendTool: {
    id: 'overlay-blend',
    title: 'Overlay Blend Modes',
    description: 'Composite two videos together using Multiply, Screen, Overlay, Addition, or Difference blend modes.',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Top Blend Layer Video',
      description: 'Add a 2nd video (e.g., light leaks, bokeh, smoke) to blend over Clip 1.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'mode', label: 'Blend Mode', type: 'select', defaultValue: 'screen', options: [
        { label: 'Screen (Light Leaks / Glow)', value: 'screen' },
        { label: 'Multiply (Darken / Texture)', value: 'multiply' },
        { label: 'Overlay (Contrast Blend)', value: 'overlay' },
        { label: 'Addition (Brighten)', value: 'addition' },
        { label: 'Difference (Abstract)', value: 'difference' },
      ] },
      { id: 'opacity', label: 'Blend Opacity', type: 'slider', defaultValue: 0.65, min: 0.1, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Light Leaks (Screen)',
        description: 'Brightens highlights for atmospheric light leaks, flares, and bokeh overlays',
        values: { mode: 'screen', opacity: 0.65 },
      },
      {
        label: 'Texture Darken (Multiply)',
        description: 'Deepens midtones and shadows for film grain, vignette, and paper textures',
        values: { mode: 'multiply', opacity: 0.75 },
      },
      {
        label: 'Punchy Contrast (Overlay)',
        description: 'Boosts contrast while blending two video textures smoothly',
        values: { mode: 'overlay', opacity: 0.55 },
      },
      {
        label: 'Psychedelic Glitch (Difference)',
        description: 'High-contrast inverted abstract blend for experimental retro visuals',
        values: { mode: 'difference', opacity: 0.85 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const rawMode = String(p.mode ?? '');
      const modeKey = ALLOWED_BLEND_MODES.has(rawMode) ? rawMode : 'screen';
      const modeLabel = BLEND_MODE_LABELS.get(modeKey) ?? 'Screen (Light Leaks / Glow)';
      const opacityPct = Math.round(sanitizeNumber(p.opacity, 0.65, 0.1, 1) * 100);
      const layerLabel = (ctx?.extraVideoCount || 0) > 0 ? '2-Layer Composite' : 'Self-Blend Pass';
      return `Overlay Blend · ${modeLabel} · ${opacityPct}% Opacity · ${layerLabel}`;
    },
    buildArgs: (p, ext, ctx) => {
      const w = ensureEven(ctx?.width || 1280, 64);
      const h = ensureEven(ctx?.height || 720, 64);
      const mode = ALLOWED_BLEND_MODES.has(String(p.mode)) ? String(p.mode) : 'screen';
      const opacity = sanitizeNumber(p.opacity, 0.65, 0.1, 1);
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && ctx?.extraVideoNames?.[0];
      const extraInputs = hasSecond ? [ctx!.extraVideoNames![0]] : undefined;
      const topSrc = hasSecond ? '[1:v]' : '[0:v]';
      const fc = `[0:v]scale=${w}:${h},setsar=1,setpts=PTS-STARTPTS,format=gbrp[a];${topSrc}scale=${w}:${h},setsar=1,setpts=PTS-STARTPTS,format=gbrp[b];[a][b]blend=all_mode=${mode}:all_opacity=${opacity}:shortest=1,format=yuv420p`;
      return buildVideoFilterArgs(fc, p, ext, { extraInputs, filterComplex: true, prefix: 'blended' });
    },
  },

  CrossDissolveTool: {
    id: 'cross-dissolve',
    title: 'Cross Dissolve',
    description: 'Smoothly dissolve between two video clips using FFmpeg xfade (or create a soft dissolve intro on 1 clip).',
    badge: 'Multi-Video',
    multiInput: {
      label: 'Second Video Clip',
      description: 'Add a 2nd clip to cross-dissolve seamlessly from Clip 1 into Clip 2.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'duration', label: 'Dissolve Duration', type: 'slider', defaultValue: 1.5, min: 0.3, max: 5, step: 0.1, unit: 's' },
      { id: 'offset', label: 'Dissolve Start (Clip 1)', type: 'number', defaultValue: 3, min: 0.2, max: 3600, step: 0.1, unit: 's' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick Cut Dissolve (0.6s)',
        description: 'Snappy 0.6-second cross-dissolve for fast-paced edits and montages',
        values: { duration: 0.6, offset: 2.5, crf: 20 },
      },
      {
        label: 'Cinema Standard (1.5s)',
        description: 'Classic 1.5-second narrative dissolve between scenes',
        values: { duration: 1.5, offset: 3, crf: 20 },
      },
      {
        label: 'Dreamy Slow Blend (2.8s)',
        description: 'Extended 2.8-second atmospheric blend for travel reels and B-roll',
        values: { duration: 2.8, offset: 4, crf: 18 },
      },
      {
        label: 'Long Title Dissolve (4.0s)',
        description: 'Smooth 4.0-second cinematic dissolve ideal for openings and credits',
        values: { duration: 4, offset: 5, crf: 18 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const d = sanitizeNumber(p.duration, 1.5, 0.3, 5);
      const offset = sanitizeNumber(p.offset, 3, 0.2, 3600);
      const paceKey = d <= 0.8 ? 'fast' : d <= 2.0 ? 'cinema' : d <= 3.4 ? 'dreamy' : 'epic';
      const paceLabel = CROSS_DISSOLVE_PACE_LABELS.get(paceKey) ?? 'Cinema Standard';
      const hasSecond = (ctx?.extraVideoCount || 0) > 0;
      const modeLabel = hasSecond ? `2-Clip xfade @ ${offset.toFixed(1)}s` : '1-Clip Fade-In Intro';
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      return `Cross Dissolve · ${paceLabel} · ${d.toFixed(1)}s · ${modeLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const d = sanitizeNumber(p.duration, 1.5, 0.3, 5);
      const w = ensureEven(ctx?.width || 1280, 320);
      const h = ensureEven(ctx?.height || 720, 240);
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && ctx?.extraVideoNames?.[0];
      const scale = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,setpts=PTS-STARTPTS,format=yuv420p`;
      if (hasSecond) {
        const offset = sanitizeNumber(p.offset, 3, 0.2, 3600);
        const fc = `[0:v]${scale}[v0];[1:v]${scale}[v1];[v0][v1]xfade=transition=dissolve:duration=${d}:offset=${offset}[v]`;
        const res = buildVideoFilterArgs(fc, { ...p, keepAudio: false }, ext, {
          extraInputs: [ctx!.extraVideoNames![0]],
          filterComplex: true,
          prefix: 'cross_dissolve',
        });
        const idx = res.args.indexOf('-c:v');
        if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]');
        return res;
      }
      const fc = `color=c=black:s=${w}x${h}:r=30:d=${(d + 0.1).toFixed(2)},setsar=1,format=yuv420p[bg];[0:v]${scale}[v0];[bg][v0]xfade=transition=dissolve:duration=${d}:offset=0.05[v]`;
      const res = buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'cross_dissolve' });
      const idx = res.args.indexOf('-c:v');
      if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]', '-map', '0:a?');
      return res;
    },
  },

  // ==================== EXTRACT & ANALYZE ====================
  ThumbnailGridTool: {
    id: 'thumbnail-grid',
    title: 'Thumbnail Contact Sheet',
    description: 'Generate an evenly-spaced contact sheet PNG grid of frames across your entire video.',
    params: [
      { id: 'cols', label: 'Columns', type: 'slider', defaultValue: 4, min: 2, max: 8, step: 1 },
      { id: 'rows', label: 'Rows', type: 'slider', defaultValue: 3, min: 2, max: 8, step: 1 },
      { id: 'tileWidth', label: 'Tile Width', type: 'slider', defaultValue: 320, min: 160, max: 640, step: 32, unit: 'px' },
      { id: 'padding', label: 'Tile Gap', type: 'slider', defaultValue: 4, min: 0, max: 16, step: 2, unit: 'px' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Standard 4×3 Sheet (12 Frames)',
        description: 'Classic 12-frame 4×3 storyboard contact sheet with 320px tiles',
        values: { cols: 4, rows: 3, tileWidth: 320, padding: 4 },
      },
      {
        label: 'Square 3×3 Preview (9 Frames)',
        description: 'Compact 9-frame 3×3 preview grid with larger 384px tiles and 6px gap',
        values: { cols: 3, rows: 3, tileWidth: 384, padding: 6 },
      },
      {
        label: 'Detailed 5×4 Overview (20 Frames)',
        description: '20-frame editorial review sheet ideal for longer clips and dailies',
        values: { cols: 5, rows: 4, tileWidth: 256, padding: 4 },
      },
      {
        label: 'Archive 6×4 High-Density (24 Frames)',
        description: 'High-density 24-frame archive sheet with tight 2px gaps',
        values: { cols: 6, rows: 4, tileWidth: 224, padding: 2 },
      },
    ]),
    getLiveStatus: (p) => {
      const cols = Math.round(sanitizeNumber(p.cols, 4, 2, 8));
      const rows = Math.round(sanitizeNumber(p.rows, 3, 2, 8));
      const total = cols * rows;
      const layoutLabel = THUMBNAIL_GRID_LAYOUT_LABELS.get(`${cols}x${rows}`) ?? 'Custom Grid';
      const tw = ensureEven(sanitizeNumber(p.tileWidth, 320, 160, 640), 160);
      const pad = Math.round(sanitizeNumber(p.padding, 4, 0, 16));
      return `Contact Sheet · ${layoutLabel} (${cols}×${rows}, ${total} frames) · ${tw}px tiles · ${pad}px gap`;
    },
    buildArgs: (p, _ext, ctx) => {
      const cols = Math.round(sanitizeNumber(p.cols, 4, 2, 8));
      const rows = Math.round(sanitizeNumber(p.rows, 3, 2, 8));
      const total = cols * rows;
      const dur = Math.max(1, ctx?.duration || 10);
      const fpsVal = Math.max(0.05, total / dur).toFixed(4);
      const tw = ensureEven(sanitizeNumber(p.tileWidth, 320, 160, 640), 160);
      const pad = Math.round(sanitizeNumber(p.padding, 4, 0, 16));
      return {
        args: ['-i', 'input', '-vf', `fps=${fpsVal},scale=${tw}:-2,tile=${cols}x${rows}:padding=${pad}:margin=${pad}`, '-frames:v', '1', '-y', 'contact_sheet.png'],
        outputFileName: 'contact_sheet.png',
      };
    },
  },

  FrameCountTool: {
    id: 'frame-count',
    title: 'Frame Count & Counter',
    description: 'Analyze exact FPS & estimated frame count, or burn a live frame-number counter overlay onto the video.',
    badge: 'Analyzer',
    params: [
      { id: 'mode', label: 'Mode', type: 'select', defaultValue: 'analyze', options: [
        { label: 'Analyze Frame Count & FPS (Instant)', value: 'analyze' },
        { label: 'Burn Frame Counter Overlay onto Video', value: 'burn' },
      ] },
      { id: 'position', label: 'Counter Position', type: 'select', defaultValue: 'top-left', options: POSITION_SELECT_OPTIONS },
      { id: 'fontSize', label: 'Counter Font Size', type: 'slider', defaultValue: 32, min: 16, max: 96, step: 2, unit: 'px' },
      { id: 'color', label: 'Counter Color', type: 'color', defaultValue: '#ffffff' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Instant Stream Analysis',
        description: 'Zero-encode stream probe for exact frame count, FPS, duration, and resolution',
        values: { mode: 'analyze', position: 'top-left', fontSize: 32, color: '#ffffff' },
      },
      {
        label: 'Editorial Top-Left Burn (32px)',
        description: 'Clean white frame counter overlay in the top-left corner for edit reviews',
        values: { mode: 'burn', position: 'top-left', fontSize: 32, color: '#ffffff' },
      },
      {
        label: 'VFX Review Bottom-Right (40px)',
        description: 'High-visibility yellow frame counter in the bottom-right corner for VFX notes',
        values: { mode: 'burn', position: 'bottom-right', fontSize: 40, color: '#fde047' },
      },
      {
        label: 'Large Timecode Slate (56px)',
        description: 'Bold 56px cyan bottom-center frame counter for dailies and sync slates',
        values: { mode: 'burn', position: 'bottom-center', fontSize: 56, color: '#38bdf8' },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const modeKey = String(p.mode ?? 'analyze');
      const modeLabel = FRAME_COUNT_MODE_LABELS.get(modeKey) ?? 'Analyze Frame Count & FPS';
      if (modeKey === 'burn') {
        const posLabel = FRAME_COUNT_POSITION_LABELS.get(String(p.position ?? 'top-left')) ?? 'Top Left';
        const fontSize = Math.round(sanitizeNumber(p.fontSize, 32, 16, 96));
        return `Frame Counter · ${modeLabel} · ${posLabel} · ${fontSize}px`;
      }
      const res = ctx && ctx.width > 0 && ctx.height > 0 ? `${ctx.width}×${ctx.height}` : 'Source';
      return `Frame Counter · ${modeLabel} · ${res}`;
    },
    buildArgs: (p, ext) => {
      if (p.mode === 'burn') {
        const { x, y } = positionToXY(String(p.position || 'top-left'), 20);
        const dt = buildDrawtextFilter({
          rawText: 'Frame\\: %{frame_num}',
          startNumber: 1,
          fontSize: sanitizeNumber(p.fontSize, 32, 16, 96),
          fontColor: String(p.color),
          box: true,
          boxColor: 'black@0.65',
          boxBorderW: 6,
          x,
          y,
        });
        return buildVideoFilterArgs(dt, p, ext, { prefix: 'frame_counter' });
      }
      return {
        args: ['-i', 'input', '-f', 'null', '-'],
        outputFileName: 'frame_count.json',
        analyzeOnly: true,
      };
    },
    parseAnalysis: (logs, _p, ctx) => {
      const probe = parseFFmpegMetadataLogs(logs);
      const frameMatch = [...logs].reverse().map((l) => l.match(/frame=\s*(\d+)/)).find(Boolean);
      const exactFrames = frameMatch ? parseInt(frameMatch[1], 10) : probe.estimatedFrames;
      return {
        headline: 'Frame Count & Stream Analysis',
        metrics: [
          { label: 'Total Frames', value: exactFrames ? String(exactFrames) : 'Unknown' },
          { label: 'Frame Rate', value: probe.fps ? `${probe.fps} fps` : 'Unknown' },
          { label: 'Duration', value: probe.duration || `${ctx.duration.toFixed(2)}s` },
          { label: 'Resolution', value: probe.resolution || `${ctx.width}×${ctx.height}` },
        ],
        rawJson: { exactFrames, ...probe },
      };
    },
  },

  FirstFrameTool: {
    id: 'first-frame',
    title: 'Extract First Frame',
    description: 'Extract the very first frame of your video as a crisp lossless PNG or JPEG image.',
    params: [
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'png', options: [
        { label: 'PNG (Lossless)', value: 'png' },
        { label: 'JPEG (Compact)', value: 'jpg' },
      ] },
      { id: 'width', label: 'Resize Width (0 = Original)', type: 'number', defaultValue: 0, min: 0, max: 3840, step: 2, unit: 'px' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Original Lossless PNG',
        description: 'Capture the opening frame at full native resolution as a lossless PNG',
        values: { format: 'png', width: 0 },
      },
      {
        label: 'Full HD 1920px PNG',
        description: 'Resize the opening frame to 1920px wide for crisp 16:9 poster frames',
        values: { format: 'png', width: 1920 },
      },
      {
        label: 'YouTube Thumbnail (1280px JPG)',
        description: 'Compact 1280px JPEG ideal for YouTube thumbnails and video posters',
        values: { format: 'jpg', width: 1280 },
      },
      {
        label: 'Lightweight Web Preview (640px JPG)',
        description: 'Fast-loading 640px JPEG preview image for docs, embeds, and social cards',
        values: { format: 'jpg', width: 640 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const fmtLabel = FRAME_EXTRACT_FORMAT_LABELS.get(String(p.format ?? 'png')) ?? 'PNG (Lossless)';
      const width = Math.round(sanitizeNumber(p.width, 0, 0, 3840));
      const sizeLabel =
        FIRST_FRAME_WIDTH_LABELS.get(width) ??
        (width > 0 ? `Resize ${ensureEven(width, 64)}px` : 'Original Resolution');
      const sourceRes =
        width === 0 && ctx && ctx.width > 0 && ctx.height > 0 ? ` (${ctx.width}×${ctx.height})` : '';
      return `First Frame · ${fmtLabel} · ${sizeLabel}${sourceRes}`;
    },
    buildArgs: (p) => {
      const ext = p.format === 'jpg' ? 'jpg' : 'png';
      const width = sanitizeNumber(p.width, 0, 0, 3840);
      const args = ['-i', 'input', '-vframes', '1'];
      if (width > 0) args.push('-vf', `scale=${ensureEven(width, 64)}:-2`);
      if (ext === 'jpg') args.push('-q:v', '2');
      args.push('-y', `first_frame.${ext}`);
      return { args, outputFileName: `first_frame.${ext}` };
    },
  },

  LastFrameTool: {
    id: 'last-frame',
    title: 'Extract Last Frame',
    description: 'Extract the final frame of your video cleanly as a PNG or JPEG image.',
    params: [
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'png', options: [
        { label: 'PNG (Lossless)', value: 'png' },
        { label: 'JPEG (Compact)', value: 'jpg' },
      ] },
      { id: 'offset', label: 'Seek Before End', type: 'slider', defaultValue: 0.2, min: 0.05, max: 2, step: 0.05, unit: 's' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Exact Final Frame (0.05s PNG)',
        description: 'Seek 0.05s before EOF for the crispest lossless final video frame',
        values: { format: 'png', offset: 0.05 },
      },
      {
        label: 'Clean Tail Frame (0.20s PNG)',
        description: 'Balanced 0.20s seek before EOF to avoid black trailing pad frames',
        values: { format: 'png', offset: 0.2 },
      },
      {
        label: 'Pre-Fade Safety (0.75s JPG)',
        description: 'Capture 0.75s before EOF as a compact JPEG before short fade-outs',
        values: { format: 'jpg', offset: 0.75 },
      },
      {
        label: 'End-Card Still (1.50s JPG)',
        description: 'Capture 1.50s before EOF to grab end-cards, logos, or outro graphics',
        values: { format: 'jpg', offset: 1.5 },
      },
    ]),
    getLiveStatus: (p) => {
      const fmtLabel = FRAME_EXTRACT_FORMAT_LABELS.get(String(p.format ?? 'png')) ?? 'PNG (Lossless)';
      const offset = sanitizeNumber(p.offset, 0.2, 0.05, 2);
      const offsetKey =
        offset <= 0.1 ? 'final' : offset <= 0.4 ? 'clean' : offset <= 1.0 ? 'pre-fade' : 'endcard';
      const offsetLabel = LAST_FRAME_OFFSET_LABELS.get(offsetKey) ?? 'Clean Tail';
      return `Last Frame · ${fmtLabel} · ${offsetLabel} (-${offset.toFixed(2)}s EOF)`;
    },
    buildArgs: (p) => {
      const ext = p.format === 'jpg' ? 'jpg' : 'png';
      const offset = sanitizeNumber(p.offset, 0.2, 0.05, 2);
      const args = ['-sseof', `-${offset}`, '-i', 'input', '-vframes', '1'];
      if (ext === 'jpg') args.push('-q:v', '2');
      args.push('-y', `last_frame.${ext}`);
      return { args, outputFileName: `last_frame.${ext}` };
    },
  },

  FrameAtTimeTool: {
    id: 'frame-at-time',
    title: 'Extract Frame at Timestamp',
    description: 'Capture an exact frame at any timestamp (in seconds) as a PNG or JPEG.',
    params: [
      { id: 'time', label: 'Timestamp', type: 'number', defaultValue: 1, min: 0, max: 36000, step: 0.1, unit: 's' },
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'png', options: [
        { label: 'PNG (Lossless)', value: 'png' },
        { label: 'JPEG (Compact)', value: 'jpg' },
      ] },
    ],
    presets: freezeToolPresets([
      {
        label: 'Opening 1.0s Still (PNG)',
        description: 'Capture a lossless PNG opening still at 1.0s after title fade-in',
        values: { time: 1, format: 'png' },
      },
      {
        label: 'Intro Hook 3.0s (PNG)',
        description: 'Grab a crisp lossless PNG frame at the 3.0s hook moment',
        values: { time: 3, format: 'png' },
      },
      {
        label: 'Mid-Clip 10.0s Preview (JPG)',
        description: 'Save a compact JPEG preview frame at the 10.0s mark',
        values: { time: 10, format: 'jpg' },
      },
      {
        label: 'Chapter Cue 30.0s (JPG)',
        description: 'Capture a lightweight JPEG chapter marker frame at 30.0s',
        values: { time: 30, format: 'jpg' },
      },
    ]),
    getLiveStatus: (p) => {
      const fmtLabel = FRAME_EXTRACT_FORMAT_LABELS.get(String(p.format ?? 'png')) ?? 'PNG (Lossless)';
      const safeTime = sanitizeNumber(p.time, 1, 0, 36000);
      const cueKey =
        safeTime <= 1.5 ? 'opening' : safeTime <= 5 ? 'intro' : safeTime <= 20 ? 'mid' : 'chapter';
      const cueLabel = FRAME_AT_TIME_CUE_LABELS.get(cueKey) ?? 'Opening Still';
      return `Frame at Time · ${fmtLabel} · ${cueLabel} (${safeTime.toFixed(1)}s)`;
    },
    validate: (p, ctx) => {
      if (Number(p.time) < 0) return 'Timestamp cannot be negative.';
      if (ctx.duration > 0 && Number(p.time) > ctx.duration) return `Timestamp exceeds video duration (${ctx.duration.toFixed(1)}s).`;
      return null;
    },
    buildArgs: (p) => {
      const ext = p.format === 'jpg' ? 'jpg' : 'png';
      const safeTime = sanitizeNumber(p.time, 1, 0, 36000);
      const outName = `frame_at_${Math.round(safeTime * 10)}.${ext}`;
      const args = ['-ss', String(safeTime), '-i', 'input', '-vframes', '1'];
      if (ext === 'jpg') args.push('-q:v', '2');
      args.push('-y', outName);
      return { args, outputFileName: outName };
    },
  },

  EveryNthFrameTool: {
    id: 'every-nth-frame',
    title: 'Every Nth Frame (ZIP)',
    description: 'Sample every Nth frame from your video and export all captured frames in a downloadable ZIP archive.',
    badge: 'ZIP Export',
    actionLabel: 'Extract Every Nth Frame',
    params: [
      { id: 'n', label: 'Sample Interval (Every N Frames)', type: 'slider', defaultValue: 15, min: 2, max: 120, step: 1, unit: 'frames' },
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'png', options: [
        { label: 'PNG (Lossless)', value: 'png' },
        { label: 'JPEG (Compact)', value: 'jpg' },
      ] },
      { id: 'width', label: 'Max Width (0 = Original)', type: 'number', defaultValue: 0, min: 0, max: 3840, step: 2, unit: 'px' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Dense Motion Study (Every 5th · PNG)',
        description: 'Extract every 5th frame at original resolution as lossless PNGs',
        values: { n: 5, format: 'png', width: 0 },
      },
      {
        label: 'Standard Storyboard (Every 15th · PNG)',
        description: 'Balanced 15-frame storyboard cadence at 1280px lossless PNG',
        values: { n: 15, format: 'png', width: 1280 },
      },
      {
        label: 'Compact Social Pack (Every 30th · JPG)',
        description: 'Sample roughly once per second at 1280px compact JPEG',
        values: { n: 30, format: 'jpg', width: 1280 },
      },
      {
        label: 'Fast Overview ZIP (Every 60th · JPG)',
        description: 'Lightweight 60-frame interval archive at 640px web preview size',
        values: { n: 60, format: 'jpg', width: 640 },
      },
    ]),
    getLiveStatus: (p) => {
      const n = Math.round(sanitizeNumber(p.n, 15, 2, 120));
      const fmtLabel = FRAME_EXTRACT_FORMAT_LABELS.get(String(p.format ?? 'png')) ?? 'PNG (Lossless)';
      const width = Math.round(sanitizeNumber(p.width, 0, 0, 3840));
      const cadenceKey = n <= 8 ? 'dense' : n <= 20 ? 'storyboard' : n <= 45 ? 'social' : 'overview';
      const cadenceLabel = EVERY_NTH_CADENCE_LABELS.get(cadenceKey) ?? 'Standard Storyboard';
      const widthLabel =
        FIRST_FRAME_WIDTH_LABELS.get(width) ?? (width > 0 ? `${width}px width` : 'Original Resolution');
      return `Every Nth Frame · Every ${n} frames (${cadenceLabel}) · ${fmtLabel} · ${widthLabel}`;
    },
    buildArgs: (p) => {
      const n = Math.round(sanitizeNumber(p.n, 15, 2, 120));
      const width = sanitizeNumber(p.width, 0, 0, 3840);
      const imgExt = p.format === 'jpg' ? 'jpg' : 'png';
      const scale = width > 0 ? `,scale=${ensureEven(width, 64)}:-2` : '';
      const args = ['-i', 'input', '-vf', `select='not(mod(n\\,${n}))'${scale}`, '-vsync', 'vfr'];
      if (imgExt === 'jpg') args.push('-q:v', '2');
      args.push(`nth_%04d.${imgExt}`);
      return {
        args,
        outputFileName: `every_${n}th_frames.zip`,
        outputPattern: { prefix: 'nth_', ext: imgExt, maxPreviews: 12 },
      };
    },
  },

  DurationInfoTool: {
    id: 'duration-info',
    title: 'Duration & Stream Info',
    description: 'Inspect exact duration, bitrate, video/audio codecs, FPS, and resolution—with optional timecode burn-in.',
    badge: 'Analyzer',
    actionLabel: 'Inspect Duration & Streams',
    params: [
      { id: 'mode', label: 'Mode', type: 'select', defaultValue: 'analyze', options: [
        { label: 'Inspect Structured Stream Report (Instant)', value: 'analyze' },
        { label: 'Burn Timecode Overlay onto Video', value: 'burn' },
      ] },
      { id: 'position', label: 'Overlay Position', type: 'select', defaultValue: 'top-left', options: POSITION_SELECT_OPTIONS },
      { id: 'fontSize', label: 'Overlay Font Size', type: 'slider', defaultValue: 26, min: 14, max: 72, step: 2, unit: 'px' },
      { id: 'color', label: 'Overlay Color', type: 'color', defaultValue: '#ffffff' },
    ],
    presets: freezeToolPresets([
      { label: 'Instant Stream Report', values: { mode: 'analyze', position: 'top-left', fontSize: 26, color: '#ffffff' } },
      { label: 'Top-Left Timecode Burn', values: { mode: 'burn', position: 'top-left', fontSize: 26, color: '#ffffff' } },
      { label: 'Bottom-Center Dailies Burn', values: { mode: 'burn', position: 'bottom-center', fontSize: 32, color: '#facc15' } },
      { label: 'Large Review Timecode (48px)', values: { mode: 'burn', position: 'top-right', fontSize: 48, color: '#ffffff' } },
    ]),
    getLiveStatus: (p, ctx) => {
      const modeKey = String(p.mode);
      const modeLabel = DURATION_INFO_MODE_LABELS.get(modeKey) ?? 'Structured Stream Report';
      if (modeKey === 'burn') {
        const posLabel = FRAME_COUNT_POSITION_LABELS.get(String(p.position)) ?? 'Top Left';
        const fontSize = Math.round(sanitizeNumber(p.fontSize, 26, 14, 72));
        return `Duration & Stream Info · ${modeLabel} · ${posLabel} · ${fontSize}px`;
      }
      const res = ctx.width > 0 && ctx.height > 0 ? `${ctx.width}×${ctx.height}` : 'Source';
      const dur = ctx.duration > 0 ? `${ctx.duration.toFixed(1)}s` : 'Source';
      return `Duration & Stream Info · ${modeLabel} · ${res} · ${dur}`;
    },
    buildArgs: (p, ext) => {
      if (p.mode === 'burn') {
        const { x, y } = positionToXY(String(p.position || 'top-left'), 20);
        const dt = buildDrawtextFilter({
          rawText: 'Time\\: %{pts\\:hms}',
          fontSize: sanitizeNumber(p.fontSize, 26, 14, 72),
          fontColor: String(p.color || 'white'),
          box: true,
          boxColor: 'black@0.6',
          boxBorderW: 6,
          x,
          y,
        });
        return buildVideoFilterArgs(dt, p, ext, { prefix: 'duration_overlay' });
      }
      return { args: ['-i', 'input', '-f', 'null', '-'], outputFileName: 'duration_info.json', analyzeOnly: true };
    },
    parseAnalysis: (logs, _p, ctx) => {
      const probe = parseFFmpegMetadataLogs(logs);
      return {
        headline: 'Media Duration & Stream Details',
        metrics: [
          { label: 'Duration', value: probe.duration || `${ctx.duration.toFixed(2)}s` },
          { label: 'Resolution', value: probe.resolution || `${ctx.width}×${ctx.height}` },
          { label: 'Video Codec', value: probe.videoCodec || 'Unknown' },
          { label: 'Audio Codec', value: probe.hasAudio ? (probe.audioCodec || 'Present') : 'None (Silent)' },
          { label: 'Frame Rate', value: probe.fps ? `${probe.fps} fps` : 'Unknown' },
          { label: 'Bitrate', value: probe.bitrate || 'Unknown' },
          { label: 'Pixel Format', value: probe.pixelFormat || 'Unknown' },
          { label: 'Audio Sample Rate', value: probe.sampleRate || 'N/A' },
        ],
        rawJson: probe,
      };
    },
  },

  BitrateGraphTool: {
    id: 'bitrate-graph',
    title: 'Bitrate & Encoding Analyzer',
    description: 'Analyze overall bitrate, codec profile, estimated size-per-minute, and stream characteristics.',
    badge: 'Analyzer',
    actionLabel: 'Analyze Bitrate',
    params: [
      { id: 'targetPlatform', label: 'Compare Against Platform', type: 'select', defaultValue: 'youtube-1080', options: [
        { label: 'YouTube 1080p (8,000 kbps)', value: 'youtube-1080' },
        { label: 'TikTok / Reels (5,000 kbps)', value: 'tiktok' },
        { label: 'Web Streaming (2,500 kbps)', value: 'web' },
      ] },
      { id: 'unit', label: 'Display Unit', type: 'select', defaultValue: 'kbps', options: [
        { label: 'kbps (Kilobits/sec)', value: 'kbps' },
        { label: 'Mbps (Megabits/sec)', value: 'mbps' },
      ] },
    ],
    presets: freezeToolPresets([
      { label: 'YouTube 1080p (kbps)', values: { targetPlatform: 'youtube-1080', unit: 'kbps' } },
      { label: 'YouTube 1080p (Mbps)', values: { targetPlatform: 'youtube-1080', unit: 'mbps' } },
      { label: 'TikTok / Reels (5 Mbps)', values: { targetPlatform: 'tiktok', unit: 'mbps' } },
      { label: 'Web Streaming (2,500 kbps)', values: { targetPlatform: 'web', unit: 'kbps' } },
    ]),
    getLiveStatus: (p, ctx) => {
      const platformLabel =
        BITRATE_PLATFORM_LABELS.get(String(p.targetPlatform)) ?? 'YouTube 1080p (8,000 kbps)';
      const unitLabel = BITRATE_UNIT_LABELS.get(String(p.unit)) ?? 'kbps';
      const res = ctx.width > 0 && ctx.height > 0 ? `${ctx.width}×${ctx.height}` : 'Source';
      return `Bitrate Analyzer · ${platformLabel} · Unit ${unitLabel} · ${res}`;
    },
    buildArgs: () => ({
      args: ['-i', 'input', '-f', 'null', '-'],
      outputFileName: 'bitrate_report.json',
      analyzeOnly: true,
    }),
    parseAnalysis: (logs, p, ctx) => {
      const probe = parseFFmpegMetadataLogs(logs);
      const brMatch = probe.bitrate?.match(/(\d+)/);
      const kbps = brMatch ? parseInt(brMatch[1], 10) : 0;
      const targetMap: Record<string, number> = { 'youtube-1080': 8000, tiktok: 5000, web: 2500 };
      const target = targetMap[String(p.targetPlatform)] || 8000;
      const displayBr = p.unit === 'mbps' ? `${(kbps / 1000).toFixed(2)} Mbps` : `${kbps} kbps`;
      const mbPerMin = kbps > 0 ? `${((kbps * 60) / 8000).toFixed(1)} MB/min` : 'N/A';
      return {
        headline: 'Bitrate & Compression Profile',
        metrics: [
          { label: 'Measured Bitrate', value: kbps > 0 ? displayBr : 'Unknown' },
          { label: 'Target Reference', value: `${target} kbps` },
          { label: 'Est. Size / Minute', value: mbPerMin },
          { label: 'Video Codec', value: probe.videoCodec || 'Unknown' },
        ],
        columns: ['Metric', 'Measured Value'],
        rows: [
          ['Duration', probe.duration || `${ctx.duration.toFixed(2)}s`],
          ['Resolution', probe.resolution || `${ctx.width}×${ctx.height}`],
          ['Frame Rate', probe.fps ? `${probe.fps} fps` : 'Unknown'],
          ['Bitrate Ratio vs Target', kbps > 0 ? `${Math.round((kbps / target) * 100)}%` : 'N/A'],
        ],
        rawJson: { kbps, targetKbps: target, mbPerMin, ...probe },
      };
    },
  },

  ColorHistogramTool: {
    id: 'color-histogram',
    title: 'Color Histogram Overlay',
    description: 'Overlay a live RGB/Luma color histogram scope onto your video or render it full-screen.',
    badge: 'Scope',
    params: [
      { id: 'mode', label: 'Histogram Mode', type: 'select', defaultValue: 'stack', options: [
        { label: 'Stacked RGB Channels', value: 'stack' },
        { label: 'Parade Side-by-Side', value: 'parade' },
        { label: 'Overlaid RGB', value: 'overlay' },
      ] },
      { id: 'layout', label: 'Display Layout', type: 'select', defaultValue: 'overlay', options: [
        { label: 'Corner Overlay on Video', value: 'overlay' },
        { label: 'Full-Screen Histogram', value: 'fullscreen' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      { label: 'Stacked Corner Scope', values: { mode: 'stack', layout: 'overlay', crf: 20 } },
      { label: 'RGB Parade Corner Scope', values: { mode: 'parade', layout: 'overlay', crf: 20 } },
      { label: 'Full-Screen RGB Parade', values: { mode: 'parade', layout: 'fullscreen', crf: 18 } },
      { label: 'Overlaid RGB Full-Screen', values: { mode: 'overlay', layout: 'fullscreen', crf: 18 } },
    ]),
    getLiveStatus: (p) => {
      const modeLabel = HIST_MODE_LABELS.get(String(p.mode)) ?? 'Stacked RGB Channels';
      const layoutLabel = HIST_LAYOUT_LABELS.get(String(p.layout)) ?? 'Corner Overlay';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `Color Histogram · ${modeLabel} · ${layoutLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const mode = ALLOWED_HIST_MODES.has(String(p.mode)) ? String(p.mode) : 'stack';
      if (p.layout === 'fullscreen') {
        return buildVideoFilterArgs(`histogram=display_mode=${mode},scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1`, p, ext, { prefix: 'histogram' });
      }
      const fc = `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,split[main][hist];[hist]histogram=display_mode=${mode},scale=320:200,setsar=1[hv];[main][hv]overlay=W-w-16:H-h-16`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'histogram' });
    },
  },

  SilenceDetectTool: {
    id: 'silence-detect',
    title: 'Silence Detector',
    description: 'Scan audio tracks to detect and list every silent interval with exact start, end, and duration timestamps.',
    badge: 'Analyzer',
    actionLabel: 'Detect Silent Intervals',
    params: [
      { id: 'threshold', label: 'Silence Threshold', type: 'slider', defaultValue: -35, min: -60, max: -10, step: 1, unit: 'dB' },
      { id: 'duration', label: 'Minimum Silence Length', type: 'slider', defaultValue: 0.8, min: 0.1, max: 5, step: 0.1, unit: 's' },
    ],
    presets: freezeToolPresets([
      { label: 'Strict Podcast (-30 dB, 0.5s)', values: { threshold: -30, duration: 0.5 } },
      { label: 'Standard Speech (-35 dB, 0.8s)', values: { threshold: -35, duration: 0.8 } },
      { label: 'Fast Jump-Cut (-28 dB, 0.3s)', values: { threshold: -28, duration: 0.3 } },
      { label: 'Dead Air Only (-48 dB, 2s)', values: { threshold: -48, duration: 2.0 } },
    ]),
    getLiveStatus: (p) => {
      const threshold = Math.round(sanitizeNumber(p.threshold, -35, -60, -10));
      const duration = sanitizeNumber(p.duration, 0.8, 0.1, 5);
      const profileKey =
        threshold >= -29 && duration <= 0.4
          ? 'jumpcut'
          : threshold >= -32 && duration <= 0.6
            ? 'strict'
            : threshold <= -44 || duration >= 1.5
              ? 'deadair'
              : 'standard';
      const profileLabel = SILENCE_DETECT_PROFILE_LABELS.get(profileKey) ?? 'Standard Speech';
      return `Silence Detector · ${profileLabel} · ${threshold} dB · ≥${duration.toFixed(1)}s`;
    },
    buildArgs: (p) => {
      const threshold = sanitizeNumber(p.threshold, -35, -60, -10);
      const duration = sanitizeNumber(p.duration, 0.8, 0.1, 5);
      return {
        args: ['-i', 'input', '-af', `silencedetect=noise=${threshold}dB:d=${duration}`, '-f', 'null', '-'],
        outputFileName: 'silence_report.json',
        analyzeOnly: true,
      };
    },
    parseAnalysis: (logs, p, ctx) => {
      const intervals = parseSilenceDetectLogs(logs);
      const totalSilence = intervals.reduce((acc, i) => acc + i.duration, 0);
      return {
        headline: `Found ${intervals.length} Silent Interval${intervals.length === 1 ? '' : 's'}`,
        metrics: [
          { label: 'Silent Segments', value: String(intervals.length) },
          { label: 'Total Silence', value: `${totalSilence.toFixed(2)}s` },
          { label: '% of Video', value: ctx.duration > 0 ? `${Math.min(100, Math.round((totalSilence / ctx.duration) * 100))}%` : '0%' },
          { label: 'Threshold', value: `${p.threshold} dB` },
        ],
        columns: ['#', 'Start (s)', 'End (s)', 'Duration (s)'],
        rows: intervals.map((i) => [i.index, `${i.start.toFixed(2)}s`, `${i.end.toFixed(2)}s`, `${i.duration.toFixed(2)}s`]),
        rawJson: { thresholdDb: p.threshold, minDurationSec: p.duration, totalSilenceSec: Number(totalSilence.toFixed(3)), intervals },
      };
    },
  },
};

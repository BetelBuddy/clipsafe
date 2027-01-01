import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import {
  buildDrawtextFilter,
  ensureEven,
  parseSRT,
  sanitizeColor,
} from '@/lib/ffmpegHelpers';
import {
  CAPTIONS_ASS_FILE,
  buildAssFilter,
  buildAssScript,
} from '@/lib/assBuilder';
import { sanitizeNumber } from '@/lib/ffmpegSanitize';
import {
  buildVideoFilterArgs,
  COLOR_SELECT_OPTIONS,
  hexToCss,
  OUTPUT_FORMAT_PARAM,
  POSITION_SELECT_OPTIONS,
  positionToXY,
  QUALITY_CRF_PARAM,
} from './shared';

const BLUR_BG_DIMENSIONS_MAP: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['1920x1080', [1920, 1080]],
  ['1280x720', [1280, 720]],
  ['1080x1920', [1080, 1920]],
  ['1080x1080', [1080, 1080]],
]);

const BLUR_BG_CANVAS_LABELS: ReadonlyMap<string, string> = new Map([
  ['1920x1080', '1920×1080 (Landscape 16:9)'],
  ['1280x720', '1280×720 (HD 16:9)'],
  ['1080x1920', '1080×1920 (Vertical 9:16)'],
  ['1080x1080', '1080×1080 (Square 1:1)'],
]);

const BLUR_BG_STRENGTH_LABELS: ReadonlyMap<string, string> = new Map([
  ['light', 'Light Blur'],
  ['balanced', 'Soft Blur'],
  ['heavy', 'Heavy Bokeh'],
]);

function colorWithAlpha(color: unknown, fallback: string, alpha: number): string {
  const base = sanitizeColor(String(color ?? ''), fallback).split('@')[0];
  const safeAlpha = sanitizeNumber(alpha, 0.7, 0.05, 1);
  return `${base}@${safeAlpha}`;
}

function previewPos(pos: unknown): 'top' | 'center' | 'bottom' {
  const s = String(pos ?? 'bottom-center');
  if (s.startsWith('top')) return 'top';
  if (s === 'center') return 'center';
  return 'bottom';
}

const CAPTION_BANNER_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['#ffffff', 'Clean White'],
  ['#facc15', 'Breaking Yellow'],
  ['#f8fafc', 'Cinema Ivory'],
  ['#38bdf8', 'Social Cyan'],
]);

const SRT_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['bottom', 'Bottom Safe'],
  ['top', 'Top Safe'],
]);

const SRT_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['#ffffff', 'Crisp White'],
  ['#f8fafc', 'Cinema Ivory'],
  ['#facc15', 'High-Contrast Yellow'],
]);

const BORDER_FRAME_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['#ffffff', 'Polaroid White'],
  ['#000000', 'Cinema Matte Black'],
  ['#f59e0b', 'Accent Gold'],
  ['#18181b', 'Gallery Charcoal'],
]);

const IMAGE_OVERLAY_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-right', 'Top-Right'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-right', 'Bottom-Right'],
  ['center', 'Center'],
]);

const COUNTDOWN_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const TEXT_OVERLAY_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const TIMESTAMP_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const SCROLLING_TEXT_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['up', 'Vertical Credits'],
  ['left', 'Horizontal Ticker'],
]);

const LOWER_THIRD_THEME_LABELS: ReadonlyMap<string, string> = new Map([
  ['#2563eb', 'Broadcast Blue'],
  ['#334155', 'Documentary Slate'],
  ['#e11d48', 'Creator Coral'],
  ['#0f766e', 'Interview Teal'],
]);

const PROGRESS_BAR_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['#ef4444', 'YouTube Red'],
  ['#22d3ee', 'Neon Cyan'],
  ['#ffffff', 'Minimal White'],
  ['#f59e0b', 'Podcast Gold'],
]);

const PROGRESS_BAR_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['bottom', 'Bottom Edge'],
  ['top', 'Top Edge'],
]);

const CAPTION_FADE_IN_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_OUTLINE_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_SHADOW_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const KARAOKE_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top Left'],
  ['top-center', 'Top Center'],
  ['top-right', 'Top Right'],
  ['center-left', 'Center Left'],
  ['center', 'Center'],
  ['center-right', 'Center Right'],
  ['bottom-left', 'Bottom Left'],
  ['bottom-center', 'Bottom Center'],
  ['bottom-right', 'Bottom Right'],
]);

const KARAOKE_POSITION_ALIGNMENT_MAP: ReadonlyMap<
  string,
  Readonly<{ alignment: number; marginV: number }>
> = new Map<string, Readonly<{ alignment: number; marginV: number }>>([
  ['top-left', Object.freeze({ alignment: 7, marginV: 40 })],
  ['top-center', Object.freeze({ alignment: 8, marginV: 40 })],
  ['top-right', Object.freeze({ alignment: 9, marginV: 40 })],
  ['center-left', Object.freeze({ alignment: 4, marginV: 0 })],
  ['center', Object.freeze({ alignment: 5, marginV: 0 })],
  ['center-right', Object.freeze({ alignment: 6, marginV: 0 })],
  ['bottom-left', Object.freeze({ alignment: 1, marginV: 48 })],
  ['bottom-center', Object.freeze({ alignment: 2, marginV: 48 })],
  ['bottom-right', Object.freeze({ alignment: 3, marginV: 48 })],
]);

const AUTO_CAPTION_STYLE_LABELS: ReadonlyMap<string, string> = new Map([
  ['tiktok', 'TikTok Bold Yellow (#facc15, UPPERCASE)'],
  ['youtube', 'YouTube Clean White (#ffffff)'],
  ['news', 'Broadcast News Bar (Navy Box)'],
  ['minimal', 'Minimal Cinema (Soft Ivory)'],
]);

const CAPTION_BOX_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_POSITION_ANCHOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['white', 'White'],
  ['yellow', 'Yellow'],
  ['cyan', 'Cyan'],
  ['red', 'Red'],
  ['0x00FF66', 'Lime Green'],
  ['0xFF8800', 'Orange'],
  ['magenta', 'Magenta'],
  ['black', 'Black'],
]);

const CAPTION_COLOR_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const UPPERCASE_CAPTIONS_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const UPPERCASE_CAPTIONS_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['compact', 'Compact'],
  ['impact', 'Impact'],
  ['headline', 'Headline'],
]);

const MULTILINE_CAPTIONS_LINE_LABELS: ReadonlyMap<number, string> = new Map([
  [0, '0 lines'],
  [1, '1 line'],
  [2, '2 lines'],
  [3, '3 lines'],
]);

const MULTILINE_CAPTIONS_DENSITY_LABELS: ReadonlyMap<string, string> = new Map([
  ['tight', 'Tight'],
  ['balanced', 'Balanced'],
  ['airy', 'Airy'],
]);

const CAPTION_STROKE_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_STROKE_WEIGHT_LABELS: ReadonlyMap<string, string> = new Map([
  ['clean', 'Clean'],
  ['bold', 'Bold'],
  ['heavy', 'Heavy'],
]);

const ANIMATED_CAPTION_SLIDE_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['left', 'Slide In From Left'],
  ['right', 'Slide In From Right'],
  ['up', 'Slide Up From Bottom'],
]);

const ANIMATED_CAPTION_SLIDE_PACE_LABELS: ReadonlyMap<string, string> = new Map([
  ['slow', 'Slow Glide'],
  ['smooth', 'Smooth'],
  ['snappy', 'Snappy'],
]);

const CAPTION_SIZE_POSITION_LABELS: ReadonlyMap<string, string> = new Map([
  ['top-left', 'Top-Left'],
  ['top-center', 'Top-Center'],
  ['top-right', 'Top-Right'],
  ['center', 'Center'],
  ['bottom-left', 'Bottom-Left'],
  ['bottom-center', 'Bottom-Center'],
  ['bottom-right', 'Bottom-Right'],
]);

const CAPTION_SIZE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtitle', 'Subtitle'],
  ['social', 'Social'],
  ['headline', 'Headline'],
  ['poster', 'Poster'],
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

export const TEXT_CAPTIONS_CONFIGS: Record<string, FilterToolConfig> = {
  // ==================== TEXT & OVERLAY ====================
  TextOverlayTool: {
    id: 'text-overlay',
    title: 'Text Overlay',
    description: 'Burn custom text or watermark onto video with bundled TTF font, position, outline, and box controls.',
    params: [
      { id: 'text', label: 'Overlay Text', type: 'text', defaultValue: 'ClipSafe Studio', placeholder: 'Enter text...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 14, max: 140, step: 2, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'borderW', label: 'Outline Thickness', type: 'slider', defaultValue: 2, min: 0, max: 12, step: 1, unit: 'px' },
      { id: 'box', label: 'Background Pill Box', type: 'toggle', defaultValue: false },
      { id: 'boxOpacity', label: 'Box Opacity', type: 'slider', defaultValue: 0.6, min: 0.2, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Lower-Third Tag',
        description:
          'Clean 44px bottom-left speaker nameplate over a 65% dark pill box with crisp 2px outline for interviews and tutorials.',
        values: { size: 44, position: 'bottom-left', borderW: 2, box: true, boxOpacity: 0.65, crf: 20 },
      },
      {
        label: 'Center Title Banner',
        description:
          'Bold 76px centered headline with 4px outline and CRF 18 clarity for chapter openers, hooks, and intro title cards.',
        values: { size: 76, position: 'center', borderW: 4, box: false, boxOpacity: 0.6, crf: 18 },
      },
      {
        label: 'Corner Watermark',
        description:
          'Discreet 28px top-right creator handle backed by a soft 45% pill box to protect clips without distracting viewers.',
        values: { size: 28, position: 'top-right', borderW: 1, box: true, boxOpacity: 0.45, crf: 20 },
      },
      {
        label: 'Minimal Credit',
        description:
          'Understated 32px bottom-center credit line with a subtle 1px edge outline and no box for cinematic reels.',
        values: { size: 32, position: 'bottom-center', borderW: 1, box: false, boxOpacity: 0.5, crf: 22 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 48, 14, 140));
      const borderW = Math.round(sanitizeNumber(p.borderW, 2, 0, 12));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = TEXT_OVERLAY_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      const boxState = p.box ? `Pill Box ${Math.round(sanitizeNumber(p.boxOpacity, 0.6, 0.2, 1) * 100)}%` : 'No Box';
      return `${posLabel} · ${sz}px · ${borderW}px outline · ${boxState} · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Please enter overlay text.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text || ''),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      const dt = buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 48, 14, 140),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 2, 0, 12),
        box: Boolean(p.box),
        boxColor: colorWithAlpha('black', 'black', sanitizeNumber(p.boxOpacity, 0.6, 0.2, 1)),
        x,
        y,
      });
      return buildVideoFilterArgs(dt, p, ext, { prefix: 'text_overlay' });
    },
  },

  TimestampOverlayTool: {
    id: 'timestamp',
    title: 'Timestamp / Timecode Burn-In',
    description: 'Burn running HH:MM:SS timecode onto video with bundled TTF font and box styling.',
    params: [
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 32, min: 14, max: 96, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'top-left', options: POSITION_SELECT_OPTIONS },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'borderW', label: 'Outline Thickness', type: 'slider', defaultValue: 1, min: 0, max: 8, step: 1, unit: 'px' },
      { id: 'box', label: 'Dark Backing Box', type: 'toggle', defaultValue: true },
      { id: 'boxOpacity', label: 'Box Opacity', type: 'slider', defaultValue: 0.55, min: 0.2, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Broadcast Top-Left',
        description:
          'Standard 32px top-left HH:MM:SS timecode inside a 65% dark backing box at CRF 18 for editorial review dailies.',
        values: { size: 32, position: 'top-left', borderW: 1, box: true, boxOpacity: 0.65, crf: 18 },
      },
      {
        label: 'Security Cam Top-Right',
        description:
          'Compact 28px top-right dashcam and CCTV-style running clock over a high-contrast 75% dark backing strip.',
        values: { size: 28, position: 'top-right', borderW: 1, box: true, boxOpacity: 0.75, crf: 22 },
      },
      {
        label: 'Client Review Center',
        description:
          'Large 40px bottom-center timecode readout with 2px outline and 60% backing box for unambiguous frame feedback.',
        values: { size: 40, position: 'bottom-center', borderW: 2, box: true, boxOpacity: 0.6, crf: 20 },
      },
      {
        label: 'Clean Minimal TC',
        description:
          'Unobtrusive 24px transparent bottom-right timecode with 2px edge outline and no dark box for polished demos.',
        values: { size: 24, position: 'bottom-right', borderW: 2, box: false, boxOpacity: 0.4, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 32, 14, 96));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = TIMESTAMP_POSITION_LABELS.get(String(p.position)) ?? 'Top-Left';
      const boxState = p.box ? `Backing Box ${Math.round(sanitizeNumber(p.boxOpacity, 0.55, 0.2, 1) * 100)}%` : 'Transparent';
      return `HH:MM:SS · ${posLabel} · ${sz}px · ${boxState} · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position), 24);
      const dt = buildDrawtextFilter({
        rawText: '%{pts\\:hms}',
        fontSize: sanitizeNumber(p.size, 32, 14, 96),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 1, 0, 8),
        box: Boolean(p.box),
        boxColor: colorWithAlpha('black', 'black', sanitizeNumber(p.boxOpacity, 0.55, 0.2, 1)),
        boxBorderW: 6,
        x,
        y,
      });
      return buildVideoFilterArgs(dt, p, ext, { prefix: 'timestamp' });
    },
  },

  ImageOverlayTool: {
    id: 'image-overlay',
    title: 'Image Overlay',
    description: 'Overlay an image (watermark/logo) at a specified position on your video.',
    extraFile: {
      id: 'overlayImage',
      label: 'Overlay Image',
      description: 'Supports PNG, JPG, WebP',
      accept: 'image/png,image/jpeg,image/webp',
      mountName: 'overlay_img',
      required: true,
    },
    params: [
      { id: 'position', label: 'Placement', type: 'select', defaultValue: 'top-right', options: [
        { label: 'Top Left', value: 'top-left' },
        { label: 'Top Right', value: 'top-right' },
        { label: 'Bottom Left', value: 'bottom-left' },
        { label: 'Bottom Right', value: 'bottom-right' },
        { label: 'Center', value: 'center' },
      ] },
      { id: 'width', label: 'Logo Width', type: 'slider', defaultValue: 180, min: 40, max: 800, step: 10, unit: 'px' },
      { id: 'opacity', label: 'Opacity', type: 'slider', defaultValue: 0.9, min: 0.1, max: 1, step: 0.05 },
      { id: 'margin', label: 'Edge Margin', type: 'slider', defaultValue: 24, min: 0, max: 120, step: 4, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Top-Right Brand Bug',
        description:
          'Classic 160px broadcast channel bug anchored in the top-right corner at 85% opacity with a 24px safe margin.',
        values: { position: 'top-right', width: 160, opacity: 0.85, margin: 24, crf: 20 },
      },
      {
        label: 'Bottom-Right Subtle',
        description:
          'Discreet 120px lower-right watermark at 55% opacity so viewers stay focused on your main footage.',
        values: { position: 'bottom-right', width: 120, opacity: 0.55, margin: 20, crf: 20 },
      },
      {
        label: 'Center Proof Mark',
        description:
          'Large 420px semi-transparent 35% centered client-review proof watermark protecting rough cuts before approval.',
        values: { position: 'center', width: 420, opacity: 0.35, margin: 0, crf: 22 },
      },
      {
        label: 'Top-Left Channel Badge',
        description:
          'Crisp 200px high-visibility top-left logo badge at 95% opacity and CRF 18 for tutorials and livestreams.',
        values: { position: 'top-left', width: 200, opacity: 0.95, margin: 28, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const w = ensureEven(sanitizeNumber(p.width, 180, 40, 800), 40);
      const opacityPct = Math.round(sanitizeNumber(p.opacity, 0.9, 0.1, 1) * 100);
      const margin = Math.round(sanitizeNumber(p.margin, 24, 0, 120));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = IMAGE_OVERLAY_POSITION_LABELS.get(String(p.position)) ?? 'Top-Right';
      return `${posLabel} · ${w}px wide · ${opacityPct}% opacity · ${margin}px margin · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const m = Math.round(sanitizeNumber(p.margin, 24, 0, 120));
      const w = ensureEven(sanitizeNumber(p.width, 180, 40, 800), 40);
      const opacity = sanitizeNumber(p.opacity, 0.9, 0.1, 1);
      const posMap: ReadonlyMap<string, string> = new Map([
        ['top-left', `${m}:${m}`],
        ['top-right', `W-w-${m}:${m}`],
        ['bottom-left', `${m}:H-h-${m}`],
        ['bottom-right', `W-w-${m}:H-h-${m}`],
        ['center', '(W-w)/2:(H-h)/2'],
      ]);
      const xy = posMap.get(String(p.position)) ?? `W-w-${m}:${m}`;
      const imgName = ctx?.extraFileName || 'overlay_img';
      const fc = `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,setpts=PTS-STARTPTS[base];[1:v]scale=${w}:-1,setsar=1,format=rgba,colorchannelmixer=aa=${opacity}[logo];[base][logo]overlay=${xy}:format=auto`;
      return buildVideoFilterArgs(fc, p, ext, {
        extraInputs: [imgName],
        filterComplex: true,
        prefix: 'watermarked',
      });
    },
  },

  CountdownTimerTool: {
    id: 'countdown-timer',
    title: 'Countdown Timer',
    description: 'Burn a live ticking countdown timer onto video with custom start seconds, color, and position.',
    params: [
      { id: 'start', label: 'Start Countdown From', type: 'number', defaultValue: 10, min: 1, max: 3600, step: 1, unit: 's' },
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 72, min: 20, max: 160, step: 4, unit: 'px' },
      { id: 'color', label: 'Timer Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'center', options: POSITION_SELECT_OPTIONS },
      { id: 'borderW', label: 'Outline Thickness', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1, unit: 'px' },
      { id: 'boxOpacity', label: 'Box Opacity', type: 'slider', defaultValue: 0.45, min: 0.1, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '10s Stream Intro',
        description:
          'Bold 84px centered 10-second livestream starting-soon countdown with crisp 4px outline and 55% dark box.',
        values: { start: 10, fontSize: 84, position: 'center', borderW: 4, boxOpacity: 0.55, crf: 18 },
      },
      {
        label: '30s Workout Interval',
        description:
          'High-legibility 72px top-right 30-second HIIT exercise interval timer with 65% dark backing box.',
        values: { start: 30, fontSize: 72, position: 'top-right', borderW: 3, boxOpacity: 0.65, crf: 20 },
      },
      {
        label: '60s Quiz Timer',
        description:
          'Clean 64px top-center 60-second trivia or classroom challenge clock with 70% dark contrast pill.',
        values: { start: 60, fontSize: 64, position: 'top-center', borderW: 3, boxOpacity: 0.7, crf: 20 },
      },
      {
        label: '5s Rapid Cue',
        description:
          'Oversized 96px centered 5-second rapid reveal or launch cue with heavy 5px stroke at high-quality CRF 18.',
        values: { start: 5, fontSize: 96, position: 'center', borderW: 5, boxOpacity: 0.5, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const start = Math.round(sanitizeNumber(p.start, 10, 1, 3600));
      const sz = Math.round(sanitizeNumber(p.fontSize, 72, 20, 160));
      const boxPct = Math.round(sanitizeNumber(p.boxOpacity, 0.45, 0.1, 1) * 100);
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = COUNTDOWN_POSITION_LABELS.get(String(p.position)) ?? 'Center';
      return `${start}s countdown · ${posLabel} · ${sz}px · Box ${boxPct}% · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const start = Math.round(sanitizeNumber(p.start, 10, 1, 3600));
      const { x, y } = positionToXY(String(p.position), 32);
      const dt = buildDrawtextFilter({
        rawText: `%{eif\\:max(0\\,${start}-t)\\:d}`,
        fontSize: sanitizeNumber(p.fontSize, 72, 20, 160),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 3, 0, 10),
        box: true,
        boxColor: colorWithAlpha('black', 'black', sanitizeNumber(p.boxOpacity, 0.45, 0.1, 1)),
        boxBorderW: 12,
        x,
        y,
      });
      return buildVideoFilterArgs(dt, p, ext, { prefix: 'countdown' });
    },
  },

  ScrollingTextTool: {
    id: 'scrolling-text',
    title: 'Scrolling Credits / Marquee',
    description: 'Add smooth vertical movie credits or horizontal news-ticker scrolling text.',
    params: [
      { id: 'text', label: 'Scrolling Text', type: 'text', defaultValue: 'Directed & Edited in ClipSafe — 100% Local Privacy', placeholder: 'Enter text...' },
      { id: 'direction', label: 'Scroll Direction', type: 'select', defaultValue: 'up', options: [
        { label: 'Vertical Credits (Bottom → Top)', value: 'up' },
        { label: 'Horizontal Ticker (Right → Left)', value: 'left' },
      ] },
      { id: 'speed', label: 'Scroll Speed', type: 'slider', defaultValue: 80, min: 20, max: 300, step: 10, unit: 'px/s' },
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 40, min: 16, max: 100, step: 2, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'borderW', label: 'Outline Thickness', type: 'slider', defaultValue: 2, min: 0, max: 10, step: 1, unit: 'px' },
      { id: 'box', label: 'Backing Pill Box', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Cinema End Credits',
        description:
          'Classic bottom-to-top theatrical credit roll at 60 px/s with 44px crisp typography and subtle 2px outline at archival CRF 18.',
        values: { direction: 'up', speed: 60, fontSize: 44, borderW: 2, box: false, crf: 18 },
      },
      {
        label: 'Breaking News Ticker',
        description:
          'Right-to-left broadcast news marquee at 140 px/s with a semi-opaque backing pill box for instant legibility over live footage.',
        values: { direction: 'left', speed: 140, fontSize: 36, borderW: 1, box: true, crf: 20 },
      },
      {
        label: 'Fast Social Marquee',
        description:
          'High-energy 200 px/s horizontal ticker with bold 48px headline text, 3px outline, and dark backing pill for Shorts and Reels.',
        values: { direction: 'left', speed: 200, fontSize: 48, borderW: 3, box: true, crf: 20 },
      },
      {
        label: 'Slow Documentary Roll',
        description:
          'Measured 40 px/s vertical credits roll designed for documentary dedications, archival attributions, and festival end cards.',
        values: { direction: 'up', speed: 40, fontSize: 38, borderW: 2, box: false, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const dirLabel =
        SCROLLING_TEXT_DIRECTION_LABELS.get(String(p.direction ?? 'up')) ?? 'Vertical Credits';
      const speed = Math.round(sanitizeNumber(p.speed, 80, 20, 300));
      const sz = Math.round(sanitizeNumber(p.fontSize, 40, 16, 100));
      const borderW = Math.round(sanitizeNumber(p.borderW, 2, 0, 10));
      const boxState = p.box ? 'Pill Box' : 'No Box';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `${dirLabel} · ${speed} px/s · ${sz}px · ${borderW}px outline · ${boxState} · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Please enter scrolling text.' : null),
    buildArgs: (p, ext) => {
      const speed = Math.round(sanitizeNumber(p.speed, 80, 20, 300));
      const x = p.direction === 'left' ? `w-${speed}*t` : '(w-text_w)/2';
      const y = p.direction === 'left' ? 'h-text_h-36' : `h-${speed}*t`;
      const dt = buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.fontSize, 40, 16, 100),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 2, 0, 10),
        box: Boolean(p.box),
        boxColor: 'black@0.55',
        x,
        y,
      });
      return buildVideoFilterArgs(dt, p, ext, { prefix: 'scrolling_text' });
    },
  },

  BorderFrameTool: {
    id: 'border-frame',
    title: 'Border / Picture Frame',
    description: 'Wrap your video in a clean solid-colored frame border with even-pixel padding.',
    params: [
      { id: 'size', label: 'Border Thickness', type: 'slider', defaultValue: 24, min: 4, max: 160, step: 2, unit: 'px' },
      { id: 'color', label: 'Border Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      { label: 'Polaroid White (32px)', values: { size: 32, color: '#ffffff', crf: 19 } },
      { label: 'Cinema Matte (40px)', values: { size: 40, color: '#000000', crf: 18 } },
      { label: 'Accent Gold (16px)', values: { size: 16, color: '#f59e0b', crf: 20 } },
      { label: 'Gallery Charcoal (24px)', values: { size: 24, color: '#18181b', crf: 19 } },
    ]),
    getLiveStatus: (p) => {
      const s = ensureEven(sanitizeNumber(p.size, 24, 4, 160), 4);
      const rawColor = String(p.color ?? '#ffffff').trim().toLowerCase();
      const colorLabel = BORDER_FRAME_COLOR_LABELS.get(rawColor) ?? rawColor.toUpperCase();
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `Border Frame · ${s}px Padding · ${colorLabel} · Even-Pixel Safe · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const s = ensureEven(sanitizeNumber(p.size, 24, 4, 160), 4);
      const col = sanitizeColor(String(p.color), 'white');
      const vf = `scale=trunc(iw/2)*2:trunc(ih/2)*2,pad=iw+${s * 2}:ih+${s * 2}:${s}:${s}:color=${col}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'framed' });
    },
  },

  BlurBackgroundTool: {
    id: 'blur-background',
    title: 'Blurred Background Fill',
    description: 'Convert vertical footage to landscape (or vice versa) with a stylish blurred video backdrop instead of black bars.',
    params: [
      { id: 'preset', label: 'Target Canvas', type: 'select', defaultValue: '1920x1080', options: [
        { label: 'Landscape 16:9 (1920×1080)', value: '1920x1080' },
        { label: 'HD 16:9 (1280×720)', value: '1280x720' },
        { label: 'Vertical 9:16 (1080×1920)', value: '1080x1920' },
        { label: 'Square 1:1 (1080×1080)', value: '1080x1080' },
      ] },
      { id: 'blur', label: 'Backdrop Blur Strength', type: 'slider', defaultValue: 20, min: 5, max: 45, step: 1, unit: 'px' },
      { id: 'darken', label: 'Dim Backdrop', type: 'slider', defaultValue: -0.1, min: -0.4, max: 0, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube 16:9 Soft Blur',
        description:
          'Reframe vertical footage onto a 1920×1080 widescreen canvas with a balanced 20px blurred backdrop and subtle -10% dimming.',
        values: { preset: '1920x1080', blur: 20, darken: -0.1, crf: 20 },
      },
      {
        label: 'YouTube 16:9 Heavy Bokeh',
        description:
          'Cinematic 1920×1080 landscape presentation with deep 36px bokeh blur and -25% darkened ambient backdrop for high foreground pop.',
        values: { preset: '1920x1080', blur: 36, darken: -0.25, crf: 19 },
      },
      {
        label: 'TikTok / Reels 9:16 Fill',
        description:
          'Convert landscape clips into 1080×1920 vertical Shorts and Reels with a smooth 24px blurred video fill and -15% backdrop dim.',
        values: { preset: '1080x1920', blur: 24, darken: -0.15, crf: 20 },
      },
      {
        label: 'Square 1:1 Social Pad',
        description:
          'Fit wide or tall clips into a 1080×1080 square social feed canvas with crisp 18px soft-focus background padding.',
        values: { preset: '1080x1080', blur: 18, darken: -0.1, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const presetKey = String(p.preset ?? '1920x1080');
      const presetLabel =
        BLUR_BG_CANVAS_LABELS.get(presetKey) ?? '1920×1080 (Landscape 16:9)';
      const blur = Math.round(sanitizeNumber(p.blur, 20, 5, 45));
      const blurKey = blur <= 15 ? 'light' : blur >= 30 ? 'heavy' : 'balanced';
      const blurLabel = BLUR_BG_STRENGTH_LABELS.get(blurKey) ?? 'Soft Blur';
      const darken = sanitizeNumber(p.darken, -0.1, -0.4, 0);
      const dimPct = Math.round(darken * 100);
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `Blurred Background Fill · ${presetLabel} · ${blur}px (${blurLabel}) · Dim ${dimPct}% · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const [w, h] = BLUR_BG_DIMENSIONS_MAP.get(String(p.preset)) ?? [1920, 1080];
      const b = Math.round(sanitizeNumber(p.blur, 20, 5, 45));
      const darken = sanitizeNumber(p.darken, -0.1, -0.4, 0);
      const fc = `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,boxblur=${b}:2,eq=brightness=${darken}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,setsar=1[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'blur_bg' });
    },
  },

  LowerThirdTool: {
    id: 'lower-third',
    title: 'Lower Third Banner',
    description: 'Add a broadcast-style name and subtitle lower-third banner with bundled TTF typography.',
    params: [
      { id: 'name', label: 'Speaker / Main Title', type: 'text', defaultValue: 'Alex Rivera', placeholder: 'Name or headline' },
      { id: 'subtitle', label: 'Role / Subtitle', type: 'text', defaultValue: 'Creative Director', placeholder: 'Role or subtitle' },
      { id: 'accentColor', label: 'Banner Color', type: 'color', defaultValue: '#2563eb' },
      { id: 'boxOpacity', label: 'Banner Opacity', type: 'slider', defaultValue: 0.88, min: 0.3, max: 1, step: 0.04 },
      { id: 'fontSize', label: 'Title Font Size', type: 'slider', defaultValue: 30, min: 20, max: 48, step: 2, unit: 'px' },
      { id: 'startTime', label: 'Appear At', type: 'number', defaultValue: 0, min: 0, max: 3600, step: 0.5, unit: 's' },
      { id: 'duration', label: 'Display Duration (0 = Always)', type: 'number', defaultValue: 6, min: 0, max: 3600, step: 0.5, unit: 's' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Broadcast News Blue',
        description:
          'Authoritative cobalt broadcast lower-third banner at 90% opacity for 6 seconds from frame zero with crisp 30px title.',
        values: { accentColor: '#2563eb', boxOpacity: 0.9, fontSize: 30, startTime: 0, duration: 6, crf: 18 },
      },
      {
        label: 'Documentary Slate',
        description:
          'Understated dark slate interview nameplate entering at 1s for 8 seconds at 84% opacity to blend naturally with graded footage.',
        values: { accentColor: '#334155', boxOpacity: 0.84, fontSize: 28, startTime: 1, duration: 8, crf: 20 },
      },
      {
        label: 'Creator Coral Pop',
        description:
          'High-contrast coral lower-third callout with 34px headline sizing for creator intros, product demos, and YouTube segments.',
        values: { accentColor: '#e11d48', boxOpacity: 0.92, fontSize: 34, startTime: 0.5, duration: 5, crf: 20 },
      },
      {
        label: 'Persistent Interview Tag',
        description:
          'Clean always-on teal speaker identification tag (26px, 80% opacity) ideal for webinars, podcasts, and panel discussions.',
        values: { accentColor: '#0f766e', boxOpacity: 0.8, fontSize: 26, startTime: 0, duration: 0, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const themeLabel =
        LOWER_THIRD_THEME_LABELS.get(String(p.accentColor ?? '').toLowerCase()) ?? 'Custom Banner';
      const sz = Math.round(sanitizeNumber(p.fontSize, 30, 20, 48));
      const opacityPct = Math.round(sanitizeNumber(p.boxOpacity, 0.88, 0.3, 1) * 100);
      const startTime = sanitizeNumber(p.startTime, 0, 0, 3600);
      const duration = sanitizeNumber(p.duration, 6, 0, 3600);
      const timing = duration > 0 ? `${startTime}s for ${duration}s` : 'Always on';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `${themeLabel} · ${sz}px · ${opacityPct}% opacity · ${timing} · CRF ${crf}`;
    },
    validate: (p) => (!String(p.name || '').trim() ? 'Please enter a main title/name.' : null),
    getPreviewOverlay: (p) => ({
      text: `${p.name}${p.subtitle ? ` — ${p.subtitle}` : ''}`,
      position: 'bottom',
      color: '#ffffff',
      bgColor: hexToCss(String(p.accentColor)),
      fontSize: Number(p.fontSize) || 32,
    }),
    buildArgs: (p, ext) => {
      const bg = colorWithAlpha(p.accentColor, '0x2563eb', sanitizeNumber(p.boxOpacity, 0.88, 0.3, 1));
      const titleSize = Math.round(sanitizeNumber(p.fontSize, 30, 20, 48));
      const subSize = Math.max(14, Math.round(titleSize * 0.67));
      const st = sanitizeNumber(p.startTime, 0, 0, 3600);
      const dur = sanitizeNumber(p.duration, 6, 0, 3600);
      const enable = dur > 0 ? `between(t,${st},${Number((st + dur).toFixed(2))})` : undefined;
      const enableBox = enable ? `:enable='${enable}'` : '';
      const box = `drawbox=x=32:y=ih-130:w=min(iw*0.55\\,580):h=92:color=${bg}:t=fill${enableBox}`;
      const titleDt = buildDrawtextFilter({
        text: String(p.name),
        fontSize: titleSize,
        fontColor: 'white',
        x: '52',
        y: 'h-116',
        enable,
      });
      const subDt = buildDrawtextFilter({
        text: String(p.subtitle || ''),
        fontSize: subSize,
        fontColor: '0xE5E7EB',
        x: '52',
        y: 'h-76',
        enable,
      });
      const vf = String(p.subtitle || '').trim() ? `${box},${titleDt},${subDt}` : `${box},${titleDt}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'lower_third' });
    },
  },

  ProgressBarTool: {
    id: 'progress-bar',
    title: 'Animated Progress Bar',
    description: 'Overlay a smooth animated timeline progress bar across the top or bottom of your video.',
    params: [
      { id: 'color', label: 'Bar Color', type: 'color', defaultValue: '#ef4444' },
      { id: 'height', label: 'Bar Height', type: 'slider', defaultValue: 10, min: 4, max: 32, step: 2, unit: 'px' },
      { id: 'position', label: 'Bar Position', type: 'select', defaultValue: 'bottom', options: [
        { label: 'Bottom Edge', value: 'bottom' },
        { label: 'Top Edge', value: 'top' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube Red Bottom',
        description:
          'Classic 10px YouTube-style crimson progress bar anchored along the bottom edge for tutorials and explainers.',
        values: { color: '#ef4444', height: 10, position: 'bottom', crf: 20 },
      },
      {
        label: 'Shorts Neon Top',
        description:
          'High-visibility 8px neon cyan top-edge progress bar designed for vertical Reels, TikTok, and Shorts feeds.',
        values: { color: '#22d3ee', height: 8, position: 'top', crf: 20 },
      },
      {
        label: 'Minimal White Thin',
        description:
          'Sleek 6px crisp white bottom progress indicator rendered at CRF 18 for clean minimalist and documentary edits.',
        values: { color: '#ffffff', height: 6, position: 'bottom', crf: 18 },
      },
      {
        label: 'Podcast Gold Thick',
        description:
          'Bold 16px warm gold top-edge timeline bar tailored for audiograms, video podcasts, and social clips.',
        values: { color: '#f59e0b', height: 16, position: 'top', crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const colorLabel =
        PROGRESS_BAR_COLOR_LABELS.get(String(p.color ?? '').toLowerCase()) ?? 'Custom Color';
      const posLabel = PROGRESS_BAR_POSITION_LABELS.get(String(p.position ?? 'bottom')) ?? 'Bottom Edge';
      const height = Math.round(sanitizeNumber(p.height, 10, 4, 32));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `${colorLabel} · ${height}px · ${posLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      // Real animated progress bar using color source + animated overlay x='-W+(t/dur)*W'
      const w = ensureEven(ctx?.width || 1280, 64);
      const h = ensureEven(sanitizeNumber(p.height, 10, 4, 32), 4);
      const dur = Math.max(0.5, ctx?.duration || 10);
      const col = sanitizeColor(String(p.color), '0xef4444').split('@')[0];
      const y = p.position === 'top' ? '0' : `H-${h}`;
      const fc = `color=c=${col}:s=${w}x${h}:d=${dur.toFixed(2)},setsar=1[bar];[0:v]scale=${w}:-2,setsar=1[base];[base][bar]overlay=x='-W+min(W\\,(t/${dur.toFixed(2)})*W)':y=${y}:shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'progress_bar' });
    },
  },

  // ==================== CAPTIONS (15 TOOLS) ====================
  CaptionFadeInTool: {
    id: 'caption-fade-in',
    title: 'Caption Fade In',
    description: 'Burn captions that smoothly fade in with alpha animation.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Welcome to ClipSafe' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'startTime', label: 'Fade Start', type: 'number', defaultValue: 0.5, min: 0, max: 3600, step: 0.1, unit: 's' },
      { id: 'fadeDur', label: 'Fade Duration', type: 'slider', defaultValue: 1.0, min: 0.2, max: 5, step: 0.1, unit: 's' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Bottom Fade',
        description:
          'Smooth 1.0s alpha fade-in at bottom-center (48px crisp white) starting at 0.5s for clean narration subtitles.',
        values: { size: 48, position: 'bottom-center', startTime: 0.5, fadeDur: 1.0, color: '#ffffff', crf: 20 },
      },
      {
        label: 'Fast Hook Reveal',
        description:
          'Punchy 0.4s center-screen yellow hook reveal (64px, CRF 18) entering at 0.2s to grab short-form viewer attention.',
        values: { size: 64, position: 'center', startTime: 0.2, fadeDur: 0.4, color: '#facc15', crf: 18 },
      },
      {
        label: 'Cinematic Slow Title',
        description:
          'Measured 2.2s cinematic ivory title fade at center frame (56px, CRF 18) starting at 1.0s for film openings.',
        values: { size: 56, position: 'center', startTime: 1.0, fadeDur: 2.2, color: '#f8fafc', crf: 18 },
      },
      {
        label: 'Top-Center Info Cue',
        description:
          'Clean 0.8s cyan top-center callout fade (40px) entering at 0.5s for chapter cues and tutorial annotations.',
        values: { size: 40, position: 'top-center', startTime: 0.5, fadeDur: 0.8, color: '#38bdf8', crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const posLabel =
        CAPTION_FADE_IN_POSITION_LABELS.get(String(p.position ?? 'bottom-center')) ?? 'Bottom-Center';
      const size = Math.round(sanitizeNumber(p.size, 48, 18, 120));
      const startTime = sanitizeNumber(p.startTime, 0.5, 0, 3600);
      const fadeDur = sanitizeNumber(p.fadeDur, 1.0, 0.2, 5);
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `${posLabel} · ${size}px · Starts ${startTime}s · Fade ${fadeDur}s · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const st = sanitizeNumber(p.startTime, 0.5, 0, 3600);
      const fd = sanitizeNumber(p.fadeDur, 1, 0.2, 5);
      const { x, y } = positionToXY(String(p.position));
      const alpha = `if(lt(t,${st}),0,if(lt(t,${Number((st + fd).toFixed(2))}),(t-${st})/${fd},1))`;
      const dt = buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 48, 18, 120),
        fontColor: String(p.color),
        borderW: 2,
        x,
        y,
        alpha,
      });
      return buildVideoFilterArgs(dt, p, ext, { prefix: 'caption_fade' });
    },
  },

  CaptionOutlineTool: {
    id: 'caption-outline',
    title: 'Caption Outline',
    description: 'Bold high-contrast outlined captions that stay readable over bright or dark video.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'BOLD OUTLINED CAPTION' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 52, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'borderw', label: 'Outline Width', type: 'slider', defaultValue: 4, min: 1, max: 16, step: 1, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'bordercolor', label: 'Outline Color', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube Bold',
        description:
          'High-legibility 56px crisp white caption with a bold 5px black outline anchored at bottom-center for tutorials and vlogs.',
        values: { size: 56, position: 'bottom-center', borderw: 5, color: '#ffffff', bordercolor: '#000000', crf: 20 },
      },
      {
        label: 'Shorts Impact',
        description:
          'Attention-grabbing 68px vivid yellow center caption with a heavy 7px black stroke at CRF 18 for TikTok, Reels, and Shorts.',
        values: { size: 68, position: 'center', borderw: 7, color: '#ffff00', bordercolor: '#000000', crf: 18 },
      },
      {
        label: 'Broadcast Clean',
        description:
          'Balanced 42px white subtitle with a refined 3px charcoal border at CRF 18 for documentaries, webinars, and interviews.',
        values: { size: 42, position: 'bottom-center', borderw: 3, color: '#ffffff', bordercolor: '#111111', crf: 18 },
      },
      {
        label: 'Subtle Thin Edge',
        description:
          'Compact 36px icy-white top-center annotation with a clean 2px slate outline for lightweight commentary and lower-key scenes.',
        values: { size: 36, position: 'top-center', borderw: 2, color: '#f8fafc', bordercolor: '#0f172a', crf: 22 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 52, 18, 120));
      const bw = Math.round(sanitizeNumber(p.borderw, 4, 1, 16));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel =
        CAPTION_OUTLINE_POSITION_LABELS.get(String(p.position ?? 'bottom-center')) ?? 'Bottom-Center';
      return `${posLabel} · ${sz}px · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 52, 18, 120),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderw, 4, 1, 16),
        borderColor: String(p.bordercolor),
        x,
        y,
      }), p, ext, { prefix: 'caption_outline' });
    },
  },

  CaptionShadowTool: {
    id: 'caption-shadow',
    title: 'Caption Drop Shadow',
    description: 'Cinematic captions with customizable drop shadow offset and color.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Cinematic Drop Shadow' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'shadowx', label: 'Shadow Offset X', type: 'slider', defaultValue: 4, min: -16, max: 16, step: 1, unit: 'px' },
      { id: 'shadowy', label: 'Shadow Offset Y', type: 'slider', defaultValue: 4, min: -16, max: 16, step: 1, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'shadowcolor', label: 'Shadow Color', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Cinema Soft Drop',
        description:
          'Classic 48px white bottom-center subtitle with balanced (+4px, +4px) soft black shadow at CRF 18 for narrative and film edits.',
        values: { size: 48, position: 'bottom-center', shadowx: 4, shadowy: 4, color: '#ffffff', shadowcolor: '#000000', crf: 18 },
      },
      {
        label: 'Deep Dramatic',
        description:
          'Bold 60px center-screen title with a deep (+8px, +8px) high-contrast drop shadow at CRF 18 for trailers and chapter cards.',
        values: { size: 60, position: 'center', shadowx: 8, shadowy: 8, color: '#ffffff', shadowcolor: '#000000', crf: 18 },
      },
      {
        label: 'Subtle Broadcast',
        description:
          'Refined 40px ivory bottom-center caption with a tight (+2px, +3px) charcoal shadow for clean documentary and news overlays.',
        values: { size: 40, position: 'bottom-center', shadowx: 2, shadowy: 3, color: '#f8fafc', shadowcolor: '#111111', crf: 20 },
      },
      {
        label: 'Retro Offset Left',
        description:
          'Stylized 52px warm yellow top-center caption with an angled (-6px, +6px) leftward drop shadow for retro and creator hooks.',
        values: { size: 52, position: 'top-center', shadowx: -6, shadowy: 6, color: '#fde047', shadowcolor: '#000000', crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 48, 18, 120));
      const sx = Math.round(sanitizeNumber(p.shadowx, 4, -16, 16));
      const sy = Math.round(sanitizeNumber(p.shadowy, 4, -16, 16));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel =
        CAPTION_SHADOW_POSITION_LABELS.get(String(p.position ?? 'bottom-center')) ?? 'Bottom-Center';
      const sxLabel = `${sx >= 0 ? '+' : ''}${sx}px`;
      const syLabel = `${sy >= 0 ? '+' : ''}${sy}px`;
      return `${posLabel} · ${sz}px · shadow (${sxLabel}, ${syLabel}) · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 48, 18, 120),
        fontColor: String(p.color),
        shadowX: sanitizeNumber(p.shadowx, 4, -16, 16),
        shadowY: sanitizeNumber(p.shadowy, 4, -16, 16),
        shadowColor: colorWithAlpha(p.shadowcolor, 'black', 0.8),
        x,
        y,
      }), p, ext, { prefix: 'caption_shadow' });
    },
  },

  CaptionBoxTool: {
    id: 'caption-box',
    title: 'Caption Box',
    description: 'High-legibility captions backed by a tinted highlight pill box.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Highlighted Caption Box' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 44, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'boxcolor', label: 'Box Color', type: 'color', defaultValue: '#000000' },
      { id: 'boxOpacity', label: 'Box Opacity', type: 'slider', defaultValue: 0.75, min: 0.2, max: 1, step: 0.05 },
      { id: 'boxborderw', label: 'Box Padding', type: 'slider', defaultValue: 14, min: 4, max: 40, step: 2, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Dark Cinema Pill',
        description: 'Classic 44px white subtitle over a 75% obsidian pill box with 14px padding for dark-grade clarity.',
        values: { size: 44, position: 'bottom-center', color: '#ffffff', boxcolor: '#000000', boxOpacity: 0.75, boxborderw: 14, crf: 20 },
      },
      {
        label: 'Shorts Neon Highlight',
        description: 'High-impact 56px black text inside a 95% neon-yellow center box tailored for Reels and YouTube Shorts.',
        values: { size: 56, position: 'center', color: '#000000', boxcolor: '#facc15', boxOpacity: 0.95, boxborderw: 18, crf: 18 },
      },
      {
        label: 'Broadcast Lower Band',
        description: 'Clean 38px crisp-slate headline over an 85% navy news band positioned in the bottom safe area.',
        values: { size: 38, position: 'bottom-center', color: '#f8fafc', boxcolor: '#0f172a', boxOpacity: 0.85, boxborderw: 12, crf: 18 },
      },
      {
        label: 'Top Info Banner',
        description: 'Compact 36px white callout over an 80% cobalt-blue top header pill for tutorial chapters and alerts.',
        values: { size: 36, position: 'top-center', color: '#ffffff', boxcolor: '#1d4ed8', boxOpacity: 0.8, boxborderw: 10, crf: 22 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 44, 18, 120));
      const opacityPct = Math.round(sanitizeNumber(p.boxOpacity, 0.75, 0.2, 1) * 100);
      const pad = Math.round(sanitizeNumber(p.boxborderw, 14, 4, 40));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = CAPTION_BOX_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      return `${posLabel} · ${sz}px · ${opacityPct}% box (${pad}px pad) · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      bgColor: hexToCss(String(p.boxcolor)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 44, 18, 120),
        fontColor: String(p.color),
        box: true,
        boxColor: colorWithAlpha(p.boxcolor, 'black', sanitizeNumber(p.boxOpacity, 0.75, 0.2, 1)),
        boxBorderW: sanitizeNumber(p.boxborderw, 14, 4, 40),
        x,
        y,
      }), p, ext, { prefix: 'caption_box' });
    },
  },

  CaptionPositionTool: {
    id: 'caption-position',
    title: 'Caption Position',
    description: 'Place styled captions precisely at any anchor point or edge margin.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Positioned Caption' },
      { id: 'position', label: 'Anchor Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'margin', label: 'Edge Margin', type: 'slider', defaultValue: 40, min: 10, max: 200, step: 5, unit: 'px' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 46, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'borderW', label: 'Outline Width', type: 'slider', defaultValue: 2, min: 0, max: 10, step: 1, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Bottom Safe Title',
        description: 'Standard 46px white subtitle anchored at bottom-center with a 48px broadcast-safe margin and 2px outline.',
        values: { position: 'bottom-center', margin: 48, size: 46, borderW: 2, color: '#ffffff', crf: 20 },
      },
      {
        label: 'Top-Left Watermark',
        description: 'Discreet 32px channel bug anchored top-left with a 30px edge margin for clean corner branding.',
        values: { position: 'top-left', margin: 30, size: 32, borderW: 2, color: '#f8fafc', crf: 20 },
      },
      {
        label: 'Center Hook Title',
        description: 'Bold 64px golden-yellow center hook with a 4px crisp outline built for high-retention vertical intros.',
        values: { position: 'center', margin: 40, size: 64, borderW: 4, color: '#fde047', crf: 18 },
      },
      {
        label: 'Lower-Right Credit',
        description: 'Subtle 36px cool-slate attribution anchored bottom-right with a generous 60px margin for end credits.',
        values: { position: 'bottom-right', margin: 60, size: 36, borderW: 2, color: '#e2e8f0', crf: 22 },
      },
    ]),
    getLiveStatus: (p) => {
      const margin = Math.round(sanitizeNumber(p.margin, 40, 10, 200));
      const sz = Math.round(sanitizeNumber(p.size, 46, 18, 120));
      const bw = Math.round(sanitizeNumber(p.borderW, 2, 0, 10));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const posLabel = CAPTION_POSITION_ANCHOR_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      return `${posLabel} · ${margin}px margin · ${sz}px · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const margin = Math.round(sanitizeNumber(p.margin, 40, 10, 200));
      const { x, y } = positionToXY(String(p.position), margin);
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 46, 18, 120),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 2, 0, 10),
        x,
        y,
      }), p, ext, { prefix: 'caption_pos' });
    },
  },

  CaptionColorTool: {
    id: 'caption-color',
    title: 'Caption Color',
    description: 'Style captions with vibrant color presets and outline contrast.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Vibrant Colored Caption' },
      { id: 'color', label: 'Color Preset', type: 'select', defaultValue: 'yellow', options: COLOR_SELECT_OPTIONS },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'borderw', label: 'Outline Width', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Yellow Pop Shorts',
        description:
          'High-contrast 54px yellow bottom-center caption with bold 4px dark outline engineered for vertical Shorts and Reels retention.',
        values: { color: 'yellow', position: 'bottom-center', size: 54, borderw: 4, crf: 18 },
      },
      {
        label: 'Neon Cyan Callout',
        description:
          'Punchy 60px centered cyan highlight caption with crisp 3px outline for tech explainers, gaming highlights, and key takeaways.',
        values: { color: 'cyan', position: 'center', size: 60, borderw: 3, crf: 20 },
      },
      {
        label: 'Broadcast White',
        description:
          'Clean 42px broadcast-standard white bottom-center subtitle with subtle 2px outline for documentaries, interviews, and YouTube.',
        values: { color: 'white', position: 'bottom-center', size: 42, borderw: 2, crf: 18 },
      },
      {
        label: 'Alert Red Banner',
        description:
          'Urgent 50px top-center red headline caption with heavy 4px outline for breaking announcements, warnings, and promo hooks.',
        values: { color: 'red', position: 'top-center', size: 50, borderw: 4, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 48, 18, 120));
      const bw = Math.round(sanitizeNumber(p.borderw, 3, 0, 10));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const colorLabel = CAPTION_COLOR_LABELS.get(String(p.color)) ?? 'Yellow';
      const posLabel = CAPTION_COLOR_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      return `${colorLabel} · ${posLabel} · ${sz}px · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 48, 18, 120),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderw, 3, 0, 10),
        x,
        y,
      }), p, ext, { prefix: 'caption_color' });
    },
  },

  CaptionSizeTool: {
    id: 'caption-size',
    title: 'Caption Size',
    description: 'Scale caption typography from subtle subtitles to giant impact headlines.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Big Impact Headline' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 64, min: 16, max: 160, step: 4, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'borderw', label: 'Outline Width', type: 'slider', defaultValue: 3, min: 0, max: 12, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Subtitle',
        description:
          'Discreet 32px bottom-center white subtitle with clean 2px outline ideal for widescreen cinema and long-form dialogue.',
        values: { size: 32, position: 'bottom-center', color: '#ffffff', borderw: 2, crf: 20 },
      },
      {
        label: 'Standard Social',
        description:
          'Balanced 56px bottom-center white caption with 3px outline tailored for mobile feeds, LinkedIn clips, and YouTube tutorials.',
        values: { size: 56, position: 'bottom-center', color: '#ffffff', borderw: 3, crf: 20 },
      },
      {
        label: 'Big Impact Hook',
        description:
          'Attention-grabbing 96px centered yellow headline with bold 5px outline built to stop the scroll in the first 2 seconds.',
        values: { size: 96, position: 'center', color: '#fde047', borderw: 5, crf: 18 },
      },
      {
        label: 'Giant Poster Title',
        description:
          'Ultra-bold 136px centered white display title with heavy 6px outline for chapter cards, trailers, and thumbnail openers.',
        values: { size: 136, position: 'center', color: '#ffffff', borderw: 6, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 64, 16, 160));
      const bw = Math.round(sanitizeNumber(p.borderw, 3, 0, 12));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const tierKey = sz >= 112 ? 'poster' : sz >= 72 ? 'headline' : sz >= 44 ? 'social' : 'subtitle';
      const posLabel = CAPTION_SIZE_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      const tierLabel = CAPTION_SIZE_TIER_LABELS.get(tierKey) ?? 'Social';
      return `${sz}px (${tierLabel}) · ${posLabel} · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 64, 16, 160),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderw, 3, 0, 12),
        x,
        y,
      }), p, ext, { prefix: 'caption_size' });
    },
  },

  UppercaseCaptionsTool: {
    id: 'uppercase-captions',
    title: 'Uppercase Impact Captions',
    description: 'Force bold ALL-CAPS creator-style captions for short-form social retention.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'stop scrolling and watch this' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 54, min: 20, max: 130, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#facc15' },
      { id: 'borderw', label: 'Outline Width', type: 'slider', defaultValue: 4, min: 0, max: 12, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Hormozi Yellow Hook',
        description:
          'High-retention 64px centered ALL-CAPS yellow creator hook with bold 5px outline encoded at CRF 18 for Shorts and Reels.',
        values: { size: 64, position: 'center', color: '#facc15', borderw: 5, crf: 18 },
      },
      {
        label: 'Clean White Shorts',
        description:
          'Crisp 54px bottom-center ALL-CAPS white vertical video caption with 4px outline for talking-head explainers and podcasts.',
        values: { size: 54, position: 'bottom-center', color: '#ffffff', borderw: 4, crf: 20 },
      },
      {
        label: 'Neon Cyan Alert',
        description:
          'Punchy 60px top-center ALL-CAPS cyan callout banner with 4px dark stroke for product launches, tech demos, and highlights.',
        values: { size: 60, position: 'top-center', color: '#22d3ee', borderw: 4, crf: 20 },
      },
      {
        label: 'Compact Subtitle Caps',
        description:
          'Discreet 36px bottom-center ALL-CAPS slate-white subtitle with 2px outline suited for widescreen trailers and documentaries.',
        values: { size: 36, position: 'bottom-center', color: '#f8fafc', borderw: 2, crf: 22 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 54, 20, 130));
      const bw = Math.round(sanitizeNumber(p.borderw, 4, 0, 12));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const color = sanitizeColor(String(p.color), '#facc15').replace(/^0x/i, '#');
      const tierKey = sz >= 72 ? 'headline' : sz >= 48 ? 'impact' : 'compact';
      const posLabel = UPPERCASE_CAPTIONS_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      const tierLabel = UPPERCASE_CAPTIONS_TIER_LABELS.get(tierKey) ?? 'Impact';
      return `ALL-CAPS (${tierLabel}) · ${sz}px · ${posLabel} · ${color} · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
      uppercase: true,
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text).toUpperCase(),
        fontSize: sanitizeNumber(p.size, 54, 20, 130),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderw, 4, 0, 12),
        x,
        y,
      }), p, ext, { prefix: 'uppercase_caption' });
    },
  },

  KaraokeCaptionsTool: {
    id: 'karaoke-captions',
    title: 'Karaoke Word-by-Word Captions',
    description: 'Highlight each word sequentially in TikTok / Reels karaoke style with configurable pacing.',
    params: [
      { id: 'text', label: 'Caption Sentence', type: 'text', defaultValue: 'Privacy first browser video editing' },
      { id: 'wordDur', label: 'Seconds per Word', type: 'slider', defaultValue: 0.6, min: 0.2, max: 2.5, step: 0.1, unit: 's' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 56, min: 24, max: 120, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'activeColor', label: 'Active Word Color', type: 'color', defaultValue: '#facc15' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Hormozi Yellow Pop',
        description:
          'Fast 0.4s/word centered 64px bold yellow word-by-word highlight engineered for high-retention Reels, Shorts, and TikTok hooks.',
        values: { wordDur: 0.4, size: 64, position: 'center', activeColor: '#facc15', crf: 20 },
      },
      {
        label: 'Neon Cyan Shorts',
        description:
          'Crisp 0.5s/word bottom-center 58px electric cyan karaoke captions that pop cleanly against dark or studio-lit vertical video.',
        values: { wordDur: 0.5, size: 58, position: 'bottom-center', activeColor: '#22d3ee', crf: 20 },
      },
      {
        label: 'Broadcast Sky Bar',
        description:
          'Measured 0.7s/word lower-third 44px sky-blue word highlights encoded at CRF 18 for explainers, interviews, and podcasts.',
        values: { wordDur: 0.7, size: 44, position: 'bottom-center', activeColor: '#38bdf8', crf: 18 },
      },
      {
        label: 'Slow Lyric Ballad',
        description:
          'Relaxed 1.2s/word warm amber-gold 52px karaoke pacing tailored for acoustic music videos, lyric reels, and storytelling.',
        values: { wordDur: 1.2, size: 52, position: 'bottom-center', activeColor: '#fde68a', crf: 21 },
      },
    ]),
    getLiveStatus: (p) => {
      const words = String(p.text ?? '').trim().split(/\s+/).filter(Boolean);
      const wd = sanitizeNumber(p.wordDur, 0.6, 0.2, 2.5);
      const sz = Math.round(sanitizeNumber(p.size, 56, 24, 120));
      const color = sanitizeColor(String(p.activeColor), '#facc15').replace(/^0x/i, '#');
      const posLabel = KARAOKE_POSITION_LABELS.get(String(p.position)) ?? 'Bottom Center';
      const totalDur = (words.length * wd).toFixed(1);
      return `${words.length} ${words.length === 1 ? 'word' : 'words'} · ${wd.toFixed(1)}s/word (${totalDur}s) · ${sz}px · ${posLabel} · Highlight ${color}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Please enter at least one word.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.activeColor)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const rawWords = String(p.text ?? '').trim().split(/\s+/).filter(Boolean);
      const words = rawWords.length > 0 ? rawWords : ['CAPTION'];
      const wd = sanitizeNumber(p.wordDur, 0.6, 0.2, 2.5);
      const pos =
        KARAOKE_POSITION_ALIGNMENT_MAP.get(String(p.position)) ??
        ({ alignment: 2, marginV: 48 } as const);
      const assContent = buildAssScript(
        {
          fontSize: sanitizeNumber(p.size, 56, 24, 120),
          primaryColor: sanitizeColor(String(p.activeColor), '#facc15'),
          outlineWidth: 4,
          outlineColor: '#000000',
          bgEnabled: true,
          bgColor: '#000000',
          bgOpacity: 0.55,
          bgPadding: 10,
          bold: true,
          alignment: pos.alignment,
          marginV: pos.marginV,
        },
        words.map((word, idx) => ({
          start: idx * wd,
          end: (idx + 1) * wd,
          text: word.toUpperCase(),
        })),
      );
      return {
        ...buildVideoFilterArgs(buildAssFilter(), p, ext, { prefix: 'karaoke' }),
        extraInputs: [{ name: CAPTIONS_ASS_FILE, data: assContent }],
      };
    },
  },

  MultiLineCaptionsTool: {
    id: 'multi-line-captions',
    title: 'Multi-Line Stacked Captions',
    description: 'Render up to 3 stacked caption lines with clean vertical spacing.',
    params: [
      { id: 'line1', label: 'Line 1', type: 'text', defaultValue: 'First line of caption' },
      { id: 'line2', label: 'Line 2', type: 'text', defaultValue: 'Second line below it' },
      { id: 'line3', label: 'Line 3 (Optional)', type: 'text', defaultValue: '' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 40, min: 16, max: 96, step: 2, unit: 'px' },
      { id: 'spacing', label: 'Line Spacing', type: 'slider', defaultValue: 14, min: 4, max: 40, step: 2, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Standard 2-Line Stack',
        description:
          'Balanced 40px white two-line lower-third caption stack with 14px line spacing tailored for YouTube explainers and interviews.',
        values: { size: 40, spacing: 14, color: '#ffffff', crf: 20 },
      },
      {
        label: 'Compact 3-Line Subtitle',
        description:
          'Tight 30px slate-white three-line subtitle stack with 10px spacing designed for dense dialogue translations and tutorials.',
        values: { size: 30, spacing: 10, color: '#f8fafc', crf: 22 },
      },
      {
        label: 'Bold Yellow Hook Stack',
        description:
          'High-impact 56px yellow multi-line hook stack with 18px spacing encoded at CRF 18 to stop the scroll on Reels and Shorts.',
        values: { size: 56, spacing: 18, color: '#facc15', crf: 18 },
      },
      {
        label: 'Airy Editorial Stack',
        description:
          'Generously spaced 44px cool-gray editorial caption stack with 26px breathing room for documentary title cards and essays.',
        values: { size: 44, spacing: 26, color: '#e2e8f0', crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const activeLines = [p.line1, p.line2, p.line3].filter((l) => String(l || '').trim()).length;
      const sz = Math.round(sanitizeNumber(p.size, 40, 16, 96));
      const sp = Math.round(sanitizeNumber(p.spacing, 14, 4, 40));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const densityKey = sp >= 22 ? 'airy' : sp >= 12 ? 'balanced' : 'tight';
      const lineLabel = MULTILINE_CAPTIONS_LINE_LABELS.get(activeLines) ?? `${activeLines} lines`;
      const densityLabel = MULTILINE_CAPTIONS_DENSITY_LABELS.get(densityKey) ?? 'Balanced';
      return `${lineLabel} · ${sz}px · ${sp}px spacing (${densityLabel}) · CRF ${crf}`;
    },
    validate: (p) => (![p.line1, p.line2, p.line3].some((l) => String(l || '').trim()) ? 'Enter at least one caption line.' : null),
    getPreviewOverlay: (p) => ({
      text: [p.line1, p.line2, p.line3].filter((l) => String(l || '').trim()).join(' / '),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
    }),
    buildArgs: (p, ext) => {
      const rawLines = [p.line1, p.line2, p.line3].map((l) => String(l || '').trim()).filter(Boolean);
      const lines = rawLines.length > 0 ? rawLines : ['Caption'];
      const sz = Math.round(sanitizeNumber(p.size, 40, 16, 96));
      const sp = Math.round(sanitizeNumber(p.spacing, 14, 4, 40));
      const filters = lines.map((line, idx) => {
        const fromBottom = (lines.length - idx) * (sz + sp) + 28;
        return buildDrawtextFilter({
          text: line,
          fontSize: sz,
          fontColor: String(p.color),
          borderW: 2,
          y: `h-${fromBottom}`,
        });
      });
      return buildVideoFilterArgs(filters.join(','), p, ext, { prefix: 'multiline_caption' });
    },
  },

  CaptionStrokeTool: {
    id: 'caption-stroke',
    title: 'Heavy Caption Stroke',
    description: 'Thick YouTube-thumbnail style text stroke for maximum readability.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'THICK STROKE TEXT' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 56, min: 20, max: 130, step: 2, unit: 'px' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: POSITION_SELECT_OPTIONS },
      { id: 'borderw', label: 'Stroke Thickness', type: 'slider', defaultValue: 7, min: 2, max: 20, step: 1, unit: 'px' },
      { id: 'color', label: 'Fill Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'bordercolor', label: 'Stroke Color', type: 'color', defaultValue: '#111827' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube Thumbnail Bold',
        description:
          'High-impact 68px bottom-center white headline wrapped in a crisp 9px black stroke at CRF 18 for YouTube hooks and thumbnails.',
        values: { size: 68, position: 'bottom-center', borderw: 9, color: '#ffffff', bordercolor: '#000000', crf: 18 },
      },
      {
        label: 'Shorts Yellow Punch',
        description:
          'Centered 62px vibrant yellow caption with a thick 10px charcoal outline engineered for Shorts, Reels, and TikTok retention.',
        values: { size: 62, position: 'center', borderw: 10, color: '#facc15', bordercolor: '#111827', crf: 19 },
      },
      {
        label: 'Clean Subtitle Stroke',
        description:
          'Legible 42px bottom-center off-white subtitle with a balanced 4px slate stroke for tutorials, interviews, and courses.',
        values: { size: 42, position: 'bottom-center', borderw: 4, color: '#f8fafc', bordercolor: '#0f172a', crf: 22 },
      },
      {
        label: 'Comic Poster Heavy',
        description:
          'Oversized 84px top-center sky-blue display text with an ultra-thick 14px jet-black poster border for bold callouts.',
        values: { size: 84, position: 'top-center', borderw: 14, color: '#38bdf8', bordercolor: '#09090b', crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 56, 20, 130));
      const bw = Math.round(sanitizeNumber(p.borderw, 7, 2, 20));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const strokeHex = hexToCss(String(p.bordercolor || '#111827'));
      const weightKey = bw >= 12 ? 'heavy' : bw >= 6 ? 'bold' : 'clean';
      const posLabel = CAPTION_STROKE_POSITION_LABELS.get(String(p.position)) ?? 'Bottom-Center';
      const weightLabel = CAPTION_STROKE_WEIGHT_LABELS.get(weightKey) ?? 'Bold';
      return `${posLabel} · ${sz}px · ${bw}px ${weightLabel} stroke (${strokeHex}) · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({
      text: String(p.text),
      color: hexToCss(String(p.color)),
      fontSize: Number(p.size),
      position: previewPos(p.position),
    }),
    buildArgs: (p, ext) => {
      const { x, y } = positionToXY(String(p.position));
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 56, 20, 130),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderw, 7, 2, 20),
        borderColor: String(p.bordercolor),
        x,
        y,
      }), p, ext, { prefix: 'caption_stroke' });
    },
  },

  AnimatedCaptionSlideTool: {
    id: 'animated-caption-slide',
    title: 'Animated Sliding Caption',
    description: 'Smoothly slide captions into frame from the left, right, or bottom edge.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Sliding Into Frame' },
      { id: 'direction', label: 'Slide Direction', type: 'select', defaultValue: 'left', options: [
        { label: 'Slide In From Left', value: 'left' },
        { label: 'Slide In From Right', value: 'right' },
        { label: 'Slide Up From Bottom', value: 'up' },
      ] },
      { id: 'speed', label: 'Entrance Speed', type: 'slider', defaultValue: 600, min: 150, max: 1800, step: 50, unit: 'px/s' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 18, max: 120, step: 2, unit: 'px' },
      { id: 'borderW', label: 'Outline Width', type: 'slider', defaultValue: 2, min: 0, max: 10, step: 1, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Smooth Left Reveal',
        description:
          'Balanced 600 px/s left-edge slide-in with clean 48px white lettering and 2px outline for explainers and lower-third intros.',
        values: { direction: 'left', speed: 600, size: 48, borderW: 2, color: '#ffffff', crf: 20 },
      },
      {
        label: 'Snappy Right Whip',
        description:
          'High-energy 1200 px/s right-edge kinetic whip entrance in 56px bold yellow with 4px outline for fast-paced social hooks.',
        values: { direction: 'right', speed: 1200, size: 56, borderW: 4, color: '#facc15', crf: 18 },
      },
      {
        label: 'Lower-Third Rise',
        description:
          'Subtle 450 px/s upward entrance from the bottom edge in crisp 42px slate-white for speaker IDs and documentary titles.',
        values: { direction: 'up', speed: 450, size: 42, borderW: 2, color: '#f8fafc', crf: 20 },
      },
      {
        label: 'Dramatic Slow Glide',
        description:
          'Cinematic 250 px/s slow horizontal glide in 52px silver-white with 3px border at CRF 18 for trailers and editorial reels.',
        values: { direction: 'left', speed: 250, size: 52, borderW: 3, color: '#e2e8f0', crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const spd = Math.round(sanitizeNumber(p.speed, 600, 150, 1800));
      const sz = Math.round(sanitizeNumber(p.size, 48, 18, 120));
      const bw = Math.round(sanitizeNumber(p.borderW, 2, 0, 10));
      const crf = Math.round(sanitizeNumber(p.crf, 22, 14, 36));
      const paceKey = spd >= 1000 ? 'snappy' : spd >= 450 ? 'smooth' : 'slow';
      const dirLabel =
        ANIMATED_CAPTION_SLIDE_DIRECTION_LABELS.get(String(p.direction)) ?? 'Slide In From Left';
      const paceLabel = ANIMATED_CAPTION_SLIDE_PACE_LABELS.get(paceKey) ?? 'Smooth';
      return `${dirLabel} · ${spd} px/s (${paceLabel}) · ${sz}px · ${bw}px outline · CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({ text: String(p.text), color: hexToCss(String(p.color)), fontSize: Number(p.size) }),
    buildArgs: (p, ext) => {
      const spd = Math.round(sanitizeNumber(p.speed, 600, 150, 1800));
      let x = '(w-text_w)/2';
      let y = 'h-text_h-48';
      if (p.direction === 'left') x = `min((w-text_w)/2,-text_w+${spd}*t)`;
      else if (p.direction === 'right') x = `max((w-text_w)/2,w-${spd}*t)`;
      else y = `max(h-text_h-48,h-${spd}*t)`;
      return buildVideoFilterArgs(buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 48, 18, 120),
        fontColor: String(p.color),
        borderW: sanitizeNumber(p.borderW, 2, 0, 10),
        x,
        y,
      }), p, ext, { prefix: 'caption_slide' });
    },
  },

  CaptionGradientBgTool: {
    id: 'caption-gradient-bg',
    title: 'Caption Banner Bar',
    description: 'Place captions over a sleek full-width semi-transparent lower banner bar.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Breaking News / Feature Caption' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 42, min: 18, max: 100, step: 2, unit: 'px' },
      { id: 'barHeight', label: 'Banner Height', type: 'slider', defaultValue: 96, min: 48, max: 220, step: 8, unit: 'px' },
      { id: 'opacity', label: 'Bar Opacity', type: 'slider', defaultValue: 0.72, min: 0.2, max: 1, step: 0.05 },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      { label: 'Broadcast Lower Bar', values: { size: 42, barHeight: 96, opacity: 0.78, color: '#ffffff', crf: 18 } },
      { label: 'Breaking News Ticker', values: { size: 38, barHeight: 88, opacity: 0.88, color: '#facc15', crf: 20 } },
      { label: 'Cinema Subtle Strip', values: { size: 32, barHeight: 72, opacity: 0.55, color: '#f8fafc', crf: 18 } },
      { label: 'Bold Social Banner', values: { size: 54, barHeight: 128, opacity: 0.85, color: '#38bdf8', crf: 20 } },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 42, 18, 100));
      const bh = Math.round(sanitizeNumber(p.barHeight, 96, 48, 220));
      const opacityPct = Math.round(sanitizeNumber(p.opacity, 0.72, 0.2, 1) * 100);
      const colorLabel =
        CAPTION_BANNER_COLOR_LABELS.get(String(p.color ?? '#ffffff').toLowerCase()) ?? 'Custom Text';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `Caption Banner Bar · ${colorLabel} (${sz}px) · ${bh}px Bar · ${opacityPct}% Opacity · Quality CRF ${crf}`;
    },
    validate: (p) => (!String(p.text || '').trim() ? 'Caption text cannot be empty.' : null),
    getPreviewOverlay: (p) => ({ text: String(p.text), color: hexToCss(String(p.color)), fontSize: Number(p.size) }),
    buildArgs: (p, ext) => {
      const bh = Math.round(sanitizeNumber(p.barHeight, 96, 48, 220));
      const opacity = sanitizeNumber(p.opacity, 0.72, 0.2, 1);
      const box = `drawbox=x=0:y=ih-${bh}:w=iw:h=${bh}:color=black@${opacity}:t=fill`;
      const dt = buildDrawtextFilter({
        text: String(p.text),
        fontSize: sanitizeNumber(p.size, 42, 18, 100),
        fontColor: String(p.color),
        y: `h-${Math.round(bh / 2)}-text_h/2`,
      });
      return buildVideoFilterArgs(`${box},${dt}`, p, ext, { prefix: 'caption_bar' });
    },
  },

  SrtBurnInTool: {
    id: 'srt-burn-in',
    title: 'SRT Burn-In',
    description: 'Upload an .srt or .vtt subtitle file and burn timed captions directly into your video.',
    extraFile: {
      id: 'subtitleFile',
      label: 'Subtitle File (.srt / .vtt)',
      description: 'Supports SubRip (.srt) and WebVTT (.vtt) subtitle files.',
      accept: '.srt,.vtt,text/plain',
      mountName: 'subtitles.srt',
      required: true,
    },
    params: [
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 36, min: 16, max: 100, step: 2, unit: 'px' },
      { id: 'color', label: 'Text Color', type: 'color', defaultValue: '#ffffff' },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom', options: [
        { label: 'Bottom', value: 'bottom' },
        { label: 'Top', value: 'top' },
      ] },
      { id: 'box', label: 'Subtitle Background Box', type: 'toggle', defaultValue: true },
      { id: 'boxOpacity', label: 'Box Opacity', type: 'slider', defaultValue: 0.65, min: 0.2, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      { label: 'YouTube Bottom Box', values: { size: 36, color: '#ffffff', position: 'bottom', box: true, boxOpacity: 0.65, crf: 18 } },
      { label: 'Cinema Clean Outline', values: { size: 34, color: '#f8fafc', position: 'bottom', box: false, boxOpacity: 0.5, crf: 18 } },
      { label: 'Accessibility High Contrast', values: { size: 44, color: '#facc15', position: 'bottom', box: true, boxOpacity: 0.85, crf: 20 } },
      { label: 'Top Caption Safe Zone', values: { size: 36, color: '#ffffff', position: 'top', box: true, boxOpacity: 0.7, crf: 20 } },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 36, 16, 100));
      const posLabel = SRT_POSITION_LABELS.get(String(p.position ?? 'bottom')) ?? 'Bottom Safe';
      const colorLabel =
        SRT_COLOR_LABELS.get(String(p.color ?? '#ffffff').toLowerCase()) ?? 'Custom Color';
      const boxPct = Math.round(sanitizeNumber(p.boxOpacity, 0.65, 0.2, 1) * 100);
      const boxState = p.box ? `Box ${boxPct}%` : 'Outline Only';
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      return `SRT Burn-In · ${posLabel} · ${colorLabel} (${sz}px) · ${boxState} · Quality CRF ${crf}`;
    },
    validate: (_p, ctx) => {
      if (!ctx.hasExtraFile) return 'Please upload an .srt or .vtt subtitle file first.';
      const cues = parseSRT(ctx.extraFileText || '');
      if (cues.length === 0) return 'No valid SRT/VTT subtitle cues found in the uploaded file.';
      return null;
    },
    buildArgs: (p, ext, ctx) => {
      const y = p.position === 'top' ? '36' : 'h-text_h-48';
      const fontSize = sanitizeNumber(p.size, 36, 16, 100);
      const boxColor = colorWithAlpha('black', 'black', sanitizeNumber(p.boxOpacity, 0.65, 0.2, 1));
      const cues = ctx?.extraFileText ? parseSRT(ctx.extraFileText) : [];
      if (cues.length > 0) {
        const filters = cues.map((cue) =>
          buildDrawtextFilter({
            text: cue.text,
            fontSize,
            fontColor: String(p.color),
            borderW: 2,
            borderColor: 'black',
            box: Boolean(p.box),
            boxColor,
            boxBorderW: 8,
            x: '(w-text_w)/2',
            y,
            enable: `between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})`,
          })
        );
        return buildVideoFilterArgs(filters.join(','), p, ext, { prefix: 'srt_burned' });
      }
      const fallback = buildDrawtextFilter({
        text: 'Subtitle cue',
        fontSize,
        fontColor: String(p.color),
        borderW: 2,
        borderColor: 'black',
        box: Boolean(p.box),
        boxColor,
        boxBorderW: 8,
        x: '(w-text_w)/2',
        y,
      });
      return buildVideoFilterArgs(fallback, p, ext, { prefix: 'srt_burned' });
    },
  },

  AutoCaptionStyleTool: {
    id: 'auto-caption-style',
    title: 'Auto Caption Style Presets',
    description: 'Apply viral creator caption styles (TikTok, YouTube, News, Minimal) to uploaded or on-device Whisper-generated .SRT/.VTT subtitles, or single-line text.',
    badge: 'On-Device Whisper + SRT',
    extraFile: {
      id: 'subtitleFile',
      label: 'Timed Subtitles (.srt / .vtt — optional)',
      description: 'Upload .srt/.vtt or auto-generate timed captions on-device with Whisper; leave empty to style single-line text below.',
      accept: '.srt,.vtt,text/plain',
      mountName: 'subtitles.srt',
      required: false,
    },
    params: [
      { id: 'text', label: 'Single-Line Caption Text (used when no .SRT is loaded)', type: 'text', defaultValue: 'Subscribe for more tips!' },
      { id: 'style', label: 'Style Preset', type: 'select', defaultValue: 'tiktok', options: [
        { label: 'TikTok Bold Yellow', value: 'tiktok' },
        { label: 'YouTube Clean White', value: 'youtube' },
        { label: 'Broadcast News Bar', value: 'news' },
        { label: 'Minimal Cinema', value: 'minimal' },
      ] },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 20, max: 110, step: 2, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'TikTok Viral Bold',
        description:
          'High-impact 58px uppercase yellow creator subtitles with heavy black outline for vertical TikTok, Reels, and YouTube Shorts.',
        values: { style: 'tiktok', size: 58, crf: 20 },
      },
      {
        label: 'YouTube Clean White',
        description:
          'Crisp 46px white subtitles over a subtle semi-transparent black pill at CRF 18 for widescreen tutorials and talking-head videos.',
        values: { style: 'youtube', size: 46, crf: 18 },
      },
      {
        label: 'Broadcast News Bar',
        description:
          'Authoritative 40px uppercase white headlines anchored on a deep navy broadcast lower-third bar at CRF 18 for news and briefings.',
        values: { style: 'news', size: 40, crf: 18 },
      },
      {
        label: 'Minimal Cinema',
        description:
          'Understated 36px soft white theatrical subtitles with subtle drop-shadow lift for documentaries, film trailers, and essays.',
        values: { style: 'minimal', size: 36, crf: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const sz = Math.round(sanitizeNumber(p.size, 48, 20, 110));
      const crf = Math.round(sanitizeNumber(p.crf, 20, 14, 35));
      const styleLabel =
        AUTO_CAPTION_STYLE_LABELS.get(String(p.style)) ?? 'TikTok Bold Yellow (#facc15, UPPERCASE)';
      return `${styleLabel} · ${sz}px · CRF ${crf}`;
    },
    validate: (p, ctx) => {
      if (ctx.hasExtraFile) {
        const cues = parseSRT(ctx.extraFileText || '');
        if (cues.length === 0) return 'No valid SRT/VTT subtitle cues found in the uploaded file.';
        return null;
      }
      return !String(p.text || '').trim() ? 'Caption text cannot be empty (or upload/generate an .srt file).' : null;
    },
    getPreviewOverlay: (p) => ({
      text: p.style === 'tiktok' ? String(p.text).toUpperCase() : String(p.text),
      color: p.style === 'tiktok' ? '#facc15' : '#ffffff',
      fontSize: Number(p.size),
    }),
    buildArgs: (p, ext, ctx) => {
      const sz = Math.round(sanitizeNumber(p.size, 48, 20, 110));
      const cues = ctx?.extraFileText ? parseSRT(ctx.extraFileText) : [];
      if (cues.length > 0) {
        const isTiktok = p.style === 'tiktok';
        const isNews = p.style === 'news';
        const isMinimal = p.style === 'minimal';
        const assContent = buildAssScript(
          {
            fontSize: isMinimal ? Math.max(20, sz - 10) : isNews ? Math.max(24, sz - 8) : sz,
            primaryColor: isTiktok ? '#facc15' : '#ffffff',
            outlineWidth: isTiktok ? 5 : isMinimal ? 1 : 3,
            outlineColor: '#000000',
            bgEnabled: isNews || p.style === 'youtube',
            bgColor: isNews ? '#1e3a8a' : '#000000',
            bgOpacity: isNews ? 0.9 : 0.55,
            bgPadding: 10,
            bold: isTiktok || isNews,
            alignment: 2,
            marginV: isTiktok ? 90 : 48,
          },
          cues.map((cue) => ({
            start: cue.start,
            end: cue.end,
            text: isTiktok || isNews ? cue.text.toUpperCase() : cue.text,
          })),
        );
        return {
          ...buildVideoFilterArgs(buildAssFilter(), p, ext, { prefix: 'styled_caption' }),
          extraInputs: [{ name: CAPTIONS_ASS_FILE, data: assContent }],
        };
      }
      let vf = '';
      if (p.style === 'tiktok') {
        vf = buildDrawtextFilter({ text: String(p.text).toUpperCase(), fontSize: sz, fontColor: 'yellow', borderW: 5, borderColor: 'black', y: 'h-text_h-90' });
      } else if (p.style === 'news') {
        vf = `drawbox=x=0:y=ih-96:w=iw:h=96:color=0x1e3a8a@0.9:t=fill,${buildDrawtextFilter({ text: String(p.text).toUpperCase(), fontSize: Math.max(24, sz - 8), fontColor: 'white', y: 'h-66' })}`;
      } else if (p.style === 'minimal') {
        vf = buildDrawtextFilter({ text: String(p.text), fontSize: Math.max(20, sz - 10), fontColor: 'white', shadowX: 2, shadowY: 2, y: 'h-text_h-48' });
      } else {
        vf = buildDrawtextFilter({ text: String(p.text), fontSize: sz, fontColor: 'white', borderW: 3, box: true, boxColor: 'black@0.5', boxBorderW: 8, y: 'h-text_h-60' });
      }
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'styled_caption' });
    },
  },
};

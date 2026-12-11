import type { Clip, FilterConfig, AspectRatio } from '@/stores/editorStore';
import type { CaptionSegment } from '@/stores/captionsStore';
import { type CaptionStyle } from '@/lib/captionStyles';
import { clampClipSpeed } from '@/lib/clipSpeed';
import { FFMPEG_DEFAULT_FONT_NAME, FFMPEG_FONTS_DIR } from '@/lib/ffmpeg';
import { escapeDrawtext, sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

const MAX_ATEMPO_ITERATIONS = 8;

export type ExportFormat = 'mp4' | 'webm' | 'gif' | 'mp3' | 'mov';

export interface SocialExportPreset {
  id: string;
  label: string;
  platform: string;
  aspectRatio: AspectRatio;
  resolution: string;
  fps: number;
  format: ExportFormat;
  crf: number;
}

export const SOCIAL_EXPORT_PRESETS: SocialExportPreset[] = [
  { id: 'tiktok', label: 'TikTok', platform: 'TikTok', aspectRatio: '9:16', resolution: '1080x1920', fps: 30, format: 'mp4', crf: 21 },
  { id: 'reels', label: 'Instagram Reels', platform: 'Reels', aspectRatio: '9:16', resolution: '1080x1920', fps: 30, format: 'mp4', crf: 21 },
  { id: 'shorts', label: 'YouTube Shorts', platform: 'Shorts', aspectRatio: '9:16', resolution: '1080x1920', fps: 60, format: 'mp4', crf: 20 },
  { id: 'youtube-1080', label: 'YouTube 1080p', platform: 'YouTube', aspectRatio: '16:9', resolution: '1920x1080', fps: 30, format: 'mp4', crf: 18 },
  { id: 'youtube-4k', label: 'YouTube 4K', platform: 'YouTube 4K', aspectRatio: '16:9', resolution: '3840x2160', fps: 60, format: 'mp4', crf: 18 },
];

export interface ExportOptions {
  clips: Clip[];
  format: string;
  quality: string;
  crf?: number;
  fps?: number;
  resolution: string;
  burnCaptions: boolean;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  trimStart?: number;
  trimEnd?: number;
  mediaDuration?: number;
}

export interface ExportVirtualFile {
  name: string;
  content: string;
}

export interface ExportBuildResult {
  args: string[];
  outputFileName: string;
  virtualFiles: ExportVirtualFile[];
}

export interface CaptionWordGroupItem {
  text: string;
  start: number;
  end: number;
}

const ASS_PLAY_RES_X = 1280;
const ASS_PLAY_RES_Y = 720;
const CAPTIONS_ASS_FILE = 'captions.ass';

// types unified in lib/captionStyles.ts

const CRF_MAP: Record<string, number> = { low: 32, medium: 23, high: 18, lossless: 0 };

/** Map editor filter types to FFmpeg filter strings */
export function mapFilter(f: FilterConfig): string | null {
  const p = f.params;
  switch (f.type) {
    case 'blur': return `boxblur=luma_radius=${sanitizeNumber(p.intensity ?? p.radius, 5, 1, 50)}`;
    case 'sharpen': return `unsharp=5:5:${sanitizeNumber(p.intensity ?? p.amount, 1.5, 0, 10)}`;
    case 'brightness': return `eq=brightness=${sanitizeNumber(p.value, 0, -1, 1)}`;
    case 'contrast': return `eq=contrast=${sanitizeNumber(p.value, 1, 0, 3)}`;
    case 'saturation': return `eq=saturation=${sanitizeNumber(p.value, 1, 0, 3)}`;
    case 'color-adjust': {
      const b = sanitizeNumber(p.brightness, 0, -1, 1);
      const c = sanitizeNumber(p.contrast, 1, 0, 3);
      const s = sanitizeNumber(p.saturation, 1, 0, 3);
      return `eq=brightness=${b}:contrast=${c}:saturation=${s}`;
    }
    case 'hue-shift': return `hue=h=${sanitizeNumber(p.value, 0, -360, 360)}`;
    case 'sepia': return 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131';
    case 'vintage': return 'curves=vintage,eq=contrast=1.1:saturation=0.8';
    case 'invert': case 'negate': return 'negate';
    case 'grayscale': case 'black-white': return 'format=gray';
    case 'vignette': return `vignette=angle=${sanitizeNumber(p.intensity ?? p.angle, 0.5, 0, Math.PI)}`;
    case 'film-grain': return `noise=alls=${sanitizeNumber(p.amount, 20, 0, 100)}:allf=t`;
    case 'denoise': return 'hqdn3d=4:3:6:4.5';
    case 'edge-detect': return 'edgedetect';
    case 'emboss': return 'convolution=-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2';
    case 'posterize': return `posterize=${Math.round(sanitizeNumber(p.levels, 4, 2, 256))}`;
    case 'pixelate': {
      const s = Math.round(sanitizeNumber(p.size, 10, 2, 100));
      return `scale=iw/${s}:ih/${s}:flags=neighbor,scale=iw*${s}:ih*${s}:flags=neighbor`;
    }
    case 'rotate': {
      const deg = Number(p.degrees ?? 90);
      if (deg === 90) return 'transpose=1';
      if (deg === 180) return 'transpose=1,transpose=1';
      if (deg === 270) return 'transpose=2';
      return null;
    }
    case 'flip': return p.direction === 'vertical' ? 'vflip' : 'hflip';
    case 'fade-in': return `fade=t=in:st=0:d=${sanitizeNumber(p.duration, 1, 0.05, 60)}`;
    case 'fade-out': return `fade=t=out:st=${sanitizeNumber(p.start, 0, 0, 86400)}:d=${sanitizeNumber(p.duration, 1, 0.05, 60)}`;
    case 'reverse': return 'reverse';
    case 'text-overlay':
    case 'styled-text-overlay': {
      const text = escapeDrawtext(p.text ?? 'Text');
      const size = sanitizeNumber(p.size ?? p.fontSize, 48, 8, 200);
      const color = sanitizeColor(p.color, 'white');
      const x = sanitizeNumber(p.x, 50, 0, 10000);
      const y = sanitizeNumber(p.y, 50, 0, 10000);
      return `drawtext=text=${text}:fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}`;
    }
    default: return null;
  }
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
};

/**
 * Convert a CSS hex color (#RRGGBB or #RGB) and opacity (0..1) into ASS
 * &HAABBGGRR format (ASS alpha is inverted: 00 = opaque, FF = transparent).
 */
export function colorToAss(color: string, opacity = 1): string {
  const normalized = NAMED_COLORS[color.trim().toLowerCase()] ?? color.trim();
  const clampedOpacity = Math.max(0, Math.min(1, opacity));
  const alphaHex = Math.round((1 - clampedOpacity) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

  let hex = normalized.startsWith('#') ? normalized.slice(1) : normalized;
  if (hex.length === 3) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    hex = 'FFFFFF';
  }

  const rr = hex.slice(0, 2).toUpperCase();
  const gg = hex.slice(2, 4).toUpperCase();
  const bb = hex.slice(4, 6).toUpperCase();
  return `&H${alphaHex}${bb}${gg}${rr}`;
}

/** Format seconds into ASS centisecond timestamp H:MM:SS.CC */
export function formatAssTimestamp(seconds: number): string {
  const totalCentiseconds = Math.round(Math.max(0, seconds) * 100);
  const cs = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const s = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const m = totalMinutes % 60;
  const h = Math.floor(totalMinutes / 60);

  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * Escape ASS control sequences (\, {, }) and line breaks so user captions
 * render as literal text without triggering ASS override tags.
 */
export function escapeAssText(text: string): string {
  return text
    .replace(/\r\n|\r|\n/g, '\n')
    .replace(/\\/g, '\\\u200B')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\n/g, '\\N');
}

/** Group caption words into display chunks (by sentence boundaries / pauses) */
export function groupCaptionWords(segments: CaptionSegment[]): CaptionWordGroupItem[][] {
  const allWords = segments.flatMap((s) =>
    s.words.filter((w) => !w.deleted && w.type !== 'silence')
  );

  const groups: CaptionWordGroupItem[][] = [];
  let current: CaptionWordGroupItem[] = [];

  for (const w of allWords) {
    if (current.length > 0) {
      const gap = w.start - current[current.length - 1].end;
      if (gap > 0.5 || current.length >= 10) {
        groups.push(current);
        current = [];
      }
    }
    current.push({ text: w.text, start: w.start, end: w.end });
  }
  if (current.length > 0) groups.push(current);

  return groups;
}

/**
 * Serialize grouped caption words and CaptionStyle into an ASS v4+ script.
 *
 * ASS BorderStyle constraint:
 * - BorderStyle=3 draws an opaque background box using OutlineColour (with
 *   bgOpacity) and Outline as box padding; it cannot simultaneously draw a
 *   separate text outline in a single Dialogue event.
 * - BorderStyle=1 draws text outline (OutlineColour, Outline) and drop shadow
 *   (BackColour, Shadow).
 * When bgOpacity > 0 (including DEFAULT_CAPTION_STYLE), we use BorderStyle=3 so
 * every caption group maps to one Dialogue line while keeping high contrast.
 */
export function buildCaptionsAss(
  groups: CaptionWordGroupItem[][],
  style: CaptionStyle,
): string {
  const rawFamily = style.fontFamily.trim();
  const fontName =
    !rawFamily || rawFamily.toLowerCase() === 'sans-serif'
      ? FFMPEG_DEFAULT_FONT_NAME
      : rawFamily.split(',')[0].replace(/['"]/g, '').trim() || FFMPEG_DEFAULT_FONT_NAME;

  const primaryColour = colorToAss(style.color, 1);
  const hasBox = style.bgOpacity > 0;
  const borderStyle = hasBox ? 3 : 1;
  const outlineColour = hasBox
    ? colorToAss(style.bgColor, style.bgOpacity)
    : colorToAss(style.outlineColor, 1);
  const backColour = colorToAss(style.shadowColor, 1);
  const outline = hasBox
    ? (style.padding > 0 ? style.padding : 8)
    : Math.max(0, style.outlineWidth);
  const shadow = Math.round(Math.hypot(style.shadowX, style.shadowY));
  const bold = style.fontWeight >= 700 ? -1 : 0;
  const spacing = style.letterSpacing ?? 0;

  const clampedY = Math.max(0, Math.min(100, style.y));
  const alignment = clampedY >= 50 ? 2 : 8;
  const marginV =
    clampedY >= 50
      ? Math.round(((100 - clampedY) / 100) * ASS_PLAY_RES_Y)
      : Math.round((clampedY / 100) * ASS_PLAY_RES_Y);

  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${ASS_PLAY_RES_X}`,
    `PlayResY: ${ASS_PLAY_RES_Y}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${style.fontSize},${primaryColour},${primaryColour},${outlineColour},${backColour},${bold},0,0,0,100,100,${spacing},0,${borderStyle},${outline},${shadow},${alignment},32,32,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  for (const group of groups) {
    if (group.length === 0) continue;
    const start = formatAssTimestamp(group[0].start);
    const end = formatAssTimestamp(group[group.length - 1].end);
    const text = escapeAssText(group.map((w) => w.text).join(' '));
    lines.push(`Dialogue: 0,${start},${end},Default,,0,0,0,,${text}`);
  }

  return `${lines.join('\n')}\n`;
}

export function isWebCodecsSupported(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
}

/** Build complete FFmpeg args from editor state */
export function buildExportArgs(options: ExportOptions): ExportBuildResult {
  const { clips, format, quality, resolution, burnCaptions, captions, captionStyle, fps } = options;
  const args: string[] = ['-i', 'input'];
  const virtualFiles: ExportVirtualFile[] = [];

  const clip = clips[0];
  if (clip) {
    const trimStart = sanitizeNumber(clip.trimStart, 0, 0, 86400);
    const trimEnd = sanitizeNumber(clip.trimEnd, 0, 0, 86400);
    const mediaDuration = options.mediaDuration !== undefined
      ? sanitizeNumber(options.mediaDuration, 0, 0, 86400)
      : undefined;
    if (trimStart > 0) args.push('-ss', trimStart.toFixed(3));
    if (trimEnd > 0 && mediaDuration && trimEnd < mediaDuration) {
      args.push('-to', trimEnd.toFixed(3));
    }
  }

  // Audio-only MP3 export
  if (format === 'mp3') {
    const audioFilters: string[] = [];
    if (clip && clip.speed !== 1) {
      let speed = clip.speed;
      while (speed > 2.0) { audioFilters.push('atempo=2.0'); speed /= 2.0; }
      while (speed < 0.5) { audioFilters.push('atempo=0.5'); speed *= 2.0; }
      if (speed !== 1.0) audioFilters.push(`atempo=${speed.toFixed(4)}`);
    }
    if (clip && clip.volume !== 1) {
      audioFilters.push(`volume=${clip.volume.toFixed(2)}`);
    }
    if (clip?.fadeIn && clip.fadeIn > 0) {
      audioFilters.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
    }
    if (clip?.fadeOut && clip.fadeOut > 0 && clip.duration > clip.fadeOut) {
      audioFilters.push(`afade=t=out:st=${(clip.duration - clip.fadeOut).toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
    }
    if (audioFilters.length > 0) args.push('-af', audioFilters.join(','));
    args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '192k', 'output.mp3');
    return { args, outputFileName: 'output.mp3', virtualFiles };
  }

  const videoFilters: string[] = [];
  const safeVolume = clip ? sanitizeNumber(clip.volume, 1, 0, 10) : 1;

  // Speed (video)
  const clipSpeed = clip ? clampClipSpeed(clip.speed) : 1;
  if (clip && clipSpeed !== 1) {
    videoFilters.push(`setpts=PTS/${clipSpeed}`);
  }

  if (clip?.transform) {
    if (clip.transform.flipH) videoFilters.push('hflip');
    if (clip.transform.flipV) videoFilters.push('vflip');
  }

  if (clip) {
    for (const f of clip.filters) {
      const mapped = mapFilter(f);
      if (mapped) videoFilters.push(mapped);
    }
  }

  // Captions (single ASS subtitle filter instead of O(K) drawtext nodes)
  if (burnCaptions && captions.length > 0) {
    const groups = groupCaptionWords(captions);
    if (groups.length > 0) {
      virtualFiles.push({
        name: CAPTIONS_ASS_FILE,
        content: buildCaptionsAss(groups, captionStyle),
      });
      videoFilters.push(`ass=${CAPTIONS_ASS_FILE}:fontsdir=${FFMPEG_FONTS_DIR}`);
    }
  }

  // Resolution
  if (resolution !== 'original') {
    const match = /^(\d+)x(\d+)$/.exec(resolution);
    if (match) {
      const w = Math.round(sanitizeNumber(match[1], 1920, 16, 7680));
      const h = Math.round(sanitizeNumber(match[2], 1080, 16, 4320));
      videoFilters.push(`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`);
    }
  }

  if (format === 'gif') {
    const gifFps = Math.min(fps || 15, 24);
    videoFilters.push(`fps=${gifFps}`);
    if (videoFilters.length > 0) args.push('-vf', videoFilters.join(','));
    args.push('-loop', '0', 'output.gif');
    return { args, outputFileName: 'output.gif', virtualFiles };
  }

  const audioFilters: string[] = [];

  if (clip && clipSpeed !== 1) {
    // atempo only supports 0.5-2.0, chain for extreme values with a defensive iteration cap
    let speed = clipSpeed;
    let iterations = 0;
    while (speed > 2.0 && iterations < MAX_ATEMPO_ITERATIONS) {
      audioFilters.push('atempo=2.0');
      speed /= 2.0;
      iterations++;
    }
    while (speed < 0.5 && iterations < MAX_ATEMPO_ITERATIONS) {
      audioFilters.push('atempo=0.5');
      speed *= 2.0;
      iterations++;
    }
    if (speed !== 1.0) audioFilters.push(`atempo=${speed.toFixed(4)}`);
  }

  if (clip && safeVolume !== 1) {
    audioFilters.push(`volume=${safeVolume.toFixed(2)}`);
  }

  if (clip?.fadeIn && clip.fadeIn > 0) {
    audioFilters.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
  }
  if (clip?.fadeOut && clip.fadeOut > 0 && clip.duration > clip.fadeOut) {
    audioFilters.push(`afade=t=out:st=${(clip.duration - clip.fadeOut).toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
  }

  if (videoFilters.length > 0) {
    args.push('-vf', videoFilters.join(','));
  }
  if (audioFilters.length > 0) {
    args.push('-af', audioFilters.join(','));
  }
  if (fps && fps > 0) {
    args.push('-r', String(fps));
  }

  const crf = options.crf ?? CRF_MAP[quality] ?? 23;
  if (format === 'mp4') {
    args.push('-c:v', 'libx264', '-crf', crf.toString(), '-preset', 'fast');
    if (audioFilters.length === 0) args.push('-c:a', 'aac');
  } else if (format === 'webm') {
    args.push('-c:v', 'libvpx-vp9', '-crf', crf.toString(), '-b:v', '0');
  } else if (format === 'mov') {
    args.push('-c:v', 'libx264', '-crf', crf.toString(), '-preset', 'fast');
  }

  const outputFileName = `output.${format}`;
  args.push(outputFileName);

  return { args, outputFileName, virtualFiles };
}

export function getExportSummary(options: ExportOptions): string[] {
  const items: string[] = [];
  const clip = options.clips[0];

  if (clip) {
    const clipSpeed = clampClipSpeed(clip.speed);
    if (clip.filters.length > 0) items.push(`${clip.filters.length} filter(s)`);
    if (clipSpeed !== 1) items.push(`${clipSpeed}x speed`);
    if (clip.volume !== 1) items.push(`${Math.round(clip.volume * 100)}% volume`);
    if (clip.opacity !== 1) items.push(`${Math.round(clip.opacity * 100)}% opacity`);
    if ((clip.fadeIn ?? 0) > 0 || (clip.fadeOut ?? 0) > 0) items.push('Audio fades');
  }

  if (options.burnCaptions && options.captions.length > 0) {
    const wordCount = options.captions.reduce((n, s) => n + s.words.filter((w) => !w.deleted).length, 0);
    items.push(`${wordCount} caption words`);
  }

  if (options.resolution !== 'original' && options.format !== 'mp3') items.push(options.resolution);
  if (options.fps && options.format !== 'mp3') items.push(`${options.fps} fps`);
  items.push(options.format.toUpperCase());

  return items;
}

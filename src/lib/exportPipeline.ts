import type { Clip, FilterConfig } from '@/stores/editorStore';
import type { CaptionSegment } from '@/stores/captionsStore';

import { type CaptionStyle } from '@/lib/captionStyles';
import { escapeDrawtext, sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

export interface ExportOptions {
  clips: Clip[];
  format: string;
  quality: string;
  resolution: string;
  burnCaptions: boolean;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  trimStart?: number;
  trimEnd?: number;
  mediaDuration?: number;
}

// types unified in lib/captionStyles.ts

const CRF_MAP: Record<string, number> = { low: 35, medium: 23, high: 18, lossless: 0 };

/** Map editor filter types to FFmpeg filter strings */
function mapFilter(f: FilterConfig): string | null {
  const p = f.params;
  switch (f.type) {
    case 'blur': return `boxblur=luma_radius=${sanitizeNumber(p.radius ?? p.intensity, 5, 1, 50)}`;
    case 'sharpen': return `unsharp=5:5:${sanitizeNumber(p.amount ?? p.intensity, 1.5, 0, 10)}`;
    case 'brightness': return `eq=brightness=${sanitizeNumber(p.value, 0, -1, 1)}`;
    case 'contrast': return `eq=contrast=${sanitizeNumber(p.value, 1, 0, 3)}`;
    case 'saturation': return `eq=saturation=${sanitizeNumber(p.value, 1, 0, 3)}`;
    case 'hue-shift': return `hue=h=${sanitizeNumber(p.value, 0, -360, 360)}`;
    case 'sepia': return 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131';
    case 'invert': case 'negate': return 'negate';
    case 'grayscale': return 'format=gray';
    case 'vignette': return `vignette=angle=${sanitizeNumber(p.angle ?? p.intensity, 0.5, 0, Math.PI)}`;
    case 'film-grain': return `noise=alls=${sanitizeNumber(p.amount, 20, 0, 100)}:allf=t`;
    case 'edge-detect': return 'edgedetect';
    case 'emboss': return 'convolution=-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2';
    case 'posterize': return `posterize=${Math.round(sanitizeNumber(p.levels, 4, 2, 256))}`;
    case 'pixelate': {
      const s = Math.round(sanitizeNumber(p.size, 10, 2, 100));
      return `scale=iw/${s}:ih/${s}:flags=neighbor,scale=iw*${s}:ih*${s}:flags=neighbor`;
    }
    case 'text-overlay': {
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

/** Build drawtext filter for a caption group */
function buildCaptionDrawtext(
  words: { text: string; start: number; end: number }[],
  style: CaptionStyle,
): string {
  if (words.length === 0) return '';
  const text = escapeDrawtext(words.map(w => w.text).join(' '));
  const start = sanitizeNumber(words[0].start, 0, 0, 86400);
  const end = sanitizeNumber(words[words.length - 1].end, start, start, 86400);

  const fontSize = sanitizeNumber(style.fontSize, 28, 8, 200);
  const color = sanitizeColor(style.color, 'white');
  const yPct = sanitizeNumber(style.y, 85, 0, 100);
  const outlineWidth = sanitizeNumber(style.outlineWidth, 2, 0, 20);
  const outlineColor = sanitizeColor(style.outlineColor, 'black');
  const shadowX = sanitizeNumber(style.shadowX, 0, -50, 50);
  const shadowY = sanitizeNumber(style.shadowY, 2, -50, 50);
  const shadowColor = sanitizeColor(style.shadowColor, 'black');
  const bgOpacity = sanitizeNumber(style.bgOpacity, 0, 0, 1);

  let filter = `drawtext=text=${text}`;
  filter += `:fontsize=${fontSize}`;
  filter += `:fontcolor=${color}`;
  filter += `:x=(w-text_w)/2`;
  filter += `:y=h*${yPct / 100}-text_h/2`;
  filter += `:borderw=${outlineWidth}`;
  filter += `:bordercolor=${outlineColor}`;
  filter += `:shadowx=${shadowX}:shadowy=${shadowY}:shadowcolor=${shadowColor}`;

  if (bgOpacity > 0) {
    const bgColor = sanitizeColor(style.bgColor, 'black');
    const boxColor = bgColor.includes('@') ? bgColor : `${bgColor}@${bgOpacity}`;
    filter += `:box=1:boxcolor=${boxColor}:boxborderw=8`;
  }

  filter += `:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`;
  return filter;
}

/** Group caption words into display chunks (by sentence boundaries / pauses) */
function groupCaptionWords(segments: CaptionSegment[]): { text: string; start: number; end: number }[][] {
  const allWords = segments.flatMap(s =>
    s.words.filter(w => !w.deleted && w.type !== 'silence')
  );

  const groups: { text: string; start: number; end: number }[][] = [];
  let current: { text: string; start: number; end: number }[] = [];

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

/** Build complete FFmpeg args from editor state */
export function buildExportArgs(options: ExportOptions): { args: string[]; outputFileName: string } {
  const { clips, format, quality, resolution, burnCaptions, captions, captionStyle } = options;
  const args: string[] = ['-i', 'input'];

  // Trim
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

  // Build video filter chain
  const videoFilters: string[] = [];
  const safeSpeed = clip ? sanitizeNumber(clip.speed, 1, 0.1, 16) : 1;
  const safeVolume = clip ? sanitizeNumber(clip.volume, 1, 0, 10) : 1;

  // Speed (video)
  if (clip && safeSpeed !== 1) {
    videoFilters.push(`setpts=PTS/${safeSpeed}`);
  }

  // Clip filters
  if (clip) {
    for (const f of clip.filters) {
      const mapped = mapFilter(f);
      if (mapped) videoFilters.push(mapped);
    }
  }

  // Captions
  if (burnCaptions && captions.length > 0) {
    const groups = groupCaptionWords(captions);
    for (const group of groups) {
      const dt = buildCaptionDrawtext(group, captionStyle);
      if (dt) videoFilters.push(dt);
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

  // Build audio filter chain
  const audioFilters: string[] = [];

  if (clip && safeSpeed !== 1) {
    // atempo only supports 0.5-2.0, chain for extreme values
    let speed = safeSpeed;
    while (speed > 2.0) { audioFilters.push('atempo=2.0'); speed /= 2.0; }
    while (speed < 0.5) { audioFilters.push('atempo=0.5'); speed *= 2.0; }
    if (speed !== 1.0) audioFilters.push(`atempo=${speed.toFixed(4)}`);
  }

  if (clip && safeVolume !== 1) {
    audioFilters.push(`volume=${safeVolume.toFixed(2)}`);
  }

  // Apply filters
  if (videoFilters.length > 0) {
    args.push('-vf', videoFilters.join(','));
  }
  if (audioFilters.length > 0) {
    args.push('-af', audioFilters.join(','));
  }

  // Codec
  const crf = CRF_MAP[quality] ?? 23;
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

  return { args, outputFileName };
}

/** Get a summary of what will be included in the export */
export function getExportSummary(options: ExportOptions): string[] {
  const items: string[] = [];
  const clip = options.clips[0];

  if (clip) {
    if (clip.filters.length > 0) items.push(`${clip.filters.length} filter(s)`);
    if (clip.speed !== 1) items.push(`${clip.speed}x speed`);
    if (clip.volume !== 1) items.push(`${Math.round(clip.volume * 100)}% volume`);
    if (clip.opacity !== 1) items.push(`${Math.round(clip.opacity * 100)}% opacity`);
  }

  if (options.burnCaptions && options.captions.length > 0) {
    const wordCount = options.captions.reduce((n, s) => n + s.words.filter(w => !w.deleted).length, 0);
    items.push(`${wordCount} caption words`);
  }

  if (options.resolution !== 'original') items.push(options.resolution);

  return items;
}

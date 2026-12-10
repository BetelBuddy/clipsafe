import type { Clip, FilterConfig, AspectRatio } from '@/stores/editorStore';
import type { CaptionSegment } from '@/stores/captionsStore';
import { type CaptionStyle } from '@/lib/captionStyles';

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

const CRF_MAP: Record<string, number> = { low: 32, medium: 23, high: 18, lossless: 0 };

/** Map editor filter types to FFmpeg filter strings */
export function mapFilter(f: FilterConfig): string | null {
  const p = f.params;
  switch (f.type) {
    case 'blur': return `boxblur=luma_radius=${p.intensity ?? p.radius ?? 5}`;
    case 'sharpen': return `unsharp=5:5:${p.intensity ?? p.amount ?? 1.5}`;
    case 'brightness': return `eq=brightness=${p.value ?? 0}`;
    case 'contrast': return `eq=contrast=${p.value ?? 1}`;
    case 'saturation': return `eq=saturation=${p.value ?? 1}`;
    case 'color-adjust': {
      const b = p.brightness ?? 0;
      const c = p.contrast ?? 1;
      const s = p.saturation ?? 1;
      return `eq=brightness=${b}:contrast=${c}:saturation=${s}`;
    }
    case 'hue-shift': return `hue=h=${p.value ?? 0}`;
    case 'sepia': return 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131';
    case 'vintage': return 'curves=vintage,eq=contrast=1.1:saturation=0.8';
    case 'invert': case 'negate': return 'negate';
    case 'grayscale': case 'black-white': return 'format=gray';
    case 'vignette': return `vignette=angle=${p.intensity ?? p.angle ?? 0.5}`;
    case 'film-grain': return `noise=alls=${p.amount ?? 20}:allf=t`;
    case 'denoise': return 'hqdn3d=4:3:6:4.5';
    case 'edge-detect': return 'edgedetect';
    case 'emboss': return 'convolution=-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2';
    case 'posterize': return `posterize=${p.levels ?? 4}`;
    case 'pixelate': {
      const s = p.size ?? 10;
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
    case 'fade-in': return `fade=t=in:st=0:d=${p.duration ?? 1}`;
    case 'fade-out': return `fade=t=out:st=${p.start ?? 0}:d=${p.duration ?? 1}`;
    case 'reverse': return 'reverse';
    case 'text-overlay':
    case 'styled-text-overlay': {
      const text = escapeDrawtext(String(p.text ?? 'Text'));
      return `drawtext=text='${text}':fontsize=${p.fontSize ?? p.size ?? 48}:fontcolor=${p.color ?? 'white'}:x=${p.x ?? '(w-text_w)/2'}:y=${p.y ?? '(h-text_h)/2'}`;
    }
    default: return null;
  }
}

/** Escape text for FFmpeg drawtext */
function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/;/g, '\\;')
    .replace(/%/g, '%%');
}

function buildCaptionDrawtext(
  words: { text: string; start: number; end: number }[],
  style: CaptionStyle,
): string {
  if (words.length === 0) return '';
  const text = escapeDrawtext(words.map((w) => w.text).join(' '));
  const start = words[0].start;
  const end = words[words.length - 1].end;

  let filter = `drawtext=text='${text}'`;
  filter += `:fontsize=${style.fontSize}`;
  filter += `:fontcolor=${style.color}`;
  filter += `:x=(w-text_w)/2`;
  filter += `:y=h*${style.y / 100}-text_h/2`;
  filter += `:borderw=${style.outlineWidth}`;
  filter += `:bordercolor=${style.outlineColor}`;
  filter += `:shadowx=${style.shadowX}:shadowy=${style.shadowY}:shadowcolor=${style.shadowColor}`;

  if (style.bgOpacity > 0) {
    filter += `:box=1:boxcolor=${style.bgColor}@${style.bgOpacity}:boxborderw=8`;
  }

  filter += `:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`;
  return filter;
}

function groupCaptionWords(segments: CaptionSegment[]): { text: string; start: number; end: number }[][] {
  const allWords = segments.flatMap((s) =>
    s.words.filter((w) => !w.deleted && w.type !== 'silence')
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

export function isWebCodecsSupported(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
}

/** Build complete FFmpeg args from editor state */
export function buildExportArgs(options: ExportOptions): { args: string[]; outputFileName: string } {
  const { clips, format, quality, resolution, burnCaptions, captions, captionStyle, fps } = options;
  const args: string[] = ['-i', 'input'];

  const clip = clips[0];
  if (clip) {
    if (clip.trimStart > 0) args.push('-ss', clip.trimStart.toFixed(3));
    if (clip.trimEnd > 0 && options.mediaDuration && clip.trimEnd < options.mediaDuration) {
      args.push('-to', clip.trimEnd.toFixed(3));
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
    return { args, outputFileName: 'output.mp3' };
  }

  const videoFilters: string[] = [];

  if (clip && clip.speed !== 1) {
    videoFilters.push(`setpts=PTS/${clip.speed}`);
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

  if (burnCaptions && captions.length > 0) {
    const groups = groupCaptionWords(captions);
    for (const group of groups) {
      const dt = buildCaptionDrawtext(group, captionStyle);
      if (dt) videoFilters.push(dt);
    }
  }

  if (resolution !== 'original' && resolution.includes('x')) {
    const [w, h] = resolution.split('x');
    videoFilters.push(`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`);
  }

  if (format === 'gif') {
    const gifFps = Math.min(fps || 15, 24);
    videoFilters.push(`fps=${gifFps}`);
    if (videoFilters.length > 0) args.push('-vf', videoFilters.join(','));
    args.push('-loop', '0', 'output.gif');
    return { args, outputFileName: 'output.gif' };
  }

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

  return { args, outputFileName };
}

export function getExportSummary(options: ExportOptions): string[] {
  const items: string[] = [];
  const clip = options.clips[0];

  if (clip) {
    if (clip.filters.length > 0) items.push(`${clip.filters.length} filter(s)`);
    if (clip.speed !== 1) items.push(`${clip.speed}x speed`);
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

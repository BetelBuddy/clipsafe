import type { Clip, FilterConfig, AspectRatio, Track, TimelineChapter } from '@/stores/editorStore';
import type { CaptionSegment } from '@/stores/captionsStore';
import { type CaptionStyle } from '@/lib/captionStyles';
import { clampClipSpeed } from '@/lib/clipSpeed';
import { FFMPEG_FONTS_DIR } from '@/lib/ffmpeg';
import {
  ASS_PLAY_RES_X,
  ASS_PLAY_RES_Y,
  CAPTIONS_ASS_FILE,
  buildAssFilter,
  buildAssScript,
  colorToAss,
  escapeAssText,
  formatAssTimestamp,
  resolveAssFontName,
  type AssDialogueEvent,
} from '@/lib/assBuilder';
import { escapeDrawtext, sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';
import { groupActiveCaptionWords } from '@/lib/subtitleUtils';
import {
  clampTransitionDuration,
  normalizeTransitionType,
  resolveXfadeTransition,
} from '@/lib/transitions';

export { colorToAss, escapeAssText, formatAssTimestamp };

const MAX_ATEMPO_ITERATIONS = 8;

export type ExportFormat = 'mp4' | 'webm' | 'gif' | 'mp3' | 'wav' | 'mov';
export type FramingMode = 'auto-reframe' | 'center-crop' | 'letterbox';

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

export interface ExportInOutRange {
  start: number;
  end: number;
}

export interface ExportOptions {
  clips: Clip[];
  tracks?: Track[];
  chapters?: TimelineChapter[];
  inOutRange?: ExportInOutRange | null;
  format: string;
  quality: string;
  crf?: number;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  fps?: number;
  resolution: string;
  framingMode?: FramingMode;
  reframeCropFilter?: string;
  burnCaptions: boolean;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  mediaDuration?: number;
}

export interface SlicedTimelineForExport {
  clips: Clip[];
  captions: CaptionSegment[];
  chapters: TimelineChapter[];
  rangeDuration: number;
}

/**
 * Slices and clamps overlapping clips (video, audio, image, text, overlay),
 * captions, and chapters to `[rangeStart, rangeEnd]` and rebases all timeline
 * timestamps by `-rangeStart` so only the selected section is rendered.
 */
export function sliceTimelineForExportRange(input: {
  clips: Clip[];
  captions?: CaptionSegment[];
  chapters?: TimelineChapter[];
  rangeStart: number;
  rangeEnd: number;
}): SlicedTimelineForExport {
  const rangeStart = Number.isFinite(input.rangeStart) ? Math.max(0, input.rangeStart) : 0;
  const rangeEnd = Number.isFinite(input.rangeEnd) ? Math.max(rangeStart, input.rangeEnd) : rangeStart;
  const rangeDuration = Number((rangeEnd - rangeStart).toFixed(3));

  if (rangeDuration <= 0) {
    return {
      clips: input.clips,
      captions: input.captions ?? [],
      chapters: input.chapters ?? [],
      rangeDuration: 0,
    };
  }

  const slicedClips: Clip[] = [];
  for (const clip of input.clips) {
    if (clip.disabled) continue;
    const clipStart = clip.startOnTimeline;
    const clipEnd = clip.startOnTimeline + clip.duration;
    if (clipEnd <= rangeStart || clipStart >= rangeEnd) continue;

    const overlapStart = Math.max(clipStart, rangeStart);
    const overlapEnd = Math.min(clipEnd, rangeEnd);
    const newDuration = Number((overlapEnd - overlapStart).toFixed(3));
    if (newDuration <= 0.001) continue;

    const leftCut = overlapStart - clipStart;
    const speed = clampClipSpeed(clip.speed);
    const newTrimStart = Number((clip.trimStart + leftCut * speed).toFixed(3));
    const newTrimEnd = Number((newTrimStart + newDuration * speed).toFixed(3));
    const newStartOnTimeline = Number((overlapStart - rangeStart).toFixed(3));

    slicedClips.push({
      ...clip,
      startOnTimeline: newStartOnTimeline,
      duration: newDuration,
      trimStart: newTrimStart,
      trimEnd: newTrimEnd,
    });
  }

  const slicedCaptions: CaptionSegment[] = [];
  for (const seg of input.captions ?? []) {
    if (seg.end <= rangeStart || seg.start >= rangeEnd) continue;
    const rebasedWords = seg.words
      .filter((w) => w.end > rangeStart && w.start < rangeEnd)
      .map((w) => ({
        ...w,
        start: Number(Math.max(0, w.start - rangeStart).toFixed(3)),
        end: Number(Math.min(rangeDuration, w.end - rangeStart).toFixed(3)),
      }))
      .filter((w) => w.end > w.start);

    const segStart = Number(Math.max(0, seg.start - rangeStart).toFixed(3));
    const segEnd = Number(Math.min(rangeDuration, seg.end - rangeStart).toFixed(3));
    if (segEnd <= segStart || rebasedWords.length === 0) continue;

    slicedCaptions.push({
      ...seg,
      start: segStart,
      end: segEnd,
      words: rebasedWords,
    });
  }

  const slicedChapters: TimelineChapter[] = [];
  for (const ch of input.chapters ?? []) {
    if (ch.time < rangeStart || ch.time > rangeEnd) continue;
    slicedChapters.push({
      ...ch,
      time: Number((ch.time - rangeStart).toFixed(3)),
    });
  }

  return {
    clips: slicedClips,
    captions: slicedCaptions,
    chapters: slicedChapters,
    rangeDuration,
  };
}

export interface ExportVirtualFile {
  name: string;
  content: string;
}

export interface ExportBuildResult {
  args: string[];
  outputFileName: string;
  virtualFiles: ExportVirtualFile[];
  inputClipIds?: string[];
}

export interface CaptionWordGroupItem {
  text: string;
  start: number;
  end: number;
}

export interface CaptionTrimRange {
  trimStart?: number;
  trimDuration?: number;
}

// types unified in lib/captionStyles.ts

const CRF_MAP: Record<string, number> = { low: 32, medium: 23, high: 18, lossless: 0 };

/** Return a track's sanitized audio volume multiplier (0..2, defaults to 1). */
export function getTrackVolumeForExport(track: Track | undefined): number {
  if (!track || typeof track.volume !== 'number' || !Number.isFinite(track.volume)) return 1;
  return Math.round(Math.max(0, Math.min(2, track.volume)) * 100) / 100;
}

/** Check whether a track's audio should be heard on export (respects mute and solo). */
export function isTrackAudibleForExport(track: Track | undefined, tracks: Track[] | undefined): boolean {
  if (!track || !tracks || tracks.length === 0) return true;
  if (track.muted) return false;
  const hasSolo = tracks.some((t) => Boolean(t.solo));
  if (hasSolo && !track.solo) return false;
  return true;
}

/** Check whether a visual/text/overlay track should be visible on export. */
export function isTrackVisibleForExport(track: Track | undefined): boolean {
  if (!track) return true;
  return track.visible !== false;
}

/** Filter clips according to track visibility, mute, and solo states. */
export function filterClipsForExport(
  clips: Clip[],
  tracks?: Track[],
): {
  visualClips: Clip[];
  textClips: Clip[];
  audioClips: Clip[];
  primaryAudioMuted: boolean;
} {
  const trackMap = new Map((tracks ?? []).map((t) => [t.id, t]));
  const enabledClips = clips.filter((c) => !c.disabled);

  const textClips = enabledClips.filter((c) => {
    if (c.type !== 'text' || !c.textContent || c.textContent.text.trim().length === 0) return false;
    return isTrackVisibleForExport(trackMap.get(c.trackId));
  });

  const visualClips = enabledClips
    .filter((c) => {
      if (c.type === 'text' || c.type === 'audio') return false;
      return isTrackVisibleForExport(trackMap.get(c.trackId));
    })
    .sort((a, b) => a.startOnTimeline - b.startOnTimeline);

  const audioClips = enabledClips
    .filter((c) => {
      if (c.type !== 'audio') return false;
      return isTrackAudibleForExport(trackMap.get(c.trackId), tracks);
    })
    .sort((a, b) => a.startOnTimeline - b.startOnTimeline);

  const primaryVisual = visualClips[0];
  const primaryAudioMuted = primaryVisual
    ? !isTrackAudibleForExport(trackMap.get(primaryVisual.trackId), tracks)
    : audioClips.length === 0 && Boolean(tracks && tracks.length > 0 && enabledClips.length > 0);

  return { visualClips, textClips, audioClips, primaryAudioMuted };
}

function buildFramingFilter(
  resolution: string,
  framingMode: FramingMode = 'letterbox',
  reframeCropFilter?: string,
): string | null {
  if (resolution === 'original') return null;
  const match = /^(\d+)x(\d+)$/.exec(resolution);
  if (!match) return null;

  const w = Math.max(2, Math.floor(sanitizeNumber(match[1], 1920, 16, 7680) / 2) * 2);
  const h = Math.max(2, Math.floor(sanitizeNumber(match[2], 1080, 16, 4320) / 2) * 2);

  if (framingMode === 'auto-reframe' && reframeCropFilter && /^[a-z0-9_:=,./()-]+$/i.test(reframeCropFilter)) {
    return reframeCropFilter;
  }
  if (framingMode === 'center-crop' || framingMode === 'auto-reframe') {
    return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
}

/** Map editor filter types to FFmpeg filter strings */
export function mapFilter(f: FilterConfig, clipDuration?: number): string | null {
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
    case 'fade-out': {
      const d = sanitizeNumber(p.duration, 1, 0.05, 60);
      const defaultStart = clipDuration !== undefined && Number.isFinite(clipDuration)
        ? Math.max(0, clipDuration - d)
        : 0;
      const st = p.start !== undefined
        ? sanitizeNumber(p.start, defaultStart, 0, 86400)
        : defaultStart;
      return `fade=t=out:st=${st}:d=${d}`;
    }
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

/** Group caption words into display chunks (by sentence boundaries / pauses) */
export function groupCaptionWords(segments: CaptionSegment[]): CaptionWordGroupItem[][] {
  return groupActiveCaptionWords(segments, { maxGapSeconds: 0.5, maxWordsPerGroup: 10 }).map(
    (group) => group.map((w) => ({ text: w.text, start: w.start, end: w.end })),
  );
}

/**
 * Serialize grouped caption words and CaptionStyle into an ASS v4+ script.
 *
 * When `trimRange` is supplied (for input-side trimmed exports), timestamps are
 * shifted by `-trimStart` and clamped/filtered to `[0, trimDuration]`.
 */
export function buildCaptionsAss(
  groups: CaptionWordGroupItem[][],
  style: CaptionStyle,
  trimRange?: CaptionTrimRange,
): string {
  const fontName = resolveAssFontName(style.fontFamily);
  const hasBox = style.bgOpacity > 0;
  const shadow = Math.round(Math.hypot(style.shadowX, style.shadowY));
  const clampedY = Math.max(0, Math.min(100, style.y));
  const alignment = clampedY >= 50 ? 2 : 8;
  const marginV =
    clampedY >= 50
      ? Math.round(((100 - clampedY) / 100) * ASS_PLAY_RES_Y)
      : Math.round((clampedY / 100) * ASS_PLAY_RES_Y);

  const trimStart = Math.max(0, trimRange?.trimStart ?? 0);
  const trimDuration =
    trimRange?.trimDuration !== undefined && Number.isFinite(trimRange.trimDuration)
      ? Math.max(0, trimRange.trimDuration)
      : undefined;

  const events: AssDialogueEvent[] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    const shiftedStart = group[0].start - trimStart;
    const shiftedEnd = group[group.length - 1].end - trimStart;

    if (shiftedEnd <= 0) continue;
    if (trimDuration !== undefined && shiftedStart >= trimDuration) continue;

    const clampedStart = Math.max(0, shiftedStart);
    const clampedEnd = trimDuration !== undefined ? Math.min(trimDuration, shiftedEnd) : shiftedEnd;
    if (clampedEnd <= clampedStart) continue;

    events.push({
      start: clampedStart,
      end: clampedEnd,
      text: group.map((w) => w.text).join(' '),
    });
  }

  return buildAssScript(
    {
      name: 'Default',
      fontName,
      fontSize: style.fontSize,
      primaryColor: style.color,
      outlineColor: style.outlineColor,
      outlineWidth: Math.max(0, style.outlineWidth),
      bgEnabled: hasBox,
      bgColor: style.bgColor,
      bgOpacity: style.bgOpacity,
      bgPadding: style.padding > 0 ? style.padding : 8,
      shadowColor: style.shadowColor,
      shadowDistance: shadow,
      bold: style.fontWeight >= 700,
      spacing: style.letterSpacing ?? 0,
      alignment,
      marginL: 32,
      marginR: 32,
      marginV,
    },
    events,
    { playResX: ASS_PLAY_RES_X, playResY: ASS_PLAY_RES_Y },
  );
}

export function isWebCodecsSupported(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
}

/**
 * Compile a text-track clip's `textContent` into an FFmpeg `drawtext` filter expression.
 */
export function buildTextClipDrawtextFilter(clip: Clip, trimOffset = 0): string | null {
  const cfg = clip.textContent;
  if (!cfg || !cfg.text.trim()) return null;

  const text = escapeDrawtext(cfg.text);
  const scale = clip.transform?.scale ?? 1;
  const fontSize = Math.round(sanitizeNumber(cfg.fontSize * scale, 48, 8, 240));
  const color = sanitizeColor(cfg.color, 'white');
  const offsetX = sanitizeNumber(clip.transform?.x ?? 0, 0, -100, 100);
  const offsetY = sanitizeNumber(clip.transform?.y ?? 0, 0, -100, 100);

  let xExpr = `(w-text_w)/2+(${offsetX}/100)*w`;
  if (cfg.align === 'left') {
    xExpr = `w*0.08+(${offsetX}/100)*w`;
  } else if (cfg.align === 'right') {
    xExpr = `w*0.92-text_w+(${offsetX}/100)*w`;
  }
  const yExpr = `(h-text_h)/2+(${offsetY}/100)*h`;

  const parts = [
    `text=${text}`,
    `fontsize=${fontSize}`,
    `fontcolor=${color}`,
    `x=${xExpr}`,
    `y=${yExpr}`,
  ];

  const bg = cfg.backgroundColor?.trim();
  if (bg && bg.toLowerCase() !== 'transparent') {
    const safeBg = sanitizeColor(bg, 'black@0.45');
    parts.push('box=1', `boxcolor=${safeBg}`, 'boxborderw=8');
  }

  const start = Math.max(0, clip.startOnTimeline - trimOffset);
  const end = Math.max(start + 0.05, clip.startOnTimeline + clip.duration - trimOffset);
  parts.push(`enable='between(t,${start.toFixed(3)},${end.toFixed(3)})'`);

  return `drawtext=${parts.join(':')}`;
}

/** Build complete FFmpeg args from editor state */
export function buildExportArgs(options: ExportOptions): ExportBuildResult {
  const {
    clips: rawClips,
    tracks,
    chapters: rawChapters,
    inOutRange,
    format,
    quality,
    resolution,
    framingMode = 'letterbox',
    reframeCropFilter,
    burnCaptions,
    captions: rawCaptions,
    captionStyle,
    fps,
  } = options;
  const args: string[] = [];
  const virtualFiles: ExportVirtualFile[] = [];

  const hasValidRange = Boolean(
    inOutRange &&
      Number.isFinite(inOutRange.start) &&
      Number.isFinite(inOutRange.end) &&
      inOutRange.start >= 0 &&
      inOutRange.end > inOutRange.start,
  );
  const sliced = hasValidRange && inOutRange
    ? sliceTimelineForExportRange({
        clips: rawClips,
        captions: rawCaptions,
        chapters: rawChapters,
        rangeStart: inOutRange.start,
        rangeEnd: inOutRange.end,
      })
    : null;

  const clips = sliced ? sliced.clips : rawClips;
  const captions = sliced ? sliced.captions : rawCaptions;

  const { visualClips, textClips, audioClips, primaryAudioMuted } = filterClipsForExport(clips, tracks);

  const isAudioOnly = format === 'mp3' || format === 'wav';
  const hasMultiClipTransitions =
    !isAudioOnly &&
    visualClips.length >= 2 &&
    visualClips.some(
      (c, idx) =>
        (idx > 0 && Boolean(normalizeTransitionType(c.transitionIn))) ||
        (idx < visualClips.length - 1 && Boolean(normalizeTransitionType(c.transitionOut))),
    );

  // Multi-clip xfade transition export graph
  if (hasMultiClipTransitions) {
    const inputClipIds = visualClips.map((c) => c.id);
    for (let i = 0; i < visualClips.length; i++) {
      const vc = visualClips[i];
      const ts = sanitizeNumber(vc.trimStart, 0, 0, 86400);
      const dur = sanitizeNumber(vc.duration, 5, 0.1, 86400);
      if (ts > 0) args.push('-ss', ts.toFixed(3));
      args.push('-t', dur.toFixed(3));
      args.push('-i', `input${i}`);
    }

    const resMatch = resolution !== 'original' ? /^(\d+)x(\d+)$/.exec(resolution) : null;
    const scaleW = resMatch ? Math.max(2, Math.floor(sanitizeNumber(resMatch[1], 1920, 16, 7680) / 2) * 2) : 1920;
    const scaleH = resMatch ? Math.max(2, Math.floor(sanitizeNumber(resMatch[2], 1080, 16, 4320) / 2) * 2) : 1080;
    const targetFps = fps && fps > 0 ? fps : 30;
    const framingExpr =
      buildFramingFilter(`${scaleW}x${scaleH}`, framingMode, reframeCropFilter) ??
      `scale=${scaleW}:${scaleH}:force_original_aspect_ratio=decrease,pad=${scaleW}:${scaleH}:(ow-iw)/2:(oh-ih)/2`;
    const normFilter = `${framingExpr},setsar=1,fps=${targetFps},format=yuv420p`;

    const graphParts: string[] = [];
    for (let i = 0; i < visualClips.length; i++) {
      const vc = visualClips[i];
      const perClipFilters: string[] = [];
      const clipSpeed = clampClipSpeed(vc.speed);
      if (clipSpeed !== 1) perClipFilters.push(`setpts=PTS/${clipSpeed}`);
      if (vc.transform?.flipH) perClipFilters.push('hflip');
      if (vc.transform?.flipV) perClipFilters.push('vflip');
      for (const f of vc.filters) {
        const mapped = mapFilter(f, vc.duration);
        if (mapped) perClipFilters.push(mapped);
      }
      perClipFilters.push(normFilter);
      graphParts.push(`[${i}:v]${perClipFilters.join(',')}[v${i}]`);
    }

    let currentLabel = 'v0';
    let timelineCursor = visualClips[0].duration;
    for (let i = 1; i < visualClips.length; i++) {
      const prevClip = visualClips[i - 1];
      const nextClip = visualClips[i];
      const transitionId =
        normalizeTransitionType(nextClip.transitionIn) ??
        normalizeTransitionType(prevClip.transitionOut);
      const xfadeType = resolveXfadeTransition(transitionId);
      const dur = transitionId
        ? clampTransitionDuration(
            nextClip.duration,
            prevClip.duration,
            nextClip.transitionDuration ?? prevClip.transitionDuration,
          )
        : 0.05;
      const offset = Math.max(0, timelineCursor - dur);
      const outLabel = `xf${i}`;
      graphParts.push(
        `[${currentLabel}][v${i}]xfade=transition=${xfadeType}:duration=${dur.toFixed(3)}:offset=${offset.toFixed(3)}[${outLabel}]`,
      );
      currentLabel = outLabel;
      timelineCursor = offset + nextClip.duration;
    }

    const postFilters: string[] = [];
    for (const tc of textClips) {
      const dt = buildTextClipDrawtextFilter(tc, 0);
      if (dt) postFilters.push(dt);
    }

    if (burnCaptions && captions.length > 0) {
      const groups = groupCaptionWords(captions);
      if (groups.length > 0) {
        const assContent = buildCaptionsAss(groups, captionStyle);
        if (assContent.includes('\nDialogue:')) {
          virtualFiles.push({ name: CAPTIONS_ASS_FILE, content: assContent });
          postFilters.push(buildAssFilter(CAPTIONS_ASS_FILE, FFMPEG_FONTS_DIR));
        }
      }
    }

    if (postFilters.length > 0) {
      graphParts.push(`[${currentLabel}]${postFilters.join(',')}[vout]`);
      currentLabel = 'vout';
    }

    args.push('-filter_complex', graphParts.join(';'), '-map', `[${currentLabel}]`);
    if (primaryAudioMuted) {
      args.push('-an');
    } else {
      args.push('-map', '0:a?');
    }

    if (format === 'gif') {
      const gifFps = Math.min(fps || 15, 24);
      args.push('-r', String(gifFps), '-loop', '0', 'output.gif');
      return { args, outputFileName: 'output.gif', virtualFiles, inputClipIds };
    }

    if (fps && fps > 0) args.push('-r', String(fps));
    const crf = options.crf ?? CRF_MAP[quality] ?? 23;
    const targetVideoKbps =
      options.videoBitrateKbps && Number.isFinite(options.videoBitrateKbps) && options.videoBitrateKbps > 0
        ? Math.round(sanitizeNumber(options.videoBitrateKbps, 1200, 150, 25000))
        : undefined;
    const targetAudioKbps =
      options.audioBitrateKbps && Number.isFinite(options.audioBitrateKbps) && options.audioBitrateKbps > 0
        ? Math.round(sanitizeNumber(options.audioBitrateKbps, 128, 32, 320))
        : undefined;

    if (format === 'mp4' || format === 'mov') {
      if (targetVideoKbps) {
        const maxrate = Math.round(targetVideoKbps * 1.25);
        const bufsize = Math.round(targetVideoKbps * 2);
        args.push(
          '-c:v', 'libx264',
          '-b:v', `${targetVideoKbps}k`,
          '-maxrate', `${maxrate}k`,
          '-bufsize', `${bufsize}k`,
          '-preset', 'fast',
        );
      } else {
        args.push('-c:v', 'libx264', '-crf', crf.toString(), '-preset', 'fast');
      }
      if (!primaryAudioMuted) {
        args.push('-c:a', 'aac');
        if (targetAudioKbps) args.push('-b:a', `${targetAudioKbps}k`);
      }
    } else if (format === 'webm') {
      args.push('-c:v', 'libvpx-vp9', '-crf', crf.toString(), '-b:v', '0');
    }

    const outputFileName = `output.${format}`;
    args.push(outputFileName);
    return { args, outputFileName, virtualFiles, inputClipIds };
  }

  const clip = isAudioOnly
    ? (audioClips[0] ?? (primaryAudioMuted ? undefined : visualClips[0]) ?? clips[0])
    : (visualClips[0] ?? audioClips[0]);
  let trimStart = 0;
  let trimDuration: number | undefined;

  if (clip) {
    trimStart = sanitizeNumber(clip.trimStart, 0, 0, 86400);
    const trimEnd = sanitizeNumber(clip.trimEnd, 0, 0, 86400);
    const mediaDuration = options.mediaDuration !== undefined
      ? sanitizeNumber(options.mediaDuration, 0, 0, 86400)
      : undefined;

    if (trimStart > 0) {
      args.push('-ss', trimStart.toFixed(3));
    }
    const shouldEmitDuration =
      trimEnd > trimStart &&
      (hasValidRange || (mediaDuration !== undefined && mediaDuration > 0 && trimEnd < mediaDuration));
    if (shouldEmitDuration) {
      trimDuration = trimEnd - trimStart;
      args.push('-t', trimDuration.toFixed(3));
    }
  }

  args.push('-i', 'input');

  // Audio-only MP3 / WAV export
  if (isAudioOnly) {
    const audioFilters: string[] = [];
    const trackMap = new Map((tracks ?? []).map((t) => [t.id, t]));
    const clipAudible = clip ? isTrackAudibleForExport(trackMap.get(clip.trackId), tracks) : false;

    if (!clipAudible) {
      audioFilters.push('volume=0.00');
    } else {
      if (clip && clip.speed !== 1) {
        let speed = clampClipSpeed(clip.speed);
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
      const trackVolume = clip ? getTrackVolumeForExport(trackMap.get(clip.trackId)) : 1;
      const effectiveAudioVolume = clip ? sanitizeNumber(clip.volume * trackVolume, 1, 0, 20) : 1;
      if (clip && Math.abs(effectiveAudioVolume - 1) > 0.001) {
        audioFilters.push(`volume=${effectiveAudioVolume.toFixed(2)}`);
      }
      if (clip?.fadeIn && clip.fadeIn > 0) {
        audioFilters.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
      }
      if (clip?.fadeOut && clip.fadeOut > 0) {
        const fadeOutStart = Math.max(0, clip.duration - clip.fadeOut);
        audioFilters.push(`afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
      }
    }
    if (audioFilters.length > 0) args.push('-af', audioFilters.join(','));
    if (format === 'wav') {
      args.push('-vn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', 'output.wav');
      return { args, outputFileName: 'output.wav', virtualFiles };
    }
    const mp3BitrateKbps =
      options.audioBitrateKbps && Number.isFinite(options.audioBitrateKbps) && options.audioBitrateKbps > 0
        ? Math.round(sanitizeNumber(options.audioBitrateKbps, 192, 64, 320))
        : 192;
    args.push('-vn', '-c:a', 'libmp3lame', '-b:a', `${mp3BitrateKbps}k`, 'output.mp3');
    return { args, outputFileName: 'output.mp3', virtualFiles };
  }

  const videoFilters: string[] = [];
  const exportTrackMap = new Map((tracks ?? []).map((t) => [t.id, t]));
  const primaryTrackVolume = clip ? getTrackVolumeForExport(exportTrackMap.get(clip.trackId)) : 1;
  const safeVolume = clip ? sanitizeNumber(clip.volume * primaryTrackVolume, 1, 0, 20) : 1;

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
      const mapped = mapFilter(f, clip.duration);
      if (mapped) videoFilters.push(mapped);
    }

    // Single-clip native transitions
    const transIn = normalizeTransitionType(clip.transitionIn);
    if (transIn) {
      const d = clampTransitionDuration(clip.duration, undefined, clip.transitionDuration);
      if (d > 0) {
        const colorSuffix = transIn === 'fade-white' ? ':color=white' : '';
        videoFilters.push(`fade=t=in:st=0:d=${d.toFixed(3)}${colorSuffix}`);
      }
    }
    const transOut = normalizeTransitionType(clip.transitionOut);
    if (transOut) {
      const d = clampTransitionDuration(clip.duration, undefined, clip.transitionDuration);
      if (d > 0) {
        const st = Math.max(0, clip.duration - d);
        const colorSuffix = transOut === 'fade-white' ? ':color=white' : '';
        videoFilters.push(`fade=t=out:st=${st.toFixed(3)}:d=${d.toFixed(3)}${colorSuffix}`);
      }
    }
  }

  // Resolution / Framing MUST run before text overlays & ASS caption burn-in
  // so captions are rendered at target aspect ratio without clipping or distortion
  const framingFilter = buildFramingFilter(resolution, framingMode, reframeCropFilter);
  if (framingFilter) {
    videoFilters.push(framingFilter);
  }

  // Active text-track clip overlays (visible tracks only)
  for (const tc of textClips) {
    const dt = buildTextClipDrawtextFilter(tc, trimStart);
    if (dt) videoFilters.push(dt);
  }

  // Captions (single ASS subtitle filter burned AFTER scaling/cropping)
  if (burnCaptions && captions.length > 0) {
    const groups = groupCaptionWords(captions);
    if (groups.length > 0) {
      const assContent = buildCaptionsAss(groups, captionStyle, { trimStart, trimDuration });
      if (assContent.includes('\nDialogue:')) {
        virtualFiles.push({
          name: CAPTIONS_ASS_FILE,
          content: assContent,
        });
        videoFilters.push(buildAssFilter(CAPTIONS_ASS_FILE, FFMPEG_FONTS_DIR));
      }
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

  if (!primaryAudioMuted) {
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

    if (clip && Math.abs(safeVolume - 1) > 0.001) {
      audioFilters.push(`volume=${safeVolume.toFixed(2)}`);
    }

    if (clip?.fadeIn && clip.fadeIn > 0) {
      audioFilters.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
    }
    if (clip?.fadeOut && clip.fadeOut > 0) {
      const fadeOutStart = Math.max(0, clip.duration - clip.fadeOut);
      audioFilters.push(`afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
    }
  }

  if (videoFilters.length > 0) {
    args.push('-vf', videoFilters.join(','));
  }
  if (primaryAudioMuted) {
    args.push('-an');
  } else if (audioFilters.length > 0) {
    args.push('-af', audioFilters.join(','));
  }
  if (fps && fps > 0) {
    args.push('-r', String(fps));
  }

  const crf = options.crf ?? CRF_MAP[quality] ?? 23;
  const targetVideoKbps =
    options.videoBitrateKbps && Number.isFinite(options.videoBitrateKbps) && options.videoBitrateKbps > 0
      ? Math.round(sanitizeNumber(options.videoBitrateKbps, 1200, 150, 25000))
      : undefined;
  const targetAudioKbps =
    options.audioBitrateKbps && Number.isFinite(options.audioBitrateKbps) && options.audioBitrateKbps > 0
      ? Math.round(sanitizeNumber(options.audioBitrateKbps, 128, 32, 320))
      : undefined;

  if (format === 'mp4') {
    if (targetVideoKbps) {
      const maxrate = Math.round(targetVideoKbps * 1.25);
      const bufsize = Math.round(targetVideoKbps * 2);
      args.push(
        '-c:v', 'libx264',
        '-b:v', `${targetVideoKbps}k`,
        '-maxrate', `${maxrate}k`,
        '-bufsize', `${bufsize}k`,
        '-preset', 'fast',
      );
    } else {
      args.push('-c:v', 'libx264', '-crf', crf.toString(), '-preset', 'fast');
    }
    if (!primaryAudioMuted) {
      if (targetAudioKbps) {
        args.push('-c:a', 'aac', '-b:a', `${targetAudioKbps}k`);
      } else if (audioFilters.length === 0) {
        args.push('-c:a', 'aac');
      }
    }
  } else if (format === 'webm') {
    args.push('-c:v', 'libvpx-vp9', '-crf', crf.toString(), '-b:v', '0');
  } else if (format === 'mov') {
    if (targetVideoKbps) {
      const maxrate = Math.round(targetVideoKbps * 1.25);
      const bufsize = Math.round(targetVideoKbps * 2);
      args.push(
        '-c:v', 'libx264',
        '-b:v', `${targetVideoKbps}k`,
        '-maxrate', `${maxrate}k`,
        '-bufsize', `${bufsize}k`,
        '-preset', 'fast',
      );
    } else {
      args.push('-c:v', 'libx264', '-crf', crf.toString(), '-preset', 'fast');
    }
  }

  const outputFileName = `output.${format}`;
  args.push(outputFileName);

  return { args, outputFileName, virtualFiles };
}

export function getExportSummary(options: ExportOptions): string[] {
  const items: string[] = [];
  if (
    options.inOutRange &&
    Number.isFinite(options.inOutRange.start) &&
    Number.isFinite(options.inOutRange.end) &&
    options.inOutRange.end > options.inOutRange.start
  ) {
    const rangeDur = options.inOutRange.end - options.inOutRange.start;
    items.push(`In/Out ${rangeDur.toFixed(1)}s`);
  }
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

  const isAudioOnly = options.format === 'mp3' || options.format === 'wav';
  if (options.resolution !== 'original' && !isAudioOnly) items.push(options.resolution);
  if (options.fps && !isAudioOnly) items.push(`${options.fps} fps`);
  if (options.videoBitrateKbps && !isAudioOnly) items.push(`${Math.round(options.videoBitrateKbps)} kbps`);
  items.push(options.format.toUpperCase());

  return items;
}

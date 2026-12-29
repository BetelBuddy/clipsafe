import type { Clip, MediaFile, Track } from '@/stores/editorStore';
import {
  clampTransitionDuration,
  normalizeTransitionType,
} from '@/lib/transitions';

export const EXPORT_ONLY_FILTERS = new Set([
  'pixelate',
  'edge-detect',
  'sharpen',
  'denoise',
]);

export const MIN_MEDIA_PLAYBACK_RATE = 0.0625;
export const MAX_MEDIA_PLAYBACK_RATE = 16;

export interface ActiveClipState {
  clip: Clip;
  track: Track;
  trackIndex: number;
  media: MediaFile | null;
  sourceTime: number;
  effectiveMuted: boolean;
}

export interface TimelineEvaluation {
  visualClips: ActiveClipState[];
  audioClips: ActiveClipState[];
  allActiveClips: ActiveClipState[];
  exportOnlyFilters: string[];
}

export interface ClipVisualEffects {
  filter: string | undefined;
  transform: string | undefined;
  opacity: number;
  vignetteIntensity: number;
  clipPath?: string;
}

export interface NormalizedTextOverlay {
  id: string;
  clipId: string;
  text: string;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  color: string;
  outline: number;
  outlineColor: string;
  shadow: boolean;
  shadowX: number;
  shadowY: number;
  bg: boolean;
  bgColor: string;
}

/**
 * Compute the effective timeline content duration across all clips.
 * Falls back to `fallbackDuration` when no clips exist on the timeline.
 */
export function getTimelineDuration(
  clips: Record<string, Clip>,
  fallbackDuration = 0,
): number {
  const clipList = Object.values(clips);
  if (clipList.length === 0) {
    return Math.max(0, Number.isFinite(fallbackDuration) ? fallbackDuration : 0);
  }
  let maxEnd = 0;
  for (const clip of clipList) {
    const end = Math.max(0, clip.startOnTimeline) + Math.max(0, clip.duration);
    if (Number.isFinite(end) && end > maxEnd) {
      maxEnd = end;
    }
  }
  return maxEnd;
}

/**
 * Compute the source media timestamp for an active clip at the given timeline playhead.
 */
export function computeClipSourceTime(
  clip: Clip,
  playhead: number,
  mediaDuration?: number,
): number {
  const speed = Number.isFinite(clip.speed) && clip.speed > 0 ? clip.speed : 1;
  const trimStart = Math.max(0, Number.isFinite(clip.trimStart) ? clip.trimStart : 0);
  const elapsed = Math.max(0, playhead - clip.startOnTimeline);
  const rawTime = trimStart + elapsed * speed;

  const hasValidTrimEnd =
    Number.isFinite(clip.trimEnd) && clip.trimEnd > trimStart;
  const hasValidMediaDuration =
    typeof mediaDuration === 'number' &&
    Number.isFinite(mediaDuration) &&
    mediaDuration > 0;

  let maxSourceTime = Infinity;
  if (hasValidTrimEnd && hasValidMediaDuration) {
    maxSourceTime = Math.min(clip.trimEnd, mediaDuration);
  } else if (hasValidTrimEnd) {
    maxSourceTime = clip.trimEnd;
  } else if (hasValidMediaDuration) {
    maxSourceTime = mediaDuration;
  }

  return Math.max(trimStart, Math.min(rawTime, maxSourceTime));
}

/**
 * Guard HTMLMediaElement.playbackRate against negative, zero, NaN, or out-of-range values
 * so Chromium and Firefox never throw NotSupportedError.
 */
export function clampMediaPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) {
    return 1;
  }
  return Math.min(MAX_MEDIA_PLAYBACK_RATE, Math.max(MIN_MEDIA_PLAYBACK_RATE, rate));
}

/**
 * Clamp DOM media volume to [0, 1] (HTMLMediaElement.volume throws IndexSizeError above 1.0).
 */
export function clampMediaVolume(
  clipVolume: number,
  masterVolume: number,
  isMuted: boolean,
): number {
  if (isMuted) return 0;
  const safeClipVol = Number.isFinite(clipVolume) ? Math.max(0, clipVolume) : 1;
  const safeMasterVol = Number.isFinite(masterVolume) ? Math.max(0, masterVolume) : 1;
  return Math.min(1, Math.max(0, safeClipVol * safeMasterVol));
}

/**
 * Evaluate clip audio fade-in / fade-out multiplier at the given timeline playhead,
 * matching FFmpeg `afade` math in exportPipeline.ts and strictly clamped to [0, 1].
 */
export function computeClipAudioFadeMultiplier(
  clip: Pick<Clip, 'startOnTimeline' | 'duration' | 'fadeIn' | 'fadeOut'>,
  playhead: number,
): number {
  const duration = Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : 0;
  if (duration <= 0 || !Number.isFinite(playhead)) return 1;

  const relTime = playhead - clip.startOnTimeline;
  if (relTime < 0 || relTime > duration) return 0;

  let multiplier = 1;
  const fadeIn = typeof clip.fadeIn === 'number' && Number.isFinite(clip.fadeIn) ? clip.fadeIn : 0;
  if (fadeIn > 0 && relTime < fadeIn) {
    multiplier *= Math.min(1, Math.max(0, relTime / fadeIn));
  }

  const fadeOut = typeof clip.fadeOut === 'number' && Number.isFinite(clip.fadeOut) ? clip.fadeOut : 0;
  if (fadeOut > 0 && duration > fadeOut) {
    const fadeOutStart = duration - fadeOut;
    if (relTime > fadeOutStart) {
      multiplier *= Math.min(1, Math.max(0, (duration - relTime) / fadeOut));
    }
  }

  return Math.min(1, Math.max(0, multiplier));
}

export interface IndexedClipEntry {
  clip: Clip;
  track: Track;
  trackIndex: number;
  media: MediaFile | null;
  start: number;
  end: number;
  maxEndPrefix: number;
  kind: 'audio' | 'visual' | 'other';
  exportOnlyFilters: string[];
}

export interface TrackLookupEntry {
  track: Track;
  index: number;
  visible: boolean;
  audioMuted: boolean;
}

export interface TimelinePlaybackIndex {
  entries: IndexedClipEntry[];
  boundaries: number[];
  trackMap: Map<string, TrackLookupEntry>;
}

export interface ActiveClipWindow {
  signature: string;
  windowStart: number;
  windowEnd: number;
}

export function createTimelinePlaybackIndex(
  tracks: Track[],
  clips: Record<string, Clip>,
  mediaFiles: MediaFile[],
): TimelinePlaybackIndex {
  const mediaById = new Map(mediaFiles.map((m) => [m.id, m]));
  const hasSolo = tracks.some((t) => t.solo);
  const trackMap = new Map<string, TrackLookupEntry>();
  tracks.forEach((track, index) => {
    trackMap.set(track.id, {
      track,
      index,
      visible: track.visible !== false,
      audioMuted: hasSolo ? !track.solo : track.muted,
    });
  });

  const entries: IndexedClipEntry[] = [];
  const boundarySet = new Set<number>();

  for (const clip of Object.values(clips)) {
    if (clip.disabled || clip.duration <= 0) continue;
    const te = trackMap.get(clip.trackId);
    if (!te) continue;
    const start = clip.startOnTimeline;
    const end = start + clip.duration;
    boundarySet.add(start);
    boundarySet.add(end);
    const media = mediaById.get(clip.sourceFileId) ?? null;
    const kind =
      media?.type === 'audio' || te.track.type === 'audio'
        ? media ? 'audio' : 'other'
        : media?.type === 'video' || media?.type === 'image'
          ? 'visual'
          : 'other';

    entries.push({
      clip,
      track: te.track,
      trackIndex: te.index,
      media,
      start,
      end,
      maxEndPrefix: end,
      kind,
      exportOnlyFilters: clip.filters.filter((f) => EXPORT_ONLY_FILTERS.has(f.type)).map((f) => f.type),
    });
  }

  entries.sort((a, b) => a.start - b.start || a.trackIndex - b.trackIndex);
  let maxEnd = -Infinity;
  for (const e of entries) {
    if (e.end > maxEnd) maxEnd = e.end;
    e.maxEndPrefix = maxEnd;
  }

  return { entries, boundaries: Array.from(boundarySet).sort((a, b) => a - b), trackMap };
}

export function evaluateTimelineFromIndex(
  index: TimelinePlaybackIndex,
  playhead: number,
): TimelineEvaluation {
  const { entries } = index;
  const visualClips: ActiveClipState[] = [];
  const audioClips: ActiveClipState[] = [];
  const allActiveClips: ActiveClipState[] = [];
  const exportOnlyFilters: string[] = [];

  let lo = 0;
  let hi = entries.length - 1;
  let rightmost = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (entries[mid].start <= playhead) {
      rightmost = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const matched: IndexedClipEntry[] = [];
  for (let i = rightmost; i >= 0; i--) {
    const e = entries[i];
    if (e.maxEndPrefix <= playhead) break;
    if (playhead < e.end) matched.push(e);
  }

  if (matched.length > 1) {
    matched.sort((a, b) => a.trackIndex - b.trackIndex || a.start - b.start);
  }

  for (const e of matched) {
    const active: ActiveClipState = {
      clip: e.clip,
      track: e.track,
      trackIndex: e.trackIndex,
      media: e.media,
      sourceTime: computeClipSourceTime(e.clip, playhead, e.media?.duration),
      effectiveMuted: e.track.muted,
    };
    allActiveClips.push(active);
    exportOnlyFilters.push(...e.exportOnlyFilters);
    if (e.kind === 'audio') audioClips.push(active);
    else if (e.kind === 'visual') visualClips.push(active);
  }

  return { visualClips, audioClips, allActiveClips, exportOnlyFilters };
}

export function getActiveClipWindow(
  index: TimelinePlaybackIndex,
  playhead: number,
): ActiveClipWindow {
  const { boundaries } = index;
  let lo = 0;
  let hi = boundaries.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (boundaries[mid] > playhead) hi = mid;
    else lo = mid + 1;
  }
  const signature = evaluateTimelineFromIndex(index, playhead)
    .allActiveClips.map((ac) => ac.clip.id)
    .sort()
    .join(',');

  return {
    signature,
    windowStart: lo > 0 ? boundaries[lo - 1] : -Infinity,
    windowEnd: lo < boundaries.length ? boundaries[lo] : Infinity,
  };
}

export function evaluateTimelineAtPlayhead(
  tracks: Track[],
  clips: Record<string, Clip>,
  mediaFiles: MediaFile[],
  playhead: number,
): TimelineEvaluation {
  return evaluateTimelineFromIndex(createTimelinePlaybackIndex(tracks, clips, mediaFiles), playhead);
}

/**
 * Convert clip filters and interpolated keyframe values into real-time CSS
 * filter, transform, opacity, and vignette settings.
 */
export function buildClipVisualEffects(
  clip: Clip,
  playhead: number,
  keyframeProps: Record<string, number> = {},
): ClipVisualEffects {
  const cssFilters: string[] = [];
  const cssTransforms: string[] = [];
  let fadeMultiplier = 1;
  let vignetteIntensity = 0;
  let clipPath: string | undefined;

  const applyTransitionEffect = (transitionId: string | undefined, progress: number) => {
    const normalized = normalizeTransitionType(transitionId);
    if (!normalized) return;
    const p = Math.min(1, Math.max(0, progress));
    const inv = 1 - p;

    switch (normalized) {
      case 'dissolve':
      case 'fade':
      case 'crossfade':
      case 'fade-black':
        fadeMultiplier *= p;
        break;
      case 'fade-white':
        fadeMultiplier *= p;
        cssFilters.push(`brightness(${(1 + inv * 1.5).toFixed(3)})`);
        break;
      case 'wipe-left':
        clipPath = `inset(0 ${(inv * 100).toFixed(1)}% 0 0)`;
        break;
      case 'wipe-right':
        clipPath = `inset(0 0 0 ${(inv * 100).toFixed(1)}%)`;
        break;
      case 'slide-left':
        cssTransforms.push(`translateX(${(inv * 100).toFixed(1)}%)`);
        break;
      case 'slide-right':
        cssTransforms.push(`translateX(${(-inv * 100).toFixed(1)}%)`);
        break;
      case 'slide-up':
        cssTransforms.push(`translateY(${(inv * 100).toFixed(1)}%)`);
        break;
      case 'slide-down':
        cssTransforms.push(`translateY(${(-inv * 100).toFixed(1)}%)`);
        break;
      case 'zoom-in':
        cssTransforms.push(`scale(${(0.5 + 0.5 * p).toFixed(3)})`);
        fadeMultiplier *= p;
        break;
      case 'zoom-out':
        cssTransforms.push(`scale(${(1.5 - 0.5 * p).toFixed(3)})`);
        fadeMultiplier *= p;
        break;
      case 'circle-open':
        clipPath = `circle(${(p * 75).toFixed(1)}% at 50% 50%)`;
        break;
      default:
        fadeMultiplier *= p;
        break;
    }
  };

  // Apply native clip transitions (transitionIn / transitionOut)
  const transDur = clampTransitionDuration(clip.duration, undefined, clip.transitionDuration);
  if (transDur > 0) {
    if (normalizeTransitionType(clip.transitionIn)) {
      const relTime = playhead - clip.startOnTimeline;
      if (relTime >= 0 && relTime < transDur) {
        applyTransitionEffect(clip.transitionIn, relTime / transDur);
      }
    }
    if (normalizeTransitionType(clip.transitionOut)) {
      const remaining = clip.startOnTimeline + clip.duration - playhead;
      if (remaining >= 0 && remaining < transDur) {
        applyTransitionEffect(clip.transitionOut, remaining / transDur);
      }
    }
  }

  // Apply keyframe transforms first
  if (keyframeProps.positionX !== undefined || keyframeProps.positionY !== undefined) {
    cssTransforms.push(
      `translate(${keyframeProps.positionX ?? 0}px, ${keyframeProps.positionY ?? 0}px)`,
    );
  }
  if (keyframeProps.scale !== undefined) {
    cssTransforms.push(`scale(${keyframeProps.scale})`);
  }
  if (keyframeProps.rotation !== undefined) {
    cssTransforms.push(`rotate(${keyframeProps.rotation}deg)`);
  }
  if (keyframeProps.blur !== undefined && keyframeProps.blur > 0) {
    cssFilters.push(`blur(${keyframeProps.blur}px)`);
  }

  for (const f of clip.filters) {
    const p = f.params;
    switch (f.type) {
      case 'blur': {
        const radius = Number(p.intensity ?? p.radius ?? 5);
        if (Number.isFinite(radius) && radius > 0) {
          cssFilters.push(`blur(${radius}px)`);
        }
        break;
      }
      case 'brightness': {
        const delta = Number(p.value ?? 0);
        if (Number.isFinite(delta)) {
          cssFilters.push(`brightness(${Math.max(0, 1 + delta).toFixed(3)})`);
        }
        break;
      }
      case 'contrast': {
        const val = Number(p.value ?? 1);
        if (Number.isFinite(val)) {
          cssFilters.push(`contrast(${Math.max(0, val).toFixed(3)})`);
        }
        break;
      }
      case 'saturation': {
        const val = Number(p.value ?? 1);
        if (Number.isFinite(val)) {
          cssFilters.push(`saturate(${Math.max(0, val).toFixed(3)})`);
        }
        break;
      }
      case 'color-adjust': {
        if (p.brightness !== undefined) {
          const b = Number(p.brightness);
          if (Number.isFinite(b)) cssFilters.push(`brightness(${Math.max(0, 1 + b).toFixed(3)})`);
        }
        if (p.contrast !== undefined) {
          const c = Number(p.contrast);
          if (Number.isFinite(c)) cssFilters.push(`contrast(${Math.max(0, c).toFixed(3)})`);
        }
        if (p.saturation !== undefined) {
          const s = Number(p.saturation);
          if (Number.isFinite(s)) cssFilters.push(`saturate(${Math.max(0, s).toFixed(3)})`);
        }
        break;
      }
      case 'vintage': {
        cssFilters.push('sepia(0.45) contrast(1.15) brightness(0.95) saturate(0.8)');
        break;
      }
      case 'hue-shift': {
        const deg = Number(p.value ?? 0);
        if (Number.isFinite(deg) && deg !== 0) {
          cssFilters.push(`hue-rotate(${deg}deg)`);
        }
        break;
      }
      case 'grayscale': {
        const amount = Number(p.value ?? 1);
        cssFilters.push(`grayscale(${Math.min(1, Math.max(0, Number.isFinite(amount) ? amount : 1))})`);
        break;
      }
      case 'sepia': {
        const amount = Number(p.value ?? 1);
        cssFilters.push(`sepia(${Math.min(1, Math.max(0, Number.isFinite(amount) ? amount : 1))})`);
        break;
      }
      case 'invert':
      case 'negate': {
        cssFilters.push('invert(1)');
        break;
      }
      case 'fade-in': {
        const dur = Number(p.duration ?? 1);
        if (Number.isFinite(dur) && dur > 0) {
          const relTime = playhead - clip.startOnTimeline;
          if (relTime < dur) {
            fadeMultiplier *= Math.min(1, Math.max(0, relTime / dur));
          }
        }
        break;
      }
      case 'fade-out': {
        const dur = Number(p.duration ?? 1);
        if (Number.isFinite(dur) && dur > 0) {
          const remaining = clip.startOnTimeline + clip.duration - playhead;
          if (remaining < dur) {
            fadeMultiplier *= Math.min(1, Math.max(0, remaining / dur));
          }
        }
        break;
      }
      case 'vignette': {
        const intensity = Number(p.intensity ?? p.angle ?? 0.5);
        if (Number.isFinite(intensity) && intensity > 0) {
          vignetteIntensity = Math.min(1, Math.max(vignetteIntensity, intensity));
        }
        break;
      }
      case 'rotate': {
        const degrees = Number(p.degrees ?? p.angle ?? 90);
        if (Number.isFinite(degrees)) {
          cssTransforms.push(`rotate(${degrees}deg)`);
        }
        break;
      }
      case 'flip': {
        const dir = String(p.direction ?? 'horizontal').toLowerCase();
        cssTransforms.push(dir === 'vertical' ? 'scaleY(-1)' : 'scaleX(-1)');
        break;
      }
      default:
        break;
    }
  }

  const baseOpacity =
    keyframeProps.opacity !== undefined
      ? keyframeProps.opacity
      : (clip.opacity ?? 1);
  const clampedOpacity = Math.min(1, Math.max(0, baseOpacity * fadeMultiplier));

  return {
    filter: cssFilters.length > 0 ? cssFilters.join(' ') : undefined,
    transform: cssTransforms.length > 0 ? cssTransforms.join(' ') : undefined,
    opacity: clampedOpacity,
    vignetteIntensity,
    clipPath,
  };
}

/**
 * Normalize text overlay coordinates to a 0..100 percentage range with a visible
 * default (x: 50, y: 80) clamped to 5%..95% inside the video frame bounds.
 */
export function normalizeTextOverlayPosition(
  rawX: unknown,
  rawY: unknown,
  frameWidth = 1920,
  frameHeight = 1080,
): { xPercent: number; yPercent: number } {
  const toPercent = (val: unknown, defaultPct: number, refDimension: number): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return defaultPct;
    }
    const pct = val > 100 && refDimension > 0 ? (val / refDimension) * 100 : val;
    return Math.min(95, Math.max(5, pct));
  };

  return {
    xPercent: toPercent(rawX, 50, frameWidth),
    yPercent: toPercent(rawY, 80, frameHeight),
  };
}

/** Parse FFmpeg-style color@alpha strings (e.g. "black@0.3") into CSS colors */
function normalizeCssColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx !== -1) {
    const colorPart = trimmed.slice(0, atIdx).replace(/^0x/i, '#');
    const alpha = parseFloat(trimmed.slice(atIdx + 1));
    if (Number.isFinite(alpha)) {
      if (colorPart.toLowerCase() === 'black') {
        return `rgba(0, 0, 0, ${Math.min(1, Math.max(0, alpha))})`;
      }
      if (colorPart.toLowerCase() === 'white') {
        return `rgba(255, 255, 255, ${Math.min(1, Math.max(0, alpha))})`;
      }
      if (colorPart.startsWith('#') && colorPart.length === 7) {
        const r = parseInt(colorPart.slice(1, 3), 16);
        const g = parseInt(colorPart.slice(3, 5), 16);
        const b = parseInt(colorPart.slice(5, 7), 16);
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`;
        }
      }
    }
    return colorPart || fallback;
  }
  return trimmed.replace(/^0x/i, '#');
}

/**
 * Extract normalized text-overlay and styled-text-overlay entries for all active clips.
 */
export function extractActiveTextOverlays(
  activeClips: ActiveClipState[],
  frameWidth = 1920,
  frameHeight = 1080,
): NormalizedTextOverlay[] {
  const overlays: NormalizedTextOverlay[] = [];

  for (const active of activeClips) {
    for (const f of active.clip.filters) {
      if (f.type !== 'text-overlay' && f.type !== 'styled-text-overlay') continue;
      const p = f.params;
      const text = typeof p.text === 'string' ? p.text : '';
      const { xPercent, yPercent } = normalizeTextOverlayPosition(
        p.x,
        p.y,
        frameWidth,
        frameHeight,
      );
      const rawFontSize = Number(p.fontSize ?? p.size ?? 28);
      const fontSize = Math.min(120, Math.max(8, Number.isFinite(rawFontSize) ? rawFontSize : 28));
      const outline = Number(p.outline ?? 0);

      overlays.push({
        id: f.id,
        clipId: active.clip.id,
        text,
        xPercent,
        yPercent,
        fontSize,
        color: normalizeCssColor(p.color, 'white'),
        outline: Number.isFinite(outline) && outline > 0 ? outline : 0,
        outlineColor: normalizeCssColor(p.outlineColor, 'black'),
        shadow: p.shadow !== false,
        shadowX: Number.isFinite(Number(p.shadowX)) ? Number(p.shadowX) : 0,
        shadowY: Number.isFinite(Number(p.shadowY)) ? Number(p.shadowY) : 2,
        bg: Boolean(p.bg),
        bgColor: normalizeCssColor(p.bgColor, 'rgba(0, 0, 0, 0.55)'),
      });
    }
  }

  return overlays;
}

/**
 * Format a compact shuttle speed indicator label (e.g. "◀ 2×" or "4× ▶").
 * Returns null when not shuttling at a non-default speed.
 */
export function formatShuttleIndicator(
  isPlaying: boolean,
  playbackRate: number,
): { label: string; direction: 'reverse' | 'forward' } | null {
  if (!isPlaying || !Number.isFinite(playbackRate) || playbackRate === 0) {
    return null;
  }
  if (playbackRate < 0) {
    const absRate = Math.abs(playbackRate);
    return { label: `◀ ${absRate}×`, direction: 'reverse' };
  }
  if (playbackRate > 1) {
    return { label: `${playbackRate}× ▶`, direction: 'forward' };
  }
  return null;
}

/**
 * Compute clamped percentage coordinates when dragging an on-canvas text overlay.
 */
export function computeTextOverlayDragPosition(
  initialX: number,
  initialY: number,
  deltaPxX: number,
  deltaPxY: number,
  stageWidth: number,
  stageHeight: number,
): { x: number; y: number } {
  const safeW = stageWidth > 0 ? stageWidth : 1;
  const safeH = stageHeight > 0 ? stageHeight : 1;
  const rawX = initialX + (deltaPxX / safeW) * 100;
  const rawY = initialY + (deltaPxY / safeH) * 100;
  return {
    x: Math.round(Math.max(-48, Math.min(48, rawX)) * 10) / 10,
    y: Math.round(Math.max(-48, Math.min(48, rawY)) * 10) / 10,
  };
}

/**
 * Compute clamped scale when resizing an on-canvas text overlay from a corner handle.
 */
export function computeTextOverlayScale(
  initialScale: number,
  deltaPxX: number,
  deltaPxY = 0,
): number {
  const dominantDelta = Math.abs(deltaPxX) >= Math.abs(deltaPxY) ? deltaPxX : deltaPxY;
  const next = initialScale + dominantDelta / 140;
  return Math.round(Math.max(0.25, Math.min(4, next)) * 100) / 100;
}

/**
 * Compute new percentage coordinates after a keyboard arrow nudge on a selected text overlay.
 */
export function computeTextOverlayArrowNudge(
  currentX: number,
  currentY: number,
  key: string,
  coarse = false,
): { x: number; y: number } | null {
  const step = coarse ? 5 : 1;
  switch (key) {
    case 'ArrowLeft':
      return { x: Math.max(-48, Math.round((currentX - step) * 10) / 10), y: currentY };
    case 'ArrowRight':
      return { x: Math.min(48, Math.round((currentX + step) * 10) / 10), y: currentY };
    case 'ArrowUp':
      return { x: currentX, y: Math.max(-48, Math.round((currentY - step) * 10) / 10) };
    case 'ArrowDown':
      return { x: currentX, y: Math.min(48, Math.round((currentY + step) * 10) / 10) };
    default:
      return null;
  }
}

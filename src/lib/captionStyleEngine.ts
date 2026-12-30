import type { CSSProperties } from 'react';
import type { CaptionStyle } from '@/lib/captionStyles';

/**
 * Pure, zero-dependency Karaoke Word-Highlight Caption Burn-In Styling Engine.
 *
 * Provides curated burn-in caption presets, resilient active-word timing
 * resolution for karaoke word highlighting, and sanitized CSS style builders.
 */

export type CaptionStylePresetId =
  | 'hormozi-bold-pop'
  | 'broadcast-lower-third'
  | 'minimal-cinema'
  | 'neon-karaoke';

export interface KaraokeWordTiming {
  readonly text: string;
  readonly startTime: number;
  readonly endTime: number;
}

export interface CaptionStylePreset {
  readonly id: CaptionStylePresetId;
  readonly name: string;
  readonly description: string;
  readonly fontFamily: string;
  readonly fontSizePx: number;
  readonly fontWeight: number;
  readonly uppercase: boolean;
  readonly textColor: string;
  readonly activeWordColor: string;
  readonly backgroundColor: string;
  readonly backgroundOpacity: number;
  readonly outlineColor: string;
  readonly outlineWidthPx: number;
  readonly shadowColor: string;
  readonly shadowBlurPx: number;
  readonly positionYPercent: number;
  readonly animation: CaptionStyle['animation'];
  readonly stylePatch: Readonly<Partial<CaptionStyle>>;
}

export interface CaptionOverlayStyleOptions {
  readonly fontSizePx?: number;
  readonly activeWordColor?: string;
}

export interface CaptionOverlayStyleSpec {
  readonly preset: CaptionStylePreset;
  readonly containerStyle: Readonly<CSSProperties>;
  readonly baseWordStyle: Readonly<CSSProperties>;
  readonly activeWordStyle: Readonly<CSSProperties>;
  readonly summary: string;
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MIN_FONT_SIZE_PX = 12;
const MAX_FONT_SIZE_PX = 120;

const HORMOZI_BOLD_POP: CaptionStylePreset = Object.freeze({
  id: 'hormozi-bold-pop',
  name: 'Hormozi Bold Pop',
  description:
    'High-contrast bold uppercase captions with punchy yellow active-word highlight and thick dark stroke.',
  fontFamily: '"Arial Black", sans-serif',
  fontSizePx: 40,
  fontWeight: 900,
  uppercase: true,
  textColor: '#ffffff',
  activeWordColor: '#facc15',
  backgroundColor: '#000000',
  backgroundOpacity: 0,
  outlineColor: '#000000',
  outlineWidthPx: 4,
  shadowColor: '#000000',
  shadowBlurPx: 8,
  positionYPercent: 78,
  animation: 'pop',
  stylePatch: Object.freeze({
    fontFamily: '"Arial Black", sans-serif',
    fontSize: 40,
    fontWeight: 900,
    uppercase: true,
    color: '#ffffff',
    spokenWordColor: '#ffffff',
    upcomingWordColor: '#e4e4e7',
    activeWordColor: '#facc15',
    bgColor: '#000000',
    bgOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 4,
    shadowColor: '#000000',
    shadowBlur: 8,
    shadowX: 0,
    shadowY: 3,
    y: 78,
    animation: 'pop',
  }),
});

const BROADCAST_LOWER_THIRD: CaptionStylePreset = Object.freeze({
  id: 'broadcast-lower-third',
  name: 'Broadcast Lower-Third',
  description:
    'Clean sans-serif broadcast bar with translucent dark backing and crisp sky-blue active word accent.',
  fontFamily: 'sans-serif',
  fontSizePx: 26,
  fontWeight: 600,
  uppercase: false,
  textColor: '#ffffff',
  activeWordColor: '#38bdf8',
  backgroundColor: '#0f172a',
  backgroundOpacity: 0.85,
  outlineColor: '#000000',
  outlineWidthPx: 0,
  shadowColor: '#000000',
  shadowBlurPx: 2,
  positionYPercent: 88,
  animation: 'fade',
  stylePatch: Object.freeze({
    fontFamily: 'sans-serif',
    fontSize: 26,
    fontWeight: 600,
    uppercase: false,
    color: '#ffffff',
    spokenWordColor: '#f8fafc',
    upcomingWordColor: '#cbd5e1',
    activeWordColor: '#38bdf8',
    bgColor: '#0f172a',
    bgOpacity: 0.85,
    outlineColor: '#000000',
    outlineWidth: 0,
    shadowColor: '#000000',
    shadowBlur: 2,
    shadowX: 0,
    shadowY: 1,
    y: 88,
    padding: 10,
    borderRadius: 4,
    animation: 'fade',
  }),
});

const MINIMAL_CINEMA: CaptionStylePreset = Object.freeze({
  id: 'minimal-cinema',
  name: 'Minimal Cinema',
  description:
    'Subtle warm ivory subtitles with gentle drop shadow and soft amber word emphasis.',
  fontFamily: 'Georgia, serif',
  fontSizePx: 28,
  fontWeight: 400,
  uppercase: false,
  textColor: '#f5f5dc',
  activeWordColor: '#fde68a',
  backgroundColor: '#000000',
  backgroundOpacity: 0,
  outlineColor: '#000000',
  outlineWidthPx: 1,
  shadowColor: '#000000',
  shadowBlurPx: 6,
  positionYPercent: 86,
  animation: 'fade',
  stylePatch: Object.freeze({
    fontFamily: 'Georgia, serif',
    fontSize: 28,
    fontWeight: 400,
    uppercase: false,
    color: '#f5f5dc',
    spokenWordColor: '#f5f5dc',
    upcomingWordColor: '#d6d3c4',
    activeWordColor: '#fde68a',
    bgColor: '#000000',
    bgOpacity: 0,
    outlineColor: '#000000',
    outlineWidth: 1,
    shadowColor: '#000000',
    shadowBlur: 6,
    shadowX: 0,
    shadowY: 2,
    letterSpacing: 1,
    y: 86,
    animation: 'fade',
  }),
});

const NEON_KARAOKE: CaptionStylePreset = Object.freeze({
  id: 'neon-karaoke',
  name: 'Neon Karaoke',
  description:
    'High-energy neon cyan active-word highlight with crisp magenta/cyan glow for shorts and music clips.',
  fontFamily: 'Impact, sans-serif',
  fontSizePx: 36,
  fontWeight: 800,
  uppercase: true,
  textColor: '#f8fafc',
  activeWordColor: '#22d3ee',
  backgroundColor: '#09090b',
  backgroundOpacity: 0.35,
  outlineColor: '#000000',
  outlineWidthPx: 3,
  shadowColor: '#d946ef',
  shadowBlurPx: 16,
  positionYPercent: 80,
  animation: 'pop',
  stylePatch: Object.freeze({
    fontFamily: 'Impact, sans-serif',
    fontSize: 36,
    fontWeight: 800,
    uppercase: true,
    color: '#f8fafc',
    spokenWordColor: '#f8fafc',
    upcomingWordColor: '#c084fc',
    activeWordColor: '#22d3ee',
    bgColor: '#09090b',
    bgOpacity: 0.35,
    outlineColor: '#000000',
    outlineWidth: 3,
    shadowColor: '#d946ef',
    shadowBlur: 16,
    shadowX: 0,
    shadowY: 0,
    y: 80,
    animation: 'pop',
  }),
});

/** 4 curated karaoke word-highlight burn-in caption presets (frozen readonly array). */
export const CAPTION_STYLE_PRESETS: readonly CaptionStylePreset[] = Object.freeze([
  HORMOZI_BOLD_POP,
  BROADCAST_LOWER_THIRD,
  MINIMAL_CINEMA,
  NEON_KARAOKE,
]);

/** CodeQL-clean ReadonlyMap lookup (zero dynamic object bracket indexing). */
export const CAPTION_STYLE_PRESET_MAP: ReadonlyMap<CaptionStylePresetId, CaptionStylePreset> =
  new Map(CAPTION_STYLE_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Resolves a burn-in caption style preset by ID, falling back safely to
 * `hormozi-bold-pop` when the ID is unknown.
 */
export function getCaptionStylePreset(id: string): CaptionStylePreset {
  return CAPTION_STYLE_PRESET_MAP.get(id as CaptionStylePresetId) ?? HORMOZI_BOLD_POP;
}

/**
 * Resolves the index of the active karaoke word at `currentTimeSeconds`.
 *
 * Returns `-1` when `words` is empty, `currentTimeSeconds` is non-finite, or
 * no word covers the timestamp. Handles unsorted, reversed-bounds, and
 * overlapping word timings deterministically by preferring the latest-starting
 * covering word, with an exact-end boundary fallback when no next word starts
 * at the same timestamp.
 */
export function resolveActiveKaraokeWordIndex(
  words: readonly KaraokeWordTiming[],
  currentTimeSeconds: number,
): number {
  if (!Array.isArray(words) || words.length === 0 || !Number.isFinite(currentTimeSeconds)) {
    return -1;
  }

  let bestIndex = -1;
  let bestStart = -Infinity;
  let boundaryEndIndex = -1;
  let boundaryEndStart = -Infinity;

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (!word || !Number.isFinite(word.startTime) || !Number.isFinite(word.endTime)) {
      continue;
    }

    const start = Math.min(word.startTime, word.endTime);
    const end = Math.max(word.startTime, word.endTime);

    if (currentTimeSeconds >= start && currentTimeSeconds < end) {
      if (start > bestStart || (start === bestStart && i > bestIndex)) {
        bestIndex = i;
        bestStart = start;
      }
    } else if (currentTimeSeconds === end && currentTimeSeconds >= start) {
      if (start > boundaryEndStart || (start === boundaryEndStart && i > boundaryEndIndex)) {
        boundaryEndIndex = i;
        boundaryEndStart = start;
      }
    }
  }

  return bestIndex !== -1 ? bestIndex : boundaryEndIndex;
}

function clampFontSizePx(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.round(Math.max(MIN_FONT_SIZE_PX, Math.min(MAX_FONT_SIZE_PX, value)));
}

function sanitizeHexColor(value: string | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function hexToRgba(hex: string, alpha: number): string {
  const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0;
  if (safeAlpha <= 0) return 'transparent';
  const normalized = hex.length === 4
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : hex;
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Number(safeAlpha.toFixed(2))})`;
}

/**
 * Builds sanitized container, base-word, and active-word CSS style descriptors
 * plus a concise human-readable summary string for burn-in caption previews.
 */
export function buildCaptionOverlayStyles(
  presetId: string,
  options?: CaptionOverlayStyleOptions,
): CaptionOverlayStyleSpec {
  const preset = getCaptionStylePreset(presetId);
  const fontSizePx = clampFontSizePx(options?.fontSizePx, preset.fontSizePx);
  const activeWordColor = sanitizeHexColor(options?.activeWordColor, preset.activeWordColor);

  const strokeShadow =
    preset.outlineWidthPx > 0
      ? `0 0 ${preset.outlineWidthPx}px ${preset.outlineColor}, 0 2px ${preset.shadowBlurPx}px ${preset.shadowColor}`
      : `0 2px ${preset.shadowBlurPx}px ${preset.shadowColor}`;

  const containerStyle: CSSProperties = Object.freeze({
    fontFamily: preset.fontFamily,
    fontSize: `${fontSizePx}px`,
    fontWeight: preset.fontWeight,
    textTransform: preset.uppercase ? 'uppercase' : 'none',
    backgroundColor: hexToRgba(preset.backgroundColor, preset.backgroundOpacity),
    padding: preset.backgroundOpacity > 0 ? '6px 12px' : '2px 6px',
    borderRadius: preset.backgroundOpacity > 0 ? '6px' : '0px',
    textAlign: 'center',
  });

  const baseWordStyle: CSSProperties = Object.freeze({
    color: preset.textColor,
    textShadow: strokeShadow,
  });

  const activeWordStyle: CSSProperties = Object.freeze({
    color: activeWordColor,
    textShadow:
      preset.id === 'neon-karaoke'
        ? `0 0 10px ${activeWordColor}, 0 0 ${preset.shadowBlurPx}px ${preset.shadowColor}`
        : strokeShadow,
    transform: preset.animation === 'pop' ? 'scale(1.08)' : undefined,
    display: 'inline-block',
  });

  const summary = `${preset.name} · ${fontSizePx}px · Highlight ${activeWordColor}${preset.uppercase ? ' · UPPERCASE' : ''}`;

  return Object.freeze({
    preset,
    containerStyle,
    baseWordStyle,
    activeWordStyle,
    summary,
  });
}

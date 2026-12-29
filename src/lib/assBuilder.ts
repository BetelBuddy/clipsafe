import { FFMPEG_DEFAULT_FONT_NAME, FFMPEG_FONTS_DIR } from '@/lib/ffmpeg';

export const ASS_PLAY_RES_X = 1280;
export const ASS_PLAY_RES_Y = 720;
export const CAPTIONS_ASS_FILE = 'captions.ass';

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  orange: '#ffa500',
  gray: '#808080',
  grey: '#808080',
};

/**
 * Parse an FFmpeg-style color string with optional `@alpha` suffix
 * (e.g. `black@0.65`, `0xFF8800`, `#facc15`, `yellow`) into a base color
 * and numeric opacity in [0, 1].
 */
export function parseColorWithAlpha(
  color: string,
  fallback = '#ffffff',
  defaultOpacity = 1,
): { color: string; opacity: number } {
  const raw = String(color ?? '').trim();
  if (!raw) {
    return { color: fallback, opacity: Math.max(0, Math.min(1, defaultOpacity)) };
  }

  const atIdx = raw.indexOf('@');
  if (atIdx !== -1) {
    const base = raw.slice(0, atIdx).trim() || fallback;
    const parsedAlpha = Number(raw.slice(atIdx + 1).trim());
    const opacity = Number.isFinite(parsedAlpha)
      ? Math.max(0, Math.min(1, parsedAlpha))
      : Math.max(0, Math.min(1, defaultOpacity));
    return { color: base, opacity };
  }

  return { color: raw, opacity: Math.max(0, Math.min(1, defaultOpacity)) };
}

/**
 * Convert a CSS hex color (#RRGGBB, #RGB, 0xRRGGBB), named color, or
 * `color@alpha` string into ASS `&HAABBGGRR` format
 * (ASS alpha is inverted: 00 = opaque, FF = transparent).
 */
export function colorToAss(color: string, opacity?: number): string {
  const parsed = parseColorWithAlpha(color, '#ffffff', 1);
  const effectiveOpacity = opacity !== undefined ? opacity : parsed.opacity;
  const normalized = NAMED_COLORS[parsed.color.toLowerCase()] ?? parsed.color;
  const clampedOpacity = Math.max(0, Math.min(1, effectiveOpacity));
  const alphaHex = Math.round((1 - clampedOpacity) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

  let hex = normalized;
  if (hex.startsWith('#')) {
    hex = hex.slice(1);
  } else if (/^0x/i.test(hex)) {
    hex = hex.slice(2);
  }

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

/**
 * Convert a color string to ASS inline override BGR format `&HBBGGRR&`
 * (used with `\c&HBBGGRR&` tags).
 */
export function colorToAssInline(color: string): string {
  const ass = colorToAss(color, 1);
  // &H00BBGGRR -> &HBBGGRR&
  return `&H${ass.slice(4)}&`;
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
  return String(text ?? '')
    .replace(/\r\n|\r|\n/g, '\n')
    .replace(/[\\{}\n]/g, (ch) => {
      switch (ch) {
        case '\\':
          return '\\\u200B';
        case '{':
          return '\\{';
        case '}':
          return '\\}';
        case '\n':
          return '\\N';
        default:
          return ch;
      }
    });
}

/** Build the single FFmpeg `ass=` video filter expression pointing to `/fonts`. */
export function buildAssFilter(
  fileName = CAPTIONS_ASS_FILE,
  fontsDir = FFMPEG_FONTS_DIR,
): string {
  return `ass=${fileName}:fontsdir=${fontsDir}`;
}

export interface AssStyleOptions {
  name?: string;
  fontName?: string;
  fontSize: number;
  primaryColor: string;
  secondaryColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
  bgEnabled?: boolean;
  bgColor?: string;
  bgOpacity?: number;
  bgPadding?: number;
  shadowColor?: string;
  shadowDistance?: number;
  bold?: boolean;
  spacing?: number;
  /** ASS numpad alignment 1..9 (default 2 = bottom-center). */
  alignment?: number;
  marginL?: number;
  marginR?: number;
  marginV?: number;
}

export interface AssDialogueSegment {
  text: string;
  /** Trusted internal ASS override tags (without outer braces), e.g. `\\c&H00FFFF&`. */
  tags?: string;
}

export interface AssDialogueEvent {
  start: number;
  end: number;
  /** Plain user text (always escaped via `escapeAssText`). Ignored if `segments` is provided. */
  text?: string;
  /** Multi-segment text with per-segment internal override tags; every segment's `text` is escaped. */
  segments?: AssDialogueSegment[];
  /** Trusted internal ASS override tags prepended before text (without outer braces). */
  overrideTags?: string;
  style?: string;
  layer?: number;
}

export function resolveAssFontName(fontFamily?: string): string {
  const rawFamily = (fontFamily ?? '').trim();
  if (!rawFamily || rawFamily.toLowerCase() === 'sans-serif') {
    return FFMPEG_DEFAULT_FONT_NAME;
  }
  return rawFamily.split(',')[0].replace(/['"]/g, '').trim() || FFMPEG_DEFAULT_FONT_NAME;
}

function formatAssStyleLine(style: AssStyleOptions): string {
  const name = style.name || 'Default';
  const fontName = resolveAssFontName(style.fontName);
  const fontSize = Math.round(Math.max(8, Math.min(240, style.fontSize || 28)));
  const primaryColour = colorToAss(style.primaryColor, 1);
  const secondaryColour = style.secondaryColor
    ? colorToAss(style.secondaryColor, 1)
    : primaryColour;

  const parsedBg = parseColorWithAlpha(style.bgColor ?? '#000000', '#000000', style.bgOpacity ?? 0);
  const effectiveBgOpacity = style.bgOpacity !== undefined ? style.bgOpacity : parsedBg.opacity;
  const hasBox = Boolean(style.bgEnabled ?? effectiveBgOpacity > 0) && effectiveBgOpacity > 0;

  const borderStyle = hasBox ? 3 : 1;
  const outlineColour = hasBox
    ? colorToAss(parsedBg.color, effectiveBgOpacity)
    : colorToAss(style.outlineColor ?? '#000000', 1);
  const backColour = colorToAss(style.shadowColor ?? '#000000', style.shadowColor?.includes('@') ? undefined : 1);
  const outline = hasBox
    ? (style.bgPadding !== undefined && style.bgPadding > 0 ? style.bgPadding : 8)
    : Math.max(0, style.outlineWidth ?? 0);
  const shadow = Math.max(0, Math.round(style.shadowDistance ?? 0));
  const bold = style.bold ? -1 : 0;
  const spacing = style.spacing ?? 0;
  const alignment = style.alignment ?? 2;
  const marginL = Math.round(style.marginL ?? 32);
  const marginR = Math.round(style.marginR ?? 32);
  const marginV = Math.round(style.marginV ?? 48);

  return `Style: ${name},${fontName},${fontSize},${primaryColour},${secondaryColour},${outlineColour},${backColour},${bold},0,0,0,100,100,${spacing},0,${borderStyle},${outline},${shadow},${alignment},${marginL},${marginR},${marginV},1`;
}

/**
 * Serialize one or more ASS styles and Dialogue events into a complete ASS v4+ script.
 * All user-supplied text is escaped via `escapeAssText`.
 */
export function buildAssScript(
  styles: AssStyleOptions | AssStyleOptions[],
  events: AssDialogueEvent[],
  options: { playResX?: number; playResY?: number } = {},
): string {
  const playResX = options.playResX ?? ASS_PLAY_RES_X;
  const playResY = options.playResY ?? ASS_PLAY_RES_Y;
  const styleList = Array.isArray(styles) ? styles : [styles];

  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styleList.map(formatAssStyleLine),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  for (const event of events) {
    const start = formatAssTimestamp(event.start);
    const end = formatAssTimestamp(event.end);
    const styleName = event.style || 'Default';
    const layer = event.layer ?? 0;
    const prefix = event.overrideTags ? `{${event.overrideTags}}` : '';

    let body: string;
    if (event.segments && event.segments.length > 0) {
      body = event.segments
        .map((seg) => `${seg.tags ? `{${seg.tags}}` : ''}${escapeAssText(seg.text)}`)
        .join('');
    } else {
      body = escapeAssText(event.text ?? '');
    }

    lines.push(`Dialogue: ${layer},${start},${end},${styleName},,0,0,0,,${prefix}${body}`);
  }

  return `${lines.join('\n')}\n`;
}

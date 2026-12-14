/**
 * Centralized FFmpeg filtergraph escaping and parameter validation.
 *
 * Pure TypeScript with zero runtime dependencies so client-side WebAssembly
 * performance is unaffected.
 */

const ALLOWED_NAMED_COLORS = new Set<string>([
  'aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure',
  'beige', 'bisque', 'black', 'blanchedalmond', 'blue', 'blueviolet', 'brown', 'burlywood',
  'cadetblue', 'chartreuse', 'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan',
  'darkblue', 'darkcyan', 'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki',
  'darkmagenta', 'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon',
  'darkseagreen', 'darkslateblue', 'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet',
  'deeppink', 'deepskyblue', 'dimgray', 'dimgrey', 'dodgerblue',
  'firebrick', 'floralwhite', 'forestgreen', 'fuchsia',
  'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow', 'grey',
  'honeydew', 'hotpink',
  'indianred', 'indigo', 'ivory',
  'khaki',
  'lavender', 'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral',
  'lightcyan', 'lightgoldenrodyellow', 'lightgray', 'lightgreen', 'lightgrey', 'lightpink',
  'lightsalmon', 'lightseagreen', 'lightskyblue', 'lightslategray', 'lightslategrey',
  'lightsteelblue', 'lightyellow', 'lime', 'limegreen', 'linen',
  'magenta', 'maroon', 'mediumaquamarine', 'mediumblue', 'mediumorchid', 'mediumpurple',
  'mediumseagreen', 'mediumslateblue', 'mediumspringgreen', 'mediumturquoise', 'mediumvioletred',
  'midnightblue', 'mintcream', 'mistyrose', 'moccasin',
  'navajowhite', 'navy',
  'oldlace', 'olive', 'olivedrab', 'orange', 'orangered', 'orchid',
  'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred', 'papayawhip', 'peachpuff',
  'peru', 'pink', 'plum', 'powderblue', 'purple',
  'red', 'rosybrown', 'royalblue',
  'saddlebrown', 'salmon', 'sandybrown', 'seagreen', 'seashell', 'sienna', 'silver', 'skyblue',
  'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen', 'steelblue',
  'tan', 'teal', 'thistle', 'tomato', 'transparent', 'turquoise',
  'violet',
  'wheat', 'white', 'whitesmoke',
  'yellow', 'yellowgreen',
]);

const HEX_COLOR_RE = /^(?:0x|#)[0-9a-fA-F]{6}$/;
const ALPHA_RE = /^(?:0(?:\.[0-9]+)?|1(?:\.0+)?)$/;
const STRICT_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * Strip ASCII control characters and neutralize newlines/tabs into single spaces.
 */
export function stripControlChars(value: unknown): string {
  const raw = value == null ? '' : String(value);
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0x0a || code === 0x0d || code === 0x09) {
      out += ' ';
    } else if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out.trim();
}

/**
 * Escape user-controlled text for unquoted FFmpeg `drawtext=text=<value>`.
 *
 * Uses two-level `av_get_token` backslash escaping (filtergraph level +
 * drawtext option level) and doubles `%` to `%%` to disable `%{...}` text
 * expansion. Never relies on `\'` inside single quotes, because FFmpeg's
 * `av_get_token` treats backslashes literally inside single quotes.
 *
 * Callers MUST interpolate the returned value without surrounding single
 * quotes: `drawtext=text=${escapeDrawtext(text)}:fontsize=...`
 */
export function escapeDrawtext(value: unknown): string {
  const clean = stripControlChars(value);
  return clean
    .replace(/\\/g, '\\\\\\\\')
    .replace(/'/g, "\\\\\\'")
    .replace(/:/g, '\\\\:')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/%/g, '%%');
}

/**
 * Validate an FFmpeg color value against an allowlist of named colors or
 * 6-digit hex (`0xRRGGBB` / `#RRGGBB`), with optional `@alpha` in `[0, 1]`.
 */
export function sanitizeColor(value: unknown, fallback = 'white'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;

  const atIndex = trimmed.indexOf('@');
  let colorPart = trimmed;
  let alphaPart: string | null = null;

  if (atIndex !== -1) {
    // Reject multiple '@' characters
    if (trimmed.indexOf('@', atIndex + 1) !== -1) return fallback;
    colorPart = trimmed.slice(0, atIndex);
    alphaPart = trimmed.slice(atIndex + 1);
    if (!ALPHA_RE.test(alphaPart)) return fallback;
  }

  const isNamed = ALLOWED_NAMED_COLORS.has(colorPart.toLowerCase());
  const isHex = HEX_COLOR_RE.test(colorPart);
  if (!isNamed && !isHex) return fallback;

  const normalizedBase = isNamed ? colorPart.toLowerCase() : colorPart;
  return alphaPart !== null ? `${normalizedBase}@${alphaPart}` : normalizedBase;
}

/**
 * Strictly coerce and clamp a numeric filter parameter.
 * Rejects NaN, Infinity, booleans, empty strings, and non-numeric strings.
 */
export function sanitizeNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!STRICT_NUMBER_RE.test(trimmed)) return fallback;
    num = Number(trimmed);
  } else {
    return fallback;
  }

  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

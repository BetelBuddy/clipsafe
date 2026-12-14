import type { ToolParam } from '@/components/tools/GenericFilterTool';
import { ensureEven } from '@/lib/ffmpegHelpers';
import { sanitizeNumber } from '@/lib/ffmpegSanitize';

/**
 * Standard FFmpeg scale expression that guarantees even width & height
 * (required by libx264 with yuv420p pixel format).
 */
export const EVEN_SCALE_FILTER = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

/**
 * Appends an even-dimension scale safeguard to a video filter chain unless
 * the filter chain already ends with or enforces even dimensions.
 */
export function withEvenDimensions(vf: string): string {
  const trimmed = vf.trim();
  if (!trimmed) return EVEN_SCALE_FILTER;
  if (trimmed.endsWith(EVEN_SCALE_FILTER)) return trimmed;
  return `${trimmed},${EVEN_SCALE_FILTER}`;
}

/**
 * Strict allowlist validator for `select` option values.
 * Prevents filtergraph injection from arbitrary or malformed strings.
 */
export function sanitizeOption<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  const str = String(value ?? '');
  return (allowed as readonly string[]).includes(str) ? (str as T) : fallback;
}

/**
 * Clamps and formats a numeric parameter to fixed decimal places (stripping trailing zeros).
 */
export function clampNum(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  decimals = 3
): number {
  const n = sanitizeNumber(value, fallback, min, max);
  return Number(n.toFixed(decimals));
}

/**
 * Builds a production-grade blurred-pillarbox / blurred-letterbox filter_complex
 * (`split` + `scale` + `crop` + `gblur` + `overlay`) for vertical/social aspect conversions.
 * Always produces exact even output dimensions and preserves input 0's audio automatically.
 */
export function buildBlurPadFilter(
  width: number,
  height: number,
  blurSigma = 24,
  fps?: number
): string {
  const w = ensureEven(width, 64);
  const h = ensureEven(height, 64);
  const sigma = clampNum(blurSigma, 24, 4, 60, 1);
  const fpsPart = fps && Number.isFinite(fps) ? `,fps=${clampNum(fps, 30, 1, 120, 2)}` : '';
  return (
    `[0:v]split=2[bg][fg];` +
    `[bg]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},gblur=sigma=${sigma},eq=brightness=-0.06:saturation=1.08,setsar=1[bgb];` +
    `[fg]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,setsar=1[fgf];` +
    `[bgb][fgf]overlay=(W-w)/2:(H-h)/2${fpsPart}`
  );
}

/**
 * Extended scaling mode parameter that includes Blurred Background (blur-pad)
 * alongside Pad, Crop, and Stretch for Aspect Ratio, Pad, Fit-to-Canvas, and Social Export tools.
 */
export const FIT_MODE_WITH_BLUR_PARAM: ToolParam = {
  id: 'fitMode',
  label: 'Scaling Mode',
  type: 'select',
  defaultValue: 'pad',
  options: [
    { label: 'Fit & Pad (Solid Bars)', value: 'pad' },
    { label: 'Blurred Background (Social Fit)', value: 'blur-pad' },
    { label: 'Fill & Crop (Full Bleed)', value: 'crop' },
    { label: 'Stretch to Fill', value: 'stretch' },
  ],
};

export const BLUR_BG_STRENGTH_PARAM: ToolParam = {
  id: 'blurStrength',
  label: 'Background Blur Strength (Blur Mode)',
  type: 'slider',
  defaultValue: 24,
  min: 6,
  max: 50,
  step: 2,
  unit: 'px',
};

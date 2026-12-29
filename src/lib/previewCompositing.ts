import type { CSSProperties } from 'react';
import type { ChromaKeyConfig } from '@/lib/chromaKeyEngine';
import type { ShapeMaskConfig, ShapeMaskType } from '@/lib/shapeMaskEngine';
import { DEFAULT_CLIP_TRANSFORM, type Clip } from '@/stores/editorStore';

export type PreviewShapeMaskType = ShapeMaskType | 'circle' | 'vignette';

export interface PreviewShapeMaskConfig extends Omit<ShapeMaskConfig, 'shape'> {
  shape: PreviewShapeMaskType;
  enabled?: boolean;
}

export interface ChromaKeyPreviewSummary {
  active: boolean;
  label: string;
  keyColor: string;
}

const FALLBACK_CHROMA_KEY_HEX = '#00b140';
const VALID_HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function clampPercent(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped * 100) / 100;
}

function toPercent(normalized: number, fallbackPercent: number): number {
  if (!Number.isFinite(normalized)) return fallbackPercent;
  return clampPercent(normalized * 100, fallbackPercent);
}

/**
 * Converts an enabled shape mask configuration (`circle`, `ellipse`, `rectangle`,
 * `vignette`, `split-left`, `split-right`) into zero-overhead CSS `clipPath` /
 * `maskImage` / `WebkitMaskImage` preview styles.
 *
 * Returns `{}` when the mask is absent, disabled, or set to `'none'`.
 */
export function buildShapeMaskPreviewStyle(
  mask?: PreviewShapeMaskConfig,
): CSSProperties {
  if (!mask || mask.enabled === false || mask.shape === 'none') {
    return {};
  }

  const cx = toPercent(mask.centerX, 50);
  const cy = toPercent(mask.centerY, 50);
  const rx = clampPercent(Number.isFinite(mask.radiusX) ? Math.max(0.5, mask.radiusX * 100) : 35, 35);
  const ry = clampPercent(Number.isFinite(mask.radiusY) ? Math.max(0.5, mask.radiusY * 100) : 35, 35);
  const featherPct = toPercent(mask.feather, 0);
  const invert = Boolean(mask.invert);

  switch (mask.shape) {
    case 'circle': {
      const r = clampPercent(Math.min(rx, ry), 35);
      if (featherPct > 1 || invert) {
        const inner = clampPercent(r - featherPct * 0.5, r);
        const outer = clampPercent(r + featherPct * 0.5, r);
        const gradient = invert
          ? `radial-gradient(circle at ${cx}% ${cy}%, transparent ${inner}%, #000 ${outer}%)`
          : `radial-gradient(circle at ${cx}% ${cy}%, #000 ${inner}%, transparent ${outer}%)`;
        return {
          maskImage: gradient,
          WebkitMaskImage: gradient,
        };
      }
      return {
        clipPath: `circle(${r}% at ${cx}% ${cy}%)`,
      };
    }

    case 'ellipse': {
      if (featherPct > 1 || invert) {
        const outerRx = clampPercent(rx + featherPct * 0.5, rx);
        const outerRy = clampPercent(ry + featherPct * 0.5, ry);
        const innerStop = clampPercent(
          outerRx > 0 ? ((rx - featherPct * 0.5) / outerRx) * 100 : 100,
          100,
        );
        const gradient = invert
          ? `radial-gradient(ellipse ${outerRx}% ${outerRy}% at ${cx}% ${cy}%, transparent ${innerStop}%, #000 100%)`
          : `radial-gradient(ellipse ${outerRx}% ${outerRy}% at ${cx}% ${cy}%, #000 ${innerStop}%, transparent 100%)`;
        return {
          maskImage: gradient,
          WebkitMaskImage: gradient,
        };
      }
      return {
        clipPath: `ellipse(${rx}% ${ry}% at ${cx}% ${cy}%)`,
      };
    }

    case 'vignette': {
      const softFeather = Math.max(featherPct, 18);
      const outerRx = clampPercent(rx + softFeather * 0.5, 50);
      const outerRy = clampPercent(ry + softFeather * 0.5, 50);
      const innerStop = clampPercent(100 - softFeather, 65);
      const gradient = invert
        ? `radial-gradient(ellipse ${outerRx}% ${outerRy}% at ${cx}% ${cy}%, transparent ${innerStop}%, #000 100%)`
        : `radial-gradient(ellipse ${outerRx}% ${outerRy}% at ${cx}% ${cy}%, #000 ${innerStop}%, transparent 100%)`;
      return {
        maskImage: gradient,
        WebkitMaskImage: gradient,
      };
    }

    case 'rectangle': {
      const top = clampPercent(cy - ry, 0);
      const bottom = clampPercent(100 - (cy + ry), 0);
      const left = clampPercent(cx - rx, 0);
      const right = clampPercent(100 - (cx + rx), 0);
      return {
        clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)`,
      };
    }

    case 'split-left': {
      const right = clampPercent(100 - cx, 50);
      return {
        clipPath: invert ? `inset(0% 0% 0% ${cx}%)` : `inset(0% ${right}% 0% 0%)`,
      };
    }

    case 'split-right': {
      const right = clampPercent(100 - cx, 50);
      return {
        clipPath: invert ? `inset(0% ${right}% 0% 0%)` : `inset(0% 0% 0% ${cx}%)`,
      };
    }

    default:
      return {};
  }
}

/**
 * Returns a concise, validated preview badge descriptor when a clip has an
 * enabled chroma key configuration, or `null` when inactive/absent.
 */
export function buildChromaKeyPreviewSummary(
  key?: ChromaKeyConfig,
): ChromaKeyPreviewSummary | null {
  if (!key || !key.enabled) {
    return null;
  }

  const trimmed = typeof key.keyColorHex === 'string' ? key.keyColorHex.trim() : '';
  const keyColor = VALID_HEX_COLOR_RE.test(trimmed)
    ? trimmed.toLowerCase()
    : FALLBACK_CHROMA_KEY_HEX;

  return {
    active: true,
    label: `Chroma Key: ${keyColor}`,
    keyColor,
  };
}

/**
 * Combines a clip's shape mask preview styles and transform properties into a
 * single safe `CSSProperties` object for Program Monitor rendering.
 */
export function buildCompositeClipPreviewStyle(
  clip: Pick<Clip, 'shapeMask' | 'transform' | 'opacity'>,
  extraTransform?: string,
  extraClipPath?: string,
): CSSProperties {
  const maskStyle = buildShapeMaskPreviewStyle(clip.shapeMask);
  const t = clip.transform || DEFAULT_CLIP_TRANSFORM;
  const hasCustomTransform =
    t.x !== 0 || t.y !== 0 || t.scale !== 1 || t.rotation !== 0 || t.flipH || t.flipV;
  const customTransform = hasCustomTransform
    ? `translate(${t.x}%, ${t.y}%) scale(${t.flipH ? -t.scale : t.scale}, ${t.flipV ? -t.scale : t.scale}) rotate(${t.rotation}deg)`
    : '';
  const combinedTransform = [customTransform, extraTransform].filter(Boolean).join(' ') || undefined;

  const style: CSSProperties = { ...maskStyle };
  if (combinedTransform) {
    style.transform = combinedTransform;
  }
  if (!style.clipPath && extraClipPath) {
    style.clipPath = extraClipPath;
  }
  if (typeof clip.opacity === 'number' && Number.isFinite(clip.opacity)) {
    style.opacity = Math.max(0, Math.min(1, clip.opacity));
  }
  return style;
}

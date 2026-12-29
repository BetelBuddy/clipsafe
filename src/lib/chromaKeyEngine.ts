/**
 * Pure, zero-dependency, 100% browser-side YCbCr Chroma Key & Spill Suppression Engine.
 *
 * Performs illumination-invariant chroma distance keying in BT.601 CbCr space
 * with smoothstep matte feathering and green/blue fringe spill suppression.
 */

export interface ChromaKeyConfig {
  enabled: boolean;
  keyColorHex: string;
  similarity: number;
  smoothness: number;
  spillSuppression: number;
  edgeFeather: number;
}

export type ChromaKeyPresetId =
  | 'studio-green'
  | 'studio-blue'
  | 'uneven-home-green'
  | 'subtle-spill-clean';

export interface ChromaKeyPreset {
  readonly id: ChromaKeyPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<ChromaKeyConfig>;
}

export const DEFAULT_CHROMA_KEY_CONFIG: Readonly<ChromaKeyConfig> = Object.freeze({
  enabled: false,
  keyColorHex: '#00b140',
  similarity: 0.38,
  smoothness: 0.12,
  spillSuppression: 0.65,
  edgeFeather: 0.08,
});

/** 4 curated studio chroma key presets (readonly array + ReadonlyMap, zero dynamic bracket indexing). */
export const CHROMA_KEY_PRESETS: readonly ChromaKeyPreset[] = Object.freeze([
  Object.freeze({
    id: 'studio-green',
    label: 'Studio Green',
    description: 'Balanced key for evenly lit broadcast green screens (#00b140) with natural edge spill clean-up.',
    config: Object.freeze({
      enabled: true,
      keyColorHex: '#00b140',
      similarity: 0.38,
      smoothness: 0.12,
      spillSuppression: 0.65,
      edgeFeather: 0.08,
    }),
  }),
  Object.freeze({
    id: 'studio-blue',
    label: 'Studio Blue',
    description: 'Calibrated for cobalt studio blue screens (#0047bb), ideal when talent wears green wardrobe.',
    config: Object.freeze({
      enabled: true,
      keyColorHex: '#0047bb',
      similarity: 0.36,
      smoothness: 0.12,
      spillSuppression: 0.6,
      edgeFeather: 0.08,
    }),
  }),
  Object.freeze({
    id: 'uneven-home-green',
    label: 'Uneven Home Green',
    description: 'Wider similarity and stronger spill suppression for wrinkled or unevenly lit home green screens.',
    config: Object.freeze({
      enabled: true,
      keyColorHex: '#1fa84f',
      similarity: 0.48,
      smoothness: 0.18,
      spillSuppression: 0.8,
      edgeFeather: 0.12,
    }),
  }),
  Object.freeze({
    id: 'subtle-spill-clean',
    label: 'Subtle Spill Clean',
    description: 'Tight chroma tolerance with aggressive green spill suppression to preserve fine hair and foreground detail.',
    config: Object.freeze({
      enabled: true,
      keyColorHex: '#00b140',
      similarity: 0.26,
      smoothness: 0.08,
      spillSuppression: 0.9,
      edgeFeather: 0.05,
    }),
  }),
]);

export const CHROMA_KEY_PRESET_MAP: ReadonlyMap<string, ChromaKeyPreset> = new Map(
  CHROMA_KEY_PRESETS.map((preset) => [preset.id, preset]),
);

export function getChromaKeyPreset(id: string): ChromaKeyPreset | undefined {
  return CHROMA_KEY_PRESET_MAP.get(id);
}

const FALLBACK_KEY_RGB = Object.freeze({ r: 0, g: 177, b: 64 });

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

/**
 * Parses a CSS hex color (`#RRGGBB` or `#RGB`) into 8-bit RGB channels.
 * Falls back safely to broadcast green (`#00b140`) on invalid or malformed input.
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  if (typeof hex !== 'string') {
    return { r: FALLBACK_KEY_RGB.r, g: FALLBACK_KEY_RGB.g, b: FALLBACK_KEY_RGB.b };
  }
  const trimmed = hex.trim();
  const raw = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;

  if (raw.length === 3 && /^[0-9a-fA-F]{3}$/.test(raw)) {
    const r = parseInt(raw.charAt(0) + raw.charAt(0), 16);
    const g = parseInt(raw.charAt(1) + raw.charAt(1), 16);
    const b = parseInt(raw.charAt(2) + raw.charAt(2), 16);
    return { r, g, b };
  }

  if (raw.length === 6 && /^[0-9a-fA-F]{6}$/.test(raw)) {
    const r = parseInt(raw.slice(0, 2), 16);
    const g = parseInt(raw.slice(2, 4), 16);
    const b = parseInt(raw.slice(4, 6), 16);
    return { r, g, b };
  }

  return { r: FALLBACK_KEY_RGB.r, g: FALLBACK_KEY_RGB.g, b: FALLBACK_KEY_RGB.b };
}

/**
 * Converts 8-bit RGB channels (`[0, 255]`) into normalized BT.601 chroma coordinates
 * (`cb`, `cr` in `[-0.5, 0.5]`) for illumination-invariant chroma distance keying.
 */
export function rgbToCbCr(r: number, g: number, b: number): { cb: number; cr: number } {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;
  const cb = -0.168736 * rn - 0.331264 * gn + 0.5 * bn;
  const cr = 0.5 * rn - 0.418688 * gn - 0.081312 * bn;
  return { cb, cr };
}

/**
 * Sanitizes and clones a `ChromaKeyConfig` into valid bounded numeric ranges.
 */
export function sanitizeChromaKeyConfig(config: ChromaKeyConfig): ChromaKeyConfig {
  return {
    enabled: Boolean(config.enabled),
    keyColorHex: typeof config.keyColorHex === 'string' && config.keyColorHex.trim()
      ? config.keyColorHex.trim()
      : DEFAULT_CHROMA_KEY_CONFIG.keyColorHex,
    similarity: clamp01(config.similarity),
    smoothness: clamp01(config.smoothness),
    spillSuppression: clamp01(config.spillSuppression),
    edgeFeather: clamp01(config.edgeFeather),
  };
}

/**
 * Applies YCbCr chroma keying and green/blue spill suppression on an RGBA pixel buffer
 * without mutating the source array. Safe on empty or disabled inputs.
 */
export function applyChromaKeyCpu(
  rgba: Uint8ClampedArray,
  config: ChromaKeyConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (out.length < 4 || !config || !config.enabled) {
    return out;
  }

  const safe = sanitizeChromaKeyConfig(config);
  const keyRgb = hexToRgb(safe.keyColorHex);
  const keyChroma = rgbToCbCr(keyRgb.r, keyRgb.g, keyRgb.b);

  // Scale similarity/smoothness to normalized BT.601 CbCr radius so 0.26–0.48
  // studio thresholds cleanly key green/blue screens while preserving skin/foreground.
  const chromaScale = 0.72;
  const simThreshold = safe.similarity * chromaScale;
  const smoothBand = Math.max(0.001, (safe.smoothness + safe.edgeFeather * 0.5) * chromaScale);
  const spillAmount = safe.spillSuppression;

  const isBlueKey = keyRgb.b > keyRgb.g && keyRgb.b >= keyRgb.r;
  const isGreenKey = !isBlueKey && keyRgb.g >= keyRgb.r;

  const pixelEnd = out.length - (out.length % 4);
  for (let i = 0; i < pixelEnd; i += 4) {
    const r = out[i];
    const g = out[i + 1];
    const b = out[i + 2];
    const a = out[i + 3];
    if (a === 0) continue;

    const { cb, cr } = rgbToCbCr(r, g, b);
    const dist = Math.hypot(cb - keyChroma.cb, cr - keyChroma.cr);

    let matte: number;
    if (dist <= simThreshold) {
      matte = 0;
    } else if (dist >= simThreshold + smoothBand) {
      matte = 1;
    } else {
      const t = (dist - simThreshold) / smoothBand;
      matte = t * t * (3 - 2 * t);
    }

    const nextAlpha = Math.round(a * matte);
    out[i + 3] = nextAlpha;

    if (spillAmount > 0 && nextAlpha > 0) {
      // Spill suppression targets semi-transparent edges and pixels near the key chroma.
      const spillZone = simThreshold + smoothBand * 2.2;
      if (dist < spillZone) {
        const proximity = clamp01(1 - (dist - simThreshold) / Math.max(0.001, spillZone - simThreshold));
        const edgeWeight = Math.max(1 - matte, proximity);
        if (isGreenKey) {
          const neutralLimit = Math.max(r, b);
          const greenExcess = g - neutralLimit;
          if (greenExcess > 0) {
            const suppressedG = g - greenExcess * spillAmount * edgeWeight;
            out[i + 1] = clampByte(suppressedG);
          }
        } else if (isBlueKey) {
          const neutralLimit = Math.max(r, g);
          const blueExcess = b - neutralLimit;
          if (blueExcess > 0) {
            const suppressedB = b - blueExcess * spillAmount * edgeWeight;
            out[i + 2] = clampByte(suppressedB);
          }
        }
      }
    }
  }

  return out;
}

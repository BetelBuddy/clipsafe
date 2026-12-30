/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Sharpen,
 * Unsharp Mask & Local Micro-Contrast Clarity Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Sharpen/clarity mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type VideoSharpenClarityMode =
  | 'unsharp-mask'
  | 'local-clarity'
  | 'broadcast-detail'
  | 'soft-portrait-crisp';

export type VideoSharpenClarityPresetId =
  | 'unsharp-crisp'
  | 'local-clarity-punch'
  | 'broadcast-detail'
  | 'soft-portrait-crisp';

export interface VideoSharpenClarityConfig {
  readonly enabled: boolean;
  /** Processing profile mode for unsharp mask and local clarity weighting. */
  readonly mode: VideoSharpenClarityMode;
  /** Unsharp mask intensity percentage (`0..200`). */
  readonly amount: number;
  /** Blur kernel radius in pixels (`1..8`) used to extract high-frequency edge detail. */
  readonly radiusPx: number;
  /** Luma delta threshold (`0..50` on 0–255 scale) protecting smooth skin/sky from noise amplification. */
  readonly threshold: number;
  /** Midtone local micro-contrast clarity percentage (`-50..100`). */
  readonly clarity: number;
  /** Dry/wet blend percentage (`0..100`). */
  readonly mix: number;
}

export interface VideoSharpenClarityPreset {
  readonly id: VideoSharpenClarityPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoSharpenClarityConfig>;
}

const DEFAULT_RADIUS_PX = 2;
const DEFAULT_THRESHOLD = 6;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundInt(value: number): number {
  const rounded = Math.round(value);
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(value: unknown): VideoSharpenClarityMode {
  switch (value) {
    case 'unsharp-mask':
      return 'unsharp-mask';
    case 'local-clarity':
      return 'local-clarity';
    case 'broadcast-detail':
      return 'broadcast-detail';
    case 'soft-portrait-crisp':
      return 'soft-portrait-crisp';
    default:
      return 'unsharp-mask';
  }
}

function getModeLabel(mode: VideoSharpenClarityMode): string {
  switch (mode) {
    case 'unsharp-mask':
      return 'Unsharp Mask';
    case 'local-clarity':
      return 'Local Clarity';
    case 'broadcast-detail':
      return 'Broadcast Detail';
    case 'soft-portrait-crisp':
      return 'Soft Portrait';
  }
}

interface ModeWeights {
  readonly sharpenScale: number;
  readonly clarityScale: number;
}

const UNSHARP_WEIGHTS: Readonly<ModeWeights> = Object.freeze({
  sharpenScale: 1.0,
  clarityScale: 0.75,
});

const LOCAL_CLARITY_WEIGHTS: Readonly<ModeWeights> = Object.freeze({
  sharpenScale: 0.65,
  clarityScale: 1.25,
});

const BROADCAST_DETAIL_WEIGHTS: Readonly<ModeWeights> = Object.freeze({
  sharpenScale: 1.2,
  clarityScale: 0.85,
});

const SOFT_PORTRAIT_WEIGHTS: Readonly<ModeWeights> = Object.freeze({
  sharpenScale: 0.75,
  clarityScale: 0.9,
});

function getModeWeights(mode: VideoSharpenClarityMode): Readonly<ModeWeights> {
  switch (mode) {
    case 'local-clarity':
      return LOCAL_CLARITY_WEIGHTS;
    case 'broadcast-detail':
      return BROADCAST_DETAIL_WEIGHTS;
    case 'soft-portrait-crisp':
      return SOFT_PORTRAIT_WEIGHTS;
    case 'unsharp-mask':
    default:
      return UNSHARP_WEIGHTS;
  }
}

function freezeConfig(
  config: VideoSharpenClarityConfig,
): Readonly<VideoSharpenClarityConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    amount: config.amount,
    radiusPx: config.radiusPx,
    threshold: config.threshold,
    clarity: config.clarity,
    mix: config.mix,
  });
}

const BYPASS_VIDEO_SHARPEN_CLARITY_CONFIG: Readonly<VideoSharpenClarityConfig> = freezeConfig({
  enabled: false,
  mode: 'unsharp-mask',
  amount: 0,
  radiusPx: DEFAULT_RADIUS_PX,
  threshold: DEFAULT_THRESHOLD,
  clarity: 0,
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `amount: 0`, `clarity: 0`, `mix: 0`).
 */
export function createBypassVideoSharpenClarityConfig(): Readonly<VideoSharpenClarityConfig> {
  return BYPASS_VIDEO_SHARPEN_CLARITY_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `VideoSharpenClarityConfig`.
 */
export function normalizeVideoSharpenClarityConfig(
  input?: Partial<VideoSharpenClarityConfig> | null,
): Readonly<VideoSharpenClarityConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_VIDEO_SHARPEN_CLARITY_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    amount: roundInt(clampFinite(input.amount, 0, 200, 0)),
    radiusPx: roundInt(clampFinite(input.radiusPx, 1, 8, DEFAULT_RADIUS_PX)),
    threshold: roundInt(clampFinite(input.threshold, 0, 50, DEFAULT_THRESHOLD)),
    clarity: roundInt(clampFinite(input.clarity, -50, 100, 0)),
    mix: roundInt(clampFinite(input.mix, 0, 100, 0)),
  });
}

export const VIDEO_SHARPEN_CLARITY_PRESETS: readonly VideoSharpenClarityPreset[] = Object.freeze([
  Object.freeze({
    id: 'unsharp-crisp' as const,
    label: 'Unsharp Crisp',
    description:
      'Balanced Rec.709 luma unsharp mask with subtle midtone clarity and threshold gating to prevent sky/skin noise.',
    config: normalizeVideoSharpenClarityConfig({
      enabled: true,
      mode: 'unsharp-mask',
      amount: 85,
      radiusPx: 2,
      threshold: 6,
      clarity: 15,
      mix: 90,
    }),
  }),
  Object.freeze({
    id: 'local-clarity-punch' as const,
    label: 'Local Clarity Punch',
    description:
      'Wide-radius midtone local micro-contrast boost for architectural, travel, and product B-roll.',
    config: normalizeVideoSharpenClarityConfig({
      enabled: true,
      mode: 'local-clarity',
      amount: 45,
      radiusPx: 4,
      threshold: 4,
      clarity: 55,
      mix: 85,
    }),
  }),
  Object.freeze({
    id: 'broadcast-detail' as const,
    label: 'Broadcast Detail',
    description:
      'Tight 1px micro-edge acutance for talking-head interviews, screen recordings, and 4K-to-1080p downscales.',
    config: normalizeVideoSharpenClarityConfig({
      enabled: true,
      mode: 'broadcast-detail',
      amount: 115,
      radiusPx: 1,
      threshold: 8,
      clarity: 25,
      mix: 95,
    }),
  }),
  Object.freeze({
    id: 'soft-portrait-crisp' as const,
    label: 'Soft Portrait Crisp',
    description:
      'High-threshold eye/hair edge crispness paired with negative midtone clarity to keep skin tones smooth.',
    config: normalizeVideoSharpenClarityConfig({
      enabled: true,
      mode: 'soft-portrait-crisp',
      amount: 55,
      radiusPx: 2,
      threshold: 18,
      clarity: -15,
      mix: 80,
    }),
  }),
]);

export const VIDEO_SHARPEN_CLARITY_PRESET_MAP: ReadonlyMap<string, VideoSharpenClarityPreset> =
  new Map<string, VideoSharpenClarityPreset>(
    VIDEO_SHARPEN_CLARITY_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-safe preset lookup via `ReadonlyMap.get`, falling back cleanly to the first preset.
 */
export function getVideoSharpenClarityPresetById(id: string): VideoSharpenClarityPreset {
  if (typeof id === 'string') {
    const found = VIDEO_SHARPEN_CLARITY_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return VIDEO_SHARPEN_CLARITY_PRESETS[0];
}

function isEffectiveBypass(config: Readonly<VideoSharpenClarityConfig>): boolean {
  return (
    !config.enabled ||
    config.mix === 0 ||
    (config.amount === 0 && config.clarity === 0)
  );
}

/**
 * Separable 2-pass box blur over a single-channel `Float32Array` plane with clamped border sampling.
 * Runs in O(width * height) time independent of radius and is 100% deterministic.
 */
function separableBoxBlur(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const safeRadius = Math.max(1, Math.floor(radius));
  const pixelCount = width * height;
  const horiz = new Float32Array(pixelCount);
  const out = new Float32Array(pixelCount);
  const windowSize = safeRadius * 2 + 1;
  const invWindow = 1 / windowSize;

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    let sum = 0;
    for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
      const sx = dx < 0 ? 0 : dx >= width ? width - 1 : dx;
      sum += src[rowOffset + sx];
    }
    horiz[rowOffset] = sum * invWindow;

    for (let x = 1; x < width; x += 1) {
      const removeX = x - safeRadius - 1;
      const addX = x + safeRadius;
      const clampedRemove = removeX < 0 ? 0 : removeX;
      const clampedAdd = addX >= width ? width - 1 : addX;
      sum += src[rowOffset + clampedAdd] - src[rowOffset + clampedRemove];
      horiz[rowOffset + x] = sum * invWindow;
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let dy = -safeRadius; dy <= safeRadius; dy += 1) {
      const sy = dy < 0 ? 0 : dy >= height ? height - 1 : dy;
      sum += horiz[sy * width + x];
    }
    out[x] = sum * invWindow;

    for (let y = 1; y < height; y += 1) {
      const removeY = y - safeRadius - 1;
      const addY = y + safeRadius;
      const clampedRemove = removeY < 0 ? 0 : removeY;
      const clampedAdd = addY >= height ? height - 1 : addY;
      sum += horiz[clampedAdd * width + x] - horiz[clampedRemove * width + x];
      out[y * width + x] = sum * invWindow;
    }
  }

  return out;
}

/**
 * Applies luma-weighted unsharp mask with threshold gating and midtone-weighted
 * local micro-contrast clarity to an RGBA pixel buffer.
 *
 * - Never mutates the input `rgba` buffer.
 * - Preserves the alpha channel verbatim for every pixel.
 * - Returns an exact copy on bypass or empty/mismatched/zero-dim buffers.
 */
export function applyVideoSharpenClarityToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoSharpenClarityConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.floor(height) : 0;
  const expectedLength = safeWidth > 0 && safeHeight > 0 ? safeWidth * safeHeight * 4 : 0;

  if (expectedLength === 0 || rgba.length !== expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const normalized = normalizeVideoSharpenClarityConfig(config);
  if (isEffectiveBypass(normalized)) {
    return new Uint8ClampedArray(rgba);
  }

  const pixelCount = safeWidth * safeHeight;
  const luma = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    luma[p] = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
  }

  const sharpenBlur =
    normalized.amount > 0
      ? separableBoxBlur(luma, safeWidth, safeHeight, normalized.radiusPx)
      : null;

  const clarityRadius = Math.min(12, normalized.radiusPx * 2 + 1);
  const clarityBlur =
    normalized.clarity !== 0
      ? separableBoxBlur(luma, safeWidth, safeHeight, clarityRadius)
      : null;

  const weights = getModeWeights(normalized.mode);
  const amountFactor = (normalized.amount / 100) * weights.sharpenScale;
  const clarityFactor = (normalized.clarity / 100) * 0.85 * weights.clarityScale;
  const threshold = normalized.threshold;
  const mixFactor = normalized.mix / 100;
  const invMix = 1 - mixFactor;

  const out = new Uint8ClampedArray(expectedLength);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const srcR = rgba[idx];
    const srcG = rgba[idx + 1];
    const srcB = rgba[idx + 2];
    const srcA = rgba[idx + 3];
    const y = luma[p];

    let sharpenDelta = 0;
    if (sharpenBlur !== null) {
      const detail = y - sharpenBlur[p];
      const absDetail = Math.abs(detail);
      if (absDetail > threshold) {
        const gated = detail > 0 ? absDetail - threshold : -(absDetail - threshold);
        sharpenDelta = gated * amountFactor;
      }
    }

    let clarityDelta = 0;
    if (clarityBlur !== null) {
      const yNorm = y / 255;
      // Parabolic midtone weight: 0 at pure black/white, 1.0 at mid-grey (127.5)
      const midtoneWeight = 4 * yNorm * (1 - yNorm);
      const localDelta = y - clarityBlur[p];
      clarityDelta = localDelta * clarityFactor * midtoneWeight;
    }

    const deltaY = sharpenDelta + clarityDelta;
    if (deltaY === 0) {
      out[idx] = srcR;
      out[idx + 1] = srcG;
      out[idx + 2] = srcB;
      out[idx + 3] = srcA;
      continue;
    }

    const wetR = clampByte(srcR + deltaY);
    const wetG = clampByte(srcG + deltaY);
    const wetB = clampByte(srcB + deltaY);

    out[idx] = clampByte(srcR * invMix + wetR * mixFactor);
    out[idx + 1] = clampByte(srcG * invMix + wetG * mixFactor);
    out[idx + 2] = clampByte(srcB * invMix + wetB * mixFactor);
    out[idx + 3] = srcA;
  }

  return out;
}

/**
 * Formats a concise human-readable status summary for UI readouts and ARIA live regions.
 */
export function summarizeVideoSharpenClarityConfig(
  config?: Partial<VideoSharpenClarityConfig> | null,
): string {
  const normalized = normalizeVideoSharpenClarityConfig(config);
  if (isEffectiveBypass(normalized)) {
    return 'Bypass · Sharpen & Clarity Off';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const clarityLabel =
    normalized.clarity > 0 ? `+${normalized.clarity}%` : `${normalized.clarity}%`;

  return `${modeLabel} · Amt ${normalized.amount}% · Rad ${normalized.radiusPx}px · Thr ${normalized.threshold} · Clarity ${clarityLabel} · Mix ${normalized.mix}%`;
}

/**
 * Pure, deterministic, zero-dependency, deeply frozen Film Halation,
 * Bloom & Optical Glow Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Optical mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type FilmHalationBloomMode =
  | 'film-halation'
  | 'anamorphic-bloom'
  | 'pro-mist-diffusion'
  | 'neon-specular-glow';

export type FilmHalationBloomPresetId =
  | 'kodak-5219-halation'
  | 'black-promist-14'
  | 'anamorphic-streak-bloom'
  | 'dreamy-pastel-glow';

export interface FilmHalationBloomConfig {
  readonly enabled: boolean;
  readonly mode: FilmHalationBloomMode;
  /** Highlight extraction luminance threshold (`0.3..1.0`). */
  readonly threshold: number;
  /** Optical scatter / bloom blur radius in pixels (`1..16`). */
  readonly radiusPx: number;
  /** Composite optical glow strength (`0..1`). */
  readonly intensity: number;
  /** Warm red-orange emulsion scatter bias on high-contrast specular edges (`0..1`). */
  readonly halationRedShift: number;
  /** Optical color temperature warmth tint (`-1..1`, cool to warm). */
  readonly warmth: number;
}

export interface FilmHalationBloomPreset {
  readonly id: FilmHalationBloomPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<FilmHalationBloomConfig>;
}

const MIN_THRESHOLD = 0.3;
const MAX_THRESHOLD = 1.0;
const DEFAULT_THRESHOLD = 0.72;

const MIN_RADIUS_PX = 1;
const MAX_RADIUS_PX = 16;
const DEFAULT_RADIUS_PX = 6;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(value: unknown): FilmHalationBloomMode {
  switch (value) {
    case 'film-halation':
      return 'film-halation';
    case 'anamorphic-bloom':
      return 'anamorphic-bloom';
    case 'pro-mist-diffusion':
      return 'pro-mist-diffusion';
    case 'neon-specular-glow':
      return 'neon-specular-glow';
    default:
      return 'film-halation';
  }
}

function freezeConfig(config: FilmHalationBloomConfig): Readonly<FilmHalationBloomConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    threshold: config.threshold,
    radiusPx: config.radiusPx,
    intensity: config.intensity,
    halationRedShift: config.halationRedShift,
    warmth: config.warmth,
  });
}

const BYPASS_FILM_HALATION_BLOOM_CONFIG: Readonly<FilmHalationBloomConfig> = freezeConfig({
  enabled: false,
  mode: 'film-halation',
  threshold: DEFAULT_THRESHOLD,
  radiusPx: DEFAULT_RADIUS_PX,
  intensity: 0,
  halationRedShift: 0,
  warmth: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`).
 */
export function createBypassFilmHalationBloomConfig(): Readonly<FilmHalationBloomConfig> {
  return BYPASS_FILM_HALATION_BLOOM_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `FilmHalationBloomConfig`.
 */
export function normalizeFilmHalationBloomConfig(
  input: Partial<FilmHalationBloomConfig> | null | undefined,
): Readonly<FilmHalationBloomConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_FILM_HALATION_BLOOM_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    threshold: roundTo(
      clampFinite(input.threshold, MIN_THRESHOLD, MAX_THRESHOLD, DEFAULT_THRESHOLD),
      3,
    ),
    radiusPx: Math.round(
      clampFinite(input.radiusPx, MIN_RADIUS_PX, MAX_RADIUS_PX, DEFAULT_RADIUS_PX),
    ),
    intensity: roundTo(clampFinite(input.intensity, 0, 1, 0), 3),
    halationRedShift: roundTo(clampFinite(input.halationRedShift, 0, 1, 0), 3),
    warmth: roundTo(clampFinite(input.warmth, -1, 1, 0), 3),
  });
}

export const FILM_HALATION_BLOOM_PRESETS: readonly FilmHalationBloomPreset[] = Object.freeze([
  Object.freeze({
    id: 'kodak-5219-halation' as const,
    label: 'Kodak 5219 Halation',
    description:
      'Classic 35mm motion-picture warm red-orange emulsion highlight scatter (threshold 72%, radius 6px, intensity 55%).',
    config: normalizeFilmHalationBloomConfig({
      enabled: true,
      mode: 'film-halation',
      threshold: 0.72,
      radiusPx: 6,
      intensity: 0.55,
      halationRedShift: 0.8,
      warmth: 0.35,
    }),
  }),
  Object.freeze({
    id: 'black-promist-14' as const,
    label: 'Black Pro-Mist 1/4',
    description:
      'Soft highlight diffusion halo with preserved shadow contrast (threshold 65%, radius 8px, intensity 42%).',
    config: normalizeFilmHalationBloomConfig({
      enabled: true,
      mode: 'pro-mist-diffusion',
      threshold: 0.65,
      radiusPx: 8,
      intensity: 0.42,
      halationRedShift: 0.2,
      warmth: 0.15,
    }),
  }),
  Object.freeze({
    id: 'anamorphic-streak-bloom' as const,
    label: 'Anamorphic Streak Bloom',
    description:
      'Wide horizontal specular glow inspired by vintage 2x anamorphic cinema lenses (threshold 78%, radius 10px, intensity 60%).',
    config: normalizeFilmHalationBloomConfig({
      enabled: true,
      mode: 'anamorphic-bloom',
      threshold: 0.78,
      radiusPx: 10,
      intensity: 0.6,
      halationRedShift: 0.25,
      warmth: -0.25,
    }),
  }),
  Object.freeze({
    id: 'dreamy-pastel-glow' as const,
    label: 'Dreamy Pastel Glow',
    description:
      'Gentle low-threshold optical bloom for ethereal pastel highlights and music-video softness (threshold 55%, radius 9px, intensity 48%).',
    config: normalizeFilmHalationBloomConfig({
      enabled: true,
      mode: 'neon-specular-glow',
      threshold: 0.55,
      radiusPx: 9,
      intensity: 0.48,
      halationRedShift: 0.3,
      warmth: 0.2,
    }),
  }),
]);

export const FILM_HALATION_BLOOM_PRESET_MAP: ReadonlyMap<string, FilmHalationBloomPreset> =
  new Map<string, FilmHalationBloomPreset>(
    FILM_HALATION_BLOOM_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`kodak-5219-halation`) for unknown or prototype keys.
 */
export function getFilmHalationBloomPresetById(id: string): FilmHalationBloomPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = FILM_HALATION_BLOOM_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return FILM_HALATION_BLOOM_PRESETS[0];
}

/**
 * Performs a deterministic 1D triangular-weighted blur along X into a destination buffer.
 */
function blurHorizontal(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  if (radius <= 0) {
    dst.set(src);
    return;
  }
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let weightSum = 0;
      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(width - 1, x + radius);
      for (let nx = xMin; nx <= xMax; nx += 1) {
        const w = radius + 1 - Math.abs(nx - x);
        sum += src[rowOffset + nx] * w;
        weightSum += w;
      }
      dst[rowOffset + x] = weightSum > 0 ? sum / weightSum : 0;
    }
  }
}

/**
 * Performs a deterministic 1D triangular-weighted blur along Y into a destination buffer.
 */
function blurVertical(
  src: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  if (radius <= 0) {
    dst.set(src);
    return;
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      let weightSum = 0;
      const yMin = Math.max(0, y - radius);
      const yMax = Math.min(height - 1, y + radius);
      for (let ny = yMin; ny <= yMax; ny += 1) {
        const w = radius + 1 - Math.abs(ny - y);
        sum += src[ny * width + x] * w;
        weightSum += w;
      }
      dst[y * width + x] = weightSum > 0 ? sum / weightSum : 0;
    }
  }
}

interface OpticalChannelGains {
  readonly rGain: number;
  readonly gGain: number;
  readonly bGain: number;
  readonly radiusX: number;
  readonly radiusY: number;
}

function computeOpticalChannelGains(norm: FilmHalationBloomConfig): OpticalChannelGains {
  const warmPositive = Math.max(0, norm.warmth);
  const warmNegative = Math.max(0, -norm.warmth);
  const warmR = 1 + warmPositive * 0.35 - warmNegative * 0.15;
  const warmG = 1 + norm.warmth * 0.06;
  const warmB = 1 + warmNegative * 0.35 - warmPositive * 0.25;

  const shift = norm.halationRedShift;

  switch (norm.mode) {
    case 'film-halation':
      return {
        rGain: (1.1 + shift * 1.15) * warmR,
        gGain: (0.78 + shift * 0.32) * warmG,
        bGain: Math.max(0.08, (0.65 - shift * 0.5) * warmB),
        radiusX: norm.radiusPx,
        radiusY: norm.radiusPx,
      };
    case 'anamorphic-bloom':
      return {
        rGain: (0.85 + shift * 0.6) * warmR,
        gGain: 1.0 * warmG,
        bGain: Math.max(0.15, (1.2 - shift * 0.25) * warmB),
        radiusX: Math.min(24, Math.max(2, Math.round(norm.radiusPx * 1.5))),
        radiusY: Math.max(1, Math.round(norm.radiusPx * 0.25)),
      };
    case 'pro-mist-diffusion':
      return {
        rGain: (1.0 + shift * 0.45) * warmR,
        gGain: (0.98 + shift * 0.12) * warmG,
        bGain: Math.max(0.2, (0.95 - shift * 0.22) * warmB),
        radiusX: norm.radiusPx,
        radiusY: norm.radiusPx,
      };
    case 'neon-specular-glow':
      return {
        rGain: (1.15 + shift * 0.5) * warmR,
        gGain: (1.05 + shift * 0.15) * warmG,
        bGain: Math.max(0.2, (1.12 - shift * 0.2) * warmB),
        radiusX: norm.radiusPx,
        radiusY: norm.radiusPx,
      };
  }
}

/**
 * Applies Film Halation, Bloom & Optical Glow to an RGBA pixel buffer without mutating
 * the caller's buffer. Alpha is preserved verbatim.
 */
export function applyFilmHalationBloomToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<FilmHalationBloomConfig> | null | undefined,
): Uint8ClampedArray {
  if (!rgba || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const exactCopy = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return exactCopy;
  }

  const norm = normalizeFilmHalationBloomConfig(config);
  if (!norm.enabled || norm.intensity <= 0) {
    return exactCopy;
  }

  const totalPixels = width * height;
  const pixelBytes = totalPixels * 4;
  const brightR = new Float32Array(totalPixels);
  const brightG = new Float32Array(totalPixels);
  const brightB = new Float32Array(totalPixels);

  const threshold = norm.threshold;
  const invSpan = 1 / Math.max(0.001, 1 - threshold);
  let hasHighlight = false;

  for (let p = 0; p < totalPixels; p += 1) {
    const i = p * 4;
    const rN = rgba[i] / 255;
    const gN = rgba[i + 1] / 255;
    const bN = rgba[i + 2] / 255;
    const luma = 0.2126 * rN + 0.7152 * gN + 0.0722 * bN;

    if (luma > threshold) {
      hasHighlight = true;
      const excess = Math.min(1, (luma - threshold) * invSpan);
      brightR[p] = rN * excess;
      brightG[p] = gN * excess;
      brightB[p] = bN * excess;
    }
  }

  if (!hasHighlight) {
    return exactCopy;
  }

  const gains = computeOpticalChannelGains(norm);
  const temp = new Float32Array(totalPixels);
  const blurR = new Float32Array(totalPixels);
  const blurG = new Float32Array(totalPixels);
  const blurB = new Float32Array(totalPixels);

  blurHorizontal(brightR, temp, width, height, gains.radiusX);
  blurVertical(temp, blurR, width, height, gains.radiusY);

  blurHorizontal(brightG, temp, width, height, gains.radiusX);
  blurVertical(temp, blurG, width, height, gains.radiusY);

  blurHorizontal(brightB, temp, width, height, gains.radiusX);
  blurVertical(temp, blurB, width, height, gains.radiusY);

  const out = new Uint8ClampedArray(rgba.length);
  if (rgba.length > pixelBytes) {
    out.set(rgba.subarray(pixelBytes), pixelBytes);
  }

  // Amplify blurred highlight scatter so specular halos visibly bloom into dark neighbors
  const scatterScale = norm.intensity * 1.85;

  for (let p = 0; p < totalPixels; p += 1) {
    const i = p * 4;
    const origR = rgba[i];
    const origG = rgba[i + 1];
    const origB = rgba[i + 2];

    const glowR = Math.min(1, blurR[p] * gains.rGain * scatterScale);
    const glowG = Math.min(1, blurG[p] * gains.gGain * scatterScale);
    const glowB = Math.min(1, blurB[p] * gains.bGain * scatterScale);

    // Screen-like optical composite preserves highlights cleanly while blooming into neighbors
    out[i] = clampByte(origR + (255 - origR) * glowR);
    out[i + 1] = clampByte(origG + (255 - origG) * glowG);
    out[i + 2] = clampByte(origB + (255 - origB) * glowB);
    // Preserve alpha verbatim
    out[i + 3] = rgba[i + 3];
  }

  return out;
}

/**
 * Returns a concise human-readable summary of the active Film Halation, Bloom & Optical Glow config.
 */
export function summarizeFilmHalationBloomConfig(
  config: Partial<FilmHalationBloomConfig> | null | undefined,
): string {
  const norm = normalizeFilmHalationBloomConfig(config);
  if (!norm.enabled || norm.intensity <= 0) {
    return 'Bypass (no optical bloom)';
  }

  let modeLabel: string;
  switch (norm.mode) {
    case 'film-halation':
      modeLabel = 'Film Halation';
      break;
    case 'anamorphic-bloom':
      modeLabel = 'Anamorphic Bloom';
      break;
    case 'pro-mist-diffusion':
      modeLabel = 'Pro-Mist Diffusion';
      break;
    case 'neon-specular-glow':
      modeLabel = 'Neon Specular Glow';
      break;
  }

  const intensityPct = Math.round(norm.intensity * 100);
  const thresholdPct = Math.round(norm.threshold * 100);
  const redShiftPct = Math.round(norm.halationRedShift * 100);

  return `${modeLabel} · ${intensityPct}% · Thresh ${thresholdPct}% · R${norm.radiusPx}px · Red ${redShiftPct}%`;
}

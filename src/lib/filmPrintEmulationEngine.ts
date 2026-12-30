/**
 * Pure, zero-dependency, deeply frozen Video Split-Toning, Film Print Emulation
 * (2383 / 3513 LUT Curve) & Soft-Knee Highlight Roll-Off Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Print stock and preset lookups use `ReadonlyMap` and typed `switch` statements.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` / `Uint8Array` buffers are never mutated.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type FilmPrintStock =
  | 'kodak-2383-d65'
  | 'kodak-2383-d55'
  | 'fuji-3513'
  | 'clean-rec709';

export type FilmPrintPresetId =
  | 'kodak-2383-teal-amber'
  | 'fuji-3513-emerald-warm'
  | 'bleach-bypass-silver'
  | 'clean-rec709-rolloff';

export interface FilmPrintEmulationConfig {
  readonly enabled: boolean;
  readonly printStock: FilmPrintStock;
  /** S-curve toe/shoulder steepness (`0..100`). */
  readonly contrastS: number;
  /** Soft-knee highlight compression preserving skin/sky detail (`0..100`). */
  readonly highlightRollOff: number;
  /** Shadow split-tone hue in degrees (`0..360`). */
  readonly shadowTintHue: number;
  /** Shadow split-tone intensity (`0..100`). */
  readonly shadowTintAmount: number;
  /** Highlight split-tone hue in degrees (`0..360`). */
  readonly highlightTintHue: number;
  /** Highlight split-tone intensity (`0..100`). */
  readonly highlightTintAmount: number;
  /** Pivot balance between shadows and highlights (`-100..100`). */
  readonly splitBalance: number;
  /** Subtractive print saturation density (`0..100`). */
  readonly subtractiveDensity: number;
}

export interface FilmPrintPreset {
  readonly id: FilmPrintPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<FilmPrintEmulationConfig>;
}

interface PrintStockProfile {
  readonly contrastBoost: number;
  readonly kneeStart: number;
  readonly redGain: number;
  readonly greenGain: number;
  readonly blueGain: number;
}

export const DEFAULT_FILM_PRINT_PRESET_ID: FilmPrintPresetId = 'clean-rec709-rolloff';

const PRINT_STOCK_LABELS: ReadonlyMap<FilmPrintStock, string> = new Map<FilmPrintStock, string>([
  ['kodak-2383-d65', 'Kodak 2383 (D65)'],
  ['kodak-2383-d55', 'Kodak 2383 (D55)'],
  ['fuji-3513', 'Fuji 3513'],
  ['clean-rec709', 'Clean Rec.709'],
]);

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

function sanitizePrintStock(value: unknown): FilmPrintStock {
  if (typeof value !== 'string') {
    return 'clean-rec709';
  }
  const candidate = value as FilmPrintStock;
  return PRINT_STOCK_LABELS.has(candidate) ? candidate : 'clean-rec709';
}

function getPrintStockProfile(stock: FilmPrintStock): PrintStockProfile {
  switch (stock) {
    case 'kodak-2383-d65':
      return {
        contrastBoost: 1.08,
        kneeStart: 0.72,
        redGain: 1.02,
        greenGain: 1.0,
        blueGain: 0.98,
      };
    case 'kodak-2383-d55':
      return {
        contrastBoost: 1.12,
        kneeStart: 0.7,
        redGain: 1.04,
        greenGain: 1.01,
        blueGain: 0.94,
      };
    case 'fuji-3513':
      return {
        contrastBoost: 1.04,
        kneeStart: 0.74,
        redGain: 0.99,
        greenGain: 1.03,
        blueGain: 0.99,
      };
    case 'clean-rec709':
    default:
      return {
        contrastBoost: 1.0,
        kneeStart: 0.78,
        redGain: 1.0,
        greenGain: 1.0,
        blueGain: 1.0,
      };
  }
}

function freezeConfig(config: FilmPrintEmulationConfig): Readonly<FilmPrintEmulationConfig> {
  return Object.freeze({
    enabled: config.enabled,
    printStock: config.printStock,
    contrastS: config.contrastS,
    highlightRollOff: config.highlightRollOff,
    shadowTintHue: config.shadowTintHue,
    shadowTintAmount: config.shadowTintAmount,
    highlightTintHue: config.highlightTintHue,
    highlightTintAmount: config.highlightTintAmount,
    splitBalance: config.splitBalance,
    subtractiveDensity: config.subtractiveDensity,
  });
}

const BYPASS_FILM_PRINT_CONFIG: Readonly<FilmPrintEmulationConfig> = freezeConfig({
  enabled: false,
  printStock: 'clean-rec709',
  contrastS: 0,
  highlightRollOff: 0,
  shadowTintHue: 200,
  shadowTintAmount: 0,
  highlightTintHue: 40,
  highlightTintAmount: 0,
  splitBalance: 0,
  subtractiveDensity: 0,
});

export function createBypassFilmPrintConfig(): Readonly<FilmPrintEmulationConfig> {
  return BYPASS_FILM_PRINT_CONFIG;
}

export function normalizeFilmPrintConfig(
  config?: Partial<FilmPrintEmulationConfig> | null,
): Readonly<FilmPrintEmulationConfig> {
  if (!config || typeof config !== 'object') {
    return BYPASS_FILM_PRINT_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(config.enabled),
    printStock: sanitizePrintStock(config.printStock),
    contrastS: roundTo(clampFinite(config.contrastS, 0, 100, 0), 2),
    highlightRollOff: roundTo(clampFinite(config.highlightRollOff, 0, 100, 0), 2),
    shadowTintHue: roundTo(clampFinite(config.shadowTintHue, 0, 360, 200), 1),
    shadowTintAmount: roundTo(clampFinite(config.shadowTintAmount, 0, 100, 0), 2),
    highlightTintHue: roundTo(clampFinite(config.highlightTintHue, 0, 360, 40), 1),
    highlightTintAmount: roundTo(clampFinite(config.highlightTintAmount, 0, 100, 0), 2),
    splitBalance: roundTo(clampFinite(config.splitBalance, -100, 100, 0), 2),
    subtractiveDensity: roundTo(clampFinite(config.subtractiveDensity, 0, 100, 0), 2),
  });
}

export const FILM_PRINT_PRESETS: readonly FilmPrintPreset[] = Object.freeze([
  Object.freeze({
    id: 'kodak-2383-teal-amber' as const,
    label: 'Kodak 2383 Teal & Amber',
    shortLabel: '2383 Teal/Amber',
    description:
      'Classic 35mm Kodak 2383 D65 print curve with cool teal shadows, warm amber highlights, and soft highlight roll-off.',
    config: normalizeFilmPrintConfig({
      enabled: true,
      printStock: 'kodak-2383-d65',
      contrastS: 62,
      highlightRollOff: 58,
      shadowTintHue: 195,
      shadowTintAmount: 34,
      highlightTintHue: 38,
      highlightTintAmount: 28,
      splitBalance: 0,
      subtractiveDensity: 42,
    }),
  }),
  Object.freeze({
    id: 'fuji-3513-emerald-warm' as const,
    label: 'Fuji 3513 Emerald & Warm',
    shortLabel: '3513 Emerald',
    description:
      'Fuji 3513 cinema print emulation with lush emerald shadow tones, golden skin-preserving highlights, and rich print density.',
    config: normalizeFilmPrintConfig({
      enabled: true,
      printStock: 'fuji-3513',
      contrastS: 54,
      highlightRollOff: 64,
      shadowTintHue: 165,
      shadowTintAmount: 28,
      highlightTintHue: 42,
      highlightTintAmount: 24,
      splitBalance: -10,
      subtractiveDensity: 38,
    }),
  }),
  Object.freeze({
    id: 'bleach-bypass-silver' as const,
    label: 'Bleach Bypass Silver',
    shortLabel: 'Bleach Bypass',
    description:
      'High-contrast Kodak 2383 D55 silver-retention print look with deep toe contrast, compressed highlights, and cool metallic shadows.',
    config: normalizeFilmPrintConfig({
      enabled: true,
      printStock: 'kodak-2383-d55',
      contrastS: 82,
      highlightRollOff: 70,
      shadowTintHue: 215,
      shadowTintAmount: 20,
      highlightTintHue: 48,
      highlightTintAmount: 12,
      splitBalance: 15,
      subtractiveDensity: 65,
    }),
  }),
  Object.freeze({
    id: 'clean-rec709-rolloff' as const,
    label: 'Clean Rec.709 Roll-Off',
    shortLabel: 'Rec.709 Roll-Off',
    description:
      'Neutral Rec.709 tone curve with gentle highlight soft-knee compression to protect bright skies and skin speculars.',
    config: normalizeFilmPrintConfig({
      enabled: true,
      printStock: 'clean-rec709',
      contrastS: 14,
      highlightRollOff: 40,
      shadowTintHue: 200,
      shadowTintAmount: 0,
      highlightTintHue: 40,
      highlightTintAmount: 0,
      splitBalance: 0,
      subtractiveDensity: 8,
    }),
  }),
]);

export const FILM_PRINT_PRESET_MAP: ReadonlyMap<FilmPrintPresetId, FilmPrintPreset> = new Map(
  FILM_PRINT_PRESETS.map((preset) => [preset.id, preset]),
);

export function getFilmPrintPresetById(id: string | null | undefined): FilmPrintPreset {
  if (typeof id === 'string') {
    const match = FILM_PRINT_PRESET_MAP.get(id as FilmPrintPresetId);
    if (match) {
      return match;
    }
  }
  return FILM_PRINT_PRESET_MAP.get(DEFAULT_FILM_PRINT_PRESET_ID) ?? FILM_PRINT_PRESETS[3];
}

/**
 * Evaluates the monotonic Film Print S-curve + C1-continuous soft-knee highlight roll-off
 * for a normalized luminance value `luma01` in `[0, 1]`.
 *
 * Guarantees:
 * - Returns exact clamped identity when `config.enabled === false`.
 * - Strictly monotonic non-decreasing across `[0, 1]`.
 * - Output is always finite and clamped to `[0, 1]`.
 */
export function evaluatePrintToneCurve(
  luma01: number,
  config: FilmPrintEmulationConfig,
): number {
  const x = clampFinite(luma01, 0, 1, 0);
  const cfg = normalizeFilmPrintConfig(config);
  if (!cfg.enabled) {
    return x;
  }

  const profile = getPrintStockProfile(cfg.printStock);

  // 1. Monotonic normalized hyperbolic-tangent S-curve preserving 0 -> 0 and 1 -> 1.
  let y = x;
  if (cfg.contrastS > 0) {
    const steepness = (cfg.contrastS / 100) * 2.2 * profile.contrastBoost;
    const halfSpan = Math.tanh(steepness * 0.5);
    if (halfSpan > 1e-6) {
      y = (Math.tanh(steepness * (x - 0.5)) / halfSpan + 1) * 0.5;
    }
  }

  // 2. C1-continuous soft-knee highlight roll-off above knee threshold.
  if (cfg.highlightRollOff > 0) {
    const rollNorm = cfg.highlightRollOff / 100;
    const knee = Math.max(0.45, Math.min(0.85, profile.kneeStart - rollNorm * 0.22));
    if (y > knee) {
      const headroom = Math.max(1e-5, 1 - knee);
      const d = (y - knee) / headroom;
      const strength = rollNorm * 0.9;
      const compressed = d / (1 + strength * d);
      y = knee + headroom * compressed;
    }
  }

  return clampFinite(y, 0, 1, x);
}

/**
 * Converts a hue angle in degrees `[0, 360]` to a zero-centered RGB tint offset vector
 * in `[-0.5, 0.5]` without dynamic array/object indexing.
 */
function hueToCenteredRgb(hueDeg: number): readonly [number, number, number] {
  const normalized = ((hueDeg % 360) + 360) % 360;
  const sector = Math.floor(normalized / 60);
  const frac = normalized / 60 - sector;
  let r = 0;
  let g = 0;
  let b = 0;

  switch (sector) {
    case 0:
      r = 1;
      g = frac;
      b = 0;
      break;
    case 1:
      r = 1 - frac;
      g = 1;
      b = 0;
      break;
    case 2:
      r = 0;
      g = 1;
      b = frac;
      break;
    case 3:
      r = 0;
      g = 1 - frac;
      b = 1;
      break;
    case 4:
      r = frac;
      g = 0;
      b = 1;
      break;
    case 5:
    default:
      r = 1;
      g = 0;
      b = 1 - frac;
      break;
  }

  return [r - 0.5, g - 0.5, b - 0.5];
}

/**
 * Applies Film Print 2383 / 3513 tone curve, soft-knee highlight roll-off,
 * shadow/highlight split-toning, and subtractive color density to an RGBA pixel buffer.
 *
 * Guarantees:
 * - Never mutates the caller's `rgba` buffer; always returns a newly allocated `Uint8ClampedArray`.
 * - Preserves alpha channel values byte-for-byte.
 * - Returns an exact copy when `config.enabled === false`.
 */
export function applyFilmPrintEmulationToRgba(
  rgba: Uint8ClampedArray,
  config: FilmPrintEmulationConfig,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const cfg = normalizeFilmPrintConfig(config);

  if (!cfg.enabled || rgba.length === 0) {
    out.set(rgba);
    return out;
  }

  const profile = getPrintStockProfile(cfg.printStock);
  const [shadowR, shadowG, shadowB] = hueToCenteredRgb(cfg.shadowTintHue);
  const [hiR, hiG, hiB] = hueToCenteredRgb(cfg.highlightTintHue);
  const shadowScale = (cfg.shadowTintAmount / 100) * 0.36;
  const hiScale = (cfg.highlightTintAmount / 100) * 0.36;
  const pivot = 0.5 + (cfg.splitBalance / 100) * 0.25;
  const invShadowSpan = 1 / Math.max(0.05, pivot);
  const invHiSpan = 1 / Math.max(0.05, 1 - pivot);
  const densityNorm = cfg.subtractiveDensity / 100;

  // Precompute 256-entry tone curve LUT for fast, deterministic evaluation.
  const curveLut = new Float32Array(256);
  for (let i = 0; i < 256; i += 1) {
    curveLut[i] = evaluatePrintToneCurve(i / 255, cfg);
  }

  const pixelEnd = rgba.length - (rgba.length % 4);
  for (let i = 0; i < pixelEnd; i += 4) {
    const r0 = curveLut[rgba[i]] * profile.redGain;
    const g0 = curveLut[rgba[i + 1]] * profile.greenGain;
    const b0 = curveLut[rgba[i + 2]] * profile.blueGain;

    const luma = Math.max(0, Math.min(1, 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0));

    // Smooth shadow & highlight split-toning weights around pivot.
    const rawShadow = luma < pivot ? (pivot - luma) * invShadowSpan : 0;
    const rawHi = luma > pivot ? (luma - pivot) * invHiSpan : 0;
    const wShadow = rawShadow * rawShadow * shadowScale;
    const wHi = rawHi * rawHi * hiScale;

    let r1 = Math.max(0, Math.min(1, r0 + shadowR * wShadow + hiR * wHi));
    let g1 = Math.max(0, Math.min(1, g0 + shadowG * wShadow + hiG * wHi));
    let b1 = Math.max(0, Math.min(1, b0 + shadowB * wShadow + hiB * wHi));

    // Subtractive film print density: deepens saturated colors while preserving neutrals.
    if (densityNorm > 0) {
      const maxC = Math.max(r1, g1, b1);
      const minC = Math.min(r1, g1, b1);
      const chroma = maxC - minC;
      const y1 = 0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1;
      const satBoost = 1 + densityNorm * 0.32;
      const densityDarken = 1 - densityNorm * 0.24 * chroma;
      r1 = Math.max(0, Math.min(1, (y1 + (r1 - y1) * satBoost) * densityDarken));
      g1 = Math.max(0, Math.min(1, (y1 + (g1 - y1) * satBoost) * densityDarken));
      b1 = Math.max(0, Math.min(1, (y1 + (b1 - y1) * satBoost) * densityDarken));
    }

    out[i] = Math.round(r1 * 255);
    out[i + 1] = Math.round(g1 * 255);
    out[i + 2] = Math.round(b1 * 255);
    out[i + 3] = rgba[i + 3];
  }

  for (let i = pixelEnd; i < rgba.length; i += 1) {
    out[i] = rgba[i];
  }

  return out;
}

/**
 * Produces a concise, screen-reader-friendly live status readout for the current
 * Film Print Emulation & Split-Toning configuration.
 */
export function summarizeFilmPrintConfig(config: FilmPrintEmulationConfig): string {
  const cfg = normalizeFilmPrintConfig(config);
  if (!cfg.enabled) {
    return 'Film Print: Bypass (Rec.709 Identity)';
  }
  const stockLabel = PRINT_STOCK_LABELS.get(cfg.printStock) ?? 'Clean Rec.709';
  const splitLabel =
    cfg.shadowTintAmount > 0 || cfg.highlightTintAmount > 0
      ? `Split ${Math.round(cfg.shadowTintHue)}°/${Math.round(cfg.highlightTintHue)}°`
      : 'Split Neutral';
  return `Film Print: ${stockLabel} · S-Curve ${Math.round(cfg.contrastS)}% · Roll-Off ${Math.round(cfg.highlightRollOff)}% · Density ${Math.round(cfg.subtractiveDensity)}% · ${splitLabel}`;
}

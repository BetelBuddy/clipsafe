/**
 * Pure, deterministic, zero-dependency, deeply frozen Broadcast Legalizer,
 * Safe Area Guides & Gamut Limiter Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Standard validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets, normalized configs, safe-area rects, and audit stats are deeply frozen (`Object.freeze`).
 */

export type BroadcastStandard =
  | 'rec709-limited'
  | 'rec709-full'
  | 'ebu-r103'
  | 'bt2020-sdr';

export type BroadcastLegalizerPresetId =
  | 'rec709-broadcast-16-235'
  | 'ebu-r103-strict'
  | 'web-srgb-soft-knee'
  | 'hdr-bt2020-sdr-guard';

export interface BroadcastLegalizerConfig {
  readonly enabled: boolean;
  readonly standard: BroadcastStandard;
  /** Soft-knee roll-off strength near gamut ceiling/floor (`0..1`). */
  readonly kneeSoftness: number;
  /** Maximum chroma saturation allowance relative to standard gamut (`0..1`). */
  readonly chromaLimit: number;
  /** Action-safe guide percentage of frame dimensions (`75..100`). */
  readonly actionSafePct: number;
  /** Title-safe guide percentage of frame dimensions (`60..98`, clamped `<= actionSafePct`). */
  readonly titleSafePct: number;
}

export interface BroadcastLegalizerPreset {
  readonly id: BroadcastLegalizerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<BroadcastLegalizerConfig>;
}

export interface SafeAreaRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly insetX: number;
  readonly insetY: number;
  readonly pct: number;
}

export interface SafeAreaRects {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly actionSafe: Readonly<SafeAreaRect>;
  readonly titleSafe: Readonly<SafeAreaRect>;
}

export interface BroadcastLegalizerAuditStats {
  readonly totalPixels: number;
  readonly clippedLumaPixels: number;
  readonly clippedLumaPct: number;
  readonly clippedChromaPixels: number;
  readonly clippedChromaPct: number;
  readonly outOfGamutPixels: number;
  readonly outOfGamutPct: number;
}

export interface BroadcastLegalizerResult {
  readonly rgba: Uint8ClampedArray;
  readonly stats: Readonly<BroadcastLegalizerAuditStats>;
}

interface StandardSpec {
  readonly minLuma: number;
  readonly maxLuma: number;
  readonly minRgb: number;
  readonly maxRgb: number;
  readonly kr: number;
  readonly kg: number;
  readonly kb: number;
  readonly baseChromaRadius: number;
}

const DEFAULT_ACTION_SAFE_PCT = 90;
const DEFAULT_TITLE_SAFE_PCT = 80;
const MIN_ACTION_SAFE_PCT = 75;
const MAX_ACTION_SAFE_PCT = 100;
const MIN_TITLE_SAFE_PCT = 60;
const MAX_TITLE_SAFE_PCT = 98;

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

function clampByteRange(value: number, min: number, max: number): number {
  if (value <= min) return min;
  if (value >= max) return max;
  return Math.round(value);
}

function normalizeStandard(value: unknown): BroadcastStandard {
  switch (value) {
    case 'rec709-limited':
      return 'rec709-limited';
    case 'rec709-full':
      return 'rec709-full';
    case 'ebu-r103':
      return 'ebu-r103';
    case 'bt2020-sdr':
      return 'bt2020-sdr';
    default:
      return 'rec709-limited';
  }
}

function getStandardSpec(standard: BroadcastStandard): StandardSpec {
  switch (standard) {
    case 'rec709-limited':
      return {
        minLuma: 16,
        maxLuma: 235,
        minRgb: 16,
        maxRgb: 235,
        kr: 0.2126,
        kg: 0.7152,
        kb: 0.0722,
        baseChromaRadius: 112,
      };
    case 'ebu-r103':
      return {
        minLuma: 16,
        maxLuma: 235,
        minRgb: 16,
        maxRgb: 235,
        kr: 0.2126,
        kg: 0.7152,
        kb: 0.0722,
        baseChromaRadius: 102,
      };
    case 'rec709-full':
      return {
        minLuma: 0,
        maxLuma: 255,
        minRgb: 0,
        maxRgb: 255,
        kr: 0.2126,
        kg: 0.7152,
        kb: 0.0722,
        baseChromaRadius: 120,
      };
    case 'bt2020-sdr':
      return {
        minLuma: 16,
        maxLuma: 235,
        minRgb: 16,
        maxRgb: 235,
        kr: 0.2627,
        kg: 0.678,
        kb: 0.0593,
        baseChromaRadius: 96,
      };
  }
}

function freezeConfig(config: BroadcastLegalizerConfig): Readonly<BroadcastLegalizerConfig> {
  return Object.freeze({
    enabled: config.enabled,
    standard: config.standard,
    kneeSoftness: config.kneeSoftness,
    chromaLimit: config.chromaLimit,
    actionSafePct: config.actionSafePct,
    titleSafePct: config.titleSafePct,
  });
}

function freezeStats(stats: BroadcastLegalizerAuditStats): Readonly<BroadcastLegalizerAuditStats> {
  return Object.freeze({
    totalPixels: stats.totalPixels,
    clippedLumaPixels: stats.clippedLumaPixels,
    clippedLumaPct: stats.clippedLumaPct,
    clippedChromaPixels: stats.clippedChromaPixels,
    clippedChromaPct: stats.clippedChromaPct,
    outOfGamutPixels: stats.outOfGamutPixels,
    outOfGamutPct: stats.outOfGamutPct,
  });
}

function buildZeroStats(totalPixels: number): Readonly<BroadcastLegalizerAuditStats> {
  return freezeStats({
    totalPixels,
    clippedLumaPixels: 0,
    clippedLumaPct: 0,
    clippedChromaPixels: 0,
    clippedChromaPct: 0,
    outOfGamutPixels: 0,
    outOfGamutPct: 0,
  });
}

const BYPASS_BROADCAST_LEGALIZER_CONFIG: Readonly<BroadcastLegalizerConfig> = freezeConfig({
  enabled: false,
  standard: 'rec709-limited',
  kneeSoftness: 0,
  chromaLimit: 1,
  actionSafePct: DEFAULT_ACTION_SAFE_PCT,
  titleSafePct: DEFAULT_TITLE_SAFE_PCT,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`).
 */
export function createBypassBroadcastLegalizerConfig(): Readonly<BroadcastLegalizerConfig> {
  return BYPASS_BROADCAST_LEGALIZER_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `BroadcastLegalizerConfig`.
 */
export function normalizeBroadcastLegalizerConfig(
  input: Partial<BroadcastLegalizerConfig> | null | undefined,
): Readonly<BroadcastLegalizerConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_BROADCAST_LEGALIZER_CONFIG;
  }

  const actionSafePct = roundTo(
    clampFinite(
      input.actionSafePct,
      MIN_ACTION_SAFE_PCT,
      MAX_ACTION_SAFE_PCT,
      DEFAULT_ACTION_SAFE_PCT,
    ),
    1,
  );
  const rawTitleSafePct = roundTo(
    clampFinite(
      input.titleSafePct,
      MIN_TITLE_SAFE_PCT,
      MAX_TITLE_SAFE_PCT,
      DEFAULT_TITLE_SAFE_PCT,
    ),
    1,
  );
  const titleSafePct = Math.min(rawTitleSafePct, actionSafePct);

  return freezeConfig({
    enabled: Boolean(input.enabled),
    standard: normalizeStandard(input.standard),
    kneeSoftness: roundTo(clampFinite(input.kneeSoftness, 0, 1, 0), 3),
    chromaLimit: roundTo(clampFinite(input.chromaLimit, 0, 1, 1), 3),
    actionSafePct,
    titleSafePct,
  });
}

export const BROADCAST_LEGALIZER_PRESETS: readonly BroadcastLegalizerPreset[] = Object.freeze([
  Object.freeze({
    id: 'rec709-broadcast-16-235' as const,
    label: 'Rec.709 Broadcast 16–235',
    description:
      'Standard HDTV Rec.709 limited-range legalizer (16–235) with 25% soft-knee roll-off, 90% chroma cap, and 90%/80% safe guides.',
    config: normalizeBroadcastLegalizerConfig({
      enabled: true,
      standard: 'rec709-limited',
      kneeSoftness: 0.25,
      chromaLimit: 0.9,
      actionSafePct: 90,
      titleSafePct: 80,
    }),
  }),
  Object.freeze({
    id: 'ebu-r103-strict' as const,
    label: 'EBU R103 Strict',
    description:
      'Strict European Broadcast Union R103 gamut limiter (16–235) with tight 15% knee, 85% chroma ceiling, and 93%/86% EBU safe guides.',
    config: normalizeBroadcastLegalizerConfig({
      enabled: true,
      standard: 'ebu-r103',
      kneeSoftness: 0.15,
      chromaLimit: 0.85,
      actionSafePct: 93,
      titleSafePct: 86,
    }),
  }),
  Object.freeze({
    id: 'web-srgb-soft-knee' as const,
    label: 'Web sRGB Soft Knee',
    description:
      'Full-range 0–255 Rec.709/sRGB web delivery guard with smooth 45% highlight/shadow knee roll-off and 95% chroma limit.',
    config: normalizeBroadcastLegalizerConfig({
      enabled: true,
      standard: 'rec709-full',
      kneeSoftness: 0.45,
      chromaLimit: 0.95,
      actionSafePct: 92,
      titleSafePct: 84,
    }),
  }),
  Object.freeze({
    id: 'hdr-bt2020-sdr-guard' as const,
    label: 'BT.2020 SDR Guard',
    description:
      'Wide-gamut BT.2020 to SDR broadcast guard with 35% knee compression and 80% chroma gamut protection.',
    config: normalizeBroadcastLegalizerConfig({
      enabled: true,
      standard: 'bt2020-sdr',
      kneeSoftness: 0.35,
      chromaLimit: 0.8,
      actionSafePct: 90,
      titleSafePct: 80,
    }),
  }),
]);

export const BROADCAST_LEGALIZER_PRESET_MAP: ReadonlyMap<string, BroadcastLegalizerPreset> =
  new Map<string, BroadcastLegalizerPreset>(
    BROADCAST_LEGALIZER_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`rec709-broadcast-16-235`) for unknown or prototype keys.
 */
export function getBroadcastLegalizerPresetById(id: string): BroadcastLegalizerPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = BROADCAST_LEGALIZER_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return BROADCAST_LEGALIZER_PRESETS[0];
}

function buildSafeRect(frameWidth: number, frameHeight: number, pct: number): Readonly<SafeAreaRect> {
  if (frameWidth <= 0 || frameHeight <= 0) {
    return Object.freeze({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      insetX: 0,
      insetY: 0,
      pct,
    });
  }

  const ratio = pct / 100;
  const width = roundTo(frameWidth * ratio, 2);
  const height = roundTo(frameHeight * ratio, 2);
  const insetX = roundTo((frameWidth - width) * 0.5, 2);
  const insetY = roundTo((frameHeight - height) * 0.5, 2);

  return Object.freeze({
    x: insetX,
    y: insetY,
    width,
    height,
    insetX,
    insetY,
    pct,
  });
}

/**
 * Computes deeply frozen Action-Safe and Title-Safe rectangle geometry for any frame dimensions.
 */
export function computeSafeAreaRects(
  width: number,
  height: number,
  config: Partial<BroadcastLegalizerConfig> | null | undefined,
): Readonly<SafeAreaRects> {
  const safeW =
    typeof width === 'number' && Number.isFinite(width) && width > 0 ? roundTo(width, 2) : 0;
  const safeH =
    typeof height === 'number' && Number.isFinite(height) && height > 0 ? roundTo(height, 2) : 0;
  const norm = normalizeBroadcastLegalizerConfig(config);

  return Object.freeze({
    frameWidth: safeW,
    frameHeight: safeH,
    actionSafe: buildSafeRect(safeW, safeH, norm.actionSafePct),
    titleSafe: buildSafeRect(safeW, safeH, norm.titleSafePct),
  });
}

/**
 * Smoothly rolls off a scalar signal into `[minVal, maxVal]` using a hyperbolic soft-knee region.
 */
function applySoftKneeScalar(
  value: number,
  minVal: number,
  maxVal: number,
  kneeSoftness: number,
): number {
  if (kneeSoftness <= 0) {
    if (value < minVal) return minVal;
    if (value > maxVal) return maxVal;
    return value;
  }

  const span = Math.max(1, maxVal - minVal);
  const kneeWidth = span * 0.12 * kneeSoftness;
  const highStart = maxVal - kneeWidth;
  const lowEnd = minVal + kneeWidth;

  if (value > highStart && kneeWidth > 0) {
    const excess = value - highStart;
    const compressed = highStart + (kneeWidth * excess) / (kneeWidth + excess);
    return Math.min(maxVal, compressed);
  }
  if (value < lowEnd && kneeWidth > 0) {
    const deficit = lowEnd - value;
    const compressed = lowEnd - (kneeWidth * deficit) / (kneeWidth + deficit);
    return Math.max(minVal, compressed);
  }
  return value;
}

/**
 * Analyzes out-of-gamut luma/chroma excursions and legalizes an RGBA pixel buffer
 * without mutating the caller's buffer. Alpha is preserved verbatim.
 */
export function analyzeAndLegalizeRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<BroadcastLegalizerConfig> | null | undefined,
): Readonly<BroadcastLegalizerResult> {
  if (!rgba || rgba.length === 0) {
    return Object.freeze({
      rgba: new Uint8ClampedArray(0),
      stats: buildZeroStats(0),
    });
  }

  const exactCopy = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return Object.freeze({
      rgba: exactCopy,
      stats: buildZeroStats(0),
    });
  }

  const totalPixels = width * height;
  const norm = normalizeBroadcastLegalizerConfig(config);
  if (!norm.enabled) {
    return Object.freeze({
      rgba: exactCopy,
      stats: buildZeroStats(totalPixels),
    });
  }

  const spec = getStandardSpec(norm.standard);
  const maxChroma = Math.max(0, spec.baseChromaRadius * norm.chromaLimit);
  const out = new Uint8ClampedArray(rgba.length);
  const pixelBytes = totalPixels * 4;
  if (rgba.length > pixelBytes) {
    out.set(rgba.subarray(pixelBytes), pixelBytes);
  }

  let clippedLumaPixels = 0;
  let clippedChromaPixels = 0;
  let outOfGamutPixels = 0;

  for (let i = 0; i < pixelBytes; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const y = spec.kr * r + spec.kg * g + spec.kb * b;
    const lumaViolated =
      y < spec.minLuma ||
      y > spec.maxLuma ||
      r < spec.minRgb ||
      r > spec.maxRgb ||
      g < spec.minRgb ||
      g > spec.maxRgb ||
      b < spec.minRgb ||
      b > spec.maxRgb;

    const dR = r - y;
    const dG = g - y;
    const dB = b - y;
    const chromaMag = Math.max(Math.abs(dR), Math.abs(dG), Math.abs(dB));
    const chromaViolated = chromaMag > maxChroma + 1e-6;

    if (lumaViolated) {
      clippedLumaPixels += 1;
    }
    if (chromaViolated) {
      clippedChromaPixels += 1;
    }
    if (lumaViolated || chromaViolated) {
      outOfGamutPixels += 1;
    }

    const legalY = applySoftKneeScalar(y, spec.minLuma, spec.maxLuma, norm.kneeSoftness);

    let chromaScale = 1;
    if (chromaMag > 0) {
      if (maxChroma <= 0) {
        chromaScale = 0;
      } else if (norm.kneeSoftness > 0) {
        const kneeStart = maxChroma * (1 - 0.25 * norm.kneeSoftness);
        if (chromaMag > kneeStart) {
          const targetMag = applySoftKneeScalar(chromaMag, 0, maxChroma, norm.kneeSoftness);
          chromaScale = Math.min(1, targetMag / chromaMag);
        }
      } else if (chromaMag > maxChroma) {
        chromaScale = maxChroma / chromaMag;
      }
    }

    const rScaled = legalY + dR * chromaScale;
    const gScaled = legalY + dG * chromaScale;
    const bScaled = legalY + dB * chromaScale;

    const rSoft = applySoftKneeScalar(rScaled, spec.minRgb, spec.maxRgb, norm.kneeSoftness);
    const gSoft = applySoftKneeScalar(gScaled, spec.minRgb, spec.maxRgb, norm.kneeSoftness);
    const bSoft = applySoftKneeScalar(bScaled, spec.minRgb, spec.maxRgb, norm.kneeSoftness);

    out[i] = clampByteRange(rSoft, spec.minRgb, spec.maxRgb);
    out[i + 1] = clampByteRange(gSoft, spec.minRgb, spec.maxRgb);
    out[i + 2] = clampByteRange(bSoft, spec.minRgb, spec.maxRgb);
    // Preserve alpha verbatim
    out[i + 3] = rgba[i + 3];
  }

  const stats = freezeStats({
    totalPixels,
    clippedLumaPixels,
    clippedLumaPct: roundTo((clippedLumaPixels / totalPixels) * 100, 2),
    clippedChromaPixels,
    clippedChromaPct: roundTo((clippedChromaPixels / totalPixels) * 100, 2),
    outOfGamutPixels,
    outOfGamutPct: roundTo((outOfGamutPixels / totalPixels) * 100, 2),
  });

  return Object.freeze({
    rgba: out,
    stats,
  });
}

/**
 * Returns a concise human-readable summary of the active Broadcast Legalizer & Safe Area Guides config.
 */
export function summarizeBroadcastLegalizerConfig(
  config: Partial<BroadcastLegalizerConfig> | null | undefined,
): string {
  const norm = normalizeBroadcastLegalizerConfig(config);
  if (!norm.enabled) {
    return 'Bypass (unclamped full range)';
  }

  let stdLabel: string;
  switch (norm.standard) {
    case 'rec709-limited':
      stdLabel = 'Rec.709 16–235';
      break;
    case 'rec709-full':
      stdLabel = 'Rec.709 Full';
      break;
    case 'ebu-r103':
      stdLabel = 'EBU R103';
      break;
    case 'bt2020-sdr':
      stdLabel = 'BT.2020 SDR';
      break;
  }

  const kneePct = Math.round(norm.kneeSoftness * 100);
  const chromaPct = Math.round(norm.chromaLimit * 100);
  const actionPct = Math.round(norm.actionSafePct);
  const titlePct = Math.round(norm.titleSafePct);

  return `${stdLabel} · Knee ${kneePct}% · Chroma ${chromaPct}% · Safe ${actionPct}%/${titlePct}%`;
}

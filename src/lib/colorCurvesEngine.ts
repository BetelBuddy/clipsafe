/**
 * Pure, zero-dependency, deeply frozen Video Color Curves (Luma / RGB / Hue-vs-Sat)
 * Fritsch-Carlson monotone cubic Hermite spline grading engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset and channel lookups use `ReadonlyMap`.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - All exported presets, normalized configs, control points, and summaries are deeply frozen.
 */

export type ColorCurveChannel = 'luma' | 'red' | 'green' | 'blue';

export interface ColorCurvePoint {
  readonly x: number;
  readonly y: number;
}

export type ColorCurvesPresetId =
  | 'film-s-curve'
  | 'faded-matte-log'
  | 'teal-shadow-warm-hi'
  | 'linear-bypass';

export interface ColorCurvesConfig {
  readonly enabled: boolean;
  readonly activeChannel: ColorCurveChannel;
  readonly luma: readonly ColorCurvePoint[];
  readonly red: readonly ColorCurvePoint[];
  readonly green: readonly ColorCurvePoint[];
  readonly blue: readonly ColorCurvePoint[];
  /** Global Hue-vs-Sat boost in `[-1, 1]` (`0` = neutral, `-1` = monochrome, `+1` = 2x saturation). */
  readonly hueSatBoost: number;
}

export interface ColorCurvesPreset {
  readonly id: ColorCurvesPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<ColorCurvesConfig>;
}

export interface ColorCurvesSummary {
  readonly active: boolean;
  readonly activeChannel: ColorCurveChannel;
  readonly contrastDelta: number;
  readonly summaryLabel: string;
}

export const DEFAULT_COLOR_CURVES_PRESET_ID: ColorCurvesPresetId = 'linear-bypass';

const MIN_POINT_DELTA_X = 1e-4;

const VALID_CHANNELS: ReadonlyMap<ColorCurveChannel, string> = new Map<ColorCurveChannel, string>([
  ['luma', 'Luma'],
  ['red', 'Red'],
  ['green', 'Green'],
  ['blue', 'Blue'],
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

function sanitizeChannel(value: unknown): ColorCurveChannel {
  if (typeof value !== 'string') {
    return 'luma';
  }
  const candidate = value as ColorCurveChannel;
  return VALID_CHANNELS.has(candidate) ? candidate : 'luma';
}

function freezePoint(x: number, y: number): ColorCurvePoint {
  return Object.freeze({
    x: roundTo(clampFinite(x, 0, 1, 0), 4),
    y: roundTo(clampFinite(y, 0, 1, 0), 4),
  });
}

const LINEAR_CURVE_POINTS: readonly ColorCurvePoint[] = Object.freeze([
  freezePoint(0, 0),
  freezePoint(1, 1),
]);

/**
 * Filters/sanitizes finite coordinates into `[0, 1]`, sorts ascending by `x`,
 * deduplicates strictly increasing `x` values, and guarantees `[0, y0]` and `[1, y1]` endpoints
 * (falling back to linear `[{ x: 0, y: 0 }, { x: 1, y: 1 }]`).
 */
export function normalizeCurvePoints(
  points: readonly Partial<ColorCurvePoint>[] | null | undefined,
): readonly ColorCurvePoint[] {
  if (!Array.isArray(points) || points.length === 0) {
    return LINEAR_CURVE_POINTS;
  }

  const sanitized: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt || typeof pt !== 'object') continue;
    if (typeof pt.x !== 'number' || !Number.isFinite(pt.x)) continue;
    if (typeof pt.y !== 'number' || !Number.isFinite(pt.y)) continue;
    sanitized.push({
      x: roundTo(Math.max(0, Math.min(1, pt.x)), 4),
      y: roundTo(Math.max(0, Math.min(1, pt.y)), 4),
    });
  }

  if (sanitized.length === 0) {
    return LINEAR_CURVE_POINTS;
  }

  sanitized.sort((a, b) => a.x - b.x);

  const deduped: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sanitized.length; i += 1) {
    const current = sanitized[i];
    if (deduped.length === 0) {
      deduped.push(current);
      continue;
    }
    const prev = deduped[deduped.length - 1];
    if (current.x - prev.x < MIN_POINT_DELTA_X) {
      // Replace duplicate x with latest value while keeping strictly increasing x
      deduped[deduped.length - 1] = { x: prev.x, y: current.y };
    } else {
      deduped.push(current);
    }
  }

  // Guarantee x=0 start endpoint
  if (deduped[0].x <= MIN_POINT_DELTA_X) {
    deduped[0] = { x: 0, y: deduped[0].y };
  } else {
    deduped.unshift({ x: 0, y: 0 });
  }

  // Guarantee x=1 end endpoint
  const lastIdx = deduped.length - 1;
  if (deduped[lastIdx].x >= 1 - MIN_POINT_DELTA_X) {
    deduped[lastIdx] = { x: 1, y: deduped[lastIdx].y };
  } else {
    deduped.push({ x: 1, y: 1 });
  }

  return Object.freeze(deduped.map((pt) => freezePoint(pt.x, pt.y)));
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `ColorCurvesConfig`.
 */
export function normalizeColorCurvesConfig(
  input: Partial<ColorCurvesConfig> | null | undefined,
): Readonly<ColorCurvesConfig> {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    activeChannel: sanitizeChannel(src?.activeChannel),
    luma: normalizeCurvePoints(src?.luma),
    red: normalizeCurvePoints(src?.red),
    green: normalizeCurvePoints(src?.green),
    blue: normalizeCurvePoints(src?.blue),
    hueSatBoost: roundTo(clampFinite(src?.hueSatBoost, -1, 1, 0), 3),
  });
}

const LINEAR_BYPASS_CONFIG: Readonly<ColorCurvesConfig> = normalizeColorCurvesConfig({
  enabled: false,
  activeChannel: 'luma',
  luma: LINEAR_CURVE_POINTS,
  red: LINEAR_CURVE_POINTS,
  green: LINEAR_CURVE_POINTS,
  blue: LINEAR_CURVE_POINTS,
  hueSatBoost: 0,
});

/** Returns the deeply frozen Linear / Bypass `ColorCurvesConfig`. */
export function createLinearBypassColorCurvesConfig(): Readonly<ColorCurvesConfig> {
  return LINEAR_BYPASS_CONFIG;
}

const FILM_S_CURVE_PRESET: ColorCurvesPreset = Object.freeze({
  id: 'film-s-curve',
  label: 'Film S-Curve',
  shortLabel: 'Film S-Curve',
  description:
    'Classic print S-curve deepening shadows and lifting highlights with a subtle saturation boost.',
  config: normalizeColorCurvesConfig({
    enabled: true,
    activeChannel: 'luma',
    luma: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.18 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.82 },
      { x: 1, y: 1 },
    ],
    red: LINEAR_CURVE_POINTS,
    green: LINEAR_CURVE_POINTS,
    blue: LINEAR_CURVE_POINTS,
    hueSatBoost: 0.08,
  }),
});

const FADED_MATTE_LOG_PRESET: ColorCurvesPreset = Object.freeze({
  id: 'faded-matte-log',
  label: 'Faded Matte Log',
  shortLabel: 'Faded Matte',
  description:
    'Lifted matte blacks and rolled-off highlights with desaturated editorial pastel toning.',
  config: normalizeColorCurvesConfig({
    enabled: true,
    activeChannel: 'luma',
    luma: [
      { x: 0, y: 0.1 },
      { x: 0.25, y: 0.27 },
      { x: 0.5, y: 0.51 },
      { x: 0.75, y: 0.74 },
      { x: 1, y: 0.9 },
    ],
    red: LINEAR_CURVE_POINTS,
    green: LINEAR_CURVE_POINTS,
    blue: LINEAR_CURVE_POINTS,
    hueSatBoost: -0.15,
  }),
});

const TEAL_SHADOW_WARM_HI_PRESET: ColorCurvesPreset = Object.freeze({
  id: 'teal-shadow-warm-hi',
  label: 'Teal Shadow / Warm Highlight',
  shortLabel: 'Teal / Warm',
  description:
    'Split RGB spline pushing cool teal into shadows and warm golden tones into highlights.',
  config: normalizeColorCurvesConfig({
    enabled: true,
    activeChannel: 'luma',
    luma: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.22 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.79 },
      { x: 1, y: 1 },
    ],
    red: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.2 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.82 },
      { x: 1, y: 1 },
    ],
    green: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.26 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.75 },
      { x: 1, y: 1 },
    ],
    blue: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.32 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.68 },
      { x: 1, y: 0.95 },
    ],
    hueSatBoost: 0.12,
  }),
});

const LINEAR_BYPASS_PRESET: ColorCurvesPreset = Object.freeze({
  id: 'linear-bypass',
  label: 'Linear / Bypass',
  shortLabel: 'Linear',
  description: 'Exact linear identity curve passthrough with zero tonal or saturation shift.',
  config: LINEAR_BYPASS_CONFIG,
});

/** Deeply frozen array of 4 curated color curves presets. */
export const COLOR_CURVES_PRESETS: readonly ColorCurvesPreset[] = Object.freeze([
  FILM_S_CURVE_PRESET,
  FADED_MATTE_LOG_PRESET,
  TEAL_SHADOW_WARM_HI_PRESET,
  LINEAR_BYPASS_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID. */
export const COLOR_CURVES_PRESET_MAP: ReadonlyMap<ColorCurvesPresetId, ColorCurvesPreset> =
  new Map(COLOR_CURVES_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Resolves a Color Curves preset by ID via `COLOR_CURVES_PRESET_MAP`,
 * safely falling back to `'linear-bypass'` for unknown, empty, or prototype keys.
 */
export function getColorCurvesPreset(id: string | null | undefined): ColorCurvesPreset {
  if (typeof id !== 'string') {
    return LINEAR_BYPASS_PRESET;
  }
  return COLOR_CURVES_PRESET_MAP.get(id as ColorCurvesPresetId) ?? LINEAR_BYPASS_PRESET;
}

/**
 * Computes Fritsch-Carlson monotone cubic Hermite tangents for normalized control points.
 */
function computeMonotoneTangents(pts: readonly ColorCurvePoint[]): Float64Array {
  const n = pts.length;
  const m = new Float64Array(n);
  if (n < 2) {
    return m;
  }

  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    const dx = pts[i + 1].x - pts[i].x;
    d[i] = dx > 1e-12 ? (pts[i + 1].y - pts[i].y) / dx : 0;
  }

  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (d[i - 1] + d[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity clamp guaranteeing overshoot-free interpolation
  for (let i = 0; i < n - 1; i += 1) {
    const dk = d[i];
    if (Math.abs(dk) < 1e-12) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const alpha = m[i] / dk;
    const beta = m[i + 1] / dk;
    const sq = alpha * alpha + beta * beta;
    if (sq > 9) {
      const tau = 3 / Math.sqrt(sq);
      m[i] = tau * alpha * dk;
      m[i + 1] = tau * beta * dk;
    }
  }

  return m;
}

function evaluateNormalizedSpline(
  pts: readonly ColorCurvePoint[],
  tangents: Float64Array,
  clampedX: number,
): number {
  const n = pts.length;
  if (clampedX <= pts[0].x) return pts[0].y;
  if (clampedX >= pts[n - 1].x) return pts[n - 1].y;

  // Binary search for segment [i, i+1]
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (clampedX < pts[mid].x) {
      hi = mid - 1;
    } else if (clampedX > pts[mid + 1].x) {
      lo = mid + 1;
    } else {
      lo = mid;
      break;
    }
  }

  const idx = Math.max(0, Math.min(n - 2, lo));
  const p0 = pts[idx];
  const p1 = pts[idx + 1];
  const h = p1.x - p0.x;
  if (h <= 1e-12) {
    return clampFinite(p0.y, 0, 1, 0);
  }

  const t = (clampedX - p0.x) / h;
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const y = h00 * p0.y + h10 * h * tangents[idx] + h01 * p1.y + h11 * h * tangents[idx + 1];
  return clampFinite(y, 0, 1, clampedX);
}

/**
 * Evaluates a Fritsch-Carlson monotone cubic Hermite spline at `x` in `[0, 1]`.
 * Guaranteed overshoot-free and strictly clamped in `[0, 1]`.
 */
export function evaluateMonotoneCurve(points: readonly ColorCurvePoint[], x: number): number {
  const pts = normalizeCurvePoints(points);
  const clampedX = clampFinite(x, 0, 1, 0);
  const tangents = computeMonotoneTangents(pts);
  return evaluateNormalizedSpline(pts, tangents, clampedX);
}

/**
 * Builds a 256-entry 8-bit LUT mapping `[0..255] -> [0..255]` using Fritsch-Carlson
 * monotone cubic Hermite interpolation.
 */
export function buildCurveLut256(points: readonly ColorCurvePoint[]): Uint8Array {
  const pts = normalizeCurvePoints(points);
  const tangents = computeMonotoneTangents(pts);
  const lut = new Uint8Array(256);

  for (let i = 0; i < 256; i += 1) {
    const y = evaluateNormalizedSpline(pts, tangents, i / 255);
    lut[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
  }

  return lut;
}

function isLinearCurve(points: readonly ColorCurvePoint[]): boolean {
  for (let i = 0; i < points.length; i += 1) {
    if (Math.abs(points[i].y - points[i].x) > 1e-3) {
      return false;
    }
  }
  return true;
}

function isBypassConfig(cfg: Readonly<ColorCurvesConfig>): boolean {
  if (!cfg.enabled) return true;
  return (
    Math.abs(cfg.hueSatBoost) <= 1e-4 &&
    isLinearCurve(cfg.luma) &&
    isLinearCurve(cfg.red) &&
    isLinearCurve(cfg.green) &&
    isLinearCurve(cfg.blue)
  );
}

/**
 * Non-mutating RGBA pixel transform applying Luma + R/G/B 256-entry LUTs and optional
 * `hueSatBoost`, preserving alpha and returning a fresh `Uint8ClampedArray`.
 * Returns an exact identity copy when disabled/bypass, and is safe on empty buffers.
 */
export function applyColorCurvesToRgbaFrame(
  rgba: Uint8ClampedArray,
  config?: Partial<ColorCurvesConfig> | null,
): Uint8ClampedArray {
  if (rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const cfg = normalizeColorCurvesConfig(config);
  if (isBypassConfig(cfg)) {
    return new Uint8ClampedArray(rgba);
  }

  const lumaLut = buildCurveLut256(cfg.luma);
  const redLut = buildCurveLut256(cfg.red);
  const greenLut = buildCurveLut256(cfg.green);
  const blueLut = buildCurveLut256(cfg.blue);
  const satFactor = 1 + cfg.hueSatBoost;
  const applySat = Math.abs(cfg.hueSatBoost) > 1e-4;

  const out = new Uint8ClampedArray(rgba.length);
  const pixelBytes = rgba.length - (rgba.length % 4);

  for (let i = 0; i < pixelBytes; i += 4) {
    let r = redLut[lumaLut[rgba[i]]];
    let g = greenLut[lumaLut[rgba[i + 1]]];
    let b = blueLut[lumaLut[rgba[i + 2]]];

    if (applySat) {
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = Math.max(0, Math.min(255, Math.round(lum + (r - lum) * satFactor)));
      g = Math.max(0, Math.min(255, Math.round(lum + (g - lum) * satFactor)));
      b = Math.max(0, Math.min(255, Math.round(lum + (b - lum) * satFactor)));
    }

    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = rgba[i + 3];
  }

  // Copy any trailing non-aligned bytes verbatim
  for (let i = pixelBytes; i < rgba.length; i += 1) {
    out[i] = rgba[i];
  }

  return out;
}

/**
 * Generates a deterministic, finite SVG `<path d="..." />` string for inline curve preview.
 */
export function buildColorCurveSvgPath(
  points: readonly ColorCurvePoint[],
  width = 160,
  height = 80,
  samples = 32,
): string {
  const w = clampFinite(width, 16, 2048, 160);
  const h = clampFinite(height, 16, 2048, 80);
  const count = Math.round(clampFinite(samples, 2, 256, 32));
  const pts = normalizeCurvePoints(points);
  const tangents = computeMonotoneTangents(pts);

  const segments: string[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const y = evaluateNormalizedSpline(pts, tangents, t);
    const px = (t * w).toFixed(2);
    const py = ((1 - y) * h).toFixed(2);
    segments.push(i === 0 ? `M ${px} ${py}` : `L ${px} ${py}`);
  }

  return segments.join(' ');
}

function curvesEqual(a: readonly ColorCurvePoint[], b: readonly ColorCurvePoint[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (Math.abs(a[i].x - b[i].x) > 1e-3 || Math.abs(a[i].y - b[i].y) > 1e-3) {
      return false;
    }
  }
  return true;
}

function configsMatch(a: Readonly<ColorCurvesConfig>, b: Readonly<ColorCurvesConfig>): boolean {
  return (
    a.enabled === b.enabled &&
    Math.abs(a.hueSatBoost - b.hueSatBoost) <= 1e-3 &&
    curvesEqual(a.luma, b.luma) &&
    curvesEqual(a.red, b.red) &&
    curvesEqual(a.green, b.green) &&
    curvesEqual(a.blue, b.blue)
  );
}

/**
 * Returns a deeply frozen summary of the active Color Curves configuration.
 */
export function summarizeColorCurvesConfig(
  config?: Partial<ColorCurvesConfig> | null,
): Readonly<ColorCurvesSummary> {
  const cfg = normalizeColorCurvesConfig(config);
  const active = !isBypassConfig(cfg);
  const channelLabel = VALID_CHANNELS.get(cfg.activeChannel) ?? 'Luma';

  const contrastDelta = active
    ? roundTo(
        evaluateMonotoneCurve(cfg.luma, 0.75) - evaluateMonotoneCurve(cfg.luma, 0.25) - 0.5,
        3,
      )
    : 0;

  let presetLabel = 'Custom Curves';
  if (!active) {
    presetLabel = LINEAR_BYPASS_PRESET.label;
  } else {
    for (const preset of COLOR_CURVES_PRESETS) {
      if (configsMatch(cfg, preset.config)) {
        presetLabel = preset.label;
        break;
      }
    }
  }

  const contrastSign = contrastDelta >= 0 ? `+${contrastDelta.toFixed(2)}` : contrastDelta.toFixed(2);
  const satPct = Math.round(cfg.hueSatBoost * 100);
  const satSign = satPct >= 0 ? `+${satPct}%` : `${satPct}%`;
  const summaryLabel = `${presetLabel} · ${channelLabel} · Contrast ${contrastSign} · Hue-Sat ${satSign}`;

  return Object.freeze({
    active,
    activeChannel: cfg.activeChannel,
    contrastDelta,
    summaryLabel,
  });
}

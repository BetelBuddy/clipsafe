/**
 * Pro-NLE Phase 84: Pure Zero-Dependency Video Parametric RGB & Luma Spline Curves,
 * Black/White Point & Film Toe/Shoulder Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, LUT bundles, and telemetry.
 * - Switch-validated operating modes & prototype-safe `ReadonlyMap` preset lookup.
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Monotonic Fritsch-Carlson cubic Hermite spline interpolation producing 256-entry LUTs.
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass when disabled or `mix <= 0`.
 */

export type VideoParametricCurvesMode =
  | 'master-luma-s-curve'
  | 'rgb-split-curves'
  | 'faded-matte-film-toe'
  | 'broadcast-contrast-linear';

export type VideoParametricCurvesPresetId =
  | 'cinematic-film-toe-shoulder'
  | 'faded-matte-editorial'
  | 'punchy-commercial-s-curve'
  | 'cool-shadow-warm-highlight-rgb';

export interface VideoParametricCurvesConfig {
  readonly enabled: boolean;
  readonly mode: VideoParametricCurvesMode;
  /** Parametric lower-shadow zone adjustment (-100..100, neutral 0). */
  readonly shadows: number;
  /** Parametric lower-midtone darks zone adjustment (-100..100, neutral 0). */
  readonly darks: number;
  /** Parametric upper-midtone lights zone adjustment (-100..100, neutral 0). */
  readonly lights: number;
  /** Parametric upper-highlight zone adjustment (-100..100, neutral 0). */
  readonly highlights: number;
  /** Black point lift floor in normalized luma (0..0.35, neutral 0). */
  readonly blackPoint: number;
  /** White point roll-off ceiling in normalized luma (0.65..1.0, neutral 1.0). */
  readonly whitePoint: number;
  /** Red channel curve bias offset (-50..50, neutral 0). */
  readonly redCurve: number;
  /** Green channel curve bias offset (-50..50, neutral 0). */
  readonly greenCurve: number;
  /** Blue channel curve bias offset (-50..50, neutral 0). */
  readonly blueCurve: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoParametricCurvesPreset {
  readonly id: VideoParametricCurvesPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoParametricCurvesConfig;
}

export interface VideoParametricCurvesLut {
  readonly r: Uint8Array;
  readonly g: Uint8Array;
  readonly b: Uint8Array;
  readonly luma: Uint8Array;
}

export interface VideoParametricCurvesMetrics {
  /** Average luminance delta in shadow pixels (<= 33 IRE) in IRE (-100..100). */
  readonly shadowDeltaIre: number;
  /** Average luminance delta in midtone pixels (33..67 IRE) in IRE (-100..100). */
  readonly midtoneDeltaIre: number;
  /** Average luminance delta in highlight pixels (> 67 IRE) in IRE (-100..100). */
  readonly highlightDeltaIre: number;
  /** Percentage of graded pixels with clipped/crushed blacks (luma <= 4/255, 0..100). */
  readonly clippedBlackPct: number;
  /** Percentage of graded pixels with clipped whites (luma >= 251/255, 0..100). */
  readonly clippedWhitePct: number;
  /** Change in highlight-to-shadow dynamic contrast ratio (graded - source). */
  readonly contrastRatioDelta: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeVideoParametricCurvesMode(
  mode: unknown,
): VideoParametricCurvesMode {
  switch (mode) {
    case 'master-luma-s-curve':
    case 'rgb-split-curves':
    case 'faded-matte-film-toe':
    case 'broadcast-contrast-linear':
      return mode;
    default:
      return 'master-luma-s-curve';
  }
}

function getModeLabel(mode: VideoParametricCurvesMode): string {
  switch (mode) {
    case 'master-luma-s-curve':
      return 'Master Luma S-Curve';
    case 'rgb-split-curves':
      return 'RGB Split Curves';
    case 'faded-matte-film-toe':
      return 'Faded Matte Film Toe';
    case 'broadcast-contrast-linear':
      return 'Broadcast Linear Contrast';
  }
}

function freezeConfig(cfg: VideoParametricCurvesConfig): VideoParametricCurvesConfig {
  const blackPoint = roundTo(clampFinite(cfg.blackPoint, 0, 0, 0.35), 3);
  const whitePoint = roundTo(clampFinite(cfg.whitePoint, 1, 0.65, 1), 3);
  return Object.freeze({
    enabled: Boolean(cfg.enabled),
    mode: normalizeVideoParametricCurvesMode(cfg.mode),
    shadows: roundTo(clampFinite(cfg.shadows, 0, -100, 100), 1),
    darks: roundTo(clampFinite(cfg.darks, 0, -100, 100), 1),
    lights: roundTo(clampFinite(cfg.lights, 0, -100, 100), 1),
    highlights: roundTo(clampFinite(cfg.highlights, 0, -100, 100), 1),
    blackPoint,
    whitePoint,
    redCurve: roundTo(clampFinite(cfg.redCurve, 0, -50, 50), 1),
    greenCurve: roundTo(clampFinite(cfg.greenCurve, 0, -50, 50), 1),
    blueCurve: roundTo(clampFinite(cfg.blueCurve, 0, -50, 50), 1),
    mix: roundTo(clampFinite(cfg.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoParametricCurvesPreset): VideoParametricCurvesPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export function createBypassVideoParametricCurvesConfig(): VideoParametricCurvesConfig {
  return freezeConfig({
    enabled: false,
    mode: 'master-luma-s-curve',
    shadows: 0,
    darks: 0,
    lights: 0,
    highlights: 0,
    blackPoint: 0,
    whitePoint: 1,
    redCurve: 0,
    greenCurve: 0,
    blueCurve: 0,
    mix: 0,
  });
}

export function normalizeVideoParametricCurvesConfig(
  input?: Partial<VideoParametricCurvesConfig> | null,
): VideoParametricCurvesConfig {
  const base = createBypassVideoParametricCurvesConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  return freezeConfig({
    enabled: input.enabled ?? base.enabled,
    mode: input.mode ?? base.mode,
    shadows: input.shadows ?? base.shadows,
    darks: input.darks ?? base.darks,
    lights: input.lights ?? base.lights,
    highlights: input.highlights ?? base.highlights,
    blackPoint: input.blackPoint ?? base.blackPoint,
    whitePoint: input.whitePoint ?? base.whitePoint,
    redCurve: input.redCurve ?? base.redCurve,
    greenCurve: input.greenCurve ?? base.greenCurve,
    blueCurve: input.blueCurve ?? base.blueCurve,
    mix: input.mix ?? base.mix,
  });
}

export const VIDEO_PARAMETRIC_CURVES_PRESETS: readonly VideoParametricCurvesPreset[] =
  Object.freeze([
    freezePreset({
      id: 'cinematic-film-toe-shoulder',
      label: 'Cinematic Film Toe/Shoulder',
      description:
        'Soft filmic shadow toe with gentle 0.03 black lift, rich midtone S-curve contrast, and smooth 0.96 highlight shoulder roll-off.',
      config: {
        enabled: true,
        mode: 'master-luma-s-curve',
        shadows: -16,
        darks: -10,
        lights: 14,
        highlights: 10,
        blackPoint: 0.03,
        whitePoint: 0.96,
        redCurve: 4,
        greenCurve: 0,
        blueCurve: -4,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'faded-matte-editorial',
      label: 'Faded Matte Editorial',
      description:
        'Lifted 0.11 matte black floor with creamy rolled-off 0.91 white point and relaxed documentary shadow contrast.',
      config: {
        enabled: true,
        mode: 'faded-matte-film-toe',
        shadows: 18,
        darks: -8,
        lights: 8,
        highlights: -14,
        blackPoint: 0.11,
        whitePoint: 0.91,
        redCurve: 3,
        greenCurve: 1,
        blueCurve: -2,
        mix: 85,
      },
    }),
    freezePreset({
      id: 'punchy-commercial-s-curve',
      label: 'Punchy Commercial S-Curve',
      description:
        'Crisp broadcast-ready contrast S-curve deepening darks while brightening upper lights with clean black/white anchors.',
      config: {
        enabled: true,
        mode: 'broadcast-contrast-linear',
        shadows: -24,
        darks: -18,
        lights: 22,
        highlights: 18,
        blackPoint: 0,
        whitePoint: 0.99,
        redCurve: 0,
        greenCurve: 0,
        blueCurve: 0,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'cool-shadow-warm-highlight-rgb',
      label: 'Cool Shadow / Warm Highlight RGB',
      description:
        'Per-channel RGB split curves pushing cool blue-cyan into shadows and warm amber-red into mid-highlights.',
      config: {
        enabled: true,
        mode: 'rgb-split-curves',
        shadows: -12,
        darks: -6,
        lights: 12,
        highlights: 8,
        blackPoint: 0.02,
        whitePoint: 0.97,
        redCurve: 16,
        greenCurve: 2,
        blueCurve: -14,
        mix: 95,
      },
    }),
  ]);

export const VIDEO_PARAMETRIC_CURVES_PRESET_MAP: ReadonlyMap<
  string,
  VideoParametricCurvesPreset
> = new Map(VIDEO_PARAMETRIC_CURVES_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoParametricCurvesPresetById(
  id: unknown,
): VideoParametricCurvesPreset | undefined {
  if (typeof id !== 'string') {
    return undefined;
  }
  return VIDEO_PARAMETRIC_CURVES_PRESET_MAP.get(id);
}

/**
 * Evaluates a Fritsch-Carlson monotone cubic Hermite spline across 5 evenly
 * spaced knots x = [0, 0.25, 0.5, 0.75, 1.0].
 */
function evaluateMonotoneFivePointSpline(
  x: number,
  y0: number,
  y1: number,
  y2: number,
  y3: number,
  y4: number,
): number {
  const clampedX = clamp01(x);
  if (clampedX <= 0) return y0;
  if (clampedX >= 1) return y4;

  const h = 0.25;
  const d0 = (y1 - y0) / h;
  const d1 = (y2 - y1) / h;
  const d2 = (y3 - y2) / h;
  const d3 = (y4 - y3) / h;

  let m0 = d0;
  let m1 = d0 * d1 <= 0 ? 0 : (d0 + d1) * 0.5;
  let m2 = d1 * d2 <= 0 ? 0 : (d1 + d2) * 0.5;
  let m3 = d2 * d3 <= 0 ? 0 : (d2 + d3) * 0.5;
  let m4 = d3;

  // Fritsch-Carlson monotonicity limiter per segment
  const clampPair = (
    dk: number,
    mk: number,
    mk1: number,
  ): readonly [number, number] => {
    if (dk <= 1e-6) {
      return [0, 0];
    }
    const alpha = mk / dk;
    const beta = mk1 / dk;
    const sq = alpha * alpha + beta * beta;
    if (sq > 9) {
      const tau = 3 / Math.sqrt(sq);
      return [tau * alpha * dk, tau * beta * dk];
    }
    return [mk, mk1];
  };

  [m0, m1] = clampPair(d0, m0, m1);
  [m1, m2] = clampPair(d1, m1, m2);
  [m2, m3] = clampPair(d2, m2, m3);
  [m3, m4] = clampPair(d3, m3, m4);

  let segY0 = y0;
  let segY1 = y1;
  let segM0 = m0;
  let segM1 = m1;
  let t = clampedX / h;

  if (clampedX < 0.25) {
    segY0 = y0;
    segY1 = y1;
    segM0 = m0;
    segM1 = m1;
    t = clampedX / h;
  } else if (clampedX < 0.5) {
    segY0 = y1;
    segY1 = y2;
    segM0 = m1;
    segM1 = m2;
    t = (clampedX - 0.25) / h;
  } else if (clampedX < 0.75) {
    segY0 = y2;
    segY1 = y3;
    segM0 = m2;
    segM1 = m3;
    t = (clampedX - 0.5) / h;
  } else {
    segY0 = y3;
    segY1 = y4;
    segM0 = m3;
    segM1 = m4;
    t = (clampedX - 0.75) / h;
  }

  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return clamp01(h00 * segY0 + h10 * h * segM0 + h01 * segY1 + h11 * h * segM1);
}

interface FivePointKnots {
  readonly y0: number;
  readonly y1: number;
  readonly y2: number;
  readonly y3: number;
  readonly y4: number;
}

function buildChannelKnots(
  cfg: VideoParametricCurvesConfig,
  channelBias: number,
  isBlueChannel: boolean,
): FivePointKnots {
  const shadowsNorm = cfg.shadows / 100;
  const darksNorm = cfg.darks / 100;
  const lightsNorm = cfg.lights / 100;
  const highlightsNorm = cfg.highlights / 100;
  const biasNorm = channelBias / 50;

  let bp = cfg.blackPoint;
  let wp = cfg.whitePoint;
  let zoneScale = 0.14;
  let midShiftScale = 0.06;
  let channelScale = 0.09;

  switch (cfg.mode) {
    case 'master-luma-s-curve':
      zoneScale = 0.15;
      midShiftScale = 0.06;
      channelScale = 0.06;
      break;
    case 'rgb-split-curves':
      zoneScale = 0.13;
      midShiftScale = 0.05;
      channelScale = 0.14;
      break;
    case 'faded-matte-film-toe':
      bp = Math.max(bp, 0.06);
      wp = Math.min(wp, 0.94);
      zoneScale = 0.12;
      midShiftScale = 0.05;
      channelScale = 0.07;
      break;
    case 'broadcast-contrast-linear':
      zoneScale = 0.16;
      midShiftScale = 0.04;
      channelScale = 0.05;
      break;
  }

  const span = Math.max(0.05, wp - bp);

  // In rgb-split-curves mode, blue gently counter-biases shadows for cinematic cool-shadow split
  const shadowSplitBias =
    cfg.mode === 'rgb-split-curves' && isBlueChannel ? -biasNorm * 0.05 : biasNorm * 0.03;

  const y0 = clamp01(bp);
  const y4 = clamp01(Math.max(y0 + 0.05, wp));

  const rawY1 =
    y0 +
    span * 0.25 +
    shadowsNorm * zoneScale +
    darksNorm * (zoneScale * 0.45) +
    shadowSplitBias;
  const rawY2 =
    y0 +
    span * 0.5 +
    (darksNorm + lightsNorm) * midShiftScale +
    biasNorm * channelScale;
  const rawY3 =
    y0 +
    span * 0.75 +
    lightsNorm * (zoneScale * 0.45) +
    highlightsNorm * zoneScale +
    biasNorm * (channelScale * 0.85);

  // Enforce non-decreasing knot ordering within [y0, y4]
  const y1 = Math.max(y0, Math.min(y4, clamp01(rawY1)));
  const y2 = Math.max(y1, Math.min(y4, clamp01(rawY2)));
  const y3 = Math.max(y2, Math.min(y4, clamp01(rawY3)));

  return { y0, y1, y2, y3, y4 };
}

function buildSingleChannelLut(
  knots: FivePointKnots,
  mixFrac: number,
  isLinearMode: boolean,
): Uint8Array {
  const lut = new Uint8Array(256);
  let prev = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    const splineY = evaluateMonotoneFivePointSpline(
      x,
      knots.y0,
      knots.y1,
      knots.y2,
      knots.y3,
      knots.y4,
    );
    // Broadcast linear mode blends 25% piecewise-linear response with 75% monotone Hermite
    let shapedY = splineY;
    if (isLinearMode) {
      let linearY = knots.y0;
      if (x < 0.25) {
        linearY = knots.y0 + (knots.y1 - knots.y0) * (x / 0.25);
      } else if (x < 0.5) {
        linearY = knots.y1 + (knots.y2 - knots.y1) * ((x - 0.25) / 0.25);
      } else if (x < 0.75) {
        linearY = knots.y2 + (knots.y3 - knots.y2) * ((x - 0.5) / 0.25);
      } else {
        linearY = knots.y3 + (knots.y4 - knots.y3) * ((x - 0.75) / 0.25);
      }
      shapedY = splineY * 0.75 + linearY * 0.25;
    }
    const blended = clamp01(x * (1 - mixFrac) + shapedY * mixFrac);
    const byteVal = Math.max(prev, clampByte(blended * 255));
    lut[i] = byteVal;
    prev = byteVal;
  }
  return lut;
}

function buildIdentityLut(): Uint8Array {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    lut[i] = i;
  }
  return lut;
}

export function buildVideoParametricCurvesLut(
  config?: Partial<VideoParametricCurvesConfig> | null,
): VideoParametricCurvesLut {
  const cfg = normalizeVideoParametricCurvesConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return Object.freeze({
      r: buildIdentityLut(),
      g: buildIdentityLut(),
      b: buildIdentityLut(),
      luma: buildIdentityLut(),
    });
  }

  const mixFrac = clamp01(cfg.mix / 100);
  const isLinearMode = cfg.mode === 'broadcast-contrast-linear';

  const lumaKnots = buildChannelKnots(cfg, 0, false);
  const redKnots = buildChannelKnots(cfg, cfg.redCurve, false);
  const greenKnots = buildChannelKnots(cfg, cfg.greenCurve, false);
  const blueKnots = buildChannelKnots(cfg, cfg.blueCurve, true);

  return Object.freeze({
    r: buildSingleChannelLut(redKnots, mixFrac, isLinearMode),
    g: buildSingleChannelLut(greenKnots, mixFrac, isLinearMode),
    b: buildSingleChannelLut(blueKnots, mixFrac, isLinearMode),
    luma: buildSingleChannelLut(lumaKnots, mixFrac, isLinearMode),
  });
}

export function applyVideoParametricCurvesToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoParametricCurvesConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length === 0
  ) {
    return out;
  }

  const cfg = normalizeVideoParametricCurvesConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return out;
  }

  const lut = buildVideoParametricCurvesLut(cfg);
  const pixelCount = Math.min(Math.floor(width * height), Math.floor(rgba.length / 4));

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    out[idx] = lut.r[rgba[idx]];
    out[idx + 1] = lut.g[rgba[idx + 1]];
    out[idx + 2] = lut.b[rgba[idx + 2]];
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

export function analyzeVideoParametricCurvesResponse(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoParametricCurvesConfig> | null,
): VideoParametricCurvesMetrics {
  const pixelCount =
    Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
      ? Math.min(Math.floor(width * height), Math.floor(rgba.length / 4))
      : 0;

  if (pixelCount <= 0) {
    return Object.freeze({
      shadowDeltaIre: 0,
      midtoneDeltaIre: 0,
      highlightDeltaIre: 0,
      clippedBlackPct: 0,
      clippedWhitePct: 0,
      contrastRatioDelta: 0,
    });
  }

  const graded = applyVideoParametricCurvesToRgba(rgba, width, height, config);

  let shadowDeltaSum = 0;
  let shadowCount = 0;
  let midtoneDeltaSum = 0;
  let midtoneCount = 0;
  let highlightDeltaSum = 0;
  let highlightCount = 0;

  let clippedBlacks = 0;
  let clippedWhites = 0;

  let srcShadowSum = 0;
  let srcHighlightSum = 0;
  let dstShadowSum = 0;
  let dstHighlightSum = 0;

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const srcY = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
    const dstY =
      (0.2126 * graded[idx] + 0.7152 * graded[idx + 1] + 0.0722 * graded[idx + 2]) / 255;

    const srcIre = srcY * 100;
    const dstIre = dstY * 100;
    const deltaIre = dstIre - srcIre;

    if (srcIre <= 33) {
      shadowDeltaSum += deltaIre;
      shadowCount++;
      srcShadowSum += srcY;
      dstShadowSum += dstY;
    } else if (srcIre <= 67) {
      midtoneDeltaSum += deltaIre;
      midtoneCount++;
    } else {
      highlightDeltaSum += deltaIre;
      highlightCount++;
      srcHighlightSum += srcY;
      dstHighlightSum += dstY;
    }

    if (dstY * 255 <= 4) {
      clippedBlacks++;
    }
    if (dstY * 255 >= 251) {
      clippedWhites++;
    }
  }

  const srcShadowMean = shadowCount > 0 ? srcShadowSum / shadowCount : 0.05;
  const srcHighlightMean = highlightCount > 0 ? srcHighlightSum / highlightCount : 0.95;
  const dstShadowMean = shadowCount > 0 ? dstShadowSum / shadowCount : 0.05;
  const dstHighlightMean = highlightCount > 0 ? dstHighlightSum / highlightCount : 0.95;

  const srcContrast = (srcHighlightMean + 0.05) / (srcShadowMean + 0.05);
  const dstContrast = (dstHighlightMean + 0.05) / (dstShadowMean + 0.05);

  return Object.freeze({
    shadowDeltaIre: roundTo(shadowCount > 0 ? shadowDeltaSum / shadowCount : 0, 2),
    midtoneDeltaIre: roundTo(midtoneCount > 0 ? midtoneDeltaSum / midtoneCount : 0, 2),
    highlightDeltaIre: roundTo(highlightCount > 0 ? highlightDeltaSum / highlightCount : 0, 2),
    clippedBlackPct: roundTo((clippedBlacks / pixelCount) * 100, 2),
    clippedWhitePct: roundTo((clippedWhites / pixelCount) * 100, 2),
    contrastRatioDelta: roundTo(dstContrast - srcContrast, 2),
  });
}

function formatCurvePointsFromLut(lut: Uint8Array): string {
  const sampleIndices = [0, 64, 128, 192, 255] as const;
  const pairs: string[] = [];
  for (const idx of sampleIndices) {
    const x = roundTo(idx / 255, 3).toFixed(3);
    const y = roundTo(lut[idx] / 255, 3).toFixed(3);
    pairs.push(`${x}/${y}`);
  }
  return pairs.join(' ');
}

export function buildVideoParametricCurvesFiltergraph(
  config?: Partial<VideoParametricCurvesConfig> | null,
): string {
  const cfg = normalizeVideoParametricCurvesConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'null';
  }

  const lut = buildVideoParametricCurvesLut(cfg);
  const rPts = formatCurvePointsFromLut(lut.r);
  const gPts = formatCurvePointsFromLut(lut.g);
  const bPts = formatCurvePointsFromLut(lut.b);

  if (rPts === gPts && gPts === bPts) {
    return `curves=all='${rPts}'`;
  }

  return `curves=r='${rPts}':g='${gPts}':b='${bPts}'`;
}

export function summarizeVideoParametricCurvesConfig(
  config?: Partial<VideoParametricCurvesConfig> | null,
): string {
  const cfg = normalizeVideoParametricCurvesConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (no parametric curves grade)';
  }

  const modeLabel = getModeLabel(cfg.mode);
  const shSign = cfg.shadows > 0 ? `+${cfg.shadows}` : `${cfg.shadows}`;
  const hiSign = cfg.highlights > 0 ? `+${cfg.highlights}` : `${cfg.highlights}`;
  return `${modeLabel} · Shadows ${shSign} · Highlights ${hiSign} · BP ${cfg.blackPoint.toFixed(2)} / WP ${cfg.whitePoint.toFixed(2)} · Mix ${Math.round(cfg.mix)}%`;
}

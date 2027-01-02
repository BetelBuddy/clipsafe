/**
 * Pro-NLE Phase 90: Pure Zero-Dependency Video Graduated ND Filter,
 * Radial Spot-Exposure & Horizon Sky-Darkener Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and telemetry records.
 * - Switch-validated operating modes & prototype-safe `ReadonlyMap` preset lookup
 *   returning `null` for unknown or prototype keys (`__proto__`, `constructor`, `toString`).
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Smooth C1 Hermite spatial mask (linear horizon, dual split, radial spot, sky tint)
 *   with angle rotation, horizon/center offset, mask inversion, grayscale matte preview,
 *   EV stop gain (`2^ev`), warmth/cool tint shift, dry/wet mix, and verbatim Alpha preservation.
 * - Non-mutating RGBA `Uint8ClampedArray` processing with exact bit-identical bypass
 *   when `enabled === false` or `mix <= 0`.
 */

export type VideoGraduatedNdMode =
  | 'linear-horizon-nd'
  | 'dual-split-nd'
  | 'radial-spot-exposure'
  | 'sky-tint-gradient';

export type VideoGraduatedNdPresetId =
  | 'soft-sky-nd-2stop'
  | 'sunset-warm-horizon'
  | 'portrait-radial-key'
  | 'dramatic-split-cinema';

export type VideoGraduatedNdClippingGuardStatus =
  | 'safe'
  | 'highlight-watch'
  | 'shadow-watch'
  | 'clipping-risk';

export interface VideoGraduatedNdConfig {
  readonly enabled: boolean;
  readonly mode: VideoGraduatedNdMode;
  /** Exposure stop adjustment in EV (-4.0..2.0, neutral 0). Negative darkens. */
  readonly exposureEv: number;
  /** Smooth C1 Hermite gradient transition feather width (5..100%). */
  readonly feather: number;
  /** Mask rotation angle in degrees (-180..180°). 0° = horizontal top-to-bottom horizon. */
  readonly angleDeg: number;
  /** Horizon / center offset along the mask axis (-50..50%). */
  readonly offsetPct: number;
  /** Warmth / cool tint shift inside masked region (-100..100, neutral 0). */
  readonly tintWarmth: number;
  /** Invert spatial mask (1 - mask). */
  readonly invertMask: boolean;
  /** Render grayscale spatial matte preview instead of exposure/tint grading. */
  readonly showMask: boolean;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoGraduatedNdPreset {
  readonly id: VideoGraduatedNdPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoGraduatedNdConfig;
}

export interface VideoGraduatedNdTelemetry {
  /** Percentage of pixels covered by the active spatial mask (mask >= 0.5, 0..100%). */
  readonly maskedCoveragePct: number;
  /** Average effective EV reduction/boost across the frame in stops. */
  readonly averageEvShift: number;
  /** Mean Rec.709 luminance delta (processed - source) in 0..255 luma units. */
  readonly lumaDelta: number;
  /** Percentage of processed pixels near clipped white (luma >= 251/255, 0..100%). */
  readonly clippedHighlightPct: number;
  /** Percentage of processed pixels near crushed black (luma <= 4/255, 0..100%). */
  readonly crushedShadowPct: number;
  /** Deterministic clipping-guard status derived from processed frame extremes. */
  readonly clippingGuardStatus: VideoGraduatedNdClippingGuardStatus;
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
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function hermiteSmooth(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function rec709Luma01(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function normalizeVideoGraduatedNdMode(mode: unknown): VideoGraduatedNdMode {
  switch (mode) {
    case 'linear-horizon-nd':
    case 'dual-split-nd':
    case 'radial-spot-exposure':
    case 'sky-tint-gradient':
      return mode;
    default:
      return 'linear-horizon-nd';
  }
}

export function getVideoGraduatedNdModeLabel(mode: VideoGraduatedNdMode): string {
  switch (mode) {
    case 'linear-horizon-nd':
      return 'Linear Horizon ND';
    case 'dual-split-nd':
      return 'Dual Split ND';
    case 'radial-spot-exposure':
      return 'Radial Spot Exposure';
    case 'sky-tint-gradient':
      return 'Sky Tint Gradient';
    default:
      return 'Linear Horizon ND';
  }
}

export const DEFAULT_VIDEO_GRADUATED_ND_CONFIG: VideoGraduatedNdConfig = Object.freeze({
  enabled: false,
  mode: 'linear-horizon-nd',
  exposureEv: 0,
  feather: 45,
  angleDeg: 0,
  offsetPct: 0,
  tintWarmth: 0,
  invertMask: false,
  showMask: false,
  mix: 0,
});

export function createBypassVideoGraduatedNdConfig(): VideoGraduatedNdConfig {
  return DEFAULT_VIDEO_GRADUATED_ND_CONFIG;
}

export function normalizeVideoGraduatedNdConfig(
  input?: Partial<VideoGraduatedNdConfig> | null,
): VideoGraduatedNdConfig {
  if (!input || typeof input !== 'object') {
    return DEFAULT_VIDEO_GRADUATED_ND_CONFIG;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoGraduatedNdMode(input.mode),
    exposureEv: roundTo(clampFinite(input.exposureEv, 0, -4.0, 2.0), 2),
    feather: roundTo(clampFinite(input.feather, 45, 5, 100), 1),
    angleDeg: roundTo(clampFinite(input.angleDeg, 0, -180, 180), 1),
    offsetPct: roundTo(clampFinite(input.offsetPct, 0, -50, 50), 1),
    tintWarmth: roundTo(clampFinite(input.tintWarmth, 0, -100, 100), 1),
    invertMask: Boolean(input.invertMask),
    showMask: Boolean(input.showMask),
    mix: roundTo(clampFinite(input.mix, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoGraduatedNdPreset): VideoGraduatedNdPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeVideoGraduatedNdConfig(preset.config),
  });
}

export const VIDEO_GRADUATED_ND_PRESETS: readonly VideoGraduatedNdPreset[] = Object.freeze([
  freezePreset({
    id: 'soft-sky-nd-2stop',
    label: 'Soft Sky ND (-2 EV)',
    description:
      'Classic 2-stop optical graduated ND filter darkening bright overhead skies with a smooth horizon transition.',
    config: {
      enabled: true,
      mode: 'linear-horizon-nd',
      exposureEv: -2.0,
      feather: 45,
      angleDeg: 0,
      offsetPct: 0,
      tintWarmth: -8,
      invertMask: false,
      showMask: false,
      mix: 90,
    },
  }),
  freezePreset({
    id: 'sunset-warm-horizon',
    label: 'Sunset Warm Horizon',
    description:
      'Golden-hour graduated sky tint balancing upper-frame exposure while infusing warm amber sunset tones.',
    config: {
      enabled: true,
      mode: 'sky-tint-gradient',
      exposureEv: -1.4,
      feather: 55,
      angleDeg: 0,
      offsetPct: -5,
      tintWarmth: 58,
      invertMask: false,
      showMask: false,
      mix: 88,
    },
  }),
  freezePreset({
    id: 'portrait-radial-key',
    label: 'Portrait Radial Key',
    description:
      'Soft radial spot-exposure key light gently lifting center-frame subjects with subtle warm skin glow.',
    config: {
      enabled: true,
      mode: 'radial-spot-exposure',
      exposureEv: 0.9,
      feather: 60,
      angleDeg: 0,
      offsetPct: -6,
      tintWarmth: 12,
      invertMask: false,
      showMask: false,
      mix: 85,
    },
  }),
  freezePreset({
    id: 'dramatic-split-cinema',
    label: 'Dramatic Split Cinema',
    description:
      'Dual top-and-bottom graduated ND framing that darkens upper sky and lower foreground to isolate the mid-frame horizon.',
    config: {
      enabled: true,
      mode: 'dual-split-nd',
      exposureEv: -2.4,
      feather: 38,
      angleDeg: 0,
      offsetPct: 0,
      tintWarmth: -18,
      invertMask: false,
      showMask: false,
      mix: 92,
    },
  }),
]);

export const VIDEO_GRADUATED_ND_PRESET_MAP: ReadonlyMap<string, VideoGraduatedNdPreset> = new Map(
  VIDEO_GRADUATED_ND_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup backed by module-level ReadonlyMap.
 * Returns `null` for unknown or prototype keys (`__proto__`, `constructor`, `toString`).
 */
export function getVideoGraduatedNdPresetById(id: unknown): VideoGraduatedNdPreset | null {
  if (typeof id !== 'string') {
    return null;
  }
  const found = VIDEO_GRADUATED_ND_PRESET_MAP.get(id);
  return found ?? null;
}

function evaluateSpatialMask(
  nx: number,
  ny: number,
  mode: VideoGraduatedNdMode,
  cosA: number,
  sinA: number,
  offset: number,
  halfFeather: number,
  featherNorm: number,
  invertMask: boolean,
): number {
  // At angleDeg === 0: cosA = 1, sinA = 0 -> axis = -ny (+0.5 at top sky, -0.5 at bottom ground)
  const axis = -(nx * sinA + ny * cosA);
  let mask = 0;

  switch (mode) {
    case 'linear-horizon-nd':
    case 'sky-tint-gradient': {
      const denom = Math.max(0.05, 2 * halfFeather);
      mask = hermiteSmooth((axis - offset + halfFeather) / denom);
      break;
    }
    case 'dual-split-nd': {
      const distFromBand = Math.abs(axis - offset);
      const clearHalfBand = 0.14;
      const transition = Math.max(0.04, halfFeather);
      mask = hermiteSmooth((distFromBand - clearHalfBand) / transition);
      break;
    }
    case 'radial-spot-exposure': {
      const cx = offset * sinA;
      const cy = -offset * cosA;
      const dist = Math.hypot(nx - cx, ny - cy);
      const innerRadius = 0.12;
      const span = Math.max(0.06, featherNorm * 0.48);
      mask = 1 - hermiteSmooth((dist - innerRadius) / span);
      break;
    }
    default: {
      const denom = Math.max(0.05, 2 * halfFeather);
      mask = hermiteSmooth((axis - offset + halfFeather) / denom);
      break;
    }
  }

  return invertMask ? 1 - mask : mask;
}

function getTintScaleForMode(mode: VideoGraduatedNdMode): number {
  switch (mode) {
    case 'sky-tint-gradient':
      return 1.3;
    case 'linear-horizon-nd':
    case 'dual-split-nd':
    case 'radial-spot-exposure':
    default:
      return 1.0;
  }
}

/**
 * Pure non-mutating RGBA graduated ND filter, radial spot-exposure & sky-darkener processor.
 * - Exact bit-identical bypass when `!enabled || mix <= 0` (returns a fresh copy).
 * - Preserves alpha channel verbatim.
 * - Supports optional grayscale matte preview (`showMask`) and mask inversion (`invertMask`).
 */
export function applyVideoGraduatedNdToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoGraduatedNdConfig> | null,
): Uint8ClampedArray {
  const sanitized = normalizeVideoGraduatedNdConfig(config);
  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (
    expectedLength === 0 ||
    rgba.length < expectedLength ||
    !sanitized.enabled ||
    sanitized.mix <= 0
  ) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  if (rgba.length > expectedLength) {
    out.set(rgba.subarray(expectedLength), expectedLength);
  }

  const wet = sanitized.mix / 100;
  const dry = 1 - wet;
  const rad = (sanitized.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const offset = sanitized.offsetPct / 100;
  const featherNorm = sanitized.feather / 100;
  const halfFeather = Math.max(0.025, featherNorm * 0.5);
  const tintNorm = sanitized.tintWarmth / 100;
  const tintScale = getTintScaleForMode(sanitized.mode);

  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) / height - 0.5;
    const rowOffset = y * width * 4;

    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const srcR = rgba[idx];
      const srcG = rgba[idx + 1];
      const srcB = rgba[idx + 2];
      const srcA = rgba[idx + 3];

      const nx = (x + 0.5) / width - 0.5;
      const mask = evaluateSpatialMask(
        nx,
        ny,
        sanitized.mode,
        cosA,
        sinA,
        offset,
        halfFeather,
        featherNorm,
        sanitized.invertMask,
      );

      if (sanitized.showMask) {
        const matte = mask * 255;
        out[idx] = clampByte(srcR * dry + matte * wet);
        out[idx + 1] = clampByte(srcG * dry + matte * wet);
        out[idx + 2] = clampByte(srcB * dry + matte * wet);
        out[idx + 3] = srcA;
        continue;
      }

      const evGain = Math.pow(2, sanitized.exposureEv * mask);
      const rTint = 1 + tintNorm * tintScale * 0.24 * mask;
      const gTint = 1 + tintNorm * tintScale * 0.04 * mask;
      const bTint = 1 - tintNorm * tintScale * 0.24 * mask;

      const wetR = srcR * evGain * rTint;
      const wetG = srcG * evGain * gTint;
      const wetB = srcB * evGain * bTint;

      out[idx] = clampByte(srcR * dry + wetR * wet);
      out[idx + 1] = clampByte(srcG * dry + wetG * wet);
      out[idx + 2] = clampByte(srcB * dry + wetB * wet);
      out[idx + 3] = srcA;
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Video Graduated ND Filter.
 * Reports masked pixel coverage %, average effective EV shift, mean luma delta,
 * extreme highlight/shadow percentages, and clipping-guard status.
 */
export function analyzeVideoGraduatedNdTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoGraduatedNdConfig> | null,
): VideoGraduatedNdTelemetry {
  const totalPixels =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height
      : 0;

  if (totalPixels === 0 || rgba.length < totalPixels * 4) {
    return Object.freeze({
      maskedCoveragePct: 0,
      averageEvShift: 0,
      lumaDelta: 0,
      clippedHighlightPct: 0,
      crushedShadowPct: 0,
      clippingGuardStatus: 'safe',
    });
  }

  const sanitized = normalizeVideoGraduatedNdConfig(config);
  const processed = applyVideoGraduatedNdToRgba(rgba, width, height, sanitized);

  const wet = sanitized.enabled ? sanitized.mix / 100 : 0;
  const rad = (sanitized.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const offset = sanitized.offsetPct / 100;
  const featherNorm = sanitized.feather / 100;
  const halfFeather = Math.max(0.025, featherNorm * 0.5);

  let maskedPixels = 0;
  let evShiftSum = 0;
  let lumaDeltaSum = 0;
  let clippedHighlightPixels = 0;
  let crushedShadowPixels = 0;

  const blackThreshold = 4 / 255;
  const whiteThreshold = 251 / 255;

  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) / height - 0.5;
    const rowOffset = y * width * 4;

    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const nx = (x + 0.5) / width - 0.5;
      const mask = evaluateSpatialMask(
        nx,
        ny,
        sanitized.mode,
        cosA,
        sinA,
        offset,
        halfFeather,
        featherNorm,
        sanitized.invertMask,
      );

      if (wet > 0 && mask >= 0.5) {
        maskedPixels += 1;
      }
      evShiftSum += sanitized.exposureEv * mask * wet;

      const srcY = rec709Luma01(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const procY = rec709Luma01(processed[idx], processed[idx + 1], processed[idx + 2]);

      lumaDeltaSum += (procY - srcY) * 255;
      if (procY >= whiteThreshold) clippedHighlightPixels += 1;
      if (procY <= blackThreshold) crushedShadowPixels += 1;
    }
  }

  const clippedHighlightPct = roundTo((clippedHighlightPixels / totalPixels) * 100, 2);
  const crushedShadowPct = roundTo((crushedShadowPixels / totalPixels) * 100, 2);

  let clippingGuardStatus: VideoGraduatedNdClippingGuardStatus = 'safe';
  if (clippedHighlightPct >= 10 && crushedShadowPct >= 10) {
    clippingGuardStatus = 'clipping-risk';
  } else if (clippedHighlightPct >= 10) {
    clippingGuardStatus = 'highlight-watch';
  } else if (crushedShadowPct >= 10) {
    clippingGuardStatus = 'shadow-watch';
  }

  return Object.freeze({
    maskedCoveragePct: roundTo((maskedPixels / totalPixels) * 100, 2),
    averageEvShift: roundTo(evShiftSum / totalPixels, 3),
    lumaDelta: roundTo(lumaDeltaSum / totalPixels, 2),
    clippedHighlightPct,
    crushedShadowPct,
    clippingGuardStatus,
  });
}

/**
 * Deterministic FFmpeg video filtergraph builder emitting valid `geq` / `eq`
 * expressions (or `'null'` when bypassed).
 */
export function buildVideoGraduatedNdFiltergraph(
  config?: Partial<VideoGraduatedNdConfig> | null,
): string {
  const sanitized = normalizeVideoGraduatedNdConfig(config);
  if (!sanitized.enabled || sanitized.mix <= 0) {
    return 'null';
  }
  if (!sanitized.showMask && sanitized.exposureEv === 0 && sanitized.tintWarmth === 0) {
    return 'null';
  }

  const wet = roundTo(sanitized.mix / 100, 3);
  const rad = (sanitized.angleDeg * Math.PI) / 180;
  const cosA = roundTo(Math.cos(rad), 4);
  const sinA = roundTo(Math.sin(rad), 4);
  const offset = roundTo(sanitized.offsetPct / 100, 4);
  const featherNorm = roundTo(sanitized.feather / 100, 4);
  const halfFeather = roundTo(Math.max(0.025, featherNorm * 0.5), 4);

  // Normalized pixel coordinate expressions in FFmpeg geq
  const nxExpr = '((X+0.5)/W-0.5)';
  const nyExpr = '((Y+0.5)/H-0.5)';
  const axisExpr = `(-(${nxExpr}*${sinA}+${nyExpr}*${cosA}))`;

  let rawMaskExpr: string;
  switch (sanitized.mode) {
    case 'dual-split-nd': {
      const transition = roundTo(Math.max(0.04, halfFeather), 4);
      rawMaskExpr = `clip((abs(${axisExpr}-${offset})-0.14)/${transition},0,1)`;
      break;
    }
    case 'radial-spot-exposure': {
      const cx = roundTo(offset * sinA, 4);
      const cy = roundTo(-offset * cosA, 4);
      const span = roundTo(Math.max(0.06, featherNorm * 0.48), 4);
      rawMaskExpr = `(1-clip((hypot(${nxExpr}-${cx},${nyExpr}-${cy})-0.12)/${span},0,1))`;
      break;
    }
    case 'linear-horizon-nd':
    case 'sky-tint-gradient':
    default: {
      const denom = roundTo(Math.max(0.05, 2 * halfFeather), 4);
      rawMaskExpr = `clip((${axisExpr}-${offset}+${halfFeather})/${denom},0,1)`;
      break;
    }
  }

  const maskExpr = sanitized.invertMask ? `(1-${rawMaskExpr})` : rawMaskExpr;

  if (sanitized.showMask) {
    const dry = roundTo(1 - wet, 3);
    const expr = `clip(p(X,Y)*${dry}+255*${maskExpr}*${wet},0,255)`;
    return `geq=r='${expr}':g='${expr}':b='${expr}'`;
  }

  const tintNorm = sanitized.tintWarmth / 100;
  const tintScale = getTintScaleForMode(sanitized.mode);
  const rTintDelta = roundTo(tintNorm * tintScale * 0.24, 4);
  const gTintDelta = roundTo(tintNorm * tintScale * 0.04, 4);
  const bTintDelta = roundTo(-tintNorm * tintScale * 0.24, 4);
  const dry = roundTo(1 - wet, 3);
  const ev = roundTo(sanitized.exposureEv, 2);

  const rExpr = `clip(r(X,Y)*(${dry}+${wet}*pow(2,${ev}*${maskExpr})*(1+${rTintDelta}*${maskExpr})),0,255)`;
  const gExpr = `clip(g(X,Y)*(${dry}+${wet}*pow(2,${ev}*${maskExpr})*(1+${gTintDelta}*${maskExpr})),0,255)`;
  const bExpr = `clip(b(X,Y)*(${dry}+${wet}*pow(2,${ev}*${maskExpr})*(1+${bTintDelta}*${maskExpr})),0,255)`;

  const eqSat = roundTo(clampFinite(1 + Math.abs(tintNorm) * 0.06 * wet, 1, 0.9, 1.15), 3);
  return `geq=r='${rExpr}':g='${gExpr}':b='${bExpr}',eq=saturation=${eqSat}`;
}

function formatSignedEv(ev: number): string {
  const fixed = ev.toFixed(1);
  if (ev > 0) return `+${fixed} EV`;
  return `${fixed} EV`;
}

export function summarizeVideoGraduatedNdConfig(
  config?: Partial<VideoGraduatedNdConfig> | null,
): string {
  const sanitized = normalizeVideoGraduatedNdConfig(config);
  if (!sanitized.enabled || sanitized.mix <= 0) {
    return 'Bypass (no graduated ND filter)';
  }
  const modeLabel = getVideoGraduatedNdModeLabel(sanitized.mode);
  const flags: string[] = [];
  if (sanitized.invertMask) flags.push('Inverted');
  if (sanitized.showMask) flags.push('Mask Preview');
  const flagSuffix = flags.length > 0 ? ` · ${flags.join(' · ')}` : '';
  return `${modeLabel} · ${formatSignedEv(sanitized.exposureEv)} · Feather ${Math.round(sanitized.feather)}% · Angle ${Math.round(sanitized.angleDeg)}° · Mix ${Math.round(sanitized.mix)}%${flagSuffix}`;
}

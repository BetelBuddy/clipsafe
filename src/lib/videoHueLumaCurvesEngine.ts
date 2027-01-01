/**
 * Pro-NLE Phase 98 — Pure Zero-Dep Video Hue-vs-Sat, Hue-vs-Luma & Luma-vs-Sat Secondary Color Curves Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated secondary-curve modes & prototype-safe ReadonlyMap preset lookup
 * - Smooth circular-hue cosine/Hermite weighting & Rec.709 luminance-rolloff saturation attenuation
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoHueLumaCurvesMode =
  | 'hue-vs-sat'
  | 'hue-vs-luma'
  | 'luma-vs-sat'
  | 'full-secondary-curves';

export type VideoHueLumaCurvesPresetId =
  | 'rich-sky-deep-blues'
  | 'clean-skin-desat-shadows'
  | 'vivid-foliage-pop'
  | 'filmic-rolloff-neutrals';

export interface VideoHueLumaCurvesConfig {
  readonly enabled: boolean;
  readonly mode: VideoHueLumaCurvesMode;
  /** Target hue angle in degrees on the circular 0..360° color wheel. */
  readonly targetHueDeg: number;
  /** Half-width angular bandwidth around targetHueDeg in degrees (10..120°). */
  readonly hueBandwidthDeg: number;
  /** Hue-vs-Sat boost/cut percentage (-100..100%). */
  readonly satBoostPct: number;
  /** Hue-vs-Luma luminance shift percentage (-50..50%). */
  readonly lumaShiftPct: number;
  /** Luma-vs-Sat deep-shadow saturation rolloff percentage (0..100%). */
  readonly shadowDesatPct: number;
  /** Luma-vs-Sat bright-highlight saturation rolloff percentage (0..100%). */
  readonly highlightDesatPct: number;
  /** Wet/dry blend in percent (0..100%). */
  readonly mix: number;
}

export interface VideoHueLumaCurvesPreset {
  readonly id: VideoHueLumaCurvesPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoHueLumaCurvesConfig;
}

export interface VideoHueLumaCurvesTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoHueLumaCurvesMode;
  /** Percentage of pixels whose circular-hue weight exceeded 5% (0..100). */
  readonly affectedHuePixelPct: number;
  /** Signed mean saturation delta across all pixels in percentage points (-100..100). */
  readonly meanSaturationDeltaPct: number;
  /** Signed mean Rec.709 luminance delta across all pixels in percentage points (-100..100). */
  readonly meanLumaDeltaPct: number;
  /** Percentage of shadow pixels attenuated by Luma-vs-Sat shadow rolloff (0..100). */
  readonly shadowDesatPixelPct: number;
  /** Percentage of highlight pixels attenuated by Luma-vs-Sat highlight rolloff (0..100). */
  readonly highlightDesatPixelPct: number;
}

export const VIDEO_HUE_LUMA_CURVES_LIMITS = Object.freeze({
  targetHueDegMin: 0,
  targetHueDegMax: 360,
  hueBandwidthDegMin: 10,
  hueBandwidthDegMax: 120,
  satBoostPctMin: -100,
  satBoostPctMax: 100,
  lumaShiftPctMin: -50,
  lumaShiftPctMax: 50,
  shadowDesatPctMin: 0,
  shadowDesatPctMax: 100,
  highlightDesatPctMin: 0,
  highlightDesatPctMax: 100,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG: VideoHueLumaCurvesConfig = Object.freeze({
  enabled: false,
  mode: 'full-secondary-curves',
  targetHueDeg: 215,
  hueBandwidthDeg: 45,
  satBoostPct: 0,
  lumaShiftPct: 0,
  shadowDesatPct: 0,
  highlightDesatPct: 0,
  mix: 0,
});

export function createBypassVideoHueLumaCurvesConfig(): VideoHueLumaCurvesConfig {
  return DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG;
}

export function normalizeVideoHueLumaCurvesMode(
  raw: unknown,
  fallback: VideoHueLumaCurvesMode = DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG.mode,
): VideoHueLumaCurvesMode {
  switch (raw) {
    case 'hue-vs-sat':
    case 'hue-vs-luma':
    case 'luma-vs-sat':
    case 'full-secondary-curves':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoHueLumaCurvesModeLabel(mode: VideoHueLumaCurvesMode): string {
  switch (mode) {
    case 'hue-vs-sat':
      return 'Hue vs Sat';
    case 'hue-vs-luma':
      return 'Hue vs Luma';
    case 'luma-vs-sat':
      return 'Luma vs Sat';
    case 'full-secondary-curves':
      return 'Full Secondary Curves';
    default:
      return 'Full Secondary Curves';
  }
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Computes shortest circular angular distance on a 360° hue wheel in [0, 180].
 */
export function computeCircularHueDistanceDeg(hueA: number, hueB: number): number {
  const diff = (((hueA - hueB) % 360) + 540) % 360 - 180;
  return Math.abs(diff);
}

/**
 * Smooth raised-cosine circular hue weight in [0, 1] around targetHueDeg with half-width bandwidthDeg.
 */
export function computeCircularHueWeight(
  hueDeg: number,
  targetHueDeg: number,
  bandwidthDeg: number,
): number {
  if (bandwidthDeg <= 0) return 0;
  const dist = computeCircularHueDistanceDeg(hueDeg, targetHueDeg);
  if (dist >= bandwidthDeg) return 0;
  const normalized = dist / bandwidthDeg;
  return 0.5 * (1 + Math.cos(Math.PI * normalized));
}

export function normalizeVideoHueLumaCurvesConfig(
  input?: Partial<VideoHueLumaCurvesConfig> | null,
): VideoHueLumaCurvesConfig {
  const base = DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoHueLumaCurvesMode(input.mode, base.mode);
  const targetHueDeg = roundTo(
    clampFinite(
      input.targetHueDeg,
      base.targetHueDeg,
      VIDEO_HUE_LUMA_CURVES_LIMITS.targetHueDegMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.targetHueDegMax,
    ),
    2,
  );
  const hueBandwidthDeg = roundTo(
    clampFinite(
      input.hueBandwidthDeg,
      base.hueBandwidthDeg,
      VIDEO_HUE_LUMA_CURVES_LIMITS.hueBandwidthDegMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.hueBandwidthDegMax,
    ),
    2,
  );
  const satBoostPct = roundTo(
    clampFinite(
      input.satBoostPct,
      base.satBoostPct,
      VIDEO_HUE_LUMA_CURVES_LIMITS.satBoostPctMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.satBoostPctMax,
    ),
    2,
  );
  const lumaShiftPct = roundTo(
    clampFinite(
      input.lumaShiftPct,
      base.lumaShiftPct,
      VIDEO_HUE_LUMA_CURVES_LIMITS.lumaShiftPctMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.lumaShiftPctMax,
    ),
    2,
  );
  const shadowDesatPct = roundTo(
    clampFinite(
      input.shadowDesatPct,
      base.shadowDesatPct,
      VIDEO_HUE_LUMA_CURVES_LIMITS.shadowDesatPctMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.shadowDesatPctMax,
    ),
    2,
  );
  const highlightDesatPct = roundTo(
    clampFinite(
      input.highlightDesatPct,
      base.highlightDesatPct,
      VIDEO_HUE_LUMA_CURVES_LIMITS.highlightDesatPctMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.highlightDesatPctMax,
    ),
    2,
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_HUE_LUMA_CURVES_LIMITS.mixMin,
      VIDEO_HUE_LUMA_CURVES_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    targetHueDeg,
    hueBandwidthDeg,
    satBoostPct,
    lumaShiftPct,
    shadowDesatPct,
    highlightDesatPct,
    mix,
  });
}

function freezePreset(preset: VideoHueLumaCurvesPreset): VideoHueLumaCurvesPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeVideoHueLumaCurvesConfig(preset.config),
  });
}

export const VIDEO_HUE_LUMA_CURVES_PRESETS: ReadonlyArray<VideoHueLumaCurvesPreset> = Object.freeze([
  freezePreset({
    id: 'rich-sky-deep-blues',
    label: 'Rich Sky Deep Blues',
    description:
      'Deepens sky blues (215° ± 50°) with +36% saturation boost, -18% luminance density, and gentle shadow/highlight rolloff',
    config: {
      enabled: true,
      mode: 'full-secondary-curves',
      targetHueDeg: 215,
      hueBandwidthDeg: 50,
      satBoostPct: 36,
      lumaShiftPct: -18,
      shadowDesatPct: 22,
      highlightDesatPct: 18,
      mix: 85,
    },
  }),
  freezePreset({
    id: 'clean-skin-desat-shadows',
    label: 'Clean Skin & Desat Shadows',
    description:
      'Refines warm skin tones (24° ± 38°) with subtle luma lift while cleaning deep shadow and specular highlight color cast',
    config: {
      enabled: true,
      mode: 'full-secondary-curves',
      targetHueDeg: 24,
      hueBandwidthDeg: 38,
      satBoostPct: -12,
      lumaShiftPct: 10,
      shadowDesatPct: 58,
      highlightDesatPct: 38,
      mix: 82,
    },
  }),
  freezePreset({
    id: 'vivid-foliage-pop',
    label: 'Vivid Foliage Pop',
    description:
      'Targeted Hue-vs-Sat boost on natural greens and foliage (115° ± 48°) without shifting skin tones or neutral skies',
    config: {
      enabled: true,
      mode: 'hue-vs-sat',
      targetHueDeg: 115,
      hueBandwidthDeg: 48,
      satBoostPct: 48,
      lumaShiftPct: 0,
      shadowDesatPct: 0,
      highlightDesatPct: 0,
      mix: 90,
    },
  }),
  freezePreset({
    id: 'filmic-rolloff-neutrals',
    label: 'Filmic Rolloff Neutrals',
    description:
      'Pure Luma-vs-Sat attenuation pulling saturation cleanly out of deep blacks (68%) and bright highlights (58%) for cinema neutral rolloff',
    config: {
      enabled: true,
      mode: 'luma-vs-sat',
      targetHueDeg: 215,
      hueBandwidthDeg: 45,
      satBoostPct: 0,
      lumaShiftPct: 0,
      shadowDesatPct: 68,
      highlightDesatPct: 58,
      mix: 88,
    },
  }),
]);

export const VIDEO_HUE_LUMA_CURVES_PRESET_MAP: ReadonlyMap<string, VideoHueLumaCurvesPreset> =
  new Map<string, VideoHueLumaCurvesPreset>(
    VIDEO_HUE_LUMA_CURVES_PRESETS.map((preset) => [preset.id, preset]),
  );

export function getVideoHueLumaCurvesPresetById(id: string): VideoHueLumaCurvesPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_HUE_LUMA_CURVES_PRESET_MAP.get(id) ?? null;
}

function rgbToHueDeg(r: number, g: number, b: number, max: number, chroma: number): number {
  if (chroma <= 1e-6) return 0;
  let hueSegment: number;
  if (max === r) {
    hueSegment = ((g - b) / chroma) % 6;
  } else if (max === g) {
    hueSegment = (b - r) / chroma + 2;
  } else {
    hueSegment = (r - g) / chroma + 4;
  }
  const deg = hueSegment * 60;
  return deg < 0 ? deg + 360 : deg;
}

function rgbToSaturation(max: number, chroma: number): number {
  if (max <= 1e-6) return 0;
  return chroma / max;
}

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const SHADOW_KNEE_LUMA = 0.35;
const HIGHLIGHT_KNEE_LUMA = 0.65;

/**
 * Pure, non-mutating RGBA secondary color-curves processor.
 * - Preserves alpha channel verbatim (`out[i + 3] === rgba[i + 3]`).
 * - Guarantees exact bit-identical copy when `!config.enabled || config.mix === 0`.
 */
export function processVideoHueLumaCurvesRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoHueLumaCurvesConfig> | null,
): Uint8ClampedArray {
  const norm = normalizeVideoHueLumaCurvesConfig(config);
  const out = new Uint8ClampedArray(rgba);

  if (!norm.enabled || norm.mix <= 0 || rgba.length < 4) {
    return out;
  }

  const safeWidth = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = Math.min(Math.floor(rgba.length / 4), safeWidth * safeHeight);
  if (pixelCount <= 0) {
    return out;
  }

  const applyHueSat = norm.mode === 'hue-vs-sat' || norm.mode === 'full-secondary-curves';
  const applyHueLuma = norm.mode === 'hue-vs-luma' || norm.mode === 'full-secondary-curves';
  const applyLumaSat = norm.mode === 'luma-vs-sat' || norm.mode === 'full-secondary-curves';

  const satBoostFrac = norm.satBoostPct / 100;
  const lumaShiftFrac = (norm.lumaShiftPct / 100) * 0.5;
  const shadowDesatFrac = norm.shadowDesatPct / 100;
  const highlightDesatFrac = norm.highlightDesatPct / 100;
  const wetMix = norm.mix / 100;
  const dryMix = 1 - wetMix;

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const luma = rec709Luma(r, g, b);

    let hueWeight = 0;
    if ((applyHueSat || applyHueLuma) && chroma > 1e-4) {
      const hueDeg = rgbToHueDeg(r, g, b, max, chroma);
      const chromaGate = Math.min(1, chroma / 0.05);
      hueWeight =
        computeCircularHueWeight(hueDeg, norm.targetHueDeg, norm.hueBandwidthDeg) * chromaGate;
    }

    let satScale = 1;
    if (applyHueSat && hueWeight > 0 && satBoostFrac !== 0) {
      satScale *= Math.max(0, 1 + satBoostFrac * hueWeight);
    }

    if (applyLumaSat) {
      if (shadowDesatFrac > 0 && luma < SHADOW_KNEE_LUMA) {
        const shadowFactor = smoothstep01((SHADOW_KNEE_LUMA - luma) / SHADOW_KNEE_LUMA);
        satScale *= Math.max(0, 1 - shadowDesatFrac * shadowFactor);
      }
      if (highlightDesatFrac > 0 && luma > HIGHLIGHT_KNEE_LUMA) {
        const highlightFactor = smoothstep01(
          (luma - HIGHLIGHT_KNEE_LUMA) / (1 - HIGHLIGHT_KNEE_LUMA),
        );
        satScale *= Math.max(0, 1 - highlightDesatFrac * highlightFactor);
      }
    }

    let wr = clamp01(luma + (r - luma) * satScale);
    let wg = clamp01(luma + (g - luma) * satScale);
    let wb = clamp01(luma + (b - luma) * satScale);

    if (applyHueLuma && hueWeight > 0 && lumaShiftFrac !== 0) {
      const lumaDelta = lumaShiftFrac * hueWeight;
      wr = clamp01(wr + lumaDelta);
      wg = clamp01(wg + lumaDelta);
      wb = clamp01(wb + lumaDelta);
    }

    const fr = clamp01(r * dryMix + wr * wetMix);
    const fg = clamp01(g * dryMix + wg * wetMix);
    const fb = clamp01(b * dryMix + wb * wetMix);

    out[idx] = Math.round(fr * 255);
    out[idx + 1] = Math.round(fg * 255);
    out[idx + 2] = Math.round(fb * 255);
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for secondary color curves.
 */
export function analyzeVideoHueLumaCurvesTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoHueLumaCurvesConfig> | null,
): VideoHueLumaCurvesTelemetry {
  const norm = normalizeVideoHueLumaCurvesConfig(config);
  const bypassed = !norm.enabled || norm.mix <= 0;

  const safeWidth = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = Math.min(Math.floor(rgba.length / 4), safeWidth * safeHeight);

  if (bypassed || pixelCount <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: norm.mode,
      affectedHuePixelPct: 0,
      meanSaturationDeltaPct: 0,
      meanLumaDeltaPct: 0,
      shadowDesatPixelPct: 0,
      highlightDesatPixelPct: 0,
    });
  }

  const processed = processVideoHueLumaCurvesRgba(rgba, safeWidth, safeHeight, norm);
  const applyHue =
    norm.mode === 'hue-vs-sat' ||
    norm.mode === 'hue-vs-luma' ||
    norm.mode === 'full-secondary-curves';
  const applyLumaSat = norm.mode === 'luma-vs-sat' || norm.mode === 'full-secondary-curves';

  let affectedHueCount = 0;
  let shadowDesatCount = 0;
  let highlightDesatCount = 0;
  let satDeltaSum = 0;
  let lumaDeltaSum = 0;

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const sr = rgba[idx] / 255;
    const sg = rgba[idx + 1] / 255;
    const sb = rgba[idx + 2] / 255;

    const sMax = Math.max(sr, sg, sb);
    const sMin = Math.min(sr, sg, sb);
    const sChroma = sMax - sMin;
    const sLuma = rec709Luma(sr, sg, sb);
    const sSat = rgbToSaturation(sMax, sChroma);

    if (applyHue && sChroma > 1e-4) {
      const hueDeg = rgbToHueDeg(sr, sg, sb, sMax, sChroma);
      const weight =
        computeCircularHueWeight(hueDeg, norm.targetHueDeg, norm.hueBandwidthDeg) *
        Math.min(1, sChroma / 0.05);
      if (weight >= 0.05) {
        affectedHueCount += 1;
      }
    }

    if (applyLumaSat) {
      if (norm.shadowDesatPct > 0 && sLuma < SHADOW_KNEE_LUMA) {
        shadowDesatCount += 1;
      }
      if (norm.highlightDesatPct > 0 && sLuma > HIGHLIGHT_KNEE_LUMA) {
        highlightDesatCount += 1;
      }
    }

    const pr = processed[idx] / 255;
    const pg = processed[idx + 1] / 255;
    const pb = processed[idx + 2] / 255;

    const pMax = Math.max(pr, pg, pb);
    const pMin = Math.min(pr, pg, pb);
    const pSat = rgbToSaturation(pMax, pMax - pMin);
    const pLuma = rec709Luma(pr, pg, pb);

    satDeltaSum += pSat - sSat;
    lumaDeltaSum += pLuma - sLuma;
  }

  return Object.freeze({
    bypassed: false,
    mode: norm.mode,
    affectedHuePixelPct: roundTo((affectedHueCount / pixelCount) * 100, 2),
    meanSaturationDeltaPct: roundTo((satDeltaSum / pixelCount) * 100, 2),
    meanLumaDeltaPct: roundTo((lumaDeltaSum / pixelCount) * 100, 2),
    shadowDesatPixelPct: roundTo((shadowDesatCount / pixelCount) * 100, 2),
    highlightDesatPixelPct: roundTo((highlightDesatCount / pixelCount) * 100, 2),
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for secondary color curves.
 * Returns `'null'` on bypass, otherwise deterministic `hue`/`eq`/`curves` filtergraph string.
 */
export function buildVideoHueLumaCurvesFiltergraph(
  config?: Partial<VideoHueLumaCurvesConfig> | null,
): string {
  const norm = normalizeVideoHueLumaCurvesConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'null';
  }

  const mixScale = norm.mix / 100;
  const parts: string[] = [];

  switch (norm.mode) {
    case 'hue-vs-sat': {
      const satMult = clampFinite(1 + (norm.satBoostPct / 100) * mixScale, 1, 0, 2);
      parts.push(`hue=s=${satMult.toFixed(3)}`);
      break;
    }
    case 'hue-vs-luma': {
      const brightness = clampFinite((norm.lumaShiftPct / 100) * 0.35 * mixScale, 0, -0.5, 0.5);
      parts.push(`eq=brightness=${brightness.toFixed(3)}`);
      break;
    }
    case 'luma-vs-sat': {
      const avgDesat = ((norm.shadowDesatPct + norm.highlightDesatPct) / 200) * mixScale;
      const satMult = clampFinite(1 - avgDesat * 0.6, 1, 0, 2);
      const shadowPoint = clampFinite(0.15 + (norm.shadowDesatPct / 100) * 0.04 * mixScale, 0.15, 0.05, 0.3);
      const highlightPoint = clampFinite(
        0.85 - (norm.highlightDesatPct / 100) * 0.04 * mixScale,
        0.85,
        0.7,
        0.95,
      );
      parts.push(
        `eq=saturation=${satMult.toFixed(3)},curves=all='0/0 0.15/${shadowPoint.toFixed(3)} 0.5/0.5 0.85/${highlightPoint.toFixed(3)} 1/1'`,
      );
      break;
    }
    case 'full-secondary-curves':
    default: {
      const satMult = clampFinite(
        1 + ((norm.satBoostPct - (norm.shadowDesatPct + norm.highlightDesatPct) * 0.25) / 100) * mixScale,
        1,
        0,
        2,
      );
      const brightness = clampFinite((norm.lumaShiftPct / 100) * 0.3 * mixScale, 0, -0.5, 0.5);
      const shadowPoint = clampFinite(0.15 + (norm.shadowDesatPct / 100) * 0.03 * mixScale, 0.15, 0.05, 0.3);
      const highlightPoint = clampFinite(
        0.85 - (norm.highlightDesatPct / 100) * 0.03 * mixScale,
        0.85,
        0.7,
        0.95,
      );
      parts.push(
        `hue=s=${satMult.toFixed(3)},eq=brightness=${brightness.toFixed(3)},curves=all='0/0 0.15/${shadowPoint.toFixed(3)} 0.5/0.5 0.85/${highlightPoint.toFixed(3)} 1/1'`,
      );
      break;
    }
  }

  return parts.join(',');
}

/**
 * Human-readable summary of the active secondary color-curves state.
 */
export function summarizeVideoHueLumaCurvesConfig(
  config?: Partial<VideoHueLumaCurvesConfig> | null,
): string {
  const norm = normalizeVideoHueLumaCurvesConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'Bypass (no secondary color curves)';
  }

  const modeLabel = getVideoHueLumaCurvesModeLabel(norm.mode);
  const satSign = norm.satBoostPct >= 0 ? '+' : '';
  const lumaSign = norm.lumaShiftPct >= 0 ? '+' : '';

  switch (norm.mode) {
    case 'hue-vs-sat':
      return `${modeLabel} · ${Math.round(norm.targetHueDeg)}° ±${Math.round(norm.hueBandwidthDeg)}° · Sat ${satSign}${Math.round(norm.satBoostPct)}% · Mix ${Math.round(norm.mix)}%`;
    case 'hue-vs-luma':
      return `${modeLabel} · ${Math.round(norm.targetHueDeg)}° ±${Math.round(norm.hueBandwidthDeg)}° · Luma ${lumaSign}${Math.round(norm.lumaShiftPct)}% · Mix ${Math.round(norm.mix)}%`;
    case 'luma-vs-sat':
      return `${modeLabel} · Shadow Desat ${Math.round(norm.shadowDesatPct)}% · Highlight Desat ${Math.round(norm.highlightDesatPct)}% · Mix ${Math.round(norm.mix)}%`;
    case 'full-secondary-curves':
    default:
      return `${modeLabel} · ${Math.round(norm.targetHueDeg)}° ±${Math.round(norm.hueBandwidthDeg)}° · Sat ${satSign}${Math.round(norm.satBoostPct)}% · Luma ${lumaSign}${Math.round(norm.lumaShiftPct)}% · Shd ${Math.round(norm.shadowDesatPct)}% / Hi ${Math.round(norm.highlightDesatPct)}% · Mix ${Math.round(norm.mix)}%`;
  }
}

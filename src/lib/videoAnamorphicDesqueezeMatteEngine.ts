/**
 * Pro-NLE Phase 112 — Pure Zero-Dep Video Anamorphic De-Squeeze, Cinema Aspect Framing
 * & Letterbox Matte Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated anamorphic / framing modes & prototype-safe ReadonlyMap preset lookup
 * - Bilinear horizontal anamorphic de-squeeze resampling with pan/crop framing,
 *   configurable cinema letterbox/pillarbox matte bars with soft edge feathering,
 *   optional subtle cinema framing guide lines, and verbatim alpha preservation
 * - Exact bit-identical non-mutating bypass when disabled or mix <= 0
 */

export type VideoAnamorphicDesqueezeMatteMode =
  | 'anamorphic-133x'
  | 'anamorphic-15x'
  | 'anamorphic-2x-scope'
  | 'cinema-matte-crop';

export type VideoAnamorphicDesqueezeMattePresetId =
  | 'sirui-133x-widescreen'
  | 'atlas-2x-cinemascope'
  | 'dci-239-letterbox-matte'
  | 'imax-190-framing-guide';

export type VideoAnamorphicLetterboxOrientation = 'none' | 'letterbox' | 'pillarbox';

export interface VideoAnamorphicDesqueezeMatteConfig {
  readonly enabled: boolean;
  readonly mode: VideoAnamorphicDesqueezeMatteMode;
  /** Horizontal anamorphic de-squeeze multiplier (1.0..2.2). */
  readonly squeezeRatio: number;
  /** Target cinema framing aspect ratio width/height (1.33..2.76). */
  readonly targetAspect: number;
  /** Horizontal framing pan offset in percent (-50..50). */
  readonly panX: number;
  /** Vertical framing pan offset in percent (-50..50). */
  readonly panY: number;
  /** Letterbox / pillarbox matte bar opacity in percent (0..100). */
  readonly matteOpacity: number;
  /** Matte bar edge feather softness in pixels (0..16). */
  readonly matteSoftnessPx: number;
  /** Render subtle cinema framing & 90% action-safe guide lines inside the active frame. */
  readonly showSafeGuides: boolean;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoAnamorphicDesqueezeMattePreset {
  readonly id: VideoAnamorphicDesqueezeMattePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoAnamorphicDesqueezeMatteConfig;
}

export interface VideoAnamorphicDesqueezeMatteTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoAnamorphicDesqueezeMatteMode;
  readonly modeLabel: string;
  /** Effective optical horizontal de-squeeze ratio applied (1.0 in pure matte crop mode). */
  readonly effectiveSqueezeRatio: number;
  /** Target cinema framing aspect ratio (width / height). */
  readonly targetAspect: number;
  /** Active unmatted image width as percentage of frame width (0..100). */
  readonly activeWidthPct: number;
  /** Active unmatted image height as percentage of frame height (0..100). */
  readonly activeHeightPct: number;
  /** Percentage of total frame area covered by matte bars (0..100). */
  readonly matteCoveragePct: number;
  /** Orientation of applied cinema matte bars. */
  readonly letterboxOrientation: VideoAnamorphicLetterboxOrientation;
}

export const VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS = Object.freeze({
  squeezeRatioMin: 1.0,
  squeezeRatioMax: 2.2,
  targetAspectMin: 1.33,
  targetAspectMax: 2.76,
  panXMin: -50,
  panXMax: 50,
  panYMin: -50,
  panYMax: 50,
  matteOpacityMin: 0,
  matteOpacityMax: 100,
  matteSoftnessPxMin: 0,
  matteSoftnessPxMax: 16,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG: VideoAnamorphicDesqueezeMatteConfig =
  Object.freeze({
    enabled: false,
    mode: 'anamorphic-133x',
    squeezeRatio: 1.0,
    targetAspect: 2.39,
    panX: 0,
    panY: 0,
    matteOpacity: 100,
    matteSoftnessPx: 0,
    showSafeGuides: false,
    mix: 0,
  });

export function createBypassVideoAnamorphicDesqueezeMatteConfig(): VideoAnamorphicDesqueezeMatteConfig {
  return DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG;
}

export function normalizeVideoAnamorphicDesqueezeMatteMode(
  raw: unknown,
  fallback: VideoAnamorphicDesqueezeMatteMode = DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.mode,
): VideoAnamorphicDesqueezeMatteMode {
  switch (raw) {
    case 'anamorphic-133x':
    case 'anamorphic-15x':
    case 'anamorphic-2x-scope':
    case 'cinema-matte-crop':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoAnamorphicDesqueezeMatteModeLabel(
  mode: VideoAnamorphicDesqueezeMatteMode,
): string {
  switch (mode) {
    case 'anamorphic-133x':
      return '1.33x Anamorphic';
    case 'anamorphic-15x':
      return '1.5x Anamorphic';
    case 'anamorphic-2x-scope':
      return '2.0x Scope';
    case 'cinema-matte-crop':
      return 'Cinema Matte Crop';
  }
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  if (numeric < min) return min;
  if (numeric > max) return max;
  return numeric;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo2(value: number): number {
  return Math.round(value * 100) / 100;
}

function smoothstep01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

export function sanitizeVideoAnamorphicDesqueezeMatteConfig(
  input?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): VideoAnamorphicDesqueezeMatteConfig {
  const src = input ?? {};
  const enabled = Boolean(src.enabled);
  const mode = normalizeVideoAnamorphicDesqueezeMatteMode(
    src.mode,
    DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.mode,
  );
  const squeezeRatio = roundTo2(
    clampFinite(
      src.squeezeRatio,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.squeezeRatioMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.squeezeRatioMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.squeezeRatio,
    ),
  );
  const targetAspect = roundTo2(
    clampFinite(
      src.targetAspect,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.targetAspectMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.targetAspectMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.targetAspect,
    ),
  );
  const panX = roundTo2(
    clampFinite(
      src.panX,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.panXMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.panXMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.panX,
    ),
  );
  const panY = roundTo2(
    clampFinite(
      src.panY,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.panYMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.panYMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.panY,
    ),
  );
  const matteOpacity = roundTo2(
    clampFinite(
      src.matteOpacity,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.matteOpacityMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.matteOpacityMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.matteOpacity,
    ),
  );
  const matteSoftnessPx = Math.round(
    clampFinite(
      src.matteSoftnessPx,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.matteSoftnessPxMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.matteSoftnessPxMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.matteSoftnessPx,
    ),
  );
  const showSafeGuides = Boolean(src.showSafeGuides);
  const mix = roundTo2(
    clampFinite(
      src.mix,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.mixMin,
      VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS.mixMax,
      DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG.mix,
    ),
  );

  return Object.freeze({
    enabled,
    mode,
    squeezeRatio,
    targetAspect,
    panX,
    panY,
    matteOpacity,
    matteSoftnessPx,
    showSafeGuides,
    mix,
  });
}

export function isVideoAnamorphicDesqueezeMatteBypassed(
  config?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): boolean {
  const cfg = sanitizeVideoAnamorphicDesqueezeMatteConfig(config);
  return !cfg.enabled || cfg.mix <= 0;
}

export const VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS: readonly VideoAnamorphicDesqueezeMattePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'sirui-133x-widescreen' as const,
      label: 'Sirui 1.33x Widescreen',
      description:
        'Classic 1.33x anamorphic de-squeeze converting 16:9 sensor footage into true 2.39:1 widescreen cinema framing.',
      config: Object.freeze({
        enabled: true,
        mode: 'anamorphic-133x' as const,
        squeezeRatio: 1.33,
        targetAspect: 2.39,
        panX: 0,
        panY: 0,
        matteOpacity: 100,
        matteSoftnessPx: 0,
        showSafeGuides: false,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'atlas-2x-cinemascope' as const,
      label: 'Atlas 2x CinemaScope',
      description:
        'True 2.0x anamorphic CinemaScope de-squeeze with DCI 2.39:1 scope framing and subtle 2px cinema matte feathering.',
      config: Object.freeze({
        enabled: true,
        mode: 'anamorphic-2x-scope' as const,
        squeezeRatio: 2.0,
        targetAspect: 2.39,
        panX: 0,
        panY: 0,
        matteOpacity: 100,
        matteSoftnessPx: 2,
        showSafeGuides: false,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'dci-239-letterbox-matte' as const,
      label: 'DCI 2.39 Letterbox Matte',
      description:
        'Spherical 1.0x DCI 2.39:1 widescreen letterbox matte crop with vertical framing control and soft 2px bar edges.',
      config: Object.freeze({
        enabled: true,
        mode: 'cinema-matte-crop' as const,
        squeezeRatio: 1.0,
        targetAspect: 2.39,
        panX: 0,
        panY: 0,
        matteOpacity: 96,
        matteSoftnessPx: 2,
        showSafeGuides: false,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'imax-190-framing-guide' as const,
      label: 'IMAX 1.90 Framing Guide',
      description:
        '1.5x anamorphic de-squeeze framed to IMAX 1.90:1 with translucent 82% matte bars and cinema safe-zone guide overlays.',
      config: Object.freeze({
        enabled: true,
        mode: 'anamorphic-15x' as const,
        squeezeRatio: 1.5,
        targetAspect: 1.9,
        panX: 0,
        panY: 0,
        matteOpacity: 82,
        matteSoftnessPx: 4,
        showSafeGuides: true,
        mix: 95,
      }),
    }),
  ]);

export const VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESET_MAP: ReadonlyMap<
  string,
  VideoAnamorphicDesqueezeMattePreset
> = new Map<string, VideoAnamorphicDesqueezeMattePreset>(
  VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoAnamorphicDesqueezeMattePresetById(
  id: unknown,
): VideoAnamorphicDesqueezeMattePreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESET_MAP.get(id) ?? null;
}

interface ComputedFramingGeometry {
  readonly effectiveSqueezeRatio: number;
  readonly activeX0: number;
  readonly activeX1: number;
  readonly activeY0: number;
  readonly activeY1: number;
  readonly activeW: number;
  readonly activeH: number;
  readonly orientation: VideoAnamorphicLetterboxOrientation;
}

function getEffectiveSqueezeRatio(cfg: VideoAnamorphicDesqueezeMatteConfig): number {
  if (cfg.mode === 'cinema-matte-crop') {
    return 1.0;
  }
  return cfg.squeezeRatio;
}

function computeFramingGeometry(
  width: number,
  height: number,
  cfg: VideoAnamorphicDesqueezeMatteConfig,
): ComputedFramingGeometry {
  const srcAspect = width / height;
  const effectiveSqueezeRatio = getEffectiveSqueezeRatio(cfg);
  const aspectDelta = cfg.targetAspect - srcAspect;

  let activeW = width;
  let activeH = height;
  let orientation: VideoAnamorphicLetterboxOrientation = 'none';

  if (aspectDelta > 0.01) {
    // Letterbox (top & bottom cinema matte bars)
    activeW = width;
    activeH = Math.max(1, Math.min(height, width / cfg.targetAspect));
    orientation = 'letterbox';
  } else if (aspectDelta < -0.01) {
    // Pillarbox (left & right cinema matte bars)
    activeH = height;
    activeW = Math.max(1, Math.min(width, height * cfg.targetAspect));
    orientation = 'pillarbox';
  }

  const activeX0 = (width - activeW) * 0.5;
  const activeY0 = (height - activeH) * 0.5;

  return {
    effectiveSqueezeRatio,
    activeX0,
    activeX1: activeX0 + activeW,
    activeY0,
    activeY1: activeY0 + activeH,
    activeW,
    activeH,
    orientation,
  };
}

/**
 * Bilinear RGB sampler from a source RGBA buffer with clamped coordinates.
 */
function sampleBilinearRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
): [number, number, number] {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
  const cy = sy < 0 ? 0 : sy > maxY ? maxY : sy;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;
  const fx = cx - x0;
  const fy = cy - y0;
  const invFx = 1 - fx;
  const invFy = 1 - fy;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const w00 = invFx * invFy;
  const w10 = fx * invFy;
  const w01 = invFx * fy;
  const w11 = fx * fy;

  const r = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
  const g =
    rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
  const b =
    rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;

  return [r, g, b];
}

/**
 * Pure non-mutating bilinear RGBA processor for Video Anamorphic De-Squeeze,
 * Cinema Aspect Framing & Letterbox Matte.
 */
export function processVideoAnamorphicDesqueezeMatteRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): Uint8ClampedArray {
  const cfg = sanitizeVideoAnamorphicDesqueezeMatteConfig(config);
  const out = new Uint8ClampedArray(rgba);

  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  const expectedLength = safeW * safeH * 4;
  if (
    !Number.isFinite(safeW) ||
    !Number.isFinite(safeH) ||
    safeW <= 0 ||
    safeH <= 0 ||
    rgba.length < expectedLength
  ) {
    return out;
  }

  // Exact bit-identical non-mutating bypass when disabled or mix <= 0
  if (!cfg.enabled || cfg.mix <= 0) {
    return out;
  }

  const geom = computeFramingGeometry(safeW, safeH, cfg);
  const srcAspect = safeW / safeH;
  const desqueezedAspect = srcAspect * geom.effectiveSqueezeRatio;

  // Source sampling window that fills the active viewport with true de-squeezed geometry
  let sampleSpanW = safeW;
  let sampleSpanH = safeH;
  if (desqueezedAspect >= cfg.targetAspect) {
    sampleSpanH = safeH;
    sampleSpanW = Math.max(1, safeW * (cfg.targetAspect / desqueezedAspect));
  } else {
    sampleSpanW = safeW;
    sampleSpanH = Math.max(1, safeH * (desqueezedAspect / cfg.targetAspect));
  }

  // Pan offsets move across available overscan plus gentle framing shift
  const panSlackX = Math.max(safeW * 0.15, (safeW - sampleSpanW) * 0.5);
  const panSlackY = Math.max(safeH * 0.15, (safeH - sampleSpanH) * 0.5);
  const srcCenterX = (safeW - 1) * 0.5 + (cfg.panX / 50) * panSlackX;
  const srcCenterY = (safeH - 1) * 0.5 + (cfg.panY / 50) * panSlackY;

  const matteOpacityNorm = cfg.matteOpacity / 100;
  const softness = cfg.matteSoftnessPx;
  const wet = cfg.mix / 100;
  const dry = 1 - wet;

  // Safe guide coordinates (outer active edge + 90% action-safe box + center reticle)
  const guideOuterX0 = Math.round(geom.activeX0);
  const guideOuterX1 = Math.max(guideOuterX0, Math.round(geom.activeX1) - 1);
  const guideOuterY0 = Math.round(geom.activeY0);
  const guideOuterY1 = Math.max(guideOuterY0, Math.round(geom.activeY1) - 1);
  const insetX = Math.max(1, Math.round(geom.activeW * 0.05));
  const insetY = Math.max(1, Math.round(geom.activeH * 0.05));
  const safeX0 = guideOuterX0 + insetX;
  const safeX1 = Math.max(safeX0, guideOuterX1 - insetX);
  const safeY0 = guideOuterY0 + insetY;
  const safeY1 = Math.max(safeY0, guideOuterY1 - insetY);
  const midX = Math.floor(safeW * 0.5);
  const midY = Math.floor(safeH * 0.5);
  const tickLen = Math.max(2, Math.min(10, Math.round(Math.min(geom.activeW, geom.activeH) * 0.06)));

  for (let y = 0; y < safeH; y++) {
    const py = y + 0.5;
    const distY =
      py < geom.activeY0 ? geom.activeY0 - py : py > geom.activeY1 ? py - geom.activeY1 : 0;
    const insideY =
      py >= geom.activeY0 && py <= geom.activeY1
        ? Math.min(py - geom.activeY0, geom.activeY1 - py)
        : -distY;

    const normV = (py - (geom.activeY0 + geom.activeH * 0.5)) / geom.activeH;
    const sy = srcCenterY + normV * sampleSpanH;

    for (let x = 0; x < safeW; x++) {
      const idx = (y * safeW + x) * 4;
      const srcR = rgba[idx];
      const srcG = rgba[idx + 1];
      const srcB = rgba[idx + 2];
      const srcA = rgba[idx + 3];

      const px = x + 0.5;
      const distX =
        px < geom.activeX0 ? geom.activeX0 - px : px > geom.activeX1 ? px - geom.activeX1 : 0;
      const insideX =
        px >= geom.activeX0 && px <= geom.activeX1
          ? Math.min(px - geom.activeX0, geom.activeX1 - px)
          : -distX;

      // Signed distance outside active framing window (> 0 outside, <= 0 inside)
      const signedOutside = -Math.min(insideX, insideY);

      const normU = (px - (geom.activeX0 + geom.activeW * 0.5)) / geom.activeW;
      const sx = srcCenterX + normU * sampleSpanW;

      const [sampledR, sampledG, sampledB] = sampleBilinearRgb(rgba, safeW, safeH, sx, sy);

      // Compute letterbox / pillarbox matte blend factor
      let matteFactor = 0;
      if (softness <= 0) {
        matteFactor = signedOutside > 0 ? 1 : 0;
      } else {
        const t = (signedOutside + softness * 0.5) / softness;
        matteFactor = smoothstep01(t);
      }

      const matteKeep = 1 - matteFactor * matteOpacityNorm;
      let procR = sampledR * matteKeep;
      let procG = sampledG * matteKeep;
      let procB = sampledB * matteKeep;

      // Optional subtle cinema framing & action-safe guide lines
      if (cfg.showSafeGuides) {
        const onOuterBorder =
          (y === guideOuterY0 || y === guideOuterY1) && x >= guideOuterX0 && x <= guideOuterX1
            ? true
            : (x === guideOuterX0 || x === guideOuterX1) && y >= guideOuterY0 && y <= guideOuterY1;
        const onSafeBox =
          (y === safeY0 || y === safeY1) && x >= safeX0 && x <= safeX1
            ? true
            : (x === safeX0 || x === safeX1) && y >= safeY0 && y <= safeY1;
        const onCenterReticle =
          (y === midY && Math.abs(x - midX) <= tickLen) ||
          (x === midX && Math.abs(y - midY) <= tickLen);

        if (onOuterBorder || onSafeBox || onCenterReticle) {
          const guideAlpha = onOuterBorder ? 0.36 : 0.28;
          procR = procR * (1 - guideAlpha) + 245 * guideAlpha;
          procG = procG * (1 - guideAlpha) + 210 * guideAlpha;
          procB = procB * (1 - guideAlpha) + 120 * guideAlpha;
        }
      }

      out[idx] = clampByte(srcR * dry + procR * wet);
      out[idx + 1] = clampByte(srcG * dry + procG * wet);
      out[idx + 2] = clampByte(srcB * dry + procB * wet);
      // Verbatim alpha preservation
      out[idx + 3] = srcA;
    }
  }

  return out;
}

/**
 * Deterministic telemetry for Video Anamorphic De-Squeeze, Cinema Aspect Framing
 * & Letterbox Matte.
 */
export function analyzeVideoAnamorphicDesqueezeMatteTelemetry(
  width: number,
  height: number,
  config?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): VideoAnamorphicDesqueezeMatteTelemetry {
  const cfg = sanitizeVideoAnamorphicDesqueezeMatteConfig(config);
  const modeLabel = getVideoAnamorphicDesqueezeMatteModeLabel(cfg.mode);
  const safeW = Math.floor(width);
  const safeH = Math.floor(height);

  if (!Number.isFinite(safeW) || !Number.isFinite(safeH) || safeW <= 0 || safeH <= 0) {
    return Object.freeze({
      bypassed: !cfg.enabled || cfg.mix <= 0,
      mode: cfg.mode,
      modeLabel,
      effectiveSqueezeRatio: 1.0,
      targetAspect: cfg.targetAspect,
      activeWidthPct: 0,
      activeHeightPct: 0,
      matteCoveragePct: 0,
      letterboxOrientation: 'none',
    });
  }

  if (!cfg.enabled || cfg.mix <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: cfg.mode,
      modeLabel,
      effectiveSqueezeRatio: 1.0,
      targetAspect: cfg.targetAspect,
      activeWidthPct: 100,
      activeHeightPct: 100,
      matteCoveragePct: 0,
      letterboxOrientation: 'none',
    });
  }

  const geom = computeFramingGeometry(safeW, safeH, cfg);
  const activeWidthPct = roundTo2((geom.activeW / safeW) * 100);
  const activeHeightPct = roundTo2((geom.activeH / safeH) * 100);
  const activeAreaFraction = (geom.activeW * geom.activeH) / (safeW * safeH);
  const matteCoveragePct = roundTo2(Math.max(0, Math.min(100, (1 - activeAreaFraction) * 100)));

  return Object.freeze({
    bypassed: false,
    mode: cfg.mode,
    modeLabel,
    effectiveSqueezeRatio: roundTo2(geom.effectiveSqueezeRatio),
    targetAspect: cfg.targetAspect,
    activeWidthPct,
    activeHeightPct,
    matteCoveragePct,
    letterboxOrientation: geom.orientation,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for Video Anamorphic De-Squeeze,
 * Cinema Aspect Framing & Letterbox Matte. Returns `'null'` on bypass.
 */
export function buildVideoAnamorphicDesqueezeMatteFiltergraph(
  config?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): string {
  const cfg = sanitizeVideoAnamorphicDesqueezeMatteConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'null';
  }

  const effectiveSqueeze = roundTo2(getEffectiveSqueezeRatio(cfg));
  const aspect = roundTo2(cfg.targetAspect);
  const panXNorm = roundTo2(cfg.panX / 100);
  const panYNorm = roundTo2(cfg.panY / 100);
  const matteAlpha = roundTo2(cfg.matteOpacity / 100);

  const stages: string[] = [];

  if (effectiveSqueeze > 1.0) {
    stages.push(`scale=trunc(iw*${effectiveSqueeze}/2)*2:ih:flags=bicubic`);
  }

  stages.push(
    `crop=w='trunc(min(iw\\,ih*${aspect})/2)*2':h='trunc(min(ih\\,iw/${aspect})/2)*2':x='max(0\\,min(iw-ow\\,(iw-ow)/2+${panXNorm}*iw))':y='max(0\\,min(ih-oh\\,(ih-oh)/2+${panYNorm}*ih))'`,
  );

  if (matteAlpha > 0) {
    stages.push(
      `pad=w='max(iw\\,trunc(ih*${aspect}/2)*2)':h='max(ih\\,trunc(iw/${aspect}/2)*2)':x='(ow-iw)/2':y='(oh-ih)/2':color=black@${matteAlpha}`,
    );
  }

  if (cfg.showSafeGuides) {
    stages.push(
      `drawbox=x='trunc(iw*0.05)':y='trunc(ih*0.05)':w='trunc(iw*0.90)':h='trunc(ih*0.90)':color=0xF5D278@0.35:t=2`,
    );
  }

  return stages.join(',');
}

/**
 * Concise single-line status readout for the Astryx VideoScopesPanel UI.
 */
export function summarizeVideoAnamorphicDesqueezeMatteConfig(
  config?: Partial<VideoAnamorphicDesqueezeMatteConfig> | null,
): string {
  const cfg = sanitizeVideoAnamorphicDesqueezeMatteConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (native frame aspect)';
  }

  const label = getVideoAnamorphicDesqueezeMatteModeLabel(cfg.mode);
  const effectiveSqueeze = getEffectiveSqueezeRatio(cfg).toFixed(2);
  const aspectStr = cfg.targetAspect.toFixed(2);
  const mattePct = Math.round(cfg.matteOpacity);
  const guidesStr = cfg.showSafeGuides ? 'Guides On' : 'Guides Off';
  const mixPct = Math.round(cfg.mix);

  return `${label} · ${effectiveSqueeze}x → ${aspectStr}:1 · Matte ${mattePct}% · ${guidesStr} · Mix ${mixPct}%`;
}

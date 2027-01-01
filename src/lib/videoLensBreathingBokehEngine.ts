/**
 * Pro-NLE Phase 108 — Pure Zero-Dep Video Anamorphic Lens Breathing,
 * Focus Rack Blur & Iris Bokeh Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated optical modes & prototype-safe ReadonlyMap preset lookup
 * - Bilinear breathing-zoom magnification centered on the frame + spatially varying
 *   anisotropic oval bokeh blur weighted by radial/vertical focus-plane distance +
 *   specular bokeh highlight bloom
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoLensBreathingBokehMode =
  | 'focus-rack-pull'
  | 'anamorphic-oval-bokeh'
  | 'portrait-iris-falloff'
  | 'cinematic-breathing-zoom';

export type VideoLensBreathingBokehPresetId =
  | 'cinema-focus-rack'
  | 'anamorphic-oval-iris'
  | 'shallow-portrait-f14'
  | 'subtle-lens-breathe';

export interface VideoLensBreathingBokehConfig {
  readonly enabled: boolean;
  readonly mode: VideoLensBreathingBokehMode;
  /** Focus rack pull progression in percent (0..100). */
  readonly focusPull: number;
  /** Maximum optical circle-of-confusion blur radius in pixels (0..12). */
  readonly blurRadiusPx: number;
  /** Focus-breathing optical magnification in percent (0..12). */
  readonly breathingZoomPct: number;
  /** Anamorphic bokeh vertical-to-horizontal stretch ratio (1..2). */
  readonly anamorphicRatio: number;
  /** Specular bokeh highlight bloom intensity in percent (0..100). */
  readonly bokehHighlightBoost: number;
  /** Vertical focal plane center as percent of frame height (10..90). */
  readonly focusCenterY: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoLensBreathingBokehPreset {
  readonly id: VideoLensBreathingBokehPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoLensBreathingBokehConfig;
}

export interface VideoLensBreathingBokehTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoLensBreathingBokehMode;
  /** Effective breathing magnification factor (>= 1.0). */
  readonly effectiveZoomFactor: number;
  /** Effective peak blur radius in pixels after focus pull & mode weighting. */
  readonly effectiveBlurPx: number;
  /** Effective vertical anamorphic stretch ratio (1..2). */
  readonly anamorphicRatio: number;
  /** Specular highlight bloom multiplier (>= 1.0). */
  readonly peakBokehHighlightGain: number;
  /** Estimated percentage of frame pixels inside the crisp focal band (0..100). */
  readonly focusBandCoveragePct: number;
  /** Mean absolute Rec.709 luminance delta across frame (0..255). */
  readonly meanLumaDelta: number;
}

interface LensOpticalModeProfile {
  readonly verticalWeight: number;
  readonly radialWeight: number;
  readonly globalBlurFloor: number;
  readonly focusBandHalfWidth: number;
  readonly zoomMultiplier: number;
  readonly highlightThreshold: number;
  readonly highlightGainScale: number;
}

export const VIDEO_LENS_BREATHING_BOKEH_LIMITS = Object.freeze({
  focusPullMin: 0,
  focusPullMax: 100,
  blurRadiusPxMin: 0,
  blurRadiusPxMax: 12,
  breathingZoomPctMin: 0,
  breathingZoomPctMax: 12,
  anamorphicRatioMin: 1,
  anamorphicRatioMax: 2,
  bokehHighlightBoostMin: 0,
  bokehHighlightBoostMax: 100,
  focusCenterYMin: 10,
  focusCenterYMax: 90,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG: VideoLensBreathingBokehConfig =
  Object.freeze({
    enabled: false,
    mode: 'focus-rack-pull',
    focusPull: 0,
    blurRadiusPx: 0,
    breathingZoomPct: 0,
    anamorphicRatio: 1,
    bokehHighlightBoost: 0,
    focusCenterY: 50,
    mix: 0,
  });

export function createBypassVideoLensBreathingBokehConfig(): VideoLensBreathingBokehConfig {
  return DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG;
}

export function normalizeVideoLensBreathingBokehMode(
  raw: unknown,
  fallback: VideoLensBreathingBokehMode = DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.mode,
): VideoLensBreathingBokehMode {
  switch (raw) {
    case 'focus-rack-pull':
    case 'anamorphic-oval-bokeh':
    case 'portrait-iris-falloff':
    case 'cinematic-breathing-zoom':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoLensBreathingBokehModeLabel(
  mode: VideoLensBreathingBokehMode,
): string {
  switch (mode) {
    case 'focus-rack-pull':
      return 'Focus Rack Pull';
    case 'anamorphic-oval-bokeh':
      return 'Anamorphic Oval Bokeh';
    case 'portrait-iris-falloff':
      return 'Portrait Iris Falloff';
    case 'cinematic-breathing-zoom':
      return 'Cinematic Breathing Zoom';
    default:
      return 'Focus Rack Pull';
  }
}

function getModeProfile(mode: VideoLensBreathingBokehMode): LensOpticalModeProfile {
  switch (mode) {
    case 'focus-rack-pull':
      return {
        verticalWeight: 0.72,
        radialWeight: 0.28,
        globalBlurFloor: 0.28,
        focusBandHalfWidth: 0.16,
        zoomMultiplier: 1.0,
        highlightThreshold: 192,
        highlightGainScale: 0.45,
      };
    case 'anamorphic-oval-bokeh':
      return {
        verticalWeight: 0.45,
        radialWeight: 0.55,
        globalBlurFloor: 0.18,
        focusBandHalfWidth: 0.18,
        zoomMultiplier: 0.85,
        highlightThreshold: 178,
        highlightGainScale: 0.65,
      };
    case 'portrait-iris-falloff':
      return {
        verticalWeight: 0.25,
        radialWeight: 0.75,
        globalBlurFloor: 0.06,
        focusBandHalfWidth: 0.22,
        zoomMultiplier: 0.65,
        highlightThreshold: 186,
        highlightGainScale: 0.52,
      };
    case 'cinematic-breathing-zoom':
      return {
        verticalWeight: 0.5,
        radialWeight: 0.5,
        globalBlurFloor: 0.12,
        focusBandHalfWidth: 0.28,
        zoomMultiplier: 1.2,
        highlightThreshold: 202,
        highlightGainScale: 0.32,
      };
    default:
      return {
        verticalWeight: 0.72,
        radialWeight: 0.28,
        globalBlurFloor: 0.28,
        focusBandHalfWidth: 0.16,
        zoomMultiplier: 1.0,
        highlightThreshold: 192,
        highlightGainScale: 0.45,
      };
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

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

export function sanitizeVideoLensBreathingBokehConfig(
  raw?: Partial<VideoLensBreathingBokehConfig> | null,
): VideoLensBreathingBokehConfig {
  const src = raw ?? {};
  const mode = normalizeVideoLensBreathingBokehMode(
    src.mode,
    DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.mode,
  );
  const focusPull = roundTo(
    clampFinite(
      src.focusPull,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.focusPull,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.focusPullMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.focusPullMax,
    ),
    1,
  );
  const blurRadiusPx = roundTo(
    clampFinite(
      src.blurRadiusPx,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.blurRadiusPx,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.blurRadiusPxMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.blurRadiusPxMax,
    ),
    2,
  );
  const breathingZoomPct = roundTo(
    clampFinite(
      src.breathingZoomPct,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.breathingZoomPct,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.breathingZoomPctMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.breathingZoomPctMax,
    ),
    2,
  );
  const anamorphicRatio = roundTo(
    clampFinite(
      src.anamorphicRatio,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.anamorphicRatio,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.anamorphicRatioMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.anamorphicRatioMax,
    ),
    2,
  );
  const bokehHighlightBoost = roundTo(
    clampFinite(
      src.bokehHighlightBoost,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.bokehHighlightBoost,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.bokehHighlightBoostMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.bokehHighlightBoostMax,
    ),
    1,
  );
  const focusCenterY = roundTo(
    clampFinite(
      src.focusCenterY,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.focusCenterY,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.focusCenterYMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.focusCenterYMax,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(
      src.mix,
      DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG.mix,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.mixMin,
      VIDEO_LENS_BREATHING_BOKEH_LIMITS.mixMax,
    ),
    1,
  );

  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode,
    focusPull,
    blurRadiusPx,
    breathingZoomPct,
    anamorphicRatio,
    bokehHighlightBoost,
    focusCenterY,
    mix,
  });
}

function freezePreset(preset: VideoLensBreathingBokehPreset): VideoLensBreathingBokehPreset {
  return Object.freeze({
    ...preset,
    config: sanitizeVideoLensBreathingBokehConfig(preset.config),
  });
}

export const VIDEO_LENS_BREATHING_BOKEH_PRESETS: ReadonlyArray<VideoLensBreathingBokehPreset> =
  Object.freeze([
    freezePreset({
      id: 'cinema-focus-rack',
      label: 'Cinema Focus Rack',
      description:
        'Classic cinema prime focus pull with subtle 5.5% optical lens breathing, progressive defocus, and smooth highlight rolloff.',
      config: {
        enabled: true,
        mode: 'focus-rack-pull',
        focusPull: 68,
        blurRadiusPx: 6.5,
        breathingZoomPct: 5.5,
        anamorphicRatio: 1.35,
        bokehHighlightBoost: 45,
        focusCenterY: 50,
        mix: 95,
      },
    }),
    freezePreset({
      id: 'anamorphic-oval-iris',
      label: 'Anamorphic Oval Iris',
      description:
        'Widescreen 1.85× vertically stretched oval iris bokeh with luminous specular bloom and organic edge falloff.',
      config: {
        enabled: true,
        mode: 'anamorphic-oval-bokeh',
        focusPull: 58,
        blurRadiusPx: 8.5,
        breathingZoomPct: 4.0,
        anamorphicRatio: 1.85,
        bokehHighlightBoost: 72,
        focusCenterY: 48,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'shallow-portrait-f14',
      label: 'Shallow Portrait f/1.4',
      description:
        'Fast f/1.4 portrait iris falloff keeping the upper-center subject crisp while melting foreground and background highlights.',
      config: {
        enabled: true,
        mode: 'portrait-iris-falloff',
        focusPull: 45,
        blurRadiusPx: 7.0,
        breathingZoomPct: 2.5,
        anamorphicRatio: 1.15,
        bokehHighlightBoost: 55,
        focusCenterY: 40,
        mix: 88,
      },
    }),
    freezePreset({
      id: 'subtle-lens-breathe',
      label: 'Subtle Lens Breathe',
      description:
        'Gentle vintage prime focus-breathing magnification with crisp center subject and restrained edge softening.',
      config: {
        enabled: true,
        mode: 'cinematic-breathing-zoom',
        focusPull: 30,
        blurRadiusPx: 2.8,
        breathingZoomPct: 7.5,
        anamorphicRatio: 1.25,
        bokehHighlightBoost: 24,
        focusCenterY: 50,
        mix: 80,
      },
    }),
  ]);

export const VIDEO_LENS_BREATHING_BOKEH_PRESET_MAP: ReadonlyMap<
  VideoLensBreathingBokehPresetId,
  VideoLensBreathingBokehPreset
> = new Map<VideoLensBreathingBokehPresetId, VideoLensBreathingBokehPreset>(
  VIDEO_LENS_BREATHING_BOKEH_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoLensBreathingBokehPresetById(
  id: unknown,
): VideoLensBreathingBokehPreset | null {
  if (typeof id !== 'string') return null;
  switch (id) {
    case 'cinema-focus-rack':
    case 'anamorphic-oval-iris':
    case 'shallow-portrait-f14':
    case 'subtle-lens-breathe':
      return VIDEO_LENS_BREATHING_BOKEH_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

/**
 * Deterministic 12-tap dual-ring circular iris kernel (unit offsets) for bounded,
 * artifact-free anisotropic oval bokeh sampling without dynamic allocations.
 */
const BOKEH_RING_OFFSETS: ReadonlyArray<readonly [number, number, number]> = Object.freeze([
  // Inner ring (radius 0.5, 4 cardinal/diagonal taps)
  Object.freeze([0.5, 0.0, 0.95] as const),
  Object.freeze([-0.5, 0.0, 0.95] as const),
  Object.freeze([0.0, 0.5, 0.95] as const),
  Object.freeze([0.0, -0.5, 0.95] as const),
  // Outer iris rim (radius 1.0, 8 evenly spaced taps for cat-eye/oval specular bloom)
  Object.freeze([1.0, 0.0, 1.0] as const),
  Object.freeze([-1.0, 0.0, 1.0] as const),
  Object.freeze([0.0, 1.0, 1.0] as const),
  Object.freeze([0.0, -1.0, 1.0] as const),
  Object.freeze([0.70710678, 0.70710678, 1.0] as const),
  Object.freeze([-0.70710678, 0.70710678, 1.0] as const),
  Object.freeze([0.70710678, -0.70710678, 1.0] as const),
  Object.freeze([-0.70710678, -0.70710678, 1.0] as const),
]);

function computeEffectiveZoomFactor(
  cfg: VideoLensBreathingBokehConfig,
  profile: LensOpticalModeProfile,
): number {
  const pullNorm = cfg.focusPull / 100;
  const breatheScale = (cfg.breathingZoomPct / 100) * profile.zoomMultiplier;
  // Focus pull modulates breathing progression while preserving baseline breathing at 0 pull
  return 1 + breatheScale * (0.35 + 0.65 * pullNorm);
}

function sampleBilinearRgb(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
  outRgb: Float64Array,
): void {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
  const cy = fy < 0 ? 0 : fy > maxY ? maxY : fy;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;

  const tx = cx - x0;
  const ty = cy - y0;
  const invTx = 1 - tx;
  const invTy = 1 - ty;

  const w00 = invTx * invTy;
  const w10 = tx * invTy;
  const w01 = invTx * ty;
  const w11 = tx * ty;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  outRgb[0] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
  outRgb[1] =
    src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
  outRgb[2] =
    src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
}

function computePixelDefocusWeight(
  nx: number,
  ny: number,
  focusCenterNormY: number,
  pullNorm: number,
  profile: LensOpticalModeProfile,
): number {
  const dy = Math.abs(ny - focusCenterNormY);
  const dx = Math.abs(nx - 0.5);
  const radialDist = Math.sqrt(dx * dx + dy * dy);
  const combinedDist = profile.verticalWeight * dy + profile.radialWeight * radialDist;

  const focusBand = Math.max(0.02, profile.focusBandHalfWidth * (1 - 0.6 * pullNorm));
  const rawFalloff =
    combinedDist <= focusBand
      ? 0
      : Math.min(1, (combinedDist - focusBand) / Math.max(0.15, 0.72 - focusBand));
  const smoothFalloff = rawFalloff * rawFalloff * (3 - 2 * rawFalloff);
  const globalFloor = profile.globalBlurFloor * pullNorm;

  return Math.min(1, Math.max(globalFloor, smoothFalloff * (0.45 + 0.55 * pullNorm)));
}

/**
 * Pure, non-mutating RGBA processor for Anamorphic Lens Breathing, Focus Rack Blur
 * & Specular Iris Bokeh.
 *
 * - Exact bit-identical bypass when `!enabled || mix === 0`.
 * - Preserves alpha channel verbatim on every pixel.
 * - Never mutates input `rgba`.
 */
export function processVideoLensBreathingBokehRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig?: Partial<VideoLensBreathingBokehConfig> | null,
): Uint8ClampedArray {
  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (expectedLength === 0 || rgba.length < expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const cfg = sanitizeVideoLensBreathingBokehConfig(rawConfig);
  if (!cfg.enabled || cfg.mix === 0) {
    return new Uint8ClampedArray(rgba);
  }

  const profile = getModeProfile(cfg.mode);
  const zoomFactor = computeEffectiveZoomFactor(cfg, profile);
  const invZoom = 1 / zoomFactor;
  const pullNorm = cfg.focusPull / 100;
  const focusCenterNormY = cfg.focusCenterY / 100;
  const highlightBoostNorm = cfg.bokehHighlightBoost / 100;
  const mixFactor = cfg.mix / 100;
  const invMixFactor = 1 - mixFactor;

  const centerX = (width - 1) * 0.5;
  const centerY = (height - 1) * 0.5;
  const invWidthDenom = width > 1 ? 1 / (width - 1) : 0;
  const invHeightDenom = height > 1 ? 1 / (height - 1) : 0;

  // Stage 1: Breathing-zoom magnification into an intermediate buffer (edge-clamped bilinear)
  const zoomed = new Uint8ClampedArray(expectedLength);
  const rgbScratch = new Float64Array(3);

  if (Math.abs(zoomFactor - 1) < 1e-6) {
    zoomed.set(rgba.subarray(0, expectedLength));
  } else {
    for (let y = 0; y < height; y++) {
      const srcY = centerY + (y - centerY) * invZoom;
      for (let x = 0; x < width; x++) {
        const srcX = centerX + (x - centerX) * invZoom;
        sampleBilinearRgb(rgba, width, height, srcX, srcY, rgbScratch);
        const idx = (y * width + x) * 4;
        zoomed[idx] = clampByte(rgbScratch[0]);
        zoomed[idx + 1] = clampByte(rgbScratch[1]);
        zoomed[idx + 2] = clampByte(rgbScratch[2]);
        zoomed[idx + 3] = rgba[idx + 3];
      }
    }
  }

  // Stage 2: Spatially varying anisotropic oval bokeh blur + specular highlight bloom
  const output = new Uint8ClampedArray(rgba.length);
  if (rgba.length > expectedLength) {
    output.set(rgba.subarray(expectedLength), expectedLength);
  }

  // Horizontal radius compressed slightly while vertical radius stretches by anamorphicRatio
  const radiusXScale = 1 / Math.sqrt(cfg.anamorphicRatio);
  const radiusYScale = Math.sqrt(cfg.anamorphicRatio);
  const maxBlurPx = cfg.blurRadiusPx;
  const tapCount = BOKEH_RING_OFFSETS.length;

  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y * invHeightDenom : 0.5;
    for (let x = 0; x < width; x++) {
      const nx = width > 1 ? x * invWidthDenom : 0.5;
      const idx = (y * width + x) * 4;

      const defocus = computePixelDefocusWeight(nx, ny, focusCenterNormY, pullNorm, profile);
      const localRadius = maxBlurPx * defocus;

      let wetR = zoomed[idx];
      let wetG = zoomed[idx + 1];
      let wetB = zoomed[idx + 2];

      if (localRadius > 0.05) {
        const rx = localRadius * radiusXScale;
        const ry = localRadius * radiusYScale;

        let sumR = wetR * 1.15;
        let sumG = wetG * 1.15;
        let sumB = wetB * 1.15;
        let weightSum = 1.15;

        let peakBloomR = 0;
        let peakBloomG = 0;
        let peakBloomB = 0;

        for (let t = 0; t < tapCount; t++) {
          const tap = BOKEH_RING_OFFSETS[t];
          const sx = x + tap[0] * rx;
          const sy = y + tap[1] * ry;
          sampleBilinearRgb(zoomed, width, height, sx, sy, rgbScratch);

          const sr = rgbScratch[0];
          const sg = rgbScratch[1];
          const sb = rgbScratch[2];
          const luma = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;

          let tapWeight = tap[2];
          if (highlightBoostNorm > 0 && luma > profile.highlightThreshold) {
            const excess = (luma - profile.highlightThreshold) / (255 - profile.highlightThreshold);
            const bokehHighlightWeight =
              1 + excess * excess * highlightBoostNorm * (1.8 + 1.2 * profile.highlightGainScale);
            tapWeight *= bokehHighlightWeight;

            const bloomContrib =
              excess * highlightBoostNorm * profile.highlightGainScale * defocus * 42;
            if (sr * 0.00392157 * bloomContrib > peakBloomR) {
              peakBloomR = (sr / 255) * bloomContrib;
            }
            if (sg * 0.00392157 * bloomContrib > peakBloomG) {
              peakBloomG = (sg / 255) * bloomContrib;
            }
            if (sb * 0.00392157 * bloomContrib > peakBloomB) {
              peakBloomB = (sb / 255) * bloomContrib;
            }
          }

          sumR += sr * tapWeight;
          sumG += sg * tapWeight;
          sumB += sb * tapWeight;
          weightSum += tapWeight;
        }

        const invWeight = 1 / weightSum;
        wetR = sumR * invWeight + peakBloomR;
        wetG = sumG * invWeight + peakBloomG;
        wetB = sumB * invWeight + peakBloomB;
      }

      output[idx] = clampByte(rgba[idx] * invMixFactor + wetR * mixFactor);
      output[idx + 1] = clampByte(rgba[idx + 1] * invMixFactor + wetG * mixFactor);
      output[idx + 2] = clampByte(rgba[idx + 2] * invMixFactor + wetB * mixFactor);
      // Verbatim alpha channel preservation
      output[idx + 3] = rgba[idx + 3];
    }
  }

  return output;
}

/**
 * Deterministic telemetry analyzer for Video Anamorphic Lens Breathing, Focus Rack Blur
 * & Iris Bokeh.
 */
export function analyzeVideoLensBreathingBokehTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig?: Partial<VideoLensBreathingBokehConfig> | null,
): VideoLensBreathingBokehTelemetry {
  const cfg = sanitizeVideoLensBreathingBokehConfig(rawConfig);
  const profile = getModeProfile(cfg.mode);

  if (!cfg.enabled || cfg.mix === 0) {
    return Object.freeze({
      bypassed: true,
      mode: cfg.mode,
      effectiveZoomFactor: 1,
      effectiveBlurPx: 0,
      anamorphicRatio: 1,
      peakBokehHighlightGain: 1,
      focusBandCoveragePct: 100,
      meanLumaDelta: 0,
    });
  }

  const effectiveZoomFactor = roundTo(computeEffectiveZoomFactor(cfg, profile), 4);
  const pullNorm = cfg.focusPull / 100;
  const effectiveBlurPx = roundTo(
    cfg.blurRadiusPx * (0.45 + 0.55 * pullNorm) * (cfg.mix / 100),
    2,
  );
  const peakBokehHighlightGain = roundTo(
    1 + (cfg.bokehHighlightBoost / 100) * profile.highlightGainScale * (cfg.mix / 100),
    3,
  );

  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (expectedLength === 0 || rgba.length < expectedLength) {
    return Object.freeze({
      bypassed: false,
      mode: cfg.mode,
      effectiveZoomFactor,
      effectiveBlurPx,
      anamorphicRatio: cfg.anamorphicRatio,
      peakBokehHighlightGain,
      focusBandCoveragePct: roundTo(
        Math.min(100, Math.max(0, profile.focusBandHalfWidth * 200 * (1 - 0.6 * pullNorm))),
        1,
      ),
      meanLumaDelta: 0,
    });
  }

  const processed = processVideoLensBreathingBokehRgba(rgba, width, height, cfg);
  const totalPixels = width * height;
  const focusCenterNormY = cfg.focusCenterY / 100;
  const invWidthDenom = width > 1 ? 1 / (width - 1) : 0;
  const invHeightDenom = height > 1 ? 1 / (height - 1) : 0;

  let lumaDeltaSum = 0;
  let inFocusPixels = 0;

  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y * invHeightDenom : 0.5;
    for (let x = 0; x < width; x++) {
      const nx = width > 1 ? x * invWidthDenom : 0.5;
      const idx = (y * width + x) * 4;

      const origLuma = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
      const nextLuma =
        0.2126 * processed[idx] + 0.7152 * processed[idx + 1] + 0.0722 * processed[idx + 2];
      lumaDeltaSum += Math.abs(nextLuma - origLuma);

      const defocus = computePixelDefocusWeight(nx, ny, focusCenterNormY, pullNorm, profile);
      if (defocus <= 0.15) {
        inFocusPixels += 1;
      }
    }
  }

  return Object.freeze({
    bypassed: false,
    mode: cfg.mode,
    effectiveZoomFactor,
    effectiveBlurPx,
    anamorphicRatio: cfg.anamorphicRatio,
    peakBokehHighlightGain,
    focusBandCoveragePct: roundTo((inFocusPixels / totalPixels) * 100, 1),
    meanLumaDelta: roundTo(lumaDeltaSum / totalPixels, 3),
  });
}

/**
 * Deterministic FFmpeg video filtergraph builder for offline export parity.
 * Returns `'null'` on bypass.
 */
export function buildVideoLensBreathingBokehFiltergraph(
  rawConfig?: Partial<VideoLensBreathingBokehConfig> | null,
): string {
  const cfg = sanitizeVideoLensBreathingBokehConfig(rawConfig);
  if (!cfg.enabled || cfg.mix === 0) {
    return 'null';
  }

  const profile = getModeProfile(cfg.mode);
  const zoomFactor = roundTo(computeEffectiveZoomFactor(cfg, profile), 4);
  const pullNorm = cfg.focusPull / 100;
  const sigmaBase = roundTo(
    Math.max(0.1, cfg.blurRadiusPx * (0.45 + 0.55 * pullNorm) * (cfg.mix / 100) * 0.45),
    3,
  );
  const sigmaH = roundTo(Math.max(0.1, sigmaBase / Math.sqrt(cfg.anamorphicRatio)), 3);
  const sigmaV = roundTo(Math.max(0.1, sigmaBase * Math.sqrt(cfg.anamorphicRatio)), 3);
  const highlightLift = roundTo(
    1 + (cfg.bokehHighlightBoost / 100) * profile.highlightGainScale * (cfg.mix / 100) * 0.18,
    3,
  );

  const stages: string[] = [];

  if (zoomFactor > 1.0001) {
    stages.push(
      `scale=iw*${zoomFactor}:ih*${zoomFactor}:flags=bilinear`,
      `crop=iw/${zoomFactor}:ih/${zoomFactor}:(iw-ow)/2:(ih-oh)/2`,
    );
  }

  if (cfg.blurRadiusPx > 0) {
    stages.push(`gblur=sigma=${sigmaH}:sigmaV=${sigmaV}:steps=2`);
  }

  if (highlightLift > 1.001) {
    stages.push(`eq=contrast=${highlightLift}:gamma=1.0`);
  }

  return stages.length > 0 ? stages.join(',') : 'null';
}

/**
 * Concise human-readable status summary for the VideoScopesPanel UI.
 */
export function summarizeVideoLensBreathingBokehConfig(
  rawConfig?: Partial<VideoLensBreathingBokehConfig> | null,
): string {
  const cfg = sanitizeVideoLensBreathingBokehConfig(rawConfig);
  if (!cfg.enabled || cfg.mix === 0) {
    return 'Bypass (locked prime lens)';
  }

  const modeLabel = getVideoLensBreathingBokehModeLabel(cfg.mode);
  return `${modeLabel} · Pull ${Math.round(cfg.focusPull)}% · Blur ${cfg.blurRadiusPx.toFixed(1)}px · Breathe +${cfg.breathingZoomPct.toFixed(1)}% · ${cfg.anamorphicRatio.toFixed(2)}× Oval · Bokeh ${Math.round(cfg.bokehHighlightBoost)}% · Mix ${Math.round(cfg.mix)}%`;
}

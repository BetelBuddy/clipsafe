/**
 * Pro-NLE Phase 102 — Pure Zero-Dep Video Chromatic Prism Dispersion,
 * Spectral Edge Caustics & Anamorphic Lens Flare Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated optical modes & prototype-safe ReadonlyMap preset lookup
 * - Radial/angled spectral RGB prism dispersion (R/G/B wavelength offsets)
 * - Highlight-thresholded directional anamorphic streak & spectral caustic glow
 * - Soft Rec.709 highlight roll-off to avoid harsh clipping
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoPrismDispersionFlareMode =
  | 'prism-spectral-edge'
  | 'anamorphic-cyan-streak'
  | 'golden-caustic-bloom'
  | 'rainbow-halo-ghost';

export type VideoPrismDispersionFlarePresetId =
  | 'cinema-anamorphic-cyan'
  | 'prism-crystal-edge'
  | 'golden-hour-caustics'
  | 'dream-spectral-halo';

export interface VideoPrismDispersionFlareConfig {
  readonly enabled: boolean;
  readonly mode: VideoPrismDispersionFlareMode;
  /** Radial/angled spectral RGB prism dispersion offset in pixels (0..16). */
  readonly dispersionPx: number;
  /** Rec.709 highlight luma threshold in percent (40..98). */
  readonly flareThreshold: number;
  /** Directional anamorphic streak intensity in percent (0..100). */
  readonly streakIntensity: number;
  /** Spectral caustic & halo bloom intensity in percent (0..100). */
  readonly causticGlow: number;
  /** Directional flare & prism angle in degrees (-45..45). */
  readonly flareAngleDeg: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoPrismDispersionFlarePreset {
  readonly id: VideoPrismDispersionFlarePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoPrismDispersionFlareConfig;
}

export interface VideoPrismDispersionFlareTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoPrismDispersionFlareMode;
  /** Effective peak RGB spectral dispersion in pixels (0..20). */
  readonly peakDispersionPx: number;
  /** Percentage of pixels exceeding the Rec.709 highlight flare threshold (0..100). */
  readonly highlightCoveragePct: number;
  /** Effective anamorphic streak energy percentage (0..100). */
  readonly streakEnergyPct: number;
  /** Effective caustic/halo glow energy percentage (0..100). */
  readonly causticGlowPct: number;
  /** Mean absolute RGB channel delta on processed frame (0..255). */
  readonly meanSpectralDelta: number;
}

export const VIDEO_PRISM_DISPERSION_FLARE_LIMITS = Object.freeze({
  dispersionPxMin: 0,
  dispersionPxMax: 16,
  flareThresholdMin: 40,
  flareThresholdMax: 98,
  streakIntensityMin: 0,
  streakIntensityMax: 100,
  causticGlowMin: 0,
  causticGlowMax: 100,
  flareAngleDegMin: -45,
  flareAngleDegMax: 45,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG: VideoPrismDispersionFlareConfig =
  Object.freeze({
    enabled: false,
    mode: 'anamorphic-cyan-streak',
    dispersionPx: 0,
    flareThreshold: 76,
    streakIntensity: 0,
    causticGlow: 0,
    flareAngleDeg: 0,
    mix: 0,
  });

export function createBypassVideoPrismDispersionFlareConfig(): VideoPrismDispersionFlareConfig {
  return DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG;
}

export function normalizeVideoPrismDispersionFlareMode(
  raw: unknown,
  fallback: VideoPrismDispersionFlareMode = DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.mode,
): VideoPrismDispersionFlareMode {
  switch (raw) {
    case 'prism-spectral-edge':
    case 'anamorphic-cyan-streak':
    case 'golden-caustic-bloom':
    case 'rainbow-halo-ghost':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoPrismDispersionFlareModeLabel(
  mode: VideoPrismDispersionFlareMode,
): string {
  switch (mode) {
    case 'prism-spectral-edge':
      return 'Prism Spectral Edge';
    case 'anamorphic-cyan-streak':
      return 'Anamorphic Cyan Streak';
    case 'golden-caustic-bloom':
      return 'Golden Caustic Bloom';
    case 'rainbow-halo-ghost':
      return 'Rainbow Halo Ghost';
    default:
      return 'Anamorphic Cyan Streak';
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

/**
 * Smooth Rec.709 highlight roll-off above 0.84 to prevent harsh digital clipping
 * while keeping shadow and midtone linearity intact.
 */
function softRec709RollOff(value: number): number {
  if (value <= 0) return 0;
  if (value <= 0.84) return value;
  const excess = value - 0.84;
  return clamp01(0.84 + 0.16 * Math.tanh(excess / 0.28));
}

export function sanitizeVideoPrismDispersionFlareConfig(
  input?: Partial<VideoPrismDispersionFlareConfig> | null,
): VideoPrismDispersionFlareConfig {
  const base = DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoPrismDispersionFlareMode(input.mode, base.mode);
  const dispersionPx = roundTo(
    clampFinite(
      input.dispersionPx,
      base.dispersionPx,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.dispersionPxMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.dispersionPxMax,
    ),
    2,
  );
  const flareThreshold = roundTo(
    clampFinite(
      input.flareThreshold,
      base.flareThreshold,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.flareThresholdMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.flareThresholdMax,
    ),
    2,
  );
  const streakIntensity = roundTo(
    clampFinite(
      input.streakIntensity,
      base.streakIntensity,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.streakIntensityMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.streakIntensityMax,
    ),
    2,
  );
  const causticGlow = roundTo(
    clampFinite(
      input.causticGlow,
      base.causticGlow,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.causticGlowMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.causticGlowMax,
    ),
    2,
  );
  const flareAngleDeg = roundTo(
    clampFinite(
      input.flareAngleDeg,
      base.flareAngleDeg,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.flareAngleDegMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.flareAngleDegMax,
    ),
    2,
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.mixMin,
      VIDEO_PRISM_DISPERSION_FLARE_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    dispersionPx,
    flareThreshold,
    streakIntensity,
    causticGlow,
    flareAngleDeg,
    mix,
  });
}

const RAW_VIDEO_PRISM_DISPERSION_FLARE_PRESETS: ReadonlyArray<VideoPrismDispersionFlarePreset> = [
  {
    id: 'cinema-anamorphic-cyan',
    label: 'Cinema Anamorphic Cyan',
    description:
      'Classic 2× anamorphic horizontal cyan highlight streaks with subtle edge chromatic dispersion.',
    config: Object.freeze({
      enabled: true,
      mode: 'anamorphic-cyan-streak',
      dispersionPx: 3.5,
      flareThreshold: 74,
      streakIntensity: 78,
      causticGlow: 34,
      flareAngleDeg: 0,
      mix: 76,
    }),
  },
  {
    id: 'prism-crystal-edge',
    label: 'Prism Crystal Edge',
    description:
      'Crisp glass-prism RGB spectral edge separation with high-contrast refractive caustics.',
    config: Object.freeze({
      enabled: true,
      mode: 'prism-spectral-edge',
      dispersionPx: 8.5,
      flareThreshold: 72,
      streakIntensity: 32,
      causticGlow: 58,
      flareAngleDeg: 14,
      mix: 82,
    }),
  },
  {
    id: 'golden-hour-caustics',
    label: 'Golden Hour Caustics',
    description:
      'Warm amber-gold optical caustic bloom and soft angled sunlight streaks with Rec.709 roll-off.',
    config: Object.freeze({
      enabled: true,
      mode: 'golden-caustic-bloom',
      dispersionPx: 4.0,
      flareThreshold: 66,
      streakIntensity: 56,
      causticGlow: 76,
      flareAngleDeg: -12,
      mix: 74,
    }),
  },
  {
    id: 'dream-spectral-halo',
    label: 'Dream Spectral Halo',
    description:
      'Ethereal rainbow internal-reflection halo ghosts and prismatic radial glow for music videos.',
    config: Object.freeze({
      enabled: true,
      mode: 'rainbow-halo-ghost',
      dispersionPx: 7.0,
      flareThreshold: 68,
      streakIntensity: 44,
      causticGlow: 84,
      flareAngleDeg: 8,
      mix: 78,
    }),
  },
];

export const VIDEO_PRISM_DISPERSION_FLARE_PRESETS: ReadonlyArray<VideoPrismDispersionFlarePreset> =
  Object.freeze(
    RAW_VIDEO_PRISM_DISPERSION_FLARE_PRESETS.map((preset) =>
      Object.freeze({
        ...preset,
        config: Object.freeze({ ...preset.config }),
      }),
    ),
  );

export const VIDEO_PRISM_DISPERSION_FLARE_PRESET_MAP: ReadonlyMap<
  string,
  VideoPrismDispersionFlarePreset
> = new Map(VIDEO_PRISM_DISPERSION_FLARE_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup backed by ReadonlyMap (returns null for unknown or prototype keys).
 */
export function getVideoPrismDispersionFlarePresetById(
  id: unknown,
): VideoPrismDispersionFlarePreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_PRISM_DISPERSION_FLARE_PRESET_MAP.get(id) ?? null;
}

interface OpticalModeWeights {
  readonly dispersionScale: number;
  readonly streakScale: number;
  readonly causticScale: number;
  readonly streakR: number;
  readonly streakG: number;
  readonly streakB: number;
  readonly causticR: number;
  readonly causticG: number;
  readonly causticB: number;
  readonly ghostWeight: number;
}

function resolveOpticalModeWeights(mode: VideoPrismDispersionFlareMode): OpticalModeWeights {
  switch (mode) {
    case 'prism-spectral-edge':
      return {
        dispersionScale: 1.25,
        streakScale: 0.65,
        causticScale: 1.05,
        streakR: 1.12,
        streakG: 0.94,
        streakB: 1.18,
        causticR: 1.18,
        causticG: 0.92,
        causticB: 1.22,
        ghostWeight: 0.12,
      };
    case 'anamorphic-cyan-streak':
      return {
        dispersionScale: 0.85,
        streakScale: 1.35,
        causticScale: 0.75,
        streakR: 0.24,
        streakG: 0.92,
        streakB: 1.32,
        causticR: 0.42,
        causticG: 0.96,
        causticB: 1.24,
        ghostWeight: 0.08,
      };
    case 'golden-caustic-bloom':
      return {
        dispersionScale: 0.9,
        streakScale: 0.95,
        causticScale: 1.3,
        streakR: 1.32,
        streakG: 0.92,
        streakB: 0.36,
        causticR: 1.36,
        causticG: 0.96,
        causticB: 0.44,
        ghostWeight: 0.14,
      };
    case 'rainbow-halo-ghost':
      return {
        dispersionScale: 1.15,
        streakScale: 0.82,
        causticScale: 1.22,
        streakR: 1.15,
        streakG: 0.95,
        streakB: 1.25,
        causticR: 1.12,
        causticG: 1.04,
        causticB: 1.28,
        ghostWeight: 0.42,
      };
    default:
      return {
        dispersionScale: 1,
        streakScale: 1,
        causticScale: 1,
        streakR: 1,
        streakG: 1,
        streakB: 1,
        causticR: 1,
        causticG: 1,
        causticB: 1,
        ghostWeight: 0.1,
      };
  }
}

function sampleChannelBilinear(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  channelOffset: number,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = x < 0 ? 0 : x > maxX ? maxX : x;
  const cy = y < 0 ? 0 : y > maxY ? maxY : y;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;

  const fx = cx - x0;
  const fy = cy - y0;

  const i00 = (y0 * width + x0) * 4 + channelOffset;
  const i10 = (y0 * width + x1) * 4 + channelOffset;
  const i01 = (y1 * width + x0) * 4 + channelOffset;
  const i11 = (y1 * width + x1) * 4 + channelOffset;

  const top = src[i00] * (1 - fx) + src[i10] * fx;
  const bottom = src[i01] * (1 - fx) + src[i11] * fx;
  return (top * (1 - fy) + bottom * fy) / 255;
}

function sampleFloatBilinear(
  buf: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = x < 0 ? 0 : x > maxX ? maxX : x;
  const cy = y < 0 ? 0 : y > maxY ? maxY : y;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;

  const fx = cx - x0;
  const fy = cy - y0;

  const v00 = buf[y0 * width + x0];
  const v10 = buf[y0 * width + x1];
  const v01 = buf[y1 * width + x0];
  const v11 = buf[y1 * width + x1];

  const top = v00 * (1 - fx) + v10 * fx;
  const bottom = v01 * (1 - fx) + v11 * fx;
  return top * (1 - fy) + bottom * fy;
}

/**
 * Pure non-mutating RGBA processor for Chromatic Prism Dispersion, Spectral Edge Caustics,
 * and Anamorphic Lens Flare.
 *
 * - Returns an exact bit-identical copy when `!enabled || mix === 0`.
 * - Never mutates the input `rgba` buffer.
 * - Preserves alpha channel verbatim.
 */
export function processVideoPrismDispersionFlareRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoPrismDispersionFlareConfig> | null,
): Uint8ClampedArray {
  if (!rgba || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const norm = sanitizeVideoPrismDispersionFlareConfig(config);
  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const pixelCount = safeW * safeH;

  if (!norm.enabled || norm.mix <= 0 || pixelCount === 0 || rgba.length < pixelCount * 4) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  // Copy trailing bytes if any exist beyond width * height * 4
  if (rgba.length > pixelCount * 4) {
    out.set(rgba.subarray(pixelCount * 4), pixelCount * 4);
  }

  const weights = resolveOpticalModeWeights(norm.mode);
  const mixFactor = norm.mix / 100;
  const invMix = 1 - mixFactor;
  const thresholdNorm = norm.flareThreshold / 100;
  const thresholdSpan = Math.max(0.02, 1 - thresholdNorm);

  const angleRad = (norm.flareAngleDeg * Math.PI) / 180;
  const dirX = Math.cos(angleRad);
  const dirY = Math.sin(angleRad);
  const perpX = -dirY;
  const perpY = dirX;

  const cx = (safeW - 1) * 0.5;
  const cy = (safeH - 1) * 0.5;
  const halfW = Math.max(1, safeW * 0.5);
  const halfH = Math.max(1, safeH * 0.5);

  // Pass 1: Extract Rec.709 highlight excess buffers for streak, caustic, and ghost synthesis
  const hlR = new Float32Array(pixelCount);
  const hlG = new Float32Array(pixelCount);
  const hlB = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma > thresholdNorm) {
      const excess = clamp01((luma - thresholdNorm) / thresholdSpan);
      const shaped = excess * Math.sqrt(excess);
      hlR[p] = r * shaped;
      hlG[p] = g * shaped;
      hlB[p] = b * shaped;
    }
  }

  const streakStrength = (norm.streakIntensity / 100) * weights.streakScale;
  const causticStrength = (norm.causticGlow / 100) * weights.causticScale;
  const dispBase = norm.dispersionPx * weights.dispersionScale;

  const streakRadius =
    streakStrength > 0.005
      ? Math.max(2, Math.min(10, Math.round(2 + (norm.streakIntensity / 100) * 8)))
      : 0;
  const streakDecay = Math.max(1.2, streakRadius * 0.45);

  const causticRadius =
    causticStrength > 0.005
      ? Math.max(1, Math.min(4, Math.round(1 + (norm.causticGlow / 100) * 3)))
      : 0;

  // Pass 2: Synthesize radial/angled RGB prism dispersion + directional streak + spectral caustics
  for (let y = 0; y < safeH; y += 1) {
    const ny = (y - cy) / halfH;
    for (let x = 0; x < safeW; x += 1) {
      const nx = (x - cx) / halfW;
      const p = y * safeW + x;
      const idx = p * 4;

      const origR = rgba[idx] / 255;
      const origG = rgba[idx + 1] / 255;
      const origB = rgba[idx + 2] / 255;

      // Radial + angled prism dispersion vector
      const radialDist = Math.min(1.5, Math.hypot(nx, ny));
      const invRadial = radialDist > 1e-4 ? 1 / radialDist : 0;
      const radDirX = radialDist > 1e-4 ? nx * invRadial : dirX;
      const radDirY = radialDist > 1e-4 ? ny * invRadial : dirY;

      // Blend radial direction with user flare angle so dispersion shifts smoothly
      const vecX = radDirX * 0.65 + dirX * 0.35;
      const vecY = radDirY * 0.65 + dirY * 0.35;
      const edgeScale = 0.28 + 0.72 * radialDist;
      const shiftPx = dispBase * edgeScale;

      let wetR: number;
      let wetG: number;
      let wetB: number;

      if (shiftPx > 0.01) {
        wetR = sampleChannelBilinear(rgba, safeW, safeH, x + vecX * shiftPx, y + vecY * shiftPx, 0);
        wetG = sampleChannelBilinear(
          rgba,
          safeW,
          safeH,
          x + perpX * shiftPx * 0.12,
          y + perpY * shiftPx * 0.12,
          1,
        );
        wetB = sampleChannelBilinear(rgba, safeW, safeH, x - vecX * shiftPx, y - vecY * shiftPx, 2);
      } else {
        wetR = origR;
        wetG = origG;
        wetB = origB;
      }

      // Directional anamorphic streak along (dirX, dirY)
      let addR = 0;
      let addG = 0;
      let addB = 0;

      if (streakRadius > 0) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let wSum = 0;
        const stepSize = Math.max(1, Math.min(3, Math.max(safeW, safeH) / 16));

        for (let k = -streakRadius; k <= streakRadius; k += 1) {
          const w = Math.exp(-Math.abs(k) / streakDecay);
          const sx = x + dirX * k * stepSize;
          const sy = y + dirY * k * stepSize;
          sumR += sampleFloatBilinear(hlR, safeW, safeH, sx, sy) * w;
          sumG += sampleFloatBilinear(hlG, safeW, safeH, sx, sy) * w;
          sumB += sampleFloatBilinear(hlB, safeW, safeH, sx, sy) * w;
          wSum += w;
        }

        if (wSum > 0) {
          const invW = (streakStrength * 0.72) / wSum;
          addR += sumR * invW * weights.streakR;
          addG += sumG * invW * weights.streakG;
          addB += sumB * invW * weights.streakB;
        }
      }

      // Spectral caustic bloom & rainbow internal-reflection ghost
      if (causticRadius > 0) {
        let cR = 0;
        let cG = 0;
        let cB = 0;
        let cW = 0;

        for (let r = 1; r <= causticRadius; r += 1) {
          const w = 1 / (1 + r * 0.85);
          // 4 diagonal/orthogonal caustic taps with slight spectral wavelength spread
          const d = r * 1.15;
          cR +=
            (sampleFloatBilinear(hlR, safeW, safeH, x + d * dirX, y + d * dirY) +
              sampleFloatBilinear(hlR, safeW, safeH, x - d * dirX, y - d * dirY) +
              sampleFloatBilinear(hlR, safeW, safeH, x + d * perpX, y + d * perpY) +
              sampleFloatBilinear(hlR, safeW, safeH, x - d * perpX, y - d * perpY)) *
            w;
          cG +=
            (sampleFloatBilinear(hlG, safeW, safeH, x + d * 0.9 * dirX, y + d * 0.9 * dirY) +
              sampleFloatBilinear(hlG, safeW, safeH, x - d * 0.9 * dirX, y - d * 0.9 * dirY) +
              sampleFloatBilinear(hlG, safeW, safeH, x + d * 0.9 * perpX, y + d * 0.9 * perpY) +
              sampleFloatBilinear(hlG, safeW, safeH, x - d * 0.9 * perpX, y - d * 0.9 * perpY)) *
            w;
          cB +=
            (sampleFloatBilinear(hlB, safeW, safeH, x + d * 1.25 * dirX, y + d * 1.25 * dirY) +
              sampleFloatBilinear(hlB, safeW, safeH, x - d * 1.25 * dirX, y - d * 1.25 * dirY) +
              sampleFloatBilinear(hlB, safeW, safeH, x + d * 1.25 * perpX, y + d * 1.25 * perpY) +
              sampleFloatBilinear(hlB, safeW, safeH, x - d * 1.25 * perpX, y - d * 1.25 * perpY)) *
            w;
          cW += 4 * w;
        }

        if (cW > 0) {
          const invC = (causticStrength * 0.65) / cW;
          addR += cR * invC * weights.causticR;
          addG += cG * invC * weights.causticG;
          addB += cB * invC * weights.causticB;
        }

        // Optical internal-reflection rainbow halo ghost across frame center
        if (weights.ghostWeight > 0) {
          const gx = safeW - 1 - x;
          const gy = safeH - 1 - y;
          const ghostShift = Math.max(0.75, dispBase * 0.35);
          const gR = sampleFloatBilinear(
            hlR,
            safeW,
            safeH,
            gx + vecX * ghostShift,
            gy + vecY * ghostShift,
          );
          const gG = sampleFloatBilinear(hlG, safeW, safeH, gx, gy);
          const gB = sampleFloatBilinear(
            hlB,
            safeW,
            safeH,
            gx - vecX * ghostShift,
            gy - vecY * ghostShift,
          );
          const ghostGain = causticStrength * weights.ghostWeight * 0.62;
          addR += gR * ghostGain * 1.15;
          addG += gG * ghostGain * 0.96;
          addB += gB * ghostGain * 1.24;
        }
      }

      // Apply soft Rec.709 highlight roll-off and wet/dry mix
      const rolledR = softRec709RollOff(wetR + addR);
      const rolledG = softRec709RollOff(wetG + addG);
      const rolledB = softRec709RollOff(wetB + addB);

      const finalR = origR * invMix + rolledR * mixFactor;
      const finalG = origG * invMix + rolledG * mixFactor;
      const finalB = origB * invMix + rolledB * mixFactor;

      out[idx] = Math.round(clamp01(finalR) * 255);
      out[idx + 1] = Math.round(clamp01(finalG) * 255);
      out[idx + 2] = Math.round(clamp01(finalB) * 255);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Chromatic Prism Dispersion & Anamorphic Lens Flare.
 */
export function analyzeVideoPrismDispersionFlareTelemetry(
  rgba: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  config?: Partial<VideoPrismDispersionFlareConfig> | null,
): VideoPrismDispersionFlareTelemetry {
  const norm = sanitizeVideoPrismDispersionFlareConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: norm.mode,
      peakDispersionPx: 0,
      highlightCoveragePct: 0,
      streakEnergyPct: 0,
      causticGlowPct: 0,
      meanSpectralDelta: 0,
    });
  }

  const weights = resolveOpticalModeWeights(norm.mode);
  const mixScale = norm.mix / 100;
  const peakDispersionPx = roundTo(norm.dispersionPx * weights.dispersionScale * mixScale, 2);
  const streakEnergyPct = roundTo(
    Math.min(100, norm.streakIntensity * weights.streakScale * mixScale),
    2,
  );
  const causticGlowPct = roundTo(
    Math.min(100, norm.causticGlow * weights.causticScale * mixScale),
    2,
  );

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const pixelCount = safeW * safeH;

  if (rgba && pixelCount > 0 && rgba.length >= pixelCount * 4) {
    const thresholdNorm = norm.flareThreshold / 100;
    let highlightPixels = 0;

    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      if (luma > thresholdNorm) {
        highlightPixels += 1;
      }
    }

    const processed = processVideoPrismDispersionFlareRgba(rgba, safeW, safeH, norm);
    let deltaSum = 0;
    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      deltaSum +=
        (Math.abs(processed[idx] - rgba[idx]) +
          Math.abs(processed[idx + 1] - rgba[idx + 1]) +
          Math.abs(processed[idx + 2] - rgba[idx + 2])) /
        3;
    }

    return Object.freeze({
      bypassed: false,
      mode: norm.mode,
      peakDispersionPx,
      highlightCoveragePct: roundTo((highlightPixels / pixelCount) * 100, 2),
      streakEnergyPct,
      causticGlowPct,
      meanSpectralDelta: roundTo(deltaSum / pixelCount, 2),
    });
  }

  return Object.freeze({
    bypassed: false,
    mode: norm.mode,
    peakDispersionPx,
    highlightCoveragePct: 0,
    streakEnergyPct,
    causticGlowPct,
    meanSpectralDelta: 0,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for Chromatic Prism Dispersion & Anamorphic Lens Flare.
 * Returns `'null'` on bypass, otherwise a valid FFmpeg filtergraph using `rgbashift`, `gblur`, and `eq`.
 */
export function buildVideoPrismDispersionFlareFiltergraph(
  config?: Partial<VideoPrismDispersionFlareConfig> | null,
): string {
  const norm = sanitizeVideoPrismDispersionFlareConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'null';
  }

  const weights = resolveOpticalModeWeights(norm.mode);
  const mixScale = norm.mix / 100;
  const angleRad = (norm.flareAngleDeg * Math.PI) / 180;
  const effDisp = norm.dispersionPx * weights.dispersionScale * mixScale;

  const rh = Math.round(clampFinite(effDisp * Math.cos(angleRad), 0, -16, 16));
  const rv = Math.round(clampFinite(effDisp * Math.sin(angleRad), 0, -16, 16));
  const bh = -rh;
  const bv = -rv;

  const sigmaH = roundTo(
    clampFinite(
      0.4 + ((norm.streakIntensity * weights.streakScale) / 100) * 6.5 * mixScale,
      0.4,
      0.2,
      12,
    ),
    2,
  );
  const sigmaV = roundTo(
    clampFinite(
      0.2 + ((norm.causticGlow * weights.causticScale) / 100) * 3.2 * mixScale,
      0.2,
      0.2,
      8,
    ),
    2,
  );

  const thresholdFactor = (100 - norm.flareThreshold) / 60;
  const brightnessBoost = roundTo(
    clampFinite(
      ((norm.streakIntensity * 0.0006 + norm.causticGlow * 0.0008) *
        Math.max(0.2, thresholdFactor) *
        mixScale),
      0,
      0,
      0.18,
    ),
    3,
  );
  const saturationBoost = roundTo(
    clampFinite(
      1 + ((norm.dispersionPx * 0.012 + norm.causticGlow * 0.0022) * mixScale),
      1,
      0.8,
      1.45,
    ),
    3,
  );
  const contrastAdj = roundTo(
    clampFinite(1 + (norm.streakIntensity / 100) * 0.06 * mixScale, 1, 0.9, 1.15),
    3,
  );

  return `rgbashift=rh=${rh}:rv=${rv}:bh=${bh}:bv=${bv}:edge=smear,gblur=sigma=${sigmaH.toFixed(2)}:sigmaV=${sigmaV.toFixed(2)},eq=brightness=${brightnessBoost.toFixed(3)}:contrast=${contrastAdj.toFixed(3)}:saturation=${saturationBoost.toFixed(3)}`;
}

/**
 * Concise one-line human-readable telemetry summary of the active Prism Dispersion & Lens Flare state.
 */
export function summarizeVideoPrismDispersionFlareConfig(
  config?: Partial<VideoPrismDispersionFlareConfig> | null,
): string {
  const norm = sanitizeVideoPrismDispersionFlareConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'Bypass (no prism dispersion or lens flare)';
  }

  const modeLabel = getVideoPrismDispersionFlareModeLabel(norm.mode);
  const angleSign = norm.flareAngleDeg >= 0 ? '+' : '';

  return `${modeLabel} · Disp ${norm.dispersionPx.toFixed(1)}px · Thr ${Math.round(norm.flareThreshold)}% · Streak ${Math.round(norm.streakIntensity)}% · Caustic ${Math.round(norm.causticGlow)}% · Angle ${angleSign}${Math.round(norm.flareAngleDeg)}° · Mix ${Math.round(norm.mix)}%`;
}

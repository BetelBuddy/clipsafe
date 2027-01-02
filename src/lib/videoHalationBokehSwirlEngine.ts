/**
 * Pro-NLE Phase 134 — Video Optical Cinema Halation Streak, Anamorphic Bokeh Cat-Eye
 * & Edge Swirl Vignette Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated operating modes: Petzval Swirl Bokeh, Anamorphic Cat-Eye,
 *   Cinema Red Halation, Vintage Helios Vignette
 * - 4 deeply frozen studio presets backed by module-level ReadonlyMap with prototype-safe
 *   lookup returning null for unknown/prototype keys (`__proto__`, `constructor`, `toString`)
 * - Deterministic RGBA optical processor: specular highlight extraction + separable
 *   anisotropic red-layer cinema halation streak scatter, tangential Petzval peripheral
 *   bokeh swirl with elliptical cat-eye mechanical compression, cos^4-style corner
 *   vignetting, exact bit-identical non-mutating bypass, verbatim alpha preservation,
 *   deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary.
 */

export type VideoHalationBokehSwirlMode =
  | 'petzval-swirl-bokeh'
  | 'anamorphic-cat-eye'
  | 'cinema-red-halation'
  | 'vintage-helios-vignette';

export type VideoHalationBokehSwirlPresetId =
  | 'petzval-85mm-swirl'
  | 'anamorphic-scope-streak'
  | 'vision3-red-halation'
  | 'helios-44-dreamy-edge';

export interface VideoHalationBokehSwirlConfig {
  readonly enabled: boolean;
  readonly mode: VideoHalationBokehSwirlMode;
  /** Red-layer cinema film halation streak intensity (0..100%). */
  readonly halationStrength: number;
  /** Specular luminance threshold for halation extraction (40..98%). */
  readonly highlightThreshold: number;
  /** Halation streak spread radius in pixels (1..16 px). */
  readonly streakRadiusPx: number;
  /** Anamorphic cat-eye mechanical corner squeeze (0..100%). */
  readonly catEyeSqueeze: number;
  /** Petzval tangential peripheral bokeh swirl intensity (0..100%). */
  readonly swirlIntensity: number;
  /** Mechanical optical corner vignette falloff (0..100%). */
  readonly edgeVignette: number;
  /** Red-orange film base emulsion warmth tint (0..100%). */
  readonly warmthShift: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoHalationBokehSwirlPreset {
  readonly id: VideoHalationBokehSwirlPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoHalationBokehSwirlConfig;
}

export interface VideoHalationBokehSwirlTelemetry {
  readonly halationGlowEnergyPct: number;
  readonly catEyeSqueezeFactor: number;
  readonly petzvalSwirlEccentricity: number;
  readonly highlightBloomCoveragePct: number;
  readonly vignetteAttenuationDb: number;
  readonly bypassed: boolean;
}

export const VIDEO_HALATION_BOKEH_SWIRL_BOUNDS = Object.freeze({
  halationStrength: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  highlightThreshold: Object.freeze({ min: 40, max: 98, defaultValue: 74 }),
  streakRadiusPx: Object.freeze({ min: 1, max: 16, defaultValue: 6 }),
  catEyeSqueeze: Object.freeze({ min: 0, max: 100, defaultValue: 35 }),
  swirlIntensity: Object.freeze({ min: 0, max: 100, defaultValue: 40 }),
  edgeVignette: Object.freeze({ min: 0, max: 100, defaultValue: 28 }),
  warmthShift: Object.freeze({ min: 0, max: 100, defaultValue: 65 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_HALATION_BOKEH_SWIRL_MODES: readonly VideoHalationBokehSwirlMode[] =
  Object.freeze([
    'petzval-swirl-bokeh',
    'anamorphic-cat-eye',
    'cinema-red-halation',
    'vintage-helios-vignette',
  ]);

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function sanitizeVideoHalationBokehSwirlMode(
  mode: unknown,
): VideoHalationBokehSwirlMode {
  switch (mode) {
    case 'petzval-swirl-bokeh':
    case 'anamorphic-cat-eye':
    case 'cinema-red-halation':
    case 'vintage-helios-vignette':
      return mode;
    default:
      return 'petzval-swirl-bokeh';
  }
}

export function getVideoHalationBokehSwirlModeLabel(
  mode: VideoHalationBokehSwirlMode,
): string {
  switch (mode) {
    case 'petzval-swirl-bokeh':
      return 'Petzval Swirl Bokeh';
    case 'anamorphic-cat-eye':
      return 'Anamorphic Cat-Eye';
    case 'cinema-red-halation':
      return 'Cinema Red Halation';
    case 'vintage-helios-vignette':
      return 'Vintage Helios Vignette';
  }
}

export function createBypassVideoHalationBokehSwirlConfig(): VideoHalationBokehSwirlConfig {
  const b = VIDEO_HALATION_BOKEH_SWIRL_BOUNDS;
  return Object.freeze({
    enabled: false,
    mode: 'petzval-swirl-bokeh',
    halationStrength: b.halationStrength.defaultValue,
    highlightThreshold: b.highlightThreshold.defaultValue,
    streakRadiusPx: b.streakRadiusPx.defaultValue,
    catEyeSqueeze: b.catEyeSqueeze.defaultValue,
    swirlIntensity: b.swirlIntensity.defaultValue,
    edgeVignette: b.edgeVignette.defaultValue,
    warmthShift: b.warmthShift.defaultValue,
    mix: b.mix.defaultValue,
  });
}

export function sanitizeVideoHalationBokehSwirlConfig(
  input?: Partial<VideoHalationBokehSwirlConfig> | null,
): VideoHalationBokehSwirlConfig {
  const b = VIDEO_HALATION_BOKEH_SWIRL_BOUNDS;
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoHalationBokehSwirlMode(src.mode),
    halationStrength: roundTo(
      clampFinite(
        src.halationStrength,
        b.halationStrength.min,
        b.halationStrength.max,
        b.halationStrength.defaultValue,
      ),
      1,
    ),
    highlightThreshold: roundTo(
      clampFinite(
        src.highlightThreshold,
        b.highlightThreshold.min,
        b.highlightThreshold.max,
        b.highlightThreshold.defaultValue,
      ),
      1,
    ),
    streakRadiusPx: roundTo(
      clampFinite(
        src.streakRadiusPx,
        b.streakRadiusPx.min,
        b.streakRadiusPx.max,
        b.streakRadiusPx.defaultValue,
      ),
      1,
    ),
    catEyeSqueeze: roundTo(
      clampFinite(
        src.catEyeSqueeze,
        b.catEyeSqueeze.min,
        b.catEyeSqueeze.max,
        b.catEyeSqueeze.defaultValue,
      ),
      1,
    ),
    swirlIntensity: roundTo(
      clampFinite(
        src.swirlIntensity,
        b.swirlIntensity.min,
        b.swirlIntensity.max,
        b.swirlIntensity.defaultValue,
      ),
      1,
    ),
    edgeVignette: roundTo(
      clampFinite(
        src.edgeVignette,
        b.edgeVignette.min,
        b.edgeVignette.max,
        b.edgeVignette.defaultValue,
      ),
      1,
    ),
    warmthShift: roundTo(
      clampFinite(
        src.warmthShift,
        b.warmthShift.min,
        b.warmthShift.max,
        b.warmthShift.defaultValue,
      ),
      1,
    ),
    mix: roundTo(clampFinite(src.mix, b.mix.min, b.mix.max, b.mix.defaultValue), 1),
  });
}

export function isVideoHalationBokehSwirlBypassed(
  config: VideoHalationBokehSwirlConfig,
): boolean {
  const safe = sanitizeVideoHalationBokehSwirlConfig(config);
  return (
    !safe.enabled ||
    safe.mix <= 0 ||
    (safe.halationStrength <= 0 &&
      safe.catEyeSqueeze <= 0 &&
      safe.swirlIntensity <= 0 &&
      safe.edgeVignette <= 0)
  );
}

function freezePreset(preset: VideoHalationBokehSwirlPreset): VideoHalationBokehSwirlPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoHalationBokehSwirlConfig(preset.config),
  });
}

export const VIDEO_HALATION_BOKEH_SWIRL_PRESETS: readonly VideoHalationBokehSwirlPreset[] =
  Object.freeze([
    freezePreset({
      id: 'petzval-85mm-swirl',
      label: 'Petzval 85mm Swirl',
      description:
        'Classic brass portrait Petzval optics with pronounced tangential edge bokeh swirl, elliptical corner compression, and warm red-edge halation.',
      config: {
        enabled: true,
        mode: 'petzval-swirl-bokeh',
        halationStrength: 34,
        highlightThreshold: 76,
        streakRadiusPx: 5,
        catEyeSqueeze: 52,
        swirlIntensity: 78,
        edgeVignette: 42,
        warmthShift: 62,
        mix: 88,
      },
    }),
    freezePreset({
      id: 'anamorphic-scope-streak',
      label: 'Anamorphic Scope Streak',
      description:
        'Widescreen 2x anamorphic mechanical cat-eye corner vignetting paired with wide horizontal cinema halation streaks on bright specular highlights.',
      config: {
        enabled: true,
        mode: 'anamorphic-cat-eye',
        halationStrength: 62,
        highlightThreshold: 72,
        streakRadiusPx: 11,
        catEyeSqueeze: 84,
        swirlIntensity: 36,
        edgeVignette: 46,
        warmthShift: 54,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'vision3-red-halation',
      label: 'Vision3 Red Halation',
      description:
        '35mm tungsten motion-picture film anti-halation backing scatter producing glowing crimson-amber halos around high-contrast specular edges.',
      config: {
        enabled: true,
        mode: 'cinema-red-halation',
        halationStrength: 82,
        highlightThreshold: 66,
        streakRadiusPx: 9,
        catEyeSqueeze: 22,
        swirlIntensity: 18,
        edgeVignette: 26,
        warmthShift: 86,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'helios-44-dreamy-edge',
      label: 'Helios-44 Dreamy Edge',
      description:
        'Vintage 58mm f/2 swirly peripheral bokeh border with mechanical barrel vignetting, subtle cat-eye falloff, and soft golden highlight bloom.',
      config: {
        enabled: true,
        mode: 'vintage-helios-vignette',
        halationStrength: 44,
        highlightThreshold: 74,
        streakRadiusPx: 6,
        catEyeSqueeze: 60,
        swirlIntensity: 68,
        edgeVignette: 58,
        warmthShift: 70,
        mix: 85,
      },
    }),
  ]);

export const VIDEO_HALATION_BOKEH_SWIRL_PRESET_MAP: ReadonlyMap<
  string,
  VideoHalationBokehSwirlPreset
> = new Map(VIDEO_HALATION_BOKEH_SWIRL_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoHalationBokehSwirlPresetById(
  id: unknown,
): VideoHalationBokehSwirlPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  const preset = VIDEO_HALATION_BOKEH_SWIRL_PRESET_MAP.get(id);
  return preset ?? null;
}

interface ModeProfile {
  readonly halationMult: number;
  readonly horizontalAnisotropy: number;
  readonly swirlMult: number;
  readonly catEyeMult: number;
  readonly vignetteMult: number;
}

function getModeProfile(mode: VideoHalationBokehSwirlMode): ModeProfile {
  switch (mode) {
    case 'petzval-swirl-bokeh':
      return {
        halationMult: 0.85,
        horizontalAnisotropy: 1.15,
        swirlMult: 1.3,
        catEyeMult: 1.05,
        vignetteMult: 1.0,
      };
    case 'anamorphic-cat-eye':
      return {
        halationMult: 1.1,
        horizontalAnisotropy: 2.0,
        swirlMult: 0.75,
        catEyeMult: 1.35,
        vignetteMult: 1.1,
      };
    case 'cinema-red-halation':
      return {
        halationMult: 1.35,
        horizontalAnisotropy: 1.35,
        swirlMult: 0.5,
        catEyeMult: 0.65,
        vignetteMult: 0.8,
      };
    case 'vintage-helios-vignette':
      return {
        halationMult: 0.95,
        horizontalAnisotropy: 1.1,
        swirlMult: 1.15,
        catEyeMult: 1.15,
        vignetteMult: 1.3,
      };
  }
}

function sampleBilinearRgb(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
): [number, number, number] {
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

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const r = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
  const g = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
  const b = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
  return [r, g, b];
}

/**
 * Deterministic, pure RGBA frame processor applying cinema red-layer halation streaks,
 * tangential Petzval peripheral bokeh swirl, and anamorphic cat-eye mechanical vignetting.
 * Never mutates the input buffer and preserves alpha verbatim.
 */
export function processVideoHalationBokehSwirlRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoHalationBokehSwirlConfig> | null,
): Uint8ClampedArray {
  const safeW = Number.isInteger(width) && width > 0 ? width : 0;
  const safeH = Number.isInteger(height) && height > 0 ? height : 0;
  const expectedLength = safeW * safeH * 4;
  if (safeW === 0 || safeH === 0 || rgba.length < expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const safe = sanitizeVideoHalationBokehSwirlConfig(config);
  const out = new Uint8ClampedArray(rgba.length);
  out.set(rgba);

  if (isVideoHalationBokehSwirlBypassed(safe)) {
    return out;
  }

  const profile = getModeProfile(safe.mode);
  const pixelCount = safeW * safeH;
  const threshold = safe.highlightThreshold / 100;
  const invSpan = 1 / Math.max(0.02, 1 - threshold);

  // Step 1: Extract specular highlight energy map
  const hiMap = new Float32Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
    if (luma > threshold) {
      const excess = (luma - threshold) * invSpan;
      hiMap[p] = excess * excess;
    }
  }

  // Step 2: Separable anisotropic halation streak scatter (horizontal wider than vertical)
  const hRadius = Math.max(1, Math.min(24, Math.round(safe.streakRadiusPx * profile.horizontalAnisotropy)));
  const vRadius = Math.max(1, Math.min(16, Math.round(safe.streakRadiusPx * 0.65)));
  const hBlur = new Float32Array(pixelCount);
  const halationField = new Float32Array(pixelCount);

  if (safe.halationStrength > 0) {
    for (let y = 0; y < safeH; y++) {
      const rowOffset = y * safeW;
      for (let x = 0; x < safeW; x++) {
        let sum = 0;
        let wSum = 0;
        const xStart = Math.max(0, x - hRadius);
        const xEnd = Math.min(safeW - 1, x + hRadius);
        for (let sx = xStart; sx <= xEnd; sx++) {
          const dist = Math.abs(sx - x) / (hRadius + 1);
          const weight = 1 - dist;
          sum += hiMap[rowOffset + sx] * weight;
          wSum += weight;
        }
        hBlur[rowOffset + x] = wSum > 0 ? sum / wSum : 0;
      }
    }

    for (let y = 0; y < safeH; y++) {
      const yStart = Math.max(0, y - vRadius);
      const yEnd = Math.min(safeH - 1, y + vRadius);
      for (let x = 0; x < safeW; x++) {
        let sum = 0;
        let wSum = 0;
        for (let sy = yStart; sy <= yEnd; sy++) {
          const dist = Math.abs(sy - y) / (vRadius + 1);
          const weight = 1 - dist;
          sum += hBlur[sy * safeW + x] * weight;
          wSum += weight;
        }
        halationField[y * safeW + x] = wSum > 0 ? sum / wSum : 0;
      }
    }
  }

  // Step 3: Per-pixel Petzval tangential bokeh swirl, cat-eye compression, halation glow & vignette
  const cx = (safeW - 1) * 0.5;
  const cy = (safeH - 1) * 0.5;
  const invHalfW = safeW > 1 ? 2 / (safeW - 1) : 1;
  const invHalfH = safeH > 1 ? 2 / (safeH - 1) : 1;
  const minDim = Math.min(safeW, safeH);

  const swirlNorm = (safe.swirlIntensity / 100) * profile.swirlMult;
  const catEyeNorm = (safe.catEyeSqueeze / 100) * profile.catEyeMult;
  const halationNorm = (safe.halationStrength / 100) * profile.halationMult;
  const vignetteNorm = (safe.edgeVignette / 100) * profile.vignetteMult;
  const warmthNorm = safe.warmthShift / 100;
  const mixFactor = safe.mix / 100;

  // Red-layer emulsion chromatic weights
  const halationRWeight = 1.0;
  const halationGWeight = 0.24 + 0.32 * (1 - warmthNorm);
  const halationBWeight = 0.06 + 0.16 * (1 - warmthNorm);

  for (let y = 0; y < safeH; y++) {
    const ny = (y - cy) * invHalfH;
    for (let x = 0; x < safeW; x++) {
      const nx = (x - cx) * invHalfW;
      const p = y * safeW + x;
      const idx = p * 4;

      const rDist = Math.hypot(nx, ny);
      const edgeLinear = Math.min(1, Math.max(0, (rDist - 0.32) / 0.92));
      const edgeWeight = edgeLinear * edgeLinear;

      let wetR = rgba[idx];
      let wetG = rgba[idx + 1];
      let wetB = rgba[idx + 2];

      // Tangential Petzval swirl + cat-eye elliptical compression on periphery
      if ((swirlNorm > 0 || catEyeNorm > 0) && edgeWeight > 0.001 && rDist > 0.001) {
        const invR = 1 / rDist;
        const tanX = -ny * invR;
        const tanY = nx * invR;
        const radX = nx * invR;
        const radY = ny * invR;

        const swirlRadius = Math.min(8, swirlNorm * edgeWeight * (minDim * 0.045 + 1.2));
        const radialSqueeze = Math.min(4, catEyeNorm * edgeWeight * 1.6);

        const sPlus = sampleBilinearRgb(
          rgba,
          safeW,
          safeH,
          x + tanX * swirlRadius - radX * radialSqueeze * 0.35,
          y + tanY * swirlRadius - radY * radialSqueeze * 0.35,
        );
        const sMinus = sampleBilinearRgb(
          rgba,
          safeW,
          safeH,
          x - tanX * swirlRadius + radX * radialSqueeze * 0.35,
          y - tanY * swirlRadius + radY * radialSqueeze * 0.35,
        );

        const blendSwirl = Math.min(0.85, (swirlNorm * 0.55 + catEyeNorm * 0.25) * edgeWeight);
        const avgR = (wetR + sPlus[0] + sMinus[0]) / 3;
        const avgG = (wetG + sPlus[1] + sMinus[1]) / 3;
        const avgB = (wetB + sPlus[2] + sMinus[2]) / 3;

        wetR = wetR + (avgR - wetR) * blendSwirl;
        wetG = wetG + (avgG - wetG) * blendSwirl;
        wetB = wetB + (avgB - wetB) * blendSwirl;
      }

      // Red-layer cinema halation streak addition
      if (halationNorm > 0) {
        const halo = halationField[p] * halationNorm * 220;
        if (halo > 0.01) {
          wetR += halo * halationRWeight;
          wetG += halo * halationGWeight;
          wetB += halo * halationBWeight;
        }
      }

      // Mechanical optical & cat-eye edge vignette falloff
      if (vignetteNorm > 0 || catEyeNorm > 0) {
        const catEyeCorner = catEyeNorm * 0.22 * edgeWeight * (0.65 + 0.35 * Math.abs(nx));
        const vigDrop = Math.min(0.88, vignetteNorm * 0.58 * edgeWeight + catEyeCorner);
        const gain = 1 - vigDrop;
        wetR *= gain;
        wetG *= gain;
        wetB *= gain;
      }

      out[idx] = clampByte(rgba[idx] + (wetR - rgba[idx]) * mixFactor);
      out[idx + 1] = clampByte(rgba[idx + 1] + (wetG - rgba[idx + 1]) * mixFactor);
      out[idx + 2] = clampByte(rgba[idx + 2] + (wetB - rgba[idx + 2]) * mixFactor);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

export function analyzeVideoHalationBokehSwirlTelemetry(
  config?: Partial<VideoHalationBokehSwirlConfig> | null,
): VideoHalationBokehSwirlTelemetry {
  const safe = sanitizeVideoHalationBokehSwirlConfig(config);
  const bypassed = isVideoHalationBokehSwirlBypassed(safe);
  if (bypassed) {
    return Object.freeze({
      halationGlowEnergyPct: 0,
      catEyeSqueezeFactor: 1,
      petzvalSwirlEccentricity: 0,
      highlightBloomCoveragePct: 0,
      vignetteAttenuationDb: 0,
      bypassed: true,
    });
  }

  const profile = getModeProfile(safe.mode);
  const mixNorm = safe.mix / 100;
  const halationGlowEnergyPct = roundTo(
    Math.min(100, safe.halationStrength * profile.halationMult * mixNorm * (0.55 + safe.streakRadiusPx / 24)),
    1,
  );
  const catEyeSqueezeFactor = roundTo(
    1 + (safe.catEyeSqueeze / 100) * profile.catEyeMult * mixNorm * 0.9,
    2,
  );
  const petzvalSwirlEccentricity = roundTo(
    Math.min(1, (safe.swirlIntensity / 100) * profile.swirlMult * mixNorm * 0.85),
    2,
  );
  const highlightBloomCoveragePct = roundTo(
    Math.min(100, ((100 - safe.highlightThreshold) / 60) * 72 * mixNorm + (safe.streakRadiusPx / 16) * 28 * mixNorm),
    1,
  );
  const vignetteAttenuationDb = roundTo(
    Math.min(12, ((safe.edgeVignette / 100) * profile.vignetteMult * 6.5 + (safe.catEyeSqueeze / 100) * 2.1) * mixNorm),
    2,
  );

  return Object.freeze({
    halationGlowEnergyPct,
    catEyeSqueezeFactor,
    petzvalSwirlEccentricity,
    highlightBloomCoveragePct,
    vignetteAttenuationDb,
    bypassed: false,
  });
}

export function buildVideoHalationBokehSwirlFiltergraph(
  config?: Partial<VideoHalationBokehSwirlConfig> | null,
): string {
  const safe = sanitizeVideoHalationBokehSwirlConfig(config);
  if (isVideoHalationBokehSwirlBypassed(safe)) {
    return 'null';
  }

  const profile = getModeProfile(safe.mode);
  const mixNorm = safe.mix / 100;
  const sigma = roundTo(
    Math.max(0.25, Math.min(8, (safe.streakRadiusPx * 0.25 + (safe.swirlIntensity / 100) * 1.4) * mixNorm)),
    2,
  );
  const redShift = roundTo(
    Math.max(0, Math.min(0.45, (safe.halationStrength / 100) * profile.halationMult * (0.18 + (safe.warmthShift / 100) * 0.22) * mixNorm)),
    3,
  );
  const blueTrim = roundTo(-redShift * 0.45, 3);
  const vigAngle = roundTo(
    Math.max(0.05, Math.min(1.2, ((safe.edgeVignette / 100) * 0.72 + (safe.catEyeSqueeze / 100) * 0.28) * profile.vignetteMult * mixNorm)),
    3,
  );

  return `gblur=sigma=${sigma},colorbalance=rh=${redShift}:bh=${blueTrim},vignette=angle=${vigAngle}:mode=forward`;
}

export function summarizeVideoHalationBokehSwirlConfig(
  config?: Partial<VideoHalationBokehSwirlConfig> | null,
): string {
  const safe = sanitizeVideoHalationBokehSwirlConfig(config);
  if (isVideoHalationBokehSwirlBypassed(safe)) {
    return 'Bypass (halation & swirl bokeh off)';
  }
  const modeLabel = getVideoHalationBokehSwirlModeLabel(safe.mode);
  return `${modeLabel} · Halation ${Math.round(safe.halationStrength)}% · Swirl ${Math.round(safe.swirlIntensity)}% · Cat-Eye ${Math.round(safe.catEyeSqueeze)}% · Mix ${Math.round(safe.mix)}%`;
}

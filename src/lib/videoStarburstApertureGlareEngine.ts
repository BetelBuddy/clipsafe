/**
 * Pro-NLE Phase 130 — Video Cinema Starburst Diffraction, Optical Cross-Screen Flare
 * & Specular Aperture Glare Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated operating modes: Cinema 6-Point Star, Anamorphic Cross 4,
 *   Vintage 8-Blade Glare, Prism Rainbow Diffraction
 * - 4 deeply frozen studio presets backed by module-level ReadonlyMap with prototype-safe
 *   lookup returning null for unknown/prototype keys (`__proto__`, `constructor`, `toString`)
 * - Specular highlight peak detection above Rec.709 luma threshold with deterministic
 *   directional aperture diffraction rays along evenly spaced blade angles (`rotationDeg`),
 *   radial falloff, optional spectral RGB chromatic dispersion, warm/cool tint, soft
 *   highlight shoulder roll-off (`<= 255`), and parallel dry/wet mix
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, bounded numeric FFmpeg filtergraph builder (`split`/`lutrgb`/`gblur`/
 *   `blend`/`eq`, or `'null'`), and concise human-readable summary
 */

export type VideoStarburstApertureGlareMode =
  | 'cinema-6-point-star'
  | 'anamorphic-cross-4'
  | 'vintage-8-blade-glare'
  | 'prism-rainbow-diffraction';

export type VideoStarburstApertureGlarePresetId =
  | 'cinema-6-point-gold'
  | 'anamorphic-cross-streak'
  | 'vintage-8-blade-tungsten'
  | 'prism-rainbow-sparkle';

export type VideoStarburstBladeCount = 4 | 6 | 8;

export interface VideoStarburstApertureGlareConfig {
  readonly enabled: boolean;
  readonly mode: VideoStarburstApertureGlareMode;
  /** Specular Rec.709 luma threshold (0.4..0.98). */
  readonly threshold: number;
  /** Diffraction ray intensity (0..100%). */
  readonly intensity: number;
  /** Maximum directional ray length in pixels (4..48 px). */
  readonly rayLength: number;
  /** Iris blade count controlling diffraction spikes (4 | 6 | 8). */
  readonly bladeCount: VideoStarburstBladeCount;
  /** Aperture diffraction rotation offset in degrees (0..90°). */
  readonly rotationDeg: number;
  /** Spectral RGB chromatic dispersion along diffraction rays (0..100%). */
  readonly chromaticSpread: number;
  /** Warm/cool optical tint shift (-50..50). */
  readonly warmth: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoStarburstApertureGlarePreset {
  readonly id: VideoStarburstApertureGlarePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoStarburstApertureGlareConfig;
}

export interface VideoStarburstApertureGlareTelemetry {
  readonly highlightCoveragePct: number;
  readonly peakStarBoost: number;
  readonly rayCount: number;
  readonly spectralSpreadIndex: number;
  readonly bypassed: boolean;
}

export const VIDEO_STARBURST_APERTURE_GLARE_BOUNDS = Object.freeze({
  threshold: Object.freeze({ min: 0.4, max: 0.98, defaultValue: 0.78 }),
  intensity: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  rayLength: Object.freeze({ min: 4, max: 48, defaultValue: 24 }),
  bladeCount: Object.freeze({ values: Object.freeze([4, 6, 8] as const), defaultValue: 6 as const }),
  rotationDeg: Object.freeze({ min: 0, max: 90, defaultValue: 15 }),
  chromaticSpread: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  warmth: Object.freeze({ min: -50, max: 50, defaultValue: 0 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_STARBURST_APERTURE_GLARE_MODES: readonly VideoStarburstApertureGlareMode[] =
  Object.freeze([
    'cinema-6-point-star',
    'anamorphic-cross-4',
    'vintage-8-blade-glare',
    'prism-rainbow-diffraction',
  ]);

export const VIDEO_STARBURST_BLADE_COUNTS: readonly VideoStarburstBladeCount[] = Object.freeze([
  4, 6, 8,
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

function rec709LumaNorm(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function softShoulder255(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const knee = 216;
  if (value <= knee) return value;
  const excess = value - knee;
  const headroom = 255 - knee;
  return knee + headroom * (1 - Math.exp(-excess / headroom));
}

export function sanitizeVideoStarburstApertureGlareMode(
  mode: unknown,
): VideoStarburstApertureGlareMode {
  switch (mode) {
    case 'cinema-6-point-star':
    case 'anamorphic-cross-4':
    case 'vintage-8-blade-glare':
    case 'prism-rainbow-diffraction':
      return mode;
    default:
      return 'cinema-6-point-star';
  }
}

export function sanitizeVideoStarburstBladeCount(value: unknown): VideoStarburstBladeCount {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 6;
  if (num <= 5) return 4;
  if (num <= 7) return 6;
  return 8;
}

export function getVideoStarburstApertureGlareModeLabel(
  mode: VideoStarburstApertureGlareMode,
): string {
  switch (mode) {
    case 'cinema-6-point-star':
      return 'Cinema 6-Point Star';
    case 'anamorphic-cross-4':
      return 'Anamorphic Cross 4';
    case 'vintage-8-blade-glare':
      return 'Vintage 8-Blade Glare';
    case 'prism-rainbow-diffraction':
      return 'Prism Rainbow Diffraction';
    default:
      return 'Cinema 6-Point Star';
  }
}

export function createBypassVideoStarburstApertureGlareConfig(): VideoStarburstApertureGlareConfig {
  return Object.freeze({
    enabled: false,
    mode: 'cinema-6-point-star' as const,
    threshold: VIDEO_STARBURST_APERTURE_GLARE_BOUNDS.threshold.defaultValue,
    intensity: 0,
    rayLength: VIDEO_STARBURST_APERTURE_GLARE_BOUNDS.rayLength.defaultValue,
    bladeCount: VIDEO_STARBURST_APERTURE_GLARE_BOUNDS.bladeCount.defaultValue,
    rotationDeg: VIDEO_STARBURST_APERTURE_GLARE_BOUNDS.rotationDeg.defaultValue,
    chromaticSpread: 0,
    warmth: 0,
    mix: 0,
  });
}

export function sanitizeVideoStarburstApertureGlareConfig(
  input?: Partial<VideoStarburstApertureGlareConfig> | null,
): VideoStarburstApertureGlareConfig {
  if (!input || typeof input !== 'object') {
    return createBypassVideoStarburstApertureGlareConfig();
  }
  const b = VIDEO_STARBURST_APERTURE_GLARE_BOUNDS;
  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: sanitizeVideoStarburstApertureGlareMode(input.mode),
    threshold: roundTo(
      clampFinite(input.threshold, b.threshold.min, b.threshold.max, b.threshold.defaultValue),
      3,
    ),
    intensity: roundTo(
      clampFinite(input.intensity, b.intensity.min, b.intensity.max, b.intensity.defaultValue),
      1,
    ),
    rayLength: Math.round(
      clampFinite(input.rayLength, b.rayLength.min, b.rayLength.max, b.rayLength.defaultValue),
    ),
    bladeCount: sanitizeVideoStarburstBladeCount(input.bladeCount),
    rotationDeg: roundTo(
      clampFinite(
        input.rotationDeg,
        b.rotationDeg.min,
        b.rotationDeg.max,
        b.rotationDeg.defaultValue,
      ),
      1,
    ),
    chromaticSpread: roundTo(
      clampFinite(
        input.chromaticSpread,
        b.chromaticSpread.min,
        b.chromaticSpread.max,
        b.chromaticSpread.defaultValue,
      ),
      1,
    ),
    warmth: roundTo(clampFinite(input.warmth, b.warmth.min, b.warmth.max, b.warmth.defaultValue), 1),
    mix: roundTo(clampFinite(input.mix, b.mix.min, b.mix.max, b.mix.defaultValue), 1),
  });
}

export function isVideoStarburstApertureGlareBypassed(
  config?: Partial<VideoStarburstApertureGlareConfig> | null,
): boolean {
  const safe = sanitizeVideoStarburstApertureGlareConfig(config);
  return !safe.enabled || safe.mix <= 0 || safe.intensity <= 0;
}

export const VIDEO_STARBURST_APERTURE_GLARE_PRESETS: readonly VideoStarburstApertureGlarePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'cinema-6-point-gold' as const,
      label: 'Cinema 6-Point Gold',
      description:
        'Classic 6-blade prime lens starburst diffraction with warm tungsten highlight sheen and restrained spectral dispersion.',
      config: sanitizeVideoStarburstApertureGlareConfig({
        enabled: true,
        mode: 'cinema-6-point-star',
        threshold: 0.78,
        intensity: 68,
        rayLength: 26,
        bladeCount: 6,
        rotationDeg: 15,
        chromaticSpread: 24,
        warmth: 18,
        mix: 86,
      }),
    }),
    Object.freeze({
      id: 'anamorphic-cross-streak' as const,
      label: 'Anamorphic Cross Streak',
      description:
        '4-point optical cross-screen flare emphasizing cool cyan horizontal anamorphic streaks across practical lights.',
      config: sanitizeVideoStarburstApertureGlareConfig({
        enabled: true,
        mode: 'anamorphic-cross-4',
        threshold: 0.74,
        intensity: 76,
        rayLength: 36,
        bladeCount: 4,
        rotationDeg: 0,
        chromaticSpread: 42,
        warmth: -22,
        mix: 88,
      }),
    }),
    Object.freeze({
      id: 'vintage-8-blade-tungsten' as const,
      label: 'Vintage 8-Blade Tungsten',
      description:
        'Stopped-down 8-blade vintage cinema iris producing fine symmetrical golden specular glints on streetlights and candles.',
      config: sanitizeVideoStarburstApertureGlareConfig({
        enabled: true,
        mode: 'vintage-8-blade-glare',
        threshold: 0.72,
        intensity: 64,
        rayLength: 22,
        bladeCount: 8,
        rotationDeg: 22.5,
        chromaticSpread: 18,
        warmth: 26,
        mix: 82,
      }),
    }),
    Object.freeze({
      id: 'prism-rainbow-sparkle' as const,
      label: 'Prism Rainbow Sparkle',
      description:
        'High-dispersion spectral diffraction grating splitting bright specular peaks into vivid RGB rainbow starburst rays.',
      config: sanitizeVideoStarburstApertureGlareConfig({
        enabled: true,
        mode: 'prism-rainbow-diffraction',
        threshold: 0.7,
        intensity: 84,
        rayLength: 34,
        bladeCount: 6,
        rotationDeg: 30,
        chromaticSpread: 88,
        warmth: 4,
        mix: 92,
      }),
    }),
  ]);

export const VIDEO_STARBURST_APERTURE_GLARE_PRESET_MAP: ReadonlyMap<
  string,
  VideoStarburstApertureGlarePreset
> = new Map(VIDEO_STARBURST_APERTURE_GLARE_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoStarburstApertureGlarePresetById(
  id: string,
): VideoStarburstApertureGlarePreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return VIDEO_STARBURST_APERTURE_GLARE_PRESET_MAP.get(id) ?? null;
}

interface ModeProfile {
  readonly rayWeightBoost: number;
  readonly horizontalAnamorphicBias: number;
  readonly dispersionBoost: number;
  readonly falloffExponent: number;
}

function getModeProfile(mode: VideoStarburstApertureGlareMode): ModeProfile {
  switch (mode) {
    case 'cinema-6-point-star':
      return {
        rayWeightBoost: 1.0,
        horizontalAnamorphicBias: 1.0,
        dispersionBoost: 0.85,
        falloffExponent: 1.65,
      };
    case 'anamorphic-cross-4':
      return {
        rayWeightBoost: 1.12,
        horizontalAnamorphicBias: 1.45,
        dispersionBoost: 1.05,
        falloffExponent: 1.45,
      };
    case 'vintage-8-blade-glare':
      return {
        rayWeightBoost: 0.92,
        horizontalAnamorphicBias: 1.0,
        dispersionBoost: 0.7,
        falloffExponent: 1.85,
      };
    case 'prism-rainbow-diffraction':
      return {
        rayWeightBoost: 1.15,
        horizontalAnamorphicBias: 1.0,
        dispersionBoost: 1.45,
        falloffExponent: 1.4,
      };
    default:
      return {
        rayWeightBoost: 1.0,
        horizontalAnamorphicBias: 1.0,
        dispersionBoost: 0.85,
        falloffExponent: 1.65,
      };
  }
}

function computeWarmthTint(warmth: number): readonly [number, number, number] {
  const norm = warmth / 50; // -1..1
  const rGain = 1 + norm * 0.28;
  const gGain = 1 + norm * 0.04;
  const bGain = 1 - norm * 0.28;
  return [rGain, gGain, bGain] as const;
}

/**
 * Pure, non-mutating RGBA pixel processor for Cinema Starburst Diffraction & Aperture Glare.
 * - Bit-identical copy when bypassed (`!enabled || mix === 0 || intensity === 0`)
 * - Preserves alpha channel verbatim (`out[i + 3] = rgba[i + 3]`)
 */
export function processVideoStarburstApertureGlareRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoStarburstApertureGlareConfig> | null,
): Uint8ClampedArray {
  const safe = sanitizeVideoStarburstApertureGlareConfig(config);
  const out = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4 ||
    isVideoStarburstApertureGlareBypassed(safe)
  ) {
    return out;
  }

  const pixelCount = width * height;
  const accR = new Float32Array(pixelCount);
  const accG = new Float32Array(pixelCount);
  const accB = new Float32Array(pixelCount);

  const profile = getModeProfile(safe.mode);
  const [warmR, warmG, warmB] = computeWarmthTint(safe.warmth);
  const intensityScale = (safe.intensity / 100) * profile.rayWeightBoost;
  const spreadNorm = (safe.chromaticSpread / 100) * profile.dispersionBoost;
  const mixNorm = safe.mix / 100;
  const rayCount = safe.bladeCount;
  const angleStepRad = (2 * Math.PI) / rayCount;
  const baseRad = (safe.rotationDeg * Math.PI) / 180;
  const thresholdSpan = Math.max(0.02, 1 - safe.threshold);

  // Precompute ray direction cosines/sines and per-ray lengths
  const cosTable = new Float32Array(rayCount);
  const sinTable = new Float32Array(rayCount);
  const lenTable = new Int32Array(rayCount);
  const rayGainTable = new Float32Array(rayCount);

  for (let k = 0; k < rayCount; k++) {
    const theta = baseRad + k * angleStepRad;
    const cx = Math.cos(theta);
    const sy = Math.sin(theta);
    cosTable[k] = cx;
    sinTable[k] = sy;
    const horizFactor = Math.abs(cx);
    const anamorphicScale =
      profile.horizontalAnamorphicBias > 1
        ? 0.68 + (profile.horizontalAnamorphicBias - 0.68) * horizFactor
        : 1.0;
    lenTable[k] = Math.max(2, Math.round(safe.rayLength * anamorphicScale));
    rayGainTable[k] = anamorphicScale;
  }

  // Cast diffraction rays from every specular highlight peak above Rec.709 threshold
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const pIdx = rowOffset + x;
      const rgbaIdx = pIdx * 4;
      const srcR = rgba[rgbaIdx];
      const srcG = rgba[rgbaIdx + 1];
      const srcB = rgba[rgbaIdx + 2];
      const luma = rec709LumaNorm(srcR, srcG, srcB);
      if (luma <= safe.threshold) continue;

      const excess = (luma - safe.threshold) / thresholdSpan;
      const peakEnergy = excess * intensityScale * 155;
      const baseEnergyR = peakEnergy * (0.45 + 0.55 * (srcR / 255)) * warmR;
      const baseEnergyG = peakEnergy * (0.45 + 0.55 * (srcG / 255)) * warmG;
      const baseEnergyB = peakEnergy * (0.45 + 0.55 * (srcB / 255)) * warmB;

      // Subtle core halo bloom at the specular source itself
      const coreBoost = 0.22 * intensityScale;
      accR[pIdx] += baseEnergyR * coreBoost;
      accG[pIdx] += baseEnergyG * coreBoost;
      accB[pIdx] += baseEnergyB * coreBoost;

      for (let k = 0; k < rayCount; k++) {
        const dx = cosTable[k];
        const dy = sinTable[k];
        const maxStep = lenTable[k];
        const rayGain = rayGainTable[k];

        for (let step = 1; step <= maxStep; step++) {
          const tx = Math.round(x + dx * step);
          const ty = Math.round(y + dy * step);
          if (tx < 0 || tx >= width || ty < 0 || ty >= height) break;

          const t = step / maxStep; // 0..1 along ray
          const falloff = Math.pow(1 - t, profile.falloffExponent) * rayGain;

          // Spectral RGB chromatic dispersion along ray distance
          let rDisp = 1.0;
          let gDisp = 1.0;
          let bDisp = 1.0;
          if (spreadNorm > 0.001) {
            const phase = t * Math.PI * 2.2;
            rDisp = 1 + spreadNorm * 0.55 * Math.sin(phase + 0.2);
            gDisp = 1 + spreadNorm * 0.35 * Math.sin(phase + 2.29);
            bDisp = 1 + spreadNorm * 0.55 * Math.sin(phase + 4.38);
            if (rDisp < 0.2) rDisp = 0.2;
            if (gDisp < 0.2) gDisp = 0.2;
            if (bDisp < 0.2) bDisp = 0.2;
          }

          const targetIdx = ty * width + tx;
          const weight = falloff * 0.42;
          accR[targetIdx] += baseEnergyR * weight * rDisp;
          accG[targetIdx] += baseEnergyG * weight * gDisp;
          accB[targetIdx] += baseEnergyB * weight * bDisp;
        }
      }
    }
  }

  // Composite diffraction glare with soft highlight shoulder roll-off and dry/wet mix
  for (let pIdx = 0; pIdx < pixelCount; pIdx++) {
    const rgbaIdx = pIdx * 4;
    const dryR = rgba[rgbaIdx];
    const dryG = rgba[rgbaIdx + 1];
    const dryB = rgba[rgbaIdx + 2];

    const wetR = softShoulder255(dryR + accR[pIdx]);
    const wetG = softShoulder255(dryG + accG[pIdx]);
    const wetB = softShoulder255(dryB + accB[pIdx]);

    out[rgbaIdx] = clampByte(dryR + (wetR - dryR) * mixNorm);
    out[rgbaIdx + 1] = clampByte(dryG + (wetG - dryG) * mixNorm);
    out[rgbaIdx + 2] = clampByte(dryB + (wetB - dryB) * mixNorm);
    // Preserve alpha verbatim
    out[rgbaIdx + 3] = rgba[rgbaIdx + 3];
  }

  return out;
}

/**
 * Pure deterministic telemetry analyzer for Starburst Diffraction & Aperture Glare.
 */
export function analyzeVideoStarburstApertureGlareTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoStarburstApertureGlareConfig> | null,
): VideoStarburstApertureGlareTelemetry {
  const safe = sanitizeVideoStarburstApertureGlareConfig(config);
  const bypassed = isVideoStarburstApertureGlareBypassed(safe);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return Object.freeze({
      highlightCoveragePct: 0,
      peakStarBoost: 0,
      rayCount: safe.bladeCount,
      spectralSpreadIndex: 0,
      bypassed: true,
    });
  }

  const pixelCount = width * height;
  let highlightPixels = 0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const luma = rec709LumaNorm(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    if (luma > safe.threshold) {
      highlightPixels++;
    }
  }

  const highlightCoveragePct = roundTo((highlightPixels / pixelCount) * 100, 2);

  if (bypassed) {
    return Object.freeze({
      highlightCoveragePct,
      peakStarBoost: 0,
      rayCount: safe.bladeCount,
      spectralSpreadIndex: 0,
      bypassed: true,
    });
  }

  const processed = processVideoStarburstApertureGlareRgba(rgba, width, height, safe);
  let peakStarBoost = 0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const dr = processed[idx] - rgba[idx];
    const dg = processed[idx + 1] - rgba[idx + 1];
    const db = processed[idx + 2] - rgba[idx + 2];
    const maxDelta = Math.max(dr, dg, db);
    if (maxDelta > peakStarBoost) {
      peakStarBoost = maxDelta;
    }
  }

  const profile = getModeProfile(safe.mode);
  const spectralSpreadIndex = roundTo(
    Math.min(
      100,
      (safe.chromaticSpread / 100) * profile.dispersionBoost * (safe.rayLength / 48) * 100,
    ),
    2,
  );

  return Object.freeze({
    highlightCoveragePct,
    peakStarBoost: roundTo(peakStarBoost, 2),
    rayCount: safe.bladeCount,
    spectralSpreadIndex,
    bypassed: false,
  });
}

/**
 * Pure bounded numeric FFmpeg filtergraph builder using split/lutrgb/gblur/blend/eq.
 * Returns `'null'` on bypass.
 */
export function buildVideoStarburstApertureGlareFiltergraph(
  config?: Partial<VideoStarburstApertureGlareConfig> | null,
): string {
  const safe = sanitizeVideoStarburstApertureGlareConfig(config);
  if (isVideoStarburstApertureGlareBypassed(safe)) {
    return 'null';
  }

  const thresh255 = Math.round(safe.threshold * 255);
  const sigmaH = roundTo(
    safe.mode === 'anamorphic-cross-4' ? safe.rayLength * 0.45 : safe.rayLength * 0.28,
    2,
  );
  const sigmaV = roundTo(
    safe.mode === 'anamorphic-cross-4' ? Math.max(1.2, safe.rayLength * 0.14) : safe.rayLength * 0.28,
    2,
  );
  const blendOpacity = roundTo((safe.intensity / 100) * (safe.mix / 100), 3);
  const satBoost = roundTo(1 + (safe.chromaticSpread / 100) * 0.35, 3);
  const gammaR = roundTo(1 + (safe.warmth / 50) * 0.12, 3);
  const gammaB = roundTo(1 - (safe.warmth / 50) * 0.12, 3);

  return [
    'split[star_base][star_hi]',
    `[star_hi]lutrgb=r='if(gt(val,${thresh255}),val-${thresh255},0)':g='if(gt(val,${thresh255}),val-${thresh255},0)':b='if(gt(val,${thresh255}),val-${thresh255},0)',gblur=sigma=${sigmaH}:sigmaV=${sigmaV}:steps=2,eq=saturation=${satBoost}:gamma_r=${gammaR}:gamma_b=${gammaB}[star_glare]`,
    `[star_base][star_glare]blend=all_mode=screen:all_opacity=${blendOpacity}`,
  ].join(';');
}

/**
 * Concise human-readable summary of the current starburst aperture glare configuration.
 */
export function summarizeVideoStarburstApertureGlareConfig(
  config?: Partial<VideoStarburstApertureGlareConfig> | null,
): string {
  const safe = sanitizeVideoStarburstApertureGlareConfig(config);
  if (isVideoStarburstApertureGlareBypassed(safe)) {
    return 'Bypass (starburst glare off)';
  }
  const modeLabel = getVideoStarburstApertureGlareModeLabel(safe.mode);
  return `${modeLabel} · ${safe.bladeCount}-Blade · Int ${Math.round(safe.intensity)}% · Ray ${safe.rayLength}px · Mix ${Math.round(safe.mix)}%`;
}

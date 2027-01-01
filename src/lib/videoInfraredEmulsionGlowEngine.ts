/**
 * Pro-NLE Phase 110 — Pure Zero-Dep Video Film Halation, Infrared Wood Effect
 * & Emulsion Glow Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated optical/emulsion modes & prototype-safe ReadonlyMap preset lookup
 * - Separable O(W·H) sliding-window highlight diffusion for red-orange silver-halide
 *   emulsion halation and golden dream bloom with smooth Rec.709 highlight roll-off
 * - Kodak Aerochrome false-color infrared foliage remapping & 720nm monochrome Wood effect
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoInfraredEmulsionGlowMode =
  | 'aerochrome-infrared'
  | 'bw-ir-720nm-wood'
  | 'red-emulsion-halation'
  | 'golden-dream-bloom';

export type VideoInfraredEmulsionGlowPresetId =
  | 'kodak-aerochrome-ir'
  | 'ir-720nm-silver-foliage'
  | 'cinema-red-halation'
  | 'ethereal-emulsion-glow';

export interface VideoInfraredEmulsionGlowConfig {
  readonly enabled: boolean;
  readonly mode: VideoInfraredEmulsionGlowMode;
  /** Infrared foliage luminance/crimson boost in percent (0..100). */
  readonly foliageIrBoost: number;
  /** Blue sky optical darkening depth in percent (0..100). */
  readonly skyDarken: number;
  /** Emulsion halation / bloom intensity in percent (0..100). */
  readonly halationIntensity: number;
  /** Separable diffusion blur radius in pixels (1..16). */
  readonly halationRadiusPx: number;
  /** Highlight extraction threshold in percent of full scale (50..98). */
  readonly highlightThreshold: number;
  /** Warmth tint shift (-50..50; negative = cooler cyan/blue, positive = warmer gold/amber). */
  readonly warmthShift: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoInfraredEmulsionGlowPreset {
  readonly id: VideoInfraredEmulsionGlowPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoInfraredEmulsionGlowConfig;
}

export interface VideoInfraredEmulsionGlowTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoInfraredEmulsionGlowMode;
  readonly modeLabel: string;
  /** Estimated percentage of frame pixels exhibiting green foliage / IR response (0..100). */
  readonly foliageIrCoveragePct: number;
  /** Estimated percentage of frame pixels above the highlight halation threshold (0..100). */
  readonly highlightHalationPct: number;
  /** Mean absolute Rec.709 luminance delta across frame (0..255). */
  readonly averageLumaDelta: number;
}

export const VIDEO_INFRARED_EMULSION_GLOW_LIMITS = Object.freeze({
  foliageIrBoostMin: 0,
  foliageIrBoostMax: 100,
  skyDarkenMin: 0,
  skyDarkenMax: 100,
  halationIntensityMin: 0,
  halationIntensityMax: 100,
  halationRadiusPxMin: 1,
  halationRadiusPxMax: 16,
  highlightThresholdMin: 50,
  highlightThresholdMax: 98,
  warmthShiftMin: -50,
  warmthShiftMax: 50,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG: VideoInfraredEmulsionGlowConfig =
  Object.freeze({
    enabled: false,
    mode: 'aerochrome-infrared',
    foliageIrBoost: 0,
    skyDarken: 0,
    halationIntensity: 0,
    halationRadiusPx: 6,
    highlightThreshold: 78,
    warmthShift: 0,
    mix: 0,
  });

export function createBypassVideoInfraredEmulsionGlowConfig(): VideoInfraredEmulsionGlowConfig {
  return DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG;
}

export function normalizeVideoInfraredEmulsionGlowMode(
  raw: unknown,
  fallback: VideoInfraredEmulsionGlowMode = DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.mode,
): VideoInfraredEmulsionGlowMode {
  switch (raw) {
    case 'aerochrome-infrared':
    case 'bw-ir-720nm-wood':
    case 'red-emulsion-halation':
    case 'golden-dream-bloom':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoInfraredEmulsionGlowModeLabel(
  mode: VideoInfraredEmulsionGlowMode,
): string {
  switch (mode) {
    case 'aerochrome-infrared':
      return 'Aerochrome IR';
    case 'bw-ir-720nm-wood':
      return '720nm B&W Wood';
    case 'red-emulsion-halation':
      return 'Red Emulsion Halation';
    case 'golden-dream-bloom':
      return 'Golden Dream Bloom';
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

export function sanitizeVideoInfraredEmulsionGlowConfig(
  input?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): VideoInfraredEmulsionGlowConfig {
  const src = input ?? {};
  const enabled = Boolean(src.enabled);
  const mode = normalizeVideoInfraredEmulsionGlowMode(
    src.mode,
    DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.mode,
  );
  const foliageIrBoost = roundTo2(
    clampFinite(
      src.foliageIrBoost,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.foliageIrBoostMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.foliageIrBoostMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.foliageIrBoost,
    ),
  );
  const skyDarken = roundTo2(
    clampFinite(
      src.skyDarken,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.skyDarkenMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.skyDarkenMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.skyDarken,
    ),
  );
  const halationIntensity = roundTo2(
    clampFinite(
      src.halationIntensity,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.halationIntensityMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.halationIntensityMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.halationIntensity,
    ),
  );
  const halationRadiusPx = Math.round(
    clampFinite(
      src.halationRadiusPx,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.halationRadiusPxMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.halationRadiusPxMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.halationRadiusPx,
    ),
  );
  const highlightThreshold = roundTo2(
    clampFinite(
      src.highlightThreshold,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.highlightThresholdMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.highlightThresholdMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.highlightThreshold,
    ),
  );
  const warmthShift = roundTo2(
    clampFinite(
      src.warmthShift,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.warmthShiftMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.warmthShiftMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.warmthShift,
    ),
  );
  const mix = roundTo2(
    clampFinite(
      src.mix,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.mixMin,
      VIDEO_INFRARED_EMULSION_GLOW_LIMITS.mixMax,
      DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG.mix,
    ),
  );

  return Object.freeze({
    enabled,
    mode,
    foliageIrBoost,
    skyDarken,
    halationIntensity,
    halationRadiusPx,
    highlightThreshold,
    warmthShift,
    mix,
  });
}

export function isVideoInfraredEmulsionGlowBypassed(
  config?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): boolean {
  const cfg = sanitizeVideoInfraredEmulsionGlowConfig(config);
  return !cfg.enabled || cfg.mix <= 0;
}

export const VIDEO_INFRARED_EMULSION_GLOW_PRESETS: readonly VideoInfraredEmulsionGlowPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'kodak-aerochrome-ir' as const,
      label: 'Kodak Aerochrome IR',
      description:
        'False-color infrared film stock pushing green foliage toward luminous crimson-magenta while deepening cobalt skies.',
      config: Object.freeze({
        enabled: true,
        mode: 'aerochrome-infrared' as const,
        foliageIrBoost: 82,
        skyDarken: 68,
        halationIntensity: 24,
        halationRadiusPx: 5,
        highlightThreshold: 80,
        warmthShift: 12,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'ir-720nm-silver-foliage' as const,
      label: '720nm Silver Foliage',
      description:
        'Classic 720nm monochrome infrared Wood effect yielding snow-white foliage and dramatic near-black skies.',
      config: Object.freeze({
        enabled: true,
        mode: 'bw-ir-720nm-wood' as const,
        foliageIrBoost: 88,
        skyDarken: 84,
        halationIntensity: 18,
        halationRadiusPx: 4,
        highlightThreshold: 82,
        warmthShift: 4,
        mix: 96,
      }),
    }),
    Object.freeze({
      id: 'cinema-red-halation' as const,
      label: 'Cinema Red Halation',
      description:
        '35mm silver-halide red-orange emulsion halation diffused around specular highlights and high-contrast edges.',
      config: Object.freeze({
        enabled: true,
        mode: 'red-emulsion-halation' as const,
        foliageIrBoost: 0,
        skyDarken: 0,
        halationIntensity: 78,
        halationRadiusPx: 8,
        highlightThreshold: 72,
        warmthShift: 16,
        mix: 88,
      }),
    }),
    Object.freeze({
      id: 'ethereal-emulsion-glow' as const,
      label: 'Ethereal Emulsion Glow',
      description:
        'Soft golden-hour highlight diffusion bloom with warm emulsion tinting and creamy Rec.709 highlight roll-off.',
      config: Object.freeze({
        enabled: true,
        mode: 'golden-dream-bloom' as const,
        foliageIrBoost: 0,
        skyDarken: 0,
        halationIntensity: 70,
        halationRadiusPx: 10,
        highlightThreshold: 66,
        warmthShift: 28,
        mix: 84,
      }),
    }),
  ]);

export const VIDEO_INFRARED_EMULSION_GLOW_PRESET_MAP: ReadonlyMap<
  string,
  VideoInfraredEmulsionGlowPreset
> = new Map<string, VideoInfraredEmulsionGlowPreset>(
  VIDEO_INFRARED_EMULSION_GLOW_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoInfraredEmulsionGlowPresetById(
  id: unknown,
): VideoInfraredEmulsionGlowPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_INFRARED_EMULSION_GLOW_PRESET_MAP.get(id) ?? null;
}

/**
 * Separable O(W·H) sliding-window box blur on a single-channel Float32 plane.
 * Uses prefix sums per row/column so runtime is strictly O(W·H) independent of radius.
 */
function separableBoxBlurChannel(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const pixelCount = width * height;
  const r = Math.max(1, Math.min(16, Math.round(radius)));
  const horiz = new Float32Array(pixelCount);
  const out = new Float32Array(pixelCount);
  const rowPrefix = new Float32Array(width + 1);
  const colPrefix = new Float32Array(height + 1);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    rowPrefix[0] = 0;
    for (let x = 0; x < width; x++) {
      rowPrefix[x + 1] = rowPrefix[x] + src[rowOffset + x];
    }
    for (let x = 0; x < width; x++) {
      const x0 = x - r < 0 ? 0 : x - r;
      const x1 = x + r >= width ? width - 1 : x + r;
      const count = x1 - x0 + 1;
      horiz[rowOffset + x] = (rowPrefix[x1 + 1] - rowPrefix[x0]) / count;
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    colPrefix[0] = 0;
    for (let y = 0; y < height; y++) {
      colPrefix[y + 1] = colPrefix[y] + horiz[y * width + x];
    }
    for (let y = 0; y < height; y++) {
      const y0 = y - r < 0 ? 0 : y - r;
      const y1 = y + r >= height ? height - 1 : y + r;
      const count = y1 - y0 + 1;
      out[y * width + x] = (colPrefix[y1 + 1] - colPrefix[y0]) / count;
    }
  }

  return out;
}

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes foliage green-dominance weight in [0..1] when G > R && G > B.
 */
function computeFoliageWeight(rNorm: number, gNorm: number, bNorm: number): number {
  if (gNorm <= rNorm || gNorm <= bNorm) return 0;
  const maxOther = rNorm > bNorm ? rNorm : bNorm;
  const excess = gNorm - maxOther;
  const weighted = excess * 2.8 + (gNorm - (rNorm + bNorm) * 0.5) * 0.6;
  if (weighted <= 0) return 0;
  return weighted >= 1 ? 1 : weighted;
}

/**
 * Computes blue-sky dominance weight in [0..1] when B > R && B > G.
 */
function computeSkyWeight(rNorm: number, gNorm: number, bNorm: number): number {
  if (bNorm <= rNorm || bNorm <= gNorm) return 0;
  const maxOther = rNorm > gNorm ? rNorm : gNorm;
  const excess = bNorm - maxOther;
  const weighted = excess * 2.6 + (bNorm - (rNorm + gNorm) * 0.5) * 0.5;
  if (weighted <= 0) return 0;
  return weighted >= 1 ? 1 : weighted;
}

/**
 * Smooth Rec.709 highlight shoulder roll-off in normalized [0..1+] domain.
 */
function applyHighlightRollOff(val: number, shoulderStart: number): number {
  if (val <= shoulderStart) return val;
  const over = val - shoulderStart;
  const headroom = Math.max(0.05, 1 - shoulderStart);
  const compressed = shoulderStart + (headroom * over) / (headroom + over);
  return compressed > 1 ? 1 : compressed;
}

/**
 * Pure non-mutating RGBA pixel processor for Video Film Halation, Infrared Wood Effect
 * & Emulsion Glow.
 */
export function processVideoInfraredEmulsionGlowRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): Uint8ClampedArray {
  const cfg = sanitizeVideoInfraredEmulsionGlowConfig(config);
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

  const pixelCount = safeW * safeH;
  const foliageBoost = cfg.foliageIrBoost / 100;
  const skyDarken = cfg.skyDarken / 100;
  const halationStrength = cfg.halationIntensity / 100;
  const thresholdNorm = cfg.highlightThreshold / 100;
  const warmthNorm = cfg.warmthShift / 50; // -1..+1
  const wet = cfg.mix / 100;
  const dry = 1 - wet;

  // Build highlight mask & diffuse via separable O(W·H) box blur when halation/bloom is active
  const needsHighlightDiffusion =
    halationStrength > 0 ||
    cfg.mode === 'red-emulsion-halation' ||
    cfg.mode === 'golden-dream-bloom';

  let diffusedHighlight: Float32Array | null = null;
  let diffusedHighlightR: Float32Array | null = null;
  let diffusedHighlightG: Float32Array | null = null;
  let diffusedHighlightB: Float32Array | null = null;

  if (needsHighlightDiffusion) {
    const invRange = 1 / Math.max(0.02, 1 - thresholdNorm);
    if (cfg.mode === 'golden-dream-bloom') {
      const hiR = new Float32Array(pixelCount);
      const hiG = new Float32Array(pixelCount);
      const hiB = new Float32Array(pixelCount);
      for (let p = 0; p < pixelCount; p++) {
        const idx = p * 4;
        const rN = rgba[idx] / 255;
        const gN = rgba[idx + 1] / 255;
        const bN = rgba[idx + 2] / 255;
        const lumaN = rec709Luma(rN, gN, bN);
        if (lumaN > thresholdNorm) {
          const excess = Math.min(1, (lumaN - thresholdNorm) * invRange);
          hiR[p] = rN * excess;
          hiG[p] = gN * excess;
          hiB[p] = bN * excess;
        }
      }
      diffusedHighlightR = separableBoxBlurChannel(hiR, safeW, safeH, cfg.halationRadiusPx);
      diffusedHighlightG = separableBoxBlurChannel(hiG, safeW, safeH, cfg.halationRadiusPx);
      diffusedHighlightB = separableBoxBlurChannel(hiB, safeW, safeH, cfg.halationRadiusPx);
    } else {
      const hiMask = new Float32Array(pixelCount);
      for (let p = 0; p < pixelCount; p++) {
        const idx = p * 4;
        const rN = rgba[idx] / 255;
        const gN = rgba[idx + 1] / 255;
        const bN = rgba[idx + 2] / 255;
        const lumaN = rec709Luma(rN, gN, bN);
        if (lumaN > thresholdNorm) {
          hiMask[p] = Math.min(1, (lumaN - thresholdNorm) * invRange);
        }
      }
      diffusedHighlight = separableBoxBlurChannel(hiMask, safeW, safeH, cfg.halationRadiusPx);
    }
  }

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const srcR = rgba[idx];
    const srcG = rgba[idx + 1];
    const srcB = rgba[idx + 2];
    const srcA = rgba[idx + 3];

    const rN = srcR / 255;
    const gN = srcG / 255;
    const bN = srcB / 255;

    let procR = rN;
    let procG = gN;
    let procB = bN;

    switch (cfg.mode) {
      case 'aerochrome-infrared': {
        // Kodak Aerochrome false-color IR channel remapping:
        // Green foliage (G > R & G > B) shifts strongly toward crimson/magenta;
        // Blue sky darkens proportionally to skyDarken.
        const foliageW = computeFoliageWeight(rN, gN, bN);
        const skyW = computeSkyWeight(rN, gN, bN);

        const baseR = rN * 0.55 + gN * (0.45 + 0.55 * foliageBoost);
        const baseG = gN * (1 - 0.65 * foliageBoost) + bN * 0.2;
        const baseB = bN * (1 - 0.45 * skyDarken) + rN * 0.12;

        const crimsonR = Math.min(1.25, baseR + foliageW * (0.42 + 0.58 * foliageBoost));
        const crimsonG = Math.max(0, baseG - foliageW * (0.48 + 0.42 * foliageBoost));
        const crimsonB = Math.min(
          1,
          Math.max(0, baseB + foliageW * 0.24 * foliageBoost - skyW * 0.55 * skyDarken),
        );

        const skyAtten = 1 - skyW * 0.62 * skyDarken;
        procR = crimsonR * skyAtten;
        procG = crimsonG * skyAtten;
        procB = crimsonB * (1 - skyW * 0.35 * skyDarken);

        if (diffusedHighlight && halationStrength > 0) {
          const halo = diffusedHighlight[p] * halationStrength * 0.45;
          procR += halo * 0.95;
          procG += halo * 0.18;
          procB += halo * 0.32;
        }
        break;
      }

      case 'bw-ir-720nm-wood': {
        // Classic 720nm monochrome infrared Wood effect:
        // Snow-white luminous foliage + deep near-black blue skies.
        const foliageW = computeFoliageWeight(rN, gN, bN);
        const skyW = computeSkyWeight(rN, gN, bN);
        const baseLuma = 0.28 * rN + 0.62 * gN + 0.1 * bN;

        let irLuma =
          baseLuma +
          foliageW * (0.35 + 0.65 * foliageBoost) * (1 - baseLuma * 0.35) -
          skyW * (0.4 + 0.58 * skyDarken) * (0.5 + baseLuma * 0.5);

        if (diffusedHighlight && halationStrength > 0) {
          irLuma += diffusedHighlight[p] * halationStrength * 0.38;
        }

        const clampedLuma = Math.max(0, Math.min(1, irLuma));
        // Subtle silver-gelatin warmth tint if warmthShift != 0
        procR = clampedLuma * (1 + warmthNorm * 0.08);
        procG = clampedLuma * (1 + warmthNorm * 0.02);
        procB = clampedLuma * (1 - warmthNorm * 0.08);
        break;
      }

      case 'red-emulsion-halation': {
        // Warm red-orange silver-halide emulsion halation around bright edges
        const halo = diffusedHighlight ? diffusedHighlight[p] * halationStrength : 0;
        const warmBoost = 1 + warmthNorm * 0.25;
        const redGlow = halo * 1.15 * warmBoost;
        const orangeGlow = halo * 0.42 * warmBoost;
        const blueGlow = halo * 0.08;

        // Screen-like additive blend to preserve highlight saturation without harsh clipping
        procR = rN + redGlow * (1 - rN * 0.35);
        procG = gN + orangeGlow * (1 - gN * 0.45);
        procB = bN + blueGlow * (1 - bN * 0.5);
        break;
      }

      case 'golden-dream-bloom': {
        // Soft golden highlight diffusion bloom + smooth Rec.709 highlight roll-off
        const bR = diffusedHighlightR ? diffusedHighlightR[p] : 0;
        const bG = diffusedHighlightG ? diffusedHighlightG[p] : 0;
        const bB = diffusedHighlightB ? diffusedHighlightB[p] : 0;
        const bloomScale = 0.25 + halationStrength * 1.15;

        const goldR = 1 + Math.max(0, warmthNorm) * 0.35 + Math.min(0, warmthNorm) * 0.15;
        const goldG = 1 + warmthNorm * 0.12;
        const goldB = 1 - warmthNorm * 0.28;

        const rawR = rN + bR * bloomScale * goldR;
        const rawG = gN + bG * bloomScale * goldG;
        const rawB = bB * bloomScale * goldB + bN;

        const shoulder = Math.max(0.55, Math.min(0.88, thresholdNorm));
        procR = applyHighlightRollOff(rawR, shoulder);
        procG = applyHighlightRollOff(rawG, shoulder);
        procB = applyHighlightRollOff(rawB, shoulder);
        break;
      }
    }

    // Apply global warmth shift for non-monochrome modes (subtle film stock temperature balance)
    if (cfg.mode !== 'bw-ir-720nm-wood' && warmthNorm !== 0) {
      procR += warmthNorm * 0.06;
      procG += warmthNorm * 0.015;
      procB -= warmthNorm * 0.06;
    }

    const wetR = Math.max(0, Math.min(1, procR)) * 255;
    const wetG = Math.max(0, Math.min(1, procG)) * 255;
    const wetB = Math.max(0, Math.min(1, procB)) * 255;

    out[idx] = clampByte(srcR * dry + wetR * wet);
    out[idx + 1] = clampByte(srcG * dry + wetG * wet);
    out[idx + 2] = clampByte(srcB * dry + wetB * wet);
    // Verbatim alpha preservation
    out[idx + 3] = srcA;
  }

  return out;
}

/**
 * Deterministic telemetry for Video Film Halation, Infrared Wood Effect & Emulsion Glow.
 */
export function analyzeVideoInfraredEmulsionGlowTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): VideoInfraredEmulsionGlowTelemetry {
  const cfg = sanitizeVideoInfraredEmulsionGlowConfig(config);
  const modeLabel = getVideoInfraredEmulsionGlowModeLabel(cfg.mode);
  const safeW = Math.floor(width);
  const safeH = Math.floor(height);
  const pixelCount = safeW > 0 && safeH > 0 ? safeW * safeH : 0;

  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return Object.freeze({
      bypassed: !cfg.enabled || cfg.mix <= 0,
      mode: cfg.mode,
      modeLabel,
      foliageIrCoveragePct: 0,
      highlightHalationPct: 0,
      averageLumaDelta: 0,
    });
  }

  const thresholdNorm = cfg.highlightThreshold / 100;
  let foliagePixels = 0;
  let highlightPixels = 0;

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const rN = rgba[idx] / 255;
    const gN = rgba[idx + 1] / 255;
    const bN = rgba[idx + 2] / 255;
    if (computeFoliageWeight(rN, gN, bN) > 0.08) {
      foliagePixels++;
    }
    if (rec709Luma(rN, gN, bN) > thresholdNorm) {
      highlightPixels++;
    }
  }

  const foliageIrCoveragePct = roundTo2((foliagePixels / pixelCount) * 100);
  const highlightHalationPct = roundTo2((highlightPixels / pixelCount) * 100);

  if (!cfg.enabled || cfg.mix <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: cfg.mode,
      modeLabel,
      foliageIrCoveragePct,
      highlightHalationPct,
      averageLumaDelta: 0,
    });
  }

  const processed = processVideoInfraredEmulsionGlowRgba(rgba, safeW, safeH, cfg);
  let totalLumaDelta = 0;
  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const lumaBefore = rec709Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    const lumaAfter = rec709Luma(processed[idx], processed[idx + 1], processed[idx + 2]);
    totalLumaDelta += Math.abs(lumaAfter - lumaBefore);
  }

  return Object.freeze({
    bypassed: false,
    mode: cfg.mode,
    modeLabel,
    foliageIrCoveragePct,
    highlightHalationPct,
    averageLumaDelta: roundTo2(totalLumaDelta / pixelCount),
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for Video Film Halation, Infrared Wood Effect
 * & Emulsion Glow. Returns `'null'` on bypass.
 */
export function buildVideoInfraredEmulsionGlowFiltergraph(
  config?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): string {
  const cfg = sanitizeVideoInfraredEmulsionGlowConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'null';
  }

  const wet = cfg.mix / 100;
  const ir = cfg.foliageIrBoost / 100;
  const sky = cfg.skyDarken / 100;
  const hal = cfg.halationIntensity / 100;
  const sigma = Math.max(0.5, roundTo2(cfg.halationRadiusPx * 0.65));
  const warmth = cfg.warmthShift / 50;

  switch (cfg.mode) {
    case 'aerochrome-infrared': {
      const rr = roundTo2(1 - wet * 0.35 + warmth * 0.08);
      const rg = roundTo2(wet * (0.45 + 0.5 * ir));
      const gg = roundTo2(Math.max(0.1, 1 - wet * (0.45 + 0.35 * ir)));
      const bb = roundTo2(Math.max(0.15, 1 - wet * 0.45 * sky - warmth * 0.06));
      const sat = roundTo2(1 + wet * 0.25);
      const base = `colorchannelmixer=rr=${rr}:rg=${rg}:gg=${gg}:bb=${bb},eq=saturation=${sat}`;
      return hal > 0 ? `${base},gblur=sigma=${roundTo2(sigma * 0.35 * hal)}` : base;
    }

    case 'bw-ir-720nm-wood': {
      const rW = roundTo2(0.28);
      const gW = roundTo2(0.62 + 0.3 * ir);
      const bW = roundTo2(Math.max(-0.35, 0.1 - 0.4 * sky));
      const contrast = roundTo2(1 + wet * 0.22);
      const base = `colorchannelmixer=rr=${rW}:rg=${gW}:rb=${bW}:gr=${rW}:gg=${gW}:gb=${bW}:br=${rW}:bg=${gW}:bb=${bW},eq=contrast=${contrast}:saturation=0`;
      return hal > 0 ? `${base},gblur=sigma=${roundTo2(sigma * 0.25 * hal)}` : base;
    }

    case 'red-emulsion-halation': {
      const rr = roundTo2(1 + wet * hal * 0.22 + warmth * 0.08);
      const gg = roundTo2(1 + wet * hal * 0.06);
      const bb = roundTo2(Math.max(0.65, 1 - warmth * 0.08));
      const blurSigma = roundTo2(Math.max(0.5, sigma * (0.3 + 0.7 * hal)));
      return `colorchannelmixer=rr=${rr}:gg=${gg}:bb=${bb},gblur=sigma=${blurSigma},eq=brightness=${roundTo2(wet * hal * 0.04)}`;
    }

    case 'golden-dream-bloom': {
      const rr = roundTo2(1 + wet * (0.08 + Math.max(0, warmth) * 0.14));
      const gg = roundTo2(1 + wet * (0.04 + warmth * 0.06));
      const bb = roundTo2(Math.max(0.6, 1 - wet * (0.05 + warmth * 0.12)));
      const blurSigma = roundTo2(Math.max(0.6, sigma * (0.35 + 0.65 * hal)));
      const gamma = roundTo2(1 + wet * hal * 0.08);
      return `colorchannelmixer=rr=${rr}:gg=${gg}:bb=${bb},gblur=sigma=${blurSigma},eq=gamma=${gamma}`;
    }
  }
}

/**
 * Concise single-line status readout for the Astryx VideoScopesPanel UI.
 */
export function summarizeVideoInfraredEmulsionGlowConfig(
  config?: Partial<VideoInfraredEmulsionGlowConfig> | null,
): string {
  const cfg = sanitizeVideoInfraredEmulsionGlowConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Bypass (natural emulsion)';
  }

  const label = getVideoInfraredEmulsionGlowModeLabel(cfg.mode);
  const mixPct = Math.round(cfg.mix);

  switch (cfg.mode) {
    case 'aerochrome-infrared':
    case 'bw-ir-720nm-wood':
      return `${label} · Foliage IR ${Math.round(cfg.foliageIrBoost)}% · Sky -${Math.round(cfg.skyDarken)}% · Halo ${Math.round(cfg.halationIntensity)}% · Mix ${mixPct}%`;
    case 'red-emulsion-halation':
    case 'golden-dream-bloom': {
      const warmthSign = cfg.warmthShift > 0 ? '+' : '';
      return `${label} · Halo ${Math.round(cfg.halationIntensity)}% (${cfg.halationRadiusPx}px) · Thr ${Math.round(cfg.highlightThreshold)}% · Warm ${warmthSign}${Math.round(cfg.warmthShift)} · Mix ${mixPct}%`;
    }
  }
}

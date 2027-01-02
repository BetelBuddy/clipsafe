/**
 * Pro-NLE Phase 116 — Video Optical Diffusion Glow, Black Pro-Mist Halation & Highlight Bloom Softener Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical diffusion engine:
 * - O(W·H) separable sliding-window box-blur highlight extraction above `highlightThreshold`
 * - 4 switch-validated modes: Black Pro-Mist, Dreamy Highlight Bloom, Halation Red Fringe, Glamour Skin Softener
 * - Warm red-orange halation channel offset & crimson-amber specular fringe in `halation-red-fringe`
 * - Contrast-preserving screen/soft-light bloom blend, gentle black-point shadow lift, and parallel dry/wet mix
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, prototype-safe ReadonlyMap preset lookup,
 *   deterministic telemetry, concise summary, and FFmpeg `split`/`gblur`/`blend`/`eq` filtergraph builder
 */

export type VideoOpticalDiffusionGlowMode =
  | 'black-pro-mist'
  | 'dreamy-highlight-bloom'
  | 'halation-red-fringe'
  | 'glamour-skin-softener';

export type VideoOpticalDiffusionGlowPresetId =
  | 'black-pro-mist-14'
  | 'cinema-halation-glow'
  | 'ethereal-bloom-haze'
  | 'portrait-soft-diffusion';

export interface VideoOpticalDiffusionGlowConfig {
  readonly enabled: boolean;
  readonly mode: VideoOpticalDiffusionGlowMode;
  /** Overall optical diffusion & highlight bloom intensity (0..100%). */
  readonly diffusionStrength: number;
  /** Normalized highlight extraction threshold (40..98%). */
  readonly highlightThreshold: number;
  /** Separable optical bloom kernel radius in pixels (1..24 px). */
  readonly bloomRadiusPx: number;
  /** Warm amber/crimson halation color tint & red-fringe emphasis (0..100%). */
  readonly halationWarmth: number;
  /** Local contrast & midtone edge preservation weight (0..100%). */
  readonly contrastPreserve: number;
  /** Subtle matte black-point shadow lift (0..40%). */
  readonly shadowLift: number;
  /** Dry/wet parallel blend (0..100%). */
  readonly mix: number;
}

export interface VideoOpticalDiffusionGlowPreset {
  readonly id: VideoOpticalDiffusionGlowPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoOpticalDiffusionGlowConfig;
}

export interface VideoOpticalDiffusionGlowTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoOpticalDiffusionGlowMode;
  readonly pixelCount: number;
  readonly highlightCoveragePct: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly bloomEnergyDelta: number;
  readonly halationRedShift: number;
  readonly shadowFloorLiftPct: number;
  readonly contrastRetentionPct: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS = Object.freeze({
  diffusionStrength: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  highlightThreshold: Object.freeze({ min: 40, max: 98, defaultValue: 72 }),
  bloomRadiusPx: Object.freeze({ min: 1, max: 24, defaultValue: 8 }),
  halationWarmth: Object.freeze({ min: 0, max: 100, defaultValue: 30 }),
  contrastPreserve: Object.freeze({ min: 0, max: 100, defaultValue: 75 }),
  shadowLift: Object.freeze({ min: 0, max: 40, defaultValue: 6 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_OPTICAL_DIFFUSION_GLOW_MODES: readonly VideoOpticalDiffusionGlowMode[] =
  Object.freeze([
    'black-pro-mist',
    'dreamy-highlight-bloom',
    'halation-red-fringe',
    'glamour-skin-softener',
  ]);

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampUnit(value: number): number {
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
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeVideoOpticalDiffusionGlowMode(
  value: unknown,
): VideoOpticalDiffusionGlowMode {
  switch (value) {
    case 'black-pro-mist':
    case 'dreamy-highlight-bloom':
    case 'halation-red-fringe':
    case 'glamour-skin-softener':
      return value;
    default:
      return 'black-pro-mist';
  }
}

export function getVideoOpticalDiffusionGlowModeLabel(
  mode: VideoOpticalDiffusionGlowMode,
): string {
  switch (mode) {
    case 'black-pro-mist':
      return 'Black Pro-Mist';
    case 'dreamy-highlight-bloom':
      return 'Dreamy Bloom';
    case 'halation-red-fringe':
      return 'Halation Fringe';
    case 'glamour-skin-softener':
      return 'Glamour Softener';
    default:
      return 'Black Pro-Mist';
  }
}

export function createBypassVideoOpticalDiffusionGlowConfig(): VideoOpticalDiffusionGlowConfig {
  return Object.freeze({
    enabled: false,
    mode: 'black-pro-mist',
    diffusionStrength: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.diffusionStrength.defaultValue,
    highlightThreshold: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.highlightThreshold.defaultValue,
    bloomRadiusPx: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.bloomRadiusPx.defaultValue,
    halationWarmth: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.halationWarmth.defaultValue,
    contrastPreserve: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.contrastPreserve.defaultValue,
    shadowLift: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.shadowLift.defaultValue,
    mix: VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.mix.defaultValue,
  });
}

export function sanitizeVideoOpticalDiffusionGlowConfig(
  input?: Partial<VideoOpticalDiffusionGlowConfig> | null,
): VideoOpticalDiffusionGlowConfig {
  const bypass = createBypassVideoOpticalDiffusionGlowConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoOpticalDiffusionGlowMode(input.mode),
    diffusionStrength: roundTo(
      clampFinite(
        input.diffusionStrength,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.diffusionStrength.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.diffusionStrength.max,
        bypass.diffusionStrength,
      ),
      1,
    ),
    highlightThreshold: roundTo(
      clampFinite(
        input.highlightThreshold,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.highlightThreshold.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.highlightThreshold.max,
        bypass.highlightThreshold,
      ),
      1,
    ),
    bloomRadiusPx: Math.round(
      clampFinite(
        input.bloomRadiusPx,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.bloomRadiusPx.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.bloomRadiusPx.max,
        bypass.bloomRadiusPx,
      ),
    ),
    halationWarmth: roundTo(
      clampFinite(
        input.halationWarmth,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.halationWarmth.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.halationWarmth.max,
        bypass.halationWarmth,
      ),
      1,
    ),
    contrastPreserve: roundTo(
      clampFinite(
        input.contrastPreserve,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.contrastPreserve.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.contrastPreserve.max,
        bypass.contrastPreserve,
      ),
      1,
    ),
    shadowLift: roundTo(
      clampFinite(
        input.shadowLift,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.shadowLift.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.shadowLift.max,
        bypass.shadowLift,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.mix.min,
        VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS.mix.max,
        bypass.mix,
      ),
      1,
    ),
  });
}

export function isVideoOpticalDiffusionGlowBypassed(
  config: VideoOpticalDiffusionGlowConfig,
): boolean {
  return !config.enabled || config.mix <= 0 || config.diffusionStrength <= 0;
}

const RAW_PRESETS: readonly VideoOpticalDiffusionGlowPreset[] = [
  Object.freeze({
    id: 'black-pro-mist-14' as const,
    label: 'Black Pro-Mist 1/4',
    description:
      'Classic 1/4-strength Black Pro-Mist lens diffusion: controlled specular halo with deep black retention.',
    config: sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      mode: 'black-pro-mist',
      diffusionStrength: 52,
      highlightThreshold: 72,
      bloomRadiusPx: 8,
      halationWarmth: 24,
      contrastPreserve: 82,
      shadowLift: 8,
      mix: 100,
    }),
  }),
  Object.freeze({
    id: 'cinema-halation-glow' as const,
    label: 'Cinema Halation Glow',
    description:
      '35mm Vision3 anti-halation red-orange fringe around bright practicals, neon signage, and rim highlights.',
    config: sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      mode: 'halation-red-fringe',
      diffusionStrength: 66,
      highlightThreshold: 68,
      bloomRadiusPx: 11,
      halationWarmth: 84,
      contrastPreserve: 76,
      shadowLift: 6,
      mix: 95,
    }),
  }),
  Object.freeze({
    id: 'ethereal-bloom-haze' as const,
    label: 'Ethereal Bloom Haze',
    description:
      'Wide, atmospheric dreamy highlight bloom with velvety shadow lift for music videos and backlit scenes.',
    config: sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      mode: 'dreamy-highlight-bloom',
      diffusionStrength: 74,
      highlightThreshold: 58,
      bloomRadiusPx: 16,
      halationWarmth: 42,
      contrastPreserve: 55,
      shadowLift: 16,
      mix: 90,
    }),
  }),
  Object.freeze({
    id: 'portrait-soft-diffusion' as const,
    label: 'Portrait Soft Diffusion',
    description:
      'Subtle glamour skin-tone micro-contrast softener that preserves eye sharpness while smoothing specular sheen.',
    config: sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      mode: 'glamour-skin-softener',
      diffusionStrength: 44,
      highlightThreshold: 62,
      bloomRadiusPx: 6,
      halationWarmth: 32,
      contrastPreserve: 88,
      shadowLift: 5,
      mix: 85,
    }),
  }),
];

export const VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS: readonly VideoOpticalDiffusionGlowPreset[] =
  Object.freeze(RAW_PRESETS);

export const VIDEO_OPTICAL_DIFFUSION_GLOW_PRESET_MAP: ReadonlyMap<
  VideoOpticalDiffusionGlowPresetId,
  VideoOpticalDiffusionGlowPreset
> = new Map(
  VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getVideoOpticalDiffusionGlowPresetById(
  id: string | null | undefined,
): VideoOpticalDiffusionGlowPreset | null {
  if (typeof id !== 'string') return null;
  return (
    VIDEO_OPTICAL_DIFFUSION_GLOW_PRESET_MAP.get(id as VideoOpticalDiffusionGlowPresetId) ?? null
  );
}

/**
 * O(W·H) separable sliding-window 1D horizontal + 1D vertical box blur on a single Float32 channel.
 * Clamps border taps to image edges and never allocates unbounded temporary buffers.
 */
function boxBlurChannel(
  src: Float32Array,
  tmp: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(1, Math.min(24, Math.round(radius)));
  const invWindow = 1 / (2 * r + 1);

  // Horizontal pass: src -> tmp
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    let sum = src[rowOffset] * (r + 1);
    for (let k = 1; k <= r; k++) {
      const xRight = k < width ? k : width - 1;
      sum += src[rowOffset + xRight];
    }
    tmp[rowOffset] = sum * invWindow;

    for (let x = 1; x < width; x++) {
      const addX = x + r < width ? x + r : width - 1;
      const subX = x - r - 1 >= 0 ? x - r - 1 : 0;
      sum += src[rowOffset + addX] - src[rowOffset + subX];
      tmp[rowOffset + x] = sum * invWindow;
    }
  }

  // Vertical pass: tmp -> dst
  for (let x = 0; x < width; x++) {
    let sum = tmp[x] * (r + 1);
    for (let k = 1; k <= r; k++) {
      const yDown = k < height ? k : height - 1;
      sum += tmp[yDown * width + x];
    }
    dst[x] = sum * invWindow;

    for (let y = 1; y < height; y++) {
      const addY = y + r < height ? y + r : height - 1;
      const subY = y - r - 1 >= 0 ? y - r - 1 : 0;
      sum += tmp[addY * width + x] - tmp[subY * width + x];
      dst[y * width + x] = sum * invWindow;
    }
  }
}

function softLightBlend(base: number, blend: number): number {
  const b = clampUnit(base);
  const s = clampUnit(blend);
  return (1 - 2 * s) * b * b + 2 * s * b;
}

function screenBlend(base: number, blend: number): number {
  const b = clampUnit(base);
  const s = clampUnit(blend);
  return 1 - (1 - b) * (1 - s);
}

/**
 * Pure, non-mutating RGBA optical diffusion glow & halation processor.
 * - Returns an exact bit-identical copy when bypassed (`!enabled || mix <= 0 || diffusionStrength <= 0`).
 * - Preserves alpha channel verbatim.
 * - Uses O(W·H) separable box blur (2 passes for smooth Gaussian-like optical falloff).
 */
export function processVideoOpticalDiffusionGlowRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoOpticalDiffusionGlowConfig> | null,
): Uint8ClampedArray {
  const config = sanitizeVideoOpticalDiffusionGlowConfig(inputConfig);
  const out = new Uint8ClampedArray(rgba);

  if (
    isVideoOpticalDiffusionGlowBypassed(config) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return out;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const pixelCount = w * h;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return out;
  }

  const strength = config.diffusionStrength / 100;
  const threshold = config.highlightThreshold / 100;
  const threshDenom = Math.max(0.02, 1 - threshold);
  const radius = Math.max(1, Math.min(24, Math.round(config.bloomRadiusPx)));
  const warmth = config.halationWarmth / 100;
  const contrastPreserve = config.contrastPreserve / 100;
  const shadowLiftNorm = (config.shadowLift / 100) * 0.24; // up to ~0.096 lift at 40%
  const mixFactor = config.mix / 100;

  const hiR = new Float32Array(pixelCount);
  const hiG = new Float32Array(pixelCount);
  const hiB = new Float32Array(pixelCount);
  const tmpBuf = new Float32Array(pixelCount);
  const blurR = new Float32Array(pixelCount);
  const blurG = new Float32Array(pixelCount);
  const blurB = new Float32Array(pixelCount);

  // 1. Highlight / optical diffusion extraction pass
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    let weight = 0;
    switch (config.mode) {
      case 'black-pro-mist': {
        // Soft shoulder above threshold with subtle high-mid contribution
        const knee = clampUnit((luma - threshold * 0.92) / Math.max(0.04, 1 - threshold * 0.92));
        weight = knee * knee * (3 - 2 * knee);
        break;
      }
      case 'dreamy-highlight-bloom': {
        // Broad, luminous bloom starting slightly earlier than hard threshold
        const knee = clampUnit((luma - threshold * 0.82) / Math.max(0.04, 1 - threshold * 0.82));
        weight = Math.pow(knee, 1.35);
        break;
      }
      case 'halation-red-fringe': {
        // Tight high-energy specular extraction for red-orange anti-halation scatter
        const knee = clampUnit((luma - threshold) / threshDenom);
        weight = knee * knee;
        break;
      }
      case 'glamour-skin-softener': {
        // Smooth skin-tone & mid-highlight diffusion weight
        const skinAffinity = r > g && g >= b * 0.85 ? 1.0 : 0.65;
        const midWeight = clampUnit((luma - 0.22) / 0.78);
        const hiWeight = clampUnit((luma - threshold * 0.88) / Math.max(0.04, 1 - threshold * 0.88));
        weight = clampUnit(0.45 * midWeight * skinAffinity + 0.55 * hiWeight);
        break;
      }
    }

    hiR[i] = r * weight;
    hiG[i] = g * weight;
    hiB[i] = b * weight;
  }

  // 2. Two-pass O(W·H) separable box blur (approximates optical Gaussian point-spread function)
  const rPass1 = Math.max(1, Math.round(radius * 0.65));
  const rPass2 = Math.max(1, radius);

  // In halation-red-fringe mode, red channel scatters further than green/blue inside film base
  const redRadius2 =
    config.mode === 'halation-red-fringe' ? Math.min(24, Math.max(2, Math.round(radius * 1.25))) : rPass2;
  const blueRadius2 =
    config.mode === 'halation-red-fringe' ? Math.max(1, Math.round(radius * 0.6)) : rPass2;

  boxBlurChannel(hiR, tmpBuf, blurR, w, h, rPass1);
  boxBlurChannel(blurR, tmpBuf, hiR, w, h, redRadius2);

  boxBlurChannel(hiG, tmpBuf, blurG, w, h, rPass1);
  boxBlurChannel(blurG, tmpBuf, hiG, w, h, rPass2);

  boxBlurChannel(hiB, tmpBuf, blurB, w, h, rPass1);
  boxBlurChannel(blurB, tmpBuf, hiB, w, h, blueRadius2);

  // 3. Recombine optical bloom, halation fringe, contrast preservation, shadow lift, and dry/wet mix
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const origR = rgba[idx] / 255;
    const origG = rgba[idx + 1] / 255;
    const origB = rgba[idx + 2] / 255;
    const origLuma = 0.2126 * origR + 0.7152 * origG + 0.0722 * origB;

    let bR = hiR[i];
    let bG = hiG[i];
    let bB = hiB[i];

    // Warmth & mode-specific spectral shaping of the bloom halo
    switch (config.mode) {
      case 'black-pro-mist': {
        const gain = strength * 0.92;
        bR = clampUnit(bR * gain * (1 + warmth * 0.22));
        bG = clampUnit(bG * gain * (1 + warmth * 0.06));
        bB = clampUnit(bB * gain * (1 - warmth * 0.14));
        break;
      }
      case 'dreamy-highlight-bloom': {
        const gain = strength * 1.18;
        bR = clampUnit(bR * gain * (1 + warmth * 0.28));
        bG = clampUnit(bG * gain * (1 + warmth * 0.1));
        bB = clampUnit(bB * gain * (1 - warmth * 0.1));
        break;
      }
      case 'halation-red-fringe': {
        // Classic 35mm red-orange halation scatter: strong red, warm amber green, suppressed blue
        const gain = strength * 1.25;
        const halationEnergy = clampUnit((bR * 0.65 + bG * 0.25 + bB * 0.1) * gain);
        bR = clampUnit(bR * gain * (1.05 + warmth * 0.55) + halationEnergy * warmth * 0.45);
        bG = clampUnit(bG * gain * (0.62 + warmth * 0.18) + halationEnergy * warmth * 0.14);
        bB = clampUnit(bB * gain * Math.max(0.12, 0.42 - warmth * 0.28));
        break;
      }
      case 'glamour-skin-softener': {
        const gain = strength * 0.78;
        bR = clampUnit(bR * gain * (1 + warmth * 0.16));
        bG = clampUnit(bG * gain * (1 + warmth * 0.04));
        bB = clampUnit(bB * gain * (1 - warmth * 0.1));
        break;
      }
    }

    // Contrast-preserving screen + soft-light blend
    const screenR = screenBlend(origR, bR);
    const screenG = screenBlend(origG, bG);
    const screenB = screenBlend(origB, bB);

    const softR = softLightBlend(origR, clampUnit(0.5 + bR * 0.5));
    const softG = softLightBlend(origG, clampUnit(0.5 + bG * 0.5));
    const softB = softLightBlend(origB, clampUnit(0.5 + bB * 0.5));

    // Higher contrastPreserve weights toward soft-light + deep-shadow protection
    const softRatio =
      config.mode === 'glamour-skin-softener'
        ? 0.45 + contrastPreserve * 0.35
        : contrastPreserve * 0.55;
    const shadowGuard = 1 - contrastPreserve * 0.45 * Math.pow(1 - origLuma, 2);

    let procR = origR + ((screenR * (1 - softRatio) + softR * softRatio) - origR) * shadowGuard;
    let procG = origG + ((screenG * (1 - softRatio) + softG * softRatio) - origG) * shadowGuard;
    let procB = origB + ((screenB * (1 - softRatio) + softB * softRatio) - origB) * shadowGuard;

    // Glamour softener blends slightly toward diffused midtone luminance for smooth skin micro-contrast
    if (config.mode === 'glamour-skin-softener') {
      const softenMix = strength * 0.22 * (1 - contrastPreserve * 0.35);
      procR = procR * (1 - softenMix) + clampUnit(origR * 0.75 + bR * 0.45) * softenMix;
      procG = procG * (1 - softenMix) + clampUnit(origG * 0.75 + bG * 0.45) * softenMix;
      procB = procB * (1 - softenMix) + clampUnit(origB * 0.75 + bB * 0.45) * softenMix;
    }

    // Gentle matte black-point shadow lift weighted toward dark shadows
    if (shadowLiftNorm > 0) {
      const shadowWeight = Math.pow(1 - origLuma, 2);
      const lift = shadowLiftNorm * shadowWeight * strength;
      procR = clampUnit(procR + lift * (1 + warmth * 0.08));
      procG = clampUnit(procG + lift);
      procB = clampUnit(procB + lift * (1 - warmth * 0.05));
    }

    // Parallel dry/wet mix
    const finalR = origR + (clampUnit(procR) - origR) * mixFactor;
    const finalG = origG + (clampUnit(procG) - origG) * mixFactor;
    const finalB = origB + (clampUnit(procB) - origB) * mixFactor;

    out[idx] = clampByte(finalR * 255);
    out[idx + 1] = clampByte(finalG * 255);
    out[idx + 2] = clampByte(finalB * 255);
    // Preserve alpha verbatim
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Computes deterministic telemetry comparing before/after RGBA buffers.
 */
export function analyzeVideoOpticalDiffusionGlowTelemetry(
  beforeRgba: Uint8ClampedArray,
  afterRgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoOpticalDiffusionGlowConfig> | null,
): VideoOpticalDiffusionGlowTelemetry {
  const config = sanitizeVideoOpticalDiffusionGlowConfig(inputConfig);
  const bypassed = isVideoOpticalDiffusionGlowBypassed(config);

  const w = Number.isFinite(width) && width > 0 ? Math.floor(width) : 0;
  const h = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const pixelCount = Math.min(
    w * h,
    Math.floor(beforeRgba.length / 4),
    Math.floor(afterRgba.length / 4),
  );

  if (pixelCount <= 0) {
    return Object.freeze({
      isBypassed: bypassed,
      mode: config.mode,
      pixelCount: 0,
      highlightCoveragePct: 0,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      bloomEnergyDelta: 0,
      halationRedShift: 0,
      shadowFloorLiftPct: 0,
      contrastRetentionPct: 100,
      effectiveMixPct: bypassed ? 0 : config.mix,
    });
  }

  const thresholdNorm = config.highlightThreshold / 100;
  let sumLumaBefore = 0;
  let sumLumaAfter = 0;
  let sumLumaSqBefore = 0;
  let sumLumaSqAfter = 0;
  let highlightPixels = 0;
  let sumRedShift = 0;
  let shadowPixels = 0;
  let shadowLiftSum = 0;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const br = beforeRgba[idx] / 255;
    const bg = beforeRgba[idx + 1] / 255;
    const bb = beforeRgba[idx + 2] / 255;
    const ar = afterRgba[idx] / 255;
    const ag = afterRgba[idx + 1] / 255;
    const ab = afterRgba[idx + 2] / 255;

    const lumaB = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
    const lumaA = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;

    sumLumaBefore += lumaB;
    sumLumaAfter += lumaA;
    sumLumaSqBefore += lumaB * lumaB;
    sumLumaSqAfter += lumaA * lumaA;

    if (lumaB >= thresholdNorm) {
      highlightPixels += 1;
    }

    const rbDiffBefore = br - bb;
    const rbDiffAfter = ar - ab;
    sumRedShift += rbDiffAfter - rbDiffBefore;

    if (lumaB < 0.2) {
      shadowPixels += 1;
      shadowLiftSum += lumaA - lumaB;
    }
  }

  const meanLumaBefore = sumLumaBefore / pixelCount;
  const meanLumaAfter = sumLumaAfter / pixelCount;
  const stdBefore = Math.sqrt(Math.max(0, sumLumaSqBefore / pixelCount - meanLumaBefore * meanLumaBefore));
  const stdAfter = Math.sqrt(Math.max(0, sumLumaSqAfter / pixelCount - meanLumaAfter * meanLumaAfter));
  const contrastRetentionPct =
    stdBefore > 1e-5 ? clampFinite((stdAfter / stdBefore) * 100, 0, 200, 100) : 100;

  return Object.freeze({
    isBypassed: bypassed,
    mode: config.mode,
    pixelCount,
    highlightCoveragePct: roundTo((highlightPixels / pixelCount) * 100, 2),
    meanLumaBefore: roundTo(meanLumaBefore, 4),
    meanLumaAfter: roundTo(meanLumaAfter, 4),
    bloomEnergyDelta: roundTo(meanLumaAfter - meanLumaBefore, 4),
    halationRedShift: roundTo(sumRedShift / pixelCount, 4),
    shadowFloorLiftPct:
      shadowPixels > 0 ? roundTo((shadowLiftSum / shadowPixels) * 100, 2) : 0,
    contrastRetentionPct: roundTo(contrastRetentionPct, 2),
    effectiveMixPct: bypassed ? 0 : config.mix,
  });
}

/**
 * Builds a deterministic FFmpeg filtergraph (`split` / `gblur` / `blend` / `eq`) for optical diffusion glow.
 * Returns `'null'` when bypassed.
 */
export function buildVideoOpticalDiffusionGlowFiltergraph(
  inputConfig?: Partial<VideoOpticalDiffusionGlowConfig> | null,
): string {
  const config = sanitizeVideoOpticalDiffusionGlowConfig(inputConfig);
  if (isVideoOpticalDiffusionGlowBypassed(config)) {
    return 'null';
  }

  const strength = config.diffusionStrength / 100;
  const mixFactor = config.mix / 100;
  const effectiveOpacity = roundTo(clampFinite(strength * mixFactor * 0.72, 0.02, 0.95, 0.35), 3);
  const sigma = roundTo(clampFinite(config.bloomRadiusPx * 0.85, 0.8, 22, 6), 2);
  const threshByte = Math.round(clampFinite((config.highlightThreshold / 100) * 255, 100, 250, 184));
  const warmth = config.halationWarmth / 100;

  let blendMode = 'screen';
  let redGain = roundTo(1 + warmth * 0.25, 2);
  let greenGain = roundTo(1 + warmth * 0.06, 2);
  let blueGain = roundTo(Math.max(0.2, 1 - warmth * 0.2), 2);

  switch (config.mode) {
    case 'black-pro-mist':
      blendMode = 'screen';
      break;
    case 'dreamy-highlight-bloom':
      blendMode = 'screen';
      redGain = roundTo(1 + warmth * 0.3, 2);
      greenGain = roundTo(1 + warmth * 0.1, 2);
      blueGain = roundTo(Math.max(0.3, 1 - warmth * 0.12), 2);
      break;
    case 'halation-red-fringe':
      blendMode = 'screen';
      redGain = roundTo(1.2 + warmth * 0.55, 2);
      greenGain = roundTo(0.65 + warmth * 0.18, 2);
      blueGain = roundTo(Math.max(0.15, 0.45 - warmth * 0.25), 2);
      break;
    case 'glamour-skin-softener':
      blendMode = 'softlight';
      redGain = roundTo(1 + warmth * 0.14, 2);
      greenGain = roundTo(1 + warmth * 0.04, 2);
      blueGain = roundTo(Math.max(0.4, 1 - warmth * 0.08), 2);
      break;
  }

  const brightnessLift = roundTo((config.shadowLift / 100) * 0.12 * strength * mixFactor, 3);
  const contrastFactor = roundTo(
    1 + ((config.contrastPreserve - 60) / 100) * 0.16 * strength * mixFactor,
    3,
  );

  return (
    `split=2[odg_base][odg_hi];` +
    `[odg_hi]lutrgb=r='clip((val-${threshByte})*${redGain},0,255)':g='clip((val-${threshByte})*${greenGain},0,255)':b='clip((val-${threshByte})*${blueGain},0,255)',` +
    `gblur=sigma=${sigma}[odg_bloom];` +
    `[odg_base][odg_bloom]blend=all_mode=${blendMode}:all_opacity=${effectiveOpacity},` +
    `eq=brightness=${brightnessLift}:contrast=${contrastFactor}`
  );
}

/**
 * Concise, deterministic human-readable summary of the active optical diffusion configuration.
 */
export function summarizeVideoOpticalDiffusionGlowConfig(
  inputConfig?: Partial<VideoOpticalDiffusionGlowConfig> | null,
): string {
  const config = sanitizeVideoOpticalDiffusionGlowConfig(inputConfig);
  if (isVideoOpticalDiffusionGlowBypassed(config)) {
    return 'Bypass (clean lens)';
  }

  const modeLabel = getVideoOpticalDiffusionGlowModeLabel(config.mode);
  return `${modeLabel} · Strength ${Math.round(config.diffusionStrength)}% · Thresh ${Math.round(config.highlightThreshold)}% · Radius ${Math.round(config.bloomRadiusPx)}px · Mix ${Math.round(config.mix)}%`;
}

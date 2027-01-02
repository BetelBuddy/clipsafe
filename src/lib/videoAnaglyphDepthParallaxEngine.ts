/**
 * Pro-NLE Phase 144 — Pure Zero-Dep Video Optical Stereo Anaglyph 3D Depth,
 * Parallax Convergence & Lenticular Relief Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/outputs/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, switch-validated operating modes, verbatim alpha
 * preservation, smooth edge clamping, diagnostic depth-map mode, and exact bit-identical
 * non-mutating bypass.
 */

export const VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES = Object.freeze([
  'dubois-red-cyan',
  'half-color-anaglyph',
  'colorcode-amber-blue',
  'lenticular-parallax-relief',
] as const);

export type VideoAnaglyphDepthParallaxMode =
  (typeof VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES)[number];

export type VideoAnaglyphDepthParallaxPresetId =
  | 'cinema-dubois-3d'
  | 'retro-red-cyan-pop'
  | 'amber-blue-colorcode'
  | 'subtle-lenticular-depth';

export interface VideoAnaglyphDepthParallaxConfig {
  readonly enabled: boolean;
  readonly mode: VideoAnaglyphDepthParallaxMode;
  /** Maximum horizontal stereo disparity shift in pixels (0–24 px). */
  readonly parallaxPx: number;
  /** Zero-disparity depth convergence plane (0–100%). */
  readonly convergencePlane: number;
  /** Depth-map luminance contrast expansion (0–100%). */
  readonly depthContrast: number;
  /** Cross-eye chromatic ghosting & retinal rivalry suppression (0–100%). */
  readonly ghostSuppression: number;
  /** Left/right spectral chromatic balance trim (-50 to +50). */
  readonly chromaticBalance: number;
  /** Horizontal stereo-window edge safety clamping feather (0–100%). */
  readonly edgeSafetyCrop: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic toggle rendering the luminance-derived grayscale depth map. */
  readonly showDepthMap: boolean;
}

export interface VideoAnaglyphDepthParallaxPreset {
  readonly id: VideoAnaglyphDepthParallaxPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoAnaglyphDepthParallaxConfig;
}

export interface VideoAnaglyphDepthParallaxTelemetry {
  readonly bypassed: boolean;
  /** Effective mix-weighted maximum horizontal disparity in pixels (0–24 px). */
  readonly maxDisparityPx: number;
  /** Active zero-disparity convergence plane percentage (0–100%). */
  readonly zeroParallaxPlanePct: number;
  /** Estimated cross-eye ghost suppression margin in dB (0–30 dB). */
  readonly ghostMarginDb: number;
  /** Safe horizontal stereo-window coverage percentage (80–100%). */
  readonly stereoWindowPct: number;
  /** Effective mix-weighted depth relief drive percentage (0–100%). */
  readonly effectiveDepthDrivePct: number;
}

export const VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS = Object.freeze({
  parallaxPx: Object.freeze({ min: 0, max: 24, default: 0 }),
  convergencePlane: Object.freeze({ min: 0, max: 100, default: 50 }),
  depthContrast: Object.freeze({ min: 0, max: 100, default: 55 }),
  ghostSuppression: Object.freeze({ min: 0, max: 100, default: 60 }),
  chromaticBalance: Object.freeze({ min: -50, max: 50, default: 0 }),
  edgeSafetyCrop: Object.freeze({ min: 0, max: 100, default: 50 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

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
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Sample RGB linearly along row `y` at fractional horizontal coordinate `fx` with smooth edge clamping.
 */
function sampleRowRgbLinear(
  rgba: Uint8ClampedArray,
  rowOffset: number,
  width: number,
  fx: number,
): readonly [number, number, number] {
  const clamped = Math.max(0, Math.min(width - 1, fx));
  const x0 = Math.floor(clamped);
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const frac = clamped - x0;

  const idx0 = rowOffset + x0 * 4;
  const idx1 = rowOffset + x1 * 4;

  const r = (rgba[idx0] + (rgba[idx1] - rgba[idx0]) * frac) / 255;
  const g = (rgba[idx0 + 1] + (rgba[idx1 + 1] - rgba[idx0 + 1]) * frac) / 255;
  const b = (rgba[idx0 + 2] + (rgba[idx1 + 2] - rgba[idx0 + 2]) * frac) / 255;
  return [r, g, b];
}

export function sanitizeVideoAnaglyphDepthParallaxMode(
  mode: unknown,
): VideoAnaglyphDepthParallaxMode {
  switch (mode) {
    case 'dubois-red-cyan':
    case 'half-color-anaglyph':
    case 'colorcode-amber-blue':
    case 'lenticular-parallax-relief':
      return mode;
    default:
      return 'dubois-red-cyan';
  }
}

export function getVideoAnaglyphDepthParallaxModeLabel(
  mode: VideoAnaglyphDepthParallaxMode,
): string {
  switch (mode) {
    case 'dubois-red-cyan':
      return 'Dubois Red-Cyan';
    case 'half-color-anaglyph':
      return 'Half-Color Anaglyph';
    case 'colorcode-amber-blue':
      return 'ColorCode Amber-Blue';
    case 'lenticular-parallax-relief':
      return 'Lenticular Relief';
  }
}

export function createBypassVideoAnaglyphDepthParallaxConfig(): VideoAnaglyphDepthParallaxConfig {
  return Object.freeze({
    enabled: false,
    mode: 'dubois-red-cyan' as const,
    parallaxPx: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.parallaxPx.default,
    convergencePlane: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.convergencePlane.default,
    depthContrast: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.depthContrast.default,
    ghostSuppression: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.ghostSuppression.default,
    chromaticBalance: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.chromaticBalance.default,
    edgeSafetyCrop: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.edgeSafetyCrop.default,
    mix: VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.mix.default,
    showDepthMap: false,
  });
}

export function sanitizeVideoAnaglyphDepthParallaxConfig(
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): VideoAnaglyphDepthParallaxConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoAnaglyphDepthParallaxMode(src.mode),
    parallaxPx: clampFinite(
      src.parallaxPx,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.parallaxPx.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.parallaxPx.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.parallaxPx.default,
    ),
    convergencePlane: clampFinite(
      src.convergencePlane,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.convergencePlane.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.convergencePlane.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.convergencePlane.default,
    ),
    depthContrast: clampFinite(
      src.depthContrast,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.depthContrast.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.depthContrast.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.depthContrast.default,
    ),
    ghostSuppression: clampFinite(
      src.ghostSuppression,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.ghostSuppression.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.ghostSuppression.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.ghostSuppression.default,
    ),
    chromaticBalance: clampFinite(
      src.chromaticBalance,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.chromaticBalance.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.chromaticBalance.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.chromaticBalance.default,
    ),
    edgeSafetyCrop: clampFinite(
      src.edgeSafetyCrop,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.edgeSafetyCrop.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.edgeSafetyCrop.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.edgeSafetyCrop.default,
    ),
    mix: clampFinite(
      src.mix,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.mix.min,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.mix.max,
      VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS.mix.default,
    ),
    showDepthMap: Boolean(src.showDepthMap),
  });
}

export function isVideoAnaglyphDepthParallaxBypassed(
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): boolean {
  const cfg = sanitizeVideoAnaglyphDepthParallaxConfig(input);
  return !cfg.enabled || cfg.mix <= 0;
}

export const VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS: readonly VideoAnaglyphDepthParallaxPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'cinema-dubois-3d' as const,
      label: 'Cinema Dubois 3D',
      description:
        'Least-squares Dubois red-cyan stereo anaglyph projection with 8 px depth parallax, neutral 50% convergence plane, and high ghost suppression for comfortable viewing.',
      config: Object.freeze({
        enabled: true,
        mode: 'dubois-red-cyan' as const,
        parallaxPx: 8,
        convergencePlane: 50,
        depthContrast: 62,
        ghostSuppression: 78,
        chromaticBalance: 0,
        edgeSafetyCrop: 58,
        mix: 100,
        showDepthMap: false,
      }),
    }),
    Object.freeze({
      id: 'retro-red-cyan-pop' as const,
      label: 'Retro Red-Cyan Pop',
      description:
        'Punchy 1950s drive-in half-color anaglyph look with 13 px stereo separation, pushed 38% foreground convergence, and crisp cyan chroma contrast.',
      config: Object.freeze({
        enabled: true,
        mode: 'half-color-anaglyph' as const,
        parallaxPx: 13,
        convergencePlane: 38,
        depthContrast: 74,
        ghostSuppression: 46,
        chromaticBalance: 8,
        edgeSafetyCrop: 42,
        mix: 96,
        showDepthMap: false,
      }),
    }),
    Object.freeze({
      id: 'amber-blue-colorcode' as const,
      label: 'Amber-Blue ColorCode',
      description:
        'Full-color ColorCode 3D amber-blue stereo projection preserving natural skin tones and warm tungsten scenes with 9 px parallax and balanced blue-channel depth.',
      config: Object.freeze({
        enabled: true,
        mode: 'colorcode-amber-blue' as const,
        parallaxPx: 9,
        convergencePlane: 52,
        depthContrast: 58,
        ghostSuppression: 72,
        chromaticBalance: -6,
        edgeSafetyCrop: 62,
        mix: 95,
        showDepthMap: false,
      }),
    }),
    Object.freeze({
      id: 'subtle-lenticular-depth' as const,
      label: 'Subtle Lenticular Depth',
      description:
        'Glasses-free lenticular parallax relief combining subtle 5 px depth-disparity edge shading and micro-ridge stereo separation for titles and product reels.',
      config: Object.freeze({
        enabled: true,
        mode: 'lenticular-parallax-relief' as const,
        parallaxPx: 5,
        convergencePlane: 48,
        depthContrast: 66,
        ghostSuppression: 82,
        chromaticBalance: 0,
        edgeSafetyCrop: 70,
        mix: 88,
        showDepthMap: false,
      }),
    }),
  ]);

export const VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESET_MAP: ReadonlyMap<
  string,
  VideoAnaglyphDepthParallaxPreset
> = new Map(VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoAnaglyphDepthParallaxPresetById(
  presetId: string,
): VideoAnaglyphDepthParallaxPreset | null {
  if (typeof presetId !== 'string' || presetId.length === 0) return null;
  return VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESET_MAP.get(presetId) ?? null;
}

/**
 * Pure non-mutating RGBA pixel processor for Optical Stereo Anaglyph 3D Depth,
 * Parallax Convergence & Lenticular Relief.
 * - Preserves alpha channel verbatim.
 * - Exact bit-identical copy when bypassed (!enabled || mix <= 0).
 * - Diagnostic grayscale depth-map visualization when showDepthMap is true.
 * - Smooth horizontal edge clamping prevents stereo-window tearing at frame borders.
 */
export function processVideoAnaglyphDepthParallaxRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (rgba.length < 4 || width <= 0 || height <= 0) {
    return out;
  }

  const cfg = sanitizeVideoAnaglyphDepthParallaxConfig(input);
  if (isVideoAnaglyphDepthParallaxBypassed(cfg)) {
    return out;
  }

  const wInt = Math.floor(width);
  const hInt = Math.floor(height);
  const pixelCount = Math.min(Math.floor(rgba.length / 4), wInt * hInt);
  if (pixelCount <= 0) return out;

  const convNorm = cfg.convergencePlane / 100;
  const contrastFactor = 0.5 + (cfg.depthContrast / 100) * 1.5;
  const ghostNorm = cfg.ghostSuppression / 100;
  const chromaTrim = cfg.chromaticBalance / 100; // -0.5 .. +0.5
  const edgeSafetyFrac = 0.02 + (cfg.edgeSafetyCrop / 100) * 0.14;
  const mixNorm = cfg.mix / 100;
  const maxParallax = cfg.parallaxPx;

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const x = p % wInt;
    const y = (p - x) / wInt;
    const rowOffset = y * wInt * 4;

    const r0 = rgba[idx] / 255;
    const g0 = rgba[idx + 1] / 255;
    const b0 = rgba[idx + 2] / 255;

    // Luminance-derived depth cue blended with subtle ground-plane vertical perspective
    const luma = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    const verticalCue = hInt > 1 ? y / (hInt - 1) : 0.5;
    const rawDepth = luma * 0.82 + verticalCue * 0.18;
    const shapedDepth = clampUnit(0.5 + (rawDepth - 0.5) * contrastFactor);

    if (cfg.showDepthMap) {
      const dmR = r0 + (shapedDepth - r0) * mixNorm;
      const dmG = g0 + (shapedDepth - g0) * mixNorm;
      const dmB = b0 + (shapedDepth - b0) * mixNorm;
      out[idx] = clampByte(dmR * 255);
      out[idx + 1] = clampByte(dmG * 255);
      out[idx + 2] = clampByte(dmB * 255);
      out[idx + 3] = rgba[idx + 3];
      continue;
    }

    // Smooth stereo-window edge safety envelope tapers disparity gently near left/right borders
    const nx = wInt > 1 ? x / (wInt - 1) : 0.5;
    const edgeDist = Math.min(nx, 1 - nx);
    const edgeEnvelope = smoothstep(0, edgeSafetyFrac, edgeDist);

    // Signed horizontal disparity around convergencePlane
    const disparity = (shapedDepth - convNorm) * maxParallax * edgeEnvelope;
    const leftX = x - disparity * 0.5;
    const rightX = x + disparity * 0.5;

    const [lr, lg, lb] = sampleRowRgbLinear(rgba, rowOffset, wInt, leftX);
    const [rr, rg, rb] = sampleRowRgbLinear(rgba, rowOffset, wInt, rightX);

    let wetR = r0;
    let wetG = g0;
    let wetB = b0;

    // Left/right spectral gain trims from chromaticBalance
    const leftGain = 1 + chromaTrim * 0.3;
    const rightGain = 1 - chromaTrim * 0.3;

    switch (cfg.mode) {
      case 'dubois-red-cyan': {
        // Least-squares Dubois red-cyan projection matrices with ghostSuppression attenuation
        const crossAtten = 1 - ghostNorm * 0.35;
        const dr =
          (0.4561 * lr + 0.500484 * lg + 0.176381 * lb) * leftGain +
          (-0.0434706 * rr - 0.0879388 * rg - 0.00155529 * rb) * crossAtten;
        const dg =
          (-0.0400822 * lr - 0.0378246 * lg - 0.0157589 * lb) * crossAtten +
          (0.378476 * rr + 0.73364 * rg - 0.0184503 * rb) * rightGain;
        const db =
          (-0.0152161 * lr - 0.0205971 * lg - 0.00546856 * lb) * crossAtten +
          (-0.0721527 * rr - 0.112961 * rg + 1.2264 * rb) * rightGain;
        wetR = clampUnit(dr);
        wetG = clampUnit(dg);
        wetB = clampUnit(db);
        break;
      }
      case 'half-color-anaglyph': {
        // Desaturated luminance red eye reduces red-channel rivalry; cyan right eye retains color
        const leftLuma = 0.299 * lr + 0.587 * lg + 0.114 * lb;
        const desatRed = leftLuma * (0.65 + 0.35 * ghostNorm) + lr * (0.35 - 0.35 * ghostNorm);
        wetR = clampUnit(desatRed * leftGain);
        wetG = clampUnit(rg * rightGain);
        wetB = clampUnit(rb * rightGain);
        break;
      }
      case 'colorcode-amber-blue': {
        // Amber (R+G) left eye + deep sapphire blue right eye (ColorCode 3D)
        const blueLuma = 0.15 * rr + 0.25 * rg + 0.6 * rb;
        const amberCross = 1 - ghostNorm * 0.45;
        wetR = clampUnit((0.92 * lr + 0.08 * lg - 0.04 * rb * amberCross) * leftGain);
        wetG = clampUnit((0.08 * lr + 0.88 * lg + 0.04 * rg * amberCross) * leftGain);
        wetB = clampUnit((blueLuma * 0.88 + rb * 0.24) * rightGain);
        break;
      }
      case 'lenticular-parallax-relief': {
        // Glasses-free lenticular micro-ridge stereo relief & depth-gradient edge embossing
        const ridgePhase = Math.sin((x + disparity * 0.65) * 0.7853981634) * 0.5 + 0.5;
        const ridgeBlend = 0.12 + 0.18 * (1 - ghostNorm * 0.4);
        const reliefR = (lr * (1 - ridgeBlend) + rr * ridgeBlend) * leftGain;
        const reliefG = ((lg + rg) * 0.5) * (0.97 + 0.06 * ridgePhase);
        const reliefB = (rr * ridgeBlend + rb * (1 - ridgeBlend)) * rightGain;
        const depthPop = (shapedDepth - convNorm) * 0.14;
        wetR = clampUnit(reliefR + depthPop);
        wetG = clampUnit(reliefG + depthPop * 0.85);
        wetB = clampUnit(reliefB + depthPop * 0.9);
        break;
      }
    }

    const finalR = r0 + (wetR - r0) * mixNorm;
    const finalG = g0 + (wetG - g0) * mixNorm;
    const finalB = b0 + (wetB - b0) * mixNorm;

    out[idx] = clampByte(finalR * 255);
    out[idx + 1] = clampByte(finalG * 255);
    out[idx + 2] = clampByte(finalB * 255);
    // Preserve alpha verbatim
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Pure deterministic deeply frozen telemetry analyzer for live HUD badges.
 */
export function analyzeVideoAnaglyphDepthParallaxTelemetry(
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): VideoAnaglyphDepthParallaxTelemetry {
  const cfg = sanitizeVideoAnaglyphDepthParallaxConfig(input);
  if (isVideoAnaglyphDepthParallaxBypassed(cfg)) {
    return Object.freeze({
      bypassed: true,
      maxDisparityPx: 0,
      zeroParallaxPlanePct: 50,
      ghostMarginDb: 0,
      stereoWindowPct: 100,
      effectiveDepthDrivePct: 0,
    });
  }

  const mixNorm = cfg.mix / 100;
  const maxDisparityPx = roundTo(cfg.parallaxPx * mixNorm, 1);

  let modeGhostBonusDb = 6;
  switch (cfg.mode) {
    case 'dubois-red-cyan':
      modeGhostBonusDb = 8.5;
      break;
    case 'half-color-anaglyph':
      modeGhostBonusDb = 4.5;
      break;
    case 'colorcode-amber-blue':
      modeGhostBonusDb = 7.0;
      break;
    case 'lenticular-parallax-relief':
      modeGhostBonusDb = 9.0;
      break;
  }

  const ghostMarginDb = roundTo(
    Math.max(0, Math.min(30, modeGhostBonusDb + (cfg.ghostSuppression / 100) * 18.5)),
    1,
  );

  // Edge safety crop reserves a smooth stereo window margin (84%–100%)
  const stereoWindowPct = roundTo(
    Math.max(80, Math.min(100, 100 - (cfg.edgeSafetyCrop / 100) * (cfg.parallaxPx / 24) * 12)),
    1,
  );

  const depthDrive =
    ((cfg.parallaxPx / 24) * 0.65 + (cfg.depthContrast / 100) * 0.35) * mixNorm * 100;

  return Object.freeze({
    bypassed: false,
    maxDisparityPx,
    zeroParallaxPlanePct: roundTo(cfg.convergencePlane, 1),
    ghostMarginDb,
    stereoWindowPct,
    effectiveDepthDrivePct: roundTo(Math.max(0, Math.min(100, depthDrive)), 1),
  });
}

/**
 * Bounded numeric FFmpeg filtergraph builder for offline export parity.
 * Returns 'null' on bypass; never emits NaN, Infinity, or unescaped user strings.
 */
export function buildVideoAnaglyphDepthParallaxFiltergraph(
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): string {
  const cfg = sanitizeVideoAnaglyphDepthParallaxConfig(input);
  if (isVideoAnaglyphDepthParallaxBypassed(cfg)) {
    return 'null';
  }

  if (cfg.showDepthMap) {
    const contrast = Math.max(
      0.7,
      Math.min(1.8, 0.75 + (cfg.depthContrast / 100) * 0.85),
    ).toFixed(3);
    return `format=gray,eq=contrast=${contrast},format=rgba`;
  }

  const mixNorm = cfg.mix / 100;
  const shift = Math.max(
    0,
    Math.min(24, Math.round(cfg.parallaxPx * mixNorm * 0.5)),
  );
  const sat = Math.max(
    0.5,
    Math.min(1.3, 1 - (cfg.ghostSuppression / 100) * 0.25 + (cfg.chromaticBalance / 100) * 0.12),
  ).toFixed(3);
  const contrast = Math.max(
    0.9,
    Math.min(1.35, 1 + (cfg.depthContrast / 100) * mixNorm * 0.18),
  ).toFixed(3);

  switch (cfg.mode) {
    case 'dubois-red-cyan':
      return `rgbashift=rh=-${shift}:gh=${shift}:bh=${shift}:edge=smear,colorchannelmixer=rr=0.456:rg=0.500:rb=0.176:gr=0.378:gg=0.734:gb=-0.018:br=-0.072:bg=-0.113:bb=1.226,eq=contrast=${contrast}:saturation=${sat}`;
    case 'half-color-anaglyph':
      return `rgbashift=rh=-${shift}:gh=${shift}:bh=${shift}:edge=smear,colorchannelmixer=rr=0.299:rg=0.587:rb=0.114:gr=0:gg=1:gb=0:br=0:bg=0:bb=1,eq=contrast=${contrast}:saturation=${sat}`;
    case 'colorcode-amber-blue':
      return `rgbashift=rh=-${shift}:gh=-${shift}:bh=${shift}:edge=smear,colorchannelmixer=rr=0.920:rg=0.080:rb=0:gr=0.080:gg=0.880:gb=0.040:br=0.150:bg=0.250:bb=0.840,eq=contrast=${contrast}:saturation=${sat}`;
    case 'lenticular-parallax-relief':
      return `rgbashift=rh=-${Math.max(0, Math.round(shift * 0.6))}:bh=${Math.max(0, Math.round(shift * 0.6))}:edge=smear,eq=contrast=${contrast}:saturation=${sat}`;
  }
}

export function summarizeVideoAnaglyphDepthParallaxConfig(
  input?: Partial<VideoAnaglyphDepthParallaxConfig> | null,
): string {
  const cfg = sanitizeVideoAnaglyphDepthParallaxConfig(input);
  if (isVideoAnaglyphDepthParallaxBypassed(cfg)) {
    return 'Bypass (anaglyph 3D depth off)';
  }
  const modeLabel = getVideoAnaglyphDepthParallaxModeLabel(cfg.mode);
  const depthTag = cfg.showDepthMap ? ' · Depth Map' : '';
  return `${modeLabel} · ${cfg.parallaxPx.toFixed(0)}px · Plane ${Math.round(cfg.convergencePlane)}% · Ghost ${Math.round(cfg.ghostSuppression)}% · Mix ${Math.round(cfg.mix)}%${depthTag}`;
}

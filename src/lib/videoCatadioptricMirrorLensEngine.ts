/**
 * Pro-NLE Phase 146 — Pure Zero-Dep Video Optical Cinema Catadioptric Donut Bokeh,
 * Mirror-Lens Vignette & Telephoto Compression Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/outputs/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, switch-validated operating modes, verbatim alpha
 * preservation, annular ring highlight bokeh kernel with secondary-mirror obstruction,
 * natural mirror-lens radial vignette, subtle micro-contrast / warm-cool flare balance,
 * diagnostic ring-kernel mode, and exact bit-identical non-mutating bypass.
 */

export const VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES = Object.freeze([
  'reflex-500mm-donut',
  'macro-mirror-ring',
  'vintage-russian-mto',
  'cinema-telephoto-glow',
] as const);

export type VideoCatadioptricMirrorLensMode =
  (typeof VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES)[number];

export type VideoCatadioptricMirrorLensPresetId =
  | 'reflex-500mm-f8'
  | 'macro-donut-sparkle'
  | 'vintage-mto-1000mm'
  | 'cinema-tele-mirror';

export interface VideoCatadioptricMirrorLensConfig {
  readonly enabled: boolean;
  readonly mode: VideoCatadioptricMirrorLensMode;
  /** Annular donut bokeh ring radius in pixels (0–16 px). */
  readonly donutRadiusPx: number;
  /** Secondary mirror central obstruction ratio (20–75%). */
  readonly obstructionRatio: number;
  /** Specular highlight luminance threshold for ring bokeh (35–95%). */
  readonly highlightThreshold: number;
  /** Natural mirror-lens radial corner vignette strength (0–100%). */
  readonly vignetteStrength: number;
  /** Telephoto atmospheric compression & micro-contrast softening (0–100%). */
  readonly telephotoCompression: number;
  /** Optical warm/cool veiling flare tint balance (-50 to +50). */
  readonly flareBalance: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic toggle visualizing extracted annular bokeh rings & radial falloff. */
  readonly showRingKernel: boolean;
}

export interface VideoCatadioptricMirrorLensPreset {
  readonly id: VideoCatadioptricMirrorLensPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoCatadioptricMirrorLensConfig;
}

export interface VideoCatadioptricMirrorLensTelemetry {
  readonly bypassed: boolean;
  /** Effective mix-weighted annular ring radius in pixels (0–16 px). */
  readonly effectiveRingRadiusPx: number;
  /** Active secondary mirror central obstruction percentage (20–75%). */
  readonly obstructionPct: number;
  /** Estimated corner light falloff in photographic EV stops (0.0–2.8 EV). */
  readonly vignetteStopLossEv: number;
  /** Effective telephoto atmospheric compression percentage (0–100%). */
  readonly teleCompressionPct: number;
  /** Effective mix-weighted optical drive percentage (0–100%). */
  readonly effectiveOpticalDrivePct: number;
}

export const VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS = Object.freeze({
  donutRadiusPx: Object.freeze({ min: 0, max: 16, default: 0 }),
  obstructionRatio: Object.freeze({ min: 20, max: 75, default: 48 }),
  highlightThreshold: Object.freeze({ min: 35, max: 95, default: 68 }),
  vignetteStrength: Object.freeze({ min: 0, max: 100, default: 42 }),
  telephotoCompression: Object.freeze({ min: 0, max: 100, default: 50 }),
  flareBalance: Object.freeze({ min: -50, max: 50, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

/** Precomputed 12-tap unit circle offsets for deterministic annular ring sampling. */
const RING_SAMPLE_ANGLES = Object.freeze(
  Array.from({ length: 12 }, (_, idx) => {
    const theta = (idx * Math.PI * 2) / 12;
    return Object.freeze({
      cos: Math.cos(theta),
      sin: Math.sin(theta),
    });
  }),
);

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

export function sanitizeVideoCatadioptricMirrorLensMode(
  mode: unknown,
): VideoCatadioptricMirrorLensMode {
  switch (mode) {
    case 'reflex-500mm-donut':
    case 'macro-mirror-ring':
    case 'vintage-russian-mto':
    case 'cinema-telephoto-glow':
      return mode;
    default:
      return 'reflex-500mm-donut';
  }
}

export function getVideoCatadioptricMirrorLensModeLabel(
  mode: VideoCatadioptricMirrorLensMode,
): string {
  switch (mode) {
    case 'reflex-500mm-donut':
      return 'Reflex 500mm Donut';
    case 'macro-mirror-ring':
      return 'Macro Mirror Ring';
    case 'vintage-russian-mto':
      return 'Vintage Russian MTO';
    case 'cinema-telephoto-glow':
      return 'Cinema Telephoto Glow';
  }
}

export function createBypassVideoCatadioptricMirrorLensConfig(): VideoCatadioptricMirrorLensConfig {
  return Object.freeze({
    enabled: false,
    mode: 'reflex-500mm-donut',
    donutRadiusPx: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.donutRadiusPx.default,
    obstructionRatio: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.obstructionRatio.default,
    highlightThreshold: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.highlightThreshold.default,
    vignetteStrength: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.vignetteStrength.default,
    telephotoCompression: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.telephotoCompression.default,
    flareBalance: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.flareBalance.default,
    mix: VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS.mix.default,
    showRingKernel: false,
  });
}

export function sanitizeVideoCatadioptricMirrorLensConfig(
  input?: Partial<VideoCatadioptricMirrorLensConfig> | null,
): VideoCatadioptricMirrorLensConfig {
  const b = VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS;
  return Object.freeze({
    enabled: Boolean(input?.enabled),
    mode: sanitizeVideoCatadioptricMirrorLensMode(input?.mode),
    donutRadiusPx: roundTo(
      clampFinite(input?.donutRadiusPx, b.donutRadiusPx.min, b.donutRadiusPx.max, b.donutRadiusPx.default),
      1,
    ),
    obstructionRatio: roundTo(
      clampFinite(
        input?.obstructionRatio,
        b.obstructionRatio.min,
        b.obstructionRatio.max,
        b.obstructionRatio.default,
      ),
      0,
    ),
    highlightThreshold: roundTo(
      clampFinite(
        input?.highlightThreshold,
        b.highlightThreshold.min,
        b.highlightThreshold.max,
        b.highlightThreshold.default,
      ),
      0,
    ),
    vignetteStrength: roundTo(
      clampFinite(
        input?.vignetteStrength,
        b.vignetteStrength.min,
        b.vignetteStrength.max,
        b.vignetteStrength.default,
      ),
      0,
    ),
    telephotoCompression: roundTo(
      clampFinite(
        input?.telephotoCompression,
        b.telephotoCompression.min,
        b.telephotoCompression.max,
        b.telephotoCompression.default,
      ),
      0,
    ),
    flareBalance: roundTo(
      clampFinite(
        input?.flareBalance,
        b.flareBalance.min,
        b.flareBalance.max,
        b.flareBalance.default,
      ),
      0,
    ),
    mix: roundTo(clampFinite(input?.mix, b.mix.min, b.mix.max, b.mix.default), 0),
    showRingKernel: Boolean(input?.showRingKernel),
  });
}

export function isVideoCatadioptricMirrorLensBypassed(
  config: VideoCatadioptricMirrorLensConfig,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS: readonly VideoCatadioptricMirrorLensPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'reflex-500mm-f8',
      label: 'Reflex 500mm f/8',
      description:
        'Classic 500mm f/8 catadioptric reflex telephoto optics with crisp 6.5 px hollow donut bokeh rings, 52% mirror obstruction, and smooth radial falloff.',
      config: sanitizeVideoCatadioptricMirrorLensConfig({
        enabled: true,
        mode: 'reflex-500mm-donut',
        donutRadiusPx: 6.5,
        obstructionRatio: 52,
        highlightThreshold: 64,
        vignetteStrength: 46,
        telephotoCompression: 54,
        flareBalance: 4,
        mix: 92,
        showRingKernel: false,
      }),
    }),
    Object.freeze({
      id: 'macro-donut-sparkle',
      label: 'Macro Donut Sparkle',
      description:
        'Close-focus mirror-lens macro look generating tight 4.5 px crystalline highlight rings with deep 62% central obstruction and crisp micro-contrast.',
      config: sanitizeVideoCatadioptricMirrorLensConfig({
        enabled: true,
        mode: 'macro-mirror-ring',
        donutRadiusPx: 4.5,
        obstructionRatio: 62,
        highlightThreshold: 56,
        vignetteStrength: 34,
        telephotoCompression: 36,
        flareBalance: -6,
        mix: 88,
        showRingKernel: false,
      }),
    }),
    Object.freeze({
      id: 'vintage-mto-1000mm',
      label: 'Vintage MTO 1000mm',
      description:
        'Soviet MTO-11CA Maksutov-Cassegrain telephoto emulation pairing broad 9.5 px annular rings with warm amber veiling flare and rich corner vignetting.',
      config: sanitizeVideoCatadioptricMirrorLensConfig({
        enabled: true,
        mode: 'vintage-russian-mto',
        donutRadiusPx: 9.5,
        obstructionRatio: 46,
        highlightThreshold: 60,
        vignetteStrength: 68,
        telephotoCompression: 72,
        flareBalance: 22,
        mix: 95,
        showRingKernel: false,
      }),
    }),
    Object.freeze({
      id: 'cinema-tele-mirror',
      label: 'Cinema Tele Mirror',
      description:
        'Modern narrative cinema telephoto reflex look balancing luminous 7.5 px bokeh rings, cool-neutral flare control, and gentle compressed atmospheric depth.',
      config: sanitizeVideoCatadioptricMirrorLensConfig({
        enabled: true,
        mode: 'cinema-telephoto-glow',
        donutRadiusPx: 7.5,
        obstructionRatio: 42,
        highlightThreshold: 68,
        vignetteStrength: 40,
        telephotoCompression: 60,
        flareBalance: -12,
        mix: 85,
        showRingKernel: false,
      }),
    }),
  ]);

export const VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESET_MAP: ReadonlyMap<
  string,
  VideoCatadioptricMirrorLensPreset
> = new Map(VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoCatadioptricMirrorLensPresetById(
  id: string,
): VideoCatadioptricMirrorLensPreset | null {
  return VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESET_MAP.get(id) ?? null;
}

interface ModeOpticalProfile {
  readonly ringGain: number;
  readonly veilLift: number;
  readonly contrastRoll: number;
  readonly vignetteGamma: number;
  readonly warmShift: number;
}

function getModeOpticalProfile(mode: VideoCatadioptricMirrorLensMode): ModeOpticalProfile {
  switch (mode) {
    case 'reflex-500mm-donut':
      return {
        ringGain: 1.0,
        veilLift: 0.025,
        contrastRoll: 0.14,
        vignetteGamma: 1.75,
        warmShift: 0.02,
      };
    case 'macro-mirror-ring':
      return {
        ringGain: 1.25,
        veilLift: 0.012,
        contrastRoll: 0.08,
        vignetteGamma: 2.1,
        warmShift: -0.01,
      };
    case 'vintage-russian-mto':
      return {
        ringGain: 1.12,
        veilLift: 0.055,
        contrastRoll: 0.24,
        vignetteGamma: 1.45,
        warmShift: 0.07,
      };
    case 'cinema-telephoto-glow':
      return {
        ringGain: 0.92,
        veilLift: 0.035,
        contrastRoll: 0.18,
        vignetteGamma: 1.9,
        warmShift: -0.03,
      };
  }
}

/**
 * Pure, deterministic, non-mutating RGBA optical processor for catadioptric mirror-lens
 * annular donut bokeh, radial mirror vignette, and telephoto atmospheric compression.
 * Preserves alpha verbatim and returns exact bit-identical output on bypass.
 */
export function processVideoCatadioptricMirrorLensRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  input?: Partial<VideoCatadioptricMirrorLensConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return out;
  }

  const cfg = sanitizeVideoCatadioptricMirrorLensConfig(input);
  if (isVideoCatadioptricMirrorLensBypassed(cfg)) {
    return out;
  }

  const profile = getModeOpticalProfile(cfg.mode);
  const pixelCount = width * height;
  const threshold = cfg.highlightThreshold / 100;
  const invSpan = 1 / Math.max(0.05, 1 - threshold);

  // Pre-extract specular highlight energy per pixel (R, G, B weighted by excess above threshold)
  const specR = new Float32Array(pixelCount);
  const specG = new Float32Array(pixelCount);
  const specB = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p++) {
    const idx = p * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma > threshold) {
      const excess = clampUnit((luma - threshold) * invSpan);
      const energy = excess * excess;
      specR[p] = r * energy;
      specG[p] = g * energy;
      specB[p] = b * energy;
    }
  }

  const mixNorm = cfg.mix / 100;
  const radius = cfg.donutRadiusPx;
  const obstruction = cfg.obstructionRatio / 100;
  const vigNorm = cfg.vignetteStrength / 100;
  const teleNorm = cfg.telephotoCompression / 100;
  const flareNorm = cfg.flareBalance / 50; // -1..+1
  const halfW = Math.max(1, (width - 1) * 0.5);
  const halfH = Math.max(1, (height - 1) * 0.5);

  // Inner core radius inside the annular ring (secondary mirror shadow)
  const innerRadius = Math.max(0.5, radius * obstruction * 0.55);
  const ringWeight = radius > 0 ? profile.ringGain * (0.42 + (radius / 16) * 0.48) : 0;
  const innerSuppression = 0.35 + obstruction * 0.5;
  const tapCount = RING_SAMPLE_ANGLES.length;

  for (let y = 0; y < height; y++) {
    const ny = (y - halfH) / halfH;
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const idx = p * 4;
      const nx = (x - halfW) / halfW;
      const distNorm = Math.min(1.42, Math.sqrt(nx * nx + ny * ny));

      const srcR = rgba[idx] / 255;
      const srcG = rgba[idx + 1] / 255;
      const srcB = rgba[idx + 2] / 255;

      // Sample annular ring (outer bright halo minus inner secondary-mirror obstruction)
      let outerR = 0;
      let outerG = 0;
      let outerB = 0;
      let innerR = 0;
      let innerG = 0;
      let innerB = 0;

      if (radius > 0) {
        for (let t = 0; t < tapCount; t++) {
          const trig = RING_SAMPLE_ANGLES[t];
          const ox = Math.max(0, Math.min(width - 1, Math.round(x + trig.cos * radius)));
          const oy = Math.max(0, Math.min(height - 1, Math.round(y + trig.sin * radius)));
          const op = oy * width + ox;
          outerR += specR[op];
          outerG += specG[op];
          outerB += specB[op];

          const ix = Math.max(0, Math.min(width - 1, Math.round(x + trig.cos * innerRadius)));
          const iy = Math.max(0, Math.min(height - 1, Math.round(y + trig.sin * innerRadius)));
          const ip = iy * width + ix;
          innerR += specR[ip];
          innerG += specG[ip];
          innerB += specB[ip];
        }
        outerR /= tapCount;
        outerG /= tapCount;
        outerB /= tapCount;
        innerR /= tapCount;
        innerG /= tapCount;
        innerB /= tapCount;
      }

      // Hollow donut energy: outer ring minus obstructed center
      const donutR = Math.max(0, outerR - innerR * innerSuppression) * ringWeight;
      const donutG = Math.max(0, outerG - innerG * innerSuppression) * ringWeight;
      const donutB = Math.max(0, outerB - innerB * innerSuppression) * ringWeight;

      // Mirror-lens radial vignette (cosine-fourth style smooth falloff)
      const radialFactor = Math.pow(clampUnit(distNorm / 1.35), profile.vignetteGamma);
      const vignetteGain = 1 - vigNorm * 0.62 * radialFactor;

      if (cfg.showRingKernel) {
        const ringLuma = clampUnit((0.2126 * donutR + 0.7152 * donutG + 0.0722 * donutB) * 2.4);
        const vigGuide = clampUnit((1 - vignetteGain) * 0.45);
        const diag = clampByte((ringLuma + vigGuide * 0.35) * 255);
        out[idx] = diag;
        out[idx + 1] = diag;
        out[idx + 2] = diag;
        out[idx + 3] = rgba[idx + 3];
        continue;
      }

      // Telephoto atmospheric compression & subtle veiling flare
      const veil = profile.veilLift * teleNorm * (0.65 + 0.35 * radialFactor);
      const contrastScale = 1 - profile.contrastRoll * teleNorm * 0.35;

      // Warm / cool optical flare balance
      const warmTilt = flareNorm * 0.08 + profile.warmShift;
      const flareR = 1 + Math.max(-0.14, Math.min(0.14, warmTilt));
      const flareG = 1 + Math.max(-0.04, Math.min(0.04, warmTilt * 0.25));
      const flareB = 1 - Math.max(-0.14, Math.min(0.14, warmTilt));

      let wetR = ((srcR - 0.5) * contrastScale + 0.5 + veil + donutR) * flareR * vignetteGain;
      let wetG = ((srcG - 0.5) * contrastScale + 0.5 + veil + donutG) * flareG * vignetteGain;
      let wetB = ((srcB - 0.5) * contrastScale + 0.5 + veil + donutB) * flareB * vignetteGain;

      // Soft highlight shoulder roll-off to keep bright donut rings organic
      wetR = wetR > 0.88 ? 0.88 + (wetR - 0.88) / (1 + (wetR - 0.88) * 2.2) : wetR;
      wetG = wetG > 0.88 ? 0.88 + (wetG - 0.88) / (1 + (wetG - 0.88) * 2.2) : wetG;
      wetB = wetB > 0.88 ? 0.88 + (wetB - 0.88) / (1 + (wetB - 0.88) * 2.2) : wetB;

      const finalR = srcR + (clampUnit(wetR) - srcR) * mixNorm;
      const finalG = srcG + (clampUnit(wetG) - srcG) * mixNorm;
      const finalB = srcB + (clampUnit(wetB) - srcB) * mixNorm;

      out[idx] = clampByte(finalR * 255);
      out[idx + 1] = clampByte(finalG * 255);
      out[idx + 2] = clampByte(finalB * 255);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Pure deterministic deeply frozen telemetry analyzer for live HUD badges.
 */
export function analyzeVideoCatadioptricMirrorLensTelemetry(
  input?: Partial<VideoCatadioptricMirrorLensConfig> | null,
): VideoCatadioptricMirrorLensTelemetry {
  const cfg = sanitizeVideoCatadioptricMirrorLensConfig(input);
  if (isVideoCatadioptricMirrorLensBypassed(cfg)) {
    return Object.freeze({
      bypassed: true,
      effectiveRingRadiusPx: 0,
      obstructionPct: cfg.obstructionRatio,
      vignetteStopLossEv: 0,
      teleCompressionPct: 0,
      effectiveOpticalDrivePct: 0,
    });
  }

  const mixNorm = cfg.mix / 100;
  const effectiveRingRadiusPx = roundTo(cfg.donutRadiusPx * mixNorm, 1);

  let modeVignetteFactor = 1.0;
  switch (cfg.mode) {
    case 'reflex-500mm-donut':
      modeVignetteFactor = 1.0;
      break;
    case 'macro-mirror-ring':
      modeVignetteFactor = 0.85;
      break;
    case 'vintage-russian-mto':
      modeVignetteFactor = 1.2;
      break;
    case 'cinema-telephoto-glow':
      modeVignetteFactor = 0.92;
      break;
  }

  const vignetteStopLossEv = roundTo(
    Math.max(0, Math.min(2.8, (cfg.vignetteStrength / 100) * 2.1 * modeVignetteFactor * mixNorm)),
    2,
  );
  const teleCompressionPct = roundTo(cfg.telephotoCompression * mixNorm, 0);
  const opticalDrive =
    ((cfg.donutRadiusPx / 16) * 0.45 +
      (cfg.vignetteStrength / 100) * 0.3 +
      (cfg.telephotoCompression / 100) * 0.25) *
    mixNorm *
    100;

  return Object.freeze({
    bypassed: false,
    effectiveRingRadiusPx,
    obstructionPct: roundTo(cfg.obstructionRatio, 0),
    vignetteStopLossEv,
    teleCompressionPct,
    effectiveOpticalDrivePct: roundTo(Math.max(0, Math.min(100, opticalDrive)), 1),
  });
}

/**
 * Bounded numeric FFmpeg filtergraph builder for offline export parity.
 * Returns 'null' on bypass; never emits NaN, Infinity, or unescaped user strings.
 */
export function buildVideoCatadioptricMirrorLensFiltergraph(
  input?: Partial<VideoCatadioptricMirrorLensConfig> | null,
): string {
  const cfg = sanitizeVideoCatadioptricMirrorLensConfig(input);
  if (isVideoCatadioptricMirrorLensBypassed(cfg)) {
    return 'null';
  }

  if (cfg.showRingKernel) {
    const contrast = Math.max(
      0.8,
      Math.min(2.2, 1.0 + ((100 - cfg.highlightThreshold) / 65) * 0.9),
    ).toFixed(3);
    return `format=gray,eq=contrast=${contrast},format=rgba`;
  }

  const mixNorm = cfg.mix / 100;
  const sigma = Math.max(0.2, Math.min(6.0, cfg.donutRadiusPx * mixNorm * 0.28)).toFixed(3);
  const vignetteAngle = Math.max(
    0.05,
    Math.min(1.25, (cfg.vignetteStrength / 100) * mixNorm * 0.95),
  ).toFixed(3);
  const contrast = Math.max(
    0.82,
    Math.min(1.15, 1 - (cfg.telephotoCompression / 100) * mixNorm * 0.12),
  ).toFixed(3);
  const brightness = Math.max(
    0,
    Math.min(0.08, (cfg.telephotoCompression / 100) * mixNorm * 0.045),
  ).toFixed(3);
  const rs = Math.max(-0.15, Math.min(0.15, (cfg.flareBalance / 50) * 0.12 * mixNorm)).toFixed(3);
  const bs = Math.max(-0.15, Math.min(0.15, -(cfg.flareBalance / 50) * 0.12 * mixNorm)).toFixed(3);

  switch (cfg.mode) {
    case 'reflex-500mm-donut':
      return `gblur=sigma=${sigma},unsharp=5:5:0.45:5:5:0,vignette=angle=${vignetteAngle},colorbalance=rh=${rs}:bh=${bs},eq=contrast=${contrast}:brightness=${brightness}`;
    case 'macro-mirror-ring':
      return `gblur=sigma=${sigma},unsharp=3:3:0.75:3:3:0,vignette=angle=${vignetteAngle},colorbalance=rh=${rs}:bh=${bs},eq=contrast=${contrast}:brightness=${brightness}`;
    case 'vintage-russian-mto':
      return `gblur=sigma=${sigma},vignette=angle=${vignetteAngle},colorbalance=rs=${rs}:rh=${rs}:bh=${bs},eq=contrast=${contrast}:brightness=${brightness}`;
    case 'cinema-telephoto-glow':
      return `gblur=sigma=${sigma},unsharp=5:5:0.35:5:5:0,vignette=angle=${vignetteAngle},colorbalance=rh=${rs}:bh=${bs},eq=contrast=${contrast}:brightness=${brightness}`;
  }
}

export function summarizeVideoCatadioptricMirrorLensConfig(
  input?: Partial<VideoCatadioptricMirrorLensConfig> | null,
): string {
  const cfg = sanitizeVideoCatadioptricMirrorLensConfig(input);
  if (isVideoCatadioptricMirrorLensBypassed(cfg)) {
    return 'Bypass (catadioptric mirror lens off)';
  }
  const modeLabel = getVideoCatadioptricMirrorLensModeLabel(cfg.mode);
  const kernelTag = cfg.showRingKernel ? ' · Ring Kernel' : '';
  return `${modeLabel} · Ring ${cfg.donutRadiusPx.toFixed(1)}px · Obst ${Math.round(cfg.obstructionRatio)}% · Vig ${Math.round(cfg.vignetteStrength)}% · Mix ${Math.round(cfg.mix)}%${kernelTag}`;
}

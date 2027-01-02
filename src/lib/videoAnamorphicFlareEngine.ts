/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Anamorphic Streak,
 * Prism Flare & Optical Light Leak Engine (Pro-NLE Phase 64).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Optical mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type VideoAnamorphicFlareMode =
  | 'anamorphic-streak'
  | 'prism-edge-leak'
  | 'vintage-warm-burn'
  | 'starlight-cross-screen';

export type VideoAnamorphicFlarePresetId =
  | 'cyan-anamorphic-streak'
  | 'prism-rainbow-leak'
  | 'super8-warm-light-leak'
  | 'starlight-4pt-glint';

export interface VideoAnamorphicFlareConfig {
  readonly enabled: boolean;
  readonly mode: VideoAnamorphicFlareMode;
  /** Composite optical flare / light-leak intensity (`0..100`). */
  readonly intensity: number;
  /** Highlight extraction luminance threshold (`0.4..0.98`). */
  readonly threshold: number;
  /** Directional streak / light-leak spread length (`0..100`). */
  readonly streakLength: number;
  /** Streak / burn orientation angle in degrees (`-90..90`). */
  readonly angleDeg: number;
  /** Optical tint hue in degrees (`0..360`, e.g. 195 cyan, 28 amber). */
  readonly tintHueDeg: number;
}

export interface VideoAnamorphicFlarePreset {
  readonly id: VideoAnamorphicFlarePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoAnamorphicFlareConfig>;
}

export const VIDEO_ANAMORPHIC_FLARE_MIN_INTENSITY = 0;
export const VIDEO_ANAMORPHIC_FLARE_MAX_INTENSITY = 100;
export const VIDEO_ANAMORPHIC_FLARE_MIN_THRESHOLD = 0.4;
export const VIDEO_ANAMORPHIC_FLARE_MAX_THRESHOLD = 0.98;
export const VIDEO_ANAMORPHIC_FLARE_MIN_STREAK_LENGTH = 0;
export const VIDEO_ANAMORPHIC_FLARE_MAX_STREAK_LENGTH = 100;
export const VIDEO_ANAMORPHIC_FLARE_MIN_ANGLE_DEG = -90;
export const VIDEO_ANAMORPHIC_FLARE_MAX_ANGLE_DEG = 90;
export const VIDEO_ANAMORPHIC_FLARE_MIN_HUE_DEG = 0;
export const VIDEO_ANAMORPHIC_FLARE_MAX_HUE_DEG = 360;

const DEFAULT_THRESHOLD = 0.78;
const DEFAULT_STREAK_LENGTH = 48;
const DEFAULT_ANGLE_DEG = 0;
const DEFAULT_TINT_HUE_DEG = 195;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(value: unknown): VideoAnamorphicFlareMode {
  switch (value) {
    case 'anamorphic-streak':
      return 'anamorphic-streak';
    case 'prism-edge-leak':
      return 'prism-edge-leak';
    case 'vintage-warm-burn':
      return 'vintage-warm-burn';
    case 'starlight-cross-screen':
      return 'starlight-cross-screen';
    default:
      return 'anamorphic-streak';
  }
}

function getModeDisplayLabel(mode: VideoAnamorphicFlareMode): string {
  switch (mode) {
    case 'anamorphic-streak':
      return 'Anamorphic Streak';
    case 'prism-edge-leak':
      return 'Prism Edge Leak';
    case 'vintage-warm-burn':
      return 'Vintage Warm Burn';
    case 'starlight-cross-screen':
      return 'Starlight 4-Pt';
  }
}

function hueDegToRgbUnit(hueDeg: number): readonly [number, number, number] {
  const h = (((hueDeg % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  if (h < 1) return [1, x, 0.15];
  if (h < 2) return [x, 1, 0.15];
  if (h < 3) return [0.15, 1, x];
  if (h < 4) return [0.15, x, 1];
  if (h < 5) return [x, 0.15, 1];
  return [1, 0.15, x];
}

function freezeConfig(
  config: VideoAnamorphicFlareConfig,
): Readonly<VideoAnamorphicFlareConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    intensity: config.intensity,
    threshold: config.threshold,
    streakLength: config.streakLength,
    angleDeg: config.angleDeg,
    tintHueDeg: config.tintHueDeg,
  });
}

const BYPASS_VIDEO_ANAMORPHIC_FLARE_CONFIG: Readonly<VideoAnamorphicFlareConfig> =
  freezeConfig({
    enabled: false,
    mode: 'anamorphic-streak',
    intensity: 0,
    threshold: DEFAULT_THRESHOLD,
    streakLength: DEFAULT_STREAK_LENGTH,
    angleDeg: DEFAULT_ANGLE_DEG,
    tintHueDeg: DEFAULT_TINT_HUE_DEG,
  });

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`).
 */
export function createBypassVideoAnamorphicFlareConfig(): Readonly<VideoAnamorphicFlareConfig> {
  return BYPASS_VIDEO_ANAMORPHIC_FLARE_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted input into a deeply frozen `VideoAnamorphicFlareConfig`.
 */
export function normalizeVideoAnamorphicFlareConfig(
  input: Partial<VideoAnamorphicFlareConfig> | null | undefined,
): Readonly<VideoAnamorphicFlareConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_VIDEO_ANAMORPHIC_FLARE_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    intensity: Math.round(
      clampFinite(
        input.intensity,
        VIDEO_ANAMORPHIC_FLARE_MIN_INTENSITY,
        VIDEO_ANAMORPHIC_FLARE_MAX_INTENSITY,
        0,
      ),
    ),
    threshold: roundTo(
      clampFinite(
        input.threshold,
        VIDEO_ANAMORPHIC_FLARE_MIN_THRESHOLD,
        VIDEO_ANAMORPHIC_FLARE_MAX_THRESHOLD,
        DEFAULT_THRESHOLD,
      ),
      2,
    ),
    streakLength: Math.round(
      clampFinite(
        input.streakLength,
        VIDEO_ANAMORPHIC_FLARE_MIN_STREAK_LENGTH,
        VIDEO_ANAMORPHIC_FLARE_MAX_STREAK_LENGTH,
        DEFAULT_STREAK_LENGTH,
      ),
    ),
    angleDeg: Math.round(
      clampFinite(
        input.angleDeg,
        VIDEO_ANAMORPHIC_FLARE_MIN_ANGLE_DEG,
        VIDEO_ANAMORPHIC_FLARE_MAX_ANGLE_DEG,
        DEFAULT_ANGLE_DEG,
      ),
    ),
    tintHueDeg: Math.round(
      clampFinite(
        input.tintHueDeg,
        VIDEO_ANAMORPHIC_FLARE_MIN_HUE_DEG,
        VIDEO_ANAMORPHIC_FLARE_MAX_HUE_DEG,
        DEFAULT_TINT_HUE_DEG,
      ),
    ),
  });
}

export const VIDEO_ANAMORPHIC_FLARE_PRESETS: readonly VideoAnamorphicFlarePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'cyan-anamorphic-streak' as const,
      label: 'Cyan Anamorphic',
      description:
        'Classic 2x cinema anamorphic horizontal cyan lens streak across bright specular highlights.',
      config: normalizeVideoAnamorphicFlareConfig({
        enabled: true,
        mode: 'anamorphic-streak',
        intensity: 64,
        threshold: 0.72,
        streakLength: 68,
        angleDeg: 0,
        tintHueDeg: 196,
      }),
    }),
    Object.freeze({
      id: 'prism-rainbow-leak' as const,
      label: 'Prism Edge Leak',
      description:
        'Spectral RGB glass prism refraction and chromatic light leak cascading along frame borders.',
      config: normalizeVideoAnamorphicFlareConfig({
        enabled: true,
        mode: 'prism-edge-leak',
        intensity: 58,
        threshold: 0.65,
        streakLength: 60,
        angleDeg: 18,
        tintHueDeg: 280,
      }),
    }),
    Object.freeze({
      id: 'super8-warm-light-leak' as const,
      label: 'Super 8 Warm Burn',
      description:
        'Organic amber-crimson celluloid edge light burn inspired by vintage Super 8 and 16mm film reels.',
      config: normalizeVideoAnamorphicFlareConfig({
        enabled: true,
        mode: 'vintage-warm-burn',
        intensity: 62,
        threshold: 0.62,
        streakLength: 72,
        angleDeg: -14,
        tintHueDeg: 26,
      }),
    }),
    Object.freeze({
      id: 'starlight-4pt-glint' as const,
      label: 'Starlight 4-Pt',
      description:
        'Cross-screen 4-point diffraction star glints radiating from bright night lights and specular reflections.',
      config: normalizeVideoAnamorphicFlareConfig({
        enabled: true,
        mode: 'starlight-cross-screen',
        intensity: 70,
        threshold: 0.76,
        streakLength: 56,
        angleDeg: 15,
        tintHueDeg: 46,
      }),
    }),
  ]);

export const VIDEO_ANAMORPHIC_FLARE_PRESET_MAP: ReadonlyMap<
  VideoAnamorphicFlarePresetId,
  VideoAnamorphicFlarePreset
> = new Map(VIDEO_ANAMORPHIC_FLARE_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID with deterministic fallback to the first studio preset.
 */
export function getVideoAnamorphicFlarePresetById(
  id: string | null | undefined,
): VideoAnamorphicFlarePreset {
  if (typeof id === 'string') {
    const found = VIDEO_ANAMORPHIC_FLARE_PRESET_MAP.get(
      id as VideoAnamorphicFlarePresetId,
    );
    if (found) {
      return found;
    }
  }
  return VIDEO_ANAMORPHIC_FLARE_PRESETS[0];
}

function screenBlendChannel(base01: number, add01: number): number {
  const clampedAdd = Math.max(0, Math.min(1, add01));
  return 1 - (1 - base01) * (1 - clampedAdd);
}

/**
 * Applies deterministic anamorphic streak, prism edge leak, vintage warm burn,
 * or 4-point starlight cross-screen diffraction onto a non-mutated RGBA buffer.
 * Preserves alpha channel verbatim and returns an exact copy when bypassed.
 */
export function applyVideoAnamorphicFlareToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig: Partial<VideoAnamorphicFlareConfig> | null | undefined,
): Uint8ClampedArray {
  const safeW = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeH = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLen = safeW * safeH * 4;
  const out = new Uint8ClampedArray(rgba);

  if (expectedLen === 0 || rgba.length < expectedLen) {
    return out;
  }

  const config = normalizeVideoAnamorphicFlareConfig(rawConfig);
  if (!config.enabled || config.intensity <= 0) {
    return out;
  }

  const strength = config.intensity / 100;
  const streakNorm = config.streakLength / 100;
  const rad = (config.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const [tintR, tintG, tintB] = hueDegToRgbUnit(config.tintHueDeg);

  // Extract highlight energy buffer for streak / starlight modes
  const pixelCount = safeW * safeH;
  const isHighlightMode =
    config.mode === 'anamorphic-streak' || config.mode === 'starlight-cross-screen';
  const hiMask = isHighlightMode ? new Float32Array(pixelCount) : null;

  if (hiMask) {
    const denom = Math.max(0.02, 1 - config.threshold);
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      const luma =
        (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      if (luma > config.threshold) {
        hiMask[i] = Math.min(1, (luma - config.threshold) / denom);
      }
    }
  }

  const maxDim = Math.max(safeW, safeH);
  const halfSpan = Math.max(
    1,
    Math.min(24, Math.round(1 + streakNorm * Math.min(24, maxDim * 0.45))),
  );

  for (let y = 0; y < safeH; y += 1) {
    const ny = safeH > 1 ? y / (safeH - 1) : 0.5;
    for (let x = 0; x < safeW; x += 1) {
      const nx = safeW > 1 ? x / (safeW - 1) : 0.5;
      const idx = (y * safeW + x) * 4;
      const baseR = rgba[idx] / 255;
      const baseG = rgba[idx + 1] / 255;
      const baseB = rgba[idx + 2] / 255;

      let addR = 0;
      let addG = 0;
      let addB = 0;

      switch (config.mode) {
        case 'anamorphic-streak': {
          if (hiMask) {
            let accum = 0;
            let weightSum = 0;
            for (let step = -halfSpan; step <= halfSpan; step += 1) {
              const sx = Math.round(x + step * cosA);
              const sy = Math.round(y + step * sinA);
              if (sx < 0 || sx >= safeW || sy < 0 || sy >= safeH) continue;
              const falloff = 1 - Math.abs(step) / (halfSpan + 1);
              const w = falloff * falloff;
              accum += hiMask[sy * safeW + sx] * w;
              weightSum += w;
            }
            const energy = weightSum > 0 ? Math.min(1, (accum / weightSum) * 2.2) : 0;
            addR = energy * strength * tintR;
            addG = energy * strength * tintG;
            addB = energy * strength * tintB;
          }
          break;
        }

        case 'starlight-cross-screen': {
          if (hiMask) {
            let accum = 0;
            let weightSum = 0;
            // Two orthogonal axes rotated by angleDeg (4-point cross-screen diffraction)
            for (let axis = 0; axis < 2; axis += 1) {
              const axCos = axis === 0 ? cosA : -sinA;
              const axSin = axis === 0 ? sinA : cosA;
              for (let step = -halfSpan; step <= halfSpan; step += 1) {
                const sx = Math.round(x + step * axCos);
                const sy = Math.round(y + step * axSin);
                if (sx < 0 || sx >= safeW || sy < 0 || sy >= safeH) continue;
                const falloff = 1 - Math.abs(step) / (halfSpan + 1);
                const w = falloff * falloff;
                accum += hiMask[sy * safeW + sx] * w;
                weightSum += w;
              }
            }
            const energy = weightSum > 0 ? Math.min(1, (accum / weightSum) * 2.6) : 0;
            addR = energy * strength * (0.55 + 0.45 * tintR);
            addG = energy * strength * (0.55 + 0.45 * tintG);
            addB = energy * strength * (0.55 + 0.45 * tintB);
          }
          break;
        }

        case 'prism-edge-leak': {
          const cx = nx - 0.5;
          const cy = ny - 0.5;
          const proj = cx * cosA + cy * sinA;
          const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
          const reach = 0.14 + streakNorm * 0.36;
          const edgeMask = Math.max(0, 1 - edgeDist / reach);
          const envelope = edgeMask * edgeMask * strength;
          const phase = (proj * 4.5 + (config.tintHueDeg / 360) * Math.PI * 2);
          const specR = 0.5 + 0.5 * Math.sin(phase);
          const specG = 0.5 + 0.5 * Math.sin(phase + 2.094395);
          const specB = 0.5 + 0.5 * Math.sin(phase + 4.18879);
          addR = envelope * specR * 0.85;
          addG = envelope * specG * 0.78;
          addB = envelope * specB * 0.9;
          break;
        }

        case 'vintage-warm-burn': {
          const cx = nx - 0.5;
          const cy = ny - 0.5;
          const diag = (cx * cosA + cy * sinA) + 0.5;
          const reach = 0.2 + streakNorm * 0.45;
          const sideBurn = Math.max(0, 1 - Math.max(0, diag) / reach);
          const wave = 0.75 + 0.25 * Math.sin(ny * Math.PI * 2.2 + rad);
          const burn = sideBurn * sideBurn * wave * strength;
          addR = burn * (0.72 + 0.28 * tintR);
          addG = burn * (0.34 + 0.3 * tintG);
          addB = burn * (0.08 + 0.18 * tintB);
          break;
        }
      }

      out[idx] = clampByte(screenBlendChannel(baseR, addR) * 255);
      out[idx + 1] = clampByte(screenBlendChannel(baseG, addG) * 255);
      out[idx + 2] = clampByte(screenBlendChannel(baseB, addB) * 255);
      // Preserve alpha channel verbatim
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Generates a concise human-readable status summary for the VideoScopesPanel live readout.
 */
export function summarizeVideoAnamorphicFlareConfig(
  rawConfig: Partial<VideoAnamorphicFlareConfig> | null | undefined,
): string {
  const config = normalizeVideoAnamorphicFlareConfig(rawConfig);
  if (!config.enabled || config.intensity <= 0) {
    return 'Anamorphic Flare: Bypass';
  }
  const modeLabel = getModeDisplayLabel(config.mode);
  const angleLabel = config.angleDeg > 0 ? `+${config.angleDeg}°` : `${config.angleDeg}°`;
  return `${modeLabel} · Int ${config.intensity}% · Thr ${config.threshold.toFixed(2)} · Len ${config.streakLength}% · ${angleLabel} · Hue ${config.tintHueDeg}°`;
}

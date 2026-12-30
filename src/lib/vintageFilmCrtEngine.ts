/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Film Scratches,
 * Dust & Vintage CRT Scanline/Phosphor Stylizer Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type VintageStylizerPresetId =
  | '16mm-archival-scratches'
  | 'vhs-crt-scanlines'
  | 'arcade-phosphor-grille'
  | 'super8-dust-home-movie';

export interface VintageStylizerConfig {
  readonly enabled: boolean;
  /** Number/intensity of deterministic vertical 16mm/35mm emulsion scratches (`0..1`). */
  readonly scratchDensity: number;
  /** Organic dark/bright dust & fiber specks (`0..1`). */
  readonly dustAmount: number;
  /** CRT horizontal scanline darkening (`0..1`). */
  readonly scanlineIntensity: number;
  /** Integer scanline period in pixels (`2..8`). */
  readonly scanlinePitchPx: number;
  /** RGB phosphor aperture grille / triad modulation (`0..1`). */
  readonly phosphorMaskStrength: number;
  /** Subtle CRT corner darkening / bezel falloff (`0..1`). */
  readonly crtCurvatureVignette: number;
  /** Deterministic PRNG seed (finite integer). */
  readonly seed: number;
}

export interface VintageStylizerPreset {
  readonly id: VintageStylizerPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<VintageStylizerConfig>;
}

const DEFAULT_SEED = 1984;
const DEFAULT_SCANLINE_PITCH_PX = 3;
const MIN_SEED = -2147483648;
const MAX_SEED = 2147483647;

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

function freezeConfig(config: VintageStylizerConfig): Readonly<VintageStylizerConfig> {
  return Object.freeze({
    enabled: config.enabled,
    scratchDensity: config.scratchDensity,
    dustAmount: config.dustAmount,
    scanlineIntensity: config.scanlineIntensity,
    scanlinePitchPx: config.scanlinePitchPx,
    phosphorMaskStrength: config.phosphorMaskStrength,
    crtCurvatureVignette: config.crtCurvatureVignette,
    seed: config.seed,
  });
}

const BYPASS_VINTAGE_STYLIZER_CONFIG: Readonly<VintageStylizerConfig> = freezeConfig({
  enabled: false,
  scratchDensity: 0,
  dustAmount: 0,
  scanlineIntensity: 0,
  scanlinePitchPx: DEFAULT_SCANLINE_PITCH_PX,
  phosphorMaskStrength: 0,
  crtCurvatureVignette: 0,
  seed: DEFAULT_SEED,
});

export function createBypassVintageStylizerConfig(): Readonly<VintageStylizerConfig> {
  return BYPASS_VINTAGE_STYLIZER_CONFIG;
}

export function normalizeVintageStylizerConfig(
  input: Partial<VintageStylizerConfig> | null | undefined,
): Readonly<VintageStylizerConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_VINTAGE_STYLIZER_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    scratchDensity: roundTo(clampFinite(input.scratchDensity, 0, 1, 0), 3),
    dustAmount: roundTo(clampFinite(input.dustAmount, 0, 1, 0), 3),
    scanlineIntensity: roundTo(clampFinite(input.scanlineIntensity, 0, 1, 0), 3),
    scanlinePitchPx: Math.round(clampFinite(input.scanlinePitchPx, 2, 8, DEFAULT_SCANLINE_PITCH_PX)),
    phosphorMaskStrength: roundTo(clampFinite(input.phosphorMaskStrength, 0, 1, 0), 3),
    crtCurvatureVignette: roundTo(clampFinite(input.crtCurvatureVignette, 0, 1, 0), 3),
    seed: Math.trunc(clampFinite(input.seed, MIN_SEED, MAX_SEED, DEFAULT_SEED)),
  });
}

export const VINTAGE_STYLIZER_PRESETS: readonly VintageStylizerPreset[] = Object.freeze([
  Object.freeze({
    id: '16mm-archival-scratches' as const,
    label: '16mm Archival Scratches',
    shortLabel: '16mm Scratches',
    description:
      'Authentic 16mm archival print wear with vertical emulsion scratches, fine organic dust specks, and gentle gate vignette.',
    config: normalizeVintageStylizerConfig({
      enabled: true,
      scratchDensity: 0.55,
      dustAmount: 0.35,
      scanlineIntensity: 0,
      scanlinePitchPx: 3,
      phosphorMaskStrength: 0,
      crtCurvatureVignette: 0.25,
      seed: 1616,
    }),
  }),
  Object.freeze({
    id: 'vhs-crt-scanlines' as const,
    label: 'VHS CRT Scanlines',
    shortLabel: 'VHS CRT',
    description:
      'Classic 1980s consumer VHS playback on a curved CRT monitor with 3px horizontal scanlines, mild phosphor grille, and bezel falloff.',
    config: normalizeVintageStylizerConfig({
      enabled: true,
      scratchDensity: 0.15,
      dustAmount: 0.18,
      scanlineIntensity: 0.62,
      scanlinePitchPx: 3,
      phosphorMaskStrength: 0.38,
      crtCurvatureVignette: 0.45,
      seed: 1985,
    }),
  }),
  Object.freeze({
    id: 'arcade-phosphor-grille' as const,
    label: 'Arcade Phosphor Grille',
    shortLabel: 'Arcade CRT',
    description:
      'Punchy Trinitron-style arcade cabinet aperture grille with crisp 2px scanlines, vibrant RGB phosphor triads, and deep corner curvature.',
    config: normalizeVintageStylizerConfig({
      enabled: true,
      scratchDensity: 0,
      dustAmount: 0.05,
      scanlineIntensity: 0.72,
      scanlinePitchPx: 2,
      phosphorMaskStrength: 0.78,
      crtCurvatureVignette: 0.52,
      seed: 1991,
    }),
  }),
  Object.freeze({
    id: 'super8-dust-home-movie' as const,
    label: 'Super 8 Dust Home Movie',
    shortLabel: 'Super 8 Dust',
    description:
      'Nostalgic Super 8mm home-movie reel with heavy gate dust, hair fibers, subtle vertical scratches, and warm projector edge falloff.',
    config: normalizeVintageStylizerConfig({
      enabled: true,
      scratchDensity: 0.38,
      dustAmount: 0.72,
      scanlineIntensity: 0,
      scanlinePitchPx: 4,
      phosphorMaskStrength: 0,
      crtCurvatureVignette: 0.4,
      seed: 1974,
    }),
  }),
]);

export const VINTAGE_STYLIZER_PRESET_MAP: ReadonlyMap<
  VintageStylizerPresetId,
  VintageStylizerPreset
> = new Map<VintageStylizerPresetId, VintageStylizerPreset>(
  VINTAGE_STYLIZER_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVintageStylizerPresetById(id: string): VintageStylizerPreset | undefined {
  if (typeof id !== 'string' || id.length === 0) {
    return undefined;
  }
  return VINTAGE_STYLIZER_PRESET_MAP.get(id as VintageStylizerPresetId);
}

/** Deterministic Mulberry32 PRNG returning values in `[0, 1)`. */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hasAnyActiveStylizerEffect(config: VintageStylizerConfig): boolean {
  return (
    config.scratchDensity > 0 ||
    config.dustAmount > 0 ||
    config.scanlineIntensity > 0 ||
    config.phosphorMaskStrength > 0 ||
    config.crtCurvatureVignette > 0
  );
}

export function applyVintageStylizerToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VintageStylizerConfig,
  frameIndex = 0,
): Uint8ClampedArray {
  if (!rgba || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const out = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return out;
  }

  const norm = normalizeVintageStylizerConfig(config);
  if (!norm.enabled || !hasAnyActiveStylizerEffect(norm)) {
    return out;
  }

  const safeFrame =
    typeof frameIndex === 'number' && Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0;
  const combinedSeed =
    (Math.imul(norm.seed | 0, 2654435761) ^ Math.imul(safeFrame + 1, 2246822519)) >>> 0;
  const rand = createMulberry32(combinedSeed);

  // 1. Vertical emulsion scratches (1px-2px columns with subtle horizontal wobble)
  if (norm.scratchDensity > 0) {
    const scratchCount = Math.max(
      1,
      Math.round(norm.scratchDensity * Math.max(4, Math.min(24, width / 12))),
    );
    for (let s = 0; s < scratchCount; s += 1) {
      const baseX = Math.floor(rand() * width);
      const isBright = rand() > 0.35;
      const targetVal = isBright ? 248 : 14;
      const thickness = rand() > 0.72 ? 2 : 1;
      const alpha = (0.28 + 0.52 * rand()) * (0.45 + 0.55 * norm.scratchDensity);
      const invAlpha = 1 - alpha;
      const wobblePhase = rand() * Math.PI * 2;
      const wobbleAmp = rand() * 1.4;
      const yStart = rand() > 0.25 ? 0 : Math.floor(rand() * height * 0.35);
      const yEnd =
        rand() > 0.25
          ? height
          : Math.min(height, yStart + Math.max(2, Math.floor(height * (0.45 + 0.55 * rand()))));

      for (let y = yStart; y < yEnd; y += 1) {
        const xOffset = Math.round(Math.sin(y * 0.08 + wobblePhase) * wobbleAmp);
        for (let t = 0; t < thickness; t += 1) {
          const px = baseX + xOffset + t;
          if (px < 0 || px >= width) continue;
          const idx = (y * width + px) * 4;
          out[idx] = clampByte(out[idx] * invAlpha + targetVal * alpha);
          out[idx + 1] = clampByte(out[idx + 1] * invAlpha + targetVal * alpha);
          out[idx + 2] = clampByte(out[idx + 2] * invAlpha + targetVal * alpha);
        }
      }
    }
  }

  // 2. Organic dust & speckle particles (small 1px-2px clusters)
  if (norm.dustAmount > 0) {
    const dustCount = Math.max(
      2,
      Math.round(norm.dustAmount * Math.max(8, Math.min(180, (width * height) / 64))),
    );
    for (let d = 0; d < dustCount; d += 1) {
      const cx = Math.floor(rand() * width);
      const cy = Math.floor(rand() * height);
      const isBright = rand() > 0.45;
      const targetVal = isBright ? 245 : 12;
      const size = rand() > 0.6 ? 2 : 1;
      const alpha = (0.32 + 0.58 * rand()) * (0.4 + 0.6 * norm.dustAmount);
      const invAlpha = 1 - alpha;

      for (let dy = 0; dy < size; dy += 1) {
        const py = cy + dy;
        if (py >= height) continue;
        for (let dx = 0; dx < size; dx += 1) {
          const px = cx + dx;
          if (px >= width) continue;
          const idx = (py * width + px) * 4;
          out[idx] = clampByte(out[idx] * invAlpha + targetVal * alpha);
          out[idx + 1] = clampByte(out[idx + 1] * invAlpha + targetVal * alpha);
          out[idx + 2] = clampByte(out[idx + 2] * invAlpha + targetVal * alpha);
        }
      }
    }
  }

  // 3. Horizontal CRT scanlines, 4. RGB phosphor aperture grille, 5. Radial CRT corner vignette
  const needsPerPixelPass =
    norm.scanlineIntensity > 0 ||
    norm.phosphorMaskStrength > 0 ||
    norm.crtCurvatureVignette > 0;

  if (needsPerPixelPass) {
    const invW = width > 1 ? 2 / (width - 1) : 0;
    const invH = height > 1 ? 2 / (height - 1) : 0;
    const phosphorBoost = 1 + 0.22 * norm.phosphorMaskStrength;
    const phosphorAtten = 1 - 0.35 * norm.phosphorMaskStrength;

    for (let y = 0; y < height; y += 1) {
      const scanlineFactor =
        norm.scanlineIntensity > 0 && y % norm.scanlinePitchPx === 0
          ? 1 - norm.scanlineIntensity * 0.65
          : 1;
      const ny = height > 1 ? y * invH - 1 : 0;
      const ny2 = ny * ny;

      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        let rGain = scanlineFactor;
        let gGain = scanlineFactor;
        let bGain = scanlineFactor;

        if (norm.phosphorMaskStrength > 0) {
          switch (x % 3) {
            case 0:
              rGain *= phosphorBoost;
              gGain *= phosphorAtten;
              bGain *= phosphorAtten;
              break;
            case 1:
              rGain *= phosphorAtten;
              gGain *= phosphorBoost;
              bGain *= phosphorAtten;
              break;
            case 2:
            default:
              rGain *= phosphorAtten;
              gGain *= phosphorAtten;
              bGain *= phosphorBoost;
              break;
          }
        }

        if (norm.crtCurvatureVignette > 0) {
          const nx = width > 1 ? x * invW - 1 : 0;
          const r2 = nx * nx + ny2;
          const cornerTerm = Math.max(0, (r2 - 0.35) / 1.65);
          const vignetteFactor = Math.max(
            0.12,
            1 - norm.crtCurvatureVignette * 0.78 * cornerTerm * cornerTerm,
          );
          rGain *= vignetteFactor;
          gGain *= vignetteFactor;
          bGain *= vignetteFactor;
        }

        out[idx] = clampByte(out[idx] * rGain);
        out[idx + 1] = clampByte(out[idx + 1] * gGain);
        out[idx + 2] = clampByte(out[idx + 2] * bGain);
        // Preserve alpha verbatim
        out[idx + 3] = rgba[idx + 3];
      }
    }
  }

  return out;
}

export function summarizeVintageStylizerConfig(config: VintageStylizerConfig): string {
  const norm = normalizeVintageStylizerConfig(config);
  if (!norm.enabled || !hasAnyActiveStylizerEffect(norm)) {
    return 'Bypass (clean digital)';
  }

  const scratchesPct = Math.round(norm.scratchDensity * 100);
  const dustPct = Math.round(norm.dustAmount * 100);
  const scanlinesPct = Math.round(norm.scanlineIntensity * 100);
  const phosphorPct = Math.round(norm.phosphorMaskStrength * 100);

  return `Scratches ${scratchesPct}% · Dust ${dustPct}% · Scanlines ${scanlinesPct}% (${norm.scanlinePitchPx}px) · Phosphor ${phosphorPct}%`;
}

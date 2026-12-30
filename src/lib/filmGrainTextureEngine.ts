/**
 * Pure, deterministic, zero-dependency, deeply frozen Film Grain,
 * 35mm Dust/Gate Weave & Organic Texture Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Film stock validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Deterministic 32-bit integer hashing only (zero `Math.random()`).
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type FilmGrainStock =
  | '35mm-kodak-250d'
  | '16mm-tri-x-mono'
  | 'super8-vintage'
  | 'imax-65mm-fine';

export type FilmGrainTexturePresetId =
  | 'kodak-vision3-35mm'
  | 'tri-x-16mm-doc'
  | 'super8-home-reel'
  | 'imax-65mm-clean';

export interface FilmGrainTextureConfig {
  readonly enabled: boolean;
  readonly stock: FilmGrainStock;
  /** Master film grain intensity (`0..100`). */
  readonly intensityPct: number;
  /** Silver-halide grain cluster size in pixels (`0.5..4.0`). */
  readonly grainSizePx: number;
  /** Chromatic dye-cloud grain contribution (`0..100`). */
  readonly chromaGrainPct: number;
  /** Organic archival dust & micro-hair speckle density (`0..100`). */
  readonly dustAmountPct: number;
  /** Gate-weave micro-jitter amplitude in pixels (`0..4`). */
  readonly gateWeavePx: number;
  /** Deterministic non-negative integer frame seed (`0..999999`). */
  readonly frameSeed: number;
}

export interface FilmGrainTexturePreset {
  readonly id: FilmGrainTexturePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<FilmGrainTextureConfig>;
}

const MIN_GRAIN_SIZE_PX = 0.5;
const MAX_GRAIN_SIZE_PX = 4.0;
const DEFAULT_GRAIN_SIZE_PX = 1.4;

const MAX_GATE_WEAVE_PX = 4;
const MAX_FRAME_SEED = 999999;
const DEFAULT_FRAME_SEED = 1;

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

function clampIndex(value: number, maxIndex: number): number {
  if (value <= 0) return 0;
  if (value >= maxIndex) return maxIndex;
  return value;
}

/**
 * Pure 32-bit deterministic integer hash (Avalanche mix) returning an unsigned 32-bit integer.
 * Zero `Math.random()`, zero mutable PRNG state.
 */
function deterministicHash32(seed: number, a: number, b: number, c: number): number {
  let h =
    (Math.imul(seed | 0, 0x27d4eb2d) ^
      Math.imul(a | 0, 0x165667b1) ^
      Math.imul(b | 0, 0x9e3779b9) ^
      Math.imul(c | 0, 0x85ebca6b)) >>>
    0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministic signed unit value in `[-1, 1]`.
 */
function deterministicSigned(seed: number, a: number, b: number, c: number): number {
  return (deterministicHash32(seed, a, b, c) / 0xffffffff) * 2 - 1;
}

/**
 * Deterministic unsigned unit value in `[0, 1]`.
 */
function deterministicUnit(seed: number, a: number, b: number, c: number): number {
  return deterministicHash32(seed, a, b, c) / 0xffffffff;
}

function normalizeStock(value: unknown): FilmGrainStock {
  switch (value) {
    case '35mm-kodak-250d':
      return '35mm-kodak-250d';
    case '16mm-tri-x-mono':
      return '16mm-tri-x-mono';
    case 'super8-vintage':
      return 'super8-vintage';
    case 'imax-65mm-fine':
      return 'imax-65mm-fine';
    default:
      return '35mm-kodak-250d';
  }
}

function freezeConfig(config: FilmGrainTextureConfig): Readonly<FilmGrainTextureConfig> {
  return Object.freeze({
    enabled: config.enabled,
    stock: config.stock,
    intensityPct: config.intensityPct,
    grainSizePx: config.grainSizePx,
    chromaGrainPct: config.chromaGrainPct,
    dustAmountPct: config.dustAmountPct,
    gateWeavePx: config.gateWeavePx,
    frameSeed: config.frameSeed,
  });
}

const BYPASS_FILM_GRAIN_TEXTURE_CONFIG: Readonly<FilmGrainTextureConfig> = freezeConfig({
  enabled: false,
  stock: '35mm-kodak-250d',
  intensityPct: 0,
  grainSizePx: DEFAULT_GRAIN_SIZE_PX,
  chromaGrainPct: 0,
  dustAmountPct: 0,
  gateWeavePx: 0,
  frameSeed: DEFAULT_FRAME_SEED,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `intensityPct: 0`).
 */
export function createBypassFilmGrainTextureConfig(): Readonly<FilmGrainTextureConfig> {
  return BYPASS_FILM_GRAIN_TEXTURE_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `FilmGrainTextureConfig`.
 */
export function normalizeFilmGrainTextureConfig(
  input?: Partial<FilmGrainTextureConfig> | null,
): Readonly<FilmGrainTextureConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_FILM_GRAIN_TEXTURE_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    stock: normalizeStock(input.stock),
    intensityPct: roundTo(clampFinite(input.intensityPct, 0, 100, 0), 1),
    grainSizePx: roundTo(
      clampFinite(input.grainSizePx, MIN_GRAIN_SIZE_PX, MAX_GRAIN_SIZE_PX, DEFAULT_GRAIN_SIZE_PX),
      2,
    ),
    chromaGrainPct: roundTo(clampFinite(input.chromaGrainPct, 0, 100, 0), 1),
    dustAmountPct: roundTo(clampFinite(input.dustAmountPct, 0, 100, 0), 1),
    gateWeavePx: roundTo(clampFinite(input.gateWeavePx, 0, MAX_GATE_WEAVE_PX, 0), 2),
    frameSeed: Math.round(clampFinite(input.frameSeed, 0, MAX_FRAME_SEED, DEFAULT_FRAME_SEED)),
  });
}

export const FILM_GRAIN_TEXTURE_PRESETS: readonly FilmGrainTexturePreset[] = Object.freeze([
  Object.freeze({
    id: 'kodak-vision3-35mm' as const,
    label: 'Kodak Vision3 35mm',
    description:
      'Balanced 35mm cinema silver-halide grain weighted to midtones and shadows with subtle organic chroma texture.',
    config: normalizeFilmGrainTextureConfig({
      enabled: true,
      stock: '35mm-kodak-250d',
      intensityPct: 45,
      grainSizePx: 1.4,
      chromaGrainPct: 28,
      dustAmountPct: 12,
      gateWeavePx: 0.4,
      frameSeed: 250,
    }),
  }),
  Object.freeze({
    id: 'tri-x-16mm-doc' as const,
    label: 'Tri-X 16mm Doc',
    description:
      'Coarse monochromatic 16mm documentary silver-halide grain paired with light archival dust and subtle weave.',
    config: normalizeFilmGrainTextureConfig({
      enabled: true,
      stock: '16mm-tri-x-mono',
      intensityPct: 68,
      grainSizePx: 2.2,
      chromaGrainPct: 0,
      dustAmountPct: 26,
      gateWeavePx: 0.9,
      frameSeed: 400,
    }),
  }),
  Object.freeze({
    id: 'super8-home-reel' as const,
    label: 'Super8 Home Reel',
    description:
      'Warm Super8 heavy organic grain with archival dust/hair speckles and tactile projector gate weave.',
    config: normalizeFilmGrainTextureConfig({
      enabled: true,
      stock: 'super8-vintage',
      intensityPct: 82,
      grainSizePx: 3.1,
      chromaGrainPct: 45,
      dustAmountPct: 48,
      gateWeavePx: 1.8,
      frameSeed: 808,
    }),
  }),
  Object.freeze({
    id: 'imax-65mm-clean' as const,
    label: 'IMAX 65mm Clean',
    description:
      'Ultra-fine 65mm large-format film texture engineered for high-resolution digital de-sterilization.',
    config: normalizeFilmGrainTextureConfig({
      enabled: true,
      stock: 'imax-65mm-fine',
      intensityPct: 22,
      grainSizePx: 0.8,
      chromaGrainPct: 14,
      dustAmountPct: 0,
      gateWeavePx: 0,
      frameSeed: 650,
    }),
  }),
]);

export const FILM_GRAIN_TEXTURE_PRESET_MAP: ReadonlyMap<string, FilmGrainTexturePreset> = new Map<
  string,
  FilmGrainTexturePreset
>(FILM_GRAIN_TEXTURE_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`kodak-vision3-35mm`) for unknown or prototype keys.
 */
export function getFilmGrainTexturePresetById(id: string): FilmGrainTexturePreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = FILM_GRAIN_TEXTURE_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return FILM_GRAIN_TEXTURE_PRESETS[0];
}

interface StockProfile {
  readonly amplitudeScale: number;
  readonly chromaMultiplier: number;
  readonly warmRedBias: number;
  readonly warmBlueBias: number;
  readonly shadowPeakLuma: number;
}

function getStockProfile(stock: FilmGrainStock): StockProfile {
  switch (stock) {
    case '35mm-kodak-250d':
      return {
        amplitudeScale: 1.0,
        chromaMultiplier: 1.0,
        warmRedBias: 1.04,
        warmBlueBias: 0.96,
        shadowPeakLuma: 0.42,
      };
    case '16mm-tri-x-mono':
      return {
        amplitudeScale: 1.25,
        chromaMultiplier: 0,
        warmRedBias: 1.0,
        warmBlueBias: 1.0,
        shadowPeakLuma: 0.38,
      };
    case 'super8-vintage':
      return {
        amplitudeScale: 1.4,
        chromaMultiplier: 1.15,
        warmRedBias: 1.12,
        warmBlueBias: 0.88,
        shadowPeakLuma: 0.4,
      };
    case 'imax-65mm-fine':
      return {
        amplitudeScale: 0.65,
        chromaMultiplier: 0.7,
        warmRedBias: 1.01,
        warmBlueBias: 0.99,
        shadowPeakLuma: 0.46,
      };
  }
}

/**
 * Computes bilinearly sampled RGB at floating-point coordinates `(sx, sy)` with edge clamping.
 */
function sampleRgbBilinear(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
): [number, number, number] {
  const maxX = width - 1;
  const maxY = height - 1;
  const clampedX = Math.max(0, Math.min(maxX, sx));
  const clampedY = Math.max(0, Math.min(maxY, sy));
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = clampIndex(x0 + 1, maxX);
  const y1 = clampIndex(y0 + 1, maxY);
  const fx = clampedX - x0;
  const fy = clampedY - y0;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const r = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
  const g = rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
  const b = rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;
  return [r, g, b];
}

/**
 * Applies deterministic photographic film grain, silver-halide luma response,
 * organic dust/hair speckles, and gate-weave micro-jitter to an RGBA buffer
 * without mutating the caller's buffer. Alpha is preserved verbatim.
 */
export function applyFilmGrainTextureToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<FilmGrainTextureConfig> | null,
): Uint8ClampedArray {
  if (!rgba || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const exactCopy = new Uint8ClampedArray(rgba);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return exactCopy;
  }

  const norm = normalizeFilmGrainTextureConfig(config);
  if (
    !norm.enabled ||
    (norm.intensityPct <= 0 && norm.dustAmountPct <= 0 && norm.gateWeavePx <= 0)
  ) {
    return exactCopy;
  }

  const out = new Uint8ClampedArray(rgba.length);
  const pixelBytes = width * height * 4;
  if (rgba.length > pixelBytes) {
    out.set(rgba.subarray(pixelBytes), pixelBytes);
  }

  const profile = getStockProfile(norm.stock);
  const seed = norm.frameSeed;
  const intensity = norm.intensityPct / 100;
  const chromaStrength = (norm.chromaGrainPct / 100) * profile.chromaMultiplier;
  const dustStrength = norm.dustAmountPct / 100;
  const grainScale = Math.max(MIN_GRAIN_SIZE_PX, norm.grainSizePx);

  // Deterministic frame-level gate-weave micro-jitter
  const weaveDx =
    norm.gateWeavePx > 0 ? deterministicSigned(seed, 17, 31, 97) * norm.gateWeavePx : 0;
  const weaveDy =
    norm.gateWeavePx > 0 ? deterministicSigned(seed, 53, 71, 131) * norm.gateWeavePx : 0;
  const hasWeave = weaveDx !== 0 || weaveDy !== 0;

  // Peak grain amplitude in 8-bit channel units (triangular-like sum of two hashes)
  const grainAmp = intensity * 38 * profile.amplitudeScale;
  // Dust probability per pixel scaled conservatively so frames stay organic
  const dustThreshold = dustStrength > 0 ? 1 - dustStrength * 0.018 : 2;
  const hairCellScale = Math.max(2, Math.round(grainScale * 1.5));

  for (let y = 0; y < height; y += 1) {
    const gy = Math.floor(y / grainScale);
    const rowBase = y * width;

    for (let x = 0; x < width; x += 1) {
      const dstIdx = (rowBase + x) * 4;

      let r: number;
      let g: number;
      let b: number;
      if (hasWeave) {
        const sampled = sampleRgbBilinear(rgba, width, height, x + weaveDx, y + weaveDy);
        r = sampled[0];
        g = sampled[1];
        b = sampled[2];
      } else {
        r = rgba[dstIdx];
        g = rgba[dstIdx + 1];
        b = rgba[dstIdx + 2];
      }

      if (grainAmp > 0) {
        const gx = Math.floor(x / grainScale);
        const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        // Silver-halide luma-weighted response: peaks in midtones/upper-shadows, tapers in speculars & deep blacks
        const dist = Math.min(1, Math.abs(luma - profile.shadowPeakLuma) / 0.62);
        const lumaWeight = 0.22 + 0.78 * (1 - dist * dist);

        // Triangular-distribution-like luma grain from two independent deterministic hashes
        const nLuma =
          (deterministicSigned(seed, gx, gy, 11) + deterministicSigned(seed, x, y, 23) * 0.45) /
          1.45;
        const baseDelta = nLuma * grainAmp * lumaWeight;

        if (chromaStrength > 0) {
          const nR = deterministicSigned(seed, gx, gy, 41) * grainAmp * lumaWeight * chromaStrength * 0.55;
          const nG = deterministicSigned(seed, gx, gy, 67) * grainAmp * lumaWeight * chromaStrength * 0.35;
          const nB = deterministicSigned(seed, gx, gy, 89) * grainAmp * lumaWeight * chromaStrength * 0.55;
          r += baseDelta * profile.warmRedBias + nR;
          g += baseDelta + nG;
          b += baseDelta * profile.warmBlueBias + nB;
        } else {
          // Pure monochromatic silver-halide grain (e.g. 16mm Tri-X)
          r += baseDelta;
          g += baseDelta;
          b += baseDelta;
        }
      }

      if (dustStrength > 0) {
        const dustRoll = deterministicUnit(seed, x, y, 149);
        if (dustRoll > dustThreshold) {
          const polarity = deterministicUnit(seed, x, y, 193);
          const dustLift = polarity > 0.42 ? -75 * dustStrength : 65 * dustStrength;
          r += dustLift;
          g += dustLift * 0.96;
          b += dustLift * 0.92;
        } else {
          // Sparse micro-hair fiber speckle aligned to deterministic cell
          const hx = Math.floor(x / hairCellScale);
          const hy = Math.floor(y / (hairCellScale * 2));
          const hairRoll = deterministicUnit(seed, hx, hy, 257);
          if (hairRoll > 1 - dustStrength * 0.004 && (x + y) % 2 === 0) {
            const fiberDarken = 48 * dustStrength;
            r -= fiberDarken;
            g -= fiberDarken;
            b -= fiberDarken;
          }
        }
      }

      out[dstIdx] = clampByte(r);
      out[dstIdx + 1] = clampByte(g);
      out[dstIdx + 2] = clampByte(b);
      // Preserve alpha verbatim
      out[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  return out;
}

/**
 * Returns a concise human-readable summary of the active Film Grain & 35mm Texture config.
 */
export function summarizeFilmGrainTextureConfig(
  config?: Partial<FilmGrainTextureConfig> | null,
): string {
  const norm = normalizeFilmGrainTextureConfig(config);
  if (
    !norm.enabled ||
    (norm.intensityPct <= 0 && norm.dustAmountPct <= 0 && norm.gateWeavePx <= 0)
  ) {
    return 'Bypass (clean digital)';
  }

  let stockLabel: string;
  switch (norm.stock) {
    case '35mm-kodak-250d':
      stockLabel = '35mm Kodak 250D';
      break;
    case '16mm-tri-x-mono':
      stockLabel = '16mm Tri-X Mono';
      break;
    case 'super8-vintage':
      stockLabel = 'Super8 Vintage';
      break;
    case 'imax-65mm-fine':
      stockLabel = 'IMAX 65mm Fine';
      break;
  }

  const intensityPct = Math.round(norm.intensityPct);
  const dustPct = Math.round(norm.dustAmountPct);

  return `${stockLabel} · ${intensityPct}% · ${norm.grainSizePx.toFixed(1)}px · Dust ${dustPct}% · Weave ${norm.gateWeavePx.toFixed(1)}px`;
}

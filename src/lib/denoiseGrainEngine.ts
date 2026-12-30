/**
 * Pure, zero-dependency, deeply frozen Video Noise Reduction, Organic Film Grain
 * & Unsharp-Mask Clarity Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic `obj[key]` indexing/writes.
 * - Preset lookups use `ReadonlyMap` (`DENOISE_GRAIN_PRESET_MAP`).
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects and returned config objects are deeply frozen via `Object.freeze`.
 */

export type DenoiseGrainPresetId =
  | 'clean-lowlight-denoise'
  | 'organic-35mm-grain'
  | 'documentary-crisp'
  | 'bypass-off';

export interface DenoiseGrainConfig {
  /** Bilateral spatial denoise blend strength in `[0, 1]`. */
  readonly denoiseStrength: number;
  /** Bilateral range edge-preservation sensitivity in `[0.05, 1]` (higher preserves sharper edges). */
  readonly denoiseEdgePreserve: number;
  /** Unsharp-mask local contrast / micro-sharpening amount in `[0, 1]`. */
  readonly clarityAmount: number;
  /** Luma edge threshold in `[0, 32]` below which flat noise is not sharpened. */
  readonly clarityThreshold: number;
  /** Organic film grain intensity in `[0, 1]`. */
  readonly grainAmount: number;
  /** Film grain particle size in `[1, 4]` pixels. */
  readonly grainSize: number;
  /** When true, applies silver-halide monochrome grain equally across RGB channels. */
  readonly grainMonochrome: boolean;
  /** Midtone/shadow organic film response weighting in `[0, 1]`. */
  readonly grainShadowWeight: number;
  /** Deterministic finite integer PRNG seed for reproducible grain synthesis. */
  readonly seed: number;
}

export interface DenoiseGrainPreset {
  readonly id: DenoiseGrainPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: DenoiseGrainConfig;
}

export const DEFAULT_DENOISE_GRAIN_PRESET_ID: DenoiseGrainPresetId = 'bypass-off';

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

function sanitizeSeed(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const intVal = Math.trunc(value);
  return Math.max(-2147483648, Math.min(2147483647, intVal));
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Sanitizes and deeply freezes any partial or untrusted `DenoiseGrainConfig`.
 * Guards against `NaN`, `Infinity`, and out-of-range values.
 */
export function sanitizeDenoiseGrainConfig(
  input?: Partial<DenoiseGrainConfig> | null,
): DenoiseGrainConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    denoiseStrength: roundTo(clampFinite(src?.denoiseStrength, 0, 1, 0), 4),
    denoiseEdgePreserve: roundTo(clampFinite(src?.denoiseEdgePreserve, 0.05, 1, 0.7), 4),
    clarityAmount: roundTo(clampFinite(src?.clarityAmount, 0, 1, 0), 4),
    clarityThreshold: roundTo(clampFinite(src?.clarityThreshold, 0, 32, 6), 2),
    grainAmount: roundTo(clampFinite(src?.grainAmount, 0, 1, 0), 4),
    grainSize: roundTo(clampFinite(src?.grainSize, 1, 4, 1.5), 2),
    grainMonochrome: src?.grainMonochrome === undefined ? true : Boolean(src.grainMonochrome),
    grainShadowWeight: roundTo(clampFinite(src?.grainShadowWeight, 0, 1, 0.55), 4),
    seed: sanitizeSeed(src?.seed, 1337),
  });
}

const BYPASS_OFF_CONFIG: DenoiseGrainConfig = sanitizeDenoiseGrainConfig({
  denoiseStrength: 0,
  denoiseEdgePreserve: 0.7,
  clarityAmount: 0,
  clarityThreshold: 6,
  grainAmount: 0,
  grainSize: 1.5,
  grainMonochrome: true,
  grainShadowWeight: 0.55,
  seed: 1337,
});

/** Returns a deeply frozen identity pass-through `DenoiseGrainConfig`. */
export function createBypassDenoiseGrainConfig(): DenoiseGrainConfig {
  return BYPASS_OFF_CONFIG;
}

const CLEAN_LOWLIGHT_DENOISE_PRESET: DenoiseGrainPreset = Object.freeze({
  id: 'clean-lowlight-denoise',
  label: 'Low-Light Clean',
  shortLabel: 'Low-Light Clean',
  description: 'Edge-preserving bilateral denoise for high-ISO footage with gentle micro-clarity and zero added grain.',
  config: sanitizeDenoiseGrainConfig({
    denoiseStrength: 0.72,
    denoiseEdgePreserve: 0.76,
    clarityAmount: 0.22,
    clarityThreshold: 10,
    grainAmount: 0,
    grainSize: 1.5,
    grainMonochrome: true,
    grainShadowWeight: 0.5,
    seed: 1337,
  }),
});

const ORGANIC_35MM_GRAIN_PRESET: DenoiseGrainPreset = Object.freeze({
  id: 'organic-35mm-grain',
  label: '35mm Film Grain',
  shortLabel: '35mm Grain',
  description: 'Subtle monochrome silver-halide 35mm texture weighted to midtones/shadows with crisp micro-clarity.',
  config: sanitizeDenoiseGrainConfig({
    denoiseStrength: 0.12,
    denoiseEdgePreserve: 0.82,
    clarityAmount: 0.28,
    clarityThreshold: 8,
    grainAmount: 0.34,
    grainSize: 1.5,
    grainMonochrome: true,
    grainShadowWeight: 0.68,
    seed: 3500,
  }),
});

const DOCUMENTARY_CRISP_PRESET: DenoiseGrainPreset = Object.freeze({
  id: 'documentary-crisp',
  label: 'Documentary Clarity',
  shortLabel: 'Doc Clarity',
  description: 'Light spatial noise cleanup paired with crisp unsharp-mask edge detail and minimal grain.',
  config: sanitizeDenoiseGrainConfig({
    denoiseStrength: 0.28,
    denoiseEdgePreserve: 0.85,
    clarityAmount: 0.58,
    clarityThreshold: 6,
    grainAmount: 0.08,
    grainSize: 1,
    grainMonochrome: true,
    grainShadowWeight: 0.45,
    seed: 2026,
  }),
});

const BYPASS_OFF_PRESET: DenoiseGrainPreset = Object.freeze({
  id: 'bypass-off',
  label: 'Off / Bypass',
  shortLabel: 'Off',
  description: 'Identity pass-through with denoise, clarity, and film grain completely bypassed.',
  config: BYPASS_OFF_CONFIG,
});

/** Frozen list of 4 curated studio presets for Denoise, Clarity & Film Grain. */
export const DENOISE_GRAIN_PRESETS: readonly DenoiseGrainPreset[] = Object.freeze([
  CLEAN_LOWLIGHT_DENOISE_PRESET,
  ORGANIC_35MM_GRAIN_PRESET,
  DOCUMENTARY_CRISP_PRESET,
  BYPASS_OFF_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID (zero dynamic bracket indexing). */
export const DENOISE_GRAIN_PRESET_MAP: ReadonlyMap<DenoiseGrainPresetId, DenoiseGrainPreset> =
  new Map(DENOISE_GRAIN_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Resolves a denoise/grain preset by ID using `DENOISE_GRAIN_PRESET_MAP`,
 * safely falling back to `'bypass-off'` for unknown, empty, or prototype keys.
 */
export function getDenoiseGrainPreset(id: string | null | undefined): DenoiseGrainPreset {
  if (typeof id !== 'string') {
    return BYPASS_OFF_PRESET;
  }
  return DENOISE_GRAIN_PRESET_MAP.get(id as DenoiseGrainPresetId) ?? BYPASS_OFF_PRESET;
}

/** Deterministic Mulberry32 step returning a float in `[0, 1)`. */
function mulberry32Next(state: number): { nextState: number; value: number } {
  const s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { nextState: s, value: u };
}

/** Deterministic 2D cell hash into a 32-bit state for reproducible multi-pixel film grain. */
function hashGrainCell(gx: number, gy: number, seed: number, channelSalt: number): number {
  let h = (seed ^ channelSalt) | 0;
  h = Math.imul(h ^ (gx + 0x9e3779b9), 0x85ebca6b) | 0;
  h = Math.imul(h ^ (gy + 0xc2b2ae35), 0x27d4eb2d) | 0;
  return h ^ (h >>> 16);
}

/** Triangular zero-mean organic grain sample in `[-1, 1]` via two Mulberry32 draws. */
function sampleOrganicGrain(gx: number, gy: number, seed: number, channelSalt: number): number {
  const s0 = hashGrainCell(gx, gy, seed, channelSalt);
  const d1 = mulberry32Next(s0);
  const d2 = mulberry32Next(d1.nextState);
  return d1.value + d2.value - 1;
}

function isValidFrame(rgba: Uint8ClampedArray | null | undefined, width: number, height: number): boolean {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return false;
  }
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return false;
  }
  return rgba.length >= w * h * 4;
}

function computeLuma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Pure CPU RGBA frame processor executing:
 * 1. Edge-preserving 3×3 bilateral spatial denoise (when `denoiseStrength > 0`),
 * 2. Luma-thresholded unsharp-mask local clarity (when `clarityAmount > 0`),
 * 3. Deterministic Mulberry32 luminance-weighted film grain (when `grainAmount > 0`).
 *
 * Preserves the alpha channel identically and safely handles empty, mismatched,
 * zero-dimension, or non-finite inputs.
 */
export function applyDenoiseAndGrainCpu(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<DenoiseGrainConfig> | null | undefined,
): Uint8ClampedArray {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const out = new Uint8ClampedArray(rgba);
  if (!isValidFrame(rgba, width, height)) {
    return out;
  }

  const cfg = sanitizeDenoiseGrainConfig(config);
  if (cfg.denoiseStrength <= 0 && cfg.clarityAmount <= 0 && cfg.grainAmount <= 0) {
    return out;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const pixelCount = w * h;

  // Working float buffers for RGB precision across stages (alpha always copied verbatim from `rgba`)
  let workR = new Float32Array(pixelCount);
  let workG = new Float32Array(pixelCount);
  let workB = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    workR[p] = rgba[idx];
    workG[p] = rgba[idx + 1];
    workB[p] = rgba[idx + 2];
  }

  // Stage 1: Edge-preserving 3x3 bilateral spatial denoise
  if (cfg.denoiseStrength > 0) {
    const nextR = new Float32Array(pixelCount);
    const nextG = new Float32Array(pixelCount);
    const nextB = new Float32Array(pixelCount);

    // Higher denoiseEdgePreserve -> tighter range sigma -> stricter edge preservation
    const rangeSigma = 12 + (1 - cfg.denoiseEdgePreserve) * 68;
    const invTwoSigmaSq = 1 / (2 * rangeSigma * rangeSigma);
    const strength = cfg.denoiseStrength;

    for (let y = 0; y < h; y += 1) {
      const yPrev = y > 0 ? y - 1 : 0;
      const yNext = y + 1 < h ? y + 1 : h - 1;
      for (let x = 0; x < w; x += 1) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x + 1 < w ? x + 1 : w - 1;
        const cPos = y * w + x;
        const cR = workR[cPos];
        const cG = workG[cPos];
        const cB = workB[cPos];
        const cLuma = computeLuma(cR, cG, cB);

        let sumW = 0;
        let accR = 0;
        let accG = 0;
        let accB = 0;

        for (let ky = -1; ky <= 1; ky += 1) {
          const ny = ky === -1 ? yPrev : ky === 1 ? yNext : y;
          const rowOffset = ny * w;
          for (let kx = -1; kx <= 1; kx += 1) {
            const nx = kx === -1 ? xPrev : kx === 1 ? xNext : x;
            const nPos = rowOffset + nx;
            const nR = workR[nPos];
            const nG = workG[nPos];
            const nB = workB[nPos];
            const nLuma = computeLuma(nR, nG, nB);

            const spatialW = kx === 0 && ky === 0 ? 1.0 : kx === 0 || ky === 0 ? 0.6065 : 0.3679;
            const diffL = nLuma - cLuma;
            const rangeW = Math.exp(-(diffL * diffL) * invTwoSigmaSq);
            const weight = spatialW * rangeW;

            sumW += weight;
            accR += nR * weight;
            accG += nG * weight;
            accB += nB * weight;
          }
        }

        const invW = sumW > 1e-8 ? 1 / sumW : 1;
        const filtR = accR * invW;
        const filtG = accG * invW;
        const filtB = accB * invW;

        nextR[cPos] = cR + (filtR - cR) * strength;
        nextG[cPos] = cG + (filtG - cG) * strength;
        nextB[cPos] = cB + (filtB - cB) * strength;
      }
    }

    workR = nextR;
    workG = nextG;
    workB = nextB;
  }

  // Stage 2: Luma-thresholded 3x3 unsharp-mask clarity
  if (cfg.clarityAmount > 0) {
    const nextR = new Float32Array(pixelCount);
    const nextG = new Float32Array(pixelCount);
    const nextB = new Float32Array(pixelCount);
    const amountScale = cfg.clarityAmount * 1.4;
    const threshold = cfg.clarityThreshold;

    for (let y = 0; y < h; y += 1) {
      const yPrev = y > 0 ? y - 1 : 0;
      const yNext = y + 1 < h ? y + 1 : h - 1;
      for (let x = 0; x < w; x += 1) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x + 1 < w ? x + 1 : w - 1;
        const cPos = y * w + x;
        const cR = workR[cPos];
        const cG = workG[cPos];
        const cB = workB[cPos];
        const cLuma = computeLuma(cR, cG, cB);

        // 3x3 Gaussian blur kernel [1,2,1; 2,4,2; 1,2,1] / 16 on luminance
        const tl = yPrev * w + xPrev;
        const tc = yPrev * w + x;
        const tr = yPrev * w + xNext;
        const ml = y * w + xPrev;
        const mr = y * w + xNext;
        const bl = yNext * w + xPrev;
        const bc = yNext * w + x;
        const br = yNext * w + xNext;

        const blurLuma =
          (computeLuma(workR[tl], workG[tl], workB[tl]) +
            2 * computeLuma(workR[tc], workG[tc], workB[tc]) +
            computeLuma(workR[tr], workG[tr], workB[tr]) +
            2 * computeLuma(workR[ml], workG[ml], workB[ml]) +
            4 * cLuma +
            2 * computeLuma(workR[mr], workG[mr], workB[mr]) +
            computeLuma(workR[bl], workG[bl], workB[bl]) +
            2 * computeLuma(workR[bc], workG[bc], workB[bc]) +
            computeLuma(workR[br], workG[br], workB[br])) /
          16;

        const delta = cLuma - blurLuma;
        const absDelta = Math.abs(delta);
        if (absDelta > threshold) {
          const effective = (delta >= 0 ? 1 : -1) * (absDelta - threshold);
          const boost = effective * amountScale;
          nextR[cPos] = cR + boost;
          nextG[cPos] = cG + boost;
          nextB[cPos] = cB + boost;
        } else {
          nextR[cPos] = cR;
          nextG[cPos] = cG;
          nextB[cPos] = cB;
        }
      }
    }

    workR = nextR;
    workG = nextG;
    workB = nextB;
  }

  // Stage 3: Deterministic Mulberry32 luminance-weighted organic film grain
  if (cfg.grainAmount > 0) {
    const cellSize = Math.max(1, Math.round(cfg.grainSize));
    const baseAmp = cfg.grainAmount * 42;
    const shadowW = cfg.grainShadowWeight;
    const seed = cfg.seed;

    for (let y = 0; y < h; y += 1) {
      const gy = Math.floor(y / cellSize);
      const rowOffset = y * w;
      for (let x = 0; x < w; x += 1) {
        const gx = Math.floor(x / cellSize);
        const cPos = rowOffset + x;
        const r = workR[cPos];
        const g = workG[cPos];
        const b = workB[cPos];

        const lumaNorm = Math.max(0, Math.min(1, computeLuma(r, g, b) / 255));
        const midtoneBell = 4 * lumaNorm * (1 - lumaNorm);
        const shadowCurve = 1 - lumaNorm * 0.85;
        const lumaResponse = 0.3 + 0.7 * ((1 - shadowW) * midtoneBell + shadowW * shadowCurve);
        const amp = baseAmp * lumaResponse;

        if (cfg.grainMonochrome) {
          const n = sampleOrganicGrain(gx, gy, seed, 0x11a5b3c7) * amp;
          workR[cPos] = r + n;
          workG[cPos] = g + n;
          workB[cPos] = b + n;
        } else {
          workR[cPos] = r + sampleOrganicGrain(gx, gy, seed, 0x11a5b3c7) * amp;
          workG[cPos] = g + sampleOrganicGrain(gx, gy, seed, 0x52c3d9e1) * amp;
          workB[cPos] = b + sampleOrganicGrain(gx, gy, seed, 0x7f4a7c15) * amp;
        }
      }
    }
  }

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    out[idx] = clampByte(workR[p]);
    out[idx + 1] = clampByte(workG[p]);
    out[idx + 2] = clampByte(workB[p]);
    // Preserve alpha channel identically
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Fast deterministic 3×3 Laplacian high-frequency luma noise estimator.
 * Returns a normalized noise score in `[0, 100]` (`0` on uniform, empty, or invalid frames).
 */
export function estimateNoiseLevel(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  if (!isValidFrame(rgba, width, height)) {
    return 0;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w < 3 || h < 3) {
    return 0;
  }

  let accum = 0;
  let count = 0;

  // Immérkaer-style 3x3 high-pass Laplacian kernel [1,-2,1; -2,4,-2; 1,-2,1]
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const lumaAt = (px: number, py: number): number => {
        const idx = (py * w + px) * 4;
        return computeLuma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      };

      const lap =
        lumaAt(x - 1, y - 1) -
        2 * lumaAt(x, y - 1) +
        lumaAt(x + 1, y - 1) -
        2 * lumaAt(x - 1, y) +
        4 * lumaAt(x, y) -
        2 * lumaAt(x + 1, y) +
        lumaAt(x - 1, y + 1) -
        2 * lumaAt(x, y + 1) +
        lumaAt(x + 1, y + 1);

      accum += Math.abs(lap);
      count += 1;
    }
  }

  if (count === 0) {
    return 0;
  }

  // Normalize average absolute Laplacian (sigma_est = sqrt(pi/2) / 6 * mean(|lap|)) to [0, 100]
  const sigmaEstimate = (accum / count) * 0.2089;
  const scaled = (sigmaEstimate / 45) * 100;
  return roundTo(clampFinite(scaled, 0, 100, 0), 1);
}

/**
 * Formats a concise human-readable readout of the active Denoise, Clarity & Film Grain configuration.
 */
export function summarizeDenoiseGrainConfig(
  config?: Partial<DenoiseGrainConfig> | null,
): string {
  const cfg = sanitizeDenoiseGrainConfig(config);
  const denoisePct = Math.round(cfg.denoiseStrength * 100);
  const clarityPct = Math.round(cfg.clarityAmount * 100);
  const grainPct = Math.round(cfg.grainAmount * 100);

  if (denoisePct === 0 && clarityPct === 0 && grainPct === 0) {
    return 'Bypass (Off) · Denoise 0% · Clarity 0% · Grain 0%';
  }

  const grainDetail =
    grainPct > 0
      ? `Grain ${grainPct}% (${cfg.grainMonochrome ? 'Mono' : 'Color'} ${cfg.grainSize.toFixed(1)}px)`
      : 'Grain Off';

  return `Denoise ${denoisePct}% · Clarity ${clarityPct}% · ${grainDetail}`;
}

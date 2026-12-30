/**
 * Pure pixel analyzers for real-time broadcast video scopes:
 * - RGB + Rec.709 Luma Histogram with crushed blacks & clipped highlights stats
 * - Rec.709 Luma Waveform column intensity matrix
 * - RGB Parade separate R/G/B vertical waveform matrices
 * - Rec.709 Cb/Cr Vectorscope chroma scatter plot + skin-tone line angle metadata
 *
 * Zero runtime dependencies; operates directly on `Uint8ClampedArray` RGBA buffers.
 */

export type VideoScopeMode = 'waveform' | 'parade' | 'histogram' | 'vectorscope';

export interface HistogramResult {
  bins: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  luma: Float32Array;
  crushedBlacksPct: number;
  clippedHighlightsPct: number;
  pixelCount: number;
}

export interface LumaWaveformResult {
  columns: number;
  rows: number;
  /** Row-major normalized 0..1 intensity matrix (`row * columns + col`, row 0 = 0 IRE, row rows-1 = 100 IRE). */
  matrix: Float32Array;
  maxIntensity: number;
}

export interface RgbParadeResult {
  columns: number;
  rows: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
}

export interface VectorscopeResult {
  size: number;
  /** Row-major normalized 0..1 chroma density grid (`y * size + x`, center = neutral gray). */
  grid: Float32Array;
  /** Standard broadcast I-line (skin-tone indicator) angle in degrees. */
  skinToneAngleDeg: number;
  /** Peak chroma magnitude as a percentage of broadcast Rec.709 gamut (0..100). */
  maxSaturationPct: number;
}

export const SKIN_TONE_LINE_ANGLE_DEG = 123;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function normalizeArray(arr: Float32Array): number {
  let maxVal = 0;
  for (let i = 0; i < arr.length; i += 1) {
    if (arr[i] > maxVal) maxVal = arr[i];
  }
  if (maxVal > 0) {
    const inv = 1 / maxVal;
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] *= inv;
    }
  }
  return maxVal;
}

/**
 * Computes normalized R, G, B, and Rec.709 Luma histograms plus crushed-black
 * (`luma <= 4`) and clipped-highlight (`luma >= 251`) percentages.
 */
export function computeHistogram(rgba: Uint8ClampedArray, bins = 256): HistogramResult {
  const safeBins = clampInt(bins, 2, 256);
  const r = new Float32Array(safeBins);
  const g = new Float32Array(safeBins);
  const b = new Float32Array(safeBins);
  const luma = new Float32Array(safeBins);

  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount === 0) {
    return {
      bins: safeBins,
      r,
      g,
      b,
      luma,
      crushedBlacksPct: 0,
      clippedHighlightsPct: 0,
      pixelCount: 0,
    };
  }

  const binScale = (safeBins - 1) / 255;
  let crushed = 0;
  let clipped = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const rv = rgba[i];
    const gv = rgba[i + 1];
    const bv = rgba[i + 2];
    const y = 0.2126 * rv + 0.7152 * gv + 0.0722 * bv;

    r[Math.round(rv * binScale)] += 1;
    g[Math.round(gv * binScale)] += 1;
    b[Math.round(bv * binScale)] += 1;
    luma[Math.round(y * binScale)] += 1;

    if (y <= 4) crushed += 1;
    if (y >= 251) clipped += 1;
  }

  normalizeArray(r);
  normalizeArray(g);
  normalizeArray(b);
  normalizeArray(luma);

  return {
    bins: safeBins,
    r,
    g,
    b,
    luma,
    crushedBlacksPct: Number(((crushed / pixelCount) * 100).toFixed(2)),
    clippedHighlightsPct: Number(((clipped / pixelCount) * 100).toFixed(2)),
    pixelCount,
  };
}

/**
 * Computes a Rec.709 Luma (`0.2126R + 0.7152G + 0.0722B`) column×row waveform matrix.
 */
export function computeLumaWaveform(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  columns = 128,
  rows = 64,
): LumaWaveformResult {
  const safeCols = clampInt(columns, 4, 512);
  const safeRows = clampInt(rows, 4, 256);
  const matrix = new Float32Array(safeCols * safeRows);

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  if (safeW === 0 || safeH === 0 || rgba.length < safeW * safeH * 4) {
    return { columns: safeCols, rows: safeRows, matrix, maxIntensity: 0 };
  }

  const rowMax = safeRows - 1;
  for (let y = 0; y < safeH; y += 1) {
    const rowOffset = y * safeW * 4;
    for (let x = 0; x < safeW; x += 1) {
      const idx = rowOffset + x * 4;
      const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      const col = Math.min(safeCols - 1, Math.floor((x * safeCols) / safeW));
      const row = Math.min(rowMax, Math.max(0, Math.round(luma * rowMax)));
      matrix[row * safeCols + col] += 1;
    }
  }

  const maxIntensity = normalizeArray(matrix);
  return {
    columns: safeCols,
    rows: safeRows,
    matrix,
    maxIntensity,
  };
}

/**
 * Computes separate R, G, and B vertical waveform parade matrices.
 */
export function computeRgbParade(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  columns = 64,
  rows = 64,
): RgbParadeResult {
  const safeCols = clampInt(columns, 4, 256);
  const safeRows = clampInt(rows, 4, 256);
  const r = new Float32Array(safeCols * safeRows);
  const g = new Float32Array(safeCols * safeRows);
  const b = new Float32Array(safeCols * safeRows);

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  if (safeW === 0 || safeH === 0 || rgba.length < safeW * safeH * 4) {
    return { columns: safeCols, rows: safeRows, r, g, b };
  }

  const rowScale = (safeRows - 1) / 255;
  for (let y = 0; y < safeH; y += 1) {
    const rowOffset = y * safeW * 4;
    for (let x = 0; x < safeW; x += 1) {
      const idx = rowOffset + x * 4;
      const col = Math.min(safeCols - 1, Math.floor((x * safeCols) / safeW));
      const rRow = Math.round(rgba[idx] * rowScale);
      const gRow = Math.round(rgba[idx + 1] * rowScale);
      const bRow = Math.round(rgba[idx + 2] * rowScale);
      r[rRow * safeCols + col] += 1;
      g[gRow * safeCols + col] += 1;
      b[bRow * safeCols + col] += 1;
    }
  }

  normalizeArray(r);
  normalizeArray(g);
  normalizeArray(b);

  return {
    columns: safeCols,
    rows: safeRows,
    r,
    g,
    b,
  };
}

/**
 * Computes a Rec.709 `Cb/Cr` chroma scatter vectorscope and skin-tone metadata.
 */
export function computeVectorscope(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  size = 128,
): VectorscopeResult {
  const safeSize = clampInt(size, 16, 512);
  const grid = new Float32Array(safeSize * safeSize);

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  if (safeW === 0 || safeH === 0 || rgba.length < safeW * safeH * 4) {
    return {
      size: safeSize,
      grid,
      skinToneAngleDeg: SKIN_TONE_LINE_ANGLE_DEG,
      maxSaturationPct: 0,
    };
  }

  const maxIdx = safeSize - 1;
  let maxChroma = 0;
  const totalPixels = safeW * safeH;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const r = rgba[i] / 255;
    const g = rgba[i + 1] / 255;
    const b = rgba[i + 2] / 255;

    // Rec.709 Cb & Cr in [-0.5, +0.5]
    const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
    const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;

    const chroma = Math.hypot(cb, cr);
    if (chroma > maxChroma) maxChroma = chroma;

    const gx = Math.min(maxIdx, Math.max(0, Math.round((cb + 0.5) * maxIdx)));
    // Invert Y so +Cr points upward on the broadcast graticule
    const gy = Math.min(maxIdx, Math.max(0, Math.round((0.5 - cr) * maxIdx)));
    grid[gy * safeSize + gx] += 1;
  }

  normalizeArray(grid);

  return {
    size: safeSize,
    grid,
    skinToneAngleDeg: SKIN_TONE_LINE_ANGLE_DEG,
    maxSaturationPct: Number((Math.min(1, maxChroma / 0.5) * 100).toFixed(1)),
  };
}

/**
 * Standards-compliant Adobe `.cube` 3D LUT parser and CPU reference color grader.
 *
 * Zero runtime dependencies. Used both as a deterministic CPU fallback when
 * WebGL2 is unavailable (e.g. headless/jsdom) and as the exact reference for
 * GPU shader parity.
 */

export interface ParsedCubeLut {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Packed RGB float triplets in Adobe .cube order (R fastest, then G, then B). Length = size^3 * 3. */
  data: Float32Array;
}

export interface ColorGradeParams {
  /** 3-way Shadows wheel offset per channel (default [0, 0, 0], typical -0.5..0.5). */
  lift: [number, number, number];
  /** 3-way Midtones wheel gamma per channel (default [1, 1, 1], > 0). */
  gamma: [number, number, number];
  /** 3-way Highlights wheel multiplier per channel (default [1, 1, 1], >= 0). */
  gain: [number, number, number];
  /** Exposure in EV stops (default 0, typical -3..3). */
  exposure: number;
  /** Contrast multiplier around 0.5 mid-gray (default 1, typical 0..2). */
  contrast: number;
  /** Saturation multiplier around Rec.709 luma (default 1, typical 0..2). */
  saturation: number;
  /** White balance warm/cool shift (default 0, typical -1..1). */
  temperature: number;
  /** White balance green/magenta tint shift (default 0, typical -1..1). */
  tint: number;
  /** 3D LUT blend strength 0..1 (default 1). */
  lutIntensity: number;
}

export const DEFAULT_COLOR_GRADE: Readonly<ColorGradeParams> = {
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  exposure: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  lutIntensity: 1,
};

export const MIN_LUT_3D_SIZE = 2;
export const MAX_LUT_3D_SIZE = 65;

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizeTriplet(
  input: readonly number[] | undefined,
  fallback: readonly [number, number, number],
): [number, number, number] {
  if (!input || input.length < 3) {
    return [fallback[0], fallback[1], fallback[2]];
  }
  return [
    finiteOr(input[0], fallback[0]),
    finiteOr(input[1], fallback[1]),
    finiteOr(input[2], fallback[2]),
  ];
}

export function normalizeColorGrade(grade?: Partial<ColorGradeParams> | null): ColorGradeParams {
  if (!grade) {
    return {
      lift: [...DEFAULT_COLOR_GRADE.lift],
      gamma: [...DEFAULT_COLOR_GRADE.gamma],
      gain: [...DEFAULT_COLOR_GRADE.gain],
      exposure: DEFAULT_COLOR_GRADE.exposure,
      contrast: DEFAULT_COLOR_GRADE.contrast,
      saturation: DEFAULT_COLOR_GRADE.saturation,
      temperature: DEFAULT_COLOR_GRADE.temperature,
      tint: DEFAULT_COLOR_GRADE.tint,
      lutIntensity: DEFAULT_COLOR_GRADE.lutIntensity,
    };
  }
  const rawGamma = normalizeTriplet(grade.gamma, DEFAULT_COLOR_GRADE.gamma);
  const rawGain = normalizeTriplet(grade.gain, DEFAULT_COLOR_GRADE.gain);
  return {
    lift: normalizeTriplet(grade.lift, DEFAULT_COLOR_GRADE.lift),
    gamma: [
      Math.max(0.05, rawGamma[0]),
      Math.max(0.05, rawGamma[1]),
      Math.max(0.05, rawGamma[2]),
    ],
    gain: [
      Math.max(0, rawGain[0]),
      Math.max(0, rawGain[1]),
      Math.max(0, rawGain[2]),
    ],
    exposure: finiteOr(grade.exposure, DEFAULT_COLOR_GRADE.exposure),
    contrast: Math.max(0, finiteOr(grade.contrast, DEFAULT_COLOR_GRADE.contrast)),
    saturation: Math.max(0, finiteOr(grade.saturation, DEFAULT_COLOR_GRADE.saturation)),
    temperature: finiteOr(grade.temperature, DEFAULT_COLOR_GRADE.temperature),
    tint: finiteOr(grade.tint, DEFAULT_COLOR_GRADE.tint),
    lutIntensity: clamp01(finiteOr(grade.lutIntensity, DEFAULT_COLOR_GRADE.lutIntensity)),
  };
}

function parseTripletTokens(tokens: string[], lineNumber: number, label: string): [number, number, number] {
  if (tokens.length !== 3) {
    throw new Error(`Invalid ${label} at line ${lineNumber}: expected 3 numeric values, got ${tokens.length}`);
  }
  const r = Number(tokens[0]);
  const g = Number(tokens[1]);
  const b = Number(tokens[2]);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    throw new Error(`Invalid ${label} at line ${lineNumber}: values must be finite numbers`);
  }
  return [r, g, b];
}

/**
 * Parses an Adobe `.cube` 3D LUT file with strict bounds and count validation.
 */
export function parseCubeLut(text: string): ParsedCubeLut {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Empty .cube LUT input');
  }

  let title = 'Untitled LUT';
  let size: number | null = null;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const commentIdx = rawLine.indexOf('#');
    const cleanLine = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (cleanLine.length === 0) continue;

    const firstSpace = cleanLine.search(/\s/);
    const keyword = (firstSpace === -1 ? cleanLine : cleanLine.slice(0, firstSpace)).toUpperCase();

    if (keyword === 'TITLE') {
      const rest = firstSpace === -1 ? '' : cleanLine.slice(firstSpace).trim();
      if (rest.startsWith('"') && rest.endsWith('"') && rest.length >= 2) {
        title = rest.slice(1, -1).trim() || 'Untitled LUT';
      } else if (rest.length > 0) {
        title = rest;
      }
      continue;
    }

    if (keyword === 'LUT_1D_SIZE') {
      throw new Error(`Unsupported LUT_1D_SIZE at line ${lineNumber}: only 3D .cube LUTs (LUT_3D_SIZE) are supported`);
    }

    if (keyword === 'LUT_3D_SIZE') {
      if (size !== null) {
        throw new Error(`Duplicate LUT_3D_SIZE declaration at line ${lineNumber}`);
      }
      const tokens = cleanLine.split(/\s+/);
      if (tokens.length !== 2) {
        throw new Error(`Malformed LUT_3D_SIZE at line ${lineNumber}`);
      }
      const parsedSize = Number(tokens[1]);
      if (
        !Number.isInteger(parsedSize) ||
        parsedSize < MIN_LUT_3D_SIZE ||
        parsedSize > MAX_LUT_3D_SIZE
      ) {
        throw new Error(
          `LUT_3D_SIZE out of bounds at line ${lineNumber}: expected integer ${MIN_LUT_3D_SIZE}..${MAX_LUT_3D_SIZE}, got ${tokens[1]}`,
        );
      }
      size = parsedSize;
      continue;
    }

    if (keyword === 'DOMAIN_MIN') {
      const tokens = cleanLine.split(/\s+/).slice(1);
      domainMin = parseTripletTokens(tokens, lineNumber, 'DOMAIN_MIN');
      continue;
    }

    if (keyword === 'DOMAIN_MAX') {
      const tokens = cleanLine.split(/\s+/).slice(1);
      domainMax = parseTripletTokens(tokens, lineNumber, 'DOMAIN_MAX');
      continue;
    }

    // Data triplet row
    const tokens = cleanLine.split(/\s+/);
    const [r, g, b] = parseTripletTokens(tokens, lineNumber, 'RGB triplet');
    values.push(r, g, b);
  }

  if (size === null) {
    throw new Error('Missing required LUT_3D_SIZE header in .cube file');
  }

  for (let ch = 0; ch < 3; ch += 1) {
    if (domainMax[ch] <= domainMin[ch]) {
      throw new Error(
        `Invalid LUT domain: DOMAIN_MAX[${ch}] (${domainMax[ch]}) must be greater than DOMAIN_MIN[${ch}] (${domainMin[ch]})`,
      );
    }
  }

  const expectedTriplets = size * size * size;
  const actualTriplets = values.length / 3;
  if (actualTriplets !== expectedTriplets) {
    throw new Error(
      `LUT_3D_SIZE ${size} requires exactly ${expectedTriplets} RGB triplets, but found ${actualTriplets}`,
    );
  }

  return {
    title,
    size,
    domainMin,
    domainMax,
    data: Float32Array.from(values),
  };
}

/**
 * Trilinear 3D LUT lookup in Adobe `.cube` memory order (R fastest, then G, then B).
 */
export function sampleCubeLutTrilinear(
  lut: ParsedCubeLut,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const { size, domainMin, domainMax, data } = lut;
  const nr = clamp01((r - domainMin[0]) / (domainMax[0] - domainMin[0]));
  const ng = clamp01((g - domainMin[1]) / (domainMax[1] - domainMin[1]));
  const nb = clamp01((b - domainMin[2]) / (domainMax[2] - domainMin[2]));

  const maxIdx = size - 1;
  const rf = nr * maxIdx;
  const gf = ng * maxIdx;
  const bf = nb * maxIdx;

  const r0 = Math.floor(rf);
  const g0 = Math.floor(gf);
  const b0 = Math.floor(bf);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const dr = rf - r0;
  const dg = gf - g0;
  const db = bf - b0;

  const strideG = size;
  const strideB = size * size;

  const idx000 = (b0 * strideB + g0 * strideG + r0) * 3;
  const idx100 = (b0 * strideB + g0 * strideG + r1) * 3;
  const idx010 = (b0 * strideB + g1 * strideG + r0) * 3;
  const idx110 = (b0 * strideB + g1 * strideG + r1) * 3;
  const idx001 = (b1 * strideB + g0 * strideG + r0) * 3;
  const idx101 = (b1 * strideB + g0 * strideG + r1) * 3;
  const idx011 = (b1 * strideB + g1 * strideG + r0) * 3;
  const idx111 = (b1 * strideB + g1 * strideG + r1) * 3;

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c += 1) {
    const c00 = data[idx000 + c] * (1 - dr) + data[idx100 + c] * dr;
    const c10 = data[idx010 + c] * (1 - dr) + data[idx110 + c] * dr;
    const c01 = data[idx001 + c] * (1 - dr) + data[idx101 + c] * dr;
    const c11 = data[idx011 + c] * (1 - dr) + data[idx111 + c] * dr;

    const c0 = c00 * (1 - dg) + c10 * dg;
    const c1 = c01 * (1 - dg) + c11 * dg;
    out[c] = clamp01(c0 * (1 - db) + c1 * db);
  }
  return out;
}

/**
 * Applies 3-way Lift/Gamma/Gain color wheels, exposure, contrast, saturation,
 * temperature/tint, and an optional trilinear 3D LUT to an RGBA buffer on CPU.
 * Returns a new `Uint8ClampedArray` without mutating the input buffer.
 */
export function applyColorGradeCpu(
  rgba: Uint8ClampedArray,
  grade?: Partial<ColorGradeParams> | null,
  lut?: ParsedCubeLut | null,
): Uint8ClampedArray {
  const g = normalizeColorGrade(grade);
  const out = new Uint8ClampedArray(rgba.length);
  const exposureMult = Math.pow(2, g.exposure);
  const invGammaR = 1 / g.gamma[0];
  const invGammaG = 1 / g.gamma[1];
  const invGammaB = 1 / g.gamma[2];
  const tempShift = g.temperature * 0.1;
  const tintShift = g.tint * 0.1;
  const hasLut = Boolean(lut && g.lutIntensity > 0);
  const lutBlend = g.lutIntensity;

  const pixelEnd = rgba.length - (rgba.length % 4);
  for (let i = 0; i < pixelEnd; i += 4) {
    let r = (rgba[i] / 255) * exposureMult + tempShift;
    let gr = (rgba[i + 1] / 255) * exposureMult + tintShift;
    let b = (rgba[i + 2] / 255) * exposureMult - tempShift;

    // 3-way Lift / Gain / Gamma
    r = Math.pow(Math.max(0, r * g.gain[0] + g.lift[0]), invGammaR);
    gr = Math.pow(Math.max(0, gr * g.gain[1] + g.lift[1]), invGammaG);
    b = Math.pow(Math.max(0, b * g.gain[2] + g.lift[2]), invGammaB);

    // Contrast around 0.5 mid-gray
    r = (r - 0.5) * g.contrast + 0.5;
    gr = (gr - 0.5) * g.contrast + 0.5;
    b = (b - 0.5) * g.contrast + 0.5;

    // Saturation around Rec.709 luma
    const luma = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    r = clamp01(luma + (r - luma) * g.saturation);
    gr = clamp01(luma + (gr - luma) * g.saturation);
    b = clamp01(luma + (b - luma) * g.saturation);

    // Optional trilinear 3D LUT lookup
    if (hasLut && lut) {
      const [lr, lg, lb] = sampleCubeLutTrilinear(lut, r, gr, b);
      r = r + (lr - r) * lutBlend;
      gr = gr + (lg - gr) * lutBlend;
      b = b + (lb - b) * lutBlend;
    }

    out[i] = Math.round(clamp01(r) * 255);
    out[i + 1] = Math.round(clamp01(gr) * 255);
    out[i + 2] = Math.round(clamp01(b) * 255);
    out[i + 3] = rgba[i + 3];
  }

  return out;
}

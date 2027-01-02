/**
 * Pro-NLE Phase 94: Pure Zero-Dependency Video 3D LUT (.cube) Parser &
 * Tetrahedral / Trilinear Color-Space Transform Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero `Math.random()`, zero dynamic plain-object indexing,
 *   zero backtracking regexes.
 * - Safe bounded `.cube` parser with hard byte/line/size ceilings (`LUT_3D_SIZE` 2..33) to
 *   prevent DoS on untrusted or malformed LUT files.
 * - Deeply frozen (`Object.freeze`) configs, presets, and telemetry records.
 * - `switch`-validated built-in analytical 3D LUT modes (`kodak-2383-d65`, `fuji-3513-print`,
 *   `alexa-logc-rec709`, `noir-silver-cube`) and prototype-safe `ReadonlyMap` preset lookup
 *   returning `null` for unknown or prototype keys (`__proto__`, `constructor`, `toString`).
 * - Strict `Number.isFinite` clamping via `sanitizeVideoCubeLutTransformConfig`.
 * - Pure tetrahedral (6-tetrahedra barycentric) and trilinear 3D lattice interpolation,
 *   highlight roll-off, shadow lift, Rec.709 saturation, dry/wet mix, verbatim alpha
 *   preservation, and exact bit-identical non-mutating bypass when
 *   `!enabled || intensity === 0 || mix === 0`.
 */

export type VideoCubeLutMode =
  | 'kodak-2383-d65'
  | 'fuji-3513-print'
  | 'alexa-logc-rec709'
  | 'noir-silver-cube';

export type VideoCubeLutInterpolation = 'tetrahedral' | 'trilinear';

export type VideoCubeLutTransformPresetId =
  | 'cinema-2383-print'
  | 'fuji-emerald-film'
  | 'logc-neutral-rec709'
  | 'silver-noir-contrast';

export type VideoCubeLutGamutGuardStatus =
  | 'safe'
  | 'highlight-watch'
  | 'shadow-watch'
  | 'clipping-risk';

export interface VideoCubeLutTransformConfig {
  readonly enabled: boolean;
  readonly mode: VideoCubeLutMode;
  readonly interpolation: VideoCubeLutInterpolation;
  /** 3D LUT application intensity (0..100%). */
  readonly intensity: number;
  /** Soft-knee highlight roll-off compression (0..100%). */
  readonly highlightRolloff: number;
  /** Shadow floor lift/crush adjustment (-50..50). */
  readonly shadowLift: number;
  /** Post-LUT Rec.709 saturation multiplier percentage (0..200%; 100 = neutral). */
  readonly saturation: number;
  /** Overall dry/wet mix percentage (0..100%). */
  readonly mix: number;
}

export interface VideoCubeLutTransformPreset {
  readonly id: VideoCubeLutTransformPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoCubeLutTransformConfig;
}

export interface ParsedCubeLut3d {
  readonly title: string;
  readonly size: number;
  readonly domainMin: readonly [number, number, number];
  readonly domainMax: readonly [number, number, number];
  /** Flattened RGB lattice in `.cube` order: index = ((b * size + g) * size + r) * 3. */
  readonly table: Float32Array;
}

export type CubeLutParseResult =
  | { readonly ok: true; readonly lut: ParsedCubeLut3d }
  | { readonly ok: false; readonly error: string };

export interface VideoCubeLutTelemetry {
  readonly lutSize: number;
  readonly interpolation: VideoCubeLutInterpolation;
  /** Mean Rec.709 luminance delta (processed - source) in 0..255 luma units. */
  readonly meanLumaDelta: number;
  /** Mean RGB chroma span delta percentage ((processed - source) * 100). */
  readonly meanChromaDeltaPct: number;
  /** Percentage of pixels near upper gamut ceiling (any channel >= 254, 0..100%). */
  readonly gamutClippedPct: number;
  /** Percentage of processed pixels near clipped white (luma >= 251/255, 0..100%). */
  readonly clippedHighlightPct: number;
  /** Percentage of processed pixels near crushed black (luma <= 4/255, 0..100%). */
  readonly crushedShadowPct: number;
  readonly gamutGuardStatus: VideoCubeLutGamutGuardStatus;
}

export const CUBE_LUT_MIN_SIZE = 2;
export const CUBE_LUT_MAX_SIZE = 33;
export const CUBE_LUT_DEFAULT_ANALYTICAL_SIZE = 17;
export const CUBE_LUT_MAX_TEXT_BYTES = 2_000_000;
export const CUBE_LUT_MAX_LINES = 42_000;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clamp01(value: number): number {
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
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function rec709Luma01(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function rgbChromaSpan01(r: number, g: number, b: number): number {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC - minC;
}

export function sanitizeVideoCubeLutMode(value: unknown): VideoCubeLutMode {
  switch (value) {
    case 'kodak-2383-d65':
    case 'fuji-3513-print':
    case 'alexa-logc-rec709':
    case 'noir-silver-cube':
      return value;
    default:
      return 'kodak-2383-d65';
  }
}

export function sanitizeVideoCubeLutInterpolation(value: unknown): VideoCubeLutInterpolation {
  switch (value) {
    case 'tetrahedral':
    case 'trilinear':
      return value;
    default:
      return 'tetrahedral';
  }
}

export function getVideoCubeLutModeLabel(mode: VideoCubeLutMode): string {
  switch (mode) {
    case 'kodak-2383-d65':
      return 'Kodak 2383 D65';
    case 'fuji-3513-print':
      return 'Fuji 3513 Print';
    case 'alexa-logc-rec709':
      return 'Alexa LogC → Rec.709';
    case 'noir-silver-cube':
      return 'Noir Silver Cube';
  }
}

export function createBypassVideoCubeLutTransformConfig(): VideoCubeLutTransformConfig {
  return Object.freeze({
    enabled: false,
    mode: 'kodak-2383-d65',
    interpolation: 'tetrahedral',
    intensity: 0,
    highlightRolloff: 0,
    shadowLift: 0,
    saturation: 100,
    mix: 0,
  });
}

export function sanitizeVideoCubeLutTransformConfig(
  input?: Partial<VideoCubeLutTransformConfig> | null,
): VideoCubeLutTransformConfig {
  const bypass = createBypassVideoCubeLutTransformConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: sanitizeVideoCubeLutMode(input.mode),
    interpolation: sanitizeVideoCubeLutInterpolation(input.interpolation),
    intensity: roundTo(clampFinite(input.intensity, bypass.intensity, 0, 100), 1),
    highlightRolloff: roundTo(
      clampFinite(input.highlightRolloff, bypass.highlightRolloff, 0, 100),
      1,
    ),
    shadowLift: roundTo(clampFinite(input.shadowLift, bypass.shadowLift, -50, 50), 1),
    saturation: roundTo(clampFinite(input.saturation, bypass.saturation, 0, 200), 1),
    mix: roundTo(clampFinite(input.mix, bypass.mix, 0, 100), 1),
  });
}

export const VIDEO_CUBE_LUT_TRANSFORM_PRESETS: ReadonlyArray<VideoCubeLutTransformPreset> =
  Object.freeze([
    Object.freeze({
      id: 'cinema-2383-print',
      label: 'Cinema 2383 Print',
      description:
        'Kodak 2383 D65 theatrical print-film curve with cool teal shadows, warm skin midtones, and tetrahedral interpolation.',
      config: sanitizeVideoCubeLutTransformConfig({
        enabled: true,
        mode: 'kodak-2383-d65',
        interpolation: 'tetrahedral',
        intensity: 88,
        highlightRolloff: 32,
        shadowLift: -4,
        saturation: 108,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'fuji-emerald-film',
      label: 'Fuji Emerald Film',
      description:
        'Fuji 3513 print stock with deep emerald shadows, luminous highlight roll-off, and rich foliage separation.',
      config: sanitizeVideoCubeLutTransformConfig({
        enabled: true,
        mode: 'fuji-3513-print',
        interpolation: 'tetrahedral',
        intensity: 82,
        highlightRolloff: 26,
        shadowLift: 2,
        saturation: 114,
        mix: 88,
      }),
    }),
    Object.freeze({
      id: 'logc-neutral-rec709',
      label: 'LogC Neutral Rec.709',
      description:
        'Broadcast-accurate ARRI LogC3 to Rec.709 tone-mapping transform with clean neutral white balance and soft highlight knee.',
      config: sanitizeVideoCubeLutTransformConfig({
        enabled: true,
        mode: 'alexa-logc-rec709',
        interpolation: 'tetrahedral',
        intensity: 100,
        highlightRolloff: 40,
        shadowLift: 0,
        saturation: 102,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'silver-noir-contrast',
      label: 'Silver Noir Contrast',
      description:
        'High-contrast monochrome silver-halide 3D LUT with deep blacks, crisp midtone separation, and trilinear smoothness.',
      config: sanitizeVideoCubeLutTransformConfig({
        enabled: true,
        mode: 'noir-silver-cube',
        interpolation: 'trilinear',
        intensity: 95,
        highlightRolloff: 22,
        shadowLift: -10,
        saturation: 18,
        mix: 96,
      }),
    }),
  ]);

export const VIDEO_CUBE_LUT_TRANSFORM_PRESET_MAP: ReadonlyMap<
  string,
  VideoCubeLutTransformPreset
> = new Map(VIDEO_CUBE_LUT_TRANSFORM_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoCubeLutTransformPresetById(
  id: string,
): VideoCubeLutTransformPreset | null {
  if (typeof id !== 'string') {
    return null;
  }
  return VIDEO_CUBE_LUT_TRANSFORM_PRESET_MAP.get(id) ?? null;
}

function splitWhitespaceTokens(line: string): string[] {
  const tokens: string[] = [];
  let tokenStart = -1;
  for (let i = 0; i < line.length; i += 1) {
    const code = line.charCodeAt(i);
    const isSpace = code === 32 || code === 9 || code === 13;
    if (isSpace) {
      if (tokenStart !== -1) {
        tokens.push(line.slice(tokenStart, i));
        tokenStart = -1;
      }
    } else if (tokenStart === -1) {
      tokenStart = i;
    }
  }
  if (tokenStart !== -1) {
    tokens.push(line.slice(tokenStart));
  }
  return tokens;
}

function parseFiniteTriplet(tokens: ReadonlyArray<string>, offset: number): [number, number, number] | null {
  if (tokens.length !== offset + 3) {
    return null;
  }
  const a = Number(tokens[offset]);
  const b = Number(tokens[offset + 1]);
  const c = Number(tokens[offset + 2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return null;
  }
  return [a, b, c];
}

/**
 * Safely parses an Adobe/Resolve `.cube` 3D LUT text payload with strict DoS bounds.
 * Supports `TITLE`, `LUT_3D_SIZE` (2..33), `DOMAIN_MIN`, `DOMAIN_MAX`, and `#` comments.
 */
export function parseCubeLutText(text: unknown): CubeLutParseResult {
  if (typeof text !== 'string') {
    return Object.freeze({ ok: false, error: 'LUT payload must be a string.' });
  }
  if (text.length === 0) {
    return Object.freeze({ ok: false, error: 'LUT payload is empty.' });
  }
  if (text.length > CUBE_LUT_MAX_TEXT_BYTES) {
    return Object.freeze({
      ok: false,
      error: `LUT payload exceeds maximum allowed size (${CUBE_LUT_MAX_TEXT_BYTES} bytes).`,
    });
  }

  const lines = text.split('\n');
  if (lines.length > CUBE_LUT_MAX_LINES) {
    return Object.freeze({
      ok: false,
      error: `LUT payload exceeds maximum allowed line count (${CUBE_LUT_MAX_LINES} lines).`,
    });
  }

  let title = 'Custom 3D LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  let table: Float32Array | null = null;
  let dataCount = 0;
  let expectedEntries = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const rawLine = lines[lineIdx];
    const commentIdx = rawLine.indexOf('#');
    const cleanLine = (commentIdx === -1 ? rawLine : rawLine.slice(0, commentIdx)).trim();
    if (cleanLine.length === 0) {
      continue;
    }

    const tokens = splitWhitespaceTokens(cleanLine);
    if (tokens.length === 0) {
      continue;
    }

    const keyword = tokens[0];
    if (keyword === 'TITLE') {
      const rest = cleanLine.slice(5).trim();
      const unquoted =
        rest.length >= 2 && rest.startsWith('"') && rest.endsWith('"')
          ? rest.slice(1, -1).trim()
          : rest;
      if (unquoted.length > 0) {
        title = unquoted.slice(0, 120);
      }
      continue;
    }

    if (keyword === 'LUT_1D_SIZE') {
      return Object.freeze({
        ok: false,
        error: '1D LUTs (LUT_1D_SIZE) are not supported; provide a 3D LUT (LUT_3D_SIZE).',
      });
    }

    if (keyword === 'LUT_3D_SIZE') {
      if (tokens.length !== 2) {
        return Object.freeze({ ok: false, error: 'Invalid LUT_3D_SIZE directive.' });
      }
      const parsedSize = Number(tokens[1]);
      if (
        !Number.isInteger(parsedSize) ||
        parsedSize < CUBE_LUT_MIN_SIZE ||
        parsedSize > CUBE_LUT_MAX_SIZE
      ) {
        return Object.freeze({
          ok: false,
          error: `LUT_3D_SIZE must be an integer between ${CUBE_LUT_MIN_SIZE} and ${CUBE_LUT_MAX_SIZE}.`,
        });
      }
      if (size !== 0) {
        return Object.freeze({ ok: false, error: 'Duplicate LUT_3D_SIZE directive.' });
      }
      size = parsedSize;
      expectedEntries = size * size * size;
      table = new Float32Array(expectedEntries * 3);
      continue;
    }

    if (keyword === 'DOMAIN_MIN') {
      const triplet = parseFiniteTriplet(tokens, 1);
      if (!triplet) {
        return Object.freeze({ ok: false, error: 'Invalid DOMAIN_MIN directive.' });
      }
      domainMin = triplet;
      continue;
    }

    if (keyword === 'DOMAIN_MAX') {
      const triplet = parseFiniteTriplet(tokens, 1);
      if (!triplet) {
        return Object.freeze({ ok: false, error: 'Invalid DOMAIN_MAX directive.' });
      }
      domainMax = triplet;
      continue;
    }

    const rgb = parseFiniteTriplet(tokens, 0);
    if (!rgb) {
      return Object.freeze({
        ok: false,
        error: `Malformed .cube line ${lineIdx + 1}.`,
      });
    }

    if (!table || size === 0) {
      return Object.freeze({
        ok: false,
        error: 'LUT data entries encountered before LUT_3D_SIZE directive.',
      });
    }

    if (dataCount >= expectedEntries) {
      return Object.freeze({
        ok: false,
        error: `Too many LUT entries: expected ${expectedEntries} for size ${size}.`,
      });
    }

    const base = dataCount * 3;
    table[base] = clamp01(rgb[0]);
    table[base + 1] = clamp01(rgb[1]);
    table[base + 2] = clamp01(rgb[2]);
    dataCount += 1;
  }

  if (!table || size === 0) {
    return Object.freeze({ ok: false, error: 'Missing LUT_3D_SIZE directive.' });
  }

  if (
    domainMax[0] <= domainMin[0] ||
    domainMax[1] <= domainMin[1] ||
    domainMax[2] <= domainMin[2]
  ) {
    return Object.freeze({
      ok: false,
      error: 'Invalid LUT domain: DOMAIN_MAX must be strictly greater than DOMAIN_MIN.',
    });
  }

  if (dataCount !== expectedEntries) {
    return Object.freeze({
      ok: false,
      error: `Incomplete LUT data: expected ${expectedEntries} entries, got ${dataCount}.`,
    });
  }

  const lut: ParsedCubeLut3d = Object.freeze({
    title,
    size,
    domainMin: Object.freeze([domainMin[0], domainMin[1], domainMin[2]] as const),
    domainMax: Object.freeze([domainMax[0], domainMax[1], domainMax[2]] as const),
    table,
  });

  return Object.freeze({ ok: true, lut });
}

function filmicSCurve(x: number, contrast: number, toe: number, shoulder: number): number {
  const c = clamp01(x);
  const centered = (c - 0.5) * contrast + 0.5;
  const smooth = c * c * (3 - 2 * c);
  const curved = centered * (1 - toe * 0.25) + smooth * (toe * 0.25);
  const rolled = curved / (1 + shoulder * 0.25 * Math.max(0, curved - 0.55));
  return clamp01(rolled);
}

function evaluateAnalyticalColorSpace(
  mode: VideoCubeLutMode,
  r: number,
  g: number,
  b: number,
): readonly [number, number, number] {
  const luma = rec709Luma01(r, g, b);
  const shadowWeight = clamp01(1 - luma * 1.8);
  const highlightWeight = clamp01((luma - 0.45) * 1.8);

  switch (mode) {
    case 'kodak-2383-d65': {
      // Classic 2383 print film: subtle teal toe, warm golden highlights, punchy S-curve
      const sr = filmicSCurve(r, 1.12, 0.35, 0.42);
      const sg = filmicSCurve(g, 1.1, 0.32, 0.38);
      const sb = filmicSCurve(b, 1.08, 0.3, 0.45);
      const outR = clamp01(sr - shadowWeight * 0.035 + highlightWeight * 0.042);
      const outG = clamp01(sg + shadowWeight * 0.012 + highlightWeight * 0.018);
      const outB = clamp01(sb + shadowWeight * 0.048 - highlightWeight * 0.038);
      return [outR, outG, outB];
    }
    case 'fuji-3513-print': {
      // Fuji 3513 print: cool emerald shadows, crisp magenta-balanced midtones, soft creamy whites
      const sr = filmicSCurve(r, 1.08, 0.28, 0.36);
      const sg = filmicSCurve(g, 1.12, 0.3, 0.32);
      const sb = filmicSCurve(b, 1.09, 0.28, 0.38);
      const outR = clamp01(sr - shadowWeight * 0.042 + highlightWeight * 0.025);
      const outG = clamp01(sg + shadowWeight * 0.044 + highlightWeight * 0.012);
      const outB = clamp01(sb + shadowWeight * 0.026 - highlightWeight * 0.024);
      return [outR, outG, outB];
    }
    case 'alexa-logc-rec709': {
      // ARRI LogC3-inspired expansion to Rec.709 with smooth highlight shoulder
      const decodeChannel = (c: number): number => {
        const linear = c > 0.1496582 ? (Math.pow(10, (c - 0.385537) / 0.2471896) - 0.052272) / 5.555556 : (c - 0.092809) / 5.367655;
        const clampedLin = Math.max(0, linear);
        // Tone-map linear scene light into display Rec.709 via smooth Reinhard-like shoulder
        const mapped = clampedLin / (clampedLin + 0.52);
        return clamp01(Math.pow(mapped, 1 / 2.2) * 1.14);
      };
      const dr = decodeChannel(r);
      const dg = decodeChannel(g);
      const db = decodeChannel(b);
      // Slight matrix saturation restoration
      const mLuma = rec709Luma01(dr, dg, db);
      const satBoost = 1.08;
      return [
        clamp01(mLuma + (dr - mLuma) * satBoost),
        clamp01(mLuma + (dg - mLuma) * satBoost),
        clamp01(mLuma + (db - mLuma) * satBoost),
      ];
    }
    case 'noir-silver-cube': {
      // Red-filtered orthochromatic-inspired silver-halide B&W with subtle selenium shadow tint
      const weightedLuma = clamp01(0.32 * r + 0.58 * g + 0.1 * b);
      const silver = filmicSCurve(weightedLuma, 1.34, 0.5, 0.35);
      const outR = clamp01(silver + shadowWeight * 0.012);
      const outG = clamp01(silver + shadowWeight * 0.004);
      const outB = clamp01(silver + shadowWeight * 0.022 - highlightWeight * 0.01);
      return [outR, outG, outB];
    }
  }
}

const ANALYTICAL_LUT_CACHE = new Map<string, ParsedCubeLut3d>();

/**
 * Generates a deterministic analytical 3D LUT lattice (`size` clamped to 2..33, default 17).
 * Uses standard `.cube` ordering: R fastest, then G, then B.
 */
export function buildAnalytical3dLut(
  mode: VideoCubeLutMode,
  size: number = CUBE_LUT_DEFAULT_ANALYTICAL_SIZE,
): ParsedCubeLut3d {
  const safeMode = sanitizeVideoCubeLutMode(mode);
  const safeSize = Math.round(
    clampFinite(size, CUBE_LUT_DEFAULT_ANALYTICAL_SIZE, CUBE_LUT_MIN_SIZE, CUBE_LUT_MAX_SIZE),
  );
  const cacheKey = `${safeMode}:${safeSize}`;
  const cached = ANALYTICAL_LUT_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }

  const total = safeSize * safeSize * safeSize;
  const table = new Float32Array(total * 3);
  const denom = safeSize - 1;
  let offset = 0;

  for (let bi = 0; bi < safeSize; bi += 1) {
    const b = bi / denom;
    for (let gi = 0; gi < safeSize; gi += 1) {
      const g = gi / denom;
      for (let ri = 0; ri < safeSize; ri += 1) {
        const r = ri / denom;
        const [outR, outG, outB] = evaluateAnalyticalColorSpace(safeMode, r, g, b);
        table[offset] = outR;
        table[offset + 1] = outG;
        table[offset + 2] = outB;
        offset += 3;
      }
    }
  }

  const lut: ParsedCubeLut3d = Object.freeze({
    title: getVideoCubeLutModeLabel(safeMode),
    size: safeSize,
    domainMin: Object.freeze([0, 0, 0] as const),
    domainMax: Object.freeze([1, 1, 1] as const),
    table,
  });

  ANALYTICAL_LUT_CACHE.set(cacheKey, lut);
  return lut;
}

function readLatticeVertex(
  table: Float32Array,
  size: number,
  ri: number,
  gi: number,
  bi: number,
): readonly [number, number, number] {
  const idx = ((bi * size + gi) * size + ri) * 3;
  return [table[idx], table[idx + 1], table[idx + 2]];
}

/**
 * Pure 3D LUT sampler supporting both 6-tetrahedra barycentric (`tetrahedral`)
 * and 8-corner (`trilinear`) interpolation.
 */
export function sampleCubeLut3d(
  lut: ParsedCubeLut3d,
  r01: number,
  g01: number,
  b01: number,
  interpolation: VideoCubeLutInterpolation = 'tetrahedral',
): readonly [number, number, number] {
  const size = lut.size;
  const maxIdx = size - 1;
  const table = lut.table;

  const spanR = lut.domainMax[0] - lut.domainMin[0];
  const spanG = lut.domainMax[1] - lut.domainMin[1];
  const spanB = lut.domainMax[2] - lut.domainMin[2];

  const nr = clamp01(spanR > 0 ? (r01 - lut.domainMin[0]) / spanR : r01);
  const ng = clamp01(spanG > 0 ? (g01 - lut.domainMin[1]) / spanG : g01);
  const nb = clamp01(spanB > 0 ? (b01 - lut.domainMin[2]) / spanB : b01);

  const rx = nr * maxIdx;
  const gx = ng * maxIdx;
  const bx = nb * maxIdx;

  const r0 = Math.min(maxIdx, Math.floor(rx));
  const g0 = Math.min(maxIdx, Math.floor(gx));
  const b0 = Math.min(maxIdx, Math.floor(bx));
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rx - r0;
  const fg = gx - g0;
  const fb = bx - b0;

  if (interpolation === 'trilinear') {
    const c000 = readLatticeVertex(table, size, r0, g0, b0);
    const c100 = readLatticeVertex(table, size, r1, g0, b0);
    const c010 = readLatticeVertex(table, size, r0, g1, b0);
    const c110 = readLatticeVertex(table, size, r1, g1, b0);
    const c001 = readLatticeVertex(table, size, r0, g0, b1);
    const c101 = readLatticeVertex(table, size, r1, g0, b1);
    const c011 = readLatticeVertex(table, size, r0, g1, b1);
    const c111 = readLatticeVertex(table, size, r1, g1, b1);

    const interpChannel = (ch: 0 | 1 | 2): number => {
      const c00 = c000[ch] + (c100[ch] - c000[ch]) * fr;
      const c10 = c010[ch] + (c110[ch] - c010[ch]) * fr;
      const c01 = c001[ch] + (c101[ch] - c001[ch]) * fr;
      const c11 = c011[ch] + (c111[ch] - c011[ch]) * fr;
      const c0 = c00 + (c10 - c00) * fg;
      const c1 = c01 + (c11 - c01) * fg;
      return clamp01(c0 + (c1 - c0) * fb);
    };

    return [interpChannel(0), interpChannel(1), interpChannel(2)];
  }

  // Exact 6-tetrahedra barycentric decomposition of the unit cube
  const c000 = readLatticeVertex(table, size, r0, g0, b0);
  const c111 = readLatticeVertex(table, size, r1, g1, b1);

  let cA: readonly [number, number, number];
  let cB: readonly [number, number, number];
  let wA: number;
  let wB: number;
  let wC: number;

  if (fr >= fg) {
    if (fg >= fb) {
      // T1: fr >= fg >= fb -> c000, c100, c110, c111
      cA = readLatticeVertex(table, size, r1, g0, b0);
      cB = readLatticeVertex(table, size, r1, g1, b0);
      wA = fr - fg;
      wB = fg - fb;
      wC = fb;
    } else if (fr >= fb) {
      // T2: fr >= fb > fg -> c000, c100, c101, c111
      cA = readLatticeVertex(table, size, r1, g0, b0);
      cB = readLatticeVertex(table, size, r1, g0, b1);
      wA = fr - fb;
      wB = fb - fg;
      wC = fg;
    } else {
      // T3: fb > fr >= fg -> c000, c001, c101, c111
      cA = readLatticeVertex(table, size, r0, g0, b1);
      cB = readLatticeVertex(table, size, r1, g0, b1);
      wA = fb - fr;
      wB = fr - fg;
      wC = fg;
    }
  } else {
    if (fb > fg) {
      // T4: fb > fg > fr -> c000, c001, c011, c111
      cA = readLatticeVertex(table, size, r0, g0, b1);
      cB = readLatticeVertex(table, size, r0, g1, b1);
      wA = fb - fg;
      wB = fg - fr;
      wC = fr;
    } else if (fb > fr) {
      // T5: fg >= fb > fr -> c000, c010, c011, c111
      cA = readLatticeVertex(table, size, r0, g1, b0);
      cB = readLatticeVertex(table, size, r0, g1, b1);
      wA = fg - fb;
      wB = fb - fr;
      wC = fr;
    } else {
      // T6: fg > fr >= fb -> c000, c010, c110, c111
      cA = readLatticeVertex(table, size, r0, g1, b0);
      cB = readLatticeVertex(table, size, r1, g1, b0);
      wA = fg - fr;
      wB = fr - fb;
      wC = fb;
    }
  }

  const w0 = 1 - wA - wB - wC;
  return [
    clamp01(w0 * c000[0] + wA * cA[0] + wB * cB[0] + wC * c111[0]),
    clamp01(w0 * c000[1] + wA * cA[1] + wB * cB[1] + wC * c111[1]),
    clamp01(w0 * c000[2] + wA * cA[2] + wB * cB[2] + wC * c111[2]),
  ];
}

function isValidCustomLut(lut?: ParsedCubeLut3d | null): lut is ParsedCubeLut3d {
  if (!lut || typeof lut !== 'object') return false;
  if (
    !Number.isInteger(lut.size) ||
    lut.size < CUBE_LUT_MIN_SIZE ||
    lut.size > CUBE_LUT_MAX_SIZE
  ) {
    return false;
  }
  return lut.table instanceof Float32Array && lut.table.length === lut.size * lut.size * lut.size * 3;
}

function applyHighlightRolloffChannel(c: number, rolloff01: number): number {
  if (rolloff01 <= 0 || c <= 0.65) return c;
  const knee = 0.65;
  const excess = c - knee;
  const compressed = knee + excess / (1 + rolloff01 * 2.2 * excess);
  return clamp01(compressed);
}

/**
 * Pure non-mutating RGBA 3D LUT color-space processor.
 * Preserves alpha verbatim and returns an exact bit-identical copy on bypass
 * (`!enabled || intensity === 0 || mix === 0`).
 */
export function processVideoCubeLutTransformRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoCubeLutTransformConfig>,
  customLut?: ParsedCubeLut3d | null,
): Uint8ClampedArray {
  const safe = sanitizeVideoCubeLutTransformConfig(config);
  const pixelCount = Math.max(0, Math.floor(width) * Math.floor(height));
  const byteLength = Math.min(rgba.length, pixelCount * 4);
  const out = new Uint8ClampedArray(rgba);

  if (!safe.enabled || safe.intensity === 0 || safe.mix === 0 || byteLength === 0) {
    return out;
  }

  const activeLut = isValidCustomLut(customLut)
    ? customLut
    : buildAnalytical3dLut(safe.mode, CUBE_LUT_DEFAULT_ANALYTICAL_SIZE);

  const intensity01 = safe.intensity / 100;
  const rolloff01 = safe.highlightRolloff / 100;
  const shadowLiftNorm = (safe.shadowLift / 50) * 0.14;
  const satMult = safe.saturation / 100;
  const mix01 = safe.mix / 100;

  for (let i = 0; i < byteLength; i += 4) {
    const srcR = rgba[i] / 255;
    const srcG = rgba[i + 1] / 255;
    const srcB = rgba[i + 2] / 255;

    const [lutR, lutG, lutB] = sampleCubeLut3d(
      activeLut,
      srcR,
      srcG,
      srcB,
      safe.interpolation,
    );

    let r = srcR + (lutR - srcR) * intensity01;
    let g = srcG + (lutG - srcG) * intensity01;
    let b = srcB + (lutB - srcB) * intensity01;

    // Shadow lift weighted toward dark tones so highlights stay anchored
    if (shadowLiftNorm !== 0) {
      const luma = rec709Luma01(r, g, b);
      const darkWeight = (1 - luma) * (1 - luma);
      const delta = shadowLiftNorm * darkWeight;
      r = clamp01(r + delta);
      g = clamp01(g + delta);
      b = clamp01(b + delta);
    }

    // Soft-knee highlight roll-off
    if (rolloff01 > 0) {
      r = applyHighlightRolloffChannel(r, rolloff01);
      g = applyHighlightRolloffChannel(g, rolloff01);
      b = applyHighlightRolloffChannel(b, rolloff01);
    }

    // Post-LUT Rec.709 saturation adjustment
    if (satMult !== 1) {
      const luma = rec709Luma01(r, g, b);
      r = clamp01(luma + (r - luma) * satMult);
      g = clamp01(luma + (g - luma) * satMult);
      b = clamp01(luma + (b - luma) * satMult);
    }

    const finalR = srcR + (r - srcR) * mix01;
    const finalG = srcG + (g - srcG) * mix01;
    const finalB = srcB + (b - srcB) * mix01;

    out[i] = clampByte(finalR * 255);
    out[i + 1] = clampByte(finalG * 255);
    out[i + 2] = clampByte(finalB * 255);
    out[i + 3] = rgba[i + 3];
  }

  return out;
}

/**
 * Computes deterministic frame telemetry comparing source and LUT-graded RGBA buffers.
 */
export function analyzeVideoCubeLutTelemetry(
  sourceRgba: Uint8ClampedArray,
  processedRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoCubeLutTransformConfig>,
  customLut?: ParsedCubeLut3d | null,
): VideoCubeLutTelemetry {
  const safe = sanitizeVideoCubeLutTransformConfig(config);
  const lutSize = isValidCustomLut(customLut)
    ? customLut.size
    : CUBE_LUT_DEFAULT_ANALYTICAL_SIZE;
  const pixelCount = Math.min(
    Math.max(0, Math.floor(width) * Math.floor(height)),
    Math.floor(Math.min(sourceRgba.length, processedRgba.length) / 4),
  );

  if (pixelCount === 0) {
    return Object.freeze({
      lutSize,
      interpolation: safe.interpolation,
      meanLumaDelta: 0,
      meanChromaDeltaPct: 0,
      gamutClippedPct: 0,
      clippedHighlightPct: 0,
      crushedShadowPct: 0,
      gamutGuardStatus: 'safe',
    });
  }

  let lumaDeltaSum = 0;
  let chromaDeltaSum = 0;
  let gamutClippedCount = 0;
  let clippedHighlightCount = 0;
  let crushedShadowCount = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const sR = sourceRgba[i] / 255;
    const sG = sourceRgba[i + 1] / 255;
    const sB = sourceRgba[i + 2] / 255;
    const pR = processedRgba[i] / 255;
    const pG = processedRgba[i + 1] / 255;
    const pB = processedRgba[i + 2] / 255;

    const sLuma = rec709Luma01(sR, sG, sB);
    const pLuma = rec709Luma01(pR, pG, pB);
    lumaDeltaSum += (pLuma - sLuma) * 255;

    const sChroma = rgbChromaSpan01(sR, sG, sB);
    const pChroma = rgbChromaSpan01(pR, pG, pB);
    chromaDeltaSum += (pChroma - sChroma) * 100;

    if (processedRgba[i] >= 254 || processedRgba[i + 1] >= 254 || processedRgba[i + 2] >= 254) {
      gamutClippedCount += 1;
    }
    if (pLuma >= 251 / 255) {
      clippedHighlightCount += 1;
    }
    if (pLuma <= 4 / 255) {
      crushedShadowCount += 1;
    }
  }

  const gamutClippedPct = roundTo((gamutClippedCount / pixelCount) * 100, 2);
  const clippedHighlightPct = roundTo((clippedHighlightCount / pixelCount) * 100, 2);
  const crushedShadowPct = roundTo((crushedShadowCount / pixelCount) * 100, 2);

  let gamutGuardStatus: VideoCubeLutGamutGuardStatus = 'safe';
  if (clippedHighlightPct >= 5 && crushedShadowPct >= 5) {
    gamutGuardStatus = 'clipping-risk';
  } else if (clippedHighlightPct >= 5) {
    gamutGuardStatus = 'highlight-watch';
  } else if (crushedShadowPct >= 5) {
    gamutGuardStatus = 'shadow-watch';
  }

  return Object.freeze({
    lutSize,
    interpolation: safe.interpolation,
    meanLumaDelta: roundTo(lumaDeltaSum / pixelCount, 2),
    meanChromaDeltaPct: roundTo(chromaDeltaSum / pixelCount, 2),
    gamutClippedPct,
    clippedHighlightPct,
    crushedShadowPct,
    gamutGuardStatus,
  });
}

function sanitizeFilterLutFilePath(lutFilePath?: string | null): string | null {
  if (typeof lutFilePath !== 'string') return null;
  const trimmed = lutFilePath.trim();
  if (trimmed.length === 0 || trimmed.length > 200) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    const allowed =
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      (ch >= '0' && ch <= '9') ||
      ch === '_' ||
      ch === '-' ||
      ch === '.' ||
      ch === '/';
    if (!allowed) return null;
  }
  if (trimmed.includes('..')) return null;
  return trimmed;
}

/**
 * Builds a deterministic FFmpeg video filtergraph (`lut3d` / `curves` + `eq`, or `'null'` on bypass).
 */
export function buildVideoCubeLutFiltergraph(
  config: Partial<VideoCubeLutTransformConfig>,
  lutFilePath?: string | null,
): string {
  const safe = sanitizeVideoCubeLutTransformConfig(config);
  if (!safe.enabled || safe.intensity === 0 || safe.mix === 0) {
    return 'null';
  }

  const parts: string[] = [];
  const safeFile = sanitizeFilterLutFilePath(lutFilePath);
  const strength = (safe.intensity / 100) * (safe.mix / 100);

  if (safeFile) {
    parts.push(`lut3d=file=${safeFile}:interp=${safe.interpolation}`);
  } else {
    switch (safe.mode) {
      case 'kodak-2383-d65':
        parts.push("curves=r='0/0 0.25/0.22 0.75/0.80 1/1':b='0/0.04 0.5/0.50 1/0.95'");
        break;
      case 'fuji-3513-print':
        parts.push("curves=r='0/0 0.5/0.49 1/0.98':g='0/0.03 0.5/0.53 1/1'");
        break;
      case 'alexa-logc-rec709':
        parts.push("curves=all='0/0 0.18/0.10 0.50/0.54 0.85/0.90 1/1'");
        break;
      case 'noir-silver-cube':
        parts.push("curves=all='0/0 0.25/0.16 0.75/0.84 1/1'");
        break;
    }
  }

  const brightness = roundTo((safe.shadowLift / 50) * 0.12 * strength, 3);
  const contrast = roundTo(1 + (0.14 - (safe.highlightRolloff / 100) * 0.08) * strength, 3);
  const baseSat = safe.mode === 'noir-silver-cube' ? Math.min(safe.saturation, 25) : safe.saturation;
  const sat = roundTo(1 + ((baseSat / 100) - 1) * (safe.mix / 100), 3);

  parts.push(`eq=contrast=${contrast}:brightness=${brightness}:saturation=${sat}`);
  return parts.join(',');
}

/**
 * Human-readable deterministic status summary for UI readouts & aria-live regions.
 */
export function summarizeVideoCubeLutTransformConfig(
  config: Partial<VideoCubeLutTransformConfig>,
): string {
  const safe = sanitizeVideoCubeLutTransformConfig(config);
  if (!safe.enabled || safe.intensity === 0 || safe.mix === 0) {
    return 'Bypass (no 3D LUT transform)';
  }
  const modeLabel = getVideoCubeLutModeLabel(safe.mode);
  const interpLabel = safe.interpolation === 'tetrahedral' ? 'Tetrahedral' : 'Trilinear';
  const liftSign = safe.shadowLift > 0 ? '+' : '';
  return `${modeLabel} · ${interpLabel} · Intensity ${Math.round(safe.intensity)}% · Rolloff ${Math.round(safe.highlightRolloff)}% · Lift ${liftSign}${Math.round(safe.shadowLift)} · Sat ${Math.round(safe.saturation)}% · Mix ${Math.round(safe.mix)}%`;
}

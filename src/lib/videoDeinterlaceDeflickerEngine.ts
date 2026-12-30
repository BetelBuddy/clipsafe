/**
 * Pure, deterministic, zero-dependency, deeply frozen Video De-Interlace,
 * Deflicker & Rolling-Shutter Stabilizer Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Restoration mode and field-order validation use strict typed `switch` statements.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type VideoDeinterlaceDeflickerMode =
  | 'yadif-bob-deinterlace'
  | 'led-mains-deflicker'
  | 'rolling-shutter-deskew'
  | 'archival-tape-restore';

export type VideoFieldOrder = 'tff' | 'bff';

export type VideoDeinterlaceDeflickerPresetId =
  | 'broadcast-1080i-deinterlace'
  | 'led-60hz-deflicker'
  | 'action-pan-deskew'
  | 'vhs-camcorder-restore';

export interface VideoDeinterlaceDeflickerConfig {
  readonly enabled: boolean;
  /** Restoration pipeline mode. */
  readonly mode: VideoDeinterlaceDeflickerMode;
  /** Interlaced field dominance (`'tff'` Top Field First or `'bff'` Bottom Field First). */
  readonly fieldOrder: VideoFieldOrder;
  /** Edge-aware vertical de-interlacing strength percentage (`0..100`). */
  readonly deinterlaceStrength: number;
  /** Horizontal LED/mains banding & exposure deflicker strength percentage (`0..100`). */
  readonly deflickerStrength: number;
  /** Per-row horizontal rolling-shutter shear compensation in pixels (`-40..40`). */
  readonly rollingShutterSkew: number;
  /** Dry/wet blend percentage (`0..100`). */
  readonly mix: number;
}

export interface VideoDeinterlaceDeflickerPreset {
  readonly id: VideoDeinterlaceDeflickerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoDeinterlaceDeflickerConfig>;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundInt(value: number): number {
  const rounded = Math.round(value);
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function normalizeMode(value: unknown): VideoDeinterlaceDeflickerMode {
  switch (value) {
    case 'yadif-bob-deinterlace':
      return 'yadif-bob-deinterlace';
    case 'led-mains-deflicker':
      return 'led-mains-deflicker';
    case 'rolling-shutter-deskew':
      return 'rolling-shutter-deskew';
    case 'archival-tape-restore':
      return 'archival-tape-restore';
    default:
      return 'yadif-bob-deinterlace';
  }
}

function normalizeFieldOrder(value: unknown): VideoFieldOrder {
  switch (value) {
    case 'tff':
      return 'tff';
    case 'bff':
      return 'bff';
    default:
      return 'tff';
  }
}

function getModeLabel(mode: VideoDeinterlaceDeflickerMode): string {
  switch (mode) {
    case 'yadif-bob-deinterlace':
      return 'YADIF De-Interlace';
    case 'led-mains-deflicker':
      return 'LED Deflicker';
    case 'rolling-shutter-deskew':
      return 'Rolling-Shutter Deskew';
    case 'archival-tape-restore':
      return 'Archival Tape Restore';
  }
}

interface ModeScales {
  readonly deinterlaceScale: number;
  readonly deflickerScale: number;
  readonly skewScale: number;
  readonly chromaStabilize: number;
}

const YADIF_MODE_SCALES: Readonly<ModeScales> = Object.freeze({
  deinterlaceScale: 1.0,
  deflickerScale: 0.6,
  skewScale: 0.75,
  chromaStabilize: 0,
});

const LED_DEFLICKER_MODE_SCALES: Readonly<ModeScales> = Object.freeze({
  deinterlaceScale: 0.5,
  deflickerScale: 1.0,
  skewScale: 0.75,
  chromaStabilize: 0,
});

const ROLLING_SHUTTER_MODE_SCALES: Readonly<ModeScales> = Object.freeze({
  deinterlaceScale: 0.5,
  deflickerScale: 0.6,
  skewScale: 1.0,
  chromaStabilize: 0,
});

const ARCHIVAL_TAPE_MODE_SCALES: Readonly<ModeScales> = Object.freeze({
  deinterlaceScale: 0.9,
  deflickerScale: 0.85,
  skewScale: 0.85,
  chromaStabilize: 0.28,
});

function getModeScales(mode: VideoDeinterlaceDeflickerMode): Readonly<ModeScales> {
  switch (mode) {
    case 'led-mains-deflicker':
      return LED_DEFLICKER_MODE_SCALES;
    case 'rolling-shutter-deskew':
      return ROLLING_SHUTTER_MODE_SCALES;
    case 'archival-tape-restore':
      return ARCHIVAL_TAPE_MODE_SCALES;
    case 'yadif-bob-deinterlace':
    default:
      return YADIF_MODE_SCALES;
  }
}

function freezeConfig(
  config: VideoDeinterlaceDeflickerConfig,
): Readonly<VideoDeinterlaceDeflickerConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    fieldOrder: config.fieldOrder,
    deinterlaceStrength: config.deinterlaceStrength,
    deflickerStrength: config.deflickerStrength,
    rollingShutterSkew: config.rollingShutterSkew,
    mix: config.mix,
  });
}

const BYPASS_VIDEO_DEINTERLACE_DEFLICKER_CONFIG: Readonly<VideoDeinterlaceDeflickerConfig> =
  freezeConfig({
    enabled: false,
    mode: 'yadif-bob-deinterlace',
    fieldOrder: 'tff',
    deinterlaceStrength: 0,
    deflickerStrength: 0,
    rollingShutterSkew: 0,
    mix: 0,
  });

/**
 * Returns a deeply frozen clean bypass configuration.
 */
export function createBypassVideoDeinterlaceDeflickerConfig(): Readonly<VideoDeinterlaceDeflickerConfig> {
  return BYPASS_VIDEO_DEINTERLACE_DEFLICKER_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen
 * `VideoDeinterlaceDeflickerConfig`.
 */
export function normalizeVideoDeinterlaceDeflickerConfig(
  input?: Partial<VideoDeinterlaceDeflickerConfig> | null,
): Readonly<VideoDeinterlaceDeflickerConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_VIDEO_DEINTERLACE_DEFLICKER_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    fieldOrder: normalizeFieldOrder(input.fieldOrder),
    deinterlaceStrength: roundInt(clampFinite(input.deinterlaceStrength, 0, 100, 0)),
    deflickerStrength: roundInt(clampFinite(input.deflickerStrength, 0, 100, 0)),
    rollingShutterSkew: roundInt(clampFinite(input.rollingShutterSkew, -40, 40, 0)),
    mix: roundInt(clampFinite(input.mix, 0, 100, 0)),
  });
}

export const VIDEO_DEINTERLACE_DEFLICKER_PRESETS: readonly VideoDeinterlaceDeflickerPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'broadcast-1080i-deinterlace' as const,
      label: '1080i De-Interlace',
      description:
        'Edge-aware YADIF Top-Field-First scanline de-interlacing to remove broadcast 1080i/576i combing artifacts.',
      config: normalizeVideoDeinterlaceDeflickerConfig({
        enabled: true,
        mode: 'yadif-bob-deinterlace',
        fieldOrder: 'tff',
        deinterlaceStrength: 90,
        deflickerStrength: 0,
        rollingShutterSkew: 0,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'led-60hz-deflicker' as const,
      label: 'LED 60Hz Deflicker',
      description:
        'Neutralizes horizontal 50/60Hz LED and fluorescent scanline brightness banding without crushing sky gradients.',
      config: normalizeVideoDeinterlaceDeflickerConfig({
        enabled: true,
        mode: 'led-mains-deflicker',
        fieldOrder: 'tff',
        deinterlaceStrength: 0,
        deflickerStrength: 85,
        rollingShutterSkew: 0,
        mix: 95,
      }),
    }),
    Object.freeze({
      id: 'action-pan-deskew' as const,
      label: 'Action Pan Deskew',
      description:
        'Per-row bilinear horizontal shear compensation to straighten slanted vertical lines from fast CMOS camera pans.',
      config: normalizeVideoDeinterlaceDeflickerConfig({
        enabled: true,
        mode: 'rolling-shutter-deskew',
        fieldOrder: 'tff',
        deinterlaceStrength: 0,
        deflickerStrength: 0,
        rollingShutterSkew: 14,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'vhs-camcorder-restore' as const,
      label: 'VHS Camcorder Restore',
      description:
        'Bottom-Field-First archival tape pipeline combining de-interlacing, flicker leveling, gentle deskew, and chroma-bleed stabilization.',
      config: normalizeVideoDeinterlaceDeflickerConfig({
        enabled: true,
        mode: 'archival-tape-restore',
        fieldOrder: 'bff',
        deinterlaceStrength: 75,
        deflickerStrength: 55,
        rollingShutterSkew: 4,
        mix: 90,
      }),
    }),
  ]);

export const VIDEO_DEINTERLACE_DEFLICKER_PRESET_MAP: ReadonlyMap<
  string,
  VideoDeinterlaceDeflickerPreset
> = new Map<string, VideoDeinterlaceDeflickerPreset>(
  VIDEO_DEINTERLACE_DEFLICKER_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup via `ReadonlyMap.get`, falling back cleanly to the first preset.
 */
export function getVideoDeinterlaceDeflickerPresetById(
  id: string,
): VideoDeinterlaceDeflickerPreset {
  if (typeof id === 'string') {
    const found = VIDEO_DEINTERLACE_DEFLICKER_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return VIDEO_DEINTERLACE_DEFLICKER_PRESETS[0];
}

function isEffectiveBypass(config: Readonly<VideoDeinterlaceDeflickerConfig>): boolean {
  return (
    !config.enabled ||
    config.mix === 0 ||
    (config.deinterlaceStrength === 0 &&
      config.deflickerStrength === 0 &&
      config.rollingShutterSkew === 0)
  );
}

function lumaAt(r: Float32Array, g: Float32Array, b: Float32Array, index: number): number {
  return 0.2126 * r[index] + 0.7152 * g[index] + 0.0722 * b[index];
}

/**
 * Edge-aware YADIF-style vertical de-interlacing pass over float RGB planes.
 * Keeps primary field rows anchored (even rows for TFF, odd rows for BFF)
 * and reconstructs secondary field rows along the minimum-gradient vertical/diagonal edge.
 */
function applyDeinterlacePass(
  rIn: Float32Array,
  gIn: Float32Array,
  bIn: Float32Array,
  width: number,
  height: number,
  fieldOrder: VideoFieldOrder,
  strength: number,
): { r: Float32Array; g: Float32Array; b: Float32Array } {
  const rOut = new Float32Array(rIn);
  const gOut = new Float32Array(gIn);
  const bOut = new Float32Array(bIn);

  if (height < 2 || strength <= 0) {
    return { r: rOut, g: gOut, b: bOut };
  }

  const targetParity = fieldOrder === 'tff' ? 1 : 0;
  const primaryDamp = strength * 0.15;

  for (let y = 0; y < height; y += 1) {
    const prevY = y > 0 ? y - 1 : 0;
    const nextY = y < height - 1 ? y + 1 : height - 1;
    const rowOff = y * width;
    const prevOff = prevY * width;
    const nextOff = nextY * width;
    const isInterpolatedField = y % 2 === targetParity;

    for (let x = 0; x < width; x += 1) {
      const idx = rowOff + x;
      const xLeft = x > 0 ? x - 1 : 0;
      const xRight = x < width - 1 ? x + 1 : width - 1;

      const upCenter = prevOff + x;
      const downCenter = nextOff + x;
      const upLeft = prevOff + xLeft;
      const downRight = nextOff + xRight;
      const upRight = prevOff + xRight;
      const downLeft = nextOff + xLeft;

      // Edge-directed interpolation: choose minimum luma gradient across vertical / ±45° diagonals
      const gradV = Math.abs(
        lumaAt(rIn, gIn, bIn, upCenter) - lumaAt(rIn, gIn, bIn, downCenter),
      );
      const gradD1 = Math.abs(
        lumaAt(rIn, gIn, bIn, upLeft) - lumaAt(rIn, gIn, bIn, downRight),
      );
      const gradD2 = Math.abs(
        lumaAt(rIn, gIn, bIn, upRight) - lumaAt(rIn, gIn, bIn, downLeft),
      );

      let interpR: number;
      let interpG: number;
      let interpB: number;

      if (gradD1 < gradV && gradD1 <= gradD2) {
        interpR = 0.5 * (rIn[upLeft] + rIn[downRight]);
        interpG = 0.5 * (gIn[upLeft] + gIn[downRight]);
        interpB = 0.5 * (bIn[upLeft] + bIn[downRight]);
      } else if (gradD2 < gradV && gradD2 < gradD1) {
        interpR = 0.5 * (rIn[upRight] + rIn[downLeft]);
        interpG = 0.5 * (gIn[upRight] + gIn[downLeft]);
        interpB = 0.5 * (bIn[upRight] + bIn[downLeft]);
      } else {
        interpR = 0.5 * (rIn[upCenter] + rIn[downCenter]);
        interpG = 0.5 * (gIn[upCenter] + gIn[downCenter]);
        interpB = 0.5 * (bIn[upCenter] + bIn[downCenter]);
      }

      if (isInterpolatedField) {
        const inv = 1 - strength;
        rOut[idx] = rIn[idx] * inv + interpR * strength;
        gOut[idx] = gIn[idx] * inv + interpG * strength;
        bOut[idx] = bIn[idx] * inv + interpB * strength;
      } else {
        // Gentle comb-damping on primary field only when strong vertical combing delta exists
        const curY = lumaAt(rIn, gIn, bIn, idx);
        const avgY = 0.2126 * interpR + 0.7152 * interpG + 0.0722 * interpB;
        if (Math.abs(curY - avgY) > 12) {
          const inv = 1 - primaryDamp;
          rOut[idx] = rIn[idx] * inv + interpR * primaryDamp;
          gOut[idx] = gIn[idx] * inv + interpG * primaryDamp;
          bOut[idx] = bIn[idx] * inv + interpB * primaryDamp;
        }
      }
    }
  }

  return { r: rOut, g: gOut, b: bOut };
}

/**
 * Horizontal LED/mains banding & exposure flicker attenuation pass.
 * Computes per-row mean luminance and nudges periodic scanline brightness modulation
 * toward a wide vertical envelope proportionally to `strength`.
 */
function applyDeflickerPass(
  rIn: Float32Array,
  gIn: Float32Array,
  bIn: Float32Array,
  width: number,
  height: number,
  strength: number,
): { r: Float32Array; g: Float32Array; b: Float32Array } {
  const rOut = new Float32Array(rIn);
  const gOut = new Float32Array(gIn);
  const bOut = new Float32Array(bIn);

  if (height < 2 || strength <= 0) {
    return { r: rOut, g: gOut, b: bOut };
  }

  const rowMeans = new Float32Array(height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    let sum = 0;
    for (let x = 0; x < width; x += 1) {
      sum += lumaAt(rIn, gIn, bIn, rowOff + x);
    }
    rowMeans[y] = sum / width;
  }

  const windowRadius = Math.max(2, Math.floor(height / 3));
  for (let y = 0; y < height; y += 1) {
    let envSum = 0;
    let envCount = 0;
    const yStart = Math.max(0, y - windowRadius);
    const yEnd = Math.min(height - 1, y + windowRadius);
    for (let sy = yStart; sy <= yEnd; sy += 1) {
      envSum += rowMeans[sy];
      envCount += 1;
    }
    const targetMean = envSum / envCount;
    const delta = (targetMean - rowMeans[y]) * strength;
    if (delta === 0) continue;

    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOff + x;
      rOut[idx] = Math.max(0, Math.min(255, rIn[idx] + delta));
      gOut[idx] = Math.max(0, Math.min(255, gIn[idx] + delta));
      bOut[idx] = Math.max(0, Math.min(255, bIn[idx] + delta));
    }
  }

  return { r: rOut, g: gOut, b: bOut };
}

/**
 * Per-row horizontal shear compensation for rolling-shutter skew with
 * bilinear horizontal interpolation and edge clamping.
 */
function applyRollingShutterDeskewPass(
  rIn: Float32Array,
  gIn: Float32Array,
  bIn: Float32Array,
  width: number,
  height: number,
  skewPx: number,
): { r: Float32Array; g: Float32Array; b: Float32Array } {
  const pixelCount = width * height;
  const rOut = new Float32Array(pixelCount);
  const gOut = new Float32Array(pixelCount);
  const bOut = new Float32Array(pixelCount);

  if (width < 2 || height < 2 || skewPx === 0) {
    rOut.set(rIn);
    gOut.set(gIn);
    bOut.set(bIn);
    return { r: rOut, g: gOut, b: bOut };
  }

  const maxX = width - 1;
  const denomY = height - 1;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    const normY = y / denomY - 0.5;
    const shiftX = normY * skewPx;

    for (let x = 0; x < width; x += 1) {
      const rawSrcX = x - shiftX;
      const clampedX = rawSrcX <= 0 ? 0 : rawSrcX >= maxX ? maxX : rawSrcX;
      const x0 = Math.floor(clampedX);
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const frac = clampedX - x0;
      const invFrac = 1 - frac;

      const i0 = rowOff + x0;
      const i1 = rowOff + x1;
      const outIdx = rowOff + x;

      rOut[outIdx] = rIn[i0] * invFrac + rIn[i1] * frac;
      gOut[outIdx] = gIn[i0] * invFrac + gIn[i1] * frac;
      bOut[outIdx] = bIn[i0] * invFrac + bIn[i1] * frac;
    }
  }

  return { r: rOut, g: gOut, b: bOut };
}

/**
 * Gentle horizontal chroma-bleed stabilization for archival VHS/Hi8 tape mode.
 * Preserves per-pixel luma while smoothing horizontal R-Y and B-Y chroma bleed.
 */
function applyArchivalChromaStabilizePass(
  rIn: Float32Array,
  gIn: Float32Array,
  bIn: Float32Array,
  width: number,
  height: number,
  amount: number,
): { r: Float32Array; g: Float32Array; b: Float32Array } {
  const rOut = new Float32Array(rIn);
  const gOut = new Float32Array(gIn);
  const bOut = new Float32Array(bIn);

  if (width < 3 || amount <= 0) {
    return { r: rOut, g: gOut, b: bOut };
  }

  const inv = 1 - amount;
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOff + x;
      const leftIdx = rowOff + (x > 0 ? x - 1 : 0);
      const rightIdx = rowOff + (x < width - 1 ? x + 1 : width - 1);

      const yCenter = lumaAt(rIn, gIn, bIn, idx);
      const yLeft = lumaAt(rIn, gIn, bIn, leftIdx);
      const yRight = lumaAt(rIn, gIn, bIn, rightIdx);

      const cbCenter = bIn[idx] - yCenter;
      const crCenter = rIn[idx] - yCenter;
      const cbAvg = (bIn[leftIdx] - yLeft + cbCenter + (bIn[rightIdx] - yRight)) / 3;
      const crAvg = (rIn[leftIdx] - yLeft + crCenter + (rIn[rightIdx] - yRight)) / 3;

      const nextCr = crCenter * inv + crAvg * amount;
      const nextCb = cbCenter * inv + cbAvg * amount;

      const nextR = yCenter + nextCr;
      const nextB = yCenter + nextCb;
      // Reconstruct G from Rec.709 luma equation: Y = 0.2126R + 0.7152G + 0.0722B
      const nextG = (yCenter - 0.2126 * nextR - 0.0722 * nextB) / 0.7152;

      rOut[idx] = Math.max(0, Math.min(255, nextR));
      gOut[idx] = Math.max(0, Math.min(255, nextG));
      bOut[idx] = Math.max(0, Math.min(255, nextB));
    }
  }

  return { r: rOut, g: gOut, b: bOut };
}

/**
 * Applies video de-interlacing, LED/mains deflicker, rolling-shutter deskew, and optional
 * archival chroma stabilization to an RGBA pixel buffer.
 *
 * - Never mutates the input `rgba` buffer.
 * - Preserves the alpha channel verbatim for every pixel.
 * - Returns an exact copy on bypass or empty/mismatched/zero-dim buffers.
 */
export function applyVideoDeinterlaceDeflickerToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoDeinterlaceDeflickerConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.floor(height) : 0;
  const expectedLength = safeWidth > 0 && safeHeight > 0 ? safeWidth * safeHeight * 4 : 0;

  if (expectedLength === 0 || rgba.length !== expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const normalized = normalizeVideoDeinterlaceDeflickerConfig(config);
  if (isEffectiveBypass(normalized)) {
    return new Uint8ClampedArray(rgba);
  }

  const pixelCount = safeWidth * safeHeight;
  let r: Float32Array = new Float32Array(pixelCount);
  let g: Float32Array = new Float32Array(pixelCount);
  let b: Float32Array = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    r[p] = rgba[idx];
    g[p] = rgba[idx + 1];
    b[p] = rgba[idx + 2];
  }

  const scales = getModeScales(normalized.mode);

  if (normalized.deinterlaceStrength > 0) {
    const strength = Math.min(1, (normalized.deinterlaceStrength / 100) * scales.deinterlaceScale);
    const next = applyDeinterlacePass(r, g, b, safeWidth, safeHeight, normalized.fieldOrder, strength);
    r = next.r;
    g = next.g;
    b = next.b;
  }

  if (normalized.deflickerStrength > 0) {
    const strength = Math.min(1, (normalized.deflickerStrength / 100) * scales.deflickerScale);
    const next = applyDeflickerPass(r, g, b, safeWidth, safeHeight, strength);
    r = next.r;
    g = next.g;
    b = next.b;
  }

  if (normalized.rollingShutterSkew !== 0) {
    const skewPx = normalized.rollingShutterSkew * scales.skewScale;
    const next = applyRollingShutterDeskewPass(r, g, b, safeWidth, safeHeight, skewPx);
    r = next.r;
    g = next.g;
    b = next.b;
  }

  if (scales.chromaStabilize > 0) {
    const next = applyArchivalChromaStabilizePass(
      r,
      g,
      b,
      safeWidth,
      safeHeight,
      scales.chromaStabilize,
    );
    r = next.r;
    g = next.g;
    b = next.b;
  }

  const mixFactor = normalized.mix / 100;
  const invMix = 1 - mixFactor;
  const out = new Uint8ClampedArray(expectedLength);

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    out[idx] = clampByte(rgba[idx] * invMix + r[p] * mixFactor);
    out[idx + 1] = clampByte(rgba[idx + 1] * invMix + g[p] * mixFactor);
    out[idx + 2] = clampByte(rgba[idx + 2] * invMix + b[p] * mixFactor);
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Formats a concise human-readable status summary for UI readouts and ARIA live regions.
 */
export function summarizeVideoDeinterlaceDeflickerConfig(
  config?: Partial<VideoDeinterlaceDeflickerConfig> | null,
): string {
  const normalized = normalizeVideoDeinterlaceDeflickerConfig(config);
  if (isEffectiveBypass(normalized)) {
    return 'Bypass · De-Interlace, Deflicker & Deskew Off';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const fieldLabel = normalized.fieldOrder === 'bff' ? 'BFF' : 'TFF';
  const skewLabel =
    normalized.rollingShutterSkew > 0
      ? `+${normalized.rollingShutterSkew}px`
      : `${normalized.rollingShutterSkew}px`;

  return `${modeLabel} (${fieldLabel}) · De-Int ${normalized.deinterlaceStrength}% · Deflicker ${normalized.deflickerStrength}% · Skew ${skewLabel} · Mix ${normalized.mix}%`;
}

/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Chromatic Keyer,
 * Green-Screen Spill Suppressor & Edge Matte Refiner Engine (Pro-NLE Phase 70).
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Every keying mode, target key color, and preset ID is validated with explicit `switch` statements.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and bypass returns exact copy identity.
 * - All exported presets, normalized configs, and frame results are deeply frozen (`Object.freeze`).
 */

export type VideoChromaKeyMode =
  | 'green-screen'
  | 'blue-screen'
  | 'luma-key'
  | 'custom-chroma';

export type VideoChromaKeyColor = 'green' | 'blue' | 'magenta' | 'custom';

export type VideoChromaKeySpillPresetId =
  | 'studio-green-screen'
  | 'broadcast-blue-screen'
  | 'hair-edge-despill'
  | 'high-contrast-luma';

export interface VideoChromaKeySpillConfig {
  readonly enabled: boolean;
  /** Optional preset identifier tag for telemetry display (`null` when custom). */
  readonly presetId: VideoChromaKeySpillPresetId | null;
  /** Keying engine mode (`'green-screen'`, `'blue-screen'`, `'luma-key'`, `'custom-chroma'`). */
  readonly mode: VideoChromaKeyMode;
  /** Target key color family (`'green'`, `'blue'`, `'magenta'`, `'custom'`). */
  readonly keyColor: VideoChromaKeyColor;
  /** Custom target key hue angle in degrees (`0..360`) for `'custom'` / `'custom-chroma'`. */
  readonly keyHueDeg: number;
  /** Chroma/luma similarity threshold (`0..100`). Higher keys a wider color range. */
  readonly similarity: number;
  /** Soft matte edge feathering width (`0..100`). */
  readonly smoothness: number;
  /** Luminance-preserving green/blue/custom spill suppression (`0..100`). */
  readonly spillSuppression: number;
  /** Edge matte shrink/expand refinement (`-100..100`: negative expands, positive chokes). */
  readonly edgeChoke: number;
  /** Black/white alpha matte preview mode (`R=G=B=alpha, A=255`) for clean edge inspection. */
  readonly showMatte: boolean;
}

export interface VideoChromaKeySpillPreset {
  readonly id: VideoChromaKeySpillPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<VideoChromaKeySpillConfig>;
}

export interface VideoChromaKeySpillTelemetry {
  /** Percentage of pixels keyed transparent (`alpha <= 12`, `0..100`). */
  readonly transparentPct: number;
  /** Percentage of semi-transparent edge pixels (`12 < alpha < 243`, `0..100`). */
  readonly edgePct: number;
  /** Percentage of opaque foreground pixels (`alpha >= 243`, `0..100`). */
  readonly opaquePct: number;
  /** Total count of pixels in the analyzed frame. */
  readonly totalPixels: number;
  /** Count of transparent keyed pixels. */
  readonly transparentPixels: number;
  /** Count of semi-transparent edge pixels. */
  readonly edgePixels: number;
  /** Count of opaque foreground pixels. */
  readonly opaquePixels: number;
}

export interface VideoChromaKeySpillFrameResult {
  readonly output: Uint8ClampedArray;
  readonly telemetry: Readonly<VideoChromaKeySpillTelemetry>;
  readonly summary: string;
}

export const CHROMA_KEY_MIN_HUE_DEG = 0;
export const CHROMA_KEY_MAX_HUE_DEG = 360;
export const CHROMA_KEY_MIN_SIMILARITY = 0;
export const CHROMA_KEY_MAX_SIMILARITY = 100;
export const CHROMA_KEY_MIN_SMOOTHNESS = 0;
export const CHROMA_KEY_MAX_SMOOTHNESS = 100;
export const CHROMA_KEY_MIN_SPILL = 0;
export const CHROMA_KEY_MAX_SPILL = 100;
export const CHROMA_KEY_MIN_EDGE_CHOKE = -100;
export const CHROMA_KEY_MAX_EDGE_CHOKE = 100;

const DEFAULT_KEY_HUE_DEG = 120;
const DEFAULT_SMOOTHNESS = 18;
const TRANSPARENT_ALPHA_THRESHOLD = 12;
const OPAQUE_ALPHA_THRESHOLD = 243;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function clampUnit(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function normalizeVideoChromaKeyMode(value: unknown): VideoChromaKeyMode {
  switch (value) {
    case 'green-screen':
      return 'green-screen';
    case 'blue-screen':
      return 'blue-screen';
    case 'luma-key':
      return 'luma-key';
    case 'custom-chroma':
      return 'custom-chroma';
    default:
      return 'green-screen';
  }
}

export function normalizeVideoChromaKeyColor(value: unknown): VideoChromaKeyColor {
  switch (value) {
    case 'green':
      return 'green';
    case 'blue':
      return 'blue';
    case 'magenta':
      return 'magenta';
    case 'custom':
      return 'custom';
    default:
      return 'green';
  }
}

function normalizePresetId(value: unknown): VideoChromaKeySpillPresetId | null {
  switch (value) {
    case 'studio-green-screen':
      return 'studio-green-screen';
    case 'broadcast-blue-screen':
      return 'broadcast-blue-screen';
    case 'hair-edge-despill':
      return 'hair-edge-despill';
    case 'high-contrast-luma':
      return 'high-contrast-luma';
    default:
      return null;
  }
}

function getModeDisplayLabel(mode: VideoChromaKeyMode): string {
  switch (mode) {
    case 'green-screen':
      return 'Green Screen';
    case 'blue-screen':
      return 'Blue Screen';
    case 'luma-key':
      return 'Luma Key';
    case 'custom-chroma':
      return 'Custom Chroma';
  }
}

function getPresetDisplayLabel(presetId: VideoChromaKeySpillPresetId | null): string {
  switch (presetId) {
    case 'studio-green-screen':
      return 'Studio Green Screen';
    case 'broadcast-blue-screen':
      return 'Broadcast Blue Screen';
    case 'hair-edge-despill':
      return 'Hair Edge Despill';
    case 'high-contrast-luma':
      return 'High-Contrast Luma';
    default:
      return 'Custom';
  }
}

function freezeConfig(
  config: VideoChromaKeySpillConfig,
): Readonly<VideoChromaKeySpillConfig> {
  return Object.freeze({ ...config });
}

export function createBypassVideoChromaKeySpillConfig(): Readonly<VideoChromaKeySpillConfig> {
  return freezeConfig({
    enabled: false,
    presetId: null,
    mode: 'green-screen',
    keyColor: 'green',
    keyHueDeg: DEFAULT_KEY_HUE_DEG,
    similarity: 0,
    smoothness: DEFAULT_SMOOTHNESS,
    spillSuppression: 0,
    edgeChoke: 0,
    showMatte: false,
  });
}

export function normalizeVideoChromaKeySpillConfig(
  input?: Partial<VideoChromaKeySpillConfig> | null,
): Readonly<VideoChromaKeySpillConfig> {
  const src = input ?? {};
  const mode = normalizeVideoChromaKeyMode(src.mode);
  const defaultColor: VideoChromaKeyColor =
    mode === 'blue-screen'
      ? 'blue'
      : mode === 'custom-chroma'
        ? 'custom'
        : 'green';
  const keyColor =
    src.keyColor !== undefined ? normalizeVideoChromaKeyColor(src.keyColor) : defaultColor;

  return freezeConfig({
    enabled: Boolean(src.enabled),
    presetId: normalizePresetId(src.presetId),
    mode,
    keyColor,
    keyHueDeg: Math.round(
      clampFinite(
        src.keyHueDeg,
        CHROMA_KEY_MIN_HUE_DEG,
        CHROMA_KEY_MAX_HUE_DEG,
        DEFAULT_KEY_HUE_DEG,
      ),
    ),
    similarity: Math.round(
      clampFinite(src.similarity, CHROMA_KEY_MIN_SIMILARITY, CHROMA_KEY_MAX_SIMILARITY, 0),
    ),
    smoothness: Math.round(
      clampFinite(
        src.smoothness,
        CHROMA_KEY_MIN_SMOOTHNESS,
        CHROMA_KEY_MAX_SMOOTHNESS,
        DEFAULT_SMOOTHNESS,
      ),
    ),
    spillSuppression: Math.round(
      clampFinite(src.spillSuppression, CHROMA_KEY_MIN_SPILL, CHROMA_KEY_MAX_SPILL, 0),
    ),
    edgeChoke: Math.round(
      clampFinite(
        src.edgeChoke,
        CHROMA_KEY_MIN_EDGE_CHOKE,
        CHROMA_KEY_MAX_EDGE_CHOKE,
        0,
      ),
    ),
    showMatte: Boolean(src.showMatte),
  });
}

function makePreset(
  id: VideoChromaKeySpillPresetId,
  label: string,
  description: string,
  config: VideoChromaKeySpillConfig,
): Readonly<VideoChromaKeySpillPreset> {
  return Object.freeze({
    id,
    label,
    description,
    config: normalizeVideoChromaKeySpillConfig({ ...config, presetId: id }),
  });
}

export const VIDEO_CHROMA_KEY_SPILL_PRESETS: readonly Readonly<VideoChromaKeySpillPreset>[] =
  Object.freeze([
    makePreset(
      'studio-green-screen',
      'Studio Green Screen',
      'Balanced YCbCr green-screen chroma key with smooth edge feathering and natural green despill.',
      {
        enabled: true,
        presetId: 'studio-green-screen',
        mode: 'green-screen',
        keyColor: 'green',
        keyHueDeg: 120,
        similarity: 42,
        smoothness: 22,
        spillSuppression: 68,
        edgeChoke: 10,
        showMatte: false,
      },
    ),
    makePreset(
      'broadcast-blue-screen',
      'Broadcast Blue Screen',
      'Studio blue-screen chroma key calibrated for warm skin tones and luminance-preserving blue despill.',
      {
        enabled: true,
        presetId: 'broadcast-blue-screen',
        mode: 'blue-screen',
        keyColor: 'blue',
        keyHueDeg: 240,
        similarity: 40,
        smoothness: 24,
        spillSuppression: 72,
        edgeChoke: 8,
        showMatte: false,
      },
    ),
    makePreset(
      'hair-edge-despill',
      'Hair Edge Despill',
      'Soft-feather matte with aggressive luminance-preserving spill suppression for fine hair and shoulder detail.',
      {
        enabled: true,
        presetId: 'hair-edge-despill',
        mode: 'green-screen',
        keyColor: 'green',
        keyHueDeg: 120,
        similarity: 34,
        smoothness: 44,
        spillSuppression: 88,
        edgeChoke: -12,
        showMatte: false,
      },
    ),
    makePreset(
      'high-contrast-luma',
      'High-Contrast Luma',
      'Clean Rec.709 luminance keyer for dark backdrops, title overlays, and graphic alpha mattes.',
      {
        enabled: true,
        presetId: 'high-contrast-luma',
        mode: 'luma-key',
        keyColor: 'custom',
        keyHueDeg: 0,
        similarity: 28,
        smoothness: 16,
        spillSuppression: 0,
        edgeChoke: 14,
        showMatte: false,
      },
    ),
  ]);

export const VIDEO_CHROMA_KEY_SPILL_PRESET_MAP: ReadonlyMap<
  VideoChromaKeySpillPresetId,
  Readonly<VideoChromaKeySpillPreset>
> = new Map(VIDEO_CHROMA_KEY_SPILL_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoChromaKeySpillPresetById(
  id: VideoChromaKeySpillPresetId,
): Readonly<VideoChromaKeySpillPreset> {
  return VIDEO_CHROMA_KEY_SPILL_PRESET_MAP.get(id) ?? VIDEO_CHROMA_KEY_SPILL_PRESETS[0];
}

export function isVideoChromaKeySpillBypassed(
  config: Readonly<VideoChromaKeySpillConfig>,
): boolean {
  return !config.enabled || (config.similarity <= 0 && config.spillSuppression <= 0);
}

/**
 * Convert normalized RGB (`0..1`) to Rec.709 YCbCr (`Y` in `0..1`, `Cb/Cr` in `-0.5..0.5`).
 */
function rgbToRec709YCbCr(r: number, g: number, b: number): readonly [number, number, number] {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cb = (b - y) / 1.8556;
  const cr = (r - y) / 1.5748;
  return [y, cb, cr];
}

/**
 * Convert a hue angle in degrees (`0..360`) at full saturation & value to RGB (`0..1`).
 */
function hueDegToRgb(hueDeg: number): readonly [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360;
  const sector = h / 60;
  const x = 1 - Math.abs((sector % 2) - 1);
  if (sector < 1) return [1, x, 0];
  if (sector < 2) return [x, 1, 0];
  if (sector < 3) return [0, 1, x];
  if (sector < 4) return [0, x, 1];
  if (sector < 5) return [x, 0, 1];
  return [1, 0, x];
}

/**
 * Resolve target key RGB (`0..1`) from mode, keyColor, and keyHueDeg.
 */
function resolveTargetKeyRgb(
  config: Readonly<VideoChromaKeySpillConfig>,
): readonly [number, number, number] {
  switch (config.mode) {
    case 'green-screen':
      return [0, 1, 0];
    case 'blue-screen':
      return [0, 0, 1];
    case 'luma-key':
      return [0, 0, 0];
    case 'custom-chroma':
      switch (config.keyColor) {
        case 'green':
          return [0, 1, 0];
        case 'blue':
          return [0, 0, 1];
        case 'magenta':
          return [1, 0, 1];
        case 'custom':
          return hueDegToRgb(config.keyHueDeg);
      }
  }
}

/**
 * Determine which primary channel dominates spill suppression.
 */
function resolveSpillChannel(
  config: Readonly<VideoChromaKeySpillConfig>,
): 'green' | 'blue' | 'magenta' | 'none' {
  if (config.spillSuppression <= 0 || config.mode === 'luma-key') {
    return 'none';
  }
  if (config.mode === 'green-screen') return 'green';
  if (config.mode === 'blue-screen') return 'blue';
  switch (config.keyColor) {
    case 'green':
      return 'green';
    case 'blue':
      return 'blue';
    case 'magenta':
      return 'magenta';
    case 'custom': {
      const h = ((config.keyHueDeg % 360) + 360) % 360;
      if (h >= 60 && h < 180) return 'green';
      if (h >= 180 && h < 275) return 'blue';
      return 'magenta';
    }
  }
}

/**
 * Luminance-preserving spill suppression that clamps excess green/blue/magenta bounce
 * back toward the neutral average of the other two channels without darkening skin tones.
 */
function suppressPixelSpill(
  r: number,
  g: number,
  b: number,
  channel: 'green' | 'blue' | 'magenta' | 'none',
  strength: number,
): readonly [number, number, number] {
  if (channel === 'none' || strength <= 0) {
    return [r, g, b];
  }

  if (channel === 'green') {
    const neutralLimit = 0.5 * (r + b);
    if (g <= neutralLimit) return [r, g, b];
    const excess = (g - neutralLimit) * strength;
    const newG = g - excess;
    // Restore Rec.709 luminance delta (0.7152 * excess) equally across R & B so
    // 0.2126 * delta + 0.0722 * delta === 0.7152 * excess (exact luminance preservation).
    const lumaDelta = excess * 0.7152;
    const compDelta = lumaDelta / (0.2126 + 0.0722);
    const newR = clampUnit(r + compDelta);
    const newB = clampUnit(b + compDelta);
    return [newR, clampUnit(newG), newB];
  }

  if (channel === 'blue') {
    const neutralLimit = 0.5 * (r + g);
    if (b <= neutralLimit) return [r, g, b];
    const excess = (b - neutralLimit) * strength;
    const newB = b - excess;
    const lumaDelta = excess * 0.0722;
    const compDelta = lumaDelta / (0.2126 + 0.7152);
    const newR = clampUnit(r + compDelta);
    const newG = clampUnit(g + compDelta);
    return [newR, newG, clampUnit(newB)];
  }

  // Magenta spill (excess R+B over G)
  const rbAvg = 0.5 * (r + b);
  if (rbAvg <= g) return [r, g, b];
  const excess = (rbAvg - g) * strength;
  const newR = clampUnit(r - excess * 0.5);
  const newB = clampUnit(b - excess * 0.5);
  const lumaLoss = (r - newR) * 0.2126 + (b - newB) * 0.0722;
  const newG = clampUnit(g + lumaLoss / 0.7152);
  return [newR, newG, newB];
}

/**
 * Compute initial per-pixel normalized alpha matte (`0..1`) before edge-choke refinement.
 */
function computeRawAlphaMatte(
  rgba: Uint8ClampedArray,
  pixelCount: number,
  config: Readonly<VideoChromaKeySpillConfig>,
): Float32Array {
  const matte = new Float32Array(pixelCount);

  if (config.similarity <= 0) {
    for (let i = 0; i < pixelCount; i++) {
      matte[i] = rgba[i * 4 + 3] / 255;
    }
    return matte;
  }

  const simNorm = config.similarity / 100;
  const smoothNorm = config.smoothness / 100;

  if (config.mode === 'luma-key') {
    const threshold = simNorm * 0.85;
    const feather = 0.02 + smoothNorm * 0.35;
    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      const r = rgba[idx] / 255;
      const g = rgba[idx + 1] / 255;
      const b = rgba[idx + 2] / 255;
      const srcAlpha = rgba[idx + 3] / 255;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const keyAlpha = smoothstep(threshold, threshold + feather, y);
      matte[i] = srcAlpha * keyAlpha;
    }
    return matte;
  }

  const [keyR, keyG, keyB] = resolveTargetKeyRgb(config);
  const [, keyCb, keyCr] = rgbToRec709YCbCr(keyR, keyG, keyB);
  // Chroma distance threshold in CbCr plane (max distance ~1.0)
  const threshold = 0.04 + simNorm * 0.56;
  const feather = 0.02 + smoothNorm * 0.32;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;
    const srcAlpha = rgba[idx + 3] / 255;
    const [, cb, cr] = rgbToRec709YCbCr(r, g, b);
    const dCb = cb - keyCb;
    const dCr = cr - keyCr;
    const chromaDist = Math.sqrt(dCb * dCb + dCr * dCr);
    const keyAlpha = smoothstep(threshold, threshold + feather, chromaDist);
    matte[i] = srcAlpha * keyAlpha;
  }

  return matte;
}

/**
 * Refine alpha matte edges via 3x3 morphological choke (erode) or expand (dilate) blended by `edgeChoke`.
 */
function refineEdgeMatte(
  rawMatte: Float32Array,
  width: number,
  height: number,
  edgeChoke: number,
): Float32Array {
  if (edgeChoke === 0 || width <= 1 || height <= 1) {
    return rawMatte;
  }

  const pixelCount = width * height;
  const refined = new Float32Array(pixelCount);
  const amount = Math.abs(edgeChoke) / 100;
  const isChoke = edgeChoke > 0;

  for (let y = 0; y < height; y++) {
    const yMin = y > 0 ? y - 1 : 0;
    const yMax = y < height - 1 ? y + 1 : height - 1;
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const xMin = x > 0 ? x - 1 : 0;
      const xMax = x < width - 1 ? x + 1 : width - 1;
      const center = rawMatte[rowOffset + x];
      let extreme = center;

      for (let ny = yMin; ny <= yMax; ny++) {
        const nRow = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          const val = rawMatte[nRow + nx];
          if (isChoke) {
            if (val < extreme) extreme = val;
          } else if (val > extreme) {
            extreme = val;
          }
        }
      }

      // Blend spatial morphology + gentle contrast shift for sub-pixel edge control
      const morphed = center + (extreme - center) * amount;
      const shift = isChoke ? -0.15 * amount : 0.15 * amount;
      const adjusted =
        morphed > 0 && morphed < 1 ? clampUnit(morphed + shift) : morphed;
      refined[rowOffset + x] = clampUnit(adjusted);
    }
  }

  return refined;
}

function buildTelemetryFromMatte(matte: Float32Array): Readonly<VideoChromaKeySpillTelemetry> {
  const totalPixels = matte.length;
  if (totalPixels === 0) {
    return Object.freeze({
      transparentPct: 0,
      edgePct: 0,
      opaquePct: 0,
      totalPixels: 0,
      transparentPixels: 0,
      edgePixels: 0,
      opaquePixels: 0,
    });
  }

  let transparentPixels = 0;
  let edgePixels = 0;
  let opaquePixels = 0;

  for (let i = 0; i < totalPixels; i++) {
    const alphaByte = clampByte(matte[i] * 255);
    if (alphaByte <= TRANSPARENT_ALPHA_THRESHOLD) {
      transparentPixels += 1;
    } else if (alphaByte >= OPAQUE_ALPHA_THRESHOLD) {
      opaquePixels += 1;
    } else {
      edgePixels += 1;
    }
  }

  return Object.freeze({
    transparentPct: roundTo((transparentPixels / totalPixels) * 100, 1),
    edgePct: roundTo((edgePixels / totalPixels) * 100, 1),
    opaquePct: roundTo((opaquePixels / totalPixels) * 100, 1),
    totalPixels,
    transparentPixels,
    edgePixels,
    opaquePixels,
  });
}

function buildTelemetryFromRgba(
  rgba: Uint8ClampedArray,
  pixelCount: number,
): Readonly<VideoChromaKeySpillTelemetry> {
  if (pixelCount <= 0) {
    return Object.freeze({
      transparentPct: 0,
      edgePct: 0,
      opaquePct: 0,
      totalPixels: 0,
      transparentPixels: 0,
      edgePixels: 0,
      opaquePixels: 0,
    });
  }

  let transparentPixels = 0;
  let edgePixels = 0;
  let opaquePixels = 0;

  for (let i = 0; i < pixelCount; i++) {
    const alphaByte = rgba[i * 4 + 3];
    if (alphaByte <= TRANSPARENT_ALPHA_THRESHOLD) {
      transparentPixels += 1;
    } else if (alphaByte >= OPAQUE_ALPHA_THRESHOLD) {
      opaquePixels += 1;
    } else {
      edgePixels += 1;
    }
  }

  return Object.freeze({
    transparentPct: roundTo((transparentPixels / pixelCount) * 100, 1),
    edgePct: roundTo((edgePixels / pixelCount) * 100, 1),
    opaquePct: roundTo((opaquePixels / pixelCount) * 100, 1),
    totalPixels: pixelCount,
    transparentPixels,
    edgePixels,
    opaquePixels,
  });
}

/**
 * Compute deterministic keying telemetry (keyed-transparent %, semi-transparent edge %,
 * foreground opaque %) for a frame under the given chroma key & spill configuration.
 */
export function analyzeVideoChromaKeySpillFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoChromaKeySpillConfig> | null,
): Readonly<VideoChromaKeySpillTelemetry> {
  const config = normalizeVideoChromaKeySpillConfig(inputConfig);
  const safeWidth = Math.max(0, Math.floor(clampFinite(width, 0, 16384, 0)));
  const safeHeight = Math.max(0, Math.floor(clampFinite(height, 0, 16384, 0)));
  const pixelCount = Math.min(safeWidth * safeHeight, Math.floor(rgba.length / 4));

  if (pixelCount <= 0) {
    return buildTelemetryFromRgba(rgba, 0);
  }
  if (isVideoChromaKeySpillBypassed(config)) {
    return buildTelemetryFromRgba(rgba, pixelCount);
  }

  const rawMatte = computeRawAlphaMatte(rgba, pixelCount, config);
  const refinedMatte = refineEdgeMatte(rawMatte, safeWidth, safeHeight, config.edgeChoke);
  return buildTelemetryFromMatte(refinedMatte);
}

/**
 * Summarize active chroma keyer, spill suppressor, edge matte configuration, and optional telemetry.
 */
export function summarizeVideoChromaKeySpillConfig(
  inputConfig?: Partial<VideoChromaKeySpillConfig> | null,
  telemetry?: Readonly<VideoChromaKeySpillTelemetry> | null,
): string {
  const cfg = normalizeVideoChromaKeySpillConfig(inputConfig);
  if (isVideoChromaKeySpillBypassed(cfg)) {
    return 'Chroma Keyer · Bypass (0% key)';
  }

  const label = cfg.presetId ? getPresetDisplayLabel(cfg.presetId) : getModeDisplayLabel(cfg.mode);
  const chokeStr = cfg.edgeChoke > 0 ? `+${cfg.edgeChoke}` : `${cfg.edgeChoke}`;
  const matteTag = cfg.showMatte ? ' · Matte ON' : '';
  const telemetryTag =
    telemetry && telemetry.totalPixels > 0
      ? ` · Keyed ${telemetry.transparentPct.toFixed(1)}% · Edge ${telemetry.edgePct.toFixed(1)}% · FG ${telemetry.opaquePct.toFixed(1)}%`
      : '';

  return `Chroma Keyer · ${label} · Sim ${cfg.similarity}% · Smooth ${cfg.smoothness}% · Despill ${cfg.spillSuppression}% · Choke ${chokeStr}${matteTag}${telemetryTag}`;
}

/**
 * Apply deterministic chroma/luma keying, edge matte refinement, and luminance-preserving
 * spill suppression to an RGBA frame without mutating the caller's input buffer.
 */
export function processVideoChromaKeySpillFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoChromaKeySpillConfig> | null,
): Readonly<VideoChromaKeySpillFrameResult> {
  const config = normalizeVideoChromaKeySpillConfig(inputConfig);
  const safeWidth = Math.max(0, Math.floor(clampFinite(width, 0, 16384, 0)));
  const safeHeight = Math.max(0, Math.floor(clampFinite(height, 0, 16384, 0)));
  const pixelCount = Math.min(safeWidth * safeHeight, Math.floor(rgba.length / 4));

  // Exact bypass identity: return fresh unmodified copy without mutating input
  if (pixelCount <= 0 || isVideoChromaKeySpillBypassed(config)) {
    const output = new Uint8ClampedArray(rgba);
    const telemetry = buildTelemetryFromRgba(rgba, pixelCount);
    return Object.freeze({
      output,
      telemetry,
      summary: summarizeVideoChromaKeySpillConfig(config, telemetry),
    });
  }

  const output = new Uint8ClampedArray(rgba);
  const rawMatte = computeRawAlphaMatte(rgba, pixelCount, config);
  const refinedMatte = refineEdgeMatte(rawMatte, safeWidth, safeHeight, config.edgeChoke);
  const spillChannel = resolveSpillChannel(config);
  const spillStrength = config.spillSuppression / 100;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const alphaByte = clampByte(refinedMatte[i] * 255);

    if (config.showMatte) {
      output[idx] = alphaByte;
      output[idx + 1] = alphaByte;
      output[idx + 2] = alphaByte;
      output[idx + 3] = 255;
      continue;
    }

    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;

    const [outR, outG, outB] = suppressPixelSpill(r, g, b, spillChannel, spillStrength);
    output[idx] = clampByte(outR * 255);
    output[idx + 1] = clampByte(outG * 255);
    output[idx + 2] = clampByte(outB * 255);
    output[idx + 3] = alphaByte;
  }

  const telemetry = buildTelemetryFromMatte(refinedMatte);
  return Object.freeze({
    output,
    telemetry,
    summary: summarizeVideoChromaKeySpillConfig(config, telemetry),
  });
}

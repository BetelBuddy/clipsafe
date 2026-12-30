/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Glitch,
 * RGB Channel-Split & Digital VHS Tracking Error FX Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export interface GlitchVhsFxConfig {
  readonly enabled: boolean;
  readonly presetId: string;
  /** Horizontal RGB chromatic channel-split offset in pixels (`0..32`). */
  readonly rgbSplitPx: number;
  /** Probability/density of horizontal block-slice tearing (`0..1`). */
  readonly blockSliceAmount: number;
  /** Maximum horizontal displacement of torn scan blocks in pixels (`0..64`). */
  readonly sliceDisplacementPx: number;
  /** VHS head-switching bottom warp & mid-frame tracking bar intensity (`0..1`). */
  readonly vhsTrackingError: number;
  /** Analog horizontal tape snow & dropout speckle density (`0..1`). */
  readonly vhsNoiseAmount: number;
  /** Per-row micro horizontal jitter amplitude in pixels (`0..24`). */
  readonly jitterPx: number;
  /** Deterministic non-negative integer frame index for temporal animation. */
  readonly frameIndex: number;
  /** Deterministic non-negative integer PRNG seed. */
  readonly seed: number;
}

export interface GlitchVhsPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<GlitchVhsFxConfig>;
}

const DEFAULT_SEED = 1337;
const MAX_NON_NEGATIVE_INT = 2147483647;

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

function clampCoord(coord: number, maxIndex: number): number {
  if (coord <= 0) return 0;
  if (coord >= maxIndex) return maxIndex;
  return coord;
}

function freezeConfig(config: GlitchVhsFxConfig): Readonly<GlitchVhsFxConfig> {
  return Object.freeze({
    enabled: config.enabled,
    presetId: config.presetId,
    rgbSplitPx: config.rgbSplitPx,
    blockSliceAmount: config.blockSliceAmount,
    sliceDisplacementPx: config.sliceDisplacementPx,
    vhsTrackingError: config.vhsTrackingError,
    vhsNoiseAmount: config.vhsNoiseAmount,
    jitterPx: config.jitterPx,
    frameIndex: config.frameIndex,
    seed: config.seed,
  });
}

const BYPASS_GLITCH_VHS_CONFIG: Readonly<GlitchVhsFxConfig> = freezeConfig({
  enabled: false,
  presetId: 'bypass',
  rgbSplitPx: 0,
  blockSliceAmount: 0,
  sliceDisplacementPx: 0,
  vhsTrackingError: 0,
  vhsNoiseAmount: 0,
  jitterPx: 0,
  frameIndex: 0,
  seed: DEFAULT_SEED,
});

export function createBypassGlitchVhsConfig(): Readonly<GlitchVhsFxConfig> {
  return BYPASS_GLITCH_VHS_CONFIG;
}

export function normalizeGlitchVhsConfig(
  input: Partial<GlitchVhsFxConfig> | null | undefined,
): Readonly<GlitchVhsFxConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_GLITCH_VHS_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const rawPresetId =
    typeof input.presetId === 'string' && input.presetId.trim().length > 0
      ? input.presetId.trim()
      : enabled
        ? 'custom'
        : 'bypass';

  return freezeConfig({
    enabled,
    presetId: rawPresetId,
    rgbSplitPx: roundTo(clampFinite(input.rgbSplitPx, 0, 32, 0), 2),
    blockSliceAmount: roundTo(clampFinite(input.blockSliceAmount, 0, 1, 0), 3),
    sliceDisplacementPx: roundTo(clampFinite(input.sliceDisplacementPx, 0, 64, 0), 2),
    vhsTrackingError: roundTo(clampFinite(input.vhsTrackingError, 0, 1, 0), 3),
    vhsNoiseAmount: roundTo(clampFinite(input.vhsNoiseAmount, 0, 1, 0), 3),
    jitterPx: roundTo(clampFinite(input.jitterPx, 0, 24, 0), 2),
    frameIndex: Math.trunc(clampFinite(input.frameIndex, 0, MAX_NON_NEGATIVE_INT, 0)),
    seed: Math.trunc(clampFinite(input.seed, 0, MAX_NON_NEGATIVE_INT, DEFAULT_SEED)),
  });
}

export const GLITCH_VHS_PRESETS: readonly GlitchVhsPreset[] = Object.freeze([
  Object.freeze({
    id: 'cyber-rgb-glitch',
    label: 'Cyber RGB Glitch',
    description:
      'Bold horizontal RGB chromatic channel-split with crisp block-slice tearing and zero analog VHS noise.',
    config: normalizeGlitchVhsConfig({
      enabled: true,
      presetId: 'cyber-rgb-glitch',
      rgbSplitPx: 6,
      blockSliceAmount: 0.45,
      sliceDisplacementPx: 18,
      vhsTrackingError: 0,
      vhsNoiseAmount: 0,
      jitterPx: 2,
      frameIndex: 0,
      seed: 2077,
    }),
  }),
  Object.freeze({
    id: 'vhs-tracking-warp',
    label: 'VHS Tracking Warp',
    description:
      'Bottom-edge VHS head-switching horizontal wave distortion with analog snow tracking bands and subtle RGB bleed.',
    config: normalizeGlitchVhsConfig({
      enabled: true,
      presetId: 'vhs-tracking-warp',
      rgbSplitPx: 3,
      blockSliceAmount: 0.15,
      sliceDisplacementPx: 8,
      vhsTrackingError: 0.72,
      vhsNoiseAmount: 0.42,
      jitterPx: 3,
      frameIndex: 0,
      seed: 1986,
    }),
  }),
  Object.freeze({
    id: 'datamosh-slice-tear',
    label: 'Signal Tear',
    description:
      'High-energy horizontal scan-block shear with micro frame jitter for punchy music-video transitions.',
    config: normalizeGlitchVhsConfig({
      enabled: true,
      presetId: 'datamosh-slice-tear',
      rgbSplitPx: 8,
      blockSliceAmount: 0.78,
      sliceDisplacementPx: 34,
      vhsTrackingError: 0.18,
      vhsNoiseAmount: 0.12,
      jitterPx: 6,
      frameIndex: 0,
      seed: 3030,
    }),
  }),
  Object.freeze({
    id: 'subtle-tape-drift',
    label: 'Subtle Tape Drift',
    description:
      'Gentle lo-fi RGB chromatic fringe with light tracking wobble for documentary and archival aesthetics.',
    config: normalizeGlitchVhsConfig({
      enabled: true,
      presetId: 'subtle-tape-drift',
      rgbSplitPx: 2,
      blockSliceAmount: 0.1,
      sliceDisplacementPx: 4,
      vhsTrackingError: 0.25,
      vhsNoiseAmount: 0.15,
      jitterPx: 1,
      frameIndex: 0,
      seed: 1979,
    }),
  }),
]);

export const GLITCH_VHS_PRESET_MAP: ReadonlyMap<string, GlitchVhsPreset> = new Map<
  string,
  GlitchVhsPreset
>(GLITCH_VHS_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`cyber-rgb-glitch`) for unknown or prototype keys.
 */
export function getGlitchVhsPresetById(id: string): GlitchVhsPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = GLITCH_VHS_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return GLITCH_VHS_PRESETS[0];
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

function hasAnyActiveGlitchEffect(config: GlitchVhsFxConfig): boolean {
  return (
    config.rgbSplitPx > 0 ||
    (config.blockSliceAmount > 0 && config.sliceDisplacementPx > 0) ||
    config.vhsTrackingError > 0 ||
    config.vhsNoiseAmount > 0 ||
    config.jitterPx > 0
  );
}

export function applyGlitchVhsFxToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<GlitchVhsFxConfig>,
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

  const norm = normalizeGlitchVhsConfig(config);
  if (!norm.enabled || !hasAnyActiveGlitchEffect(norm)) {
    return exactCopy;
  }

  const combinedSeed =
    (Math.imul((norm.seed + 1) | 0, 2654435761) ^ Math.imul((norm.frameIndex + 1) | 0, 2246822519)) >>>
    0;
  const rand = createMulberry32(combinedSeed);

  const maxX = width - 1;
  const rowOffsets = new Int32Array(height);

  // 1. Horizontal Block-Slice Tearing & Per-Row Frame Jitter
  if (norm.blockSliceAmount > 0 && norm.sliceDisplacementPx > 0) {
    const minBandH = Math.max(1, Math.floor(height / 16));
    const maxBandH = Math.max(minBandH + 1, Math.floor(height / 5));
    let y = 0;
    while (y < height) {
      const bandH = minBandH + Math.floor(rand() * (maxBandH - minBandH + 1));
      const yEnd = Math.min(height, y + bandH);
      if (rand() < norm.blockSliceAmount) {
        const direction = rand() < 0.5 ? -1 : 1;
        const mag = Math.max(1, Math.round((0.35 + 0.65 * rand()) * norm.sliceDisplacementPx));
        const shift = direction * mag;
        for (let row = y; row < yEnd; row += 1) {
          rowOffsets[row] += shift;
        }
      }
      y = yEnd;
    }
  }

  if (norm.jitterPx > 0) {
    for (let y = 0; y < height; y += 1) {
      const jitter = Math.round((rand() * 2 - 1) * norm.jitterPx);
      rowOffsets[y] += jitter;
    }
  }

  // 2a. VHS Head-Switching Tracking Distortion (bottom 12% + occasional mid-frame tracking bar)
  let trackingBarStart = -1;
  let trackingBarEnd = -1;
  const bottomHeadStart = Math.max(0, Math.min(height - 1, Math.floor(height * 0.88)));

  if (norm.vhsTrackingError > 0) {
    const headPhase = rand() * Math.PI * 2;
    const maxHeadWarp = Math.max(2, Math.round(width * 0.16 * norm.vhsTrackingError));
    const headRows = Math.max(1, height - bottomHeadStart);

    for (let y = bottomHeadStart; y < height; y += 1) {
      const progress = (y - bottomHeadStart + 1) / headRows;
      const wave = Math.sin(progress * Math.PI * 3 + headPhase);
      const jitter = (rand() * 2 - 1) * 0.45;
      const warp = Math.round((wave + jitter) * progress * maxHeadWarp);
      rowOffsets[y] += warp;
    }

    // Occasional mid-frame tracking bar
    if (height >= 8 && rand() < 0.4 + 0.55 * norm.vhsTrackingError) {
      const barHeight = Math.max(1, Math.round(height * (0.04 + 0.04 * norm.vhsTrackingError)));
      const minStart = Math.floor(height * 0.15);
      const maxStart = Math.max(minStart, Math.floor(height * 0.72) - barHeight);
      trackingBarStart = minStart + Math.floor(rand() * (maxStart - minStart + 1));
      trackingBarEnd = Math.min(height, trackingBarStart + barHeight);
      const barPhase = rand() * Math.PI * 2;
      const maxBarWarp = Math.max(1, Math.round(width * 0.1 * norm.vhsTrackingError));

      for (let y = trackingBarStart; y < trackingBarEnd; y += 1) {
        const localT = (y - trackingBarStart) / Math.max(1, trackingBarEnd - trackingBarStart);
        const warp = Math.round(
          (Math.sin(localT * Math.PI * 2 + barPhase) + (rand() - 0.5)) * maxBarWarp,
        );
        rowOffsets[y] += warp;
      }
    }
  }

  // Apply accumulated horizontal row displacements (Stage 1 + Stage 2a) into intermediate buffer
  const warped = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y += 1) {
    const shift = rowOffsets[y];
    const rowBase = y * width;
    for (let x = 0; x < width; x += 1) {
      const srcX = clampCoord(x + shift, maxX);
      const srcIdx = (rowBase + srcX) * 4;
      const dstIdx = (rowBase + x) * 4;
      warped[dstIdx] = rgba[srcIdx];
      warped[dstIdx + 1] = rgba[srcIdx + 1];
      warped[dstIdx + 2] = rgba[srcIdx + 2];
      warped[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  // 2b. VHS Analog Tape Snow & Dropout Speckles
  if (norm.vhsNoiseAmount > 0 || (norm.vhsTrackingError > 0 && trackingBarStart >= 0)) {
    const snowProb = norm.vhsNoiseAmount * 0.28;
    const dropoutStreakChance = norm.vhsNoiseAmount * 0.35;

    for (let y = 0; y < height; y += 1) {
      const rowBase = y * width;
      const inTrackingBand =
        (norm.vhsTrackingError > 0 && y >= bottomHeadStart) ||
        (trackingBarStart >= 0 && y >= trackingBarStart && y < trackingBarEnd);

      // Horizontal white/gray tape dropout streak
      if (norm.vhsNoiseAmount > 0 && rand() < dropoutStreakChance * (inTrackingBand ? 1.8 : 0.6)) {
        const startX = Math.floor(rand() * width);
        const streakLen = Math.max(2, Math.min(width - startX, Math.round(2 + rand() * width * 0.25)));
        const bright = rand() > 0.25 ? 235 + Math.floor(rand() * 20) : 18 + Math.floor(rand() * 24);
        const blend = (0.35 + 0.55 * rand()) * norm.vhsNoiseAmount;
        const invBlend = 1 - blend;
        for (let dx = 0; dx < streakLen; dx += 1) {
          const idx = (rowBase + startX + dx) * 4;
          warped[idx] = clampByte(warped[idx] * invBlend + bright * blend);
          warped[idx + 1] = clampByte(warped[idx + 1] * invBlend + bright * blend);
          warped[idx + 2] = clampByte(warped[idx + 2] * invBlend + bright * blend);
        }
      }

      // Per-pixel analog snow grain
      if (snowProb > 0 || inTrackingBand) {
        const effectiveProb = Math.min(
          0.85,
          snowProb + (inTrackingBand ? norm.vhsTrackingError * 0.12 : 0),
        );
        const snowStrength = Math.max(norm.vhsNoiseAmount, inTrackingBand ? norm.vhsTrackingError * 0.45 : 0);
        for (let x = 0; x < width; x += 1) {
          if (rand() < effectiveProb) {
            const idx = (rowBase + x) * 4;
            const delta = (rand() * 2 - 1) * 140 * snowStrength;
            warped[idx] = clampByte(warped[idx] + delta);
            warped[idx + 1] = clampByte(warped[idx + 1] + delta);
            warped[idx + 2] = clampByte(warped[idx + 2] + delta);
          }
        }
      }
    }
  }

  // 3. RGB Channel-Split Offset (Red by -rgbSplitPx, Green centered, Blue by +rgbSplitPx)
  const splitShift = Math.round(norm.rgbSplitPx);
  if (splitShift <= 0) {
    // Preserve trailing bytes if rgba.length > width * height * 4
    if (rgba.length > width * height * 4) {
      warped.set(rgba.subarray(width * height * 4), width * height * 4);
    }
    return warped;
  }

  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y += 1) {
    const rowBase = y * width;
    for (let x = 0; x < width; x += 1) {
      const rX = clampCoord(x - splitShift, maxX);
      const bX = clampCoord(x + splitShift, maxX);
      const dstIdx = (rowBase + x) * 4;
      const rIdx = (rowBase + rX) * 4;
      const bIdx = (rowBase + bX) * 4;

      out[dstIdx] = warped[rIdx];
      out[dstIdx + 1] = warped[dstIdx + 1];
      out[dstIdx + 2] = warped[bIdx + 2];
      // Preserve original alpha channel verbatim
      out[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  if (rgba.length > width * height * 4) {
    out.set(rgba.subarray(width * height * 4), width * height * 4);
  }

  return out;
}

export function summarizeGlitchVhsConfig(config: Partial<GlitchVhsFxConfig>): string {
  const norm = normalizeGlitchVhsConfig(config);
  if (!norm.enabled || !hasAnyActiveGlitchEffect(norm)) {
    return 'Bypass (off)';
  }

  const matchedPreset = GLITCH_VHS_PRESET_MAP.get(norm.presetId);
  const label = matchedPreset ? matchedPreset.label : 'Custom Glitch';
  const rgbPx = Math.round(norm.rgbSplitPx);
  const slicePct = Math.round(norm.blockSliceAmount * 100);
  const vhsPct = Math.round(norm.vhsTrackingError * 100);

  return `${label} · RGB ±${rgbPx}px · Slice ${slicePct}% · VHS ${vhsPct}%`;
}

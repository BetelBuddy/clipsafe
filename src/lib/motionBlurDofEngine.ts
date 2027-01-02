/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Motion Blur,
 * Directional/Radial Zoom Blur & Tilt-Shift Miniature Depth-of-Field Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type MotionBlurDofMode = 'directional' | 'radial-zoom' | 'tilt-shift';

export type MotionBlurDofPresetId =
  | 'action-whip-pan'
  | 'dramatic-radial-zoom'
  | 'miniature-tilt-shift'
  | 'cinematic-portrait-dof';

export interface MotionBlurDofConfig {
  readonly enabled: boolean;
  readonly mode: MotionBlurDofMode;
  /** Blur intensity (`0..1`). */
  readonly strength: number;
  /** Direction or focal-line angle in degrees (`-180..180`) for directional/tilt-shift modes. */
  readonly angleDeg: number;
  /** Odd integer tap count (`3..15`). */
  readonly samples: number;
  /** Normalized horizontal focus center (`0..1`). */
  readonly focusCenterX: number;
  /** Normalized vertical focus center (`0..1`). */
  readonly focusCenterY: number;
  /** Normalized sharp focal band width for tilt-shift (`0.05..0.8`). */
  readonly focusBandWidth: number;
  /** Normalized smoothstep transition width outside the focal band (`0.05..0.6`). */
  readonly bokehFeather: number;
}

export interface MotionBlurDofPreset {
  readonly id: MotionBlurDofPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<MotionBlurDofConfig>;
}

const MIN_SAMPLES = 3;
const MAX_SAMPLES = 15;
const DEFAULT_SAMPLES = 7;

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

function clampOddSamples(value: unknown, fallback = DEFAULT_SAMPLES): number {
  const rounded = Math.round(clampFinite(value, MIN_SAMPLES, MAX_SAMPLES, fallback));
  if (rounded % 2 === 1) {
    return rounded;
  }
  return rounded < MAX_SAMPLES ? rounded + 1 : MAX_SAMPLES;
}

function normalizeMode(value: unknown): MotionBlurDofMode {
  switch (value) {
    case 'directional':
      return 'directional';
    case 'radial-zoom':
      return 'radial-zoom';
    case 'tilt-shift':
      return 'tilt-shift';
    default:
      return 'directional';
  }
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

function freezeConfig(config: MotionBlurDofConfig): Readonly<MotionBlurDofConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    strength: config.strength,
    angleDeg: config.angleDeg,
    samples: config.samples,
    focusCenterX: config.focusCenterX,
    focusCenterY: config.focusCenterY,
    focusBandWidth: config.focusBandWidth,
    bokehFeather: config.bokehFeather,
  });
}

const BYPASS_MOTION_BLUR_DOF_CONFIG: Readonly<MotionBlurDofConfig> = freezeConfig({
  enabled: false,
  mode: 'directional',
  strength: 0,
  angleDeg: 0,
  samples: DEFAULT_SAMPLES,
  focusCenterX: 0.5,
  focusCenterY: 0.5,
  focusBandWidth: 0.25,
  bokehFeather: 0.2,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `strength: 0`).
 */
export function createBypassMotionBlurDofConfig(): Readonly<MotionBlurDofConfig> {
  return BYPASS_MOTION_BLUR_DOF_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `MotionBlurDofConfig`.
 */
export function normalizeMotionBlurDofConfig(
  input: Partial<MotionBlurDofConfig> | null | undefined,
): Readonly<MotionBlurDofConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_MOTION_BLUR_DOF_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    strength: roundTo(clampFinite(input.strength, 0, 1, 0), 3),
    angleDeg: roundTo(clampFinite(input.angleDeg, -180, 180, 0), 1),
    samples: clampOddSamples(input.samples, DEFAULT_SAMPLES),
    focusCenterX: roundTo(clampFinite(input.focusCenterX, 0, 1, 0.5), 3),
    focusCenterY: roundTo(clampFinite(input.focusCenterY, 0, 1, 0.5), 3),
    focusBandWidth: roundTo(clampFinite(input.focusBandWidth, 0.05, 0.8, 0.25), 3),
    bokehFeather: roundTo(clampFinite(input.bokehFeather, 0.05, 0.6, 0.2), 3),
  });
}

export const MOTION_BLUR_DOF_PRESETS: readonly MotionBlurDofPreset[] = Object.freeze([
  Object.freeze({
    id: 'action-whip-pan' as const,
    label: 'Action Whip Pan',
    description:
      'Directional horizontal motion blur (0°, 65% strength, 9 taps) for fast camera whips and dynamic cuts.',
    config: normalizeMotionBlurDofConfig({
      enabled: true,
      mode: 'directional',
      strength: 0.65,
      angleDeg: 0,
      samples: 9,
      focusCenterX: 0.5,
      focusCenterY: 0.5,
      focusBandWidth: 0.25,
      bokehFeather: 0.2,
    }),
  }),
  Object.freeze({
    id: 'dramatic-radial-zoom' as const,
    label: 'Dramatic Radial Zoom',
    description:
      'Radial zoom burst radiating from center (50%, 50%) at 60% strength with 9 smooth taps.',
    config: normalizeMotionBlurDofConfig({
      enabled: true,
      mode: 'radial-zoom',
      strength: 0.6,
      angleDeg: 0,
      samples: 9,
      focusCenterX: 0.5,
      focusCenterY: 0.5,
      focusBandWidth: 0.25,
      bokehFeather: 0.2,
    }),
  }),
  Object.freeze({
    id: 'miniature-tilt-shift' as const,
    label: 'Miniature Tilt-Shift',
    description:
      'Diorama tilt-shift depth-of-field with a crisp horizontal 24% focal band at center Y=50% and smooth bokeh falloff.',
    config: normalizeMotionBlurDofConfig({
      enabled: true,
      mode: 'tilt-shift',
      strength: 0.72,
      angleDeg: 0,
      samples: 9,
      focusCenterX: 0.5,
      focusCenterY: 0.5,
      focusBandWidth: 0.24,
      bokehFeather: 0.22,
    }),
  }),
  Object.freeze({
    id: 'cinematic-portrait-dof' as const,
    label: 'Cinematic Portrait DoF',
    description:
      'Wide 36% portrait focal plane centered at Y=45% with gentle 48% background softening for subject separation.',
    config: normalizeMotionBlurDofConfig({
      enabled: true,
      mode: 'tilt-shift',
      strength: 0.48,
      angleDeg: 0,
      samples: 7,
      focusCenterX: 0.5,
      focusCenterY: 0.45,
      focusBandWidth: 0.36,
      bokehFeather: 0.26,
    }),
  }),
]);

export const MOTION_BLUR_DOF_PRESET_MAP: ReadonlyMap<string, MotionBlurDofPreset> = new Map<
  string,
  MotionBlurDofPreset
>(MOTION_BLUR_DOF_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`action-whip-pan`) for unknown or prototype keys.
 */
export function getMotionBlurDofPresetById(id: string): MotionBlurDofPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = MOTION_BLUR_DOF_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return MOTION_BLUR_DOF_PRESETS[0];
}

/**
 * Samples RGB channels from `rgba` at continuous coordinates `(fx, fy)` using bilinear interpolation
 * with edge clamping. Writes accumulated weighted R, G, B into `acc` at indices `0, 1, 2`.
 */
function sampleBilinearRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
  acc: Float64Array,
): void {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = fx <= 0 ? 0 : fx >= maxX ? maxX : fx;
  const cy = fy <= 0 ? 0 : fy >= maxY ? maxY : fy;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;

  const tx = cx - x0;
  const ty = cy - y0;
  const invTx = 1 - tx;
  const invTy = 1 - ty;

  const w00 = invTx * invTy;
  const w10 = tx * invTy;
  const w01 = invTx * ty;
  const w11 = tx * ty;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  acc[0] += rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
  acc[1] +=
    rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
  acc[2] +=
    rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;
}

/**
 * Separable 2-pass box blur of RGB channels into a `Float32Array` of length `width * height * 3`.
 */
function computeSeparableBoxBlurRgb(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const pixelCount = width * height;
  const horiz = new Float32Array(pixelCount * 3);
  const blurred = new Float32Array(pixelCount * 3);
  const maxX = width - 1;
  const maxY = height - 1;
  const invKernel = 1 / (radius * 2 + 1);

  // Horizontal pass
  for (let y = 0; y < height; y += 1) {
    const rowBase = y * width;
    for (let x = 0; x < width; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const sx = clampIndex(x + k, maxX);
        const srcIdx = (rowBase + sx) * 4;
        sumR += rgba[srcIdx];
        sumG += rgba[srcIdx + 1];
        sumB += rgba[srcIdx + 2];
      }
      const dstIdx = (rowBase + x) * 3;
      horiz[dstIdx] = sumR * invKernel;
      horiz[dstIdx + 1] = sumG * invKernel;
      horiz[dstIdx + 2] = sumB * invKernel;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y += 1) {
    const rowBase = y * width;
    for (let x = 0; x < width; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      for (let k = -radius; k <= radius; k += 1) {
        const sy = clampIndex(y + k, maxY);
        const srcIdx = (sy * width + x) * 3;
        sumR += horiz[srcIdx];
        sumG += horiz[srcIdx + 1];
        sumB += horiz[srcIdx + 2];
      }
      const dstIdx = (rowBase + x) * 3;
      blurred[dstIdx] = sumR * invKernel;
      blurred[dstIdx + 1] = sumG * invKernel;
      blurred[dstIdx + 2] = sumB * invKernel;
    }
  }

  return blurred;
}

/**
 * Applies directional motion blur, radial zoom blur, or tilt-shift depth-of-field
 * to an RGBA pixel buffer without mutating the caller's buffer. Alpha is preserved verbatim.
 */
export function applyMotionBlurDofToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<MotionBlurDofConfig>,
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

  const norm = normalizeMotionBlurDofConfig(config);
  if (!norm.enabled || norm.strength <= 0) {
    return exactCopy;
  }

  const out = new Uint8ClampedArray(rgba.length);
  const pixelBytes = width * height * 4;
  if (rgba.length > pixelBytes) {
    out.set(rgba.subarray(pixelBytes), pixelBytes);
  }

  const samples = norm.samples;
  const invSamples = 1 / samples;
  const acc = new Float64Array(3);

  if (norm.mode === 'directional') {
    const rad = (norm.angleDeg * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const halfSpanPx = Math.max(1, Math.max(4, Math.min(width, height) * 0.14) * norm.strength);
    const denom = Math.max(1, samples - 1);

    for (let y = 0; y < height; y += 1) {
      const rowBase = y * width;
      for (let x = 0; x < width; x += 1) {
        acc[0] = 0;
        acc[1] = 0;
        acc[2] = 0;
        for (let s = 0; s < samples; s += 1) {
          const t = (s / denom) * 2 - 1;
          const sx = x + dirX * halfSpanPx * t;
          const sy = y + dirY * halfSpanPx * t;
          sampleBilinearRgb(rgba, width, height, sx, sy, acc);
        }
        const dstIdx = (rowBase + x) * 4;
        out[dstIdx] = clampByte(acc[0] * invSamples);
        out[dstIdx + 1] = clampByte(acc[1] * invSamples);
        out[dstIdx + 2] = clampByte(acc[2] * invSamples);
        out[dstIdx + 3] = rgba[dstIdx + 3];
      }
    }

    return out;
  }

  if (norm.mode === 'radial-zoom') {
    const cx = norm.focusCenterX * Math.max(1, width - 1);
    const cy = norm.focusCenterY * Math.max(1, height - 1);
    const maxCornerDist = Math.max(
      1,
      Math.hypot(Math.max(cx, width - 1 - cx), Math.max(cy, height - 1 - cy)),
    );
    const maxPull = Math.max(0.05, norm.strength * 0.35);
    const denom = Math.max(1, samples - 1);

    for (let y = 0; y < height; y += 1) {
      const rowBase = y * width;
      const dy = y - cy;
      for (let x = 0; x < width; x += 1) {
        const dx = x - cx;
        const dstIdx = (rowBase + x) * 4;
        const dist = Math.hypot(dx, dy);
        if (dist <= 1e-6) {
          out[dstIdx] = rgba[dstIdx];
          out[dstIdx + 1] = rgba[dstIdx + 1];
          out[dstIdx + 2] = rgba[dstIdx + 2];
          out[dstIdx + 3] = rgba[dstIdx + 3];
          continue;
        }

        const normDist = Math.min(1, dist / maxCornerDist);
        const pullScale = maxPull * (0.35 + 0.65 * normDist);

        acc[0] = 0;
        acc[1] = 0;
        acc[2] = 0;
        for (let s = 0; s < samples; s += 1) {
          const t = s / denom;
          const sx = x - dx * pullScale * t;
          const sy = y - dy * pullScale * t;
          sampleBilinearRgb(rgba, width, height, sx, sy, acc);
        }

        out[dstIdx] = clampByte(acc[0] * invSamples);
        out[dstIdx + 1] = clampByte(acc[1] * invSamples);
        out[dstIdx + 2] = clampByte(acc[2] * invSamples);
        out[dstIdx + 3] = rgba[dstIdx + 3];
      }
    }

    return out;
  }

  // Tilt-Shift Miniature Depth-of-Field
  const radius = Math.max(
    1,
    Math.min(
      Math.max(1, Math.floor(Math.min(width, height) / 2)),
      Math.round(norm.strength * (samples * 0.5)),
    ),
  );
  const blurredRgb = computeSeparableBoxBlurRgb(rgba, width, height, radius);

  const rad = (norm.angleDeg * Math.PI) / 180;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);
  const halfBand = norm.focusBandWidth * 0.5;
  const invFeather = 1 / Math.max(0.05, norm.bokehFeather);

  for (let y = 0; y < height; y += 1) {
    const ny = (y + 0.5) / height - norm.focusCenterY;
    const rowBase = y * width;
    for (let x = 0; x < width; x += 1) {
      const nx = (x + 0.5) / width - norm.focusCenterX;
      const perpDist = Math.abs(-sinA * nx + cosA * ny);
      const dstIdx = (rowBase + x) * 4;

      if (perpDist <= halfBand) {
        // Inside the sharp focal band: preserve pixel untouched
        out[dstIdx] = rgba[dstIdx];
        out[dstIdx + 1] = rgba[dstIdx + 1];
        out[dstIdx + 2] = rgba[dstIdx + 2];
        out[dstIdx + 3] = rgba[dstIdx + 3];
        continue;
      }

      const rawU = (perpDist - halfBand) * invFeather;
      const u = rawU >= 1 ? 1 : rawU <= 0 ? 0 : rawU;
      const smooth = u * u * (3 - 2 * u);
      const mix = smooth * norm.strength;
      const invMix = 1 - mix;
      const blurIdx = (rowBase + x) * 3;

      out[dstIdx] = clampByte(rgba[dstIdx] * invMix + blurredRgb[blurIdx] * mix);
      out[dstIdx + 1] = clampByte(rgba[dstIdx + 1] * invMix + blurredRgb[blurIdx + 1] * mix);
      out[dstIdx + 2] = clampByte(rgba[dstIdx + 2] * invMix + blurredRgb[blurIdx + 2] * mix);
      out[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  return out;
}

/**
 * Returns a concise human-readable summary of the active Motion Blur / Tilt-Shift DoF settings.
 */
export function summarizeMotionBlurDofConfig(config: Partial<MotionBlurDofConfig>): string {
  const norm = normalizeMotionBlurDofConfig(config);
  if (!norm.enabled || norm.strength <= 0) {
    return 'Bypass (sharp focus)';
  }

  const strengthPct = Math.round(norm.strength * 100);

  switch (norm.mode) {
    case 'directional': {
      const angle = Math.round(norm.angleDeg);
      return `Directional · ${strengthPct}% · ${angle}° · ${norm.samples} taps`;
    }
    case 'radial-zoom': {
      const cxPct = Math.round(norm.focusCenterX * 100);
      const cyPct = Math.round(norm.focusCenterY * 100);
      return `Radial Zoom · ${strengthPct}% · Center (${cxPct}%, ${cyPct}%)`;
    }
    case 'tilt-shift': {
      const bandPct = Math.round(norm.focusBandWidth * 100);
      return `Tilt-Shift · ${strengthPct}% · Band ${bandPct}% · ${norm.samples} taps`;
    }
  }
}

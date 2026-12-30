/**
 * Pure, deterministic, zero-dependency, deeply frozen Retro Glitch,
 * Chromatic Aberration & VHS/CRT Signal Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Mode validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Deterministic integer hashing only (zero `Math.random()`).
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type RetroGlitchVhsMode =
  | 'vhs-tape'
  | 'chromatic-split'
  | 'crt-phosphor'
  | 'datamosh-glitch';

export type RetroGlitchVhsPresetId =
  | 'vhs-tape-drift'
  | 'rgb-chromatic-split'
  | 'crt-scanline-phosphor'
  | 'digital-datamosh-glitch';

export interface RetroGlitchVhsConfig {
  readonly enabled: boolean;
  readonly mode: RetroGlitchVhsMode;
  /** Master effect intensity (`0..1`). */
  readonly intensity: number;
  /** Horizontal/radial RGB chromatic shift in pixels (`0..24`). */
  readonly rgbShiftPx: number;
  /** Scanline darkening strength (`0..1`). */
  readonly scanlines: number;
  /** Horizontal tracking / row-slice jitter intensity (`0..1`). */
  readonly jitter: number;
  /** Deterministic non-negative integer seed (`0..2147483647`). */
  readonly seed: number;
}

export interface RetroGlitchVhsPreset {
  readonly id: RetroGlitchVhsPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<RetroGlitchVhsConfig>;
}

const DEFAULT_SEED = 1984;
const MAX_SEED = 2147483647;
const MAX_RGB_SHIFT_PX = 24;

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
 * Pure 32-bit deterministic integer hash (Avalanche mix) returning a signed float in `[-1, 1]`.
 * Zero `Math.random()`, zero mutable PRNG state.
 */
function deterministicSignedHash(seed: number, a: number, b: number): number {
  let h = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(a | 0, 0x165667b1) ^ Math.imul(b | 0, 0x9e3779b9)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h / 0xffffffff) * 2 - 1;
}

function normalizeMode(value: unknown): RetroGlitchVhsMode {
  switch (value) {
    case 'vhs-tape':
      return 'vhs-tape';
    case 'chromatic-split':
      return 'chromatic-split';
    case 'crt-phosphor':
      return 'crt-phosphor';
    case 'datamosh-glitch':
      return 'datamosh-glitch';
    default:
      return 'vhs-tape';
  }
}

function freezeConfig(config: RetroGlitchVhsConfig): Readonly<RetroGlitchVhsConfig> {
  return Object.freeze({
    enabled: config.enabled,
    mode: config.mode,
    intensity: config.intensity,
    rgbShiftPx: config.rgbShiftPx,
    scanlines: config.scanlines,
    jitter: config.jitter,
    seed: config.seed,
  });
}

const BYPASS_RETRO_GLITCH_VHS_CONFIG: Readonly<RetroGlitchVhsConfig> = freezeConfig({
  enabled: false,
  mode: 'vhs-tape',
  intensity: 0,
  rgbShiftPx: 0,
  scanlines: 0,
  jitter: 0,
  seed: DEFAULT_SEED,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `intensity: 0`).
 */
export function createBypassRetroGlitchVhsConfig(): Readonly<RetroGlitchVhsConfig> {
  return BYPASS_RETRO_GLITCH_VHS_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `RetroGlitchVhsConfig`.
 */
export function normalizeRetroGlitchVhsConfig(
  input: Partial<RetroGlitchVhsConfig> | null | undefined,
): Readonly<RetroGlitchVhsConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_RETRO_GLITCH_VHS_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeMode(input.mode),
    intensity: roundTo(clampFinite(input.intensity, 0, 1, 0), 3),
    rgbShiftPx: roundTo(clampFinite(input.rgbShiftPx, 0, MAX_RGB_SHIFT_PX, 0), 1),
    scanlines: roundTo(clampFinite(input.scanlines, 0, 1, 0), 3),
    jitter: roundTo(clampFinite(input.jitter, 0, 1, 0), 3),
    seed: Math.round(clampFinite(input.seed, 0, MAX_SEED, DEFAULT_SEED)),
  });
}

export const RETRO_GLITCH_VHS_PRESETS: readonly RetroGlitchVhsPreset[] = Object.freeze([
  Object.freeze({
    id: 'vhs-tape-drift' as const,
    label: 'VHS Tape Drift',
    description:
      'Analog VHS playback with horizontal chroma shift (4px), subtle tracking jitter (40%), and scanlines (35%).',
    config: normalizeRetroGlitchVhsConfig({
      enabled: true,
      mode: 'vhs-tape',
      intensity: 0.65,
      rgbShiftPx: 4,
      scanlines: 0.35,
      jitter: 0.4,
      seed: DEFAULT_SEED,
    }),
  }),
  Object.freeze({
    id: 'rgb-chromatic-split' as const,
    label: 'RGB Chromatic Split',
    description:
      'Crisp radial and horizontal Red/Blue channel fringe separation (8px) for stylized lens aberration.',
    config: normalizeRetroGlitchVhsConfig({
      enabled: true,
      mode: 'chromatic-split',
      intensity: 0.7,
      rgbShiftPx: 8,
      scanlines: 0,
      jitter: 0,
      seed: DEFAULT_SEED,
    }),
  }),
  Object.freeze({
    id: 'crt-scanline-phosphor' as const,
    label: 'CRT Scanline Phosphor',
    description:
      'Retro CRT monitor emulation with alternating scanline darkening (75%), phosphor glow, and subtle vignette.',
    config: normalizeRetroGlitchVhsConfig({
      enabled: true,
      mode: 'crt-phosphor',
      intensity: 0.6,
      rgbShiftPx: 2,
      scanlines: 0.75,
      jitter: 0.1,
      seed: DEFAULT_SEED,
    }),
  }),
  Object.freeze({
    id: 'digital-datamosh-glitch' as const,
    label: 'Digital Datamosh Glitch',
    description:
      'Deterministic row-slice horizontal offset bursts (75% jitter) paired with 6px RGB chroma split.',
    config: normalizeRetroGlitchVhsConfig({
      enabled: true,
      mode: 'datamosh-glitch',
      intensity: 0.8,
      rgbShiftPx: 6,
      scanlines: 0.15,
      jitter: 0.75,
      seed: DEFAULT_SEED,
    }),
  }),
]);

export const RETRO_GLITCH_VHS_PRESET_MAP: ReadonlyMap<string, RetroGlitchVhsPreset> = new Map<
  string,
  RetroGlitchVhsPreset
>(RETRO_GLITCH_VHS_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup by ID.
 * Falls back cleanly to the first preset (`vhs-tape-drift`) for unknown or prototype keys.
 */
export function getRetroGlitchVhsPresetById(id: string): RetroGlitchVhsPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = RETRO_GLITCH_VHS_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return RETRO_GLITCH_VHS_PRESETS[0];
}

/**
 * Applies deterministic Retro Glitch, Chromatic Aberration, or VHS/CRT signal processing
 * to an RGBA pixel buffer without mutating the caller's buffer. Alpha is preserved verbatim.
 */
export function applyRetroGlitchVhsToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<RetroGlitchVhsConfig>,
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

  const norm = normalizeRetroGlitchVhsConfig(config);
  if (!norm.enabled || norm.intensity <= 0) {
    return exactCopy;
  }

  const out = new Uint8ClampedArray(rgba.length);
  const pixelBytes = width * height * 4;
  if (rgba.length > pixelBytes) {
    out.set(rgba.subarray(pixelBytes), pixelBytes);
  }

  const maxX = width - 1;
  const maxY = height - 1;
  const halfW = Math.max(1, width * 0.5);
  const halfH = Math.max(1, height * 0.5);
  const effIntensity = norm.intensity;
  const baseShiftPx = norm.rgbShiftPx * effIntensity;
  const effScanlines = norm.scanlines * effIntensity;
  const effJitter = norm.jitter * effIntensity;
  const seed = norm.seed;

  for (let y = 0; y < height; y += 1) {
    const rowBase = y * width;
    const ny = (y + 0.5 - halfH) / halfH; // [-1, 1]

    // Deterministic per-row horizontal offset depending on mode
    let rowOffsetPx = 0;
    if (norm.mode === 'vhs-tape') {
      const wave = Math.sin((y / Math.max(1, height)) * Math.PI * 6 + (seed % 97) * 0.1);
      const rowNoise = deterministicSignedHash(seed, y, 11);
      rowOffsetPx = Math.round((wave * 0.5 + rowNoise * 0.5) * effJitter * Math.max(2, width * 0.08));
    } else if (norm.mode === 'datamosh-glitch') {
      const band = Math.floor(y / 3);
      const gate = deterministicSignedHash(seed, band, 37);
      if (Math.abs(gate) > 1 - Math.max(0.25, effJitter * 0.85)) {
        const dir = deterministicSignedHash(seed, band, 73);
        rowOffsetPx = Math.round(dir * Math.max(2, width * 0.22) * Math.max(0.2, effJitter));
      }
    } else if (norm.mode === 'crt-phosphor' && effJitter > 0) {
      const micro = deterministicSignedHash(seed, y, 19);
      rowOffsetPx = Math.round(micro * effJitter * 2);
    }

    // Alternating scanline multiplier on odd rows
    const scanFactor = y % 2 === 1 ? Math.max(0.2, 1 - effScanlines * 0.55) : 1;

    for (let x = 0; x < width; x += 1) {
      const dstIdx = (rowBase + x) * 4;
      const nx = (x + 0.5 - halfW) / halfW; // [-1, 1]

      let shiftX = Math.round(baseShiftPx);
      let shiftY = 0;
      if (norm.mode === 'chromatic-split') {
        // Combine radial edge fringe with horizontal separation
        const radialScale = 0.5 + 0.5 * Math.min(1, Math.hypot(nx, ny));
        shiftX = Math.round(baseShiftPx * radialScale * (nx >= 0 ? 1 : -1));
        if (shiftX === 0 && baseShiftPx >= 0.5) {
          shiftX = Math.max(1, Math.round(baseShiftPx));
        }
        shiftY = Math.round(baseShiftPx * 0.25 * ny);
      }

      const gx = clampIndex(x + rowOffsetPx, maxX);
      const rx = clampIndex(gx + shiftX, maxX);
      const bx = clampIndex(gx - shiftX, maxX);
      const ry = clampIndex(y + shiftY, maxY);
      const by = clampIndex(y - shiftY, maxY);

      let r = rgba[(ry * width + rx) * 4];
      let g = rgba[(rowBase + gx) * 4 + 1];
      let b = rgba[(by * width + bx) * 4 + 2];

      if (norm.mode === 'vhs-tape') {
        // Subtle deterministic analog grain/snow
        const snow = deterministicSignedHash(seed, rowBase + x, 53) * 14 * effIntensity;
        r += snow;
        g += snow * 0.85;
        b += snow;
      } else if (norm.mode === 'crt-phosphor') {
        // Subtle phosphor aperture tint + radial CRT corner vignette
        const r2 = nx * nx + ny * ny;
        const vignette = Math.max(0.55, 1 - r2 * 0.22 * effIntensity);
        const phosphorBoost = 1 + 0.08 * effIntensity;
        const aperture = x % 3;
        r = r * vignette * (aperture === 0 ? phosphorBoost : 1);
        g = g * vignette * (aperture === 1 ? phosphorBoost : 1);
        b = b * vignette * (aperture === 2 ? phosphorBoost : 1);
      }

      out[dstIdx] = clampByte(r * scanFactor);
      out[dstIdx + 1] = clampByte(g * scanFactor);
      out[dstIdx + 2] = clampByte(b * scanFactor);
      // Preserve alpha verbatim
      out[dstIdx + 3] = rgba[dstIdx + 3];
    }
  }

  return out;
}

/**
 * Returns a concise human-readable summary of the active Retro Glitch & VHS/CRT Signal config.
 */
export function summarizeRetroGlitchVhsConfig(config: Partial<RetroGlitchVhsConfig>): string {
  const norm = normalizeRetroGlitchVhsConfig(config);
  if (!norm.enabled || norm.intensity <= 0) {
    return 'Bypass (clean signal)';
  }

  const intensityPct = Math.round(norm.intensity * 100);
  const rgbPx = Math.round(norm.rgbShiftPx);
  const scanPct = Math.round(norm.scanlines * 100);
  const jitterPct = Math.round(norm.jitter * 100);

  let modeLabel: string;
  switch (norm.mode) {
    case 'vhs-tape':
      modeLabel = 'VHS Tape';
      break;
    case 'chromatic-split':
      modeLabel = 'Chromatic Split';
      break;
    case 'crt-phosphor':
      modeLabel = 'CRT Phosphor';
      break;
    case 'datamosh-glitch':
      modeLabel = 'Datamosh Glitch';
      break;
  }

  return `${modeLabel} · ${intensityPct}% · RGB ${rgbPx}px · Scan ${scanPct}% · Jitter ${jitterPct}%`;
}

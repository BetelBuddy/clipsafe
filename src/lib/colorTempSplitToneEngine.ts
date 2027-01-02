/**
 * Pure, deterministic, zero-dependency, deeply frozen Video Color Temperature,
 * Split-Tone & Film Print LUT Matrix Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`Map.get`), never bracket indexing.
 * - Film print profile validation uses a strict typed `switch` statement.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - Caller `Uint8ClampedArray` buffers are never mutated and alpha is preserved verbatim.
 * - All exported presets and normalized configs are deeply frozen (`Object.freeze`).
 */

export type FilmPrintProfile =
  | 'neutral-rec709'
  | 'kodak-2383-teal-orange'
  | 'fuji-3513-emerald'
  | 'bleach-bypass-silver';

export type ColorTempSplitTonePresetId =
  | 'kodak-2383-cinema'
  | 'fuji-3513-cool-mint'
  | 'golden-hour-warmth'
  | 'noir-bleach-bypass';

export interface ColorTempSplitToneConfig {
  readonly enabled: boolean;
  /** Kelvin White Balance temperature shift (`-100..100`, cool blue ↔ warm amber). */
  readonly temperature: number;
  /** Green / Magenta tint shift (`-100..100`, green ↔ magenta). */
  readonly tint: number;
  /** Shadow split-tone hue angle in degrees (`0..360`). */
  readonly shadowHue: number;
  /** Shadow split-tone saturation percentage (`0..100`). */
  readonly shadowSat: number;
  /** Highlight split-tone hue angle in degrees (`0..360`). */
  readonly highlightHue: number;
  /** Highlight split-tone saturation percentage (`0..100`). */
  readonly highlightSat: number;
  /** Shadow/highlight split-tone balance pivot (`-100..100`). */
  readonly balance: number;
  /** Film print 3x3 color matrix emulation profile. */
  readonly printProfile: FilmPrintProfile;
  /** Dry/wet blend percentage (`0..100`). */
  readonly mix: number;
}

export interface ColorTempSplitTonePreset {
  readonly id: ColorTempSplitTonePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<ColorTempSplitToneConfig>;
}

const DEFAULT_SHADOW_HUE = 210;
const DEFAULT_HIGHLIGHT_HUE = 40;

type Matrix3x3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const IDENTITY_MATRIX: Matrix3x3 = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const KODAK_2383_MATRIX: Matrix3x3 = Object.freeze([
  1.12, -0.06, -0.06,
  -0.02, 1.04, -0.02,
  -0.08, 0.06, 1.02,
]);
const FUJI_3513_MATRIX: Matrix3x3 = Object.freeze([
  0.96, 0.03, 0.01,
  -0.03, 1.09, -0.04,
  -0.02, 0.07, 0.99,
]);
const BLEACH_BYPASS_MATRIX: Matrix3x3 = Object.freeze([
  0.567, 0.393, 0.04,
  0.117, 0.843, 0.04,
  0.117, 0.393, 0.49,
]);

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

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) {
    return x < edge0 ? 0 : 1;
  }
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function normalizePrintProfile(value: unknown): FilmPrintProfile {
  switch (value) {
    case 'neutral-rec709':
      return 'neutral-rec709';
    case 'kodak-2383-teal-orange':
      return 'kodak-2383-teal-orange';
    case 'fuji-3513-emerald':
      return 'fuji-3513-emerald';
    case 'bleach-bypass-silver':
      return 'bleach-bypass-silver';
    default:
      return 'neutral-rec709';
  }
}

function getPrintProfileLabel(profile: FilmPrintProfile): string {
  switch (profile) {
    case 'neutral-rec709':
      return 'Rec.709';
    case 'kodak-2383-teal-orange':
      return 'Kodak 2383';
    case 'fuji-3513-emerald':
      return 'Fuji 3513';
    case 'bleach-bypass-silver':
      return 'Bleach Bypass';
  }
}

function getPrintProfileMatrix(profile: FilmPrintProfile): Matrix3x3 {
  switch (profile) {
    case 'kodak-2383-teal-orange':
      return KODAK_2383_MATRIX;
    case 'fuji-3513-emerald':
      return FUJI_3513_MATRIX;
    case 'bleach-bypass-silver':
      return BLEACH_BYPASS_MATRIX;
    case 'neutral-rec709':
    default:
      return IDENTITY_MATRIX;
  }
}

/**
 * Converts a hue angle in degrees (`0..360`) into a saturated RGB triple in `[0, 1]`.
 */
function hueToRgb(hueDeg: number): readonly [number, number, number] {
  const h = (((hueDeg % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  if (h < 1) return [1, x, 0];
  if (h < 2) return [x, 1, 0];
  if (h < 3) return [0, 1, x];
  if (h < 4) return [0, x, 1];
  if (h < 5) return [x, 0, 1];
  return [1, 0, x];
}

function freezeConfig(
  config: ColorTempSplitToneConfig,
): Readonly<ColorTempSplitToneConfig> {
  return Object.freeze({
    enabled: config.enabled,
    temperature: config.temperature,
    tint: config.tint,
    shadowHue: config.shadowHue,
    shadowSat: config.shadowSat,
    highlightHue: config.highlightHue,
    highlightSat: config.highlightSat,
    balance: config.balance,
    printProfile: config.printProfile,
    mix: config.mix,
  });
}

const BYPASS_COLOR_TEMP_SPLIT_TONE_CONFIG: Readonly<ColorTempSplitToneConfig> = freezeConfig({
  enabled: false,
  temperature: 0,
  tint: 0,
  shadowHue: DEFAULT_SHADOW_HUE,
  shadowSat: 0,
  highlightHue: DEFAULT_HIGHLIGHT_HUE,
  highlightSat: 0,
  balance: 0,
  printProfile: 'neutral-rec709',
  mix: 0,
});

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, neutral Rec.709, `mix: 0`).
 */
export function createBypassColorTempSplitToneConfig(): Readonly<ColorTempSplitToneConfig> {
  return BYPASS_COLOR_TEMP_SPLIT_TONE_CONFIG;
}

/**
 * Validates and clamps any partial or untrusted configuration into a deeply frozen `ColorTempSplitToneConfig`.
 */
export function normalizeColorTempSplitToneConfig(
  input?: Partial<ColorTempSplitToneConfig> | null,
): Readonly<ColorTempSplitToneConfig> {
  if (!input || typeof input !== 'object') {
    return BYPASS_COLOR_TEMP_SPLIT_TONE_CONFIG;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    temperature: roundInt(clampFinite(input.temperature, -100, 100, 0)),
    tint: roundInt(clampFinite(input.tint, -100, 100, 0)),
    shadowHue: roundInt(clampFinite(input.shadowHue, 0, 360, DEFAULT_SHADOW_HUE)),
    shadowSat: roundInt(clampFinite(input.shadowSat, 0, 100, 0)),
    highlightHue: roundInt(clampFinite(input.highlightHue, 0, 360, DEFAULT_HIGHLIGHT_HUE)),
    highlightSat: roundInt(clampFinite(input.highlightSat, 0, 100, 0)),
    balance: roundInt(clampFinite(input.balance, -100, 100, 0)),
    printProfile: normalizePrintProfile(input.printProfile),
    mix: roundInt(clampFinite(input.mix, 0, 100, 0)),
  });
}

export const COLOR_TEMP_SPLIT_TONE_PRESETS: readonly ColorTempSplitTonePreset[] = Object.freeze([
  Object.freeze({
    id: 'kodak-2383-cinema' as const,
    label: 'Kodak 2383 Cinema',
    description:
      'Classic theatrical Kodak 2383 teal-and-orange print matrix with warm amber highlights and cool cyan shadows.',
    config: normalizeColorTempSplitToneConfig({
      enabled: true,
      temperature: 14,
      tint: -4,
      shadowHue: 205,
      shadowSat: 28,
      highlightHue: 38,
      highlightSat: 26,
      balance: 5,
      printProfile: 'kodak-2383-teal-orange',
      mix: 85,
    }),
  }),
  Object.freeze({
    id: 'fuji-3513-cool-mint' as const,
    label: 'Fuji 3513 Cool Mint',
    description:
      'Fuji 3513 print emulation featuring crisp emerald-mint shadow separation and subtle golden-neutral skin highlights.',
    config: normalizeColorTempSplitToneConfig({
      enabled: true,
      temperature: -18,
      tint: -12,
      shadowHue: 175,
      shadowSat: 30,
      highlightHue: 52,
      highlightSat: 18,
      balance: -10,
      printProfile: 'fuji-3513-emerald',
      mix: 80,
    }),
  }),
  Object.freeze({
    id: 'golden-hour-warmth' as const,
    label: 'Golden Hour Warmth',
    description:
      'Rich late-afternoon Kelvin warmth with sunset amber highlights balanced against gentle cobalt-blue shadows.',
    config: normalizeColorTempSplitToneConfig({
      enabled: true,
      temperature: 38,
      tint: 8,
      shadowHue: 230,
      shadowSat: 18,
      highlightHue: 34,
      highlightSat: 36,
      balance: 18,
      printProfile: 'neutral-rec709',
      mix: 90,
    }),
  }),
  Object.freeze({
    id: 'noir-bleach-bypass' as const,
    label: 'Noir Bleach Bypass',
    description:
      'High-contrast silver-retention bleach bypass matrix with cool slate shadows and restrained metallic highlights.',
    config: normalizeColorTempSplitToneConfig({
      enabled: true,
      temperature: -10,
      tint: 2,
      shadowHue: 215,
      shadowSat: 22,
      highlightHue: 45,
      highlightSat: 12,
      balance: -15,
      printProfile: 'bleach-bypass-silver',
      mix: 95,
    }),
  }),
]);

export const COLOR_TEMP_SPLIT_TONE_PRESET_MAP: ReadonlyMap<string, ColorTempSplitTonePreset> =
  new Map<string, ColorTempSplitTonePreset>(
    COLOR_TEMP_SPLIT_TONE_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-safe preset lookup via `ReadonlyMap.get`, falling back cleanly to the first preset.
 */
export function getColorTempSplitTonePresetById(id: string): ColorTempSplitTonePreset {
  if (typeof id === 'string') {
    const found = COLOR_TEMP_SPLIT_TONE_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return COLOR_TEMP_SPLIT_TONE_PRESETS[0];
}

function isEffectiveBypass(config: Readonly<ColorTempSplitToneConfig>): boolean {
  return (
    !config.enabled ||
    config.mix === 0 ||
    (config.temperature === 0 &&
      config.tint === 0 &&
      config.shadowSat === 0 &&
      config.highlightSat === 0 &&
      config.printProfile === 'neutral-rec709')
  );
}

/**
 * Applies Kelvin white-balance temperature/tint, luma-weighted shadow/highlight split-toning,
 * and a 3x3 film print color matrix with dry/wet mix to an RGBA pixel buffer.
 *
 * - Never mutates the input `rgba` buffer.
 * - Preserves the alpha channel verbatim for every pixel.
 * - Returns an exact copy on bypass or empty/mismatched/zero-dim buffers.
 */
export function applyColorTempSplitToneToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<ColorTempSplitToneConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Number.isFinite(width) ? Math.floor(width) : 0;
  const safeHeight = Number.isFinite(height) ? Math.floor(height) : 0;
  const expectedLength = safeWidth > 0 && safeHeight > 0 ? safeWidth * safeHeight * 4 : 0;

  if (expectedLength === 0 || rgba.length !== expectedLength) {
    return new Uint8ClampedArray(rgba);
  }

  const normalized = normalizeColorTempSplitToneConfig(config);
  if (isEffectiveBypass(normalized)) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(expectedLength);

  // White balance gains
  const tempNorm = normalized.temperature / 100;
  const tintNorm = normalized.tint / 100;
  const wbR = 1 + tempNorm * 0.28 + tintNorm * 0.09;
  const wbG = 1 + tempNorm * 0.04 - tintNorm * 0.18;
  const wbB = 1 - tempNorm * 0.28 + tintNorm * 0.09;

  // Split-tone precomputed tint vectors centered around 0.5
  const [sR, sG, sB] = hueToRgb(normalized.shadowHue);
  const [hR, hG, hB] = hueToRgb(normalized.highlightHue);
  const sOffR = sR - 0.5;
  const sOffG = sG - 0.5;
  const sOffB = sB - 0.5;
  const hOffR = hR - 0.5;
  const hOffG = hG - 0.5;
  const hOffB = hB - 0.5;
  const shadowStrength = (normalized.shadowSat / 100) * 0.42;
  const highlightStrength = (normalized.highlightSat / 100) * 0.42;
  const pivot = 0.5 - (normalized.balance / 100) * 0.25;
  const hasSplitTone = shadowStrength > 0 || highlightStrength > 0;

  // Film print 3x3 matrix
  const matrix = getPrintProfileMatrix(normalized.printProfile);
  const m00 = matrix[0];
  const m01 = matrix[1];
  const m02 = matrix[2];
  const m10 = matrix[3];
  const m11 = matrix[4];
  const m12 = matrix[5];
  const m20 = matrix[6];
  const m21 = matrix[7];
  const m22 = matrix[8];
  const applyMatrix = normalized.printProfile !== 'neutral-rec709';
  const isBleach = normalized.printProfile === 'bleach-bypass-silver';

  const wet = normalized.mix / 100;
  const dry = 1 - wet;

  for (let i = 0; i < expectedLength; i += 4) {
    const origR = rgba[i] / 255;
    const origG = rgba[i + 1] / 255;
    const origB = rgba[i + 2] / 255;

    // 1. White balance temperature & tint
    let r = clampUnit(origR * wbR);
    let g = clampUnit(origG * wbG);
    let b = clampUnit(origB * wbB);

    // 2. Rec.709 luma-weighted shadow/highlight split-toning
    if (hasSplitTone) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const shadowWeight = 1 - smoothstep(0, pivot + 0.25, luma);
      const highlightWeight = smoothstep(pivot - 0.25, 1, luma);
      const sAmt = shadowStrength * shadowWeight;
      const hAmt = highlightStrength * highlightWeight;

      r = clampUnit(r + sOffR * sAmt + hOffR * hAmt);
      g = clampUnit(g + sOffG * sAmt + hOffG * hAmt);
      b = clampUnit(b + sOffB * sAmt + hOffB * hAmt);
    }

    // 3. Film print 3x3 color matrix emulation
    if (applyMatrix) {
      const mr = clampUnit(m00 * r + m01 * g + m02 * b);
      const mg = clampUnit(m10 * r + m11 * g + m12 * b);
      const mb = clampUnit(m20 * r + m21 * g + m22 * b);

      if (isBleach) {
        // Gentle silver-retention contrast curve around 0.5
        r = clampUnit((mr - 0.5) * 1.18 + 0.5);
        g = clampUnit((mg - 0.5) * 1.18 + 0.5);
        b = clampUnit((mb - 0.5) * 1.18 + 0.5);
      } else {
        r = mr;
        g = mg;
        b = mb;
      }
    }

    // 4. Dry / wet blend & verbatim alpha preservation
    out[i] = clampByte((origR * dry + r * wet) * 255);
    out[i + 1] = clampByte((origG * dry + g * wet) * 255);
    out[i + 2] = clampByte((origB * dry + b * wet) * 255);
    out[i + 3] = rgba[i + 3];
  }

  return out;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/**
 * Formats a concise human-readable readout for the active Color Temp, Split-Tone & Film Print state.
 */
export function summarizeColorTempSplitToneConfig(
  config?: Partial<ColorTempSplitToneConfig> | null,
): string {
  const normalized = normalizeColorTempSplitToneConfig(config);
  if (isEffectiveBypass(normalized)) {
    return 'Bypass (neutral Rec.709)';
  }

  const profileLabel = getPrintProfileLabel(normalized.printProfile);
  return `${profileLabel} · Temp ${formatSigned(normalized.temperature)} · Tint ${formatSigned(normalized.tint)} · Bal ${formatSigned(normalized.balance)}% · Mix ${normalized.mix}%`;
}

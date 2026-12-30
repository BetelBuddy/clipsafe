/**
 * Pure, zero-dependency, deeply frozen 3-Way Lift/Gamma/Gain Color Wheels
 * & HSL Secondary Qualifier Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic `obj[key]` writes.
 * - Preset lookups use `ReadonlyMap` (`COLOR_WHEEL_PRESET_MAP`).
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects, nested wheel/qualifier configs, and returned
 *   sanitized grade objects / RGB tuples are deeply frozen via `Object.freeze`.
 */

export type ColorWheelPresetId =
  | 'neutral-rec709'
  | 'teal-orange-cinema'
  | 'warm-skin-isolate'
  | 'crisp-documentary';

export interface ColorWheelBalance {
  /** Red channel offset in `[-1, 1]`. */
  readonly r: number;
  /** Green channel offset in `[-1, 1]`. */
  readonly g: number;
  /** Blue channel offset in `[-1, 1]`. */
  readonly b: number;
  /** Master luminance offset for this tonal range in `[-1, 1]`. */
  readonly luma: number;
}

export interface HslQualifierConfig {
  /** Whether the secondary HSL qualifier matte is active. */
  readonly enabled: boolean;
  /** Target hue center in degrees `[0, 360)`. */
  readonly hueCenter: number;
  /** Half-width around `hueCenter` in degrees `[5, 180]`. */
  readonly hueWidth: number;
  /** Minimum saturation threshold in `[0, 1]`. */
  readonly satMin: number;
  /** Maximum saturation threshold in `[0, 1]`. */
  readonly satMax: number;
  /** Minimum luminance threshold in `[0, 1]`. */
  readonly lumMin: number;
  /** Maximum luminance threshold in `[0, 1]`. */
  readonly lumMax: number;
  /** Soft edge feather width in `[0.01, 0.5]`. */
  readonly feather: number;
  /** Invert the matte weight (`1 - mask`). */
  readonly invert: boolean;
  /** Preview the qualifier matte directly as grayscale `[0..255]`. */
  readonly mattePreview: boolean;
}

export interface ColorWheelGrade {
  /** Shadows (Lift) 3-way wheel. */
  readonly lift: ColorWheelBalance;
  /** Midtones (Gamma) 3-way wheel. */
  readonly gamma: ColorWheelBalance;
  /** Highlights (Gain) 3-way wheel. */
  readonly gain: ColorWheelBalance;
  /** White balance temperature in `[-100, 100]` (cool -> warm). */
  readonly temperature: number;
  /** White balance tint in `[-100, 100]` (green -> magenta). */
  readonly tint: number;
  /** Contrast multiplier in `[0.5, 2.0]` (1.0 = neutral). */
  readonly contrast: number;
  /** Saturation multiplier in `[0, 2.0]` (1.0 = neutral). */
  readonly saturation: number;
  /** Optional HSL secondary qualifier matte configuration. */
  readonly qualifier: HslQualifierConfig;
}

export interface ColorWheelPreset {
  readonly id: ColorWheelPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly grade: ColorWheelGrade;
}

export type RgbTuple = readonly [number, number, number];

export const DEFAULT_COLOR_WHEEL_PRESET_ID: ColorWheelPresetId = 'neutral-rec709';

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

function normalizeHueDeg(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const mod = ((value % 360) + 360) % 360;
  return Object.is(mod, -0) ? 0 : mod;
}

function freezeWheel(wheel: Partial<ColorWheelBalance> | null | undefined): ColorWheelBalance {
  const src = wheel && typeof wheel === 'object' ? wheel : undefined;
  return Object.freeze({
    r: roundTo(clampFinite(src?.r, -1, 1, 0), 4),
    g: roundTo(clampFinite(src?.g, -1, 1, 0), 4),
    b: roundTo(clampFinite(src?.b, -1, 1, 0), 4),
    luma: roundTo(clampFinite(src?.luma, -1, 1, 0), 4),
  });
}

function freezeQualifier(
  qualifier: Partial<HslQualifierConfig> | null | undefined,
): HslQualifierConfig {
  const src = qualifier && typeof qualifier === 'object' ? qualifier : undefined;
  const rawSatMin = clampFinite(src?.satMin, 0, 1, 0.15);
  const rawSatMax = clampFinite(src?.satMax, 0, 1, 0.85);
  const satMin = Math.min(rawSatMin, rawSatMax);
  const satMax = Math.max(rawSatMin, rawSatMax);

  const rawLumMin = clampFinite(src?.lumMin, 0, 1, 0.15);
  const rawLumMax = clampFinite(src?.lumMax, 0, 1, 0.85);
  const lumMin = Math.min(rawLumMin, rawLumMax);
  const lumMax = Math.max(rawLumMin, rawLumMax);

  return Object.freeze({
    enabled: Boolean(src?.enabled),
    hueCenter: roundTo(normalizeHueDeg(src?.hueCenter, 22), 2),
    hueWidth: roundTo(clampFinite(src?.hueWidth, 5, 180, 32), 2),
    satMin: roundTo(satMin, 4),
    satMax: roundTo(satMax, 4),
    lumMin: roundTo(lumMin, 4),
    lumMax: roundTo(lumMax, 4),
    feather: roundTo(clampFinite(src?.feather, 0.01, 0.5, 0.1), 4),
    invert: Boolean(src?.invert),
    mattePreview: Boolean(src?.mattePreview),
  });
}

/**
 * Sanitizes and deeply freezes any partial or untrusted `ColorWheelGrade`.
 * Guards against `NaN`, `Infinity`, out-of-range values, and prototype keys.
 */
export function sanitizeColorGrade(
  input?: Partial<ColorWheelGrade> | null,
): ColorWheelGrade {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    lift: freezeWheel(src?.lift),
    gamma: freezeWheel(src?.gamma),
    gain: freezeWheel(src?.gain),
    temperature: roundTo(clampFinite(src?.temperature, -100, 100, 0), 2),
    tint: roundTo(clampFinite(src?.tint, -100, 100, 0), 2),
    contrast: roundTo(clampFinite(src?.contrast, 0.5, 2.0, 1.0), 4),
    saturation: roundTo(clampFinite(src?.saturation, 0, 2.0, 1.0), 4),
    qualifier: freezeQualifier(src?.qualifier),
  });
}

/** Returns a deeply frozen neutral Rec.709 identity color grade. */
export function createNeutralColorGrade(): ColorWheelGrade {
  return NEUTRAL_REC709_GRADE;
}

const NEUTRAL_REC709_GRADE: ColorWheelGrade = sanitizeColorGrade({
  lift: { r: 0, g: 0, b: 0, luma: 0 },
  gamma: { r: 0, g: 0, b: 0, luma: 0 },
  gain: { r: 0, g: 0, b: 0, luma: 0 },
  temperature: 0,
  tint: 0,
  contrast: 1.0,
  saturation: 1.0,
  qualifier: {
    enabled: false,
    hueCenter: 22,
    hueWidth: 32,
    satMin: 0.15,
    satMax: 0.85,
    lumMin: 0.15,
    lumMax: 0.85,
    feather: 0.1,
    invert: false,
    mattePreview: false,
  },
});

const NEUTRAL_REC709_PRESET: ColorWheelPreset = Object.freeze({
  id: 'neutral-rec709',
  label: 'Neutral Rec.709',
  shortLabel: 'Neutral',
  description: 'Zero-offset Rec.709 reference grade with Lift, Gamma, Gain, and HSL Qualifier bypassed.',
  grade: NEUTRAL_REC709_GRADE,
});

const TEAL_ORANGE_CINEMA_PRESET: ColorWheelPreset = Object.freeze({
  id: 'teal-orange-cinema',
  label: 'Teal & Orange Cinema',
  shortLabel: 'Teal & Orange',
  description: 'Cool teal shadow lift balanced against warm amber highlights and punchy theatrical contrast.',
  grade: sanitizeColorGrade({
    lift: { r: -0.24, g: 0.04, b: 0.28, luma: -0.04 },
    gamma: { r: 0.04, g: 0.01, b: -0.04, luma: 0.02 },
    gain: { r: 0.22, g: 0.06, b: -0.18, luma: 0.06 },
    temperature: 6,
    tint: -4,
    contrast: 1.14,
    saturation: 1.12,
    qualifier: {
      enabled: false,
      hueCenter: 24,
      hueWidth: 32,
      satMin: 0.15,
      satMax: 0.85,
      lumMin: 0.15,
      lumMax: 0.85,
      feather: 0.1,
      invert: false,
      mattePreview: false,
    },
  }),
});

const WARM_SKIN_ISOLATE_PRESET: ColorWheelPreset = Object.freeze({
  id: 'warm-skin-isolate',
  label: 'Warm Skin-Tone Qualifier',
  shortLabel: 'Warm Skin',
  description: 'HSL secondary qualifier isolating natural skin hues (22° ±34°) for subtle warmth and clean roll-off.',
  grade: sanitizeColorGrade({
    lift: { r: 0.02, g: 0, b: -0.02, luma: 0 },
    gamma: { r: 0.12, g: 0.04, b: -0.08, luma: 0.04 },
    gain: { r: 0.08, g: 0.03, b: -0.05, luma: 0.02 },
    temperature: 10,
    tint: 4,
    contrast: 1.04,
    saturation: 1.06,
    qualifier: {
      enabled: true,
      hueCenter: 22,
      hueWidth: 34,
      satMin: 0.18,
      satMax: 0.78,
      lumMin: 0.2,
      lumMax: 0.88,
      feather: 0.12,
      invert: false,
      mattePreview: false,
    },
  }),
});

const CRISP_DOCUMENTARY_PRESET: ColorWheelPreset = Object.freeze({
  id: 'crisp-documentary',
  label: 'Crisp Documentary Broadcast',
  shortLabel: 'Crisp Doc',
  description: 'Clean Rec.709 broadcast contrast with anchored shadows, crisp highlights, and restrained saturation.',
  grade: sanitizeColorGrade({
    lift: { r: -0.02, g: -0.01, b: 0.02, luma: -0.04 },
    gamma: { r: 0, g: 0.01, b: 0, luma: 0.02 },
    gain: { r: 0.04, g: 0.03, b: 0.01, luma: 0.06 },
    temperature: 4,
    tint: 0,
    contrast: 1.1,
    saturation: 0.96,
    qualifier: {
      enabled: false,
      hueCenter: 22,
      hueWidth: 32,
      satMin: 0.15,
      satMax: 0.85,
      lumMin: 0.15,
      lumMax: 0.85,
      feather: 0.1,
      invert: false,
      mattePreview: false,
    },
  }),
});

/** Frozen list of 4 curated 3-Way Color Wheels & HSL Qualifier presets. */
export const COLOR_WHEEL_PRESETS: readonly ColorWheelPreset[] = Object.freeze([
  NEUTRAL_REC709_PRESET,
  TEAL_ORANGE_CINEMA_PRESET,
  WARM_SKIN_ISOLATE_PRESET,
  CRISP_DOCUMENTARY_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID (zero dynamic bracket indexing). */
export const COLOR_WHEEL_PRESET_MAP: ReadonlyMap<ColorWheelPresetId, ColorWheelPreset> = new Map(
  COLOR_WHEEL_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Resolves a color wheel preset by ID using `COLOR_WHEEL_PRESET_MAP`,
 * safely falling back to `'neutral-rec709'` for unknown, empty, or prototype keys.
 */
export function getColorWheelPreset(id: string | null | undefined): ColorWheelPreset {
  if (typeof id !== 'string') {
    return NEUTRAL_REC709_PRESET;
  }
  return COLOR_WHEEL_PRESET_MAP.get(id as ColorWheelPresetId) ?? NEUTRAL_REC709_PRESET;
}

/**
 * Converts normalized RGB `[0, 1]` to HSL (`h` in `[0, 360)`, `s` in `[0, 1]`, `l` in `[0, 1]`).
 */
function rgbUnitToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const delta = max - min;

  if (delta <= 1e-6) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hDeg: number;
  if (max === r) {
    hDeg = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
  } else if (max === g) {
    hDeg = ((b - r) / delta + 2) * 60;
  } else {
    hDeg = ((r - g) / delta + 4) * 60;
  }

  return { h: normalizeHueDeg(hDeg, 0), s: clampFinite(s, 0, 1, 0), l: clampFinite(l, 0, 1, 0) };
}

/** Smooth cubic Hermite interpolation (`smoothstep`) in `[0, 1]`. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clampFinite((x - edge0) / (edge1 - edge0), 0, 1, 0);
  return t * t * (3 - 2 * t);
}

/** Evaluates a feathered range membership weight in `[0, 1]`. */
function evaluateRangeWeight(value: number, min: number, max: number, feather: number): number {
  if (value >= min && value <= max) {
    return 1;
  }
  if (value < min) {
    return smoothstep(min - feather, min, value);
  }
  return 1 - smoothstep(max, max + feather, value);
}

/**
 * Evaluates the HSL Secondary Qualifier soft matte weight in `[0, 1]` for an RGB pixel.
 *
 * Accepts either 8-bit `0–255` RGB values or normalized `0–1` RGB values:
 * - When `normalized` is explicitly `true`, inputs are clamped to `[0, 1]`.
 * - When `normalized` is explicitly `false`, inputs are clamped to `[0, 255]` and divided by `255`.
 * - When `normalized` is omitted, inputs whose max channel is `<= 1` are treated as normalized `[0, 1]`;
 *   otherwise they are treated as `0–255`.
 *
 * Returns `1` when `qualifier.enabled` is `false` (meaning full-frame grade).
 */
export function evaluateHslQualifierMask(
  r: number,
  g: number,
  b: number,
  qualifier: Partial<HslQualifierConfig> | null | undefined,
  normalized?: boolean,
): number {
  const q = freezeQualifier(qualifier);
  if (!q.enabled) {
    return 1;
  }

  const rawR = typeof r === 'number' && Number.isFinite(r) ? r : 0;
  const rawG = typeof g === 'number' && Number.isFinite(g) ? g : 0;
  const rawB = typeof b === 'number' && Number.isFinite(b) ? b : 0;

  const isUnit =
    normalized === true ||
    (normalized !== false && Math.max(rawR, rawG, rawB) <= 1 && Math.min(rawR, rawG, rawB) >= 0);

  const nr = isUnit ? clampFinite(rawR, 0, 1, 0) : clampFinite(rawR, 0, 255, 0) / 255;
  const ng = isUnit ? clampFinite(rawG, 0, 1, 0) : clampFinite(rawG, 0, 255, 0) / 255;
  const nb = isUnit ? clampFinite(rawB, 0, 1, 0) : clampFinite(rawB, 0, 255, 0) / 255;

  const { h, s, l } = rgbUnitToHsl(nr, ng, nb);

  // Shortest circular angular distance on the 360° hue wheel
  const rawDiff = Math.abs(h - q.hueCenter);
  const hueDist = Math.min(rawDiff, 360 - rawDiff);
  const hueFeatherDeg = Math.max(1, q.feather * 90);
  const hueWeight =
    hueDist <= q.hueWidth
      ? 1
      : 1 - smoothstep(q.hueWidth, q.hueWidth + hueFeatherDeg, hueDist);

  const satWeight = evaluateRangeWeight(s, q.satMin, q.satMax, q.feather);
  const lumWeight = evaluateRangeWeight(l, q.lumMin, q.lumMax, q.feather);

  const rawMask = clampFinite(hueWeight * satWeight * lumWeight, 0, 1, 0);
  const finalMask = q.invert ? 1 - rawMask : rawMask;
  return roundTo(clampFinite(finalMask, 0, 1, 0), 4);
}

function isNeutralGrade(grade: ColorWheelGrade): boolean {
  return (
    grade.lift.r === 0 &&
    grade.lift.g === 0 &&
    grade.lift.b === 0 &&
    grade.lift.luma === 0 &&
    grade.gamma.r === 0 &&
    grade.gamma.g === 0 &&
    grade.gamma.b === 0 &&
    grade.gamma.luma === 0 &&
    grade.gain.r === 0 &&
    grade.gain.g === 0 &&
    grade.gain.b === 0 &&
    grade.gain.luma === 0 &&
    grade.temperature === 0 &&
    grade.tint === 0 &&
    grade.contrast === 1 &&
    grade.saturation === 1
  );
}

/**
 * Applies a 3-Way Lift/Gamma/Gain color grade + white balance + contrast + saturation
 * + optional HSL Secondary Qualifier matte blending to an 8-bit `[0, 255]` RGB pixel.
 *
 * Returns a deeply frozen, finite `[r, g, b]` tuple clamped to `[0, 255]`.
 */
export function applyColorWheelsToRgb(
  r: number,
  g: number,
  b: number,
  gradeInput?: Partial<ColorWheelGrade> | null,
): RgbTuple {
  const grade = sanitizeColorGrade(gradeInput);
  const inR = clampFinite(r, 0, 255, 0);
  const inG = clampFinite(g, 0, 255, 0);
  const inB = clampFinite(b, 0, 255, 0);

  const nr0 = inR / 255;
  const ng0 = inG / 255;
  const nb0 = inB / 255;

  const mask = grade.qualifier.enabled
    ? evaluateHslQualifierMask(inR, inG, inB, grade.qualifier, false)
    : 1;

  if (grade.qualifier.enabled && grade.qualifier.mattePreview) {
    const matteByte = Math.round(clampFinite(mask * 255, 0, 255, 0));
    return Object.freeze([matteByte, matteByte, matteByte]);
  }

  if (isNeutralGrade(grade) || mask <= 0) {
    return Object.freeze([Math.round(inR), Math.round(inG), Math.round(inB)]);
  }

  // 1. White balance offsets (temperature: warm R / cool B; tint: magenta R+B / green G)
  const tempNorm = grade.temperature / 100;
  const tintNorm = grade.tint / 100;
  const wbR = tempNorm * 0.14 + tintNorm * 0.06;
  const wbG = -tintNorm * 0.12;
  const wbB = -tempNorm * 0.14 + tintNorm * 0.06;

  // 2. Lift (shadows), Gain (highlights), and Gamma (midtones power curve) per channel
  const applyChannel = (
    c: number,
    liftOffset: number,
    gammaOffset: number,
    gainOffset: number,
    wbOffset: number,
  ): number => {
    const gainScale = Math.max(0.2, 1 + gainOffset * 0.5 + grade.gain.luma * 0.5);
    const liftAdd = (liftOffset + grade.lift.luma) * 0.25;
    // Standard ASC-CDL-inspired lift + gain mapping
    let v = c * gainScale + liftAdd * (1 - c) + wbOffset;
    v = clampFinite(v, 0, 1, 0);

    // Midtone gamma power: positive gamma brightens midtones (exponent < 1)
    const gammaSum = clampFinite(gammaOffset + grade.gamma.luma, -1, 1, 0);
    if (gammaSum !== 0 && v > 0 && v < 1) {
      const exponent = Math.pow(2, -gammaSum * 0.8);
      v = Math.pow(v, exponent);
    }

    // Contrast around 0.5 pivot
    v = (v - 0.5) * grade.contrast + 0.5;
    return clampFinite(v, 0, 1, 0);
  };

  let gr = applyChannel(nr0, grade.lift.r, grade.gamma.r, grade.gain.r, wbR);
  let gg = applyChannel(ng0, grade.lift.g, grade.gamma.g, grade.gain.g, wbG);
  let gb = applyChannel(nb0, grade.lift.b, grade.gamma.b, grade.gain.b, wbB);

  // 3. Rec.709 luminance-preserving saturation scaling
  const luma = 0.2126 * gr + 0.7152 * gg + 0.0722 * gb;
  gr = clampFinite(luma + (gr - luma) * grade.saturation, 0, 1, 0);
  gg = clampFinite(luma + (gg - luma) * grade.saturation, 0, 1, 0);
  gb = clampFinite(luma + (gb - luma) * grade.saturation, 0, 1, 0);

  // 4. Blend with original pixel using HSL qualifier soft matte weight
  const outR = Math.round(clampFinite((nr0 + (gr - nr0) * mask) * 255, 0, 255, 0));
  const outG = Math.round(clampFinite((ng0 + (gg - ng0) * mask) * 255, 0, 255, 0));
  const outB = Math.round(clampFinite((nb0 + (gb - nb0) * mask) * 255, 0, 255, 0));

  return Object.freeze([outR, outG, outB]);
}

/**
 * Builds a deterministic, sanitized CSS `filter` string from a `ColorWheelGrade`
 * (`contrast(...) saturate(...) brightness(...) hue-rotate(...)`) for zero-cost
 * real-time preview integration.
 */
export function buildColorWheelsCssFilter(
  gradeInput?: Partial<ColorWheelGrade> | null,
): string {
  const grade = sanitizeColorGrade(gradeInput);

  if (grade.qualifier.enabled && grade.qualifier.mattePreview) {
    return 'contrast(1.35) saturate(0.00) brightness(1.00) hue-rotate(0.0deg)';
  }

  const brightnessOffset =
    grade.lift.luma * 0.2 + grade.gamma.luma * 0.25 + grade.gain.luma * 0.25;
  const brightness = clampFinite(1 + brightnessOffset, 0.4, 1.8, 1);

  const contrast = clampFinite(
    grade.contrast + (grade.gain.luma - grade.lift.luma) * 0.15,
    0.5,
    2.0,
    1,
  );

  const saturation = clampFinite(grade.saturation, 0, 2.0, 1);

  // Approximate hue shift from temperature, tint, and chroma balance offsets
  const warmBias =
    grade.temperature * 0.18 +
    (grade.gain.r - grade.gain.b) * 14 +
    (grade.gamma.r - grade.gamma.b) * 10 -
    (grade.lift.b - grade.lift.r) * 8;
  const tintBias = grade.tint * 0.12 + (grade.gamma.g - grade.gain.g) * 8;
  const hueRotateDeg = clampFinite(-(warmBias * 0.5) + tintBias * 0.4, -45, 45, 0);

  return [
    `contrast(${roundTo(contrast, 2).toFixed(2)})`,
    `saturate(${roundTo(saturation, 2).toFixed(2)})`,
    `brightness(${roundTo(brightness, 2).toFixed(2)})`,
    `hue-rotate(${roundTo(hueRotateDeg, 1).toFixed(1)}deg)`,
  ].join(' ');
}

function isWheelActive(wheel: ColorWheelBalance): boolean {
  return wheel.r !== 0 || wheel.g !== 0 || wheel.b !== 0 || wheel.luma !== 0;
}

function formatSigned(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

/**
 * Formats a concise human-readable summary of the active 3-Way Color Wheels,
 * white balance, contrast/saturation, and HSL Secondary Qualifier state.
 */
export function summarizeColorGrade(
  gradeInput?: Partial<ColorWheelGrade> | null,
): string {
  const grade = sanitizeColorGrade(gradeInput);

  const activeWheels: string[] = [];
  if (isWheelActive(grade.lift)) activeWheels.push('Lift');
  if (isWheelActive(grade.gamma)) activeWheels.push('Gamma');
  if (isWheelActive(grade.gain)) activeWheels.push('Gain');

  const wheelsSummary =
    activeWheels.length > 0 ? `Wheels: ${activeWheels.join('/')}` : 'Wheels: Neutral';

  const wbSummary = `WB: ${formatSigned(grade.temperature)}T/${formatSigned(grade.tint)}G`;
  const toneSummary = `Con ${grade.contrast.toFixed(2)} · Sat ${grade.saturation.toFixed(2)}`;

  const qualifierSummary = grade.qualifier.enabled
    ? `HSL Qualifier: ${Math.round(grade.qualifier.hueCenter)}° ±${Math.round(grade.qualifier.hueWidth)}°${grade.qualifier.invert ? ' (Inv)' : ''}${grade.qualifier.mattePreview ? ' · Matte' : ''}`
    : 'HSL Qualifier: Off';

  return `${wheelsSummary} · ${wbSummary} · ${toneSummary} · ${qualifierSummary}`;
}

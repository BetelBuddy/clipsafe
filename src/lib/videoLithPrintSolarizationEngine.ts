/**
 * Pro-NLE Phase 148 — Pure Zero-Dep Video Optical Cinema Lith-Print Infective Development,
 * Sabattier Solarization & Split-Grade Darkroom Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/outputs/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, switch-validated operating modes, verbatim alpha
 * preservation, infectious shadow-toe bloom, Sabattier silver-halide reversal curve,
 * split-grade paper contrast & snatch-point highlight roll-off, deterministic darkroom
 * silver grain, CSS preview filter projection, bounded FFmpeg filtergraph builder,
 * and exact bit-identical non-mutating bypass.
 */

export const VIDEO_LITH_PRINT_SOLARIZATION_MODES = Object.freeze([
  'infectious-lith',
  'sabattier-reversal',
  'split-grade-darkroom',
  'bromoil-fiber',
] as const);

export type VideoLithPrintSolarizationMode =
  (typeof VIDEO_LITH_PRINT_SOLARIZATION_MODES)[number];

export type VideoLithPrintSolarizationPresetId =
  | 'warm_infectious_lith'
  | 'sabattier_silver_reversal'
  | 'split_grade_selenium'
  | 'high_key_bromoil'
  | 'soft_warmtone_fiber';

export interface VideoLithPrintSolarizationConfig {
  readonly enabled: boolean;
  readonly mode: VideoLithPrintSolarizationMode;
  /** Shadow toe infectious development bloom (0–100%). */
  readonly infectiousBloom: number;
  /** Sabattier solarization reversal luminance threshold (20–90%). */
  readonly sabattierThreshold: number;
  /** Sabattier silver reversal intensity (0–100%). */
  readonly sabattierAmount: number;
  /** Developer pull highlight snatch point (15–85%). */
  readonly snatchPoint: number;
  /** Split-grade paper contrast balance (-50 Grade 00 soft to +50 Grade 5 hard). */
  readonly splitGradeBalance: number;
  /** Warmth tint shift (-50 cool selenium to +50 infectious peach/amber). */
  readonly warmthTint: number;
  /** Organic darkroom silver-halide paper grain (0–100%). */
  readonly grainAmount: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic toggle visualizing infectious toe & Sabattier reversal boundary. */
  readonly showToneMap: boolean;
}

export interface VideoLithPrintSolarizationPreset {
  readonly id: VideoLithPrintSolarizationPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoLithPrintSolarizationConfig;
}

export interface VideoLithPrintSolarizationTelemetry {
  readonly bypassed: boolean;
  /** Effective mix-weighted shadow toe infectious bloom index (0–100). */
  readonly shadowToeBloomIndex: number;
  /** Active Sabattier reversal luminance threshold percentage (20–90%). */
  readonly sabattierReversalThresholdPct: number;
  /** Active developer pull highlight snatch point percentage (15–85%). */
  readonly highlightSnatchPointPct: number;
  /** Effective split-grade contrast ratio (1.0–6.0). */
  readonly splitGradeContrastRatio: number;
  /** Effective warmth tint shift in Kelvin-equivalent offset (-1800 to +1800 K). */
  readonly warmthTintShiftK: number;
}

export const VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS = Object.freeze({
  infectiousBloom: Object.freeze({ min: 0, max: 100, default: 0 }),
  sabattierThreshold: Object.freeze({ min: 20, max: 90, default: 58 }),
  sabattierAmount: Object.freeze({ min: 0, max: 100, default: 0 }),
  snatchPoint: Object.freeze({ min: 15, max: 85, default: 62 }),
  splitGradeBalance: Object.freeze({ min: -50, max: 50, default: 0 }),
  warmthTint: Object.freeze({ min: -50, max: 50, default: 0 }),
  grainAmount: Object.freeze({ min: 0, max: 100, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampUnit(value: number): number {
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
  return Math.round(value * factor) / factor;
}

/** Deterministic spatial grain hash in [-1, +1] with zero Math.random(). */
function deterministicSilverGrain(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = h ^ (h >> 16);
  return ((h & 0xffff) / 32767.5) - 1;
}

export function sanitizeVideoLithPrintSolarizationMode(
  mode: unknown,
): VideoLithPrintSolarizationMode {
  switch (mode) {
    case 'infectious-lith':
    case 'sabattier-reversal':
    case 'split-grade-darkroom':
    case 'bromoil-fiber':
      return mode;
    default:
      return 'infectious-lith';
  }
}

export function getVideoLithPrintSolarizationModeLabel(
  mode: VideoLithPrintSolarizationMode,
): string {
  switch (mode) {
    case 'infectious-lith':
      return 'Infectious Lith';
    case 'sabattier-reversal':
      return 'Sabattier Reversal';
    case 'split-grade-darkroom':
      return 'Split-Grade Darkroom';
    case 'bromoil-fiber':
      return 'Bromoil Fiber';
  }
}

export function createBypassVideoLithPrintSolarizationConfig(): VideoLithPrintSolarizationConfig {
  const b = VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS;
  return Object.freeze({
    enabled: false,
    mode: 'infectious-lith',
    infectiousBloom: b.infectiousBloom.default,
    sabattierThreshold: b.sabattierThreshold.default,
    sabattierAmount: b.sabattierAmount.default,
    snatchPoint: b.snatchPoint.default,
    splitGradeBalance: b.splitGradeBalance.default,
    warmthTint: b.warmthTint.default,
    grainAmount: b.grainAmount.default,
    mix: b.mix.default,
    showToneMap: false,
  });
}

export function sanitizeVideoLithPrintSolarizationConfig(
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): VideoLithPrintSolarizationConfig {
  const b = VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS;
  return Object.freeze({
    enabled: Boolean(input?.enabled),
    mode: sanitizeVideoLithPrintSolarizationMode(input?.mode),
    infectiousBloom: roundTo(
      clampFinite(
        input?.infectiousBloom,
        b.infectiousBloom.min,
        b.infectiousBloom.max,
        b.infectiousBloom.default,
      ),
      0,
    ),
    sabattierThreshold: roundTo(
      clampFinite(
        input?.sabattierThreshold,
        b.sabattierThreshold.min,
        b.sabattierThreshold.max,
        b.sabattierThreshold.default,
      ),
      0,
    ),
    sabattierAmount: roundTo(
      clampFinite(
        input?.sabattierAmount,
        b.sabattierAmount.min,
        b.sabattierAmount.max,
        b.sabattierAmount.default,
      ),
      0,
    ),
    snatchPoint: roundTo(
      clampFinite(
        input?.snatchPoint,
        b.snatchPoint.min,
        b.snatchPoint.max,
        b.snatchPoint.default,
      ),
      0,
    ),
    splitGradeBalance: roundTo(
      clampFinite(
        input?.splitGradeBalance,
        b.splitGradeBalance.min,
        b.splitGradeBalance.max,
        b.splitGradeBalance.default,
      ),
      0,
    ),
    warmthTint: roundTo(
      clampFinite(
        input?.warmthTint,
        b.warmthTint.min,
        b.warmthTint.max,
        b.warmthTint.default,
      ),
      0,
    ),
    grainAmount: roundTo(
      clampFinite(
        input?.grainAmount,
        b.grainAmount.min,
        b.grainAmount.max,
        b.grainAmount.default,
      ),
      0,
    ),
    mix: roundTo(clampFinite(input?.mix, b.mix.min, b.mix.max, b.mix.default), 0),
    showToneMap: Boolean(input?.showToneMap),
  });
}

export function isVideoLithPrintSolarizationBypassed(
  config: VideoLithPrintSolarizationConfig,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const VIDEO_LITH_PRINT_SOLARIZATION_PRESETS: readonly VideoLithPrintSolarizationPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'warm_infectious_lith',
      label: 'Warm Infectious Lith',
      description:
        'Classic over-exposed lith-print darkroom bath with deep infectious shadow bloom, creamy apricot-peach highlights pulled at 64% snatch point, and organic fiber grain.',
      config: sanitizeVideoLithPrintSolarizationConfig({
        enabled: true,
        mode: 'infectious-lith',
        infectiousBloom: 72,
        sabattierThreshold: 66,
        sabattierAmount: 14,
        snatchPoint: 64,
        splitGradeBalance: 22,
        warmthTint: 34,
        grainAmount: 36,
        mix: 92,
        showToneMap: false,
      }),
    }),
    Object.freeze({
      id: 'sabattier_silver_reversal',
      label: 'Sabattier Silver Reversal',
      description:
        'Man Ray darkroom flash-reexposure look combining 78% Sabattier silver-halide tone reversal at 52% threshold with crisp Mackie-line edge contrast and cool metallic silver sheen.',
      config: sanitizeVideoLithPrintSolarizationConfig({
        enabled: true,
        mode: 'sabattier-reversal',
        infectiousBloom: 38,
        sabattierThreshold: 52,
        sabattierAmount: 78,
        snatchPoint: 56,
        splitGradeBalance: 30,
        warmthTint: -14,
        grainAmount: 28,
        mix: 90,
        showToneMap: false,
      }),
    }),
    Object.freeze({
      id: 'split_grade_selenium',
      label: 'Split-Grade Selenium',
      description:
        'Dual-filter Grade 00 + Grade 5 enlarger print finished in archival selenium toner for velvety aubergine-cool blacks, sculpted midtone separation, and luminous highlight roll-off.',
      config: sanitizeVideoLithPrintSolarizationConfig({
        enabled: true,
        mode: 'split-grade-darkroom',
        infectiousBloom: 46,
        sabattierThreshold: 74,
        sabattierAmount: 8,
        snatchPoint: 70,
        splitGradeBalance: 16,
        warmthTint: -28,
        grainAmount: 20,
        mix: 88,
        showToneMap: false,
      }),
    }),
    Object.freeze({
      id: 'high_key_bromoil',
      label: 'High-Key Bromoil',
      description:
        'Pigment-inked bromoil transfer print with airy lifted highlights pulled early at 44% snatch point, soft Grade 00 tonal curve, and tactile stippled paper grain.',
      config: sanitizeVideoLithPrintSolarizationConfig({
        enabled: true,
        mode: 'bromoil-fiber',
        infectiousBloom: 32,
        sabattierThreshold: 72,
        sabattierAmount: 18,
        snatchPoint: 44,
        splitGradeBalance: -24,
        warmthTint: 18,
        grainAmount: 42,
        mix: 86,
        showToneMap: false,
      }),
    }),
    Object.freeze({
      id: 'soft_warmtone_fiber',
      label: 'Soft Warmtone Fiber',
      description:
        'Gentle chlorobromide warmtone baryta fiber print with subtle 28% infectious toe density, natural 68% highlight snatch, and fine museum-grade silver texture.',
      config: sanitizeVideoLithPrintSolarizationConfig({
        enabled: true,
        mode: 'split-grade-darkroom',
        infectiousBloom: 28,
        sabattierThreshold: 78,
        sabattierAmount: 0,
        snatchPoint: 68,
        splitGradeBalance: -10,
        warmthTint: 22,
        grainAmount: 18,
        mix: 82,
        showToneMap: false,
      }),
    }),
  ]);

export const VIDEO_LITH_PRINT_SOLARIZATION_PRESET_MAP: ReadonlyMap<
  string,
  VideoLithPrintSolarizationPreset
> = new Map(VIDEO_LITH_PRINT_SOLARIZATION_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoLithPrintSolarizationPresetById(
  id: string,
): VideoLithPrintSolarizationPreset | null {
  return VIDEO_LITH_PRINT_SOLARIZATION_PRESET_MAP.get(id) ?? null;
}

interface DarkroomModeProfile {
  readonly toePower: number;
  readonly reversalGain: number;
  readonly paperLift: number;
  readonly sepiaWeight: number;
  readonly contrastSlope: number;
}

function getDarkroomModeProfile(mode: VideoLithPrintSolarizationMode): DarkroomModeProfile {
  switch (mode) {
    case 'infectious-lith':
      return {
        toePower: 1.45,
        reversalGain: 0.75,
        paperLift: 0.035,
        sepiaWeight: 0.42,
        contrastSlope: 1.24,
      };
    case 'sabattier-reversal':
      return {
        toePower: 1.15,
        reversalGain: 1.25,
        paperLift: 0.015,
        sepiaWeight: 0.16,
        contrastSlope: 1.32,
      };
    case 'split-grade-darkroom':
      return {
        toePower: 1.25,
        reversalGain: 0.65,
        paperLift: 0.02,
        sepiaWeight: 0.22,
        contrastSlope: 1.18,
      };
    case 'bromoil-fiber':
      return {
        toePower: 0.95,
        reversalGain: 0.8,
        paperLift: 0.06,
        sepiaWeight: 0.34,
        contrastSlope: 0.94,
      };
  }
}

/**
 * Pure, deterministic, non-mutating RGBA darkroom processor for Lith-Print infective
 * development, Sabattier silver-halide solarization, and split-grade paper contrast.
 * Preserves alpha verbatim and returns exact bit-identical output on bypass.
 */
export function processVideoLithPrintSolarizationRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return out;
  }

  const cfg = sanitizeVideoLithPrintSolarizationConfig(input);
  if (isVideoLithPrintSolarizationBypassed(cfg)) {
    return out;
  }

  const profile = getDarkroomModeProfile(cfg.mode);
  const mixNorm = cfg.mix / 100;
  const bloomNorm = cfg.infectiousBloom / 100;
  const sabThreshold = cfg.sabattierThreshold / 100;
  const sabAmt = (cfg.sabattierAmount / 100) * profile.reversalGain;
  const snatchNorm = cfg.snatchPoint / 100;
  const gradeNorm = cfg.splitGradeBalance / 50; // -1..+1
  const warmNorm = cfg.warmthTint / 50; // -1..+1
  const grainNorm = (cfg.grainAmount / 100) * 0.12;
  const contrastFactor = Math.max(0.55, Math.min(2.4, profile.contrastSlope + gradeNorm * 0.48));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const srcR = rgba[idx] / 255;
      const srcG = rgba[idx + 1] / 255;
      const srcB = rgba[idx + 2] / 255;

      // Orthochromatic darkroom paper luminance sensitivity
      let luma = 0.24 * srcR + 0.66 * srcG + 0.1 * srcB;

      // 1. Split-grade paper contrast & snatch-point highlight roll-off
      const pivoted = (luma - 0.5) * contrastFactor + 0.5;
      luma = clampUnit(pivoted);
      if (luma > snatchNorm) {
        const excess = luma - snatchNorm;
        const headRoom = Math.max(0.08, 1 - snatchNorm);
        luma = snatchNorm + (excess / (1 + (excess / headRoom) * 1.45)) * headRoom;
      }

      // 2. Infectious shadow-toe acceleration (lith developer blackening in deep shadows)
      const toeZone = clampUnit(1 - luma / 0.48);
      const toeCrush = bloomNorm * 0.46 * Math.pow(toeZone, profile.toePower);
      luma = clampUnit(luma - toeCrush + profile.paperLift * (1 - toeZone));

      // 3. Sabattier solarization partial tonal reversal above threshold
      let reversalEnergy = 0;
      if (sabAmt > 0 && luma > sabThreshold) {
        const folded = Math.max(0, 1 - (luma - sabThreshold) / Math.max(0.1, 1 - sabThreshold));
        const reversedLuma = sabThreshold * (0.35 + 0.65 * folded);
        const blend = clampUnit(sabAmt);
        reversalEnergy = Math.abs(luma - reversedLuma) * blend;
        luma = clampUnit(luma + (reversedLuma - luma) * blend);
      }

      // 4. Deterministic silver-halide paper grain
      if (grainNorm > 0) {
        const grain = deterministicSilverGrain(x, y) * grainNorm * (0.55 + 0.45 * (1 - luma));
        luma = clampUnit(luma + grain);
      }

      if (cfg.showToneMap) {
        const toeMask = clampByte(toeCrush * 420);
        const revMask = clampByte(reversalEnergy * 480);
        const baseLuma = clampByte(luma * 190);
        out[idx] = clampByte(baseLuma + toeMask * 0.65);
        out[idx + 1] = clampByte(baseLuma + revMask * 0.75);
        out[idx + 2] = clampByte(baseLuma * 0.9);
        out[idx + 3] = rgba[idx + 3];
        continue;
      }

      // 5. Split-tone darkroom chemistry tint (warm infectious peach/amber vs cool selenium)
      const highlightWeight = clampUnit((luma - 0.25) / 0.75);
      const shadowWeight = clampUnit(1 - luma / 0.55);
      const warmShift = warmNorm * 0.16 + profile.sepiaWeight * 0.08 * (warmNorm >= 0 ? 1 : -0.4);

      const paperR = clampUnit(luma + warmShift * highlightWeight * 0.95 + (warmNorm < 0 ? 0.04 * shadowWeight : 0.05 * shadowWeight));
      const paperG = clampUnit(luma + warmShift * highlightWeight * 0.28 - (warmNorm < 0 ? 0.02 * shadowWeight : 0));
      const paperB = clampUnit(luma - warmShift * highlightWeight * 0.85 + (warmNorm < 0 ? 0.09 * shadowWeight : -0.04 * shadowWeight));

      const finalR = srcR + (paperR - srcR) * mixNorm;
      const finalG = srcG + (paperG - srcG) * mixNorm;
      const finalB = srcB + (paperB - srcB) * mixNorm;

      out[idx] = clampByte(finalR * 255);
      out[idx + 1] = clampByte(finalG * 255);
      out[idx + 2] = clampByte(finalB * 255);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Pure deterministic deeply frozen telemetry analyzer for live HUD badges.
 */
export function analyzeVideoLithPrintSolarizationTelemetry(
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): VideoLithPrintSolarizationTelemetry {
  const cfg = sanitizeVideoLithPrintSolarizationConfig(input);
  if (isVideoLithPrintSolarizationBypassed(cfg)) {
    return Object.freeze({
      bypassed: true,
      shadowToeBloomIndex: 0,
      sabattierReversalThresholdPct: cfg.sabattierThreshold,
      highlightSnatchPointPct: cfg.snatchPoint,
      splitGradeContrastRatio: 1,
      warmthTintShiftK: 0,
    });
  }

  const mixNorm = cfg.mix / 100;
  const profile = getDarkroomModeProfile(cfg.mode);

  const shadowToeBloomIndex = roundTo(
    Math.max(0, Math.min(100, cfg.infectiousBloom * mixNorm * (0.85 + profile.toePower * 0.12))),
    1,
  );
  const contrastBase =
    1.0 +
    ((cfg.splitGradeBalance + 50) / 100) * 3.2 * profile.contrastSlope +
    (cfg.infectiousBloom / 100) * 0.85;
  const splitGradeContrastRatio = roundTo(
    Math.max(1.0, Math.min(6.0, 1.0 + (contrastBase - 1.0) * mixNorm)),
    2,
  );
  const warmthTintShiftK = Math.round(
    Math.max(-1800, Math.min(1800, (cfg.warmthTint / 50) * 1650 * mixNorm)),
  );

  return Object.freeze({
    bypassed: false,
    shadowToeBloomIndex,
    sabattierReversalThresholdPct: roundTo(cfg.sabattierThreshold, 0),
    highlightSnatchPointPct: roundTo(cfg.snatchPoint, 0),
    splitGradeContrastRatio,
    warmthTintShiftK,
  });
}

/**
 * CSS/Canvas preview filter projection for instant real-time viewport preview.
 * Returns 'none' on bypass; always emits bounded finite CSS filter tokens.
 */
export function buildVideoLithPrintSolarizationCssFilter(
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): string {
  const cfg = sanitizeVideoLithPrintSolarizationConfig(input);
  if (isVideoLithPrintSolarizationBypassed(cfg)) {
    return 'none';
  }

  const mixNorm = cfg.mix / 100;
  const grayscale = Math.max(0, Math.min(1, 0.88 * mixNorm)).toFixed(2);
  const sepia = Math.max(
    0,
    Math.min(0.85, (cfg.warmthTint > 0 ? (cfg.warmthTint / 50) * 0.52 + 0.12 : 0.08) * mixNorm),
  ).toFixed(2);
  const contrast = Math.max(
    0.75,
    Math.min(
      1.95,
      1 + ((cfg.splitGradeBalance / 50) * 0.38 + (cfg.infectiousBloom / 100) * 0.25) * mixNorm,
    ),
  ).toFixed(2);
  const brightness = Math.max(
    0.75,
    Math.min(1.25, 1 + ((cfg.snatchPoint - 55) / 100) * 0.22 * mixNorm),
  ).toFixed(2);
  const hueDeg = Math.round(
    Math.max(-40, Math.min(40, (cfg.warmthTint < 0 ? cfg.warmthTint * 0.65 : cfg.warmthTint * 0.15) * mixNorm)),
  );
  const invert = Math.max(0, Math.min(0.45, (cfg.sabattierAmount / 100) * 0.32 * mixNorm)).toFixed(2);

  const tokens = [
    `grayscale(${grayscale})`,
    `sepia(${sepia})`,
    `contrast(${contrast})`,
    `brightness(${brightness})`,
  ];
  if (hueDeg !== 0) {
    tokens.push(`hue-rotate(${hueDeg}deg)`);
  }
  if (Number(invert) > 0) {
    tokens.push(`invert(${invert})`);
  }
  return tokens.join(' ');
}

/**
 * Bounded numeric FFmpeg filtergraph builder for offline export parity.
 * Returns 'null' on bypass; never emits NaN, Infinity, or unescaped user strings.
 */
export function buildVideoLithPrintSolarizationFiltergraph(
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): string {
  const cfg = sanitizeVideoLithPrintSolarizationConfig(input);
  if (isVideoLithPrintSolarizationBypassed(cfg)) {
    return 'null';
  }

  const mixNorm = cfg.mix / 100;
  const contrast = Math.max(
    0.7,
    Math.min(2.1, 1 + ((cfg.splitGradeBalance / 50) * 0.42 + (cfg.infectiousBloom / 100) * 0.28) * mixNorm),
  ).toFixed(3);
  const brightness = Math.max(
    -0.18,
    Math.min(0.18, ((cfg.snatchPoint - 55) / 100) * 0.16 * mixNorm),
  ).toFixed(3);
  const saturation = Math.max(0, Math.min(1, 1 - 0.85 * mixNorm)).toFixed(3);

  const toeOut = Math.max(0.02, Math.min(0.28, 0.25 - (cfg.infectiousBloom / 100) * 0.16 * mixNorm)).toFixed(3);
  const snatchX = Math.max(0.2, Math.min(0.85, cfg.snatchPoint / 100)).toFixed(3);
  const snatchY = Math.max(0.35, Math.min(0.95, Number(snatchX) + 0.08)).toFixed(3);

  const rh = Math.max(-0.22, Math.min(0.22, (cfg.warmthTint / 50) * 0.18 * mixNorm)).toFixed(3);
  const bh = Math.max(-0.22, Math.min(0.22, -(cfg.warmthTint / 50) * 0.18 * mixNorm)).toFixed(3);
  const rs = Math.max(-0.14, Math.min(0.14, (cfg.warmthTint / 50) * 0.1 * mixNorm)).toFixed(3);
  const bs = Math.max(-0.14, Math.min(0.14, -(cfg.warmthTint / 50) * 0.1 * mixNorm)).toFixed(3);

  const filters: string[] = [
    `eq=saturation=${saturation}:contrast=${contrast}:brightness=${brightness}`,
    `curves=m='0/0 0.25/${toeOut} ${snatchX}/${snatchY} 1/0.96'`,
  ];

  if (cfg.sabattierAmount > 0) {
    const thByte = Math.round(Math.max(40, Math.min(230, (cfg.sabattierThreshold / 100) * 255)));
    const sabWeight = Math.max(0.05, Math.min(1, (cfg.sabattierAmount / 100) * mixNorm)).toFixed(3);
    const expr = `if(gt(val\\,${thByte})\\,val*(1-${sabWeight})+(255-val)*${sabWeight}\\,val)`;
    filters.push(`lutrgb=r=${expr}:g=${expr}:b=${expr}`);
  }

  filters.push(`colorbalance=rs=${rs}:bs=${bs}:rh=${rh}:bh=${bh}`);

  if (cfg.mode === 'sabattier-reversal' || cfg.mode === 'split-grade-darkroom') {
    const sharpAmt = Math.max(0.2, Math.min(1.2, 0.35 + 0.45 * mixNorm)).toFixed(3);
    filters.push(`unsharp=5:5:${sharpAmt}:5:5:0`);
  }

  if (cfg.grainAmount > 0) {
    const noiseStrength = Math.round(Math.max(1, Math.min(36, (cfg.grainAmount / 100) * 28 * mixNorm)));
    filters.push(`noise=alls=${noiseStrength}:allf=t+u`);
  }

  if (cfg.showToneMap) {
    filters.push('format=gray,format=rgba');
  }

  return filters.join(',');
}

export function summarizeVideoLithPrintSolarizationConfig(
  input?: Partial<VideoLithPrintSolarizationConfig> | null,
): string {
  const cfg = sanitizeVideoLithPrintSolarizationConfig(input);
  if (isVideoLithPrintSolarizationBypassed(cfg)) {
    return 'Bypass (lith-print & Sabattier darkroom off)';
  }
  const modeLabel = getVideoLithPrintSolarizationModeLabel(cfg.mode);
  const gradeTag = cfg.splitGradeBalance > 0 ? `+${Math.round(cfg.splitGradeBalance)}` : `${Math.round(cfg.splitGradeBalance)}`;
  const toneMapTag = cfg.showToneMap ? ' · Tone Map' : '';
  return `${modeLabel} · Bloom ${Math.round(cfg.infectiousBloom)}% · Sabattier ${Math.round(cfg.sabattierAmount)}% @ ${Math.round(cfg.sabattierThreshold)}% · Snatch ${Math.round(cfg.snatchPoint)}% · Grade ${gradeTag} · Mix ${Math.round(cfg.mix)}%${toneMapTag}`;
}

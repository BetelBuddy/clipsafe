/**
 * Pro-NLE Phase 80: Pure Zero-Dep Video False-Color IRE Exposure,
 * Focus Peaking & Zebra Clipping Overlay Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and exposure zone telemetry.
 * - Prototype-safe `ReadonlyMap` preset lookup (`__proto__`, `constructor` safe).
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass when disabled or `overlayOpacity <= 0`.
 */

export type VideoFalseColorZebraMode =
  | 'ire-false-color'
  | 'zebra-highlight-clip'
  | 'focus-peaking-edge'
  | 'skin-tone-ire-band';

export type FocusPeakingColor = 'red' | 'green' | 'cyan' | 'yellow';

export type VideoFalseColorZebraPresetId =
  | 'atomos-ire-false-color'
  | 'broadcast-zebra-95'
  | 'cinema-focus-peaking'
  | 'portrait-skin-ire-check';

export interface VideoFalseColorZebraConfig {
  readonly enabled: boolean;
  readonly mode: VideoFalseColorZebraMode;
  /** Highlight zebra threshold in Rec.709 IRE (70..100, default 95). */
  readonly zebraIre: number;
  /** Lower-shadow crush zebra threshold in Rec.709 IRE (0..15, default 5). */
  readonly shadowClipIre: number;
  /** Sobel edge magnitude threshold for focus peaking (5..95, default 28). */
  readonly peakingThreshold: number;
  /** Focus peaking highlight tint color ('red' | 'green' | 'cyan' | 'yellow'). */
  readonly peakingColor: FocusPeakingColor;
  /** When true in focus-peaking mode, renders non-edge background as dimmed monochrome. */
  readonly monochromeBackground: boolean;
  /** Overlay blend opacity percentage (0..100%). */
  readonly overlayOpacity: number;
}

export interface VideoFalseColorZebraPreset {
  readonly id: VideoFalseColorZebraPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoFalseColorZebraConfig;
}

export interface VideoExposureZoneMetrics {
  /** Mean Rec.709 luminance across the frame in IRE (0..100). */
  readonly meanIre: number;
  /** Percentage of pixels in crushed blacks (<= shadowClipIre, 0..100). */
  readonly shadowCrushPct: number;
  /** Percentage of pixels in midtones (20..72 IRE, 0..100). */
  readonly midtonePct: number;
  /** Percentage of pixels in broadcast skin-tone exposure window (52..72 IRE, 0..100). */
  readonly skinZonePct: number;
  /** Percentage of pixels at or above highlight clip threshold (>= zebraIre, 0..100). */
  readonly highlightClipPct: number;
  /** Peak Rec.709 luminance in IRE (0..100). */
  readonly peakIre: number;
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

export function normalizeVideoFalseColorZebraMode(mode: unknown): VideoFalseColorZebraMode {
  switch (mode) {
    case 'ire-false-color':
    case 'zebra-highlight-clip':
    case 'focus-peaking-edge':
    case 'skin-tone-ire-band':
      return mode;
    default:
      return 'ire-false-color';
  }
}

export function normalizeFocusPeakingColor(color: unknown): FocusPeakingColor {
  switch (color) {
    case 'red':
    case 'green':
    case 'cyan':
    case 'yellow':
      return color;
    default:
      return 'red';
  }
}

function getModeLabel(mode: VideoFalseColorZebraMode): string {
  switch (mode) {
    case 'ire-false-color':
      return 'IRE False-Color';
    case 'zebra-highlight-clip':
      return 'Zebra Clipping';
    case 'focus-peaking-edge':
      return 'Focus Peaking';
    case 'skin-tone-ire-band':
      return 'Skin-Tone IRE Band';
  }
}

function getPeakingColorRgb(color: FocusPeakingColor): readonly [number, number, number] {
  switch (color) {
    case 'green':
      return [34, 238, 102];
    case 'cyan':
      return [32, 228, 248];
    case 'yellow':
      return [252, 228, 42];
    case 'red':
    default:
      return [244, 42, 54];
  }
}

function getPeakingColorLabel(color: FocusPeakingColor): string {
  switch (color) {
    case 'green':
      return 'Green';
    case 'cyan':
      return 'Cyan';
    case 'yellow':
      return 'Yellow';
    case 'red':
    default:
      return 'Red';
  }
}

/**
 * Broadcast 10-zone Atomos/cinema false-color IRE palette mapping Rec.709 IRE (0..100).
 * - 0..2 IRE: deep violet (absolute crush)
 * - 2..5 IRE: purple (crushed blacks)
 * - 5..20 IRE: deep blue (shadows)
 * - 20..38 IRE: cyan (dark midtones)
 * - 38..48 IRE: green (middle gray ~42 IRE)
 * - 48..58 IRE: neutral gray (upper midtones)
 * - 58..72 IRE: pink/warm-magenta (skin-tone zone)
 * - 72..88 IRE: yellow (bright highlights)
 * - 88..95 IRE: orange (near-clip)
 * - >= 95 IRE: crimson red (clipped whites)
 */
export function mapIreToFalseColorRgb(ire: number): readonly [number, number, number] {
  const clamped = clampFinite(ire, 0, 0, 100);
  if (clamped < 2) return [92, 0, 148];
  if (clamped < 5) return [138, 28, 212];
  if (clamped < 20) return [24, 64, 224];
  if (clamped < 38) return [0, 196, 224];
  if (clamped < 48) return [32, 196, 72];
  if (clamped < 58) return [144, 144, 144];
  if (clamped < 72) return [244, 130, 186];
  if (clamped < 88) return [248, 224, 48];
  if (clamped < 95) return [248, 128, 24];
  return [224, 20, 36];
}

function freezeConfig(cfg: VideoFalseColorZebraConfig): VideoFalseColorZebraConfig {
  return Object.freeze({
    enabled: Boolean(cfg.enabled),
    mode: normalizeVideoFalseColorZebraMode(cfg.mode),
    zebraIre: roundTo(clampFinite(cfg.zebraIre, 95, 70, 100), 1),
    shadowClipIre: roundTo(clampFinite(cfg.shadowClipIre, 5, 0, 15), 1),
    peakingThreshold: roundTo(clampFinite(cfg.peakingThreshold, 28, 5, 95), 1),
    peakingColor: normalizeFocusPeakingColor(cfg.peakingColor),
    monochromeBackground: Boolean(cfg.monochromeBackground),
    overlayOpacity: roundTo(clampFinite(cfg.overlayOpacity, 0, 0, 100), 1),
  });
}

function freezePreset(preset: VideoFalseColorZebraPreset): VideoFalseColorZebraPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const VIDEO_FALSE_COLOR_ZEBRA_PRESETS: readonly VideoFalseColorZebraPreset[] = Object.freeze(
  [
    freezePreset({
      id: 'atomos-ire-false-color',
      label: 'Atomos IRE False-Color',
      description: '10-zone Rec.709 broadcast false-color exposure map from crushed blacks to clipped whites.',
      config: {
        enabled: true,
        mode: 'ire-false-color',
        zebraIre: 95,
        shadowClipIre: 5,
        peakingThreshold: 28,
        peakingColor: 'red',
        monochromeBackground: false,
        overlayOpacity: 100,
      },
    }),
    freezePreset({
      id: 'broadcast-zebra-95',
      label: 'Broadcast Zebra 95%',
      description: 'Deterministic diagonal zebra warning stripes above 95 IRE and crushed shadows below 5 IRE.',
      config: {
        enabled: true,
        mode: 'zebra-highlight-clip',
        zebraIre: 95,
        shadowClipIre: 5,
        peakingThreshold: 28,
        peakingColor: 'yellow',
        monochromeBackground: false,
        overlayOpacity: 85,
      },
    }),
    freezePreset({
      id: 'cinema-focus-peaking',
      label: 'Cinema Focus Peaking',
      description: 'Sobel luminance edge detector highlighting crisp in-focus planes in cinema red over monochrome.',
      config: {
        enabled: true,
        mode: 'focus-peaking-edge',
        zebraIre: 95,
        shadowClipIre: 5,
        peakingThreshold: 28,
        peakingColor: 'red',
        monochromeBackground: true,
        overlayOpacity: 90,
      },
    }),
    freezePreset({
      id: 'portrait-skin-ire-check',
      label: 'Portrait Skin IRE Check',
      description: 'Isolates broadcast skin-tone exposure (52–72 IRE) in warm pink/amber against Rec.709 monochrome.',
      config: {
        enabled: true,
        mode: 'skin-tone-ire-band',
        zebraIre: 95,
        shadowClipIre: 5,
        peakingThreshold: 28,
        peakingColor: 'cyan',
        monochromeBackground: true,
        overlayOpacity: 90,
      },
    }),
  ],
);

export const VIDEO_FALSE_COLOR_ZEBRA_PRESET_MAP: ReadonlyMap<string, VideoFalseColorZebraPreset> =
  new Map(VIDEO_FALSE_COLOR_ZEBRA_PRESETS.map((preset) => [preset.id, preset]));

const DEFAULT_PRESET: VideoFalseColorZebraPreset = VIDEO_FALSE_COLOR_ZEBRA_PRESETS[0];

/**
 * Prototype-safe preset lookup by ID. Falls back to `atomos-ire-false-color`.
 */
export function getVideoFalseColorZebraPresetById(id: unknown): VideoFalseColorZebraPreset {
  if (typeof id !== 'string') {
    return DEFAULT_PRESET;
  }
  return VIDEO_FALSE_COLOR_ZEBRA_PRESET_MAP.get(id) ?? DEFAULT_PRESET;
}

const BYPASS_CONFIG: VideoFalseColorZebraConfig = freezeConfig({
  enabled: false,
  mode: 'ire-false-color',
  zebraIre: 95,
  shadowClipIre: 5,
  peakingThreshold: 28,
  peakingColor: 'red',
  monochromeBackground: false,
  overlayOpacity: 0,
});

export function createBypassVideoFalseColorZebraConfig(): VideoFalseColorZebraConfig {
  return BYPASS_CONFIG;
}

export function normalizeVideoFalseColorZebraConfig(
  input?: Partial<VideoFalseColorZebraConfig> | null,
): VideoFalseColorZebraConfig {
  if (!input || typeof input !== 'object') {
    return BYPASS_CONFIG;
  }
  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoFalseColorZebraMode(input.mode),
    zebraIre: input.zebraIre ?? 95,
    shadowClipIre: input.shadowClipIre ?? 5,
    peakingThreshold: input.peakingThreshold ?? 28,
    peakingColor: normalizeFocusPeakingColor(input.peakingColor),
    monochromeBackground: Boolean(input.monochromeBackground),
    overlayOpacity: input.overlayOpacity ?? (input.enabled ? 100 : 0),
  });
}

function computeRec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function blendChannel(src: number, overlay: number, alpha: number): number {
  return clampByte(src * (1 - alpha) + overlay * alpha);
}

/**
 * Pure non-mutating RGBA false-color IRE, zebra clipping, focus peaking, and skin-tone IRE band processor.
 * Preserves alpha channel verbatim and returns a bit-identical copy when disabled or `overlayOpacity <= 0`.
 */
export function applyVideoFalseColorZebraToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig?: Partial<VideoFalseColorZebraConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const safeW = Math.floor(clampFinite(width, 0, 0, 16384));
  const safeH = Math.floor(clampFinite(height, 0, 0, 16384));
  const pixelCount = safeW * safeH;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return out;
  }

  const config = normalizeVideoFalseColorZebraConfig(rawConfig);
  if (!config.enabled || config.overlayOpacity <= 0) {
    return out;
  }

  const opacity = config.overlayOpacity / 100;

  if (config.mode === 'focus-peaking-edge') {
    const lumaBuf = new Float32Array(pixelCount);
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      lumaBuf[i] = computeRec709Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    }

    const [peakR, peakG, peakB] = getPeakingColorRgb(config.peakingColor);
    const thresholdNorm = config.peakingThreshold;

    for (let y = 0; y < safeH; y += 1) {
      const yPrev = y > 0 ? y - 1 : 0;
      const yNext = y < safeH - 1 ? y + 1 : safeH - 1;
      for (let x = 0; x < safeW; x += 1) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x < safeW - 1 ? x + 1 : safeW - 1;

        const tl = lumaBuf[yPrev * safeW + xPrev];
        const tc = lumaBuf[yPrev * safeW + x];
        const tr = lumaBuf[yPrev * safeW + xNext];
        const ml = lumaBuf[y * safeW + xPrev];
        const mr = lumaBuf[y * safeW + xNext];
        const bl = lumaBuf[yNext * safeW + xPrev];
        const bc = lumaBuf[yNext * safeW + x];
        const br = lumaBuf[yNext * safeW + xNext];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        // Max theoretical Sobel magnitude for 0..255 luma is ~1020; normalize to 0..100
        const edgeScore = Math.min(100, (Math.hypot(gx, gy) / 1020) * 100);

        const idx = (y * safeW + x) * 4;
        const srcR = rgba[idx];
        const srcG = rgba[idx + 1];
        const srcB = rgba[idx + 2];

        if (edgeScore >= thresholdNorm) {
          out[idx] = blendChannel(srcR, peakR, opacity);
          out[idx + 1] = blendChannel(srcG, peakG, opacity);
          out[idx + 2] = blendChannel(srcB, peakB, opacity);
        } else if (config.monochromeBackground) {
          const dimmed = clampByte(lumaBuf[y * safeW + x] * 0.72);
          out[idx] = blendChannel(srcR, dimmed, opacity);
          out[idx + 1] = blendChannel(srcG, dimmed, opacity);
          out[idx + 2] = blendChannel(srcB, dimmed, opacity);
        }
        out[idx + 3] = rgba[idx + 3];
      }
    }
    return out;
  }

  for (let y = 0; y < safeH; y += 1) {
    for (let x = 0; x < safeW; x += 1) {
      const idx = (y * safeW + x) * 4;
      const srcR = rgba[idx];
      const srcG = rgba[idx + 1];
      const srcB = rgba[idx + 2];
      const luma = computeRec709Luma(srcR, srcG, srcB);
      const ire = (luma / 255) * 100;

      if (config.mode === 'ire-false-color') {
        const [fcR, fcG, fcB] = mapIreToFalseColorRgb(ire);
        out[idx] = blendChannel(srcR, fcR, opacity);
        out[idx + 1] = blendChannel(srcG, fcG, opacity);
        out[idx + 2] = blendChannel(srcB, fcB, opacity);
      } else if (config.mode === 'zebra-highlight-clip') {
        const stripeLight = (x + y) % 8 < 4;
        if (ire >= config.zebraIre) {
          const zVal = stripeLight ? 255 : 20;
          out[idx] = blendChannel(srcR, zVal, opacity);
          out[idx + 1] = blendChannel(srcG, zVal, opacity);
          out[idx + 2] = blendChannel(srcB, zVal, opacity);
        } else if (config.shadowClipIre > 0 && ire <= config.shadowClipIre) {
          const zR = stripeLight ? 56 : 16;
          const zG = stripeLight ? 152 : 24;
          const zB = stripeLight ? 255 : 48;
          out[idx] = blendChannel(srcR, zR, opacity);
          out[idx + 1] = blendChannel(srcG, zG, opacity);
          out[idx + 2] = blendChannel(srcB, zB, opacity);
        }
      } else if (config.mode === 'skin-tone-ire-band') {
        if (ire >= 52 && ire <= 72) {
          // Warm pink/amber highlight inside broadcast skin-tone exposure window
          out[idx] = blendChannel(srcR, 244, opacity);
          out[idx + 1] = blendChannel(srcG, 136, opacity);
          out[idx + 2] = blendChannel(srcB, 172, opacity);
        } else {
          const mono = clampByte(luma);
          out[idx] = blendChannel(srcR, mono, opacity);
          out[idx + 1] = blendChannel(srcG, mono, opacity);
          out[idx + 2] = blendChannel(srcB, mono, opacity);
        }
      }

      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

const ZERO_EXPOSURE_ZONES: VideoExposureZoneMetrics = Object.freeze({
  meanIre: 0,
  shadowCrushPct: 0,
  midtonePct: 0,
  skinZonePct: 0,
  highlightClipPct: 0,
  peakIre: 0,
});

/**
 * Pure exposure zone analyzer returning finite Rec.709 IRE telemetry.
 */
export function analyzeVideoExposureZones(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig?: Partial<VideoFalseColorZebraConfig> | null,
): VideoExposureZoneMetrics {
  const safeW = Math.floor(clampFinite(width, 0, 0, 16384));
  const safeH = Math.floor(clampFinite(height, 0, 0, 16384));
  const pixelCount = safeW * safeH;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return ZERO_EXPOSURE_ZONES;
  }

  const config = normalizeVideoFalseColorZebraConfig(rawConfig);
  const shadowThreshold = config.shadowClipIre;
  const highlightThreshold = config.zebraIre;

  let ireSum = 0;
  let peakIre = 0;
  let shadowCrushCount = 0;
  let midtoneCount = 0;
  let skinZoneCount = 0;
  let highlightClipCount = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const luma = computeRec709Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    const ire = clampFinite((luma / 255) * 100, 0, 0, 100);
    ireSum += ire;
    if (ire > peakIre) {
      peakIre = ire;
    }
    if (ire <= shadowThreshold) {
      shadowCrushCount += 1;
    }
    if (ire >= 20 && ire <= 72) {
      midtoneCount += 1;
    }
    if (ire >= 52 && ire <= 72) {
      skinZoneCount += 1;
    }
    if (ire >= highlightThreshold) {
      highlightClipCount += 1;
    }
  }

  return Object.freeze({
    meanIre: roundTo(clampFinite(ireSum / pixelCount, 0, 0, 100), 1),
    shadowCrushPct: roundTo(clampFinite((shadowCrushCount / pixelCount) * 100, 0, 0, 100), 1),
    midtonePct: roundTo(clampFinite((midtoneCount / pixelCount) * 100, 0, 0, 100), 1),
    skinZonePct: roundTo(clampFinite((skinZoneCount / pixelCount) * 100, 0, 0, 100), 1),
    highlightClipPct: roundTo(clampFinite((highlightClipCount / pixelCount) * 100, 0, 0, 100), 1),
    peakIre: roundTo(clampFinite(peakIre, 0, 0, 100), 1),
  });
}

/**
 * Concise human-readable status summary for VideoScopesPanel live region.
 */
export function summarizeVideoFalseColorZebraConfig(
  rawConfig?: Partial<VideoFalseColorZebraConfig> | null,
  zones?: VideoExposureZoneMetrics | null,
): string {
  const config = normalizeVideoFalseColorZebraConfig(rawConfig);
  if (!config.enabled || config.overlayOpacity <= 0) {
    return 'Bypass (no exposure overlay)';
  }

  const modeLabel = getModeLabel(config.mode);
  const baseParts: string[] = [modeLabel];

  if (config.mode === 'zebra-highlight-clip') {
    baseParts.push(`Zebra ${Math.round(config.zebraIre)} IRE`);
    baseParts.push(`Crush ${Math.round(config.shadowClipIre)} IRE`);
  } else if (config.mode === 'focus-peaking-edge') {
    baseParts.push(`Threshold ${Math.round(config.peakingThreshold)}%`);
    baseParts.push(`Tint ${getPeakingColorLabel(config.peakingColor)}`);
  } else if (config.mode === 'skin-tone-ire-band') {
    baseParts.push('52–72 IRE Skin Window');
  } else {
    baseParts.push('10-Zone Rec.709');
  }

  baseParts.push(`Opacity ${Math.round(config.overlayOpacity)}%`);

  if (zones) {
    baseParts.push(`Mean ${zones.meanIre.toFixed(1)} IRE`);
    baseParts.push(`Clip ${zones.highlightClipPct.toFixed(1)}%`);
  }

  return baseParts.join(' · ');
}

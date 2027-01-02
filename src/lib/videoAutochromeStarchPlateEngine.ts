/**
 * Pro-NLE Phase 152 — Pure Zero-Dep Video Optical Cinema
 * Autochrome Lumière Starch-Grain Pointillist Color Screen & Vintage Orthochromatic Plate Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/configs/telemetry/outputs, prototype-safe ReadonlyMap
 * preset lookups, strict Number.isFinite clamping, switch-validated operating modes,
 * verbatim alpha preservation, deterministic RGB dyed potato-starch mosaic tri-color
 * micro-screen modulation (orange-red / green / violet-blue grains with clumping scale),
 * orthochromatic red-insensitivity rolloff, emulsion silver-density toe/shoulder curve,
 * glass-plate halation/vignette, highlight blooming, optional ROI pixel-buffer processing,
 * diagnostic mosaic-split inspection, CSS preview filter projection, bounded FFmpeg
 * filtergraph builder, and exact bit-identical non-mutating bypass.
 */

export const VIDEO_AUTOCHROME_STARCH_PLATE_MODES = Object.freeze([
  'lumiere-1907-plate',
  'potato-starch-garden',
  'orthochromatic-silver',
  'pointillist-micro-screen',
] as const);

export type VideoAutochromeStarchPlateMode =
  (typeof VIDEO_AUTOCHROME_STARCH_PLATE_MODES)[number];

export type VideoAutochromeStarchPlatePresetId =
  | 'lumiere_1907_glass_plate'
  | 'warm_potato_starch_garden'
  | 'orthochromatic_silver_gelatin_tint'
  | 'high_density_pointillist_screen';

export interface VideoAutochromeStarchPlateConfig {
  readonly enabled: boolean;
  readonly mode: VideoAutochromeStarchPlateMode;
  /** Dyed potato-starch tri-color micro-screen modulation strength (0–100%). */
  readonly starchMosaicDensity: number;
  /** Spatial potato-starch grain clumping scale in pixels (0.5–4.0 px). */
  readonly grainClumpScale: number;
  /** Orthochromatic red-insensitivity spectral rolloff (0–100%). */
  readonly orthoRedRolloff: number;
  /** Glass-plate radial halation & corner optical vignette (0–100%). */
  readonly plateHalationVignette: number;
  /** Emulsion silver-density S-curve toe/shoulder compression (0–100%). */
  readonly silverDensityCurve: number;
  /** Warm glass-plate specular highlight blooming (0–100%). */
  readonly highlightBloom: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic split view: left = Autochrome starch-grain plate, right = orthochromatic silver plate. */
  readonly showMosaicSplit: boolean;
}

export interface VideoAutochromeStarchPlatePreset {
  readonly id: VideoAutochromeStarchPlatePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoAutochromeStarchPlateConfig;
}

export interface VideoAutochromeStarchPlateRoi {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface VideoAutochromeStarchPlateTelemetry {
  readonly bypassed: boolean;
  /** Effective starch-grain tri-color mosaic micro-contrast index (0–100). */
  readonly starchMosaicContrastIndex: number;
  /** Effective pointillist additive chromatic purity (0–100%). */
  readonly chromaticPurity: number;
  /** Orthochromatic blue-green vs red luminance balance ratio (0.50–1.50). */
  readonly orthochromaticLumaBalance: number;
  /** Effective emulsion silver-gelatin optical density D-max (1.00–3.10 logD). */
  readonly effectiveOpticalDensity: number;
  /** Effective glass-plate corner vignette falloff in stops (0.00–2.40 EV). */
  readonly plateVignetteStops: number;
}

export const VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS = Object.freeze({
  starchMosaicDensity: Object.freeze({ min: 0, max: 100, default: 0 }),
  grainClumpScale: Object.freeze({ min: 0.5, max: 4.0, default: 1.5 }),
  orthoRedRolloff: Object.freeze({ min: 0, max: 100, default: 0 }),
  plateHalationVignette: Object.freeze({ min: 0, max: 100, default: 0 }),
  silverDensityCurve: Object.freeze({ min: 0, max: 100, default: 0 }),
  highlightBloom: Object.freeze({ min: 0, max: 100, default: 0 }),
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

/** Deterministic spatial integer hash in [0, 1] with zero Math.random(). */
function deterministicStarchHash(cx: number, cy: number, salt: number): number {
  let h = (Math.imul(cx, 374761393) + Math.imul(cy, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

export function sanitizeVideoAutochromeStarchPlateMode(
  mode: unknown,
): VideoAutochromeStarchPlateMode {
  switch (mode) {
    case 'lumiere-1907-plate':
    case 'potato-starch-garden':
    case 'orthochromatic-silver':
    case 'pointillist-micro-screen':
      return mode;
    default:
      return 'lumiere-1907-plate';
  }
}

export function getVideoAutochromeStarchPlateModeLabel(
  mode: VideoAutochromeStarchPlateMode,
): string {
  switch (mode) {
    case 'lumiere-1907-plate':
      return '1907 Lumière Plate';
    case 'potato-starch-garden':
      return 'Potato-Starch Garden';
    case 'orthochromatic-silver':
      return 'Orthochromatic Silver';
    case 'pointillist-micro-screen':
      return 'Pointillist Micro-Screen';
  }
}

export function createBypassVideoAutochromeStarchPlateConfig(): VideoAutochromeStarchPlateConfig {
  return Object.freeze({
    enabled: false,
    mode: 'lumiere-1907-plate',
    starchMosaicDensity: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.starchMosaicDensity.default,
    grainClumpScale: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.grainClumpScale.default,
    orthoRedRolloff: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.orthoRedRolloff.default,
    plateHalationVignette: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.plateHalationVignette.default,
    silverDensityCurve: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.silverDensityCurve.default,
    highlightBloom: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.highlightBloom.default,
    mix: VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.mix.default,
    showMosaicSplit: false,
  });
}

export function sanitizeVideoAutochromeStarchPlateConfig(
  input?: Partial<VideoAutochromeStarchPlateConfig> | null,
): VideoAutochromeStarchPlateConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoAutochromeStarchPlateMode(src.mode),
    starchMosaicDensity: roundTo(
      clampFinite(
        src.starchMosaicDensity,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.starchMosaicDensity.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.starchMosaicDensity.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.starchMosaicDensity.default,
      ),
      1,
    ),
    grainClumpScale: roundTo(
      clampFinite(
        src.grainClumpScale,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.grainClumpScale.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.grainClumpScale.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.grainClumpScale.default,
      ),
      2,
    ),
    orthoRedRolloff: roundTo(
      clampFinite(
        src.orthoRedRolloff,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.orthoRedRolloff.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.orthoRedRolloff.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.orthoRedRolloff.default,
      ),
      1,
    ),
    plateHalationVignette: roundTo(
      clampFinite(
        src.plateHalationVignette,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.plateHalationVignette.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.plateHalationVignette.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.plateHalationVignette.default,
      ),
      1,
    ),
    silverDensityCurve: roundTo(
      clampFinite(
        src.silverDensityCurve,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.silverDensityCurve.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.silverDensityCurve.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.silverDensityCurve.default,
      ),
      1,
    ),
    highlightBloom: roundTo(
      clampFinite(
        src.highlightBloom,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.highlightBloom.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.highlightBloom.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.highlightBloom.default,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        src.mix,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.mix.min,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.mix.max,
        VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS.mix.default,
      ),
      1,
    ),
    showMosaicSplit: Boolean(src.showMosaicSplit),
  });
}

export function isVideoAutochromeStarchPlateBypassed(
  config: VideoAutochromeStarchPlateConfig,
): boolean {
  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  if (!safe.enabled || safe.mix <= 0) return true;
  if (safe.showMosaicSplit) return false;
  return (
    safe.starchMosaicDensity <= 0 &&
    safe.orthoRedRolloff <= 0 &&
    safe.plateHalationVignette <= 0 &&
    safe.silverDensityCurve <= 0 &&
    safe.highlightBloom <= 0
  );
}

export const VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS: ReadonlyArray<VideoAutochromeStarchPlatePreset> =
  Object.freeze([
    Object.freeze({
      id: 'lumiere_1907_glass_plate' as const,
      label: '1907 Lumière Autochrome Glass Plate',
      description:
        'Authentic 1907 Lyon glass-plate mosaic balancing orange-red, green, and violet-blue potato-starch grains with gentle orthochromatic red rolloff and silver-gelatin toe.',
      config: Object.freeze({
        enabled: true,
        mode: 'lumiere-1907-plate' as const,
        starchMosaicDensity: 72,
        grainClumpScale: 1.6,
        orthoRedRolloff: 36,
        plateHalationVignette: 42,
        silverDensityCurve: 54,
        highlightBloom: 34,
        mix: 92,
        showMosaicSplit: false,
      }),
    }),
    Object.freeze({
      id: 'warm_potato_starch_garden' as const,
      label: 'Warm Potato-Starch Garden',
      description:
        'Impressionist sunlit pastel Autochrome plate inspired by Albert Kahn botanical archives with blooming ivory highlights, warm amber-green starch clusters, and soft glass falloff.',
      config: Object.freeze({
        enabled: true,
        mode: 'potato-starch-garden' as const,
        starchMosaicDensity: 64,
        grainClumpScale: 2.1,
        orthoRedRolloff: 22,
        plateHalationVignette: 32,
        silverDensityCurve: 44,
        highlightBloom: 58,
        mix: 88,
        showMosaicSplit: false,
      }),
    }),
    Object.freeze({
      id: 'orthochromatic_silver_gelatin_tint' as const,
      label: 'Orthochromatic Silver-Gelatin Tint',
      description:
        'Early-century orthochromatic dry-plate aesthetic with pronounced red-channel darkening, luminous blue-violet skies, deep silver D-max shoulder, and subtle starch texture.',
      config: Object.freeze({
        enabled: true,
        mode: 'orthochromatic-silver' as const,
        starchMosaicDensity: 38,
        grainClumpScale: 1.25,
        orthoRedRolloff: 76,
        plateHalationVignette: 56,
        silverDensityCurve: 74,
        highlightBloom: 28,
        mix: 94,
        showMosaicSplit: false,
      }),
    }),
    Object.freeze({
      id: 'high_density_pointillist_screen' as const,
      label: 'High-Density Pointillist Screen',
      description:
        'Pronounced tri-color pointillist starch-grain micro-screen with tactile 2.6 px dye clumping, heightened additive chroma separation, and museum-lantern projection bloom.',
      config: Object.freeze({
        enabled: true,
        mode: 'pointillist-micro-screen' as const,
        starchMosaicDensity: 90,
        grainClumpScale: 2.6,
        orthoRedRolloff: 30,
        plateHalationVignette: 38,
        silverDensityCurve: 58,
        highlightBloom: 46,
        mix: 96,
        showMosaicSplit: false,
      }),
    }),
  ]);

const AUTOCHROME_PRESET_MAP: ReadonlyMap<string, VideoAutochromeStarchPlatePreset> = new Map(
  VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoAutochromeStarchPlatePresetById(
  id: string,
): VideoAutochromeStarchPlatePreset | undefined {
  return AUTOCHROME_PRESET_MAP.get(id);
}

interface AutochromeModeProfile {
  readonly orangeWeight: number;
  readonly greenWeight: number;
  readonly violetWeight: number;
  readonly chromaRetention: number;
  readonly warmPaperTintR: number;
  readonly warmPaperTintG: number;
  readonly warmPaperTintB: number;
}

function getAutochromeModeProfile(mode: VideoAutochromeStarchPlateMode): AutochromeModeProfile {
  switch (mode) {
    case 'lumiere-1907-plate':
      return {
        orangeWeight: 0.31,
        greenWeight: 0.39,
        violetWeight: 0.3,
        chromaRetention: 0.86,
        warmPaperTintR: 1.03,
        warmPaperTintG: 1.0,
        warmPaperTintB: 0.94,
      };
    case 'potato-starch-garden':
      return {
        orangeWeight: 0.34,
        greenWeight: 0.41,
        violetWeight: 0.25,
        chromaRetention: 0.95,
        warmPaperTintR: 1.06,
        warmPaperTintG: 1.02,
        warmPaperTintB: 0.91,
      };
    case 'orthochromatic-silver':
      return {
        orangeWeight: 0.22,
        greenWeight: 0.42,
        violetWeight: 0.36,
        chromaRetention: 0.56,
        warmPaperTintR: 0.99,
        warmPaperTintG: 1.0,
        warmPaperTintB: 0.97,
      };
    case 'pointillist-micro-screen':
      return {
        orangeWeight: 0.33,
        greenWeight: 0.35,
        violetWeight: 0.32,
        chromaRetention: 1.05,
        warmPaperTintR: 1.04,
        warmPaperTintG: 1.0,
        warmPaperTintB: 0.95,
      };
  }
}

export function analyzeVideoAutochromeStarchPlateTelemetry(
  config: VideoAutochromeStarchPlateConfig,
): VideoAutochromeStarchPlateTelemetry {
  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  const bypassed = isVideoAutochromeStarchPlateBypassed(safe);
  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      starchMosaicContrastIndex: 0,
      chromaticPurity: 100,
      orthochromaticLumaBalance: 1,
      effectiveOpticalDensity: 1,
      plateVignetteStops: 0,
    });
  }

  const mixFactor = safe.mix / 100;
  const profile = getAutochromeModeProfile(safe.mode);
  const clumpBoost = 0.72 + (safe.grainClumpScale - 0.5) * 0.14;

  const starchMosaicContrastIndex = roundTo(
    clampFinite(safe.starchMosaicDensity * clumpBoost * mixFactor, 0, 100, 0),
    1,
  );
  const chromaticPurity = roundTo(
    clampFinite(
      (100 - safe.orthoRedRolloff * 0.36 * mixFactor - safe.silverDensityCurve * 0.12 * mixFactor) *
        profile.chromaRetention,
      20,
      100,
      100,
    ),
    1,
  );
  const orthochromaticLumaBalance = roundTo(
    clampFinite(
      1 + (safe.orthoRedRolloff / 100) * 0.42 * mixFactor - (profile.orangeWeight - 0.3) * 0.6,
      0.5,
      1.5,
      1,
    ),
    2,
  );
  const effectiveOpticalDensity = roundTo(
    clampFinite(
      1.0 +
        (safe.silverDensityCurve / 100) * 1.45 * mixFactor +
        (safe.starchMosaicDensity / 100) * 0.38 * mixFactor,
      1.0,
      3.1,
      1.0,
    ),
    2,
  );
  const plateVignetteStops = roundTo(
    clampFinite((safe.plateHalationVignette / 100) * 2.2 * mixFactor, 0, 2.4, 0),
    2,
  );

  return Object.freeze({
    bypassed: false,
    starchMosaicContrastIndex,
    chromaticPurity,
    orthochromaticLumaBalance,
    effectiveOpticalDensity,
    plateVignetteStops,
  });
}

export function summarizeVideoAutochromeStarchPlateConfig(
  config: VideoAutochromeStarchPlateConfig,
): string {
  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  const telemetry = analyzeVideoAutochromeStarchPlateTelemetry(safe);
  if (telemetry.bypassed) {
    return 'Autochrome Lumière Plate · Bypass';
  }
  const modeLabel = getVideoAutochromeStarchPlateModeLabel(safe.mode);
  const splitTag = safe.showMosaicSplit ? ' · Mosaic Split' : '';
  return `Autochrome Lumière · ${modeLabel} · Starch ${Math.round(safe.starchMosaicDensity)}% (${safe.grainClumpScale.toFixed(1)}px) · Ortho ${Math.round(safe.orthoRedRolloff)}% · D-Max ${telemetry.effectiveOpticalDensity.toFixed(2)} · Mix ${Math.round(safe.mix)}%${splitTag}`;
}

export const getVideoAutochromeStarchPlateLiveStatus = summarizeVideoAutochromeStarchPlateConfig;

/** Emulsion silver-density S-curve toe/shoulder mapping in [0, 1]. */
function applySilverDensityCurve(v: number, strength: number): number {
  const x = clampUnit(v);
  if (strength <= 0) return x;
  const sCurve = x * x * (3 - 2 * x);
  const toeLift = 0.025 * strength * (1 - x) * (1 - x);
  const shoulderRoll = x > 0.8 ? (x - 0.8) * 0.16 * strength : 0;
  return clampUnit(x * (1 - strength * 0.58) + sCurve * (strength * 0.58) + toeLift - shoulderRoll);
}

/**
 * Applies deterministic Autochrome Lumière starch-grain mosaic & orthochromatic plate
 * synthesis to an RGBA frame buffer (with optional ROI).
 * Returns a new Uint8ClampedArray; never mutates the input buffer.
 * Preserves alpha verbatim and returns an exact bit-identical copy when bypassed.
 */
export function applyVideoAutochromeStarchPlateToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoAutochromeStarchPlateConfig,
  roi?: VideoAutochromeStarchPlateRoi | null,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(rgba);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return output;
  }
  const safeWidth = Math.floor(width);
  const safeHeight = Math.floor(height);
  if (output.length < safeWidth * safeHeight * 4) {
    return output;
  }

  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  if (isVideoAutochromeStarchPlateBypassed(safe)) {
    return output;
  }

  const startX = roi
    ? Math.max(0, Math.min(safeWidth, Math.floor(clampFinite(roi.x, 0, safeWidth, 0))))
    : 0;
  const startY = roi
    ? Math.max(0, Math.min(safeHeight, Math.floor(clampFinite(roi.y, 0, safeHeight, 0))))
    : 0;
  const endX = roi
    ? Math.max(
        startX,
        Math.min(safeWidth, Math.floor(startX + clampFinite(roi.width, 0, safeWidth, safeWidth))),
      )
    : safeWidth;
  const endY = roi
    ? Math.max(
        startY,
        Math.min(
          safeHeight,
          Math.floor(startY + clampFinite(roi.height, 0, safeHeight, safeHeight)),
        ),
      )
    : safeHeight;

  const profile = getAutochromeModeProfile(safe.mode);
  const mixFactor = safe.mix / 100;
  const mosaicFactor = safe.starchMosaicDensity / 100;
  const orthoFactor = safe.orthoRedRolloff / 100;
  const vigFactor = safe.plateHalationVignette / 100;
  const silverFactor = safe.silverDensityCurve / 100;
  const bloomFactor = safe.highlightBloom / 100;
  const clumpScale = safe.grainClumpScale;
  const midX = Math.floor(safeWidth / 2);
  const invHalfW = safeWidth > 1 ? 2 / (safeWidth - 1) : 1;
  const invHalfH = safeHeight > 1 ? 2 / (safeHeight - 1) : 1;
  const orangeCut = profile.orangeWeight;
  const greenCut = orangeCut + profile.greenWeight;

  for (let y = startY; y < endY; y++) {
    const ny = y * invHalfH - 1;
    const ny2 = ny * ny;
    const cellY = Math.floor(y / clumpScale);

    for (let x = startX; x < endX; x++) {
      const idx = (y * safeWidth + x) * 4;
      const r0 = rgba[idx] / 255;
      const g0 = rgba[idx + 1] / 255;
      const b0 = rgba[idx + 2] / 255;

      // 1. Orthochromatic spectral response (blue/green boosted, deep red attenuated)
      const orthoLuma = clampUnit(r0 * 0.14 + g0 * 0.56 + b0 * 0.3);
      const rec709Luma = clampUnit(r0 * 0.2126 + g0 * 0.7152 + b0 * 0.0722);
      const redDrop = r0 * (1 - orthoFactor * 0.34) + orthoLuma * (orthoFactor * 0.18);
      const greenShift = g0 * (1 + orthoFactor * 0.06) + b0 * (orthoFactor * 0.04);
      const blueLift = b0 * (1 + orthoFactor * 0.12) + g0 * (orthoFactor * 0.05);

      let wr = redDrop * profile.warmPaperTintR;
      let wg = greenShift * profile.warmPaperTintG;
      let wb = blueLift * profile.warmPaperTintB;

      // Mode chroma retention toward orthochromatic silver luminance
      const chromaMix = clampUnit(profile.chromaRetention);
      wr = orthoLuma + (wr - orthoLuma) * chromaMix;
      wg = orthoLuma + (wg - orthoLuma) * chromaMix;
      wb = orthoLuma + (wb - orthoLuma) * chromaMix;

      // 2. Deterministic potato-starch tri-color mosaic micro-screen (orange-red / green / violet-blue)
      const cellX = Math.floor(x / clumpScale);
      const grainClass = deterministicStarchHash(cellX, cellY, 17);
      const grainJitter = (deterministicStarchHash(cellX, cellY, 53) - 0.5) * 0.18;

      let screenR = 1;
      let screenG = 1;
      let screenB = 1;
      if (grainClass < orangeCut) {
        // Orange-red dyed starch grain
        screenR = 1.28 + grainJitter;
        screenG = 0.9 + grainJitter * 0.5;
        screenB = 0.68;
      } else if (grainClass < greenCut) {
        // Green dyed starch grain
        screenR = 0.78;
        screenG = 1.24 + grainJitter;
        screenB = 0.86;
      } else {
        // Violet-blue dyed starch grain
        screenR = 0.88;
        screenG = 0.78;
        screenB = 1.28 + grainJitter;
      }

      // Carbon-black lampblack interstitial filler micro-modulation
      const interstitial = 1 - mosaicFactor * 0.08 * deterministicStarchHash(x, y, 97);
      const m = mosaicFactor * 0.62;
      wr = wr * (1 - m + m * screenR) * interstitial;
      wg = wg * (1 - m + m * screenG) * interstitial;
      wb = wb * (1 - m + m * screenB) * interstitial;

      // 3. Emulsion silver-density toe/shoulder S-curve
      wr = applySilverDensityCurve(wr, silverFactor);
      wg = applySilverDensityCurve(wg, silverFactor);
      wb = applySilverDensityCurve(wb, silverFactor);

      // 4. Warm glass-plate highlight blooming
      if (bloomFactor > 0 && rec709Luma > 0.52) {
        const bloomAmt = Math.pow((rec709Luma - 0.52) / 0.48, 1.5) * bloomFactor * 0.24;
        wr = clampUnit(wr + bloomAmt * 1.08);
        wg = clampUnit(wg + bloomAmt * 0.98);
        wb = clampUnit(wb + bloomAmt * 0.78);
      }

      // 5. Glass-plate radial halation & corner vignette
      if (vigFactor > 0) {
        const nx = x * invHalfW - 1;
        const r2 = Math.min(2, nx * nx + ny2);
        const falloff = clampUnit(1 - r2 * 0.34 * vigFactor);
        wr *= falloff;
        wg *= falloff;
        wb *= falloff * (1 - 0.04 * vigFactor * Math.min(1, r2));
      }

      // 6. Diagnostic mosaic split: right half visualizes orthochromatic silver-gelatin plate
      if (safe.showMosaicSplit && x >= midX) {
        const silverPlate = applySilverDensityCurve(orthoLuma, Math.max(0.35, silverFactor));
        wr = clampUnit(silverPlate * 1.02);
        wg = clampUnit(silverPlate * 1.0);
        wb = clampUnit(silverPlate * 0.94);
      }

      output[idx] = clampByte((r0 * (1 - mixFactor) + wr * mixFactor) * 255);
      output[idx + 1] = clampByte((g0 * (1 - mixFactor) + wg * mixFactor) * 255);
      output[idx + 2] = clampByte((b0 * (1 - mixFactor) + wb * mixFactor) * 255);
      output[idx + 3] = rgba[idx + 3];
    }
  }

  return output;
}

export function buildVideoAutochromeStarchPlateCssFilter(
  config: VideoAutochromeStarchPlateConfig,
): string {
  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  if (isVideoAutochromeStarchPlateBypassed(safe)) {
    return 'none';
  }
  const m = safe.mix / 100;
  const sepia = roundTo(clampFinite(0.18 + (safe.starchMosaicDensity / 100) * 0.28, 0, 0.55, 0.2) * m, 2);
  const contrast = roundTo(1 + (safe.silverDensityCurve / 100) * 0.22 * m, 2);
  const saturate = roundTo(
    clampFinite(
      1 - (safe.orthoRedRolloff / 100) * 0.34 * m + (safe.highlightBloom / 100) * 0.1 * m,
      0.55,
      1.25,
      1,
    ),
    2,
  );
  const brightness = roundTo(1 + (safe.highlightBloom / 100) * 0.06 * m, 2);
  return `sepia(${sepia}) contrast(${contrast}) saturate(${saturate}) brightness(${brightness})`;
}

export function buildVideoAutochromeStarchPlateFiltergraph(
  config: VideoAutochromeStarchPlateConfig,
): string {
  const safe = sanitizeVideoAutochromeStarchPlateConfig(config);
  if (isVideoAutochromeStarchPlateBypassed(safe)) {
    return 'null';
  }
  const m = safe.mix / 100;
  const profile = getAutochromeModeProfile(safe.mode);
  const rr = roundTo(
    clampFinite(1 - (safe.orthoRedRolloff / 100) * 0.26 * m, 0.6, 1.15, 1),
    3,
  );
  const rg = roundTo(clampFinite((safe.orthoRedRolloff / 100) * 0.16 * m, 0, 0.25, 0), 3);
  const gg = roundTo(clampFinite(1 + (profile.greenWeight - 0.38) * 0.2 * m, 0.85, 1.15, 1), 3);
  const bb = roundTo(clampFinite(1 + (safe.orthoRedRolloff / 100) * 0.1 * m, 0.85, 1.2, 1), 3);
  const contrast = roundTo(1 + (safe.silverDensityCurve / 100) * 0.18 * m, 2);
  const sat = roundTo(
    clampFinite(profile.chromaRetention - (safe.orthoRedRolloff / 100) * 0.22 * m, 0.45, 1.2, 1),
    2,
  );
  const noiseStrength = Math.round(
    clampFinite((safe.starchMosaicDensity / 100) * 18 * m, 0, 24, 0),
  );
  const vignetteAngle = roundTo(
    clampFinite((safe.plateHalationVignette / 100) * 0.65 * m, 0, 0.9, 0),
    3,
  );

  const stages: string[] = [
    `colorchannelmixer=rr=${rr}:rg=${rg}:gg=${gg}:bb=${bb}`,
    `eq=contrast=${contrast}:saturation=${sat}`,
  ];
  if (noiseStrength > 0) {
    stages.push(`noise=alls=${noiseStrength}:allf=t+u`);
  }
  if (vignetteAngle > 0) {
    stages.push(`vignette=angle=${vignetteAngle}`);
  }
  return stages.join(',');
}

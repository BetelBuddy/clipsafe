/**
 * Pro-NLE Phase 156 — Pure Zero-Dep Video Optical Cinema
 * Daguerreotype Mercury-Vapor Silvered Copper Plate & Specular Angle-Shift Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/modes/bounds/presets/configs/telemetry/outputs, prototype-safe
 * ReadonlyMap preset lookups, strict Number.isFinite clamping, switch-validated
 * operating modes, verbatim alpha preservation, 1839 orthochromatic blue/UV halide
 * sensitivity, mercury-vapor silver-mirror reflectance & grazing specular angle-shift
 * inversion, deterministic fine velvet-buffing micro-striations, mercury-amalgam
 * highlight halation bloom, oxidized copper-plate rim tarnish vignette, diagnostic
 * specular angle-inversion overlay, optional ROI processing, CSS preview helper,
 * bounded numeric FFmpeg filtergraph builder, and exact bit-identical non-mutating bypass.
 */

export const VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES = Object.freeze([
  'becquerel-warm-silver',
  'mercury-vapor-mirror',
  'gold-chloride-gilded',
  'tarnished-copper-edge',
] as const);

export type VideoDaguerreotypeSilverPlateMode =
  (typeof VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES)[number];

export type VideoDaguerreotypeSilverPlatePresetId =
  | 'paris_1839_mercury_mirror'
  | 'becquerel_warm_heirloom'
  | 'gold_chloride_salon'
  | 'tarnished_copper_archive';

export interface VideoDaguerreotypeSilverPlateConfig {
  readonly enabled: boolean;
  readonly mode: VideoDaguerreotypeSilverPlateMode;
  /** Polished silver-mercury mirror reflectance & metallic sheen (0–100%). */
  readonly silverReflectivity: number;
  /** Viewing-angle specular reflection inversion shift (-100 to +100°). */
  readonly specularAngleShift: number;
  /** 1839 blue/UV-sensitive orthochromatic silver-iodide emulsion weighting (0–100%). */
  readonly orthoBlueWeight: number;
  /** Deterministic fine velvet-buffing micro-striations across the silver plate (0–100%). */
  readonly buffingStriations: number;
  /** Oxidized copper-plate edge vignette & bronze/verdigris rim patina (0–100%). */
  readonly copperEdgeTarnish: number;
  /** Mercury-amalgam highlight bloom / specular halation glow (0–100%). */
  readonly highlightHalation: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic overlay visualizing specular angle-inversion & silver-amalgam reflectance zones. */
  readonly showSpecularMap: boolean;
}

export interface VideoDaguerreotypeSilverPlatePreset {
  readonly id: VideoDaguerreotypeSilverPlatePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoDaguerreotypeSilverPlateConfig;
}

export interface VideoDaguerreotypeSilverPlateRoi {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface VideoDaguerreotypeSilverPlateTelemetry {
  readonly bypassed: boolean;
  /** Effective silver-mercury mirror reflectance index (0–100). */
  readonly silverReflectivityIndex: number;
  /** Specular grazing-angle inversion percentage (0–100%). */
  readonly specularInversionPct: number;
  /** Orthochromatic blue/UV spectral shift in nanometers (0–120 nm). */
  readonly orthoBlueShiftNm: number;
  /** Fine plate buffing micro-striation density (0–120 lines/mm). */
  readonly buffingDensityLpm: number;
  /** Oxidized copper-plate edge tarnish vignette falloff in stops (0.00–2.60 EV). */
  readonly copperTarnishStops: number;
}

export const VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS = Object.freeze({
  silverReflectivity: Object.freeze({ min: 0, max: 100, default: 0 }),
  specularAngleShift: Object.freeze({ min: -100, max: 100, default: 0 }),
  orthoBlueWeight: Object.freeze({ min: 0, max: 100, default: 0 }),
  buffingStriations: Object.freeze({ min: 0, max: 100, default: 0 }),
  copperEdgeTarnish: Object.freeze({ min: 0, max: 100, default: 0 }),
  highlightHalation: Object.freeze({ min: 0, max: 100, default: 0 }),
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function sanitizeVideoDaguerreotypeSilverPlateMode(
  mode: unknown,
): VideoDaguerreotypeSilverPlateMode {
  switch (mode) {
    case 'becquerel-warm-silver':
    case 'mercury-vapor-mirror':
    case 'gold-chloride-gilded':
    case 'tarnished-copper-edge':
      return mode;
    default:
      return 'mercury-vapor-mirror';
  }
}

export function getVideoDaguerreotypeSilverPlateModeLabel(
  mode: VideoDaguerreotypeSilverPlateMode,
): string {
  switch (mode) {
    case 'becquerel-warm-silver':
      return 'Becquerel Warm Silver';
    case 'mercury-vapor-mirror':
      return 'Mercury-Vapor Mirror';
    case 'gold-chloride-gilded':
      return 'Gold-Chloride Gilded';
    case 'tarnished-copper-edge':
      return 'Tarnished Copper Edge';
  }
}

export function createBypassVideoDaguerreotypeSilverPlateConfig(): VideoDaguerreotypeSilverPlateConfig {
  return Object.freeze({
    enabled: false,
    mode: 'mercury-vapor-mirror',
    silverReflectivity: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.silverReflectivity.default,
    specularAngleShift: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.specularAngleShift.default,
    orthoBlueWeight: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.orthoBlueWeight.default,
    buffingStriations: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.buffingStriations.default,
    copperEdgeTarnish: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.copperEdgeTarnish.default,
    highlightHalation: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.highlightHalation.default,
    mix: VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.mix.default,
    showSpecularMap: false,
  });
}

export function sanitizeVideoDaguerreotypeSilverPlateConfig(
  input?: Partial<VideoDaguerreotypeSilverPlateConfig> | null,
): VideoDaguerreotypeSilverPlateConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoDaguerreotypeSilverPlateMode(src.mode),
    silverReflectivity: roundTo(
      clampFinite(
        src.silverReflectivity,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.silverReflectivity.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.silverReflectivity.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.silverReflectivity.default,
      ),
      1,
    ),
    specularAngleShift: roundTo(
      clampFinite(
        src.specularAngleShift,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.specularAngleShift.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.specularAngleShift.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.specularAngleShift.default,
      ),
      1,
    ),
    orthoBlueWeight: roundTo(
      clampFinite(
        src.orthoBlueWeight,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.orthoBlueWeight.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.orthoBlueWeight.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.orthoBlueWeight.default,
      ),
      1,
    ),
    buffingStriations: roundTo(
      clampFinite(
        src.buffingStriations,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.buffingStriations.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.buffingStriations.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.buffingStriations.default,
      ),
      1,
    ),
    copperEdgeTarnish: roundTo(
      clampFinite(
        src.copperEdgeTarnish,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.copperEdgeTarnish.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.copperEdgeTarnish.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.copperEdgeTarnish.default,
      ),
      1,
    ),
    highlightHalation: roundTo(
      clampFinite(
        src.highlightHalation,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.highlightHalation.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.highlightHalation.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.highlightHalation.default,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        src.mix,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.mix.min,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.mix.max,
        VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS.mix.default,
      ),
      1,
    ),
    showSpecularMap: Boolean(src.showSpecularMap),
  });
}

export function isVideoDaguerreotypeSilverPlateBypassed(
  config: VideoDaguerreotypeSilverPlateConfig,
): boolean {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  if (!safe.enabled || safe.mix <= 0) return true;
  if (safe.showSpecularMap) return false;
  return (
    safe.silverReflectivity <= 0 &&
    safe.specularAngleShift === 0 &&
    safe.orthoBlueWeight <= 0 &&
    safe.buffingStriations <= 0 &&
    safe.copperEdgeTarnish <= 0 &&
    safe.highlightHalation <= 0
  );
}

export const VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS: readonly VideoDaguerreotypeSilverPlatePreset[] =
  Object.freeze([
    Object.freeze({
      id: 'paris_1839_mercury_mirror' as const,
      label: '1839 Mercury Mirror',
      description:
        'Authentic Paris 1839 mercury-vapor amalgam silver plate with crisp mirror sheen, orthochromatic blue sensitivity, and fine horizontal buffing.',
      config: Object.freeze({
        enabled: true,
        mode: 'mercury-vapor-mirror' as const,
        silverReflectivity: 78,
        specularAngleShift: 28,
        orthoBlueWeight: 72,
        buffingStriations: 36,
        copperEdgeTarnish: 34,
        highlightHalation: 42,
        mix: 100,
        showSpecularMap: false,
      }),
    }),
    Object.freeze({
      id: 'becquerel_warm_heirloom' as const,
      label: 'Becquerel Warm Plate',
      description:
        'Mercury-free Becquerel red-glass developed silvered copper plate with warm ivory-taupe highlights, gentle striations, and luminous rolloff.',
      config: Object.freeze({
        enabled: true,
        mode: 'becquerel-warm-silver' as const,
        silverReflectivity: 64,
        specularAngleShift: -18,
        orthoBlueWeight: 58,
        buffingStriations: 28,
        copperEdgeTarnish: 44,
        highlightHalation: 54,
        mix: 96,
        showSpecularMap: false,
      }),
    }),
    Object.freeze({
      id: 'gold_chloride_salon' as const,
      label: 'Gold-Chloride Gilded',
      description:
        'Fizeau gold-chloride toned portrait plate with deepened velvety blacks, gilded champagne midtones, and refined metallic micro-contrast.',
      config: Object.freeze({
        enabled: true,
        mode: 'gold-chloride-gilded' as const,
        silverReflectivity: 84,
        specularAngleShift: 14,
        orthoBlueWeight: 66,
        buffingStriations: 22,
        copperEdgeTarnish: 26,
        highlightHalation: 38,
        mix: 95,
        showSpecularMap: false,
      }),
    }),
    Object.freeze({
      id: 'tarnished_copper_archive' as const,
      label: 'Tarnished Copper Archive',
      description:
        'Aged museum-vault silvered copper plate with pronounced oxidized bronze edge tarnish, steeper grazing-angle inversion, and pronounced buffing lines.',
      config: Object.freeze({
        enabled: true,
        mode: 'tarnished-copper-edge' as const,
        silverReflectivity: 70,
        specularAngleShift: -52,
        orthoBlueWeight: 82,
        buffingStriations: 62,
        copperEdgeTarnish: 76,
        highlightHalation: 48,
        mix: 100,
        showSpecularMap: false,
      }),
    }),
  ]);

export const VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESET_MAP: ReadonlyMap<
  VideoDaguerreotypeSilverPlatePresetId,
  VideoDaguerreotypeSilverPlatePreset
> = new Map(VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoDaguerreotypeSilverPlatePresetById(
  presetId: string | null | undefined,
): VideoDaguerreotypeSilverPlatePreset | undefined {
  if (typeof presetId !== 'string') return undefined;
  return VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESET_MAP.get(
    presetId as VideoDaguerreotypeSilverPlatePresetId,
  );
}

interface ModePlateProfile {
  readonly shadowTintR: number;
  readonly shadowTintG: number;
  readonly shadowTintB: number;
  readonly highTintR: number;
  readonly highTintG: number;
  readonly highTintB: number;
  readonly tarnishR: number;
  readonly tarnishG: number;
  readonly tarnishB: number;
  readonly contrastGain: number;
  readonly mirrorGain: number;
  readonly striationAngleRad: number;
}

function getModePlateProfile(mode: VideoDaguerreotypeSilverPlateMode): ModePlateProfile {
  switch (mode) {
    case 'becquerel-warm-silver':
      return {
        shadowTintR: 0.96,
        shadowTintG: 0.91,
        shadowTintB: 0.86,
        highTintR: 1.05,
        highTintG: 1.01,
        highTintB: 0.93,
        tarnishR: 0.56,
        tarnishG: 0.34,
        tarnishB: 0.22,
        contrastGain: 1.12,
        mirrorGain: 0.92,
        striationAngleRad: 0.04,
      };
    case 'mercury-vapor-mirror':
      return {
        shadowTintR: 0.9,
        shadowTintG: 0.94,
        shadowTintB: 1.02,
        highTintR: 1.0,
        highTintG: 1.02,
        highTintB: 1.06,
        tarnishR: 0.42,
        tarnishG: 0.36,
        tarnishB: 0.48,
        contrastGain: 1.24,
        mirrorGain: 1.15,
        striationAngleRad: 0.0,
      };
    case 'gold-chloride-gilded':
      return {
        shadowTintR: 0.94,
        shadowTintG: 0.92,
        shadowTintB: 0.95,
        highTintR: 1.07,
        highTintG: 1.02,
        highTintB: 0.9,
        tarnishR: 0.62,
        tarnishG: 0.44,
        tarnishB: 0.2,
        contrastGain: 1.3,
        mirrorGain: 1.08,
        striationAngleRad: -0.03,
      };
    case 'tarnished-copper-edge':
      return {
        shadowTintR: 0.98,
        shadowTintG: 0.88,
        shadowTintB: 0.84,
        highTintR: 1.04,
        highTintG: 0.98,
        highTintB: 0.92,
        tarnishR: 0.68,
        tarnishG: 0.32,
        tarnishB: 0.26,
        contrastGain: 1.18,
        mirrorGain: 1.0,
        striationAngleRad: 0.08,
      };
  }
}

/** Deterministic integer hash in [-1, 1] for plate micro-striation texture (zero Math.random). */
function deterministicPlateNoise(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return ((n >>> 0) / 2147483647.5) - 1;
}

export function processVideoDaguerreotypeSilverPlateRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoDaguerreotypeSilverPlateConfig,
  roi?: VideoDaguerreotypeSilverPlateRoi | null,
): Uint8ClampedArray {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  const out = new Uint8ClampedArray(src);

  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    src.length < width * height * 4 ||
    isVideoDaguerreotypeSilverPlateBypassed(safe)
  ) {
    return out;
  }

  const startX = roi ? Math.max(0, Math.min(width, Math.floor(roi.x))) : 0;
  const startY = roi ? Math.max(0, Math.min(height, Math.floor(roi.y))) : 0;
  const endX = roi ? Math.max(startX, Math.min(width, Math.floor(roi.x + roi.width))) : width;
  const endY = roi ? Math.max(startY, Math.min(height, Math.floor(roi.y + roi.height))) : height;

  const profile = getModePlateProfile(safe.mode);
  const mixAmt = safe.mix / 100;
  const reflNorm = safe.silverReflectivity / 100;
  const angleNorm = safe.specularAngleShift / 100; // -1..1
  const absAngle = Math.abs(angleNorm);
  const orthoNorm = safe.orthoBlueWeight / 100;
  const buffNorm = safe.buffingStriations / 100;
  const tarnishNorm = safe.copperEdgeTarnish / 100;
  const halationNorm = safe.highlightHalation / 100;

  // Orthochromatic silver-iodide weights: shift from Rec.709 (0.2126, 0.7152, 0.0722)
  // toward 1839 blue/UV-sensitive emulsion (0.06, 0.34, 0.60)
  const wR = 0.2126 * (1 - orthoNorm) + 0.06 * orthoNorm;
  const wG = 0.7152 * (1 - orthoNorm) + 0.34 * orthoNorm;
  const wB = 0.0722 * (1 - orthoNorm) + 0.60 * orthoNorm;
  const wSum = wR + wG + wB;
  const nWR = wR / wSum;
  const nWG = wG / wSum;
  const nWB = wB / wSum;

  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;
  const cosA = Math.cos(profile.striationAngleRad);
  const sinA = Math.sin(profile.striationAngleRad);

  // Precompute orthochromatic plate luminance buffer for fast halation bloom
  const lumaBuf = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = (rowOff + x) * 4;
      const r = src[idx] / 255;
      const g = src[idx + 1] / 255;
      const b = src[idx + 2] / 255;
      lumaBuf[rowOff + x] = clampUnit(r * nWR + g * nWG + b * nWB);
    }
  }

  for (let y = startY; y < endY; y += 1) {
    const ny = y * invH * 2 - 1; // -1..1
    const rowOff = y * width;

    for (let x = startX; x < endX; x += 1) {
      const nx = x * invW * 2 - 1; // -1..1
      const idx = (rowOff + x) * 4;

      const srcR = src[idx] / 255;
      const srcG = src[idx + 1] / 255;
      const srcB = src[idx + 2] / 255;

      let plateLuma = lumaBuf[rowOff + x];

      // 1. Mercury-amalgam highlight halation bloom (3x3 bright-neighbor bleed)
      if (halationNorm > 0) {
        let bloomSum = 0;
        let bloomCount = 0;
        const y0 = Math.max(0, y - 1);
        const y1 = Math.min(height - 1, y + 1);
        const x0 = Math.max(0, x - 1);
        const x1 = Math.min(width - 1, x + 1);
        for (let ky = y0; ky <= y1; ky += 1) {
          const kRow = ky * width;
          for (let kx = x0; kx <= x1; kx += 1) {
            const nl = lumaBuf[kRow + kx];
            if (nl > 0.62) {
              bloomSum += (nl - 0.62) / 0.38;
            }
            bloomCount += 1;
          }
        }
        const bloom = bloomCount > 0 ? bloomSum / bloomCount : 0;
        plateLuma = clampUnit(plateLuma + bloom * halationNorm * 0.28);
      }

      // 2. Silver-mercury mirror contrast & S-curve sheen
      const contrast = 1 + (profile.contrastGain - 1) * (0.35 + 0.65 * reflNorm);
      const centered = (plateLuma - 0.5) * contrast + 0.5;
      const sCurve = centered * centered * (3 - 2 * clampUnit(centered));
      let silverTone = clampUnit(centered * (1 - reflNorm * 0.45) + sCurve * (reflNorm * 0.45));

      // Specular metallic sheen lift on upper-midtones & highlights
      const mirrorSheen = smoothstep(0.55, 0.96, silverTone) * reflNorm * profile.mirrorGain * 0.14;
      silverTone = clampUnit(silverTone + mirrorSheen);

      // 3. Viewing-angle specular inversion shift (tilting silvered copper plate in raking light)
      // Positive angle sweeps inversion from right->left; negative sweeps left->right.
      const sweepCoord = angleNorm >= 0 ? nx * 0.5 + 0.5 : (1 - (nx * 0.5 + 0.5));
      const grazingField = clampUnit(absAngle * (0.45 + 0.55 * sweepCoord));
      // Real daguerreotypes invert shadows/midtones into metallic silver negative at grazing angles
      const invFactor = clampUnit(grazingField * (0.25 + 0.75 * (1 - silverTone * 0.55)) * 0.78);
      const invertedTone = 1 - silverTone;
      silverTone = clampUnit(silverTone * (1 - invFactor) + invertedTone * invFactor);

      // 4. Deterministic fine velvet-buffing micro-striations along polishing axis
      if (buffNorm > 0) {
        const u = x * cosA - y * sinA;
        const v = x * sinA + y * cosA;
        const fineLines =
          Math.sin(v * 2.35 + Math.sin(u * 0.09) * 0.35) * 0.5 +
          Math.sin(v * 5.7 + 1.1) * 0.3 +
          deterministicPlateNoise(Math.floor(u * 0.15), Math.floor(v * 1.25)) * 0.2;
        const striationDelta = fineLines * buffNorm * (0.045 + 0.035 * reflNorm);
        silverTone = clampUnit(silverTone + striationDelta);
      }

      // 5. Mode-specific metallic silver / Becquerel / gold-chloride / tarnished-copper split tone
      const tintR = profile.shadowTintR * (1 - silverTone) + profile.highTintR * silverTone;
      const tintG = profile.shadowTintG * (1 - silverTone) + profile.highTintG * silverTone;
      const tintB = profile.shadowTintB * (1 - silverTone) + profile.highTintB * silverTone;

      let outR = clampUnit(silverTone * tintR);
      let outG = clampUnit(silverTone * tintG);
      let outB = clampUnit(silverTone * tintB);

      // 6. Oxidized copper-plate edge vignette & rim patina
      const radialDist = Math.sqrt(nx * nx * 0.92 + ny * ny * 1.08);
      const edgeMask = smoothstep(0.56, 1.32, radialDist);
      if (tarnishNorm > 0 && edgeMask > 0) {
        const patina = edgeMask * tarnishNorm;
        const rimDarken = 1 - patina * 0.58;
        const patinaBlend = patina * 0.42;
        outR = clampUnit(outR * rimDarken * (1 - patinaBlend) + profile.tarnishR * patinaBlend);
        outG = clampUnit(outG * rimDarken * (1 - patinaBlend) + profile.tarnishG * patinaBlend);
        outB = clampUnit(outB * rimDarken * (1 - patinaBlend) + profile.tarnishB * patinaBlend);
      }

      // 7. Diagnostic Specular Angle-Inversion & Amalgam Reflectance Map overlay
      if (safe.showSpecularMap) {
        const amalgamHot = smoothstep(0.75, 0.98, plateLuma);
        const rimContour = smoothstep(0.84, 0.96, radialDist) * (1 - smoothstep(0.96, 1.08, radialDist));
        // Cyan = grazing specular inversion, Gold = mercury amalgam highlights, Copper = edge tarnish ring
        outR = clampUnit(outR * 0.35 + amalgamHot * 0.85 + rimContour * 0.78);
        outG = clampUnit(outG * 0.35 + invFactor * 0.75 + amalgamHot * 0.72 + rimContour * 0.38);
        outB = clampUnit(outB * 0.35 + invFactor * 0.92 + rimContour * 0.22);
      }

      out[idx] = clampByte((srcR * (1 - mixAmt) + outR * mixAmt) * 255);
      out[idx + 1] = clampByte((srcG * (1 - mixAmt) + outG * mixAmt) * 255);
      out[idx + 2] = clampByte((srcB * (1 - mixAmt) + outB * mixAmt) * 255);
      out[idx + 3] = src[idx + 3]; // Verbatim alpha preservation
    }
  }

  return out;
}

export function analyzeVideoDaguerreotypeSilverPlateTelemetry(
  config: VideoDaguerreotypeSilverPlateConfig,
): VideoDaguerreotypeSilverPlateTelemetry {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  const bypassed = isVideoDaguerreotypeSilverPlateBypassed(safe);
  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      silverReflectivityIndex: 0,
      specularInversionPct: 0,
      orthoBlueShiftNm: 0,
      buffingDensityLpm: 0,
      copperTarnishStops: 0,
    });
  }

  const profile = getModePlateProfile(safe.mode);
  const mixScale = safe.mix / 100;

  const silverReflectivityIndex = roundTo(
    clampFinite(safe.silverReflectivity * profile.mirrorGain * mixScale, 0, 100, 0),
    1,
  );
  const specularInversionPct = roundTo(
    clampFinite(Math.abs(safe.specularAngleShift) * 0.82 * mixScale, 0, 100, 0),
    1,
  );
  const orthoBlueShiftNm = roundTo(
    clampFinite(safe.orthoBlueWeight * 1.2 * mixScale, 0, 120, 0),
    1,
  );
  const buffingDensityLpm = roundTo(
    clampFinite(safe.buffingStriations * 1.2 * mixScale, 0, 120, 0),
    1,
  );
  const copperTarnishStops = roundTo(
    clampFinite((safe.copperEdgeTarnish / 100) * 2.6 * mixScale, 0, 2.6, 0),
    2,
  );

  return Object.freeze({
    bypassed: false,
    silverReflectivityIndex,
    specularInversionPct,
    orthoBlueShiftNm,
    buffingDensityLpm,
    copperTarnishStops,
  });
}

export function buildVideoDaguerreotypeSilverPlateCssFilter(
  config: VideoDaguerreotypeSilverPlateConfig,
): string {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  if (isVideoDaguerreotypeSilverPlateBypassed(safe)) return 'none';

  const mixScale = safe.mix / 100;
  const grayscale = roundTo(clampUnit(0.85 * mixScale + 0.15 * (safe.orthoBlueWeight / 100)), 3);
  const sepia = roundTo(
    clampUnit(
      (safe.mode === 'becquerel-warm-silver'
        ? 0.28
        : safe.mode === 'gold-chloride-gilded'
          ? 0.22
          : safe.mode === 'tarnished-copper-edge'
            ? 0.34
            : 0.08) * mixScale,
    ),
    3,
  );
  const contrast = roundTo(1 + (safe.silverReflectivity / 100) * 0.34 * mixScale, 3);
  const brightness = roundTo(1 + (safe.highlightHalation / 100) * 0.08 * mixScale, 3);
  const invert = roundTo(clampUnit((Math.abs(safe.specularAngleShift) / 100) * 0.35 * mixScale), 3);

  const parts = [
    `grayscale(${grayscale})`,
    `sepia(${sepia})`,
    `contrast(${contrast})`,
    `brightness(${brightness})`,
  ];
  if (invert > 0) {
    parts.push(`invert(${invert})`);
  }
  return parts.join(' ');
}

export function buildVideoDaguerreotypeSilverPlateFiltergraph(
  config: VideoDaguerreotypeSilverPlateConfig,
): string {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  if (isVideoDaguerreotypeSilverPlateBypassed(safe)) return 'null';

  const profile = getModePlateProfile(safe.mode);
  const mixScale = safe.mix / 100;
  const orthoNorm = (safe.orthoBlueWeight / 100) * mixScale;

  // Bounded orthochromatic silver-iodide monochrome channel mixer
  const wR = roundTo(0.2126 * (1 - orthoNorm) + 0.06 * orthoNorm, 3);
  const wG = roundTo(0.7152 * (1 - orthoNorm) + 0.34 * orthoNorm, 3);
  const wB = roundTo(0.0722 * (1 - orthoNorm) + 0.6 * orthoNorm, 3);

  const rr = roundTo(wR * profile.highTintR, 3);
  const rg = roundTo(wG * profile.highTintR, 3);
  const rb = roundTo(wB * profile.highTintR, 3);
  const gr = roundTo(wR * profile.highTintG, 3);
  const gg = roundTo(wG * profile.highTintG, 3);
  const gb = roundTo(wB * profile.highTintG, 3);
  const br = roundTo(wR * profile.highTintB, 3);
  const bg = roundTo(wG * profile.highTintB, 3);
  const bb = roundTo(wB * profile.highTintB, 3);

  const filters: string[] = [
    `colorchannelmixer=rr=${rr}:rg=${rg}:rb=${rb}:gr=${gr}:gg=${gg}:gb=${gb}:br=${br}:bg=${bg}:bb=${bb}`,
  ];

  const contrast = roundTo(
    clampFinite(1 + (safe.silverReflectivity / 100) * 0.36 * mixScale, 0.8, 1.5, 1),
    3,
  );
  const brightness = roundTo(
    clampFinite((safe.highlightHalation / 100) * 0.06 * mixScale, -0.2, 0.2, 0),
    3,
  );
  const gamma = roundTo(
    clampFinite(1 - (Math.abs(safe.specularAngleShift) / 100) * 0.14 * mixScale, 0.75, 1.25, 1),
    3,
  );
  filters.push(`eq=contrast=${contrast}:brightness=${brightness}:gamma=${gamma}`);

  if (safe.buffingStriations > 0) {
    const noiseStrength = Math.round(clampFinite(safe.buffingStriations * 0.18 * mixScale, 1, 20, 4));
    filters.push(`noise=alls=${noiseStrength}:allf=t`);
  }

  if (safe.copperEdgeTarnish > 0) {
    const vigAngle = roundTo(
      clampFinite(0.18 + (safe.copperEdgeTarnish / 100) * 0.62 * mixScale, 0.18, 0.85, 0.35),
      3,
    );
    filters.push(`vignette=angle=${vigAngle}`);
  }

  return filters.join(',');
}

export function summarizeVideoDaguerreotypeSilverPlateConfig(
  config: VideoDaguerreotypeSilverPlateConfig,
): string {
  const safe = sanitizeVideoDaguerreotypeSilverPlateConfig(config);
  if (isVideoDaguerreotypeSilverPlateBypassed(safe)) {
    return 'Daguerreotype Silver Plate: Bypass (bit-identical)';
  }
  const modeLabel = getVideoDaguerreotypeSilverPlateModeLabel(safe.mode);
  const anglePrefix = safe.specularAngleShift > 0 ? '+' : '';
  const mapTag = safe.showSpecularMap ? ' · Specular Map' : '';
  return `Daguerreotype · ${modeLabel} · Silver ${Math.round(safe.silverReflectivity)}% · Angle ${anglePrefix}${Math.round(safe.specularAngleShift)}° · Ortho ${Math.round(safe.orthoBlueWeight)}% · Tarnish ${Math.round(safe.copperEdgeTarnish)}% · Mix ${Math.round(safe.mix)}%${mapTag}`;
}

export function getVideoDaguerreotypeSilverPlateLiveStatus(
  config: VideoDaguerreotypeSilverPlateConfig,
): string {
  return summarizeVideoDaguerreotypeSilverPlateConfig(config);
}

/**
 * Pro-NLE Phase 140 — Pure Zero-Dep Video Optical Dichroic Polarizer,
 * Specular Glare Cut & Sky-Foliage Contrast Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, verbatim alpha preservation, and exact
 * bit-identical non-mutating bypass.
 */

export const VIDEO_DICHROIC_POLARIZER_MODES = Object.freeze([
  'circular-cpl',
  'linear-brewster',
  'warm-gold-n-blue',
  'foliage-enhancing',
] as const);

export type VideoDichroicPolarizerMode = (typeof VIDEO_DICHROIC_POLARIZER_MODES)[number];

export type VideoDichroicPolarizerPresetId =
  | 'coastal-water-glare-cut'
  | 'alpine-rayleigh-sky'
  | 'rainforest-chlorophyll'
  | 'golden-hour-dichroic';

export interface VideoDichroicPolarizerConfig {
  readonly enabled: boolean;
  readonly mode: VideoDichroicPolarizerMode;
  /** Polarizer rotation angle in degrees (0–180°, peak Malus extinction at 90°). */
  readonly rotationDeg: number;
  /** Specular glare suppression on water/glass/wet surfaces (0–100%). */
  readonly glareCut: number;
  /** Rayleigh sky-blue deepening and cobalt saturation (0–100%). */
  readonly skyDeepening: number;
  /** Foliage chlorophyll contrast & warm-green separation (0–100%). */
  readonly foliageContrast: number;
  /** Polarizer optical density / exposure compensation (-2.5 to +1.0 EV). */
  readonly opticalDensityEv: number;
  /** Smooth highlight shoulder rolloff (0–100%). */
  readonly highlightRolloff: number;
  /** Dry/wet parallel mix (0–100%). */
  readonly mix: number;
}

export interface VideoDichroicPolarizerPreset {
  readonly id: VideoDichroicPolarizerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoDichroicPolarizerConfig;
}

export interface VideoDichroicPolarizerTelemetry {
  readonly bypassed: boolean;
  /** Effective Malus's law polarization coupling percentage (0–100%). */
  readonly polarizationEfficiencyPct: number;
  /** Estimated Brewster specular glare attenuation in dB (0–14 dB). */
  readonly glareSuppressionDb: number;
  /** Rayleigh sky-blue luminance deepening in EV stops (0–2.4 EV). */
  readonly skyDepthEv: number;
  /** Botanical foliage chlorophyll separation index (0–100%). */
  readonly foliageSeparationPct: number;
  /** Effective optical filter factor / exposure offset in EV. */
  readonly effectiveFilterFactorEv: number;
}

export const VIDEO_DICHROIC_POLARIZER_BOUNDS = Object.freeze({
  rotationDeg: Object.freeze({ min: 0, max: 180, default: 0 }),
  glareCut: Object.freeze({ min: 0, max: 100, default: 0 }),
  skyDeepening: Object.freeze({ min: 0, max: 100, default: 0 }),
  foliageContrast: Object.freeze({ min: 0, max: 100, default: 0 }),
  opticalDensityEv: Object.freeze({ min: -2.5, max: 1.0, default: 0 }),
  highlightRolloff: Object.freeze({ min: 0, max: 100, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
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

export function sanitizeVideoDichroicPolarizerMode(mode: unknown): VideoDichroicPolarizerMode {
  switch (mode) {
    case 'circular-cpl':
    case 'linear-brewster':
    case 'warm-gold-n-blue':
    case 'foliage-enhancing':
      return mode;
    default:
      return 'circular-cpl';
  }
}

export function getVideoDichroicPolarizerModeLabel(mode: VideoDichroicPolarizerMode): string {
  switch (mode) {
    case 'circular-cpl':
      return 'Circular CPL';
    case 'linear-brewster':
      return 'Linear Brewster';
    case 'warm-gold-n-blue':
      return 'Warm Gold-N-Blue';
    case 'foliage-enhancing':
      return 'Foliage Enhancing';
  }
}

export function createBypassVideoDichroicPolarizerConfig(): VideoDichroicPolarizerConfig {
  return Object.freeze({
    enabled: false,
    mode: 'circular-cpl' as const,
    rotationDeg: VIDEO_DICHROIC_POLARIZER_BOUNDS.rotationDeg.default,
    glareCut: VIDEO_DICHROIC_POLARIZER_BOUNDS.glareCut.default,
    skyDeepening: VIDEO_DICHROIC_POLARIZER_BOUNDS.skyDeepening.default,
    foliageContrast: VIDEO_DICHROIC_POLARIZER_BOUNDS.foliageContrast.default,
    opticalDensityEv: VIDEO_DICHROIC_POLARIZER_BOUNDS.opticalDensityEv.default,
    highlightRolloff: VIDEO_DICHROIC_POLARIZER_BOUNDS.highlightRolloff.default,
    mix: VIDEO_DICHROIC_POLARIZER_BOUNDS.mix.default,
  });
}

export function sanitizeVideoDichroicPolarizerConfig(
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): VideoDichroicPolarizerConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoDichroicPolarizerMode(src.mode),
    rotationDeg: clampFinite(
      src.rotationDeg,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.rotationDeg.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.rotationDeg.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.rotationDeg.default,
    ),
    glareCut: clampFinite(
      src.glareCut,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.glareCut.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.glareCut.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.glareCut.default,
    ),
    skyDeepening: clampFinite(
      src.skyDeepening,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.skyDeepening.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.skyDeepening.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.skyDeepening.default,
    ),
    foliageContrast: clampFinite(
      src.foliageContrast,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.foliageContrast.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.foliageContrast.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.foliageContrast.default,
    ),
    opticalDensityEv: clampFinite(
      src.opticalDensityEv,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.opticalDensityEv.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.opticalDensityEv.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.opticalDensityEv.default,
    ),
    highlightRolloff: clampFinite(
      src.highlightRolloff,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.highlightRolloff.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.highlightRolloff.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.highlightRolloff.default,
    ),
    mix: clampFinite(
      src.mix,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.mix.min,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.mix.max,
      VIDEO_DICHROIC_POLARIZER_BOUNDS.mix.default,
    ),
  });
}

export function isVideoDichroicPolarizerBypassed(
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): boolean {
  const cfg = sanitizeVideoDichroicPolarizerConfig(input);
  return !cfg.enabled || cfg.mix <= 0;
}

export const VIDEO_DICHROIC_POLARIZER_PRESETS: ReadonlyArray<VideoDichroicPolarizerPreset> =
  Object.freeze([
    Object.freeze({
      id: 'coastal-water-glare-cut' as const,
      label: 'Coastal Glare Cut',
      description:
        'High-extinction 90° linear Brewster polarizer that cuts harsh ocean and glass surface reflections while revealing underwater detail.',
      config: Object.freeze({
        enabled: true,
        mode: 'linear-brewster' as const,
        rotationDeg: 90,
        glareCut: 84,
        skyDeepening: 58,
        foliageContrast: 35,
        opticalDensityEv: -0.35,
        highlightRolloff: 45,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'alpine-rayleigh-sky' as const,
      label: 'Alpine Rayleigh Sky',
      description:
        'Balanced circular CPL at 78° that deepens high-altitude Rayleigh blue skies and carves dramatic cloud separation with smooth highlight rolloff.',
      config: Object.freeze({
        enabled: true,
        mode: 'circular-cpl' as const,
        rotationDeg: 78,
        glareCut: 52,
        skyDeepening: 82,
        foliageContrast: 48,
        opticalDensityEv: -0.25,
        highlightRolloff: 55,
        mix: 90,
      }),
    }),
    Object.freeze({
      id: 'rainforest-chlorophyll' as const,
      label: 'Rainforest Chlorophyll',
      description:
        'Botanical foliage-enhancing polarizer that strips waxy leaf specular sheen and separates deep emerald greens from warm sunlit bark.',
      config: Object.freeze({
        enabled: true,
        mode: 'foliage-enhancing' as const,
        rotationDeg: 85,
        glareCut: 64,
        skyDeepening: 32,
        foliageContrast: 86,
        opticalDensityEv: -0.15,
        highlightRolloff: 40,
        mix: 94,
      }),
    }),
    Object.freeze({
      id: 'golden-hour-dichroic' as const,
      label: 'Golden Hour Dichroic',
      description:
        'Warm gold-and-blue dichroic retarder rotating polarized reflections into rich amber gold while holding deep twilight cobalt skies.',
      config: Object.freeze({
        enabled: true,
        mode: 'warm-gold-n-blue' as const,
        rotationDeg: 68,
        glareCut: 58,
        skyDeepening: 62,
        foliageContrast: 54,
        opticalDensityEv: -0.2,
        highlightRolloff: 62,
        mix: 88,
      }),
    }),
  ]);

export const VIDEO_DICHROIC_POLARIZER_PRESET_MAP: ReadonlyMap<
  string,
  VideoDichroicPolarizerPreset
> = new Map(VIDEO_DICHROIC_POLARIZER_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoDichroicPolarizerPresetById(
  id: unknown,
): VideoDichroicPolarizerPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_DICHROIC_POLARIZER_PRESET_MAP.get(id) ?? null;
}

interface DichroicModeProfile {
  readonly glareGain: number;
  readonly skyGain: number;
  readonly foliageGain: number;
  readonly warmRetardation: number;
  readonly cobaltShift: number;
}

function getDichroicModeProfile(mode: VideoDichroicPolarizerMode): DichroicModeProfile {
  switch (mode) {
    case 'circular-cpl':
      return {
        glareGain: 1.0,
        skyGain: 1.08,
        foliageGain: 1.0,
        warmRetardation: 0.0,
        cobaltShift: 0.14,
      };
    case 'linear-brewster':
      return {
        glareGain: 1.28,
        skyGain: 0.96,
        foliageGain: 0.92,
        warmRetardation: -0.02,
        cobaltShift: 0.08,
      };
    case 'warm-gold-n-blue':
      return {
        glareGain: 0.94,
        skyGain: 1.05,
        foliageGain: 0.98,
        warmRetardation: 0.28,
        cobaltShift: 0.2,
      };
    case 'foliage-enhancing':
      return {
        glareGain: 1.06,
        skyGain: 0.82,
        foliageGain: 1.32,
        warmRetardation: 0.08,
        cobaltShift: 0.04,
      };
  }
}

/**
 * Computes Malus's law angular polarization coupling in [0.18, 1.0].
 * 0° / 180° represent minimum orthogonal alignment, 90° represents peak Brewster extinction.
 */
function computeMalusAngularFactor(rotationDeg: number): number {
  const rad = (rotationDeg * Math.PI) / 180;
  const sinVal = Math.sin(rad);
  const malus = sinVal * sinVal;
  return 0.18 + 0.82 * malus;
}

/**
 * Non-mutating, deterministic RGBA dichroic optical polarizer processor.
 * Preserves source alpha verbatim and returns an exact bit-identical copy on bypass.
 */
export function processVideoDichroicPolarizerRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): Uint8ClampedArray {
  const cfg = sanitizeVideoDichroicPolarizerConfig(input);
  const out = new Uint8ClampedArray(src);

  const safeWidth = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeHeight = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLength = safeWidth * safeHeight * 4;
  if (
    isVideoDichroicPolarizerBypassed(cfg) ||
    safeWidth <= 0 ||
    safeHeight <= 0 ||
    src.length < expectedLength
  ) {
    return out;
  }

  const profile = getDichroicModeProfile(cfg.mode);
  const angularFactor = computeMalusAngularFactor(cfg.rotationDeg);
  const mixFactor = cfg.mix / 100;
  const glareStrength = (cfg.glareCut / 100) * profile.glareGain * angularFactor;
  const skyStrength = (cfg.skyDeepening / 100) * profile.skyGain * angularFactor;
  const foliageStrength = (cfg.foliageContrast / 100) * profile.foliageGain * angularFactor;
  const exposureGain = Math.pow(2, cfg.opticalDensityEv * (0.35 + 0.65 * angularFactor));
  const rolloffStrength = cfg.highlightRolloff / 100;

  for (let i = 0; i < expectedLength; i += 4) {
    const sr = src[i] / 255;
    const sg = src[i + 1] / 255;
    const sb = src[i + 2] / 255;

    let r = sr;
    let g = sg;
    let b = sb;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = maxC > 1e-5 ? chroma / maxC : 0;

    // 1. Brewster Specular Glare Cut: targets bright, low-saturation specular reflections
    //    on water, glass, and glossy surfaces, pulling down glare veiling and restoring chroma.
    if (glareStrength > 0) {
      const brightWeight = Math.max(0, (luma - 0.42) / 0.58);
      const desatWeight = Math.max(0, 1 - sat * 1.45);
      const specularMask = brightWeight * brightWeight * desatWeight;
      const glareAtten = Math.max(0.45, 1 - specularMask * glareStrength * 0.46);
      r *= glareAtten;
      g *= glareAtten;
      b *= glareAtten;

      // Subtle local saturation recovery where veiling glare was lifted
      const chromaBoost = 1 + glareStrength * (0.14 + 0.16 * (1 - desatWeight));
      const newLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = newLuma + (r - newLuma) * chromaBoost;
      g = newLuma + (g - newLuma) * chromaBoost;
      b = newLuma + (b - newLuma) * chromaBoost;
    }

    // 2. Rayleigh Sky-Blue Deepening: selectively darkens & enriches blue-dominant skies
    if (skyStrength > 0) {
      const blueExcess = Math.max(0, b - Math.max(r, g * 0.92));
      const skyMask = Math.min(1, blueExcess * 2.6) * Math.min(1, luma * 1.45);
      if (skyMask > 0) {
        const skyDarken = Math.max(0.48, 1 - skyMask * skyStrength * 0.42);
        r *= skyDarken * (1 - skyMask * skyStrength * 0.16);
        g *= skyDarken * (1 - skyMask * skyStrength * 0.06);
        b *= Math.min(1.12, skyDarken + skyMask * skyStrength * (0.18 + profile.cobaltShift * 0.35));
      }
    }

    // 3. Foliage Chlorophyll Contrast & Warmth Separation
    if (foliageStrength > 0) {
      const greenExcess = Math.max(0, g - Math.max(r * 0.88, b * 1.05));
      const foliageMask = Math.min(1, greenExcess * 2.8);
      if (foliageMask > 0) {
        // Strip waxy specular blue-white sheen from leaves and deepen chlorophyll richness
        const leafContrast = 1 + foliageMask * foliageStrength * 0.28;
        const leafLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = r * (1 + foliageMask * foliageStrength * 0.1) + (r - leafLuma) * (leafContrast - 1) * 0.3;
        g = g * (1 + foliageMask * foliageStrength * 0.06) + (g - leafLuma) * (leafContrast - 1) * 0.5;
        b = b * Math.max(0.55, 1 - foliageMask * foliageStrength * 0.28);
      }
    }

    // 4. Dichroic Retarder Shift (Warm Gold-N-Blue / mode signature)
    if (profile.warmRetardation !== 0) {
      const midHighlight = Math.max(0, 1 - Math.abs(luma - 0.62) * 2.2);
      const nonBlueMask = Math.max(0, 1 - Math.max(0, b - r) * 3.0);
      const shift = profile.warmRetardation * angularFactor * midHighlight * nonBlueMask;
      r *= 1 + shift * 0.32;
      g *= 1 + shift * 0.12;
      b *= Math.max(0.65, 1 - shift * 0.26);
    }

    // 5. Optical Density / Exposure Compensation
    r *= exposureGain;
    g *= exposureGain;
    b *= exposureGain;

    // 6. Highlight Shoulder Rolloff (Reinhard-style soft shoulder above 0.68)
    if (rolloffStrength > 0) {
      const knee = 0.68;
      const rollChannel = (c: number): number => {
        if (c <= knee) return c;
        const excess = c - knee;
        const compressed = knee + (excess / (1 + excess * (1.8 * rolloffStrength))) * (1 - knee + excess * (1 - rolloffStrength) * 0.25);
        return Math.min(1, compressed);
      };
      r = rollChannel(r);
      g = rollChannel(g);
      b = rollChannel(b);
    }

    // Mix dry and wet
    const outR = sr + (Math.max(0, Math.min(1, r)) - sr) * mixFactor;
    const outG = sg + (Math.max(0, Math.min(1, g)) - sg) * mixFactor;
    const outB = sb + (Math.max(0, Math.min(1, b)) - sb) * mixFactor;

    out[i] = clampByte(outR * 255);
    out[i + 1] = clampByte(outG * 255);
    out[i + 2] = clampByte(outB * 255);
    out[i + 3] = src[i + 3]; // Verbatim alpha preservation
  }

  return out;
}

export function analyzeVideoDichroicPolarizerTelemetry(
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): VideoDichroicPolarizerTelemetry {
  const cfg = sanitizeVideoDichroicPolarizerConfig(input);
  if (isVideoDichroicPolarizerBypassed(cfg)) {
    return Object.freeze({
      bypassed: true,
      polarizationEfficiencyPct: 0,
      glareSuppressionDb: 0,
      skyDepthEv: 0,
      foliageSeparationPct: 0,
      effectiveFilterFactorEv: 0,
    });
  }

  const profile = getDichroicModeProfile(cfg.mode);
  const angularFactor = computeMalusAngularFactor(cfg.rotationDeg);
  const mixFactor = cfg.mix / 100;

  const polarizationEfficiencyPct = roundTo(
    Math.min(100, angularFactor * mixFactor * 100),
    1,
  );
  const glareSuppressionDb = roundTo(
    Math.min(14, (cfg.glareCut / 100) * profile.glareGain * angularFactor * mixFactor * 10.5),
    2,
  );
  const skyDepthEv = roundTo(
    Math.min(2.4, (cfg.skyDeepening / 100) * profile.skyGain * angularFactor * mixFactor * 1.85),
    2,
  );
  const foliageSeparationPct = roundTo(
    Math.min(100, (cfg.foliageContrast / 100) * profile.foliageGain * angularFactor * mixFactor * 88),
    1,
  );
  const effectiveFilterFactorEv = roundTo(
    (cfg.opticalDensityEv - (cfg.glareCut / 100) * 0.25 * angularFactor) * mixFactor,
    2,
  );

  return Object.freeze({
    bypassed: false,
    polarizationEfficiencyPct,
    glareSuppressionDb,
    skyDepthEv,
    foliageSeparationPct,
    effectiveFilterFactorEv,
  });
}

export function buildVideoDichroicPolarizerFiltergraph(
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): string {
  const cfg = sanitizeVideoDichroicPolarizerConfig(input);
  if (isVideoDichroicPolarizerBypassed(cfg)) {
    return 'null';
  }

  const profile = getDichroicModeProfile(cfg.mode);
  const angularFactor = computeMalusAngularFactor(cfg.rotationDeg);
  const mixFactor = cfg.mix / 100;
  const eff = angularFactor * mixFactor;

  const contrast = clampFinite(
    1 + ((cfg.glareCut * 0.0022 + cfg.foliageContrast * 0.0025) * eff),
    0.5,
    1.8,
    1.0,
  );
  const brightness = clampFinite(
    cfg.opticalDensityEv * 0.14 * mixFactor - (cfg.glareCut / 100) * 0.04 * eff,
    -0.45,
    0.35,
    0.0,
  );
  const saturation = clampFinite(
    1 + ((cfg.skyDeepening * 0.0032 + cfg.foliageContrast * 0.0035 + cfg.glareCut * 0.0018) * eff),
    0.6,
    1.95,
    1.0,
  );
  const gamma = clampFinite(
    1 - (cfg.highlightRolloff / 100) * 0.12 * mixFactor,
    0.7,
    1.3,
    1.0,
  );

  // Colorbalance approximations for sky deepening, foliage separation, and warm dichroic retarder
  const rs = clampFinite(-0.04 * (cfg.skyDeepening / 100) * eff, -0.35, 0.35, 0);
  const gs = clampFinite(0.05 * (cfg.foliageContrast / 100) * eff, -0.35, 0.35, 0);
  const bs = clampFinite(0.08 * (cfg.skyDeepening / 100) * profile.skyGain * eff, -0.35, 0.35, 0);

  const rm = clampFinite(
    (0.04 * (cfg.foliageContrast / 100) + profile.warmRetardation * 0.35) * eff,
    -0.35,
    0.35,
    0,
  );
  const gm = clampFinite(
    (0.07 * (cfg.foliageContrast / 100) * profile.foliageGain) * eff,
    -0.35,
    0.35,
    0,
  );
  const bm = clampFinite(
    (0.09 * (cfg.skyDeepening / 100) - 0.06 * (cfg.foliageContrast / 100)) * eff,
    -0.35,
    0.35,
    0,
  );

  const rh = clampFinite(
    (profile.warmRetardation * 0.42 - (cfg.highlightRolloff / 100) * 0.04) * eff,
    -0.35,
    0.35,
    0,
  );
  const gh = clampFinite(
    (profile.warmRetardation * 0.14 - (cfg.highlightRolloff / 100) * 0.03) * eff,
    -0.35,
    0.35,
    0,
  );
  const bh = clampFinite(
    ((cfg.skyDeepening / 100) * 0.07 - profile.warmRetardation * 0.28) * eff,
    -0.35,
    0.35,
    0,
  );

  return [
    `eq=contrast=${contrast.toFixed(3)}:brightness=${brightness.toFixed(3)}:saturation=${saturation.toFixed(3)}:gamma=${gamma.toFixed(3)}`,
    `colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`,
  ].join(',');
}

export function summarizeVideoDichroicPolarizerConfig(
  input?: Partial<VideoDichroicPolarizerConfig> | null,
): string {
  const cfg = sanitizeVideoDichroicPolarizerConfig(input);
  if (isVideoDichroicPolarizerBypassed(cfg)) {
    return 'Bypass (dichroic polarizer off)';
  }
  const modeLabel = getVideoDichroicPolarizerModeLabel(cfg.mode);
  return `${modeLabel} · ${Math.round(cfg.rotationDeg)}° · Glare ${Math.round(cfg.glareCut)}% · Sky ${Math.round(cfg.skyDeepening)}% · Mix ${Math.round(cfg.mix)}%`;
}

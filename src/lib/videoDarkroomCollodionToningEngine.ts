/**
 * Pro-NLE Phase 138 — Video Optical Wet-Plate Collodion, Cyanotype Prussian-Blue
 * & Silver-Gelatin Darkroom Toning Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated darkroom chemical processes:
 *   1. `wet-plate-collodion` — orthochromatic blue-sensitive luminance weighting + silver-nitrate
 *      highlight shoulder compression + hand-poured collodion border vignette & edge artifacts
 *   2. `cyanotype-prussian` — ferric-ferrocyanide Prussian-blue tone curve with warm cotton-rag
 *      paper base highlights
 *   3. `selenium-silver-gelatin` — deep cool-plum selenium D-max shadows + split-grade neutral
 *      silver midtones + archival baryta paper highlights
 *   4. `platinum-palladium` — extended velvety tonal range with lifted shadow micro-detail and
 *      warm ivory Arches Platine paper base
 * - 4 deeply frozen studio presets backed by module-level ReadonlyMap with prototype-safe
 *   lookup returning null for unknown/prototype keys (`__proto__`, `constructor`, `toString`)
 * - Deterministic spatial-hash micro-emulsion grain & pour-edge border artifacts (zero Math.random),
 *   non-mutating RGBA pixel processor preserving alpha verbatim with exact bit-identical bypass,
 *   deeply frozen telemetry, bounded numeric FFmpeg filtergraph ('null' on bypass), and summary.
 */

export type VideoDarkroomCollodionProcess =
  | 'wet-plate-collodion'
  | 'cyanotype-prussian'
  | 'selenium-silver-gelatin'
  | 'platinum-palladium';

export type VideoDarkroomCollodionPresetId =
  | 'tintype-wet-plate-portrait'
  | 'sunprint-cyanotype-prussian'
  | 'darkroom-selenium-silver'
  | 'archival-platinum-palladium';

export interface VideoDarkroomCollodionToningConfig {
  readonly enabled: boolean;
  readonly process: VideoDarkroomCollodionProcess;
  /** Darkroom enlarger / plate exposure trim (-2.0..2.0 EV). */
  readonly exposureEv: number;
  /** Chemical developer contrast gamma multiplier (0.5..2.2x). */
  readonly chemicalContrast: number;
  /** Silver-nitrate highlight shoulder compression (0..100%). */
  readonly silverShoulder: number;
  /** Chemical bath toning density / chromatic depth (0..100%). */
  readonly toningDensity: number;
  /** Paper base warmth shift (-50..50%, cool baryta to warm cotton/ivory). */
  readonly paperBaseWarmth: number;
  /** Hand-poured collodion / darkroom edge vignette & irregular border falloff (0..100%). */
  readonly pourEdgeVignette: number;
  /** Deterministic spatial-hash silver-halide / collodion micro-emulsion grain (0..100%). */
  readonly emulsionGrain: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoDarkroomCollodionToningPreset {
  readonly id: VideoDarkroomCollodionPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoDarkroomCollodionToningConfig;
}

export interface VideoDarkroomCollodionToningTelemetry {
  readonly dMaxShadowPct: number;
  readonly paperHighlightPct: number;
  readonly toningDepthPct: number;
  readonly pourEdgeAttenuationDb: number;
  readonly emulsionTextureIndex: number;
  readonly bypassed: boolean;
}

export const VIDEO_DARKROOM_COLLODION_TONING_BOUNDS = Object.freeze({
  exposureEv: Object.freeze({ min: -2.0, max: 2.0, defaultValue: 0 }),
  chemicalContrast: Object.freeze({ min: 0.5, max: 2.2, defaultValue: 1.0 }),
  silverShoulder: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  toningDensity: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  paperBaseWarmth: Object.freeze({ min: -50, max: 50, defaultValue: 0 }),
  pourEdgeVignette: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  emulsionGrain: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_DARKROOM_COLLODION_PROCESSES: readonly VideoDarkroomCollodionProcess[] =
  Object.freeze([
    'wet-plate-collodion',
    'cyanotype-prussian',
    'selenium-silver-gelatin',
    'platinum-palladium',
  ]);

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
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/** Deterministic spatial hash in [-1, 1] for silver-halide / collodion micro-emulsion (zero Math.random). */
function deterministicSpatialHash(x: number, y: number, salt: number): number {
  let h =
    (Math.imul(x + 23, 374761393) +
      Math.imul(y + 41, 668265263) +
      Math.imul(salt + 7, 2147483647)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h & 0xffff) / 32767.5 - 1;
}

export function sanitizeVideoDarkroomCollodionProcess(
  process: unknown,
): VideoDarkroomCollodionProcess {
  switch (process) {
    case 'wet-plate-collodion':
    case 'cyanotype-prussian':
    case 'selenium-silver-gelatin':
    case 'platinum-palladium':
      return process;
    default:
      return 'wet-plate-collodion';
  }
}

export function getVideoDarkroomCollodionProcessLabel(
  process: VideoDarkroomCollodionProcess,
): string {
  switch (process) {
    case 'wet-plate-collodion':
      return 'Wet-Plate Collodion';
    case 'cyanotype-prussian':
      return 'Cyanotype Prussian-Blue';
    case 'selenium-silver-gelatin':
      return 'Selenium Silver-Gelatin';
    case 'platinum-palladium':
      return 'Platinum-Palladium';
  }
}

export function createBypassVideoDarkroomCollodionToningConfig(): VideoDarkroomCollodionToningConfig {
  const b = VIDEO_DARKROOM_COLLODION_TONING_BOUNDS;
  return Object.freeze({
    enabled: false,
    process: 'wet-plate-collodion',
    exposureEv: b.exposureEv.defaultValue,
    chemicalContrast: b.chemicalContrast.defaultValue,
    silverShoulder: b.silverShoulder.defaultValue,
    toningDensity: b.toningDensity.defaultValue,
    paperBaseWarmth: b.paperBaseWarmth.defaultValue,
    pourEdgeVignette: b.pourEdgeVignette.defaultValue,
    emulsionGrain: b.emulsionGrain.defaultValue,
    mix: b.mix.defaultValue,
  });
}

export function sanitizeVideoDarkroomCollodionToningConfig(
  input?: Partial<VideoDarkroomCollodionToningConfig> | null,
): VideoDarkroomCollodionToningConfig {
  const b = VIDEO_DARKROOM_COLLODION_TONING_BOUNDS;
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    process: sanitizeVideoDarkroomCollodionProcess(src.process),
    exposureEv: roundTo(
      clampFinite(src.exposureEv, b.exposureEv.min, b.exposureEv.max, b.exposureEv.defaultValue),
      2,
    ),
    chemicalContrast: roundTo(
      clampFinite(
        src.chemicalContrast,
        b.chemicalContrast.min,
        b.chemicalContrast.max,
        b.chemicalContrast.defaultValue,
      ),
      2,
    ),
    silverShoulder: roundTo(
      clampFinite(
        src.silverShoulder,
        b.silverShoulder.min,
        b.silverShoulder.max,
        b.silverShoulder.defaultValue,
      ),
      1,
    ),
    toningDensity: roundTo(
      clampFinite(
        src.toningDensity,
        b.toningDensity.min,
        b.toningDensity.max,
        b.toningDensity.defaultValue,
      ),
      1,
    ),
    paperBaseWarmth: roundTo(
      clampFinite(
        src.paperBaseWarmth,
        b.paperBaseWarmth.min,
        b.paperBaseWarmth.max,
        b.paperBaseWarmth.defaultValue,
      ),
      1,
    ),
    pourEdgeVignette: roundTo(
      clampFinite(
        src.pourEdgeVignette,
        b.pourEdgeVignette.min,
        b.pourEdgeVignette.max,
        b.pourEdgeVignette.defaultValue,
      ),
      1,
    ),
    emulsionGrain: roundTo(
      clampFinite(
        src.emulsionGrain,
        b.emulsionGrain.min,
        b.emulsionGrain.max,
        b.emulsionGrain.defaultValue,
      ),
      1,
    ),
    mix: roundTo(clampFinite(src.mix, b.mix.min, b.mix.max, b.mix.defaultValue), 1),
  });
}

export function isVideoDarkroomCollodionToningBypassed(
  config: VideoDarkroomCollodionToningConfig,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const VIDEO_DARKROOM_COLLODION_TONING_PRESETS: readonly VideoDarkroomCollodionToningPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'tintype-wet-plate-portrait',
      label: 'Tintype Wet-Plate',
      description:
        'Orthochromatic blue-sensitive collodion plate with silver-nitrate shoulder rolloff, hand-poured edge vignette, and fine emulsion grain.',
      config: Object.freeze({
        enabled: true,
        process: 'wet-plate-collodion',
        exposureEv: 0.15,
        chemicalContrast: 1.32,
        silverShoulder: 64,
        toningDensity: 78,
        paperBaseWarmth: 12,
        pourEdgeVignette: 52,
        emulsionGrain: 34,
        mix: 94,
      }),
    }),
    Object.freeze({
      id: 'sunprint-cyanotype-prussian',
      label: 'Prussian Cyanotype',
      description:
        'Classic 1842 ferric-ferrocyanide Prussian-blue sunprint tone curve paired with warm cotton-rag paper highlights and crisp UV exposure.',
      config: Object.freeze({
        enabled: true,
        process: 'cyanotype-prussian',
        exposureEv: 0.05,
        chemicalContrast: 1.24,
        silverShoulder: 38,
        toningDensity: 90,
        paperBaseWarmth: 22,
        pourEdgeVignette: 26,
        emulsionGrain: 22,
        mix: 96,
      }),
    }),
    Object.freeze({
      id: 'darkroom-selenium-silver',
      label: 'Selenium Silver-Gelatin',
      description:
        'Archival fiber-base silver-gelatin print toned in selenium bath for deep cool-plum D-max shadows and luminous split-grade midtones.',
      config: Object.freeze({
        enabled: true,
        process: 'selenium-silver-gelatin',
        exposureEv: -0.05,
        chemicalContrast: 1.38,
        silverShoulder: 52,
        toningDensity: 74,
        paperBaseWarmth: -14,
        pourEdgeVignette: 20,
        emulsionGrain: 24,
        mix: 92,
      }),
    }),
    Object.freeze({
      id: 'archival-platinum-palladium',
      label: 'Platinum-Palladium',
      description:
        'Hand-coated platinum-palladium matte contact print with extended velvety shadow separation and warm ivory Arches Platine paper base.',
      config: Object.freeze({
        enabled: true,
        process: 'platinum-palladium',
        exposureEv: 0.1,
        chemicalContrast: 1.06,
        silverShoulder: 46,
        toningDensity: 68,
        paperBaseWarmth: 30,
        pourEdgeVignette: 18,
        emulsionGrain: 18,
        mix: 90,
      }),
    }),
  ]);

export const VIDEO_DARKROOM_COLLODION_TONING_PRESET_MAP: ReadonlyMap<
  string,
  VideoDarkroomCollodionToningPreset
> = new Map(VIDEO_DARKROOM_COLLODION_TONING_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoDarkroomCollodionToningPresetById(
  id: string,
): VideoDarkroomCollodionToningPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_DARKROOM_COLLODION_TONING_PRESET_MAP.get(id) ?? null;
}

/**
 * Evaluates a 3-stop tonal ramp (D-max shadow -> midtone -> paper highlight) for a given density t in [0, 1].
 */
function evaluateThreeStopTone(
  t: number,
  shadowR: number,
  shadowG: number,
  shadowB: number,
  midR: number,
  midG: number,
  midB: number,
  hiR: number,
  hiG: number,
  hiB: number,
): readonly [number, number, number] {
  const clamped = clampUnit(t);
  if (clamped < 0.5) {
    const u = clamped * 2;
    return [
      shadowR + (midR - shadowR) * u,
      shadowG + (midG - shadowG) * u,
      shadowB + (midB - shadowB) * u,
    ];
  }
  const u = (clamped - 0.5) * 2;
  return [
    midR + (hiR - midR) * u,
    midG + (hiG - midG) * u,
    midB + (hiB - midB) * u,
  ];
}

/**
 * Maps a darkroom process tone value `t` in [0, 1] to linear-ish RGB in [0, 1].
 */
function mapDarkroomProcessColor(
  process: VideoDarkroomCollodionProcess,
  tone: number,
  toningDepthNorm: number,
  paperWarmthNorm: number,
): readonly [number, number, number] {
  const t = clampUnit(tone);
  let tr: number;
  let tg: number;
  let tb: number;

  switch (process) {
    case 'wet-plate-collodion': {
      // Metallic silver-tin shadows -> pewter midtones -> cool-cream silver-nitrate highlights
      [tr, tg, tb] = evaluateThreeStopTone(
        t,
        0.045, 0.048, 0.056,
        0.48, 0.465, 0.435,
        0.945, 0.925, 0.875,
      );
      break;
    }
    case 'cyanotype-prussian': {
      // Ferric-ferrocyanide Prussian-blue D-max -> rich cyanotype mid-blue -> warm cotton paper base
      [tr, tg, tb] = evaluateThreeStopTone(
        t,
        0.028, 0.095, 0.245,
        0.115, 0.345, 0.605,
        0.955, 0.94, 0.895,
      );
      break;
    }
    case 'selenium-silver-gelatin': {
      // Deep cool-plum selenium D-max shadows -> crisp neutral silver midtones -> baryta paper white
      [tr, tg, tb] = evaluateThreeStopTone(
        t,
        0.088, 0.052, 0.108,
        0.505, 0.492, 0.515,
        0.968, 0.962, 0.948,
      );
      break;
    }
    case 'platinum-palladium': {
      // Extended velvety warm charcoal shadows -> soft taupe midtones -> warm ivory Arches Platine base
      [tr, tg, tb] = evaluateThreeStopTone(
        t,
        0.095, 0.084, 0.072,
        0.545, 0.508, 0.458,
        0.965, 0.935, 0.868,
      );
      break;
    }
  }

  // Blend between neutral monochrome and full chemical bath toning density
  let r = t + (tr - t) * toningDepthNorm;
  let g = t + (tg - t) * toningDepthNorm;
  let b = t + (tb - t) * toningDepthNorm;

  // Apply paper-base warmth primarily in mid-to-highlight paper reflectance
  const highlightWeight = Math.pow(t, 1.35);
  const warmthShift = paperWarmthNorm * 0.12 * highlightWeight;
  r = clampUnit(r + warmthShift);
  g = clampUnit(g + warmthShift * 0.35);
  b = clampUnit(b - warmthShift * 1.15);

  return [r, g, b];
}

/**
 * Pure, non-mutating, deterministic RGBA pixel processor for Wet-Plate Collodion,
 * Cyanotype Prussian-Blue, Selenium Silver-Gelatin, and Platinum-Palladium darkroom toning.
 * - Preserves alpha channel verbatim.
 * - Returns an exact bit-identical copy when bypassed (`!enabled || mix === 0`).
 */
export function processVideoDarkroomCollodionToningRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  rawConfig?: Partial<VideoDarkroomCollodionToningConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeHeight = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLen = safeWidth * safeHeight * 4;
  const out = new Uint8ClampedArray(src.length);

  const config = sanitizeVideoDarkroomCollodionToningConfig(rawConfig);
  if (isVideoDarkroomCollodionToningBypassed(config) || expectedLen === 0 || src.length < expectedLen) {
    out.set(src);
    return out;
  }

  // Copy any trailing bytes verbatim
  if (src.length > expectedLen) {
    out.set(src.subarray(expectedLen), expectedLen);
  }

  const mix = config.mix / 100;
  const invMix = 1 - mix;
  const exposureGain = Math.pow(2, config.exposureEv * 0.55);
  const contrast = config.chemicalContrast;
  const shoulderNorm = config.silverShoulder / 100;
  const toningDepthNorm = config.toningDensity / 100;
  const paperWarmthNorm = config.paperBaseWarmth / 50; // -1..+1
  const pourVigNorm = config.pourEdgeVignette / 100;
  const grainNorm = config.emulsionGrain / 100;

  const invHalfW = safeWidth > 1 ? 2 / (safeWidth - 1) : 0;
  const invHalfH = safeHeight > 1 ? 2 / (safeHeight - 1) : 0;

  for (let y = 0; y < safeHeight; y++) {
    const ny = safeHeight > 1 ? y * invHalfH - 1 : 0;
    const rowOffset = y * safeWidth * 4;

    for (let x = 0; x < safeWidth; x++) {
      const idx = rowOffset + x * 4;
      const sr = src[idx] / 255;
      const sg = src[idx + 1] / 255;
      const sb = src[idx + 2] / 255;
      const sa = src[idx + 3];

      // Process-specific spectral luminance sensitivity
      let luma: number;
      switch (config.process) {
        case 'wet-plate-collodion':
          // Orthochromatic blue/UV-sensitive emulsion: blues brighten, reds darken
          luma = 0.12 * sr + 0.34 * sg + 0.54 * sb;
          break;
        case 'cyanotype-prussian':
          // UV/blue ferric salt sensitivity with crisp midtone separation
          luma = 0.22 * sr + 0.42 * sg + 0.36 * sb;
          break;
        case 'selenium-silver-gelatin':
          // Panchromatic Rec.709 silver-halide emulsion
          luma = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
          break;
        case 'platinum-palladium':
          // Balanced panchromatic with slightly warmer skin-tone luminance
          luma = 0.28 * sr + 0.62 * sg + 0.10 * sb;
          break;
      }

      // Exposure & developer contrast
      let tone = clampUnit(luma * exposureGain);
      if (config.process === 'platinum-palladium') {
        // Extended velvety tonal range: gentle toe lift + soft midtone S-curve
        const lifted = 0.045 + tone * 0.935;
        tone = clampUnit((lifted - 0.5) * contrast + 0.5);
      } else if (config.process === 'selenium-silver-gelatin') {
        // Split-grade silver-gelatin: deepened D-max shadows + crisp silver midtones
        const graded = Math.pow(tone, 1.08);
        tone = clampUnit((graded - 0.48) * contrast + 0.48);
      } else {
        tone = clampUnit((tone - 0.5) * contrast + 0.5);
      }

      // Silver-nitrate highlight shoulder compression (smooth rolloff above 0.65)
      if (shoulderNorm > 0 && tone > 0.62) {
        const excess = tone - 0.62;
        const compressed = excess / (1 + excess * shoulderNorm * 2.2);
        tone = clampUnit(0.62 + compressed);
      }

      // Hand-poured collodion / darkroom edge vignette with deterministic wavy pour-border artifact
      if (pourVigNorm > 0) {
        const nx = safeWidth > 1 ? x * invHalfW - 1 : 0;
        const r2 = nx * nx + ny * ny;
        // Smooth deterministic angular pour-edge irregularity
        const angle = Math.atan2(ny, nx);
        const pourWave =
          0.08 * Math.sin(angle * 3 + 0.7) + 0.05 * Math.cos(angle * 5 - 1.1);
        const borderNoise = deterministicSpatialHash(x >> 2, y >> 2, 13) * 0.045;
        const edgeDist = Math.max(0, Math.sqrt(r2) + pourWave + borderNoise - 0.52);
        const attenuation = clampUnit(1 - edgeDist * edgeDist * pourVigNorm * 1.15);
        tone = clampUnit(tone * attenuation);
      }

      // Deterministic spatial-hash silver-halide / collodion micro-emulsion grain
      if (grainNorm > 0) {
        const microHash = deterministicSpatialHash(x, y, 29);
        // Stronger grain in midtones, gentler in deep D-max and paper white
        const midWeight = 0.35 + 0.65 * (1 - Math.abs(tone * 2 - 1));
        tone = clampUnit(tone + microHash * grainNorm * 0.085 * midWeight);
      }

      const [tr, tg, tb] = mapDarkroomProcessColor(
        config.process,
        tone,
        toningDepthNorm,
        paperWarmthNorm,
      );

      out[idx] = clampByte((sr * invMix + tr * mix) * 255);
      out[idx + 1] = clampByte((sg * invMix + tg * mix) * 255);
      out[idx + 2] = clampByte((sb * invMix + tb * mix) * 255);
      out[idx + 3] = sa;
    }
  }

  return out;
}

/**
 * Pure deterministic deeply frozen telemetry summarizing darkroom chemical density,
 * paper-base highlight reflectance, toning depth, pour-edge attenuation, and emulsion texture.
 */
export function analyzeVideoDarkroomCollodionToningTelemetry(
  rawConfig?: Partial<VideoDarkroomCollodionToningConfig> | null,
): VideoDarkroomCollodionToningTelemetry {
  const config = sanitizeVideoDarkroomCollodionToningConfig(rawConfig);
  if (isVideoDarkroomCollodionToningBypassed(config)) {
    return Object.freeze({
      dMaxShadowPct: 0,
      paperHighlightPct: 0,
      toningDepthPct: 0,
      pourEdgeAttenuationDb: 0,
      emulsionTextureIndex: 0,
      bypassed: true,
    });
  }

  const mixFactor = config.mix / 100;
  let processShadowBias: number;
  let processHighlightBias: number;
  switch (config.process) {
    case 'wet-plate-collodion':
      processShadowBias = 28;
      processHighlightBias = 19;
      break;
    case 'cyanotype-prussian':
      processShadowBias = 24;
      processHighlightBias = 22;
      break;
    case 'selenium-silver-gelatin':
      processShadowBias = 34;
      processHighlightBias = 17;
      break;
    case 'platinum-palladium':
      processShadowBias = 16;
      processHighlightBias = 25;
      break;
  }

  const dMaxShadowPct = roundTo(
    clampFinite(
      (processShadowBias + (config.chemicalContrast - 1) * 18 - config.exposureEv * 9) * mixFactor,
      0,
      100,
      0,
    ),
    1,
  );

  const paperHighlightPct = roundTo(
    clampFinite(
      (processHighlightBias +
        config.exposureEv * 8 +
        (100 - config.silverShoulder) * 0.08 +
        Math.abs(config.paperBaseWarmth) * 0.06) *
        mixFactor,
      0,
      100,
      0,
    ),
    1,
  );

  const toningDepthPct = roundTo(clampFinite(config.toningDensity * mixFactor, 0, 100, 0), 1);
  const pourEdgeAttenuationDb = roundTo(
    clampFinite((config.pourEdgeVignette / 100) * 9.5 * mixFactor, 0, 12, 0),
    2,
  );
  const emulsionTextureIndex = roundTo(
    clampFinite(
      (config.emulsionGrain * 0.72 + config.pourEdgeVignette * 0.28) * mixFactor,
      0,
      100,
      0,
    ),
    1,
  );

  return Object.freeze({
    dMaxShadowPct,
    paperHighlightPct,
    toningDepthPct,
    pourEdgeAttenuationDb,
    emulsionTextureIndex,
    bypassed: false,
  });
}

/**
 * Builds a bounded, numeric FFmpeg video filtergraph approximating the active darkroom
 * collodion/cyanotype/silver-gelatin toning grade. Returns `'null'` when bypassed.
 */
export function buildVideoDarkroomCollodionToningFiltergraph(
  rawConfig?: Partial<VideoDarkroomCollodionToningConfig> | null,
): string {
  const config = sanitizeVideoDarkroomCollodionToningConfig(rawConfig);
  if (isVideoDarkroomCollodionToningBypassed(config)) {
    return 'null';
  }

  const mix = config.mix / 100;
  const depth = (config.toningDensity / 100) * mix;
  const warmth = (config.paperBaseWarmth / 50) * 0.14 * mix;
  const contrast = roundTo(clampFinite(1 + (config.chemicalContrast - 1) * mix, 0.5, 2.2, 1), 3);
  const brightness = roundTo(clampFinite(config.exposureEv * 0.12 * mix, -0.35, 0.35, 0), 3);
  const gamma = roundTo(clampFinite(1 + (config.silverShoulder / 100) * 0.22 * mix, 0.6, 1.5, 1), 3);
  const sat = roundTo(clampFinite(1 - mix * 0.92, 0, 1, 0.1), 3);

  const stages: string[] = [
    `eq=contrast=${contrast}:brightness=${brightness}:gamma=${gamma}:saturation=${sat}`,
  ];

  // Process-specific colorbalance split-toning
  let rs = 0;
  let gs = 0;
  let bs = 0;
  let rm = 0;
  let gm = 0;
  let bm = 0;
  let rh = warmth;
  let gh = warmth * 0.3;
  let bh = -warmth;

  switch (config.process) {
    case 'wet-plate-collodion':
      rs = -0.04 * depth;
      gs = -0.02 * depth;
      bs = 0.04 * depth;
      rm = 0.04 * depth;
      gm = 0.02 * depth;
      bm = -0.05 * depth;
      rh += 0.08 * depth;
      bh -= 0.08 * depth;
      break;
    case 'cyanotype-prussian':
      rs = -0.32 * depth;
      gs = -0.06 * depth;
      bs = 0.38 * depth;
      rm = -0.24 * depth;
      gm = 0.04 * depth;
      bm = 0.34 * depth;
      rh += 0.06 * depth;
      gh += 0.04 * depth;
      bh -= 0.04 * depth;
      break;
    case 'selenium-silver-gelatin':
      rs = 0.12 * depth;
      gs = -0.08 * depth;
      bs = 0.16 * depth;
      rm = 0.02 * depth;
      gm = 0;
      bm = 0.04 * depth;
      break;
    case 'platinum-palladium':
      rs = 0.08 * depth;
      gs = 0.04 * depth;
      bs = -0.06 * depth;
      rm = 0.1 * depth;
      gm = 0.05 * depth;
      bm = -0.08 * depth;
      rh += 0.12 * depth;
      gh += 0.06 * depth;
      bh -= 0.12 * depth;
      break;
  }

  stages.push(
    `colorbalance=rs=${roundTo(clampFinite(rs, -1, 1, 0), 3)}:gs=${roundTo(clampFinite(gs, -1, 1, 0), 3)}:bs=${roundTo(clampFinite(bs, -1, 1, 0), 3)}:rm=${roundTo(clampFinite(rm, -1, 1, 0), 3)}:gm=${roundTo(clampFinite(gm, -1, 1, 0), 3)}:bm=${roundTo(clampFinite(bm, -1, 1, 0), 3)}:rh=${roundTo(clampFinite(rh, -1, 1, 0), 3)}:gh=${roundTo(clampFinite(gh, -1, 1, 0), 3)}:bh=${roundTo(clampFinite(bh, -1, 1, 0), 3)}`,
  );

  if (config.pourEdgeVignette > 0) {
    const angleRad = roundTo(
      clampFinite((config.pourEdgeVignette / 100) * 1.15 * mix, 0.08, 1.35, 0.4),
      3,
    );
    stages.push(`vignette=angle=${angleRad}`);
  }

  if (config.emulsionGrain > 0) {
    const strength = Math.round(clampFinite(config.emulsionGrain * 0.28 * mix, 1, 28, 4));
    stages.push(`noise=alls=${strength}:allf=t+u`);
  }

  return stages.join(',');
}

/**
 * Concise single-line human-readable status summary for the VideoScopesPanel Astryx UI.
 */
export function summarizeVideoDarkroomCollodionToningConfig(
  rawConfig?: Partial<VideoDarkroomCollodionToningConfig> | null,
): string {
  const config = sanitizeVideoDarkroomCollodionToningConfig(rawConfig);
  if (isVideoDarkroomCollodionToningBypassed(config)) {
    return 'Bypass (darkroom collodion & toning off)';
  }
  const evSign = config.exposureEv >= 0 ? '+' : '';
  return `${getVideoDarkroomCollodionProcessLabel(config.process)} · EV ${evSign}${config.exposureEv.toFixed(2)} · Tone ${Math.round(config.toningDensity)}% · Pour ${Math.round(config.pourEdgeVignette)}% · Mix ${Math.round(config.mix)}%`;
}

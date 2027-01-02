/**
 * Pro-NLE Phase 150 (Sesquicentennial Milestone) — Pure Zero-Dep Video Optical Cinema
 * Two-Strip Bi-Pack Red-Cyan Emulsion & Silver-Halide Density Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/presets/outputs/telemetry, prototype-safe ReadonlyMap lookups,
 * strict Number.isFinite clamping, switch-validated operating modes, verbatim alpha
 * preservation, orthochromatic blue-green + panchromatic red-orange record separation,
 * red-vermilion & cyan-teal subtractive dye matrices, silver-halide density shoulder/toe
 * roll-off, dye-bleed softness, warm-highlight/cool-shadow balance, optical gate vignette,
 * diagnostic showRecordSplit view (left = red-record density, right = green-cyan-record
 * density), CSS preview filter projection, bounded FFmpeg filtergraph builder, and exact
 * bit-identical non-mutating bypass.
 */

export const VIDEO_TWO_STRIP_BIPACK_MODES = Object.freeze([
  'technicolor-2strip',
  'cinecolor-bipack',
  'multichrome-amber-teal',
  'archival-silver-dye',
] as const);

export type VideoTwoStripBipackMode = (typeof VIDEO_TWO_STRIP_BIPACK_MODES)[number];

export type VideoTwoStripBipackPresetId =
  | 'two_strip_vermilion_teal'
  | 'cinecolor_1930s_bipack'
  | 'silver_halide_archival_print'
  | 'warm_amber_cyan_emulsion';

export interface VideoTwoStripBipackConfig {
  readonly enabled: boolean;
  readonly mode: VideoTwoStripBipackMode;
  /** Red-vermilion & cyan-teal subtractive dye density (0–100%). */
  readonly dyeDensity: number;
  /** Silver-halide S-curve shoulder & toe compression (0–100%). */
  readonly silverHalideDensity: number;
  /** Warm-highlight / cool-shadow color balance (-50 cool cyan to +50 warm vermilion). */
  readonly warmCoolBalance: number;
  /** Imbibition dye-bleed lateral softness (0–100%). */
  readonly dyeBleedSoftness: number;
  /** Classic 1920s–1930s optical gate corner vignette (0–100%). */
  readonly gateVignette: number;
  /** Deterministic orthochromatic/panchromatic silver emulsion grain (0–100%). */
  readonly emulsionGrain: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic split view: left = panchromatic red-record density, right = orthochromatic green-cyan record. */
  readonly showRecordSplit: boolean;
}

export interface VideoTwoStripBipackPreset {
  readonly id: VideoTwoStripBipackPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoTwoStripBipackConfig;
}

export interface VideoTwoStripBipackTelemetry {
  readonly bypassed: boolean;
  /** Effective mix-weighted subtractive red-cyan dye separation index (0–100). */
  readonly dyeSeparationIndex: number;
  /** Effective silver-halide D-max optical density (1.00–3.20 logD). */
  readonly silverHalideDMax: number;
  /** Effective warm/cool highlight-shadow shift in Kelvin equivalent (-1600 to +1600 K). */
  readonly warmCoolShiftK: number;
  /** Effective imbibition dye-bleed blur radius in px (0.00–2.50 px). */
  readonly dyeBleedRadiusPx: number;
  /** Effective optical gate corner falloff in stops (0.00–2.40 EV). */
  readonly gateVignetteStops: number;
}

export const VIDEO_TWO_STRIP_BIPACK_BOUNDS = Object.freeze({
  dyeDensity: Object.freeze({ min: 0, max: 100, default: 0 }),
  silverHalideDensity: Object.freeze({ min: 0, max: 100, default: 0 }),
  warmCoolBalance: Object.freeze({ min: -50, max: 50, default: 0 }),
  dyeBleedSoftness: Object.freeze({ min: 0, max: 100, default: 0 }),
  gateVignette: Object.freeze({ min: 0, max: 100, default: 0 }),
  emulsionGrain: Object.freeze({ min: 0, max: 100, default: 0 }),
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

/** Deterministic spatial emulsion grain hash in [-1, +1] with zero Math.random(). */
function deterministicEmulsionGrain(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = h ^ (h >> 16);
  return ((h & 0xffff) / 32767.5) - 1;
}

export function sanitizeVideoTwoStripBipackMode(mode: unknown): VideoTwoStripBipackMode {
  switch (mode) {
    case 'technicolor-2strip':
    case 'cinecolor-bipack':
    case 'multichrome-amber-teal':
    case 'archival-silver-dye':
      return mode;
    default:
      return 'technicolor-2strip';
  }
}

export function getVideoTwoStripBipackModeLabel(mode: VideoTwoStripBipackMode): string {
  switch (mode) {
    case 'technicolor-2strip':
      return 'Technicolor 2-Strip';
    case 'cinecolor-bipack':
      return 'Cinecolor Bi-Pack';
    case 'multichrome-amber-teal':
      return 'Multichrome Amber-Teal';
    case 'archival-silver-dye':
      return 'Archival Silver-Dye';
  }
}

export function createBypassVideoTwoStripBipackConfig(): VideoTwoStripBipackConfig {
  return Object.freeze({
    enabled: false,
    mode: 'technicolor-2strip',
    dyeDensity: VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeDensity.default,
    silverHalideDensity: VIDEO_TWO_STRIP_BIPACK_BOUNDS.silverHalideDensity.default,
    warmCoolBalance: VIDEO_TWO_STRIP_BIPACK_BOUNDS.warmCoolBalance.default,
    dyeBleedSoftness: VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeBleedSoftness.default,
    gateVignette: VIDEO_TWO_STRIP_BIPACK_BOUNDS.gateVignette.default,
    emulsionGrain: VIDEO_TWO_STRIP_BIPACK_BOUNDS.emulsionGrain.default,
    mix: VIDEO_TWO_STRIP_BIPACK_BOUNDS.mix.default,
    showRecordSplit: false,
  });
}

export function sanitizeVideoTwoStripBipackConfig(
  input?: Partial<VideoTwoStripBipackConfig> | null,
): VideoTwoStripBipackConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoTwoStripBipackMode(src.mode),
    dyeDensity: roundTo(
      clampFinite(
        src.dyeDensity,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeDensity.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeDensity.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeDensity.default,
      ),
      1,
    ),
    silverHalideDensity: roundTo(
      clampFinite(
        src.silverHalideDensity,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.silverHalideDensity.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.silverHalideDensity.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.silverHalideDensity.default,
      ),
      1,
    ),
    warmCoolBalance: roundTo(
      clampFinite(
        src.warmCoolBalance,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.warmCoolBalance.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.warmCoolBalance.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.warmCoolBalance.default,
      ),
      1,
    ),
    dyeBleedSoftness: roundTo(
      clampFinite(
        src.dyeBleedSoftness,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeBleedSoftness.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeBleedSoftness.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeBleedSoftness.default,
      ),
      1,
    ),
    gateVignette: roundTo(
      clampFinite(
        src.gateVignette,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.gateVignette.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.gateVignette.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.gateVignette.default,
      ),
      1,
    ),
    emulsionGrain: roundTo(
      clampFinite(
        src.emulsionGrain,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.emulsionGrain.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.emulsionGrain.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.emulsionGrain.default,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        src.mix,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.mix.min,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.mix.max,
        VIDEO_TWO_STRIP_BIPACK_BOUNDS.mix.default,
      ),
      1,
    ),
    showRecordSplit: Boolean(src.showRecordSplit),
  });
}

export function isVideoTwoStripBipackBypassed(
  config: Partial<VideoTwoStripBipackConfig> | null | undefined,
): boolean {
  const safe = sanitizeVideoTwoStripBipackConfig(config);
  return !safe.enabled || safe.mix <= 0;
}

export const VIDEO_TWO_STRIP_BIPACK_PRESETS: readonly VideoTwoStripBipackPreset[] = Object.freeze([
  Object.freeze({
    id: 'two_strip_vermilion_teal' as const,
    label: 'Two-Strip Vermilion & Teal',
    description:
      'Authentic 1928 Technicolor Process 3 subtractive dye-transfer matrix pairing vivid red-vermilion highlights with lush blue-green cyan shadows and soft imbibition dye bleed.',
    config: sanitizeVideoTwoStripBipackConfig({
      enabled: true,
      mode: 'technicolor-2strip',
      dyeDensity: 82,
      silverHalideDensity: 54,
      warmCoolBalance: 14,
      dyeBleedSoftness: 32,
      gateVignette: 34,
      emulsionGrain: 24,
      mix: 100,
      showRecordSplit: false,
    }),
  }),
  Object.freeze({
    id: 'cinecolor_1930s_bipack' as const,
    label: 'Cinecolor 1930s Bi-Pack',
    description:
      'Classic 1930s Cinecolor bi-pack negative emulation with orthochromatic blue-green front emulsion, panchromatic orange-red rear record, iron-toning cyan skies, and punchy silver density.',
    config: sanitizeVideoTwoStripBipackConfig({
      enabled: true,
      mode: 'cinecolor-bipack',
      dyeDensity: 76,
      silverHalideDensity: 66,
      warmCoolBalance: -12,
      dyeBleedSoftness: 42,
      gateVignette: 42,
      emulsionGrain: 30,
      mix: 100,
      showRecordSplit: false,
    }),
  }),
  Object.freeze({
    id: 'silver_halide_archival_print' as const,
    label: 'Silver-Halide Archival Print',
    description:
      'High-Dmax archival nitrate print retaining deep silver-halide shoulder/toe roll-off, restrained vermilion-cyan dye saturation, tactile 35mm emulsion grain, and subtle gate vignette.',
    config: sanitizeVideoTwoStripBipackConfig({
      enabled: true,
      mode: 'archival-silver-dye',
      dyeDensity: 58,
      silverHalideDensity: 84,
      warmCoolBalance: 6,
      dyeBleedSoftness: 22,
      gateVignette: 48,
      emulsionGrain: 38,
      mix: 95,
      showRecordSplit: false,
    }),
  }),
  Object.freeze({
    id: 'warm_amber_cyan_emulsion' as const,
    label: 'Warm Amber & Cyan Emulsion',
    description:
      'Luminous Multichrome amber-gold skin-tone highlights balanced against cool deep-cyan shadows with gentle imbibition softness for period cinema, music videos, and editorial reels.',
    config: sanitizeVideoTwoStripBipackConfig({
      enabled: true,
      mode: 'multichrome-amber-teal',
      dyeDensity: 70,
      silverHalideDensity: 46,
      warmCoolBalance: 26,
      dyeBleedSoftness: 28,
      gateVignette: 26,
      emulsionGrain: 18,
      mix: 92,
      showRecordSplit: false,
    }),
  }),
]);

const PRESET_BY_ID: ReadonlyMap<string, VideoTwoStripBipackPreset> = new Map(
  VIDEO_TWO_STRIP_BIPACK_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoTwoStripBipackPresetById(
  id: string | null | undefined,
): VideoTwoStripBipackPreset | null {
  if (typeof id !== 'string') return null;
  return PRESET_BY_ID.get(id) ?? null;
}

interface ModeProfile {
  readonly redHighlightTint: readonly [number, number, number];
  readonly cyanShadowTint: readonly [number, number, number];
  readonly shoulderStrength: number;
  readonly toeCompression: number;
  readonly silverRetention: number;
}

function getModeProfile(mode: VideoTwoStripBipackMode): ModeProfile {
  switch (mode) {
    case 'technicolor-2strip':
      return {
        redHighlightTint: [1.12, 0.42, 0.24],
        cyanShadowTint: [0.16, 0.88, 0.94],
        shoulderStrength: 1.0,
        toeCompression: 0.95,
        silverRetention: 0.14,
      };
    case 'cinecolor-bipack':
      return {
        redHighlightTint: [1.08, 0.50, 0.22],
        cyanShadowTint: [0.12, 0.82, 1.02],
        shoulderStrength: 1.12,
        toeCompression: 1.08,
        silverRetention: 0.20,
      };
    case 'multichrome-amber-teal':
      return {
        redHighlightTint: [1.14, 0.66, 0.24],
        cyanShadowTint: [0.14, 0.84, 0.90],
        shoulderStrength: 0.92,
        toeCompression: 0.85,
        silverRetention: 0.10,
      };
    case 'archival-silver-dye':
      return {
        redHighlightTint: [1.02, 0.56, 0.36],
        cyanShadowTint: [0.28, 0.78, 0.84],
        shoulderStrength: 1.24,
        toeCompression: 1.18,
        silverRetention: 0.34,
      };
  }
}

/**
 * Silver-halide H&D characteristic S-curve with smooth toe compression and shoulder roll-off.
 */
function applySilverHalideDensityCurve(
  value: number,
  densityNorm: number,
  shoulderStrength: number,
  toeCompression: number,
): number {
  const x = clampUnit(value);
  if (densityNorm <= 0) return x;

  // Smooth S-curve contrast around mid-density 0.46
  const slope = 1 + densityNorm * 1.45 * shoulderStrength;
  const centered = x - 0.46;
  const sCurve = 0.46 + (centered * slope) / (1 + Math.abs(centered) * (slope - 1) * 1.35);

  // Toe density darkening & soft shoulder highlight roll-off
  const toeFactor = 1 - densityNorm * 0.22 * toeCompression * Math.pow(1 - x, 2.2);
  const shoulderRoll =
    x > 0.72
      ? x - densityNorm * 0.14 * shoulderStrength * Math.pow((x - 0.72) / 0.28, 1.8)
      : x;

  const blended = sCurve * 0.68 + shoulderRoll * 0.32;
  return clampUnit(blended * toeFactor);
}

/**
 * Pure, deterministic RGBA processor for Two-Strip Bi-Pack Red-Cyan Emulsion & Silver-Halide Density.
 * Preserves alpha verbatim and returns an exact bit-identical copy on bypass without mutating input.
 */
export function processVideoTwoStripBipackRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoTwoStripBipackConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return out;
  }

  const config = sanitizeVideoTwoStripBipackConfig(inputConfig);
  if (isVideoTwoStripBipackBypassed(config)) {
    return out;
  }

  const profile = getModeProfile(config.mode);
  const mixNorm = config.mix / 100;
  const dyeNorm = config.dyeDensity / 100;
  const silverNorm = config.silverHalideDensity / 100;
  const balanceNorm = config.warmCoolBalance / 50; // [-1, +1]
  const bleedNorm = config.dyeBleedSoftness / 100;
  const vignetteNorm = config.gateVignette / 100;
  const grainNorm = config.emulsionGrain / 100;

  const pixelCount = width * height;
  const redRecordBuf = new Float32Array(pixelCount);
  const cyanRecordBuf = new Float32Array(pixelCount);

  // Pass 1: Separate panchromatic red-orange record & orthochromatic blue-green record
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx] / 255;
    const g = rgba[idx + 1] / 255;
    const b = rgba[idx + 2] / 255;

    // Panchromatic rear strip captures red + warm orange (weighted R/G)
    const rawRedRecord = clampUnit(r * 0.78 + g * 0.20 + b * 0.02);
    // Orthochromatic front strip captures blue + green (blind to deep red)
    const rawCyanRecord = clampUnit(r * 0.05 + g * 0.56 + b * 0.39);

    redRecordBuf[i] = applySilverHalideDensityCurve(
      rawRedRecord,
      silverNorm,
      profile.shoulderStrength,
      profile.toeCompression,
    );
    cyanRecordBuf[i] = applySilverHalideDensityCurve(
      rawCyanRecord,
      silverNorm,
      profile.shoulderStrength,
      profile.toeCompression,
    );
  }

  const invHalfW = width > 1 ? 2 / (width - 1) : 0;
  const invHalfH = height > 1 ? 2 / (height - 1) : 0;
  const splitX = Math.floor(width / 2);

  // Pass 2: Optional lateral imbibition dye-bleed, subtractive dye synthesis, warm/cool balance, vignette & grain
  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y * invHalfH - 1 : 0;
    const ny2 = ny * ny;
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const pIdx = rowOffset + x;
      const idx = pIdx * 4;

      const origR = rgba[idx] / 255;
      const origG = rgba[idx + 1] / 255;
      const origB = rgba[idx + 2] / 255;

      let redRec = redRecordBuf[pIdx];
      let cyanRec = cyanRecordBuf[pIdx];

      // Imbibition dye-bleed softness (3-tap horizontal + vertical neighbor diffusion)
      if (bleedNorm > 0 && width > 2 && height > 2) {
        const left = x > 0 ? pIdx - 1 : pIdx;
        const right = x < width - 1 ? pIdx + 1 : pIdx;
        const up = y > 0 ? pIdx - width : pIdx;
        const down = y < height - 1 ? pIdx + width : pIdx;

        const avgRed =
          (redRecordBuf[left] + redRecordBuf[right] + redRecordBuf[up] + redRecordBuf[down]) * 0.25;
        const avgCyan =
          (cyanRecordBuf[left] + cyanRecordBuf[right] + cyanRecordBuf[up] + cyanRecordBuf[down]) *
          0.25;

        const bleedWeight = bleedNorm * 0.45;
        redRec = redRec * (1 - bleedWeight) + avgRed * bleedWeight;
        cyanRec = cyanRec * (1 - bleedWeight) + avgCyan * bleedWeight;
      }

      if (config.showRecordSplit) {
        // Diagnostic split: left = panchromatic red-record density, right = orthochromatic green-cyan record
        const isLeft = x < splitX;
        const diagR = isLeft ? clampUnit(redRec * 1.08) : clampUnit(cyanRec * 0.18);
        const diagG = isLeft ? clampUnit(redRec * 0.24) : clampUnit(cyanRec * 0.94);
        const diagB = isLeft ? clampUnit(redRec * 0.16) : clampUnit(cyanRec * 0.98);

        out[idx] = clampByte((origR * (1 - mixNorm) + diagR * mixNorm) * 255);
        out[idx + 1] = clampByte((origG * (1 - mixNorm) + diagG * mixNorm) * 255);
        out[idx + 2] = clampByte((origB * (1 - mixNorm) + diagB * mixNorm) * 255);
        out[idx + 3] = rgba[idx + 3];
        continue;
      }

      // Two-strip subtractive dye synthesis:
      // Red-vermilion dye is modulated by panchromatic red-record; cyan-teal dye by orthochromatic record
      const warmBias = 1 + balanceNorm * 0.22;
      const coolBias = 1 - balanceNorm * 0.22;

      const twoStripR = clampUnit(
        redRec * profile.redHighlightTint[0] * warmBias * 0.86 +
          cyanRec * profile.cyanShadowTint[0] * coolBias * 0.22,
      );
      const twoStripG = clampUnit(
        redRec * profile.redHighlightTint[1] * warmBias * 0.48 +
          cyanRec * profile.cyanShadowTint[1] * coolBias * 0.64,
      );
      const twoStripB = clampUnit(
        redRec * profile.redHighlightTint[2] * warmBias * 0.26 +
          cyanRec * profile.cyanShadowTint[2] * coolBias * 0.82,
      );

      // Blend subtractive dye density with neutral silver-halide luminance retention
      const silverLuma = clampUnit(redRec * 0.54 + cyanRec * 0.46);
      const silverBlend = clampUnit(silverNorm * profile.silverRetention + (1 - dyeNorm) * 0.35);

      let outR = origR * (1 - dyeNorm) + twoStripR * dyeNorm;
      let outG = origG * (1 - dyeNorm) + twoStripG * dyeNorm;
      let outB = origB * (1 - dyeNorm) + twoStripB * dyeNorm;

      outR = outR * (1 - silverBlend) + silverLuma * silverBlend;
      outG = outG * (1 - silverBlend) + silverLuma * silverBlend;
      outB = outB * (1 - silverBlend) + silverLuma * silverBlend;

      // Warm highlights / cool shadows split balance
      const luma = clampUnit(outR * 0.299 + outG * 0.587 + outB * 0.114);
      const highlightMask = Math.pow(luma, 1.4);
      const shadowMask = Math.pow(1 - luma, 1.4);

      outR = clampUnit(outR + highlightMask * (0.06 + balanceNorm * 0.08) - shadowMask * 0.05);
      outG = clampUnit(outG + highlightMask * (0.02 + balanceNorm * 0.02) + shadowMask * 0.02);
      outB = clampUnit(outB - highlightMask * (0.05 + balanceNorm * 0.06) + shadowMask * 0.06);

      // Classic optical gate corner vignette
      if (vignetteNorm > 0) {
        const nx = width > 1 ? x * invHalfW - 1 : 0;
        const r2 = nx * nx + ny2;
        const vigFactor = clampUnit(1 - vignetteNorm * 0.55 * Math.pow(Math.min(1.6, r2) / 1.6, 1.45));
        outR *= vigFactor;
        outG *= vigFactor;
        outB *= vigFactor;
      }

      // Deterministic silver-halide emulsion grain (strongest in midtones)
      if (grainNorm > 0) {
        const midtoneWeight = 1 - Math.abs(luma - 0.5) * 1.4;
        const grainDelta =
          deterministicEmulsionGrain(x, y) * grainNorm * 0.11 * Math.max(0.25, midtoneWeight);
        outR = clampUnit(outR + grainDelta);
        outG = clampUnit(outG + grainDelta * 0.96);
        outB = clampUnit(outB + grainDelta * 0.92);
      }

      out[idx] = clampByte((origR * (1 - mixNorm) + outR * mixNorm) * 255);
      out[idx + 1] = clampByte((origG * (1 - mixNorm) + outG * mixNorm) * 255);
      out[idx + 2] = clampByte((origB * (1 - mixNorm) + outB * mixNorm) * 255);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

export function analyzeVideoTwoStripBipackTelemetry(
  inputConfig?: Partial<VideoTwoStripBipackConfig> | null,
): VideoTwoStripBipackTelemetry {
  const config = sanitizeVideoTwoStripBipackConfig(inputConfig);
  const bypassed = isVideoTwoStripBipackBypassed(config);
  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      dyeSeparationIndex: 0,
      silverHalideDMax: 1.0,
      warmCoolShiftK: 0,
      dyeBleedRadiusPx: 0,
      gateVignetteStops: 0,
    });
  }

  const profile = getModeProfile(config.mode);
  const mixNorm = config.mix / 100;
  const dyeSeparationIndex = roundTo(
    clampFinite(config.dyeDensity * mixNorm * (0.92 + profile.shoulderStrength * 0.08), 0, 100, 0),
    1,
  );
  const silverHalideDMax = roundTo(
    clampFinite(
      1.0 + (config.silverHalideDensity / 100) * 1.85 * profile.shoulderStrength * mixNorm,
      1.0,
      3.2,
      1.0,
    ),
    2,
  );
  const warmCoolShiftK = Math.round(
    clampFinite(config.warmCoolBalance * 32 * mixNorm, -1600, 1600, 0),
  );
  const dyeBleedRadiusPx = roundTo(
    clampFinite((config.dyeBleedSoftness / 100) * 2.5 * mixNorm, 0, 2.5, 0),
    2,
  );
  const gateVignetteStops = roundTo(
    clampFinite((config.gateVignette / 100) * 2.4 * mixNorm, 0, 2.4, 0),
    2,
  );

  return Object.freeze({
    bypassed: false,
    dyeSeparationIndex,
    silverHalideDMax,
    warmCoolShiftK,
    dyeBleedRadiusPx,
    gateVignetteStops,
  });
}

export function buildVideoTwoStripBipackCssFilter(
  inputConfig?: Partial<VideoTwoStripBipackConfig> | null,
): string {
  const config = sanitizeVideoTwoStripBipackConfig(inputConfig);
  if (isVideoTwoStripBipackBypassed(config)) {
    return 'none';
  }

  const mixNorm = config.mix / 100;
  const dyeNorm = (config.dyeDensity / 100) * mixNorm;
  const silverNorm = (config.silverHalideDensity / 100) * mixNorm;
  const balanceNorm = (config.warmCoolBalance / 50) * mixNorm;

  const contrast = roundTo(1 + silverNorm * 0.34, 2);
  const saturate = roundTo(1 + dyeNorm * 0.28 - silverNorm * 0.12, 2);
  const sepia = roundTo(clampUnit(dyeNorm * 0.24 + Math.max(0, balanceNorm) * 0.14), 2);
  const hueRotate = Math.round(clampFinite(-10 * dyeNorm + balanceNorm * 12, -24, 24, 0));

  const parts = [
    `contrast(${contrast})`,
    `saturate(${saturate})`,
    `sepia(${sepia})`,
    `hue-rotate(${hueRotate}deg)`,
  ];

  const blurPx = roundTo((config.dyeBleedSoftness / 100) * 0.8 * mixNorm, 2);
  if (blurPx > 0.05) {
    parts.push(`blur(${blurPx}px)`);
  }

  return parts.join(' ');
}

/**
 * Bounded numeric FFmpeg video filtergraph builder for Two-Strip Bi-Pack Red-Cyan Emulsion.
 * Returns 'null' on bypass. Uses strictly clamped numeric parameters (zero string injection).
 */
export function buildVideoTwoStripBipackFiltergraph(
  inputConfig?: Partial<VideoTwoStripBipackConfig> | null,
): string {
  const config = sanitizeVideoTwoStripBipackConfig(inputConfig);
  if (isVideoTwoStripBipackBypassed(config)) {
    return 'null';
  }

  const mixNorm = config.mix / 100;
  const dyeNorm = (config.dyeDensity / 100) * mixNorm;
  const silverNorm = (config.silverHalideDensity / 100) * mixNorm;
  const balanceNorm = (config.warmCoolBalance / 50) * mixNorm;
  const bleedNorm = (config.dyeBleedSoftness / 100) * mixNorm;
  const vignetteNorm = (config.gateVignette / 100) * mixNorm;
  const grainNorm = (config.emulsionGrain / 100) * mixNorm;

  // Two-strip bi-pack channel matrix: reinforce red-orange panchromatic & blue-green orthochromatic records
  const rr = roundTo(clampFinite(1 + dyeNorm * 0.18 + balanceNorm * 0.08, 0.7, 1.35, 1), 3);
  const rg = roundTo(clampFinite(dyeNorm * 0.12, 0, 0.25, 0), 3);
  const rb = roundTo(clampFinite(-dyeNorm * 0.14, -0.25, 0, 0), 3);
  const gr = roundTo(clampFinite(-dyeNorm * 0.06, -0.2, 0.1, 0), 3);
  const gg = roundTo(clampFinite(1 - dyeNorm * 0.04, 0.7, 1.2, 1), 3);
  const gb = roundTo(clampFinite(dyeNorm * 0.14, 0, 0.25, 0), 3);
  const br = roundTo(clampFinite(-dyeNorm * 0.16, -0.3, 0, 0), 3);
  const bg = roundTo(clampFinite(dyeNorm * 0.22, 0, 0.35, 0), 3);
  const bb = roundTo(clampFinite(1 - dyeNorm * 0.12 - balanceNorm * 0.08, 0.65, 1.25, 1), 3);

  const contrast = roundTo(clampFinite(1 + silverNorm * 0.35, 0.8, 1.5, 1), 2);
  const saturation = roundTo(clampFinite(1 + dyeNorm * 0.15 - silverNorm * 0.14, 0.6, 1.4, 1), 2);
  const gamma = roundTo(clampFinite(1 - silverNorm * 0.08, 0.82, 1.15, 1), 2);

  // Warm highlights / cool cyan shadows via colorbalance
  const rs = roundTo(clampFinite(-0.08 * dyeNorm + balanceNorm * 0.05, -0.25, 0.25, 0), 2);
  const gs = roundTo(clampFinite(0.04 * dyeNorm, -0.2, 0.2, 0), 2);
  const bs = roundTo(clampFinite(0.10 * dyeNorm - balanceNorm * 0.06, -0.25, 0.25, 0), 2);
  const rh = roundTo(clampFinite(0.12 * dyeNorm + balanceNorm * 0.08, -0.25, 0.25, 0), 2);
  const bh = roundTo(clampFinite(-0.10 * dyeNorm - balanceNorm * 0.06, -0.25, 0.25, 0), 2);

  const parts: string[] = [
    `colorchannelmixer=rr=${rr}:rg=${rg}:rb=${rb}:gr=${gr}:gg=${gg}:gb=${gb}:br=${br}:bg=${bg}:bb=${bb}`,
    `eq=contrast=${contrast}:saturation=${saturation}:gamma=${gamma}`,
    `colorbalance=rs=${rs}:gs=${gs}:bs=${bs}:rh=${rh}:bh=${bh}`,
  ];

  if (bleedNorm > 0.05) {
    const sigma = roundTo(clampFinite(bleedNorm * 1.1, 0.1, 1.2, 0.3), 2);
    parts.push(`gblur=sigma=${sigma}`);
  }

  if (vignetteNorm > 0.05) {
    const angle = roundTo(clampFinite(vignetteNorm * 0.68, 0.1, 0.8, 0.35), 2);
    parts.push(`vignette=angle=${angle}`);
  }

  if (grainNorm > 0.05) {
    const noiseStrength = Math.round(clampFinite(grainNorm * 14, 1, 16, 4));
    parts.push(`noise=alls=${noiseStrength}:allf=t`);
  }

  return parts.join(',');
}

export function summarizeVideoTwoStripBipackConfig(
  inputConfig?: Partial<VideoTwoStripBipackConfig> | null,
): string {
  const config = sanitizeVideoTwoStripBipackConfig(inputConfig);
  if (isVideoTwoStripBipackBypassed(config)) {
    return 'Two-Strip Bi-Pack: Bypass';
  }

  const modeLabel = getVideoTwoStripBipackModeLabel(config.mode);
  const splitTag = config.showRecordSplit ? ' · Record Split' : '';
  return `Two-Strip Bi-Pack (${modeLabel}) · Dye ${Math.round(config.dyeDensity)}% · Silver ${Math.round(config.silverHalideDensity)}% · Mix ${Math.round(config.mix)}%${splitTag}`;
}

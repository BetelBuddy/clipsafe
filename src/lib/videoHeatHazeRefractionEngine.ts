/**
 * Pro-NLE Phase 132 — Video Optical Heat-Haze Shimmer, Atmospheric Refraction
 * & Thermal Mirage Distortion Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated operating modes: Desert Horizon Mirage, Jet Exhaust Plume,
 *   Tarmac Convection Shimmer, Volcanic Thermal Ripple
 * - 4 deeply frozen studio presets backed by module-level ReadonlyMap with prototype-safe
 *   lookup returning null for unknown/prototype keys (`__proto__`, `constructor`, `toString`)
 * - Deterministic multi-octave sine convection displacement field with bilinear RGBA
 *   sampling, horizon elevation band weighting, subtle R/B atmospheric chromatic refraction,
 *   optional thermal soft blur, exact bit-identical non-mutating bypass, verbatim alpha
 *   preservation, frozen telemetry, bounded numeric FFmpeg filtergraph (`geq`/`rgbashift`/
 *   `gblur`, or `'null'`), and concise human-readable summary
 */

export type VideoHeatHazeRefractionMode =
  | 'desert-horizon-mirage'
  | 'jet-exhaust-plume'
  | 'tarmac-convection-shimmer'
  | 'volcanic-thermal-ripple';

export type VideoHeatHazeRefractionPresetId =
  | 'sahara-horizon-mirage'
  | 'afterburner-jet-plume'
  | 'summer-asphalt-shimmer'
  | 'lava-convection-wave';

export interface VideoHeatHazeRefractionConfig {
  readonly enabled: boolean;
  readonly mode: VideoHeatHazeRefractionMode;
  /** Maximum optical refractive displacement in pixels (0..24 px). */
  readonly displacementPx: number;
  /** Spatial convection wave frequency in cycles per frame height (0.5..12). */
  readonly waveFrequency: number;
  /** Multi-octave convection turbulence intensity (0..100%). */
  readonly turbulence: number;
  /** Vertical horizon elevation zone weighting (0..100%). */
  readonly horizonBand: number;
  /** Subtle R/B atmospheric chromatic dispersion (0..100%). */
  readonly chromaticSplit: number;
  /** Thermal atmospheric soft blur amount (0..100%). */
  readonly softBlur: number;
  /** Deterministic temporal convection phase (0..1000). */
  readonly framePhase: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoHeatHazeRefractionPreset {
  readonly id: VideoHeatHazeRefractionPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoHeatHazeRefractionConfig;
}

export interface VideoHeatHazeRefractionTelemetry {
  readonly effectiveDisplacementPx: number;
  readonly chromaticSpreadPx: number;
  readonly blurSigma: number;
  readonly horizonCoveragePct: number;
  readonly turbulenceIndex: number;
  readonly bypassed: boolean;
}

export const VIDEO_HEAT_HAZE_REFRACTION_BOUNDS = Object.freeze({
  displacementPx: Object.freeze({ min: 0, max: 24, defaultValue: 0 }),
  waveFrequency: Object.freeze({ min: 0.5, max: 12, defaultValue: 3.2 }),
  turbulence: Object.freeze({ min: 0, max: 100, defaultValue: 45 }),
  horizonBand: Object.freeze({ min: 0, max: 100, defaultValue: 55 }),
  chromaticSplit: Object.freeze({ min: 0, max: 100, defaultValue: 18 }),
  softBlur: Object.freeze({ min: 0, max: 100, defaultValue: 15 }),
  framePhase: Object.freeze({ min: 0, max: 1000, defaultValue: 0 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_HEAT_HAZE_REFRACTION_MODES: readonly VideoHeatHazeRefractionMode[] =
  Object.freeze([
    'desert-horizon-mirage',
    'jet-exhaust-plume',
    'tarmac-convection-shimmer',
    'volcanic-thermal-ripple',
  ]);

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
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function sanitizeVideoHeatHazeRefractionMode(
  mode: unknown,
): VideoHeatHazeRefractionMode {
  switch (mode) {
    case 'desert-horizon-mirage':
    case 'jet-exhaust-plume':
    case 'tarmac-convection-shimmer':
    case 'volcanic-thermal-ripple':
      return mode;
    default:
      return 'desert-horizon-mirage';
  }
}

export function getVideoHeatHazeRefractionModeLabel(
  mode: VideoHeatHazeRefractionMode,
): string {
  switch (mode) {
    case 'desert-horizon-mirage':
      return 'Desert Horizon Mirage';
    case 'jet-exhaust-plume':
      return 'Jet Exhaust Plume';
    case 'tarmac-convection-shimmer':
      return 'Tarmac Convection Shimmer';
    case 'volcanic-thermal-ripple':
      return 'Volcanic Thermal Ripple';
  }
}

export function createBypassVideoHeatHazeRefractionConfig(): VideoHeatHazeRefractionConfig {
  return Object.freeze({
    enabled: false,
    mode: 'desert-horizon-mirage',
    displacementPx: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.displacementPx.defaultValue,
    waveFrequency: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.waveFrequency.defaultValue,
    turbulence: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.turbulence.defaultValue,
    horizonBand: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.horizonBand.defaultValue,
    chromaticSplit: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.chromaticSplit.defaultValue,
    softBlur: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.softBlur.defaultValue,
    framePhase: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.framePhase.defaultValue,
    mix: VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.mix.defaultValue,
  });
}

export function sanitizeVideoHeatHazeRefractionConfig(
  input?: Partial<VideoHeatHazeRefractionConfig> | null,
): VideoHeatHazeRefractionConfig {
  const b = VIDEO_HEAT_HAZE_REFRACTION_BOUNDS;
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoHeatHazeRefractionMode(src.mode),
    displacementPx: roundTo(
      clampFinite(
        src.displacementPx,
        b.displacementPx.min,
        b.displacementPx.max,
        b.displacementPx.defaultValue,
      ),
      2,
    ),
    waveFrequency: roundTo(
      clampFinite(
        src.waveFrequency,
        b.waveFrequency.min,
        b.waveFrequency.max,
        b.waveFrequency.defaultValue,
      ),
      2,
    ),
    turbulence: roundTo(
      clampFinite(src.turbulence, b.turbulence.min, b.turbulence.max, b.turbulence.defaultValue),
      1,
    ),
    horizonBand: roundTo(
      clampFinite(
        src.horizonBand,
        b.horizonBand.min,
        b.horizonBand.max,
        b.horizonBand.defaultValue,
      ),
      1,
    ),
    chromaticSplit: roundTo(
      clampFinite(
        src.chromaticSplit,
        b.chromaticSplit.min,
        b.chromaticSplit.max,
        b.chromaticSplit.defaultValue,
      ),
      1,
    ),
    softBlur: roundTo(
      clampFinite(src.softBlur, b.softBlur.min, b.softBlur.max, b.softBlur.defaultValue),
      1,
    ),
    framePhase: roundTo(
      clampFinite(src.framePhase, b.framePhase.min, b.framePhase.max, b.framePhase.defaultValue),
      2,
    ),
    mix: roundTo(clampFinite(src.mix, b.mix.min, b.mix.max, b.mix.defaultValue), 1),
  });
}

export function isVideoHeatHazeRefractionBypassed(
  config: VideoHeatHazeRefractionConfig,
): boolean {
  const safe = sanitizeVideoHeatHazeRefractionConfig(config);
  return !safe.enabled || safe.mix <= 0 || safe.displacementPx <= 0;
}

function freezePreset(
  preset: VideoHeatHazeRefractionPreset,
): VideoHeatHazeRefractionPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoHeatHazeRefractionConfig(preset.config),
  });
}

export const VIDEO_HEAT_HAZE_REFRACTION_PRESETS: readonly VideoHeatHazeRefractionPreset[] =
  Object.freeze([
    freezePreset({
      id: 'sahara-horizon-mirage',
      label: 'Sahara Horizon Mirage',
      description:
        'Long-wavelength desert inferior mirage focused across the lower-mid horizon band with warm atmospheric refraction.',
      config: {
        enabled: true,
        mode: 'desert-horizon-mirage',
        displacementPx: 8.5,
        waveFrequency: 3.4,
        turbulence: 48,
        horizonBand: 62,
        chromaticSplit: 22,
        softBlur: 24,
        framePhase: 12,
        mix: 86,
      },
    }),
    freezePreset({
      id: 'afterburner-jet-plume',
      label: 'Afterburner Jet Plume',
      description:
        'High-frequency directional exhaust convection plume with rapid multi-octave shear and pronounced thermal blur.',
      config: {
        enabled: true,
        mode: 'jet-exhaust-plume',
        displacementPx: 14,
        waveFrequency: 7.8,
        turbulence: 84,
        horizonBand: 50,
        chromaticSplit: 34,
        softBlur: 42,
        framePhase: 28,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'summer-asphalt-shimmer',
      label: 'Summer Asphalt Shimmer',
      description:
        'Subtle upward tarmac heat shimmer hugging the lower road plane with clean optical dispersion for daylight exteriors.',
      config: {
        enabled: true,
        mode: 'tarmac-convection-shimmer',
        displacementPx: 5.5,
        waveFrequency: 4.8,
        turbulence: 54,
        horizonBand: 72,
        chromaticSplit: 14,
        softBlur: 18,
        framePhase: 8,
        mix: 78,
      },
    }),
    freezePreset({
      id: 'lava-convection-wave',
      label: 'Lava Convection Wave',
      description:
        'Heavy buoyant volcanic thermal ripples with strong chromatic split and wide-band refractive distortion.',
      config: {
        enabled: true,
        mode: 'volcanic-thermal-ripple',
        displacementPx: 17.5,
        waveFrequency: 5.6,
        turbulence: 90,
        horizonBand: 82,
        chromaticSplit: 46,
        softBlur: 36,
        framePhase: 44,
        mix: 94,
      },
    }),
  ]);

export const VIDEO_HEAT_HAZE_REFRACTION_PRESET_MAP: ReadonlyMap<
  string,
  VideoHeatHazeRefractionPreset
> = new Map(VIDEO_HEAT_HAZE_REFRACTION_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoHeatHazeRefractionPresetById(
  id: string,
): VideoHeatHazeRefractionPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return VIDEO_HEAT_HAZE_REFRACTION_PRESET_MAP.get(id) ?? null;
}

interface ModePhysicsProfile {
  readonly xAmpScale: number;
  readonly yAmpScale: number;
  readonly octave2Scale: number;
  readonly octave3Scale: number;
  readonly bandCenterY: number;
  readonly bandWidth: number;
  readonly radialPlumeWeight: number;
  readonly warmTintBias: number;
}

function getModePhysicsProfile(mode: VideoHeatHazeRefractionMode): ModePhysicsProfile {
  switch (mode) {
    case 'desert-horizon-mirage':
      return {
        xAmpScale: 0.72,
        yAmpScale: 1.0,
        octave2Scale: 0.42,
        octave3Scale: 0.2,
        bandCenterY: 0.62,
        bandWidth: 0.34,
        radialPlumeWeight: 0,
        warmTintBias: 0.04,
      };
    case 'jet-exhaust-plume':
      return {
        xAmpScale: 1.12,
        yAmpScale: 0.85,
        octave2Scale: 0.62,
        octave3Scale: 0.36,
        bandCenterY: 0.52,
        bandWidth: 0.42,
        radialPlumeWeight: 0.55,
        warmTintBias: 0.025,
      };
    case 'tarmac-convection-shimmer':
      return {
        xAmpScale: 0.64,
        yAmpScale: 0.92,
        octave2Scale: 0.48,
        octave3Scale: 0.26,
        bandCenterY: 0.78,
        bandWidth: 0.32,
        radialPlumeWeight: 0,
        warmTintBias: 0.02,
      };
    case 'volcanic-thermal-ripple':
      return {
        xAmpScale: 1.0,
        yAmpScale: 1.18,
        octave2Scale: 0.68,
        octave3Scale: 0.4,
        bandCenterY: 0.68,
        bandWidth: 0.52,
        radialPlumeWeight: 0.25,
        warmTintBias: 0.06,
      };
  }
}

function sampleChannelBilinear(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  channelOffset: number,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = x <= 0 ? 0 : x >= maxX ? maxX : x;
  const cy = y <= 0 ? 0 : y >= maxY ? maxY : y;
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;
  const fx = cx - x0;
  const fy = cy - y0;
  const invFx = 1 - fx;
  const invFy = 1 - fy;

  const i00 = (y0 * width + x0) * 4 + channelOffset;
  const i10 = (y0 * width + x1) * 4 + channelOffset;
  const i01 = (y1 * width + x0) * 4 + channelOffset;
  const i11 = (y1 * width + x1) * 4 + channelOffset;

  return (
    (rgba[i00] * invFx + rgba[i10] * fx) * invFy +
    (rgba[i01] * invFx + rgba[i11] * fx) * fy
  );
}

function computeZoneWeight(
  nx: number,
  ny: number,
  horizonBandNorm: number,
  profile: ModePhysicsProfile,
): number {
  // When horizonBand is 100%, full frame participates strongly; at 0%, tightly localized around mode center.
  const halfSpread = Math.max(0.12, profile.bandWidth * (0.35 + horizonBandNorm * 1.15));
  const distY = Math.abs(ny - profile.bandCenterY);
  const verticalT = Math.min(1, distY / halfSpread);
  const verticalWeight = 0.2 + 0.8 * (0.5 * (1 + Math.cos(verticalT * Math.PI)));

  if (profile.radialPlumeWeight <= 0) {
    return Math.min(1, verticalWeight + horizonBandNorm * 0.22);
  }

  const dx = nx - 0.5;
  const dy = (ny - profile.bandCenterY) * 1.25;
  const radialDist = Math.sqrt(dx * dx + dy * dy);
  const radialFalloff = Math.exp(-radialDist * radialDist * (3.6 - horizonBandNorm * 2.0));
  const blended =
    verticalWeight * (1 - profile.radialPlumeWeight) +
    radialFalloff * profile.radialPlumeWeight;
  return Math.min(1, Math.max(0.12, blended + horizonBandNorm * 0.18));
}

/**
 * Pure, non-mutating bilinear RGBA processor for optical heat-haze shimmer,
 * atmospheric refraction, and thermal mirage distortion.
 * - Bit-identical copy on bypass (`!enabled || mix <= 0 || displacementPx <= 0`)
 * - Preserves alpha channel verbatim
 * - Strictly deterministic (zero Math.random())
 */
export function processVideoHeatHazeRefractionRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<VideoHeatHazeRefractionConfig>,
): Uint8ClampedArray {
  const safeWidth = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeHeight = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLength = safeWidth * safeHeight * 4;
  const out = new Uint8ClampedArray(rgba);

  if (expectedLength === 0 || rgba.length < expectedLength) {
    return out;
  }

  const safe = sanitizeVideoHeatHazeRefractionConfig(config);
  if (isVideoHeatHazeRefractionBypassed(safe)) {
    return out;
  }

  const profile = getModePhysicsProfile(safe.mode);
  const mixNorm = safe.mix / 100;
  const turbNorm = safe.turbulence / 100;
  const horizonBandNorm = safe.horizonBand / 100;
  const chromaNorm = safe.chromaticSplit / 100;
  const blurNorm = safe.softBlur / 100;

  const phaseRad = safe.framePhase * 0.6283185307179586; // 2*PI / 10
  const baseFreq = safe.waveFrequency * Math.PI * 2;
  const invW = safeWidth > 1 ? 1 / (safeWidth - 1) : 0;
  const invH = safeHeight > 1 ? 1 / (safeHeight - 1) : 0;
  const chromaPx = safe.displacementPx * 0.24 * chromaNorm;
  const blurRadius = blurNorm * 1.6;
  const normFactor = 1 / (1 + profile.octave2Scale * turbNorm + profile.octave3Scale * turbNorm);

  for (let y = 0; y < safeHeight; y++) {
    const ny = y * invH;
    for (let x = 0; x < safeWidth; x++) {
      const nx = x * invW;
      const zone = computeZoneWeight(nx, ny, horizonBandNorm, profile);

      // Deterministic 3-octave thermal convection wave field (rising buoyant plumes)
      const wave1X = Math.sin(ny * baseFreq - phaseRad + nx * 2.1);
      const wave2X = Math.sin(ny * baseFreq * 2.07 + nx * baseFreq * 0.85 - phaseRad * 1.73);
      const wave3X = Math.cos(ny * baseFreq * 3.83 - nx * baseFreq * 1.42 + phaseRad * 2.31);

      const wave1Y = Math.cos(nx * baseFreq * 0.92 + ny * baseFreq * 1.15 - phaseRad * 1.25);
      const wave2Y = Math.sin(nx * baseFreq * 1.88 - ny * baseFreq * 2.12 + phaseRad * 1.91);
      const wave3Y = Math.cos(nx * baseFreq * 3.41 + ny * baseFreq * 3.17 - phaseRad * 2.67);

      const fieldX =
        (wave1X +
          wave2X * profile.octave2Scale * turbNorm +
          wave3X * profile.octave3Scale * turbNorm) *
        normFactor;
      const fieldY =
        (wave1Y +
          wave2Y * profile.octave2Scale * turbNorm +
          wave3Y * profile.octave3Scale * turbNorm) *
        normFactor;

      const dx = fieldX * safe.displacementPx * profile.xAmpScale * zone;
      const dy = fieldY * safe.displacementPx * profile.yAmpScale * zone;

      const sx = x + dx;
      const sy = y + dy;

      // Subtle atmospheric chromatic dispersion (red refracts slightly warm/upward, blue slightly cool/opposite)
      const cShiftX = chromaPx * (0.45 + 0.55 * fieldX) * zone;
      const cShiftY = chromaPx * 0.65 * zone;

      let r = sampleChannelBilinear(rgba, safeWidth, safeHeight, sx + cShiftX, sy - cShiftY, 0);
      let g = sampleChannelBilinear(rgba, safeWidth, safeHeight, sx, sy, 1);
      let b = sampleChannelBilinear(rgba, safeWidth, safeHeight, sx - cShiftX, sy + cShiftY, 2);

      // Optional atmospheric thermal soft-blur (4-tap bilinear cross kernel around refracted coordinates)
      if (blurRadius > 0.05) {
        const tap = blurRadius * zone;
        const blurMix = blurNorm * 0.45 * zone;
        const rBlur =
          (sampleChannelBilinear(rgba, safeWidth, safeHeight, sx + cShiftX - tap, sy - cShiftY, 0) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx + cShiftX + tap,
              sy - cShiftY,
              0,
            ) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx + cShiftX,
              sy - cShiftY - tap,
              0,
            ) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx + cShiftX,
              sy - cShiftY + tap,
              0,
            )) *
          0.25;
        const gBlur =
          (sampleChannelBilinear(rgba, safeWidth, safeHeight, sx - tap, sy, 1) +
            sampleChannelBilinear(rgba, safeWidth, safeHeight, sx + tap, sy, 1) +
            sampleChannelBilinear(rgba, safeWidth, safeHeight, sx, sy - tap, 1) +
            sampleChannelBilinear(rgba, safeWidth, safeHeight, sx, sy + tap, 1)) *
          0.25;
        const bBlur =
          (sampleChannelBilinear(rgba, safeWidth, safeHeight, sx - cShiftX - tap, sy + cShiftY, 2) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx - cShiftX + tap,
              sy + cShiftY,
              2,
            ) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx - cShiftX,
              sy + cShiftY - tap,
              2,
            ) +
            sampleChannelBilinear(
              rgba,
              safeWidth,
              safeHeight,
              sx - cShiftX,
              sy + cShiftY + tap,
              2,
            )) *
          0.25;

        r = r + (rBlur - r) * blurMix;
        g = g + (gBlur - g) * blurMix;
        b = b + (bBlur - b) * blurMix;
      }

      // Subtle warm thermal atmospheric haze lift proportional to zone & displacement
      const thermalLift = profile.warmTintBias * zone * (safe.displacementPx / 24);
      r = r * (1 + thermalLift);
      b = b * (1 - thermalLift * 0.65);

      const idx = (y * safeWidth + x) * 4;
      out[idx] = clampByte(rgba[idx] + (r - rgba[idx]) * mixNorm);
      out[idx + 1] = clampByte(rgba[idx + 1] + (g - rgba[idx + 1]) * mixNorm);
      out[idx + 2] = clampByte(rgba[idx + 2] + (b - rgba[idx + 2]) * mixNorm);
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

export function analyzeVideoHeatHazeRefractionTelemetry(
  config: Partial<VideoHeatHazeRefractionConfig>,
): VideoHeatHazeRefractionTelemetry {
  const safe = sanitizeVideoHeatHazeRefractionConfig(config);
  const bypassed = isVideoHeatHazeRefractionBypassed(safe);
  if (bypassed) {
    return Object.freeze({
      effectiveDisplacementPx: 0,
      chromaticSpreadPx: 0,
      blurSigma: 0,
      horizonCoveragePct: 0,
      turbulenceIndex: 0,
      bypassed: true,
    });
  }

  const profile = getModePhysicsProfile(safe.mode);
  const mixFactor = safe.mix / 100;
  const effectiveDisplacementPx = roundTo(
    safe.displacementPx * Math.max(profile.xAmpScale, profile.yAmpScale) * mixFactor,
    2,
  );
  const chromaticSpreadPx = roundTo(
    safe.displacementPx * 0.24 * (safe.chromaticSplit / 100) * mixFactor,
    2,
  );
  const blurSigma = roundTo((safe.softBlur / 100) * 1.8 * mixFactor, 2);
  const horizonCoveragePct = roundTo(
    Math.min(100, (profile.bandWidth * 100 * (0.45 + (safe.horizonBand / 100) * 0.95))),
    1,
  );
  const turbulenceIndex = roundTo(
    ((safe.turbulence / 100) * 0.65 + (safe.waveFrequency / 12) * 0.35) * 100,
    1,
  );

  return Object.freeze({
    effectiveDisplacementPx,
    chromaticSpreadPx,
    blurSigma,
    horizonCoveragePct,
    turbulenceIndex,
    bypassed: false,
  });
}

/**
 * Builds a bounded numeric FFmpeg video filtergraph approximating optical heat-haze
 * shimmer & atmospheric refraction (`geq`, `rgbashift`, `gblur`), or `'null'` on bypass.
 */
export function buildVideoHeatHazeRefractionFiltergraph(
  config: Partial<VideoHeatHazeRefractionConfig>,
): string {
  const safe = sanitizeVideoHeatHazeRefractionConfig(config);
  if (isVideoHeatHazeRefractionBypassed(safe)) {
    return 'null';
  }

  const profile = getModePhysicsProfile(safe.mode);
  const mixNorm = safe.mix / 100;
  const ampX = roundTo(
    Math.min(20, safe.displacementPx * profile.xAmpScale * mixNorm),
    2,
  );
  const ampY = roundTo(
    Math.min(20, safe.displacementPx * profile.yAmpScale * mixNorm),
    2,
  );
  const freq = roundTo(safe.waveFrequency * 0.04, 4);
  const phase = roundTo(safe.framePhase * 0.1, 2);
  const chromaRaw = safe.displacementPx * 0.24 * (safe.chromaticSplit / 100) * mixNorm;
  const chromaPx =
    safe.chromaticSplit > 0 ? Math.max(1, Math.min(8, Math.ceil(chromaRaw))) : 0;
  const sigma = roundTo(Math.min(2.5, (safe.softBlur / 100) * 1.6 * mixNorm), 2);

  const chain: string[] = [
    `geq=r='r(X+${ampX}*sin(Y*${freq}+${phase}),Y+${ampY}*cos(X*${freq}+${phase}))':g='g(X+${ampX}*sin(Y*${freq}+${phase}),Y+${ampY}*cos(X*${freq}+${phase}))':b='b(X+${ampX}*sin(Y*${freq}+${phase}),Y+${ampY}*cos(X*${freq}+${phase}))'`,
  ];

  if (chromaPx >= 1) {
    chain.push(`rgbashift=rh=${chromaPx}:bh=-${chromaPx}`);
  }

  if (sigma >= 0.15) {
    chain.push(`gblur=sigma=${sigma}`);
  }

  return chain.join(',');
}

export function summarizeVideoHeatHazeRefractionConfig(
  config: Partial<VideoHeatHazeRefractionConfig>,
): string {
  const safe = sanitizeVideoHeatHazeRefractionConfig(config);
  if (isVideoHeatHazeRefractionBypassed(safe)) {
    return 'Bypass (heat-haze refraction off)';
  }
  const modeLabel = getVideoHeatHazeRefractionModeLabel(safe.mode);
  return `${modeLabel} · Disp ${safe.displacementPx}px · Freq ${safe.waveFrequency} · Turb ${Math.round(safe.turbulence)}% · Mix ${Math.round(safe.mix)}%`;
}

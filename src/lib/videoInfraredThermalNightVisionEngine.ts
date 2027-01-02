/**
 * Pro-NLE Phase 136 — Video Optical Infrared-Cut False-Color Thermal, Night-Vision Phosphor
 * & Spectral Dual-Band Matte Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated operating modes: Ironbow Thermal, White-Hot FLIR,
 *   P43 Green Phosphor NVG, Dual-Band Spectral Matte
 * - 4 deeply frozen studio presets backed by module-level ReadonlyMap with prototype-safe
 *   lookup returning null for unknown/prototype keys (`__proto__`, `constructor`, `toString`)
 * - Deterministic RGBA optical processor: Rec.709 thermal radiance extraction with finite
 *   gain & temperature offset, piecewise Ironbow false-color LUT ramp, tactical White-Hot
 *   FLIR contrast curve, Gen-3 P43 green phosphor emission with deterministic scanline/micro-grain
 *   texture + radial phosphor bloom + optical tube vignette, dual-band threshold spectral matte
 *   isolation, exact bit-identical non-mutating bypass, verbatim alpha preservation,
 *   deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary.
 */

export type VideoInfraredThermalNightVisionMode =
  | 'ironbow-thermal'
  | 'white-hot-flir'
  | 'p43-green-phosphor-nvg'
  | 'dual-band-spectral-matte';

export type VideoInfraredThermalNightVisionPresetId =
  | 'flir-ironbow-inspection'
  | 'tactical-white-hot-flir'
  | 'gen3-p43-phosphor-nvg'
  | 'dual-band-thermal-matte';

export interface VideoInfraredThermalNightVisionConfig {
  readonly enabled: boolean;
  readonly mode: VideoInfraredThermalNightVisionMode;
  /** Thermal radiance sensitivity gain (0.4..3.0x). */
  readonly thermalGain: number;
  /** Thermal baseline temperature offset (-50..50%). */
  readonly temperatureOffset: number;
  /** P43 phosphor / thermal highlight bloom intensity (0..100%). */
  readonly phosphorBloom: number;
  /** Night-vision optical intensifier tube vignette (0..100%). */
  readonly tubeVignette: number;
  /** Deterministic CRT scanline & intensifier micro-grain intensity (0..100%). */
  readonly scanlineNoise: number;
  /** Spectral dual-band thermal matte cutoff threshold (10..95%). */
  readonly matteThreshold: number;
  /** Dual-band contrast separation multiplier (0.5..2.5x). */
  readonly dualBandContrast: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoInfraredThermalNightVisionPreset {
  readonly id: VideoInfraredThermalNightVisionPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoInfraredThermalNightVisionConfig;
}

export interface VideoInfraredThermalNightVisionTelemetry {
  readonly hotspotPixelPct: number;
  readonly averageThermalIndex: number;
  readonly phosphorGlowEnergyPct: number;
  readonly matteCoveragePct: number;
  readonly tubeVignetteAttenuationDb: number;
  readonly bypassed: boolean;
}

export const VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS = Object.freeze({
  thermalGain: Object.freeze({ min: 0.4, max: 3.0, defaultValue: 1.0 }),
  temperatureOffset: Object.freeze({ min: -50, max: 50, defaultValue: 0 }),
  phosphorBloom: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  tubeVignette: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  scanlineNoise: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  matteThreshold: Object.freeze({ min: 10, max: 95, defaultValue: 60 }),
  dualBandContrast: Object.freeze({ min: 0.5, max: 2.5, defaultValue: 1.0 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES: readonly VideoInfraredThermalNightVisionMode[] =
  Object.freeze([
    'ironbow-thermal',
    'white-hot-flir',
    'p43-green-phosphor-nvg',
    'dual-band-spectral-matte',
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

/** Deterministic spatial hash in [-1, 1] for phosphor micro-grain (zero Math.random). */
function deterministicSpatialNoise(x: number, y: number): number {
  let h = (Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return ((h & 0xffff) / 32767.5) - 1;
}

export function sanitizeVideoInfraredThermalNightVisionMode(
  mode: unknown,
): VideoInfraredThermalNightVisionMode {
  switch (mode) {
    case 'ironbow-thermal':
    case 'white-hot-flir':
    case 'p43-green-phosphor-nvg':
    case 'dual-band-spectral-matte':
      return mode;
    default:
      return 'ironbow-thermal';
  }
}

export function getVideoInfraredThermalNightVisionModeLabel(
  mode: VideoInfraredThermalNightVisionMode,
): string {
  switch (mode) {
    case 'ironbow-thermal':
      return 'Ironbow Thermal';
    case 'white-hot-flir':
      return 'White-Hot FLIR';
    case 'p43-green-phosphor-nvg':
      return 'P43 Green Phosphor NVG';
    case 'dual-band-spectral-matte':
      return 'Dual-Band Spectral Matte';
  }
}

export function createBypassVideoInfraredThermalNightVisionConfig(): VideoInfraredThermalNightVisionConfig {
  const b = VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS;
  return Object.freeze({
    enabled: false,
    mode: 'ironbow-thermal',
    thermalGain: b.thermalGain.defaultValue,
    temperatureOffset: b.temperatureOffset.defaultValue,
    phosphorBloom: b.phosphorBloom.defaultValue,
    tubeVignette: b.tubeVignette.defaultValue,
    scanlineNoise: b.scanlineNoise.defaultValue,
    matteThreshold: b.matteThreshold.defaultValue,
    dualBandContrast: b.dualBandContrast.defaultValue,
    mix: b.mix.defaultValue,
  });
}

export function sanitizeVideoInfraredThermalNightVisionConfig(
  input?: Partial<VideoInfraredThermalNightVisionConfig> | null,
): VideoInfraredThermalNightVisionConfig {
  const b = VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS;
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoInfraredThermalNightVisionMode(src.mode),
    thermalGain: roundTo(
      clampFinite(
        src.thermalGain,
        b.thermalGain.min,
        b.thermalGain.max,
        b.thermalGain.defaultValue,
      ),
      2,
    ),
    temperatureOffset: roundTo(
      clampFinite(
        src.temperatureOffset,
        b.temperatureOffset.min,
        b.temperatureOffset.max,
        b.temperatureOffset.defaultValue,
      ),
      1,
    ),
    phosphorBloom: roundTo(
      clampFinite(
        src.phosphorBloom,
        b.phosphorBloom.min,
        b.phosphorBloom.max,
        b.phosphorBloom.defaultValue,
      ),
      1,
    ),
    tubeVignette: roundTo(
      clampFinite(
        src.tubeVignette,
        b.tubeVignette.min,
        b.tubeVignette.max,
        b.tubeVignette.defaultValue,
      ),
      1,
    ),
    scanlineNoise: roundTo(
      clampFinite(
        src.scanlineNoise,
        b.scanlineNoise.min,
        b.scanlineNoise.max,
        b.scanlineNoise.defaultValue,
      ),
      1,
    ),
    matteThreshold: roundTo(
      clampFinite(
        src.matteThreshold,
        b.matteThreshold.min,
        b.matteThreshold.max,
        b.matteThreshold.defaultValue,
      ),
      1,
    ),
    dualBandContrast: roundTo(
      clampFinite(
        src.dualBandContrast,
        b.dualBandContrast.min,
        b.dualBandContrast.max,
        b.dualBandContrast.defaultValue,
      ),
      2,
    ),
    mix: roundTo(clampFinite(src.mix, b.mix.min, b.mix.max, b.mix.defaultValue), 1),
  });
}

export function isVideoInfraredThermalNightVisionBypassed(
  config: VideoInfraredThermalNightVisionConfig,
): boolean {
  const safe = sanitizeVideoInfraredThermalNightVisionConfig(config);
  return !safe.enabled || safe.mix <= 0;
}

function freezePreset(
  preset: VideoInfraredThermalNightVisionPreset,
): VideoInfraredThermalNightVisionPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoInfraredThermalNightVisionConfig(preset.config),
  });
}

export const VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS: readonly VideoInfraredThermalNightVisionPreset[] =
  Object.freeze([
    freezePreset({
      id: 'flir-ironbow-inspection',
      label: 'FLIR Ironbow',
      description:
        'Calibrated Ironbow false-color thermography mapping cool indigo shadows through magenta and amber to incandescent white hotspots.',
      config: {
        enabled: true,
        mode: 'ironbow-thermal',
        thermalGain: 1.35,
        temperatureOffset: 4,
        phosphorBloom: 28,
        tubeVignette: 18,
        scanlineNoise: 12,
        matteThreshold: 68,
        dualBandContrast: 1.25,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'tactical-white-hot-flir',
      label: 'White-Hot FLIR',
      description:
        'High-contrast monochrome aerial FLIR thermal imaging with crisp white-hot heat signatures and subtle optical tube edge falloff.',
      config: {
        enabled: true,
        mode: 'white-hot-flir',
        thermalGain: 1.55,
        temperatureOffset: -4,
        phosphorBloom: 22,
        tubeVignette: 26,
        scanlineNoise: 18,
        matteThreshold: 64,
        dualBandContrast: 1.45,
        mix: 95,
      },
    }),
    freezePreset({
      id: 'gen3-p43-phosphor-nvg',
      label: 'Gen-3 P43 NVG',
      description:
        'Authentic Gen-3 P43 yellow-green phosphor night-vision intensifier with circular optical vignette, scanline micro-grain, and highlight bloom.',
      config: {
        enabled: true,
        mode: 'p43-green-phosphor-nvg',
        thermalGain: 1.75,
        temperatureOffset: 8,
        phosphorBloom: 62,
        tubeVignette: 68,
        scanlineNoise: 44,
        matteThreshold: 55,
        dualBandContrast: 1.3,
        mix: 94,
      },
    }),
    freezePreset({
      id: 'dual-band-thermal-matte',
      label: 'Dual-Band Matte',
      description:
        'Spectral dual-band thermal matte isolating warm foreground subjects above the cutoff threshold against a suppressed deep-indigo background.',
      config: {
        enabled: true,
        mode: 'dual-band-spectral-matte',
        thermalGain: 1.4,
        temperatureOffset: 2,
        phosphorBloom: 34,
        tubeVignette: 20,
        scanlineNoise: 10,
        matteThreshold: 58,
        dualBandContrast: 1.65,
        mix: 90,
      },
    }),
  ]);

export const VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESET_MAP: ReadonlyMap<
  VideoInfraredThermalNightVisionPresetId,
  VideoInfraredThermalNightVisionPreset
> = new Map(
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS.map((preset) => [preset.id, preset]),
);

export function getVideoInfraredThermalNightVisionPresetById(
  id: unknown,
): VideoInfraredThermalNightVisionPreset | null {
  if (typeof id !== 'string') return null;
  return (
    VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESET_MAP.get(
      id as VideoInfraredThermalNightVisionPresetId,
    ) ?? null
  );
}

/**
 * Evaluate piecewise-linear Ironbow false-color palette for normalized thermal radiance t in [0, 1].
 * Stops: deep navy -> violet -> crimson -> amber-orange -> bright yellow -> incandescent white.
 */
function sampleIronbowRgb(t: number): readonly [number, number, number] {
  const u = clampUnit(t);
  if (u < 0.2) {
    const k = u / 0.2;
    return [12 + k * 56, 8 + k * 10, 48 + k * 96];
  }
  if (u < 0.45) {
    const k = (u - 0.2) / 0.25;
    return [68 + k * 124, 18 + k * 24, 144 - k * 24];
  }
  if (u < 0.7) {
    const k = (u - 0.45) / 0.25;
    return [192 + k * 56, 42 + k * 104, 120 - k * 104];
  }
  if (u < 0.9) {
    const k = (u - 0.7) / 0.2;
    return [248 + k * 7, 146 + k * 92, 16 + k * 96];
  }
  const k = (u - 0.9) / 0.1;
  return [255, 238 + k * 17, 112 + k * 143];
}

export function processVideoInfraredThermalNightVisionRgba(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoInfraredThermalNightVisionConfig,
): Uint8ClampedArray {
  const safe = sanitizeVideoInfraredThermalNightVisionConfig(config);
  const w = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const h = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLength = w * h * 4;

  // Exact bit-identical non-mutating copy on bypass or invalid dimensions
  if (
    isVideoInfraredThermalNightVisionBypassed(safe) ||
    w <= 0 ||
    h <= 0 ||
    source.length < expectedLength
  ) {
    return new Uint8ClampedArray(source);
  }

  const out = new Uint8ClampedArray(source.length);
  // Copy any trailing bytes beyond expectedLength verbatim if present
  if (source.length > expectedLength) {
    out.set(source.subarray(expectedLength), expectedLength);
  }

  const mixFactor = safe.mix / 100;
  const invMix = 1 - mixFactor;
  const offsetNorm = safe.temperatureOffset / 100;
  const bloomStrength = safe.phosphorBloom / 100;
  const vignetteStrength = safe.tubeVignette / 100;
  const noiseStrength = safe.scanlineNoise / 100;
  const thresholdNorm = safe.matteThreshold / 100;
  const contrast = safe.dualBandContrast;

  // Pass 1: Compute per-pixel thermal radiance field for deterministic bloom & mode synthesis
  const pixelCount = w * h;
  const thermalField = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const r = source[idx] / 255;
    const g = source[idx + 1] / 255;
    const b = source[idx + 2] / 255;
    // Weighted infrared-cut thermal proxy favoring Rec.709 luma + warm red-band emission
    const rawRadiance = 0.44 * r + 0.44 * g + 0.12 * b;
    const gained = (rawRadiance - 0.5) * safe.thermalGain + 0.5 + offsetNorm;
    thermalField[i] = clampUnit(gained);
  }

  // Pass 2: Lightweight 3x3 cross phosphor bloom accumulator when phosphorBloom > 0
  const bloomField = new Float32Array(pixelCount);
  if (bloomStrength > 0) {
    for (let y = 0; y < h; y += 1) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDown = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x += 1) {
        const xLeft = x > 0 ? x - 1 : 0;
        const xRight = x < w - 1 ? x + 1 : w - 1;
        const center = thermalField[y * w + x];
        const avg =
          (center * 2 +
            thermalField[y * w + xLeft] +
            thermalField[y * w + xRight] +
            thermalField[yUp * w + x] +
            thermalField[yDown * w + x]) /
          6;
        bloomField[y * w + x] = Math.max(0, avg - 0.58) * 2.38 * bloomStrength;
      }
    }
  }

  const cx = (w - 1) * 0.5;
  const cy = (h - 1) * 0.5;
  const invRx = cx > 0 ? 1 / cx : 0;
  const invRy = cy > 0 ? 1 / cy : 0;

  // Pass 3: Mode-specific spectral mapping, optical vignette, scanline/noise, and dry/wet mix
  for (let y = 0; y < h; y += 1) {
    const dy = (y - cy) * invRy;
    const scanlineMul =
      noiseStrength > 0 && (y & 1) === 1 ? 1 - noiseStrength * 0.14 : 1;

    for (let x = 0; x < w; x += 1) {
      const pIdx = y * w + x;
      const idx = pIdx * 4;
      const srcR = source[idx];
      const srcG = source[idx + 1];
      const srcB = source[idx + 2];
      const srcA = source[idx + 3];

      const dx = (x - cx) * invRx;
      const rSq = dx * dx + dy * dy;
      const tubeAtten =
        vignetteStrength > 0
          ? clampUnit(1 - vignetteStrength * Math.min(1.0, rSq * 0.52) * 0.88)
          : 1;

      const tBase = thermalField[pIdx];
      const bloom = bloomField[pIdx];
      const grain =
        noiseStrength > 0
          ? deterministicSpatialNoise(x, y) * noiseStrength * 0.085
          : 0;
      const t = clampUnit((tBase - 0.5) * contrast + 0.5 + bloom * 0.32 + grain);

      let effR = srcR;
      let effG = srcG;
      let effB = srcB;

      switch (safe.mode) {
        case 'ironbow-thermal': {
          const [irR, irG, irB] = sampleIronbowRgb(t);
          effR = irR + bloom * 38;
          effG = irG + bloom * 22;
          effB = irB + bloom * 10;
          break;
        }
        case 'white-hot-flir': {
          // High-contrast S-curve white-hot FLIR thermal monochrome
          const curved = clampUnit(t * t * (3 - 2 * t));
          const val = curved * 255 + bloom * 42;
          effR = val * 0.99;
          effG = val;
          effB = val * 1.02;
          break;
        }
        case 'p43-green-phosphor-nvg': {
          // P43 phosphor spectral emission peaks around 545 nm (vivid emerald-yellow-green)
          const p43 = clampUnit(Math.pow(t, 0.82) + bloom * 0.45);
          effR = p43 * 72 + bloom * 64;
          effG = p43 * 252 + bloom * 36;
          effB = p43 * 92 + bloom * 28;
          break;
        }
        case 'dual-band-spectral-matte': {
          // Soft-knee spectral matte separating thermal foreground above matteThreshold
          const matteSlope = 10;
          const matteAlpha = clampUnit(
            0.5 + (tBase - thresholdNorm) * matteSlope * 0.5,
          );
          const [hotR, hotG, hotB] = sampleIronbowRgb(
            clampUnit(0.45 + matteAlpha * 0.55),
          );
          const coolR = srcR * 0.16;
          const coolG = srcG * 0.24 + 14;
          const coolB = srcB * 0.46 + 26;
          effR = coolR * (1 - matteAlpha) + (hotR + bloom * 30) * matteAlpha;
          effG = coolG * (1 - matteAlpha) + (hotG + bloom * 18) * matteAlpha;
          effB = coolB * (1 - matteAlpha) + (hotB + bloom * 12) * matteAlpha;
          break;
        }
      }

      const shapedR = effR * tubeAtten * scanlineMul;
      const shapedG = effG * tubeAtten * scanlineMul;
      const shapedB = effB * tubeAtten * scanlineMul;

      out[idx] = clampByte(srcR * invMix + shapedR * mixFactor);
      out[idx + 1] = clampByte(srcG * invMix + shapedG * mixFactor);
      out[idx + 2] = clampByte(srcB * invMix + shapedB * mixFactor);
      // Preserve source alpha channel verbatim
      out[idx + 3] = srcA;
    }
  }

  return out;
}

export function analyzeVideoInfraredThermalNightVisionTelemetry(
  config: VideoInfraredThermalNightVisionConfig,
  sampleRgba?: Uint8ClampedArray | null,
): VideoInfraredThermalNightVisionTelemetry {
  const safe = sanitizeVideoInfraredThermalNightVisionConfig(config);
  const bypassed = isVideoInfraredThermalNightVisionBypassed(safe);

  if (bypassed) {
    return Object.freeze({
      hotspotPixelPct: 0,
      averageThermalIndex: 0,
      phosphorGlowEnergyPct: 0,
      matteCoveragePct: 0,
      tubeVignetteAttenuationDb: 0,
      bypassed: true,
    });
  }

  const mixFactor = safe.mix / 100;
  const offsetNorm = safe.temperatureOffset / 100;
  const thresholdNorm = safe.matteThreshold / 100;

  let averageThermalIndex: number;
  let hotspotPixelPct: number;
  let matteCoveragePct: number;

  if (sampleRgba && sampleRgba.length >= 4) {
    const pixelCount = Math.floor(sampleRgba.length / 4);
    let thermalSum = 0;
    let hotspotCount = 0;
    let matteCount = 0;

    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      const r = sampleRgba[idx] / 255;
      const g = sampleRgba[idx + 1] / 255;
      const b = sampleRgba[idx + 2] / 255;
      const raw = 0.44 * r + 0.44 * g + 0.12 * b;
      const t = clampUnit((raw - 0.5) * safe.thermalGain + 0.5 + offsetNorm);
      thermalSum += t;
      if (t >= 0.78) hotspotCount += 1;
      if (t >= thresholdNorm) matteCount += 1;
    }

    averageThermalIndex = roundTo((thermalSum / pixelCount) * 100, 1);
    hotspotPixelPct = roundTo((hotspotCount / pixelCount) * 100, 1);
    matteCoveragePct = roundTo((matteCount / pixelCount) * 100, 1);
  } else {
    // Deterministic analytical model when no live frame buffer is provided
    const baseThermal = clampUnit(0.46 + (safe.thermalGain - 1) * 0.16 + offsetNorm * 0.65);
    averageThermalIndex = roundTo(baseThermal * 100, 1);
    hotspotPixelPct = roundTo(
      clampUnit((safe.thermalGain - 0.6) * 0.14 + Math.max(0, offsetNorm) * 0.35) *
        100 *
        mixFactor,
      1,
    );
    matteCoveragePct = roundTo(
      clampUnit((1 - thresholdNorm) * 0.72 + (safe.thermalGain - 1) * 0.12) * 100 * mixFactor,
      1,
    );
  }

  const modeGlowMul =
    safe.mode === 'p43-green-phosphor-nvg'
      ? 1.15
      : safe.mode === 'ironbow-thermal'
        ? 0.95
        : safe.mode === 'dual-band-spectral-matte'
          ? 0.85
          : 0.75;
  const phosphorGlowEnergyPct = roundTo(
    Math.min(100, safe.phosphorBloom * modeGlowMul * mixFactor),
    1,
  );

  const cornerFactor = Math.max(0.08, 1 - (safe.tubeVignette / 100) * 0.85 * mixFactor);
  const tubeVignetteAttenuationDb = roundTo(20 * Math.log10(cornerFactor), 2);

  return Object.freeze({
    hotspotPixelPct,
    averageThermalIndex,
    phosphorGlowEnergyPct,
    matteCoveragePct,
    tubeVignetteAttenuationDb,
    bypassed: false,
  });
}

export function buildVideoInfraredThermalNightVisionFiltergraph(
  config: VideoInfraredThermalNightVisionConfig,
): string {
  const safe = sanitizeVideoInfraredThermalNightVisionConfig(config);
  if (isVideoInfraredThermalNightVisionBypassed(safe)) {
    return 'null';
  }

  const mixFactor = safe.mix / 100;
  const contrast = roundTo(
    1 + (safe.thermalGain * safe.dualBandContrast - 1) * 0.45 * mixFactor,
    2,
  );
  const brightness = roundTo((safe.temperatureOffset / 100) * 0.35 * mixFactor, 3);
  const filters: string[] = [`eq=contrast=${contrast}:brightness=${brightness}`];

  switch (safe.mode) {
    case 'ironbow-thermal':
      filters.push('pseudocolor=preset=magma');
      break;
    case 'white-hot-flir':
      filters.push('hue=s=0');
      break;
    case 'p43-green-phosphor-nvg':
      filters.push('hue=s=0', 'colorbalance=rs=-0.35:gs=0.45:bs=-0.28:rm=-0.32:gm=0.52:bm=-0.26');
      break;
    case 'dual-band-spectral-matte':
      filters.push(
        `colorbalance=rs=-0.24:gs=-0.08:bs=0.32:rh=${roundTo(0.28 * mixFactor, 2)}:gh=${roundTo(0.14 * mixFactor, 2)}:bh=${roundTo(-0.22 * mixFactor, 2)}`,
      );
      break;
  }

  if (safe.tubeVignette > 0) {
    const angle = roundTo(0.25 + (safe.tubeVignette / 100) * 0.95 * mixFactor, 2);
    filters.push(`vignette=angle=${angle}`);
  }

  if (safe.scanlineNoise > 0) {
    const alls = Math.max(1, Math.round((safe.scanlineNoise / 100) * 20 * mixFactor));
    filters.push(`noise=alls=${alls}:allf=t+u`);
  }

  return filters.join(',');
}

export function summarizeVideoInfraredThermalNightVisionConfig(
  config: VideoInfraredThermalNightVisionConfig,
): string {
  const safe = sanitizeVideoInfraredThermalNightVisionConfig(config);
  if (isVideoInfraredThermalNightVisionBypassed(safe)) {
    return 'Bypass (infrared thermal & NVG off)';
  }
  const modeLabel = getVideoInfraredThermalNightVisionModeLabel(safe.mode);
  const offsetPrefix = safe.temperatureOffset >= 0 ? '+' : '';
  return `${modeLabel} · Gain ${safe.thermalGain.toFixed(2)}x · Offset ${offsetPrefix}${Math.round(safe.temperatureOffset)}% · Matte ${Math.round(safe.matteThreshold)}% · Mix ${Math.round(safe.mix)}%`;
}

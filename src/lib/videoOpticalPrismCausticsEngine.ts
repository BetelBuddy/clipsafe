/**
 * Pro-NLE Phase 128 — Video Optical Prism Kaleidoscope, Diopter Split-Mirror
 * & Chromatic Caustics Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA optical engine:
 * - 4 switch-validated optical prism topologies: Radial Kaleidoscope, Split-Mirror
 *   Diopter, Triangular Facet Prism, Chromatic Caustics Refract
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup
 *   returning null for unknown/prototype keys (`__proto__`, `constructor`, `prototype`)
 * - Bilinear clamped RGBA sampling for radial angular kaleidoscope folding, split-mirror
 *   diopter reflection with smooth center subject protection, triangular facet prism
 *   displacement, spectral RGB chromatic caustic dispersion, and specular caustic bloom
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, bounded numeric FFmpeg filtergraph builder (`geq`, `rgbashift`, `gblur`,
 *   or `'null'`), and concise human-readable summary
 */

export type VideoOpticalPrismCausticsMode =
  | 'radial-kaleidoscope'
  | 'split-mirror-diopter'
  | 'triangular-facet-prism'
  | 'chromatic-caustics-refract';

export type VideoOpticalPrismCausticsPresetId =
  | 'crystal-6-facet-prism'
  | 'music-video-split-mirror'
  | 'dream-edge-diopter-refract'
  | 'rainbow-caustic-halo';

export interface VideoOpticalPrismCausticsConfig {
  readonly enabled: boolean;
  readonly mode: VideoOpticalPrismCausticsMode;
  /** Number of optical prism facets or kaleidoscope symmetry wedges (2..12). */
  readonly facetCount: number;
  /** Optical axis rotation angle in degrees (-180..180). */
  readonly rotationDeg: number;
  /** Glass prism refraction displacement strength (0..100%). */
  readonly refractionIndex: number;
  /** Spectral RGB chromatic dispersion spread (0..100%). */
  readonly chromaticDispersion: number;
  /** Specular caustic highlight bloom intensity (0..100%). */
  readonly causticGlow: number;
  /** Protected optical center radius percentage (0..85%). */
  readonly centerRadius: number;
  /** Smooth transition feather width between center and prism edge (5..100%). */
  readonly edgeFeather: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoOpticalPrismCausticsPreset {
  readonly id: VideoOpticalPrismCausticsPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoOpticalPrismCausticsConfig;
}

export interface VideoOpticalPrismCausticsTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoOpticalPrismCausticsMode;
  readonly modeLabel: string;
  readonly pixelCount: number;
  readonly facetCount: number;
  readonly avgLumaBefore: number;
  readonly avgLumaAfter: number;
  readonly chromaticSpreadPx: number;
  readonly refractedPixelPct: number;
  readonly causticHighlightPct: number;
  readonly opticalComplexityIndex: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS = Object.freeze({
  facetCount: Object.freeze({ min: 2, max: 12, defaultValue: 6 }),
  rotationDeg: Object.freeze({ min: -180, max: 180, defaultValue: 0 }),
  refractionIndex: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  chromaticDispersion: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  causticGlow: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  centerRadius: Object.freeze({ min: 0, max: 85, defaultValue: 30 }),
  edgeFeather: Object.freeze({ min: 5, max: 100, defaultValue: 35 }),
  mix: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_OPTICAL_PRISM_CAUSTICS_MODES: readonly VideoOpticalPrismCausticsMode[] =
  Object.freeze([
    'radial-kaleidoscope',
    'split-mirror-diopter',
    'triangular-facet-prism',
    'chromatic-caustics-refract',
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

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function wrapAnglePositive(angleRad: number): number {
  const twoPi = Math.PI * 2;
  const mod = angleRad % twoPi;
  return mod < 0 ? mod + twoPi : mod;
}

export function normalizeVideoOpticalPrismCausticsMode(
  value: unknown,
): VideoOpticalPrismCausticsMode {
  switch (value) {
    case 'radial-kaleidoscope':
    case 'split-mirror-diopter':
    case 'triangular-facet-prism':
    case 'chromatic-caustics-refract':
      return value;
    default:
      return 'radial-kaleidoscope';
  }
}

export function getVideoOpticalPrismCausticsModeLabel(
  mode: VideoOpticalPrismCausticsMode,
): string {
  switch (mode) {
    case 'radial-kaleidoscope':
      return 'Radial Kaleidoscope';
    case 'split-mirror-diopter':
      return 'Split-Mirror Diopter';
    case 'triangular-facet-prism':
      return 'Triangular Facet Prism';
    case 'chromatic-caustics-refract':
      return 'Chromatic Caustics Refract';
  }
}

export function createBypassVideoOpticalPrismCausticsConfig(): VideoOpticalPrismCausticsConfig {
  return Object.freeze({
    enabled: false,
    mode: 'radial-kaleidoscope',
    facetCount: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.facetCount.defaultValue,
    rotationDeg: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.rotationDeg.defaultValue,
    refractionIndex: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.refractionIndex.defaultValue,
    chromaticDispersion: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.chromaticDispersion.defaultValue,
    causticGlow: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.causticGlow.defaultValue,
    centerRadius: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.centerRadius.defaultValue,
    edgeFeather: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.edgeFeather.defaultValue,
    mix: VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS.mix.defaultValue,
  });
}

export function sanitizeVideoOpticalPrismCausticsConfig(
  input?: Partial<VideoOpticalPrismCausticsConfig> | null,
): VideoOpticalPrismCausticsConfig {
  const b = VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS;
  const enabled = Boolean(input?.enabled);
  const mode = normalizeVideoOpticalPrismCausticsMode(input?.mode);
  const facetCount = Math.round(
    clampFinite(input?.facetCount, b.facetCount.min, b.facetCount.max, b.facetCount.defaultValue),
  );
  const rotationDeg = roundTo(
    clampFinite(input?.rotationDeg, b.rotationDeg.min, b.rotationDeg.max, b.rotationDeg.defaultValue),
    1,
  );
  const refractionIndex = Math.round(
    clampFinite(
      input?.refractionIndex,
      b.refractionIndex.min,
      b.refractionIndex.max,
      b.refractionIndex.defaultValue,
    ),
  );
  const chromaticDispersion = Math.round(
    clampFinite(
      input?.chromaticDispersion,
      b.chromaticDispersion.min,
      b.chromaticDispersion.max,
      b.chromaticDispersion.defaultValue,
    ),
  );
  const causticGlow = Math.round(
    clampFinite(input?.causticGlow, b.causticGlow.min, b.causticGlow.max, b.causticGlow.defaultValue),
  );
  const centerRadius = Math.round(
    clampFinite(
      input?.centerRadius,
      b.centerRadius.min,
      b.centerRadius.max,
      b.centerRadius.defaultValue,
    ),
  );
  const edgeFeather = Math.round(
    clampFinite(
      input?.edgeFeather,
      b.edgeFeather.min,
      b.edgeFeather.max,
      b.edgeFeather.defaultValue,
    ),
  );
  const mix = Math.round(clampFinite(input?.mix, b.mix.min, b.mix.max, b.mix.defaultValue));

  return Object.freeze({
    enabled,
    mode,
    facetCount,
    rotationDeg,
    refractionIndex,
    chromaticDispersion,
    causticGlow,
    centerRadius,
    edgeFeather,
    mix,
  });
}

export function isVideoOpticalPrismCausticsBypassed(
  config: VideoOpticalPrismCausticsConfig,
): boolean {
  return !config.enabled || config.mix <= 0;
}

const CRYSTAL_6_FACET_PRISM_PRESET: VideoOpticalPrismCausticsPreset = Object.freeze({
  id: 'crystal-6-facet-prism',
  label: 'Crystal 6-Facet Prism',
  description:
    'Balanced 6-wedge radial optical kaleidoscope with crisp crystal edge refraction, subtle spectral dispersion, and luminous caustic speculars.',
  config: sanitizeVideoOpticalPrismCausticsConfig({
    enabled: true,
    mode: 'radial-kaleidoscope',
    facetCount: 6,
    rotationDeg: 15,
    refractionIndex: 62,
    chromaticDispersion: 44,
    causticGlow: 36,
    centerRadius: 18,
    edgeFeather: 32,
    mix: 92,
  }),
});

const MUSIC_VIDEO_SPLIT_MIRROR_PRESET: VideoOpticalPrismCausticsPreset = Object.freeze({
  id: 'music-video-split-mirror',
  label: 'Music Video Split-Mirror',
  description:
    'High-energy split-mirror diopter reflection with protected center subject framing, punchy refractive edges, and vibrant RGB dispersion.',
  config: sanitizeVideoOpticalPrismCausticsConfig({
    enabled: true,
    mode: 'split-mirror-diopter',
    facetCount: 4,
    rotationDeg: 0,
    refractionIndex: 70,
    chromaticDispersion: 52,
    causticGlow: 42,
    centerRadius: 34,
    edgeFeather: 28,
    mix: 95,
  }),
});

const DREAM_EDGE_DIOPTER_REFRACT_PRESET: VideoOpticalPrismCausticsPreset = Object.freeze({
  id: 'dream-edge-diopter-refract',
  label: 'Dream Edge Diopter Refract',
  description:
    'Triangular glass facet prism framing with generous 44% center clarity, soft feathered edge refraction, and ethereal dreamlike caustic bloom.',
  config: sanitizeVideoOpticalPrismCausticsConfig({
    enabled: true,
    mode: 'triangular-facet-prism',
    facetCount: 5,
    rotationDeg: -22,
    refractionIndex: 58,
    chromaticDispersion: 38,
    causticGlow: 54,
    centerRadius: 44,
    edgeFeather: 52,
    mix: 86,
  }),
});

const RAINBOW_CAUSTIC_HALO_PRESET: VideoOpticalPrismCausticsPreset = Object.freeze({
  id: 'rainbow-caustic-halo',
  label: 'Rainbow Caustic Halo',
  description:
    'Spectral chromatic caustics refraction engine with wide RGB prism dispersion and radiant rainbow caustic highlight halos around bright edges.',
  config: sanitizeVideoOpticalPrismCausticsConfig({
    enabled: true,
    mode: 'chromatic-caustics-refract',
    facetCount: 8,
    rotationDeg: 30,
    refractionIndex: 78,
    chromaticDispersion: 86,
    causticGlow: 72,
    centerRadius: 26,
    edgeFeather: 40,
    mix: 94,
  }),
});

export const VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS: readonly VideoOpticalPrismCausticsPreset[] =
  Object.freeze([
    CRYSTAL_6_FACET_PRISM_PRESET,
    MUSIC_VIDEO_SPLIT_MIRROR_PRESET,
    DREAM_EDGE_DIOPTER_REFRACT_PRESET,
    RAINBOW_CAUSTIC_HALO_PRESET,
  ]);

export const VIDEO_OPTICAL_PRISM_CAUSTICS_PRESET_MAP: ReadonlyMap<
  string,
  VideoOpticalPrismCausticsPreset
> = new Map(VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoOpticalPrismCausticsPresetById(
  id: string,
): VideoOpticalPrismCausticsPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return VIDEO_OPTICAL_PRISM_CAUSTICS_PRESET_MAP.get(id) ?? null;
}

function sampleChannelBilinear(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
  channelOffset: number,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
  const cy = fy < 0 ? 0 : fy > maxY ? maxY : fy;
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;
  const tx = cx - x0;
  const ty = cy - y0;

  const idx00 = (y0 * width + x0) * 4 + channelOffset;
  const idx10 = (y0 * width + x1) * 4 + channelOffset;
  const idx01 = (y1 * width + x0) * 4 + channelOffset;
  const idx11 = (y1 * width + x1) * 4 + channelOffset;

  const top = rgba[idx00] * (1 - tx) + rgba[idx10] * tx;
  const bot = rgba[idx01] * (1 - tx) + rgba[idx11] * tx;
  return top * (1 - ty) + bot * ty;
}

function computePrismMappedCoords(
  dx: number,
  dy: number,
  radiusNorm: number,
  halfW: number,
  halfH: number,
  maxRadius: number,
  mode: VideoOpticalPrismCausticsMode,
  facetCount: number,
  rotRad: number,
  cosRot: number,
  sinRot: number,
  refractNorm: number,
  edgeMask: number,
): { readonly sx: number; readonly sy: number; readonly causticFactor: number } {
  const rawX = halfW + dx;
  const rawY = halfH + dy;

  switch (mode) {
    case 'radial-kaleidoscope': {
      const dist = Math.hypot(dx, dy);
      const sectorAngle = (Math.PI * 2) / facetCount;
      const angle = wrapAnglePositive(Math.atan2(dy, dx) - rotRad);
      const sectorIdx = Math.floor(angle / sectorAngle);
      let localAngle = angle - sectorIdx * sectorAngle;
      if (sectorIdx % 2 === 1) {
        localAngle = sectorAngle - localAngle;
      }
      const foldedAngle = localAngle + rotRad;
      const radialScale = 1 - refractNorm * 0.14 * edgeMask * Math.sin(localAngle * facetCount);
      const mappedDist = dist * radialScale;
      const kx = halfW + Math.cos(foldedAngle) * mappedDist;
      const ky = halfH + Math.sin(foldedAngle) * mappedDist;
      const blend = clampUnit(edgeMask * (0.45 + 0.55 * refractNorm));
      const sx = rawX + (kx - rawX) * blend;
      const sy = rawY + (ky - rawY) * blend;
      const seamProximity = Math.abs(Math.sin(localAngle * facetCount));
      const causticFactor = clampUnit((1 - seamProximity) * edgeMask);
      return { sx, sy, causticFactor };
    }

    case 'split-mirror-diopter': {
      // Rotate into split-mirror coordinate frame
      const rx = dx * cosRot - dy * sinRot;
      const ry = dx * sinRot + dy * cosRot;
      const absRx = Math.abs(rx);
      const diopterShift = refractNorm * maxRadius * 0.16 * edgeMask;
      const mirroredRx = absRx - diopterShift * Math.sin(radiusNorm * Math.PI * 0.5);
      const stepPeriod = Math.max(1, facetCount - 1);
      const rippleRy = ry + Math.sin((ry / Math.max(1, maxRadius)) * Math.PI * stepPeriod) * diopterShift * 0.25;
      // Rotate back to image space
      const mx = mirroredRx * cosRot + rippleRy * sinRot;
      const my = -mirroredRx * sinRot + rippleRy * cosRot;
      const targetX = halfW + mx;
      const targetY = halfH + my;
      const sx = rawX + (targetX - rawX) * edgeMask;
      const sy = rawY + (targetY - rawY) * edgeMask;
      const mirrorEdge = Math.exp(-Math.abs(rx) / Math.max(2, maxRadius * 0.18));
      const causticFactor = clampUnit((0.45 * edgeMask + 0.55 * mirrorEdge) * edgeMask);
      return { sx, sy, causticFactor };
    }

    case 'triangular-facet-prism': {
      const rx = dx * cosRot - dy * sinRot;
      const ry = dx * sinRot + dy * cosRot;
      const cellSize = Math.max(4, (maxRadius * 2) / facetCount);
      const gx = rx / cellSize;
      const gy = ry / cellSize;
      const triWaveX = Math.abs(((gx % 2) + 2) % 2 - 1) * 2 - 1;
      const triWaveY = Math.abs((((gy + gx * 0.5) % 2) + 2) % 2 - 1) * 2 - 1;
      const displaceMag = refractNorm * maxRadius * 0.18 * edgeMask;
      const offRx = rx + triWaveX * displaceMag;
      const offRy = ry + triWaveY * displaceMag;
      const fx = offRx * cosRot + offRy * sinRot;
      const fy = -offRx * sinRot + offRy * cosRot;
      const sx = halfW + fx;
      const sy = halfH + fy;
      const facetRidge = clampUnit(1 - Math.min(Math.abs(triWaveX), Math.abs(triWaveY)));
      const causticFactor = clampUnit(facetRidge * edgeMask);
      return { sx, sy, causticFactor };
    }

    case 'chromatic-caustics-refract': {
      const angle = Math.atan2(dy, dx) - rotRad;
      const wave = Math.sin(angle * facetCount + radiusNorm * Math.PI * 2);
      const swirl = Math.cos(angle * (facetCount * 0.5) - radiusNorm * Math.PI * 1.5);
      const mag = refractNorm * maxRadius * 0.14 * edgeMask;
      const sx = rawX + (Math.cos(angle + rotRad) * wave - Math.sin(angle + rotRad) * swirl * 0.5) * mag;
      const sy = rawY + (Math.sin(angle + rotRad) * wave + Math.cos(angle + rotRad) * swirl * 0.5) * mag;
      const causticFactor = clampUnit((0.5 + 0.5 * Math.abs(wave * swirl)) * edgeMask);
      return { sx, sy, causticFactor };
    }
  }
}

/**
 * Pure non-mutating RGBA pixel processor for Optical Prism Kaleidoscope,
 * Diopter Split-Mirror & Chromatic Caustics.
 */
export function processVideoOpticalPrismCausticsRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoOpticalPrismCausticsConfig> | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    return out;
  }

  const config = sanitizeVideoOpticalPrismCausticsConfig(inputConfig);
  if (isVideoOpticalPrismCausticsBypassed(config)) {
    return out;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const halfW = (w - 1) * 0.5;
  const halfH = (h - 1) * 0.5;
  const maxRadius = Math.max(1, Math.hypot(halfW, halfH));

  const rotRad = (config.rotationDeg * Math.PI) / 180;
  const cosRot = Math.cos(rotRad);
  const sinRot = Math.sin(rotRad);
  const refractNorm = config.refractionIndex / 100;
  const dispersionNorm = config.chromaticDispersion / 100;
  const causticNorm = config.causticGlow / 100;
  const centerNorm = config.centerRadius / 100;
  const featherNorm = config.edgeFeather / 100;
  const mixNorm = config.mix / 100;

  const dispersionPxMax = dispersionNorm * Math.max(1.5, maxRadius * 0.045);

  for (let y = 0; y < h; y++) {
    const dy = y - halfH;
    for (let x = 0; x < w; x++) {
      const dx = x - halfW;
      const idx = (y * w + x) * 4;

      const srcR = rgba[idx];
      const srcG = rgba[idx + 1];
      const srcB = rgba[idx + 2];
      const srcA = rgba[idx + 3];

      const radius = Math.hypot(dx, dy);
      const radiusNorm = clampUnit(radius / maxRadius);
      const edgeMask = smoothstep(centerNorm, Math.min(1, centerNorm + featherNorm), radiusNorm);

      if (edgeMask <= 0.0001) {
        out[idx] = srcR;
        out[idx + 1] = srcG;
        out[idx + 2] = srcB;
        out[idx + 3] = srcA;
        continue;
      }

      const mapped = computePrismMappedCoords(
        dx,
        dy,
        radiusNorm,
        halfW,
        halfH,
        maxRadius,
        config.mode,
        config.facetCount,
        rotRad,
        cosRot,
        sinRot,
        refractNorm,
        edgeMask,
      );

      // Radial unit vector for spectral chromatic dispersion
      const invR = radius > 0.001 ? 1 / radius : 0;
      const ux = radius > 0.001 ? dx * invR : cosRot;
      const uy = radius > 0.001 ? dy * invR : sinRot;
      const dispShift = dispersionPxMax * edgeMask;

      const redX = mapped.sx + ux * dispShift;
      const redY = mapped.sy + uy * dispShift;
      const greenX = mapped.sx;
      const greenY = mapped.sy;
      const blueX = mapped.sx - ux * dispShift;
      const blueY = mapped.sy - uy * dispShift;

      let procR = sampleChannelBilinear(rgba, w, h, redX, redY, 0);
      let procG = sampleChannelBilinear(rgba, w, h, greenX, greenY, 1);
      let procB = sampleChannelBilinear(rgba, w, h, blueX, blueY, 2);

      // Specular caustic highlight bloom on bright refracted ridges
      if (causticNorm > 0) {
        const luma = rec709Luma(procR, procG, procB) / 255;
        const highlightGate = smoothstep(0.42, 0.92, luma);
        const bloom = causticNorm * mapped.causticFactor * (0.28 + 0.72 * highlightGate) * 68;
        // Subtle spectral prism tinting across caustic bloom
        const spectralPhase = Math.atan2(dy, dx) * config.facetCount * 0.5 + rotRad;
        const tintR = 1 + 0.18 * dispersionNorm * Math.sin(spectralPhase);
        const tintG = 1 + 0.14 * dispersionNorm * Math.sin(spectralPhase + 2.094);
        const tintB = 1 + 0.18 * dispersionNorm * Math.sin(spectralPhase + 4.188);
        procR += bloom * tintR;
        procG += bloom * tintG;
        procB += bloom * tintB;
      }

      const finalR = srcR + (procR - srcR) * mixNorm;
      const finalG = srcG + (procG - srcG) * mixNorm;
      const finalB = srcB + (procB - srcB) * mixNorm;

      out[idx] = clampByte(finalR);
      out[idx + 1] = clampByte(finalG);
      out[idx + 2] = clampByte(finalB);
      out[idx + 3] = srcA;
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Optical Prism Kaleidoscope & Caustics.
 */
export function analyzeVideoOpticalPrismCausticsTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoOpticalPrismCausticsConfig> | null,
): VideoOpticalPrismCausticsTelemetry {
  const config = sanitizeVideoOpticalPrismCausticsConfig(inputConfig);
  const modeLabel = getVideoOpticalPrismCausticsModeLabel(config.mode);
  const validDims =
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    rgba.length >= Math.floor(width) * Math.floor(height) * 4;

  if (!validDims) {
    return Object.freeze({
      isBypassed: true,
      mode: config.mode,
      modeLabel,
      pixelCount: 0,
      facetCount: config.facetCount,
      avgLumaBefore: 0,
      avgLumaAfter: 0,
      chromaticSpreadPx: 0,
      refractedPixelPct: 0,
      causticHighlightPct: 0,
      opticalComplexityIndex: 0,
      effectiveMixPct: 0,
    });
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const pixelCount = w * h;
  const bypassed = isVideoOpticalPrismCausticsBypassed(config);
  const processed = bypassed ? rgba : processVideoOpticalPrismCausticsRgba(rgba, w, h, config);

  let sumBefore = 0;
  let sumAfter = 0;
  let refractedCount = 0;
  let causticCount = 0;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const bR = rgba[idx];
    const bG = rgba[idx + 1];
    const bB = rgba[idx + 2];
    const aR = processed[idx];
    const aG = processed[idx + 1];
    const aB = processed[idx + 2];

    const lBefore = rec709Luma(bR, bG, bB);
    const lAfter = rec709Luma(aR, aG, aB);
    sumBefore += lBefore;
    sumAfter += lAfter;

    const delta = Math.abs(aR - bR) + Math.abs(aG - bG) + Math.abs(aB - bB);
    if (delta >= 6) {
      refractedCount++;
    }
    if (lAfter - lBefore >= 8 && lAfter >= 140) {
      causticCount++;
    }
  }

  const avgLumaBefore = roundTo(sumBefore / pixelCount, 2);
  const avgLumaAfter = roundTo(sumAfter / pixelCount, 2);
  const maxRadius = Math.max(1, Math.hypot((w - 1) * 0.5, (h - 1) * 0.5));
  const chromaticSpreadPx = bypassed
    ? 0
    : roundTo((config.chromaticDispersion / 100) * Math.max(1.5, maxRadius * 0.045), 2);
  const refractedPixelPct = bypassed ? 0 : roundTo((refractedCount / pixelCount) * 100, 2);
  const causticHighlightPct = bypassed ? 0 : roundTo((causticCount / pixelCount) * 100, 2);
  const opticalComplexityIndex = bypassed
    ? 0
    : roundTo(
        clampFinite(
          ((config.facetCount / 12) * 0.25 +
            (config.refractionIndex / 100) * 0.3 +
            (config.chromaticDispersion / 100) * 0.25 +
            (config.causticGlow / 100) * 0.2) *
            (config.mix / 100) *
            100,
          0,
          100,
          0,
        ),
        1,
      );

  return Object.freeze({
    isBypassed: bypassed,
    mode: config.mode,
    modeLabel,
    pixelCount,
    facetCount: config.facetCount,
    avgLumaBefore,
    avgLumaAfter,
    chromaticSpreadPx,
    refractedPixelPct,
    causticHighlightPct,
    opticalComplexityIndex,
    effectiveMixPct: bypassed ? 0 : config.mix,
  });
}

/**
 * Deterministic, bounded numeric FFmpeg filtergraph builder.
 * Returns `'null'` on bypass, or safe bounded `geq`/`rgbashift`/`gblur` expressions
 * with zero unsafe string interpolation or regex backtracking.
 */
export function buildVideoOpticalPrismCausticsFiltergraph(
  inputConfig?: Partial<VideoOpticalPrismCausticsConfig> | null,
): string {
  const config = sanitizeVideoOpticalPrismCausticsConfig(inputConfig);
  if (isVideoOpticalPrismCausticsBypassed(config)) {
    return 'null';
  }

  const mixScale = config.mix / 100;
  const refractPx = roundTo(clampFinite((config.refractionIndex / 100) * 24 * mixScale, 0, 24, 0), 2);
  const dispPx = Math.round(
    clampFinite((config.chromaticDispersion / 100) * 10 * mixScale, 0, 10, 0),
  );
  const glowSigma = roundTo(clampFinite((config.causticGlow / 100) * 4.5 * mixScale, 0, 4.5, 0), 2);
  const rotRad = roundTo((config.rotationDeg * Math.PI) / 180, 4);
  const facets = config.facetCount;

  const filters: string[] = [];

  if (refractPx > 0) {
    let xExpr: string;
    let yExpr: string;
    switch (config.mode) {
      case 'radial-kaleidoscope':
        xExpr = `clip(X+${refractPx}*cos(${facets}*atan2(Y-H/2,X-W/2)+${rotRad}),0,W-1)`;
        yExpr = `clip(Y+${refractPx}*sin(${facets}*atan2(Y-H/2,X-W/2)+${rotRad}),0,H-1)`;
        break;
      case 'split-mirror-diopter':
        xExpr = `clip(W/2+abs(X-W/2)-${refractPx}*0.5,0,W-1)`;
        yExpr = `clip(Y+${roundTo(refractPx * 0.25, 2)}*sin(Y*${facets}/H),0,H-1)`;
        break;
      case 'triangular-facet-prism':
        xExpr = `clip(X+${refractPx}*sin(X*${facets}/W+${rotRad}),0,W-1)`;
        yExpr = `clip(Y+${refractPx}*cos(Y*${facets}/H+${rotRad}),0,H-1)`;
        break;
      case 'chromatic-caustics-refract':
        xExpr = `clip(X+${refractPx}*sin(atan2(Y-H/2,X-W/2)*${facets}+${rotRad}),0,W-1)`;
        yExpr = `clip(Y+${refractPx}*cos(atan2(Y-H/2,X-W/2)*${facets}-${rotRad}),0,H-1)`;
        break;
    }
    filters.push(`geq=r='p(${xExpr},${yExpr})':g='p(${xExpr},${yExpr})':b='p(${xExpr},${yExpr})'`);
  }

  if (dispPx > 0) {
    const negDisp = -dispPx;
    filters.push(`rgbashift=rh=${dispPx}:rv=${dispPx}:bh=${negDisp}:bv=${negDisp}:edge=smear`);
  }

  if (glowSigma > 0.1) {
    filters.push(`gblur=sigma=${glowSigma}:steps=1`);
  }

  if (filters.length === 0) {
    return 'null';
  }

  return filters.join(',');
}

/**
 * Concise deterministic human-readable summary for VideoScopesPanel telemetry.
 */
export function summarizeVideoOpticalPrismCausticsConfig(
  inputConfig?: Partial<VideoOpticalPrismCausticsConfig> | null,
): string {
  const config = sanitizeVideoOpticalPrismCausticsConfig(inputConfig);
  if (isVideoOpticalPrismCausticsBypassed(config)) {
    return 'Bypass (optical prism off)';
  }
  const modeLabel = getVideoOpticalPrismCausticsModeLabel(config.mode);
  const rotSign = config.rotationDeg > 0 ? '+' : '';
  return `${modeLabel} · ${config.facetCount} Facets · ${rotSign}${config.rotationDeg.toFixed(0)}° · Refract ${config.refractionIndex}% · Dispersion ${config.chromaticDispersion}% · Glow ${config.causticGlow}% · Mix ${config.mix}%`;
}

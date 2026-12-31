/**
 * Pro-NLE Phase 86: Pure Zero-Dependency Video Chromatic Aberration,
 * RGB Channel Shift & Lens Dispersion Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and telemetry records.
 * - Switch-validated operating modes & prototype-safe `ReadonlyMap` preset lookup.
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Bilinear sub-pixel R/B channel sampling (Green anchored for sharpness) with
 *   radial center-protected falloff (`radialFalloff` / `edgeMask`).
 * - Non-mutating RGBA `Uint8ClampedArray` processing preserving alpha verbatim.
 * - Exact bit-identical bypass when disabled or `mix <= 0`.
 */

export type VideoChromaticAberrationMode =
  | 'radial-lens-dispersion'
  | 'lateral-rgb-prism'
  | 'anamorphic-cyan-red'
  | 'glitch-channel-offset';

export type VideoChromaticAberrationPresetId =
  | 'subtle-vintage-lens'
  | 'anamorphic-cinema-fringe'
  | 'prism-music-video'
  | 'cyber-rgb-split';

export interface VideoChromaticAberrationConfig {
  readonly enabled: boolean;
  readonly mode: VideoChromaticAberrationMode;
  /** Red channel shift in pixels (-24..24, neutral 0). */
  readonly redShiftPx: number;
  /** Blue channel shift in pixels (-24..24, neutral 0). */
  readonly blueShiftPx: number;
  /** Primary dispersion axis angle in degrees (-180..180, default 0). */
  readonly angleDeg: number;
  /** Radial falloff exponent curve toward frame edges (0..100%, default 65). */
  readonly radialFalloff: number;
  /** Center-protected edge mask threshold (0..100%, default 35). */
  readonly edgeMask: number;
  /** Dispersion scale multiplier (0..100%, default 50). */
  readonly dispersionScale: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoChromaticAberrationPreset {
  readonly id: VideoChromaticAberrationPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoChromaticAberrationConfig;
}

export interface VideoChromaticAberrationTelemetry {
  /** Mean absolute change in |R - B| channel fringe across the frame (0..255). */
  readonly meanRbFringeDelta: number;
  /** Estimated peak R/B channel separation in pixels near frame edges (>= 0). */
  readonly edgePeakSeparationPx: number;
  /** Percentage of central ROI sharpness preserved relative to source (0..100%). */
  readonly centerSharpnessPreservationPct: number;
  /** Ratio of pixels whose R or B channel shifted by >= 2 levels (0..1). */
  readonly affectedPixelRatio: number;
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

function clamp01(value: number): number {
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

export function normalizeVideoChromaticAberrationMode(
  mode: unknown,
): VideoChromaticAberrationMode {
  switch (mode) {
    case 'radial-lens-dispersion':
    case 'lateral-rgb-prism':
    case 'anamorphic-cyan-red':
    case 'glitch-channel-offset':
      return mode;
    default:
      return 'radial-lens-dispersion';
  }
}

export function getVideoChromaticAberrationModeLabel(
  mode: VideoChromaticAberrationMode,
): string {
  switch (mode) {
    case 'radial-lens-dispersion':
      return 'Radial Lens Dispersion';
    case 'lateral-rgb-prism':
      return 'Lateral RGB Prism';
    case 'anamorphic-cyan-red':
      return 'Anamorphic Cyan/Red';
    case 'glitch-channel-offset':
      return 'Glitch Channel Offset';
    default:
      return 'Radial Lens Dispersion';
  }
}

export const DEFAULT_VIDEO_CHROMATIC_ABERRATION_CONFIG: VideoChromaticAberrationConfig =
  Object.freeze({
    enabled: false,
    mode: 'radial-lens-dispersion',
    redShiftPx: 0,
    blueShiftPx: 0,
    angleDeg: 0,
    radialFalloff: 65,
    edgeMask: 35,
    dispersionScale: 50,
    mix: 0,
  });

export function createBypassVideoChromaticAberrationConfig(): VideoChromaticAberrationConfig {
  return DEFAULT_VIDEO_CHROMATIC_ABERRATION_CONFIG;
}

export function normalizeVideoChromaticAberrationConfig(
  input?: Partial<VideoChromaticAberrationConfig> | null,
): VideoChromaticAberrationConfig {
  if (!input || typeof input !== 'object') {
    return DEFAULT_VIDEO_CHROMATIC_ABERRATION_CONFIG;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoChromaticAberrationMode(input.mode),
    redShiftPx: roundTo(clampFinite(input.redShiftPx, 0, -24, 24), 2),
    blueShiftPx: roundTo(clampFinite(input.blueShiftPx, 0, -24, 24), 2),
    angleDeg: roundTo(clampFinite(input.angleDeg, 0, -180, 180), 1),
    radialFalloff: roundTo(clampFinite(input.radialFalloff, 65, 0, 100), 1),
    edgeMask: roundTo(clampFinite(input.edgeMask, 35, 0, 100), 1),
    dispersionScale: roundTo(clampFinite(input.dispersionScale, 50, 0, 100), 1),
    mix: roundTo(clampFinite(input.mix, 0, 0, 100), 1),
  });
}

function freezePreset(
  preset: VideoChromaticAberrationPreset,
): VideoChromaticAberrationPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeVideoChromaticAberrationConfig(preset.config),
  });
}

export const VIDEO_CHROMATIC_ABERRATION_PRESETS: readonly VideoChromaticAberrationPreset[] =
  Object.freeze([
    freezePreset({
      id: 'subtle-vintage-lens',
      label: 'Subtle Vintage Lens',
      description:
        'Gentle corner radial chromatic dispersion with strong center sharpness protection.',
      config: {
        enabled: true,
        mode: 'radial-lens-dispersion',
        redShiftPx: 3.5,
        blueShiftPx: -3.5,
        angleDeg: 0,
        radialFalloff: 75,
        edgeMask: 55,
        dispersionScale: 45,
        mix: 85,
      },
    }),
    freezePreset({
      id: 'anamorphic-cinema-fringe',
      label: 'Anamorphic Cinema Fringe',
      description:
        'Wide horizontal cyan-red anamorphic edge fringing inspired by vintage cinema glass.',
      config: {
        enabled: true,
        mode: 'anamorphic-cyan-red',
        redShiftPx: 6,
        blueShiftPx: -6.5,
        angleDeg: 0,
        radialFalloff: 60,
        edgeMask: 40,
        dispersionScale: 65,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'prism-music-video',
      label: 'Prism Music Video',
      description:
        'Angled diagonal lateral RGB prism dispersion with lively color edge separation.',
      config: {
        enabled: true,
        mode: 'lateral-rgb-prism',
        redShiftPx: 9,
        blueShiftPx: -8.5,
        angleDeg: 28,
        radialFalloff: 45,
        edgeMask: 20,
        dispersionScale: 80,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'cyber-rgb-split',
      label: 'Cyber RGB Split',
      description:
        'Bold high-offset glitch channel split separating red and blue planes crisply.',
      config: {
        enabled: true,
        mode: 'glitch-channel-offset',
        redShiftPx: 14,
        blueShiftPx: -14,
        angleDeg: -12,
        radialFalloff: 20,
        edgeMask: 0,
        dispersionScale: 95,
        mix: 100,
      },
    }),
  ]);

export const VIDEO_CHROMATIC_ABERRATION_PRESET_MAP: ReadonlyMap<
  string,
  VideoChromaticAberrationPreset
> = new Map(VIDEO_CHROMATIC_ABERRATION_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoChromaticAberrationPresetById(
  id: unknown,
): VideoChromaticAberrationPreset | undefined {
  if (typeof id !== 'string') {
    return undefined;
  }
  return VIDEO_CHROMATIC_ABERRATION_PRESET_MAP.get(id);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function sampleChannelBilinear(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  channelOffset: 0 | 2,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = sx <= 0 ? 0 : sx >= maxX ? maxX : sx;
  const cy = sy <= 0 ? 0 : sy >= maxY ? maxY : sy;

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;

  const fx = cx - x0;
  const fy = cy - y0;

  const idx00 = (y0 * width + x0) * 4 + channelOffset;
  const idx10 = (y0 * width + x1) * 4 + channelOffset;
  const idx01 = (y1 * width + x0) * 4 + channelOffset;
  const idx11 = (y1 * width + x1) * 4 + channelOffset;

  const top = rgba[idx00] + (rgba[idx10] - rgba[idx00]) * fx;
  const bottom = rgba[idx01] + (rgba[idx11] - rgba[idx01]) * fx;
  return top + (bottom - top) * fy;
}

function computeDispersionScaleFactor(dispersionScale: number): number {
  // Maps 0..100% into 0.25..1.75 (50% = 1.0x nominal shift)
  return 0.25 + (dispersionScale / 100) * 1.5;
}

/**
 * Pure non-mutating RGBA chromatic aberration & lens dispersion processor.
 * - Uses bilinear sub-pixel sampling for R and B channels while anchoring G for sharpness.
 * - Preserves alpha channel verbatim.
 * - Returns an exact bit-identical copy when `!enabled || mix <= 0` or zero shift.
 */
export function applyVideoChromaticAberrationToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoChromaticAberrationConfig> | null,
): Uint8ClampedArray {
  const normalized = normalizeVideoChromaticAberrationConfig(config);
  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (
    expectedLength === 0 ||
    rgba.length < expectedLength ||
    !normalized.enabled ||
    normalized.mix <= 0 ||
    (normalized.redShiftPx === 0 && normalized.blueShiftPx === 0)
  ) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  // Copy any trailing bytes if buffer exceeds width*height*4
  if (rgba.length > expectedLength) {
    out.set(rgba.subarray(expectedLength), expectedLength);
  }

  const wet = normalized.mix / 100;
  const dry = 1 - wet;
  const scaleFactor = computeDispersionScaleFactor(normalized.dispersionScale);
  const redShift = normalized.redShiftPx * scaleFactor;
  const blueShift = normalized.blueShiftPx * scaleFactor;

  const angleRad = (normalized.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const invRx = cx > 0 ? 1 / cx : 0;
  const invRy = cy > 0 ? 1 / cy : 0;

  const edgeThreshold = (normalized.edgeMask / 100) * 0.65;
  const falloffPower = 1 + (normalized.radialFalloff / 100) * 2.0;

  for (let y = 0; y < height; y++) {
    const ny = (y - cy) * invRy;
    const ny2 = ny * ny;

    // Deterministic scan-band micro-modulation for glitch mode (no RNG)
    const glitchBandWeight =
      normalized.mode === 'glitch-channel-offset'
        ? 0.85 + 0.3 * Math.sin((y / Math.max(1, height)) * Math.PI * 10)
        : 1;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const nx = (x - cx) * invRx;
      const rNorm = Math.min(1, Math.hypot(nx, ny) * 0.7071067811865476);

      let rxOff = 0;
      let ryOff = 0;
      let bxOff = 0;
      let byOff = 0;

      switch (normalized.mode) {
        case 'radial-lens-dispersion': {
          const edgeMaskWeight = smoothstep(edgeThreshold, 1, rNorm);
          const radialWeight = Math.pow(edgeMaskWeight, falloffPower);
          if (radialWeight > 0) {
            const rLen = Math.sqrt(nx * nx + ny2);
            const dirX = rLen > 1e-6 ? nx / rLen : cosA;
            const dirY = rLen > 1e-6 ? ny / rLen : sinA;
            const rotDirX = dirX * cosA - dirY * sinA;
            const rotDirY = dirX * sinA + dirY * cosA;
            rxOff = rotDirX * redShift * radialWeight;
            ryOff = rotDirY * redShift * radialWeight;
            bxOff = rotDirX * blueShift * radialWeight;
            byOff = rotDirY * blueShift * radialWeight;
          }
          break;
        }
        case 'anamorphic-cyan-red': {
          const edgeMaskWeight = smoothstep(edgeThreshold * 0.85, 1, Math.abs(nx));
          const anamorphicWeight = Math.pow(edgeMaskWeight, 0.75 + (normalized.radialFalloff / 100) * 1.4);
          const signX = nx >= 0 ? 1 : -1;
          const axisX = cosA * signX;
          const axisY = sinA * signX * 0.25;
          rxOff = axisX * redShift * anamorphicWeight;
          ryOff = axisY * redShift * anamorphicWeight;
          bxOff = axisX * blueShift * anamorphicWeight;
          byOff = axisY * blueShift * anamorphicWeight;
          break;
        }
        case 'lateral-rgb-prism': {
          const edgeWeight =
            edgeThreshold > 0
              ? 0.35 + 0.65 * Math.pow(smoothstep(edgeThreshold * 0.6, 1, rNorm), 0.7 + (normalized.radialFalloff / 100))
              : 1;
          rxOff = cosA * redShift * edgeWeight;
          ryOff = sinA * redShift * edgeWeight;
          bxOff = cosA * blueShift * edgeWeight;
          byOff = sinA * blueShift * edgeWeight;
          break;
        }
        case 'glitch-channel-offset': {
          const edgeWeight =
            edgeThreshold > 0
              ? 0.25 + 0.75 * smoothstep(edgeThreshold * 0.5, 1, rNorm)
              : 1;
          const totalWeight = edgeWeight * glitchBandWeight;
          rxOff = cosA * redShift * totalWeight;
          ryOff = sinA * redShift * totalWeight;
          bxOff = cosA * blueShift * totalWeight;
          byOff = sinA * blueShift * totalWeight;
          break;
        }
      }

      const srcR = rgba[idx];
      const srcG = rgba[idx + 1];
      const srcB = rgba[idx + 2];
      const srcA = rgba[idx + 3];

      const sampledR =
        rxOff === 0 && ryOff === 0
          ? srcR
          : sampleChannelBilinear(rgba, width, height, x - rxOff, y - ryOff, 0);
      const sampledB =
        bxOff === 0 && byOff === 0
          ? srcB
          : sampleChannelBilinear(rgba, width, height, x - bxOff, y - byOff, 2);

      out[idx] = clampByte(srcR * dry + sampledR * wet);
      out[idx + 1] = srcG;
      out[idx + 2] = clampByte(srcB * dry + sampledB * wet);
      out[idx + 3] = srcA;
    }
  }

  return out;
}

/**
 * Pure deterministic dispersion telemetry analyzer comparing source and processed RGBA frames.
 */
export function analyzeVideoChromaticAberrationTelemetry(
  sourceRgba: Uint8ClampedArray,
  processedRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoChromaticAberrationConfig> | null,
): VideoChromaticAberrationTelemetry {
  const totalPixels =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height
      : 0;
  const minBytes = Math.min(sourceRgba.length, processedRgba.length);

  if (totalPixels === 0 || minBytes < totalPixels * 4) {
    return Object.freeze({
      meanRbFringeDelta: 0,
      edgePeakSeparationPx: 0,
      centerSharpnessPreservationPct: 100,
      affectedPixelRatio: 0,
    });
  }

  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const invRx = cx > 0 ? 1 / cx : 0;
  const invRy = cy > 0 ? 1 / cy : 0;

  let rbFringeDeltaSum = 0;
  let affectedPixels = 0;
  let centerDiffSum = 0;
  let centerPixels = 0;
  let maxEdgeRbDiff = 0;

  for (let y = 0; y < height; y++) {
    const ny = (y - cy) * invRy;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const srcR = sourceRgba[idx];
      const srcG = sourceRgba[idx + 1];
      const srcB = sourceRgba[idx + 2];

      const procR = processedRgba[idx];
      const procG = processedRgba[idx + 1];
      const procB = processedRgba[idx + 2];

      const dr = Math.abs(procR - srcR);
      const dg = Math.abs(procG - srcG);
      const db = Math.abs(procB - srcB);

      const srcRb = srcR - srcB;
      const procRb = procR - procB;
      const fringeDelta = Math.abs(procRb - srcRb);
      rbFringeDeltaSum += fringeDelta;

      if (dr >= 2 || db >= 2) {
        affectedPixels += 1;
      }

      const nx = (x - cx) * invRx;
      const rNorm = Math.min(1, Math.hypot(nx, ny) * 0.7071067811865476);

      if (rNorm <= 0.3) {
        centerDiffSum += (dr + dg + db) / 3;
        centerPixels += 1;
      } else if (rNorm >= 0.65 && fringeDelta > maxEdgeRbDiff) {
        maxEdgeRbDiff = fringeDelta;
      }
    }
  }

  const meanRbFringeDelta = roundTo(rbFringeDeltaSum / totalPixels, 2);
  const affectedPixelRatio = roundTo(affectedPixels / totalPixels, 4);
  const meanCenterDiff = centerPixels > 0 ? centerDiffSum / centerPixels : 0;
  const centerSharpnessPreservationPct = roundTo(
    clampFinite(100 * (1 - meanCenterDiff / 255), 100, 0, 100),
    2,
  );

  // Estimate edge peak separation in pixels:
  // If config is provided and active, scale theoretical separation by observed edge activity;
  // otherwise derive strictly from measured edge fringe contrast.
  let edgePeakSeparationPx = 0;
  if (affectedPixels > 0) {
    if (config) {
      const normalized = normalizeVideoChromaticAberrationConfig(config);
      if (normalized.enabled && normalized.mix > 0) {
        const scale = computeDispersionScaleFactor(normalized.dispersionScale);
        const wet = normalized.mix / 100;
        const theoretical =
          Math.abs(normalized.redShiftPx - normalized.blueShiftPx) * scale * wet;
        edgePeakSeparationPx = roundTo(Math.min(48, theoretical), 2);
      }
    }
    if (edgePeakSeparationPx === 0) {
      edgePeakSeparationPx = roundTo(Math.min(48, (maxEdgeRbDiff / 255) * 24), 2);
    }
  }

  return Object.freeze({
    meanRbFringeDelta,
    edgePeakSeparationPx,
    centerSharpnessPreservationPct,
    affectedPixelRatio,
  });
}

/**
 * Deterministic FFmpeg video filtergraph builder using `rgbashift` / `geq`
 * or returning `'null'` on bypass.
 */
export function buildVideoChromaticAberrationFiltergraph(
  config?: Partial<VideoChromaticAberrationConfig> | null,
): string {
  const normalized = normalizeVideoChromaticAberrationConfig(config);
  if (
    !normalized.enabled ||
    normalized.mix <= 0 ||
    (normalized.redShiftPx === 0 && normalized.blueShiftPx === 0)
  ) {
    return 'null';
  }

  const wet = normalized.mix / 100;
  const scaleFactor = computeDispersionScaleFactor(normalized.dispersionScale);
  const redMag = normalized.redShiftPx * scaleFactor * wet;
  const blueMag = normalized.blueShiftPx * scaleFactor * wet;

  if (Math.abs(redMag) < 0.1 && Math.abs(blueMag) < 0.1) {
    return 'null';
  }

  const angleRad = (normalized.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  if (normalized.mode === 'radial-lens-dispersion') {
    const rScale = roundTo(redMag, 2);
    const bScale = roundTo(blueMag, 2);
    const maskRatio = roundTo((normalized.edgeMask / 100) * 0.65, 3);
    // Radial center-protected dispersion via FFmpeg geq with G anchored
    return `format=rgba,geq=r='r(X-(X-W/2)/max(W/2,1)*${rScale}*max(0,hypot((X-W/2)/max(W/2,1),(Y-H/2)/max(H/2,1))*0.707-${maskRatio}),Y-(Y-H/2)/max(H/2,1)*${rScale}*max(0,hypot((X-W/2)/max(W/2,1),(Y-H/2)/max(H/2,1))*0.707-${maskRatio}))':g='g(X,Y)':b='b(X-(X-W/2)/max(W/2,1)*${bScale}*max(0,hypot((X-W/2)/max(W/2,1),(Y-H/2)/max(H/2,1))*0.707-${maskRatio}),Y-(Y-H/2)/max(H/2,1)*${bScale}*max(0,hypot((X-W/2)/max(W/2,1),(Y-H/2)/max(H/2,1))*0.707-${maskRatio}))':a='alpha(X,Y)'`;
  }

  const vAtten = normalized.mode === 'anamorphic-cyan-red' ? 0.25 : 1;
  const rh = Math.round(cosA * redMag);
  const rv = Math.round(sinA * redMag * vAtten);
  const bh = Math.round(cosA * blueMag);
  const bv = Math.round(sinA * blueMag * vAtten);

  if (rh === 0 && rv === 0 && bh === 0 && bv === 0) {
    // Sub-pixel shift: ensure non-zero integer shift in direction of largest channel
    const fallbackRh = redMag === 0 ? 0 : redMag > 0 ? 1 : -1;
    const fallbackBh = blueMag === 0 ? 0 : blueMag > 0 ? 1 : -1;
    return `rgbashift=rh=${fallbackRh}:rv=0:bh=${fallbackBh}:bv=0:edge=smear`;
  }

  return `rgbashift=rh=${rh}:rv=${rv}:bh=${bh}:bv=${bv}:edge=smear`;
}

function formatSignedPx(value: number): string {
  const rounded = roundTo(value, 1);
  if (rounded > 0) return `+${rounded}px`;
  return `${rounded}px`;
}

export function summarizeVideoChromaticAberrationConfig(
  config?: Partial<VideoChromaticAberrationConfig> | null,
): string {
  const normalized = normalizeVideoChromaticAberrationConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return 'Bypass (no chromatic aberration)';
  }
  const modeLabel = getVideoChromaticAberrationModeLabel(normalized.mode);
  return `${modeLabel} · R ${formatSignedPx(normalized.redShiftPx)} / B ${formatSignedPx(normalized.blueShiftPx)} · Falloff ${Math.round(normalized.radialFalloff)}% · Mix ${Math.round(normalized.mix)}%`;
}

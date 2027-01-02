/**
 * Pro-NLE Phase 106 — Pure Zero-Dep Video Cinematic Film Gate Weave,
 * Frame Jitter & Organic Projector Flicker Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated film gate modes & prototype-safe ReadonlyMap preset lookup
 * - Deterministic frame-seeded oscillator + SplitMix32 integer PRNG for sub-pixel X/Y weave,
 *   rotational sprocket jitter, and organic projector shutter luminance flicker
 * - Edge-clamped overscan zoom + bilinear sub-pixel translation & rotation around frame center
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoFilmGateWeaveFlickerMode =
  | 'super8-gate-weave'
  | '16mm-projector-flicker'
  | '35mm-subtle-breathe'
  | 'archival-reel-jitter';

export type VideoFilmGateWeaveFlickerPresetId =
  | 'super8-home-projector'
  | '16mm-indie-cinema'
  | '35mm-studio-gate'
  | 'damaged-archival-reel';

export interface VideoFilmGateWeaveFlickerConfig {
  readonly enabled: boolean;
  readonly mode: VideoFilmGateWeaveFlickerMode;
  /** Maximum horizontal/vertical gate weave displacement in pixels (0..16). */
  readonly weaveAmplitudePx: number;
  /** Maximum rotational frame jitter in degrees (0..2). */
  readonly rotationJitterDeg: number;
  /** Organic projector shutter luminance flicker depth in percent (0..40). */
  readonly flickerDepth: number;
  /** Edge overscan zoom percentage to prevent black border reveal (0..10). */
  readonly edgeOverscan: number;
  /** Deterministic frame index seed (0..1000000, integer). */
  readonly frameIndex: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoFilmGateWeaveFlickerPreset {
  readonly id: VideoFilmGateWeaveFlickerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoFilmGateWeaveFlickerConfig;
}

export interface VideoFilmGateWeaveFrameState {
  readonly frameIndex: number;
  readonly dxPx: number;
  readonly dyPx: number;
  readonly angleDeg: number;
  readonly flickerGain: number;
  readonly overscanScale: number;
}

export interface VideoFilmGateWeaveFlickerTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoFilmGateWeaveFlickerMode;
  readonly frameIndex: number;
  readonly dxPx: number;
  readonly dyPx: number;
  readonly angleDeg: number;
  readonly flickerGain: number;
  readonly flickerDeltaPct: number;
  readonly overscanScale: number;
  /** Mean absolute Rec.709 luminance delta across frame (0..255). */
  readonly meanLumaDelta: number;
}

interface FilmGateModeProfile {
  readonly seedSalt: number;
  readonly weaveScaleX: number;
  readonly weaveScaleY: number;
  readonly rotationScale: number;
  readonly flickerScale: number;
  readonly driftFreqX: number;
  readonly driftFreqY: number;
  readonly shutterFreq: number;
  readonly jitterWeight: number;
}

export const VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS = Object.freeze({
  weaveAmplitudePxMin: 0,
  weaveAmplitudePxMax: 16,
  rotationJitterDegMin: 0,
  rotationJitterDegMax: 2,
  flickerDepthMin: 0,
  flickerDepthMax: 40,
  edgeOverscanMin: 0,
  edgeOverscanMax: 10,
  frameIndexMin: 0,
  frameIndexMax: 1000000,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG: VideoFilmGateWeaveFlickerConfig =
  Object.freeze({
    enabled: false,
    mode: '16mm-projector-flicker',
    weaveAmplitudePx: 0,
    rotationJitterDeg: 0,
    flickerDepth: 0,
    edgeOverscan: 0,
    frameIndex: 0,
    mix: 0,
  });

export function createBypassVideoFilmGateWeaveFlickerConfig(): VideoFilmGateWeaveFlickerConfig {
  return DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG;
}

export function normalizeVideoFilmGateWeaveFlickerMode(
  raw: unknown,
  fallback: VideoFilmGateWeaveFlickerMode = DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG.mode,
): VideoFilmGateWeaveFlickerMode {
  switch (raw) {
    case 'super8-gate-weave':
    case '16mm-projector-flicker':
    case '35mm-subtle-breathe':
    case 'archival-reel-jitter':
      return raw;
    default:
      return fallback;
  }
}

export function getVideoFilmGateWeaveFlickerModeLabel(
  mode: VideoFilmGateWeaveFlickerMode,
): string {
  switch (mode) {
    case 'super8-gate-weave':
      return 'Super 8 Gate Weave';
    case '16mm-projector-flicker':
      return '16mm Projector Flicker';
    case '35mm-subtle-breathe':
      return '35mm Subtle Breathe';
    case 'archival-reel-jitter':
      return 'Archival Reel Jitter';
    default:
      return '16mm Projector Flicker';
  }
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Deterministic 32-bit SplitMix-style avalanche hash mapped to [-1, 1].
 * Zero Math.random(), zero mutable global state.
 */
function deterministicSignedNoise(seed: number, channel: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(channel | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0xffffffff) * 2 - 1;
}

function resolveFilmGateModeProfile(mode: VideoFilmGateWeaveFlickerMode): FilmGateModeProfile {
  switch (mode) {
    case 'super8-gate-weave':
      return SUPER8_PROFILE;
    case '16mm-projector-flicker':
      return FILM16MM_PROFILE;
    case '35mm-subtle-breathe':
      return FILM35MM_PROFILE;
    case 'archival-reel-jitter':
      return ARCHIVAL_PROFILE;
    default:
      return FILM16MM_PROFILE;
  }
}

const SUPER8_PROFILE: FilmGateModeProfile = Object.freeze({
  seedSalt: 1081,
  weaveScaleX: 1.0,
  weaveScaleY: 1.15,
  rotationScale: 1.05,
  flickerScale: 1.05,
  driftFreqX: 0.37,
  driftFreqY: 0.53,
  shutterFreq: 1.17,
  jitterWeight: 0.42,
});

const FILM16MM_PROFILE: FilmGateModeProfile = Object.freeze({
  seedSalt: 2161,
  weaveScaleX: 0.85,
  weaveScaleY: 0.92,
  rotationScale: 0.88,
  flickerScale: 1.0,
  driftFreqX: 0.29,
  driftFreqY: 0.41,
  shutterFreq: 1.43,
  jitterWeight: 0.32,
});

const FILM35MM_PROFILE: FilmGateModeProfile = Object.freeze({
  seedSalt: 3359,
  weaveScaleX: 0.55,
  weaveScaleY: 0.62,
  rotationScale: 0.52,
  flickerScale: 0.72,
  driftFreqX: 0.17,
  driftFreqY: 0.23,
  shutterFreq: 0.79,
  jitterWeight: 0.18,
});

const ARCHIVAL_PROFILE: FilmGateModeProfile = Object.freeze({
  seedSalt: 4789,
  weaveScaleX: 1.25,
  weaveScaleY: 1.38,
  rotationScale: 1.28,
  flickerScale: 1.22,
  driftFreqX: 0.61,
  driftFreqY: 0.83,
  shutterFreq: 1.91,
  jitterWeight: 0.64,
});

export function sanitizeVideoFilmGateWeaveFlickerConfig(
  input?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): VideoFilmGateWeaveFlickerConfig {
  const base = DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoFilmGateWeaveFlickerMode(input.mode, base.mode);
  const weaveAmplitudePx = roundTo(
    clampFinite(
      input.weaveAmplitudePx,
      base.weaveAmplitudePx,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMax,
    ),
    2,
  );
  const rotationJitterDeg = roundTo(
    clampFinite(
      input.rotationJitterDeg,
      base.rotationJitterDeg,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.rotationJitterDegMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.rotationJitterDegMax,
    ),
    2,
  );
  const flickerDepth = roundTo(
    clampFinite(
      input.flickerDepth,
      base.flickerDepth,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.flickerDepthMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.flickerDepthMax,
    ),
    2,
  );
  const edgeOverscan = roundTo(
    clampFinite(
      input.edgeOverscan,
      base.edgeOverscan,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.edgeOverscanMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.edgeOverscanMax,
    ),
    2,
  );
  const frameIndex = Math.round(
    clampFinite(
      input.frameIndex,
      base.frameIndex,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.frameIndexMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.frameIndexMax,
    ),
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.mixMin,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    weaveAmplitudePx,
    rotationJitterDeg,
    flickerDepth,
    edgeOverscan,
    frameIndex,
    mix,
  });
}

function freezePreset(preset: VideoFilmGateWeaveFlickerPreset): VideoFilmGateWeaveFlickerPreset {
  return Object.freeze({
    ...preset,
    config: sanitizeVideoFilmGateWeaveFlickerConfig(preset.config),
  });
}

export const VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS: readonly VideoFilmGateWeaveFlickerPreset[] =
  Object.freeze([
    freezePreset({
      id: 'super8-home-projector',
      label: 'Super 8 Home Projector',
      description:
        'Authentic 18fps Super 8 home-movie sprocket weave with gentle rotational wobble, warm shutter flicker, and 3.5% edge overscan.',
      config: {
        enabled: true,
        mode: 'super8-gate-weave',
        weaveAmplitudePx: 4.5,
        rotationJitterDeg: 0.55,
        flickerDepth: 16,
        edgeOverscan: 3.5,
        frameIndex: 12,
        mix: 85,
      },
    }),
    freezePreset({
      id: '16mm-indie-cinema',
      label: '16mm Indie Cinema',
      description:
        'Organic 16mm documentary gate motion with restrained horizontal/vertical weave, subtle projector exposure breathe, and 2.5% overscan.',
      config: {
        enabled: true,
        mode: '16mm-projector-flicker',
        weaveAmplitudePx: 2.6,
        rotationJitterDeg: 0.28,
        flickerDepth: 11,
        edgeOverscan: 2.5,
        frameIndex: 24,
        mix: 80,
      },
    }),
    freezePreset({
      id: '35mm-studio-gate',
      label: '35mm Studio Gate',
      description:
        'Precision pin-registered 35mm theatrical gate with micro-pixel mechanical breathe, low-depth 5% shutter modulation, and 1.5% overscan.',
      config: {
        enabled: true,
        mode: '35mm-subtle-breathe',
        weaveAmplitudePx: 1.1,
        rotationJitterDeg: 0.12,
        flickerDepth: 5,
        edgeOverscan: 1.5,
        frameIndex: 48,
        mix: 72,
      },
    }),
    freezePreset({
      id: 'damaged-archival-reel',
      label: 'Damaged Archival Reel',
      description:
        'Heavy worn-sprocket archival reel jitter with pronounced vertical hop, erratic rotational tilt, deep 28% projector flicker, and 6.5% overscan.',
      config: {
        enabled: true,
        mode: 'archival-reel-jitter',
        weaveAmplitudePx: 9.5,
        rotationJitterDeg: 1.35,
        flickerDepth: 28,
        edgeOverscan: 6.5,
        frameIndex: 7,
        mix: 92,
      },
    }),
  ]);

export const VIDEO_FILM_GATE_WEAVE_FLICKER_PRESET_MAP: ReadonlyMap<
  string,
  VideoFilmGateWeaveFlickerPreset
> = new Map(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup returning null for unknown or Object.prototype keys.
 */
export function getVideoFilmGateWeaveFlickerPresetById(
  id: string | null | undefined,
): VideoFilmGateWeaveFlickerPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return VIDEO_FILM_GATE_WEAVE_FLICKER_PRESET_MAP.get(id) ?? null;
}

/**
 * Deterministic frame-seeded oscillator & SplitMix32 PRNG evaluation.
 * Produces identical sub-pixel weave, rotation jitter, and shutter flicker gain
 * for a given (frameIndex, mode, weaveAmplitudePx, rotationJitterDeg, flickerDepth, edgeOverscan).
 */
export function evaluateVideoFilmGateWeaveFrameState(
  config?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): VideoFilmGateWeaveFrameState {
  const norm = sanitizeVideoFilmGateWeaveFlickerConfig(config);
  const overscanScale = roundTo(1 + norm.edgeOverscan / 100, 4);

  if (!norm.enabled || norm.mix <= 0) {
    return Object.freeze({
      frameIndex: norm.frameIndex,
      dxPx: 0,
      dyPx: 0,
      angleDeg: 0,
      flickerGain: 1,
      overscanScale: 1,
    });
  }

  const profile = resolveFilmGateModeProfile(norm.mode);
  const f = norm.frameIndex;
  const seed = f + profile.seedSalt * 31;
  const smoothWeight = 1 - profile.jitterWeight;

  // Multi-harmonic organic mechanical drift + high-frequency sprocket micro-jitter
  const driftX =
    Math.sin((f + 1) * profile.driftFreqX + 0.45) * 0.65 +
    Math.cos((f + 1) * profile.driftFreqX * 0.43 + 1.15) * 0.35;
  const driftY =
    Math.cos((f + 1) * profile.driftFreqY + 0.9) * 0.62 +
    Math.sin((f + 1) * profile.driftFreqY * 0.39 + 2.05) * 0.38;
  const driftRot = Math.sin((f + 1) * (profile.driftFreqX * 0.77) + 1.7);
  const shutterWave =
    Math.sin((f + 1) * profile.shutterFreq + 0.3) * 0.58 +
    Math.cos((f + 1) * profile.shutterFreq * 2.13 + 0.8) * 0.42;

  const noiseX = deterministicSignedNoise(seed, 101);
  const noiseY = deterministicSignedNoise(seed, 211);
  const noiseRot = deterministicSignedNoise(seed, 307);
  const noiseFlicker = deterministicSignedNoise(seed, 401);

  const combinedX = clampFinite(driftX * smoothWeight + noiseX * profile.jitterWeight, 0, -1, 1);
  const combinedY = clampFinite(driftY * smoothWeight + noiseY * profile.jitterWeight, 0, -1, 1);
  const combinedRot = clampFinite(
    driftRot * smoothWeight + noiseRot * profile.jitterWeight,
    0,
    -1,
    1,
  );
  const combinedFlicker = clampFinite(
    shutterWave * (1 - profile.jitterWeight * 0.65) + noiseFlicker * (profile.jitterWeight * 0.65),
    0,
    -1,
    1,
  );

  const dxPx = roundTo(
    clampFinite(
      combinedX * norm.weaveAmplitudePx * profile.weaveScaleX,
      0,
      -VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMax,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMax,
    ),
    3,
  );
  const dyPx = roundTo(
    clampFinite(
      combinedY * norm.weaveAmplitudePx * profile.weaveScaleY,
      0,
      -VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMax,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.weaveAmplitudePxMax,
    ),
    3,
  );
  const angleDeg = roundTo(
    clampFinite(
      combinedRot * norm.rotationJitterDeg * profile.rotationScale,
      0,
      -VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.rotationJitterDegMax,
      VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS.rotationJitterDegMax,
    ),
    4,
  );

  const flickerFraction = (norm.flickerDepth / 100) * profile.flickerScale;
  const rawGain = 1 + combinedFlicker * flickerFraction;
  const flickerGain = roundTo(clampFinite(rawGain, 1, 0.55, 1.45), 4);

  return Object.freeze({
    frameIndex: norm.frameIndex,
    dxPx,
    dyPx,
    angleDeg,
    flickerGain,
    overscanScale,
  });
}

/**
 * Pure non-mutating RGBA processor for Film Gate Weave, Frame Jitter & Organic Projector Flicker.
 * - Exact bit-identical bypass when !enabled || mix <= 0 (returns fresh Uint8ClampedArray copy).
 * - Applies edge-clamped overscan zoom (1 + edgeOverscan / 100), bilinear sub-pixel translation &
 *   rotation around frame center, and organic projector shutter luminance gain, blended by mix / 100.
 * - Preserves alpha channel verbatim from the source pixel.
 */
export function processVideoFilmGateWeaveFlickerRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): Uint8ClampedArray {
  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const expectedLen = safeW * safeH * 4;

  if (expectedLen === 0 || rgba.length < expectedLen) {
    return new Uint8ClampedArray(rgba);
  }

  const norm = sanitizeVideoFilmGateWeaveFlickerConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return new Uint8ClampedArray(rgba);
  }

  const frameState = evaluateVideoFilmGateWeaveFrameState(norm);
  const out = new Uint8ClampedArray(rgba.length);
  if (rgba.length > expectedLen) {
    out.set(rgba.subarray(expectedLen), expectedLen);
  }

  const mixNorm = norm.mix / 100;
  const cx = (safeW - 1) * 0.5;
  const cy = (safeH - 1) * 0.5;
  const invScale = 1 / Math.max(1, frameState.overscanScale);
  const rad = (-frameState.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const dx = frameState.dxPx;
  const dy = frameState.dyPx;
  const gain = frameState.flickerGain;
  const maxX = safeW - 1;
  const maxY = safeH - 1;

  for (let y = 0; y < safeH; y += 1) {
    const ry = (y - cy) * invScale;
    for (let x = 0; x < safeW; x += 1) {
      const rx = (x - cx) * invScale;

      // Inverse affine mapping: overscan zoom -> rotate around center -> gate weave translation
      const sxRaw = rx * cosA - ry * sinA + cx - dx;
      const syRaw = rx * sinA + ry * cosA + cy - dy;

      // Edge-clamped sampling so borders never reveal black voids
      const sx = sxRaw < 0 ? 0 : sxRaw > maxX ? maxX : sxRaw;
      const sy = syRaw < 0 ? 0 : syRaw > maxY ? maxY : syRaw;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;
      const oneMinusFx = 1 - fx;
      const oneMinusFy = 1 - fy;

      const w00 = oneMinusFx * oneMinusFy;
      const w10 = fx * oneMinusFy;
      const w01 = oneMinusFx * fy;
      const w11 = fx * fy;

      const i00 = (y0 * safeW + x0) * 4;
      const i10 = (y0 * safeW + x1) * 4;
      const i01 = (y1 * safeW + x0) * 4;
      const i11 = (y1 * safeW + x1) * 4;

      const sampleR =
        (rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11) / 255;
      const sampleG =
        (rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11) /
        255;
      const sampleB =
        (rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11) /
        255;

      const wetR = clamp01(sampleR * gain);
      const wetG = clamp01(sampleG * gain);
      const wetB = clamp01(sampleB * gain);

      const idx = (y * safeW + x) * 4;
      const srcR = rgba[idx] / 255;
      const srcG = rgba[idx + 1] / 255;
      const srcB = rgba[idx + 2] / 255;

      const finalR = srcR + (wetR - srcR) * mixNorm;
      const finalG = srcG + (wetG - srcG) * mixNorm;
      const finalB = srcB + (wetB - srcB) * mixNorm;

      out[idx] = Math.round(clamp01(finalR) * 255);
      out[idx + 1] = Math.round(clamp01(finalG) * 255);
      out[idx + 2] = Math.round(clamp01(finalB) * 255);
      // Preserve alpha channel verbatim from source pixel
      out[idx + 3] = rgba[idx + 3];
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer for Film Gate Weave, Frame Jitter & Organic Projector Flicker.
 */
export function analyzeVideoFilmGateWeaveFlickerTelemetry(
  rgba: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
  config?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): VideoFilmGateWeaveFlickerTelemetry {
  const norm = sanitizeVideoFilmGateWeaveFlickerConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return Object.freeze({
      bypassed: true,
      mode: norm.mode,
      frameIndex: norm.frameIndex,
      dxPx: 0,
      dyPx: 0,
      angleDeg: 0,
      flickerGain: 1,
      flickerDeltaPct: 0,
      overscanScale: 1,
      meanLumaDelta: 0,
    });
  }

  const frameState = evaluateVideoFilmGateWeaveFrameState(norm);
  const mixNorm = norm.mix / 100;
  const effectiveFlickerGain = roundTo(1 + (frameState.flickerGain - 1) * mixNorm, 4);
  const flickerDeltaPct = roundTo((effectiveFlickerGain - 1) * 100, 2);

  const safeW = Math.max(0, Math.floor(width));
  const safeH = Math.max(0, Math.floor(height));
  const pixelCount = safeW * safeH;

  let meanLumaDelta = 0;
  if (rgba && pixelCount > 0 && rgba.length >= pixelCount * 4) {
    const processed = processVideoFilmGateWeaveFlickerRgba(rgba, safeW, safeH, norm);
    let deltaSum = 0;
    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      const srcLuma = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
      const dstLuma =
        0.2126 * processed[idx] + 0.7152 * processed[idx + 1] + 0.0722 * processed[idx + 2];
      deltaSum += Math.abs(dstLuma - srcLuma);
    }
    meanLumaDelta = roundTo(deltaSum / pixelCount, 2);
  }

  return Object.freeze({
    bypassed: false,
    mode: norm.mode,
    frameIndex: norm.frameIndex,
    dxPx: roundTo(frameState.dxPx * mixNorm, 3),
    dyPx: roundTo(frameState.dyPx * mixNorm, 3),
    angleDeg: roundTo(frameState.angleDeg * mixNorm, 4),
    flickerGain: effectiveFlickerGain,
    flickerDeltaPct,
    overscanScale: frameState.overscanScale,
    meanLumaDelta,
  });
}

/**
 * Deterministic FFmpeg filtergraph builder for Film Gate Weave, Frame Jitter & Projector Flicker.
 * Returns `'null'` on bypass, otherwise a valid FFmpeg filtergraph using overscan `scale`,
 * `rotate`, time-varying gate-weave `crop`, and organic projector shutter `eq`.
 */
export function buildVideoFilmGateWeaveFlickerFiltergraph(
  config?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): string {
  const norm = sanitizeVideoFilmGateWeaveFlickerConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'null';
  }

  const profile = resolveFilmGateModeProfile(norm.mode);
  const mixNorm = norm.mix / 100;
  const overscanFactor = roundTo(
    1 + Math.max(norm.edgeOverscan, norm.weaveAmplitudePx * 0.25) / 100,
    4,
  );
  const effWeaveX = roundTo(norm.weaveAmplitudePx * profile.weaveScaleX * mixNorm, 2);
  const effWeaveY = roundTo(norm.weaveAmplitudePx * profile.weaveScaleY * mixNorm, 2);
  const effRotRad = roundTo(
    ((norm.rotationJitterDeg * profile.rotationScale * mixNorm) * Math.PI) / 180,
    5,
  );
  const effFlicker = roundTo((norm.flickerDepth / 100) * profile.flickerScale * mixNorm * 0.5, 4);

  const filters: string[] = [
    `scale=iw*${overscanFactor.toFixed(4)}:ih*${overscanFactor.toFixed(4)}:flags=bilinear`,
  ];

  if (effRotRad > 0.0001) {
    filters.push(
      `rotate=${effRotRad.toFixed(5)}*sin(n*${profile.driftFreqX.toFixed(2)}+1.70):fillcolor=black:bilinear=1`,
    );
  }

  const xExpr =
    effWeaveX > 0.01
      ? `(iw-iw/${overscanFactor.toFixed(4)})/2+${effWeaveX.toFixed(2)}*sin(n*${profile.driftFreqX.toFixed(2)}+0.45)`
      : `(iw-iw/${overscanFactor.toFixed(4)})/2`;
  const yExpr =
    effWeaveY > 0.01
      ? `(ih-ih/${overscanFactor.toFixed(4)})/2+${effWeaveY.toFixed(2)}*cos(n*${profile.driftFreqY.toFixed(2)}+0.90)`
      : `(ih-ih/${overscanFactor.toFixed(4)})/2`;

  filters.push(
    `crop=w=iw/${overscanFactor.toFixed(4)}:h=ih/${overscanFactor.toFixed(4)}:x='${xExpr}':y='${yExpr}'`,
  );

  if (effFlicker > 0.0005) {
    filters.push(
      `eq=brightness=${effFlicker.toFixed(4)}*sin(n*${profile.shutterFreq.toFixed(2)}+0.30):eval=frame`,
    );
  }

  return filters.join(',');
}

/**
 * Concise one-line human-readable telemetry summary of the active Film Gate Weave & Flicker state.
 */
export function summarizeVideoFilmGateWeaveFlickerConfig(
  config?: Partial<VideoFilmGateWeaveFlickerConfig> | null,
): string {
  const norm = sanitizeVideoFilmGateWeaveFlickerConfig(config);
  if (!norm.enabled || norm.mix <= 0) {
    return 'Bypass (locked film gate)';
  }

  const modeLabel = getVideoFilmGateWeaveFlickerModeLabel(norm.mode);
  return `${modeLabel} · Weave ${norm.weaveAmplitudePx.toFixed(1)}px · Rot ±${norm.rotationJitterDeg.toFixed(2)}° · Flicker ${Math.round(norm.flickerDepth)}% · Overscan ${norm.edgeOverscan.toFixed(1)}% · Frame #${norm.frameIndex} · Mix ${Math.round(norm.mix)}%`;
}

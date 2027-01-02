/**
 * Pro-NLE Phase 120 — Video 10-Bit Gradient Debanding, Blue-Noise Dither & 4:2:0 Chroma Edge Repair Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean RGBA video engine:
 * - 4 switch-validated operating modes: Sky Gradient Deband, Shadow 8-Bit Rescue,
 *   4:2:0 Chroma Upsample, Master 10-Bit Dither
 * - 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup
 *   returning null for unknown/prototype keys
 * - Edge-preserving rotated 4-tap gradient debanding guarded by `debandThreshold` (0..64)
 *   and `detailProtectPct` (0..100%) so fine detail and sharp edges stay crisp
 * - 4:2:0 chroma stair-step edge repair in BT.709 YCbCr space (`chromaEdgeRepairPct`)
 *   smoothing chroma bleed along high-contrast luma edges while preserving luma sharpness
 * - Deterministic interleaved-gradient / blue-noise triangular PDF dither (`ditherStrengthPct`)
 *   with zero Math.random() calls for reproducible 10-bit-like smooth tonal gradients
 * - Exact bit-identical non-mutating bypass, verbatim alpha preservation, deterministic
 *   telemetry, safe FFmpeg filtergraph builder (`gradfun`/`deband`/`noise` or `'null'`),
 *   and concise human-readable summary
 */

export type VideoDebandingDitherMode =
  | 'sky-gradient-deband'
  | 'shadow-8bit-rescue'
  | 'chroma-420-upsample'
  | 'master-10bit-dither';

export type VideoDebandingDitherPresetId =
  | 'sky-gradient-smooth'
  | 'dark-shadow-deband'
  | 'chroma-420-edge-clean'
  | 'cinema-10bit-dither';

export interface VideoDebandingDitherConfig {
  readonly enabled: boolean;
  readonly mode: VideoDebandingDitherMode;
  /** Flat-gradient banding detection delta threshold (0..64 in 8-bit luma units). */
  readonly debandThreshold: number;
  /** Stochastic deband sampling radius in pixels (4..32 px). */
  readonly sampleRadiusPx: number;
  /** Edge-preserving gradient detail protection strength (0..100%). */
  readonly detailProtectPct: number;
  /** Deterministic interleaved-gradient / blue-noise triangular dither strength (0..100%). */
  readonly ditherStrengthPct: number;
  /** 4:2:0 stair-step chroma smoothing along luma edges (0..100%). */
  readonly chromaEdgeRepairPct: number;
  /** Parallel dry/wet blend percentage (0..100%). */
  readonly mixPct: number;
}

export interface VideoDebandingDitherPreset {
  readonly id: VideoDebandingDitherPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoDebandingDitherConfig;
}

export interface VideoDebandingDitherTelemetry {
  readonly isBypassed: boolean;
  readonly mode: VideoDebandingDitherMode;
  readonly pixelCount: number;
  readonly bandingZoneCoveragePct: number;
  readonly repairedGradientPct: number;
  readonly edgeDetailPreservedPct: number;
  readonly meanLumaBefore: number;
  readonly meanLumaAfter: number;
  readonly chromaEdgeSmoothDelta: number;
  readonly ditherRmsAmplitude: number;
  readonly effectiveMixPct: number;
}

export const VIDEO_DEBANDING_DITHER_BOUNDS = Object.freeze({
  debandThreshold: Object.freeze({ min: 0, max: 64, defaultValue: 16 }),
  sampleRadiusPx: Object.freeze({ min: 4, max: 32, defaultValue: 14 }),
  detailProtectPct: Object.freeze({ min: 0, max: 100, defaultValue: 72 }),
  ditherStrengthPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  chromaEdgeRepairPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
  mixPct: Object.freeze({ min: 0, max: 100, defaultValue: 0 }),
});

export const VIDEO_DEBANDING_DITHER_MODES: readonly VideoDebandingDitherMode[] = Object.freeze([
  'sky-gradient-deband',
  'shadow-8bit-rescue',
  'chroma-420-upsample',
  'master-10bit-dither',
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

function clampCoord(value: number, limit: number): number {
  if (value <= 0) return 0;
  if (value >= limit) return limit;
  return value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Deterministic 32-bit integer spatial hash in [0, 1).
 * Zero Math.random() calls; reproducible across platforms and runs.
 */
function deterministicSpatialHash(x: number, y: number, salt: number): number {
  let h = (Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1442695041, 2246822519) ^ Math.imul(salt + 1, 3266489917)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * Deterministic interleaved-gradient / blue-noise inspired triangular PDF dither in [-1, 1].
 * Uses high-frequency spatial phase difference (Jimenez interleaved gradient noise + rotated
 * spatial hash) so adjacent pixels carry anti-correlated quantization error without low-frequency clumping.
 */
function deterministicBlueNoiseTriangular(x: number, y: number, channelSalt: number): number {
  const ignRaw = Math.sin(x * 0.06711056 + y * 0.00583715 + channelSalt * 1.61803399) * 43758.5453123;
  const u1 = ignRaw - Math.floor(ignRaw);
  const u2 = deterministicSpatialHash(x + channelSalt * 17, y - channelSalt * 13, 0x9e37 + channelSalt);
  // Triangular probability density function (TPDF) in [-1, 1] with zero mean
  return u1 - u2;
}

export function normalizeVideoDebandingDitherMode(value: unknown): VideoDebandingDitherMode {
  switch (value) {
    case 'sky-gradient-deband':
    case 'shadow-8bit-rescue':
    case 'chroma-420-upsample':
    case 'master-10bit-dither':
      return value;
    default:
      return 'sky-gradient-deband';
  }
}

export function getVideoDebandingDitherModeLabel(mode: VideoDebandingDitherMode): string {
  switch (mode) {
    case 'sky-gradient-deband':
      return 'Sky Gradient Deband';
    case 'shadow-8bit-rescue':
      return 'Shadow 8-Bit Rescue';
    case 'chroma-420-upsample':
      return '4:2:0 Chroma Upsample';
    case 'master-10bit-dither':
      return 'Master 10-Bit Dither';
    default:
      return 'Sky Gradient Deband';
  }
}

export function createBypassVideoDebandingDitherConfig(): VideoDebandingDitherConfig {
  return Object.freeze({
    enabled: false,
    mode: 'sky-gradient-deband',
    debandThreshold: VIDEO_DEBANDING_DITHER_BOUNDS.debandThreshold.defaultValue,
    sampleRadiusPx: VIDEO_DEBANDING_DITHER_BOUNDS.sampleRadiusPx.defaultValue,
    detailProtectPct: VIDEO_DEBANDING_DITHER_BOUNDS.detailProtectPct.defaultValue,
    ditherStrengthPct: VIDEO_DEBANDING_DITHER_BOUNDS.ditherStrengthPct.defaultValue,
    chromaEdgeRepairPct: VIDEO_DEBANDING_DITHER_BOUNDS.chromaEdgeRepairPct.defaultValue,
    mixPct: VIDEO_DEBANDING_DITHER_BOUNDS.mixPct.defaultValue,
  });
}

export function sanitizeVideoDebandingDitherConfig(
  input?: Partial<VideoDebandingDitherConfig> | null,
): VideoDebandingDitherConfig {
  const bypass = createBypassVideoDebandingDitherConfig();
  if (!input || typeof input !== 'object') {
    return bypass;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoDebandingDitherMode(input.mode),
    debandThreshold: roundTo(
      clampFinite(
        input.debandThreshold,
        VIDEO_DEBANDING_DITHER_BOUNDS.debandThreshold.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.debandThreshold.max,
        bypass.debandThreshold,
      ),
      1,
    ),
    sampleRadiusPx: Math.round(
      clampFinite(
        input.sampleRadiusPx,
        VIDEO_DEBANDING_DITHER_BOUNDS.sampleRadiusPx.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.sampleRadiusPx.max,
        bypass.sampleRadiusPx,
      ),
    ),
    detailProtectPct: roundTo(
      clampFinite(
        input.detailProtectPct,
        VIDEO_DEBANDING_DITHER_BOUNDS.detailProtectPct.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.detailProtectPct.max,
        bypass.detailProtectPct,
      ),
      1,
    ),
    ditherStrengthPct: roundTo(
      clampFinite(
        input.ditherStrengthPct,
        VIDEO_DEBANDING_DITHER_BOUNDS.ditherStrengthPct.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.ditherStrengthPct.max,
        bypass.ditherStrengthPct,
      ),
      1,
    ),
    chromaEdgeRepairPct: roundTo(
      clampFinite(
        input.chromaEdgeRepairPct,
        VIDEO_DEBANDING_DITHER_BOUNDS.chromaEdgeRepairPct.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.chromaEdgeRepairPct.max,
        bypass.chromaEdgeRepairPct,
      ),
      1,
    ),
    mixPct: roundTo(
      clampFinite(
        input.mixPct,
        VIDEO_DEBANDING_DITHER_BOUNDS.mixPct.min,
        VIDEO_DEBANDING_DITHER_BOUNDS.mixPct.max,
        bypass.mixPct,
      ),
      1,
    ),
  });
}

export function isVideoDebandingDitherBypassed(
  input?: Partial<VideoDebandingDitherConfig> | null,
): boolean {
  const cfg = sanitizeVideoDebandingDitherConfig(input);
  if (!cfg.enabled || cfg.mixPct <= 0) {
    return true;
  }
  return (
    cfg.debandThreshold <= 0 &&
    cfg.ditherStrengthPct <= 0 &&
    cfg.chromaEdgeRepairPct <= 0
  );
}

function freezePreset(preset: VideoDebandingDitherPreset): VideoDebandingDitherPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoDebandingDitherConfig(preset.config),
  });
}

export const VIDEO_DEBANDING_DITHER_PRESETS: readonly VideoDebandingDitherPreset[] = Object.freeze([
  freezePreset({
    id: 'sky-gradient-smooth',
    label: 'Sky Gradient Smooth',
    description:
      'Eliminates 8-bit contour steps across blue skies, sunsets, and studio backdrops using wide 18px edge-guarded sampling with fine blue-noise triangular dither.',
    config: {
      enabled: true,
      mode: 'sky-gradient-deband',
      debandThreshold: 22,
      sampleRadiusPx: 18,
      detailProtectPct: 78,
      ditherStrengthPct: 32,
      chromaEdgeRepairPct: 24,
      mixPct: 100,
    },
  }),
  freezePreset({
    id: 'dark-shadow-deband',
    label: 'Dark Shadow 8-Bit Rescue',
    description:
      'Rescues macroblocked H.264/HEVC shadows and low-light walls by focusing deband smoothing into dark luma zones while shielding midtone skin and subject detail.',
    config: {
      enabled: true,
      mode: 'shadow-8bit-rescue',
      debandThreshold: 30,
      sampleRadiusPx: 22,
      detailProtectPct: 82,
      ditherStrengthPct: 44,
      chromaEdgeRepairPct: 35,
      mixPct: 95,
    },
  }),
  freezePreset({
    id: 'chroma-420-edge-clean',
    label: '4:2:0 Chroma Edge Clean',
    description:
      'Repairs jagged 4:2:0 red/blue chroma stair-stepping along high-contrast luma edges, text graphics, and neon signage while keeping luma edges tack-sharp.',
    config: {
      enabled: true,
      mode: 'chroma-420-upsample',
      debandThreshold: 14,
      sampleRadiusPx: 10,
      detailProtectPct: 88,
      ditherStrengthPct: 18,
      chromaEdgeRepairPct: 84,
      mixPct: 92,
    },
  }),
  freezePreset({
    id: 'cinema-10bit-dither',
    label: 'Cinema 10-Bit Master Dither',
    description:
      'Applies balanced full-range gradient debanding and calibrated 10-bit-equivalent triangular blue-noise dither for banding-free graded master exports.',
    config: {
      enabled: true,
      mode: 'master-10bit-dither',
      debandThreshold: 18,
      sampleRadiusPx: 16,
      detailProtectPct: 76,
      ditherStrengthPct: 58,
      chromaEdgeRepairPct: 42,
      mixPct: 96,
    },
  }),
]);

export const VIDEO_DEBANDING_DITHER_PRESET_MAP: ReadonlyMap<
  VideoDebandingDitherPresetId,
  VideoDebandingDitherPreset
> = new Map(VIDEO_DEBANDING_DITHER_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoDebandingDitherPresetById(
  presetId: string | null | undefined,
): VideoDebandingDitherPreset | null {
  if (typeof presetId !== 'string') return null;
  switch (presetId) {
    case 'sky-gradient-smooth':
    case 'dark-shadow-deband':
    case 'chroma-420-edge-clean':
    case 'cinema-10bit-dither':
      return VIDEO_DEBANDING_DITHER_PRESET_MAP.get(presetId) ?? null;
    default:
      return null;
  }
}

interface ModeProfile {
  readonly debandWeight: number;
  readonly shadowBias: number;
  readonly highlightBias: number;
  readonly chromaWeight: number;
  readonly ditherScale: number;
}

function resolveModeProfile(mode: VideoDebandingDitherMode): ModeProfile {
  switch (mode) {
    case 'sky-gradient-deband':
      return {
        debandWeight: 1.0,
        shadowBias: 0.72,
        highlightBias: 1.15,
        chromaWeight: 0.65,
        ditherScale: 0.85,
      };
    case 'shadow-8bit-rescue':
      return {
        debandWeight: 1.12,
        shadowBias: 1.35,
        highlightBias: 0.45,
        chromaWeight: 0.75,
        ditherScale: 1.0,
      };
    case 'chroma-420-upsample':
      return {
        debandWeight: 0.55,
        shadowBias: 0.9,
        highlightBias: 0.9,
        chromaWeight: 1.25,
        ditherScale: 0.6,
      };
    case 'master-10bit-dither':
      return {
        debandWeight: 0.95,
        shadowBias: 1.0,
        highlightBias: 1.0,
        chromaWeight: 0.9,
        ditherScale: 1.25,
      };
    default:
      return {
        debandWeight: 1.0,
        shadowBias: 0.72,
        highlightBias: 1.15,
        chromaWeight: 0.65,
        ditherScale: 0.85,
      };
  }
}

function rgbToYCbCr(r: number, g: number, b: number): { y: number; cb: number; cr: number } {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cb = (b - y) / 1.8556;
  const cr = (r - y) / 1.5748;
  return { y, cb, cr };
}

function yCbCrToRgb(y: number, cb: number, cr: number): { r: number; g: number; b: number } {
  const r = y + 1.5748 * cr;
  const b = y + 1.8556 * cb;
  const g = y - 0.187324 * cb - 0.468124 * cr;
  return { r, g, b };
}

/**
 * Pure, non-mutating RGBA processor for 10-bit gradient debanding,
 * deterministic blue-noise triangular dither, and 4:2:0 chroma edge repair.
 *
 * - Exact bit-identical copy when bypassed (`!enabled || mixPct <= 0`)
 * - Preserves alpha channel verbatim
 * - Zero Math.random() calls; 100% deterministic
 */
export function processVideoDebandingDitherRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoDebandingDitherConfig> | null,
): Uint8ClampedArray {
  const safeWidth = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeHeight = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const expectedLength = safeWidth * safeHeight * 4;
  const out = new Uint8ClampedArray(rgba);

  if (safeWidth === 0 || safeHeight === 0 || rgba.length < expectedLength) {
    return out;
  }

  const cfg = sanitizeVideoDebandingDitherConfig(inputConfig);
  if (isVideoDebandingDitherBypassed(cfg)) {
    return out;
  }

  const profile = resolveModeProfile(cfg.mode);
  const mixNorm = clampUnit(cfg.mixPct / 100);
  const detailProtectNorm = clampUnit(cfg.detailProtectPct / 100);
  const ditherNorm = clampUnit(cfg.ditherStrengthPct / 100);
  const chromaRepairNorm = clampUnit(cfg.chromaEdgeRepairPct / 100);
  const threshold = cfg.debandThreshold;
  const radius = cfg.sampleRadiusPx;
  const maxX = safeWidth - 1;
  const maxY = safeHeight - 1;

  // Precompute luma plane for fast edge-preserving gradient & chroma-edge analysis
  const pixelCount = safeWidth * safeHeight;
  const lumaPlane = new Float32Array(pixelCount);
  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    lumaPlane[p] = rec709Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
  }

  // Max triangular dither amplitude in 8-bit units (up to ~3.2 LSB at 100% in master-10bit-dither)
  const ditherAmplitude = ditherNorm * 2.6 * profile.ditherScale;

  for (let y = 0; y < safeHeight; y += 1) {
    const rowOffset = y * safeWidth;
    const yUp = clampCoord(y - 1, maxY);
    const yDown = clampCoord(y + 1, maxY);

    for (let x = 0; x < safeWidth; x += 1) {
      const pIdx = rowOffset + x;
      const rgbaIdx = pIdx * 4;
      const srcR = rgba[rgbaIdx];
      const srcG = rgba[rgbaIdx + 1];
      const srcB = rgba[rgbaIdx + 2];
      const srcA = rgba[rgbaIdx + 3];
      const srcY = lumaPlane[pIdx];

      const xLeft = clampCoord(x - 1, maxX);
      const xRight = clampCoord(x + 1, maxX);

      // Local luma gradient magnitude (Sobel-like 4-neighbor edge energy)
      const gx = Math.abs(lumaPlane[rowOffset + xRight] - lumaPlane[rowOffset + xLeft]);
      const gy = Math.abs(lumaPlane[yDown * safeWidth + x] - lumaPlane[yUp * safeWidth + x]);
      const localEdge = (gx + gy) * 0.5;

      // Edge-protection factor: 1.0 in flat gradients, approaches 0.0 on crisp detail edges
      const edgeCutoff = Math.max(2.0, (1 - detailProtectNorm * 0.85) * Math.max(8, threshold * 1.15));
      const flatGradientGuard = clampUnit(1 - localEdge / edgeCutoff);

      // Mode tonal weighting (e.g., shadow-8bit-rescue weights dark tones higher; sky-gradient weights bright gradients)
      const lumaUnit = clampUnit(srcY / 255);
      const tonalWeight =
        profile.shadowBias * (1 - lumaUnit) + profile.highlightBias * lumaUnit;

      let workR = srcR;
      let workG = srcG;
      let workB = srcB;

      // 1. Edge-guarded rotated 4-tap deterministic stochastic gradient debanding
      if (threshold > 0 && flatGradientGuard > 0.02) {
        const hDist = deterministicSpatialHash(x, y, 11);
        const hAngle = deterministicSpatialHash(x, y, 29);
        const tapDist = Math.max(1, Math.round(1 + hDist * (radius - 1)));
        const angle = hAngle * Math.PI * 0.5;
        const dx = Math.round(Math.cos(angle) * tapDist);
        const dy = Math.round(Math.sin(angle) * tapDist);

        // 4 symmetric rotated offsets: (+dx, +dy), (-dx, -dy), (-dy, +dx), (+dy, -dx)
        const sx0 = clampCoord(x + dx, maxX);
        const sy0 = clampCoord(y + dy, maxY);
        const sx1 = clampCoord(x - dx, maxX);
        const sy1 = clampCoord(y - dy, maxY);
        const sx2 = clampCoord(x - dy, maxX);
        const sy2 = clampCoord(y + dx, maxY);
        const sx3 = clampCoord(x + dy, maxX);
        const sy3 = clampCoord(y - dx, maxY);

        const i0 = (sy0 * safeWidth + sx0) * 4;
        const i1 = (sy1 * safeWidth + sx1) * 4;
        const i2 = (sy2 * safeWidth + sx2) * 4;
        const i3 = (sy3 * safeWidth + sx3) * 4;

        const avgR = (rgba[i0] + rgba[i1] + rgba[i2] + rgba[i3]) * 0.25;
        const avgG = (rgba[i0 + 1] + rgba[i1 + 1] + rgba[i2 + 1] + rgba[i3 + 1]) * 0.25;
        const avgB = (rgba[i0 + 2] + rgba[i1 + 2] + rgba[i2 + 2] + rgba[i3 + 2]) * 0.25;

        const maxTapDiff = Math.max(
          Math.abs(rgba[i0] - srcR),
          Math.abs(rgba[i1] - srcR),
          Math.abs(rgba[i2] - srcR),
          Math.abs(rgba[i3] - srcR),
          Math.abs(rgba[i0 + 1] - srcG),
          Math.abs(rgba[i1 + 1] - srcG),
          Math.abs(rgba[i2 + 1] - srcG),
          Math.abs(rgba[i3 + 1] - srcG),
          Math.abs(rgba[i0 + 2] - srcB),
          Math.abs(rgba[i1 + 2] - srcB),
          Math.abs(rgba[i2 + 2] - srcB),
          Math.abs(rgba[i3 + 2] - srcB),
        );

        const avgDiff = Math.max(
          Math.abs(avgR - srcR),
          Math.abs(avgG - srcG),
          Math.abs(avgB - srcB),
        );

        // Smooth transition when local contrast stays within debandThreshold
        if (avgDiff <= threshold && maxTapDiff <= threshold * 1.85) {
          const thresholdFalloff = clampUnit(1 - avgDiff / Math.max(1, threshold));
          const debandAlpha = clampUnit(
            flatGradientGuard * thresholdFalloff * profile.debandWeight * tonalWeight,
          );
          workR = srcR + (avgR - srcR) * debandAlpha;
          workG = srcG + (avgG - srcG) * debandAlpha;
          workB = srcB + (avgB - srcB) * debandAlpha;
        }
      }

      // 2. 4:2:0 Chroma Stair-Step Edge Repair (luma-guided YCbCr chroma reconstruction)
      if (chromaRepairNorm > 0) {
        const centerYcc = rgbToYCbCr(workR, workG, workB);
        const iLeft = (rowOffset + xLeft) * 4;
        const iRight = (rowOffset + xRight) * 4;
        const iUp = (yUp * safeWidth + x) * 4;
        const iDown = (yDown * safeWidth + x) * 4;

        const leftYcc = rgbToYCbCr(rgba[iLeft], rgba[iLeft + 1], rgba[iLeft + 2]);
        const rightYcc = rgbToYCbCr(rgba[iRight], rgba[iRight + 1], rgba[iRight + 2]);
        const upYcc = rgbToYCbCr(rgba[iUp], rgba[iUp + 1], rgba[iUp + 2]);
        const downYcc = rgbToYCbCr(rgba[iDown], rgba[iDown + 1], rgba[iDown + 2]);

        // Weight each neighbor inversely by luma difference so chroma does not bleed across unrelated boundaries,
        // while repairing 2x2 subsampled stair-steps along matching luma contours
        const sigmaY = 18 + (1 - detailProtectNorm) * 28;
        const wL = 1 / (1 + Math.abs(leftYcc.y - centerYcc.y) / sigmaY);
        const wR = 1 / (1 + Math.abs(rightYcc.y - centerYcc.y) / sigmaY);
        const wU = 1 / (1 + Math.abs(upYcc.y - centerYcc.y) / sigmaY);
        const wD = 1 / (1 + Math.abs(downYcc.y - centerYcc.y) / sigmaY);
        const wSum = 1 + wL + wR + wU + wD;

        const smoothCb =
          (centerYcc.cb + wL * leftYcc.cb + wR * rightYcc.cb + wU * upYcc.cb + wD * downYcc.cb) /
          wSum;
        const smoothCr =
          (centerYcc.cr + wL * leftYcc.cr + wR * rightYcc.cr + wU * upYcc.cr + wD * downYcc.cr) /
          wSum;

        const chromaBlend = clampUnit(chromaRepairNorm * profile.chromaWeight);
        const nextCb = centerYcc.cb + (smoothCb - centerYcc.cb) * chromaBlend;
        const nextCr = centerYcc.cr + (smoothCr - centerYcc.cr) * chromaBlend;
        const repaired = yCbCrToRgb(centerYcc.y, nextCb, nextCr);
        workR = repaired.r;
        workG = repaired.g;
        workB = repaired.b;
      }

      // 3. Deterministic interleaved-gradient / blue-noise triangular dither
      if (ditherAmplitude > 0) {
        // Reduce dither slightly on ultra-sharp edges when detailProtectPct is high
        const ditherMask = 0.35 + 0.65 * flatGradientGuard;
        const dR = deterministicBlueNoiseTriangular(x, y, 1) * ditherAmplitude * ditherMask;
        const dG = deterministicBlueNoiseTriangular(x, y, 2) * ditherAmplitude * ditherMask;
        const dB = deterministicBlueNoiseTriangular(x, y, 3) * ditherAmplitude * ditherMask;
        workR += dR;
        workG += dG;
        workB += dB;
      }

      // 4. Parallel dry/wet mix & verbatim alpha preservation
      out[rgbaIdx] = clampByte(srcR + (workR - srcR) * mixNorm);
      out[rgbaIdx + 1] = clampByte(srcG + (workG - srcG) * mixNorm);
      out[rgbaIdx + 2] = clampByte(srcB + (workB - srcB) * mixNorm);
      out[rgbaIdx + 3] = srcA;
    }
  }

  return out;
}

/**
 * Deterministic telemetry analyzer comparing input and processed RGBA frames.
 */
export function analyzeVideoDebandingDitherTelemetry(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inputConfig?: Partial<VideoDebandingDitherConfig> | null,
): VideoDebandingDitherTelemetry {
  const safeWidth = Math.max(0, Math.floor(Number.isFinite(width) ? width : 0));
  const safeHeight = Math.max(0, Math.floor(Number.isFinite(height) ? height : 0));
  const pixelCount = safeWidth * safeHeight;
  const cfg = sanitizeVideoDebandingDitherConfig(inputConfig);
  const bypassed = isVideoDebandingDitherBypassed(cfg);

  if (pixelCount === 0 || rgba.length < pixelCount * 4) {
    return Object.freeze({
      isBypassed: bypassed,
      mode: cfg.mode,
      pixelCount: 0,
      bandingZoneCoveragePct: 0,
      repairedGradientPct: 0,
      edgeDetailPreservedPct: 100,
      meanLumaBefore: 0,
      meanLumaAfter: 0,
      chromaEdgeSmoothDelta: 0,
      ditherRmsAmplitude: 0,
      effectiveMixPct: bypassed ? 0 : cfg.mixPct,
    });
  }

  const processed = processVideoDebandingDitherRgba(rgba, safeWidth, safeHeight, cfg);
  let sumLumaBefore = 0;
  let sumLumaAfter = 0;
  let bandingZonePixels = 0;
  let repairedGradientPixels = 0;
  let edgePixels = 0;
  let edgePreservedPixels = 0;
  let chromaDeltaSum = 0;
  let ditherSqSum = 0;

  const maxX = safeWidth - 1;
  const maxY = safeHeight - 1;

  for (let y = 0; y < safeHeight; y += 1) {
    const row = y * safeWidth;
    const yDown = clampCoord(y + 1, maxY);
    for (let x = 0; x < safeWidth; x += 1) {
      const idx = (row + x) * 4;
      const xRight = clampCoord(x + 1, maxX);
      const rIdx = (row + xRight) * 4;
      const dIdx = (yDown * safeWidth + x) * 4;

      const yBefore = rec709Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const yAfter = rec709Luma(processed[idx], processed[idx + 1], processed[idx + 2]);
      sumLumaBefore += yBefore;
      sumLumaAfter += yAfter;

      const yRight = rec709Luma(rgba[rIdx], rgba[rIdx + 1], rgba[rIdx + 2]);
      const yDownLuma = rec709Luma(rgba[dIdx], rgba[dIdx + 1], rgba[dIdx + 2]);
      const localGrad = Math.max(Math.abs(yRight - yBefore), Math.abs(yDownLuma - yBefore));

      const isFlatOrBanding = localGrad > 0 && localGrad <= Math.max(8, cfg.debandThreshold);
      if (isFlatOrBanding) {
        bandingZonePixels += 1;
      }

      const rgbDelta =
        (Math.abs(processed[idx] - rgba[idx]) +
          Math.abs(processed[idx + 1] - rgba[idx + 1]) +
          Math.abs(processed[idx + 2] - rgba[idx + 2])) /
        3;

      if (rgbDelta > 0.25 && localGrad <= Math.max(12, cfg.debandThreshold)) {
        repairedGradientPixels += 1;
      }

      if (localGrad >= 24) {
        edgePixels += 1;
        if (Math.abs(yAfter - yBefore) <= 4.5) {
          edgePreservedPixels += 1;
        }
      }

      const yccBefore = rgbToYCbCr(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
      const yccAfter = rgbToYCbCr(processed[idx], processed[idx + 1], processed[idx + 2]);
      chromaDeltaSum += Math.abs(yccAfter.cb - yccBefore.cb) + Math.abs(yccAfter.cr - yccBefore.cr);

      const lumaDiff = yAfter - yBefore;
      ditherSqSum += lumaDiff * lumaDiff;
    }
  }

  return Object.freeze({
    isBypassed: bypassed,
    mode: cfg.mode,
    pixelCount,
    bandingZoneCoveragePct: roundTo((bandingZonePixels / pixelCount) * 100, 2),
    repairedGradientPct: roundTo((repairedGradientPixels / pixelCount) * 100, 2),
    edgeDetailPreservedPct:
      edgePixels > 0 ? roundTo((edgePreservedPixels / edgePixels) * 100, 2) : 100,
    meanLumaBefore: roundTo(sumLumaBefore / pixelCount, 2),
    meanLumaAfter: roundTo(sumLumaAfter / pixelCount, 2),
    chromaEdgeSmoothDelta: roundTo(chromaDeltaSum / pixelCount, 3),
    ditherRmsAmplitude: roundTo(Math.sqrt(ditherSqSum / pixelCount), 3),
    effectiveMixPct: bypassed ? 0 : cfg.mixPct,
  });
}

/**
 * Builds a deterministic, injection-safe FFmpeg filtergraph using `deband`, `gradfun`,
 * and `noise` (or `'null'` when bypassed).
 */
export function buildVideoDebandingDitherFiltergraph(
  inputConfig?: Partial<VideoDebandingDitherConfig> | null,
): string {
  const cfg = sanitizeVideoDebandingDitherConfig(inputConfig);
  if (isVideoDebandingDitherBypassed(cfg)) {
    return 'null';
  }

  const profile = resolveModeProfile(cfg.mode);
  const mixNorm = clampUnit(cfg.mixPct / 100);
  const stages: string[] = [];

  // Deband / gradfun stage
  if (cfg.debandThreshold > 0) {
    const thrNorm = roundTo(
      clampFinite(
        (cfg.debandThreshold / 255) * profile.debandWeight * (0.45 + 0.55 * mixNorm),
        0.004,
        0.25,
        0.04,
      ),
      4,
    );
    const rangePx = Math.round(clampFinite(cfg.sampleRadiusPx, 4, 32, 14));
    const blurFlag = cfg.detailProtectPct >= 75 ? 1 : 0;

    if (cfg.mode === 'shadow-8bit-rescue') {
      const strength = roundTo(
        clampFinite(1.2 + (cfg.debandThreshold / 64) * 12 * mixNorm, 1.2, 24, 4.0),
        2,
      );
      const gradRadius = Math.max(4, Math.min(32, Math.round(rangePx / 2) * 2));
      stages.push(`gradfun=strength=${strength.toFixed(2)}:radius=${gradRadius}`);
    }

    stages.push(
      `deband=1thr=${thrNorm.toFixed(4)}:2thr=${thrNorm.toFixed(4)}:3thr=${thrNorm.toFixed(4)}:range=${rangePx}:blur=${blurFlag}`,
    );
  }

  // 4:2:0 chroma edge repair stage via chroma-only deband threshold boost
  if (cfg.chromaEdgeRepairPct > 0) {
    const chromaThr = roundTo(
      clampFinite(
        (cfg.chromaEdgeRepairPct / 100) * 0.08 * profile.chromaWeight * mixNorm,
        0.005,
        0.15,
        0.03,
      ),
      4,
    );
    stages.push(`deband=1thr=0.0030:2thr=${chromaThr.toFixed(4)}:3thr=${chromaThr.toFixed(4)}:range=8:blur=1`);
  }

  // Triangular dither stage via deterministic FFmpeg noise
  if (cfg.ditherStrengthPct > 0) {
    const alls = Math.max(
      1,
      Math.min(
        12,
        Math.round((cfg.ditherStrengthPct / 100) * 6 * profile.ditherScale * mixNorm),
      ),
    );
    stages.push(`noise=alls=${alls}:allf=t+u`);
  }

  return stages.length > 0 ? stages.join(',') : 'null';
}

/**
 * Concise human-readable status summary for UI readouts and aria-live announcements.
 */
export function summarizeVideoDebandingDitherConfig(
  inputConfig?: Partial<VideoDebandingDitherConfig> | null,
): string {
  const cfg = sanitizeVideoDebandingDitherConfig(inputConfig);
  if (isVideoDebandingDitherBypassed(cfg)) {
    return 'Bypass (native 8-bit)';
  }

  return `${getVideoDebandingDitherModeLabel(cfg.mode)} · Thr ${Math.round(cfg.debandThreshold)} · Rad ${cfg.sampleRadiusPx}px · Dither ${Math.round(cfg.ditherStrengthPct)}% · Chroma ${Math.round(cfg.chromaEdgeRepairPct)}% · Mix ${Math.round(cfg.mixPct)}%`;
}

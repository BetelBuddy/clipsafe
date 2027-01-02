/**
 * Pro-NLE Phase 88: Pure Zero-Dependency Video Shadow/Highlight Recovery,
 * Local Tone Compression & Midtone Contrast Engine.
 *
 * Design invariants:
 * - Zero external dependencies, zero regexes, zero dynamic plain-object indexing.
 * - Deeply frozen (`Object.freeze`) configs, presets, and telemetry records.
 * - Switch-validated operating modes & prototype-safe `ReadonlyMap` preset lookup.
 * - Strict `Number.isFinite` clamping on all numeric inputs.
 * - Smooth C1 Hermite shadow & highlight luma masks based on `shadowPivot` / `highlightPivot`,
 *   Rec.709 luminance-preserving gain scaling modulated by `colorPreserve`,
 *   smooth S-curve midtone contrast shaping, and verbatim Alpha preservation.
 * - Non-mutating RGBA `Uint8ClampedArray` processing with exact bit-identical bypass
 *   when disabled or `mix <= 0`.
 */

export type VideoShadowHighlightRecoveryMode =
  | 'shadow-lift-rescue'
  | 'highlight-rolloff-protect'
  | 'hdr-local-tone-compress'
  | 'backlit-subject-balance';

export type VideoShadowHighlightRecoveryPresetId =
  | 'backlit-interview-rescue'
  | 'bright-sky-highlight-save'
  | 'cinematic-local-dynamic-range'
  | 'subtle-midtone-punch';

export interface VideoShadowHighlightRecoveryConfig {
  readonly enabled: boolean;
  readonly mode: VideoShadowHighlightRecoveryMode;
  /** Shadow lift / crush (-100..100, neutral 0). Positive lifts shadows. */
  readonly shadows: number;
  /** Highlight recovery / boost (-100..100, neutral 0). Negative recovers bright highlights. */
  readonly highlights: number;
  /** S-curve midtone contrast (-50..50, neutral 0). */
  readonly midtoneContrast: number;
  /** Shadow zone upper luminance cutoff percentage (15..55%, default 35). */
  readonly shadowPivot: number;
  /** Highlight zone lower luminance cutoff percentage (55..90%, default 72). */
  readonly highlightPivot: number;
  /** Luminance-ratio chroma preservation percentage (0..100%, default 75). */
  readonly colorPreserve: number;
  /** Dry/wet blend percentage (0..100%). */
  readonly mix: number;
}

export interface VideoShadowHighlightRecoveryPreset {
  readonly id: VideoShadowHighlightRecoveryPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoShadowHighlightRecoveryConfig;
}

export interface VideoShadowHighlightRecoveryTelemetry {
  /** Percentage of pixels in the shadow zone (luma <= shadowPivot, 0..100%). */
  readonly shadowZonePct: number;
  /** Percentage of pixels in the highlight zone (luma >= highlightPivot, 0..100%). */
  readonly highlightZonePct: number;
  /** Percentage of pixels near clipped black (luma <= 4/255, 0..100%). */
  readonly clippedBlackPct: number;
  /** Percentage of pixels near clipped white (luma >= 251/255, 0..100%). */
  readonly clippedWhitePct: number;
  /** Mean Rec.709 luminance delta (processed - source) in 0..255 luma units. */
  readonly meanLuminanceDelta: number;
  /** Dynamic range spread (max - min Rec.709 luminance in processed frame, 0..255). */
  readonly dynamicRangeSpread: number;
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

function rec709Luma01(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function hermiteSmooth(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function normalizeVideoShadowHighlightRecoveryMode(
  mode: unknown,
): VideoShadowHighlightRecoveryMode {
  switch (mode) {
    case 'shadow-lift-rescue':
    case 'highlight-rolloff-protect':
    case 'hdr-local-tone-compress':
    case 'backlit-subject-balance':
      return mode;
    default:
      return 'backlit-subject-balance';
  }
}

export function getVideoShadowHighlightRecoveryModeLabel(
  mode: VideoShadowHighlightRecoveryMode,
): string {
  switch (mode) {
    case 'shadow-lift-rescue':
      return 'Shadow Lift Rescue';
    case 'highlight-rolloff-protect':
      return 'Highlight Rolloff Protect';
    case 'hdr-local-tone-compress':
      return 'HDR Local Tone Compress';
    case 'backlit-subject-balance':
      return 'Backlit Subject Balance';
    default:
      return 'Backlit Subject Balance';
  }
}

export const DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG: VideoShadowHighlightRecoveryConfig =
  Object.freeze({
    enabled: false,
    mode: 'backlit-subject-balance',
    shadows: 0,
    highlights: 0,
    midtoneContrast: 0,
    shadowPivot: 35,
    highlightPivot: 72,
    colorPreserve: 75,
    mix: 0,
  });

export function createBypassVideoShadowHighlightRecoveryConfig(): VideoShadowHighlightRecoveryConfig {
  return DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG;
}

export function sanitizeVideoShadowHighlightRecoveryConfig(
  input?: Partial<VideoShadowHighlightRecoveryConfig> | null,
): VideoShadowHighlightRecoveryConfig {
  if (!input || typeof input !== 'object') {
    return DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG;
  }

  return Object.freeze({
    enabled: Boolean(input.enabled),
    mode: normalizeVideoShadowHighlightRecoveryMode(input.mode),
    shadows: roundTo(clampFinite(input.shadows, 0, -100, 100), 1),
    highlights: roundTo(clampFinite(input.highlights, 0, -100, 100), 1),
    midtoneContrast: roundTo(clampFinite(input.midtoneContrast, 0, -50, 50), 1),
    shadowPivot: roundTo(clampFinite(input.shadowPivot, 35, 15, 55), 1),
    highlightPivot: roundTo(clampFinite(input.highlightPivot, 72, 55, 90), 1),
    colorPreserve: roundTo(clampFinite(input.colorPreserve, 75, 0, 100), 1),
    mix: roundTo(clampFinite(input.mix, 0, 0, 100), 1),
  });
}

function freezePreset(
  preset: VideoShadowHighlightRecoveryPreset,
): VideoShadowHighlightRecoveryPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeVideoShadowHighlightRecoveryConfig(preset.config),
  });
}

export const VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS: readonly VideoShadowHighlightRecoveryPreset[] =
  Object.freeze([
    freezePreset({
      id: 'backlit-interview-rescue',
      label: 'Backlit Interview Rescue',
      description:
        'Lifts underexposed backlit faces while taming bright window highlights with natural skin chroma preservation.',
      config: {
        enabled: true,
        mode: 'backlit-subject-balance',
        shadows: 58,
        highlights: -42,
        midtoneContrast: 10,
        shadowPivot: 40,
        highlightPivot: 70,
        colorPreserve: 82,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'bright-sky-highlight-save',
      label: 'Bright Sky Highlight Save',
      description:
        'Smoothly compresses blown outdoor skies and specular peaks while keeping shadow depth intact.',
      config: {
        enabled: true,
        mode: 'highlight-rolloff-protect',
        shadows: 14,
        highlights: -68,
        midtoneContrast: 8,
        shadowPivot: 30,
        highlightPivot: 64,
        colorPreserve: 88,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'cinematic-local-dynamic-range',
      label: 'Cinematic Local Dynamic Range',
      description:
        'Balanced HDR-style local tone compression opening deep shadows and rolling off highlights with S-curve punch.',
      config: {
        enabled: true,
        mode: 'hdr-local-tone-compress',
        shadows: 42,
        highlights: -48,
        midtoneContrast: 22,
        shadowPivot: 36,
        highlightPivot: 68,
        colorPreserve: 76,
        mix: 88,
      },
    }),
    freezePreset({
      id: 'subtle-midtone-punch',
      label: 'Subtle Midtone Punch',
      description:
        'Gentle shadow anchor and crisp midtone S-curve micro-contrast for flat log or webcam footage.',
      config: {
        enabled: true,
        mode: 'shadow-lift-rescue',
        shadows: 24,
        highlights: -18,
        midtoneContrast: 26,
        shadowPivot: 32,
        highlightPivot: 76,
        colorPreserve: 80,
        mix: 80,
      },
    }),
  ]);

export const VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESET_MAP: ReadonlyMap<
  string,
  VideoShadowHighlightRecoveryPreset
> = new Map(VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS.map((preset) => [preset.id, preset]));

export function getVideoShadowHighlightRecoveryPresetById(
  id: unknown,
): VideoShadowHighlightRecoveryPreset | undefined {
  if (typeof id !== 'string') {
    return undefined;
  }
  return VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESET_MAP.get(id);
}

function getModeScales(mode: VideoShadowHighlightRecoveryMode): {
  readonly shadowScale: number;
  readonly highlightScale: number;
  readonly midScale: number;
} {
  switch (mode) {
    case 'shadow-lift-rescue':
      return { shadowScale: 1.15, highlightScale: 0.85, midScale: 0.95 };
    case 'highlight-rolloff-protect':
      return { shadowScale: 0.85, highlightScale: 1.18, midScale: 0.95 };
    case 'hdr-local-tone-compress':
      return { shadowScale: 1.08, highlightScale: 1.08, midScale: 1.12 };
    case 'backlit-subject-balance':
      return { shadowScale: 1.22, highlightScale: 1.1, midScale: 1.05 };
    default:
      return { shadowScale: 1, highlightScale: 1, midScale: 1 };
  }
}

function computeTargetLuma(
  y: number,
  config: VideoShadowHighlightRecoveryConfig,
  shadowScale: number,
  highlightScale: number,
  midScale: number,
): number {
  const sPivot = config.shadowPivot / 100;
  const hPivot = config.highlightPivot / 100;

  // Smooth C1 Hermite shadow mask: 1 at y=0, 0 at y>=sPivot
  const shadowMask = y >= sPivot ? 0 : hermiteSmooth(1 - y / Math.max(0.05, sPivot));

  // Smooth C1 Hermite highlight mask: 0 at y<=hPivot, 1 at y=1
  const highlightMask =
    y <= hPivot ? 0 : hermiteSmooth((y - hPivot) / Math.max(0.05, 1 - hPivot));

  // Smooth sine bell midtone mask peaking at y=0.5, 0 at extremes
  const midBell = Math.sin(Math.PI * y);

  const shadowNorm = (config.shadows / 100) * shadowScale;
  const shadowDelta =
    shadowNorm >= 0
      ? shadowMask * shadowNorm * 0.34 * (1 - y) * (0.2 + 0.8 * Math.pow(y + 0.01, 0.35))
      : shadowMask * shadowNorm * 0.32 * y;

  const highlightNorm = (config.highlights / 100) * highlightScale;
  const highlightDelta =
    highlightNorm <= 0
      ? highlightMask * highlightNorm * 0.35 * y
      : highlightMask * highlightNorm * 0.3 * (1 - y);

  // Smooth S-curve midtone contrast around 0.5 pivot:
  // positive midtoneContrast deepens lower midtones (<0.5) and lifts upper midtones (>0.5)
  const midNorm = (config.midtoneContrast / 50) * midScale;
  const midDelta = -midNorm * 0.14 * Math.sin(2 * Math.PI * y) * midBell;

  return clamp01(y + shadowDelta + highlightDelta + midDelta);
}

/**
 * Pure non-mutating RGBA shadow/highlight recovery, local tone compression,
 * and midtone contrast processor.
 * - Preserves alpha channel verbatim.
 * - Returns an exact bit-identical copy when `!enabled || mix <= 0` or all adjustments are 0.
 */
export function applyVideoShadowHighlightRecoveryToRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoShadowHighlightRecoveryConfig> | null,
): Uint8ClampedArray {
  const sanitized = sanitizeVideoShadowHighlightRecoveryConfig(config);
  const expectedLength =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height * 4
      : 0;

  if (
    expectedLength === 0 ||
    rgba.length < expectedLength ||
    !sanitized.enabled ||
    sanitized.mix <= 0 ||
    (sanitized.shadows === 0 &&
      sanitized.highlights === 0 &&
      sanitized.midtoneContrast === 0)
  ) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  if (rgba.length > expectedLength) {
    out.set(rgba.subarray(expectedLength), expectedLength);
  }

  const wet = sanitized.mix / 100;
  const dry = 1 - wet;
  const colorPreserve = sanitized.colorPreserve / 100;
  const additiveWeight = 1 - colorPreserve;
  const { shadowScale, highlightScale, midScale } = getModeScales(sanitized.mode);

  for (let idx = 0; idx < expectedLength; idx += 4) {
    const srcR = rgba[idx];
    const srcG = rgba[idx + 1];
    const srcB = rgba[idx + 2];
    const srcA = rgba[idx + 3];

    const rNorm = srcR / 255;
    const gNorm = srcG / 255;
    const bNorm = srcB / 255;
    const y = clamp01(0.2126 * rNorm + 0.7152 * gNorm + 0.0722 * bNorm);

    const yOut = computeTargetLuma(y, sanitized, shadowScale, highlightScale, midScale);
    const dy = yOut - y;

    // Additive luma shift (soft desaturation)
    const rAdd = clamp01(rNorm + dy);
    const gAdd = clamp01(gNorm + dy);
    const bAdd = clamp01(bNorm + dy);

    // Rec.709 luminance-ratio gain scaling (chroma preserving)
    let rRatio: number;
    let gRatio: number;
    let bRatio: number;
    if (y > 1e-4) {
      const gain = Math.min(4.0, yOut / y);
      rRatio = clamp01(rNorm * gain);
      gRatio = clamp01(gNorm * gain);
      bRatio = clamp01(bNorm * gain);
    } else {
      rRatio = yOut;
      gRatio = yOut;
      bRatio = yOut;
    }

    const rWet = rAdd * additiveWeight + rRatio * colorPreserve;
    const gWet = gAdd * additiveWeight + gRatio * colorPreserve;
    const bWet = bAdd * additiveWeight + bRatio * colorPreserve;

    out[idx] = clampByte((rNorm * dry + rWet * wet) * 255);
    out[idx + 1] = clampByte((gNorm * dry + gWet * wet) * 255);
    out[idx + 2] = clampByte((bNorm * dry + bWet * wet) * 255);
    out[idx + 3] = srcA;
  }

  return out;
}

/**
 * Pure deterministic telemetry analyzer comparing source and processed RGBA frames.
 */
export function analyzeVideoShadowHighlightRecoveryTelemetry(
  sourceRgba: Uint8ClampedArray,
  processedRgba: Uint8ClampedArray,
  width: number,
  height: number,
  config?: Partial<VideoShadowHighlightRecoveryConfig> | null,
): VideoShadowHighlightRecoveryTelemetry {
  const totalPixels =
    Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
      ? width * height
      : 0;
  const minBytes = Math.min(sourceRgba.length, processedRgba.length);

  if (totalPixels === 0 || minBytes < totalPixels * 4) {
    return Object.freeze({
      shadowZonePct: 0,
      highlightZonePct: 0,
      clippedBlackPct: 0,
      clippedWhitePct: 0,
      meanLuminanceDelta: 0,
      dynamicRangeSpread: 0,
    });
  }

  const sanitized = sanitizeVideoShadowHighlightRecoveryConfig(config);
  const sPivot = sanitized.shadowPivot / 100;
  const hPivot = sanitized.highlightPivot / 100;
  const blackThreshold = 4 / 255;
  const whiteThreshold = 251 / 255;

  let shadowPixels = 0;
  let highlightPixels = 0;
  let clippedBlackPixels = 0;
  let clippedWhitePixels = 0;
  let lumaDeltaSum = 0;
  let minProcLuma = 255;
  let maxProcLuma = 0;

  const byteLen = totalPixels * 4;
  for (let idx = 0; idx < byteLen; idx += 4) {
    const srcY = rec709Luma01(sourceRgba[idx], sourceRgba[idx + 1], sourceRgba[idx + 2]);
    const procY = rec709Luma01(
      processedRgba[idx],
      processedRgba[idx + 1],
      processedRgba[idx + 2],
    );

    if (procY <= sPivot) shadowPixels += 1;
    if (procY >= hPivot) highlightPixels += 1;
    if (procY <= blackThreshold) clippedBlackPixels += 1;
    if (procY >= whiteThreshold) clippedWhitePixels += 1;

    const procLuma255 = procY * 255;
    const srcLuma255 = srcY * 255;
    lumaDeltaSum += procLuma255 - srcLuma255;

    if (procLuma255 < minProcLuma) minProcLuma = procLuma255;
    if (procLuma255 > maxProcLuma) maxProcLuma = procLuma255;
  }

  return Object.freeze({
    shadowZonePct: roundTo((shadowPixels / totalPixels) * 100, 2),
    highlightZonePct: roundTo((highlightPixels / totalPixels) * 100, 2),
    clippedBlackPct: roundTo((clippedBlackPixels / totalPixels) * 100, 2),
    clippedWhitePct: roundTo((clippedWhitePixels / totalPixels) * 100, 2),
    meanLuminanceDelta: roundTo(lumaDeltaSum / totalPixels, 2),
    dynamicRangeSpread: roundTo(Math.max(0, maxProcLuma - minProcLuma), 2),
  });
}

/**
 * Deterministic FFmpeg video filtergraph builder using `curves` + `eq`
 * or returning `'null'` on bypass.
 */
export function buildVideoShadowHighlightRecoveryFiltergraph(
  config?: Partial<VideoShadowHighlightRecoveryConfig> | null,
): string {
  const sanitized = sanitizeVideoShadowHighlightRecoveryConfig(config);
  if (
    !sanitized.enabled ||
    sanitized.mix <= 0 ||
    (sanitized.shadows === 0 &&
      sanitized.highlights === 0 &&
      sanitized.midtoneContrast === 0)
  ) {
    return 'null';
  }

  const wet = sanitized.mix / 100;
  const { shadowScale, highlightScale, midScale } = getModeScales(sanitized.mode);

  // Sample 5-point monotonic master tone curve matching our C1 Hermite recovery response
  const knotInputs = [0, 0.25, 0.5, 0.75, 1] as const;
  const knotPairs: string[] = [];
  let prevOut = 0;

  for (let i = 0; i < knotInputs.length; i++) {
    const x = knotInputs[i];
    const target = computeTargetLuma(x, sanitized, shadowScale, highlightScale, midScale);
    const blended = clamp01(x * (1 - wet) + target * wet);
    const monotonic = i === 0 ? blended : Math.max(prevOut, blended);
    prevOut = monotonic;
    knotPairs.push(`${roundTo(x, 2)}/${roundTo(monotonic, 3)}`);
  }

  // Subtle saturation compensation derived from colorPreserve when lifting/recovering
  const satGain = roundTo(
    clampFinite(0.92 + (sanitized.colorPreserve / 100) * 0.14, 1, 0.85, 1.15),
    3,
  );
  const contrastGain = roundTo(
    clampFinite(1 + (sanitized.midtoneContrast / 50) * 0.12 * wet, 1, 0.85, 1.18),
    3,
  );

  return `curves=m='${knotPairs.join(' ')}',eq=contrast=${contrastGain}:saturation=${satGain}`;
}

function formatSignedPct(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded}`;
  return `${rounded}`;
}

export function summarizeVideoShadowHighlightRecoveryConfig(
  config?: Partial<VideoShadowHighlightRecoveryConfig> | null,
): string {
  const sanitized = sanitizeVideoShadowHighlightRecoveryConfig(config);
  if (!sanitized.enabled || sanitized.mix <= 0) {
    return 'Bypass (no shadow/highlight recovery)';
  }
  const modeLabel = getVideoShadowHighlightRecoveryModeLabel(sanitized.mode);
  return `${modeLabel} · Shadows ${formatSignedPct(sanitized.shadows)} / Highlights ${formatSignedPct(sanitized.highlights)} · Midtone ${formatSignedPct(sanitized.midtoneContrast)} · Mix ${Math.round(sanitized.mix)}%`;
}

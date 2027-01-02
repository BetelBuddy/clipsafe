/**
 * Pro-NLE Phase 96 — Pure Zero-Dep Video Temporal Frame-Trail, Optical Echo & Shutter-Angle Ghosting Engine
 *
 * Pure TypeScript, deterministic, deeply frozen, zero external dependencies, CodeQL-clean:
 * - Zero Math.random()
 * - Zero dynamic plain-object indexing
 * - Zero eval / Function / ReDoS regexes
 * - Switch-validated temporal modes & prototype-safe ReadonlyMap preset lookup
 * - Exact bit-identical non-mutating bypass & verbatim alpha channel preservation
 */

export type VideoTemporalTrailEchoMode =
  | 'shutter-ghosting'
  | 'light-trail-max'
  | 'chromatic-rgb-lag'
  | 'feedback-echo-decay';

export type VideoTemporalTrailEchoPresetId =
  | 'wong-kar-wai-360-shutter'
  | 'neon-light-trails'
  | 'rgb-prism-time-echo'
  | 'dream-feedback-smear';

export interface VideoTemporalTrailEchoConfig {
  readonly enabled: boolean;
  readonly mode: VideoTemporalTrailEchoMode;
  /** Integer number of trailing frames / decay horizon (1..12). */
  readonly trailFrames: number;
  /** Per-frame persistence factor in percent (0..95). */
  readonly decay: number;
  /** Highlight luminance threshold in percent for light-trail persistence (0..100). */
  readonly lumaThreshold: number;
  /** Per-channel temporal lag offset in percent for RGB prism echo (0..100). */
  readonly chromaSpread: number;
  /** Wet/dry blend in percent (0..100). */
  readonly mix: number;
}

export interface VideoTemporalTrailEchoPreset {
  readonly id: VideoTemporalTrailEchoPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoTemporalTrailEchoConfig;
}

export interface VideoTemporalTrailEchoTelemetry {
  readonly bypassed: boolean;
  readonly mode: VideoTemporalTrailEchoMode;
  /** Mean inter-frame RGB motion delta percentage (0..100). */
  readonly interFrameMotionDeltaPct: number;
  /** Percentage of pixels actively modified by the temporal trail/echo pass (0..100). */
  readonly activeTrailCoveragePct: number;
  /** Effective persistence half-life in frames (0 when bypassed or decay=0). */
  readonly persistenceHalfLifeFrames: number;
  /** Equivalent virtual shutter angle in degrees (180° baseline when bypassed). */
  readonly virtualShutterAngleDeg: number;
}

export const VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS = Object.freeze({
  trailFramesMin: 1,
  trailFramesMax: 12,
  decayMin: 0,
  decayMax: 95,
  lumaThresholdMin: 0,
  lumaThresholdMax: 100,
  chromaSpreadMin: 0,
  chromaSpreadMax: 100,
  mixMin: 0,
  mixMax: 100,
});

export const DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG: VideoTemporalTrailEchoConfig =
  Object.freeze({
    enabled: false,
    mode: 'shutter-ghosting',
    trailFrames: 4,
    decay: 65,
    lumaThreshold: 40,
    chromaSpread: 30,
    mix: 0,
  });

export function createBypassVideoTemporalTrailEchoConfig(): VideoTemporalTrailEchoConfig {
  return DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG;
}

export function normalizeVideoTemporalTrailEchoMode(
  raw: unknown,
  fallback: VideoTemporalTrailEchoMode = DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.mode,
): VideoTemporalTrailEchoMode {
  switch (raw) {
    case 'shutter-ghosting':
    case 'light-trail-max':
    case 'chromatic-rgb-lag':
    case 'feedback-echo-decay':
      return raw;
    default:
      return fallback;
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

export function normalizeVideoTemporalTrailEchoConfig(
  input?: Partial<VideoTemporalTrailEchoConfig> | null,
): VideoTemporalTrailEchoConfig {
  const base = DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }

  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeVideoTemporalTrailEchoMode(input.mode, base.mode);
  const trailFrames = Math.round(
    clampFinite(
      input.trailFrames,
      base.trailFrames,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.trailFramesMin,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.trailFramesMax,
    ),
  );
  const decay = roundTo(
    clampFinite(
      input.decay,
      base.decay,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.decayMin,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.decayMax,
    ),
    2,
  );
  const lumaThreshold = roundTo(
    clampFinite(
      input.lumaThreshold,
      base.lumaThreshold,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.lumaThresholdMin,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.lumaThresholdMax,
    ),
    2,
  );
  const chromaSpread = roundTo(
    clampFinite(
      input.chromaSpread,
      base.chromaSpread,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.chromaSpreadMin,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.chromaSpreadMax,
    ),
    2,
  );
  const mix = roundTo(
    clampFinite(
      input.mix,
      base.mix,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.mixMin,
      VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS.mixMax,
    ),
    2,
  );

  return Object.freeze({
    enabled,
    mode,
    trailFrames,
    decay,
    lumaThreshold,
    chromaSpread,
    mix,
  });
}

function freezePreset(preset: VideoTemporalTrailEchoPreset): VideoTemporalTrailEchoPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeVideoTemporalTrailEchoConfig(preset.config),
  });
}

export const VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS: ReadonlyArray<VideoTemporalTrailEchoPreset> =
  Object.freeze([
    freezePreset({
      id: 'wong-kar-wai-360-shutter',
      label: '360° Step-Print',
      description:
        'Wong Kar-wai inspired 360° open-shutter step-printing ghosting with smooth exponential motion trails',
      config: {
        enabled: true,
        mode: 'shutter-ghosting',
        trailFrames: 6,
        decay: 74,
        lumaThreshold: 25,
        chromaSpread: 18,
        mix: 82,
      },
    }),
    freezePreset({
      id: 'neon-light-trails',
      label: 'Neon Light Trails',
      description:
        'Luminance-gated additive highlight persistence that turns headlights and neon signage into glowing streaks',
      config: {
        enabled: true,
        mode: 'light-trail-max',
        trailFrames: 9,
        decay: 86,
        lumaThreshold: 62,
        chromaSpread: 24,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'rgb-prism-time-echo',
      label: 'RGB Time Echo',
      description:
        'Staggered red, green, and blue temporal persistence creating psychedelic chromatic prism motion echoes',
      config: {
        enabled: true,
        mode: 'chromatic-rgb-lag',
        trailFrames: 7,
        decay: 78,
        lumaThreshold: 30,
        chromaSpread: 84,
        mix: 88,
      },
    }),
    freezePreset({
      id: 'dream-feedback-smear',
      label: 'Dream Feedback',
      description:
        'Damped optical feedback smear with long poetic persistence for music videos and dream sequences',
      config: {
        enabled: true,
        mode: 'feedback-echo-decay',
        trailFrames: 10,
        decay: 88,
        lumaThreshold: 20,
        chromaSpread: 35,
        mix: 85,
      },
    }),
  ]);

export const VIDEO_TEMPORAL_TRAIL_ECHO_PRESET_MAP: ReadonlyMap<
  string,
  VideoTemporalTrailEchoPreset
> = new Map<string, VideoTemporalTrailEchoPreset>(
  VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS.map((preset) => [preset.id, preset]),
);

/**
 * Prototype-safe preset lookup backed by ReadonlyMap.
 * Returns null for unknown or prototype keys (`__proto__`, `constructor`, `toString`, etc.).
 */
export function getVideoTemporalTrailEchoPresetById(
  id: string,
): VideoTemporalTrailEchoPreset | null {
  if (typeof id !== 'string') return null;
  return VIDEO_TEMPORAL_TRAIL_ECHO_PRESET_MAP.get(id) ?? null;
}

export function getVideoTemporalTrailEchoModeLabel(mode: VideoTemporalTrailEchoMode): string {
  switch (mode) {
    case 'shutter-ghosting':
      return 'Shutter Ghosting';
    case 'light-trail-max':
      return 'Light Trail Max';
    case 'chromatic-rgb-lag':
      return 'Chromatic RGB Lag';
    case 'feedback-echo-decay':
      return 'Feedback Echo Decay';
  }
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function isBypassConfig(
  config: VideoTemporalTrailEchoConfig,
  currentRgba: Uint8ClampedArray,
  previousRgba: Uint8ClampedArray | null,
): boolean {
  return (
    !config.enabled ||
    config.mix <= 0 ||
    previousRgba === null ||
    previousRgba.length !== currentRgba.length
  );
}

/**
 * Pure non-mutating RGBA temporal frame-trail & optical echo processor.
 * - Never mutates `currentRgba` or `previousRgba`.
 * - Preserves alpha channel verbatim.
 * - Exact bit-identical copy of `currentRgba` when bypassed.
 */
export function processVideoTemporalTrailEchoRgba(
  currentRgba: Uint8ClampedArray,
  previousRgba: Uint8ClampedArray | null,
  width: number,
  height: number,
  config?: Partial<VideoTemporalTrailEchoConfig> | null,
): Uint8ClampedArray {
  const normalized = normalizeVideoTemporalTrailEchoConfig(config);
  const output = new Uint8ClampedArray(currentRgba);

  if (
    currentRgba.length === 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    isBypassConfig(normalized, currentRgba, previousRgba) ||
    previousRgba === null
  ) {
    return output;
  }

  const pixelCount = Math.min(
    Math.floor(width) * Math.floor(height),
    Math.floor(currentRgba.length / 4),
  );
  const mixFrac = normalized.mix / 100;
  const decayFrac = normalized.decay / 100;
  const horizonScale = 1 - 1 / (normalized.trailFrames + 1);
  const basePersist = Math.min(0.95, Math.max(0, decayFrac * (0.45 + 0.55 * horizonScale)));
  const thresholdLuma = (normalized.lumaThreshold / 100) * 255;
  const spreadFrac = normalized.chromaSpread / 100;

  // Staggered R/G/B persistence weights for chromatic-rgb-lag
  const persistR = Math.min(0.96, basePersist * (1 + 0.35 * spreadFrac));
  const persistG = Math.min(0.95, basePersist * (1 - 0.1 * spreadFrac));
  const persistB = Math.max(0, basePersist * (1 - 0.65 * spreadFrac));

  // Damped feedback smear persistence
  const feedbackPersist = Math.min(0.95, basePersist * 0.85 + 0.12 * decayFrac);
  const feedbackGain = 1 + 0.08 * horizonScale * decayFrac;

  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    const cr = currentRgba[idx];
    const cg = currentRgba[idx + 1];
    const cb = currentRgba[idx + 2];
    const ca = currentRgba[idx + 3];

    const pr = previousRgba[idx];
    const pg = previousRgba[idx + 1];
    const pb = previousRgba[idx + 2];

    let wr = cr;
    let wg = cg;
    let wb = cb;

    switch (normalized.mode) {
      case 'shutter-ghosting': {
        wr = cr * (1 - basePersist) + pr * basePersist;
        wg = cg * (1 - basePersist) + pg * basePersist;
        wb = cb * (1 - basePersist) + pb * basePersist;
        break;
      }
      case 'light-trail-max': {
        const prevLuma = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
        const gateSpan = Math.max(12, (255 - thresholdLuma) * 0.35);
        const gate =
          prevLuma <= thresholdLuma
            ? 0
            : Math.min(1, (prevLuma - thresholdLuma) / gateSpan);
        const trailFactor = decayFrac * (0.55 + 0.45 * horizonScale) * gate;
        const tr = pr * trailFactor;
        const tg = pg * trailFactor;
        const tb = pb * trailFactor;
        wr = Math.max(cr, tr) + tr * 0.18 * (1 - cr / 255);
        wg = Math.max(cg, tg) + tg * 0.18 * (1 - cg / 255);
        wb = Math.max(cb, tb) + tb * 0.18 * (1 - cb / 255);
        break;
      }
      case 'chromatic-rgb-lag': {
        wr = cr * (1 - persistR) + pr * persistR;
        wg = cg * (1 - persistG) + pg * persistG;
        wb = cb * (1 - persistB) + pb * persistB;
        break;
      }
      case 'feedback-echo-decay': {
        const blendR = cr * (1 - feedbackPersist) + pr * feedbackPersist;
        const blendG = cg * (1 - feedbackPersist) + pg * feedbackPersist;
        const blendB = cb * (1 - feedbackPersist) + pb * feedbackPersist;
        // Soft damped feedback knee preventing runaway clipping
        wr = blendR * feedbackGain - (blendR * blendR * 0.04 * decayFrac) / 255;
        wg = blendG * feedbackGain - (blendG * blendG * 0.04 * decayFrac) / 255;
        wb = blendB * feedbackGain - (blendB * blendB * 0.04 * decayFrac) / 255;
        break;
      }
    }

    output[idx] = clampByte(cr + (wr - cr) * mixFrac);
    output[idx + 1] = clampByte(cg + (wg - cg) * mixFrac);
    output[idx + 2] = clampByte(cb + (wb - cb) * mixFrac);
    output[idx + 3] = ca;
  }

  return output;
}

/**
 * Computes deterministic temporal trail/echo telemetry:
 * - Inter-frame motion delta %
 * - Active trail pixel coverage %
 * - Effective persistence half-life in frames
 * - Equivalent virtual shutter angle in degrees
 */
export function analyzeVideoTemporalTrailEchoTelemetry(
  currentRgba: Uint8ClampedArray,
  previousRgba: Uint8ClampedArray | null,
  width: number,
  height: number,
  config?: Partial<VideoTemporalTrailEchoConfig> | null,
): VideoTemporalTrailEchoTelemetry {
  const normalized = normalizeVideoTemporalTrailEchoConfig(config);
  const bypassed = isBypassConfig(normalized, currentRgba, previousRgba);

  const validDims =
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    currentRgba.length >= 4;
  const pixelCount = validDims
    ? Math.min(Math.floor(width) * Math.floor(height), Math.floor(currentRgba.length / 4))
    : 0;

  let interFrameMotionDeltaPct = 0;
  if (
    pixelCount > 0 &&
    previousRgba !== null &&
    previousRgba.length === currentRgba.length
  ) {
    let deltaSum = 0;
    for (let p = 0; p < pixelCount; p += 1) {
      const idx = p * 4;
      const dr = Math.abs(currentRgba[idx] - previousRgba[idx]);
      const dg = Math.abs(currentRgba[idx + 1] - previousRgba[idx + 1]);
      const db = Math.abs(currentRgba[idx + 2] - previousRgba[idx + 2]);
      deltaSum += (dr + dg + db) / (3 * 255);
    }
    interFrameMotionDeltaPct = roundTo((deltaSum / pixelCount) * 100, 2);
  }

  if (bypassed || pixelCount === 0) {
    return Object.freeze({
      bypassed: true,
      mode: normalized.mode,
      interFrameMotionDeltaPct,
      activeTrailCoveragePct: 0,
      persistenceHalfLifeFrames: 0,
      virtualShutterAngleDeg: 180,
    });
  }

  const processed = processVideoTemporalTrailEchoRgba(
    currentRgba,
    previousRgba,
    width,
    height,
    normalized,
  );
  let activePixels = 0;
  for (let p = 0; p < pixelCount; p += 1) {
    const idx = p * 4;
    if (
      processed[idx] !== currentRgba[idx] ||
      processed[idx + 1] !== currentRgba[idx + 1] ||
      processed[idx + 2] !== currentRgba[idx + 2]
    ) {
      activePixels += 1;
    }
  }
  const activeTrailCoveragePct = roundTo((activePixels / pixelCount) * 100, 2);

  const decayFrac = normalized.decay / 100;
  const rawHalfLife =
    decayFrac <= 0.001 ? 0 : -Math.LN2 / Math.log(Math.min(0.99, decayFrac));
  const persistenceHalfLifeFrames = roundTo(
    Math.min(normalized.trailFrames, Math.max(0, rawHalfLife)),
    2,
  );

  const mixFrac = normalized.mix / 100;
  const virtualShutterAngleDeg = roundTo(
    180 + normalized.trailFrames * 30 * decayFrac * mixFrac,
    1,
  );

  return Object.freeze({
    bypassed: false,
    mode: normalized.mode,
    interFrameMotionDeltaPct,
    activeTrailCoveragePct,
    persistenceHalfLifeFrames,
    virtualShutterAngleDeg,
  });
}

function buildExponentialTmixWeights(frames: number, decayFrac: number): string {
  const count = Math.max(1, Math.min(12, Math.round(frames)));
  const safeDecay = Math.max(0.05, Math.min(0.95, decayFrac));
  const weights: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const w = Math.pow(safeDecay, i);
    weights.push(w.toFixed(3));
  }
  return weights.join(' ');
}

/**
 * Builds a deterministic FFmpeg video filtergraph for temporal frame trails / optical echo.
 * Returns `'null'` when bypassed.
 */
export function buildVideoTemporalTrailEchoFiltergraph(
  config?: Partial<VideoTemporalTrailEchoConfig> | null,
): string {
  const normalized = normalizeVideoTemporalTrailEchoConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return 'null';
  }

  const decayFrac = normalized.decay / 100;
  const mixFrac = normalized.mix / 100;
  const effectiveDecay = Math.min(0.98, Math.max(0.05, decayFrac * mixFrac));

  switch (normalized.mode) {
    case 'shutter-ghosting': {
      const weights = buildExponentialTmixWeights(
        normalized.trailFrames,
        Math.max(0.1, decayFrac * mixFrac),
      );
      return `tmix=frames=${normalized.trailFrames}:weights='${weights}'`;
    }
    case 'light-trail-max': {
      const opacity = Math.min(1, Math.max(0.05, decayFrac * mixFrac)).toFixed(3);
      return `lagfun=decay=${effectiveDecay.toFixed(3)}:planes=7,tblend=all_mode=lighten:all_opacity=${opacity}`;
    }
    case 'chromatic-rgb-lag': {
      const spreadBoost = Math.min(0.98, effectiveDecay * (1 + (normalized.chromaSpread / 100) * 0.15));
      const opacity = Math.min(1, Math.max(0.05, 0.35 + (normalized.chromaSpread / 100) * 0.55) * mixFrac).toFixed(3);
      return `lagfun=decay=${spreadBoost.toFixed(3)}:planes=1,tblend=all_mode=average:all_opacity=${opacity}`;
    }
    case 'feedback-echo-decay': {
      const feedbackFrames = Math.min(normalized.trailFrames, 6);
      const weights = buildExponentialTmixWeights(feedbackFrames, Math.max(0.15, decayFrac));
      return `lagfun=decay=${effectiveDecay.toFixed(3)}:planes=7,tmix=frames=${feedbackFrames}:weights='${weights}'`;
    }
  }
}

export function summarizeVideoTemporalTrailEchoConfig(
  config?: Partial<VideoTemporalTrailEchoConfig> | null,
): string {
  const normalized = normalizeVideoTemporalTrailEchoConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return 'Bypass (no temporal trail / echo)';
  }

  const modeLabel = getVideoTemporalTrailEchoModeLabel(normalized.mode);
  const shutterAngle = roundTo(
    180 + normalized.trailFrames * 30 * (normalized.decay / 100) * (normalized.mix / 100),
    0,
  );
  return `${modeLabel} · ${normalized.trailFrames}f trail · Decay ${Math.round(normalized.decay)}% · Shutter ~${shutterAngle}° · Mix ${Math.round(normalized.mix)}%`;
}

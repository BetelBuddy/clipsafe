/**
 * Pure, zero-dependency, deeply frozen Video Film-Gate Weave, Cinema Flicker
 * & Anamorphic Aspect Matte Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic `obj[key]` indexing/writes.
 * - Preset and aspect-ratio lookups use `ReadonlyMap`.
 * - Every numeric input is validated with `Number.isFinite` and clamped to safe bounds.
 * - All exported presets, normalized configs, frame evaluations, geometries, and
 *   summaries are deeply frozen via `Object.freeze`.
 */

export type FilmGateAspectMatteRatio = 'none' | '2.39:1' | '1.85:1' | '1.66:1' | '4:3';

export type FilmGateWeavePresetId =
  | 'anamorphic-scope-35mm'
  | 'super16-documentary'
  | 'academy-4-3-archival'
  | 'clean-bypass';

export interface FilmGateWeaveConfig {
  /** Master film-gate weave, flicker, and matte toggle. When `false`, evaluation is neutral. */
  readonly enabled: boolean;
  /** Deterministic sub-pixel organic horizontal/vertical film-gate micro-weave `[0, 12]` px. */
  readonly weaveAmplitudePx: number;
  /** Subtle mechanical gate rotation jitter `[0, 1.5]` deg. */
  readonly weaveRotationDeg: number;
  /** Projector shutter luminance/exposure flicker intensity `[0, 25]`%. */
  readonly flickerIntensity: number;
  /** Anamorphic CinemaScope / academy / classic aspect ratio matte. */
  readonly aspectMatteRatio: FilmGateAspectMatteRatio;
  /** Rounded Super 16 / 35mm film-gate corner radius `[0, 48]` px. */
  readonly gateCornerRadiusPx: number;
  /** Matte bar opacity `[0, 100]`% (default `100`). */
  readonly matteOpacity: number;
  /** Deterministic PRNG seed for reproducible per-frame weave and flicker. */
  readonly seed: number;
}

export interface FilmGateWeavePreset {
  readonly id: FilmGateWeavePresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: FilmGateWeaveConfig;
}

export interface FrameGateWeaveSample {
  /** Horizontal sub-pixel gate displacement in pixels (`[-weaveAmplitudePx, +weaveAmplitudePx]`). */
  readonly offsetX: number;
  /** Vertical sub-pixel gate displacement in pixels (`[-weaveAmplitudePx, +weaveAmplitudePx]`). */
  readonly offsetY: number;
  /** Gate rotation displacement in degrees (`[-weaveRotationDeg, +weaveRotationDeg]`). */
  readonly rotationDeg: number;
  /** Projector shutter luminance multiplier (`1` when neutral/disabled). */
  readonly brightnessMultiplier: number;
}

export interface AspectMatteGeometry {
  readonly topBarPx: number;
  readonly bottomBarPx: number;
  readonly leftBarPx: number;
  readonly rightBarPx: number;
  readonly activeWidth: number;
  readonly activeHeight: number;
}

export interface FilmGateWeaveSummary {
  readonly presetLabel: string;
  readonly weaveLabel: string;
  readonly flickerLabel: string;
  readonly matteLabel: string;
  readonly isNeutral: boolean;
  readonly summaryLine: string;
}

export const DEFAULT_FILM_GATE_WEAVE_PRESET_ID: FilmGateWeavePresetId = 'clean-bypass';

const DEFAULT_SEED = 1935;
const MAX_SEED = 2147483647;

const VALID_ASPECT_MATTE_RATIOS: ReadonlyMap<FilmGateAspectMatteRatio, number | null> = new Map<
  FilmGateAspectMatteRatio,
  number | null
>([
  ['none', null],
  ['2.39:1', 2.39],
  ['1.85:1', 1.85],
  ['1.66:1', 1.66],
  ['4:3', 4 / 3],
]);

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeAspectMatteRatio(value: unknown): FilmGateAspectMatteRatio {
  if (typeof value !== 'string') {
    return 'none';
  }
  const candidate = value as FilmGateAspectMatteRatio;
  return VALID_ASPECT_MATTE_RATIOS.has(candidate) ? candidate : 'none';
}

function sanitizeSeed(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_SEED;
  }
  const truncated = Math.trunc(Math.abs(value));
  if (truncated > MAX_SEED) {
    return truncated % MAX_SEED;
  }
  return Object.is(truncated, -0) ? 0 : truncated;
}

/**
 * Deterministic 32-bit unsigned integer hash (SplitMix32-style) returning a signed float in `[-1, 1]`.
 */
function deterministicSignedNoise(frameIndex: number, seed: number, salt: number): number {
  let state = (Math.imul(frameIndex, 0x9e3779b1) ^ Math.imul(seed + 1, 0x85ebca6b) ^ salt) >>> 0;
  state = (state + 0x9e3779b9) >>> 0;
  state = Math.imul(state ^ (state >>> 16), 0x85ebca6b) >>> 0;
  state = Math.imul(state ^ (state >>> 13), 0xc2b2ae35) >>> 0;
  state = (state ^ (state >>> 16)) >>> 0;
  return (state / 0xffffffff) * 2 - 1;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `FilmGateWeaveConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range numbers, and invalid aspect matte ratios.
 */
export function normalizeFilmGateWeaveConfig(
  input?: Partial<FilmGateWeaveConfig> | null,
): FilmGateWeaveConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    weaveAmplitudePx: roundTo(clampFinite(src?.weaveAmplitudePx, 0, 12, 0), 2),
    weaveRotationDeg: roundTo(clampFinite(src?.weaveRotationDeg, 0, 1.5, 0), 3),
    flickerIntensity: roundTo(clampFinite(src?.flickerIntensity, 0, 25, 0), 1),
    aspectMatteRatio: sanitizeAspectMatteRatio(src?.aspectMatteRatio),
    gateCornerRadiusPx: roundTo(clampFinite(src?.gateCornerRadiusPx, 0, 48, 0), 1),
    matteOpacity: roundTo(clampFinite(src?.matteOpacity, 0, 100, 100), 1),
    seed: sanitizeSeed(src?.seed),
  });
}

const CLEAN_BYPASS_CONFIG: FilmGateWeaveConfig = normalizeFilmGateWeaveConfig({
  enabled: false,
  weaveAmplitudePx: 0,
  weaveRotationDeg: 0,
  flickerIntensity: 0,
  aspectMatteRatio: 'none',
  gateCornerRadiusPx: 0,
  matteOpacity: 100,
  seed: DEFAULT_SEED,
});

const NEUTRAL_FRAME_SAMPLE: FrameGateWeaveSample = Object.freeze({
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  brightnessMultiplier: 1,
});

const ZERO_MATTE_GEOMETRY: AspectMatteGeometry = Object.freeze({
  topBarPx: 0,
  bottomBarPx: 0,
  leftBarPx: 0,
  rightBarPx: 0,
  activeWidth: 0,
  activeHeight: 0,
});

/** Returns a deeply frozen Clean / Bypass `FilmGateWeaveConfig`. */
export function createCleanBypassFilmGateWeaveConfig(): FilmGateWeaveConfig {
  return CLEAN_BYPASS_CONFIG;
}

const ANAMORPHIC_SCOPE_35MM_PRESET: FilmGateWeavePreset = Object.freeze({
  id: 'anamorphic-scope-35mm',
  label: '35mm CinemaScope 2.39:1',
  shortLabel: '35mm 2.39:1',
  description:
    'Subtle mechanical 35mm gate weave, light projector shutter flicker, and 2.39:1 anamorphic letterbox matte.',
  config: normalizeFilmGateWeaveConfig({
    enabled: true,
    weaveAmplitudePx: 1.8,
    weaveRotationDeg: 0.15,
    flickerIntensity: 4,
    aspectMatteRatio: '2.39:1',
    gateCornerRadiusPx: 6,
    matteOpacity: 100,
    seed: 2390,
  }),
});

const SUPER16_DOCUMENTARY_PRESET: FilmGateWeavePreset = Object.freeze({
  id: 'super16-documentary',
  label: 'Super 16mm Vintage',
  shortLabel: 'Super 16mm',
  description:
    'Organic Super 16mm gate weave and micro-rotation with noticeable shutter flicker and rounded 1.66:1 film corners.',
  config: normalizeFilmGateWeaveConfig({
    enabled: true,
    weaveAmplitudePx: 4.2,
    weaveRotationDeg: 0.45,
    flickerIntensity: 11,
    aspectMatteRatio: '1.66:1',
    gateCornerRadiusPx: 22,
    matteOpacity: 100,
    seed: 1616,
  }),
});

const ACADEMY_4_3_ARCHIVAL_PRESET: FilmGateWeavePreset = Object.freeze({
  id: 'academy-4-3-archival',
  label: 'Academy 4:3 Archival',
  shortLabel: 'Academy 4:3',
  description:
    'Classic 4:3 archival pillarbox matte paired with warm vintage projector flicker and subtle film-gate drift.',
  config: normalizeFilmGateWeaveConfig({
    enabled: true,
    weaveAmplitudePx: 2.6,
    weaveRotationDeg: 0.25,
    flickerIntensity: 8,
    aspectMatteRatio: '4:3',
    gateCornerRadiusPx: 12,
    matteOpacity: 100,
    seed: 1932,
  }),
});

const CLEAN_BYPASS_PRESET: FilmGateWeavePreset = Object.freeze({
  id: 'clean-bypass',
  label: 'Clean / Bypass',
  shortLabel: 'Clean / Bypass',
  description:
    'Exact neutral pass-through with zero gate weave, zero projector flicker, and no aspect matte.',
  config: CLEAN_BYPASS_CONFIG,
});

/** Deeply frozen list of 4 curated cinema presets for Film Gate Weave & Anamorphic Matte. */
export const FILM_GATE_WEAVE_PRESETS: readonly FilmGateWeavePreset[] = Object.freeze([
  ANAMORPHIC_SCOPE_35MM_PRESET,
  SUPER16_DOCUMENTARY_PRESET,
  ACADEMY_4_3_ARCHIVAL_PRESET,
  CLEAN_BYPASS_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID (zero dynamic plain-object bracket indexing). */
export const FILM_GATE_WEAVE_PRESET_MAP: ReadonlyMap<FilmGateWeavePresetId, FilmGateWeavePreset> =
  new Map(FILM_GATE_WEAVE_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Resolves a Film Gate Weave preset by ID using `FILM_GATE_WEAVE_PRESET_MAP`,
 * safely falling back to `'clean-bypass'` for unknown, empty, or prototype keys.
 */
export function getFilmGateWeavePreset(id: string | null | undefined): FilmGateWeavePreset {
  if (typeof id !== 'string') {
    return CLEAN_BYPASS_PRESET;
  }
  return FILM_GATE_WEAVE_PRESET_MAP.get(id as FilmGateWeavePresetId) ?? CLEAN_BYPASS_PRESET;
}

function isNeutralConfig(cfg: FilmGateWeaveConfig): boolean {
  return (
    !cfg.enabled ||
    (cfg.weaveAmplitudePx <= 0 &&
      cfg.weaveRotationDeg <= 0 &&
      cfg.flickerIntensity <= 0 &&
      cfg.aspectMatteRatio === 'none' &&
      cfg.gateCornerRadiusPx <= 0)
  );
}

function configsMatch(a: FilmGateWeaveConfig, b: FilmGateWeaveConfig): boolean {
  return (
    a.enabled === b.enabled &&
    a.weaveAmplitudePx === b.weaveAmplitudePx &&
    a.weaveRotationDeg === b.weaveRotationDeg &&
    a.flickerIntensity === b.flickerIntensity &&
    a.aspectMatteRatio === b.aspectMatteRatio &&
    a.gateCornerRadiusPx === b.gateCornerRadiusPx &&
    a.matteOpacity === b.matteOpacity
  );
}

/**
 * Deterministically evaluates per-frame film-gate sub-pixel weave, rotation jitter,
 * and projector shutter brightness multiplier.
 *
 * Guarantees:
 * - Returns `{ offsetX: 0, offsetY: 0, rotationDeg: 0, brightnessMultiplier: 1 }` when disabled/neutral.
 * - Identical `(frameIndex, seed)` always produces bit-identical output.
 * - All outputs are strictly clamped within configured amplitudes and deeply frozen.
 */
export function evaluateFrameGateWeave(
  frameIndex: number,
  config?: Partial<FilmGateWeaveConfig> | null,
): FrameGateWeaveSample {
  const cfg = normalizeFilmGateWeaveConfig(config);
  if (
    !cfg.enabled ||
    (cfg.weaveAmplitudePx <= 0 && cfg.weaveRotationDeg <= 0 && cfg.flickerIntensity <= 0)
  ) {
    return NEUTRAL_FRAME_SAMPLE;
  }

  const f = Number.isFinite(frameIndex) ? Math.trunc(frameIndex) : 0;
  const seedPhase = (cfg.seed % 1024) * 0.017;

  // Combine smooth low-frequency mechanical drift with deterministic sprocket micro-jitter
  let offsetX = 0;
  let offsetY = 0;
  if (cfg.weaveAmplitudePx > 0) {
    const driftX =
      0.55 * Math.sin(f * 0.23 + seedPhase) + 0.2 * Math.cos(f * 0.57 + seedPhase * 1.7);
    const jitterX = 0.25 * deterministicSignedNoise(f, cfg.seed, 0x243f6a88);
    offsetX = roundTo(
      clampFinite(
        (driftX + jitterX) * cfg.weaveAmplitudePx,
        -cfg.weaveAmplitudePx,
        cfg.weaveAmplitudePx,
        0,
      ),
      3,
    );

    const driftY =
      0.55 * Math.cos(f * 0.19 + seedPhase * 1.3) + 0.2 * Math.sin(f * 0.43 + seedPhase * 0.9);
    const jitterY = 0.25 * deterministicSignedNoise(f, cfg.seed, 0x85a308d3);
    offsetY = roundTo(
      clampFinite(
        (driftY + jitterY) * cfg.weaveAmplitudePx,
        -cfg.weaveAmplitudePx,
        cfg.weaveAmplitudePx,
        0,
      ),
      3,
    );
  }

  let rotationDeg = 0;
  if (cfg.weaveRotationDeg > 0) {
    const rotWave = 0.6 * Math.sin(f * 0.31 + seedPhase * 2.1);
    const rotJitter = 0.4 * deterministicSignedNoise(f, cfg.seed, 0x13198a2e);
    rotationDeg = roundTo(
      clampFinite(
        (rotWave + rotJitter) * cfg.weaveRotationDeg,
        -cfg.weaveRotationDeg,
        cfg.weaveRotationDeg,
        0,
      ),
      4,
    );
  }

  let brightnessMultiplier = 1;
  if (cfg.flickerIntensity > 0) {
    const maxDelta = cfg.flickerIntensity / 100;
    const shutterWave = 0.45 * Math.sin(f * 1.37 + seedPhase * 0.7);
    const shutterNoise = 0.55 * deterministicSignedNoise(f, cfg.seed, 0x03707344);
    const rawMultiplier = 1 + (shutterWave + shutterNoise) * maxDelta;
    brightnessMultiplier = roundTo(
      clampFinite(rawMultiplier, Math.max(0.5, 1 - maxDelta), 1 + maxDelta, 1),
      4,
    );
  }

  return Object.freeze({
    offsetX,
    offsetY,
    rotationDeg,
    brightnessMultiplier,
  });
}

/**
 * Computes exact letterbox/pillarbox matte bar insets and active aperture dimensions
 * for a given frame size and target aspect matte ratio.
 *
 * Safely clamps zero, negative, or non-finite dimensions to zero geometry.
 */
export function computeAspectMatteGeometry(
  frameWidth: number,
  frameHeight: number,
  ratio?: FilmGateAspectMatteRatio | string | null,
): AspectMatteGeometry {
  if (!Number.isFinite(frameWidth) || !Number.isFinite(frameHeight)) {
    return ZERO_MATTE_GEOMETRY;
  }
  const w = Math.floor(frameWidth);
  const h = Math.floor(frameHeight);
  if (w <= 0 || h <= 0) {
    return ZERO_MATTE_GEOMETRY;
  }

  const validRatio = sanitizeAspectMatteRatio(ratio);
  const targetAspect = VALID_ASPECT_MATTE_RATIOS.get(validRatio) ?? null;
  if (targetAspect === null) {
    return Object.freeze({
      topBarPx: 0,
      bottomBarPx: 0,
      leftBarPx: 0,
      rightBarPx: 0,
      activeWidth: w,
      activeHeight: h,
    });
  }

  const frameAspect = w / h;
  const epsilon = 1e-4;

  if (targetAspect > frameAspect + epsilon) {
    // Wider target ratio -> top & bottom letterbox bars
    const activeHeight = Math.max(0, Math.min(h, Math.round(w / targetAspect)));
    const totalVertical = Math.max(0, h - activeHeight);
    const topBarPx = Math.floor(totalVertical / 2);
    const bottomBarPx = totalVertical - topBarPx;
    return Object.freeze({
      topBarPx,
      bottomBarPx,
      leftBarPx: 0,
      rightBarPx: 0,
      activeWidth: w,
      activeHeight,
    });
  }

  if (targetAspect < frameAspect - epsilon) {
    // Narrower target ratio -> left & right pillarbox bars
    const activeWidth = Math.max(0, Math.min(w, Math.round(h * targetAspect)));
    const totalHorizontal = Math.max(0, w - activeWidth);
    const leftBarPx = Math.floor(totalHorizontal / 2);
    const rightBarPx = totalHorizontal - leftBarPx;
    return Object.freeze({
      topBarPx: 0,
      bottomBarPx: 0,
      leftBarPx,
      rightBarPx,
      activeWidth,
      activeHeight: h,
    });
  }

  return Object.freeze({
    topBarPx: 0,
    bottomBarPx: 0,
    leftBarPx: 0,
    rightBarPx: 0,
    activeWidth: w,
    activeHeight: h,
  });
}

/**
 * Returns a crisp, deeply frozen diagnostic summary for the active Film Gate Weave
 * & Anamorphic Aspect Matte configuration.
 */
export function summarizeFilmGateWeaveConfig(
  config?: Partial<FilmGateWeaveConfig> | null,
): FilmGateWeaveSummary {
  const cfg = normalizeFilmGateWeaveConfig(config);
  const neutral = isNeutralConfig(cfg);

  let presetLabel = 'Custom Film Gate';
  if (neutral) {
    presetLabel = CLEAN_BYPASS_PRESET.label;
  } else {
    for (const preset of FILM_GATE_WEAVE_PRESETS) {
      if (configsMatch(cfg, preset.config)) {
        presetLabel = preset.label;
        break;
      }
    }
  }

  const weaveLabel =
    !cfg.enabled || (cfg.weaveAmplitudePx <= 0 && cfg.weaveRotationDeg <= 0)
      ? 'Off'
      : `${cfg.weaveAmplitudePx.toFixed(1)}px / ${cfg.weaveRotationDeg.toFixed(2)}°`;

  const flickerLabel =
    !cfg.enabled || cfg.flickerIntensity <= 0 ? 'Off' : `${Math.round(cfg.flickerIntensity)}%`;

  let matteLabel = 'None';
  if (cfg.enabled && (cfg.aspectMatteRatio !== 'none' || cfg.gateCornerRadiusPx > 0)) {
    const ratioPart = cfg.aspectMatteRatio === 'none' ? 'Full Gate' : cfg.aspectMatteRatio;
    const cornerPart =
      cfg.gateCornerRadiusPx > 0 ? ` · ${Math.round(cfg.gateCornerRadiusPx)}px corners` : '';
    matteLabel = `${ratioPart}${cornerPart}`;
  }

  const summaryLine = `${presetLabel} · Weave ${weaveLabel} · Flicker ${flickerLabel} · Matte ${matteLabel}`;

  return Object.freeze({
    presetLabel,
    weaveLabel,
    flickerLabel,
    matteLabel,
    isNeutral: neutral,
    summaryLine,
  });
}

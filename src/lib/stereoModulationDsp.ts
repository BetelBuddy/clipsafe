/**
 * Pure, zero-dependency, deeply frozen Audio Chorus, Flanger & Phaser
 * Stereo Modulation DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`STEREO_MODULATION_PRESET_MAP`) with prototype-safe lookup.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - Feedback is strictly clamped to `[-0.85, 0.85]` to guarantee unconditional stability.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   containers are deeply frozen via `Object.freeze`.
 */

export type StereoModulationMode = 'chorus' | 'flanger' | 'phaser';

export interface StereoModulationConfig {
  /** Master DSP toggle. When false (or wetMix <= 0), processing returns exact identity copies. */
  readonly enabled: boolean;
  /** Active preset identifier or `'custom'` / `'bypass'`. */
  readonly presetId: string;
  /** Modulation topology (`chorus`, `flanger`, or `phaser`). */
  readonly mode: StereoModulationMode;
  /** LFO modulation rate in Hz [0.05..10]. */
  readonly rateHz: number;
  /** LFO sweep depth [0..1]. */
  readonly depth: number;
  /** Feedback loop gain [-0.85..0.85], strictly bounded for unconditional stability. */
  readonly feedback: number;
  /** Base delay time in milliseconds [0.5..40] (used by chorus and flanger). */
  readonly baseDelayMs: number;
  /** Stereo L/R LFO phase offset in degrees [0..180] (90 = quadrature). */
  readonly stereoPhaseDeg: number;
  /** Dry/wet blend ratio [0..1] (0 = 100% dry bypass, 1 = 100% wet). */
  readonly wetMix: number;
  /** Number of cascaded first-order all-pass stages [2..6] (used by phaser). */
  readonly stages: number;
}

export interface StereoModulationPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<StereoModulationConfig>;
}

export const STEREO_MODULATION_MIN_RATE_HZ = 0.05;
export const STEREO_MODULATION_MAX_RATE_HZ = 10;
export const STEREO_MODULATION_DEFAULT_RATE_HZ = 0.65;

export const STEREO_MODULATION_MIN_DEPTH = 0;
export const STEREO_MODULATION_MAX_DEPTH = 1;
export const STEREO_MODULATION_DEFAULT_DEPTH = 0.5;

export const STEREO_MODULATION_MIN_FEEDBACK = -0.85;
export const STEREO_MODULATION_MAX_FEEDBACK = 0.85;

export const STEREO_MODULATION_MIN_DELAY_MS = 0.5;
export const STEREO_MODULATION_MAX_DELAY_MS = 40;
export const STEREO_MODULATION_DEFAULT_DELAY_MS = 14;

export const STEREO_MODULATION_MIN_STEREO_PHASE_DEG = 0;
export const STEREO_MODULATION_MAX_STEREO_PHASE_DEG = 180;
export const STEREO_MODULATION_DEFAULT_STEREO_PHASE_DEG = 90;

export const STEREO_MODULATION_MIN_WET_MIX = 0;
export const STEREO_MODULATION_MAX_WET_MIX = 1;

export const STEREO_MODULATION_MIN_STAGES = 2;
export const STEREO_MODULATION_MAX_STAGES = 6;
export const STEREO_MODULATION_DEFAULT_STAGES = 4;

const SOFT_CLIP_THRESHOLD = 0.92;
const SOFT_CLIP_HEADROOM = 1 - SOFT_CLIP_THRESHOLD;
const PHASER_MIN_FREQ_HZ = 300;
const PHASER_MAX_FREQ_HZ = 3200;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return Object.is(value, -0) ? 0 : value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function softClipSample(sample: number): number {
  if (!Number.isFinite(sample)) {
    return 0;
  }
  let y = sample;
  const absY = Math.abs(y);
  if (absY > SOFT_CLIP_THRESHOLD) {
    const limited =
      SOFT_CLIP_THRESHOLD +
      SOFT_CLIP_HEADROOM * Math.tanh((absY - SOFT_CLIP_THRESHOLD) / SOFT_CLIP_HEADROOM);
    y = y < 0 ? -limited : limited;
  }
  if (y > 1) {
    y = 1;
  } else if (y < -1) {
    y = -1;
  }
  return Object.is(y, -0) ? 0 : y;
}

function normalizeMode(mode: unknown): StereoModulationMode {
  switch (mode) {
    case 'chorus':
    case 'flanger':
    case 'phaser':
      return mode;
    default:
      return 'chorus';
  }
}

function normalizePresetId(presetId: unknown, enabled: boolean): string {
  if (typeof presetId === 'string') {
    const trimmed = presetId.trim();
    if (trimmed.length > 0 && trimmed.length <= 64) {
      return trimmed;
    }
  }
  return enabled ? 'custom' : 'bypass';
}

function readCircularLinear(
  buffer: Float32Array,
  bufLen: number,
  writeIndex: number,
  delaySamples: number,
): number {
  let readPos = writeIndex - delaySamples;
  while (readPos < 0) {
    readPos += bufLen;
  }
  while (readPos >= bufLen) {
    readPos -= bufLen;
  }
  const idx0 = Math.floor(readPos);
  const idx1 = idx0 + 1 >= bufLen ? 0 : idx0 + 1;
  const frac = readPos - idx0;
  const s0 = buffer[idx0];
  const s1 = buffer[idx1];
  return s0 + frac * (s1 - s0);
}

/**
 * Validates, clamps, and deeply freezes any partial or untrusted `StereoModulationConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range numeric values, and invalid mode strings.
 */
export function normalizeStereoModulationConfig(
  input: Partial<StereoModulationConfig> | null | undefined,
): Readonly<StereoModulationConfig> {
  const src = input && typeof input === 'object' ? input : undefined;
  const enabled = src?.enabled === undefined ? false : Boolean(src.enabled);

  return Object.freeze({
    enabled,
    presetId: normalizePresetId(src?.presetId, enabled),
    mode: normalizeMode(src?.mode),
    rateHz: roundTo(
      clampFinite(
        src?.rateHz,
        STEREO_MODULATION_MIN_RATE_HZ,
        STEREO_MODULATION_MAX_RATE_HZ,
        STEREO_MODULATION_DEFAULT_RATE_HZ,
      ),
      3,
    ),
    depth: roundTo(
      clampFinite(
        src?.depth,
        STEREO_MODULATION_MIN_DEPTH,
        STEREO_MODULATION_MAX_DEPTH,
        STEREO_MODULATION_DEFAULT_DEPTH,
      ),
      3,
    ),
    feedback: roundTo(
      clampFinite(
        src?.feedback,
        STEREO_MODULATION_MIN_FEEDBACK,
        STEREO_MODULATION_MAX_FEEDBACK,
        0,
      ),
      3,
    ),
    baseDelayMs: roundTo(
      clampFinite(
        src?.baseDelayMs,
        STEREO_MODULATION_MIN_DELAY_MS,
        STEREO_MODULATION_MAX_DELAY_MS,
        STEREO_MODULATION_DEFAULT_DELAY_MS,
      ),
      2,
    ),
    stereoPhaseDeg: roundTo(
      clampFinite(
        src?.stereoPhaseDeg,
        STEREO_MODULATION_MIN_STEREO_PHASE_DEG,
        STEREO_MODULATION_MAX_STEREO_PHASE_DEG,
        STEREO_MODULATION_DEFAULT_STEREO_PHASE_DEG,
      ),
      1,
    ),
    wetMix: roundTo(
      clampFinite(
        src?.wetMix,
        STEREO_MODULATION_MIN_WET_MIX,
        STEREO_MODULATION_MAX_WET_MIX,
        0,
      ),
      3,
    ),
    stages: Math.round(
      clampFinite(
        src?.stages,
        STEREO_MODULATION_MIN_STAGES,
        STEREO_MODULATION_MAX_STAGES,
        STEREO_MODULATION_DEFAULT_STAGES,
      ),
    ),
  });
}

function freezePreset(preset: StereoModulationPreset): StereoModulationPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeStereoModulationConfig(preset.config),
  });
}

const LUSH_STEREO_CHORUS_PRESET: StereoModulationPreset = freezePreset({
  id: 'lush-stereo-chorus',
  label: 'Lush Stereo Chorus',
  description:
    'Slow 0.65 Hz quadrature LFO across a 14 ms ensemble delay line for warm stereo thickening on synth pads, guitars, and backing vocals.',
  config: {
    enabled: true,
    presetId: 'lush-stereo-chorus',
    mode: 'chorus',
    rateHz: 0.65,
    depth: 0.65,
    feedback: 0.15,
    baseDelayMs: 14,
    stereoPhaseDeg: 90,
    wetMix: 0.42,
    stages: 4,
  },
});

const JET_TAPE_FLANGER_PRESET: StereoModulationPreset = freezePreset({
  id: 'jet-tape-flanger',
  label: 'Jet Tape Flanger',
  description:
    'Classic 0.25 Hz through-zero-style tape swoosh using a tight 2.5 ms comb-filter delay and resonant 68% feedback.',
  config: {
    enabled: true,
    presetId: 'jet-tape-flanger',
    mode: 'flanger',
    rateHz: 0.25,
    depth: 0.78,
    feedback: 0.68,
    baseDelayMs: 2.5,
    stereoPhaseDeg: 90,
    wetMix: 0.5,
    stages: 4,
  },
});

const ANALOG_4STAGE_PHASER_PRESET: StereoModulationPreset = freezePreset({
  id: 'analog-4stage-phaser',
  label: 'Analog 4-Stage Phaser',
  description:
    '0.45 Hz quadrature LFO sweeping 4 cascaded first-order all-pass stages between 300 Hz and 3.2 kHz for warm analog notch movement.',
  config: {
    enabled: true,
    presetId: 'analog-4stage-phaser',
    mode: 'phaser',
    rateHz: 0.45,
    depth: 0.75,
    feedback: 0.45,
    baseDelayMs: 4,
    stereoPhaseDeg: 90,
    wetMix: 0.5,
    stages: 4,
  },
});

const SUBTLE_VOCAL_DOUBLER_PRESET: StereoModulationPreset = freezePreset({
  id: 'subtle-vocal-doubler',
  label: 'Vocal Doubler',
  description:
    'Gentle 1.1 Hz micro-detune around an 18 ms stereo delay with 28% wet mix for wide, natural lead vocal presence.',
  config: {
    enabled: true,
    presetId: 'subtle-vocal-doubler',
    mode: 'chorus',
    rateHz: 1.1,
    depth: 0.35,
    feedback: 0.08,
    baseDelayMs: 18,
    stereoPhaseDeg: 90,
    wetMix: 0.28,
    stages: 4,
  },
});

export const STEREO_MODULATION_PRESETS: readonly StereoModulationPreset[] = Object.freeze([
  LUSH_STEREO_CHORUS_PRESET,
  JET_TAPE_FLANGER_PRESET,
  ANALOG_4STAGE_PHASER_PRESET,
  SUBTLE_VOCAL_DOUBLER_PRESET,
]);

export const STEREO_MODULATION_PRESET_MAP: ReadonlyMap<string, StereoModulationPreset> = new Map<
  string,
  StereoModulationPreset
>(STEREO_MODULATION_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-pollution-safe preset lookup backed by `ReadonlyMap`.
 * Falls back cleanly to the first preset (`lush-stereo-chorus`) for unknown,
 * empty, or prototype keys (`__proto__`, `constructor`, `toString`, etc.).
 */
export function getStereoModulationPresetById(id: string): StereoModulationPreset {
  if (typeof id === 'string' && id.length > 0) {
    const found = STEREO_MODULATION_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return STEREO_MODULATION_PRESETS[0];
}

const BYPASS_STEREO_MODULATION_CONFIG: Readonly<StereoModulationConfig> = Object.freeze({
  enabled: false,
  presetId: 'bypass',
  mode: 'chorus',
  rateHz: STEREO_MODULATION_DEFAULT_RATE_HZ,
  depth: 0,
  feedback: 0,
  baseDelayMs: STEREO_MODULATION_DEFAULT_DELAY_MS,
  stereoPhaseDeg: STEREO_MODULATION_DEFAULT_STEREO_PHASE_DEG,
  wetMix: 0,
  stages: STEREO_MODULATION_DEFAULT_STAGES,
});

/**
 * Returns a deeply frozen disabled/neutral configuration (`enabled: false`, `wetMix: 0`).
 */
export function createBypassStereoModulationConfig(): Readonly<StereoModulationConfig> {
  return BYPASS_STEREO_MODULATION_CONFIG;
}

function processDelayModulation(
  left: Float32Array,
  right: Float32Array,
  len: number,
  sampleRate: number,
  cfg: Readonly<StereoModulationConfig>,
): Readonly<{ left: Float32Array; right: Float32Array }> {
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  const isFlanger = cfg.mode === 'flanger';
  const minMs = isFlanger ? 0.5 : 6;
  const maxMs = isFlanger ? 8 : 35;
  const effectiveBaseMs = clampFinite(cfg.baseDelayMs, minMs, maxMs, isFlanger ? 2.5 : 14);

  const maxSwingMs = isFlanger
    ? Math.min(effectiveBaseMs - 0.25, 3.2) * cfg.depth
    : Math.min(effectiveBaseMs - 2, 7.5) * cfg.depth;
  const swingMs = Math.max(0, maxSwingMs);

  const maxDelayMs = effectiveBaseMs + swingMs + 1;
  const bufLen = Math.max(16, Math.ceil((maxDelayMs / 1000) * sampleRate) + 8);
  const bufL = new Float32Array(bufLen);
  const bufR = new Float32Array(bufLen);

  const omega = (2 * Math.PI * cfg.rateHz) / sampleRate;
  const phaseOffsetRad = (cfg.stereoPhaseDeg * Math.PI) / 180;
  const feedback = cfg.feedback;
  const wet = cfg.wetMix;
  const dry = 1 - wet;
  const msToSamples = sampleRate / 1000;

  let writeIdx = 0;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);

    const lfoL = Math.sin(omega * i);
    const lfoR = Math.sin(omega * i + phaseOffsetRad);

    const delayMsL = clampFinite(effectiveBaseMs + swingMs * lfoL, 0.25, 39, effectiveBaseMs);
    const delayMsR = clampFinite(effectiveBaseMs + swingMs * lfoR, 0.25, 39, effectiveBaseMs);

    const delayedL = readCircularLinear(bufL, bufLen, writeIdx, Math.max(1, delayMsL * msToSamples));
    const delayedR = readCircularLinear(bufR, bufLen, writeIdx, Math.max(1, delayMsR * msToSamples));

    // Soft-clamp feedback write path for guaranteed stability even under high resonance
    bufL[writeIdx] = softClipSample(inL + delayedL * feedback);
    bufR[writeIdx] = softClipSample(inR + delayedR * feedback);

    outL[i] = softClipSample(dry * inL + wet * delayedL);
    outR[i] = softClipSample(dry * inR + wet * delayedR);

    writeIdx += 1;
    if (writeIdx >= bufLen) {
      writeIdx = 0;
    }
  }

  return Object.freeze({ left: outL, right: outR });
}

function processPhaserModulation(
  left: Float32Array,
  right: Float32Array,
  len: number,
  sampleRate: number,
  cfg: Readonly<StereoModulationConfig>,
): Readonly<{ left: Float32Array; right: Float32Array }> {
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  const stages = cfg.stages;
  const prevXL = new Float64Array(stages);
  const prevYL = new Float64Array(stages);
  const prevXR = new Float64Array(stages);
  const prevYR = new Float64Array(stages);

  const minFreq = Math.min(PHASER_MIN_FREQ_HZ, sampleRate * 0.2);
  const maxFreq = Math.min(PHASER_MAX_FREQ_HZ, sampleRate * 0.44);
  const freqRatio = maxFreq > minFreq ? maxFreq / minFreq : 1;

  const omega = (2 * Math.PI * cfg.rateHz) / sampleRate;
  const phaseOffsetRad = (cfg.stereoPhaseDeg * Math.PI) / 180;
  const depth = cfg.depth;
  const feedback = cfg.feedback;
  const wet = cfg.wetMix;
  const dry = 1 - wet;
  const piOverSr = Math.PI / sampleRate;

  let fbStateL = 0;
  let fbStateR = 0;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);

    const lfoL = 0.5 + 0.5 * Math.sin(omega * i);
    const lfoR = 0.5 + 0.5 * Math.sin(omega * i + phaseOffsetRad);

    const sweepL = 0.5 + (lfoL - 0.5) * depth;
    const sweepR = 0.5 + (lfoR - 0.5) * depth;

    const fcL = clampFinite(minFreq * Math.pow(freqRatio, sweepL), 40, sampleRate * 0.45, 800);
    const fcR = clampFinite(minFreq * Math.pow(freqRatio, sweepR), 40, sampleRate * 0.45, 800);

    const tanL = Math.tan(piOverSr * fcL);
    const coeffL = (tanL - 1) / (tanL + 1);

    const tanR = Math.tan(piOverSr * fcR);
    const coeffR = (tanR - 1) / (tanR + 1);

    let xL = softClipSample(inL + fbStateL * feedback);
    let xR = softClipSample(inR + fbStateR * feedback);

    for (let s = 0; s < stages; s += 1) {
      const yL = -coeffL * xL + prevXL[s] + coeffL * prevYL[s];
      prevXL[s] = xL;
      prevYL[s] = Number.isFinite(yL) ? yL : 0;
      xL = prevYL[s];

      const yR = -coeffR * xR + prevXR[s] + coeffR * prevYR[s];
      prevXR[s] = xR;
      prevYR[s] = Number.isFinite(yR) ? yR : 0;
      xR = prevYR[s];
    }

    fbStateL = Number.isFinite(xL) ? xL : 0;
    fbStateR = Number.isFinite(xR) ? xR : 0;

    outL[i] = softClipSample(dry * inL + wet * fbStateL);
    outR[i] = softClipSample(dry * inR + wet * fbStateR);
  }

  return Object.freeze({ left: outL, right: outR });
}

/**
 * Pure non-mutating stereo Float32Array Chorus, Flanger & Phaser DSP processor:
 * - Returns exact copies on bypass (`!enabled`, `wetMix <= 0`, empty buffers, or invalid `sampleRate <= 0`)
 * - Handles mismatched L/R lengths via `Math.min(left.length, right.length)`
 * - Quadrature / configurable L/R LFO phase offset (`stereoPhaseDeg * Math.PI / 180`)
 * - Smooth `tanh` safety ceiling guaranteeing all output samples are finite and within `[-1, 1]`
 */
export function processStereoModulation(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: Partial<StereoModulationConfig>,
): Readonly<{ left: Float32Array; right: Float32Array }> {
  const cfg = normalizeStereoModulationConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
    });
  }

  if (
    !cfg.enabled ||
    cfg.wetMix <= 0 ||
    typeof sampleRate !== 'number' ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0
  ) {
    const copyL = new Float32Array(len);
    const copyR = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      copyL[i] = left[i];
      copyR[i] = right[i];
    }
    return Object.freeze({ left: copyL, right: copyR });
  }

  if (cfg.mode === 'phaser') {
    return processPhaserModulation(left, right, len, sampleRate, cfg);
  }

  return processDelayModulation(left, right, len, sampleRate, cfg);
}

function formatModeLabel(mode: StereoModulationMode): string {
  switch (mode) {
    case 'flanger':
      return 'Flanger';
    case 'phaser':
      return 'Phaser';
    case 'chorus':
    default:
      return 'Chorus';
  }
}

/**
 * Concise human-readable status summary for the active Stereo Modulation configuration.
 * Example: `'Bypass (off)'` or `'Lush Stereo Chorus · Chorus · 0.65 Hz · Depth 65% · Wet 42%'`.
 */
export function summarizeStereoModulationConfig(
  config: Partial<StereoModulationConfig>,
): string {
  const cfg = normalizeStereoModulationConfig(config);
  if (!cfg.enabled || cfg.wetMix <= 0) {
    return 'Bypass (off)';
  }

  const preset = STEREO_MODULATION_PRESET_MAP.get(cfg.presetId);
  const nameLabel = preset ? preset.label : 'Custom';
  const modeLabel = formatModeLabel(cfg.mode);
  const rateText = `${Number(cfg.rateHz.toFixed(2))} Hz`;
  const depthPct = Math.round(cfg.depth * 100);
  const wetPct = Math.round(cfg.wetMix * 100);

  return `${nameLabel} · ${modeLabel} · ${rateText} · Depth ${depthPct}% · Wet ${wetPct}%`;
}

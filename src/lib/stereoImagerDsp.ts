/**
 * Pure, zero-dependency, deeply frozen Audio Stereo Auto-Panner, Haas Widener
 * & Mid/Side Balance Mastering DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`STEREO_IMAGER_PRESET_MAP`) with prototype-safe lookup.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   metadata objects are deeply frozen via `Object.freeze`.
 */

export type StereoImagerPresetId =
  | 'cinema-wide-master'
  | 'club-mono-bass'
  | 'haas-ambient-spread'
  | 'podcast-center-focus';

export interface StereoImagerConfig {
  /** Master DSP toggle. When false, processing returns finite-sanitized identity copies. */
  readonly enabled: boolean;
  /** Mid (center) channel gain in dB [-12..+12]. */
  readonly midGainDb: number;
  /** Side (stereo difference) channel gain in dB [-24..+12]. */
  readonly sideGainDb: number;
  /** Low-end mono-compatibility crossover frequency in Hz [0..300]. */
  readonly monoMakerHz: number;
  /** Haas micro-delay stereo widener on the right channel in ms [0..25]. */
  readonly haasDelayMs: number;
  /** Haas wet/dry blend percentage [0..100]. */
  readonly haasMix: number;
  /** Constant-power LFO auto-panner modulation rate in Hz [0..8]. */
  readonly autoPanRateHz: number;
  /** Constant-power LFO auto-panner modulation depth percentage [0..100]. */
  readonly autoPanDepth: number;
  /** Constant-power L/R balance [-100 (hard left) .. +100 (hard right)]. */
  readonly panBalance: number;
}

export interface StereoImagerPreset {
  readonly id: StereoImagerPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: Readonly<StereoImagerConfig>;
}

export interface StereoImagerResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly phaseCorrelation: number;
  readonly stereoWidthPercent: number;
}

export const STEREO_IMAGER_MIN_MID_GAIN_DB = -12;
export const STEREO_IMAGER_MAX_MID_GAIN_DB = 12;
export const STEREO_IMAGER_MIN_SIDE_GAIN_DB = -24;
export const STEREO_IMAGER_MAX_SIDE_GAIN_DB = 12;
export const STEREO_IMAGER_MIN_MONO_MAKER_HZ = 0;
export const STEREO_IMAGER_MAX_MONO_MAKER_HZ = 300;
export const STEREO_IMAGER_MIN_HAAS_DELAY_MS = 0;
export const STEREO_IMAGER_MAX_HAAS_DELAY_MS = 25;
export const STEREO_IMAGER_MIN_HAAS_MIX = 0;
export const STEREO_IMAGER_MAX_HAAS_MIX = 100;
export const STEREO_IMAGER_MIN_AUTOPAN_RATE_HZ = 0;
export const STEREO_IMAGER_MAX_AUTOPAN_RATE_HZ = 8;
export const STEREO_IMAGER_MIN_AUTOPAN_DEPTH = 0;
export const STEREO_IMAGER_MAX_AUTOPAN_DEPTH = 100;
export const STEREO_IMAGER_MIN_PAN_BALANCE = -100;
export const STEREO_IMAGER_MAX_PAN_BALANCE = 100;

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const ENERGY_EPSILON = 1e-12;
const RMS_EPSILON = 1e-6;
const SOFT_LIMITER_THRESHOLD = 0.94;
const SOFT_LIMITER_HEADROOM = 1 - SOFT_LIMITER_THRESHOLD;

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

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

function clampUnitSample(sample: number): number {
  const s = sanitizeSample(sample);
  if (s > 1) return 1;
  if (s < -1) return -1;
  return Object.is(s, -0) ? 0 : s;
}

function isValidSampleRate(sampleRate: number): boolean {
  return (
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= MIN_VALID_SAMPLE_RATE &&
    sampleRate <= MAX_VALID_SAMPLE_RATE
  );
}

function softLimitSample(sample: number): number {
  if (!Number.isFinite(sample)) {
    return 0;
  }
  let y = sample;
  const absY = Math.abs(y);
  if (absY > SOFT_LIMITER_THRESHOLD) {
    const limited =
      SOFT_LIMITER_THRESHOLD +
      SOFT_LIMITER_HEADROOM *
        Math.tanh((absY - SOFT_LIMITER_THRESHOLD) / SOFT_LIMITER_HEADROOM);
    y = y < 0 ? -limited : limited;
  }
  if (y > 1) {
    y = 1;
  } else if (y < -1) {
    y = -1;
  }
  return Object.is(y, -0) ? 0 : y;
}

function designHighPassBiquad(cutoffHz: number, sampleRate: number): BiquadCoeffs {
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / (2 * a0),
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / (2 * a0),
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function applyBiquadInPlace(buffer: Float32Array, coeffs: BiquadCoeffs): void {
  const { b0, b1, b2, a1, a2 } = coeffs;
  let z1 = 0;
  let z2 = 0;
  const len = buffer.length;
  for (let i = 0; i < len; i += 1) {
    const x = buffer[i];
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    buffer[i] = Number.isFinite(y) ? y : 0;
  }
}

function computeStereoWidthPercent(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len <= 0) return 0;

  let midSq = 0;
  let sideSq = 0;
  for (let i = 0; i < len; i += 1) {
    const l = sanitizeSample(left[i]);
    const r = sanitizeSample(right[i]);
    const m = 0.5 * (l + r);
    const s = 0.5 * (l - r);
    midSq += m * m;
    sideSq += s * s;
  }

  const midRms = Math.sqrt(midSq / len);
  const sideRms = Math.sqrt(sideSq / len);
  const denom = midRms + sideRms;
  if (denom <= RMS_EPSILON) return 0;
  return roundTo(((2 * sideRms) / denom) * 100, 1);
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `StereoImagerConfig`.
 * Safely handles `NaN`, `Infinity`, and out-of-range numeric values.
 */
export function normalizeStereoImagerConfig(
  input: Partial<StereoImagerConfig> | null | undefined,
): Readonly<StereoImagerConfig> {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    midGainDb: roundTo(
      clampFinite(
        src?.midGainDb,
        STEREO_IMAGER_MIN_MID_GAIN_DB,
        STEREO_IMAGER_MAX_MID_GAIN_DB,
        0,
      ),
      1,
    ),
    sideGainDb: roundTo(
      clampFinite(
        src?.sideGainDb,
        STEREO_IMAGER_MIN_SIDE_GAIN_DB,
        STEREO_IMAGER_MAX_SIDE_GAIN_DB,
        0,
      ),
      1,
    ),
    monoMakerHz: roundTo(
      clampFinite(
        src?.monoMakerHz,
        STEREO_IMAGER_MIN_MONO_MAKER_HZ,
        STEREO_IMAGER_MAX_MONO_MAKER_HZ,
        0,
      ),
      0,
    ),
    haasDelayMs: roundTo(
      clampFinite(
        src?.haasDelayMs,
        STEREO_IMAGER_MIN_HAAS_DELAY_MS,
        STEREO_IMAGER_MAX_HAAS_DELAY_MS,
        0,
      ),
      1,
    ),
    haasMix: roundTo(
      clampFinite(src?.haasMix, STEREO_IMAGER_MIN_HAAS_MIX, STEREO_IMAGER_MAX_HAAS_MIX, 0),
      0,
    ),
    autoPanRateHz: roundTo(
      clampFinite(
        src?.autoPanRateHz,
        STEREO_IMAGER_MIN_AUTOPAN_RATE_HZ,
        STEREO_IMAGER_MAX_AUTOPAN_RATE_HZ,
        0,
      ),
      2,
    ),
    autoPanDepth: roundTo(
      clampFinite(
        src?.autoPanDepth,
        STEREO_IMAGER_MIN_AUTOPAN_DEPTH,
        STEREO_IMAGER_MAX_AUTOPAN_DEPTH,
        0,
      ),
      0,
    ),
    panBalance: roundTo(
      clampFinite(
        src?.panBalance,
        STEREO_IMAGER_MIN_PAN_BALANCE,
        STEREO_IMAGER_MAX_PAN_BALANCE,
        0,
      ),
      0,
    ),
  });
}

function freezePreset(preset: StereoImagerPreset): StereoImagerPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    config: normalizeStereoImagerConfig(preset.config),
  });
}

const CINEMA_WIDE_MASTER_PRESET: StereoImagerPreset = freezePreset({
  id: 'cinema-wide-master',
  label: 'Cinema Wide Master',
  shortLabel: 'Cinema Wide',
  description:
    'Expands upper stereo width (+3.5 dB Side, 6 ms Haas at 20% mix) while anchoring sub-bass below 110 Hz to mono for theatrical and streaming masters.',
  config: {
    enabled: true,
    midGainDb: -0.5,
    sideGainDb: 3.5,
    monoMakerHz: 110,
    haasDelayMs: 6,
    haasMix: 20,
    autoPanRateHz: 0,
    autoPanDepth: 0,
    panBalance: 0,
  },
});

const CLUB_MONO_BASS_PRESET: StereoImagerPreset = freezePreset({
  id: 'club-mono-bass',
  label: 'Club Mono Bass',
  shortLabel: 'Club Mono Bass',
  description:
    'Collapses low-end frequencies below 180 Hz cleanly to mono with +1.0 dB Mid punch and +1.5 dB upper Side sparkle for phase-safe PA playback.',
  config: {
    enabled: true,
    midGainDb: 1.0,
    sideGainDb: 1.5,
    monoMakerHz: 180,
    haasDelayMs: 0,
    haasMix: 0,
    autoPanRateHz: 0,
    autoPanDepth: 0,
    panBalance: 0,
  },
});

const HAAS_AMBIENT_SPREAD_PRESET: StereoImagerPreset = freezePreset({
  id: 'haas-ambient-spread',
  label: 'Haas Ambient Spread',
  shortLabel: 'Haas Ambient',
  description:
    'Creates lush psychoacoustic width using a 14 ms Haas right-channel micro-delay (65% mix), +2.0 dB Side lift, 90 Hz mono-maker, and gentle 0.35 Hz auto-pan.',
  config: {
    enabled: true,
    midGainDb: 0,
    sideGainDb: 2.0,
    monoMakerHz: 90,
    haasDelayMs: 14,
    haasMix: 65,
    autoPanRateHz: 0.35,
    autoPanDepth: 25,
    panBalance: 0,
  },
});

const PODCAST_CENTER_FOCUS_PRESET: StereoImagerPreset = freezePreset({
  id: 'podcast-center-focus',
  label: 'Podcast Center Focus',
  shortLabel: 'Podcast Center',
  description:
    'Tightens vocal imaging to dead center by attenuating Side energy (-9.0 dB), lifting Mid presence (+1.5 dB), and mono-summing below 140 Hz.',
  config: {
    enabled: true,
    midGainDb: 1.5,
    sideGainDb: -9.0,
    monoMakerHz: 140,
    haasDelayMs: 0,
    haasMix: 0,
    autoPanRateHz: 0,
    autoPanDepth: 0,
    panBalance: 0,
  },
});

export const STEREO_IMAGER_PRESETS: readonly StereoImagerPreset[] = Object.freeze([
  CINEMA_WIDE_MASTER_PRESET,
  CLUB_MONO_BASS_PRESET,
  HAAS_AMBIENT_SPREAD_PRESET,
  PODCAST_CENTER_FOCUS_PRESET,
]);

export const STEREO_IMAGER_PRESET_MAP: ReadonlyMap<StereoImagerPresetId, StereoImagerPreset> =
  new Map<StereoImagerPresetId, StereoImagerPreset>(
    STEREO_IMAGER_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-pollution-safe preset lookup backed by `ReadonlyMap`.
 * Returns `undefined` for unknown, empty, or invalid preset IDs.
 */
export function getStereoImagerPresetById(
  id: string | null | undefined,
): StereoImagerPreset | undefined {
  if (typeof id !== 'string' || id.length === 0) {
    return undefined;
  }
  return STEREO_IMAGER_PRESET_MAP.get(id as StereoImagerPresetId);
}

const BYPASS_STEREO_IMAGER_CONFIG: Readonly<StereoImagerConfig> = Object.freeze({
  enabled: false,
  midGainDb: 0,
  sideGainDb: 0,
  monoMakerHz: 0,
  haasDelayMs: 0,
  haasMix: 0,
  autoPanRateHz: 0,
  autoPanDepth: 0,
  panBalance: 0,
});

export function createBypassStereoImagerConfig(): Readonly<StereoImagerConfig> {
  return BYPASS_STEREO_IMAGER_CONFIG;
}

function isNeutralConfig(cfg: Readonly<StereoImagerConfig>): boolean {
  if (!cfg.enabled) return true;
  const hasHaas = cfg.haasDelayMs > 0 && cfg.haasMix > 0;
  const hasAutoPan = cfg.autoPanRateHz > 0 && cfg.autoPanDepth > 0;
  return (
    cfg.midGainDb === 0 &&
    cfg.sideGainDb === 0 &&
    cfg.monoMakerHz === 0 &&
    !hasHaas &&
    !hasAutoPan &&
    cfg.panBalance === 0
  );
}

function configsMatch(
  a: Readonly<StereoImagerConfig>,
  b: Readonly<StereoImagerConfig>,
): boolean {
  return (
    a.enabled === b.enabled &&
    a.midGainDb === b.midGainDb &&
    a.sideGainDb === b.sideGainDb &&
    a.monoMakerHz === b.monoMakerHz &&
    a.haasDelayMs === b.haasDelayMs &&
    a.haasMix === b.haasMix &&
    a.autoPanRateHz === b.autoPanRateHz &&
    a.autoPanDepth === b.autoPanDepth &&
    a.panBalance === b.panBalance
  );
}

/**
 * Computes the Pearson / broadcast phase correlation in `[-1, +1]` between Left and Right buffers:
 * - `+1` for identical mono or mutually silent signals
 * - `0` for uncorrelated / orthogonal stereo signals
 * - `-1` for polarity-inverted (`R === -L`) signals
 */
export function computePhaseCorrelation(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len <= 0) return 1;

  let sumLR = 0;
  let sumL2 = 0;
  let sumR2 = 0;

  for (let i = 0; i < len; i += 1) {
    const l = sanitizeSample(left[i]);
    const r = sanitizeSample(right[i]);
    sumLR += l * r;
    sumL2 += l * l;
    sumR2 += r * r;
  }

  if (sumL2 <= ENERGY_EPSILON && sumR2 <= ENERGY_EPSILON) {
    return 1;
  }
  if (sumL2 <= ENERGY_EPSILON || sumR2 <= ENERGY_EPSILON) {
    return 0;
  }

  const denom = Math.sqrt(sumL2 * sumR2);
  if (!Number.isFinite(denom) || denom <= ENERGY_EPSILON) {
    return 1;
  }

  const corr = sumLR / denom;
  if (corr >= 1) return 1;
  if (corr <= -1) return -1;
  return roundTo(corr, 4);
}

/**
 * Pure non-mutating stereo Float32Array DSP processor applying:
 *   1. Exact finite-sanitized identity copies on empty buffer, invalid sampleRate, or bypass/neutral config
 *   2. Low-frequency Mono-Maker crossover (cascaded 2nd-order Butterworth HPF on Side channel)
 *   3. Mid/Side gain balance (`midGainDb`, `sideGainDb`)
 *   4. Haas micro-delay stereo widener on the right channel (`haasDelayMs`, `haasMix`)
 *   5. Constant-power LFO Auto-Panner (`autoPanRateHz`, `autoPanDepth`) + L/R Balance (`panBalance`)
 *   6. Smooth soft safety limiter guaranteeing every sample is finite in `[-1, 1]`
 */
export function processStereoImager(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: Partial<StereoImagerConfig> | null | undefined,
): Readonly<StereoImagerResult> {
  const len = Math.min(left.length, right.length);
  const cfg = normalizeStereoImagerConfig(config);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      phaseCorrelation: 1,
      stereoWidthPercent: 0,
    });
  }

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  if (!isValidSampleRate(sampleRate)) {
    for (let i = 0; i < len; i += 1) {
      outL[i] = clampUnitSample(left[i]);
      outR[i] = clampUnitSample(right[i]);
    }
    return Object.freeze({
      left: outL,
      right: outR,
      phaseCorrelation: computePhaseCorrelation(outL, outR),
      stereoWidthPercent: computeStereoWidthPercent(outL, outR),
    });
  }

  for (let i = 0; i < len; i += 1) {
    outL[i] = sanitizeSample(left[i]);
    outR[i] = sanitizeSample(right[i]);
  }

  if (isNeutralConfig(cfg)) {
    return Object.freeze({
      left: outL,
      right: outR,
      phaseCorrelation: computePhaseCorrelation(outL, outR),
      stereoWidthPercent: computeStereoWidthPercent(outL, outR),
    });
  }

  // Stage 1 & 2: Mid/Side decomposition, Mono-Maker low-end crossover on Side, and M/S gain balance
  const mid = new Float32Array(len);
  const side = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    const l = outL[i];
    const r = outR[i];
    mid[i] = 0.5 * (l + r);
    side[i] = 0.5 * (l - r);
  }

  if (cfg.monoMakerHz > 0 && cfg.monoMakerHz < sampleRate * 0.45) {
    // Cascaded 2nd-order Butterworth HPF (24 dB/oct Linkwitz-Riley) removes stereo width below monoMakerHz
    const hpf = designHighPassBiquad(cfg.monoMakerHz, sampleRate);
    applyBiquadInPlace(side, hpf);
    applyBiquadInPlace(side, hpf);
  }

  const midGain = Math.pow(10, cfg.midGainDb / 20);
  const sideGain = Math.pow(10, cfg.sideGainDb / 20);

  for (let i = 0; i < len; i += 1) {
    const m = mid[i] * midGain;
    const s = side[i] * sideGain;
    outL[i] = m + s;
    outR[i] = m - s;
  }

  // Stage 3: Haas micro-delay stereo widener on right channel (fractional linear interpolation)
  if (cfg.haasDelayMs > 0 && cfg.haasMix > 0) {
    const delaySamples = (cfg.haasDelayMs / 1000) * sampleRate;
    const dryR = new Float32Array(outR);
    const wet = cfg.haasMix / 100;
    const dry = 1 - wet;

    for (let i = 0; i < len; i += 1) {
      const readPos = i - delaySamples;
      let delayed = 0;
      if (readPos >= 0) {
        const idx0 = Math.floor(readPos);
        const frac = readPos - idx0;
        const s0 = idx0 < len ? dryR[idx0] : 0;
        const s1 = idx0 + 1 < len ? dryR[idx0 + 1] : s0;
        delayed = s0 + frac * (s1 - s0);
      }
      outR[i] = dry * dryR[i] + wet * delayed;
    }
  }

  // Stage 4: Constant-power LFO Auto-Panner + L/R Balance
  const hasAutoPan = cfg.autoPanRateHz > 0 && cfg.autoPanDepth > 0;
  if (hasAutoPan || cfg.panBalance !== 0) {
    const basePan = cfg.panBalance / 100;
    const depth = cfg.autoPanDepth / 100;
    const omega = (2 * Math.PI * cfg.autoPanRateHz) / sampleRate;

    for (let i = 0; i < len; i += 1) {
      const lfo = hasAutoPan ? Math.sin(omega * i) * depth : 0;
      let pan = basePan + lfo;
      if (pan < -1) pan = -1;
      else if (pan > 1) pan = 1;

      const angle = ((pan + 1) * Math.PI) / 4;
      const gainL = Math.SQRT2 * Math.cos(angle);
      const gainR = Math.SQRT2 * Math.sin(angle);
      outL[i] *= gainL;
      outR[i] *= gainR;
    }
  }

  // Stage 5: Soft safety limiter guaranteeing finite samples in [-1, 1]
  for (let i = 0; i < len; i += 1) {
    outL[i] = softLimitSample(outL[i]);
    outR[i] = softLimitSample(outR[i]);
  }

  return Object.freeze({
    left: outL,
    right: outR,
    phaseCorrelation: computePhaseCorrelation(outL, outR),
    stereoWidthPercent: computeStereoWidthPercent(outL, outR),
  });
}

function formatSignedDb(value: number): string {
  const fixed = value.toFixed(1);
  return value > 0 ? `+${fixed} dB` : `${fixed} dB`;
}

/**
 * Produces a concise, accessible live status readout for the active Stereo Imager config.
 */
export function summarizeStereoImagerConfig(
  config: Partial<StereoImagerConfig> | null | undefined,
): string {
  const cfg = normalizeStereoImagerConfig(config);
  if (isNeutralConfig(cfg)) {
    return 'Bypass · Identity Passthrough';
  }

  let modeLabel = 'Custom Stereo Imager';
  for (const preset of STEREO_IMAGER_PRESETS) {
    if (configsMatch(cfg, preset.config)) {
      modeLabel = preset.label;
      break;
    }
  }

  const parts: string[] = [modeLabel];
  if (cfg.midGainDb !== 0 || cfg.sideGainDb !== 0) {
    parts.push(`M ${formatSignedDb(cfg.midGainDb)} / S ${formatSignedDb(cfg.sideGainDb)}`);
  }
  if (cfg.monoMakerHz > 0) {
    parts.push(`Mono <${Math.round(cfg.monoMakerHz)} Hz`);
  }
  if (cfg.haasDelayMs > 0 && cfg.haasMix > 0) {
    parts.push(`Haas ${cfg.haasDelayMs.toFixed(1)} ms (${Math.round(cfg.haasMix)}%)`);
  }
  if (cfg.autoPanRateHz > 0 && cfg.autoPanDepth > 0) {
    parts.push(`Auto-Pan ${cfg.autoPanRateHz.toFixed(2)} Hz (${Math.round(cfg.autoPanDepth)}%)`);
  }
  if (cfg.panBalance !== 0) {
    const dir = cfg.panBalance < 0 ? 'L' : 'R';
    parts.push(`Bal ${dir}${Math.abs(Math.round(cfg.panBalance))}%`);
  }

  return parts.join(' · ');
}

/**
 * Pure, zero-dependency, deeply frozen Audio Stereo Delay, Tape Echo &
 * Ping-Pong Rhythmic Sync DSP Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookups use `ReadonlyMap` (`STEREO_DELAY_PRESET_MAP`) with prototype-safe lookup.
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - Feedback is strictly capped below 1.0 (`<= 0.85`) to guarantee BIBO stability.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   metadata objects are deeply frozen via `Object.freeze`.
 */

export type DelaySyncDivision = 'free' | '1/4' | '1/8' | '1/8d' | '1/16';

export type DelayMode = 'stereo' | 'ping-pong' | 'tape-echo';

export type StereoDelayPresetId =
  | 'dotted-eighth-ping-pong'
  | 'analog-tape-slapback'
  | 'dub-vintage-echo'
  | 'wide-studio-delay';

export interface StereoDelayConfig {
  /** Master DSP toggle. When false (or wetMix <= 0), processing returns exact identity copies. */
  readonly enabled: boolean;
  /** Stereo routing and character mode (`stereo`, `ping-pong`, or `tape-echo`). */
  readonly mode: DelayMode;
  /** Beat-sync rhythmic division, or `free` to use `delayTimeMs` directly. */
  readonly syncDivision: DelaySyncDivision;
  /** Project tempo in beats per minute [40..240], default 120. */
  readonly bpm: number;
  /** Free-running delay time in milliseconds [10..1500] (used when `syncDivision === 'free'`). */
  readonly delayTimeMs: number;
  /** Feedback loop gain [0..0.85], strictly capped below 1.0 for guaranteed stability. */
  readonly feedback: number;
  /** Wet/dry mix ratio [0..1] (0 = 100% dry bypass, 1 = 100% wet echo). */
  readonly wetMix: number;
  /** 1-pole low-pass filter cutoff in Hz [800..18000] inside the feedback loop for warm tape decay. */
  readonly dampingHz: number;
  /** 1-pole high-pass filter cutoff in Hz [20..1000] inside the feedback loop to prevent muddy buildup. */
  readonly highPassHz: number;
  /** Subtle LFO fractional delay modulation depth [0..1] applied in `tape-echo` mode. */
  readonly tapeWowDepth: number;
}

export interface StereoDelayPreset {
  readonly id: StereoDelayPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<StereoDelayConfig>;
}

export interface StereoDelayResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly resolvedDelayMs: number;
  readonly tailSamples: number;
}

export const STEREO_DELAY_MIN_BPM = 40;
export const STEREO_DELAY_MAX_BPM = 240;
export const STEREO_DELAY_DEFAULT_BPM = 120;

export const STEREO_DELAY_MIN_TIME_MS = 10;
export const STEREO_DELAY_MAX_TIME_MS = 1500;
export const STEREO_DELAY_DEFAULT_TIME_MS = 250;

export const STEREO_DELAY_MIN_FEEDBACK = 0;
export const STEREO_DELAY_MAX_FEEDBACK = 0.85;

export const STEREO_DELAY_MIN_WET_MIX = 0;
export const STEREO_DELAY_MAX_WET_MIX = 1;

export const STEREO_DELAY_MIN_DAMPING_HZ = 800;
export const STEREO_DELAY_MAX_DAMPING_HZ = 18000;
export const STEREO_DELAY_DEFAULT_DAMPING_HZ = 8000;

export const STEREO_DELAY_MIN_HIGH_PASS_HZ = 20;
export const STEREO_DELAY_MAX_HIGH_PASS_HZ = 1000;
export const STEREO_DELAY_DEFAULT_HIGH_PASS_HZ = 120;

export const STEREO_DELAY_MIN_TAPE_WOW = 0;
export const STEREO_DELAY_MAX_TAPE_WOW = 1;

const MIN_VALID_SAMPLE_RATE = 8000;
const MAX_VALID_SAMPLE_RATE = 192000;
const SOFT_LIMITER_THRESHOLD = 0.94;
const SOFT_LIMITER_HEADROOM = 1 - SOFT_LIMITER_THRESHOLD;
const TAPE_WOW_MAX_DEVIATION_SEC = 0.0022;
const TAPE_WOW_RATE_HZ = 0.65;
const TAPE_FLUTTER_RATE_HZ = 2.35;
const MAX_TAIL_SECONDS = 30;
const DECAY_TARGET_LINEAR = 0.001; // -60 dB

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

function normalizeDelayMode(mode: unknown): DelayMode {
  switch (mode) {
    case 'stereo':
    case 'ping-pong':
    case 'tape-echo':
      return mode;
    default:
      return 'stereo';
  }
}

function normalizeSyncDivision(division: unknown): DelaySyncDivision {
  switch (division) {
    case 'free':
    case '1/4':
    case '1/8':
    case '1/8d':
    case '1/16':
      return division;
    default:
      return 'free';
  }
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

function softTapeSaturate(sample: number): number {
  if (!Number.isFinite(sample)) {
    return 0;
  }
  // Gentle symmetric analog tape warmth with unity small-signal slope
  return Math.tanh(sample * 1.15) / 1.15;
}

function readCircularInterpolated(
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
 * Normalizes, clamps, validates enums, and deeply freezes any partial or untrusted `StereoDelayConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range numeric values, and invalid enum strings.
 */
export function normalizeStereoDelayConfig(
  input: Partial<StereoDelayConfig> | null | undefined,
): StereoDelayConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    mode: normalizeDelayMode(src?.mode),
    syncDivision: normalizeSyncDivision(src?.syncDivision),
    bpm: roundTo(
      clampFinite(
        src?.bpm,
        STEREO_DELAY_MIN_BPM,
        STEREO_DELAY_MAX_BPM,
        STEREO_DELAY_DEFAULT_BPM,
      ),
      1,
    ),
    delayTimeMs: roundTo(
      clampFinite(
        src?.delayTimeMs,
        STEREO_DELAY_MIN_TIME_MS,
        STEREO_DELAY_MAX_TIME_MS,
        STEREO_DELAY_DEFAULT_TIME_MS,
      ),
      1,
    ),
    feedback: roundTo(
      clampFinite(src?.feedback, STEREO_DELAY_MIN_FEEDBACK, STEREO_DELAY_MAX_FEEDBACK, 0),
      3,
    ),
    wetMix: roundTo(
      clampFinite(src?.wetMix, STEREO_DELAY_MIN_WET_MIX, STEREO_DELAY_MAX_WET_MIX, 0),
      3,
    ),
    dampingHz: roundTo(
      clampFinite(
        src?.dampingHz,
        STEREO_DELAY_MIN_DAMPING_HZ,
        STEREO_DELAY_MAX_DAMPING_HZ,
        STEREO_DELAY_DEFAULT_DAMPING_HZ,
      ),
      0,
    ),
    highPassHz: roundTo(
      clampFinite(
        src?.highPassHz,
        STEREO_DELAY_MIN_HIGH_PASS_HZ,
        STEREO_DELAY_MAX_HIGH_PASS_HZ,
        STEREO_DELAY_DEFAULT_HIGH_PASS_HZ,
      ),
      0,
    ),
    tapeWowDepth: roundTo(
      clampFinite(src?.tapeWowDepth, STEREO_DELAY_MIN_TAPE_WOW, STEREO_DELAY_MAX_TAPE_WOW, 0),
      3,
    ),
  });
}

function freezePreset(preset: StereoDelayPreset): StereoDelayPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeStereoDelayConfig(preset.config),
  });
}

const DOTTED_EIGHTH_PING_PONG_PRESET: StereoDelayPreset = freezePreset({
  id: 'dotted-eighth-ping-pong',
  label: 'Dotted 1/8 Ping-Pong',
  description:
    'Rhythmic dotted-eighth cross-channel ping-pong delay (375 ms @ 120 BPM) with 45% feedback, 30% wet mix, and clean 6.5 kHz damping.',
  config: {
    enabled: true,
    mode: 'ping-pong',
    syncDivision: '1/8d',
    bpm: 120,
    delayTimeMs: 375,
    feedback: 0.45,
    wetMix: 0.3,
    dampingHz: 6500,
    highPassHz: 140,
    tapeWowDepth: 0,
  },
});

const ANALOG_TAPE_SLAPBACK_PRESET: StereoDelayPreset = freezePreset({
  id: 'analog-tape-slapback',
  label: 'Analog Tape Slapback',
  description:
    'Tight 115 ms vintage tape slapback echo with 3.8 kHz high-frequency damping, subtle wow/flutter modulation, and 18% feedback for vocals and guitars.',
  config: {
    enabled: true,
    mode: 'tape-echo',
    syncDivision: 'free',
    bpm: 120,
    delayTimeMs: 115,
    feedback: 0.18,
    wetMix: 0.28,
    dampingHz: 3800,
    highPassHz: 180,
    tapeWowDepth: 0.35,
  },
});

const DUB_VINTAGE_ECHO_PRESET: StereoDelayPreset = freezePreset({
  id: 'dub-vintage-echo',
  label: 'Dub Vintage Echo',
  description:
    'Deep quarter-note tape echo (110 BPM) with lush 68% feedback, warm 2.4 kHz analog damping, 220 Hz low-cut feedback hygiene, and expressive tape wow.',
  config: {
    enabled: true,
    mode: 'tape-echo',
    syncDivision: '1/4',
    bpm: 110,
    delayTimeMs: 545.5,
    feedback: 0.68,
    wetMix: 0.42,
    dampingHz: 2400,
    highPassHz: 220,
    tapeWowDepth: 0.55,
  },
});

const WIDE_STUDIO_DELAY_PRESET: StereoDelayPreset = freezePreset({
  id: 'wide-studio-delay',
  label: 'Wide Studio Delay',
  description:
    'Crisp eighth-note independent stereo delay (250 ms @ 120 BPM) with 35% feedback, 25% mix, and open 9 kHz studio damping.',
  config: {
    enabled: true,
    mode: 'stereo',
    syncDivision: '1/8',
    bpm: 120,
    delayTimeMs: 250,
    feedback: 0.35,
    wetMix: 0.25,
    dampingHz: 9000,
    highPassHz: 120,
    tapeWowDepth: 0,
  },
});

export const STEREO_DELAY_PRESETS: readonly StereoDelayPreset[] = Object.freeze([
  DOTTED_EIGHTH_PING_PONG_PRESET,
  ANALOG_TAPE_SLAPBACK_PRESET,
  DUB_VINTAGE_ECHO_PRESET,
  WIDE_STUDIO_DELAY_PRESET,
]);

export const STEREO_DELAY_PRESET_MAP: ReadonlyMap<StereoDelayPresetId, StereoDelayPreset> =
  new Map<StereoDelayPresetId, StereoDelayPreset>(
    STEREO_DELAY_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-pollution-safe preset lookup backed by `ReadonlyMap`.
 * Returns `undefined` for unknown, empty, or prototype keys (`__proto__`, `constructor`, etc.).
 */
export function getStereoDelayPresetById(id: string): StereoDelayPreset | undefined {
  if (typeof id !== 'string' || id.length === 0) {
    return undefined;
  }
  return STEREO_DELAY_PRESET_MAP.get(id as StereoDelayPresetId);
}

const BYPASS_STEREO_DELAY_CONFIG: StereoDelayConfig = Object.freeze({
  enabled: false,
  mode: 'stereo',
  syncDivision: 'free',
  bpm: STEREO_DELAY_DEFAULT_BPM,
  delayTimeMs: STEREO_DELAY_DEFAULT_TIME_MS,
  feedback: 0,
  wetMix: 0,
  dampingHz: STEREO_DELAY_DEFAULT_DAMPING_HZ,
  highPassHz: STEREO_DELAY_DEFAULT_HIGH_PASS_HZ,
  tapeWowDepth: 0,
});

/**
 * Returns a deeply frozen bypass configuration (`enabled: false`, `wetMix: 0`, `feedback: 0`).
 */
export function createBypassStereoDelayConfig(): StereoDelayConfig {
  return BYPASS_STEREO_DELAY_CONFIG;
}

/**
 * Computes the exact delay time in milliseconds for beat-synced divisions (`1/4`, `1/8`, `1/8d`, `1/16`)
 * or returns `delayTimeMs` directly for `free`, clamped to `[10, 1500]`.
 */
export function resolveDelayTimeMs(config: StereoDelayConfig): number {
  const cfg = normalizeStereoDelayConfig(config);
  const quarterMs = 60000 / cfg.bpm;
  let rawMs: number;
  switch (cfg.syncDivision) {
    case '1/4':
      rawMs = quarterMs;
      break;
    case '1/8':
      rawMs = quarterMs * 0.5;
      break;
    case '1/8d':
      rawMs = quarterMs * 0.75;
      break;
    case '1/16':
      rawMs = quarterMs * 0.25;
      break;
    case 'free':
    default:
      rawMs = cfg.delayTimeMs;
      break;
  }
  return roundTo(
    clampFinite(rawMs, STEREO_DELAY_MIN_TIME_MS, STEREO_DELAY_MAX_TIME_MS, STEREO_DELAY_DEFAULT_TIME_MS),
    2,
  );
}

function estimateTailSamples(
  delaySamples: number,
  feedback: number,
  sampleRate: number,
): number {
  if (!Number.isFinite(delaySamples) || delaySamples <= 0) {
    return 0;
  }
  if (feedback <= DECAY_TARGET_LINEAR) {
    return Math.round(delaySamples);
  }
  const echoes = Math.ceil(Math.log(DECAY_TARGET_LINEAR) / Math.log(feedback));
  const rawTail = Math.round(Math.max(1, echoes) * delaySamples);
  const maxTail = Math.round(sampleRate * MAX_TAIL_SECONDS);
  return Math.min(rawTail, maxTail);
}

/**
 * Pure non-mutating stereo Float32Array delay, tape-echo & ping-pong DSP processor:
 * - Exact identity copy on bypass (`!config.enabled` or `config.wetMix <= 0`)
 * - Safe on empty, mismatched lengths, or invalid `sampleRate`
 * - Circular delay buffers supporting `stereo`, `ping-pong` (L→R→L alternating cross-feedback),
 *   and `tape-echo` (fractional linear interpolation with wow/flutter LFO & gentle tape saturation)
 * - 1-pole LPF (`dampingHz`) + 1-pole HPF (`highPassHz`) inside the feedback loop
 * - Soft-clipped final output guaranteed finite in `[-1, 1]`
 */
export function processStereoDelayEcho(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: StereoDelayConfig,
): Readonly<StereoDelayResult> {
  const cfg = normalizeStereoDelayConfig(config);
  const resolvedDelayMs = resolveDelayTimeMs(cfg);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      resolvedDelayMs,
      tailSamples: 0,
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
      resolvedDelayMs,
      tailSamples: 0,
    });
  }

  if (!cfg.enabled || cfg.wetMix <= 0) {
    for (let i = 0; i < len; i += 1) {
      outL[i] = sanitizeSample(left[i]);
      outR[i] = sanitizeSample(right[i]);
    }
    return Object.freeze({
      left: outL,
      right: outR,
      resolvedDelayMs,
      tailSamples: 0,
    });
  }

  const baseDelaySamples = (resolvedDelayMs / 1000) * sampleRate;
  const maxModSamples =
    cfg.mode === 'tape-echo' && cfg.tapeWowDepth > 0
      ? Math.ceil(TAPE_WOW_MAX_DEVIATION_SEC * sampleRate * cfg.tapeWowDepth) + 2
      : 2;
  const bufLen = Math.max(16, Math.ceil(baseDelaySamples) + maxModSamples + 8);
  const bufL = new Float32Array(bufLen);
  const bufR = new Float32Array(bufLen);

  // 1-pole LPF coefficient (dampingHz) clamped to safe Nyquist ratio
  const clampedDampingHz = Math.min(cfg.dampingHz, sampleRate * 0.45);
  const lpfAlpha = clampFinite(
    1 - Math.exp((-2 * Math.PI * clampedDampingHz) / sampleRate),
    0.0001,
    1,
    0.5,
  );

  // 1-pole HPF coefficient (highPassHz) with unity Nyquist gain
  const clampedHpHz = Math.min(cfg.highPassHz, sampleRate * 0.4);
  const hpfCoeff = clampFinite(
    Math.exp((-2 * Math.PI * clampedHpHz) / sampleRate),
    0,
    0.9999,
    0.98,
  );
  const hpfGain = 0.5 * (1 + hpfCoeff);

  const feedback = cfg.feedback;
  const wet = cfg.wetMix;
  const dry = 1 - wet;
  const isPingPong = cfg.mode === 'ping-pong';
  const isTapeEcho = cfg.mode === 'tape-echo';
  const wowSamples = isTapeEcho ? cfg.tapeWowDepth * TAPE_WOW_MAX_DEVIATION_SEC * sampleRate : 0;
  const wowOmega = (2 * Math.PI * TAPE_WOW_RATE_HZ) / sampleRate;
  const flutterOmega = (2 * Math.PI * TAPE_FLUTTER_RATE_HZ) / sampleRate;

  let lpStateL = 0;
  let lpStateR = 0;
  let hpPrevXL = 0;
  let hpPrevYL = 0;
  let hpPrevXR = 0;
  let hpPrevYR = 0;
  let writeIdx = 0;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);

    let delayL = baseDelaySamples;
    let delayR = baseDelaySamples;

    if (wowSamples > 0) {
      const modL =
        0.75 * Math.sin(wowOmega * i) + 0.25 * Math.sin(flutterOmega * i);
      const modR =
        0.75 * Math.sin(wowOmega * i + 1.1) + 0.25 * Math.sin(flutterOmega * i + 0.7);
      delayL = Math.max(1, baseDelaySamples + wowSamples * modL);
      delayR = Math.max(1, baseDelaySamples + wowSamples * modR);
    }

    const tapL = readCircularInterpolated(bufL, bufLen, writeIdx, delayL);
    const tapR = readCircularInterpolated(bufR, bufLen, writeIdx, delayR);

    // 1-pole LPF (damping) inside feedback path
    lpStateL = lpStateL + lpfAlpha * (tapL - lpStateL);
    lpStateR = lpStateR + lpfAlpha * (tapR - lpStateR);

    // 1-pole HPF (low-cut hygiene) inside feedback path
    const hpL = hpfCoeff * hpPrevYL + hpfGain * (lpStateL - hpPrevXL);
    hpPrevXL = lpStateL;
    hpPrevYL = Number.isFinite(hpL) ? hpL : 0;

    const hpR = hpfCoeff * hpPrevYR + hpfGain * (lpStateR - hpPrevXR);
    hpPrevXR = lpStateR;
    hpPrevYR = Number.isFinite(hpR) ? hpR : 0;

    const filteredL = isTapeEcho ? softTapeSaturate(hpPrevYL) : hpPrevYL;
    const filteredR = isTapeEcho ? softTapeSaturate(hpPrevYR) : hpPrevYR;

    if (isPingPong) {
      // Feed summed input into Left delay first; cross-feed L -> R and R -> L for alternating bounces
      const monoIn = 0.5 * (inL + inR);
      bufL[writeIdx] = monoIn + filteredR * feedback;
      bufR[writeIdx] = filteredL * feedback;
    } else {
      bufL[writeIdx] = inL + filteredL * feedback;
      bufR[writeIdx] = inR + filteredR * feedback;
    }

    // Wet signal uses filtered tap in tape-echo mode so even the first echo has warm analog tone,
    // and raw tap in clean stereo/ping-pong modes while feedback echoes progressively damp.
    const wetL = isTapeEcho ? filteredL : tapL;
    const wetR = isTapeEcho ? filteredR : tapR;

    outL[i] = softLimitSample(dry * inL + wet * wetL);
    outR[i] = softLimitSample(dry * inR + wet * wetR);

    writeIdx += 1;
    if (writeIdx >= bufLen) {
      writeIdx = 0;
    }
  }

  return Object.freeze({
    left: outL,
    right: outR,
    resolvedDelayMs,
    tailSamples: estimateTailSamples(baseDelaySamples, feedback, sampleRate),
  });
}

function formatModeLabel(mode: DelayMode): string {
  switch (mode) {
    case 'ping-pong':
      return 'Ping-Pong';
    case 'tape-echo':
      return 'Tape Echo';
    case 'stereo':
    default:
      return 'Stereo';
  }
}

function formatDivisionLabel(division: DelaySyncDivision): string {
  switch (division) {
    case '1/4':
      return '1/4';
    case '1/8':
      return '1/8';
    case '1/8d':
      return '1/8D';
    case '1/16':
      return '1/16';
    case 'free':
    default:
      return 'Free';
  }
}

/**
 * Produces a concise, human-readable status readout for the active Stereo Delay config.
 * Example: `'Bypass (dry stereo)'` or `'Ping-Pong · 1/8D (375 ms @ 120 BPM) · FB 45% · Mix 30%'`.
 */
export function summarizeStereoDelayConfig(config: StereoDelayConfig): string {
  const cfg = normalizeStereoDelayConfig(config);
  if (!cfg.enabled || cfg.wetMix <= 0) {
    return 'Bypass (dry stereo)';
  }

  const resolvedMs = Math.round(resolveDelayTimeMs(cfg));
  const modeLabel = formatModeLabel(cfg.mode);
  const timingLabel =
    cfg.syncDivision === 'free'
      ? `${resolvedMs} ms`
      : `${formatDivisionLabel(cfg.syncDivision)} (${resolvedMs} ms @ ${Math.round(cfg.bpm)} BPM)`;

  const fbPct = Math.round(cfg.feedback * 100);
  const mixPct = Math.round(cfg.wetMix * 100);

  return `${modeLabel} · ${timingLabel} · FB ${fbPct}% · Mix ${mixPct}%`;
}

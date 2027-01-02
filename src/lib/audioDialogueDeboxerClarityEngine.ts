/**
 * Pro-NLE Phase 105 — Pure Zero-Dependency Audio Broadcast Dialogue De-Boxer,
 * Dynamic Nasal Notch & Vocal Clarity Restorer Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - RBJ biquad high-pass filter (40..160 Hz) for rumble & plosive cleanup
 * - Dynamic/parametric box-resonance dip (150..500 Hz, -15..0 dB) with smooth
 *   band-envelope responsiveness to tame room mud and lavalier chest boom
 * - RBJ peaking nasal-honk notch (700..2200 Hz, -12..0 dB) to remove telephone/nasal honk
 * - RBJ vocal presence/clarity high-shelf (0..9 dB) to restore crisp speech intelligibility
 * - Parallel dry/wet mix (0..100%) and Float32 soft-knee ceiling strictly <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero Math.random(), zero dynamic plain-object indexing,
 *   zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, mix === 0, or empty buffers
 */

export type AudioDialogueDeboxerClarityMode =
  | 'room-debox-250hz'
  | 'nasal-honk-1khz'
  | 'podcast-clarity-sculpt'
  | 'lavalier-chest-rescue';

export type AudioDialogueDeboxerClarityPresetId =
  | 'podcast-debox-clean'
  | 'lavalier-mic-rescue'
  | 'nasal-vocal-tamer'
  | 'broadcast-dialogue-polish';

export interface AudioDialogueDeboxerClarityConfig {
  readonly enabled: boolean;
  readonly mode: AudioDialogueDeboxerClarityMode;
  /** Room-box / chest-mud dip center frequency in Hz (150..500). */
  readonly boxFreqHz: number;
  /** Room-box / chest-mud attenuation in dB (-15..0). */
  readonly boxCutDb: number;
  /** Nasal honk notch center frequency in Hz (700..2200). */
  readonly nasalFreqHz: number;
  /** Nasal honk attenuation in dB (-12..0). */
  readonly nasalCutDb: number;
  /** Vocal presence / clarity high-shelf boost in dB (0..9). */
  readonly clarityBoostDb: number;
  /** Sub-bass rumble & plosive high-pass cutoff in Hz (40..160). */
  readonly highPassHz: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioDialogueDeboxerClarityPreset {
  readonly id: AudioDialogueDeboxerClarityPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDialogueDeboxerClarityConfig>;
}

export interface AudioDialogueDeboxerClarityTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly boxAttenuationDb: number;
  readonly nasalAttenuationDb: number;
  readonly clarityLiftDb: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioDialogueDeboxerClarityMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioDialogueDeboxerClarityStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioDialogueDeboxerClarityConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioDialogueDeboxerClarityTelemetry>;
}

interface ModeVoicing {
  readonly boxQ: number;
  readonly boxDynamicWeight: number;
  readonly nasalQ: number;
  readonly clarityShelfHz: number;
  readonly clarityWeight: number;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_BOX_FREQ_HZ = 150;
const MAX_BOX_FREQ_HZ = 500;
const MIN_BOX_CUT_DB = -15;
const MAX_BOX_CUT_DB = 0;
const MIN_NASAL_FREQ_HZ = 700;
const MAX_NASAL_FREQ_HZ = 2200;
const MIN_NASAL_CUT_DB = -12;
const MAX_NASAL_CUT_DB = 0;
const MIN_CLARITY_BOOST_DB = 0;
const MAX_CLARITY_BOOST_DB = 9;
const MIN_HIGH_PASS_HZ = 40;
const MAX_HIGH_PASS_HZ = 160;
const MIN_MIX_PCT = 0;
const MAX_MIX_PCT = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;
const BUTTERWORTH_Q = Math.SQRT1_2;

export const AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES: readonly AudioDialogueDeboxerClarityMode[] =
  Object.freeze([
    'room-debox-250hz',
    'nasal-honk-1khz',
    'podcast-clarity-sculpt',
    'lavalier-chest-rescue',
  ]);

export const DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG: Readonly<AudioDialogueDeboxerClarityConfig> =
  Object.freeze({
    enabled: false,
    mode: 'room-debox-250hz',
    boxFreqHz: 260,
    boxCutDb: -4.5,
    nasalFreqHz: 1150,
    nasalCutDb: -3.0,
    clarityBoostDb: 2.5,
    highPassHz: 80,
    mix: 0,
  });

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= DB_EPSILON) return MIN_DB;
  return Math.max(MIN_DB, 20 * Math.log10(linear));
}

function sanitizeSampleRate(sampleRate: number): number {
  return clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE);
}

function softLimitSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const excess = abs - SOFT_KNEE_START;
  const range = SOFT_CEILING - SOFT_KNEE_START;
  const limited = SOFT_KNEE_START + range * Math.tanh(excess / range);
  return sample >= 0 ? Math.min(SOFT_CEILING, limited) : -Math.min(SOFT_CEILING, limited);
}

function getModeVoicing(mode: AudioDialogueDeboxerClarityMode): ModeVoicing {
  switch (mode) {
    case 'room-debox-250hz':
      return {
        boxQ: 1.35,
        boxDynamicWeight: 0.35,
        nasalQ: 2.2,
        clarityShelfHz: 3200,
        clarityWeight: 1.0,
      };
    case 'nasal-honk-1khz':
      return {
        boxQ: 1.6,
        boxDynamicWeight: 0.22,
        nasalQ: 2.8,
        clarityShelfHz: 3600,
        clarityWeight: 0.95,
      };
    case 'podcast-clarity-sculpt':
      return {
        boxQ: 1.25,
        boxDynamicWeight: 0.28,
        nasalQ: 2.0,
        clarityShelfHz: 3000,
        clarityWeight: 1.15,
      };
    case 'lavalier-chest-rescue':
      return {
        boxQ: 1.1,
        boxDynamicWeight: 0.45,
        nasalQ: 2.4,
        clarityShelfHz: 3400,
        clarityWeight: 1.1,
      };
    default:
      return {
        boxQ: 1.35,
        boxDynamicWeight: 0.3,
        nasalQ: 2.2,
        clarityShelfHz: 3200,
        clarityWeight: 1.0,
      };
  }
}

export function sanitizeAudioDialogueDeboxerClarityMode(
  mode: unknown,
): AudioDialogueDeboxerClarityMode {
  switch (mode) {
    case 'room-debox-250hz':
    case 'nasal-honk-1khz':
    case 'podcast-clarity-sculpt':
    case 'lavalier-chest-rescue':
      return mode;
    default:
      return 'room-debox-250hz';
  }
}

export function getAudioDialogueDeboxerClarityModeLabel(
  mode: AudioDialogueDeboxerClarityMode,
): string {
  switch (mode) {
    case 'room-debox-250hz':
      return 'Room De-Box 250 Hz';
    case 'nasal-honk-1khz':
      return 'Nasal Honk 1 kHz';
    case 'podcast-clarity-sculpt':
      return 'Podcast Clarity Sculpt';
    case 'lavalier-chest-rescue':
      return 'Lavalier Chest Rescue';
    default:
      return 'Room De-Box 250 Hz';
  }
}

export function sanitizeAudioDialogueDeboxerClarityConfig(
  input?: Partial<AudioDialogueDeboxerClarityConfig> | null,
): Readonly<AudioDialogueDeboxerClarityConfig> {
  const src = input ?? {};
  const enabled = Boolean(src.enabled);
  const mode = sanitizeAudioDialogueDeboxerClarityMode(src.mode);
  const boxFreqHz = roundTo(
    clampFinite(
      src.boxFreqHz,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.boxFreqHz,
      MIN_BOX_FREQ_HZ,
      MAX_BOX_FREQ_HZ,
    ),
    0,
  );
  const boxCutDb = roundTo(
    clampFinite(
      src.boxCutDb,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.boxCutDb,
      MIN_BOX_CUT_DB,
      MAX_BOX_CUT_DB,
    ),
    1,
  );
  const nasalFreqHz = roundTo(
    clampFinite(
      src.nasalFreqHz,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.nasalFreqHz,
      MIN_NASAL_FREQ_HZ,
      MAX_NASAL_FREQ_HZ,
    ),
    0,
  );
  const nasalCutDb = roundTo(
    clampFinite(
      src.nasalCutDb,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.nasalCutDb,
      MIN_NASAL_CUT_DB,
      MAX_NASAL_CUT_DB,
    ),
    1,
  );
  const clarityBoostDb = roundTo(
    clampFinite(
      src.clarityBoostDb,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.clarityBoostDb,
      MIN_CLARITY_BOOST_DB,
      MAX_CLARITY_BOOST_DB,
    ),
    1,
  );
  const highPassHz = roundTo(
    clampFinite(
      src.highPassHz,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.highPassHz,
      MIN_HIGH_PASS_HZ,
      MAX_HIGH_PASS_HZ,
    ),
    0,
  );
  const mix = roundTo(
    clampFinite(
      src.mix,
      DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG.mix,
      MIN_MIX_PCT,
      MAX_MIX_PCT,
    ),
    1,
  );

  return Object.freeze({
    enabled,
    mode,
    boxFreqHz,
    boxCutDb,
    nasalFreqHz,
    nasalCutDb,
    clarityBoostDb,
    highPassHz,
    mix,
  });
}

export function createBypassAudioDialogueDeboxerClarityConfig(): Readonly<AudioDialogueDeboxerClarityConfig> {
  return DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG;
}

export const AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS: readonly AudioDialogueDeboxerClarityPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'podcast-debox-clean',
      label: 'Podcast De-Box Clean',
      description:
        'Carves 250 Hz untreated room mud with an 80 Hz rumble high-pass and crisp 3.0 dB vocal presence shelf.',
      config: sanitizeAudioDialogueDeboxerClarityConfig({
        enabled: true,
        mode: 'room-debox-250hz',
        boxFreqHz: 250,
        boxCutDb: -5.5,
        nasalFreqHz: 1100,
        nasalCutDb: -2.0,
        clarityBoostDb: 3.0,
        highPassHz: 80,
        mix: 82,
      }),
    }),
    Object.freeze({
      id: 'lavalier-mic-rescue',
      label: 'Lavalier Mic Rescue',
      description:
        'Tames heavy lapel chest resonance around 290 Hz, tightens 100 Hz handling rumble, and restores 4.5 dB articulation.',
      config: sanitizeAudioDialogueDeboxerClarityConfig({
        enabled: true,
        mode: 'lavalier-chest-rescue',
        boxFreqHz: 290,
        boxCutDb: -8.0,
        nasalFreqHz: 1250,
        nasalCutDb: -3.5,
        clarityBoostDb: 4.5,
        highPassHz: 100,
        mix: 88,
      }),
    }),
    Object.freeze({
      id: 'nasal-vocal-tamer',
      label: 'Nasal Vocal Tamer',
      description:
        'Focused narrow-Q notch at 1.05 kHz to eliminate nasal honk and telephone resonance with gentle 240 Hz de-boxing.',
      config: sanitizeAudioDialogueDeboxerClarityConfig({
        enabled: true,
        mode: 'nasal-honk-1khz',
        boxFreqHz: 240,
        boxCutDb: -3.5,
        nasalFreqHz: 1050,
        nasalCutDb: -7.5,
        clarityBoostDb: 2.5,
        highPassHz: 75,
        mix: 80,
      }),
    }),
    Object.freeze({
      id: 'broadcast-dialogue-polish',
      label: 'Broadcast Dialogue Polish',
      description:
        'Balanced studio voiceover contour combining 90 Hz HPF, subtle low-mid clarity carve, and polished 4.0 dB presence.',
      config: sanitizeAudioDialogueDeboxerClarityConfig({
        enabled: true,
        mode: 'podcast-clarity-sculpt',
        boxFreqHz: 270,
        boxCutDb: -4.5,
        nasalFreqHz: 1350,
        nasalCutDb: -2.5,
        clarityBoostDb: 4.0,
        highPassHz: 90,
        mix: 76,
      }),
    }),
  ]);

export const AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESET_MAP: ReadonlyMap<
  string,
  AudioDialogueDeboxerClarityPreset
> = new Map(AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioDialogueDeboxerClarityPresetById(
  id: unknown,
): AudioDialogueDeboxerClarityPreset | null {
  if (typeof id !== 'string') return null;
  return AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESET_MAP.get(id) ?? null;
}

function createBiquadState(): BiquadState {
  return { z1: 0, z2: 0 };
}

function applyBiquad(x: number, coeffs: BiquadCoeffs, state: BiquadState): number {
  const y = coeffs.b0 * x + state.z1;
  state.z1 = coeffs.b1 * x - coeffs.a1 * y + state.z2;
  state.z2 = coeffs.b2 * x - coeffs.a2 * y;
  return y;
}

function designHighPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const fc = Math.max(10, Math.min(freqHz, sampleRate * 0.45));
  const w0 = (TWO_PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / (2 * a0),
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / (2 * a0),
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function designPeakingBiquad(
  freqHz: number,
  q: number,
  gainDb: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const fc = Math.max(20, Math.min(freqHz, sampleRate * 0.45));
  const w0 = (TWO_PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const a = Math.pow(10, gainDb / 40);
  const alpha = sinW0 / (2 * Math.max(0.3, q));
  const a0 = 1 + alpha / a;
  return {
    b0: (1 + alpha * a) / a0,
    b1: (-2 * cosW0) / a0,
    b2: (1 - alpha * a) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha / a) / a0,
  };
}

function designBandPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const fc = Math.max(20, Math.min(freqHz, sampleRate * 0.45));
  const w0 = (TWO_PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.4, q));
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function designHighShelfBiquad(
  freqHz: number,
  slope: number,
  gainDb: number,
  sampleRate: number,
): BiquadCoeffs {
  if (Math.abs(gainDb) < 0.01) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const fc = Math.max(200, Math.min(freqHz, sampleRate * 0.45));
  const w0 = (TWO_PI * fc) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const a = Math.pow(10, gainDb / 40);
  const s = Math.max(0.25, Math.min(2, slope));
  const sqrtA = Math.sqrt(a);
  const alpha = (sinW0 / 2) * Math.sqrt((a + 1 / a) * (1 / s - 1) + 2);
  const twoSqrtAAlpha = 2 * sqrtA * alpha;
  const a0 = a + 1 - (a - 1) * cosW0 + twoSqrtAAlpha;
  return {
    b0: (a * (a + 1 + (a - 1) * cosW0 + twoSqrtAAlpha)) / a0,
    b1: (-2 * a * (a - 1 + (a + 1) * cosW0)) / a0,
    b2: (a * (a + 1 + (a - 1) * cosW0 - twoSqrtAAlpha)) / a0,
    a1: (2 * (a - 1 - (a + 1) * cosW0)) / a0,
    a2: (a + 1 - (a - 1) * cosW0 - twoSqrtAAlpha) / a0,
  };
}

function computeBandMetrics(
  left: Float32Array,
  right: Float32Array,
  length: number,
  sampleRate: number,
  boxFreqHz: number,
  nasalFreqHz: number,
  clarityShelfHz: number,
): {
  readonly rmsDb: number;
  readonly peakLinear: number;
  readonly boxBandRmsDb: number;
  readonly nasalBandRmsDb: number;
  readonly clarityBandRmsDb: number;
} {
  if (length <= 0) {
    return {
      rmsDb: MIN_DB,
      peakLinear: 0,
      boxBandRmsDb: MIN_DB,
      nasalBandRmsDb: MIN_DB,
      clarityBandRmsDb: MIN_DB,
    };
  }

  const boxBp = designBandPassBiquad(boxFreqHz, 1.5, sampleRate);
  const nasalBp = designBandPassBiquad(nasalFreqHz, 2.2, sampleRate);
  const clarityHp = designHighPassBiquad(clarityShelfHz, BUTTERWORTH_Q, sampleRate);

  const boxStL = createBiquadState();
  const boxStR = createBiquadState();
  const nasalStL = createBiquadState();
  const nasalStR = createBiquadState();
  const clarityStL = createBiquadState();
  const clarityStR = createBiquadState();

  let sumSq = 0;
  let boxSumSq = 0;
  let nasalSumSq = 0;
  let claritySumSq = 0;
  let peakLinear = 0;

  for (let i = 0; i < length; i += 1) {
    const rawL = left[i] ?? 0;
    const rawR = right[i] ?? 0;
    const l = Number.isFinite(rawL) ? rawL : 0;
    const r = Number.isFinite(rawR) ? rawR : 0;

    sumSq += 0.5 * (l * l + r * r);
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peakLinear) peakLinear = absL;
    if (absR > peakLinear) peakLinear = absR;

    const bL = applyBiquad(l, boxBp, boxStL);
    const bR = applyBiquad(r, boxBp, boxStR);
    boxSumSq += 0.5 * (bL * bL + bR * bR);

    const nL = applyBiquad(l, nasalBp, nasalStL);
    const nR = applyBiquad(r, nasalBp, nasalStR);
    nasalSumSq += 0.5 * (nL * nL + nR * nR);

    const cL = applyBiquad(l, clarityHp, clarityStL);
    const cR = applyBiquad(r, clarityHp, clarityStR);
    claritySumSq += 0.5 * (cL * cL + cR * cR);
  }

  return {
    rmsDb: roundTo(linearToDb(Math.sqrt(sumSq / length)), 2),
    peakLinear: roundTo(peakLinear, 6),
    boxBandRmsDb: roundTo(linearToDb(Math.sqrt(boxSumSq / length)), 2),
    nasalBandRmsDb: roundTo(linearToDb(Math.sqrt(nasalSumSq / length)), 2),
    clarityBandRmsDb: roundTo(linearToDb(Math.sqrt(claritySumSq / length)), 2),
  };
}

export function processAudioDialogueDeboxerClarityStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDialogueDeboxerClarityConfig> | null,
): AudioDialogueDeboxerClarityStereoResult {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioDialogueDeboxerClarityConfig(rawConfig);
  const voicing = getModeVoicing(config.mode);
  const length = Math.min(left.length, right.length);
  const bypassed = !config.enabled || config.mix <= 0 || length === 0;

  if (bypassed) {
    const outLeft = new Float32Array(left);
    const outRight = new Float32Array(right);
    const metrics = computeBandMetrics(
      outLeft,
      outRight,
      length,
      safeRate,
      config.boxFreqHz,
      config.nasalFreqHz,
      voicing.clarityShelfHz,
    );
    const telemetry: AudioDialogueDeboxerClarityTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      boxAttenuationDb: 0,
      nasalAttenuationDb: 0,
      clarityLiftDb: 0,
      peakCeilingLinear: metrics.peakLinear,
      activeMode: config.mode,
      bypassed: true,
      ceilingSafe: metrics.peakLinear <= 0.99,
    });
    return Object.freeze({
      left: outLeft,
      right: outRight,
      sampleRate: safeRate,
      config,
      bypassed: true,
      telemetry,
    });
  }

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  // Measure input band energy to deterministically scale dynamic box-resonance cut
  const inputMetrics = computeBandMetrics(
    left,
    right,
    length,
    safeRate,
    config.boxFreqHz,
    config.nasalFreqHz,
    voicing.clarityShelfHz,
  );

  // Dynamic box-resonance extra dip when box band energy is prominent relative to overall RMS
  const boxExcessDb = Math.max(0, Math.min(6, inputMetrics.boxBandRmsDb - inputMetrics.rmsDb + 9));
  const dynamicExtraBoxCutDb =
    config.boxCutDb < 0 ? -(boxExcessDb * voicing.boxDynamicWeight * (Math.abs(config.boxCutDb) / 15)) : 0;
  const effectiveBoxCutDb = Math.max(-18, config.boxCutDb + dynamicExtraBoxCutDb);
  const effectiveClarityBoostDb = Math.min(10.5, config.clarityBoostDb * voicing.clarityWeight);

  const hpCoeffs = designHighPassBiquad(config.highPassHz, BUTTERWORTH_Q, safeRate);
  const boxCoeffs = designPeakingBiquad(
    config.boxFreqHz,
    voicing.boxQ,
    effectiveBoxCutDb,
    safeRate,
  );
  const nasalCoeffs = designPeakingBiquad(
    config.nasalFreqHz,
    voicing.nasalQ,
    config.nasalCutDb,
    safeRate,
  );
  const clarityCoeffs = designHighShelfBiquad(
    voicing.clarityShelfHz,
    0.75,
    effectiveClarityBoostDb,
    safeRate,
  );

  const hpL = createBiquadState();
  const hpR = createBiquadState();
  const boxL = createBiquadState();
  const boxR = createBiquadState();
  const nasalL = createBiquadState();
  const nasalR = createBiquadState();
  const clarityL = createBiquadState();
  const clarityR = createBiquadState();

  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  for (let i = 0; i < length; i += 1) {
    const rawL = left[i] ?? 0;
    const rawR = right[i] ?? 0;
    const dryL = Number.isFinite(rawL) ? rawL : 0;
    const dryR = Number.isFinite(rawR) ? rawR : 0;

    // 1. Sub-bass & plosive RBJ high-pass filter
    let sigL = applyBiquad(dryL, hpCoeffs, hpL);
    let sigR = applyBiquad(dryR, hpCoeffs, hpR);

    // 2. Dynamic/parametric box-resonance dip (150..500 Hz)
    sigL = applyBiquad(sigL, boxCoeffs, boxL);
    sigR = applyBiquad(sigR, boxCoeffs, boxR);

    // 3. Nasal honk notch (700..2200 Hz)
    sigL = applyBiquad(sigL, nasalCoeffs, nasalL);
    sigR = applyBiquad(sigR, nasalCoeffs, nasalR);

    // 4. Vocal presence & clarity high-shelf
    sigL = applyBiquad(sigL, clarityCoeffs, clarityL);
    sigR = applyBiquad(sigR, clarityCoeffs, clarityR);

    // 5. Parallel dry/wet blend + Float32 soft-knee ceiling strictly <= 0.99
    outLeft[i] = softLimitSample(dryL * dryMix + sigL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + sigR * wetMix);
  }

  const outputMetrics = computeBandMetrics(
    outLeft,
    outRight,
    length,
    safeRate,
    config.boxFreqHz,
    config.nasalFreqHz,
    voicing.clarityShelfHz,
  );

  const telemetry: AudioDialogueDeboxerClarityTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    boxAttenuationDb: roundTo(outputMetrics.boxBandRmsDb - inputMetrics.boxBandRmsDb, 2),
    nasalAttenuationDb: roundTo(outputMetrics.nasalBandRmsDb - inputMetrics.nasalBandRmsDb, 2),
    clarityLiftDb: roundTo(outputMetrics.clarityBandRmsDb - inputMetrics.clarityBandRmsDb, 2),
    peakCeilingLinear: outputMetrics.peakLinear,
    activeMode: config.mode,
    bypassed: false,
    ceilingSafe: outputMetrics.peakLinear <= 0.99,
  });

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioDialogueDeboxerClarityTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDialogueDeboxerClarityConfig> | null,
): Readonly<AudioDialogueDeboxerClarityTelemetry> {
  return processAudioDialogueDeboxerClarityStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioDialogueDeboxerClarityFiltergraph(
  rawConfig?: Partial<AudioDialogueDeboxerClarityConfig> | null,
): string {
  const config = sanitizeAudioDialogueDeboxerClarityConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'anull';

  const voicing = getModeVoicing(config.mode);
  const wetScale = config.mix / 100;
  const scaledBoxCutDb = roundTo(config.boxCutDb * wetScale, 2);
  const scaledNasalCutDb = roundTo(config.nasalCutDb * wetScale, 2);
  const scaledClarityDb = roundTo(
    Math.min(10.5, config.clarityBoostDb * voicing.clarityWeight * wetScale),
    2,
  );

  const stages: string[] = [
    `highpass=f=${Math.round(config.highPassHz)}:poles=2`,
    `equalizer=f=${Math.round(config.boxFreqHz)}:t=q:w=${voicing.boxQ.toFixed(2)}:g=${scaledBoxCutDb.toFixed(2)}`,
    `equalizer=f=${Math.round(config.nasalFreqHz)}:t=q:w=${voicing.nasalQ.toFixed(2)}:g=${scaledNasalCutDb.toFixed(2)}`,
    `treble=g=${scaledClarityDb.toFixed(2)}:f=${Math.round(voicing.clarityShelfHz)}:t=s:w=0.75`,
    'alimiter=limit=0.99:level=false',
  ];

  return stages.join(',');
}

export function summarizeAudioDialogueDeboxerClarityConfig(
  rawConfig?: Partial<AudioDialogueDeboxerClarityConfig> | null,
): string {
  const config = sanitizeAudioDialogueDeboxerClarityConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'Bypass (flat response)';

  const modeLabel = getAudioDialogueDeboxerClarityModeLabel(config.mode);
  return `${modeLabel} · HPF ${Math.round(config.highPassHz)} Hz · Box ${Math.round(config.boxFreqHz)} Hz (${config.boxCutDb.toFixed(1)} dB) · Nasal ${Math.round(config.nasalFreqHz)} Hz (${config.nasalCutDb.toFixed(1)} dB) · Clarity +${config.clarityBoostDb.toFixed(1)} dB · Mix ${Math.round(config.mix)}%`;
}

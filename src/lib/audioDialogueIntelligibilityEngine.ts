/**
 * Pro-NLE Phase 115 — Pure Zero-Dependency Audio Broadcast Dialogue Intelligibility Enhancer,
 * Spectral Formant Presence & Consonant Clarity Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - 4 switch-validated operating modes:
 *   'broadcast-speech-focus' | 'consonant-articulation' | 'formant-presence-lift' | 'noisy-room-clarity'
 * - 2-pole rumble/proximity high-pass filter (lowCutHz: 40..200 Hz)
 * - Biquad mud/chest notch dip (mudCutDb: -12..0 dB around 260..330 Hz)
 * - Vocal formant presence biquad bell (formantBoostDb: 0..10 dB around 2.4..3.2 kHz)
 * - Transient-aware dynamic consonant articulation lift (4.5..6.5 kHz, consonantClarityPct: 0..100%)
 * - Gentle sibilance guard (6.8..8.5 kHz, sibilanceGuardPct: 0..100%) keeping fricatives smooth
 * - Output trim (outputTrimDb: -12..6 dB), parallel dry/wet mix (dryWetMix: 0..100%),
 *   and Float32 soft-knee ceiling strictly <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - Zero Math.random(), zero dynamic plain-object bracket indexing, zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, dryWetMix <= 0, or empty buffers
 */

export type AudioDialogueIntelligibilityMode =
  | 'broadcast-speech-focus'
  | 'consonant-articulation'
  | 'formant-presence-lift'
  | 'noisy-room-clarity';

export type AudioDialogueIntelligibilityPresetId =
  | 'broadcast-anchor-clarity'
  | 'crisp-consonant-articulation'
  | 'warm-formant-presence'
  | 'noisy-room-speech-rescue';

export interface AudioDialogueIntelligibilityConfig {
  readonly enabled: boolean;
  readonly mode: AudioDialogueIntelligibilityMode;
  /** Rumble / proximity-effect high-pass cutoff in Hz (40..200). */
  readonly lowCutHz: number;
  /** Low-mid mud / chest notch cut in dB (-12..0) centered around 260..330 Hz. */
  readonly mudCutDb: number;
  /** Vocal formant presence bell boost in dB (0..10) centered around 2.4..3.2 kHz. */
  readonly formantBoostDb: number;
  /** Transient-aware 4..7 kHz consonant articulation lift percentage (0..100). */
  readonly consonantClarityPct: number;
  /** High-frequency fricative / sibilance guard percentage (0..100). */
  readonly sibilanceGuardPct: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet mix percentage (0..100). 0 = bit-identical bypass. */
  readonly dryWetMix: number;
}

export interface AudioDialogueIntelligibilityPreset {
  readonly id: AudioDialogueIntelligibilityPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDialogueIntelligibilityConfig>;
}

export interface AudioDialogueIntelligibilityTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly formantBandGainDb: number;
  readonly consonantLiftDb: number;
  readonly maxSibilanceAttenDb: number;
  readonly intelligibilityIndexPct: number;
  readonly lowCutHz: number;
  readonly mudCutDb: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioDialogueIntelligibilityMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioDialogueIntelligibilityStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioDialogueIntelligibilityConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioDialogueIntelligibilityTelemetry>;
}

interface ModeIntelligibilityProfile {
  readonly mudFreqHz: number;
  readonly mudQ: number;
  readonly formantFreqHz: number;
  readonly formantQ: number;
  readonly consonantFreqHz: number;
  readonly consonantQ: number;
  readonly sibilanceFreqHz: number;
  readonly consonantBoostScale: number;
  readonly sibilanceThreshold: number;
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
const MIN_LOW_CUT_HZ = 40;
const MAX_LOW_CUT_HZ = 200;
const MIN_MUD_CUT_DB = -12;
const MAX_MUD_CUT_DB = 0;
const MIN_FORMANT_BOOST_DB = 0;
const MAX_FORMANT_BOOST_DB = 10;
const MIN_PCT = 0;
const MAX_PCT = 100;
const MIN_OUTPUT_TRIM_DB = -12;
const MAX_OUTPUT_TRIM_DB = 6;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;

export const AUDIO_DIALOGUE_INTELLIGIBILITY_MODES: readonly AudioDialogueIntelligibilityMode[] =
  Object.freeze([
    'broadcast-speech-focus',
    'consonant-articulation',
    'formant-presence-lift',
    'noisy-room-clarity',
  ]);

export const DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG: Readonly<AudioDialogueIntelligibilityConfig> =
  Object.freeze({
    enabled: false,
    mode: 'broadcast-speech-focus',
    lowCutHz: 85,
    mudCutDb: -3.0,
    formantBoostDb: 3.5,
    consonantClarityPct: 45,
    sibilanceGuardPct: 40,
    outputTrimDb: 0,
    dryWetMix: 100,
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

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, db / 20);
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

function hzToAlpha(hz: number, sampleRate: number): number {
  const safeHz = Math.max(5, Math.min(hz, sampleRate * 0.44));
  return 1 - Math.exp((-TWO_PI * safeHz) / sampleRate);
}

function createBiquadState(): BiquadState {
  return { z1: 0, z2: 0 };
}

function processBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function designHighPassBiquad(freqHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const safeFreq = Math.max(20, Math.min(freqHz, sampleRate * 0.42));
  const w0 = (TWO_PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cosW0) * 0.5) / a0,
    b1: -(1 + cosW0) / a0,
    b2: ((1 + cosW0) * 0.5) / a0,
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
  if (Math.abs(gainDb) < 1e-4) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const safeFreq = Math.max(40, Math.min(freqHz, sampleRate * 0.44));
  const w0 = (TWO_PI * safeFreq) / sampleRate;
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
  const safeFreq = Math.max(80, Math.min(freqHz, sampleRate * 0.44));
  const w0 = (TWO_PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.35, q));
  const a0 = 1 + alpha;
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function getModeIntelligibilityProfile(
  mode: AudioDialogueIntelligibilityMode,
): ModeIntelligibilityProfile {
  switch (mode) {
    case 'broadcast-speech-focus':
      return {
        mudFreqHz: 290,
        mudQ: 1.15,
        formantFreqHz: 2750,
        formantQ: 1.05,
        consonantFreqHz: 5200,
        consonantQ: 0.95,
        sibilanceFreqHz: 7600,
        consonantBoostScale: 1.0,
        sibilanceThreshold: 0.085,
      };
    case 'consonant-articulation':
      return {
        mudFreqHz: 310,
        mudQ: 1.25,
        formantFreqHz: 3100,
        formantQ: 1.15,
        consonantFreqHz: 5600,
        consonantQ: 1.05,
        sibilanceFreqHz: 7900,
        consonantBoostScale: 1.3,
        sibilanceThreshold: 0.075,
      };
    case 'formant-presence-lift':
      return {
        mudFreqHz: 265,
        mudQ: 1.05,
        formantFreqHz: 2450,
        formantQ: 0.95,
        consonantFreqHz: 4800,
        consonantQ: 0.9,
        sibilanceFreqHz: 7400,
        consonantBoostScale: 0.85,
        sibilanceThreshold: 0.09,
      };
    case 'noisy-room-clarity':
      return {
        mudFreqHz: 330,
        mudQ: 1.35,
        formantFreqHz: 2950,
        formantQ: 1.2,
        consonantFreqHz: 5400,
        consonantQ: 1.1,
        sibilanceFreqHz: 7700,
        consonantBoostScale: 1.15,
        sibilanceThreshold: 0.07,
      };
  }
}

export function isAudioDialogueIntelligibilityMode(
  value: unknown,
): value is AudioDialogueIntelligibilityMode {
  switch (value) {
    case 'broadcast-speech-focus':
    case 'consonant-articulation':
    case 'formant-presence-lift':
    case 'noisy-room-clarity':
      return true;
    default:
      return false;
  }
}

export function getAudioDialogueIntelligibilityModeLabel(
  mode: AudioDialogueIntelligibilityMode,
): string {
  switch (mode) {
    case 'broadcast-speech-focus':
      return 'Broadcast Speech Focus';
    case 'consonant-articulation':
      return 'Consonant Articulation';
    case 'formant-presence-lift':
      return 'Formant Presence Lift';
    case 'noisy-room-clarity':
      return 'Noisy Room Clarity';
  }
}

export function sanitizeAudioDialogueIntelligibilityConfig(
  raw?: Partial<AudioDialogueIntelligibilityConfig> | null,
): Readonly<AudioDialogueIntelligibilityConfig> {
  const mode: AudioDialogueIntelligibilityMode = isAudioDialogueIntelligibilityMode(raw?.mode)
    ? raw.mode
    : DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.mode;

  return Object.freeze({
    enabled:
      typeof raw?.enabled === 'boolean'
        ? raw.enabled
        : DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.enabled,
    mode,
    lowCutHz: roundTo(
      clampFinite(
        raw?.lowCutHz,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.lowCutHz,
        MIN_LOW_CUT_HZ,
        MAX_LOW_CUT_HZ,
      ),
      1,
    ),
    mudCutDb: roundTo(
      clampFinite(
        raw?.mudCutDb,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.mudCutDb,
        MIN_MUD_CUT_DB,
        MAX_MUD_CUT_DB,
      ),
      2,
    ),
    formantBoostDb: roundTo(
      clampFinite(
        raw?.formantBoostDb,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.formantBoostDb,
        MIN_FORMANT_BOOST_DB,
        MAX_FORMANT_BOOST_DB,
      ),
      2,
    ),
    consonantClarityPct: roundTo(
      clampFinite(
        raw?.consonantClarityPct,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.consonantClarityPct,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
    sibilanceGuardPct: roundTo(
      clampFinite(
        raw?.sibilanceGuardPct,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.sibilanceGuardPct,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
    outputTrimDb: roundTo(
      clampFinite(
        raw?.outputTrimDb,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.outputTrimDb,
        MIN_OUTPUT_TRIM_DB,
        MAX_OUTPUT_TRIM_DB,
      ),
      2,
    ),
    dryWetMix: roundTo(
      clampFinite(
        raw?.dryWetMix,
        DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG.dryWetMix,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
  });
}

export function createBypassAudioDialogueIntelligibilityConfig(
  mode: AudioDialogueIntelligibilityMode = 'broadcast-speech-focus',
): Readonly<AudioDialogueIntelligibilityConfig> {
  return sanitizeAudioDialogueIntelligibilityConfig({
    ...DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG,
    enabled: false,
    mode,
    dryWetMix: 0,
  });
}

const RAW_PRESETS: readonly AudioDialogueIntelligibilityPreset[] = [
  Object.freeze({
    id: 'broadcast-anchor-clarity',
    label: 'Broadcast Anchor Clarity',
    description:
      'Balanced 85 Hz rumble roll-off, -3.0 dB chest mud notch, +3.5 dB vocal formant presence, and gentle sibilance guard for news and podcasts.',
    config: sanitizeAudioDialogueIntelligibilityConfig({
      enabled: true,
      mode: 'broadcast-speech-focus',
      lowCutHz: 85,
      mudCutDb: -3.0,
      formantBoostDb: 3.5,
      consonantClarityPct: 45,
      sibilanceGuardPct: 40,
      outputTrimDb: 0,
      dryWetMix: 100,
    }),
  }),
  Object.freeze({
    id: 'crisp-consonant-articulation',
    label: 'Crisp Consonant Articulation',
    description:
      'Transient-aware 4–7 kHz consonant clarity lift (75%) with 55% fricative sibilance guard so muted lapel and shotgun dialogue cuts cleanly.',
    config: sanitizeAudioDialogueIntelligibilityConfig({
      enabled: true,
      mode: 'consonant-articulation',
      lowCutHz: 95,
      mudCutDb: -2.5,
      formantBoostDb: 2.5,
      consonantClarityPct: 75,
      sibilanceGuardPct: 55,
      outputTrimDb: -0.5,
      dryWetMix: 95,
    }),
  }),
  Object.freeze({
    id: 'warm-formant-presence',
    label: 'Warm Formant Presence',
    description:
      'Rich +5.0 dB upper-mid vocal formant presence around 2.45 kHz with a gentle -1.5 dB mud dip for warm, intimate narration and voiceovers.',
    config: sanitizeAudioDialogueIntelligibilityConfig({
      enabled: true,
      mode: 'formant-presence-lift',
      lowCutHz: 75,
      mudCutDb: -1.5,
      formantBoostDb: 5.0,
      consonantClarityPct: 35,
      sibilanceGuardPct: 35,
      outputTrimDb: -0.5,
      dryWetMix: 90,
    }),
  }),
  Object.freeze({
    id: 'noisy-room-speech-rescue',
    label: 'Noisy Room Speech Rescue',
    description:
      'Aggressive 120 Hz rumble cut and -5.5 dB boxy room-mud dip paired with +4.5 dB formant lift and 60% consonant articulation for field interviews.',
    config: sanitizeAudioDialogueIntelligibilityConfig({
      enabled: true,
      mode: 'noisy-room-clarity',
      lowCutHz: 120,
      mudCutDb: -5.5,
      formantBoostDb: 4.5,
      consonantClarityPct: 60,
      sibilanceGuardPct: 50,
      outputTrimDb: 0.5,
      dryWetMix: 100,
    }),
  }),
];

export const AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS: readonly AudioDialogueIntelligibilityPreset[] =
  Object.freeze(RAW_PRESETS);

export const AUDIO_DIALOGUE_INTELLIGIBILITY_PRESET_MAP: ReadonlyMap<
  string,
  AudioDialogueIntelligibilityPreset
> = new Map(AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioDialogueIntelligibilityPresetById(
  id: unknown,
): AudioDialogueIntelligibilityPreset | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return AUDIO_DIALOGUE_INTELLIGIBILITY_PRESET_MAP.get(id) ?? null;
}

function computeStereoRmsAndPeak(
  left: Float32Array,
  right: Float32Array,
  length: number,
): { rmsDb: number; peakLinear: number } {
  if (length === 0) {
    return { rmsDb: MIN_DB, peakLinear: 0 };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const l = left[i];
    const r = right[i];
    sumSq += 0.5 * (l * l + r * r);
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  return {
    rmsDb: roundTo(linearToDb(Math.sqrt(sumSq / length)), 2),
    peakLinear: roundTo(peak, 4),
  };
}

export function processAudioDialogueIntelligibilityStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDialogueIntelligibilityConfig> | null,
): Readonly<AudioDialogueIntelligibilityStereoResult> {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioDialogueIntelligibilityConfig(rawConfig);
  const length = Math.min(left.length, right.length);
  const bypassed = !config.enabled || config.dryWetMix <= 0 || length === 0;

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  if (bypassed) {
    for (let i = 0; i < length; i++) {
      outLeft[i] = left[i];
      outRight[i] = right[i];
    }
    const metrics = computeStereoRmsAndPeak(outLeft, outRight, length);
    const telemetry: AudioDialogueIntelligibilityTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      formantBandGainDb: 0,
      consonantLiftDb: 0,
      maxSibilanceAttenDb: 0,
      intelligibilityIndexPct: 0,
      lowCutHz: config.lowCutHz,
      mudCutDb: 0,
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

  const inputMetrics = computeStereoRmsAndPeak(left, right, length);
  const profile = getModeIntelligibilityProfile(config.mode);

  const hpfCoeffs = designHighPassBiquad(config.lowCutHz, 0.7071, safeRate);
  const mudCoeffs = designPeakingBiquad(profile.mudFreqHz, profile.mudQ, config.mudCutDb, safeRate);
  const formantCoeffs = designPeakingBiquad(
    profile.formantFreqHz,
    profile.formantQ,
    config.formantBoostDb,
    safeRate,
  );
  const consonantBandCoeffs = designBandPassBiquad(
    profile.consonantFreqHz,
    profile.consonantQ,
    safeRate,
  );
  const sibilanceBandCoeffs = designBandPassBiquad(profile.sibilanceFreqHz, 1.8, safeRate);

  const hpfL = createBiquadState();
  const hpfR = createBiquadState();
  const mudL = createBiquadState();
  const mudR = createBiquadState();
  const formantL = createBiquadState();
  const formantR = createBiquadState();
  const consonantL = createBiquadState();
  const consonantR = createBiquadState();
  const sibilanceL = createBiquadState();
  const sibilanceR = createBiquadState();

  const fastEnvAlpha = hzToAlpha(220, safeRate);
  const slowEnvAlpha = hzToAlpha(18, safeRate);
  const sibAttackAlpha = hzToAlpha(400, safeRate);
  const sibReleaseAlpha = hzToAlpha(35, safeRate);

  let consFastEnv = 0;
  let consSlowEnv = 0;
  let sibEnv = 0;

  const consonantScale = (config.consonantClarityPct / 100) * profile.consonantBoostScale;
  const sibGuardStrength = config.sibilanceGuardPct / 100;
  const trimLinear = dbToLinear(config.outputTrimDb);
  const wetMix = config.dryWetMix / 100;
  const dryMix = 1 - wetMix;

  let maxConsonantBoostLinear = 1;
  let minSibilanceGain = 1;

  for (let i = 0; i < length; i++) {
    const dryL = Number.isFinite(left[i]) ? left[i] : 0;
    const dryR = Number.isFinite(right[i]) ? right[i] : 0;

    // 1. Rumble / proximity 2-pole HPF
    const hpL = processBiquad(dryL, hpfCoeffs, hpfL);
    const hpR = processBiquad(dryR, hpfCoeffs, hpfR);

    // 2. Mud / chest notch dip (~265..330 Hz)
    const cleanL = processBiquad(hpL, mudCoeffs, mudL);
    const cleanR = processBiquad(hpR, mudCoeffs, mudR);

    // 3. Vocal formant presence bell (~2.45..3.1 kHz)
    const presentL = processBiquad(cleanL, formantCoeffs, formantL);
    const presentR = processBiquad(cleanR, formantCoeffs, formantR);

    // 4. Transient-aware dynamic consonant articulation lift (4..7 kHz)
    const consBandL = processBiquad(presentL, consonantBandCoeffs, consonantL);
    const consBandR = processBiquad(presentR, consonantBandCoeffs, consonantR);
    const consMag = 0.5 * (Math.abs(consBandL) + Math.abs(consBandR));
    consFastEnv += fastEnvAlpha * (consMag - consFastEnv);
    consSlowEnv += slowEnvAlpha * (consMag - consSlowEnv);

    const transientDelta = Math.max(0, consFastEnv - consSlowEnv);
    const transientRatio = Math.min(1, transientDelta / (consSlowEnv + 0.012));
    const consonantAddGain = consonantScale * (0.35 + 0.95 * transientRatio);
    const effectiveConsGain = 1 + consonantAddGain;
    if (effectiveConsGain > maxConsonantBoostLinear) {
      maxConsonantBoostLinear = effectiveConsGain;
    }

    let articulatedL = presentL + consBandL * consonantAddGain;
    let articulatedR = presentR + consBandR * consonantAddGain;

    // 5. Gentle sibilance guard (6.8..8.5 kHz) keeping fricatives smooth
    if (sibGuardStrength > 0) {
      const sibBandL = processBiquad(articulatedL, sibilanceBandCoeffs, sibilanceL);
      const sibBandR = processBiquad(articulatedR, sibilanceBandCoeffs, sibilanceR);
      const sibMag = 0.5 * (Math.abs(sibBandL) + Math.abs(sibBandR));
      sibEnv += (sibMag > sibEnv ? sibAttackAlpha : sibReleaseAlpha) * (sibMag - sibEnv);

      if (sibEnv > profile.sibilanceThreshold) {
        const overRatio =
          (sibEnv - profile.sibilanceThreshold) / (sibEnv + profile.sibilanceThreshold);
        const reduction = Math.min(0.68, overRatio * sibGuardStrength * 1.15);
        const sibGain = 1 - reduction;
        if (sibGain < minSibilanceGain) {
          minSibilanceGain = sibGain;
        }
        articulatedL -= sibBandL * reduction;
        articulatedR -= sibBandR * reduction;
      }
    }

    // 6. Output trim, parallel dry/wet mix, and <= 0.99 soft-knee ceiling
    const wetL = articulatedL * trimLinear;
    const wetR = articulatedR * trimLinear;

    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);
  }

  const outputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
  const consonantLiftDb = roundTo(
    Math.max(0, 20 * Math.log10(Math.max(1, maxConsonantBoostLinear))) * wetMix,
    2,
  );
  const maxSibilanceAttenDb = roundTo(
    Math.max(0, -20 * Math.log10(Math.max(0.1, minSibilanceGain))) * wetMix,
    2,
  );
  const formantBandGainDb = roundTo(config.formantBoostDb * wetMix, 2);

  // Heuristic 0..100 intelligibility lift index combining formant lift, mud cleanup, and consonant articulation
  const rawIndex =
    (Math.abs(config.mudCutDb) * 2.5 +
      config.formantBoostDb * 4.5 +
      config.consonantClarityPct * 0.35 +
      (config.lowCutHz - MIN_LOW_CUT_HZ) * 0.08) *
    wetMix;
  const intelligibilityIndexPct = roundTo(Math.max(0, Math.min(100, rawIndex)), 1);

  const telemetry: AudioDialogueIntelligibilityTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    formantBandGainDb,
    consonantLiftDb,
    maxSibilanceAttenDb,
    intelligibilityIndexPct,
    lowCutHz: config.lowCutHz,
    mudCutDb: roundTo(config.mudCutDb * wetMix, 2),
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

export function analyzeAudioDialogueIntelligibilityTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDialogueIntelligibilityConfig> | null,
): Readonly<AudioDialogueIntelligibilityTelemetry> {
  return processAudioDialogueIntelligibilityStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioDialogueIntelligibilityFiltergraph(
  rawConfig?: Partial<AudioDialogueIntelligibilityConfig> | null,
): string {
  const config = sanitizeAudioDialogueIntelligibilityConfig(rawConfig);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'anull';
  }

  const profile = getModeIntelligibilityProfile(config.mode);
  const wetMix = config.dryWetMix / 100;
  const stages: string[] = [];

  stages.push(`highpass=f=${Math.round(config.lowCutHz)}:poles=2`);

  const effectiveMudDb = roundTo(config.mudCutDb * wetMix, 2);
  if (Math.abs(effectiveMudDb) >= 0.05) {
    stages.push(
      `equalizer=f=${Math.round(profile.mudFreqHz)}:width_type=q:w=${profile.mudQ.toFixed(2)}:g=${effectiveMudDb.toFixed(2)}`,
    );
  }

  const effectiveFormantDb = roundTo(config.formantBoostDb * wetMix, 2);
  if (effectiveFormantDb >= 0.05) {
    stages.push(
      `equalizer=f=${Math.round(profile.formantFreqHz)}:width_type=q:w=${profile.formantQ.toFixed(2)}:g=${effectiveFormantDb.toFixed(2)}`,
    );
  }

  const effectiveConsonantDb = roundTo(
    (config.consonantClarityPct / 100) * 4.5 * profile.consonantBoostScale * wetMix,
    2,
  );
  if (effectiveConsonantDb >= 0.05) {
    stages.push(
      `equalizer=f=${Math.round(profile.consonantFreqHz)}:width_type=q:w=${profile.consonantQ.toFixed(2)}:g=${effectiveConsonantDb.toFixed(2)}`,
    );
  }

  if (config.sibilanceGuardPct > 0) {
    const effectiveSibCutDb = roundTo(-(config.sibilanceGuardPct / 100) * 2.8 * wetMix, 2);
    if (Math.abs(effectiveSibCutDb) >= 0.05) {
      stages.push(
        `equalizer=f=${Math.round(profile.sibilanceFreqHz)}:width_type=q:w=1.80:g=${effectiveSibCutDb.toFixed(2)}`,
      );
    }
  }

  const effectiveTrimDb = roundTo(config.outputTrimDb * wetMix, 2);
  if (Math.abs(effectiveTrimDb) >= 0.05) {
    stages.push(`volume=${effectiveTrimDb.toFixed(2)}dB`);
  }

  stages.push('alimiter=limit=0.99:level=false');

  return stages.join(',');
}

export function summarizeAudioDialogueIntelligibilityConfig(
  rawConfig?: Partial<AudioDialogueIntelligibilityConfig> | null,
): string {
  const config = sanitizeAudioDialogueIntelligibilityConfig(rawConfig);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'Bypass (unprocessed dialogue)';
  }

  const modeLabel = getAudioDialogueIntelligibilityModeLabel(config.mode);
  const mudStr = config.mudCutDb.toFixed(1);
  const formantStr = `+${config.formantBoostDb.toFixed(1)}`;
  const trimStr =
    config.outputTrimDb >= 0 ? `+${config.outputTrimDb.toFixed(1)}` : config.outputTrimDb.toFixed(1);
  return `${modeLabel} · HPF ${Math.round(config.lowCutHz)} Hz · Mud ${mudStr} dB · Formant ${formantStr} dB · Clarity ${Math.round(config.consonantClarityPct)}% · SibGuard ${Math.round(config.sibilanceGuardPct)}% · Trim ${trimStr} dB · Mix ${Math.round(config.dryWetMix)}%`;
}

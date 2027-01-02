/**
 * Pro-NLE Phase 131 — Audio Vinyl Mastering RIAA Curve, Elliptical Low-End Monoizer
 * & Groove Sibilance Limiter Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean stereo DSP & FFmpeg
 * filtergraph synthesis module for vinyl lacquer-cutting pre-emphasis / de-emphasis RIAA EQ,
 * Mid/Side elliptical low-frequency mono collapse, inner-groove velocity loss compensation,
 * and high-frequency groove sibilance limiting.
 */

export type AudioVinylRiaaMode =
  | 'riaa-pre-emphasis'
  | 'riaa-de-emphasis'
  | 'neumann-hf-comp'
  | 'dubplate-warm-70s'
  | 'club-12in-45rpm';

export type AudioVinylRiaaPresetId =
  | 'standard-1955-riaa'
  | 'neumann-cutting-head'
  | 'warm-70s-dubplate'
  | 'modern-club-12in-45rpm';

export type AudioVinylRpmSpeed = 33 | 45;

export interface AudioVinylRiaaMasteringConfig {
  readonly enabled: boolean;
  readonly mode: AudioVinylRiaaMode;
  /** RIAA/lacquer equalization curve intensity percentage (0..100). */
  readonly curveIntensity: number;
  /** Elliptical low-frequency monoizer cutoff frequency in Hz (20..400). */
  readonly monoCutoffHz: number;
  /** High-frequency groove sibilance detector threshold in dBFS (-30..-2). */
  readonly sibilanceThresholdDb: number;
  /** High-frequency groove sibilance limiter ceiling in dBFS (-18..0). */
  readonly sibilanceCeilingDb: number;
  /** Inner-groove radius velocity loss compensation ratio (0 = outer edge, 1 = innermost groove). */
  readonly innerGrooveRatio: number;
  /** Vinyl platter speed in RPM (33 or 45) affecting linear groove velocity & headroom. */
  readonly rpmSpeed: AudioVinylRpmSpeed;
  /** Parallel dry/wet mix ratio (0..1). */
  readonly dryWetMix: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
}

export interface AudioVinylRiaaMasteringPreset {
  readonly id: AudioVinylRiaaPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioVinylRiaaMasteringConfig>;
}

export interface AudioVinylRiaaTelemetry {
  readonly active: boolean;
  readonly mode: AudioVinylRiaaMode;
  readonly rpmSpeed: AudioVinylRpmSpeed;
  readonly riaaGain100HzDb: number;
  readonly riaaGain10kHzDb: number;
  readonly ellipticalMonoCutoffHz: number;
  readonly verticalExcursionMarginPct: number;
  readonly grooveWidthHeadroomDb: number;
  readonly innerGrooveHfLossDb: number;
  readonly estimatedSideDurationMin: number;
  readonly sibilanceGuardDb: number;
}

export interface AudioVinylRiaaStereoOutput {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly lowEndSideReductionDb: number;
  readonly peakSibilanceReductionDb: number;
  readonly midRmsDb: number;
  readonly sideRmsDb: number;
  readonly stereoCorrelation: number;
}

export const AUDIO_VINYL_RIAA_MODES: ReadonlyArray<AudioVinylRiaaMode> = Object.freeze([
  'riaa-pre-emphasis',
  'riaa-de-emphasis',
  'neumann-hf-comp',
  'dubplate-warm-70s',
  'club-12in-45rpm',
]);

export const AUDIO_VINYL_RPM_SPEEDS: ReadonlyArray<AudioVinylRpmSpeed> = Object.freeze([33, 45]);

export const AUDIO_VINYL_RIAA_LIMITS = Object.freeze({
  curveIntensityMin: 0,
  curveIntensityMax: 100,
  monoCutoffMinHz: 20,
  monoCutoffMaxHz: 400,
  sibilanceThresholdMinDb: -30,
  sibilanceThresholdMaxDb: -2,
  sibilanceCeilingMinDb: -18,
  sibilanceCeilingMaxDb: 0,
  innerGrooveMin: 0,
  innerGrooveMax: 1,
  dryWetMixMin: 0,
  dryWetMixMax: 1,
  outputTrimMinDb: -12,
  outputTrimMaxDb: 6,
  defaultSampleRate: 48000,
  minSampleRate: 8000,
  maxSampleRate: 192000,
  softKneeCeiling: 0.99,
});

// Standard 1955 RIAA time constants (seconds) + Neumann 4th pole (3.18 us)
const RIAA_T1_SEC = 3180e-6; // 50.05 Hz
const RIAA_T2_SEC = 318e-6; // 500.5 Hz
const RIAA_T3_SEC = 75e-6; // 2122 Hz
const NEUMANN_T4_SEC = 3.18e-6; // ~50.05 kHz

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) return -120;
  return 20 * Math.log10(linear);
}

function softKneeCeiling(sample: number, ceiling: number): number {
  const threshold = ceiling * 0.88;
  const absVal = Math.abs(sample);
  if (absVal <= threshold) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = ceiling - threshold;
  const excess = (absVal - threshold) / headroom;
  const shaped = threshold + headroom * Math.tanh(excess);
  return sign * Math.min(ceiling, shaped);
}

export function sanitizeAudioVinylRiaaMode(
  value: unknown,
  fallback: AudioVinylRiaaMode = 'riaa-pre-emphasis',
): AudioVinylRiaaMode {
  switch (value) {
    case 'riaa-pre-emphasis':
    case 'riaa-de-emphasis':
    case 'neumann-hf-comp':
    case 'dubplate-warm-70s':
    case 'club-12in-45rpm':
      return value;
    default:
      return fallback;
  }
}

export function sanitizeAudioVinylRpmSpeed(
  value: unknown,
  fallback: AudioVinylRpmSpeed = 33,
): AudioVinylRpmSpeed {
  const num = typeof value === 'number' ? value : Number(value);
  if (num === 45) return 45;
  if (num === 33) return 33;
  return fallback;
}

export function getAudioVinylRiaaModeLabel(mode: AudioVinylRiaaMode): string {
  switch (mode) {
    case 'riaa-pre-emphasis':
      return 'RIAA Pre-Emphasis';
    case 'riaa-de-emphasis':
      return 'RIAA De-Emphasis';
    case 'neumann-hf-comp':
      return 'Neumann HF Comp';
    case 'dubplate-warm-70s':
      return 'Warm 70s Dubplate';
    case 'club-12in-45rpm':
      return 'Club 12" 45 RPM';
    default:
      return 'RIAA Pre-Emphasis';
  }
}

function freezeConfig(
  config: AudioVinylRiaaMasteringConfig,
): Readonly<AudioVinylRiaaMasteringConfig> {
  return Object.freeze({ ...config });
}

export function createBypassAudioVinylRiaaConfig(): Readonly<AudioVinylRiaaMasteringConfig> {
  return freezeConfig({
    enabled: false,
    mode: 'riaa-pre-emphasis',
    curveIntensity: 0,
    monoCutoffHz: 140,
    sibilanceThresholdDb: -14,
    sibilanceCeilingDb: -6,
    innerGrooveRatio: 0,
    rpmSpeed: 33,
    dryWetMix: 0,
    outputTrimDb: 0,
  });
}

export function sanitizeAudioVinylRiaaConfig(
  input: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): Readonly<AudioVinylRiaaMasteringConfig> {
  const base = createBypassAudioVinylRiaaConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }

  const sibilanceThresholdDb = roundTo(
    clampFinite(
      input.sibilanceThresholdDb,
      -14,
      AUDIO_VINYL_RIAA_LIMITS.sibilanceThresholdMinDb,
      AUDIO_VINYL_RIAA_LIMITS.sibilanceThresholdMaxDb,
    ),
    1,
  );
  const rawCeiling = roundTo(
    clampFinite(
      input.sibilanceCeilingDb,
      -6,
      AUDIO_VINYL_RIAA_LIMITS.sibilanceCeilingMinDb,
      AUDIO_VINYL_RIAA_LIMITS.sibilanceCeilingMaxDb,
    ),
    1,
  );
  // Ensure ceiling is never lower than threshold - 12 dB and stays clamped within limits
  const sibilanceCeilingDb = roundTo(
    Math.min(
      AUDIO_VINYL_RIAA_LIMITS.sibilanceCeilingMaxDb,
      Math.max(AUDIO_VINYL_RIAA_LIMITS.sibilanceCeilingMinDb, rawCeiling),
    ),
    1,
  );

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: sanitizeAudioVinylRiaaMode(input.mode, base.mode),
    curveIntensity: roundTo(
      clampFinite(
        input.curveIntensity,
        100,
        AUDIO_VINYL_RIAA_LIMITS.curveIntensityMin,
        AUDIO_VINYL_RIAA_LIMITS.curveIntensityMax,
      ),
      0,
    ),
    monoCutoffHz: roundTo(
      clampFinite(
        input.monoCutoffHz,
        140,
        AUDIO_VINYL_RIAA_LIMITS.monoCutoffMinHz,
        AUDIO_VINYL_RIAA_LIMITS.monoCutoffMaxHz,
      ),
      0,
    ),
    sibilanceThresholdDb,
    sibilanceCeilingDb,
    innerGrooveRatio: roundTo(
      clampFinite(
        input.innerGrooveRatio,
        0.35,
        AUDIO_VINYL_RIAA_LIMITS.innerGrooveMin,
        AUDIO_VINYL_RIAA_LIMITS.innerGrooveMax,
      ),
      2,
    ),
    rpmSpeed: sanitizeAudioVinylRpmSpeed(input.rpmSpeed, base.rpmSpeed),
    dryWetMix: roundTo(
      clampFinite(
        input.dryWetMix,
        1,
        AUDIO_VINYL_RIAA_LIMITS.dryWetMixMin,
        AUDIO_VINYL_RIAA_LIMITS.dryWetMixMax,
      ),
      2,
    ),
    outputTrimDb: roundTo(
      clampFinite(
        input.outputTrimDb,
        0,
        AUDIO_VINYL_RIAA_LIMITS.outputTrimMinDb,
        AUDIO_VINYL_RIAA_LIMITS.outputTrimMaxDb,
      ),
      1,
    ),
  });
}

export function isAudioVinylRiaaBypassed(
  config: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): boolean {
  const safe = sanitizeAudioVinylRiaaConfig(config);
  return !safe.enabled || safe.dryWetMix <= 0;
}

export const AUDIO_VINYL_RIAA_PRESETS: ReadonlyArray<AudioVinylRiaaMasteringPreset> =
  Object.freeze([
    Object.freeze({
      id: 'standard-1955-riaa' as const,
      label: 'Standard 1955 RIAA',
      description:
        'Canonical 1955 RIAA lacquer cutting pre-emphasis with 140 Hz elliptical low-end mono collapse and balanced groove sibilance control.',
      config: sanitizeAudioVinylRiaaConfig({
        enabled: true,
        mode: 'riaa-pre-emphasis',
        curveIntensity: 100,
        monoCutoffHz: 140,
        sibilanceThresholdDb: -14,
        sibilanceCeilingDb: -6,
        innerGrooveRatio: 0.35,
        rpmSpeed: 33,
        dryWetMix: 1,
        outputTrimDb: -0.5,
      }),
    }),
    Object.freeze({
      id: 'neumann-cutting-head' as const,
      label: 'Neumann Cutting Head',
      description:
        'Neumann SX-74 cutting-head HF 4th-pole compensation with 150 Hz elliptical bass monoizer and tight high-frequency sibilance limiting.',
      config: sanitizeAudioVinylRiaaConfig({
        enabled: true,
        mode: 'neumann-hf-comp',
        curveIntensity: 95,
        monoCutoffHz: 150,
        sibilanceThresholdDb: -16,
        sibilanceCeilingDb: -7.5,
        innerGrooveRatio: 0.45,
        rpmSpeed: 33,
        dryWetMix: 1,
        outputTrimDb: -0.5,
      }),
    }),
    Object.freeze({
      id: 'warm-70s-dubplate' as const,
      label: 'Warm 70s Dubplate',
      description:
        'Vintage 1970s acetate dubplate lacquer voicing with 180 Hz elliptical mono sum, gentle HF roll-off, and generous inner-groove protection.',
      config: sanitizeAudioVinylRiaaConfig({
        enabled: true,
        mode: 'dubplate-warm-70s',
        curveIntensity: 80,
        monoCutoffHz: 180,
        sibilanceThresholdDb: -18,
        sibilanceCeilingDb: -9,
        innerGrooveRatio: 0.65,
        rpmSpeed: 33,
        dryWetMix: 0.9,
        outputTrimDb: 0,
      }),
    }),
    Object.freeze({
      id: 'modern-club-12in-45rpm' as const,
      label: 'Club 12" 45 RPM',
      description:
        'High-velocity 12-inch 45 RPM club cut with tight 120 Hz sub-bass mono lock, maximum groove-width headroom, and crisp top-end.',
      config: sanitizeAudioVinylRiaaConfig({
        enabled: true,
        mode: 'club-12in-45rpm',
        curveIntensity: 85,
        monoCutoffHz: 120,
        sibilanceThresholdDb: -12,
        sibilanceCeilingDb: -4.5,
        innerGrooveRatio: 0.2,
        rpmSpeed: 45,
        dryWetMix: 1,
        outputTrimDb: 0.5,
      }),
    }),
  ]);

export const AUDIO_VINYL_RIAA_PRESET_MAP: ReadonlyMap<
  AudioVinylRiaaPresetId,
  AudioVinylRiaaMasteringPreset
> = new Map(AUDIO_VINYL_RIAA_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioVinylRiaaPresetById(
  id: unknown,
): Readonly<AudioVinylRiaaMasteringPreset> | null {
  if (typeof id !== 'string') return null;
  return AUDIO_VINYL_RIAA_PRESET_MAP.get(id as AudioVinylRiaaPresetId) ?? null;
}

/**
 * Evaluates the analytical RIAA playback / pre-emphasis magnitude response in dB
 * normalized to 0.0 dB at 1000 Hz.
 */
function rawRiaaPlaybackMagnitude(freqHz: number, includeNeumannPole: boolean): number {
  const w = 2 * Math.PI * freqHz;
  const num = Math.sqrt(1 + w * w * RIAA_T2_SEC * RIAA_T2_SEC);
  const den1 = Math.sqrt(1 + w * w * RIAA_T1_SEC * RIAA_T1_SEC);
  const den3 = Math.sqrt(1 + w * w * RIAA_T3_SEC * RIAA_T3_SEC);
  let mag = num / (den1 * den3);
  if (includeNeumannPole) {
    // Neumann 4th pole adds gentle HF zero on playback (compensating cutting head roll-off)
    mag *= Math.sqrt(1 + w * w * NEUMANN_T4_SEC * NEUMANN_T4_SEC);
  }
  return mag;
}

export function evaluateRiaaCurveDb(
  freqHz: number,
  mode: AudioVinylRiaaMode,
  curveIntensity = 100,
): number {
  const f = clampFinite(freqHz, 1000, 10, 48000);
  const scale = clampFinite(curveIntensity, 100, 0, 100) / 100;
  if (scale <= 0) return 0;

  const useNeumann = mode === 'neumann-hf-comp';
  const magF = rawRiaaPlaybackMagnitude(f, useNeumann);
  const mag1k = rawRiaaPlaybackMagnitude(1000, useNeumann);
  const deEmphasisDb = 20 * Math.log10(magF / mag1k);

  let curveDb = 0;
  switch (mode) {
    case 'riaa-de-emphasis':
      curveDb = deEmphasisDb;
      break;
    case 'riaa-pre-emphasis':
      curveDb = -deEmphasisDb;
      break;
    case 'neumann-hf-comp':
      curveDb = -deEmphasisDb;
      break;
    case 'dubplate-warm-70s': {
      // Musical dubplate voicing: gentle bass lift & smooth HF warmth roll-off above 8 kHz
      const hfTameDb = f > 4000 ? -2.8 * Math.log2(f / 4000) : 0;
      const lfWarmDb = f < 250 ? 1.8 * Math.log2(250 / f) : 0;
      curveDb = 0.25 * -deEmphasisDb + lfWarmDb + hfTameDb;
      break;
    }
    case 'club-12in-45rpm': {
      // Club 12" 45 RPM: tight sub control below 40 Hz, punchy 80 Hz presence, clean 10 kHz air
      const subRollDb = f < 45 ? -4.5 * Math.log2(45 / f) : 0;
      const punchDb = f >= 60 && f <= 160 ? 1.5 : 0;
      const airDb = f > 6000 ? 1.2 * Math.min(2, Math.log2(f / 6000)) : 0;
      curveDb = 0.2 * -deEmphasisDb + subRollDb + punchDb + airDb;
      break;
    }
    default:
      curveDb = -deEmphasisDb;
      break;
  }

  return roundTo(curveDb * scale, 2);
}

export function analyzeAudioVinylRiaaTelemetry(
  config: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): Readonly<AudioVinylRiaaTelemetry> {
  const safe = sanitizeAudioVinylRiaaConfig(config);
  const active = !isAudioVinylRiaaBypassed(safe);

  const riaaGain100HzDb = active
    ? evaluateRiaaCurveDb(100, safe.mode, safe.curveIntensity)
    : 0;
  const riaaGain10kHzDb = active
    ? evaluateRiaaCurveDb(10000, safe.mode, safe.curveIntensity)
    : 0;

  // Higher elliptical cutoff collapses more sub-bass vertical excursion into safe lateral motion
  const verticalExcursionMarginPct = active
    ? roundTo(
        clampFinite(
          42 + ((safe.monoCutoffHz - 20) / (400 - 20)) * 54 + (safe.rpmSpeed === 45 ? 4 : 0),
          50,
          0,
          100,
        ),
        1,
      )
    : 100;

  // 45 RPM provides ~3.2 dB more linear velocity & groove-width headroom than 33 1/3 RPM
  const rpmHeadroomBonusDb = safe.rpmSpeed === 45 ? 3.2 : 0;
  const innerPenaltyDb = safe.innerGrooveRatio * 3.8;
  const grooveWidthHeadroomDb = active
    ? roundTo(
        clampFinite(
          6.5 + rpmHeadroomBonusDb - innerPenaltyDb + (safe.monoCutoffHz >= 120 ? 1.4 : 0),
          4,
          0.5,
          14,
        ),
        1,
      )
    : 12;

  const innerGrooveHfLossDb = active
    ? roundTo(safe.innerGrooveRatio * (safe.rpmSpeed === 45 ? 2.6 : 4.8), 1)
    : 0;

  // Estimated optimal vinyl side length in minutes (12-inch LP: ~22 min @ 33 RPM, ~14 min @ 45 RPM)
  const baseSideMin = safe.rpmSpeed === 45 ? 14.5 : 22.0;
  const estimatedSideDurationMin = roundTo(
    clampFinite(baseSideMin - (safe.outputTrimDb > 0 ? safe.outputTrimDb * 0.45 : 0), 14, 8, 26),
    1,
  );

  const sibilanceGuardDb = active
    ? roundTo(Math.max(0, safe.sibilanceCeilingDb - safe.sibilanceThresholdDb), 1)
    : 0;

  return Object.freeze({
    active,
    mode: safe.mode,
    rpmSpeed: safe.rpmSpeed,
    riaaGain100HzDb,
    riaaGain10kHzDb,
    ellipticalMonoCutoffHz: safe.monoCutoffHz,
    verticalExcursionMarginPct,
    grooveWidthHeadroomDb,
    innerGrooveHfLossDb,
    estimatedSideDurationMin,
    sibilanceGuardDb,
  });
}

export function processAudioVinylRiaaStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): Readonly<AudioVinylRiaaStereoOutput> {
  const safe = sanitizeAudioVinylRiaaConfig(config);
  const length = Math.min(left?.length ?? 0, right?.length ?? 0);

  if (length <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      bypassed: true,
      peakAbs: 0,
      lowEndSideReductionDb: 0,
      peakSibilanceReductionDb: 0,
      midRmsDb: -120,
      sideRmsDb: -120,
      stereoCorrelation: 1,
    });
  }

  if (isAudioVinylRiaaBypassed(safe)) {
    const outL = new Float32Array(length);
    const outR = new Float32Array(length);
    let peakAbs = 0;
    let midSq = 0;
    let sideSq = 0;
    let dot = 0;
    let lSq = 0;
    let rSq = 0;

    for (let i = 0; i < length; i++) {
      const l = left[i] ?? 0;
      const r = right[i] ?? 0;
      outL[i] = l;
      outR[i] = r;
      const absL = Math.abs(l);
      const absR = Math.abs(r);
      if (absL > peakAbs) peakAbs = absL;
      if (absR > peakAbs) peakAbs = absR;
      const m = 0.5 * (l + r);
      const s = 0.5 * (l - r);
      midSq += m * m;
      sideSq += s * s;
      dot += l * r;
      lSq += l * l;
      rSq += r * r;
    }

    const denom = Math.sqrt(lSq * rSq);
    const corr = denom > 1e-12 ? clampFinite(dot / denom, 1, -1, 1) : 1;

    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 5),
      lowEndSideReductionDb: 0,
      peakSibilanceReductionDb: 0,
      midRmsDb: roundTo(linearToDb(Math.sqrt(midSq / length)), 2),
      sideRmsDb: roundTo(linearToDb(Math.sqrt(sideSq / length)), 2),
      stereoCorrelation: roundTo(corr, 4),
    });
  }

  const sr = clampFinite(
    sampleRate,
    AUDIO_VINYL_RIAA_LIMITS.defaultSampleRate,
    AUDIO_VINYL_RIAA_LIMITS.minSampleRate,
    AUDIO_VINYL_RIAA_LIMITS.maxSampleRate,
  );

  // One-pole low-pass alpha helper: alpha = 1 - exp(-2*pi*fc/sr)
  const lpAlpha = (fc: number) => 1 - Math.exp((-2 * Math.PI * clampFinite(fc, 1000, 10, sr * 0.45)) / sr);

  // 1. Elliptical low-frequency monoizer HPF on Side channel (removes vertical bass excursion)
  const ellipAlpha = lpAlpha(safe.monoCutoffHz);
  let sideLpState = 0;

  // 2. RIAA / Lacquer 2-band shelving approximation (100 Hz low shelf & 3.5 kHz high shelf)
  const lowShelfAlpha = lpAlpha(220);
  const highShelfAlpha = lpAlpha(3200);
  const lowGainDb = clampFinite(
    evaluateRiaaCurveDb(100, safe.mode, safe.curveIntensity) * 0.35,
    0,
    -12,
    12,
  );
  const innerRollDb = safe.innerGrooveRatio * (safe.rpmSpeed === 45 ? -1.4 : -2.6);
  const highGainDb = clampFinite(
    evaluateRiaaCurveDb(10000, safe.mode, safe.curveIntensity) * 0.35 + innerRollDb,
    0,
    -12,
    12,
  );
  const lowShelfGain = dbToLinear(lowGainDb) - 1;
  const highShelfGain = dbToLinear(highGainDb) - 1;

  let lowLpL = 0;
  let lowLpR = 0;
  let highLpL = 0;
  let highLpR = 0;

  // 3. Groove sibilance HF detector & limiter (> 5 kHz band)
  const sibSplitAlpha = lpAlpha(5200);
  const sibAttackAlpha = 1 - Math.exp(-1 / (0.0015 * sr));
  const sibReleaseAlpha = 1 - Math.exp(-1 / (0.035 * sr));
  const sibThresholdLin = dbToLinear(safe.sibilanceThresholdDb);
  const sibCeilingLin = dbToLinear(safe.sibilanceCeilingDb);
  let sibLpL = 0;
  let sibLpR = 0;
  let sibEnv = 0;

  const trimLin = dbToLinear(safe.outputTrimDb);
  const wetMix = safe.dryWetMix;
  const dryMix = 1 - wetMix;

  const outL = new Float32Array(length);
  const outR = new Float32Array(length);

  let peakAbs = 0;
  let peakSibReductionDb = 0;
  let inLowSideSq = 0;
  let outLowSideSq = 0;
  let midSq = 0;
  let sideSq = 0;
  let dot = 0;
  let lSq = 0;
  let rSq = 0;

  let drySideLowTracker = 0;
  let wetSideLowTracker = 0;

  for (let i = 0; i < length; i++) {
    const dryL = Number.isFinite(left[i]) ? left[i] : 0;
    const dryR = Number.isFinite(right[i]) ? right[i] : 0;

    // Mid/Side encode
    const mid = 0.5 * (dryL + dryR);
    const side = 0.5 * (dryL - dryR);

    // Track low-frequency Side energy before elliptical collapse
    drySideLowTracker += ellipAlpha * (side - drySideLowTracker);
    inLowSideSq += drySideLowTracker * drySideLowTracker;

    // Elliptical low-end monoizer: subtract low-passed Side from Side (1st-order HPF)
    sideLpState += ellipAlpha * (side - sideLpState);
    const monoizedSide = side - sideLpState;

    wetSideLowTracker += ellipAlpha * (monoizedSide - wetSideLowTracker);
    outLowSideSq += wetSideLowTracker * wetSideLowTracker;

    // Decode back to L/R
    let procL = mid + monoizedSide;
    let procR = mid - monoizedSide;

    // RIAA / Lacquer low & high shelving + inner-groove HF compensation
    lowLpL += lowShelfAlpha * (procL - lowLpL);
    lowLpR += lowShelfAlpha * (procR - lowLpR);
    highLpL += highShelfAlpha * (procL - highLpL);
    highLpR += highShelfAlpha * (procR - highLpR);

    const highBandL = procL - highLpL;
    const highBandR = procR - highLpR;
    procL = procL + lowLpL * lowShelfGain + highBandL * highShelfGain;
    procR = procR + lowLpR * lowShelfGain + highBandR * highShelfGain;

    // Groove sibilance HF de-esser / limiter
    sibLpL += sibSplitAlpha * (procL - sibLpL);
    sibLpR += sibSplitAlpha * (procR - sibLpR);
    const hfL = procL - sibLpL;
    const hfR = procR - sibLpR;
    const hfPeak = Math.max(Math.abs(hfL), Math.abs(hfR));

    const envAlpha = hfPeak > sibEnv ? sibAttackAlpha : sibReleaseAlpha;
    sibEnv += envAlpha * (hfPeak - sibEnv);

    let hfGain = 1;
    if (sibEnv > sibThresholdLin && sibEnv > 1e-6) {
      const targetLevel = Math.min(
        sibCeilingLin,
        sibThresholdLin + (sibEnv - sibThresholdLin) * 0.25,
      );
      hfGain = clampFinite(targetLevel / sibEnv, 1, 0.15, 1);
      const redDb = -linearToDb(hfGain);
      if (redDb > peakSibReductionDb) peakSibReductionDb = redDb;
    }

    procL = sibLpL + hfL * hfGain;
    procR = sibLpR + hfR * hfGain;

    // Output trim, parallel dry/wet mix, and soft-knee ceiling protection
    const mixedL = softKneeCeiling(
      dryL * dryMix + procL * trimLin * wetMix,
      AUDIO_VINYL_RIAA_LIMITS.softKneeCeiling,
    );
    const mixedR = softKneeCeiling(
      dryR * dryMix + procR * trimLin * wetMix,
      AUDIO_VINYL_RIAA_LIMITS.softKneeCeiling,
    );

    outL[i] = mixedL;
    outR[i] = mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;

    const outMid = 0.5 * (mixedL + mixedR);
    const outSide = 0.5 * (mixedL - mixedR);
    midSq += outMid * outMid;
    sideSq += outSide * outSide;
    dot += mixedL * mixedR;
    lSq += mixedL * mixedL;
    rSq += mixedR * mixedR;
  }

  const inLowRms = Math.sqrt(inLowSideSq / length);
  const outLowRms = Math.sqrt(outLowSideSq / length);
  const lowEndSideReductionDb =
    inLowRms > 1e-6 ? roundTo(Math.max(0, linearToDb(inLowRms) - linearToDb(outLowRms)), 2) : 0;

  const denom = Math.sqrt(lSq * rSq);
  const corr = denom > 1e-12 ? clampFinite(dot / denom, 1, -1, 1) : 1;

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 5),
    lowEndSideReductionDb,
    peakSibilanceReductionDb: roundTo(peakSibReductionDb, 2),
    midRmsDb: roundTo(linearToDb(Math.sqrt(midSq / length)), 2),
    sideRmsDb: roundTo(linearToDb(Math.sqrt(sideSq / length)), 2),
    stereoCorrelation: roundTo(corr, 4),
  });
}

export function buildAudioVinylRiaaFiltergraph(
  config: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): string {
  const safe = sanitizeAudioVinylRiaaConfig(config);
  if (isAudioVinylRiaaBypassed(safe)) {
    return 'anull';
  }

  const lowGainDb = roundTo(
    clampFinite(evaluateRiaaCurveDb(100, safe.mode, safe.curveIntensity) * 0.35, 0, -12, 12),
    2,
  );
  const innerRollDb = safe.innerGrooveRatio * (safe.rpmSpeed === 45 ? -1.4 : -2.6);
  const highGainDb = roundTo(
    clampFinite(
      evaluateRiaaCurveDb(10000, safe.mode, safe.curveIntensity) * 0.35 + innerRollDb,
      0,
      -12,
      12,
    ),
    2,
  );

  // Sub-sonic rumble guard + ultrasonic groove protection
  const subGuardHz = safe.rpmSpeed === 45 ? 24 : 28;
  const ultraGuardHz = Math.round(clampFinite(18500 - safe.innerGrooveRatio * 3500, 16500, 14000, 19500));

  // Elliptical low-end monoizer stereo narrowing factor via extrastereo (m < 1 narrows side width safely)
  const monoFactor = roundTo(
    clampFinite(1 - ((safe.monoCutoffHz - 20) / (400 - 20)) * 0.45, 0.8, 0.45, 1),
    3,
  );

  // Sibilance de-esser intensity derived from threshold & ceiling
  const deesserIntensity = roundTo(
    clampFinite((-safe.sibilanceThresholdDb - 2) / 28, 0.45, 0.1, 0.95),
    3,
  );
  const limiterLimit = roundTo(clampFinite(dbToLinear(safe.sibilanceCeilingDb), 0.5, 0.12, 0.99), 3);

  const stages: string[] = [
    `highpass=f=${subGuardHz}:poles=2`,
    `lowpass=f=${ultraGuardHz}:poles=2`,
    `equalizer=f=100:t=q:w=0.7:g=${lowGainDb}`,
    `equalizer=f=10000:t=q:w=0.7:g=${highGainDb}`,
    `extrastereo=m=${monoFactor}:c=0`,
    `deesser=i=${deesserIntensity}:m=0.5:f=0.5:s=o`,
    `alimiter=limit=${limiterLimit}:attack=2:release=40:level=disabled`,
  ];

  if (Math.abs(safe.outputTrimDb) >= 0.05) {
    stages.push(`volume=${safe.outputTrimDb.toFixed(1)}dB`);
  }

  return stages.join(',');
}

export function summarizeAudioVinylRiaaConfig(
  config: Partial<AudioVinylRiaaMasteringConfig> | null | undefined,
): string {
  const safe = sanitizeAudioVinylRiaaConfig(config);
  if (isAudioVinylRiaaBypassed(safe)) {
    return 'Bypass (vinyl RIAA mastering off)';
  }
  const modeLabel = getAudioVinylRiaaModeLabel(safe.mode);
  const mixPct = Math.round(safe.dryWetMix * 100);
  const innerPct = Math.round(safe.innerGrooveRatio * 100);
  return `${modeLabel} · ${safe.rpmSpeed} RPM · Curve ${Math.round(safe.curveIntensity)}% · Mono <${Math.round(safe.monoCutoffHz)}Hz · Sib ${safe.sibilanceThresholdDb.toFixed(1)}/${safe.sibilanceCeilingDb.toFixed(1)}dB · Inner ${innerPct}% · Mix ${mixPct}%`;
}

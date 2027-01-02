/**
 * Pro-NLE Phase 113 — Pure Zero-Dependency Audio Stereo Harmonic Sub-Bass Tightener,
 * Phase-Aligned Low-End Sculptor & Club Mono-Sub Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - 4 switch-validated modes:
 *   'club-mono-sub' | 'warm-harmonic-lows' | 'tight-kick-punch' | 'vinyl-sub-filter'
 * - Complementary 2-way Linkwitz-Riley-style crossover (40..250 Hz) separating low sub band and high band
 * - Subsonic rumble 2-pole high-pass filter (15..60 Hz) clearing DC and infrasonic mud
 * - First-order all-pass phase alignment rotation (-180..180 deg) on the low band for kick/bass coherence
 * - Mid/Side mono-sub collapsing (0..100% width; 0% = pure mono below crossover)
 * - Sub-bass gain (-12..12 dB) + DC-blocked even/odd harmonic low-end saturator (0..100%)
 * - Parallel dry/wet mix (0..100%) and Float32 soft-knee ceiling strictly <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - Zero Math.random(), zero dynamic plain-object bracket indexing, zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, mix <= 0, or empty buffers
 */

export type AudioPhaseAlignedSubSculptorMode =
  | 'club-mono-sub'
  | 'warm-harmonic-lows'
  | 'tight-kick-punch'
  | 'vinyl-sub-filter';

export type AudioPhaseAlignedSubSculptorPresetId =
  | 'club-pa-mono-sub'
  | 'warm-laptop-harmonics'
  | 'tight-kick-phase-lock'
  | 'vinyl-master-sub-clean';

export interface AudioPhaseAlignedSubSculptorConfig {
  readonly enabled: boolean;
  readonly mode: AudioPhaseAlignedSubSculptorMode;
  /** 2-way complementary crossover frequency in Hz (40..250). */
  readonly crossoverHz: number;
  /** Subsonic rumble high-pass filter cutoff in Hz (15..60). */
  readonly subRumbleHpfHz: number;
  /** Low-band stereo width percentage (0..100). 0 = pure mono below crossover. */
  readonly monoSubWidthPct: number;
  /** Sub-bass level gain in dB (-12..12). */
  readonly subGainDb: number;
  /** Even/odd harmonic low-end saturation amount (0..100). */
  readonly harmonicWarmthPct: number;
  /** First-order all-pass phase alignment rotation in degrees (-180..180). */
  readonly phaseShiftDeg: number;
  /** Parallel dry/wet blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioPhaseAlignedSubSculptorPreset {
  readonly id: AudioPhaseAlignedSubSculptorPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioPhaseAlignedSubSculptorConfig>;
}

export interface AudioPhaseAlignedSubSculptorTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly subBandRmsDb: number;
  readonly subMonoCoherencePct: number;
  readonly subStereoWidthPct: number;
  readonly harmonicDrivePct: number;
  readonly phaseShiftDeg: number;
  readonly crossoverHz: number;
  readonly subRumbleHpfHz: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioPhaseAlignedSubSculptorMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioPhaseAlignedSubSculptorStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioPhaseAlignedSubSculptorConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioPhaseAlignedSubSculptorTelemetry>;
}

interface ModeSubSculptorProfile {
  readonly harmonicDriveScale: number;
  readonly evenHarmonicWeight: number;
  readonly punchEnvelopeBoost: number;
  readonly rumbleDampFactor: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_CROSSOVER_HZ = 40;
const MAX_CROSSOVER_HZ = 250;
const MIN_SUB_RUMBLE_HPF_HZ = 15;
const MAX_SUB_RUMBLE_HPF_HZ = 60;
const MIN_PCT = 0;
const MAX_PCT = 100;
const MIN_SUB_GAIN_DB = -12;
const MAX_SUB_GAIN_DB = 12;
const MIN_PHASE_SHIFT_DEG = -180;
const MAX_PHASE_SHIFT_DEG = 180;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;

export const AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES: readonly AudioPhaseAlignedSubSculptorMode[] =
  Object.freeze([
    'club-mono-sub',
    'warm-harmonic-lows',
    'tight-kick-punch',
    'vinyl-sub-filter',
  ]);

export const DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG: Readonly<AudioPhaseAlignedSubSculptorConfig> =
  Object.freeze({
    enabled: false,
    mode: 'club-mono-sub',
    crossoverHz: 110,
    subRumbleHpfHz: 28,
    monoSubWidthPct: 0,
    subGainDb: 2.5,
    harmonicWarmthPct: 35,
    phaseShiftDeg: 0,
    mix: 100,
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

function getModeSubSculptorProfile(
  mode: AudioPhaseAlignedSubSculptorMode,
): ModeSubSculptorProfile {
  switch (mode) {
    case 'club-mono-sub':
      return {
        harmonicDriveScale: 1.0,
        evenHarmonicWeight: 0.45,
        punchEnvelopeBoost: 0.08,
        rumbleDampFactor: 1.0,
      };
    case 'warm-harmonic-lows':
      return {
        harmonicDriveScale: 1.35,
        evenHarmonicWeight: 0.72,
        punchEnvelopeBoost: 0.05,
        rumbleDampFactor: 0.92,
      };
    case 'tight-kick-punch':
      return {
        harmonicDriveScale: 1.15,
        evenHarmonicWeight: 0.35,
        punchEnvelopeBoost: 0.22,
        rumbleDampFactor: 1.08,
      };
    case 'vinyl-sub-filter':
      return {
        harmonicDriveScale: 0.75,
        evenHarmonicWeight: 0.6,
        punchEnvelopeBoost: 0.02,
        rumbleDampFactor: 1.2,
      };
  }
}

export function isAudioPhaseAlignedSubSculptorMode(
  value: unknown,
): value is AudioPhaseAlignedSubSculptorMode {
  switch (value) {
    case 'club-mono-sub':
    case 'warm-harmonic-lows':
    case 'tight-kick-punch':
    case 'vinyl-sub-filter':
      return true;
    default:
      return false;
  }
}

export function getAudioPhaseAlignedSubSculptorModeLabel(
  mode: AudioPhaseAlignedSubSculptorMode,
): string {
  switch (mode) {
    case 'club-mono-sub':
      return 'Club Mono Sub';
    case 'warm-harmonic-lows':
      return 'Warm Harmonic Lows';
    case 'tight-kick-punch':
      return 'Tight Kick Punch';
    case 'vinyl-sub-filter':
      return 'Vinyl Sub Filter';
  }
}

export function sanitizeAudioPhaseAlignedSubSculptorConfig(
  raw?: Partial<AudioPhaseAlignedSubSculptorConfig> | null,
): Readonly<AudioPhaseAlignedSubSculptorConfig> {
  const mode: AudioPhaseAlignedSubSculptorMode = isAudioPhaseAlignedSubSculptorMode(raw?.mode)
    ? raw.mode
    : DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.mode;

  return Object.freeze({
    enabled:
      typeof raw?.enabled === 'boolean'
        ? raw.enabled
        : DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.enabled,
    mode,
    crossoverHz: roundTo(
      clampFinite(
        raw?.crossoverHz,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.crossoverHz,
        MIN_CROSSOVER_HZ,
        MAX_CROSSOVER_HZ,
      ),
      1,
    ),
    subRumbleHpfHz: roundTo(
      clampFinite(
        raw?.subRumbleHpfHz,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.subRumbleHpfHz,
        MIN_SUB_RUMBLE_HPF_HZ,
        MAX_SUB_RUMBLE_HPF_HZ,
      ),
      1,
    ),
    monoSubWidthPct: roundTo(
      clampFinite(
        raw?.monoSubWidthPct,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.monoSubWidthPct,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
    subGainDb: roundTo(
      clampFinite(
        raw?.subGainDb,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.subGainDb,
        MIN_SUB_GAIN_DB,
        MAX_SUB_GAIN_DB,
      ),
      2,
    ),
    harmonicWarmthPct: roundTo(
      clampFinite(
        raw?.harmonicWarmthPct,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.harmonicWarmthPct,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
    phaseShiftDeg: roundTo(
      clampFinite(
        raw?.phaseShiftDeg,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.phaseShiftDeg,
        MIN_PHASE_SHIFT_DEG,
        MAX_PHASE_SHIFT_DEG,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        raw?.mix,
        DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG.mix,
        MIN_PCT,
        MAX_PCT,
      ),
      1,
    ),
  });
}

export function createBypassAudioPhaseAlignedSubSculptorConfig(): Readonly<AudioPhaseAlignedSubSculptorConfig> {
  return Object.freeze({
    ...DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG,
    enabled: false,
    mix: 0,
  });
}

const RAW_PRESETS: readonly AudioPhaseAlignedSubSculptorPreset[] = [
  {
    id: 'club-pa-mono-sub',
    label: 'Club PA Mono Sub',
    description:
      'Collapses low-end below 115 Hz to pure mono with 30 Hz rumble cut and +3.0 dB punch for club subwoofers.',
    config: sanitizeAudioPhaseAlignedSubSculptorConfig({
      enabled: true,
      mode: 'club-mono-sub',
      crossoverHz: 115,
      subRumbleHpfHz: 30,
      monoSubWidthPct: 0,
      subGainDb: 3.0,
      harmonicWarmthPct: 35,
      phaseShiftDeg: 0,
      mix: 100,
    }),
  },
  {
    id: 'warm-laptop-harmonics',
    label: 'Warm Laptop Harmonics',
    description:
      'Adds rich 2nd/3rd low-end harmonics below 140 Hz so sub-bass translates clearly on phone and laptop speakers.',
    config: sanitizeAudioPhaseAlignedSubSculptorConfig({
      enabled: true,
      mode: 'warm-harmonic-lows',
      crossoverHz: 140,
      subRumbleHpfHz: 26,
      monoSubWidthPct: 18,
      subGainDb: 2.5,
      harmonicWarmthPct: 68,
      phaseShiftDeg: 15,
      mix: 90,
    }),
  },
  {
    id: 'tight-kick-phase-lock',
    label: 'Tight Kick Phase Lock',
    description:
      'Rotates sub phase by -30 deg with tight 95 Hz crossover and 34 Hz HPF for cohesive kick and 808 punch.',
    config: sanitizeAudioPhaseAlignedSubSculptorConfig({
      enabled: true,
      mode: 'tight-kick-punch',
      crossoverHz: 95,
      subRumbleHpfHz: 34,
      monoSubWidthPct: 8,
      subGainDb: 2.0,
      harmonicWarmthPct: 42,
      phaseShiftDeg: -30,
      mix: 95,
    }),
  },
  {
    id: 'vinyl-master-sub-clean',
    label: 'Vinyl Master Sub Clean',
    description:
      'Applies elliptical mono-sub summing below 130 Hz with a 42 Hz subsonic cut to prevent vinyl groove skipping.',
    config: sanitizeAudioPhaseAlignedSubSculptorConfig({
      enabled: true,
      mode: 'vinyl-sub-filter',
      crossoverHz: 130,
      subRumbleHpfHz: 42,
      monoSubWidthPct: 0,
      subGainDb: -1.0,
      harmonicWarmthPct: 20,
      phaseShiftDeg: 0,
      mix: 100,
    }),
  },
];

export const AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS: readonly Readonly<AudioPhaseAlignedSubSculptorPreset>[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioPhaseAlignedSubSculptorPreset>
> = new Map(
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getAudioPhaseAlignedSubSculptorPresetById(
  id: unknown,
): Readonly<AudioPhaseAlignedSubSculptorPreset> | null {
  if (typeof id !== 'string') return null;
  return AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESET_MAP.get(id) ?? null;
}

function computeStereoRmsAndPeak(
  left: Float32Array,
  right: Float32Array,
  length: number,
): { rmsDb: number; peakLinear: number } {
  if (length <= 0) {
    return { rmsDb: MIN_DB, peakLinear: 0 };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumSq += 0.5 * (l * l + r * r);
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }
  const rms = Math.sqrt(sumSq / length);
  return {
    rmsDb: roundTo(linearToDb(rms), 2),
    peakLinear: roundTo(peak, 6),
  };
}

function computeAllPassCoefficient(
  phaseShiftDeg: number,
  crossoverHz: number,
  sampleRate: number,
): { coeff: number; invertPolarity: boolean; active: boolean } {
  const absDeg = Math.abs(phaseShiftDeg);
  if (absDeg < 0.01) {
    return { coeff: 0, invertPolarity: false, active: false };
  }
  if (absDeg >= 179.99) {
    return { coeff: 0, invertPolarity: true, active: true };
  }
  // 1st-order all-pass H(z) = (a + z^-1) / (1 + a*z^-1) gives phase lag:
  // phi(w) = -2 * atan(((1 - a) / (1 + a)) * tan(w / 2)) in (-180, 0).
  // For negative phaseShiftDeg (-d), apply lag d directly.
  // For positive phaseShiftDeg (+d), invert polarity (+180) and apply lag (180 - d) => net +d.
  const invertPolarity = phaseShiftDeg > 0;
  const lagDeg = invertPolarity ? 180 - absDeg : absDeg;
  const halfRad = (Math.max(0.5, Math.min(179.5, lagDeg)) * Math.PI) / 360;
  const refFreqHz = Math.max(25, crossoverHz * 0.55);
  const w0 = Math.min(Math.PI * 0.45, (TWO_PI * refFreqHz) / sampleRate);
  const tanHalfW = Math.max(1e-5, Math.tan(w0 * 0.5));
  const r = Math.tan(halfRad) / tanHalfW;
  const rawCoeff = (1 - r) / (1 + r);
  const clamped = Math.max(-0.998, Math.min(0.998, rawCoeff));
  return { coeff: clamped, invertPolarity, active: true };
}

export function processAudioPhaseAlignedSubSculptorStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioPhaseAlignedSubSculptorConfig> | null,
): Readonly<AudioPhaseAlignedSubSculptorStereoResult> {
  const config = sanitizeAudioPhaseAlignedSubSculptorConfig(rawConfig);
  const safeRate = sanitizeSampleRate(sampleRate);
  const length = Math.min(left.length, right.length);

  // Exact bit-identical non-mutating bypass
  if (!config.enabled || config.mix <= 0 || length === 0) {
    const outLeft = new Float32Array(length);
    const outRight = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      outLeft[i] = left[i];
      outRight[i] = right[i];
    }
    const inputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
    const telemetry: AudioPhaseAlignedSubSculptorTelemetry = Object.freeze({
      inputRmsDb: inputMetrics.rmsDb,
      outputRmsDb: inputMetrics.rmsDb,
      subBandRmsDb: MIN_DB,
      subMonoCoherencePct: 0,
      subStereoWidthPct: config.monoSubWidthPct,
      harmonicDrivePct: 0,
      phaseShiftDeg: config.phaseShiftDeg,
      crossoverHz: config.crossoverHz,
      subRumbleHpfHz: config.subRumbleHpfHz,
      peakCeilingLinear: inputMetrics.peakLinear,
      activeMode: config.mode,
      bypassed: true,
      ceilingSafe: inputMetrics.peakLinear <= 0.99,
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

  const profile = getModeSubSculptorProfile(config.mode);
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);
  const inputMetrics = computeStereoRmsAndPeak(left, right, length);

  const xoverAlpha = hzToAlpha(config.crossoverHz, safeRate);
  const hpfAlpha = hzToAlpha(config.subRumbleHpfHz * profile.rumbleDampFactor, safeRate);
  const dcBlockAlpha = hzToAlpha(12, safeRate);
  const envAttackAlpha = 1 - Math.exp(-1000 / (8 * safeRate));
  const envReleaseAlpha = 1 - Math.exp(-1000 / (90 * safeRate));

  const allPass = computeAllPassCoefficient(config.phaseShiftDeg, config.crossoverHz, safeRate);
  const widthFactor = config.monoSubWidthPct / 100;
  const subGainLinear = dbToLinear(config.subGainDb);
  const warmth = (config.harmonicWarmthPct / 100) * profile.harmonicDriveScale;
  const satDrive = 1 + warmth * 2.8;
  const satNorm = satDrive > 1.0001 ? 1 / Math.tanh(satDrive) : 1;
  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  // 2-stage cascaded Linkwitz-Riley (LR2) LPF & HPF states for complementary crossover
  let lp1L = 0;
  let lp2L = 0;
  let lp1R = 0;
  let lp2R = 0;
  let hpXover1L = 0;
  let hpXover2L = 0;
  let hpXover1R = 0;
  let hpXover2R = 0;

  // 2-stage subsonic rumble HPF states (tracking low-frequency offset)
  let hpf1L = 0;
  let hpf2L = 0;
  let hpf1R = 0;
  let hpf2R = 0;

  // 1st-order all-pass phase rotation states
  let apPrevInL = 0;
  let apPrevOutL = 0;
  let apPrevInR = 0;
  let apPrevOutR = 0;

  // DC blocker states after asymmetric even-harmonic saturation
  let dcL = 0;
  let dcR = 0;

  // Transient punch envelope state
  let subEnv = 0;

  let subSumSq = 0;
  let subMidSq = 0;
  let subSideSq = 0;

  for (let i = 0; i < length; i++) {
    const dryL = Number.isFinite(left[i]) ? left[i] : 0;
    const dryR = Number.isFinite(right[i]) ? right[i] : 0;

    // 1. Complementary 2-way Linkwitz-Riley (LR2) crossover:
    // low = LPF^2, high = -HPF^2 so |low + high| = 1.0 flat across all frequencies
    lp1L += xoverAlpha * (dryL - lp1L);
    lp2L += xoverAlpha * (lp1L - lp2L);
    lp1R += xoverAlpha * (dryR - lp1R);
    lp2R += xoverAlpha * (lp1R - lp2R);

    hpXover1L += xoverAlpha * (dryL - hpXover1L);
    const hp1L = dryL - hpXover1L;
    hpXover2L += xoverAlpha * (hp1L - hpXover2L);
    const highL = -(hp1L - hpXover2L);

    hpXover1R += xoverAlpha * (dryR - hpXover1R);
    const hp1R = dryR - hpXover1R;
    hpXover2R += xoverAlpha * (hp1R - hpXover2R);
    const highR = -(hp1R - hpXover2R);

    // 2. Subsonic rumble 2-pole HPF on the low band
    hpf1L += hpfAlpha * (lp2L - hpf1L);
    const hpStage1L = lp2L - hpf1L;
    hpf2L += hpfAlpha * (hpStage1L - hpf2L);
    let subL = hpStage1L - hpf2L;

    hpf1R += hpfAlpha * (lp2R - hpf1R);
    const hpStage1R = lp2R - hpf1R;
    hpf2R += hpfAlpha * (hpStage1R - hpf2R);
    let subR = hpStage1R - hpf2R;

    // 3. First-order all-pass phase alignment rotation on the low band
    if (allPass.active) {
      if (allPass.coeff !== 0) {
        const yL = allPass.coeff * subL + apPrevInL - allPass.coeff * apPrevOutL;
        apPrevInL = subL;
        apPrevOutL = yL;
        subL = yL;

        const yR = allPass.coeff * subR + apPrevInR - allPass.coeff * apPrevOutR;
        apPrevInR = subR;
        apPrevOutR = yR;
        subR = yR;
      }
      if (allPass.invertPolarity) {
        subL = -subL;
        subR = -subR;
      }
    }

    // 4. Mid/Side mono-sub collapsing on the low band
    const mid = 0.5 * (subL + subR);
    const side = 0.5 * (subL - subR) * widthFactor;
    subL = mid + side;
    subR = mid - side;

    subMidSq += mid * mid;
    subSideSq += side * side;

    // 5. Sub-bass gain + mode-tuned kick punch + even/odd harmonic low-end saturator
    const instMag = 0.5 * (Math.abs(subL) + Math.abs(subR));
    subEnv += (instMag > subEnv ? envAttackAlpha : envReleaseAlpha) * (instMag - subEnv);
    const punchGain = 1 + profile.punchEnvelopeBoost * Math.min(1, subEnv * 2.5);

    let shapedL = subL * subGainLinear * punchGain;
    let shapedR = subR * subGainLinear * punchGain;

    if (config.harmonicWarmthPct > 0) {
      const blend = Math.min(1, config.harmonicWarmthPct / 100);
      const oddL = Math.tanh(shapedL * satDrive) * satNorm;
      const oddR = Math.tanh(shapedR * satDrive) * satNorm;

      const evenRawL = Math.tanh((shapedL + 0.28 * shapedL * shapedL) * satDrive) * satNorm;
      const evenRawR = Math.tanh((shapedR + 0.28 * shapedR * shapedR) * satDrive) * satNorm;
      dcL += dcBlockAlpha * (evenRawL - dcL);
      dcR += dcBlockAlpha * (evenRawR - dcR);
      const evenL = evenRawL - dcL;
      const evenR = evenRawR - dcR;

      const satL = evenL * profile.evenHarmonicWeight + oddL * (1 - profile.evenHarmonicWeight);
      const satR = evenR * profile.evenHarmonicWeight + oddR * (1 - profile.evenHarmonicWeight);

      shapedL = shapedL * (1 - blend) + satL * blend;
      shapedR = shapedR * (1 - blend) + satR * blend;
    }

    subSumSq += 0.5 * (shapedL * shapedL + shapedR * shapedR);

    // 6. Sum sculpted low band with high band, parallel dry/wet mix, and <= 0.99 ceiling
    const wetL = shapedL + highL;
    const wetR = shapedR + highR;

    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);
  }

  const outputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
  const subBandRmsDb = roundTo(linearToDb(Math.sqrt(subSumSq / length)), 2);
  const totalSubEnergy = subMidSq + subSideSq;
  const subMonoCoherencePct =
    totalSubEnergy > DB_EPSILON
      ? roundTo(Math.max(0, Math.min(100, (subMidSq / totalSubEnergy) * 100)), 1)
      : roundTo(100 - config.monoSubWidthPct, 1);

  const telemetry: AudioPhaseAlignedSubSculptorTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    subBandRmsDb,
    subMonoCoherencePct,
    subStereoWidthPct: config.monoSubWidthPct,
    harmonicDrivePct: roundTo(Math.min(100, config.harmonicWarmthPct * wetMix), 1),
    phaseShiftDeg: config.phaseShiftDeg,
    crossoverHz: config.crossoverHz,
    subRumbleHpfHz: config.subRumbleHpfHz,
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

export function analyzeAudioPhaseAlignedSubSculptorTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioPhaseAlignedSubSculptorConfig> | null,
): Readonly<AudioPhaseAlignedSubSculptorTelemetry> {
  return processAudioPhaseAlignedSubSculptorStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioPhaseAlignedSubSculptorFiltergraph(
  rawConfig?: Partial<AudioPhaseAlignedSubSculptorConfig> | null,
): string {
  const config = sanitizeAudioPhaseAlignedSubSculptorConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) {
    return 'anull';
  }

  const wetMix = config.mix / 100;
  const stages: string[] = [];

  stages.push(`highpass=f=${Math.round(config.subRumbleHpfHz)}:poles=2`);

  const effectiveGainDb = roundTo(
    (config.subGainDb + (config.harmonicWarmthPct / 100) * 1.4) * wetMix,
    2,
  );
  stages.push(
    `bass=g=${effectiveGainDb.toFixed(2)}:f=${Math.round(config.crossoverHz)}:w=0.6`,
  );

  const sideLevel = roundTo(
    Math.max(0.015625, 1 - (1 - config.monoSubWidthPct / 100) * wetMix),
    3,
  );
  const phaseDeg = roundTo(config.phaseShiftDeg * wetMix, 1);
  stages.push(`stereotools=slev=${sideLevel.toFixed(3)}:phase=${phaseDeg.toFixed(1)}`);

  stages.push('alimiter=limit=0.99:level=false');

  return stages.join(',');
}

export function summarizeAudioPhaseAlignedSubSculptorConfig(
  rawConfig?: Partial<AudioPhaseAlignedSubSculptorConfig> | null,
): string {
  const config = sanitizeAudioPhaseAlignedSubSculptorConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) {
    return 'Bypass (flat low-end)';
  }

  const modeLabel = getAudioPhaseAlignedSubSculptorModeLabel(config.mode);
  const gainStr =
    config.subGainDb >= 0 ? `+${config.subGainDb.toFixed(1)}` : config.subGainDb.toFixed(1);
  const phaseStr =
    config.phaseShiftDeg > 0
      ? `+${Math.round(config.phaseShiftDeg)}`
      : `${Math.round(config.phaseShiftDeg)}`;
  return `${modeLabel} · Xover ${Math.round(config.crossoverHz)} Hz · HPF ${Math.round(config.subRumbleHpfHz)} Hz · Width ${Math.round(config.monoSubWidthPct)}% · Gain ${gainStr} dB · Warmth ${Math.round(config.harmonicWarmthPct)}% · Phase ${phaseStr}° · Mix ${Math.round(config.mix)}%`;
}

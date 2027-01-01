/**
 * Pro-NLE Phase 123 — Pure Zero-Dependency Audio Multiband Transient Envelope Shaper,
 * Sub-Harmonic Punch & Room Decay Controller Engine.
 *
 * Architectural & Security Invariants:
 * - Pure TypeScript, zero external dependencies, 100% deterministic (zero Math.random()).
 * - CodeQL-clean: zero dynamic plain-object bracket indexing, zero eval/Function,
 *   zero ReDoS regexes, prototype-safe ReadonlyMap preset lookup returning null.
 * - Deeply frozen (`Object.freeze` recursively) configs, presets, telemetry, and results.
 * - Non-mutating planar Float32 stereo DSP with exact bit-identical bypass when disabled
 *   or dryWetMix <= 0, 3-band Linkwitz-Riley-style crossover (60–350 Hz / 1800–8000 Hz),
 *   independent per-band fast/slow differential envelope attack & room decay shaping,
 *   DC-blocked sub-harmonic low-band transient punch synthesis, parallel dry/wet mix,
 *   output trim, and Float32 soft-knee ceiling strictly <= 0.99.
 */

export type AudioTransientEnvelopeShaperMode =
  | 'drum-bus-punch'
  | 'dialogue-room-tight'
  | 'acoustic-snap-sustain'
  | 'master-transient-glue';

export type AudioTransientEnvelopeShaperPresetId =
  | 'drum-bus-punch'
  | 'dialogue-room-tight'
  | 'acoustic-snap-sustain'
  | 'master-transient-glue';

export interface AudioTransientEnvelopeShaperConfig {
  readonly enabled: boolean;
  readonly mode: AudioTransientEnvelopeShaperMode;
  /** Low/Mid Linkwitz-Riley crossover frequency in Hz (60..350). */
  readonly lowCrossoverHz: number;
  /** Mid/High Linkwitz-Riley crossover frequency in Hz (1800..8000). */
  readonly highCrossoverHz: number;
  /** Low-band transient attack gain in dB (-12..12). */
  readonly lowAttackDb: number;
  /** Mid-band transient attack gain in dB (-12..12). */
  readonly midAttackDb: number;
  /** High-band transient attack gain in dB (-12..12). */
  readonly highAttackDb: number;
  /** Room tail decay tightening/expansion in dB (-12..12). */
  readonly roomDecayDb: number;
  /** Sub-harmonic low-band transient punch synthesis percentage (0..100). */
  readonly subPunch: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly dryWetMix: number;
}

export interface AudioTransientEnvelopeShaperPreset {
  readonly id: AudioTransientEnvelopeShaperPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTransientEnvelopeShaperConfig>;
}

export interface AudioTransientEnvelopeShaperTelemetry {
  readonly bypassed: boolean;
  readonly mode: AudioTransientEnvelopeShaperMode;
  readonly modeLabel: string;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly peakLinear: number;
  readonly peakCeilingSafe: boolean;
  readonly averageTransientBoostDb: number;
  readonly maxTransientBoostDb: number;
  readonly averageRoomDecayGainDb: number;
  readonly subHarmonicEnergyRatio: number;
  readonly lowCrossoverHz: number;
  readonly highCrossoverHz: number;
}

export interface AudioTransientEnvelopeShaperResult {
  readonly bypassed: boolean;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly config: Readonly<AudioTransientEnvelopeShaperConfig>;
  readonly telemetry: Readonly<AudioTransientEnvelopeShaperTelemetry>;
}

export const AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES: readonly AudioTransientEnvelopeShaperMode[] =
  Object.freeze([
    'drum-bus-punch',
    'dialogue-room-tight',
    'acoustic-snap-sustain',
    'master-transient-glue',
  ]);

const CEILING_LINEAR = 0.99;
const FLOAT32_CEILING_LINEAR = 0.98999995;
const SOFT_CLIP_KNEE = 0.94;
const MIN_RMS_FLOOR = 1e-6;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDbfs(linear: number): number {
  const safe = Math.max(MIN_RMS_FLOOR, Math.abs(linear));
  return roundTo(20 * Math.log10(safe), 2);
}

export function validateAudioTransientEnvelopeShaperMode(
  mode: unknown,
): AudioTransientEnvelopeShaperMode {
  switch (mode) {
    case 'drum-bus-punch':
    case 'dialogue-room-tight':
    case 'acoustic-snap-sustain':
    case 'master-transient-glue':
      return mode;
    default:
      return 'drum-bus-punch';
  }
}

export function getAudioTransientEnvelopeShaperModeLabel(
  mode: AudioTransientEnvelopeShaperMode,
): string {
  switch (mode) {
    case 'drum-bus-punch':
      return 'Drum Bus Punch';
    case 'dialogue-room-tight':
      return 'Dialogue Room Tight';
    case 'acoustic-snap-sustain':
      return 'Acoustic Snap & Sustain';
    case 'master-transient-glue':
      return 'Master Transient Glue';
    default:
      return 'Drum Bus Punch';
  }
}

interface ModeCalibration {
  readonly fastAttackMs: number;
  readonly slowAttackMs: number;
  readonly tailReleaseMs: number;
  readonly attackScale: number;
  readonly decayScale: number;
  readonly subPunchScale: number;
  readonly subCutoffHz: number;
}

function getModeCalibration(mode: AudioTransientEnvelopeShaperMode): ModeCalibration {
  switch (mode) {
    case 'drum-bus-punch':
      return {
        fastAttackMs: 1.8,
        slowAttackMs: 28,
        tailReleaseMs: 95,
        attackScale: 1.15,
        decayScale: 1.0,
        subPunchScale: 1.25,
        subCutoffHz: 85,
      };
    case 'dialogue-room-tight':
      return {
        fastAttackMs: 2.5,
        slowAttackMs: 36,
        tailReleaseMs: 75,
        attackScale: 0.9,
        decayScale: 1.3,
        subPunchScale: 0.55,
        subCutoffHz: 95,
      };
    case 'acoustic-snap-sustain':
      return {
        fastAttackMs: 2.0,
        slowAttackMs: 32,
        tailReleaseMs: 130,
        attackScale: 1.05,
        decayScale: 1.15,
        subPunchScale: 0.75,
        subCutoffHz: 90,
      };
    case 'master-transient-glue':
      return {
        fastAttackMs: 3.5,
        slowAttackMs: 48,
        tailReleaseMs: 110,
        attackScale: 0.8,
        decayScale: 0.85,
        subPunchScale: 0.9,
        subCutoffHz: 75,
      };
  }
}

export function createBypassAudioTransientEnvelopeShaperConfig(): Readonly<AudioTransientEnvelopeShaperConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'drum-bus-punch',
    lowCrossoverHz: 180,
    highCrossoverHz: 3600,
    lowAttackDb: 0,
    midAttackDb: 0,
    highAttackDb: 0,
    roomDecayDb: 0,
    subPunch: 0,
    outputTrimDb: 0,
    dryWetMix: 0,
  });
}

export function sanitizeAudioTransientEnvelopeShaperConfig(
  input?: Partial<AudioTransientEnvelopeShaperConfig> | null,
): Readonly<AudioTransientEnvelopeShaperConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: validateAudioTransientEnvelopeShaperMode(src.mode),
    lowCrossoverHz: Math.round(clampFinite(src.lowCrossoverHz, 180, 60, 350)),
    highCrossoverHz: Math.round(clampFinite(src.highCrossoverHz, 3600, 1800, 8000)),
    lowAttackDb: roundTo(clampFinite(src.lowAttackDb, 0, -12, 12), 1),
    midAttackDb: roundTo(clampFinite(src.midAttackDb, 0, -12, 12), 1),
    highAttackDb: roundTo(clampFinite(src.highAttackDb, 0, -12, 12), 1),
    roomDecayDb: roundTo(clampFinite(src.roomDecayDb, 0, -12, 12), 1),
    subPunch: roundTo(clampFinite(src.subPunch, 0, 0, 100), 1),
    outputTrimDb: roundTo(clampFinite(src.outputTrimDb, 0, -12, 6), 2),
    dryWetMix: roundTo(clampFinite(src.dryWetMix, 0, 0, 100), 1),
  });
}

const RAW_PRESETS: readonly AudioTransientEnvelopeShaperPreset[] = [
  {
    id: 'drum-bus-punch',
    label: 'Drum Bus Punch',
    description:
      'High-impact 3-band drum bus shaper with tight sub-harmonic kick punch, crisp snare snap, and controlled room tail.',
    config: sanitizeAudioTransientEnvelopeShaperConfig({
      enabled: true,
      mode: 'drum-bus-punch',
      lowCrossoverHz: 140,
      highCrossoverHz: 3400,
      lowAttackDb: 5.5,
      midAttackDb: 4.0,
      highAttackDb: 3.0,
      roomDecayDb: -3.5,
      subPunch: 58,
      outputTrimDb: -1.0,
      dryWetMix: 90,
    }),
  },
  {
    id: 'dialogue-room-tight',
    label: 'Dialogue Room Tight',
    description:
      'Tightens boxy room reflections and reverberant tails on location dialogue while preserving crisp vocal consonant clarity.',
    config: sanitizeAudioTransientEnvelopeShaperConfig({
      enabled: true,
      mode: 'dialogue-room-tight',
      lowCrossoverHz: 220,
      highCrossoverHz: 4200,
      lowAttackDb: -1.5,
      midAttackDb: 2.5,
      highAttackDb: 2.0,
      roomDecayDb: -8.5,
      subPunch: 0,
      outputTrimDb: 0.5,
      dryWetMix: 100,
    }),
  },
  {
    id: 'acoustic-snap-sustain',
    label: 'Acoustic Snap & Sustain',
    description:
      'Enhances pick attack and upper-harmonic shimmer on acoustic guitars and strings while gently blooming natural body sustain.',
    config: sanitizeAudioTransientEnvelopeShaperConfig({
      enabled: true,
      mode: 'acoustic-snap-sustain',
      lowCrossoverHz: 190,
      highCrossoverHz: 4600,
      lowAttackDb: 1.5,
      midAttackDb: 3.5,
      highAttackDb: 4.5,
      roomDecayDb: 4.0,
      subPunch: 12,
      outputTrimDb: -0.5,
      dryWetMix: 85,
    }),
  },
  {
    id: 'master-transient-glue',
    label: 'Master Transient Glue',
    description:
      'Subtle parallel multiband micro-transient sculpting and controlled sub-punch for cohesive, broadcast-ready stereo masters.',
    config: sanitizeAudioTransientEnvelopeShaperConfig({
      enabled: true,
      mode: 'master-transient-glue',
      lowCrossoverHz: 120,
      highCrossoverHz: 5200,
      lowAttackDb: 2.0,
      midAttackDb: 1.5,
      highAttackDb: 1.5,
      roomDecayDb: -1.5,
      subPunch: 24,
      outputTrimDb: -0.5,
      dryWetMix: 75,
    }),
  },
];

export const AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS: readonly AudioTransientEnvelopeShaperPreset[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESET_MAP: ReadonlyMap<
  AudioTransientEnvelopeShaperPresetId,
  AudioTransientEnvelopeShaperPreset
> = new Map(
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioTransientEnvelopeShaperPresetById(
  id: string | null | undefined,
): AudioTransientEnvelopeShaperPreset | null {
  if (typeof id !== 'string') return null;
  const found = AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESET_MAP.get(
    id as AudioTransientEnvelopeShaperPresetId,
  );
  return found ?? null;
}

function softCeilingLimit(sample: number): number {
  const abs = Math.abs(sample);
  if (abs <= SOFT_CLIP_KNEE) return sample;
  const sign = sample < 0 ? -1 : 1;
  const excess = abs - SOFT_CLIP_KNEE;
  const headroom = FLOAT32_CEILING_LINEAR - SOFT_CLIP_KNEE;
  const compressed = SOFT_CLIP_KNEE + headroom * Math.tanh(excess / headroom);
  return sign * Math.min(FLOAT32_CEILING_LINEAR, compressed);
}

function computeOnePoleAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedHz = Math.min(sampleRate * 0.42, Math.max(10, cutoffHz));
  return Math.exp((-2 * Math.PI * clampedHz) / sampleRate);
}

function computeEnvCoeff(timeMs: number, sampleRate: number): number {
  const clampedMs = Math.max(0.2, timeMs);
  return Math.exp(-1 / ((clampedMs * 0.001) * sampleRate));
}

function computeBufferStats(
  left: Float32Array,
  right: Float32Array,
  length: number,
): { rms: number; peak: number } {
  if (length <= 0) return { rms: 0, peak: 0 };
  let sqSum = 0;
  let peak = 0;
  for (let i = 0; i < length; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sqSum += 0.5 * (l * l + r * r);
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  return { rms: Math.sqrt(sqSum / length), peak };
}

/**
 * Pure, deterministic, non-mutating planar Float32 stereo multiband transient
 * envelope shaper, sub-harmonic punch synthesizer & room decay controller.
 */
export function processAudioTransientEnvelopeShaperStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioTransientEnvelopeShaperConfig> | null,
): Readonly<AudioTransientEnvelopeShaperResult> {
  const config = sanitizeAudioTransientEnvelopeShaperConfig(configInput);
  const sr = clampFinite(sampleRate, 48000, 8000, 192000);
  const length = Math.min(leftInput.length, rightInput.length);

  if (!config.enabled || config.dryWetMix <= 0 || length === 0) {
    const outLeft = new Float32Array(length);
    const outRight = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      outLeft[i] = leftInput[i];
      outRight[i] = rightInput[i];
    }
    const stats = computeBufferStats(outLeft, outRight, length);
    const telemetry: AudioTransientEnvelopeShaperTelemetry = Object.freeze({
      bypassed: true,
      mode: config.mode,
      modeLabel: getAudioTransientEnvelopeShaperModeLabel(config.mode),
      inputRmsDbfs: linearToDbfs(stats.rms),
      outputRmsDbfs: linearToDbfs(stats.rms),
      peakLinear: roundTo(stats.peak, 4),
      peakCeilingSafe: stats.peak <= CEILING_LINEAR + 1e-6,
      averageTransientBoostDb: 0,
      maxTransientBoostDb: 0,
      averageRoomDecayGainDb: 0,
      subHarmonicEnergyRatio: 0,
      lowCrossoverHz: config.lowCrossoverHz,
      highCrossoverHz: config.highCrossoverHz,
    });
    return Object.freeze({
      bypassed: true,
      left: outLeft,
      right: outRight,
      config,
      telemetry,
    });
  }

  const cal = getModeCalibration(config.mode);
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const inputStats = computeBufferStats(leftInput, rightInput, length);

  // 3-band Linkwitz-Riley-style cascaded 2-stage 1-pole crossover coefficients
  const lowAlpha = computeOnePoleAlpha(config.lowCrossoverHz, sr);
  const highAlpha = computeOnePoleAlpha(config.highCrossoverHz, sr);

  // Crossover filter states (2 cascaded stages per channel per split = LR2 slope)
  let lowLp1L = 0;
  let lowLp2L = 0;
  let lowLp1R = 0;
  let lowLp2R = 0;

  let highLp1L = 0;
  let highLp2L = 0;
  let highLp1R = 0;
  let highLp2R = 0;

  // Per-band fast/slow differential envelope coefficients
  const fastCoeff = computeEnvCoeff(cal.fastAttackMs, sr);
  const slowCoeff = computeEnvCoeff(cal.slowAttackMs, sr);
  const tailCoeff = computeEnvCoeff(cal.tailReleaseMs, sr);

  let fastLow = 0;
  let slowLow = 0;
  let fastMid = 0;
  let slowMid = 0;
  let fastHigh = 0;
  let slowHigh = 0;
  let tailMidHigh = 0;

  // Sub-harmonic low-band transient punch state (zero-crossing octave divider + LP + DC block)
  const subLpAlpha = computeOnePoleAlpha(cal.subCutoffHz, sr);
  const dcBlockR = Math.exp((-2 * Math.PI * 24) / sr);
  let prevLowMono = 0;
  let subFlipSign = 1;
  let subLpState = 0;
  let subDcPrevIn = 0;
  let subDcPrevOut = 0;

  const subPunchAmt = (config.subPunch / 100) * 0.65 * cal.subPunchScale;
  const wetMix = config.dryWetMix / 100;
  const dryMix = 1 - wetMix;
  const trimGain = dbToLinear(config.outputTrimDb);

  let totalTransientDb = 0;
  let maxTransientDb = 0;
  let totalRoomDecayDb = 0;
  let subEnergySqSum = 0;
  let outSqSum = 0;
  let peakLinear = 0;

  for (let i = 0; i < length; i += 1) {
    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    // 1. 3-band Linkwitz-Riley-style crossover split (Low / Mid / High)
    lowLp1L = lowAlpha * lowLp1L + (1 - lowAlpha) * dryL;
    lowLp2L = lowAlpha * lowLp2L + (1 - lowAlpha) * lowLp1L;
    const lowL = lowLp2L;

    lowLp1R = lowAlpha * lowLp1R + (1 - lowAlpha) * dryR;
    lowLp2R = lowAlpha * lowLp2R + (1 - lowAlpha) * lowLp1R;
    const lowR = lowLp2R;

    const midHighL = dryL - lowL;
    const midHighR = dryR - lowR;

    highLp1L = highAlpha * highLp1L + (1 - highAlpha) * midHighL;
    highLp2L = highAlpha * highLp2L + (1 - highAlpha) * highLp1L;
    const midL = highLp2L;
    const highL = midHighL - midL;

    highLp1R = highAlpha * highLp1R + (1 - highAlpha) * midHighR;
    highLp2R = highAlpha * highLp2R + (1 - highAlpha) * highLp1R;
    const midR = highLp2R;
    const highR = midHighR - midR;

    // 2. Stereo-linked fast & slow differential envelopes per band
    const absLow = 0.5 * (Math.abs(lowL) + Math.abs(lowR));
    const absMid = 0.5 * (Math.abs(midL) + Math.abs(midR));
    const absHigh = 0.5 * (Math.abs(highL) + Math.abs(highR));

    fastLow = fastCoeff * fastLow + (1 - fastCoeff) * absLow;
    slowLow = slowCoeff * slowLow + (1 - slowCoeff) * absLow;

    fastMid = fastCoeff * fastMid + (1 - fastCoeff) * absMid;
    slowMid = slowCoeff * slowMid + (1 - slowCoeff) * absMid;

    fastHigh = fastCoeff * fastHigh + (1 - fastCoeff) * absHigh;
    slowHigh = slowCoeff * slowHigh + (1 - slowCoeff) * absHigh;

    const absMidHigh = 0.5 * (absMid + absHigh);
    tailMidHigh =
      absMidHigh > tailMidHigh
        ? fastCoeff * tailMidHigh + (1 - fastCoeff) * absMidHigh
        : tailCoeff * tailMidHigh + (1 - tailCoeff) * absMidHigh;

    // Positive differential ratio [0..1] marks transient attack onset
    const lowAttackRatio = Math.min(1, Math.max(0, (fastLow - slowLow) / (slowLow + 0.004)));
    const midAttackRatio = Math.min(1, Math.max(0, (fastMid - slowMid) / (slowMid + 0.004)));
    const highAttackRatio = Math.min(1, Math.max(0, (fastHigh - slowHigh) / (slowHigh + 0.004)));

    // Tail decay ratio [0..1] marks sustain/room decay phase (when slow/tail exceeds fast)
    const fastMidHigh = 0.5 * (fastMid + fastHigh);
    const roomTailRatio = Math.min(
      1,
      Math.max(0, (tailMidHigh - fastMidHigh) / (tailMidHigh + 0.004)),
    );

    const lowAttackGainDb = config.lowAttackDb * lowAttackRatio * cal.attackScale;
    const midAttackGainDb = config.midAttackDb * midAttackRatio * cal.attackScale;
    const highAttackGainDb = config.highAttackDb * highAttackRatio * cal.attackScale;
    const roomDecayGainDb = config.roomDecayDb * roomTailRatio * cal.decayScale;

    const avgBandAttackDb = (lowAttackGainDb + midAttackGainDb + highAttackGainDb) / 3;
    totalTransientDb += avgBandAttackDb;
    if (Math.abs(avgBandAttackDb) > Math.abs(maxTransientDb)) {
      maxTransientDb = avgBandAttackDb;
    }
    totalRoomDecayDb += roomDecayGainDb;

    // Apply per-band attack + room decay gains (room decay acts predominantly on mid/high tail)
    const lowGain = dbToLinear(lowAttackGainDb + roomDecayGainDb * 0.35);
    const midGain = dbToLinear(midAttackGainDb + roomDecayGainDb);
    const highGain = dbToLinear(highAttackGainDb + roomDecayGainDb * 0.9);

    // 3. Sub-harmonic low-band transient punch synthesis (DC-blocked)
    const lowMono = 0.5 * (lowL + lowR);
    if (prevLowMono <= 0 && lowMono > 0) {
      subFlipSign = -subFlipSign;
    }
    prevLowMono = lowMono;

    let subSample = 0;
    if (subPunchAmt > 0) {
      const subRaw = subFlipSign * Math.abs(lowMono) * (0.35 + 0.65 * lowAttackRatio);
      subLpState = subLpAlpha * subLpState + (1 - subLpAlpha) * subRaw;
      const subDc = subLpState - subDcPrevIn + dcBlockR * subDcPrevOut;
      subDcPrevIn = subLpState;
      subDcPrevOut = subDc;
      subSample = Math.tanh(subDc * 1.8) * subPunchAmt;
      subEnergySqSum += subSample * subSample;
    }

    // 4. Recombine bands + sub-harmonic punch + parallel dry/wet mix + output trim + ceiling
    const wetL = lowL * lowGain + midL * midGain + highL * highGain + subSample;
    const wetR = lowR * lowGain + midR * midGain + highR * highGain + subSample;

    const mixedL = (dryL * dryMix + wetL * wetMix) * trimGain;
    const mixedR = (dryR * dryMix + wetR * wetMix) * trimGain;

    const finalL = softCeilingLimit(mixedL);
    const finalR = softCeilingLimit(mixedR);

    outLeft[i] = finalL;
    outRight[i] = finalR;

    outSqSum += 0.5 * (finalL * finalL + finalR * finalR);
    const al = Math.abs(finalL);
    const ar = Math.abs(finalR);
    if (al > peakLinear) peakLinear = al;
    if (ar > peakLinear) peakLinear = ar;
  }

  const outRms = Math.sqrt(outSqSum / length);
  const subRms = Math.sqrt(subEnergySqSum / length);
  const subHarmonicEnergyRatio = roundTo(
    Math.min(1, subRms / Math.max(0.01, inputStats.rms)),
    4,
  );

  const telemetry: AudioTransientEnvelopeShaperTelemetry = Object.freeze({
    bypassed: false,
    mode: config.mode,
    modeLabel: getAudioTransientEnvelopeShaperModeLabel(config.mode),
    inputRmsDbfs: linearToDbfs(inputStats.rms),
    outputRmsDbfs: linearToDbfs(outRms),
    peakLinear: roundTo(peakLinear, 4),
    peakCeilingSafe: peakLinear <= CEILING_LINEAR + 1e-6,
    averageTransientBoostDb: roundTo(totalTransientDb / length, 2),
    maxTransientBoostDb: roundTo(maxTransientDb, 2),
    averageRoomDecayGainDb: roundTo(totalRoomDecayDb / length, 2),
    subHarmonicEnergyRatio,
    lowCrossoverHz: config.lowCrossoverHz,
    highCrossoverHz: config.highCrossoverHz,
  });

  return Object.freeze({
    bypassed: false,
    left: outLeft,
    right: outRight,
    config,
    telemetry,
  });
}

/**
 * Deterministic telemetry analyzer for a stereo audio buffer and config.
 */
export function analyzeAudioTransientEnvelopeShaperTelemetry(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioTransientEnvelopeShaperConfig> | null,
): Readonly<AudioTransientEnvelopeShaperTelemetry> {
  return processAudioTransientEnvelopeShaperStereo(
    leftInput,
    rightInput,
    sampleRate,
    configInput,
  ).telemetry;
}

/**
 * Builds an injection-safe FFmpeg audio filtergraph approximating the configured
 * 3-band transient attack shaping, sub-harmonic punch shelf, room decay gate/expansion,
 * output trim, and soft ceiling limiter. Returns `'anull'` on bypass.
 */
export function buildAudioTransientEnvelopeShaperFiltergraph(
  configInput?: Partial<AudioTransientEnvelopeShaperConfig> | null,
): string {
  const config = sanitizeAudioTransientEnvelopeShaperConfig(configInput);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'anull';
  }

  const cal = getModeCalibration(config.mode);
  const filters: string[] = [];
  const wetScale = config.dryWetMix / 100;

  // 1. Low-band transient punch / bass shelf around lowCrossoverHz
  const lowShelfDb = roundTo(
    (config.lowAttackDb * 0.45 + (config.subPunch / 100) * 4.5) * wetScale,
    2,
  );
  if (Math.abs(lowShelfDb) > 0.05) {
    filters.push(`bass=g=${lowShelfDb}:f=${config.lowCrossoverHz}:t=q:w=0.75`);
  }

  // 2. Mid-band presence / snap peaking EQ
  const midCenterHz = Math.round(Math.sqrt(config.lowCrossoverHz * config.highCrossoverHz));
  const midGainDb = roundTo(config.midAttackDb * 0.4 * wetScale, 2);
  if (Math.abs(midGainDb) > 0.05) {
    filters.push(`equalizer=f=${midCenterHz}:t=q:w=1.1:g=${midGainDb}`);
  }

  // 3. High-band transient snap shelf at highCrossoverHz
  const highShelfDb = roundTo(config.highAttackDb * 0.45 * wetScale, 2);
  if (Math.abs(highShelfDb) > 0.05) {
    filters.push(`treble=g=${highShelfDb}:f=${config.highCrossoverHz}:t=q:w=0.7`);
  }

  // 4. Room decay tightening (agate) or sustain expansion (acompressor)
  if (config.roomDecayDb < -0.25) {
    const ratio = roundTo(1 + (Math.abs(config.roomDecayDb) / 12) * 3.5 * wetScale, 2);
    const release = roundTo(cal.tailReleaseMs, 1);
    filters.push(`agate=threshold=0.04:ratio=${ratio}:attack=4:release=${release}`);
  } else if (config.roomDecayDb > 0.25) {
    const ratio = roundTo(1 + (config.roomDecayDb / 12) * 2.2 * wetScale, 2);
    const release = roundTo(cal.tailReleaseMs, 1);
    filters.push(
      `acompressor=threshold=0.18:ratio=${ratio}:attack=25:release=${release}:knee=4:mix=${roundTo(wetScale, 2)}`,
    );
  }

  // 5. Output trim
  if (Math.abs(config.outputTrimDb) > 0.01) {
    filters.push(`volume=${config.outputTrimDb.toFixed(2)}dB`);
  }

  // 6. Soft ceiling limiter <= 0.99
  filters.push(`alimiter=limit=${CEILING_LINEAR}:attack=4:release=45`);

  return filters.join(',');
}

/**
 * Concise deterministic status summary for UI readouts & telemetry.
 */
export function summarizeAudioTransientEnvelopeShaperConfig(
  configInput?: Partial<AudioTransientEnvelopeShaperConfig> | null,
): string {
  const config = sanitizeAudioTransientEnvelopeShaperConfig(configInput);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'Bypass (dry stereo)';
  }
  const modeLabel = getAudioTransientEnvelopeShaperModeLabel(config.mode);
  const fmtSigned = (v: number): string => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`;
  return `${modeLabel} · Xover ${config.lowCrossoverHz}/${config.highCrossoverHz}Hz · Atk ${fmtSigned(config.lowAttackDb)}/${fmtSigned(config.midAttackDb)}/${fmtSigned(config.highAttackDb)} · Decay ${fmtSigned(config.roomDecayDb)} · Sub ${Math.round(config.subPunch)}% · Trim ${fmtSigned(config.outputTrimDb)} · Mix ${Math.round(config.dryWetMix)}%`;
}

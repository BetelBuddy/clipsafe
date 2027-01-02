/**
 * Pro-NLE Phase 121 — Pure Zero-Dependency Audio Stereo Harmonic Exciter,
 * Analog Console Transformer & Bus Tape Glue Engine.
 *
 * Architectural & Security Invariants:
 * - Pure TypeScript, zero external dependencies, 100% deterministic (zero Math.random()).
 * - CodeQL-clean: zero dynamic plain-object bracket indexing, zero eval/Function,
 *   zero ReDoS regexes, prototype-safe ReadonlyMap preset lookup returning null.
 * - Deeply frozen (`Object.freeze` recursively) configs, presets, telemetry, and results.
 * - Non-mutating planar Float32 stereo DSP with exact bit-identical bypass when disabled
 *   or mixPct <= 0, DC-blocked asymmetric even/odd soft harmonic waveshaping, soft-knee
 *   RMS bus glue compression, high-frequency air shelf, subtle analog L/R console crosstalk,
 *   parallel dry/wet mix, output trim, and Float32 soft-knee ceiling strictly <= 0.99.
 */

export type AudioAnalogConsoleGlueMode =
  | 'british-console-bus'
  | 'american-transformer'
  | 'master-tape-glue'
  | 'harmonic-air-exciter';

export type AudioAnalogConsoleGluePresetId =
  | 'british-ssl-bus-glue'
  | 'neve-transformer-warmth'
  | 'master-15ips-tape-glue'
  | 'vocal-air-exciter';

export interface AudioAnalogConsoleGlueConfig {
  readonly enabled: boolean;
  readonly mode: AudioAnalogConsoleGlueMode;
  /** Input transformer saturation drive in dB (0..18). */
  readonly transformerDriveDb: number;
  /** Asymmetric 2nd-order even harmonic warmth percentage (0..100). */
  readonly evenHarmonicsPct: number;
  /** Symmetric 3rd-order odd harmonic tape/iron edge percentage (0..100). */
  readonly oddHarmonicsPct: number;
  /** Soft-knee RMS stereo bus glue compression percentage (0..100). */
  readonly tapeGlueCompPct: number;
  /** High-frequency 10 kHz harmonic air shelf boost in dB (0..9). */
  readonly highAirSheenDb: number;
  /** Subtle analog console L/R channel crosstalk percentage (0..30). */
  readonly stereoCrosstalkPct: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly mixPct: number;
}

export interface AudioAnalogConsoleGluePreset {
  readonly id: AudioAnalogConsoleGluePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioAnalogConsoleGlueConfig>;
}

export interface AudioAnalogConsoleGlueTelemetry {
  readonly bypassed: boolean;
  readonly mode: AudioAnalogConsoleGlueMode;
  readonly modeLabel: string;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly peakLinear: number;
  readonly peakCeilingSafe: boolean;
  readonly averageGlueGainReductionDb: number;
  readonly maxGlueGainReductionDb: number;
  readonly harmonicDensityIndex: number;
  readonly airShelfGainDb: number;
  readonly stereoCrosstalkRatio: number;
}

export interface AudioAnalogConsoleGlueResult {
  readonly bypassed: boolean;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly config: Readonly<AudioAnalogConsoleGlueConfig>;
  readonly telemetry: Readonly<AudioAnalogConsoleGlueTelemetry>;
}

export const AUDIO_ANALOG_CONSOLE_GLUE_MODES: readonly AudioAnalogConsoleGlueMode[] =
  Object.freeze([
    'british-console-bus',
    'american-transformer',
    'master-tape-glue',
    'harmonic-air-exciter',
  ]);

const CEILING_LINEAR = 0.99;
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

export function validateAudioAnalogConsoleGlueMode(
  mode: unknown,
): AudioAnalogConsoleGlueMode {
  switch (mode) {
    case 'british-console-bus':
    case 'american-transformer':
    case 'master-tape-glue':
    case 'harmonic-air-exciter':
      return mode;
    default:
      return 'british-console-bus';
  }
}

export function getAudioAnalogConsoleGlueModeLabel(
  mode: AudioAnalogConsoleGlueMode,
): string {
  switch (mode) {
    case 'british-console-bus':
      return 'British Console Bus';
    case 'american-transformer':
      return 'American Transformer';
    case 'master-tape-glue':
      return 'Master Tape Glue';
    case 'harmonic-air-exciter':
      return 'Harmonic Air Exciter';
    default:
      return 'British Console Bus';
  }
}

interface ModeCalibration {
  readonly driveScale: number;
  readonly evenBias: number;
  readonly oddBias: number;
  readonly compThresholdDb: number;
  readonly compRatioBase: number;
  readonly attackMs: number;
  readonly releaseMs: number;
  readonly airFreqHz: number;
  readonly crosstalkScale: number;
}

function getModeCalibration(mode: AudioAnalogConsoleGlueMode): ModeCalibration {
  switch (mode) {
    case 'british-console-bus':
      return {
        driveScale: 0.95,
        evenBias: 0.9,
        oddBias: 1.05,
        compThresholdDb: -16,
        compRatioBase: 3.2,
        attackMs: 10,
        releaseMs: 100,
        airFreqHz: 10500,
        crosstalkScale: 0.85,
      };
    case 'american-transformer':
      return {
        driveScale: 1.2,
        evenBias: 1.25,
        oddBias: 0.85,
        compThresholdDb: -14,
        compRatioBase: 2.4,
        attackMs: 16,
        releaseMs: 140,
        airFreqHz: 9000,
        crosstalkScale: 1.1,
      };
    case 'master-tape-glue':
      return {
        driveScale: 1.1,
        evenBias: 0.85,
        oddBias: 1.3,
        compThresholdDb: -18,
        compRatioBase: 3.8,
        attackMs: 6,
        releaseMs: 120,
        airFreqHz: 11500,
        crosstalkScale: 1.0,
      };
    case 'harmonic-air-exciter':
      return {
        driveScale: 0.85,
        evenBias: 1.3,
        oddBias: 0.7,
        compThresholdDb: -12,
        compRatioBase: 2.0,
        attackMs: 12,
        releaseMs: 90,
        airFreqHz: 10000,
        crosstalkScale: 0.65,
      };
  }
}

export function createBypassAudioAnalogConsoleGlueConfig(): Readonly<AudioAnalogConsoleGlueConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'british-console-bus',
    transformerDriveDb: 0,
    evenHarmonicsPct: 0,
    oddHarmonicsPct: 0,
    tapeGlueCompPct: 0,
    highAirSheenDb: 0,
    stereoCrosstalkPct: 0,
    outputTrimDb: 0,
    mixPct: 0,
  });
}

export function sanitizeAudioAnalogConsoleGlueConfig(
  input?: Partial<AudioAnalogConsoleGlueConfig> | null,
): Readonly<AudioAnalogConsoleGlueConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: validateAudioAnalogConsoleGlueMode(src.mode),
    transformerDriveDb: roundTo(clampFinite(src.transformerDriveDb, 0, 0, 18), 2),
    evenHarmonicsPct: roundTo(clampFinite(src.evenHarmonicsPct, 0, 0, 100), 1),
    oddHarmonicsPct: roundTo(clampFinite(src.oddHarmonicsPct, 0, 0, 100), 1),
    tapeGlueCompPct: roundTo(clampFinite(src.tapeGlueCompPct, 0, 0, 100), 1),
    highAirSheenDb: roundTo(clampFinite(src.highAirSheenDb, 0, 0, 9), 2),
    stereoCrosstalkPct: roundTo(clampFinite(src.stereoCrosstalkPct, 0, 0, 30), 1),
    outputTrimDb: roundTo(clampFinite(src.outputTrimDb, 0, -12, 6), 2),
    mixPct: roundTo(clampFinite(src.mixPct, 0, 0, 100), 1),
  });
}

const RAW_PRESETS: readonly AudioAnalogConsoleGluePreset[] = [
  {
    id: 'british-ssl-bus-glue',
    label: 'British SSL Bus Glue',
    description:
      'Classic VCA British console mix-bus glue with controlled punch, subtle iron harmonic sheen, and tight stereo cohesion.',
    config: sanitizeAudioAnalogConsoleGlueConfig({
      enabled: true,
      mode: 'british-console-bus',
      transformerDriveDb: 4.5,
      evenHarmonicsPct: 28,
      oddHarmonicsPct: 22,
      tapeGlueCompPct: 52,
      highAirSheenDb: 1.5,
      stereoCrosstalkPct: 6,
      outputTrimDb: -0.5,
      mixPct: 85,
    }),
  },
  {
    id: 'neve-transformer-warmth',
    label: 'Neve Transformer Warmth',
    description:
      'Rich Class-A iron-core input transformer warmth emphasizing lush 2nd-order even harmonics and musical low-mid density.',
    config: sanitizeAudioAnalogConsoleGlueConfig({
      enabled: true,
      mode: 'american-transformer',
      transformerDriveDb: 8.5,
      evenHarmonicsPct: 62,
      oddHarmonicsPct: 26,
      tapeGlueCompPct: 35,
      highAirSheenDb: 2.0,
      stereoCrosstalkPct: 10,
      outputTrimDb: -1.2,
      mixPct: 90,
    }),
  },
  {
    id: 'master-15ips-tape-glue',
    label: 'Master 15 IPS Tape Glue',
    description:
      'Mastering-grade 15 IPS half-inch tape saturation with balanced 3rd-order odd harmonics, smooth RMS bus glue, and analog crosstalk.',
    config: sanitizeAudioAnalogConsoleGlueConfig({
      enabled: true,
      mode: 'master-tape-glue',
      transformerDriveDb: 6.5,
      evenHarmonicsPct: 34,
      oddHarmonicsPct: 58,
      tapeGlueCompPct: 64,
      highAirSheenDb: 1.2,
      stereoCrosstalkPct: 8,
      outputTrimDb: -0.8,
      mixPct: 100,
    }),
  },
  {
    id: 'vocal-air-exciter',
    label: 'Vocal Air Exciter',
    description:
      'Silky stereo harmonic air exciter lifting 10 kHz vocal presence and crystalline overtones with gentle bus cohesion.',
    config: sanitizeAudioAnalogConsoleGlueConfig({
      enabled: true,
      mode: 'harmonic-air-exciter',
      transformerDriveDb: 3.5,
      evenHarmonicsPct: 54,
      oddHarmonicsPct: 18,
      tapeGlueCompPct: 28,
      highAirSheenDb: 4.5,
      stereoCrosstalkPct: 4,
      outputTrimDb: -0.6,
      mixPct: 80,
    }),
  },
];

export const AUDIO_ANALOG_CONSOLE_GLUE_PRESETS: readonly AudioAnalogConsoleGluePreset[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_ANALOG_CONSOLE_GLUE_PRESET_MAP: ReadonlyMap<
  AudioAnalogConsoleGluePresetId,
  AudioAnalogConsoleGluePreset
> = new Map(AUDIO_ANALOG_CONSOLE_GLUE_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioAnalogConsoleGluePresetById(
  id: unknown,
): AudioAnalogConsoleGluePreset | null {
  if (typeof id !== 'string') return null;
  switch (id) {
    case 'british-ssl-bus-glue':
    case 'neve-transformer-warmth':
    case 'master-15ips-tape-glue':
    case 'vocal-air-exciter':
      return AUDIO_ANALOG_CONSOLE_GLUE_PRESET_MAP.get(id) ?? null;
    default:
      return null;
  }
}

function softCeilingLimit(sample: number): number {
  const abs = Math.abs(sample);
  if (abs <= SOFT_CLIP_KNEE) return sample;
  const headroom = CEILING_LINEAR - SOFT_CLIP_KNEE;
  const excess = abs - SOFT_CLIP_KNEE;
  const compressed = SOFT_CLIP_KNEE + headroom * Math.tanh(excess / headroom);
  const clamped = Math.min(CEILING_LINEAR, compressed);
  return sample >= 0 ? clamped : -clamped;
}

function computeStereoRms(left: Float32Array, right: Float32Array): number {
  const n = Math.min(left.length, right.length);
  if (n === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    const l = left[i];
    const r = right[i];
    sumSq += 0.5 * (l * l + r * r);
  }
  return Math.sqrt(sumSq / n);
}

function computeStereoPeak(left: Float32Array, right: Float32Array): number {
  const n = Math.min(left.length, right.length);
  let peak = 0;
  for (let i = 0; i < n; i += 1) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  return peak;
}

/**
 * Deterministic, non-mutating planar Float32 stereo DSP processor for
 * analog console transformer saturation, harmonic exciter, bus tape glue,
 * high-frequency air shelf, subtle L/R crosstalk, and soft-knee ceiling protection.
 */
export function processAudioAnalogConsoleGlueStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioAnalogConsoleGlueConfig> | null,
): Readonly<AudioAnalogConsoleGlueResult> {
  const config = sanitizeAudioAnalogConsoleGlueConfig(configInput);
  const sr = clampFinite(sampleRate, 48000, 8000, 192000);
  const length = Math.min(leftInput.length, rightInput.length);

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const inputRms = computeStereoRms(leftInput, rightInput);

  if (!config.enabled || config.mixPct <= 0 || length === 0) {
    for (let i = 0; i < length; i += 1) {
      outLeft[i] = leftInput[i];
      outRight[i] = rightInput[i];
    }
    const peak = computeStereoPeak(outLeft, outRight);
    const telemetry: AudioAnalogConsoleGlueTelemetry = Object.freeze({
      bypassed: true,
      mode: config.mode,
      modeLabel: getAudioAnalogConsoleGlueModeLabel(config.mode),
      inputRmsDbfs: linearToDbfs(inputRms),
      outputRmsDbfs: linearToDbfs(inputRms),
      peakLinear: roundTo(peak, 4),
      peakCeilingSafe: peak <= CEILING_LINEAR + 1e-6,
      averageGlueGainReductionDb: 0,
      maxGlueGainReductionDb: 0,
      harmonicDensityIndex: 0,
      airShelfGainDb: 0,
      stereoCrosstalkRatio: 0,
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
  const wetMix = config.mixPct / 100;
  const dryMix = 1 - wetMix;

  const driveGain = dbToLinear(config.transformerDriveDb * cal.driveScale * 0.55);
  const driveCompensation = 1 / Math.max(1, Math.pow(driveGain, 0.72));
  const evenAmt = (config.evenHarmonicsPct / 100) * 0.42 * cal.evenBias;
  const oddAmt = (config.oddHarmonicsPct / 100) * 0.55 * cal.oddBias;

  // 1-pole DC blocker (~15 Hz) after asymmetric even-harmonic waveshaping
  const dcR = Math.exp((-2 * Math.PI * 15) / sr);
  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;

  // Soft-knee stereo linked RMS bus glue compressor
  const glueAmt = config.tapeGlueCompPct / 100;
  const compRatio = 1 + (cal.compRatioBase - 1) * glueAmt;
  const compThreshDb = cal.compThresholdDb - glueAmt * 6;
  const kneeDb = 6;
  const attackCoeff = Math.exp(-1 / ((cal.attackMs / 1000) * sr));
  const releaseCoeff = Math.exp(-1 / ((cal.releaseMs / 1000) * sr));
  let envSq = 0;

  // High-frequency 1-pole air shelf split (HPF complement boost)
  const airAlpha = Math.exp((-2 * Math.PI * cal.airFreqHz) / sr);
  const airBoostLinear = Math.max(0, dbToLinear(config.highAirSheenDb) - 1);
  let lpStateL = 0;
  let lpStateR = 0;

  // Subtle analog console L/R crosstalk
  const crosstalkRatio = (config.stereoCrosstalkPct / 100) * 0.25 * cal.crosstalkScale;
  const crosstalkMain = 1 - crosstalkRatio * 0.5;

  // Output trim
  const trimGain = dbToLinear(config.outputTrimDb);

  let totalGrDb = 0;
  let maxGrDb = 0;
  let harmonicDiffSqSum = 0;
  let outSqSum = 0;
  let peakLinear = 0;

  for (let i = 0; i < length; i += 1) {
    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    // 1. Transformer input drive + asymmetric even & symmetric odd soft waveshaping
    const drvL = dryL * driveGain;
    const drvR = dryR * driveGain;

    // Even harmonics: asymmetric quadratic + soft tanh; Odd harmonics: cubic + tanh saturation
    const shapedRawL =
      Math.tanh(drvL * (1 + oddAmt * 0.85)) +
      evenAmt * (drvL * drvL * 0.55) -
      oddAmt * 0.14 * drvL * drvL * drvL;
    const shapedRawR =
      Math.tanh(drvR * (1 + oddAmt * 0.85)) +
      evenAmt * (drvR * drvR * 0.55) -
      oddAmt * 0.14 * drvR * drvR * drvR;

    const satL = Math.tanh(shapedRawL) * driveCompensation;
    const satR = Math.tanh(shapedRawR) * driveCompensation;

    // 2. DC blocker to eliminate any DC offset from asymmetric even harmonics
    const dcL = satL - dcPrevInL + dcR * dcPrevOutL;
    dcPrevInL = satL;
    dcPrevOutL = dcL;

    const dcRVal = satR - dcPrevInR + dcR * dcPrevOutR;
    dcPrevInR = satR;
    dcPrevOutR = dcRVal;

    const diffL = dcL - dryL;
    const diffR = dcRVal - dryR;
    harmonicDiffSqSum += 0.5 * (diffL * diffL + diffR * diffR);

    // 3. Soft-knee stereo-linked RMS bus tape glue compression
    const instSq = 0.5 * (dcL * dcL + dcRVal * dcRVal);
    const coeff = instSq > envSq ? attackCoeff : releaseCoeff;
    envSq = coeff * envSq + (1 - coeff) * instSq;
    const envRms = Math.sqrt(Math.max(MIN_RMS_FLOOR * MIN_RMS_FLOOR, envSq));
    const envDb = 20 * Math.log10(envRms);

    let grDb = 0;
    if (glueAmt > 0 && compRatio > 1) {
      const overDb = envDb - compThreshDb;
      if (overDb > -kneeDb * 0.5) {
        let compressedOver = 0;
        if (overDb < kneeDb * 0.5) {
          const x = overDb + kneeDb * 0.5;
          compressedOver = ((1 - 1 / compRatio) * x * x) / (2 * kneeDb);
        } else {
          compressedOver = (1 - 1 / compRatio) * overDb;
        }
        grDb = Math.max(0, compressedOver);
      }
    }
    totalGrDb += grDb;
    if (grDb > maxGrDb) maxGrDb = grDb;

    // Mild auto-makeup proportional to glue amount so bus feels cohesive without collapsing
    const compGain = dbToLinear(-grDb + glueAmt * 0.8);
    const gluedL = dcL * compGain;
    const gluedR = dcRVal * compGain;

    // 4. High-frequency air sheen shelf
    lpStateL = airAlpha * lpStateL + (1 - airAlpha) * gluedL;
    lpStateR = airAlpha * lpStateR + (1 - airAlpha) * gluedR;
    const hpL = gluedL - lpStateL;
    const hpR = gluedR - lpStateR;
    const airyL = gluedL + hpL * airBoostLinear;
    const airyR = gluedR + hpR * airBoostLinear;

    // 5. Subtle analog L/R console crosstalk
    const xtalkL = airyL * crosstalkMain + airyR * crosstalkRatio;
    const xtalkR = airyR * crosstalkMain + airyL * crosstalkRatio;

    // 6. Parallel dry/wet mix + output trim + Float32 soft-knee ceiling (<= 0.99)
    const mixedL = (dryL * dryMix + xtalkL * wetMix) * trimGain;
    const mixedR = (dryR * dryMix + xtalkR * wetMix) * trimGain;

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
  const harmonicDiffRms = Math.sqrt(harmonicDiffSqSum / length);
  const harmonicDensityIndex = roundTo(
    Math.min(100, (harmonicDiffRms / Math.max(0.01, inputRms)) * 100),
    1,
  );

  const telemetry: AudioAnalogConsoleGlueTelemetry = Object.freeze({
    bypassed: false,
    mode: config.mode,
    modeLabel: getAudioAnalogConsoleGlueModeLabel(config.mode),
    inputRmsDbfs: linearToDbfs(inputRms),
    outputRmsDbfs: linearToDbfs(outRms),
    peakLinear: roundTo(peakLinear, 4),
    peakCeilingSafe: peakLinear <= CEILING_LINEAR + 1e-6,
    averageGlueGainReductionDb: roundTo(totalGrDb / length, 2),
    maxGlueGainReductionDb: roundTo(maxGrDb, 2),
    harmonicDensityIndex,
    airShelfGainDb: config.highAirSheenDb,
    stereoCrosstalkRatio: roundTo(crosstalkRatio, 4),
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
export function analyzeAudioAnalogConsoleGlueTelemetry(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioAnalogConsoleGlueConfig> | null,
): Readonly<AudioAnalogConsoleGlueTelemetry> {
  return processAudioAnalogConsoleGlueStereo(
    leftInput,
    rightInput,
    sampleRate,
    configInput,
  ).telemetry;
}

/**
 * Builds an injection-safe FFmpeg audio filtergraph matching the configured
 * analog console transformer, harmonic exciter, bus glue compressor, air shelf,
 * output trim, and soft ceiling limiter. Returns `'anull'` on bypass.
 */
export function buildAudioAnalogConsoleGlueFiltergraph(
  configInput?: Partial<AudioAnalogConsoleGlueConfig> | null,
): string {
  const config = sanitizeAudioAnalogConsoleGlueConfig(configInput);
  if (!config.enabled || config.mixPct <= 0) {
    return 'anull';
  }

  const cal = getModeCalibration(config.mode);
  const filters: string[] = [];
  const wetScale = config.mixPct / 100;

  // 1. Harmonic exciter (even + odd + transformer drive)
  const exciterAmount = roundTo(
    Math.min(
      10,
      ((config.transformerDriveDb / 18) * 3.5 +
        (config.evenHarmonicsPct / 100) * 3.0 +
        (config.oddHarmonicsPct / 100) * 2.5) *
        wetScale,
    ),
    2,
  );
  if (exciterAmount > 0.05) {
    const drive = roundTo(1 + (config.transformerDriveDb / 18) * 4 * cal.driveScale, 2);
    const blend = roundTo(
      ((config.evenHarmonicsPct - config.oddHarmonicsPct) / 100) * 4,
      2,
    );
    const freq = Math.round(cal.airFreqHz * 0.45);
    filters.push(
      `aexciter=level_in=1:level_out=1:amount=${exciterAmount}:drive=${drive}:blend=${blend}:freq=${freq}`,
    );
  }

  // 2. Soft-knee bus glue compression
  if (config.tapeGlueCompPct > 0) {
    const glueAmt = config.tapeGlueCompPct / 100;
    const thresholdLin = roundTo(dbToLinear(cal.compThresholdDb - glueAmt * 6), 4);
    const ratio = roundTo(1 + (cal.compRatioBase - 1) * glueAmt, 2);
    const attack = roundTo(cal.attackMs, 1);
    const release = roundTo(cal.releaseMs, 1);
    const mix = roundTo(wetScale, 2);
    filters.push(
      `acompressor=threshold=${thresholdLin}:ratio=${ratio}:attack=${attack}:release=${release}:knee=4:mix=${mix}`,
    );
  }

  // 3. High-frequency air sheen shelf
  if (config.highAirSheenDb > 0) {
    const gain = roundTo(config.highAirSheenDb * wetScale, 2);
    filters.push(`treble=g=${gain}:f=${Math.round(cal.airFreqHz)}:t=q:w=0.7`);
  }

  // 4. Output trim
  if (Math.abs(config.outputTrimDb) > 0.01) {
    filters.push(`volume=${config.outputTrimDb.toFixed(2)}dB`);
  }

  // 5. Soft ceiling limiter <= 0.99
  filters.push(`alimiter=limit=${CEILING_LINEAR}:attack=5:release=50`);

  return filters.join(',');
}

/**
 * Concise deterministic status summary for UI readouts & telemetry.
 */
export function summarizeAudioAnalogConsoleGlueConfig(
  configInput?: Partial<AudioAnalogConsoleGlueConfig> | null,
): string {
  const config = sanitizeAudioAnalogConsoleGlueConfig(configInput);
  if (!config.enabled || config.mixPct <= 0) {
    return 'Bypass (dry stereo)';
  }
  const modeLabel = getAudioAnalogConsoleGlueModeLabel(config.mode);
  const trimSign = config.outputTrimDb > 0 ? '+' : '';
  return `${modeLabel} · Drive ${config.transformerDriveDb.toFixed(1)}dB · Even ${Math.round(config.evenHarmonicsPct)}% / Odd ${Math.round(config.oddHarmonicsPct)}% · Glue ${Math.round(config.tapeGlueCompPct)}% · Air +${config.highAirSheenDb.toFixed(1)}dB · Xtalk ${Math.round(config.stereoCrosstalkPct)}% · Trim ${trimSign}${config.outputTrimDb.toFixed(1)}dB · Mix ${Math.round(config.mixPct)}%`;
}

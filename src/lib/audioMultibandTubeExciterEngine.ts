/**
 * Pro-NLE Phase 103 — Pure Zero-Dependency Audio Multiband Stereo Exciter,
 * Tube Presence Harmonics & High-Frequency Air Sculptor Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Complementary 1-pole crossover around crossoverHz (800..8000 Hz) so low
 *   fundamentals remain clean and phase-coherent
 * - Asymmetric 2nd-order triode warmth harmonics (DC-blocked) + symmetric
 *   3rd-order tape/pentode tanh presence harmonics on the excited high band
 * - High-frequency air shelf above 10 kHz (0..12 dB) + M/S stereo sheen widening
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero Math.random(), zero dynamic plain-object indexing,
 *   zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, mix === 0, or empty buffers
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioMultibandTubeExciterMode =
  | 'triode-vocal-air'
  | 'tape-mid-presence'
  | 'master-sparkle-sheen'
  | 'warm-harmonic-glue';

export type AudioMultibandTubeExciterPresetId =
  | 'broadcast-vocal-sheen'
  | 'warm-tube-master'
  | 'crispy-podcast-air'
  | 'analog-mid-presence';

export interface AudioMultibandTubeExciterConfig {
  readonly enabled: boolean;
  readonly mode: AudioMultibandTubeExciterMode;
  /** Complementary crossover split frequency in Hz (800..8000). */
  readonly crossoverHz: number;
  /** 2nd-order asymmetric triode warmth harmonic intensity (0..100). */
  readonly evenHarmonics: number;
  /** 3rd-order symmetric tape/pentode presence harmonic intensity (0..100). */
  readonly oddHarmonics: number;
  /** High-frequency air shelf boost above 10 kHz in dB (0..12). */
  readonly airBoostDb: number;
  /** Mid/Side stereo width sheen on the excited high band (0..100). */
  readonly stereoSheen: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioMultibandTubeExciterPreset {
  readonly id: AudioMultibandTubeExciterPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioMultibandTubeExciterConfig>;
}

export interface AudioMultibandTubeExciterTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly harmonicGainDb: number;
  readonly airTiltDb: number;
  readonly stereoSpreadIndex: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioMultibandTubeExciterMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioMultibandTubeExciterStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioMultibandTubeExciterConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioMultibandTubeExciterTelemetry>;
}

interface ModeVoicing {
  readonly evenWeight: number;
  readonly oddWeight: number;
  readonly airWeight: number;
  readonly sheenWeight: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_CROSSOVER_HZ = 800;
const MAX_CROSSOVER_HZ = 8000;
const MIN_PCT = 0;
const MAX_PCT = 100;
const MIN_AIR_DB = 0;
const MAX_AIR_DB = 12;
const AIR_SHELF_HZ = 10000;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const DC_BLOCK_R = 0.995;
const TWO_PI = 2 * Math.PI;

export const AUDIO_MULTIBAND_TUBE_EXCITER_MODES: readonly AudioMultibandTubeExciterMode[] =
  Object.freeze([
    'triode-vocal-air',
    'tape-mid-presence',
    'master-sparkle-sheen',
    'warm-harmonic-glue',
  ]);

export const DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG: Readonly<AudioMultibandTubeExciterConfig> =
  Object.freeze({
    enabled: false,
    mode: 'triode-vocal-air',
    crossoverHz: 3200,
    evenHarmonics: 45,
    oddHarmonics: 30,
    airBoostDb: 3.5,
    stereoSheen: 35,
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

function onePoleLowpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.max(20, Math.min(cutoffHz, sampleRate * 0.45));
  const rc = 1 / (TWO_PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return dt / (rc + dt);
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

function getModeVoicing(mode: AudioMultibandTubeExciterMode): ModeVoicing {
  switch (mode) {
    case 'triode-vocal-air':
      return { evenWeight: 1.25, oddWeight: 0.72, airWeight: 1.15, sheenWeight: 0.9 };
    case 'tape-mid-presence':
      return { evenWeight: 0.78, oddWeight: 1.3, airWeight: 0.8, sheenWeight: 0.85 };
    case 'master-sparkle-sheen':
      return { evenWeight: 0.95, oddWeight: 1.05, airWeight: 1.3, sheenWeight: 1.25 };
    case 'warm-harmonic-glue':
      return { evenWeight: 1.3, oddWeight: 0.95, airWeight: 0.85, sheenWeight: 1.0 };
    default:
      return { evenWeight: 1.0, oddWeight: 1.0, airWeight: 1.0, sheenWeight: 1.0 };
  }
}

export function sanitizeAudioMultibandTubeExciterMode(
  mode: unknown,
): AudioMultibandTubeExciterMode {
  switch (mode) {
    case 'triode-vocal-air':
    case 'tape-mid-presence':
    case 'master-sparkle-sheen':
    case 'warm-harmonic-glue':
      return mode;
    default:
      return 'triode-vocal-air';
  }
}

export function getAudioMultibandTubeExciterModeLabel(
  mode: AudioMultibandTubeExciterMode,
): string {
  switch (mode) {
    case 'triode-vocal-air':
      return 'Triode Vocal Air';
    case 'tape-mid-presence':
      return 'Tape Mid Presence';
    case 'master-sparkle-sheen':
      return 'Master Sparkle Sheen';
    case 'warm-harmonic-glue':
      return 'Warm Harmonic Glue';
    default:
      return 'Triode Vocal Air';
  }
}

export function sanitizeAudioMultibandTubeExciterConfig(
  input?: Partial<AudioMultibandTubeExciterConfig> | null,
): Readonly<AudioMultibandTubeExciterConfig> {
  const src = input ?? {};
  const enabled = Boolean(src.enabled);
  const mode = sanitizeAudioMultibandTubeExciterMode(src.mode);
  const crossoverHz = roundTo(
    clampFinite(
      src.crossoverHz,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.crossoverHz,
      MIN_CROSSOVER_HZ,
      MAX_CROSSOVER_HZ,
    ),
    0,
  );
  const evenHarmonics = roundTo(
    clampFinite(
      src.evenHarmonics,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.evenHarmonics,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const oddHarmonics = roundTo(
    clampFinite(
      src.oddHarmonics,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.oddHarmonics,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const airBoostDb = roundTo(
    clampFinite(
      src.airBoostDb,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.airBoostDb,
      MIN_AIR_DB,
      MAX_AIR_DB,
    ),
    1,
  );
  const stereoSheen = roundTo(
    clampFinite(
      src.stereoSheen,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.stereoSheen,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(
      src.mix,
      DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG.mix,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );

  return Object.freeze({
    enabled,
    mode,
    crossoverHz,
    evenHarmonics,
    oddHarmonics,
    airBoostDb,
    stereoSheen,
    mix,
  });
}

export function createBypassAudioMultibandTubeExciterConfig(): Readonly<AudioMultibandTubeExciterConfig> {
  return DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG;
}

export const AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS: readonly AudioMultibandTubeExciterPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'broadcast-vocal-sheen',
      label: 'Broadcast Vocal Sheen',
      description:
        'Asymmetric triode 2nd-order warmth with silky >10 kHz air shelf for crisp dialogue and voiceover presence.',
      config: sanitizeAudioMultibandTubeExciterConfig({
        enabled: true,
        mode: 'triode-vocal-air',
        crossoverHz: 3400,
        evenHarmonics: 64,
        oddHarmonics: 28,
        airBoostDb: 4.5,
        stereoSheen: 32,
        mix: 58,
      }),
    }),
    Object.freeze({
      id: 'warm-tube-master',
      label: 'Warm Tube Master',
      description:
        'Cohesive low-crossover triode and pentode harmonic glue with gentle mastering sheen and controlled stereo polish.',
      config: sanitizeAudioMultibandTubeExciterConfig({
        enabled: true,
        mode: 'warm-harmonic-glue',
        crossoverHz: 1800,
        evenHarmonics: 58,
        oddHarmonics: 42,
        airBoostDb: 2.5,
        stereoSheen: 40,
        mix: 46,
      }),
    }),
    Object.freeze({
      id: 'crispy-podcast-air',
      label: 'Crispy Podcast Air',
      description:
        'High-band sparkle exciter above 4.8 kHz with elevated air shelf and wide stereo sheen for studio articulation.',
      config: sanitizeAudioMultibandTubeExciterConfig({
        enabled: true,
        mode: 'master-sparkle-sheen',
        crossoverHz: 4800,
        evenHarmonics: 48,
        oddHarmonics: 52,
        airBoostDb: 6.5,
        stereoSheen: 62,
        mix: 64,
      }),
    }),
    Object.freeze({
      id: 'analog-mid-presence',
      label: 'Analog Mid Presence',
      description:
        'Symmetric tape 3rd-order presence focus starting at 1.4 kHz for forward upper-midrange punch without harshness.',
      config: sanitizeAudioMultibandTubeExciterConfig({
        enabled: true,
        mode: 'tape-mid-presence',
        crossoverHz: 1400,
        evenHarmonics: 34,
        oddHarmonics: 72,
        airBoostDb: 2.0,
        stereoSheen: 28,
        mix: 54,
      }),
    }),
  ]);

export const AUDIO_MULTIBAND_TUBE_EXCITER_PRESET_MAP: ReadonlyMap<
  string,
  AudioMultibandTubeExciterPreset
> = new Map(AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioMultibandTubeExciterPresetById(
  id: unknown,
): AudioMultibandTubeExciterPreset | null {
  if (typeof id !== 'string') return null;
  return AUDIO_MULTIBAND_TUBE_EXCITER_PRESET_MAP.get(id) ?? null;
}

function computeStereoMetrics(
  left: Float32Array,
  right: Float32Array,
  length: number,
  sampleRate: number,
): {
  readonly rmsDb: number;
  readonly peakLinear: number;
  readonly airBandRmsDb: number;
  readonly sideToMidRatio: number;
} {
  if (length <= 0) {
    return {
      rmsDb: MIN_DB,
      peakLinear: 0,
      airBandRmsDb: MIN_DB,
      sideToMidRatio: 0,
    };
  }

  const airAlpha = onePoleLowpassAlpha(Math.min(AIR_SHELF_HZ, sampleRate * 0.42), sampleRate);
  let lpAirL = 0;
  let lpAirR = 0;
  let sumSq = 0;
  let airSumSq = 0;
  let midSumSq = 0;
  let sideSumSq = 0;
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

    lpAirL += airAlpha * (l - lpAirL);
    lpAirR += airAlpha * (r - lpAirR);
    const airL = l - lpAirL;
    const airR = r - lpAirR;
    airSumSq += 0.5 * (airL * airL + airR * airR);

    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r);
    midSumSq += mid * mid;
    sideSumSq += side * side;
  }

  const rms = Math.sqrt(sumSq / length);
  const airRms = Math.sqrt(airSumSq / length);
  const midRms = Math.sqrt(midSumSq / length);
  const sideRms = Math.sqrt(sideSumSq / length);
  const sideToMidRatio = midRms > DB_EPSILON ? sideRms / midRms : sideRms > DB_EPSILON ? 1 : 0;

  return {
    rmsDb: roundTo(linearToDb(rms), 2),
    peakLinear: roundTo(peakLinear, 6),
    airBandRmsDb: roundTo(linearToDb(airRms), 2),
    sideToMidRatio: roundTo(Math.min(2, sideToMidRatio), 4),
  };
}

export function processAudioMultibandTubeExciterStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioMultibandTubeExciterConfig> | null,
): AudioMultibandTubeExciterStereoResult {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioMultibandTubeExciterConfig(rawConfig);
  const length = Math.min(left.length, right.length);
  const bypassed = !config.enabled || config.mix <= 0 || length === 0;

  if (bypassed) {
    const outLeft = new Float32Array(left);
    const outRight = new Float32Array(right);
    const metrics = computeStereoMetrics(outLeft, outRight, length, safeRate);
    const telemetry: AudioMultibandTubeExciterTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      harmonicGainDb: 0,
      airTiltDb: 0,
      stereoSpreadIndex: metrics.sideToMidRatio,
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
  const voicing = getModeVoicing(config.mode);

  const xoverAlpha = onePoleLowpassAlpha(config.crossoverHz, safeRate);
  const airAlpha = onePoleLowpassAlpha(Math.min(AIR_SHELF_HZ, safeRate * 0.42), safeRate);

  const evenDrive = (config.evenHarmonics / 100) * 0.55 * voicing.evenWeight;
  const oddNorm = (config.oddHarmonics / 100) * voicing.oddWeight;
  const oddDrive = 1 + oddNorm * 3.2;
  const oddTanhNorm = Math.tanh(oddDrive);
  const oddBlend = Math.min(0.85, oddNorm * 0.52);

  const airGainLinear = Math.pow(10, (config.airBoostDb * voicing.airWeight) / 20) - 1;
  const sheenNorm = (config.stereoSheen / 100) * voicing.sheenWeight;
  const sideWidth = 1 + sheenNorm * 1.15;
  const decorrAmt = sheenNorm * 0.14;
  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  // Crossover low-pass states
  let lpL = 0;
  let lpR = 0;
  // DC blocker states for asymmetric even-order harmonics
  let dcPrevXL = 0;
  let dcPrevYL = 0;
  let dcPrevXR = 0;
  let dcPrevYR = 0;
  // High-frequency air shelf LP states
  let airLpL = 0;
  let airLpR = 0;
  // Deterministic 1-sample high-band memory for subtle stereo sheen decorrelation
  let prevExcL = 0;
  let prevExcR = 0;

  for (let i = 0; i < length; i += 1) {
    const rawL = left[i] ?? 0;
    const rawR = right[i] ?? 0;
    const dryL = Number.isFinite(rawL) ? rawL : 0;
    const dryR = Number.isFinite(rawR) ? rawR : 0;

    // 1. Phase-coherent complementary crossover split: low + high === dry
    lpL += xoverAlpha * (dryL - lpL);
    lpR += xoverAlpha * (dryR - lpR);
    const highL = dryL - lpL;
    const highR = dryR - lpR;

    // 2. Even-order asymmetric triode harmonics (DC-blocked)
    const evenRawL = highL * highL;
    const evenDcL = evenRawL - dcPrevXL + DC_BLOCK_R * dcPrevYL;
    dcPrevXL = evenRawL;
    dcPrevYL = evenDcL;

    const evenRawR = highR * highR;
    const evenDcR = evenRawR - dcPrevXR + DC_BLOCK_R * dcPrevYR;
    dcPrevXR = evenRawR;
    dcPrevYR = evenDcR;

    // 3. Odd-order symmetric tape/pentode tanh harmonics
    const oddSatL = oddTanhNorm > DB_EPSILON ? Math.tanh(highL * oddDrive) / oddTanhNorm : highL;
    const oddSatR = oddTanhNorm > DB_EPSILON ? Math.tanh(highR * oddDrive) / oddTanhNorm : highR;
    const oddDeltaL = oddSatL - highL;
    const oddDeltaR = oddSatR - highR;

    let excL = highL + evenDrive * evenDcL + oddBlend * oddDeltaL;
    let excR = highR + evenDrive * evenDcR + oddBlend * oddDeltaR;

    // 4. High-frequency air shelf (>10 kHz)
    airLpL += airAlpha * (excL - airLpL);
    airLpR += airAlpha * (excR - airLpR);
    const airL = excL - airLpL;
    const airR = excR - airLpR;
    excL += airGainLinear * airL;
    excR += airGainLinear * airR;

    // 5. Mid/Side stereo sheen widening on excited high band
    const mid = 0.5 * (excL + excR);
    const side = 0.5 * (excL - excR);
    const decorr = decorrAmt * (prevExcL - prevExcR + 0.5 * (excL - prevExcL));
    prevExcL = excL;
    prevExcR = excR;

    const wideHighL = mid + side * sideWidth + decorr;
    const wideHighR = mid - side * sideWidth - decorr;

    // 6. Recombine clean low band + excited high band, parallel mix, and soft-knee limit
    const wetL = lpL + wideHighL;
    const wetR = lpR + wideHighR;

    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);
  }

  const inputMetrics = computeStereoMetrics(left, right, length, safeRate);
  const outputMetrics = computeStereoMetrics(outLeft, outRight, length, safeRate);

  const telemetry: AudioMultibandTubeExciterTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    harmonicGainDb: roundTo(outputMetrics.rmsDb - inputMetrics.rmsDb, 2),
    airTiltDb: roundTo(outputMetrics.airBandRmsDb - inputMetrics.airBandRmsDb, 2),
    stereoSpreadIndex: outputMetrics.sideToMidRatio,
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

export function analyzeAudioMultibandTubeExciterTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioMultibandTubeExciterConfig> | null,
): Readonly<AudioMultibandTubeExciterTelemetry> {
  return processAudioMultibandTubeExciterStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioMultibandTubeExciterFiltergraph(
  rawConfig?: Partial<AudioMultibandTubeExciterConfig> | null,
): string {
  const config = sanitizeAudioMultibandTubeExciterConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'anull';

  const voicing = getModeVoicing(config.mode);
  const wetScale = config.mix / 100;
  const amount = roundTo(
    Math.min(
      6,
      ((config.evenHarmonics * voicing.evenWeight + config.oddHarmonics * voicing.oddWeight) / 200) *
        3.2 *
        wetScale,
    ),
    2,
  );
  const drive = roundTo(
    Math.max(
      0.1,
      Math.min(
        10,
        1 + ((config.evenHarmonics * 0.6 + config.oddHarmonics * 0.9) / 100) * 4.5,
      ),
    ),
    2,
  );
  const blend = roundTo(
    Math.max(-10, Math.min(10, ((config.evenHarmonics - config.oddHarmonics) / 100) * 6)),
    2,
  );
  const freq = Math.round(config.crossoverHz);
  const trebleGain = roundTo(Math.min(12, config.airBoostDb * voicing.airWeight * wetScale), 2);
  const slev = roundTo(1 + (config.stereoSheen / 100) * voicing.sheenWeight * 0.75 * wetScale, 2);

  const stages: string[] = [
    `aexciter=level_in=1:level_out=1:amount=${amount.toFixed(2)}:drive=${drive.toFixed(2)}:blend=${blend.toFixed(2)}:freq=${freq}:ceil=16000`,
    `treble=g=${trebleGain.toFixed(2)}:f=10000:t=s:w=0.7`,
    `stereotools=slev=${slev.toFixed(2)}:mlev=1.00`,
    'alimiter=limit=0.99:level=false',
  ];

  return stages.join(',');
}

export function summarizeAudioMultibandTubeExciterConfig(
  rawConfig?: Partial<AudioMultibandTubeExciterConfig> | null,
): string {
  const config = sanitizeAudioMultibandTubeExciterConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'Bypass (flat response)';

  const modeLabel = getAudioMultibandTubeExciterModeLabel(config.mode);
  return `${modeLabel} · Xover ${Math.round(config.crossoverHz)} Hz · Even ${Math.round(config.evenHarmonics)}% · Odd ${Math.round(config.oddHarmonics)}% · Air +${config.airBoostDb.toFixed(1)} dB · Sheen ${Math.round(config.stereoSheen)}% · Mix ${Math.round(config.mix)}%`;
}

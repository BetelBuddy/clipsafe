/**
 * Pro-NLE Phase 107 — Pure Zero-Dependency Audio Cinematic Doppler Shift,
 * Distance Air-Absorption & Stereo Pan-Trajectory Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Smooth pass-by distance trajectory d(t) = sqrt(dMin^2 + (v * (t - t0))^2)
 *   with 4 switch-validated cinematic trajectory modes
 * - Fractional linear-interpolated delay-line Doppler pitch shift (c = 343 m/s)
 * - Inverse-distance gain attenuation normalized to closest approach
 * - Distance-dependent one-pole air-absorption low-pass filter
 * - Constant-power stereo panning across configurable panSpan (0..100%)
 * - Parallel dry/wet mix (0..100%) and Float32-safe soft-knee ceiling strictly <= 0.99
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated modes, zero Math.random(), zero dynamic plain-object indexing,
 *   zero eval/Function, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false, mix === 0, or empty buffers
 */

export type AudioDopplerDistanceMode =
  | 'vehicle-passby'
  | 'cinematic-whoosh'
  | 'flyover-arc'
  | 'pendulum-orbit';

export type AudioDopplerDistancePresetId =
  | 'highway-car-passby'
  | 'trailer-transition-whoosh'
  | 'jet-flyover-overhead'
  | 'stereo-orbit-foley';

export interface AudioDopplerDistanceConfig {
  readonly enabled: boolean;
  readonly mode: AudioDopplerDistanceMode;
  /** Source velocity in meters per second (0..120). */
  readonly speedMps: number;
  /** Closest approach distance in meters (1..50). */
  readonly closestDistanceM: number;
  /** High-frequency distance air-absorption damping percentage (0..100). */
  readonly airAbsorption: number;
  /** Stereo left-to-right trajectory width percentage (0..100). */
  readonly panSpan: number;
  /** Center-of-passby timing position percentage across buffer (0..100). */
  readonly sweepPosition: number;
  /** Dry/wet parallel blend percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioDopplerDistancePreset {
  readonly id: AudioDopplerDistancePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDopplerDistanceConfig>;
}

export interface AudioDopplerDistanceTelemetry {
  readonly inputRmsDb: number;
  readonly outputRmsDb: number;
  readonly maxDopplerShiftSemitones: number;
  readonly minDistanceGainDb: number;
  readonly minAirCutoffHz: number;
  readonly maxPanExcursionPct: number;
  readonly peakCeilingLinear: number;
  readonly activeMode: AudioDopplerDistanceMode;
  readonly bypassed: boolean;
  readonly ceilingSafe: boolean;
}

export interface AudioDopplerDistanceStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioDopplerDistanceConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioDopplerDistanceTelemetry>;
}

interface ModeTrajectoryProfile {
  readonly speedScale: number;
  readonly altitudeFactor: number;
  readonly absorptionWeight: number;
  readonly orbitCycles: number;
  readonly minGainFloor: number;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const SPEED_OF_SOUND_MPS = 343;
const MIN_SPEED_MPS = 0;
const MAX_SPEED_MPS = 120;
const MIN_CLOSEST_DISTANCE_M = 1;
const MAX_CLOSEST_DISTANCE_M = 50;
const MIN_PCT = 0;
const MAX_PCT = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TWO_PI = 2 * Math.PI;
const HALF_PI = Math.PI / 2;
const MAX_AIR_CUTOFF_HZ = 18500;
const MIN_AIR_CUTOFF_HZ = 1100;

export const AUDIO_DOPPLER_DISTANCE_MODES: readonly AudioDopplerDistanceMode[] = Object.freeze([
  'vehicle-passby',
  'cinematic-whoosh',
  'flyover-arc',
  'pendulum-orbit',
]);

export const DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG: Readonly<AudioDopplerDistanceConfig> =
  Object.freeze({
    enabled: false,
    mode: 'vehicle-passby',
    speedMps: 34,
    closestDistanceM: 4,
    airAbsorption: 45,
    panSpan: 80,
    sweepPosition: 50,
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

function getModeTrajectoryProfile(mode: AudioDopplerDistanceMode): ModeTrajectoryProfile {
  switch (mode) {
    case 'vehicle-passby':
      return {
        speedScale: 1.0,
        altitudeFactor: 0.0,
        absorptionWeight: 1.0,
        orbitCycles: 0,
        minGainFloor: 0.1,
      };
    case 'cinematic-whoosh':
      return {
        speedScale: 1.35,
        altitudeFactor: 0.15,
        absorptionWeight: 1.25,
        orbitCycles: 0,
        minGainFloor: 0.08,
      };
    case 'flyover-arc':
      return {
        speedScale: 1.15,
        altitudeFactor: 0.65,
        absorptionWeight: 1.35,
        orbitCycles: 0,
        minGainFloor: 0.12,
      };
    case 'pendulum-orbit':
      return {
        speedScale: 0.85,
        altitudeFactor: 0.25,
        absorptionWeight: 0.9,
        orbitCycles: 1.5,
        minGainFloor: 0.18,
      };
    default:
      return {
        speedScale: 1.0,
        altitudeFactor: 0.0,
        absorptionWeight: 1.0,
        orbitCycles: 0,
        minGainFloor: 0.1,
      };
  }
}

export function sanitizeAudioDopplerDistanceMode(mode: unknown): AudioDopplerDistanceMode {
  switch (mode) {
    case 'vehicle-passby':
    case 'cinematic-whoosh':
    case 'flyover-arc':
    case 'pendulum-orbit':
      return mode;
    default:
      return 'vehicle-passby';
  }
}

export function getAudioDopplerDistanceModeLabel(mode: AudioDopplerDistanceMode): string {
  switch (mode) {
    case 'vehicle-passby':
      return 'Vehicle Pass-By';
    case 'cinematic-whoosh':
      return 'Cinematic Whoosh';
    case 'flyover-arc':
      return 'Flyover Arc';
    case 'pendulum-orbit':
      return 'Pendulum Orbit';
    default:
      return 'Vehicle Pass-By';
  }
}

export function sanitizeAudioDopplerDistanceConfig(
  raw?: Partial<AudioDopplerDistanceConfig> | null,
): Readonly<AudioDopplerDistanceConfig> {
  const input = raw ?? DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG;
  const enabled = Boolean(input.enabled);
  const mode = sanitizeAudioDopplerDistanceMode(input.mode);
  const speedMps = roundTo(
    clampFinite(
      input.speedMps,
      DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.speedMps,
      MIN_SPEED_MPS,
      MAX_SPEED_MPS,
    ),
    1,
  );
  const closestDistanceM = roundTo(
    clampFinite(
      input.closestDistanceM,
      DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.closestDistanceM,
      MIN_CLOSEST_DISTANCE_M,
      MAX_CLOSEST_DISTANCE_M,
    ),
    1,
  );
  const airAbsorption = roundTo(
    clampFinite(
      input.airAbsorption,
      DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.airAbsorption,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const panSpan = roundTo(
    clampFinite(input.panSpan, DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.panSpan, MIN_PCT, MAX_PCT),
    1,
  );
  const sweepPosition = roundTo(
    clampFinite(
      input.sweepPosition,
      DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.sweepPosition,
      MIN_PCT,
      MAX_PCT,
    ),
    1,
  );
  const mix = roundTo(
    clampFinite(input.mix, DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.mix, MIN_PCT, MAX_PCT),
    1,
  );

  return Object.freeze({
    enabled,
    mode,
    speedMps,
    closestDistanceM,
    airAbsorption,
    panSpan,
    sweepPosition,
    mix,
  });
}

export function createBypassAudioDopplerDistanceConfig(): Readonly<AudioDopplerDistanceConfig> {
  return DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG;
}

function freezePreset(preset: AudioDopplerDistancePreset): Readonly<AudioDopplerDistancePreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeAudioDopplerDistanceConfig(preset.config),
  });
}

export const AUDIO_DOPPLER_DISTANCE_PRESETS: readonly Readonly<AudioDopplerDistancePreset>[] =
  Object.freeze([
    freezePreset({
      id: 'highway-car-passby',
      label: 'Highway Car Pass-By',
      description:
        'Realistic 36 m/s roadside vehicle pass-by with crisp Doppler pitch drop, inverse-distance rolloff, and wide L→R stereo sweep.',
      config: {
        enabled: true,
        mode: 'vehicle-passby',
        speedMps: 36,
        closestDistanceM: 3.5,
        airAbsorption: 48,
        panSpan: 88,
        sweepPosition: 50,
        mix: 92,
      },
    }),
    freezePreset({
      id: 'trailer-transition-whoosh',
      label: 'Trailer Transition Whoosh',
      description:
        'High-velocity 68 m/s close-approach trailer whoosh with dramatic pitch sweep, bright-to-dark air damping, and full stereo throw.',
      config: {
        enabled: true,
        mode: 'cinematic-whoosh',
        speedMps: 68,
        closestDistanceM: 2.0,
        airAbsorption: 62,
        panSpan: 100,
        sweepPosition: 45,
        mix: 100,
      },
    }),
    freezePreset({
      id: 'jet-flyover-overhead',
      label: 'Jet Flyover Overhead',
      description:
        'Elevated 96 m/s overhead aircraft arc with deep high-frequency atmospheric air absorption and sustained Doppler recession tail.',
      config: {
        enabled: true,
        mode: 'flyover-arc',
        speedMps: 96,
        closestDistanceM: 12.0,
        airAbsorption: 78,
        panSpan: 76,
        sweepPosition: 52,
        mix: 95,
      },
    }),
    freezePreset({
      id: 'stereo-orbit-foley',
      label: 'Stereo Orbit Foley',
      description:
        'Smooth 22 m/s pendulum stereo orbit around the listener with gentle Doppler motion and natural air-absorption depth.',
      config: {
        enabled: true,
        mode: 'pendulum-orbit',
        speedMps: 22,
        closestDistanceM: 4.5,
        airAbsorption: 35,
        panSpan: 84,
        sweepPosition: 50,
        mix: 85,
      },
    }),
  ]);

export const AUDIO_DOPPLER_DISTANCE_PRESET_MAP: ReadonlyMap<
  AudioDopplerDistancePresetId,
  Readonly<AudioDopplerDistancePreset>
> = new Map(AUDIO_DOPPLER_DISTANCE_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioDopplerDistancePresetById(
  presetId: unknown,
): Readonly<AudioDopplerDistancePreset> | null {
  if (typeof presetId !== 'string') return null;
  switch (presetId) {
    case 'highway-car-passby':
    case 'trailer-transition-whoosh':
    case 'jet-flyover-overhead':
    case 'stereo-orbit-foley':
      return AUDIO_DOPPLER_DISTANCE_PRESET_MAP.get(presetId) ?? null;
    default:
      return null;
  }
}

function computeStereoRmsAndPeak(
  left: Float32Array,
  right: Float32Array,
  length: number,
): { readonly rmsDb: number; readonly peakLinear: number } {
  if (length <= 0) {
    return { rmsDb: MIN_DB, peakLinear: 0 };
  }
  let sumSq = 0;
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
  }
  return {
    rmsDb: roundTo(linearToDb(Math.sqrt(sumSq / length)), 2),
    peakLinear: roundTo(peakLinear, 6),
  };
}

function readInterpolatedSample(buffer: Float32Array, pos: number, length: number): number {
  if (pos < 0 || pos >= length) return 0;
  const idx0 = Math.floor(pos);
  const frac = pos - idx0;
  const idx1 = idx0 + 1 < length ? idx0 + 1 : idx0;
  const s0Raw = buffer[idx0] ?? 0;
  const s1Raw = buffer[idx1] ?? 0;
  const s0 = Number.isFinite(s0Raw) ? s0Raw : 0;
  const s1 = Number.isFinite(s1Raw) ? s1Raw : 0;
  return s0 + (s1 - s0) * frac;
}

function evaluateTrajectorySample(
  sampleIndex: number,
  length: number,
  sampleRate: number,
  config: Readonly<AudioDopplerDistanceConfig>,
  profile: ModeTrajectoryProfile,
): {
  readonly distanceM: number;
  readonly lateralM: number;
  readonly normalizedPan: number;
} {
  const durationSec = Math.max(1 / sampleRate, (length - 1) / sampleRate);
  const t = sampleIndex / sampleRate;
  const t0 = (config.sweepPosition / 100) * durationSec;
  const dt = t - t0;
  const effectiveSpeed = Math.min(MAX_SPEED_MPS * 1.35, config.speedMps * profile.speedScale);
  const dMin = config.closestDistanceM;

  let lateralM = effectiveSpeed * dt;
  let verticalExtraM = 0;

  if (config.mode === 'pendulum-orbit') {
    const phase = TWO_PI * profile.orbitCycles * (t / durationSec - config.sweepPosition / 100);
    const orbitRadius = Math.max(dMin * 0.5, effectiveSpeed * (durationSec * 0.28));
    lateralM = Math.sin(phase) * orbitRadius;
    verticalExtraM = (1 - Math.cos(phase)) * dMin * profile.altitudeFactor;
  } else if (config.mode === 'flyover-arc') {
    const normDt = durationSec > 0 ? dt / durationSec : 0;
    verticalExtraM = dMin * profile.altitudeFactor * (normDt * normDt * 2.2);
  } else if (config.mode === 'cinematic-whoosh') {
    const normDt = durationSec > 0 ? dt / durationSec : 0;
    lateralM = effectiveSpeed * dt * (1 + 0.35 * Math.abs(normDt));
  }

  const effectiveDMin = dMin + verticalExtraM;
  const distanceM = Math.sqrt(effectiveDMin * effectiveDMin + lateralM * lateralM);
  const panScale = Math.max(dMin * 1.4, effectiveSpeed * Math.max(0.15, durationSec * 0.35));
  const rawPan = Math.max(-1, Math.min(1, lateralM / Math.max(0.5, panScale)));
  const normalizedPan = rawPan * (config.panSpan / 100);

  return { distanceM, lateralM, normalizedPan };
}

export function processAudioDopplerDistanceStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDopplerDistanceConfig> | null,
): AudioDopplerDistanceStereoResult {
  const safeRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioDopplerDistanceConfig(rawConfig);
  const profile = getModeTrajectoryProfile(config.mode);
  const length = Math.min(left.length, right.length);
  const bypassed = !config.enabled || config.mix <= 0 || length === 0;

  if (bypassed) {
    const outLeft = new Float32Array(left);
    const outRight = new Float32Array(right);
    const metrics = computeStereoRmsAndPeak(outLeft, outRight, length);
    const telemetry: AudioDopplerDistanceTelemetry = Object.freeze({
      inputRmsDb: metrics.rmsDb,
      outputRmsDb: metrics.rmsDb,
      maxDopplerShiftSemitones: 0,
      minDistanceGainDb: 0,
      minAirCutoffHz: MAX_AIR_CUTOFF_HZ,
      maxPanExcursionPct: 0,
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
  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;
  const dMin = config.closestDistanceM;
  const airRatio = (config.airAbsorption / 100) * profile.absorptionWeight;
  const nyquistSafeMax = Math.min(MAX_AIR_CUTOFF_HZ, safeRate * 0.44);

  let lpStateL = 0;
  let lpStateR = 0;
  let prevDistanceM = dMin;
  let maxDopplerSemitones = 0;
  let minDistanceGain = 1;
  let minAirCutoffHz = nyquistSafeMax;
  let maxAbsPan = 0;

  for (let i = 0; i < length; i += 1) {
    const rawDryL = left[i] ?? 0;
    const rawDryR = right[i] ?? 0;
    const dryL = Number.isFinite(rawDryL) ? rawDryL : 0;
    const dryR = Number.isFinite(rawDryR) ? rawDryR : 0;

    const traj = evaluateTrajectorySample(i, length, safeRate, config, profile);
    const distanceM = Math.max(dMin, traj.distanceM);

    // 1. Fractional linear-interpolated delay-line Doppler shift (c = 343 m/s)
    const extraDistanceM = Math.max(0, distanceM - dMin);
    const delaySamples = (extraDistanceM / SPEED_OF_SOUND_MPS) * safeRate;
    const readPos = i - delaySamples;
    const delayedL = readInterpolatedSample(left, readPos, length);
    const delayedR = readInterpolatedSample(right, readPos, length);

    if (i > 0) {
      const radialVelocity = (distanceM - prevDistanceM) * safeRate;
      const ratio = Math.max(0.5, Math.min(1.6, 1 - radialVelocity / SPEED_OF_SOUND_MPS));
      const shiftSt = Math.abs(12 * Math.log2(ratio));
      if (shiftSt > maxDopplerSemitones) maxDopplerSemitones = shiftSt;
    }
    prevDistanceM = distanceM;

    // 2. Inverse-distance gain attenuation normalized to closest approach
    const distanceGain = Math.max(profile.minGainFloor, Math.min(1, dMin / distanceM));
    if (distanceGain < minDistanceGain) minDistanceGain = distanceGain;

    // 3. Distance-dependent one-pole air-absorption LPF
    const normalizedExtraDist = Math.min(1, extraDistanceM / Math.max(12, dMin * 4));
    const damping = Math.min(1, airRatio * normalizedExtraDist);
    const cutoffHz = Math.max(
      MIN_AIR_CUTOFF_HZ,
      nyquistSafeMax * Math.pow(MIN_AIR_CUTOFF_HZ / Math.max(MIN_AIR_CUTOFF_HZ + 1, nyquistSafeMax), damping),
    );
    if (cutoffHz < minAirCutoffHz) minAirCutoffHz = cutoffHz;

    const alpha = 1 - Math.exp((-TWO_PI * cutoffHz) / safeRate);
    lpStateL += alpha * (delayedL * distanceGain - lpStateL);
    lpStateR += alpha * (delayedR * distanceGain - lpStateR);

    // 4. Constant-power stereo panning across panSpan
    const pan = traj.normalizedPan;
    const absPan = Math.abs(pan);
    if (absPan > maxAbsPan) maxAbsPan = absPan;
    const panAngle = (pan + 1) * (HALF_PI * 0.5);
    const panGainL = Math.cos(panAngle);
    const panGainR = Math.sin(panAngle);

    const monoSum = 0.5 * (lpStateL + lpStateR);
    const panBlend = config.panSpan / 100;
    const wetL = lpStateL * (1 - panBlend) + monoSum * panGainL * Math.SQRT2 * panBlend;
    const wetR = lpStateR * (1 - panBlend) + monoSum * panGainR * Math.SQRT2 * panBlend;

    // 5. Parallel dry/wet mix + Float32-safe soft-knee ceiling strictly <= 0.99
    outLeft[i] = softLimitSample(dryL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(dryR * dryMix + wetR * wetMix);
  }

  const outputMetrics = computeStereoRmsAndPeak(outLeft, outRight, length);
  const telemetry: AudioDopplerDistanceTelemetry = Object.freeze({
    inputRmsDb: inputMetrics.rmsDb,
    outputRmsDb: outputMetrics.rmsDb,
    maxDopplerShiftSemitones: roundTo(maxDopplerSemitones, 2),
    minDistanceGainDb: roundTo(linearToDb(minDistanceGain), 2),
    minAirCutoffHz: Math.round(minAirCutoffHz),
    maxPanExcursionPct: roundTo(maxAbsPan * 100, 1),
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

export function analyzeAudioDopplerDistanceTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  rawConfig?: Partial<AudioDopplerDistanceConfig> | null,
): Readonly<AudioDopplerDistanceTelemetry> {
  return processAudioDopplerDistanceStereo(left, right, sampleRate, rawConfig).telemetry;
}

export function buildAudioDopplerDistanceFiltergraph(
  rawConfig?: Partial<AudioDopplerDistanceConfig> | null,
): string {
  const config = sanitizeAudioDopplerDistanceConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'anull';

  const profile = getModeTrajectoryProfile(config.mode);
  const wetScale = config.mix / 100;
  const absorptionFactor = Math.min(1, (config.airAbsorption / 100) * profile.absorptionWeight * wetScale);
  const lpfHz = Math.round(
    Math.max(
      MIN_AIR_CUTOFF_HZ,
      MAX_AIR_CUTOFF_HZ - absorptionFactor * (MAX_AIR_CUTOFF_HZ - MIN_AIR_CUTOFF_HZ),
    ),
  );
  const balance = roundTo(((config.sweepPosition - 50) / 50) * (config.panSpan / 100) * 0.75, 3);
  const widthScale = roundTo(0.6 + (config.panSpan / 100) * 0.8, 2);

  const stages: string[] = [
    `lowpass=f=${lpfHz}:poles=1`,
    `stereotools=balance_out=${balance.toFixed(3)}:slev=${widthScale.toFixed(2)}`,
    'alimiter=limit=0.99:level=false',
  ];

  return stages.join(',');
}

export function summarizeAudioDopplerDistanceConfig(
  rawConfig?: Partial<AudioDopplerDistanceConfig> | null,
): string {
  const config = sanitizeAudioDopplerDistanceConfig(rawConfig);
  if (!config.enabled || config.mix <= 0) return 'Bypass (stationary source)';

  const modeLabel = getAudioDopplerDistanceModeLabel(config.mode);
  return `${modeLabel} · Speed ${config.speedMps.toFixed(1)} m/s · Closest ${config.closestDistanceM.toFixed(1)} m · Air ${Math.round(config.airAbsorption)}% · Pan ${Math.round(config.panSpan)}% · Sweep ${Math.round(config.sweepPosition)}% · Mix ${Math.round(config.mix)}%`;
}

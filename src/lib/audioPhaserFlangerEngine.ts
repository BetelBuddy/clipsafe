/**
 * Pro-NLE Phase 89 — Pure Zero-Dependency Audio Stereo Phaser, Flanger &
 * Comb Resonator Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated operating modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft ceiling (<= 0.99) even at ±85% feedback
 */

export type AudioPhaserFlangerMode =
  | 'vintage-4stage-phaser'
  | 'jet-through-zero-flanger'
  | 'stereo-comb-resonator'
  | 'subtle-vocal-shimmer';

export type AudioPhaserFlangerPresetId =
  | 'classic-analog-phaser'
  | 'jet-sweep-flanger'
  | 'metallic-comb-synth'
  | 'subtle-stereo-shimmer';

export interface AudioPhaserFlangerConfig {
  readonly enabled: boolean;
  readonly mode: AudioPhaserFlangerMode;
  /** LFO modulation rate in Hz (0.05..8.0). */
  readonly rateHz: number;
  /** Modulation sweep depth percentage (0..100). */
  readonly depth: number;
  /** Bipolar feedback regeneration percentage (-85..85). */
  readonly feedback: number;
  /** Center notch / comb resonant frequency in Hz (150..4000). */
  readonly centerFreqHz: number;
  /** Number of all-pass stages for phaser/shimmer modes (2..8). */
  readonly stages: number;
  /** Stereo LFO phase offset in degrees (0..180). */
  readonly stereoPhaseDeg: number;
  /** Dry/wet parallel mix percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioPhaserFlangerPreset {
  readonly id: AudioPhaserFlangerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioPhaserFlangerConfig>;
}

export interface AudioPhaserFlangerTelemetry {
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly outputPeakDbfs: number;
  readonly stereoWidthDelta: number;
  readonly stereoDecorrelationDelta: number;
  readonly modulationRateHz: number;
  readonly modulationDepthPct: number;
  readonly modulationSummary: string;
  readonly sweepMinHz: number;
  readonly sweepMaxHz: number;
  readonly peakHeadroomDb: number;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioPhaserFlangerStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioPhaserFlangerConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioPhaserFlangerTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_RATE_HZ = 0.05;
const MAX_RATE_HZ = 8.0;
const MIN_DEPTH = 0;
const MAX_DEPTH = 100;
const MIN_FEEDBACK = -85;
const MAX_FEEDBACK = 85;
const MIN_CENTER_FREQ_HZ = 150;
const MAX_CENTER_FREQ_HZ = 4000;
const MIN_STAGES = 2;
const MAX_STAGES = 8;
const MIN_STEREO_PHASE_DEG = 0;
const MAX_STEREO_PHASE_DEG = 180;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;

export const DEFAULT_AUDIO_PHASER_FLANGER_CONFIG: Readonly<AudioPhaserFlangerConfig> =
  Object.freeze({
    enabled: false,
    mode: 'vintage-4stage-phaser',
    rateHz: 0.6,
    depth: 60,
    feedback: 35,
    centerFreqHz: 900,
    stages: 4,
    stereoPhaseDeg: 90,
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
  const compressed = SOFT_KNEE_START + range * Math.tanh(excess / range);
  const clamped = compressed > SOFT_CEILING ? SOFT_CEILING : compressed;
  return sample < 0 ? -clamped : clamped;
}

export function normalizeAudioPhaserFlangerMode(mode: unknown): AudioPhaserFlangerMode {
  switch (mode) {
    case 'vintage-4stage-phaser':
    case 'jet-through-zero-flanger':
    case 'stereo-comb-resonator':
    case 'subtle-vocal-shimmer':
      return mode;
    default:
      return DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.mode;
  }
}

export function getAudioPhaserFlangerModeLabel(mode: AudioPhaserFlangerMode): string {
  switch (mode) {
    case 'vintage-4stage-phaser':
      return 'Vintage 4-Stage Phaser';
    case 'jet-through-zero-flanger':
      return 'Jet Through-Zero Flanger';
    case 'stereo-comb-resonator':
      return 'Stereo Comb Resonator';
    case 'subtle-vocal-shimmer':
      return 'Subtle Vocal Shimmer';
  }
}

export function normalizeAudioPhaserFlangerConfig(
  input?: Partial<AudioPhaserFlangerConfig> | null,
): Readonly<AudioPhaserFlangerConfig> {
  const raw = input ?? DEFAULT_AUDIO_PHASER_FLANGER_CONFIG;
  return Object.freeze({
    enabled: Boolean(raw.enabled),
    mode: normalizeAudioPhaserFlangerMode(raw.mode),
    rateHz: roundTo(
      clampFinite(
        raw.rateHz,
        DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.rateHz,
        MIN_RATE_HZ,
        MAX_RATE_HZ,
      ),
      2,
    ),
    depth: Math.round(
      clampFinite(raw.depth, DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.depth, MIN_DEPTH, MAX_DEPTH),
    ),
    feedback: Math.round(
      clampFinite(
        raw.feedback,
        DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.feedback,
        MIN_FEEDBACK,
        MAX_FEEDBACK,
      ),
    ),
    centerFreqHz: Math.round(
      clampFinite(
        raw.centerFreqHz,
        DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.centerFreqHz,
        MIN_CENTER_FREQ_HZ,
        MAX_CENTER_FREQ_HZ,
      ),
    ),
    stages: Math.round(
      clampFinite(raw.stages, DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.stages, MIN_STAGES, MAX_STAGES),
    ),
    stereoPhaseDeg: Math.round(
      clampFinite(
        raw.stereoPhaseDeg,
        DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.stereoPhaseDeg,
        MIN_STEREO_PHASE_DEG,
        MAX_STEREO_PHASE_DEG,
      ),
    ),
    mix: Math.round(
      clampFinite(raw.mix, DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.mix, MIN_MIX, MAX_MIX),
    ),
  });
}

export function createBypassAudioPhaserFlangerConfig(): Readonly<AudioPhaserFlangerConfig> {
  return DEFAULT_AUDIO_PHASER_FLANGER_CONFIG;
}

export const AUDIO_PHASER_FLANGER_PRESETS: readonly AudioPhaserFlangerPreset[] = Object.freeze([
  Object.freeze({
    id: 'classic-analog-phaser' as const,
    label: 'Classic Analog Phaser',
    description:
      'Warm 4-stage all-pass sweep with 90° stereo quadrature offset and classic analog notch movement.',
    config: normalizeAudioPhaserFlangerConfig({
      enabled: true,
      mode: 'vintage-4stage-phaser',
      rateHz: 0.65,
      depth: 68,
      feedback: 45,
      centerFreqHz: 950,
      stages: 4,
      stereoPhaseDeg: 90,
      mix: 50,
    }),
  }),
  Object.freeze({
    id: 'jet-sweep-flanger' as const,
    label: 'Jet Sweep Flanger',
    description:
      'Deep through-zero style fractional delay sweep with negative feedback for hollow jet-plane motion.',
    config: normalizeAudioPhaserFlangerConfig({
      enabled: true,
      mode: 'jet-through-zero-flanger',
      rateHz: 0.35,
      depth: 82,
      feedback: -58,
      centerFreqHz: 650,
      stages: 4,
      stereoPhaseDeg: 120,
      mix: 55,
    }),
  }),
  Object.freeze({
    id: 'metallic-comb-synth' as const,
    label: 'Metallic Comb Synth',
    description:
      'High-resonance tuned stereo comb filter creating pitched metallic overtones and wide spatial shimmer.',
    config: normalizeAudioPhaserFlangerConfig({
      enabled: true,
      mode: 'stereo-comb-resonator',
      rateHz: 1.4,
      depth: 52,
      feedback: 72,
      centerFreqHz: 440,
      stages: 6,
      stereoPhaseDeg: 150,
      mix: 48,
    }),
  }),
  Object.freeze({
    id: 'subtle-stereo-shimmer' as const,
    label: 'Subtle Stereo Shimmer',
    description:
      'Gentle 6-stage all-pass motion with low feedback and wide 110° LFO phase for silky vocal width.',
    config: normalizeAudioPhaserFlangerConfig({
      enabled: true,
      mode: 'subtle-vocal-shimmer',
      rateHz: 0.45,
      depth: 36,
      feedback: 18,
      centerFreqHz: 1850,
      stages: 6,
      stereoPhaseDeg: 110,
      mix: 28,
    }),
  }),
]);

export const AUDIO_PHASER_FLANGER_PRESET_MAP: ReadonlyMap<string, AudioPhaserFlangerPreset> =
  new Map<string, AudioPhaserFlangerPreset>(
    AUDIO_PHASER_FLANGER_PRESETS.map((preset) => [preset.id, preset]),
  );

export function getAudioPhaserFlangerPresetById(id: string): AudioPhaserFlangerPreset | null {
  if (typeof id !== 'string') return null;
  return AUDIO_PHASER_FLANGER_PRESET_MAP.get(id) ?? null;
}

function isBypassedConfig(config: Readonly<AudioPhaserFlangerConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

function computeSweepRangeHz(
  config: Readonly<AudioPhaserFlangerConfig>,
  sampleRate: number,
): readonly [number, number] {
  const depthNorm = config.depth / 100;
  const maxAllowed = Math.min(12000, sampleRate * 0.42);
  let octaveSpan: number;
  switch (config.mode) {
    case 'vintage-4stage-phaser':
      octaveSpan = 1.35 * depthNorm;
      break;
    case 'subtle-vocal-shimmer':
      octaveSpan = 0.75 * depthNorm;
      break;
    case 'jet-through-zero-flanger':
      octaveSpan = 1.6 * depthNorm;
      break;
    case 'stereo-comb-resonator':
      octaveSpan = 0.55 * depthNorm;
      break;
  }
  const factor = Math.pow(2, octaveSpan);
  const minHz = Math.max(60, Math.round(config.centerFreqHz / factor));
  const maxHz = Math.min(Math.round(maxAllowed), Math.round(config.centerFreqHz * factor));
  return [minHz, Math.max(minHz, maxHz)];
}

function readFractionalDelay(
  buffer: Float32Array,
  writeIndex: number,
  delaySamples: number,
): number {
  const size = buffer.length;
  const clampedDelay = Math.max(1, Math.min(delaySamples, size - 2));
  let readPos = writeIndex - clampedDelay;
  if (readPos < 0) readPos += size;
  const index0 = Math.floor(readPos);
  const index1 = (index0 + 1) % size;
  const frac = readPos - index0;
  return buffer[index0] * (1 - frac) + buffer[index1] * frac;
}

function measureStereoRms(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumSq += l * l + r * r;
  }
  return Math.sqrt(sumSq / (len * 2));
}

function measureStereoPeak(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  let peak = 0;
  for (let i = 0; i < len; i += 1) {
    const l = Number.isFinite(left[i]) ? Math.abs(left[i]) : 0;
    const r = Number.isFinite(right[i]) ? Math.abs(right[i]) : 0;
    if (l > peak) peak = l;
    if (r > peak) peak = r;
  }
  return peak;
}

function measureStereoWidthRatio(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 0;
  let midSq = 0;
  let sideSq = 0;
  for (let i = 0; i < len; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    const m = 0.5 * (l + r);
    const s = 0.5 * (l - r);
    midSq += m * m;
    sideSq += s * s;
  }
  const midRms = Math.sqrt(midSq / len);
  const sideRms = Math.sqrt(sideSq / len);
  const denom = midRms + sideRms;
  if (denom <= DB_EPSILON) return 0;
  return sideRms / denom;
}

function measureStereoCorrelation(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 1;
  let sumLR = 0;
  let sumL2 = 0;
  let sumR2 = 0;
  for (let i = 0; i < len; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumLR += l * r;
    sumL2 += l * l;
    sumR2 += r * r;
  }
  const denom = Math.sqrt(sumL2 * sumR2);
  if (denom <= DB_EPSILON) return 1;
  return Math.max(-1, Math.min(1, sumLR / denom));
}

function computeTelemetryFromBuffers(
  dryLeft: Float32Array,
  dryRight: Float32Array,
  wetLeft: Float32Array,
  wetRight: Float32Array,
  sampleRate: number,
  config: Readonly<AudioPhaserFlangerConfig>,
): Readonly<AudioPhaserFlangerTelemetry> {
  const bypassed = isBypassedConfig(config);
  const inputRms = measureStereoRms(dryLeft, dryRight);
  const outputRms = measureStereoRms(wetLeft, wetRight);
  const outputPeak = measureStereoPeak(wetLeft, wetRight);

  const inputRmsDbfs = roundTo(linearToDb(inputRms), 2);
  const outputRmsDbfs = roundTo(linearToDb(outputRms), 2);
  const outputPeakDbfs = roundTo(linearToDb(outputPeak), 2);

  const dryWidth = measureStereoWidthRatio(dryLeft, dryRight);
  const wetWidth = measureStereoWidthRatio(wetLeft, wetRight);
  const stereoWidthDelta = bypassed ? 0 : roundTo(wetWidth - dryWidth, 4);

  const dryCorr = measureStereoCorrelation(dryLeft, dryRight);
  const wetCorr = measureStereoCorrelation(wetLeft, wetRight);
  // Positive decorrelation delta means stereo channels became more decorrelated/wider
  const stereoDecorrelationDelta = bypassed ? 0 : roundTo(dryCorr - wetCorr, 4);

  const [sweepMinHz, sweepMaxHz] = computeSweepRangeHz(config, sampleRate);
  const peakHeadroomDb = roundTo(Math.max(0, -outputPeakDbfs), 2);
  const ceilingSafe = outputPeak <= 0.99;

  const modulationSummary = bypassed
    ? 'Bypassed'
    : `${getAudioPhaserFlangerModeLabel(config.mode)} · ${config.rateHz.toFixed(2)} Hz · Depth ${config.depth}% · Phase ${config.stereoPhaseDeg}°`;

  return Object.freeze({
    inputRmsDbfs,
    outputRmsDbfs,
    outputPeakDbfs,
    stereoWidthDelta,
    stereoDecorrelationDelta,
    modulationRateHz: bypassed ? 0 : config.rateHz,
    modulationDepthPct: bypassed ? 0 : config.depth,
    modulationSummary,
    sweepMinHz: bypassed ? 0 : sweepMinHz,
    sweepMaxHz: bypassed ? 0 : sweepMaxHz,
    peakHeadroomDb,
    ceilingSafe,
    bypassed,
  });
}

function runStereoDsp(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config: Readonly<AudioPhaserFlangerConfig>,
): { readonly outLeft: Float32Array; readonly outRight: Float32Array } {
  const frameCount = Math.min(left.length, right.length);
  const outLeft = new Float32Array(left.length);
  const outRight = new Float32Array(right.length);

  if (frameCount === 0) {
    return { outLeft, outRight };
  }

  const wetMix = config.mix / 100;
  const dryGain = 1 - wetMix * 0.5;
  const lfoInc = (2 * Math.PI * config.rateHz) / sampleRate;
  const stereoPhaseRad = (config.stereoPhaseDeg * Math.PI) / 180;
  const depthNorm = config.depth / 100;

  if (config.mode === 'vintage-4stage-phaser' || config.mode === 'subtle-vocal-shimmer') {
    const stageCount = config.stages;
    const apStateL = new Float32Array(stageCount);
    const apStateR = new Float32Array(stageCount);
    const octaveSpan = config.mode === 'subtle-vocal-shimmer' ? 0.75 * depthNorm : 1.35 * depthNorm;
    const fbScale = config.mode === 'subtle-vocal-shimmer' ? 0.65 : 0.88;
    const fbGain = (config.feedback / 100) * fbScale;
    const maxFreq = sampleRate * 0.42;

    let lastWetL = 0;
    let lastWetR = 0;

    for (let i = 0; i < frameCount; i += 1) {
      const inL = Number.isFinite(left[i]) ? left[i] : 0;
      const inR = Number.isFinite(right[i]) ? right[i] : 0;

      const lfoL = Math.sin(i * lfoInc);
      const lfoR = Math.sin(i * lfoInc + stereoPhaseRad);

      const freqL = Math.max(60, Math.min(maxFreq, config.centerFreqHz * Math.pow(2, lfoL * octaveSpan)));
      const freqR = Math.max(60, Math.min(maxFreq, config.centerFreqHz * Math.pow(2, lfoR * octaveSpan)));

      const tanL = Math.tan((Math.PI * freqL) / sampleRate);
      const tanR = Math.tan((Math.PI * freqR) / sampleRate);
      const coeffL = (tanL - 1) / (tanL + 1);
      const coeffR = (tanR - 1) / (tanR + 1);

      let sigL = softLimitSample(inL + lastWetL * fbGain);
      let sigR = softLimitSample(inR + lastWetR * fbGain);

      for (let s = 0; s < stageCount; s += 1) {
        const yL = -coeffL * sigL + apStateL[s];
        apStateL[s] = sigL + coeffL * yL;
        sigL = yL;

        const yR = -coeffR * sigR + apStateR[s];
        apStateR[s] = sigR + coeffR * yR;
        sigR = yR;
      }

      lastWetL = softLimitSample(sigL);
      lastWetR = softLimitSample(sigR);

      outLeft[i] = softLimitSample(inL * dryGain + lastWetL * wetMix);
      outRight[i] = softLimitSample(inR * dryGain + lastWetR * wetMix);
    }

    return { outLeft, outRight };
  }

  // Fractional delay line for 'jet-through-zero-flanger' and 'stereo-comb-resonator'
  const isComb = config.mode === 'stereo-comb-resonator';
  const baseDelaySamples = isComb
    ? sampleRate / config.centerFreqHz
    : clampFinite(1000 / (2 * config.centerFreqHz), 1.8, 0.4, 5.0) * 0.001 * sampleRate;

  const sweepSamples = isComb
    ? baseDelaySamples * 0.35 * depthNorm
    : Math.max(1, (baseDelaySamples - 0.1 * 0.001 * sampleRate) * depthNorm);

  const maxDelaySamples = Math.ceil(baseDelaySamples + sweepSamples + 8);
  const bufferSize = Math.max(64, maxDelaySamples + 16);
  const delayBufL = new Float32Array(bufferSize);
  const delayBufR = new Float32Array(bufferSize);
  const fbGain = (config.feedback / 100) * 0.88;

  let writeIdx = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    const lfoL = Math.sin(i * lfoInc);
    const lfoR = Math.sin(i * lfoInc + stereoPhaseRad);

    const delayL = Math.max(1, baseDelaySamples + lfoL * sweepSamples);
    const delayR = Math.max(1, baseDelaySamples + lfoR * sweepSamples);

    const delayedL = readFractionalDelay(delayBufL, writeIdx, delayL);
    const delayedR = readFractionalDelay(delayBufR, writeIdx, delayR);

    delayBufL[writeIdx] = softLimitSample(inL + delayedL * fbGain);
    delayBufR[writeIdx] = softLimitSample(inR + delayedR * fbGain);

    outLeft[i] = softLimitSample(inL * dryGain + delayedL * wetMix);
    outRight[i] = softLimitSample(inR * dryGain + delayedR * wetMix);

    writeIdx += 1;
    if (writeIdx >= bufferSize) writeIdx = 0;
  }

  return { outLeft, outRight };
}

export function processAudioPhaserFlangerStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioPhaserFlangerConfig> | null,
): Readonly<AudioPhaserFlangerStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = normalizeAudioPhaserFlangerConfig(inputConfig);
  const bypassed = isBypassedConfig(config);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const telemetry = computeTelemetryFromBuffers(
      left,
      right,
      copiedLeft,
      copiedRight,
      safeSampleRate,
      config,
    );
    return Object.freeze({
      left: copiedLeft,
      right: copiedRight,
      sampleRate: safeSampleRate,
      config,
      bypassed: true,
      telemetry,
    });
  }

  const { outLeft, outRight } = runStereoDsp(left, right, safeSampleRate, config);
  const telemetry = computeTelemetryFromBuffers(
    left,
    right,
    outLeft,
    outRight,
    safeSampleRate,
    config,
  );

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioPhaserFlangerTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioPhaserFlangerConfig> | null,
): Readonly<AudioPhaserFlangerTelemetry> {
  const result = processAudioPhaserFlangerStereo(left, right, sampleRate, inputConfig);
  return result.telemetry;
}

export function buildAudioPhaserFlangerFiltergraph(
  inputConfig?: Partial<AudioPhaserFlangerConfig> | null,
): string {
  const config = normalizeAudioPhaserFlangerConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  if (config.mode === 'vintage-4stage-phaser' || config.mode === 'subtle-vocal-shimmer') {
    const inGain = roundTo(Math.max(0.25, 1 - (config.mix / 100) * 0.45), 2);
    const outGain = roundTo(Math.max(0.35, 0.55 + (config.mix / 100) * 0.35), 2);
    const delayMs = roundTo(
      clampFinite(1000 / Math.max(200, config.centerFreqHz) + config.stages * 0.35, 3.0, 1.0, 5.0),
      2,
    );
    const decay = roundTo(
      clampFinite(Math.abs(config.feedback) / 100 * 0.7 + 0.15, 0.4, 0.1, 0.9),
      2,
    );
    const speed = roundTo(clampFinite(config.rateHz, 0.6, 0.1, 2.0), 2);
    return `aphaser=in_gain=${inGain}:out_gain=${outGain}:delay=${delayMs}:decay=${decay}:speed=${speed}:type=t,alimiter=limit=0.99:level=false`;
  }

  const isComb = config.mode === 'stereo-comb-resonator';
  const delayMs = roundTo(
    isComb
      ? clampFinite(1000 / config.centerFreqHz, 2.5, 0.25, 10.0)
      : clampFinite(1000 / (2 * config.centerFreqHz), 1.5, 0.3, 5.0),
    2,
  );
  const depthMs = roundTo(
    clampFinite((config.depth / 100) * (isComb ? 3.5 : 4.5), 2.0, 0.1, 10.0),
    2,
  );
  const regen = Math.round(clampFinite(config.feedback, 0, -95, 95));
  const width = Math.round(clampFinite(config.mix, 50, 0, 100));
  const speed = roundTo(clampFinite(config.rateHz, 0.5, 0.1, 8.0), 2);
  const phase = Math.round(clampFinite((config.stereoPhaseDeg / 180) * 100, 50, 0, 100));

  return `flanger=delay=${delayMs}:depth=${depthMs}:regen=${regen}:width=${width}:speed=${speed}:shape=sin:phase=${phase}:interp=linear,alimiter=limit=0.99:level=false`;
}

export function summarizeAudioPhaserFlangerConfig(
  inputConfig?: Partial<AudioPhaserFlangerConfig> | null,
): string {
  const config = normalizeAudioPhaserFlangerConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry phaser/flanger)';
  }
  const modeLabel = getAudioPhaserFlangerModeLabel(config.mode);
  const fbSign = config.feedback > 0 ? '+' : '';
  return `${modeLabel} · ${config.rateHz.toFixed(2)} Hz · Depth ${config.depth}% · FB ${fbSign}${config.feedback}% · ${config.centerFreqHz} Hz · Mix ${config.mix}%`;
}

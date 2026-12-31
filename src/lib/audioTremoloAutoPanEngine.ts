/**
 * Pro-NLE Phase 93 — Pure Zero-Dependency Audio Dynamic Tremolo, Auto-Pan &
 * Rhythmic Stereo Gate Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deterministic phase accumulator (zero Math.random()) for 100% repeatable render parity
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated operating modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioTremoloAutoPanMode =
  | 'sine-tremolo'
  | 'stereo-auto-pan'
  | 'trance-rhythmic-gate'
  | 'harmonic-dual-tremolo';

export type AudioTremoloAutoPanPresetId =
  | 'vintage-amp-tremolo'
  | 'wide-stereo-autopan'
  | 'synced-16th-chopper'
  | 'warm-harmonic-pulse';

export interface AudioTremoloAutoPanConfig {
  readonly enabled: boolean;
  readonly mode: AudioTremoloAutoPanMode;
  /** Modulation LFO rate in Hz (0.2..20). */
  readonly rateHz: number;
  /** Modulation depth percentage (0..100). */
  readonly depth: number;
  /** Stereo L/R LFO phase offset in degrees (0..180). */
  readonly stereoPhaseDeg: number;
  /** Wave shaping from pure sine (0%) to crisp square/trapezoid gate (100%). */
  readonly shape: number;
  /** Anti-click envelope smoothing time constant in milliseconds (1..50). */
  readonly smoothingMs: number;
  /** Dry/wet parallel mix percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioTremoloAutoPanPreset {
  readonly id: AudioTremoloAutoPanPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTremoloAutoPanConfig>;
}

export interface AudioTremoloAutoPanTelemetry {
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly outputPeakDbfs: number;
  readonly effectiveRateHz: number;
  readonly modulationDepthPct: number;
  readonly stereoPhaseDeg: number;
  readonly stereoImbalanceDb: number;
  readonly peakHeadroomDb: number;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioTremoloAutoPanStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioTremoloAutoPanConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioTremoloAutoPanTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_RATE_HZ = 0.2;
const MAX_RATE_HZ = 20;
const MIN_DEPTH = 0;
const MAX_DEPTH = 100;
const MIN_STEREO_PHASE_DEG = 0;
const MAX_STEREO_PHASE_DEG = 180;
const MIN_SHAPE = 0;
const MAX_SHAPE = 100;
const MIN_SMOOTHING_MS = 1;
const MAX_SMOOTHING_MS = 50;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const HARMONIC_CROSSOVER_HZ = 650;
const TWO_PI = 2 * Math.PI;

export const DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG: Readonly<AudioTremoloAutoPanConfig> =
  Object.freeze({
    enabled: false,
    mode: 'sine-tremolo',
    rateHz: 4,
    depth: 50,
    stereoPhaseDeg: 90,
    shape: 20,
    smoothingMs: 10,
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

export function normalizeAudioTremoloAutoPanMode(mode: unknown): AudioTremoloAutoPanMode {
  switch (mode) {
    case 'sine-tremolo':
      return 'sine-tremolo';
    case 'stereo-auto-pan':
      return 'stereo-auto-pan';
    case 'trance-rhythmic-gate':
      return 'trance-rhythmic-gate';
    case 'harmonic-dual-tremolo':
      return 'harmonic-dual-tremolo';
    default:
      return DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.mode;
  }
}

export function getAudioTremoloAutoPanModeLabel(mode: AudioTremoloAutoPanMode): string {
  switch (mode) {
    case 'sine-tremolo':
      return 'Sine Tremolo';
    case 'stereo-auto-pan':
      return 'Stereo Auto-Pan';
    case 'trance-rhythmic-gate':
      return 'Trance Rhythmic Gate';
    case 'harmonic-dual-tremolo':
      return 'Harmonic Dual Tremolo';
    default:
      return 'Sine Tremolo';
  }
}

export function sanitizeAudioTremoloAutoPanConfig(
  input?: Partial<AudioTremoloAutoPanConfig> | null,
): Readonly<AudioTremoloAutoPanConfig> {
  if (!input || typeof input !== 'object') {
    return DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG;
  }

  const enabled = Boolean(input.enabled);
  const mode = normalizeAudioTremoloAutoPanMode(input.mode);
  const rateHz = roundTo(
    clampFinite(
      input.rateHz,
      DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.rateHz,
      MIN_RATE_HZ,
      MAX_RATE_HZ,
    ),
    2,
  );
  const depth = Math.round(
    clampFinite(input.depth, DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.depth, MIN_DEPTH, MAX_DEPTH),
  );
  const stereoPhaseDeg = Math.round(
    clampFinite(
      input.stereoPhaseDeg,
      DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.stereoPhaseDeg,
      MIN_STEREO_PHASE_DEG,
      MAX_STEREO_PHASE_DEG,
    ),
  );
  const shape = Math.round(
    clampFinite(input.shape, DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.shape, MIN_SHAPE, MAX_SHAPE),
  );
  const smoothingMs = Math.round(
    clampFinite(
      input.smoothingMs,
      DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.smoothingMs,
      MIN_SMOOTHING_MS,
      MAX_SMOOTHING_MS,
    ),
  );
  const mix = Math.round(
    clampFinite(input.mix, DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.mix, MIN_MIX, MAX_MIX),
  );

  return Object.freeze({
    enabled,
    mode,
    rateHz,
    depth,
    stereoPhaseDeg,
    shape,
    smoothingMs,
    mix,
  });
}

export function createBypassAudioTremoloAutoPanConfig(): Readonly<AudioTremoloAutoPanConfig> {
  return DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG;
}

function freezePreset(preset: AudioTremoloAutoPanPreset): Readonly<AudioTremoloAutoPanPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeAudioTremoloAutoPanConfig(preset.config),
  });
}

export const AUDIO_TREMOLO_AUTO_PAN_PRESETS: readonly Readonly<AudioTremoloAutoPanPreset>[] =
  Object.freeze([
    freezePreset({
      id: 'vintage-amp-tremolo',
      label: 'Vintage Amp Tremolo',
      description: 'Classic 4.5 Hz tube-amp sine amplitude modulation with warm organic bounce',
      config: {
        enabled: true,
        mode: 'sine-tremolo',
        rateHz: 4.5,
        depth: 62,
        stereoPhaseDeg: 25,
        shape: 15,
        smoothingMs: 12,
        mix: 80,
      },
    }),
    freezePreset({
      id: 'wide-stereo-autopan',
      label: 'Wide Stereo Auto-Pan',
      description: '180° opposite-phase stereo sweep panning smoothly across left and right channels',
      config: {
        enabled: true,
        mode: 'stereo-auto-pan',
        rateHz: 1.5,
        depth: 85,
        stereoPhaseDeg: 180,
        shape: 10,
        smoothingMs: 16,
        mix: 90,
      },
    }),
    freezePreset({
      id: 'synced-16th-chopper',
      label: 'Synced 16th Chopper',
      description: 'Tight 8 Hz rhythmic trance gate with crisp shaped pulses and click-free smoothing',
      config: {
        enabled: true,
        mode: 'trance-rhythmic-gate',
        rateHz: 8,
        depth: 95,
        stereoPhaseDeg: 90,
        shape: 88,
        smoothingMs: 6,
        mix: 85,
      },
    }),
    freezePreset({
      id: 'warm-harmonic-pulse',
      label: 'Warm Harmonic Pulse',
      description: 'Dual-band out-of-phase harmonic tremolo alternating lows and highs in stereo',
      config: {
        enabled: true,
        mode: 'harmonic-dual-tremolo',
        rateHz: 3.2,
        depth: 72,
        stereoPhaseDeg: 120,
        shape: 30,
        smoothingMs: 14,
        mix: 78,
      },
    }),
  ]);

export const AUDIO_TREMOLO_AUTO_PAN_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioTremoloAutoPanPreset>
> = new Map(AUDIO_TREMOLO_AUTO_PAN_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioTremoloAutoPanPresetById(
  presetId: unknown,
): Readonly<AudioTremoloAutoPanPreset> | null {
  if (typeof presetId !== 'string' || presetId.length === 0) return null;
  const found = AUDIO_TREMOLO_AUTO_PAN_PRESET_MAP.get(presetId);
  return found ?? null;
}

function isBypassedConfig(config: Readonly<AudioTremoloAutoPanConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

/**
 * Computes a deterministic shaped LFO value in [0, 1] from phase in [0, 2*PI).
 * shapeNorm = 0 => pure smooth sine; shapeNorm = 1 => steep softened square/trapezoid.
 */
function evaluateShapedLfo(phaseRad: number, shapeNorm: number): number {
  const s = Math.sin(phaseRad);
  if (shapeNorm <= 0.001) {
    return 0.5 + 0.5 * s;
  }
  const drive = 1 + shapeNorm * 11;
  const shaped = Math.tanh(s * drive) / Math.tanh(drive);
  const blended = s * (1 - shapeNorm) + shaped * shapeNorm;
  return 0.5 + 0.5 * blended;
}

function computeStereoChannelStats(
  left: Float32Array,
  right: Float32Array,
  frameCount: number,
): { rms: number; peak: number; leftRms: number; rightRms: number } {
  if (frameCount <= 0) {
    return { rms: 0, peak: 0, leftRms: 0, rightRms: 0 };
  }
  let sumSqLeft = 0;
  let sumSqRight = 0;
  let peak = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumSqLeft += l * l;
    sumSqRight += r * r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }
  const leftRms = Math.sqrt(sumSqLeft / frameCount);
  const rightRms = Math.sqrt(sumSqRight / frameCount);
  const rms = Math.sqrt((sumSqLeft + sumSqRight) / (2 * frameCount));
  return { rms, peak, leftRms, rightRms };
}

function buildTelemetry(
  inLeft: Float32Array,
  inRight: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  config: Readonly<AudioTremoloAutoPanConfig>,
  bypassed: boolean,
): Readonly<AudioTremoloAutoPanTelemetry> {
  const frameCount = Math.min(inLeft.length, inRight.length, outLeft.length, outRight.length);
  const inStats = computeStereoChannelStats(inLeft, inRight, frameCount);
  const outStats = computeStereoChannelStats(outLeft, outRight, frameCount);
  const outputPeakDbfs = roundTo(linearToDb(outStats.peak), 2);
  const stereoImbalanceDb = roundTo(
    Math.abs(linearToDb(outStats.leftRms) - linearToDb(outStats.rightRms)),
    2,
  );

  return Object.freeze({
    inputRmsDbfs: roundTo(linearToDb(inStats.rms), 2),
    outputRmsDbfs: roundTo(linearToDb(outStats.rms), 2),
    outputPeakDbfs,
    effectiveRateHz: bypassed ? 0 : config.rateHz,
    modulationDepthPct: bypassed ? 0 : config.depth,
    stereoPhaseDeg: bypassed ? 0 : config.stereoPhaseDeg,
    stereoImbalanceDb,
    peakHeadroomDb: roundTo(Math.max(0, -outputPeakDbfs), 2),
    ceilingSafe: outStats.peak <= 0.99 + 1e-6,
    bypassed,
  });
}

export function processAudioTremoloAutoPanStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioTremoloAutoPanConfig> | null,
): Readonly<AudioTremoloAutoPanStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioTremoloAutoPanConfig(inputConfig);
  const bypassed = isBypassedConfig(config);
  const frameCount = Math.min(left.length, right.length);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const telemetry = buildTelemetry(left, right, copiedLeft, copiedRight, config, true);
    return Object.freeze({
      left: copiedLeft,
      right: copiedRight,
      sampleRate: safeSampleRate,
      config,
      bypassed: true,
      telemetry,
    });
  }

  const outLeft = new Float32Array(frameCount);
  const outRight = new Float32Array(frameCount);

  const depthNorm = config.depth / 100;
  const shapeNorm = config.shape / 100;
  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;
  const phaseInc = (TWO_PI * config.rateHz) / safeSampleRate;
  const stereoOffsetRad = (config.stereoPhaseDeg * Math.PI) / 180;

  // One-pole envelope smoother for click-free rhythmic gating
  const smoothTauSec = config.smoothingMs / 1000;
  const smoothAlpha = 1 - Math.exp(-1 / Math.max(1, smoothTauSec * safeSampleRate));

  // One-pole crossover coefficient for harmonic dual-band tremolo
  const crossoverAlpha = 1 - Math.exp((-TWO_PI * HARMONIC_CROSSOVER_HZ) / safeSampleRate);

  let phase = 0;
  let envL = 1;
  let envR = 1;
  let lowL = 0;
  let lowR = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(left[i]) ? left[i] : 0;
    const inR = Number.isFinite(right[i]) ? right[i] : 0;

    let wetL = inL;
    let wetR = inR;

    switch (config.mode) {
      case 'sine-tremolo': {
        const lfoL = evaluateShapedLfo(phase, shapeNorm);
        const lfoR = evaluateShapedLfo(phase + stereoOffsetRad, shapeNorm);
        const targetGainL = 1 - depthNorm * (1 - lfoL);
        const targetGainR = 1 - depthNorm * (1 - lfoR);
        envL += smoothAlpha * (targetGainL - envL);
        envR += smoothAlpha * (targetGainR - envR);
        wetL = inL * envL;
        wetR = inR * envR;
        break;
      }
      case 'stereo-auto-pan': {
        // Smooth stereo pan law with configurable L/R phase offset
        const panLfoL = evaluateShapedLfo(phase, shapeNorm);
        const panLfoR = evaluateShapedLfo(phase + stereoOffsetRad, shapeNorm);
        const panGainL = Math.sqrt(Math.max(0, 1 - depthNorm * (1 - panLfoL)));
        const panGainR = Math.sqrt(Math.max(0, 1 - depthNorm * (1 - panLfoR)));
        envL += smoothAlpha * (panGainL - envL);
        envR += smoothAlpha * (panGainR - envR);
        wetL = inL * envL;
        wetR = inR * envR;
        break;
      }
      case 'trance-rhythmic-gate': {
        // Steep rhythmic chopper gate with deep floor and anti-click smoothing
        const gateShape = Math.min(1, 0.45 + shapeNorm * 0.55);
        const rawGateL = evaluateShapedLfo(phase, gateShape);
        const rawGateR = evaluateShapedLfo(phase + stereoOffsetRad, gateShape);
        const gatedL = rawGateL >= 0.48 ? 1 : 0.04;
        const gatedR = rawGateR >= 0.48 ? 1 : 0.04;
        const targetGainL = 1 - depthNorm * (1 - gatedL);
        const targetGainR = 1 - depthNorm * (1 - gatedR);
        envL += smoothAlpha * (targetGainL - envL);
        envR += smoothAlpha * (targetGainR - envR);
        wetL = inL * envL;
        wetR = inR * envR;
        break;
      }
      case 'harmonic-dual-tremolo': {
        // Vintage brownface dual-band tremolo: lows and highs modulate 180° out of phase
        lowL += crossoverAlpha * (inL - lowL);
        lowR += crossoverAlpha * (inR - lowR);
        const highL = inL - lowL;
        const highR = inR - lowR;

        const lfoLowL = evaluateShapedLfo(phase, shapeNorm);
        const lfoLowR = evaluateShapedLfo(phase + stereoOffsetRad, shapeNorm);
        const targetLowL = 1 - depthNorm * (1 - lfoLowL);
        const targetLowR = 1 - depthNorm * (1 - lfoLowR);
        envL += smoothAlpha * (targetLowL - envL);
        envR += smoothAlpha * (targetLowR - envR);

        const highGainL = 1 - depthNorm * lfoLowL;
        const highGainR = 1 - depthNorm * lfoLowR;

        wetL = lowL * envL + highL * highGainL;
        wetR = lowR * envR + highR * highGainR;
        break;
      }
    }

    outLeft[i] = softLimitSample(inL * dryMix + wetL * wetMix);
    outRight[i] = softLimitSample(inR * dryMix + wetR * wetMix);

    phase += phaseInc;
    if (phase >= TWO_PI) {
      phase -= TWO_PI;
    }
  }

  const telemetry = buildTelemetry(left, right, outLeft, outRight, config, false);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioTremoloAutoPanTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioTremoloAutoPanConfig> | null,
): Readonly<AudioTremoloAutoPanTelemetry> {
  const result = processAudioTremoloAutoPanStereo(left, right, sampleRate, inputConfig);
  return result.telemetry;
}

export function buildAudioTremoloAutoPanFiltergraph(
  inputConfig?: Partial<AudioTremoloAutoPanConfig> | null,
): string {
  const config = sanitizeAudioTremoloAutoPanConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const effectiveDepth = roundTo(
    Math.min(1, Math.max(0.05, (config.depth / 100) * (config.mix / 100))),
    2,
  );
  const offsetRight = roundTo(config.stereoPhaseDeg / 360, 2);

  switch (config.mode) {
    case 'sine-tremolo':
      return `tremolo=f=${config.rateHz}:d=${effectiveDepth},alimiter=limit=0.99:level=false`;
    case 'stereo-auto-pan':
      return `apulsator=mode=sine:hz=${config.rateHz}:amount=${effectiveDepth}:offset_l=0:offset_r=${offsetRight},alimiter=limit=0.99:level=false`;
    case 'trance-rhythmic-gate': {
      const waveMode = config.shape >= 50 ? 'square' : 'triangle';
      return `apulsator=mode=${waveMode}:hz=${config.rateHz}:amount=${effectiveDepth}:offset_l=0:offset_r=${offsetRight},alimiter=limit=0.99:level=false`;
    }
    case 'harmonic-dual-tremolo':
      return `apulsator=mode=sine:hz=${config.rateHz}:amount=${effectiveDepth}:offset_l=0:offset_r=${offsetRight},alimiter=limit=0.99:level=false`;
    default:
      return `tremolo=f=${config.rateHz}:d=${effectiveDepth},alimiter=limit=0.99:level=false`;
  }
}

export function summarizeAudioTremoloAutoPanConfig(
  inputConfig?: Partial<AudioTremoloAutoPanConfig> | null,
): string {
  const config = sanitizeAudioTremoloAutoPanConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry tremolo/auto-pan)';
  }
  const modeLabel = getAudioTremoloAutoPanModeLabel(config.mode);
  return `${modeLabel} · ${config.rateHz} Hz · Depth ${config.depth}% · Phase ${config.stereoPhaseDeg}° · Shape ${config.shape}% · Smooth ${config.smoothingMs} ms · Mix ${config.mix}%`;
}

/**
 * Pro-NLE Phase 83 — Pure Zero-Dependency Audio Dynamic Sidechain Gate,
 * Downward Expander & Breath/Mouth-Click Reducer Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic Float32Array DSP
 * - Deeply frozen constants & presets (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup & switch-validated modes
 * - Zero dynamic plain-object bracket indexing, zero regexes
 * - Bit-identical bypass when disabled or mix === 0
 * - Float32-safe soft ceiling (<= 0.99) with finite-safe clamping
 */

export type AudioDynamicExpanderGateMode =
  | 'vocal-breath-gate'
  | 'podcast-downward-expander'
  | 'studio-room-floor-clamp'
  | 'de-click-transient-guard';

export type AudioDynamicExpanderGatePresetId =
  | 'podcast-breath-control'
  | 'voiceover-room-expander'
  | 'broadcast-hard-gate'
  | 'mouth-click-de-crackle';

export interface AudioDynamicExpanderGateConfig {
  readonly enabled: boolean;
  readonly mode: AudioDynamicExpanderGateMode;
  /** Gate/expander opening threshold in dBFS (-72..-6). */
  readonly openThresholdDb: number;
  /** Hysteresis margin in dB (0..18). Close threshold = openThresholdDb - hysteresisDb. */
  readonly hysteresisDb: number;
  /** Downward expansion ratio (1.0..10.0). */
  readonly ratio: number;
  /** Maximum attenuation range in dB (-60..0). */
  readonly rangeDb: number;
  /** Envelope attack time in milliseconds (0.5..50). */
  readonly attackMs: number;
  /** Gate hold time in milliseconds before release begins (0..300). */
  readonly holdMs: number;
  /** Envelope release time in milliseconds (10..1000). */
  readonly releaseMs: number;
  /** Sidechain detector high-pass cutoff in Hz (20..400). */
  readonly sidechainHpfHz: number;
  /** Mouth-click / impulse spike reduction strength (0..1). */
  readonly deClickStrength: number;
  /** Dry/wet mix (0..1). 0 = bit-identical bypass. */
  readonly mix: number;
  /** Output Float32 soft ceiling (0.5..0.99). */
  readonly ceiling: number;
}

export interface AudioDynamicExpanderGatePreset {
  readonly id: AudioDynamicExpanderGatePresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioDynamicExpanderGateConfig>;
}

export interface AudioDynamicExpanderGateTelemetry {
  readonly gatedFramePercent: number;
  readonly peakAttenuationDb: number;
  readonly averageAttenuationDb: number;
  readonly detectedClickCount: number;
  readonly inputNoiseFloorDb: number;
  readonly outputNoiseFloorDb: number;
  readonly noiseFloorDeltaDb: number;
  readonly peakOutputLinear: number;
  readonly bypassed: boolean;
}

export interface AudioDynamicExpanderGateResult {
  readonly channels: ReadonlyArray<Float32Array>;
  readonly sampleRate: number;
  readonly config: Readonly<AudioDynamicExpanderGateConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioDynamicExpanderGateTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const MAX_CEILING = 0.99;

export const DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG: Readonly<AudioDynamicExpanderGateConfig> =
  Object.freeze({
    enabled: false,
    mode: 'vocal-breath-gate',
    openThresholdDb: -36,
    hysteresisDb: 4,
    ratio: 3.0,
    rangeDb: -24,
    attackMs: 4,
    holdMs: 45,
    releaseMs: 160,
    sidechainHpfHz: 90,
    deClickStrength: 0.25,
    mix: 0,
    ceiling: 0.99,
  });

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return 1;
  if (db <= MIN_DB) return 0;
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= DB_EPSILON) return MIN_DB;
  return Math.max(MIN_DB, 20 * Math.log10(linear));
}

function median3(a: number, b: number, c: number): number {
  if (a <= b) {
    if (b <= c) return b;
    return a <= c ? c : a;
  }
  if (a <= c) return a;
  return b <= c ? c : b;
}

function softCeilingSample(sample: number, ceiling: number): number {
  if (!Number.isFinite(sample)) return 0;
  const limit = Math.min(MAX_CEILING, Math.max(0.5, ceiling));
  const knee = limit * 0.92;
  const abs = Math.abs(sample);
  if (abs <= knee) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = limit - knee;
  const excess = (abs - knee) / Math.max(1e-6, headroom);
  const shaped = knee + headroom * Math.tanh(excess);
  return sign * Math.min(limit, shaped);
}

export function isAudioDynamicExpanderGateMode(
  value: unknown,
): value is AudioDynamicExpanderGateMode {
  switch (value) {
    case 'vocal-breath-gate':
    case 'podcast-downward-expander':
    case 'studio-room-floor-clamp':
    case 'de-click-transient-guard':
      return true;
    default:
      return false;
  }
}

export function normalizeAudioDynamicExpanderGateMode(
  value: unknown,
  fallback: AudioDynamicExpanderGateMode = DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG.mode,
): AudioDynamicExpanderGateMode {
  switch (value) {
    case 'vocal-breath-gate':
      return 'vocal-breath-gate';
    case 'podcast-downward-expander':
      return 'podcast-downward-expander';
    case 'studio-room-floor-clamp':
      return 'studio-room-floor-clamp';
    case 'de-click-transient-guard':
      return 'de-click-transient-guard';
    default:
      return fallback;
  }
}

export function getAudioDynamicExpanderGateModeLabel(mode: AudioDynamicExpanderGateMode): string {
  switch (mode) {
    case 'vocal-breath-gate':
      return 'Vocal Breath Gate';
    case 'podcast-downward-expander':
      return 'Podcast Expander';
    case 'studio-room-floor-clamp':
      return 'Room Floor Clamp';
    case 'de-click-transient-guard':
      return 'De-Click Guard';
  }
}

export function normalizeAudioDynamicExpanderGateConfig(
  input?: Partial<AudioDynamicExpanderGateConfig> | null,
): Readonly<AudioDynamicExpanderGateConfig> {
  const base = DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG;
  if (!input || typeof input !== 'object') {
    return base;
  }
  const openThresholdDb = clampFinite(input.openThresholdDb, base.openThresholdDb, -72, -6);
  const hysteresisDb = clampFinite(input.hysteresisDb, base.hysteresisDb, 0, 18);
  const ratio = clampFinite(input.ratio, base.ratio, 1.0, 10.0);
  const rangeDb = clampFinite(input.rangeDb, base.rangeDb, -60, 0);
  const attackMs = clampFinite(input.attackMs, base.attackMs, 0.5, 50);
  const holdMs = clampFinite(input.holdMs, base.holdMs, 0, 300);
  const releaseMs = clampFinite(input.releaseMs, base.releaseMs, 10, 1000);
  const sidechainHpfHz = clampFinite(input.sidechainHpfHz, base.sidechainHpfHz, 20, 400);
  const deClickStrength = clampFinite(input.deClickStrength, base.deClickStrength, 0, 1);
  const mix = clampFinite(input.mix, base.mix, 0, 1);
  const ceiling = clampFinite(input.ceiling, base.ceiling, 0.5, MAX_CEILING);
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const mode = normalizeAudioDynamicExpanderGateMode(input.mode, base.mode);

  return Object.freeze({
    enabled,
    mode,
    openThresholdDb,
    hysteresisDb,
    ratio,
    rangeDb,
    attackMs,
    holdMs,
    releaseMs,
    sidechainHpfHz,
    deClickStrength,
    mix,
    ceiling,
  });
}

export function createBypassAudioDynamicExpanderGateConfig(): Readonly<AudioDynamicExpanderGateConfig> {
  return DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG;
}

const RAW_PRESETS: ReadonlyArray<AudioDynamicExpanderGatePreset> = [
  Object.freeze({
    id: 'podcast-breath-control',
    label: 'Podcast Breath Control',
    description:
      'Gentle vocal breath gate with 4 dB hysteresis, 45 ms hold, and light mouth-click cleanup.',
    config: normalizeAudioDynamicExpanderGateConfig({
      enabled: true,
      mode: 'vocal-breath-gate',
      openThresholdDb: -34,
      hysteresisDb: 4,
      ratio: 3.5,
      rangeDb: -22,
      attackMs: 3.5,
      holdMs: 45,
      releaseMs: 140,
      sidechainHpfHz: 110,
      deClickStrength: 0.35,
      mix: 0.9,
      ceiling: 0.99,
    }),
  }),
  Object.freeze({
    id: 'voiceover-room-expander',
    label: 'Voiceover Room Expander',
    description:
      'Smooth 2.4:1 downward expander that lowers room hiss between phrases without abrupt gating.',
    config: normalizeAudioDynamicExpanderGateConfig({
      enabled: true,
      mode: 'podcast-downward-expander',
      openThresholdDb: -38,
      hysteresisDb: 3,
      ratio: 2.4,
      rangeDb: -18,
      attackMs: 5,
      holdMs: 60,
      releaseMs: 220,
      sidechainHpfHz: 85,
      deClickStrength: 0.2,
      mix: 0.85,
      ceiling: 0.99,
    }),
  }),
  Object.freeze({
    id: 'broadcast-hard-gate',
    label: 'Broadcast Hard Gate',
    description:
      'Fast-attack studio room-floor clamp (-42 dB range) for noisy rooms, fans, and HVAC hum.',
    config: normalizeAudioDynamicExpanderGateConfig({
      enabled: true,
      mode: 'studio-room-floor-clamp',
      openThresholdDb: -30,
      hysteresisDb: 5,
      ratio: 8.0,
      rangeDb: -42,
      attackMs: 1.5,
      holdMs: 35,
      releaseMs: 95,
      sidechainHpfHz: 130,
      deClickStrength: 0.25,
      mix: 1.0,
      ceiling: 0.99,
    }),
  }),
  Object.freeze({
    id: 'mouth-click-de-crackle',
    label: 'Mouth Click & De-Crackle',
    description:
      'Targeted impulse & lip-smack transient median guard with light downward room-floor polish.',
    config: normalizeAudioDynamicExpanderGateConfig({
      enabled: true,
      mode: 'de-click-transient-guard',
      openThresholdDb: -42,
      hysteresisDb: 3,
      ratio: 2.0,
      rangeDb: -12,
      attackMs: 4,
      holdMs: 50,
      releaseMs: 180,
      sidechainHpfHz: 100,
      deClickStrength: 0.85,
      mix: 0.95,
      ceiling: 0.99,
    }),
  }),
];

export const AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS: ReadonlyArray<
  Readonly<AudioDynamicExpanderGatePreset>
> = Object.freeze([...RAW_PRESETS]);

export const AUDIO_DYNAMIC_EXPANDER_GATE_PRESET_MAP: ReadonlyMap<
  AudioDynamicExpanderGatePresetId,
  Readonly<AudioDynamicExpanderGatePreset>
> = new Map(RAW_PRESETS.map((preset) => [preset.id, preset]));

const FALLBACK_PRESET = RAW_PRESETS[0];

export function getAudioDynamicExpanderGatePresetById(
  id: unknown,
): Readonly<AudioDynamicExpanderGatePreset> {
  if (typeof id !== 'string') return FALLBACK_PRESET;
  return (
    AUDIO_DYNAMIC_EXPANDER_GATE_PRESET_MAP.get(id as AudioDynamicExpanderGatePresetId) ??
    FALLBACK_PRESET
  );
}

function estimateNoiseFloorDb(channels: ReadonlyArray<Float32Array>, sampleRate: number): number {
  const numChannels = channels.length;
  if (numChannels === 0) return MIN_DB;
  const length = channels[0]?.length ?? 0;
  if (length === 0) return MIN_DB;

  const frameSize = Math.max(32, Math.min(length, Math.round(sampleRate * 0.02)));
  const frameDbValues: number[] = [];

  for (let start = 0; start < length; start += frameSize) {
    const end = Math.min(length, start + frameSize);
    let sumSq = 0;
    let count = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const buf = channels[ch];
      for (let i = start; i < end; i++) {
        const s = buf[i];
        const safe = Number.isFinite(s) ? s : 0;
        sumSq += safe * safe;
        count++;
      }
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    frameDbValues.push(linearToDb(rms));
  }

  if (frameDbValues.length === 0) return MIN_DB;
  frameDbValues.sort((a, b) => a - b);
  const idx = Math.min(frameDbValues.length - 1, Math.floor(frameDbValues.length * 0.1));
  return Number(frameDbValues[idx].toFixed(2));
}

function sanitizeChannelsCopy(channels: ReadonlyArray<Float32Array>): Float32Array[] {
  return channels.map((ch) => {
    const copy = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) {
      copy[i] = ch[i];
    }
    return copy;
  });
}

function isBypassConfig(cfg: Readonly<AudioDynamicExpanderGateConfig>): boolean {
  return !cfg.enabled || cfg.mix <= 0;
}

/**
 * Pure mono/stereo Float32Array dynamic sidechain gate, downward expander &
 * mouth-click/impulse reducer.
 * Never mutates input buffers. Guarantees bit-identical bypass when disabled or mix === 0.
 */
export function applyAudioDynamicExpanderGate(
  channels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  config?: Partial<AudioDynamicExpanderGateConfig> | null,
): AudioDynamicExpanderGateResult {
  const safeSampleRate = clampFinite(sampleRate, 48000, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE);
  const cfg = normalizeAudioDynamicExpanderGateConfig(config);

  if (channels.length === 0) {
    return Object.freeze({
      channels: [],
      sampleRate: safeSampleRate,
      config: cfg,
      bypassed: true,
      telemetry: Object.freeze({
        gatedFramePercent: 0,
        peakAttenuationDb: 0,
        averageAttenuationDb: 0,
        detectedClickCount: 0,
        inputNoiseFloorDb: MIN_DB,
        outputNoiseFloorDb: MIN_DB,
        noiseFloorDeltaDb: 0,
        peakOutputLinear: 0,
        bypassed: true,
      }),
    });
  }

  const length = channels[0].length;
  const bypassed = isBypassConfig(cfg);

  if (bypassed || length === 0) {
    const copied = sanitizeChannelsCopy(channels);
    const inputFloor = estimateNoiseFloorDb(copied, safeSampleRate);
    let peak = 0;
    for (let ch = 0; ch < copied.length; ch++) {
      const buf = copied[ch];
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (Number.isFinite(a) && a > peak) peak = a;
      }
    }
    return Object.freeze({
      channels: copied,
      sampleRate: safeSampleRate,
      config: cfg,
      bypassed: true,
      telemetry: Object.freeze({
        gatedFramePercent: 0,
        peakAttenuationDb: 0,
        averageAttenuationDb: 0,
        detectedClickCount: 0,
        inputNoiseFloorDb: inputFloor,
        outputNoiseFloorDb: inputFloor,
        noiseFloorDeltaDb: 0,
        peakOutputLinear: Number(peak.toFixed(4)),
        bypassed: true,
      }),
    });
  }

  const numChannels = channels.length;
  const inputNoiseFloorDb = estimateNoiseFloorDb(channels, safeSampleRate);

  // Step 1: Prepare sanitized working buffers & optional impulse/mouth-click median guard
  const deClicked: Float32Array[] = new Array(numChannels);
  let detectedClickCount = 0;

  for (let ch = 0; ch < numChannels; ch++) {
    const src = channels[ch];
    const work = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const s = i < src.length ? src[i] : 0;
      work[i] = Number.isFinite(s) ? s : 0;
    }

    if (cfg.deClickStrength > 0 && length >= 5) {
      const cleaned = new Float32Array(work);
      // Adaptive local envelope for impulse spike detection
      let localAbsEnv = 0.01;
      const envAlpha = Math.exp(-1 / Math.max(1, safeSampleRate * 0.008));
      const spikeMultiplier = 4.2 - cfg.deClickStrength * 2.0; // 4.2x down to 2.2x
      const minSpikeAbs = 0.025 * (1.15 - cfg.deClickStrength * 0.65);

      for (let i = 1; i < length - 1; i++) {
        const prev = work[i - 1];
        const curr = work[i];
        const next = work[i + 1];
        const med = median3(prev, curr, next);
        const neighborAvg = 0.5 * (prev + next);
        const diff = Math.abs(curr - med);
        const neighborDiff = Math.abs(curr - neighborAvg);
        localAbsEnv = envAlpha * localAbsEnv + (1 - envAlpha) * Math.abs(med);

        const adaptiveThreshold = Math.max(minSpikeAbs, localAbsEnv * spikeMultiplier);
        if (diff > adaptiveThreshold && neighborDiff > adaptiveThreshold * 0.85) {
          cleaned[i] = curr * (1 - cfg.deClickStrength) + neighborAvg * cfg.deClickStrength;
          detectedClickCount++;
        }
      }
      deClicked[ch] = cleaned;
    } else {
      deClicked[ch] = work;
    }
  }

  // Step 2: Linked stereo/multi-channel sidechain HPF + RMS/Peak detector + Hysteresis envelope
  const hpfRc = 1 / (2 * Math.PI * cfg.sidechainHpfHz);
  const dt = 1 / safeSampleRate;
  const hpfAlpha = hpfRc / (hpfRc + dt);

  const rmsAlpha = Math.exp(-1 / Math.max(1, safeSampleRate * 0.005));
  const attackCoeff = Math.exp(-1 / Math.max(1, (cfg.attackMs / 1000) * safeSampleRate));
  const releaseCoeff = Math.exp(-1 / Math.max(1, (cfg.releaseMs / 1000) * safeSampleRate));
  const holdSamples = Math.round((cfg.holdMs / 1000) * safeSampleRate);

  const openThreshDb = cfg.openThresholdDb;
  const closeThreshDb = Math.max(-84, openThreshDb - cfg.hysteresisDb);

  let prevScIn = 0;
  let prevScOut = 0;
  let rmsSq = 0;
  let gateOpen = false;
  let holdCounter = 0;
  let currentGainDb = 0;

  let gatedSamples = 0;
  let peakAttenuationDb = 0;
  let sumAttenuationDb = 0;

  const outputs: Float32Array[] = new Array(numChannels);
  for (let ch = 0; ch < numChannels; ch++) {
    outputs[ch] = new Float32Array(length);
  }

  const wetMix = cfg.mix;
  const dryMix = 1 - wetMix;
  let peakOutputLinear = 0;

  for (let i = 0; i < length; i++) {
    // Linked sidechain mono sum & peak across all channels
    let monoSum = 0;
    let instantPeak = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const s = deClicked[ch][i];
      monoSum += s;
      const a = Math.abs(s);
      if (a > instantPeak) instantPeak = a;
    }
    const scRaw = monoSum / numChannels;
    const scFiltered = hpfAlpha * (prevScOut + scRaw - prevScIn);
    prevScIn = scRaw;
    prevScOut = scFiltered;

    const detectorSample = Math.max(Math.abs(scFiltered), instantPeak * 0.7);
    rmsSq = rmsAlpha * rmsSq + (1 - rmsAlpha) * (detectorSample * detectorSample);
    const detectorLevel = Math.max(Math.sqrt(rmsSq), detectorSample * 0.35);
    const levelDb = linearToDb(detectorLevel);

    // Hysteresis + hold state machine
    if (gateOpen) {
      if (levelDb >= closeThreshDb) {
        holdCounter = holdSamples;
      } else if (holdCounter > 0) {
        holdCounter--;
      } else {
        gateOpen = false;
      }
    } else if (levelDb >= openThreshDb) {
      gateOpen = true;
      holdCounter = holdSamples;
    }

    // Target gain reduction in dB (<= 0)
    let targetGainDb = 0;
    if (!gateOpen) {
      switch (cfg.mode) {
        case 'studio-room-floor-clamp': {
          targetGainDb = cfg.rangeDb;
          break;
        }
        case 'vocal-breath-gate': {
          const underDb = Math.max(0, openThreshDb - levelDb);
          targetGainDb = Math.max(cfg.rangeDb, -underDb * Math.max(1, cfg.ratio - 0.5));
          break;
        }
        case 'podcast-downward-expander': {
          const underDb = Math.max(0, openThreshDb - levelDb);
          targetGainDb = Math.max(cfg.rangeDb, -underDb * Math.max(0.5, cfg.ratio - 1));
          break;
        }
        case 'de-click-transient-guard': {
          const underDb = Math.max(0, openThreshDb - levelDb);
          targetGainDb = Math.max(cfg.rangeDb, -underDb * Math.max(0.25, (cfg.ratio - 1) * 0.6));
          break;
        }
      }
    }

    // Smooth gain envelope: opening uses attackCoeff, closing uses releaseCoeff
    if (targetGainDb > currentGainDb) {
      currentGainDb = attackCoeff * currentGainDb + (1 - attackCoeff) * targetGainDb;
    } else {
      currentGainDb = releaseCoeff * currentGainDb + (1 - releaseCoeff) * targetGainDb;
    }

    if (currentGainDb < -0.5) {
      gatedSamples++;
    }
    if (currentGainDb < peakAttenuationDb) {
      peakAttenuationDb = currentGainDb;
    }
    sumAttenuationDb += currentGainDb;

    const gainLin = dbToLinear(currentGainDb);

    for (let ch = 0; ch < numChannels; ch++) {
      const drySrc = channels[ch];
      const dry = i < drySrc.length && Number.isFinite(drySrc[i]) ? drySrc[i] : 0;
      const wet = deClicked[ch][i] * gainLin;
      const blended = dry * dryMix + wet * wetMix;
      const limited = softCeilingSample(blended, cfg.ceiling);
      outputs[ch][i] = limited;
      const absOut = Math.abs(limited);
      if (absOut > peakOutputLinear) peakOutputLinear = absOut;
    }
  }

  const outputNoiseFloorDb = estimateNoiseFloorDb(outputs, safeSampleRate);
  const gatedFramePercent = Number(((gatedSamples / length) * 100).toFixed(2));
  const averageAttenuationDb = Number((sumAttenuationDb / length).toFixed(2));
  const peakAttenRounded = Number(peakAttenuationDb.toFixed(2));
  const noiseFloorDeltaDb = Number((outputNoiseFloorDb - inputNoiseFloorDb).toFixed(2));

  return Object.freeze({
    channels: outputs,
    sampleRate: safeSampleRate,
    config: cfg,
    bypassed: false,
    telemetry: Object.freeze({
      gatedFramePercent,
      peakAttenuationDb: peakAttenRounded,
      averageAttenuationDb,
      detectedClickCount,
      inputNoiseFloorDb,
      outputNoiseFloorDb,
      noiseFloorDeltaDb,
      peakOutputLinear: Number(peakOutputLinear.toFixed(4)),
      bypassed: false,
    }),
  });
}

/**
 * Pure deterministic telemetry analyzer for dynamic gate, expander & de-click behavior.
 */
export function analyzeAudioDynamicExpanderGateTelemetry(
  channels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  config?: Partial<AudioDynamicExpanderGateConfig> | null,
): Readonly<AudioDynamicExpanderGateTelemetry> {
  return applyAudioDynamicExpanderGate(channels, sampleRate, config).telemetry;
}

/**
 * Deterministic FFmpeg audio filtergraph builder emitting clean
 * `agate` / `compand` + optional `adeclick` + `alimiter` chain (or `'anull'` on bypass).
 */
export function buildAudioDynamicExpanderGateFiltergraph(
  config?: Partial<AudioDynamicExpanderGateConfig> | null,
): string {
  const cfg = normalizeAudioDynamicExpanderGateConfig(config);
  if (isBypassConfig(cfg)) {
    return 'anull';
  }

  const filters: string[] = [];

  if (cfg.deClickStrength > 0.01) {
    const threshold = Number((6 - cfg.deClickStrength * 4).toFixed(2));
    filters.push(`adeclick=w=55:o=75:t=${threshold}`);
  }

  const threshLinear = Number(Math.max(0.00025, Math.min(0.5, dbToLinear(cfg.openThresholdDb))).toFixed(5));
  const rangeLinear = Number(Math.max(0.001, Math.min(1, dbToLinear(cfg.rangeDb))).toFixed(5));
  const attackSec = Number((cfg.attackMs / 1000).toFixed(4));
  const releaseSec = Number((cfg.releaseMs / 1000).toFixed(4));

  switch (cfg.mode) {
    case 'podcast-downward-expander': {
      const floorOut = Number(Math.max(-90, cfg.openThresholdDb + cfg.rangeDb).toFixed(1));
      const threshStr = cfg.openThresholdDb.toFixed(1);
      filters.push(
        `compand=attacks=${attackSec}:decays=${releaseSec}:points=-80/${floorOut}|${threshStr}/${threshStr}|0/0:soft-knee=4`,
      );
      break;
    }
    case 'vocal-breath-gate':
    case 'studio-room-floor-clamp':
    case 'de-click-transient-guard': {
      const ratioVal = Number(cfg.ratio.toFixed(2));
      const attackMs = Number(cfg.attackMs.toFixed(2));
      const releaseMs = Number(cfg.releaseMs.toFixed(1));
      filters.push(
        `agate=threshold=${threshLinear}:ratio=${ratioVal}:range=${rangeLinear}:attack=${attackMs}:release=${releaseMs}`,
      );
      break;
    }
  }

  const limitVal = Number(Math.min(MAX_CEILING, cfg.ceiling).toFixed(3));
  filters.push(`alimiter=limit=${limitVal}:level=false`);

  return filters.join(',');
}

/**
 * Human-readable concise summary for AudioMixerPanel live status readout.
 */
export function summarizeAudioDynamicExpanderGateConfig(
  config?: Partial<AudioDynamicExpanderGateConfig> | null,
): string {
  const cfg = normalizeAudioDynamicExpanderGateConfig(config);
  if (isBypassConfig(cfg)) {
    return 'Bypass (unprocessed dynamics)';
  }
  const modeLabel = getAudioDynamicExpanderGateModeLabel(cfg.mode);
  const thresh = Math.round(cfg.openThresholdDb);
  const hyst = Math.round(cfg.hysteresisDb);
  const ratio = cfg.ratio.toFixed(1);
  const range = Math.round(cfg.rangeDb);
  const deClickPct = Math.round(cfg.deClickStrength * 100);
  const mixPct = Math.round(cfg.mix * 100);
  return `${modeLabel} · Thresh ${thresh} dB (Hyst ${hyst} dB) · Ratio ${ratio}:1 · Range ${range} dB · De-Click ${deClickPct}% · ${mixPct}% wet`;
}

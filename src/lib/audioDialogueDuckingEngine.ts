/**
 * Pro-NLE Phase 75 — Audio Dialogue Ducking, Sidechain Auto-Leveler & Broadcast Mix Glue Engine
 *
 * Pure, deterministic, deeply frozen, zero-dependency, CodeQL-clean TypeScript DSP module:
 * - Zero dynamic plain-object `obj[key]` indexing
 * - Zero regular expressions
 * - Strict `Number.isFinite` numeric clamping
 * - Prototype-safe `ReadonlyMap` preset lookup
 * - Non-mutating Float32Array processing with soft safety ceiling <= 0.99
 */

export type AudioDialogueDuckingMode =
  | 'podcast-voiceover-duck'
  | 'cinema-score-bed'
  | 'interview-auto-level'
  | 'broadcast-mix-glue';

export type AudioDialogueDuckingPresetId = AudioDialogueDuckingMode;

export interface AudioDialogueDuckingConfig {
  readonly enabled: boolean;
  readonly mode: AudioDialogueDuckingMode;
  /** Maximum music-bed attenuation in dB when dialogue is active (-24..0). */
  readonly duckDepthDb: number;
  /** Sidechain dialogue trigger threshold in dBFS (-48..-6). */
  readonly thresholdDb: number;
  /** Envelope attack time in milliseconds (5..200). */
  readonly attackMs: number;
  /** Envelope release time in milliseconds (50..1500). */
  readonly releaseMs: number;
  /** Hold time before release begins in milliseconds (0..500). */
  readonly holdMs: number;
  /** Gentle dialogue presence gain in dB (-3..6). */
  readonly voicePresenceDb: number;
  /** Parallel dry/wet mix (0..1). */
  readonly mix: number;
}

export interface AudioDialogueDuckingPreset {
  readonly id: AudioDialogueDuckingPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: AudioDialogueDuckingConfig;
}

// 0.9899999 rounds in IEEE-754 Float32 to <= 0.99 (whereas fround(0.99) is 0.9900000095)
const SOFT_CEILING = 0.9899999;
const SOFT_KNEE_START = 0.85;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const DEFAULT_SAMPLE_RATE = 48000;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalizeSampleRate(sampleRate: number): number {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    return DEFAULT_SAMPLE_RATE;
  }
  if (sampleRate < MIN_SAMPLE_RATE) return MIN_SAMPLE_RATE;
  if (sampleRate > MAX_SAMPLE_RATE) return MAX_SAMPLE_RATE;
  return sampleRate;
}

function normalizeMode(mode: unknown): AudioDialogueDuckingMode {
  switch (mode) {
    case 'podcast-voiceover-duck':
    case 'cinema-score-bed':
    case 'interview-auto-level':
    case 'broadcast-mix-glue':
      return mode;
    default:
      return 'podcast-voiceover-duck';
  }
}

function getModeLabel(mode: AudioDialogueDuckingMode): string {
  switch (mode) {
    case 'podcast-voiceover-duck':
      return 'Podcast Voiceover Duck';
    case 'cinema-score-bed':
      return 'Cinema Score Bed';
    case 'interview-auto-level':
      return 'Interview Auto-Level';
    case 'broadcast-mix-glue':
      return 'Broadcast Mix Glue';
  }
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  const safe = Math.max(linear, 1e-6);
  return 20 * Math.log10(safe);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const abs = Math.abs(sample);
  if (abs <= SOFT_KNEE_START) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = SOFT_CEILING - SOFT_KNEE_START;
  const excess = (abs - SOFT_KNEE_START) / headroom;
  const shaped = SOFT_KNEE_START + headroom * Math.tanh(excess);
  const clamped = Math.min(SOFT_CEILING, shaped);
  return sign * clamped;
}

function freezeConfig(config: AudioDialogueDuckingConfig): AudioDialogueDuckingConfig {
  return Object.freeze({
    enabled: Boolean(config.enabled),
    mode: normalizeMode(config.mode),
    duckDepthDb: clampFinite(config.duckDepthDb, 0, -24, 0),
    thresholdDb: clampFinite(config.thresholdDb, -28, -48, -6),
    attackMs: clampFinite(config.attackMs, 15, 5, 200),
    releaseMs: clampFinite(config.releaseMs, 280, 50, 1500),
    holdMs: clampFinite(config.holdMs, 120, 0, 500),
    voicePresenceDb: clampFinite(config.voicePresenceDb, 0, -3, 6),
    mix: clampFinite(config.mix, 0, 0, 1),
  });
}

function freezePreset(preset: AudioDialogueDuckingPreset): AudioDialogueDuckingPreset {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: freezeConfig(preset.config),
  });
}

export const AUDIO_DIALOGUE_DUCKING_PRESETS: readonly AudioDialogueDuckingPreset[] = Object.freeze([
  freezePreset({
    id: 'podcast-voiceover-duck',
    label: 'Podcast Voiceover Duck',
    description:
      'Crisp -12 dB music bed ducking on -28 dB dialogue threshold with 15 ms attack, 280 ms release, 120 ms hold, and +2.0 dB voice presence.',
    config: {
      enabled: true,
      mode: 'podcast-voiceover-duck',
      duckDepthDb: -12,
      thresholdDb: -28,
      attackMs: 15,
      releaseMs: 280,
      holdMs: 120,
      voicePresenceDb: 2.0,
      mix: 1.0,
    },
  }),
  freezePreset({
    id: 'cinema-score-bed',
    label: 'Cinema Score Bed',
    description:
      'Smooth -9 dB film score attenuation on -30 dB dialogue threshold with gentle 35 ms attack, 550 ms release, and 180 ms hold.',
    config: {
      enabled: true,
      mode: 'cinema-score-bed',
      duckDepthDb: -9,
      thresholdDb: -30,
      attackMs: 35,
      releaseMs: 550,
      holdMs: 180,
      voicePresenceDb: 1.0,
      mix: 0.9,
    },
  }),
  freezePreset({
    id: 'interview-auto-level',
    label: 'Interview Auto-Level',
    description:
      'Responsive -14 dB room/bed suppression on -26 dB voice threshold with fast 12 ms attack, 220 ms release, and +2.5 dB vocal presence.',
    config: {
      enabled: true,
      mode: 'interview-auto-level',
      duckDepthDb: -14,
      thresholdDb: -26,
      attackMs: 12,
      releaseMs: 220,
      holdMs: 100,
      voicePresenceDb: 2.5,
      mix: 1.0,
    },
  }),
  freezePreset({
    id: 'broadcast-mix-glue',
    label: 'Broadcast Mix Glue',
    description:
      'Gentle -6 dB broadcast mix bus glue on -24 dB threshold with 25 ms attack, 350 ms release, 80 ms hold, and 85% parallel blend.',
    config: {
      enabled: true,
      mode: 'broadcast-mix-glue',
      duckDepthDb: -6,
      thresholdDb: -24,
      attackMs: 25,
      releaseMs: 350,
      holdMs: 80,
      voicePresenceDb: 1.5,
      mix: 0.85,
    },
  }),
]);

export const AUDIO_DIALOGUE_DUCKING_PRESET_MAP: ReadonlyMap<
  AudioDialogueDuckingPresetId,
  AudioDialogueDuckingPreset
> = new Map(AUDIO_DIALOGUE_DUCKING_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup falling back to the first studio preset
 * for unknown IDs or prototype property names (`__proto__`, `constructor`).
 */
export function getAudioDialogueDuckingPresetById(id: unknown): AudioDialogueDuckingPreset {
  if (typeof id === 'string') {
    const found = AUDIO_DIALOGUE_DUCKING_PRESET_MAP.get(id as AudioDialogueDuckingPresetId);
    if (found) {
      return found;
    }
  }
  return AUDIO_DIALOGUE_DUCKING_PRESETS[0];
}

/**
 * Returns a deeply frozen clean bypass configuration (`enabled: false`, `duckDepthDb: 0`, `mix: 0`).
 */
export function createBypassAudioDialogueDuckingConfig(): AudioDialogueDuckingConfig {
  return freezeConfig({
    enabled: false,
    mode: 'podcast-voiceover-duck',
    duckDepthDb: 0,
    thresholdDb: -28,
    attackMs: 15,
    releaseMs: 280,
    holdMs: 120,
    voicePresenceDb: 0,
    mix: 0,
  });
}

/**
 * Validates mode via typed `switch`, clamps all finite bounds, and deeply freezes the result.
 */
export function normalizeAudioDialogueDuckingConfig(
  input?: Partial<AudioDialogueDuckingConfig> | null,
): AudioDialogueDuckingConfig {
  const base = createBypassAudioDialogueDuckingConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }
  const mode = normalizeMode(input.mode);
  const presetFallback = getAudioDialogueDuckingPresetById(mode).config;
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : base.enabled;
  const duckDepthDb = clampFinite(
    input.duckDepthDb,
    enabled ? presetFallback.duckDepthDb : 0,
    -24,
    0,
  );
  const thresholdDb = clampFinite(input.thresholdDb, presetFallback.thresholdDb, -48, -6);
  const attackMs = clampFinite(input.attackMs, presetFallback.attackMs, 5, 200);
  const releaseMs = clampFinite(input.releaseMs, presetFallback.releaseMs, 50, 1500);
  const holdMs = clampFinite(input.holdMs, presetFallback.holdMs, 0, 500);
  const voicePresenceDb = clampFinite(
    input.voicePresenceDb,
    enabled ? presetFallback.voicePresenceDb : 0,
    -3,
    6,
  );
  const mix = clampFinite(input.mix, enabled ? presetFallback.mix : 0, 0, 1);

  return Object.freeze({
    enabled,
    mode,
    duckDepthDb,
    thresholdDb,
    attackMs,
    releaseMs,
    holdMs,
    voicePresenceDb,
    mix,
  });
}

/**
 * Non-mutating Float32Array sidechain dialogue ducking processor.
 *
 * Tracks the dialogue sidechain RMS envelope with smooth attack/hold/release coefficients,
 * ducks `musicBed` by up to `duckDepthDb` when dialogue exceeds `thresholdDb`,
 * gently boosts dialogue presence (`voicePresenceDb`), sums the ducked bed + dialogue
 * with parallel dry/wet `mix`, and enforces a Float32-safe soft safety ceiling `<= 0.99`.
 *
 * Returns an exact copy of the un-ducked sum (or `musicBed` if `dialogueSidechain` is empty)
 * when bypassed (`!enabled` or `mix <= 0`), and handles empty/mismatched buffers safely.
 */
export function applyAudioDialogueDuckingToSidechainMix(
  musicBed: Float32Array,
  dialogueSidechain: Float32Array,
  sampleRate: number,
  config: Partial<AudioDialogueDuckingConfig>,
): Float32Array {
  const bedLen = musicBed.length;
  const dlgLen = dialogueSidechain.length;
  const outLen = Math.max(bedLen, dlgLen);

  if (outLen === 0) {
    return new Float32Array(0);
  }

  const normalized = normalizeAudioDialogueDuckingConfig(config);

  if (!normalized.enabled || normalized.mix <= 0) {
    if (dlgLen === 0) {
      return new Float32Array(musicBed);
    }
    if (bedLen === 0) {
      return new Float32Array(dialogueSidechain);
    }
    const bypassOut = new Float32Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      const m = i < bedLen ? musicBed[i] : 0;
      const d = i < dlgLen ? dialogueSidechain[i] : 0;
      bypassOut[i] = d === 0 ? m : m + d;
    }
    return bypassOut;
  }

  const sr = normalizeSampleRate(sampleRate);
  const output = new Float32Array(outLen);

  // One-pole RMS detector (~6 ms window) for smooth sidechain level tracking
  const rmsCoeff = 1 - Math.exp(-1 / (0.006 * sr));
  const attackCoeff = 1 - Math.exp(-1 / ((normalized.attackMs / 1000) * sr));
  const releaseCoeff = 1 - Math.exp(-1 / ((normalized.releaseMs / 1000) * sr));
  const holdSamples = Math.round((normalized.holdMs / 1000) * sr);

  // Lightweight 1-pole high-band filter (~1.8 kHz) for gentle vocal presence emphasis
  const presenceCut = Math.exp((-2 * Math.PI * 1800) / sr);
  const presenceDeltaGain = dbToGain(normalized.voicePresenceDb) - 1;
  const mix = normalized.mix;
  const dryMix = 1 - mix;
  const duckDepthDb = normalized.duckDepthDb;
  const thresholdDb = normalized.thresholdDb;

  let rmsSquared = 0;
  let duckEnvelope = 0;
  let holdRemaining = 0;
  let lpPresence = 0;

  for (let i = 0; i < outLen; i += 1) {
    const rawMusic = i < bedLen ? musicBed[i] : 0;
    const rawDialogue = i < dlgLen ? dialogueSidechain[i] : 0;
    const musicSample = Number.isFinite(rawMusic) ? rawMusic : 0;
    const dialogueSample = Number.isFinite(rawDialogue) ? rawDialogue : 0;

    rmsSquared += rmsCoeff * (dialogueSample * dialogueSample - rmsSquared);
    const sidechainRms = Math.sqrt(Math.max(0, rmsSquared));
    const sidechainDb = linearToDb(sidechainRms);

    let targetDuck = 0;
    if (sidechainDb > thresholdDb) {
      const overDb = sidechainDb - thresholdDb;
      // Smoothly ramp from 0.45 at threshold up to 1.0 by +8 dB over threshold
      targetDuck = Math.min(1, 0.45 + (overDb / 8) * 0.55);
      holdRemaining = holdSamples;
    } else if (holdRemaining > 0) {
      holdRemaining -= 1;
      targetDuck = duckEnvelope;
    }

    if (targetDuck > duckEnvelope) {
      duckEnvelope += attackCoeff * (targetDuck - duckEnvelope);
    } else {
      duckEnvelope += releaseCoeff * (targetDuck - duckEnvelope);
    }

    const bedGain = dbToGain(duckDepthDb * duckEnvelope);

    // Subtle vocal presence shelf (emphasizes >1.8 kHz harmonics + gentle broadband blend)
    lpPresence = presenceCut * lpPresence + (1 - presenceCut) * dialogueSample;
    const highBand = dialogueSample - lpPresence;
    const presenceDialogue =
      dialogueSample + presenceDeltaGain * (0.65 * highBand + 0.35 * dialogueSample);

    const wetSample = musicSample * bedGain + presenceDialogue;
    const drySample = musicSample + dialogueSample;
    const blended = drySample * dryMix + wetSample * mix;

    output[i] = softCeilingSample(blended);
  }

  return output;
}

/**
 * Convenience mono auto-leveler wrapper.
 * Treats mid/high vocal band energy as a self-sidechain to gently duck low-band rumble/bed
 * and level spoken dialogue, returning a non-mutated Float32Array with exact bit-identical
 * bypass copy and soft safety ceiling `<= 0.99`.
 */
export function applyAudioDialogueDuckingToMono(
  samples: Float32Array,
  sampleRate: number,
  config: Partial<AudioDialogueDuckingConfig>,
): Float32Array {
  if (samples.length === 0) {
    return new Float32Array(0);
  }

  const normalized = normalizeAudioDialogueDuckingConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return new Float32Array(samples);
  }

  const sr = normalizeSampleRate(sampleRate);
  const len = samples.length;
  const lowBed = new Float32Array(len);
  const voiceBand = new Float32Array(len);

  // Split mono signal at ~280 Hz into low-end bed and mid/high voice-band self-sidechain
  const splitCoeff = Math.exp((-2 * Math.PI * 280) / sr);
  let lp = 0;

  for (let i = 0; i < len; i += 1) {
    const s = Number.isFinite(samples[i]) ? samples[i] : 0;
    lp = splitCoeff * lp + (1 - splitCoeff) * s;
    lowBed[i] = lp;
    voiceBand[i] = s - lp;
  }

  return applyAudioDialogueDuckingToSidechainMix(lowBed, voiceBand, sr, normalized);
}

/**
 * Pure deterministic FFmpeg `sidechaincompress` filtergraph builder.
 * Returns `''` when bypassed (`!enabled` or `mix <= 0`).
 */
export function buildAudioDialogueDuckingFiltergraph(
  config: Partial<AudioDialogueDuckingConfig>,
): string {
  const normalized = normalizeAudioDialogueDuckingConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return '';
  }

  const thresholdLinear = Math.max(0.000976563, Math.min(1, dbToGain(normalized.thresholdDb)));
  // Map duck depth (-24..0 dB) into deterministic sidechaincompress ratio (1.5..12.0)
  const depthAbs = Math.abs(normalized.duckDepthDb);
  const ratio = Number(Math.max(1.5, Math.min(12, 1.5 + (depthAbs / 24) * 10.5)).toFixed(2));
  const attack = Number(normalized.attackMs.toFixed(1));
  const release = Number(normalized.releaseMs.toFixed(1));
  const mix = Number(normalized.mix.toFixed(2));

  const sidechainNode = `sidechaincompress=threshold=${thresholdLinear.toFixed(5)}:ratio=${ratio}:attack=${attack}:release=${release}:makeup=1:level_sc=1:mix=${mix}`;

  if (Math.abs(normalized.voicePresenceDb) >= 0.1) {
    const gain = Number(normalized.voicePresenceDb.toFixed(1));
    return `[0:a][1:a]${sidechainNode}[ducked];[1:a]equalizer=f=2800:t=q:w=1.2:g=${gain}[voice];[ducked][voice]amix=inputs=2:duration=longest:normalize=0`;
  }

  return `[0:a][1:a]${sidechainNode}[ducked];[ducked][1:a]amix=inputs=2:duration=longest:normalize=0`;
}

/**
 * Concise human-readable status readout for the Audio Dialogue Ducking & Mix Glue engine.
 */
export function summarizeAudioDialogueDuckingConfig(
  config: Partial<AudioDialogueDuckingConfig>,
): string {
  const normalized = normalizeAudioDialogueDuckingConfig(config);
  if (!normalized.enabled || normalized.mix <= 0) {
    return 'Bypass (no ducking)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const depthLabel = `${normalized.duckDepthDb.toFixed(1)} dB`;
  const thrLabel = `Thr ${Math.round(normalized.thresholdDb)} dB`;
  const envLabel = `${Math.round(normalized.attackMs)}/${Math.round(normalized.releaseMs)} ms`;
  const mixPct = `${Math.round(normalized.mix * 100)}% mix`;
  return `${modeLabel} · ${depthLabel} · ${thrLabel} · ${envLabel} · ${mixPct}`;
}

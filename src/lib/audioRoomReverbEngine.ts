/**
 * Pure, zero-dependency, deeply frozen Audio Studio Room Reverb, Early Reflections & Ambience Space Engine.
 *
 * Capabilities:
 * - 4 switch-validated acoustic spaces:
 *   - `vocal-booth-tight`: Compact vocal/foley booth with dense short early reflections and warm damped decay
 *   - `studio-plate`: Classic smooth metallic studio plate diffusion with balanced stereo spread
 *   - `concert-hall`: Spacious orchestral hall with lush long tail and wide early reflection cluster
 *   - `dialogue-room-match`: Natural ADR & podcast room ambience tailored for matching dry studio cuts
 * - Clamped controls:
 *   - `decaySeconds` (`0.15..6.0 s`)
 *   - `preDelayMs` (`0..120 ms`)
 *   - `dampingPercent` (`0..100%`, one-pole low-pass high-frequency tail damping)
 *   - `earlyReflectionsPercent` (`0..100%`, 6-tap deterministic early-reflection cluster)
 *   - `stereoWidthPercent` (`0..150%`, M/S wet stereo field width)
 *   - `mix` (`0..100%`, parallel wet/dry blend)
 *   - `ceilingLinear` (`0.5..0.99`, Float32-safe soft safety ceiling strictly `<= 0.99`)
 * - Classic Schroeder / Freeverb-style 4-parallel-comb + 2-series-all-pass diffuser network with
 *   prime-offset stereo tap decorrelation and pre-delay ring buffer — 100% pure deterministic
 *   typed-array math (`Float32Array`), zero `Math.random()`, zero WebAudio dependency.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Preset lookup uses `ReadonlyMap` (`AUDIO_ROOM_REVERB_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input and PCM sample is validated via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and results
 *   are deeply frozen via `Object.freeze`.
 */

export type AudioRoomReverbSpace =
  | 'vocal-booth-tight'
  | 'studio-plate'
  | 'concert-hall'
  | 'dialogue-room-match';

export type AudioRoomReverbPresetId =
  | 'podcast-room-match'
  | 'warm-vocal-plate'
  | 'cinematic-hall'
  | 'tight-foley-booth';

export interface AudioRoomReverbConfig {
  readonly enabled: boolean;
  /** Acoustic space topology validated via `switch`. */
  readonly space: AudioRoomReverbSpace;
  /** Reverb RT60 decay time in seconds (`0.15..6.0`). */
  readonly decaySeconds: number;
  /** Pre-delay before early reflections and reverb tail in milliseconds (`0..120`). */
  readonly preDelayMs: number;
  /** High-frequency tail damping (`0..100%`). */
  readonly dampingPercent: number;
  /** Early-reflection tap cluster level (`0..100%`). */
  readonly earlyReflectionsPercent: number;
  /** Wet stereo width (`0..150%`, 0 = mono reverb, 100 = natural stereo, 150 = wide). */
  readonly stereoWidthPercent: number;
  /** Parallel wet/dry blend (`0..100%`). */
  readonly mix: number;
  /** Soft safety ceiling in linear amplitude (`0.5..0.99`, strictly `<= 0.99`). */
  readonly ceilingLinear: number;
}

export interface AudioRoomReverbPreset {
  readonly id: AudioRoomReverbPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioRoomReverbConfig>;
}

export interface AudioRoomReverbAnalysis {
  /** Effective configured RT60 decay estimate in seconds (`0..6.0`). */
  readonly rt60EstimateSeconds: number;
  /** Estimated wet reverb energy percentage relative to output energy (`0..100`). */
  readonly wetEnergyRatioPct: number;
  /** Measured RMS level of the late tail region in dBFS (`-96..0`). */
  readonly tailRmsDbfs: number;
  /** Input peak linear amplitude (`0..inf` finite). */
  readonly peakBefore: number;
  /** Output peak linear amplitude (`<= 0.99` when processed). */
  readonly peakAfter: number;
  readonly rmsBeforeDbfs: number;
  readonly rmsAfterDbfs: number;
  /** Stereo decorrelation index (`0..1`; `0` for mono/bypassed identical channels). */
  readonly stereoDecorrelation: number;
  readonly statusText: string;
}

export interface AudioRoomReverbMonoResult {
  readonly output: Float32Array;
  readonly analysis: Readonly<AudioRoomReverbAnalysis>;
}

export interface AudioRoomReverbStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly analysis: Readonly<AudioRoomReverbAnalysis>;
}

export const AUDIO_ROOM_REVERB_MIN_DECAY_S = 0.15;
export const AUDIO_ROOM_REVERB_MAX_DECAY_S = 6.0;
export const AUDIO_ROOM_REVERB_MIN_PREDELAY_MS = 0;
export const AUDIO_ROOM_REVERB_MAX_PREDELAY_MS = 120;
export const AUDIO_ROOM_REVERB_MIN_DAMPING_PCT = 0;
export const AUDIO_ROOM_REVERB_MAX_DAMPING_PCT = 100;
export const AUDIO_ROOM_REVERB_MIN_EARLY_REFLECTIONS_PCT = 0;
export const AUDIO_ROOM_REVERB_MAX_EARLY_REFLECTIONS_PCT = 100;
export const AUDIO_ROOM_REVERB_MIN_STEREO_WIDTH_PCT = 0;
export const AUDIO_ROOM_REVERB_MAX_STEREO_WIDTH_PCT = 150;
export const AUDIO_ROOM_REVERB_MIN_MIX = 0;
export const AUDIO_ROOM_REVERB_MAX_MIX = 100;
export const AUDIO_ROOM_REVERB_MIN_CEILING_LINEAR = 0.5;
export const AUDIO_ROOM_REVERB_MAX_CEILING_LINEAR = 0.99;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DBFS = -96;
const EPSILON = 1e-6;
// Float32-safe ceiling so Float32Array storage never rounds above 0.99 (Math.fround(0.99) > 0.99)
const FLOAT32_SAFE_MAX_CEILING = 0.9899999;

// Base comb & all-pass delay lengths in samples at 44.1 kHz (classic Freeverb / Schroeder primes)
const BASE_COMB_TUNINGS_44K = [1116, 1188, 1277, 1356] as const;
const BASE_ALLPASS_TUNINGS_44K = [556, 441] as const;
const STEREO_SPREAD_SAMPLES_44K = 23;

// Deterministic 6-tap early reflection pattern in milliseconds + relative gains
const EARLY_TAP_MS_L = [4.3, 8.7, 13.1, 18.4, 24.9, 31.7] as const;
const EARLY_TAP_MS_R = [5.1, 9.8, 14.6, 20.2, 27.1, 34.3] as const;
const EARLY_TAP_GAINS = [0.78, -0.62, 0.51, -0.42, 0.33, -0.25] as const;

interface SpaceAcousticProfile {
  readonly sizeScale: number;
  readonly earlyScale: number;
  readonly dampingBias: number;
  readonly allpassFeedback: number;
  readonly wetTrim: number;
}

interface CombFilterState {
  readonly buffer: Float32Array;
  readonly length: number;
  index: number;
  filterStore: number;
  readonly feedback: number;
  readonly damp1: number;
  readonly damp2: number;
}

interface AllpassFilterState {
  readonly buffer: Float32Array;
  readonly length: number;
  index: number;
  readonly feedback: number;
}

interface ChannelReverbNetwork {
  readonly preDelayBuffer: Float32Array;
  readonly preDelayLength: number;
  preDelayIndex: number;
  readonly erBuffer: Float32Array;
  readonly erLength: number;
  erIndex: number;
  readonly erOffsets: Int32Array;
  readonly combs: ReadonlyArray<CombFilterState>;
  readonly allpasses: ReadonlyArray<AllpassFilterState>;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return Object.is(value, -0) ? 0 : value;
}

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function normalizeSampleRate(sampleRate: number): number {
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate)) {
    return 48000;
  }
  if (sampleRate < MIN_SAMPLE_RATE) return MIN_SAMPLE_RATE;
  if (sampleRate > MAX_SAMPLE_RATE) return MAX_SAMPLE_RATE;
  return sampleRate;
}

function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= EPSILON) {
    return MIN_DBFS;
  }
  const db = 20 * Math.log10(linear);
  return Math.max(MIN_DBFS, roundTo(db, 1));
}

function normalizeSpace(
  space: unknown,
  fallback: AudioRoomReverbSpace,
): AudioRoomReverbSpace {
  switch (space) {
    case 'vocal-booth-tight':
    case 'studio-plate':
    case 'concert-hall':
    case 'dialogue-room-match':
      return space;
    default:
      return fallback;
  }
}

function formatSpaceLabel(space: AudioRoomReverbSpace): string {
  switch (space) {
    case 'vocal-booth-tight':
      return 'Vocal Booth Tight';
    case 'studio-plate':
      return 'Studio Plate';
    case 'concert-hall':
      return 'Concert Hall';
    case 'dialogue-room-match':
      return 'Dialogue Room Match';
  }
}

function getSpaceAcousticProfile(space: AudioRoomReverbSpace): SpaceAcousticProfile {
  switch (space) {
    case 'vocal-booth-tight':
      return {
        sizeScale: 0.62,
        earlyScale: 0.58,
        dampingBias: 0.14,
        allpassFeedback: 0.45,
        wetTrim: 0.85,
      };
    case 'studio-plate':
      return {
        sizeScale: 0.96,
        earlyScale: 0.78,
        dampingBias: -0.08,
        allpassFeedback: 0.56,
        wetTrim: 0.94,
      };
    case 'concert-hall':
      return {
        sizeScale: 1.38,
        earlyScale: 1.28,
        dampingBias: 0.04,
        allpassFeedback: 0.52,
        wetTrim: 0.96,
      };
    case 'dialogue-room-match':
      return {
        sizeScale: 0.76,
        earlyScale: 0.72,
        dampingBias: 0.1,
        allpassFeedback: 0.48,
        wetTrim: 0.88,
      };
  }
}

function applySoftSafetyCeiling(sample: number, ceilingLinear: number): number {
  if (!Number.isFinite(sample)) return 0;
  const safeCeiling = Math.min(
    FLOAT32_SAFE_MAX_CEILING,
    Math.max(AUDIO_ROOM_REVERB_MIN_CEILING_LINEAR, ceilingLinear),
  );
  const knee = safeCeiling * 0.91;
  const absVal = Math.abs(sample);
  let y = sample;
  if (absVal > knee) {
    const headroom = Math.max(1e-4, safeCeiling - knee);
    const limited = knee + headroom * Math.tanh((absVal - knee) / headroom);
    y = sample < 0 ? -limited : limited;
  }
  if (y > safeCeiling) y = safeCeiling;
  else if (y < -safeCeiling) y = -safeCeiling;
  return Object.is(y, -0) ? 0 : y;
}

function computeBufferStats(
  buffer: Float32Array,
  len: number,
): { peak: number; rms: number; rmsDbfs: number } {
  if (len <= 0) {
    return { peak: 0, rms: 0, rmsDbfs: MIN_DBFS };
  }
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const s = sanitizeSample(buffer[i]);
    const a = Math.abs(s);
    if (a > peak) peak = a;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / len);
  return {
    peak: roundTo(peak, 4),
    rms: roundTo(rms, 4),
    rmsDbfs: linearToDbfs(rms),
  };
}

function createChannelNetwork(
  sampleRate: number,
  cfg: Readonly<AudioRoomReverbConfig>,
  stereoOffset44k: number,
  earlyTapMs: readonly number[],
): ChannelReverbNetwork {
  const profile = getSpaceAcousticProfile(cfg.space);
  const srRatio = sampleRate / 44100;

  const preDelaySamples = Math.max(1, Math.round((cfg.preDelayMs / 1000) * sampleRate));
  const preDelayBuffer = new Float32Array(preDelaySamples);

  const erOffsets = new Int32Array(earlyTapMs.length);
  let maxErOffset = 1;
  for (let i = 0; i < earlyTapMs.length; i += 1) {
    const tapSamples = Math.max(
      1,
      Math.round(((earlyTapMs[i] * profile.earlyScale) / 1000) * sampleRate),
    );
    erOffsets[i] = tapSamples;
    if (tapSamples > maxErOffset) maxErOffset = tapSamples;
  }
  const erLength = maxErOffset + 2;
  const erBuffer = new Float32Array(erLength);

  const effectiveDamp = Math.max(
    0.04,
    Math.min(0.88, (cfg.dampingPercent / 100) * 0.72 + profile.dampingBias),
  );
  const damp1 = effectiveDamp;
  const damp2 = 1 - effectiveDamp;

  const combs: CombFilterState[] = [];
  for (let i = 0; i < BASE_COMB_TUNINGS_44K.length; i += 1) {
    const length = Math.max(
      16,
      Math.round((BASE_COMB_TUNINGS_44K[i] * profile.sizeScale + stereoOffset44k) * srRatio),
    );
    const delaySec = length / sampleRate;
    // RT60 calibration: g = 10^(-3 * delaySec / decaySeconds), strictly bounded < 0.985 for stability
    const rawFeedback = Math.pow(10, (-3 * delaySec) / Math.max(0.15, cfg.decaySeconds));
    const feedback = Math.max(0.18, Math.min(0.982, rawFeedback));
    combs.push({
      buffer: new Float32Array(length),
      length,
      index: 0,
      filterStore: 0,
      feedback,
      damp1,
      damp2,
    });
  }

  const allpasses: AllpassFilterState[] = [];
  for (let i = 0; i < BASE_ALLPASS_TUNINGS_44K.length; i += 1) {
    const length = Math.max(
      12,
      Math.round((BASE_ALLPASS_TUNINGS_44K[i] * profile.sizeScale + stereoOffset44k) * srRatio),
    );
    allpasses.push({
      buffer: new Float32Array(length),
      length,
      index: 0,
      feedback: profile.allpassFeedback,
    });
  }

  return {
    preDelayBuffer,
    preDelayLength: preDelaySamples,
    preDelayIndex: 0,
    erBuffer,
    erLength,
    erIndex: 0,
    erOffsets,
    combs,
    allpasses,
  };
}

function stepChannelNetwork(
  inputSample: number,
  net: ChannelReverbNetwork,
  earlyGain: number,
  wetTrim: number,
): number {
  // 1. Pre-delay ring buffer
  let delayed = inputSample;
  if (net.preDelayLength > 1) {
    delayed = net.preDelayBuffer[net.preDelayIndex];
    net.preDelayBuffer[net.preDelayIndex] = inputSample;
    net.preDelayIndex = (net.preDelayIndex + 1) % net.preDelayLength;
  }

  // 2. Early-reflection 6-tap cluster
  net.erBuffer[net.erIndex] = delayed;
  let erSum = 0;
  if (earlyGain > 0) {
    for (let t = 0; t < net.erOffsets.length; t += 1) {
      let readIdx = net.erIndex - net.erOffsets[t];
      if (readIdx < 0) readIdx += net.erLength;
      erSum += net.erBuffer[readIdx] * EARLY_TAP_GAINS[t];
    }
    erSum *= earlyGain * 0.34;
  }
  net.erIndex = (net.erIndex + 1) % net.erLength;

  // 3. Parallel damped feedback comb bank
  const combInput = delayed * 0.28 + erSum * 0.22;
  let combSum = 0;
  for (let c = 0; c < net.combs.length; c += 1) {
    const comb = net.combs[c];
    const out = comb.buffer[comb.index];
    comb.filterStore = out * comb.damp2 + comb.filterStore * comb.damp1;
    const nextVal = combInput + comb.filterStore * comb.feedback;
    comb.buffer[comb.index] = Number.isFinite(nextVal) ? nextVal : 0;
    comb.index = (comb.index + 1) % comb.length;
    combSum += out;
  }

  // 4. Series Schroeder all-pass diffusers
  let diffused = combSum * 0.42;
  for (let a = 0; a < net.allpasses.length; a += 1) {
    const ap = net.allpasses[a];
    const bufOut = ap.buffer[ap.index];
    const out = -diffused + bufOut;
    const nextVal = diffused + bufOut * ap.feedback;
    ap.buffer[ap.index] = Number.isFinite(nextVal) ? nextVal : 0;
    ap.index = (ap.index + 1) % ap.length;
    diffused = out;
  }

  const wet = (erSum + diffused * 0.82) * wetTrim;
  return Number.isFinite(wet) ? wet : 0;
}

const DEFAULT_ACTIVE_CONFIG: Readonly<AudioRoomReverbConfig> = Object.freeze({
  enabled: true,
  space: 'dialogue-room-match',
  decaySeconds: 0.45,
  preDelayMs: 8,
  dampingPercent: 62,
  earlyReflectionsPercent: 58,
  stereoWidthPercent: 85,
  mix: 18,
  ceilingLinear: 0.98,
});

const BYPASS_CONFIG: Readonly<AudioRoomReverbConfig> = Object.freeze({
  enabled: false,
  space: 'dialogue-room-match',
  decaySeconds: 0.45,
  preDelayMs: 0,
  dampingPercent: 50,
  earlyReflectionsPercent: 0,
  stereoWidthPercent: 100,
  mix: 0,
  ceilingLinear: 0.98,
});

export function createBypassAudioRoomReverbConfig(): Readonly<AudioRoomReverbConfig> {
  return Object.freeze({ ...BYPASS_CONFIG });
}

export function normalizeAudioRoomReverbConfig(
  input?: Partial<AudioRoomReverbConfig> | null,
): Readonly<AudioRoomReverbConfig> {
  if (!input || typeof input !== 'object') {
    return Object.freeze({ ...DEFAULT_ACTIVE_CONFIG });
  }
  return Object.freeze({
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_ACTIVE_CONFIG.enabled,
    space: normalizeSpace(input.space, DEFAULT_ACTIVE_CONFIG.space),
    decaySeconds: roundTo(
      clampFinite(
        input.decaySeconds,
        AUDIO_ROOM_REVERB_MIN_DECAY_S,
        AUDIO_ROOM_REVERB_MAX_DECAY_S,
        DEFAULT_ACTIVE_CONFIG.decaySeconds,
      ),
      2,
    ),
    preDelayMs: roundTo(
      clampFinite(
        input.preDelayMs,
        AUDIO_ROOM_REVERB_MIN_PREDELAY_MS,
        AUDIO_ROOM_REVERB_MAX_PREDELAY_MS,
        DEFAULT_ACTIVE_CONFIG.preDelayMs,
      ),
      0,
    ),
    dampingPercent: roundTo(
      clampFinite(
        input.dampingPercent,
        AUDIO_ROOM_REVERB_MIN_DAMPING_PCT,
        AUDIO_ROOM_REVERB_MAX_DAMPING_PCT,
        DEFAULT_ACTIVE_CONFIG.dampingPercent,
      ),
      0,
    ),
    earlyReflectionsPercent: roundTo(
      clampFinite(
        input.earlyReflectionsPercent,
        AUDIO_ROOM_REVERB_MIN_EARLY_REFLECTIONS_PCT,
        AUDIO_ROOM_REVERB_MAX_EARLY_REFLECTIONS_PCT,
        DEFAULT_ACTIVE_CONFIG.earlyReflectionsPercent,
      ),
      0,
    ),
    stereoWidthPercent: roundTo(
      clampFinite(
        input.stereoWidthPercent,
        AUDIO_ROOM_REVERB_MIN_STEREO_WIDTH_PCT,
        AUDIO_ROOM_REVERB_MAX_STEREO_WIDTH_PCT,
        DEFAULT_ACTIVE_CONFIG.stereoWidthPercent,
      ),
      0,
    ),
    mix: roundTo(
      clampFinite(
        input.mix,
        AUDIO_ROOM_REVERB_MIN_MIX,
        AUDIO_ROOM_REVERB_MAX_MIX,
        DEFAULT_ACTIVE_CONFIG.mix,
      ),
      0,
    ),
    ceilingLinear: roundTo(
      clampFinite(
        input.ceilingLinear,
        AUDIO_ROOM_REVERB_MIN_CEILING_LINEAR,
        AUDIO_ROOM_REVERB_MAX_CEILING_LINEAR,
        DEFAULT_ACTIVE_CONFIG.ceilingLinear,
      ),
      3,
    ),
  });
}

function freezePreset(
  preset: AudioRoomReverbPreset,
): Readonly<AudioRoomReverbPreset> {
  return Object.freeze({
    ...preset,
    config: normalizeAudioRoomReverbConfig(preset.config),
  });
}

export const AUDIO_ROOM_REVERB_PRESETS: ReadonlyArray<
  Readonly<AudioRoomReverbPreset>
> = Object.freeze([
  freezePreset({
    id: 'podcast-room-match',
    label: 'Podcast Room Match',
    description:
      'Natural 0.45s ADR & podcast room ambience with 8 ms pre-delay and 62% HF damping to blend dry studio cuts seamlessly',
    config: {
      enabled: true,
      space: 'dialogue-room-match',
      decaySeconds: 0.45,
      preDelayMs: 8,
      dampingPercent: 62,
      earlyReflectionsPercent: 58,
      stereoWidthPercent: 85,
      mix: 18,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'warm-vocal-plate',
    label: 'Warm Vocal Plate',
    description:
      'Lush 1.65s studio plate reverb with 22 ms pre-delay so lead vocals stay crisp up front while blooming in stereo',
    config: {
      enabled: true,
      space: 'studio-plate',
      decaySeconds: 1.65,
      preDelayMs: 22,
      dampingPercent: 44,
      earlyReflectionsPercent: 48,
      stereoWidthPercent: 115,
      mix: 28,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'cinematic-hall',
    label: 'Cinematic Hall',
    description:
      'Expansive 3.40s orchestral concert hall with 42 ms pre-delay, rich early reflections, and 135% stereo width for film scores',
    config: {
      enabled: true,
      space: 'concert-hall',
      decaySeconds: 3.4,
      preDelayMs: 42,
      dampingPercent: 38,
      earlyReflectionsPercent: 68,
      stereoWidthPercent: 135,
      mix: 36,
      ceilingLinear: 0.98,
    },
  }),
  freezePreset({
    id: 'tight-foley-booth',
    label: 'Tight Foley Booth',
    description:
      'Compact 0.35s vocal & foley booth with 4 ms pre-delay and 72% warm damping for realistic close-mic sound design',
    config: {
      enabled: true,
      space: 'vocal-booth-tight',
      decaySeconds: 0.35,
      preDelayMs: 4,
      dampingPercent: 72,
      earlyReflectionsPercent: 64,
      stereoWidthPercent: 95,
      mix: 22,
      ceilingLinear: 0.98,
    },
  }),
]);

export const AUDIO_ROOM_REVERB_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioRoomReverbPreset>
> = new Map<string, Readonly<AudioRoomReverbPreset>>(
  AUDIO_ROOM_REVERB_PRESETS.map((preset) => [preset.id, preset]),
);

const DEFAULT_PRESET: Readonly<AudioRoomReverbPreset> = AUDIO_ROOM_REVERB_PRESETS[0];

/** Prototype-safe preset lookup by ID via `ReadonlyMap`. */
export function getAudioRoomReverbPresetById(
  id: unknown,
): Readonly<AudioRoomReverbPreset> {
  if (typeof id !== 'string') {
    return DEFAULT_PRESET;
  }
  return AUDIO_ROOM_REVERB_PRESET_MAP.get(id) ?? DEFAULT_PRESET;
}

export function summarizeAudioRoomReverbConfig(
  config: Partial<AudioRoomReverbConfig> | null | undefined,
): string {
  const cfg = normalizeAudioRoomReverbConfig(config);
  if (!cfg.enabled || cfg.mix <= 0) {
    return 'Room Reverb · Bypass (0% mix)';
  }
  const spaceLabel = formatSpaceLabel(cfg.space);
  return `Room Reverb · ${spaceLabel} · Decay ${cfg.decaySeconds.toFixed(2)}s · Pre ${Math.round(cfg.preDelayMs)} ms · Damp ${Math.round(cfg.dampingPercent)}% · ER ${Math.round(cfg.earlyReflectionsPercent)}% · Width ${Math.round(cfg.stereoWidthPercent)}% · Mix ${Math.round(cfg.mix)}%`;
}

/**
 * Pure deterministic analysis comparing dry input and processed reverb output buffers.
 */
export function analyzeRoomReverbImpact(
  input: Float32Array,
  output: Float32Array,
  sampleRate: number,
  config?: Partial<AudioRoomReverbConfig> | null,
  stereoDecorrelation = 0,
): Readonly<AudioRoomReverbAnalysis> {
  const cfg = normalizeAudioRoomReverbConfig(config);
  const _sr = normalizeSampleRate(sampleRate);
  const inLen = input instanceof Float32Array ? input.length : 0;
  const outLen = output instanceof Float32Array ? output.length : 0;
  const len = Math.min(inLen, outLen);

  if (len <= 0 || _sr <= 0) {
    return Object.freeze({
      rt60EstimateSeconds: 0,
      wetEnergyRatioPct: 0,
      tailRmsDbfs: MIN_DBFS,
      peakBefore: 0,
      peakAfter: 0,
      rmsBeforeDbfs: MIN_DBFS,
      rmsAfterDbfs: MIN_DBFS,
      stereoDecorrelation: 0,
      statusText: 'Empty buffer (0 samples)',
    });
  }

  const beforeStats = computeBufferStats(input, len);
  const afterStats = computeBufferStats(output, len);

  if (!cfg.enabled || cfg.mix <= 0) {
    return Object.freeze({
      rt60EstimateSeconds: 0,
      wetEnergyRatioPct: 0,
      tailRmsDbfs: afterStats.rmsDbfs,
      peakBefore: beforeStats.peak,
      peakAfter: afterStats.peak,
      rmsBeforeDbfs: beforeStats.rmsDbfs,
      rmsAfterDbfs: afterStats.rmsDbfs,
      stereoDecorrelation: 0,
      statusText: 'Bypass (0% mix)',
    });
  }

  let diffSumSq = 0;
  let outSumSq = 0;
  const tailStart = Math.floor(len * 0.5);
  let tailSumSq = 0;
  const tailCount = Math.max(1, len - tailStart);

  for (let i = 0; i < len; i += 1) {
    const dry = sanitizeSample(input[i]);
    const wetOut = sanitizeSample(output[i]);
    const diff = wetOut - dry;
    diffSumSq += diff * diff;
    outSumSq += wetOut * wetOut;
    if (i >= tailStart) {
      tailSumSq += wetOut * wetOut;
    }
  }

  const wetEnergyRatioPct = roundTo(
    clampFinite(
      outSumSq > EPSILON ? (Math.sqrt(diffSumSq / len) / (Math.sqrt(outSumSq / len) + EPSILON)) * 100 : 0,
      0,
      100,
      0,
    ),
    1,
  );
  const tailRms = Math.sqrt(tailSumSq / tailCount);
  const tailRmsDbfs = linearToDbfs(tailRms);
  const safeDecorrelation = roundTo(clampFinite(stereoDecorrelation, 0, 1, 0), 3);
  const rt60EstimateSeconds = cfg.decaySeconds;

  const statusText = `RT60 ${rt60EstimateSeconds.toFixed(2)}s · Wet ${wetEnergyRatioPct.toFixed(1)}% · Tail ${tailRmsDbfs.toFixed(1)} dBFS · Out Peak ${afterStats.peak.toFixed(2)}`;

  return Object.freeze({
    rt60EstimateSeconds,
    wetEnergyRatioPct,
    tailRmsDbfs,
    peakBefore: beforeStats.peak,
    peakAfter: afterStats.peak,
    rmsBeforeDbfs: beforeStats.rmsDbfs,
    rmsAfterDbfs: afterStats.rmsDbfs,
    stereoDecorrelation: safeDecorrelation,
    statusText,
  });
}

/**
 * Pure, non-mutating mono `Float32Array` room reverb processor with deterministic analysis summary.
 * Safe for empty buffers, NaN/Infinity samples, and hostile config parameters.
 */
export function processMonoBufferRoomReverb(
  input: Float32Array,
  sampleRate: number,
  config?: Partial<AudioRoomReverbConfig> | null,
): Readonly<AudioRoomReverbMonoResult> {
  const cfg = normalizeAudioRoomReverbConfig(config);
  const sr = normalizeSampleRate(sampleRate);
  const len = input instanceof Float32Array ? input.length : 0;

  if (len <= 0) {
    return Object.freeze({
      output: new Float32Array(0),
      analysis: analyzeRoomReverbImpact(new Float32Array(0), new Float32Array(0), sr, cfg, 0),
    });
  }

  const out = new Float32Array(len);

  if (!cfg.enabled || cfg.mix <= 0) {
    for (let i = 0; i < len; i += 1) {
      out[i] = sanitizeSample(input[i]);
    }
    return Object.freeze({
      output: out,
      analysis: analyzeRoomReverbImpact(input, out, sr, cfg, 0),
    });
  }

  const profile = getSpaceAcousticProfile(cfg.space);
  const network = createChannelNetwork(sr, cfg, 0, EARLY_TAP_MS_L);
  const earlyGain = cfg.earlyReflectionsPercent / 100;
  const wetRatio = cfg.mix / 100;
  const dryRatio = 1 - wetRatio * 0.55;

  for (let i = 0; i < len; i += 1) {
    const dry = sanitizeSample(input[i]);
    const wet = stepChannelNetwork(dry, network, earlyGain, profile.wetTrim);
    const blended = dry * dryRatio + wet * wetRatio;
    out[i] = applySoftSafetyCeiling(blended, cfg.ceilingLinear);
  }

  return Object.freeze({
    output: out,
    analysis: analyzeRoomReverbImpact(input, out, sr, cfg, 0),
  });
}

/**
 * Pure, non-mutating stereo `Float32Array` room reverb processor with prime-offset L/R tap decorrelation
 * and M/S stereo width scaling (`0..150%`).
 */
export function processStereoBuffersRoomReverb(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioRoomReverbConfig> | null,
): Readonly<AudioRoomReverbStereoResult> {
  const cfg = normalizeAudioRoomReverbConfig(config);
  const sr = normalizeSampleRate(sampleRate);
  const leftLen = left instanceof Float32Array ? left.length : 0;
  const rightLen = right instanceof Float32Array ? right.length : 0;
  const len = Math.min(leftLen, rightLen);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      analysis: analyzeRoomReverbImpact(new Float32Array(0), new Float32Array(0), sr, cfg, 0),
    });
  }

  const outL = new Float32Array(len);
  const outR = new Float32Array(len);

  if (!cfg.enabled || cfg.mix <= 0) {
    for (let i = 0; i < len; i += 1) {
      outL[i] = sanitizeSample(left[i]);
      outR[i] = sanitizeSample(right[i]);
    }
    return Object.freeze({
      left: outL,
      right: outR,
      analysis: analyzeRoomReverbImpact(left.subarray(0, len), outL, sr, cfg, 0),
    });
  }

  const profile = getSpaceAcousticProfile(cfg.space);
  const netL = createChannelNetwork(sr, cfg, 0, EARLY_TAP_MS_L);
  const netR = createChannelNetwork(sr, cfg, STEREO_SPREAD_SAMPLES_44K, EARLY_TAP_MS_R);

  const earlyGain = cfg.earlyReflectionsPercent / 100;
  const wetRatio = cfg.mix / 100;
  const dryRatio = 1 - wetRatio * 0.55;
  const widthScale = cfg.stereoWidthPercent / 100;

  let wetDot = 0;
  let wetSqL = 0;
  let wetSqR = 0;

  for (let i = 0; i < len; i += 1) {
    const dryL = sanitizeSample(left[i]);
    const dryR = sanitizeSample(right[i]);

    // Gentle cross-feed into acoustic space for natural stereo room bloom
    const feedL = dryL * 0.82 + dryR * 0.18;
    const feedR = dryR * 0.82 + dryL * 0.18;

    const rawWetL = stepChannelNetwork(feedL, netL, earlyGain, profile.wetTrim);
    const rawWetR = stepChannelNetwork(feedR, netR, earlyGain, profile.wetTrim);

    // M/S stereo width shaping on wet reverb return
    const wetMid = (rawWetL + rawWetR) * 0.5;
    const wetSide = (rawWetL - rawWetR) * 0.5 * widthScale;
    const shapedWetL = wetMid + wetSide;
    const shapedWetR = wetMid - wetSide;

    wetDot += shapedWetL * shapedWetR;
    wetSqL += shapedWetL * shapedWetL;
    wetSqR += shapedWetR * shapedWetR;

    const blendedL = dryL * dryRatio + shapedWetL * wetRatio;
    const blendedR = dryR * dryRatio + shapedWetR * wetRatio;

    outL[i] = applySoftSafetyCeiling(blendedL, cfg.ceilingLinear);
    outR[i] = applySoftSafetyCeiling(blendedR, cfg.ceilingLinear);
  }

  const corrDenom = Math.sqrt(wetSqL * wetSqR);
  const wetCorrelation = corrDenom > EPSILON ? clampFinite(wetDot / corrDenom, -1, 1, 1) : 1;
  const stereoDecorrelation = roundTo(clampFinite((1 - wetCorrelation) * 0.5, 0, 1, 0), 3);

  // Compute combined stereo analysis using interleaved/mono-summed views
  const monoIn = new Float32Array(len);
  const monoOut = new Float32Array(len);
  let peakBefore = 0;
  let peakAfter = 0;
  for (let i = 0; i < len; i += 1) {
    const sl = sanitizeSample(left[i]);
    const srS = sanitizeSample(right[i]);
    monoIn[i] = (sl + srS) * 0.5;
    monoOut[i] = (outL[i] + outR[i]) * 0.5;
    const pIn = Math.max(Math.abs(sl), Math.abs(srS));
    const pOut = Math.max(Math.abs(outL[i]), Math.abs(outR[i]));
    if (pIn > peakBefore) peakBefore = pIn;
    if (pOut > peakAfter) peakAfter = pOut;
  }

  const baseAnalysis = analyzeRoomReverbImpact(monoIn, monoOut, sr, cfg, stereoDecorrelation);
  const analysis: Readonly<AudioRoomReverbAnalysis> = Object.freeze({
    ...baseAnalysis,
    peakBefore: roundTo(peakBefore, 4),
    peakAfter: roundTo(peakAfter, 4),
    stereoDecorrelation,
    statusText: `RT60 ${baseAnalysis.rt60EstimateSeconds.toFixed(2)}s · Wet ${baseAnalysis.wetEnergyRatioPct.toFixed(1)}% · Decor ${stereoDecorrelation.toFixed(2)} · Out Peak ${roundTo(peakAfter, 4).toFixed(2)}`,
  });

  return Object.freeze({
    left: outL,
    right: outR,
    analysis,
  });
}

/**
 * Pro-NLE Phase 91 — Pure Zero-Dependency Audio Bitcrusher, Sample-Rate Reducer &
 * Lo-Fi Vinyl Crackle Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deterministic integer Mulberry32 PRNG (zero Math.random()) for vinyl crackle & tape hiss
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup (returns null for unknown/prototype keys)
 * - switch-validated operating modes, zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical non-mutating bypass when enabled === false or mix === 0
 * - Strict Float32 safety: NaN/Infinity sanitization and soft-knee ceiling (<= 0.99)
 */

export type AudioLofiBitcrusherMode =
  | 'retro-8bit-crush'
  | 'lofi-vinyl-warmth'
  | 'telephone-bandpass'
  | 'tape-hiss-dust';

export type AudioLofiBitcrusherPresetId =
  | 'classic-12bit-sampler'
  | 'vinyl-dust-crackle'
  | 'am-radio-voice'
  | 'subtle-lofi-hiss';

export interface AudioLofiBitcrusherConfig {
  readonly enabled: boolean;
  readonly mode: AudioLofiBitcrusherMode;
  /** Quantization bit depth (4..16 bits). */
  readonly bitDepth: number;
  /** Sample-and-hold decimation factor (1..16×). */
  readonly downsampleFactor: number;
  /** Deterministic vinyl dust & crackle impulse intensity (0..100%). */
  readonly crackleAmount: number;
  /** Deterministic analog tape hiss floor intensity (0..100%). */
  readonly hissAmount: number;
  /** One-pole lowpass / upper bandpass cutoff frequency in Hz (1200..18000). */
  readonly toneLowpassHz: number;
  /** Dry/wet parallel mix percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioLofiBitcrusherPreset {
  readonly id: AudioLofiBitcrusherPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioLofiBitcrusherConfig>;
}

export interface AudioLofiBitcrusherTelemetry {
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly outputPeakDbfs: number;
  readonly effectiveSampleRateHz: number;
  readonly quantizationLevels: number;
  readonly quantizationNoiseFloorDb: number;
  readonly crackleImpulseCount: number;
  readonly peakHeadroomDb: number;
  readonly ceilingSafe: boolean;
  readonly bypassed: boolean;
}

export interface AudioLofiBitcrusherStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly config: Readonly<AudioLofiBitcrusherConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioLofiBitcrusherTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_BIT_DEPTH = 4;
const MAX_BIT_DEPTH = 16;
const MIN_DOWNSAMPLE = 1;
const MAX_DOWNSAMPLE = 16;
const MIN_CRACKLE = 0;
const MAX_CRACKLE = 100;
const MIN_HISS = 0;
const MAX_HISS = 100;
const MIN_TONE_LOWPASS_HZ = 1200;
const MAX_TONE_LOWPASS_HZ = 18000;
const MIN_MIX = 0;
const MAX_MIX = 100;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const TELEPHONE_HIGHPASS_HZ = 340;

export const DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG: Readonly<AudioLofiBitcrusherConfig> =
  Object.freeze({
    enabled: false,
    mode: 'retro-8bit-crush',
    bitDepth: 12,
    downsampleFactor: 1,
    crackleAmount: 0,
    hissAmount: 0,
    toneLowpassHz: 12000,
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

/**
 * Pure deterministic Mulberry32 integer PRNG returning values in [0, 1).
 * Zero Math.random() usage for 100% repeatable render and test parity.
 */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getModeSeedSalt(mode: AudioLofiBitcrusherMode): number {
  switch (mode) {
    case 'retro-8bit-crush':
      return 0x1a2b3c4d;
    case 'lofi-vinyl-warmth':
      return 0x2b3c4d5e;
    case 'telephone-bandpass':
      return 0x3c4d5e6f;
    case 'tape-hiss-dust':
      return 0x4d5e6f70;
  }
}

function computeDeterministicSeed(
  config: Readonly<AudioLofiBitcrusherConfig>,
  channelOffset: number,
  frameCount: number,
): number {
  let h = (0x9e3779b9 ^ getModeSeedSalt(config.mode)) >>> 0;
  h = Math.imul(h ^ (config.bitDepth & 0xff), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (config.downsampleFactor & 0xff), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (config.crackleAmount & 0xff), 0x27d4eb2f) >>> 0;
  h = Math.imul(h ^ (config.hissAmount & 0xff), 0x165667b1) >>> 0;
  h = Math.imul(h ^ (config.toneLowpassHz & 0xffff), 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (channelOffset & 0xff), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (frameCount & 0xffffff), 0xc2b2ae35) >>> 0;
  return h >>> 0;
}

export function normalizeAudioLofiBitcrusherMode(mode: unknown): AudioLofiBitcrusherMode {
  switch (mode) {
    case 'retro-8bit-crush':
    case 'lofi-vinyl-warmth':
    case 'telephone-bandpass':
    case 'tape-hiss-dust':
      return mode;
    default:
      return DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.mode;
  }
}

export function getAudioLofiBitcrusherModeLabel(mode: AudioLofiBitcrusherMode): string {
  switch (mode) {
    case 'retro-8bit-crush':
      return 'Retro 8-Bit Crush';
    case 'lofi-vinyl-warmth':
      return 'Lo-Fi Vinyl Warmth';
    case 'telephone-bandpass':
      return 'Telephone Bandpass';
    case 'tape-hiss-dust':
      return 'Tape Hiss & Dust';
  }
}

export function sanitizeAudioLofiBitcrusherConfig(
  input?: Partial<AudioLofiBitcrusherConfig> | null,
): Readonly<AudioLofiBitcrusherConfig> {
  const raw = input ?? DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG;
  return Object.freeze({
    enabled: Boolean(raw.enabled),
    mode: normalizeAudioLofiBitcrusherMode(raw.mode),
    bitDepth: Math.round(
      clampFinite(
        raw.bitDepth,
        DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.bitDepth,
        MIN_BIT_DEPTH,
        MAX_BIT_DEPTH,
      ),
    ),
    downsampleFactor: Math.round(
      clampFinite(
        raw.downsampleFactor,
        DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.downsampleFactor,
        MIN_DOWNSAMPLE,
        MAX_DOWNSAMPLE,
      ),
    ),
    crackleAmount: Math.round(
      clampFinite(
        raw.crackleAmount,
        DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.crackleAmount,
        MIN_CRACKLE,
        MAX_CRACKLE,
      ),
    ),
    hissAmount: Math.round(
      clampFinite(
        raw.hissAmount,
        DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.hissAmount,
        MIN_HISS,
        MAX_HISS,
      ),
    ),
    toneLowpassHz: Math.round(
      clampFinite(
        raw.toneLowpassHz,
        DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.toneLowpassHz,
        MIN_TONE_LOWPASS_HZ,
        MAX_TONE_LOWPASS_HZ,
      ),
    ),
    mix: Math.round(
      clampFinite(raw.mix, DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.mix, MIN_MIX, MAX_MIX),
    ),
  });
}

export function createBypassAudioLofiBitcrusherConfig(): Readonly<AudioLofiBitcrusherConfig> {
  return DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG;
}

export const AUDIO_LOFI_BITCRUSHER_PRESETS: readonly AudioLofiBitcrusherPreset[] = Object.freeze([
  Object.freeze({
    id: 'classic-12bit-sampler' as const,
    label: 'Classic 12-Bit Sampler',
    description:
      'Punchy 12-bit hardware sampler grit with 3× sample-and-hold aliasing and warm 9.5 kHz roll-off.',
    config: sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      mode: 'retro-8bit-crush',
      bitDepth: 12,
      downsampleFactor: 3,
      crackleAmount: 8,
      hissAmount: 12,
      toneLowpassHz: 9500,
      mix: 70,
    }),
  }),
  Object.freeze({
    id: 'vinyl-dust-crackle' as const,
    label: 'Vinyl Dust & Crackle',
    description:
      'Warm 14-bit lo-fi vinyl coloration with deterministic dust pops, gentle hiss, and 6.2 kHz tone.',
    config: sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      mode: 'lofi-vinyl-warmth',
      bitDepth: 14,
      downsampleFactor: 2,
      crackleAmount: 48,
      hissAmount: 24,
      toneLowpassHz: 6200,
      mix: 65,
    }),
  }),
  Object.freeze({
    id: 'am-radio-voice' as const,
    label: 'AM Radio Voice',
    description:
      'Narrow 340 Hz–2.8 kHz telephone/AM radio bandpass with 8-bit crunch and vintage broadcast static.',
    config: sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      mode: 'telephone-bandpass',
      bitDepth: 8,
      downsampleFactor: 5,
      crackleAmount: 20,
      hissAmount: 32,
      toneLowpassHz: 2800,
      mix: 85,
    }),
  }),
  Object.freeze({
    id: 'subtle-lofi-hiss' as const,
    label: 'Subtle Lo-Fi Hiss',
    description:
      'Delicate analog cassette hiss floor and soft 11.5 kHz high-frequency taming for chill beats and vlogs.',
    config: sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      mode: 'tape-hiss-dust',
      bitDepth: 15,
      downsampleFactor: 1,
      crackleAmount: 14,
      hissAmount: 36,
      toneLowpassHz: 11500,
      mix: 45,
    }),
  }),
]);

export const AUDIO_LOFI_BITCRUSHER_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioLofiBitcrusherPreset>
> = new Map(AUDIO_LOFI_BITCRUSHER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioLofiBitcrusherPresetById(
  id: string | null | undefined,
): Readonly<AudioLofiBitcrusherPreset> | null {
  if (typeof id !== 'string' || id.length === 0) return null;
  return AUDIO_LOFI_BITCRUSHER_PRESET_MAP.get(id) ?? null;
}

function isBypassedConfig(config: Readonly<AudioLofiBitcrusherConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

function computeStereoStats(
  left: Float32Array,
  right: Float32Array,
  frameCount: number,
): { rms: number; peak: number } {
  if (frameCount <= 0) return { rms: 0, peak: 0 };
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    sumSq += l * l + r * r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }
  const rms = Math.sqrt(sumSq / (2 * frameCount));
  return { rms, peak };
}

function computeOnePoleLowpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.min(cutoffHz, sampleRate * 0.45);
  const rc = 1 / (2 * Math.PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return dt / (rc + dt);
}

function computeOnePoleHighpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.min(cutoffHz, sampleRate * 0.45);
  const rc = 1 / (2 * Math.PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return rc / (rc + dt);
}

function quantizeSample(sample: number, levels: number): number {
  const halfLevels = levels * 0.5;
  return Math.round(sample * halfLevels) / halfLevels;
}

function processSingleChannel(
  input: Float32Array,
  frameCount: number,
  sampleRate: number,
  config: Readonly<AudioLofiBitcrusherConfig>,
  channelOffset: number,
): { output: Float32Array; crackleCount: number } {
  const output = new Float32Array(frameCount);
  const rng = createMulberry32(computeDeterministicSeed(config, channelOffset, frameCount));

  const levels = Math.pow(2, config.bitDepth);
  const holdStep = Math.max(1, config.downsampleFactor);
  const wetMix = config.mix / 100;
  const dryMix = 1 - wetMix;

  const lpAlpha = computeOnePoleLowpassAlpha(config.toneLowpassHz, sampleRate);
  const useBandpass = config.mode === 'telephone-bandpass';
  const hpAlpha = computeOnePoleHighpassAlpha(
    useBandpass ? TELEPHONE_HIGHPASS_HZ : 65,
    sampleRate,
  );
  const applySubtleHp = useBandpass || config.mode === 'lofi-vinyl-warmth';

  // Crackle impulse probability & amplitude calibrated for natural vinyl dust
  const crackleNorm = config.crackleAmount / 100;
  const crackleProb =
    crackleNorm > 0
      ? (0.00025 + crackleNorm * 0.0022) * (config.mode === 'lofi-vinyl-warmth' ? 1.25 : 1.0)
      : 0;
  const crackleGain = crackleNorm * (config.mode === 'lofi-vinyl-warmth' ? 0.24 : 0.16);

  // Hiss floor amplitude calibrated for analog tape hiss
  const hissNorm = config.hissAmount / 100;
  const hissGain =
    hissNorm *
    (config.mode === 'tape-hiss-dust'
      ? 0.032
      : config.mode === 'telephone-bandpass'
        ? 0.024
        : 0.018);

  // Mode-specific warmth drive
  const saturationDrive =
    config.mode === 'lofi-vinyl-warmth'
      ? 1.18
      : config.mode === 'telephone-bandpass'
        ? 1.35
        : config.mode === 'tape-hiss-dust'
          ? 1.08
          : 1.0;

  let heldSample = 0;
  let lpState = 0;
  let hpState = 0;
  let prevHpIn = 0;
  let hissFilterState = 0;
  let crackleDecay = 0;
  let crackleCount = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const rawIn = Number.isFinite(input[i]) ? input[i] : 0;

    // 1. Sample-and-hold decimation + uniform bit-depth quantization
    if (i % holdStep === 0) {
      const driven =
        saturationDrive > 1 ? Math.tanh(rawIn * saturationDrive) / Math.tanh(saturationDrive) : rawIn;
      heldSample = quantizeSample(driven, levels);
    }

    // 2. Deterministic vinyl crackle impulse & short exponential decay
    let crackleSample = 0;
    if (crackleProb > 0) {
      const r1 = rng();
      if (r1 < crackleProb) {
        const polarity = rng() < 0.5 ? -1 : 1;
        const burst = (0.35 + rng() * 0.65) * crackleGain;
        crackleDecay = polarity * burst;
        crackleCount += 1;
      }
      crackleSample = crackleDecay;
      crackleDecay *= 0.68;
      if (Math.abs(crackleDecay) < 1e-6) crackleDecay = 0;
    }

    // 3. Deterministic analog tape hiss (mildly shaped pink-ish noise)
    let hissSample = 0;
    if (hissGain > 0) {
      const white = rng() * 2 - 1;
      hissFilterState = 0.65 * hissFilterState + 0.35 * white;
      hissSample = (0.6 * hissFilterState + 0.4 * white) * hissGain;
    }

    // 4. Mode-appropriate tone shaping (one-pole lowpass + optional highpass)
    let wet = heldSample + crackleSample + hissSample;
    lpState = lpState + lpAlpha * (wet - lpState);
    wet = lpState;

    if (applySubtleHp) {
      hpState = hpAlpha * (hpState + wet - prevHpIn);
      prevHpIn = wet;
      wet = hpState;
    }

    // 5. Dry/wet mix + Float32 soft ceiling (<= 0.99)
    const mixed = rawIn * dryMix + wet * wetMix;
    output[i] = softLimitSample(mixed);
  }

  return { output, crackleCount };
}

function buildTelemetry(
  inLeft: Float32Array,
  inRight: Float32Array,
  outLeft: Float32Array,
  outRight: Float32Array,
  sampleRate: number,
  config: Readonly<AudioLofiBitcrusherConfig>,
  bypassed: boolean,
  crackleImpulseCount: number,
): Readonly<AudioLofiBitcrusherTelemetry> {
  const frameCount = Math.min(inLeft.length, inRight.length, outLeft.length, outRight.length);
  const inStats = computeStereoStats(inLeft, inRight, frameCount);
  const outStats = computeStereoStats(outLeft, outRight, frameCount);

  const outputPeakDbfs = roundTo(linearToDb(outStats.peak), 2);
  const effectiveSampleRateHz = bypassed
    ? Math.round(sampleRate)
    : Math.round(sampleRate / config.downsampleFactor);
  const quantizationLevels = bypassed ? 65536 : Math.round(Math.pow(2, config.bitDepth));
  // Theoretical uniform quantization SNR ≈ 6.02 * N + 1.76 dB
  const quantizationNoiseFloorDb = bypassed
    ? -98.08
    : roundTo(-(6.02 * config.bitDepth + 1.76), 2);

  return Object.freeze({
    inputRmsDbfs: roundTo(linearToDb(inStats.rms), 2),
    outputRmsDbfs: roundTo(linearToDb(outStats.rms), 2),
    outputPeakDbfs,
    effectiveSampleRateHz,
    quantizationLevels,
    quantizationNoiseFloorDb,
    crackleImpulseCount: bypassed ? 0 : crackleImpulseCount,
    peakHeadroomDb: roundTo(Math.max(0, -outputPeakDbfs), 2),
    ceilingSafe: outStats.peak <= 0.99 + 1e-6,
    bypassed,
  });
}

export function processAudioLofiBitcrusherStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioLofiBitcrusherConfig> | null,
): Readonly<AudioLofiBitcrusherStereoResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioLofiBitcrusherConfig(inputConfig);
  const bypassed = isBypassedConfig(config);
  const frameCount = Math.min(left.length, right.length);

  if (bypassed) {
    const copiedLeft = new Float32Array(left);
    const copiedRight = new Float32Array(right);
    const telemetry = buildTelemetry(
      left,
      right,
      copiedLeft,
      copiedRight,
      safeSampleRate,
      config,
      true,
      0,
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

  const leftProcessed = processSingleChannel(left, frameCount, safeSampleRate, config, 0);
  const rightProcessed = processSingleChannel(right, frameCount, safeSampleRate, config, 1);
  const totalCrackles = leftProcessed.crackleCount + rightProcessed.crackleCount;

  const telemetry = buildTelemetry(
    left,
    right,
    leftProcessed.output,
    rightProcessed.output,
    safeSampleRate,
    config,
    false,
    totalCrackles,
  );

  return Object.freeze({
    left: leftProcessed.output,
    right: rightProcessed.output,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function analyzeAudioLofiBitcrusherTelemetry(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  inputConfig?: Partial<AudioLofiBitcrusherConfig> | null,
): Readonly<AudioLofiBitcrusherTelemetry> {
  const result = processAudioLofiBitcrusherStereo(left, right, sampleRate, inputConfig);
  return result.telemetry;
}

export function buildAudioLofiBitcrusherFiltergraph(
  inputConfig?: Partial<AudioLofiBitcrusherConfig> | null,
): string {
  const config = sanitizeAudioLofiBitcrusherConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const mixNorm = roundTo(config.mix / 100, 2);
  const bits = config.bitDepth;
  const samples = config.downsampleFactor;
  const stages: string[] = [
    `acrusher=bits=${bits}:mode=lin:samples=${samples}:mix=${mixNorm}`,
  ];

  if (config.mode === 'telephone-bandpass') {
    stages.push(`highpass=f=${TELEPHONE_HIGHPASS_HZ}:p=1`);
  } else if (config.mode === 'lofi-vinyl-warmth') {
    stages.push('highpass=f=65:p=1');
  }

  stages.push(`lowpass=f=${config.toneLowpassHz}:p=1`);
  stages.push('alimiter=limit=0.99:level=false');
  return stages.join(',');
}

export function summarizeAudioLofiBitcrusherConfig(
  inputConfig?: Partial<AudioLofiBitcrusherConfig> | null,
): string {
  const config = sanitizeAudioLofiBitcrusherConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry bitcrusher/lo-fi)';
  }
  const modeLabel = getAudioLofiBitcrusherModeLabel(config.mode);
  return `${modeLabel} · ${config.bitDepth}-bit · ${config.downsampleFactor}× SR · Crackle ${config.crackleAmount}% · Hiss ${config.hissAmount}% · LP ${config.toneLowpassHz} Hz · Mix ${config.mix}%`;
}

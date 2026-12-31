/**
 * Pro-NLE Phase 87 — Pure Zero-Dependency Audio Stereo Delay, Ping-Pong Echo &
 * Tape Feedback Engine.
 *
 * Security & Quality guarantees:
 * - Zero external dependencies, deterministic planar Float32Array stereo DSP
 * - Deeply frozen constants, presets & telemetry (Object.freeze)
 * - Prototype-safe ReadonlyMap preset lookup & switch-validated modes
 * - Zero dynamic plain-object bracket indexing, zero regexes
 * - Exact bit-identical bypass when enabled === false or mix === 0
 * - Float32-safe soft ceiling (<= 0.99) with strict Number.isFinite clamping
 */

export type AudioStereoTapeDelayMode =
  | 'stereo-dual-delay'
  | 'ping-pong-echo'
  | 'vintage-tape-echo'
  | 'slapback-dialogue-double';

export type AudioStereoTapeDelayPresetId =
  | 'slapback-vocal-booth'
  | 'wide-ping-pong-echo'
  | 'warm-tape-space-echo'
  | 'cinematic-dub-trails';

export interface AudioStereoTapeDelayConfig {
  readonly enabled: boolean;
  readonly mode: AudioStereoTapeDelayMode;
  /** Left channel delay time in milliseconds (10..1200). */
  readonly leftDelayMs: number;
  /** Right channel delay time in milliseconds (10..1200). */
  readonly rightDelayMs: number;
  /** Feedback regeneration percentage (0..85). */
  readonly feedback: number;
  /** Feedback high-cut (low-pass) damping frequency in Hz (1000..16000). */
  readonly highCutHz: number;
  /** Feedback low-cut (high-pass) clarity frequency in Hz (40..800). */
  readonly lowCutHz: number;
  /** Vintage tape wow/flutter modulation depth percentage (0..100). */
  readonly tapeFlutter: number;
  /** Mid/Side wet stereo spread percentage (0..100; 0=mono wet, 50=unity, 100=wide). */
  readonly stereoSpread: number;
  /** Dry/wet parallel mix percentage (0..100). 0 = bit-identical bypass. */
  readonly mix: number;
}

export interface AudioStereoTapeDelayPreset {
  readonly id: AudioStereoTapeDelayPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioStereoTapeDelayConfig>;
}

export interface AudioStereoTapeDelayTelemetry {
  readonly wetDryRmsDeltaDb: number;
  readonly estimatedTailDecayMs: number;
  readonly stereoWidthDelta: number;
  readonly peakCeilingHeadroomDb: number;
  readonly activeModeSummary: string;
  readonly bypassed: boolean;
}

export interface AudioStereoTapeDelayResult {
  readonly channels: ReadonlyArray<Float32Array>;
  readonly sampleRate: number;
  readonly config: Readonly<AudioStereoTapeDelayConfig>;
  readonly bypassed: boolean;
  readonly telemetry: Readonly<AudioStereoTapeDelayTelemetry>;
}

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const MIN_DELAY_MS = 10;
const MAX_DELAY_MS = 1200;
const MIN_FEEDBACK = 0;
const MAX_FEEDBACK = 85;
const MIN_HIGH_CUT_HZ = 1000;
const MAX_HIGH_CUT_HZ = 16000;
const MIN_LOW_CUT_HZ = 40;
const MAX_LOW_CUT_HZ = 800;
const MIN_DB = -96;
const DB_EPSILON = 1e-6;
const SOFT_CEILING = 0.98999995;
const SOFT_KNEE_START = 0.92;
const MAX_FLUTTER_MS = 3.2;

export const DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG: Readonly<AudioStereoTapeDelayConfig> =
  Object.freeze({
    enabled: false,
    mode: 'stereo-dual-delay',
    leftDelayMs: 260,
    rightDelayMs: 390,
    feedback: 35,
    highCutHz: 6500,
    lowCutHz: 180,
    tapeFlutter: 0,
    stereoSpread: 70,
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

export function normalizeAudioStereoTapeDelayMode(mode: unknown): AudioStereoTapeDelayMode {
  switch (mode) {
    case 'stereo-dual-delay':
    case 'ping-pong-echo':
    case 'vintage-tape-echo':
    case 'slapback-dialogue-double':
      return mode;
    default:
      return DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.mode;
  }
}

export function getAudioStereoTapeDelayModeLabel(mode: AudioStereoTapeDelayMode): string {
  switch (mode) {
    case 'stereo-dual-delay':
      return 'Stereo Dual Delay';
    case 'ping-pong-echo':
      return 'Ping-Pong Echo';
    case 'vintage-tape-echo':
      return 'Vintage Tape Echo';
    case 'slapback-dialogue-double':
      return 'Slapback Dialogue Double';
  }
}

export function sanitizeAudioStereoTapeDelayConfig(
  input?: Partial<AudioStereoTapeDelayConfig> | null,
): Readonly<AudioStereoTapeDelayConfig> {
  const raw = input ?? DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG;
  return Object.freeze({
    enabled: Boolean(raw.enabled),
    mode: normalizeAudioStereoTapeDelayMode(raw.mode),
    leftDelayMs: Math.round(
      clampFinite(
        raw.leftDelayMs,
        DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.leftDelayMs,
        MIN_DELAY_MS,
        MAX_DELAY_MS,
      ),
    ),
    rightDelayMs: Math.round(
      clampFinite(
        raw.rightDelayMs,
        DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.rightDelayMs,
        MIN_DELAY_MS,
        MAX_DELAY_MS,
      ),
    ),
    feedback: Math.round(
      clampFinite(
        raw.feedback,
        DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.feedback,
        MIN_FEEDBACK,
        MAX_FEEDBACK,
      ),
    ),
    highCutHz: Math.round(
      clampFinite(
        raw.highCutHz,
        DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.highCutHz,
        MIN_HIGH_CUT_HZ,
        MAX_HIGH_CUT_HZ,
      ),
    ),
    lowCutHz: Math.round(
      clampFinite(
        raw.lowCutHz,
        DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.lowCutHz,
        MIN_LOW_CUT_HZ,
        MAX_LOW_CUT_HZ,
      ),
    ),
    tapeFlutter: Math.round(
      clampFinite(raw.tapeFlutter, DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.tapeFlutter, 0, 100),
    ),
    stereoSpread: Math.round(
      clampFinite(raw.stereoSpread, DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.stereoSpread, 0, 100),
    ),
    mix: Math.round(clampFinite(raw.mix, DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG.mix, 0, 100)),
  });
}

export function createBypassAudioStereoTapeDelayConfig(): Readonly<AudioStereoTapeDelayConfig> {
  return DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG;
}

export const AUDIO_STEREO_TAPE_DELAY_PRESETS: readonly AudioStereoTapeDelayPreset[] = Object.freeze([
  Object.freeze({
    id: 'slapback-vocal-booth' as const,
    label: 'Slapback Vocal Booth',
    description: 'Tight 85/105 ms vocal doubling with low feedback and clean high-pass damping.',
    config: sanitizeAudioStereoTapeDelayConfig({
      enabled: true,
      mode: 'slapback-dialogue-double',
      leftDelayMs: 85,
      rightDelayMs: 105,
      feedback: 14,
      highCutHz: 5200,
      lowCutHz: 220,
      tapeFlutter: 8,
      stereoSpread: 45,
      mix: 26,
    }),
  }),
  Object.freeze({
    id: 'wide-ping-pong-echo' as const,
    label: 'Wide Ping-Pong Echo',
    description: 'Alternating cross-channel 280/420 ms stereo bounce with wide mid/side spread.',
    config: sanitizeAudioStereoTapeDelayConfig({
      enabled: true,
      mode: 'ping-pong-echo',
      leftDelayMs: 280,
      rightDelayMs: 420,
      feedback: 42,
      highCutHz: 6800,
      lowCutHz: 180,
      tapeFlutter: 12,
      stereoSpread: 88,
      mix: 38,
    }),
  }),
  Object.freeze({
    id: 'warm-tape-space-echo' as const,
    label: 'Warm Tape Space Echo',
    description: 'Analog magnetic tape repeats with gentle wow/flutter modulation and dark 3.4 kHz damping.',
    config: sanitizeAudioStereoTapeDelayConfig({
      enabled: true,
      mode: 'vintage-tape-echo',
      leftDelayMs: 340,
      rightDelayMs: 365,
      feedback: 54,
      highCutHz: 3400,
      lowCutHz: 240,
      tapeFlutter: 62,
      stereoSpread: 68,
      mix: 44,
    }),
  }),
  Object.freeze({
    id: 'cinematic-dub-trails' as const,
    label: 'Cinematic Dub Trails',
    description: 'Long 520/760 ms atmospheric stereo trails with deep feedback and warm low-pass roll-off.',
    config: sanitizeAudioStereoTapeDelayConfig({
      enabled: true,
      mode: 'stereo-dual-delay',
      leftDelayMs: 520,
      rightDelayMs: 760,
      feedback: 68,
      highCutHz: 2600,
      lowCutHz: 280,
      tapeFlutter: 36,
      stereoSpread: 92,
      mix: 52,
    }),
  }),
]);

export const AUDIO_STEREO_TAPE_DELAY_PRESET_MAP: ReadonlyMap<string, AudioStereoTapeDelayPreset> =
  new Map<string, AudioStereoTapeDelayPreset>(
    AUDIO_STEREO_TAPE_DELAY_PRESETS.map((preset) => [preset.id, preset]),
  );

export function getAudioStereoTapeDelayPresetById(
  id: string,
): AudioStereoTapeDelayPreset | undefined {
  if (typeof id !== 'string') return undefined;
  return AUDIO_STEREO_TAPE_DELAY_PRESET_MAP.get(id);
}

function isBypassedConfig(config: Readonly<AudioStereoTapeDelayConfig>): boolean {
  return !config.enabled || config.mix <= 0;
}

function effectiveFeedbackGain(config: Readonly<AudioStereoTapeDelayConfig>): number {
  const base = config.feedback / 100;
  if (config.mode === 'slapback-dialogue-double') {
    return Math.min(base, 0.25);
  }
  return base;
}

function computeOnePoleLowpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.min(Math.max(cutoffHz, 20), sampleRate * 0.45);
  const rc = 1 / (2 * Math.PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return dt / (rc + dt);
}

function computeOnePoleHighpassAlpha(cutoffHz: number, sampleRate: number): number {
  const clampedCutoff = Math.min(Math.max(cutoffHz, 10), sampleRate * 0.45);
  const rc = 1 / (2 * Math.PI * clampedCutoff);
  const dt = 1 / sampleRate;
  return rc / (rc + dt);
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

function measureChannelRms(channels: ReadonlyArray<Float32Array>): number {
  let sumSq = 0;
  let totalSamples = 0;
  for (let ch = 0; ch < channels.length; ch += 1) {
    const buf = channels[ch];
    for (let i = 0; i < buf.length; i += 1) {
      const s = Number.isFinite(buf[i]) ? buf[i] : 0;
      sumSq += s * s;
      totalSamples += 1;
    }
  }
  if (totalSamples === 0) return 0;
  return Math.sqrt(sumSq / totalSamples);
}

function measurePeakLinear(channels: ReadonlyArray<Float32Array>): number {
  let peak = 0;
  for (let ch = 0; ch < channels.length; ch += 1) {
    const buf = channels[ch];
    for (let i = 0; i < buf.length; i += 1) {
      const s = Number.isFinite(buf[i]) ? Math.abs(buf[i]) : 0;
      if (s > peak) peak = s;
    }
  }
  return peak;
}

function measureStereoWidthRatio(channels: ReadonlyArray<Float32Array>): number {
  if (channels.length < 2) return 0;
  const left = channels[0];
  const right = channels[1];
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

export function estimateTailDecayMs(config: Readonly<AudioStereoTapeDelayConfig>): number {
  if (isBypassedConfig(config)) return 0;
  const fb = effectiveFeedbackGain(config);
  const meanDelayMs = 0.5 * (config.leftDelayMs + config.rightDelayMs);
  if (fb <= 0.001) return Math.round(meanDelayMs);
  const decayDbPerTap = 20 * Math.log10(fb);
  if (!Number.isFinite(decayDbPerTap) || decayDbPerTap >= -0.01) return 30000;
  const tapsForRt60 = -60 / decayDbPerTap;
  return Math.round(Math.min(30000, Math.max(meanDelayMs, tapsForRt60 * meanDelayMs)));
}

export function analyzeAudioStereoTapeDelayTelemetry(
  dryChannels: ReadonlyArray<Float32Array>,
  wetChannels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  inputConfig?: Partial<AudioStereoTapeDelayConfig> | null,
): Readonly<AudioStereoTapeDelayTelemetry> {
  // Validate sample rate for consistency even though telemetry is primarily buffer/config-derived
  sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioStereoTapeDelayConfig(inputConfig);
  const bypassed = isBypassedConfig(config);

  const dryRms = measureChannelRms(dryChannels);
  const wetRms = measureChannelRms(wetChannels);
  const wetDryRmsDeltaDb = bypassed
    ? 0
    : roundTo(linearToDb(wetRms) - linearToDb(dryRms), 2);

  const dryWidth = measureStereoWidthRatio(dryChannels);
  const wetWidth = measureStereoWidthRatio(wetChannels);
  const stereoWidthDelta = bypassed ? 0 : roundTo(wetWidth - dryWidth, 4);

  const peakLinear = measurePeakLinear(wetChannels);
  const peakDbfs = linearToDb(peakLinear);
  const peakCeilingHeadroomDb = roundTo(Math.max(0, -peakDbfs), 2);

  const estimatedTailDecayMs = estimateTailDecayMs(config);
  const activeModeSummary = bypassed
    ? 'Bypassed'
    : `${getAudioStereoTapeDelayModeLabel(config.mode)} (${config.leftDelayMs}/${config.rightDelayMs} ms, FB ${config.feedback}%)`;

  return Object.freeze({
    wetDryRmsDeltaDb,
    estimatedTailDecayMs,
    stereoWidthDelta,
    peakCeilingHeadroomDb,
    activeModeSummary,
    bypassed,
  });
}

export function processAudioStereoTapeDelay(
  channels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  inputConfig?: Partial<AudioStereoTapeDelayConfig> | null,
): Readonly<AudioStereoTapeDelayResult> {
  const safeSampleRate = sanitizeSampleRate(sampleRate);
  const config = sanitizeAudioStereoTapeDelayConfig(inputConfig);
  const bypassed = isBypassedConfig(config);

  if (channels.length === 0) {
    const emptyChannels: ReadonlyArray<Float32Array> = Object.freeze([]);
    return Object.freeze({
      channels: emptyChannels,
      sampleRate: safeSampleRate,
      config,
      bypassed: true,
      telemetry: analyzeAudioStereoTapeDelayTelemetry(emptyChannels, emptyChannels, safeSampleRate, {
        ...config,
        enabled: false,
      }),
    });
  }

  // Exact bit-identical non-mutating copy on bypass
  if (bypassed) {
    const copied = Object.freeze(channels.map((ch) => new Float32Array(ch)));
    return Object.freeze({
      channels: copied,
      sampleRate: safeSampleRate,
      config,
      bypassed: true,
      telemetry: analyzeAudioStereoTapeDelayTelemetry(channels, copied, safeSampleRate, config),
    });
  }

  const isMonoInput = channels.length === 1;
  const dryLeft = channels[0];
  const dryRight = isMonoInput ? channels[0] : channels[1];
  const frameCount = Math.min(dryLeft.length, dryRight.length);

  const outLeft = new Float32Array(dryLeft.length);
  const outRight = isMonoInput ? null : new Float32Array(dryRight.length);

  const leftDelaySamples = (config.leftDelayMs / 1000) * safeSampleRate;
  const rightDelaySamples = (config.rightDelayMs / 1000) * safeSampleRate;

  const effectiveFlutterNorm =
    config.mode === 'vintage-tape-echo'
      ? Math.max(0.25, config.tapeFlutter / 100)
      : config.tapeFlutter / 100;
  const flutterDepthSamples = (MAX_FLUTTER_MS / 1000) * safeSampleRate * effectiveFlutterNorm;
  const maxDelaySamples = Math.ceil(
    Math.max(leftDelaySamples, rightDelaySamples) + flutterDepthSamples + 8,
  );
  const bufferSize = Math.max(64, maxDelaySamples + 16);

  const delayBufL = new Float32Array(bufferSize);
  const delayBufR = new Float32Array(bufferSize);

  const fbGain = effectiveFeedbackGain(config);
  const lpAlpha = computeOnePoleLowpassAlpha(config.highCutHz, safeSampleRate);
  const hpAlpha = computeOnePoleHighpassAlpha(config.lowCutHz, safeSampleRate);
  const wetGain = config.mix / 100;
  const dryGain = 1 - wetGain * 0.5;
  const sideScale = config.stereoSpread / 50; // 0 => mono wet, 1 => unity, 2 => widened

  const lfoIncL = (2 * Math.PI * 0.65) / safeSampleRate;
  const lfoIncR = (2 * Math.PI * 0.82) / safeSampleRate;

  let writeIdx = 0;
  let lpStateL = 0;
  let lpStateR = 0;
  let hpStateL = 0;
  let hpStateR = 0;
  let hpPrevInL = 0;
  let hpPrevInR = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const inL = Number.isFinite(dryLeft[i]) ? dryLeft[i] : 0;
    const inR = Number.isFinite(dryRight[i]) ? dryRight[i] : 0;

    let modL = 0;
    let modR = 0;
    if (flutterDepthSamples > 0) {
      modL = Math.sin(i * lfoIncL) * flutterDepthSamples;
      modR = Math.sin(i * lfoIncR + 1.1) * flutterDepthSamples;
    }

    const delayedL = readFractionalDelay(delayBufL, writeIdx, leftDelaySamples + modL);
    const delayedR = readFractionalDelay(delayBufR, writeIdx, rightDelaySamples + modR);

    // One-pole lowpass (high-cut) then one-pole highpass (low-cut) in feedback loop
    lpStateL += lpAlpha * (delayedL - lpStateL);
    lpStateR += lpAlpha * (delayedR - lpStateR);

    hpStateL = hpAlpha * (hpStateL + lpStateL - hpPrevInL);
    hpPrevInL = lpStateL;

    hpStateR = hpAlpha * (hpStateR + lpStateR - hpPrevInR);
    hpPrevInR = lpStateR;

    let filteredL = hpStateL;
    let filteredR = hpStateR;

    if (config.mode === 'vintage-tape-echo') {
      // Gentle magnetic tape soft saturation in feedback loop
      filteredL = Math.tanh(filteredL * 1.18) / 1.18;
      filteredR = Math.tanh(filteredR * 1.18) / 1.18;
    }

    let nextWriteL: number;
    let nextWriteR: number;
    if (config.mode === 'ping-pong-echo') {
      // Inject mono-summed excitation into Left tap and bounce cross-channel L <-> R
      const monoIn = 0.5 * (inL + inR);
      nextWriteL = monoIn + filteredR * fbGain;
      nextWriteR = filteredL * fbGain;
    } else {
      nextWriteL = inL + filteredL * fbGain;
      nextWriteR = inR + filteredR * fbGain;
    }

    delayBufL[writeIdx] = softLimitSample(nextWriteL);
    delayBufR[writeIdx] = softLimitSample(nextWriteR);

    // Mid/Side stereo spread shaping on wet signal
    const wetMid = 0.5 * (filteredL + filteredR);
    const wetSide = 0.5 * (filteredL - filteredR) * sideScale;
    const shapedWetL = wetMid + wetSide;
    const shapedWetR = wetMid - wetSide;

    if (isMonoInput) {
      const monoWet = 0.5 * (shapedWetL + shapedWetR);
      outLeft[i] = softLimitSample(inL * dryGain + monoWet * wetGain);
    } else {
      outLeft[i] = softLimitSample(inL * dryGain + shapedWetL * wetGain);
      if (outRight) {
        outRight[i] = softLimitSample(inR * dryGain + shapedWetR * wetGain);
      }
    }

    writeIdx += 1;
    if (writeIdx >= bufferSize) writeIdx = 0;
  }

  const outputChannels: Float32Array[] = isMonoInput
    ? [outLeft]
    : [outLeft, outRight as Float32Array];

  for (let ch = 2; ch < channels.length; ch += 1) {
    outputChannels.push(new Float32Array(channels[ch]));
  }

  const frozenChannels = Object.freeze(outputChannels);
  const telemetry = analyzeAudioStereoTapeDelayTelemetry(
    channels,
    frozenChannels,
    safeSampleRate,
    config,
  );

  return Object.freeze({
    channels: frozenChannels,
    sampleRate: safeSampleRate,
    config,
    bypassed: false,
    telemetry,
  });
}

export function buildAudioStereoTapeDelayFiltergraph(
  inputConfig?: Partial<AudioStereoTapeDelayConfig> | null,
): string {
  const config = sanitizeAudioStereoTapeDelayConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'anull';
  }

  const wetRatio = roundTo(Math.max(0.05, Math.min(1, config.mix / 100)), 2);
  const dryRatio = roundTo(Math.max(0.2, 1 - wetRatio * 0.4), 2);
  const fb = effectiveFeedbackGain(config);
  const decay1 = roundTo(Math.max(0.08, Math.min(0.85, fb * 0.9 + 0.12)), 2);
  const decay2 = roundTo(Math.max(0.05, Math.min(0.75, decay1 * 0.72)), 2);

  const delay1 = config.leftDelayMs;
  const delay2 =
    config.mode === 'ping-pong-echo'
      ? Math.min(MAX_DELAY_MS * 2, config.leftDelayMs + config.rightDelayMs)
      : config.rightDelayMs;

  const delaysExpr = delay1 === delay2 ? `${delay1}` : `${delay1}|${delay2}`;
  const decaysExpr = delay1 === delay2 ? `${decay1}` : `${decay1}|${decay2}`;

  const filters: string[] = [
    `highpass=f=${config.lowCutHz}`,
    `lowpass=f=${config.highCutHz}`,
    `aecho=${dryRatio}:${wetRatio}:${delaysExpr}:${decaysExpr}`,
    'alimiter=limit=0.99:level=false',
  ];

  return filters.join(',');
}

export function summarizeAudioStereoTapeDelayConfig(
  inputConfig?: Partial<AudioStereoTapeDelayConfig> | null,
): string {
  const config = sanitizeAudioStereoTapeDelayConfig(inputConfig);
  if (isBypassedConfig(config)) {
    return 'Bypass (dry stereo delay)';
  }
  const modeLabel = getAudioStereoTapeDelayModeLabel(config.mode);
  const flutterTag = config.tapeFlutter > 0 ? ` · Flutter ${config.tapeFlutter}%` : '';
  return `${modeLabel} · L ${config.leftDelayMs} ms / R ${config.rightDelayMs} ms · FB ${config.feedback}% · LP ${config.highCutHz} Hz${flutterTag} · Mix ${config.mix}%`;
}

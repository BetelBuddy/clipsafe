/**
 * Pro-NLE Phase 137 — Audio Broadcast Mastering Tape Delay Matrix,
 * 3-Spring Reverb Tank Diffusion & Mid/Side Echo Ducking Engine
 *
 * Pure zero-dependency client-side planar Float32 stereo DSP engine covering:
 * - Multi-head analog tape delay matrix (1/4, dotted-1/8, 1/8 triplet tempo sync + free ms)
 * - Deterministic dual-LFO wow (0.55 Hz) & flutter (6.3 Hz) pitch drift with linear interpolation
 * - Asymmetric analog tape head saturation & 1-pole HF roll-off inside the feedback path
 * - 3-spring acoustic reverb tank diffusion with dispersive drip & dwell control
 * - Mid/Side tempo-synced stereo ping-pong width & dry-keyed sidechain echo ducking
 * - Deeply frozen studio presets, prototype-safe ReadonlyMap lookup, FFmpeg filtergraph synthesis,
 *   exact bit-identical non-mutating bypass, and deterministic telemetry helpers.
 */

export const AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES = Object.freeze([
  'multi-head-tape-matrix',
  'spring-tank-diffusion',
  'ms-ping-pong-ducking',
  'broadcast-dub-master',
] as const);

export type AudioTapeDelaySpringMatrixMode =
  (typeof AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES)[number];

export const AUDIO_TAPE_DELAY_SYNC_DIVISIONS = Object.freeze([
  'quarter',
  'dotted-eighth',
  'triplet',
  'free-ms',
] as const);

export type AudioTapeDelaySyncDivision =
  (typeof AUDIO_TAPE_DELAY_SYNC_DIVISIONS)[number];

export const AUDIO_TAPE_DELAY_SPRING_MATRIX_HEAD_COUNT = 3;
export const AUDIO_TAPE_DELAY_SPRING_COUNT = 3;

export interface AudioTapeDelaySpringMatrixConfig {
  enabled: boolean;
  mode: AudioTapeDelaySpringMatrixMode;
  syncDivision: AudioTapeDelaySyncDivision;
  tempoBpm: number;
  freeDelayMs: number;
  feedback: number;
  wowFlutterDepth: number;
  tapeSaturation: number;
  hfRolloffHz: number;
  springMix: number;
  springDwell: number;
  duckingThresholdDb: number;
  duckingReleaseMs: number;
  stereoPingPongWidth: number;
  dryWetMix: number;
  outputTrimDb: number;
}

export type AudioTapeDelaySpringMatrixPresetId =
  | 'space-echo-dotted-eighth'
  | 'vintage-three-spring-drip'
  | 'broadcast-ms-ducked-echo'
  | 'dub-master-triplet-tank';

export interface AudioTapeDelaySpringMatrixPreset {
  readonly id: AudioTapeDelaySpringMatrixPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioTapeDelaySpringMatrixConfig>;
}

export interface AudioTapeDelaySpringMatrixTelemetry {
  readonly effectiveDelayMs: number;
  readonly activeHeadCount: number;
  readonly springDecaySeconds: number;
  readonly estimatedDuckingDb: number;
  readonly stereoWidthPct: number;
  readonly bypassed: boolean;
}

export interface AudioTapeDelaySpringMatrixProcessResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly peakAbs: number;
  readonly maxDuckingReductionDb: number;
  readonly effectiveDelayMs: number;
  readonly bypassed: boolean;
}

export const AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS = Object.freeze({
  tempoBpm: Object.freeze({ min: 40, max: 220, fallback: 120 }),
  freeDelayMs: Object.freeze({ min: 20, max: 1200, fallback: 375 }),
  feedback: Object.freeze({ min: 0, max: 0.92, fallback: 0.45 }),
  wowFlutterDepth: Object.freeze({ min: 0, max: 1, fallback: 0.25 }),
  tapeSaturation: Object.freeze({ min: 0, max: 1, fallback: 0.35 }),
  hfRolloffHz: Object.freeze({ min: 1500, max: 16000, fallback: 6500 }),
  springMix: Object.freeze({ min: 0, max: 1, fallback: 0.3 }),
  springDwell: Object.freeze({ min: 0, max: 1, fallback: 0.5 }),
  duckingThresholdDb: Object.freeze({ min: -48, max: 0, fallback: -20 }),
  duckingReleaseMs: Object.freeze({ min: 30, max: 600, fallback: 180 }),
  stereoPingPongWidth: Object.freeze({ min: 0, max: 2, fallback: 1.25 }),
  dryWetMix: Object.freeze({ min: 0, max: 1, fallback: 0 }),
  outputTrimDb: Object.freeze({ min: -12, max: 6, fallback: 0 }),
});

const SOFT_CEILING = 0.99;
const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function sanitizeAudioTapeDelaySpringMatrixMode(
  mode: unknown,
): AudioTapeDelaySpringMatrixMode {
  switch (mode) {
    case 'multi-head-tape-matrix':
    case 'spring-tank-diffusion':
    case 'ms-ping-pong-ducking':
    case 'broadcast-dub-master':
      return mode;
    default:
      return 'multi-head-tape-matrix';
  }
}

export function sanitizeAudioTapeDelaySyncDivision(
  division: unknown,
): AudioTapeDelaySyncDivision {
  switch (division) {
    case 'quarter':
    case 'dotted-eighth':
    case 'triplet':
    case 'free-ms':
      return division;
    default:
      return 'dotted-eighth';
  }
}

export function getAudioTapeDelaySpringMatrixModeLabel(
  mode: AudioTapeDelaySpringMatrixMode,
): string {
  switch (mode) {
    case 'multi-head-tape-matrix':
      return 'Multi-Head Tape';
    case 'spring-tank-diffusion':
      return '3-Spring Tank';
    case 'ms-ping-pong-ducking':
      return 'M/S Ping-Pong Duck';
    case 'broadcast-dub-master':
      return 'Broadcast Dub';
  }
}

export function getAudioTapeDelaySyncDivisionLabel(
  division: AudioTapeDelaySyncDivision,
): string {
  switch (division) {
    case 'quarter':
      return '1/4 Note';
    case 'dotted-eighth':
      return 'Dotted 1/8';
    case 'triplet':
      return '1/8 Triplet';
    case 'free-ms':
      return 'Free ms';
  }
}

export function createBypassAudioTapeDelaySpringMatrixConfig(): Readonly<AudioTapeDelaySpringMatrixConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'multi-head-tape-matrix',
    syncDivision: 'dotted-eighth',
    tempoBpm: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tempoBpm.fallback,
    freeDelayMs: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.fallback,
    feedback: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.feedback.fallback,
    wowFlutterDepth: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.wowFlutterDepth.fallback,
    tapeSaturation: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tapeSaturation.fallback,
    hfRolloffHz: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.hfRolloffHz.fallback,
    springMix: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springMix.fallback,
    springDwell: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springDwell.fallback,
    duckingThresholdDb: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingThresholdDb.fallback,
    duckingReleaseMs: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingReleaseMs.fallback,
    stereoPingPongWidth: AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.stereoPingPongWidth.fallback,
    dryWetMix: 0,
    outputTrimDb: 0,
  });
}

export function sanitizeAudioTapeDelaySpringMatrixConfig(
  partial: Partial<AudioTapeDelaySpringMatrixConfig> | null | undefined,
): Readonly<AudioTapeDelaySpringMatrixConfig> {
  const base = createBypassAudioTapeDelaySpringMatrixConfig();
  if (!partial || typeof partial !== 'object') {
    return base;
  }

  return Object.freeze({
    enabled: Boolean(partial.enabled),
    mode: sanitizeAudioTapeDelaySpringMatrixMode(partial.mode),
    syncDivision: sanitizeAudioTapeDelaySyncDivision(partial.syncDivision),
    tempoBpm: clampFinite(
      partial.tempoBpm,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tempoBpm.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tempoBpm.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tempoBpm.fallback,
    ),
    freeDelayMs: clampFinite(
      partial.freeDelayMs,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.fallback,
    ),
    feedback: clampFinite(
      partial.feedback,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.feedback.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.feedback.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.feedback.fallback,
    ),
    wowFlutterDepth: clampFinite(
      partial.wowFlutterDepth,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.wowFlutterDepth.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.wowFlutterDepth.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.wowFlutterDepth.fallback,
    ),
    tapeSaturation: clampFinite(
      partial.tapeSaturation,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tapeSaturation.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tapeSaturation.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.tapeSaturation.fallback,
    ),
    hfRolloffHz: clampFinite(
      partial.hfRolloffHz,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.hfRolloffHz.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.hfRolloffHz.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.hfRolloffHz.fallback,
    ),
    springMix: clampFinite(
      partial.springMix,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springMix.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springMix.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springMix.fallback,
    ),
    springDwell: clampFinite(
      partial.springDwell,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springDwell.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springDwell.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.springDwell.fallback,
    ),
    duckingThresholdDb: clampFinite(
      partial.duckingThresholdDb,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingThresholdDb.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingThresholdDb.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingThresholdDb.fallback,
    ),
    duckingReleaseMs: clampFinite(
      partial.duckingReleaseMs,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingReleaseMs.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingReleaseMs.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.duckingReleaseMs.fallback,
    ),
    stereoPingPongWidth: clampFinite(
      partial.stereoPingPongWidth,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.stereoPingPongWidth.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.stereoPingPongWidth.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.stereoPingPongWidth.fallback,
    ),
    dryWetMix: clampFinite(
      partial.dryWetMix,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.dryWetMix.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.dryWetMix.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.dryWetMix.fallback,
    ),
    outputTrimDb: clampFinite(
      partial.outputTrimDb,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.outputTrimDb.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.outputTrimDb.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.outputTrimDb.fallback,
    ),
  });
}

export function isAudioTapeDelaySpringMatrixBypassed(
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): boolean {
  return !config.enabled || config.dryWetMix <= 0;
}

export function resolveTapeDelayTimeMs(
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): number {
  const safe = sanitizeAudioTapeDelaySpringMatrixConfig(config);
  const quarterMs = 60000 / safe.tempoBpm;
  let rawMs: number;
  switch (safe.syncDivision) {
    case 'quarter':
      rawMs = quarterMs;
      break;
    case 'dotted-eighth':
      rawMs = quarterMs * 0.75;
      break;
    case 'triplet':
      rawMs = quarterMs / 3;
      break;
    case 'free-ms':
      rawMs = safe.freeDelayMs;
      break;
  }
  return Number(
    clampFinite(
      rawMs,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.min,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.max,
      AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS.freeDelayMs.fallback,
    ).toFixed(1),
  );
}

export const AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS: readonly AudioTapeDelaySpringMatrixPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'space-echo-dotted-eighth',
      label: 'Space Echo Dotted-1/8',
      description:
        'Classic 3-head RE-201 dotted-eighth tape delay at 120 BPM with warm oxide saturation, gentle wow/flutter drift, and 5.2 kHz HF roll-off.',
      config: sanitizeAudioTapeDelaySpringMatrixConfig({
        enabled: true,
        mode: 'multi-head-tape-matrix',
        syncDivision: 'dotted-eighth',
        tempoBpm: 120,
        freeDelayMs: 375,
        feedback: 0.54,
        wowFlutterDepth: 0.32,
        tapeSaturation: 0.45,
        hfRolloffHz: 5200,
        springMix: 0.18,
        springDwell: 0.38,
        duckingThresholdDb: -18,
        duckingReleaseMs: 160,
        stereoPingPongWidth: 1.25,
        dryWetMix: 0.38,
        outputTrimDb: 0,
      }),
    }),
    Object.freeze({
      id: 'vintage-three-spring-drip',
      label: 'Vintage 3-Spring Drip',
      description:
        'Lush 3-spring reverb tank diffusion with authentic metallic surf drip, 72% spring dwell, and short 85 ms tape pre-delay.',
      config: sanitizeAudioTapeDelaySpringMatrixConfig({
        enabled: true,
        mode: 'spring-tank-diffusion',
        syncDivision: 'free-ms',
        tempoBpm: 120,
        freeDelayMs: 85,
        feedback: 0.28,
        wowFlutterDepth: 0.18,
        tapeSaturation: 0.35,
        hfRolloffHz: 4600,
        springMix: 0.78,
        springDwell: 0.72,
        duckingThresholdDb: -14,
        duckingReleaseMs: 140,
        stereoPingPongWidth: 1.15,
        dryWetMix: 0.44,
        outputTrimDb: -0.5,
      }),
    }),
    Object.freeze({
      id: 'broadcast-ms-ducked-echo',
      label: 'Broadcast M/S Duck',
      description:
        'Clean broadcast voiceover quarter-note M/S ping-pong echo with aggressive -28 dBFS sidechain ducking so narration stays razor-clear.',
      config: sanitizeAudioTapeDelaySpringMatrixConfig({
        enabled: true,
        mode: 'ms-ping-pong-ducking',
        syncDivision: 'quarter',
        tempoBpm: 120,
        freeDelayMs: 500,
        feedback: 0.42,
        wowFlutterDepth: 0.12,
        tapeSaturation: 0.2,
        hfRolloffHz: 6800,
        springMix: 0.12,
        springDwell: 0.3,
        duckingThresholdDb: -28,
        duckingReleaseMs: 220,
        stereoPingPongWidth: 1.65,
        dryWetMix: 0.34,
        outputTrimDb: 0,
      }),
    }),
    Object.freeze({
      id: 'dub-master-triplet-tank',
      label: 'Dub Master Triplet',
      description:
        'Full broadcast dub mastering matrix pairing 1/8 triplet multi-head tape feedback with a saturated 3-spring tank and wide M/S echo ducking.',
      config: sanitizeAudioTapeDelaySpringMatrixConfig({
        enabled: true,
        mode: 'broadcast-dub-master',
        syncDivision: 'triplet',
        tempoBpm: 112,
        freeDelayMs: 178.6,
        feedback: 0.68,
        wowFlutterDepth: 0.48,
        tapeSaturation: 0.62,
        hfRolloffHz: 3900,
        springMix: 0.56,
        springDwell: 0.66,
        duckingThresholdDb: -24,
        duckingReleaseMs: 260,
        stereoPingPongWidth: 1.75,
        dryWetMix: 0.48,
        outputTrimDb: -1,
      }),
    }),
  ]);

export const AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESET_MAP: ReadonlyMap<
  string,
  AudioTapeDelaySpringMatrixPreset
> = new Map(AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioTapeDelaySpringMatrixPresetById(
  presetId: string | null | undefined,
): AudioTapeDelaySpringMatrixPreset | null {
  if (typeof presetId !== 'string' || presetId.length === 0) {
    return null;
  }
  return AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESET_MAP.get(presetId) ?? null;
}

export function analyzeAudioTapeDelaySpringMatrixTelemetry(
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): Readonly<AudioTapeDelaySpringMatrixTelemetry> {
  const safe = sanitizeAudioTapeDelaySpringMatrixConfig(config);
  const bypassed = isAudioTapeDelaySpringMatrixBypassed(safe);
  const effectiveDelayMs = resolveTapeDelayTimeMs(safe);

  if (bypassed) {
    return Object.freeze({
      effectiveDelayMs,
      activeHeadCount: 0,
      springDecaySeconds: 0,
      estimatedDuckingDb: 0,
      stereoWidthPct: 100,
      bypassed: true,
    });
  }

  let activeHeadCount: number;
  switch (safe.mode) {
    case 'multi-head-tape-matrix':
    case 'broadcast-dub-master':
      activeHeadCount = AUDIO_TAPE_DELAY_SPRING_MATRIX_HEAD_COUNT;
      break;
    case 'ms-ping-pong-ducking':
      activeHeadCount = 2;
      break;
    case 'spring-tank-diffusion':
      activeHeadCount = 1;
      break;
  }

  const springWeight =
    safe.mode === 'spring-tank-diffusion'
      ? Math.max(0.55, safe.springMix)
      : safe.springMix;
  const springDecaySeconds = Number(
    (0.35 + safe.springDwell * 2.45 * (0.4 + 0.6 * springWeight)).toFixed(2),
  );

  // Estimate peak sidechain ducking attenuation (dB) on a -12 dBFS nominal dialogue signal
  const nominalInputDb = -12;
  const overThresholdDb = Math.max(0, nominalInputDb - safe.duckingThresholdDb);
  const duckModeMultiplier =
    safe.mode === 'ms-ping-pong-ducking'
      ? 0.65
      : safe.mode === 'broadcast-dub-master'
        ? 0.55
        : 0.35;
  const estimatedDuckingDb = Number(
    Math.min(18, overThresholdDb * duckModeMultiplier).toFixed(1),
  );

  const stereoWidthPct = Math.round(safe.stereoPingPongWidth * 100);

  return Object.freeze({
    effectiveDelayMs,
    activeHeadCount,
    springDecaySeconds,
    estimatedDuckingDb,
    stereoWidthPct,
    bypassed: false,
  });
}

export function summarizeAudioTapeDelaySpringMatrixConfig(
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): string {
  const safe = sanitizeAudioTapeDelaySpringMatrixConfig(config);
  if (isAudioTapeDelaySpringMatrixBypassed(safe)) {
    return 'Bypass (tape delay & spring matrix off)';
  }
  const telemetry = analyzeAudioTapeDelaySpringMatrixTelemetry(safe);
  const modeLabel = getAudioTapeDelaySpringMatrixModeLabel(safe.mode);
  const divLabel = getAudioTapeDelaySyncDivisionLabel(safe.syncDivision);
  const mixPct = Math.round(safe.dryWetMix * 100);
  const springPct = Math.round(safe.springMix * 100);
  return `${modeLabel} · ${divLabel} (${telemetry.effectiveDelayMs.toFixed(1)}ms) · FB ${Math.round(safe.feedback * 100)}% · Spring ${springPct}% · Duck -${telemetry.estimatedDuckingDb.toFixed(1)}dB · Mix ${mixPct}%`;
}

export function buildAudioTapeDelaySpringMatrixFiltergraph(
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): string {
  const safe = sanitizeAudioTapeDelaySpringMatrixConfig(config);
  if (isAudioTapeDelaySpringMatrixBypassed(safe)) {
    return 'anull';
  }

  const delayMs = resolveTapeDelayTimeMs(safe);
  const tap1 = Math.max(20, Math.round(delayMs));
  const tap2 = Math.max(15, Math.round(delayMs * 0.667));
  const tap3 = Math.max(10, Math.round(delayMs * 0.333));

  const decay1 = Number(Math.min(0.88, Math.max(0.12, safe.feedback * 0.85)).toFixed(2));
  const decay2 = Number(Math.min(0.76, Math.max(0.08, safe.feedback * 0.62)).toFixed(2));
  const decay3 = Number(
    Math.min(0.65, Math.max(0.06, safe.springMix * 0.45 + safe.feedback * 0.25)).toFixed(2),
  );

  const inGain = Number((0.65 + (1 - safe.dryWetMix) * 0.25).toFixed(2));
  const outGain = Number((0.7 + safe.dryWetMix * 0.25).toFixed(2));
  const hfCut = Math.round(safe.hfRolloffHz);
  const widthFactor = Number(Math.max(0.25, Math.min(2.0, safe.stereoPingPongWidth)).toFixed(2));
  const trimDb = Number(safe.outputTrimDb.toFixed(2));

  const filters: string[] = [
    `aecho=${inGain}:${outGain}:${tap3}|${tap2}|${tap1}:${decay3}|${decay2}|${decay1}`,
    `lowpass=f=${hfCut}:p=1`,
  ];

  if (Math.abs(widthFactor - 1) >= 0.05) {
    filters.push(`extrastereo=m=${widthFactor}`);
  }

  if (Math.abs(trimDb) >= 0.05) {
    filters.push(`volume=${trimDb}dB`);
  }

  filters.push('alimiter=limit=0.99:attack=2:release=40');

  return filters.join(',');
}

function softLimitSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  if (Math.abs(sample) <= 0.85) return sample;
  return Math.tanh(sample * 1.15) * SOFT_CEILING;
}

function saturateTapeSample(sample: number, drive: number): number {
  if (drive <= 0) return sample;
  const k = 1 + drive * 3.2;
  // Subtle asymmetric second-harmonic oxide warmth
  const biased = sample + drive * 0.06 * sample * sample;
  return Math.tanh(biased * k) / Math.tanh(k);
}

function readInterpolated(buffer: Float32Array, readPos: number): number {
  const size = buffer.length;
  let idx = readPos % size;
  if (idx < 0) idx += size;
  const i0 = Math.floor(idx);
  const i1 = (i0 + 1) % size;
  const frac = idx - i0;
  return buffer[i0] * (1 - frac) + buffer[i1] * frac;
}

export function processAudioTapeDelaySpringMatrixStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  config: Readonly<AudioTapeDelaySpringMatrixConfig>,
): Readonly<AudioTapeDelaySpringMatrixProcessResult> {
  const safeSampleRate = clampFinite(sampleRate, MIN_SAMPLE_RATE, MAX_SAMPLE_RATE, 48000);
  const safeConfig = sanitizeAudioTapeDelaySpringMatrixConfig(config);
  const frameCount = Math.min(leftInput.length, rightInput.length);
  const effectiveDelayMs = resolveTapeDelayTimeMs(safeConfig);

  const outLeft = new Float32Array(frameCount);
  const outRight = new Float32Array(frameCount);

  if (isAudioTapeDelaySpringMatrixBypassed(safeConfig) || frameCount === 0) {
    for (let i = 0; i < frameCount; i++) {
      outLeft[i] = leftInput[i];
      outRight[i] = rightInput[i];
    }
    let peakAbs = 0;
    for (let i = 0; i < frameCount; i++) {
      const aL = Math.abs(outLeft[i]);
      const aR = Math.abs(outRight[i]);
      if (aL > peakAbs) peakAbs = aL;
      if (aR > peakAbs) peakAbs = aR;
    }
    return Object.freeze({
      left: outLeft,
      right: outRight,
      sampleRate: safeSampleRate,
      peakAbs,
      maxDuckingReductionDb: 0,
      effectiveDelayMs,
      bypassed: true,
    });
  }

  const maxDelaySamples = Math.ceil((1.35 * safeSampleRate) + 128);
  const delayBufL = new Float32Array(maxDelaySamples);
  const delayBufR = new Float32Array(maxDelaySamples);

  // 3 mutually prime spring tank delay lengths (approx 29 ms, 37 ms, 47 ms)
  const springLen1 = Math.max(64, Math.round(0.0293 * safeSampleRate));
  const springLen2 = Math.max(80, Math.round(0.0371 * safeSampleRate));
  const springLen3 = Math.max(96, Math.round(0.0467 * safeSampleRate));
  const springBuf1 = new Float32Array(springLen1);
  const springBuf2 = new Float32Array(springLen2);
  const springBuf3 = new Float32Array(springLen3);
  let spIdx1 = 0;
  let spIdx2 = 0;
  let spIdx3 = 0;

  const baseDelaySamples = (effectiveDelayMs / 1000) * safeSampleRate;
  const tap2Samples = baseDelaySamples * 0.667;
  const tap3Samples = baseDelaySamples * 0.333;

  // 1-pole HF roll-off coefficient
  const lpfAlpha = 1 - Math.exp((-2 * Math.PI * safeConfig.hfRolloffHz) / safeSampleRate);
  let lpfStateL = 0;
  let lpfStateR = 0;

  // Sidechain ducking envelope follower
  const duckThreshLinear = Math.pow(10, safeConfig.duckingThresholdDb / 20);
  const attackCoeff = Math.exp(-1 / (0.008 * safeSampleRate));
  const releaseCoeff = Math.exp(-1 / ((safeConfig.duckingReleaseMs / 1000) * safeSampleRate));
  let envDetector = 0;
  let maxDuckGainReduction = 1;

  // Mode-specific routing weights
  const isPingPong =
    safeConfig.mode === 'ms-ping-pong-ducking' || safeConfig.mode === 'broadcast-dub-master';
  const isMultiHead =
    safeConfig.mode === 'multi-head-tape-matrix' || safeConfig.mode === 'broadcast-dub-master';
  const springWetScale =
    safeConfig.mode === 'spring-tank-diffusion'
      ? Math.max(0.65, safeConfig.springMix)
      : safeConfig.springMix;
  const duckStrength =
    safeConfig.mode === 'ms-ping-pong-ducking'
      ? 0.85
      : safeConfig.mode === 'broadcast-dub-master'
        ? 0.72
        : 0.45;

  const springFeedback = 0.32 + safeConfig.springDwell * 0.54;
  const outputTrimGain = Math.pow(10, safeConfig.outputTrimDb / 20);
  const wetMix = safeConfig.dryWetMix;
  const dryMix = 1 - wetMix;
  const msWidth = safeConfig.stereoPingPongWidth;

  let writeIdx = 0;
  let peakAbs = 0;

  for (let i = 0; i < frameCount; i++) {
    const dryL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const dryR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;
    const dryMonoAbs = Math.max(Math.abs(dryL), Math.abs(dryR));

    // Envelope detector for dry-keyed echo ducking
    const coeff = dryMonoAbs > envDetector ? attackCoeff : releaseCoeff;
    envDetector = coeff * envDetector + (1 - coeff) * dryMonoAbs;

    let duckGain = 1;
    if (envDetector > duckThreshLinear && duckThreshLinear > 0) {
      const ratio = envDetector / duckThreshLinear;
      const targetGain = 1 / (1 + (ratio - 1) * (2.5 * duckStrength));
      duckGain = Math.max(0.15, Math.min(1, targetGain));
      if (duckGain < maxDuckGainReduction) {
        maxDuckGainReduction = duckGain;
      }
    }

    // Deterministic wow (0.55 Hz) + flutter (6.3 Hz) pitch drift modulation (in samples)
    const t = i / safeSampleRate;
    const modL =
      safeConfig.wowFlutterDepth *
      (0.0028 * Math.sin(2 * Math.PI * 0.55 * t) + 0.0007 * Math.sin(2 * Math.PI * 6.3 * t)) *
      safeSampleRate;
    const modR =
      safeConfig.wowFlutterDepth *
      (0.0028 * Math.sin(2 * Math.PI * 0.55 * t + 0.7) +
        0.0007 * Math.sin(2 * Math.PI * 6.3 * t + 1.1)) *
      safeSampleRate;

    const head1L = readInterpolated(delayBufL, writeIdx - baseDelaySamples - modL);
    const head1R = readInterpolated(delayBufR, writeIdx - baseDelaySamples - modR);

    let tapeL = head1L;
    let tapeR = head1R;
    if (isMultiHead) {
      const head2L = readInterpolated(delayBufL, writeIdx - tap2Samples - modL * 0.7);
      const head2R = readInterpolated(delayBufR, writeIdx - tap2Samples - modR * 0.7);
      const head3L = readInterpolated(delayBufL, writeIdx - tap3Samples - modL * 0.4);
      const head3R = readInterpolated(delayBufR, writeIdx - tap3Samples - modR * 0.4);
      tapeL = head1L * 0.52 + head2L * 0.31 + head3L * 0.17;
      tapeR = head1R * 0.52 + head2R * 0.31 + head3R * 0.17;
    }

    // HF roll-off & asymmetric tape head saturation in feedback path
    lpfStateL += lpfAlpha * (tapeL - lpfStateL);
    lpfStateR += lpfAlpha * (tapeR - lpfStateR);
    const satL = saturateTapeSample(lpfStateL, safeConfig.tapeSaturation);
    const satR = saturateTapeSample(lpfStateR, safeConfig.tapeSaturation);

    // Write next sample into tape loop (cross-fed for ping-pong modes)
    if (isPingPong) {
      delayBufL[writeIdx] = dryL + satR * safeConfig.feedback;
      delayBufR[writeIdx] = dryR + satL * safeConfig.feedback;
    } else {
      delayBufL[writeIdx] = dryL + satL * safeConfig.feedback;
      delayBufR[writeIdx] = dryR + satR * safeConfig.feedback;
    }

    // 3-Spring acoustic reverb tank with dispersive drip modulation
    const tankIn = (dryL + dryR) * 0.35 + (satL + satR) * 0.25;
    const dripOsc = 1 + 0.08 * safeConfig.springDwell * Math.sin(2 * Math.PI * 19.5 * t);
    const sp1 = springBuf1[spIdx1];
    const sp2 = springBuf2[spIdx2];
    const sp3 = springBuf3[spIdx3];

    springBuf1[spIdx1] = tankIn + sp1 * springFeedback * 0.96;
    springBuf2[spIdx2] = tankIn * 0.92 - sp2 * springFeedback * 0.91 * dripOsc;
    springBuf3[spIdx3] = tankIn * 0.85 + sp3 * springFeedback * 0.87;

    spIdx1 = (spIdx1 + 1) % springLen1;
    spIdx2 = (spIdx2 + 1) % springLen2;
    spIdx3 = (spIdx3 + 1) % springLen3;

    const springOutL = (sp1 * 0.55 + sp2 * 0.3 + sp3 * 0.25) * springWetScale;
    const springOutR = (sp1 * 0.45 - sp2 * 0.35 + sp3 * 0.3) * springWetScale;

    // Combine tape + spring wet return and apply Mid/Side stereo width + sidechain ducking
    const rawWetL = (satL + springOutL) * duckGain;
    const rawWetR = (satR + springOutR) * duckGain;

    const mid = (rawWetL + rawWetR) * 0.5;
    const side = (rawWetL - rawWetR) * 0.5 * msWidth;
    const shapedWetL = mid + side;
    const shapedWetR = mid - side;

    const mixedL = softLimitSample((dryL * dryMix + shapedWetL * wetMix) * outputTrimGain);
    const mixedR = softLimitSample((dryR * dryMix + shapedWetR * wetMix) * outputTrimGain);

    outLeft[i] = mixedL;
    outRight[i] = mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;

    writeIdx = (writeIdx + 1) % maxDelaySamples;
  }

  const maxDuckingReductionDb =
    maxDuckGainReduction < 1
      ? Number((-20 * Math.log10(maxDuckGainReduction)).toFixed(2))
      : 0;

  return Object.freeze({
    left: outLeft,
    right: outRight,
    sampleRate: safeSampleRate,
    peakAbs,
    maxDuckingReductionDb,
    effectiveDelayMs,
    bypassed: false,
  });
}

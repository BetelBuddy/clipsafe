/**
 * Pro-NLE Phase 125 — Pure Zero-Dependency Audio Acoustic Worldizer,
 * Speaker Impulse & Environmental Distance Simulator Engine.
 *
 * Architectural & Security Invariants:
 * - Pure TypeScript, zero external dependencies, 100% deterministic (zero Math.random()).
 * - CodeQL-clean: zero dynamic plain-object bracket indexing, zero eval/Function,
 *   zero ReDoS regexes, prototype-safe ReadonlyMap preset lookup returning null.
 * - Deeply frozen (`Object.freeze` recursively) configs, presets, telemetry, and results.
 * - Non-mutating planar Float32 stereo DSP with exact bit-identical bypass when disabled
 *   or dryWetMix <= 0, diegetic speaker enclosure bandpass & cabinet resonance shaping,
 *   distance air absorption & wall-occlusion low-pass attenuation, asymmetric speaker
 *   cone breakup saturation with DC blocking, deterministic stereo early-reflection
 *   slapback & spatial scatter, parallel dry/wet mix, and Float32 soft-knee ceiling
 *   strictly <= 0.99.
 */

export type AudioAcousticWorldizerMode =
  | 'car-cabin-stereo'
  | 'stadium-pa-horn'
  | 'vintage-tv-speaker'
  | 'next-room-muffled';

export type AudioAcousticWorldizerPresetId =
  | 'car-cabin-stereo'
  | 'stadium-pa-horn'
  | 'vintage-tv-speaker'
  | 'next-room-muffled';

export interface AudioAcousticWorldizerConfig {
  readonly enabled: boolean;
  readonly mode: AudioAcousticWorldizerMode;
  /** Physical speaker enclosure high-pass cutoff in Hz (40..1200). */
  readonly speakerCutoffLowHz: number;
  /** Physical speaker enclosure low-pass cutoff in Hz (800..18000). */
  readonly speakerCutoffHighHz: number;
  /** Cabinet / horn / room enclosure resonance peak gain in dB (0..15). */
  readonly enclosureResonanceDb: number;
  /** Simulated listener distance in meters (0.2..80). */
  readonly distanceMeters: number;
  /** Wall / door barrier acoustic occlusion percentage (0..100). */
  readonly wallOcclusionPct: number;
  /** Early reflection & room scatter wet blend percentage (0..100). */
  readonly earlyReflectionMix: number;
  /** Primary slapback / early reflection delay time in ms (5..140). */
  readonly slapbackMs: number;
  /** Speaker cone breakup / voice-coil saturation drive percentage (0..100). */
  readonly coneDrivePct: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly dryWetMix: number;
}

export interface AudioAcousticWorldizerPreset {
  readonly id: AudioAcousticWorldizerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioAcousticWorldizerConfig>;
}

export interface AudioAcousticWorldizerTelemetry {
  readonly bypassed: boolean;
  readonly mode: AudioAcousticWorldizerMode;
  readonly modeLabel: string;
  readonly inputRmsDbfs: number;
  readonly outputRmsDbfs: number;
  readonly peakLinear: number;
  readonly peakCeilingSafe: boolean;
  readonly effectiveLowCutoffHz: number;
  readonly effectiveHighCutoffHz: number;
  readonly airAbsorptionLossDb: number;
  readonly wallAttenuationDb: number;
  readonly earlyReflectionRatio: number;
  readonly coneHarmonicRatio: number;
}

export interface AudioAcousticWorldizerResult {
  readonly bypassed: boolean;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly config: Readonly<AudioAcousticWorldizerConfig>;
  readonly telemetry: Readonly<AudioAcousticWorldizerTelemetry>;
}

export const AUDIO_ACOUSTIC_WORLDIZER_MODES: readonly AudioAcousticWorldizerMode[] =
  Object.freeze([
    'car-cabin-stereo',
    'stadium-pa-horn',
    'vintage-tv-speaker',
    'next-room-muffled',
  ]);

const CEILING_LINEAR = 0.99;
const FLOAT32_CEILING_LINEAR = 0.98999995;
const SOFT_CLIP_KNEE = 0.94;
const MIN_RMS_FLOOR = 1e-6;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDbfs(linear: number): number {
  const safe = Math.max(MIN_RMS_FLOOR, Math.abs(linear));
  return roundTo(20 * Math.log10(safe), 2);
}

export function validateAudioAcousticWorldizerMode(
  mode: unknown,
): AudioAcousticWorldizerMode {
  switch (mode) {
    case 'car-cabin-stereo':
    case 'stadium-pa-horn':
    case 'vintage-tv-speaker':
    case 'next-room-muffled':
      return mode;
    default:
      return 'car-cabin-stereo';
  }
}

export function getAudioAcousticWorldizerModeLabel(
  mode: AudioAcousticWorldizerMode,
): string {
  switch (mode) {
    case 'car-cabin-stereo':
      return 'Car Cabin Stereo';
    case 'stadium-pa-horn':
      return 'Stadium PA Horn';
    case 'vintage-tv-speaker':
      return 'Vintage TV Speaker';
    case 'next-room-muffled':
      return 'Next-Room Muffled';
    default:
      return 'Car Cabin Stereo';
  }
}

interface ModeAcousticProfile {
  readonly resonanceHz: number;
  readonly resonanceQ: number;
  readonly stereoSpread: number;
  readonly scatterRatio: number;
  readonly reflectionFeedback: number;
  readonly coneAsymmetry: number;
  readonly airDampingScale: number;
}

function getModeAcousticProfile(mode: AudioAcousticWorldizerMode): ModeAcousticProfile {
  switch (mode) {
    case 'car-cabin-stereo':
      return {
        resonanceHz: 210,
        resonanceQ: 1.8,
        stereoSpread: 0.72,
        scatterRatio: 1.37,
        reflectionFeedback: 0.24,
        coneAsymmetry: 0.14,
        airDampingScale: 0.75,
      };
    case 'stadium-pa-horn':
      return {
        resonanceHz: 1450,
        resonanceQ: 2.3,
        stereoSpread: 0.55,
        scatterRatio: 1.63,
        reflectionFeedback: 0.42,
        coneAsymmetry: 0.28,
        airDampingScale: 1.35,
      };
    case 'vintage-tv-speaker':
      return {
        resonanceHz: 980,
        resonanceQ: 2.6,
        stereoSpread: 0.22,
        scatterRatio: 1.29,
        reflectionFeedback: 0.16,
        coneAsymmetry: 0.34,
        airDampingScale: 0.85,
      };
    case 'next-room-muffled':
      return {
        resonanceHz: 145,
        resonanceQ: 1.5,
        stereoSpread: 0.38,
        scatterRatio: 1.48,
        reflectionFeedback: 0.31,
        coneAsymmetry: 0.1,
        airDampingScale: 1.25,
      };
  }
}

export function createBypassAudioAcousticWorldizerConfig(): Readonly<AudioAcousticWorldizerConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'car-cabin-stereo',
    speakerCutoffLowHz: 180,
    speakerCutoffHighHz: 6500,
    enclosureResonanceDb: 0,
    distanceMeters: 1.5,
    wallOcclusionPct: 0,
    earlyReflectionMix: 0,
    slapbackMs: 22,
    coneDrivePct: 0,
    dryWetMix: 0,
  });
}

export function sanitizeAudioAcousticWorldizerConfig(
  input?: Partial<AudioAcousticWorldizerConfig> | null,
): Readonly<AudioAcousticWorldizerConfig> {
  const src = input ?? {};
  const speakerCutoffLowHz = Math.round(clampFinite(src.speakerCutoffLowHz, 180, 40, 1200));
  const rawHighHz = Math.round(clampFinite(src.speakerCutoffHighHz, 6500, 800, 18000));
  const speakerCutoffHighHz = Math.max(speakerCutoffLowHz + 200, rawHighHz);

  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: validateAudioAcousticWorldizerMode(src.mode),
    speakerCutoffLowHz,
    speakerCutoffHighHz,
    enclosureResonanceDb: roundTo(clampFinite(src.enclosureResonanceDb, 0, 0, 15), 1),
    distanceMeters: roundTo(clampFinite(src.distanceMeters, 1.5, 0.2, 80), 1),
    wallOcclusionPct: roundTo(clampFinite(src.wallOcclusionPct, 0, 0, 100), 1),
    earlyReflectionMix: roundTo(clampFinite(src.earlyReflectionMix, 0, 0, 100), 1),
    slapbackMs: roundTo(clampFinite(src.slapbackMs, 22, 5, 140), 1),
    coneDrivePct: roundTo(clampFinite(src.coneDrivePct, 0, 0, 100), 1),
    dryWetMix: roundTo(clampFinite(src.dryWetMix, 0, 0, 100), 1),
  });
}

const RAW_PRESETS: readonly AudioAcousticWorldizerPreset[] = [
  {
    id: 'car-cabin-stereo',
    label: 'Car Cabin Stereo',
    description:
      'Tight door-panel coaxial stereo speakers with warm 210 Hz cabin resonance, short 11 ms windshield reflections, and subtle paper-cone warmth.',
    config: sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      mode: 'car-cabin-stereo',
      speakerCutoffLowHz: 95,
      speakerCutoffHighHz: 9200,
      enclosureResonanceDb: 4.5,
      distanceMeters: 1.4,
      wallOcclusionPct: 14,
      earlyReflectionMix: 34,
      slapbackMs: 11,
      coneDrivePct: 24,
      dryWetMix: 92,
    }),
  },
  {
    id: 'stadium-pa-horn',
    label: 'Stadium PA Horn',
    description:
      'Projective 1.45 kHz megaphone/PA horn mid-focus with 45 m air absorption, long 96 ms arena slapback echoes, and gritty horn-driver saturation.',
    config: sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      mode: 'stadium-pa-horn',
      speakerCutoffLowHz: 340,
      speakerCutoffHighHz: 4600,
      enclosureResonanceDb: 8.5,
      distanceMeters: 45.0,
      wallOcclusionPct: 18,
      earlyReflectionMix: 64,
      slapbackMs: 96,
      coneDrivePct: 58,
      dryWetMix: 95,
    }),
  },
  {
    id: 'vintage-tv-speaker',
    label: 'Vintage TV Speaker',
    description:
      'Narrow 3-inch CRT television speaker enclosure with boxy 980 Hz cabinet peak, near-mono imaging, and nostalgic voice-coil breakup.',
    config: sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      mode: 'vintage-tv-speaker',
      speakerCutoffLowHz: 260,
      speakerCutoffHighHz: 3800,
      enclosureResonanceDb: 7.0,
      distanceMeters: 2.6,
      wallOcclusionPct: 12,
      earlyReflectionMix: 26,
      slapbackMs: 18,
      coneDrivePct: 48,
      dryWetMix: 90,
    }),
  },
  {
    id: 'next-room-muffled',
    label: 'Next-Room Muffled',
    description:
      'Heavy 82% drywall & closed-door occlusion with steep high-frequency absorption, low 145 Hz structural thump, and diffuse 34 ms hallway scatter.',
    config: sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      mode: 'next-room-muffled',
      speakerCutoffLowHz: 65,
      speakerCutoffHighHz: 1450,
      enclosureResonanceDb: 5.5,
      distanceMeters: 9.5,
      wallOcclusionPct: 82,
      earlyReflectionMix: 46,
      slapbackMs: 34,
      coneDrivePct: 12,
      dryWetMix: 96,
    }),
  },
];

export const AUDIO_ACOUSTIC_WORLDIZER_PRESETS: readonly AudioAcousticWorldizerPreset[] =
  Object.freeze(RAW_PRESETS.map((preset) => Object.freeze(preset)));

export const AUDIO_ACOUSTIC_WORLDIZER_PRESET_MAP: ReadonlyMap<
  AudioAcousticWorldizerPresetId,
  AudioAcousticWorldizerPreset
> = new Map(AUDIO_ACOUSTIC_WORLDIZER_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Prototype-safe preset lookup returning null for unknown or prototype keys.
 */
export function getAudioAcousticWorldizerPresetById(
  presetId: unknown,
): Readonly<AudioAcousticWorldizerPreset> | null {
  if (typeof presetId !== 'string') return null;
  switch (presetId) {
    case 'car-cabin-stereo':
    case 'stadium-pa-horn':
    case 'vintage-tv-speaker':
    case 'next-room-muffled':
      return AUDIO_ACOUSTIC_WORLDIZER_PRESET_MAP.get(presetId) ?? null;
    default:
      return null;
  }
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

function createBiquadState(): BiquadState {
  return { z1: 0, z2: 0 };
}

function applyBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function makeHighpassCoeffs(sampleRate: number, cutoffHz: number, q: number): BiquadCoeffs {
  const freq = Math.min(sampleRate * 0.45, Math.max(20, cutoffHz));
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / (2 * a0),
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / (2 * a0),
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function makeLowpassCoeffs(sampleRate: number, cutoffHz: number, q: number): BiquadCoeffs {
  const freq = Math.min(sampleRate * 0.45, Math.max(80, cutoffHz));
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha;
  return {
    b0: (1 - cosW0) / (2 * a0),
    b1: (1 - cosW0) / a0,
    b2: (1 - cosW0) / (2 * a0),
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function makePeakingCoeffs(
  sampleRate: number,
  centerHz: number,
  q: number,
  gainDb: number,
): BiquadCoeffs {
  const freq = Math.min(sampleRate * 0.45, Math.max(40, centerHz));
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.25, q));
  const a0 = 1 + alpha / a;
  return {
    b0: (1 + alpha * a) / a0,
    b1: (-2 * cosW0) / a0,
    b2: (1 - alpha * a) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha / a) / a0,
  };
}

function softKneeCeiling(sample: number): number {
  const abs = Math.abs(sample);
  if (abs <= SOFT_CLIP_KNEE) return sample;
  const sign = sample < 0 ? -1 : 1;
  const excess = abs - SOFT_CLIP_KNEE;
  const headroom = FLOAT32_CEILING_LINEAR - SOFT_CLIP_KNEE;
  const compressed = SOFT_CLIP_KNEE + headroom * Math.tanh(excess / headroom);
  return sign * Math.min(FLOAT32_CEILING_LINEAR, compressed);
}

function computeEffectiveAcousticBounds(
  config: Readonly<AudioAcousticWorldizerConfig>,
  profile: ModeAcousticProfile,
): {
  readonly effectiveLowCutoffHz: number;
  readonly effectiveHighCutoffHz: number;
  readonly airAbsorptionLossDb: number;
  readonly wallAttenuationDb: number;
} {
  // Distance high-frequency air absorption (log-scaled above 1 m)
  const distanceFactor = Math.log10(1 + Math.max(0, config.distanceMeters - 0.5) * 0.35);
  const airAbsorptionLossDb = roundTo(distanceFactor * 4.8 * profile.airDampingScale, 2);
  const wallRatio = config.wallOcclusionPct / 100;
  const wallAttenuationDb = roundTo(wallRatio * 10.5, 2);

  // Air absorption and wall occlusion progressively pull down the upper cutoff
  const airCutoffScale = Math.max(0.28, 1 - distanceFactor * 0.36 * profile.airDampingScale);
  const wallCutoffScale = Math.max(0.16, 1 - wallRatio * 0.78);
  const effectiveHighCutoffHz = Math.round(
    Math.max(
      config.speakerCutoffLowHz + 160,
      Math.min(18000, config.speakerCutoffHighHz * airCutoffScale * wallCutoffScale),
    ),
  );

  return {
    effectiveLowCutoffHz: config.speakerCutoffLowHz,
    effectiveHighCutoffHz,
    airAbsorptionLossDb,
    wallAttenuationDb,
  };
}

function measureStereoStats(
  left: Float32Array,
  right: Float32Array,
): { rms: number; peak: number } {
  const len = Math.min(left.length, right.length);
  if (len === 0) return { rms: 0, peak: 0 };
  let sqSum = 0;
  let peak = 0;
  for (let i = 0; i < len; i += 1) {
    const l = left[i];
    const r = right[i];
    sqSum += 0.5 * (l * l + r * r);
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  return { rms: Math.sqrt(sqSum / len), peak };
}

/**
 * Non-mutating deterministic planar Float32 stereo DSP processor for diegetic
 * speaker worldizing, enclosure resonance, distance air absorption, wall occlusion,
 * speaker cone breakup, and early-reflection slapback.
 */
export function processAudioAcousticWorldizerStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioAcousticWorldizerConfig> | null,
): Readonly<AudioAcousticWorldizerResult> {
  const config = sanitizeAudioAcousticWorldizerConfig(configInput);
  const profile = getModeAcousticProfile(config.mode);
  const bounds = computeEffectiveAcousticBounds(config, profile);
  const length = Math.min(leftInput.length, rightInput.length);
  const safeSampleRate = clampFinite(sampleRate, 48000, 8000, 192000);
  const inputStats = measureStereoStats(leftInput, rightInput);

  // Exact bit-identical non-mutating bypass
  if (!config.enabled || config.dryWetMix <= 0 || length === 0) {
    const outLeft = new Float32Array(length);
    const outRight = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      outLeft[i] = leftInput[i];
      outRight[i] = rightInput[i];
    }
    const telemetry: AudioAcousticWorldizerTelemetry = Object.freeze({
      bypassed: true,
      mode: config.mode,
      modeLabel: getAudioAcousticWorldizerModeLabel(config.mode),
      inputRmsDbfs: linearToDbfs(inputStats.rms),
      outputRmsDbfs: linearToDbfs(inputStats.rms),
      peakLinear: roundTo(inputStats.peak, 4),
      peakCeilingSafe: inputStats.peak <= CEILING_LINEAR + 1e-6,
      effectiveLowCutoffHz: bounds.effectiveLowCutoffHz,
      effectiveHighCutoffHz: bounds.effectiveHighCutoffHz,
      airAbsorptionLossDb: 0,
      wallAttenuationDb: 0,
      earlyReflectionRatio: 0,
      coneHarmonicRatio: 0,
    });
    return Object.freeze({
      bypassed: true,
      left: outLeft,
      right: outRight,
      config,
      telemetry,
    });
  }

  // Enclosure bandpass + resonance biquad coefficients
  const hpCoeffs = makeHighpassCoeffs(safeSampleRate, bounds.effectiveLowCutoffHz, 0.78);
  const lpCoeffs = makeLowpassCoeffs(safeSampleRate, bounds.effectiveHighCutoffHz, 0.72);
  const wallLpCoeffs = makeLowpassCoeffs(
    safeSampleRate,
    Math.max(bounds.effectiveLowCutoffHz + 120, bounds.effectiveHighCutoffHz * 0.88),
    0.65,
  );
  const resCoeffs = makePeakingCoeffs(
    safeSampleRate,
    profile.resonanceHz,
    profile.resonanceQ,
    config.enclosureResonanceDb,
  );

  const hpL = createBiquadState();
  const hpR = createBiquadState();
  const lpL = createBiquadState();
  const lpR = createBiquadState();
  const wallLpL = createBiquadState();
  const wallLpR = createBiquadState();
  const resL = createBiquadState();
  const resR = createBiquadState();

  // DC blocker state (post cone saturation, ~15 Hz cutoff)
  const dcR = Math.exp((-2 * Math.PI * 15) / safeSampleRate);
  let dcPrevInL = 0;
  let dcPrevOutL = 0;
  let dcPrevInR = 0;
  let dcPrevOutR = 0;

  // Deterministic stereo early-reflection / slapback ring buffers
  const primaryTapSamples = Math.max(
    1,
    Math.round((config.slapbackMs / 1000) * safeSampleRate),
  );
  const secondaryTapSamples = Math.max(
    primaryTapSamples + 1,
    Math.round(primaryTapSamples * profile.scatterRatio),
  );
  const ringSize = secondaryTapSamples + 4;
  const delayBufL = new Float32Array(ringSize);
  const delayBufR = new Float32Array(ringSize);
  let writeIdx = 0;

  const wetMix = config.dryWetMix / 100;
  const dryMix = 1 - wetMix;
  const reflMix = config.earlyReflectionMix / 100;
  const coneDriveNorm = config.coneDrivePct / 100;
  const coneDriveGain = 1 + coneDriveNorm * 4.5;
  const wallRatio = config.wallOcclusionPct / 100;

  // Perceptual distance + wall attenuation (bounded so signal stays audible in film mix)
  const totalEnvLossDb = Math.min(
    14,
    bounds.airAbsorptionLossDb * 0.45 + bounds.wallAttenuationDb * 0.55,
  );
  const envGain = dbToLinear(-totalEnvLossDb);

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  let outSqSum = 0;
  let reflSqSum = 0;
  let coneDiffSqSum = 0;
  let peakLinear = 0;

  for (let i = 0; i < length; i += 1) {
    const dryL = leftInput[i];
    const dryR = rightInput[i];

    // 1. Mode-calibrated stereo width narrowing (small speakers / distant rooms collapse stereo)
    const mid = 0.5 * (dryL + dryR);
    const side = 0.5 * (dryL - dryR) * profile.stereoSpread;
    let sigL = mid + side;
    let sigR = mid - side;

    // 2. Physical speaker enclosure bandpass + cabinet resonance
    sigL = applyBiquad(sigL, hpCoeffs, hpL);
    sigR = applyBiquad(sigR, hpCoeffs, hpR);
    sigL = applyBiquad(sigL, lpCoeffs, lpL);
    sigR = applyBiquad(sigR, lpCoeffs, lpR);

    // Extra wall occlusion slope when wallOcclusionPct > 0
    if (wallRatio > 0.01) {
      const occludedL = applyBiquad(sigL, wallLpCoeffs, wallLpL);
      const occludedR = applyBiquad(sigR, wallLpCoeffs, wallLpR);
      sigL = sigL * (1 - wallRatio) + occludedL * wallRatio;
      sigR = sigR * (1 - wallRatio) + occludedR * wallRatio;
    }

    if (config.enclosureResonanceDb > 0.05) {
      sigL = applyBiquad(sigL, resCoeffs, resL);
      sigR = applyBiquad(sigR, resCoeffs, resR);
    }

    // 3. Speaker cone breakup saturation + DC blocker
    if (coneDriveNorm > 0.005) {
      const preL = sigL;
      const preR = sigR;
      const asym = profile.coneAsymmetry * coneDriveNorm;
      const drivenL = Math.tanh(preL * coneDriveGain + asym * preL * preL) / Math.tanh(coneDriveGain);
      const drivenR = Math.tanh(preR * coneDriveGain + asym * preR * preR) / Math.tanh(coneDriveGain);

      // 15 Hz DC blocker
      const blockedL = drivenL - dcPrevInL + dcR * dcPrevOutL;
      dcPrevInL = drivenL;
      dcPrevOutL = blockedL;
      const blockedR = drivenR - dcPrevInR + dcR * dcPrevOutR;
      dcPrevInR = drivenR;
      dcPrevOutR = blockedR;

      sigL = preL * (1 - coneDriveNorm) + blockedL * coneDriveNorm;
      sigR = preR * (1 - coneDriveNorm) + blockedR * coneDriveNorm;
      const diffL = sigL - preL;
      const diffR = sigR - preR;
      coneDiffSqSum += 0.5 * (diffL * diffL + diffR * diffR);
    }

    // 4. Deterministic early reflection slapback & spatial scatter
    const readPrimary = (writeIdx - primaryTapSamples + ringSize) % ringSize;
    const readSecondary = (writeIdx - secondaryTapSamples + ringSize) % ringSize;
    const reflL = 0.65 * delayBufL[readPrimary] + 0.35 * delayBufR[readSecondary];
    const reflR = 0.65 * delayBufR[readPrimary] + 0.35 * delayBufL[readSecondary];

    const fb = profile.reflectionFeedback * reflMix;
    delayBufL[writeIdx] = sigL + reflR * fb;
    delayBufR[writeIdx] = sigR + reflL * fb;
    writeIdx = (writeIdx + 1) % ringSize;

    const wetL = (sigL * (1 - reflMix * 0.35) + reflL * reflMix * 0.75) * envGain;
    const wetR = (sigR * (1 - reflMix * 0.35) + reflR * reflMix * 0.75) * envGain;
    reflSqSum += 0.5 * (reflL * reflL + reflR * reflR) * reflMix * reflMix;

    // 5. Parallel dry/wet blend + Float32 soft-knee ceiling strictly <= 0.99
    const finalL = Math.fround(softKneeCeiling(dryL * dryMix + wetL * wetMix));
    const finalR = Math.fround(softKneeCeiling(dryR * dryMix + wetR * wetMix));

    outLeft[i] = finalL;
    outRight[i] = finalR;

    outSqSum += 0.5 * (finalL * finalL + finalR * finalR);
    const al = Math.abs(finalL);
    const ar = Math.abs(finalR);
    if (al > peakLinear) peakLinear = al;
    if (ar > peakLinear) peakLinear = ar;
  }

  const outRms = Math.sqrt(outSqSum / length);
  const reflRms = Math.sqrt(reflSqSum / length);
  const coneDiffRms = Math.sqrt(coneDiffSqSum / length);
  const denom = Math.max(0.01, inputStats.rms);

  const telemetry: AudioAcousticWorldizerTelemetry = Object.freeze({
    bypassed: false,
    mode: config.mode,
    modeLabel: getAudioAcousticWorldizerModeLabel(config.mode),
    inputRmsDbfs: linearToDbfs(inputStats.rms),
    outputRmsDbfs: linearToDbfs(outRms),
    peakLinear: roundTo(peakLinear, 4),
    peakCeilingSafe: peakLinear <= CEILING_LINEAR + 1e-6,
    effectiveLowCutoffHz: bounds.effectiveLowCutoffHz,
    effectiveHighCutoffHz: bounds.effectiveHighCutoffHz,
    airAbsorptionLossDb: bounds.airAbsorptionLossDb,
    wallAttenuationDb: bounds.wallAttenuationDb,
    earlyReflectionRatio: roundTo(Math.min(1, reflRms / denom), 4),
    coneHarmonicRatio: roundTo(Math.min(1, coneDiffRms / denom), 4),
  });

  return Object.freeze({
    bypassed: false,
    left: outLeft,
    right: outRight,
    config,
    telemetry,
  });
}

/**
 * Deterministic telemetry analyzer for a stereo audio buffer and config.
 */
export function analyzeAudioAcousticWorldizerTelemetry(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  configInput?: Partial<AudioAcousticWorldizerConfig> | null,
): Readonly<AudioAcousticWorldizerTelemetry> {
  return processAudioAcousticWorldizerStereo(
    leftInput,
    rightInput,
    sampleRate,
    configInput,
  ).telemetry;
}

/**
 * Builds an injection-safe, bounded numeric FFmpeg audio filtergraph approximating
 * the configured diegetic speaker bandpass, cabinet resonance, distance/wall
 * attenuation, slapback early reflections, and soft ceiling limiter.
 * Returns `'anull'` on bypass.
 */
export function buildAudioAcousticWorldizerFiltergraph(
  configInput?: Partial<AudioAcousticWorldizerConfig> | null,
): string {
  const config = sanitizeAudioAcousticWorldizerConfig(configInput);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'anull';
  }

  const profile = getModeAcousticProfile(config.mode);
  const bounds = computeEffectiveAcousticBounds(config, profile);
  const wetScale = config.dryWetMix / 100;
  const filters: string[] = [];

  // 1. Enclosure high-pass and distance/wall-adjusted low-pass
  filters.push(`highpass=f=${bounds.effectiveLowCutoffHz}:p=2`);
  filters.push(`lowpass=f=${bounds.effectiveHighCutoffHz}:p=2`);

  // 2. Cabinet / horn / room resonance peak
  const resGainDb = roundTo(config.enclosureResonanceDb * wetScale, 2);
  if (resGainDb > 0.05) {
    filters.push(
      `equalizer=f=${profile.resonanceHz}:t=q:w=${profile.resonanceQ}:g=${resGainDb}`,
    );
  }

  // 3. Slapback early reflections & spatial scatter
  if (config.earlyReflectionMix > 0.5) {
    const primaryMs = Math.max(5, Math.round(config.slapbackMs));
    const secondaryMs = Math.min(250, Math.round(primaryMs * profile.scatterRatio));
    const decayPrimary = roundTo(
      Math.min(0.85, (config.earlyReflectionMix / 100) * 0.55 * wetScale),
      2,
    );
    const decaySecondary = roundTo(Math.max(0.05, decayPrimary * 0.6), 2);
    filters.push(
      `aecho=0.85:0.82:${primaryMs}|${secondaryMs}:${decayPrimary}|${decaySecondary}`,
    );
  }

  // 4. Distance + wall occlusion perceptual attenuation
  const envLossDb = roundTo(
    Math.min(14, (bounds.airAbsorptionLossDb * 0.45 + bounds.wallAttenuationDb * 0.55) * wetScale),
    2,
  );
  if (envLossDb > 0.05) {
    filters.push(`volume=-${envLossDb.toFixed(2)}dB`);
  }

  // 5. Soft ceiling limiter <= 0.99
  filters.push(`alimiter=limit=${CEILING_LINEAR}:attack=4:release=45`);

  return filters.join(',');
}

/**
 * Concise deterministic status summary for UI readouts & telemetry.
 */
export function summarizeAudioAcousticWorldizerConfig(
  configInput?: Partial<AudioAcousticWorldizerConfig> | null,
): string {
  const config = sanitizeAudioAcousticWorldizerConfig(configInput);
  if (!config.enabled || config.dryWetMix <= 0) {
    return 'Bypass (dry stereo)';
  }
  const modeLabel = getAudioAcousticWorldizerModeLabel(config.mode);
  return `${modeLabel} · Band ${config.speakerCutoffLowHz}–${config.speakerCutoffHighHz}Hz · Res +${config.enclosureResonanceDb.toFixed(1)}dB · Dist ${config.distanceMeters.toFixed(1)}m · Wall ${Math.round(config.wallOcclusionPct)}% · Refl ${Math.round(config.earlyReflectionMix)}% (${Math.round(config.slapbackMs)}ms) · Cone ${Math.round(config.coneDrivePct)}% · Mix ${Math.round(config.dryWetMix)}%`;
}

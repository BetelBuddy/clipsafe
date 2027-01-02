/**
 * Pro-NLE Phase 133 — Audio Broadcast Rotary Speaker Cabinet, Dual-Rotor Horn/Drum
 * Doppler & Tube Preamp Overdrive Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean stereo DSP & FFmpeg
 * filtergraph synthesis module for classic dual-rotor (horn + bass drum) rotary speaker
 * emulation, 2-band Linkwitz-Riley-style crossover, quadrature fractional-delay Doppler
 * pitch modulation, directional stereo mic panning, warm asymmetric tube preamp overdrive
 * with DC blocker, and wooden cabinet resonance coloration.
 */

export type AudioRotarySpeakerCabinetMode =
  | 'classic-leslie-122'
  | 'chorale-warm-organ'
  | 'tremolo-fast-horn'
  | 'studio-tube-cabinet';

export type AudioRotarySpeakerCabinetPresetId =
  | 'hammond-122-chorale'
  | 'gospel-fast-tremolo'
  | 'vintage-tube-cabinet'
  | 'wide-ambient-rotor';

export interface AudioRotarySpeakerCabinetConfig {
  readonly enabled: boolean;
  readonly mode: AudioRotarySpeakerCabinetMode;
  /** High-frequency horn rotor speed in Hz (0.2..9.0). */
  readonly hornRateHz: number;
  /** Low-frequency bass drum rotor speed in Hz (0.2..7.5). */
  readonly drumRateHz: number;
  /** 2-band Linkwitz-Riley-style horn/drum crossover frequency in Hz (400..1600). */
  readonly crossoverHz: number;
  /** Fractional delay-line Doppler pitch-shift depth (0..1). */
  readonly dopplerDepth: number;
  /** Warm asymmetric tube preamp tanh overdrive amount (0..1). */
  readonly tubeDrive: number;
  /** Stereo microphone capsule spread / directional panning width (0..1). */
  readonly stereoMicSpread: number;
  /** Wooden cabinet body resonance coloration depth (0..1). */
  readonly cabinetResonance: number;
  /** Parallel dry/wet mix ratio (0..1). */
  readonly dryWetMix: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
}

export interface AudioRotarySpeakerCabinetPreset {
  readonly id: AudioRotarySpeakerCabinetPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioRotarySpeakerCabinetConfig>;
}

export interface AudioRotarySpeakerCabinetTelemetry {
  readonly active: boolean;
  readonly mode: AudioRotarySpeakerCabinetMode;
  readonly hornRpm: number;
  readonly drumRpm: number;
  readonly crossoverHz: number;
  readonly dopplerCentsPeak: number;
  readonly tubeHarmonicDrivePct: number;
  readonly stereoWidthPct: number;
  readonly cabinetResonanceDb: number;
  readonly effectiveWetPct: number;
}

export interface AudioRotarySpeakerCabinetStereoOutput {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly hornBandRmsDb: number;
  readonly drumBandRmsDb: number;
  readonly stereoDifferenceDb: number;
  readonly stereoCorrelation: number;
}

export const AUDIO_ROTARY_SPEAKER_CABINET_MODES: ReadonlyArray<AudioRotarySpeakerCabinetMode> =
  Object.freeze([
    'classic-leslie-122',
    'chorale-warm-organ',
    'tremolo-fast-horn',
    'studio-tube-cabinet',
  ]);

export const AUDIO_ROTARY_SPEAKER_CABINET_LIMITS = Object.freeze({
  hornRateMinHz: 0.2,
  hornRateMaxHz: 9.0,
  drumRateMinHz: 0.2,
  drumRateMaxHz: 7.5,
  crossoverMinHz: 400,
  crossoverMaxHz: 1600,
  dopplerDepthMin: 0,
  dopplerDepthMax: 1,
  tubeDriveMin: 0,
  tubeDriveMax: 1,
  stereoMicSpreadMin: 0,
  stereoMicSpreadMax: 1,
  cabinetResonanceMin: 0,
  cabinetResonanceMax: 1,
  dryWetMixMin: 0,
  dryWetMixMax: 1,
  outputTrimMinDb: -12,
  outputTrimMaxDb: 6,
  defaultSampleRate: 48000,
  minSampleRate: 8000,
  maxSampleRate: 192000,
  softKneeCeiling: 0.99,
});

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) return -120;
  return 20 * Math.log10(linear);
}

function softKneeCeiling(sample: number, ceiling: number): number {
  const threshold = ceiling * 0.88;
  const absVal = Math.abs(sample);
  if (absVal <= threshold) return sample;
  const sign = sample < 0 ? -1 : 1;
  const headroom = ceiling - threshold;
  const excess = (absVal - threshold) / headroom;
  const shaped = threshold + headroom * Math.tanh(excess);
  return sign * Math.min(ceiling, shaped);
}

export function sanitizeAudioRotarySpeakerCabinetMode(
  value: unknown,
  fallback: AudioRotarySpeakerCabinetMode = 'classic-leslie-122',
): AudioRotarySpeakerCabinetMode {
  switch (value) {
    case 'classic-leslie-122':
    case 'chorale-warm-organ':
    case 'tremolo-fast-horn':
    case 'studio-tube-cabinet':
      return value;
    default:
      return fallback;
  }
}

export function getAudioRotarySpeakerCabinetModeLabel(
  mode: AudioRotarySpeakerCabinetMode,
): string {
  switch (mode) {
    case 'classic-leslie-122':
      return 'Classic 122';
    case 'chorale-warm-organ':
      return 'Chorale Warm';
    case 'tremolo-fast-horn':
      return 'Tremolo Fast';
    case 'studio-tube-cabinet':
      return 'Studio Tube Cab';
    default:
      return 'Classic 122';
  }
}

function getModeVoiceProfile(mode: AudioRotarySpeakerCabinetMode): {
  readonly hornDopplerScale: number;
  readonly drumDopplerScale: number;
  readonly tubeBias: number;
  readonly cabinetFreqHz: number;
  readonly cabinetQ: number;
  readonly hornAmDepth: number;
  readonly drumAmDepth: number;
} {
  switch (mode) {
    case 'chorale-warm-organ':
      return {
        hornDopplerScale: 0.82,
        drumDopplerScale: 0.72,
        tubeBias: 0.08,
        cabinetFreqHz: 260,
        cabinetQ: 1.15,
        hornAmDepth: 0.34,
        drumAmDepth: 0.24,
      };
    case 'tremolo-fast-horn':
      return {
        hornDopplerScale: 1.22,
        drumDopplerScale: 0.92,
        tubeBias: 0.14,
        cabinetFreqHz: 340,
        cabinetQ: 1.45,
        hornAmDepth: 0.56,
        drumAmDepth: 0.38,
      };
    case 'studio-tube-cabinet':
      return {
        hornDopplerScale: 0.95,
        drumDopplerScale: 0.85,
        tubeBias: 0.2,
        cabinetFreqHz: 295,
        cabinetQ: 1.3,
        hornAmDepth: 0.42,
        drumAmDepth: 0.3,
      };
    case 'classic-leslie-122':
    default:
      return {
        hornDopplerScale: 1.0,
        drumDopplerScale: 0.8,
        tubeBias: 0.12,
        cabinetFreqHz: 310,
        cabinetQ: 1.25,
        hornAmDepth: 0.46,
        drumAmDepth: 0.32,
      };
  }
}

function freezeConfig(
  config: AudioRotarySpeakerCabinetConfig,
): Readonly<AudioRotarySpeakerCabinetConfig> {
  return Object.freeze({ ...config });
}

export function createBypassAudioRotarySpeakerCabinetConfig(): Readonly<AudioRotarySpeakerCabinetConfig> {
  return freezeConfig({
    enabled: false,
    mode: 'classic-leslie-122',
    hornRateHz: 0.8,
    drumRateHz: 0.65,
    crossoverHz: 800,
    dopplerDepth: 0.55,
    tubeDrive: 0.25,
    stereoMicSpread: 0.75,
    cabinetResonance: 0.4,
    dryWetMix: 0,
    outputTrimDb: 0,
  });
}

export function sanitizeAudioRotarySpeakerCabinetConfig(
  input: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): Readonly<AudioRotarySpeakerCabinetConfig> {
  const base = createBypassAudioRotarySpeakerCabinetConfig();
  if (!input || typeof input !== 'object') {
    return base;
  }

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: sanitizeAudioRotarySpeakerCabinetMode(input.mode, base.mode),
    hornRateHz: roundTo(
      clampFinite(
        input.hornRateHz,
        base.hornRateHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.hornRateMinHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.hornRateMaxHz,
      ),
      2,
    ),
    drumRateHz: roundTo(
      clampFinite(
        input.drumRateHz,
        base.drumRateHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.drumRateMinHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.drumRateMaxHz,
      ),
      2,
    ),
    crossoverHz: Math.round(
      clampFinite(
        input.crossoverHz,
        base.crossoverHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.crossoverMinHz,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.crossoverMaxHz,
      ),
    ),
    dopplerDepth: roundTo(
      clampFinite(
        input.dopplerDepth,
        base.dopplerDepth,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.dopplerDepthMin,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.dopplerDepthMax,
      ),
      2,
    ),
    tubeDrive: roundTo(
      clampFinite(
        input.tubeDrive,
        base.tubeDrive,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.tubeDriveMin,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.tubeDriveMax,
      ),
      2,
    ),
    stereoMicSpread: roundTo(
      clampFinite(
        input.stereoMicSpread,
        base.stereoMicSpread,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.stereoMicSpreadMin,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.stereoMicSpreadMax,
      ),
      2,
    ),
    cabinetResonance: roundTo(
      clampFinite(
        input.cabinetResonance,
        base.cabinetResonance,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.cabinetResonanceMin,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.cabinetResonanceMax,
      ),
      2,
    ),
    dryWetMix: roundTo(
      clampFinite(
        input.dryWetMix,
        base.dryWetMix,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.dryWetMixMin,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.dryWetMixMax,
      ),
      2,
    ),
    outputTrimDb: roundTo(
      clampFinite(
        input.outputTrimDb,
        base.outputTrimDb,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.outputTrimMinDb,
        AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.outputTrimMaxDb,
      ),
      1,
    ),
  });
}

export function isAudioRotarySpeakerCabinetBypassed(
  config: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): boolean {
  const safe = sanitizeAudioRotarySpeakerCabinetConfig(config);
  return !safe.enabled || safe.dryWetMix <= 0;
}

export const AUDIO_ROTARY_SPEAKER_CABINET_PRESETS: ReadonlyArray<
  Readonly<AudioRotarySpeakerCabinetPreset>
> = Object.freeze([
  Object.freeze({
    id: 'hammond-122-chorale',
    label: 'Hammond 122 Chorale',
    description:
      'Slow 0.80 Hz horn and 0.65 Hz drum chorale swirl with 800 Hz crossover and gentle 122 tube warmth.',
    config: sanitizeAudioRotarySpeakerCabinetConfig({
      enabled: true,
      mode: 'chorale-warm-organ',
      hornRateHz: 0.8,
      drumRateHz: 0.65,
      crossoverHz: 800,
      dopplerDepth: 0.55,
      tubeDrive: 0.28,
      stereoMicSpread: 0.78,
      cabinetResonance: 0.48,
      dryWetMix: 0.85,
      outputTrimDb: 0,
    }),
  }),
  Object.freeze({
    id: 'gospel-fast-tremolo',
    label: 'Gospel Fast Tremolo',
    description:
      'Energetic 6.40 Hz horn and 5.10 Hz drum tremolo with pronounced Doppler pitch sweep and gritty tube drive.',
    config: sanitizeAudioRotarySpeakerCabinetConfig({
      enabled: true,
      mode: 'tremolo-fast-horn',
      hornRateHz: 6.4,
      drumRateHz: 5.1,
      crossoverHz: 820,
      dopplerDepth: 0.82,
      tubeDrive: 0.58,
      stereoMicSpread: 0.88,
      cabinetResonance: 0.55,
      dryWetMix: 0.92,
      outputTrimDb: -0.5,
    }),
  }),
  Object.freeze({
    id: 'vintage-tube-cabinet',
    label: 'Vintage Tube Cabinet',
    description:
      'Rich asymmetric 6550 tube preamp overdrive and woody birch cabinet resonance with mid-tempo dual-rotor motion.',
    config: sanitizeAudioRotarySpeakerCabinetConfig({
      enabled: true,
      mode: 'studio-tube-cabinet',
      hornRateHz: 2.1,
      drumRateHz: 1.55,
      crossoverHz: 750,
      dopplerDepth: 0.62,
      tubeDrive: 0.76,
      stereoMicSpread: 0.72,
      cabinetResonance: 0.72,
      dryWetMix: 0.88,
      outputTrimDb: -1.0,
    }),
  }),
  Object.freeze({
    id: 'wide-ambient-rotor',
    label: 'Wide Ambient Rotor',
    description:
      'Ultra-wide stereo mic spread with lush slow-drifting dual-rotor Doppler modulation for guitars, synths, and pads.',
    config: sanitizeAudioRotarySpeakerCabinetConfig({
      enabled: true,
      mode: 'classic-leslie-122',
      hornRateHz: 1.25,
      drumRateHz: 0.55,
      crossoverHz: 950,
      dopplerDepth: 0.74,
      tubeDrive: 0.18,
      stereoMicSpread: 1.0,
      cabinetResonance: 0.36,
      dryWetMix: 0.78,
      outputTrimDb: 0,
    }),
  }),
]);

export const AUDIO_ROTARY_SPEAKER_CABINET_PRESET_MAP: ReadonlyMap<
  string,
  Readonly<AudioRotarySpeakerCabinetPreset>
> = new Map(AUDIO_ROTARY_SPEAKER_CABINET_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioRotarySpeakerCabinetPresetById(
  id: unknown,
): Readonly<AudioRotarySpeakerCabinetPreset> | null {
  if (typeof id !== 'string') return null;
  if (!AUDIO_ROTARY_SPEAKER_CABINET_PRESET_MAP.has(id)) return null;
  return AUDIO_ROTARY_SPEAKER_CABINET_PRESET_MAP.get(id) ?? null;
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

function stepBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function designPeakingEq(freqHz: number, sampleRate: number, q: number, gainDb: number): BiquadCoeffs {
  const clampedFreq = Math.min(sampleRate * 0.42, Math.max(40, freqHz));
  const clampedQ = Math.max(0.3, q);
  const a = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * clampedQ);

  const b0 = 1 + alpha * a;
  const b1 = -2 * cosW0;
  const b2 = 1 - alpha * a;
  const a0 = 1 + alpha / a;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha / a;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function readFractionalDelay(
  ring: Float32Array,
  writeIndex: number,
  delaySamples: number,
  mask: number,
): number {
  const maxDelay = ring.length - 2;
  const clampedDelay = Math.min(maxDelay, Math.max(1, delaySamples));
  const intDelay = Math.floor(clampedDelay);
  const frac = clampedDelay - intDelay;
  const idx0 = (writeIndex - intDelay) & mask;
  const idx1 = (idx0 - 1) & mask;
  return ring[idx0] * (1 - frac) + ring[idx1] * frac;
}

/**
 * Pure, non-mutating planar Float32Array stereo rotary speaker cabinet processor.
 * - Bit-identical bypass when `!enabled || dryWetMix <= 0` (or empty buffers).
 * - Asymmetric tube preamp tanh overdrive with DC blocker.
 * - 2-band Linkwitz-Riley-style crossover (cascaded 1-pole LP/HP) splitting horn (HF) & drum (LF).
 * - Independent quadrature LFOs modulating fractional delay-line Doppler pitch shift
 *   and stereo directional mic panning.
 * - Wooden cabinet body resonance coloration + parallel dry/wet mix + output trim + 0.99 soft-knee ceiling.
 */
export function processAudioRotarySpeakerCabinetStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRate: number,
  rawConfig: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): Readonly<AudioRotarySpeakerCabinetStereoOutput> {
  const length = Math.min(leftInput.length, rightInput.length);
  const safeConfig = sanitizeAudioRotarySpeakerCabinetConfig(rawConfig);
  const safeSr = clampFinite(
    sampleRate,
    AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.defaultSampleRate,
    AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.minSampleRate,
    AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.maxSampleRate,
  );

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  if (length === 0 || isAudioRotarySpeakerCabinetBypassed(safeConfig)) {
    let peakAbs = 0;
    let sumL2 = 0;
    let sumR2 = 0;
    let sumLR = 0;
    let sumDiff2 = 0;
    for (let i = 0; i < length; i++) {
      const l = leftInput[i];
      const r = rightInput[i];
      outLeft[i] = l;
      outRight[i] = r;
      const aL = Math.abs(l);
      const aR = Math.abs(r);
      if (aL > peakAbs) peakAbs = aL;
      if (aR > peakAbs) peakAbs = aR;
      sumL2 += l * l;
      sumR2 += r * r;
      sumLR += l * r;
      const d = l - r;
      sumDiff2 += d * d;
    }
    const denom = Math.sqrt(sumL2 * sumR2);
    const corr = denom > 1e-9 ? Math.max(-1, Math.min(1, sumLR / denom)) : 1;
    const diffRms = length > 0 ? Math.sqrt(sumDiff2 / length) : 0;
    const monoRms = length > 0 ? Math.sqrt((sumL2 + sumR2) / (2 * length)) : 0;

    return Object.freeze({
      left: outLeft,
      right: outRight,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 5),
      hornBandRmsDb: roundTo(linearToDb(monoRms * 0.5), 2),
      drumBandRmsDb: roundTo(linearToDb(monoRms * 0.5), 2),
      stereoDifferenceDb: roundTo(linearToDb(diffRms), 2),
      stereoCorrelation: roundTo(corr, 4),
    });
  }

  const profile = getModeVoiceProfile(safeConfig.mode);
  const wetMix = safeConfig.dryWetMix;
  const dryMix = 1 - wetMix;
  const outputGain = dbToLinear(safeConfig.outputTrimDb);

  // Power-of-two delay line capacity (>= 30 ms at 192 kHz = 5760 samples -> 8192)
  const delayCapacity = 8192;
  const delayMask = delayCapacity - 1;
  const hornRing = new Float32Array(delayCapacity);
  const drumRing = new Float32Array(delayCapacity);

  // Base & swing delay lengths in samples for Doppler pitch modulation
  const hornBaseDelaySamples = Math.max(4, safeSr * 0.0042);
  const hornSwingSamples = safeSr * 0.0024 * safeConfig.dopplerDepth * profile.hornDopplerScale;
  const drumBaseDelaySamples = Math.max(4, safeSr * 0.0056);
  const drumSwingSamples = safeSr * 0.0017 * safeConfig.dopplerDepth * profile.drumDopplerScale;

  // 2-band Linkwitz-Riley-style crossover coefficient (cascaded 1-pole LP for LR2-style slope)
  const xoverAlpha = 1 - Math.exp((-2 * Math.PI * safeConfig.crossoverHz) / safeSr);
  let lpStage1 = 0;
  let lpStage2 = 0;

  // Tube preamp asymmetric tanh overdrive + DC blocker state
  const driveGain = 1 + safeConfig.tubeDrive * 5.2;
  const tubeBias = safeConfig.tubeDrive * profile.tubeBias;
  const tubeNorm = 1 / Math.tanh(driveGain + Math.abs(tubeBias));
  const dcR = 0.9965;
  let dcPrevIn = 0;
  let dcPrevOut = 0;

  // Cabinet resonance peaking EQ for L and R
  const cabinetGainDb = safeConfig.cabinetResonance * 4.8;
  const cabCoeffs = designPeakingEq(profile.cabinetFreqHz, safeSr, profile.cabinetQ, cabinetGainDb);
  const cabStateL = createBiquadState();
  const cabStateR = createBiquadState();

  const hornPhaseInc = (2 * Math.PI * safeConfig.hornRateHz) / safeSr;
  const drumPhaseInc = (2 * Math.PI * safeConfig.drumRateHz) / safeSr;
  let hornPhase = 0;
  let drumPhase = Math.PI * 0.35; // Deterministic non-aligned starting offset

  const spread = safeConfig.stereoMicSpread;
  const hornAm = profile.hornAmDepth * (0.35 + 0.65 * spread);
  const drumAm = profile.drumAmDepth * (0.35 + 0.65 * spread);

  let writeIdx = 0;
  let peakAbs = 0;
  let sumHorn2 = 0;
  let sumDrum2 = 0;
  let sumL2 = 0;
  let sumR2 = 0;
  let sumLR = 0;
  let sumDiff2 = 0;

  for (let i = 0; i < length; i++) {
    const dryL = leftInput[i];
    const dryR = rightInput[i];
    const monoIn = 0.5 * (dryL + dryR);

    // 1. Warm asymmetric tube preamp overdrive + DC blocker
    let preamped = monoIn;
    if (safeConfig.tubeDrive > 0) {
      const driven = Math.tanh(monoIn * driveGain + tubeBias) * tubeNorm;
      const dcBlocked = driven - dcPrevIn + dcR * dcPrevOut;
      dcPrevIn = driven;
      dcPrevOut = dcBlocked;
      preamped = monoIn * (1 - safeConfig.tubeDrive * 0.35) + dcBlocked * (safeConfig.tubeDrive * 0.35 + 0.65);
    }

    // 2. 2-band Linkwitz-Riley-style crossover (drum LF vs horn HF)
    lpStage1 += xoverAlpha * (preamped - lpStage1);
    lpStage2 += xoverAlpha * (lpStage1 - lpStage2);
    const drumBand = lpStage2;
    const hornBand = preamped - drumBand;

    sumHorn2 += hornBand * hornBand;
    sumDrum2 += drumBand * drumBand;

    // 3. Write bands into circular delay lines
    hornRing[writeIdx] = hornBand;
    drumRing[writeIdx] = drumBand;

    // 4. Quadrature LFOs for left & right capsule Doppler delay and directional amplitude
    const sinH = Math.sin(hornPhase);
    const cosH = Math.cos(hornPhase);
    const sinD = Math.sin(drumPhase);
    const cosD = Math.cos(drumPhase);

    // Left & right capsules separated in angle proportionally to stereoMicSpread
    const hornDelayL = hornBaseDelaySamples + hornSwingSamples * sinH;
    const hornDelayR =
      hornBaseDelaySamples + hornSwingSamples * (sinH * (1 - spread) + cosH * spread);
    const drumDelayL = drumBaseDelaySamples + drumSwingSamples * sinD;
    const drumDelayR =
      drumBaseDelaySamples + drumSwingSamples * (sinD * (1 - spread) - cosD * spread);

    const hornDopplerL = readFractionalDelay(hornRing, writeIdx, hornDelayL, delayMask);
    const hornDopplerR = readFractionalDelay(hornRing, writeIdx, hornDelayR, delayMask);
    const drumDopplerL = readFractionalDelay(drumRing, writeIdx, drumDelayL, delayMask);
    const drumDopplerR = readFractionalDelay(drumRing, writeIdx, drumDelayR, delayMask);

    // Directional amplitude panning (capsule facing horn/drum)
    const hornGainL = 1 + hornAm * cosH;
    const hornGainR = 1 + hornAm * (cosH * (1 - spread) - sinH * spread);
    const drumGainL = 1 + drumAm * cosD;
    const drumGainR = 1 + drumAm * (cosD * (1 - spread) + sinD * spread);

    let wetL = hornDopplerL * hornGainL + drumDopplerL * drumGainL;
    let wetR = hornDopplerR * hornGainR + drumDopplerR * drumGainR;

    // 5. Wooden cabinet resonance coloration
    if (safeConfig.cabinetResonance > 0) {
      wetL = stepBiquad(wetL, cabCoeffs, cabStateL);
      wetR = stepBiquad(wetR, cabCoeffs, cabStateR);
    }

    // 6. Parallel dry/wet mix, output trim, and Float32 soft-knee ceiling (<= 0.99)
    const mixedL = (dryL * dryMix + wetL * wetMix) * outputGain;
    const mixedR = (dryR * dryMix + wetR * wetMix) * outputGain;

    const finalL = softKneeCeiling(mixedL, AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.softKneeCeiling);
    const finalR = softKneeCeiling(mixedR, AUDIO_ROTARY_SPEAKER_CABINET_LIMITS.softKneeCeiling);

    outLeft[i] = finalL;
    outRight[i] = finalR;

    const aL = Math.abs(finalL);
    const aR = Math.abs(finalR);
    if (aL > peakAbs) peakAbs = aL;
    if (aR > peakAbs) peakAbs = aR;

    sumL2 += finalL * finalL;
    sumR2 += finalR * finalR;
    sumLR += finalL * finalR;
    const diff = finalL - finalR;
    sumDiff2 += diff * diff;

    writeIdx = (writeIdx + 1) & delayMask;
    hornPhase += hornPhaseInc;
    if (hornPhase >= 2 * Math.PI) hornPhase -= 2 * Math.PI;
    drumPhase += drumPhaseInc;
    if (drumPhase >= 2 * Math.PI) drumPhase -= 2 * Math.PI;
  }

  const denom = Math.sqrt(sumL2 * sumR2);
  const corr = denom > 1e-9 ? Math.max(-1, Math.min(1, sumLR / denom)) : 1;
  const hornRms = Math.sqrt(sumHorn2 / length);
  const drumRms = Math.sqrt(sumDrum2 / length);
  const diffRms = Math.sqrt(sumDiff2 / length);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 5),
    hornBandRmsDb: roundTo(linearToDb(hornRms), 2),
    drumBandRmsDb: roundTo(linearToDb(drumRms), 2),
    stereoDifferenceDb: roundTo(linearToDb(diffRms), 2),
    stereoCorrelation: roundTo(corr, 4),
  });
}

/**
 * Deterministic, deeply frozen rotary speaker cabinet telemetry.
 */
export function analyzeAudioRotarySpeakerCabinetTelemetry(
  rawConfig: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): Readonly<AudioRotarySpeakerCabinetTelemetry> {
  const safe = sanitizeAudioRotarySpeakerCabinetConfig(rawConfig);
  const active = !isAudioRotarySpeakerCabinetBypassed(safe);
  const profile = getModeVoiceProfile(safe.mode);

  // Peak Doppler pitch deviation in cents: delta_f / f = 2*pi*f_mod * swing_sec
  const swingSec = 0.0024 * safe.dopplerDepth * profile.hornDopplerScale;
  const maxFreqRatio = 1 + 2 * Math.PI * safe.hornRateHz * swingSec;
  const dopplerCentsPeak = active ? roundTo(1200 * Math.log2(Math.max(1, maxFreqRatio)), 1) : 0;

  return Object.freeze({
    active,
    mode: safe.mode,
    hornRpm: roundTo(safe.hornRateHz * 60, 1),
    drumRpm: roundTo(safe.drumRateHz * 60, 1),
    crossoverHz: safe.crossoverHz,
    dopplerCentsPeak,
    tubeHarmonicDrivePct: active ? Math.round(safe.tubeDrive * 100) : 0,
    stereoWidthPct: active ? Math.round(safe.stereoMicSpread * 100) : 0,
    cabinetResonanceDb: active ? roundTo(safe.cabinetResonance * 4.8, 1) : 0,
    effectiveWetPct: active ? Math.round(safe.dryWetMix * 100) : 0,
  });
}

/**
 * Bounded, deterministic, numeric-only FFmpeg audio filtergraph builder for rotary speaker
 * cabinet processing. Returns `'anull'` on bypass.
 */
export function buildAudioRotarySpeakerCabinetFiltergraph(
  rawConfig: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): string {
  const safe = sanitizeAudioRotarySpeakerCabinetConfig(rawConfig);
  if (isAudioRotarySpeakerCabinetBypassed(safe)) {
    return 'anull';
  }

  const parts: string[] = [];

  // Gentle band conditioning around crossover & cabinet body
  const lowpassHz = Math.round(
    Math.min(18000, Math.max(4500, 14500 - safe.cabinetResonance * 3200)),
  );
  const highpassHz = Math.round(Math.min(120, Math.max(30, 35 + safe.cabinetResonance * 35)));
  parts.push(`highpass=f=${highpassHz}`);
  parts.push(`lowpass=f=${lowpassHz}`);

  // Doppler vibrato modulation driven by horn rate & Doppler depth
  if (safe.dopplerDepth > 0) {
    const vibFreq = roundTo(Math.min(9.0, Math.max(0.2, safe.hornRateHz)), 2);
    const vibDepth = roundTo(Math.min(0.85, Math.max(0.05, safe.dopplerDepth * 0.65 * safe.dryWetMix)), 3);
    parts.push(`vibrato=f=${vibFreq}:d=${vibDepth}`);
  }

  // Dual-rotor directional amplitude & stereo pulsation
  const pulseHz = roundTo(Math.min(9.0, Math.max(0.2, (safe.hornRateHz + safe.drumRateHz) * 0.5)), 2);
  const pulseAmount = roundTo(
    Math.min(0.95, Math.max(0.1, (0.35 + safe.stereoMicSpread * 0.5) * safe.dryWetMix)),
    3,
  );
  const offsetR = roundTo(Math.min(0.5, Math.max(0.05, 0.25 + safe.stereoMicSpread * 0.25)), 3);
  parts.push(`apulsator=mode=sine:hz=${pulseHz}:amount=${pulseAmount}:offset_r=${offsetR}`);

  // Stereo microphone spread via stereotools
  const mlev = roundTo(1 - safe.stereoMicSpread * 0.12, 3);
  const slev = roundTo(0.85 + safe.stereoMicSpread * 0.65, 3);
  parts.push(`stereotools=mlev=${mlev}:slev=${slev}`);

  // Output trim + safety brickwall limiter strictly <= 0.99
  if (safe.outputTrimDb !== 0) {
    parts.push(`volume=${safe.outputTrimDb.toFixed(1)}dB`);
  }
  parts.push('alimiter=limit=0.99:level=false');

  return parts.join(',');
}

/**
 * Concise, human-readable summary string for live status & aria-live announcements.
 */
export function summarizeAudioRotarySpeakerCabinetConfig(
  rawConfig: Partial<AudioRotarySpeakerCabinetConfig> | null | undefined,
): string {
  const safe = sanitizeAudioRotarySpeakerCabinetConfig(rawConfig);
  if (isAudioRotarySpeakerCabinetBypassed(safe)) {
    return 'Bypass (rotary speaker cabinet off)';
  }
  const modeLabel = getAudioRotarySpeakerCabinetModeLabel(safe.mode);
  const wetPct = Math.round(safe.dryWetMix * 100);
  const drivePct = Math.round(safe.tubeDrive * 100);
  const trimStr =
    safe.outputTrimDb === 0
      ? '0.0dB'
      : `${safe.outputTrimDb > 0 ? '+' : ''}${safe.outputTrimDb.toFixed(1)}dB`;
  return `${modeLabel} · Horn ${safe.hornRateHz.toFixed(2)}Hz / Drum ${safe.drumRateHz.toFixed(2)}Hz · Xover ${safe.crossoverHz}Hz · Tube ${drivePct}% · Mix ${wetPct}% · Trim ${trimStr}`;
}

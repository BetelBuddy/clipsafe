/**
 * Pro-NLE Phase 135 — Audio Broadcast 16-Band Analog Vocoder, Carrier Synth Formant Bank
 * & Unvoiced Sibilance Bypass Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean stereo DSP & FFmpeg
 * filtergraph synthesis module for 16-band log-spaced analog vocoding, detuned stereo
 * carrier synthesis, formant-shifted synthesis filter bank, fast-attack/adjustable-release
 * per-band envelope followers, high-frequency unvoiced sibilance bypass, and soft-knee
 * safety limiting (<= 0.99).
 */

export type AudioAnalogVocoderBankMode =
  | 'classic-16-band'
  | 'robot-saw-carrier'
  | 'choir-formant-pad'
  | 'broadcast-sibilance-blend';

export type AudioAnalogVocoderBankPresetId =
  | 'vintage-16-band-talkbox'
  | 'cyber-robot-saw'
  | 'lush-choir-pad'
  | 'broadcast-clarity-blend';

export interface AudioAnalogVocoderBankConfig {
  readonly enabled: boolean;
  readonly mode: AudioAnalogVocoderBankMode;
  /** Carrier synthesizer fundamental pitch in Hz (55..440). */
  readonly carrierPitchHz: number;
  /** Stereo carrier detune spread in cents (0..50). */
  readonly carrierDetuneCents: number;
  /** Synthesis filter bank formant shift in semitones (-12..12). */
  readonly formantShiftSemitones: number;
  /** 16-band analysis/synthesis bandpass filter Q resonance (1.5..12.0). */
  readonly bandQ: number;
  /** Per-band modulator envelope follower release time in ms (5..250). */
  readonly envelopeReleaseMs: number;
  /** High-frequency unvoiced sibilance detector threshold (0.02..0.6). */
  readonly sibilanceBypassThreshold: number;
  /** Unvoiced consonant sibilance bypass blend amount (0..1). */
  readonly sibilanceBypassMix: number;
  /** Parallel dry/wet mix ratio (0..1). */
  readonly dryWetMix: number;
  /** Output trim gain in dB (-12..6). */
  readonly outputTrimDb: number;
}

export interface AudioAnalogVocoderBankPreset {
  readonly id: AudioAnalogVocoderBankPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioAnalogVocoderBankConfig>;
}

export interface AudioAnalogVocoderBankTelemetry {
  readonly active: boolean;
  readonly mode: AudioAnalogVocoderBankMode;
  readonly bandCount: number;
  readonly carrierPitchHz: number;
  readonly carrierDetuneCents: number;
  readonly formantShiftRatio: number;
  readonly bandQ: number;
  readonly envelopeReleaseMs: number;
  readonly sibilanceBypassPct: number;
  readonly effectiveWetPct: number;
}

export interface AudioAnalogVocoderBankStereoOutput {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly vocodedRmsDb: number;
  readonly sibilanceBypassRmsDb: number;
  readonly activeBandEnergyCount: number;
  readonly stereoDifferenceDb: number;
}

export const AUDIO_ANALOG_VOCODER_BANK_BAND_COUNT = 16;

export const AUDIO_ANALOG_VOCODER_BANK_MODES: ReadonlyArray<AudioAnalogVocoderBankMode> =
  Object.freeze([
    'classic-16-band',
    'robot-saw-carrier',
    'choir-formant-pad',
    'broadcast-sibilance-blend',
  ]);

export const AUDIO_ANALOG_VOCODER_BANK_LIMITS = Object.freeze({
  bandCount: 16,
  minBandFreqHz: 120,
  maxBandFreqHz: 7800,
  carrierPitchMinHz: 55,
  carrierPitchMaxHz: 440,
  carrierDetuneMinCents: 0,
  carrierDetuneMaxCents: 50,
  formantShiftMinSt: -12,
  formantShiftMaxSt: 12,
  bandQMin: 1.5,
  bandQMax: 12.0,
  envelopeReleaseMinMs: 5,
  envelopeReleaseMaxMs: 250,
  sibilanceThresholdMin: 0.02,
  sibilanceThresholdMax: 0.6,
  sibilanceMixMin: 0,
  sibilanceMixMax: 1,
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

export function sanitizeAudioAnalogVocoderBankMode(
  value: unknown,
  fallback: AudioAnalogVocoderBankMode = 'classic-16-band',
): AudioAnalogVocoderBankMode {
  switch (value) {
    case 'classic-16-band':
    case 'robot-saw-carrier':
    case 'choir-formant-pad':
    case 'broadcast-sibilance-blend':
      return value;
    default:
      return fallback;
  }
}

export function getAudioAnalogVocoderBankModeLabel(mode: AudioAnalogVocoderBankMode): string {
  switch (mode) {
    case 'classic-16-band':
      return 'Classic 16-Band';
    case 'robot-saw-carrier':
      return 'Robot Saw';
    case 'choir-formant-pad':
      return 'Choir Formant';
    case 'broadcast-sibilance-blend':
      return 'Broadcast Blend';
    default:
      return 'Classic 16-Band';
  }
}

interface ModeCarrierProfile {
  readonly sawWeight: number;
  readonly pulseWeight: number;
  readonly fifthWeight: number;
  readonly octaveWeight: number;
  readonly attackMs: number;
  readonly carrierGain: number;
}

function getModeCarrierProfile(mode: AudioAnalogVocoderBankMode): ModeCarrierProfile {
  switch (mode) {
    case 'robot-saw-carrier':
      return {
        sawWeight: 0.72,
        pulseWeight: 0.45,
        fifthWeight: 0.12,
        octaveWeight: 0.28,
        attackMs: 2.5,
        carrierGain: 2.8,
      };
    case 'choir-formant-pad':
      return {
        sawWeight: 0.48,
        pulseWeight: 0.2,
        fifthWeight: 0.42,
        octaveWeight: 0.36,
        attackMs: 8.0,
        carrierGain: 2.5,
      };
    case 'broadcast-sibilance-blend':
      return {
        sawWeight: 0.52,
        pulseWeight: 0.34,
        fifthWeight: 0.18,
        octaveWeight: 0.22,
        attackMs: 3.5,
        carrierGain: 2.4,
      };
    case 'classic-16-band':
    default:
      return {
        sawWeight: 0.62,
        pulseWeight: 0.32,
        fifthWeight: 0.24,
        octaveWeight: 0.26,
        attackMs: 4.0,
        carrierGain: 2.6,
      };
  }
}

function freezeConfig(
  config: AudioAnalogVocoderBankConfig,
): Readonly<AudioAnalogVocoderBankConfig> {
  return Object.freeze({ ...config });
}

export function createBypassAudioAnalogVocoderBankConfig(): Readonly<AudioAnalogVocoderBankConfig> {
  return freezeConfig({
    enabled: false,
    mode: 'classic-16-band',
    carrierPitchHz: 110,
    carrierDetuneCents: 12,
    formantShiftSemitones: 0,
    bandQ: 4.5,
    envelopeReleaseMs: 35,
    sibilanceBypassThreshold: 0.18,
    sibilanceBypassMix: 0.45,
    dryWetMix: 0,
    outputTrimDb: 0,
  });
}

export function sanitizeAudioAnalogVocoderBankConfig(
  input: Partial<AudioAnalogVocoderBankConfig> | null | undefined,
): Readonly<AudioAnalogVocoderBankConfig> {
  const base = createBypassAudioAnalogVocoderBankConfig();
  if (!input || typeof input !== 'object') return base;
  const L = AUDIO_ANALOG_VOCODER_BANK_LIMITS;

  return freezeConfig({
    enabled: Boolean(input.enabled),
    mode: sanitizeAudioAnalogVocoderBankMode(input.mode, base.mode),
    carrierPitchHz: roundTo(
      clampFinite(input.carrierPitchHz, base.carrierPitchHz, L.carrierPitchMinHz, L.carrierPitchMaxHz),
      1,
    ),
    carrierDetuneCents: roundTo(
      clampFinite(
        input.carrierDetuneCents,
        base.carrierDetuneCents,
        L.carrierDetuneMinCents,
        L.carrierDetuneMaxCents,
      ),
      1,
    ),
    formantShiftSemitones: roundTo(
      clampFinite(
        input.formantShiftSemitones,
        base.formantShiftSemitones,
        L.formantShiftMinSt,
        L.formantShiftMaxSt,
      ),
      1,
    ),
    bandQ: roundTo(clampFinite(input.bandQ, base.bandQ, L.bandQMin, L.bandQMax), 2),
    envelopeReleaseMs: roundTo(
      clampFinite(
        input.envelopeReleaseMs,
        base.envelopeReleaseMs,
        L.envelopeReleaseMinMs,
        L.envelopeReleaseMaxMs,
      ),
      1,
    ),
    sibilanceBypassThreshold: roundTo(
      clampFinite(
        input.sibilanceBypassThreshold,
        base.sibilanceBypassThreshold,
        L.sibilanceThresholdMin,
        L.sibilanceThresholdMax,
      ),
      3,
    ),
    sibilanceBypassMix: roundTo(
      clampFinite(input.sibilanceBypassMix, base.sibilanceBypassMix, L.sibilanceMixMin, L.sibilanceMixMax),
      2,
    ),
    dryWetMix: roundTo(
      clampFinite(input.dryWetMix, base.dryWetMix, L.dryWetMixMin, L.dryWetMixMax),
      2,
    ),
    outputTrimDb: roundTo(
      clampFinite(input.outputTrimDb, base.outputTrimDb, L.outputTrimMinDb, L.outputTrimMaxDb),
      1,
    ),
  });
}

export function isAudioAnalogVocoderBankBypassed(
  config: Readonly<AudioAnalogVocoderBankConfig>,
): boolean {
  return !config.enabled || config.dryWetMix <= 0;
}

export const AUDIO_ANALOG_VOCODER_BANK_PRESETS: ReadonlyArray<AudioAnalogVocoderBankPreset> =
  Object.freeze([
    Object.freeze({
      id: 'vintage-16-band-talkbox' as const,
      label: 'Vintage 16-Band',
      description:
        'Classic 1970s 16-band analog vocoder with warm 110 Hz sawtooth carrier, crisp consonant sibilance bypass, and balanced 35 ms envelope release.',
      config: sanitizeAudioAnalogVocoderBankConfig({
        enabled: true,
        mode: 'classic-16-band',
        carrierPitchHz: 110,
        carrierDetuneCents: 14,
        formantShiftSemitones: 0,
        bandQ: 4.5,
        envelopeReleaseMs: 35,
        sibilanceBypassThreshold: 0.16,
        sibilanceBypassMix: 0.45,
        dryWetMix: 0.9,
        outputTrimDb: 0,
      }),
    }),
    Object.freeze({
      id: 'cyber-robot-saw' as const,
      label: 'Cyber Robot Saw',
      description:
        'Aggressive detuned dual-saw robot carrier at 98 Hz with tight Q 7.5 resonance, snappy 18 ms release, and metallic -2 st formant shift.',
      config: sanitizeAudioAnalogVocoderBankConfig({
        enabled: true,
        mode: 'robot-saw-carrier',
        carrierPitchHz: 98,
        carrierDetuneCents: 24,
        formantShiftSemitones: -2,
        bandQ: 7.5,
        envelopeReleaseMs: 18,
        sibilanceBypassThreshold: 0.22,
        sibilanceBypassMix: 0.3,
        dryWetMix: 0.95,
        outputTrimDb: 0.5,
      }),
    }),
    Object.freeze({
      id: 'lush-choir-pad' as const,
      label: 'Lush Choir Pad',
      description:
        'Wide stereo detuned harmonic choir pad at 146.8 Hz with +3 st upward formant lift and smooth 110 ms lush envelope release.',
      config: sanitizeAudioAnalogVocoderBankConfig({
        enabled: true,
        mode: 'choir-formant-pad',
        carrierPitchHz: 146.8,
        carrierDetuneCents: 34,
        formantShiftSemitones: 3,
        bandQ: 3.6,
        envelopeReleaseMs: 110,
        sibilanceBypassThreshold: 0.24,
        sibilanceBypassMix: 0.25,
        dryWetMix: 0.85,
        outputTrimDb: 0,
      }),
    }),
    Object.freeze({
      id: 'broadcast-clarity-blend' as const,
      label: 'Broadcast Blend',
      description:
        'Vocal-forward broadcast vocoder layer at 130.8 Hz with 70% unvoiced sibilance bypass and 65% parallel dry/wet clarity blend.',
      config: sanitizeAudioAnalogVocoderBankConfig({
        enabled: true,
        mode: 'broadcast-sibilance-blend',
        carrierPitchHz: 130.8,
        carrierDetuneCents: 10,
        formantShiftSemitones: 1,
        bandQ: 4.0,
        envelopeReleaseMs: 28,
        sibilanceBypassThreshold: 0.12,
        sibilanceBypassMix: 0.7,
        dryWetMix: 0.65,
        outputTrimDb: 0,
      }),
    }),
  ]);

export const AUDIO_ANALOG_VOCODER_BANK_PRESET_MAP: ReadonlyMap<
  AudioAnalogVocoderBankPresetId,
  AudioAnalogVocoderBankPreset
> = new Map(AUDIO_ANALOG_VOCODER_BANK_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioAnalogVocoderBankPresetById(
  id: unknown,
): AudioAnalogVocoderBankPreset | null {
  if (typeof id !== 'string') return null;
  const preset = AUDIO_ANALOG_VOCODER_BANK_PRESET_MAP.get(id as AudioAnalogVocoderBankPresetId);
  return preset ?? null;
}

interface BiquadCoeffs {
  readonly b0: number;
  readonly b1: number;
  readonly b2: number;
  readonly a1: number;
  readonly a2: number;
}

function createBandpassCoeffs(centerHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const safeFreq = Math.min(sampleRate * 0.45, Math.max(40, centerHz));
  const safeQ = Math.max(0.7, q);
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * safeQ);
  const a0 = 1 + alpha;
  // Constant 0 dB peak gain bandpass (b0 = alpha / a0)
  return {
    b0: alpha / a0,
    b1: 0,
    b2: -alpha / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function createHighpassCoeffs(cutoffHz: number, q: number, sampleRate: number): BiquadCoeffs {
  const safeFreq = Math.min(sampleRate * 0.45, Math.max(200, cutoffHz));
  const w0 = (2 * Math.PI * safeFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.5, q));
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cosW0) * 0.5) / a0,
    b1: -(1 + cosW0) / a0,
    b2: ((1 + cosW0) * 0.5) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function computeBandCenterFrequencies(bandCount: number, minHz: number, maxHz: number): number[] {
  const freqs: number[] = [];
  const ratio = maxHz / minHz;
  for (let b = 0; b < bandCount; b++) {
    const t = bandCount > 1 ? b / (bandCount - 1) : 0;
    freqs.push(minHz * Math.pow(ratio, t));
  }
  return freqs;
}

function synthCarrierSample(
  phaseBase: number,
  phaseFifth: number,
  phaseOctave: number,
  profile: ModeCarrierProfile,
): number {
  // Band-limited-friendly composite saw + pulse + fifth + octave carrier
  const saw = 2 * (phaseBase - Math.floor(phaseBase + 0.5));
  const pulse = phaseBase - Math.floor(phaseBase) < 0.35 ? 1 : -1;
  const fifthSaw = 2 * (phaseFifth - Math.floor(phaseFifth + 0.5));
  const octaveSaw = 2 * (phaseOctave - Math.floor(phaseOctave + 0.5));
  const norm =
    profile.sawWeight + profile.pulseWeight + profile.fifthWeight + profile.octaveWeight;
  return (
    (saw * profile.sawWeight +
      pulse * profile.pulseWeight +
      fifthSaw * profile.fifthWeight +
      octaveSaw * profile.octaveWeight) /
    Math.max(1e-6, norm)
  );
}

export function processAudioAnalogVocoderBankStereo(
  leftIn: Float32Array,
  rightIn: Float32Array,
  sampleRate: number,
  rawConfig: Partial<AudioAnalogVocoderBankConfig> | Readonly<AudioAnalogVocoderBankConfig>,
): Readonly<AudioAnalogVocoderBankStereoOutput> {
  const config = sanitizeAudioAnalogVocoderBankConfig(rawConfig);
  const length = Math.min(leftIn.length, rightIn.length);
  const safeRate = clampFinite(
    sampleRate,
    AUDIO_ANALOG_VOCODER_BANK_LIMITS.defaultSampleRate,
    AUDIO_ANALOG_VOCODER_BANK_LIMITS.minSampleRate,
    AUDIO_ANALOG_VOCODER_BANK_LIMITS.maxSampleRate,
  );

  if (length === 0 || isAudioAnalogVocoderBankBypassed(config)) {
    const outLeft = new Float32Array(length);
    const outRight = new Float32Array(length);
    let peakAbs = 0;
    for (let i = 0; i < length; i++) {
      const l = leftIn[i];
      const r = rightIn[i];
      outLeft[i] = l;
      outRight[i] = r;
      const absMax = Math.max(Math.abs(l), Math.abs(r));
      if (absMax > peakAbs) peakAbs = absMax;
    }
    return Object.freeze({
      left: outLeft,
      right: outRight,
      bypassed: true,
      peakAbs: roundTo(peakAbs, 5),
      vocodedRmsDb: -120,
      sibilanceBypassRmsDb: -120,
      activeBandEnergyCount: 0,
      stereoDifferenceDb: -120,
    });
  }

  const L = AUDIO_ANALOG_VOCODER_BANK_LIMITS;
  const bandCount = L.bandCount;
  const profile = getModeCarrierProfile(config.mode);
  const bandFreqs = computeBandCenterFrequencies(bandCount, L.minBandFreqHz, L.maxBandFreqHz);
  const formantRatio = Math.pow(2, config.formantShiftSemitones / 12);

  // Analysis & synthesis filter bank coefficients and flat state arrays
  const modCoeffs: BiquadCoeffs[] = [];
  const synCoeffs: BiquadCoeffs[] = [];
  for (let b = 0; b < bandCount; b++) {
    const modFreq = bandFreqs[b];
    const synFreq = Math.min(safeRate * 0.44, Math.max(60, modFreq * formantRatio));
    modCoeffs.push(createBandpassCoeffs(modFreq, config.bandQ, safeRate));
    synCoeffs.push(createBandpassCoeffs(synFreq, config.bandQ, safeRate));
  }

  const modZ1 = new Float64Array(bandCount);
  const modZ2 = new Float64Array(bandCount);
  const envState = new Float64Array(bandCount);
  const bandEnergyAccum = new Float64Array(bandCount);

  const synLZ1 = new Float64Array(bandCount);
  const synLZ2 = new Float64Array(bandCount);
  const synRZ1 = new Float64Array(bandCount);
  const synRZ2 = new Float64Array(bandCount);

  const attackCoeff = Math.exp(-1 / Math.max(1, (profile.attackMs * 0.001) * safeRate));
  const releaseCoeff = Math.exp(
    -1 / Math.max(1, (config.envelopeReleaseMs * 0.001) * safeRate),
  );

  // Unvoiced sibilance highpass (~4800 Hz)
  const sibCoeffs = createHighpassCoeffs(4800, 0.707, safeRate);
  let sibLZ1 = 0;
  let sibLZ2 = 0;
  let sibRZ1 = 0;
  let sibRZ2 = 0;
  let sibEnv = 0;
  let fullEnv = 0;
  const sibEnvSmooth = Math.exp(-1 / Math.max(1, 0.008 * safeRate));

  // Carrier stereo detune frequencies (L slightly flat, R slightly sharp for wide analog chorus)
  const detuneRatioL = Math.pow(2, -config.carrierDetuneCents / 2400);
  const detuneRatioR = Math.pow(2, config.carrierDetuneCents / 2400);
  const incL = (config.carrierPitchHz * detuneRatioL) / safeRate;
  const incR = (config.carrierPitchHz * detuneRatioR) / safeRate;

  let phaseL = 0;
  let phaseFifthL = 0.13;
  let phaseOctL = 0.27;
  let phaseR = 0.37;
  let phaseFifthR = 0.51;
  let phaseOctR = 0.69;

  const outLeft = new Float32Array(length);
  const outRight = new Float32Array(length);

  const wet = config.dryWetMix;
  const dry = 1 - wet;
  const trimGain = dbToLinear(config.outputTrimDb);
  const bandGainNorm = (profile.carrierGain * Math.sqrt(config.bandQ)) / Math.sqrt(bandCount);

  let peakAbs = 0;
  let vocodedSqSum = 0;
  let sibSqSum = 0;
  let diffSqSum = 0;

  for (let i = 0; i < length; i++) {
    const inL = Number.isFinite(leftIn[i]) ? leftIn[i] : 0;
    const inR = Number.isFinite(rightIn[i]) ? rightIn[i] : 0;
    const monoMod = 0.5 * (inL + inR);

    // Advance stereo carrier oscillators deterministically
    phaseL = (phaseL + incL) % 1;
    phaseFifthL = (phaseFifthL + incL * 1.4983) % 1;
    phaseOctL = (phaseOctL + incL * 2.0) % 1;

    phaseR = (phaseR + incR) % 1;
    phaseFifthR = (phaseFifthR + incR * 1.4983) % 1;
    phaseOctR = (phaseOctR + incR * 2.0) % 1;

    const carrierL = synthCarrierSample(phaseL, phaseFifthL, phaseOctL, profile);
    const carrierR = synthCarrierSample(phaseR, phaseFifthR, phaseOctR, profile);

    let vocL = 0;
    let vocR = 0;

    for (let b = 0; b < bandCount; b++) {
      // Modulator bandpass (Direct Form II Transposed)
      const mc = modCoeffs[b];
      const modOut = mc.b0 * monoMod + modZ1[b];
      modZ1[b] = mc.b1 * monoMod - mc.a1 * modOut + modZ2[b];
      modZ2[b] = mc.b2 * monoMod - mc.a2 * modOut;

      const absMod = Math.abs(modOut);
      const prevEnv = envState[b];
      const env =
        absMod > prevEnv
          ? attackCoeff * prevEnv + (1 - attackCoeff) * absMod
          : releaseCoeff * prevEnv + (1 - releaseCoeff) * absMod;
      envState[b] = env;
      bandEnergyAccum[b] += env;

      // Synthesis carrier bandpass L & R
      const sc = synCoeffs[b];
      const carBandL = sc.b0 * carrierL + synLZ1[b];
      synLZ1[b] = sc.b1 * carrierL - sc.a1 * carBandL + synLZ2[b];
      synLZ2[b] = sc.b2 * carrierL - sc.a2 * carBandL;

      const carBandR = sc.b0 * carrierR + synRZ1[b];
      synRZ1[b] = sc.b1 * carrierR - sc.a1 * carBandR + synRZ2[b];
      synRZ2[b] = sc.b2 * carrierR - sc.a2 * carBandR;

      vocL += carBandL * env;
      vocR += carBandR * env;
    }

    vocL *= bandGainNorm;
    vocR *= bandGainNorm;

    // Unvoiced sibilance highpass & ratio-gated consonant bypass
    const hpL = sibCoeffs.b0 * inL + sibLZ1;
    sibLZ1 = sibCoeffs.b1 * inL - sibCoeffs.a1 * hpL + sibLZ2;
    sibLZ2 = sibCoeffs.b2 * inL - sibCoeffs.a2 * hpL;

    const hpR = sibCoeffs.b0 * inR + sibRZ1;
    sibRZ1 = sibCoeffs.b1 * inR - sibCoeffs.a1 * hpR + sibRZ2;
    sibRZ2 = sibCoeffs.b2 * inR - sibCoeffs.a2 * hpR;

    const absHp = 0.5 * (Math.abs(hpL) + Math.abs(hpR));
    sibEnv = sibEnvSmooth * sibEnv + (1 - sibEnvSmooth) * absHp;
    fullEnv = sibEnvSmooth * fullEnv + (1 - sibEnvSmooth) * Math.abs(monoMod);

    const sibRatio = sibEnv / (fullEnv + 1e-4);
    const sibGate =
      sibRatio > config.sibilanceBypassThreshold
        ? Math.min(1, (sibRatio - config.sibilanceBypassThreshold) / 0.25)
        : 0;
    const sibWeight = sibGate * config.sibilanceBypassMix;
    const sibOutL = hpL * sibWeight;
    const sibOutR = hpR * sibWeight;

    const wetL = vocL + sibOutL;
    const wetR = vocR + sibOutR;

    const mixedL = (dry * inL + wet * wetL) * trimGain;
    const mixedR = (dry * inR + wet * wetR) * trimGain;

    const finalL = softKneeCeiling(mixedL, L.softKneeCeiling);
    const finalR = softKneeCeiling(mixedR, L.softKneeCeiling);

    outLeft[i] = finalL;
    outRight[i] = finalR;

    const absMax = Math.max(Math.abs(finalL), Math.abs(finalR));
    if (absMax > peakAbs) peakAbs = absMax;
    vocodedSqSum += 0.5 * (vocL * vocL + vocR * vocR);
    sibSqSum += 0.5 * (sibOutL * sibOutL + sibOutR * sibOutR);
    const diff = finalL - finalR;
    diffSqSum += diff * diff;
  }

  let activeBandEnergyCount = 0;
  for (let b = 0; b < bandCount; b++) {
    if (bandEnergyAccum[b] / length > 1e-4) {
      activeBandEnergyCount += 1;
    }
  }

  const vocodedRmsDb = roundTo(linearToDb(Math.sqrt(vocodedSqSum / length)), 2);
  const sibilanceBypassRmsDb = roundTo(linearToDb(Math.sqrt(sibSqSum / length)), 2);
  const stereoDifferenceDb = roundTo(linearToDb(Math.sqrt(diffSqSum / length)), 2);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 5),
    vocodedRmsDb,
    sibilanceBypassRmsDb,
    activeBandEnergyCount,
    stereoDifferenceDb,
  });
}

export function analyzeAudioAnalogVocoderBankTelemetry(
  rawConfig: Partial<AudioAnalogVocoderBankConfig> | Readonly<AudioAnalogVocoderBankConfig>,
): Readonly<AudioAnalogVocoderBankTelemetry> {
  const config = sanitizeAudioAnalogVocoderBankConfig(rawConfig);
  const active = !isAudioAnalogVocoderBankBypassed(config);
  const formantShiftRatio = roundTo(Math.pow(2, config.formantShiftSemitones / 12), 3);

  return Object.freeze({
    active,
    mode: config.mode,
    bandCount: AUDIO_ANALOG_VOCODER_BANK_BAND_COUNT,
    carrierPitchHz: config.carrierPitchHz,
    carrierDetuneCents: config.carrierDetuneCents,
    formantShiftRatio,
    bandQ: config.bandQ,
    envelopeReleaseMs: config.envelopeReleaseMs,
    sibilanceBypassPct: Math.round(config.sibilanceBypassMix * 100),
    effectiveWetPct: active ? Math.round(config.dryWetMix * 100) : 0,
  });
}

export function buildAudioAnalogVocoderBankFiltergraph(
  rawConfig: Partial<AudioAnalogVocoderBankConfig> | Readonly<AudioAnalogVocoderBankConfig>,
): string {
  const config = sanitizeAudioAnalogVocoderBankConfig(rawConfig);
  if (isAudioAnalogVocoderBankBypassed(config)) {
    return 'anull';
  }

  const formantRatio = Math.pow(2, config.formantShiftSemitones / 12);
  const lowFormantHz = Math.round(Math.min(1800, Math.max(180, 520 * formantRatio)));
  const midFormantHz = Math.round(Math.min(4800, Math.max(600, 1650 * formantRatio)));
  const highFormantHz = Math.round(Math.min(9200, Math.max(1800, 3400 * formantRatio)));
  const tremoloDepth = roundTo(Math.min(0.65, 0.12 + config.dryWetMix * 0.35), 2);
  const vibratoHz = roundTo(Math.min(14, Math.max(0.5, 1.5 + config.carrierDetuneCents * 0.12)), 2);
  const vibratoDepth = roundTo(Math.min(0.55, 0.08 + (config.carrierDetuneCents / 50) * 0.35), 2);
  const sibBoostDb = roundTo(config.sibilanceBypassMix * 4.5, 2);
  const eqGainDb = roundTo(Math.min(7.5, 2.0 + (config.bandQ / 12) * 4.5), 2);
  const eqWidth = roundTo(Math.min(6, Math.max(0.8, config.bandQ * 0.45)), 2);
  const trimDb = roundTo(config.outputTrimDb, 1);

  const stages = [
    `highpass=f=${AUDIO_ANALOG_VOCODER_BANK_LIMITS.minBandFreqHz}`,
    `equalizer=f=${lowFormantHz}:width_type=q:width=${eqWidth}:g=${eqGainDb}`,
    `equalizer=f=${midFormantHz}:width_type=q:width=${eqWidth}:g=${eqGainDb}`,
    `equalizer=f=${highFormantHz}:width_type=q:width=${eqWidth}:g=${roundTo(eqGainDb * 0.85, 2)}`,
    `tremolo=f=${roundTo(Math.min(40, config.carrierPitchHz / 4), 2)}:d=${tremoloDepth}`,
    `vibrato=f=${vibratoHz}:d=${vibratoDepth}`,
  ];

  if (sibBoostDb > 0) {
    stages.push(`treble=g=${sibBoostDb}:f=5200`);
  }
  if (trimDb !== 0) {
    stages.push(`volume=${trimDb}dB`);
  }
  stages.push('alimiter=limit=0.99:level=false');
  return stages.join(',');
}

export function summarizeAudioAnalogVocoderBankConfig(
  rawConfig: Partial<AudioAnalogVocoderBankConfig> | Readonly<AudioAnalogVocoderBankConfig>,
): string {
  const config = sanitizeAudioAnalogVocoderBankConfig(rawConfig);
  if (isAudioAnalogVocoderBankBypassed(config)) {
    return 'Bypass (16-band analog vocoder off)';
  }
  const modeLabel = getAudioAnalogVocoderBankModeLabel(config.mode);
  const formantSign = config.formantShiftSemitones > 0 ? '+' : '';
  const sibPct = Math.round(config.sibilanceBypassMix * 100);
  const mixPct = Math.round(config.dryWetMix * 100);
  return `${modeLabel} · 16-Band · Carrier ${config.carrierPitchHz.toFixed(1)}Hz (±${config.carrierDetuneCents.toFixed(0)}c) · Formant ${formantSign}${config.formantShiftSemitones.toFixed(1)}st · Q ${config.bandQ.toFixed(1)} · Rel ${config.envelopeReleaseMs.toFixed(0)}ms · Sib ${sibPct}% · Mix ${mixPct}%`;
}

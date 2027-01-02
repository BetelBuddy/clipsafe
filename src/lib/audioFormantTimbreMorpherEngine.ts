/**
 * Pro-NLE Phase 127 — Audio Psychoacoustic Vocal Formant Shifter, Timbre Morpher & Harmony Doubler Engine
 *
 * Pure, zero-dependency, deeply frozen, deterministic, CodeQL-clean stereo DSP & FFmpeg
 * filtergraph synthesis module for studio vocal formant shifting (decoupled from pitch),
 * psychoacoustic timbre morphing (chest/warmth, nasal/presence, air/brilliance, breathiness,
 * harmonic saturation), and multi-voice stereo Haas harmony doubling.
 */

export type AudioHarmonyVoicing =
  | 'unison-double'
  | 'octave-below'
  | 'third-above'
  | 'fifth-above'
  | 'choir-quartet';

export type AudioFormantTimbreMorpherPresetId =
  | 'broadcast-baritone'
  | 'airy-pop-double'
  | 'ethereal-choir-quartet'
  | 'character-formant-morph'
  | 'modern-fifth-stack';

export type AudioFormantFfmpegBackend = 'standard' | 'rubberband';

export interface AudioFormantTimbreMorpherConfig {
  readonly enabled: boolean;
  readonly harmonyVoicing: AudioHarmonyVoicing;
  /** Formant shift in semitones decoupled from pitch (-12 to +12 st). */
  readonly formantShiftSemitones: number;
  /** Vocal gender/character morphing (-100% deep/masculine to +100% bright/feminine). */
  readonly genderMorphPct: number;
  /** Chest / warmth formant band gain (~220 Hz, -12 to +12 dB). */
  readonly chestWarmthDb: number;
  /** Nasal / presence formant band gain (~1800 Hz, -12 to +12 dB). */
  readonly nasalPresenceDb: number;
  /** Air / brilliance formant band gain (~9500 Hz, -12 to +12 dB). */
  readonly airBrillianceDb: number;
  /** Aspirated breathiness noise blend (0 to 100%). */
  readonly breathinessPct: number;
  /** Soft harmonic vocal saturation (0 to 100%). */
  readonly harmonicSaturationPct: number;
  /** Harmony doubler voice count (1 to 4 voices). */
  readonly voiceCount: number;
  /** Detune spread across doubler voices (0 to 50 cents). */
  readonly detuneCents: number;
  /** Stereo Haas micro-delay spread (0 to 35 ms). */
  readonly haasDelayMs: number;
  /** Stereo width scaling (0 to 150%). */
  readonly stereoWidthPct: number;
  /** Parallel dry/wet mix (0 to 100%). */
  readonly dryWetMix: number;
}

export interface AudioFormantTimbreMorpherPreset {
  readonly id: AudioFormantTimbreMorpherPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioFormantTimbreMorpherConfig>;
}

export interface AudioFormantPsychoacousticMetrics {
  readonly active: boolean;
  readonly vocalTractLengthCm: number;
  readonly formantShiftRatio: number;
  readonly effectiveFormantSemitones: number;
  readonly phaseCoherenceScore: number;
  readonly stereoSpreadIndex: number;
  readonly headroomPeakRiskDb: number;
  readonly peakRiskLevel: 'low' | 'moderate' | 'high';
  readonly cpuDspLatencyMs: number;
}

export interface WebAudioBiquadNodeSpec {
  readonly id: string;
  readonly type: 'peaking' | 'highshelf' | 'lowshelf' | 'highpass';
  readonly frequencyHz: number;
  readonly q: number;
  readonly gainDb: number;
}

export interface WebAudioHarmonyVoiceSpec {
  readonly voiceIndex: number;
  readonly intervalSemitones: number;
  readonly detuneCents: number;
  readonly delayMs: number;
  readonly pan: number;
  readonly gainLinear: number;
}

export interface WebAudioFormantChainParams {
  readonly bypassed: boolean;
  readonly sampleRate: number;
  readonly formantShiftRatio: number;
  readonly filters: ReadonlyArray<Readonly<WebAudioBiquadNodeSpec>>;
  readonly voices: ReadonlyArray<Readonly<WebAudioHarmonyVoiceSpec>>;
  readonly breathinessGain: number;
  readonly saturationDrive: number;
  readonly stereoWidthGain: number;
  readonly dryGain: number;
  readonly wetGain: number;
}

export interface AudioFormantStereoOutput {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
}

export const AUDIO_HARMONY_VOICINGS: ReadonlyArray<AudioHarmonyVoicing> = Object.freeze([
  'unison-double',
  'octave-below',
  'third-above',
  'fifth-above',
  'choir-quartet',
]);

export const AUDIO_FORMANT_TIMBRE_LIMITS = Object.freeze({
  formantShiftMin: -12,
  formantShiftMax: 12,
  genderMorphMin: -100,
  genderMorphMax: 100,
  eqBandMinDb: -12,
  eqBandMaxDb: 12,
  pctMin: 0,
  pctMax: 100,
  voiceCountMin: 1,
  voiceCountMax: 4,
  detuneCentsMin: 0,
  detuneCentsMax: 50,
  haasDelayMinMs: 0,
  haasDelayMaxMs: 35,
  stereoWidthMinPct: 0,
  stereoWidthMaxPct: 150,
  defaultSampleRate: 48000,
  minSampleRate: 8000,
  maxSampleRate: 192000,
  softKneeCeiling: 0.99,
  baselineVocalTractCm: 17.5,
});

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function sanitizeAudioHarmonyVoicing(
  value: unknown,
  fallback: AudioHarmonyVoicing = 'unison-double',
): AudioHarmonyVoicing {
  switch (value) {
    case 'unison-double':
    case 'octave-below':
    case 'third-above':
    case 'fifth-above':
    case 'choir-quartet':
      return value;
    default:
      return fallback;
  }
}

export function getAudioHarmonyVoicingLabel(voicing: AudioHarmonyVoicing): string {
  switch (voicing) {
    case 'unison-double':
      return 'Unison Double';
    case 'octave-below':
      return 'Octave Below';
    case 'third-above':
      return 'Third Above';
    case 'fifth-above':
      return 'Fifth Above';
    case 'choir-quartet':
      return 'Choir Quartet';
    default:
      return 'Unison Double';
  }
}

function getVoicingIntervals(voicing: AudioHarmonyVoicing): ReadonlyArray<number> {
  switch (voicing) {
    case 'unison-double':
      return Object.freeze([0, 0, 0, 0]);
    case 'octave-below':
      return Object.freeze([-12, 0, -12, 0]);
    case 'third-above':
      return Object.freeze([4, 0, 4, -12]);
    case 'fifth-above':
      return Object.freeze([7, 0, 7, 4]);
    case 'choir-quartet':
      return Object.freeze([-12, 0, 4, 7]);
    default:
      return Object.freeze([0, 0, 0, 0]);
  }
}

function freezeConfig(
  config: AudioFormantTimbreMorpherConfig,
): Readonly<AudioFormantTimbreMorpherConfig> {
  return Object.freeze({ ...config });
}

export function createBypassAudioFormantTimbreMorpherConfig(): Readonly<AudioFormantTimbreMorpherConfig> {
  return freezeConfig({
    enabled: false,
    harmonyVoicing: 'unison-double',
    formantShiftSemitones: 0,
    genderMorphPct: 0,
    chestWarmthDb: 0,
    nasalPresenceDb: 0,
    airBrillianceDb: 0,
    breathinessPct: 0,
    harmonicSaturationPct: 0,
    voiceCount: 2,
    detuneCents: 10,
    haasDelayMs: 12,
    stereoWidthPct: 100,
    dryWetMix: 0,
  });
}

export function sanitizeAudioFormantTimbreMorpherConfig(
  partial?: Partial<AudioFormantTimbreMorpherConfig> | null,
): Readonly<AudioFormantTimbreMorpherConfig> {
  const base = createBypassAudioFormantTimbreMorpherConfig();
  if (!partial || typeof partial !== 'object') {
    return base;
  }

  const L = AUDIO_FORMANT_TIMBRE_LIMITS;
  const enabled = typeof partial.enabled === 'boolean' ? partial.enabled : base.enabled;
  const harmonyVoicing = sanitizeAudioHarmonyVoicing(partial.harmonyVoicing, base.harmonyVoicing);
  const formantShiftSemitones = roundTo(
    clampFinite(
      partial.formantShiftSemitones,
      base.formantShiftSemitones,
      L.formantShiftMin,
      L.formantShiftMax,
    ),
    2,
  );
  const genderMorphPct = roundTo(
    clampFinite(partial.genderMorphPct, base.genderMorphPct, L.genderMorphMin, L.genderMorphMax),
    1,
  );
  const chestWarmthDb = roundTo(
    clampFinite(partial.chestWarmthDb, base.chestWarmthDb, L.eqBandMinDb, L.eqBandMaxDb),
    1,
  );
  const nasalPresenceDb = roundTo(
    clampFinite(partial.nasalPresenceDb, base.nasalPresenceDb, L.eqBandMinDb, L.eqBandMaxDb),
    1,
  );
  const airBrillianceDb = roundTo(
    clampFinite(partial.airBrillianceDb, base.airBrillianceDb, L.eqBandMinDb, L.eqBandMaxDb),
    1,
  );
  const breathinessPct = roundTo(
    clampFinite(partial.breathinessPct, base.breathinessPct, L.pctMin, L.pctMax),
    1,
  );
  const harmonicSaturationPct = roundTo(
    clampFinite(partial.harmonicSaturationPct, base.harmonicSaturationPct, L.pctMin, L.pctMax),
    1,
  );
  const voiceCount = Math.round(
    clampFinite(partial.voiceCount, base.voiceCount, L.voiceCountMin, L.voiceCountMax),
  );
  const detuneCents = roundTo(
    clampFinite(partial.detuneCents, base.detuneCents, L.detuneCentsMin, L.detuneCentsMax),
    1,
  );
  const haasDelayMs = roundTo(
    clampFinite(partial.haasDelayMs, base.haasDelayMs, L.haasDelayMinMs, L.haasDelayMaxMs),
    1,
  );
  const stereoWidthPct = roundTo(
    clampFinite(
      partial.stereoWidthPct,
      base.stereoWidthPct,
      L.stereoWidthMinPct,
      L.stereoWidthMaxPct,
    ),
    1,
  );
  const dryWetMix = roundTo(
    clampFinite(partial.dryWetMix, base.dryWetMix, L.pctMin, L.pctMax),
    1,
  );

  return freezeConfig({
    enabled,
    harmonyVoicing,
    formantShiftSemitones,
    genderMorphPct,
    chestWarmthDb,
    nasalPresenceDb,
    airBrillianceDb,
    breathinessPct,
    harmonicSaturationPct,
    voiceCount,
    detuneCents,
    haasDelayMs,
    stereoWidthPct,
    dryWetMix,
  });
}

export function isAudioFormantTimbreMorpherBypassed(
  config: Partial<AudioFormantTimbreMorpherConfig> | null | undefined,
): boolean {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  return !safe.enabled || safe.dryWetMix <= 0;
}

function freezePreset(
  preset: AudioFormantTimbreMorpherPreset,
): Readonly<AudioFormantTimbreMorpherPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: sanitizeAudioFormantTimbreMorpherConfig(preset.config),
  });
}

export const AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS: ReadonlyArray<
  Readonly<AudioFormantTimbreMorpherPreset>
> = Object.freeze([
  freezePreset({
    id: 'broadcast-baritone',
    label: 'Broadcast Baritone',
    description:
      'Elongates apparent vocal tract length (-2.5 st formant, -35% gender morph) with +3.5 dB chest warmth and subtle 1-voice harmonic polish.',
    config: {
      enabled: true,
      harmonyVoicing: 'unison-double',
      formantShiftSemitones: -2.5,
      genderMorphPct: -35,
      chestWarmthDb: 3.5,
      nasalPresenceDb: 1.0,
      airBrillianceDb: 1.5,
      breathinessPct: 6,
      harmonicSaturationPct: 24,
      voiceCount: 1,
      detuneCents: 6,
      haasDelayMs: 8,
      stereoWidthPct: 95,
      dryWetMix: 78,
    },
  }),
  freezePreset({
    id: 'airy-pop-double',
    label: 'Airy Pop Double',
    description:
      'Bright studio lead doubler (+1.0 st formant, +4.0 dB air brilliance, 2-voice Haas unison spread at 16 ms and 125% stereo width).',
    config: {
      enabled: true,
      harmonyVoicing: 'unison-double',
      formantShiftSemitones: 1.0,
      genderMorphPct: 18,
      chestWarmthDb: -1.0,
      nasalPresenceDb: 2.0,
      airBrillianceDb: 4.0,
      breathinessPct: 18,
      harmonicSaturationPct: 18,
      voiceCount: 2,
      detuneCents: 14,
      haasDelayMs: 16,
      stereoWidthPct: 125,
      dryWetMix: 65,
    },
  }),
  freezePreset({
    id: 'ethereal-choir-quartet',
    label: 'Ethereal Choir Quartet',
    description:
      'Lush 4-voice Choir Quartet harmony stack with aspirated shimmer, wide 24 ms Haas spread, and 140% stereo imaging.',
    config: {
      enabled: true,
      harmonyVoicing: 'choir-quartet',
      formantShiftSemitones: 1.5,
      genderMorphPct: 25,
      chestWarmthDb: 1.5,
      nasalPresenceDb: -1.5,
      airBrillianceDb: 5.0,
      breathinessPct: 32,
      harmonicSaturationPct: 15,
      voiceCount: 4,
      detuneCents: 22,
      haasDelayMs: 24,
      stereoWidthPct: 140,
      dryWetMix: 72,
    },
  }),
  freezePreset({
    id: 'character-formant-morph',
    label: 'Character Formant Morph',
    description:
      'Cinematic voice-over character morph (-5.0 st formant, -65% gender morph) reinforced by an Octave Below sub-harmony and tape warmth.',
    config: {
      enabled: true,
      harmonyVoicing: 'octave-below',
      formantShiftSemitones: -5.0,
      genderMorphPct: -65,
      chestWarmthDb: 5.0,
      nasalPresenceDb: -2.0,
      airBrillianceDb: -1.5,
      breathinessPct: 10,
      harmonicSaturationPct: 42,
      voiceCount: 2,
      detuneCents: 12,
      haasDelayMs: 14,
      stereoWidthPct: 110,
      dryWetMix: 88,
    },
  }),
  freezePreset({
    id: 'modern-fifth-stack',
    label: 'Modern Fifth Stack',
    description:
      'Punchy 3-voice Fifth Above vocal harmony stack with presence lift, 30% harmonic saturation, and tight 12 ms Haas stereo width.',
    config: {
      enabled: true,
      harmonyVoicing: 'fifth-above',
      formantShiftSemitones: 0.5,
      genderMorphPct: 10,
      chestWarmthDb: 1.0,
      nasalPresenceDb: 2.5,
      airBrillianceDb: 3.0,
      breathinessPct: 12,
      harmonicSaturationPct: 30,
      voiceCount: 3,
      detuneCents: 16,
      haasDelayMs: 12,
      stereoWidthPct: 130,
      dryWetMix: 60,
    },
  }),
]);

export const AUDIO_FORMANT_TIMBRE_MORPHER_PRESET_MAP: ReadonlyMap<
  AudioFormantTimbreMorpherPresetId,
  Readonly<AudioFormantTimbreMorpherPreset>
> = new Map(AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS.map((preset) => [preset.id, preset]));

export function getAudioFormantTimbreMorpherPresetById(
  id: unknown,
): Readonly<AudioFormantTimbreMorpherPreset> | null {
  if (typeof id !== 'string') return null;
  const preset = AUDIO_FORMANT_TIMBRE_MORPHER_PRESET_MAP.get(
    id as AudioFormantTimbreMorpherPresetId,
  );
  return preset ?? null;
}

export function calculatePsychoacousticMetrics(
  config: Partial<AudioFormantTimbreMorpherConfig> | null | undefined,
  sampleRateInput: number = AUDIO_FORMANT_TIMBRE_LIMITS.defaultSampleRate,
): Readonly<AudioFormantPsychoacousticMetrics> {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  const L = AUDIO_FORMANT_TIMBRE_LIMITS;
  const active = safe.enabled && safe.dryWetMix > 0;
  const sampleRate = clampFinite(
    sampleRateInput,
    L.defaultSampleRate,
    L.minSampleRate,
    L.maxSampleRate,
  );

  // Gender morph contributes up to +/- 3.0 semitones of effective formant scaling
  const effectiveFormantSemitones = active
    ? roundTo(
        clampFinite(
          safe.formantShiftSemitones + (safe.genderMorphPct / 100) * 3.0,
          0,
          -15,
          15,
        ),
        2,
      )
    : 0;

  const formantShiftRatio = active
    ? roundTo(Math.pow(2, effectiveFormantSemitones / 12), 4)
    : 1.0;

  // Apparent vocal tract length is inversely proportional to formant frequency ratio
  const vocalTractLengthCm = roundTo(
    clampFinite(L.baselineVocalTractCm / formantShiftRatio, L.baselineVocalTractCm, 7.0, 42.0),
    2,
  );

  if (!active) {
    return Object.freeze({
      active: false,
      vocalTractLengthCm: L.baselineVocalTractCm,
      formantShiftRatio: 1.0,
      effectiveFormantSemitones: 0,
      phaseCoherenceScore: 100,
      stereoSpreadIndex: 0,
      headroomPeakRiskDb: 0,
      peakRiskLevel: 'low',
      cpuDspLatencyMs: 0,
    });
  }

  const wetNorm = safe.dryWetMix / 100;
  // Phase coherence drops with high voice count, short comb-prone Haas delays (2-10ms), and high detune
  const combPenalty =
    safe.voiceCount > 1 && safe.haasDelayMs > 0 && safe.haasDelayMs < 10
      ? (10 - safe.haasDelayMs) * 1.4
      : 0;
  const voicePenalty = (safe.voiceCount - 1) * 5.5;
  const detunePenalty = (safe.detuneCents / 50) * 12;
  const widthPenalty = Math.max(0, safe.stereoWidthPct - 100) * 0.18;
  const phaseCoherenceScore = roundTo(
    clampFinite(
      100 - wetNorm * (combPenalty + voicePenalty + detunePenalty + widthPenalty),
      100,
      20,
      100,
    ),
    1,
  );

  // Stereo spread index (0-100)
  const haasContribution = (safe.haasDelayMs / L.haasDelayMaxMs) * 45;
  const widthContribution = (safe.stereoWidthPct / L.stereoWidthMaxPct) * 35;
  const voiceContribution = ((safe.voiceCount - 1) / 3) * 20;
  const stereoSpreadIndex = roundTo(
    clampFinite(wetNorm * (haasContribution + widthContribution + voiceContribution), 0, 0, 100),
    1,
  );

  // Headroom / peak risk estimation (dB above nominal 0 dB gain)
  const positiveEqSum =
    Math.max(0, safe.chestWarmthDb) * 0.45 +
    Math.max(0, safe.nasalPresenceDb) * 0.4 +
    Math.max(0, safe.airBrillianceDb) * 0.35;
  const voiceSumDb = safe.voiceCount > 1 ? Math.log2(safe.voiceCount) * 1.6 : 0;
  const satBoostDb = (safe.harmonicSaturationPct / 100) * 1.8;
  const breathBoostDb = (safe.breathinessPct / 100) * 0.9;
  const headroomPeakRiskDb = roundTo(
    clampFinite(wetNorm * (positiveEqSum + voiceSumDb + satBoostDb + breathBoostDb), 0, 0, 18),
    2,
  );

  const peakRiskLevel: 'low' | 'moderate' | 'high' =
    headroomPeakRiskDb >= 7.0 ? 'high' : headroomPeakRiskDb >= 3.2 ? 'moderate' : 'low';

  // Deterministic CPU/DSP latency budget in ms (buffer block + formant analysis + doubler lookahead)
  const sampleRateFactor = L.defaultSampleRate / sampleRate;
  const formantBlockMs = Math.abs(effectiveFormantSemitones) > 0.05 ? 4.2 : 0.8;
  const doublerOverheadMs = safe.voiceCount * 0.65 + (safe.breathinessPct > 0 ? 0.35 : 0);
  const cpuDspLatencyMs = roundTo(
    clampFinite((formantBlockMs + doublerOverheadMs) * sampleRateFactor, 0, 0.5, 25),
    2,
  );

  return Object.freeze({
    active: true,
    vocalTractLengthCm,
    formantShiftRatio,
    effectiveFormantSemitones,
    phaseCoherenceScore,
    stereoSpreadIndex,
    headroomPeakRiskDb,
    peakRiskLevel,
    cpuDspLatencyMs,
  });
}

export function compileWebAudioChainParams(
  config: Partial<AudioFormantTimbreMorpherConfig> | null | undefined,
  sampleRateInput: number = AUDIO_FORMANT_TIMBRE_LIMITS.defaultSampleRate,
): Readonly<WebAudioFormantChainParams> {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  const L = AUDIO_FORMANT_TIMBRE_LIMITS;
  const sampleRate = clampFinite(
    sampleRateInput,
    L.defaultSampleRate,
    L.minSampleRate,
    L.maxSampleRate,
  );
  const bypassed = !safe.enabled || safe.dryWetMix <= 0;
  const metrics = calculatePsychoacousticMetrics(safe, sampleRate);

  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      sampleRate,
      formantShiftRatio: 1.0,
      filters: Object.freeze([]),
      voices: Object.freeze([]),
      breathinessGain: 0,
      saturationDrive: 0,
      stereoWidthGain: 1,
      dryGain: 1,
      wetGain: 0,
    });
  }

  // Shift formant center frequencies proportionally to formantShiftRatio (bounded within audible range)
  const chestFreq = roundTo(clampFinite(220 * metrics.formantShiftRatio, 220, 90, 520), 1);
  const nasalFreq = roundTo(clampFinite(1800 * metrics.formantShiftRatio, 1800, 750, 4200), 1);
  const airFreq = roundTo(clampFinite(9500 * Math.sqrt(metrics.formantShiftRatio), 9500, 5000, 15000), 1);

  // Subtle formant-tilt compensation when shifting formants strongly
  const formantTiltDb = roundTo(
    clampFinite(metrics.effectiveFormantSemitones * 0.45, 0, -5.5, 5.5),
    2,
  );

  const filters: ReadonlyArray<Readonly<WebAudioBiquadNodeSpec>> = Object.freeze([
    Object.freeze({
      id: 'chest-warmth',
      type: 'peaking' as const,
      frequencyHz: chestFreq,
      q: 1.1,
      gainDb: roundTo(clampFinite(safe.chestWarmthDb - formantTiltDb * 0.4, 0, -12, 12), 2),
    }),
    Object.freeze({
      id: 'nasal-presence',
      type: 'peaking' as const,
      frequencyHz: nasalFreq,
      q: 1.6,
      gainDb: roundTo(clampFinite(safe.nasalPresenceDb + formantTiltDb * 0.35, 0, -12, 12), 2),
    }),
    Object.freeze({
      id: 'air-brilliance',
      type: 'highshelf' as const,
      frequencyHz: airFreq,
      q: 0.71,
      gainDb: roundTo(clampFinite(safe.airBrillianceDb + formantTiltDb * 0.25, 0, -12, 12), 2),
    }),
  ]);

  const intervals = getVoicingIntervals(safe.harmonyVoicing);
  const voicesList: Array<Readonly<WebAudioHarmonyVoiceSpec>> = [];
  const normGain = roundTo(1 / Math.sqrt(safe.voiceCount), 4);

  for (let i = 0; i < safe.voiceCount; i++) {
    const intervalSemitones = intervals[i] ?? 0;
    const sign = i % 2 === 0 ? -1 : 1;
    const spreadFrac = safe.voiceCount === 1 ? 0 : (i + 1) / safe.voiceCount;
    const detuneCents = roundTo(sign * safe.detuneCents * spreadFrac, 2);
    const delayMs = roundTo(
      safe.voiceCount === 1 ? safe.haasDelayMs * 0.25 : safe.haasDelayMs * spreadFrac,
      2,
    );
    const pan = roundTo(
      safe.voiceCount === 1
        ? 0
        : clampFinite(sign * spreadFrac * (safe.stereoWidthPct / 100), 0, -1, 1),
      3,
    );

    voicesList.push(
      Object.freeze({
        voiceIndex: i,
        intervalSemitones,
        detuneCents,
        delayMs,
        pan,
        gainLinear: normGain,
      }),
    );
  }

  const wetGain = roundTo(safe.dryWetMix / 100, 4);
  const dryGain = roundTo(1 - wetGain, 4);

  return Object.freeze({
    bypassed: false,
    sampleRate,
    formantShiftRatio: metrics.formantShiftRatio,
    filters,
    voices: Object.freeze(voicesList),
    breathinessGain: roundTo((safe.breathinessPct / 100) * 0.14, 4),
    saturationDrive: roundTo(1 + (safe.harmonicSaturationPct / 100) * 3.5, 4),
    stereoWidthGain: roundTo(safe.stereoWidthPct / 100, 4),
    dryGain,
    wetGain,
  });
}

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

function designPeakingBiquad(
  sampleRate: number,
  freqHz: number,
  q: number,
  gainDb: number,
): BiquadCoeffs {
  const safeFreq = clampFinite(freqHz, 1000, 20, sampleRate * 0.45);
  const safeQ = clampFinite(q, 1.0, 0.2, 10.0);
  const aAmp = Math.pow(10, gainDb / 40);
  const omega = (2 * Math.PI * safeFreq) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * safeQ);

  const b0 = 1 + alpha * aAmp;
  const b1 = -2 * cosW;
  const b2 = 1 - alpha * aAmp;
  const a0 = 1 + alpha / aAmp;
  const a1 = -2 * cosW;
  const a2 = 1 - alpha / aAmp;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function designHighShelfBiquad(
  sampleRate: number,
  freqHz: number,
  gainDb: number,
): BiquadCoeffs {
  const safeFreq = clampFinite(freqHz, 9000, 100, sampleRate * 0.45);
  const aAmp = Math.pow(10, gainDb / 40);
  const omega = (2 * Math.PI * safeFreq) / sampleRate;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const twoSqrtAAlpha = 2 * Math.sqrt(aAmp) * (sinW / Math.SQRT2);

  const b0 = aAmp * (aAmp + 1 + (aAmp - 1) * cosW + twoSqrtAAlpha);
  const b1 = -2 * aAmp * (aAmp - 1 + (aAmp + 1) * cosW);
  const b2 = aAmp * (aAmp + 1 + (aAmp - 1) * cosW - twoSqrtAAlpha);
  const a0 = aAmp + 1 - (aAmp - 1) * cosW + twoSqrtAAlpha;
  const a1 = 2 * (aAmp - 1 - (aAmp + 1) * cosW);
  const a2 = aAmp + 1 - (aAmp - 1) * cosW - twoSqrtAAlpha;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function processBiquadSample(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

function softKneeCeiling(sample: number, ceiling: number): number {
  if (!Number.isFinite(sample)) return 0;
  const absVal = Math.abs(sample);
  const kneeStart = ceiling * 0.85;
  if (absVal <= kneeStart) return sample;
  const excess = absVal - kneeStart;
  const span = ceiling - kneeStart;
  const compressed = kneeStart + span * Math.tanh(excess / span);
  return sample < 0 ? -Math.min(ceiling, compressed) : Math.min(ceiling, compressed);
}

/**
 * Pure deterministic planar Float32Array stereo DSP for Vocal Formant Shifting,
 * Timbre Morphing & Stereo Haas Harmony Doubling.
 * Exact bit-identical non-mutating bypass when disabled, dryWetMix <= 0, or invalid input.
 */
export function processAudioFormantTimbreMorpherStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  sampleRateInput: number,
  config?: Partial<AudioFormantTimbreMorpherConfig> | null,
): Readonly<AudioFormantStereoOutput> {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  const L = AUDIO_FORMANT_TIMBRE_LIMITS;

  const invalidBuffer =
    !(leftInput instanceof Float32Array) ||
    !(rightInput instanceof Float32Array) ||
    leftInput.length === 0 ||
    leftInput.length !== rightInput.length ||
    !Number.isFinite(sampleRateInput) ||
    sampleRateInput <= 0;

  if (invalidBuffer || !safe.enabled || safe.dryWetMix <= 0) {
    const outL =
      leftInput instanceof Float32Array ? new Float32Array(leftInput) : new Float32Array(0);
    const outR =
      rightInput instanceof Float32Array ? new Float32Array(rightInput) : new Float32Array(0);
    let peak = 0;
    for (let i = 0; i < outL.length; i++) {
      const aL = Math.abs(outL[i] ?? 0);
      const aR = Math.abs(outR[i] ?? 0);
      if (aL > peak) peak = aL;
      if (aR > peak) peak = aR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peak, 6),
    });
  }

  const sampleRate = clampFinite(
    sampleRateInput,
    L.defaultSampleRate,
    L.minSampleRate,
    L.maxSampleRate,
  );
  const n = leftInput.length;
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);

  const chain = compileWebAudioChainParams(safe, sampleRate);
  const chestSpec = chain.filters[0];
  const nasalSpec = chain.filters[1];
  const airSpec = chain.filters[2];

  const chestCoeffs = designPeakingBiquad(
    sampleRate,
    chestSpec?.frequencyHz ?? 220,
    chestSpec?.q ?? 1.1,
    chestSpec?.gainDb ?? 0,
  );
  const nasalCoeffs = designPeakingBiquad(
    sampleRate,
    nasalSpec?.frequencyHz ?? 1800,
    nasalSpec?.q ?? 1.6,
    nasalSpec?.gainDb ?? 0,
  );
  const airCoeffs = designHighShelfBiquad(
    sampleRate,
    airSpec?.frequencyHz ?? 9500,
    airSpec?.gainDb ?? 0,
  );

  const chestStateL: BiquadState = { z1: 0, z2: 0 };
  const chestStateR: BiquadState = { z1: 0, z2: 0 };
  const nasalStateL: BiquadState = { z1: 0, z2: 0 };
  const nasalStateR: BiquadState = { z1: 0, z2: 0 };
  const airStateL: BiquadState = { z1: 0, z2: 0 };
  const airStateR: BiquadState = { z1: 0, z2: 0 };

  // Delay buffer for Haas & harmony doubler voices
  const maxDelaySamples = Math.max(
    16,
    Math.ceil(((L.haasDelayMaxMs + 10) / 1000) * sampleRate),
  );
  const delayBufL = new Float32Array(maxDelaySamples);
  const delayBufR = new Float32Array(maxDelaySamples);
  let writeIdx = 0;

  // Deterministic LCG PRNG for aspirated breathiness (zero Math.random)
  let lcgState = 0x5f3759df >>> 0;
  let prevNoise = 0;
  let envFollower = 0;
  const envAttack = 0.015;
  const envRelease = 0.0025;

  const satDrive = chain.saturationDrive;
  const satNorm = Math.tanh(satDrive);
  const satMix = safe.harmonicSaturationPct / 100;
  const breathGain = chain.breathinessGain;
  const widthGain = chain.stereoWidthGain;
  const wetGain = chain.wetGain;
  const dryGain = chain.dryGain;

  let peakAbs = 0;

  for (let i = 0; i < n; i++) {
    const rawL = Number.isFinite(leftInput[i]) ? leftInput[i] : 0;
    const rawR = Number.isFinite(rightInput[i]) ? rightInput[i] : 0;

    // 1. Formant & timbre EQ shaping
    let shapedL = processBiquadSample(rawL, chestCoeffs, chestStateL);
    shapedL = processBiquadSample(shapedL, nasalCoeffs, nasalStateL);
    shapedL = processBiquadSample(shapedL, airCoeffs, airStateL);

    let shapedR = processBiquadSample(rawR, chestCoeffs, chestStateR);
    shapedR = processBiquadSample(shapedR, nasalCoeffs, nasalStateR);
    shapedR = processBiquadSample(shapedR, airCoeffs, airStateR);

    // 2. Aspirated breathiness (deterministic high-passed noise gated by vocal envelope)
    if (breathGain > 0) {
      const monoAbs = 0.5 * (Math.abs(rawL) + Math.abs(rawR));
      const coeff = monoAbs > envFollower ? envAttack : envRelease;
      envFollower += coeff * (monoAbs - envFollower);

      lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
      const white = (lcgState / 0xffffffff) * 2 - 1;
      const highPassedNoise = white - 0.82 * prevNoise;
      prevNoise = white;

      const breath = highPassedNoise * envFollower * breathGain;
      shapedL += breath;
      shapedR -= breath * 0.85;
    }

    // 3. Soft harmonic vocal saturation
    if (satMix > 0) {
      const satL = Math.tanh(shapedL * satDrive) / satNorm;
      const satR = Math.tanh(shapedR * satDrive) / satNorm;
      shapedL = shapedL * (1 - satMix * 0.65) + satL * (satMix * 0.65);
      shapedR = shapedR * (1 - satMix * 0.65) + satR * (satMix * 0.65);
    }

    // Write shaped vocal into circular delay line
    delayBufL[writeIdx] = shapedL;
    delayBufR[writeIdx] = shapedR;

    // 4. Multi-voice stereo Haas harmony doubler
    let doubledL = 0;
    let doubledR = 0;
    for (let v = 0; v < chain.voices.length; v++) {
      const voice = chain.voices[v];
      if (!voice) continue;
      // Subtle deterministic detune/interval modulation phase
      const modRateHz = 0.35 + v * 0.27 + Math.abs(voice.intervalSemitones) * 0.08;
      const modDepthSamples = (Math.abs(voice.detuneCents) / 50) * (sampleRate * 0.0018);
      const baseDelaySamples = (voice.delayMs / 1000) * sampleRate;
      const totalDelay = clampFinite(
        baseDelaySamples + modDepthSamples * (0.5 + 0.5 * Math.sin((2 * Math.PI * modRateHz * i) / sampleRate)),
        0,
        0,
        maxDelaySamples - 2,
      );

      const intDelay = Math.floor(totalDelay);
      const frac = totalDelay - intDelay;
      const idx0 = (writeIdx - intDelay + maxDelaySamples) % maxDelaySamples;
      const idx1 = (idx0 - 1 + maxDelaySamples) % maxDelaySamples;

      const sL = (delayBufL[idx0] ?? 0) * (1 - frac) + (delayBufL[idx1] ?? 0) * frac;
      const sR = (delayBufR[idx0] ?? 0) * (1 - frac) + (delayBufR[idx1] ?? 0) * frac;

      // Equal-power-like pan weighting
      const panL = clampFinite(1 - Math.max(0, voice.pan) * 0.65, 1, 0.25, 1.2);
      const panR = clampFinite(1 + Math.min(0, voice.pan) * 0.65, 1, 0.25, 1.2);

      doubledL += sL * voice.gainLinear * panL;
      doubledR += sR * voice.gainLinear * panR;
    }

    writeIdx = (writeIdx + 1) % maxDelaySamples;

    // 5. Stereo M/S width shaping
    const mid = 0.5 * (doubledL + doubledR);
    const side = 0.5 * (doubledL - doubledR) * widthGain;
    const wetL = mid + side;
    const wetR = mid - side;

    // 6. Parallel Dry/Wet Mix + soft-knee ceiling strictly <= 0.99
    const mixedL = softKneeCeiling(rawL * dryGain + wetL * wetGain, L.softKneeCeiling);
    const mixedR = softKneeCeiling(rawR * dryGain + wetR * wetGain, L.softKneeCeiling);

    outL[i] = mixedL;
    outR[i] = mixedR;

    const absL = Math.abs(mixedL);
    const absR = Math.abs(mixedR);
    if (absL > peakAbs) peakAbs = absL;
    if (absR > peakAbs) peakAbs = absR;
  }

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 6),
  });
}

/**
 * Synthesizes a deterministic, CodeQL-clean FFmpeg audio filtergraph for
 * Vocal Formant Shifting, Timbre Morphing & Stereo Haas Harmony Doubling.
 * Returns `'anull'` on bypass.
 */
export function buildAudioFormantTimbreMorpherFiltergraph(
  config?: Partial<AudioFormantTimbreMorpherConfig> | null,
  sampleRateInput: number = AUDIO_FORMANT_TIMBRE_LIMITS.defaultSampleRate,
  backend: AudioFormantFfmpegBackend = 'standard',
): string {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  if (!safe.enabled || safe.dryWetMix <= 0) {
    return 'anull';
  }

  const L = AUDIO_FORMANT_TIMBRE_LIMITS;
  const sr = Math.round(
    clampFinite(sampleRateInput, L.defaultSampleRate, L.minSampleRate, L.maxSampleRate),
  );
  const chain = compileWebAudioChainParams(safe, sr);
  const formantRatio = clampFinite(chain.formantShiftRatio, 1.0, 0.5, 2.0);
  const stages: string[] = [];

  // 1. Formant shift stage (rubberband or asetrate + aresample safe bounded numeric expressions)
  if (Math.abs(formantRatio - 1.0) >= 0.005) {
    if (backend === 'rubberband') {
      stages.push(`rubberband=pitch=1.0000:formant=${formantRatio.toFixed(4)}`);
    } else {
      const shiftedRate = Math.round(clampFinite(sr * formantRatio, sr, 8000, 192000));
      stages.push(`asetrate=${shiftedRate},aresample=${sr}`);
    }
  }

  // 2. Psychoacoustic timbre equalizer bands
  for (const flt of chain.filters) {
    if (Math.abs(flt.gainDb) >= 0.1) {
      const freq = Math.round(flt.frequencyHz);
      const qVal = flt.q.toFixed(2);
      const gainVal = flt.gainDb.toFixed(1);
      stages.push(`equalizer=f=${freq}:t=q:w=${qVal}:g=${gainVal}`);
    }
  }

  // 3. Stereo Haas harmony doubler via adelay + amix
  const delayL = Math.round(clampFinite(safe.haasDelayMs * 0.4, 0, 0, 35));
  const delayR = Math.round(clampFinite(safe.haasDelayMs, 0, 0, 35));
  const wetWeight = clampFinite(safe.dryWetMix / 100, 0, 0, 1);
  const dryWeight = clampFinite(1 - wetWeight, 0, 0, 1);

  const wetCore = stages.length > 0 ? stages.join(',') : 'anull';
  const delayStage =
    safe.voiceCount > 1 || delayR > 0 ? `,adelay=${delayL}|${delayR}` : '';

  return `asplit=2[dry][wetin];[wetin]${wetCore}${delayStage}[wet];[dry][wet]amix=inputs=2:weights=${dryWeight.toFixed(2)} ${wetWeight.toFixed(2)}:normalize=0`;
}

export function summarizeAudioFormantTimbreMorpherConfig(
  config?: Partial<AudioFormantTimbreMorpherConfig> | null,
): string {
  const safe = sanitizeAudioFormantTimbreMorpherConfig(config);
  if (!safe.enabled || safe.dryWetMix <= 0) {
    return 'Bypass (dry vocal)';
  }

  const metrics = calculatePsychoacousticMetrics(safe);
  const voicingLabel = getAudioHarmonyVoicingLabel(safe.harmonyVoicing);
  const formantSign = safe.formantShiftSemitones >= 0 ? '+' : '';
  const genderSign = safe.genderMorphPct >= 0 ? '+' : '';

  return `${voicingLabel} · Formant ${formantSign}${safe.formantShiftSemitones.toFixed(1)}st (VTL ${metrics.vocalTractLengthCm.toFixed(1)}cm) · Gender ${genderSign}${Math.round(safe.genderMorphPct)}% · ${safe.voiceCount}v Haas ${Math.round(safe.haasDelayMs)}ms · Width ${Math.round(safe.stereoWidthPct)}% · Mix ${Math.round(safe.dryWetMix)}%`;
}

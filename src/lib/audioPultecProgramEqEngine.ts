/**
 * Pro-NLE Phase 151 — Pure Zero-Dep Audio Broadcast Stereo Passive Pultec-Style
 * Dual-Band Boost/Attenuate Program EQ & Transformer Iron Saturation Engine.
 *
 * Models a classic passive inductor-capacitor EQP-1A-style program equalizer:
 * - Simultaneous low-frequency boost & attenuate ("low-end trick" passive shelf
 *   interaction where the attenuation corner sits ~1.75x above the boost corner,
 *   tightening sub-bass weight while carving upper-bass muddiness)
 * - Resonant high-frequency bell boost (3–16 kHz) with adjustable bandwidth Q
 * - Independent high-frequency passive shelf attenuation (5/10/20 kHz)
 * - Push-pull tube make-up & transformer iron core saturation with subtle
 *   low-frequency magnetic hysteresis warmth
 * - Deterministic FFmpeg filtergraph & WebAudio parameter builders
 *
 * Pure TypeScript, zero external dependencies, deeply frozen constants/presets/outputs,
 * deterministic (zero Math.random()), CodeQL-clean (zero dynamic plain-object indexing,
 * zero eval/Function, zero ReDoS regexes, prototype-safe ReadonlyMap lookups).
 */

export type AudioPultecProgramEqMode =
  | 'classic-eqp1a'
  | 'mastering-low-trick'
  | 'vocal-silk-air'
  | 'transformer-iron-warmth';

export type AudioPultecLfFreqHz = 20 | 30 | 60 | 100;
export type AudioPultecHfBoostFreqHz = 3000 | 4000 | 5000 | 8000 | 10000 | 12000 | 16000;
export type AudioPultecHfAttenFreqHz = 5000 | 10000 | 20000;

export type AudioPultecProgramEqPresetId =
  | 'mastering-low-end-trick'
  | 'broadcast-vocal-silk'
  | 'warm-transformer-glue'
  | 'classic-eqp1a-smile';

export interface AudioPultecProgramEqConfig {
  readonly enabled: boolean;
  readonly mode: AudioPultecProgramEqMode;
  /** Low-frequency corner selector in Hz (20 | 30 | 60 | 100). */
  readonly lfFreqHz: AudioPultecLfFreqHz;
  /** Low-frequency passive shelf boost in dB (0..10). */
  readonly lfBoostDb: number;
  /** Low-frequency passive shelf attenuation in dB (0..10). */
  readonly lfAttenDb: number;
  /** High-frequency resonant bell boost center frequency in Hz (3000..16000). */
  readonly hfBoostFreqHz: AudioPultecHfBoostFreqHz;
  /** High-frequency bell boost in dB (0..10). */
  readonly hfBoostDb: number;
  /** High-frequency bell bandwidth Q (0.3..2.5; lower = broader musical bell). */
  readonly hfBandwidthQ: number;
  /** High-frequency passive shelf attenuation corner in Hz (5000 | 10000 | 20000). */
  readonly hfAttenFreqHz: AudioPultecHfAttenFreqHz;
  /** High-frequency passive shelf attenuation in dB (0..10). */
  readonly hfAttenDb: number;
  /** Push-pull tube & transformer iron saturation percentage (0..100). */
  readonly transformerIron: number;
  /** Output trim in dB (-12..6). */
  readonly outputTrimDb: number;
  /** Parallel dry/wet mix percentage (0..100). */
  readonly mix: number;
}

export interface AudioPultecProgramEqPreset {
  readonly id: AudioPultecProgramEqPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioPultecProgramEqConfig>;
}

export interface AudioPultecProgramEqTelemetry {
  readonly active: boolean;
  readonly lowTrickActive: boolean;
  readonly lowDipFreqHz: number;
  readonly netLowContourDb: number;
  readonly netHighContourDb: number;
  readonly transformerHarmonicPct: number;
  readonly hysteresisWarmthDb: number;
  readonly headroomMarginDb: number;
}

export interface AudioPultecProgramEqWebAudioParams {
  readonly bypassed: boolean;
  readonly lfBoostShelf: Readonly<{
    type: 'lowshelf';
    frequencyHz: number;
    gainDb: number;
    q: number;
  }>;
  readonly lfAttenShelf: Readonly<{
    type: 'lowshelf';
    frequencyHz: number;
    gainDb: number;
    q: number;
  }>;
  readonly hfBoostBell: Readonly<{
    type: 'peaking';
    frequencyHz: number;
    gainDb: number;
    q: number;
  }>;
  readonly hfAttenShelf: Readonly<{
    type: 'highshelf';
    frequencyHz: number;
    gainDb: number;
    q: number;
  }>;
  readonly transformerStage: Readonly<{
    drive: number;
    hysteresisWeight: number;
    ironPct: number;
  }>;
  readonly gain: Readonly<{
    outputLinear: number;
    dryLinear: number;
    wetLinear: number;
  }>;
}

export interface AudioPultecProgramEqStereoResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly bypassed: boolean;
  readonly peakAbs: number;
  readonly outputPeakDbtp: number;
  readonly lowTrickDipFreqHz: number;
  readonly transformerDrivePct: number;
}

export const AUDIO_PULTEC_PROGRAM_EQ_MAX_SAMPLE_PEAK = 0.99;

export const AUDIO_PULTEC_PROGRAM_EQ_MODES: readonly AudioPultecProgramEqMode[] =
  Object.freeze([
    'classic-eqp1a',
    'mastering-low-trick',
    'vocal-silk-air',
    'transformer-iron-warmth',
  ]);

export const AUDIO_PULTEC_LF_FREQS: readonly AudioPultecLfFreqHz[] = Object.freeze([
  20, 30, 60, 100,
]);

export const AUDIO_PULTEC_HF_BOOST_FREQS: readonly AudioPultecHfBoostFreqHz[] =
  Object.freeze([3000, 4000, 5000, 8000, 10000, 12000, 16000]);

export const AUDIO_PULTEC_HF_ATTEN_FREQS: readonly AudioPultecHfAttenFreqHz[] =
  Object.freeze([5000, 10000, 20000]);

export const AUDIO_PULTEC_PROGRAM_EQ_LIMITS = Object.freeze({
  lfBoostDb: Object.freeze({ min: 0, max: 10, default: 0 }),
  lfAttenDb: Object.freeze({ min: 0, max: 10, default: 0 }),
  hfBoostDb: Object.freeze({ min: 0, max: 10, default: 0 }),
  hfBandwidthQ: Object.freeze({ min: 0.3, max: 2.5, default: 0.85 }),
  hfAttenDb: Object.freeze({ min: 0, max: 10, default: 0 }),
  transformerIron: Object.freeze({ min: 0, max: 100, default: 25 }),
  outputTrimDb: Object.freeze({ min: -12, max: 6, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
  sampleRate: Object.freeze({ min: 8000, max: 192000, default: 48000 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-6) {
    return -120;
  }
  return 20 * Math.log10(linear);
}

function softCeilingSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const limit = AUDIO_PULTEC_PROGRAM_EQ_MAX_SAMPLE_PEAK;
  const abs = Math.abs(sample);
  const knee = limit * 0.92;
  if (abs <= knee) return sample;
  const excess = (abs - knee) / (limit - knee);
  const compressed = knee + (limit - knee) * Math.tanh(excess);
  return sample < 0 ? -Math.min(limit, compressed) : Math.min(limit, compressed);
}

export function sanitizeAudioPultecProgramEqMode(mode: unknown): AudioPultecProgramEqMode {
  switch (mode) {
    case 'classic-eqp1a':
    case 'mastering-low-trick':
    case 'vocal-silk-air':
    case 'transformer-iron-warmth':
      return mode;
    default:
      return 'classic-eqp1a';
  }
}

export function getAudioPultecProgramEqModeLabel(mode: AudioPultecProgramEqMode): string {
  switch (mode) {
    case 'classic-eqp1a':
      return 'Classic EQP-1A';
    case 'mastering-low-trick':
      return 'Mastering Low-End Trick';
    case 'vocal-silk-air':
      return 'Vocal Silk & Air';
    case 'transformer-iron-warmth':
      return 'Transformer Iron Warmth';
  }
}

function sanitizeLfFreqHz(freq: unknown): AudioPultecLfFreqHz {
  switch (freq) {
    case 20:
    case 30:
    case 60:
    case 100:
      return freq;
    default:
      return 60;
  }
}

function sanitizeHfBoostFreqHz(freq: unknown): AudioPultecHfBoostFreqHz {
  switch (freq) {
    case 3000:
    case 4000:
    case 5000:
    case 8000:
    case 10000:
    case 12000:
    case 16000:
      return freq;
    default:
      return 8000;
  }
}

function sanitizeHfAttenFreqHz(freq: unknown): AudioPultecHfAttenFreqHz {
  switch (freq) {
    case 5000:
    case 10000:
    case 20000:
      return freq;
    default:
      return 10000;
  }
}

interface ModeProfile {
  readonly lfAttenRatio: number;
  readonly lfShelfSlope: number;
  readonly hfBellScale: number;
  readonly ironDriveScale: number;
  readonly hysteresisBias: number;
}

function getModeProfile(mode: AudioPultecProgramEqMode): ModeProfile {
  switch (mode) {
    case 'classic-eqp1a':
      return {
        lfAttenRatio: 1.75,
        lfShelfSlope: 0.72,
        hfBellScale: 1.0,
        ironDriveScale: 1.0,
        hysteresisBias: 0.14,
      };
    case 'mastering-low-trick':
      return {
        lfAttenRatio: 1.9,
        lfShelfSlope: 0.85,
        hfBellScale: 0.9,
        ironDriveScale: 0.85,
        hysteresisBias: 0.12,
      };
    case 'vocal-silk-air':
      return {
        lfAttenRatio: 1.65,
        lfShelfSlope: 0.7,
        hfBellScale: 1.12,
        ironDriveScale: 0.95,
        hysteresisBias: 0.1,
      };
    case 'transformer-iron-warmth':
      return {
        lfAttenRatio: 1.7,
        lfShelfSlope: 0.78,
        hfBellScale: 0.95,
        ironDriveScale: 1.35,
        hysteresisBias: 0.22,
      };
  }
}

export function createBypassAudioPultecProgramEqConfig(): Readonly<AudioPultecProgramEqConfig> {
  return Object.freeze({
    enabled: false,
    mode: 'classic-eqp1a',
    lfFreqHz: 60,
    lfBoostDb: 0,
    lfAttenDb: 0,
    hfBoostFreqHz: 8000,
    hfBoostDb: 0,
    hfBandwidthQ: AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBandwidthQ.default,
    hfAttenFreqHz: 10000,
    hfAttenDb: 0,
    transformerIron: AUDIO_PULTEC_PROGRAM_EQ_LIMITS.transformerIron.default,
    outputTrimDb: 0,
    mix: 0,
  });
}

export function sanitizeAudioPultecProgramEqConfig(
  input?: Partial<AudioPultecProgramEqConfig> | null,
): Readonly<AudioPultecProgramEqConfig> {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeAudioPultecProgramEqMode(src.mode),
    lfFreqHz: sanitizeLfFreqHz(src.lfFreqHz),
    lfBoostDb: roundTo(
      clampFinite(
        src.lfBoostDb,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfBoostDb.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfBoostDb.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfBoostDb.default,
      ),
      2,
    ),
    lfAttenDb: roundTo(
      clampFinite(
        src.lfAttenDb,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfAttenDb.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfAttenDb.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.lfAttenDb.default,
      ),
      2,
    ),
    hfBoostFreqHz: sanitizeHfBoostFreqHz(src.hfBoostFreqHz),
    hfBoostDb: roundTo(
      clampFinite(
        src.hfBoostDb,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBoostDb.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBoostDb.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBoostDb.default,
      ),
      2,
    ),
    hfBandwidthQ: roundTo(
      clampFinite(
        src.hfBandwidthQ,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBandwidthQ.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBandwidthQ.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfBandwidthQ.default,
      ),
      2,
    ),
    hfAttenFreqHz: sanitizeHfAttenFreqHz(src.hfAttenFreqHz),
    hfAttenDb: roundTo(
      clampFinite(
        src.hfAttenDb,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfAttenDb.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfAttenDb.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.hfAttenDb.default,
      ),
      2,
    ),
    transformerIron: roundTo(
      clampFinite(
        src.transformerIron,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.transformerIron.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.transformerIron.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.transformerIron.default,
      ),
      1,
    ),
    outputTrimDb: roundTo(
      clampFinite(
        src.outputTrimDb,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.outputTrimDb.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.outputTrimDb.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.outputTrimDb.default,
      ),
      2,
    ),
    mix: roundTo(
      clampFinite(
        src.mix,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.mix.min,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.mix.max,
        AUDIO_PULTEC_PROGRAM_EQ_LIMITS.mix.default,
      ),
      1,
    ),
  });
}

export function isAudioPultecProgramEqBypassed(
  config: Readonly<AudioPultecProgramEqConfig>,
): boolean {
  return !config.enabled || config.mix <= 0;
}

export const AUDIO_PULTEC_PROGRAM_EQ_PRESETS: readonly AudioPultecProgramEqPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'mastering-low-end-trick',
      label: 'Mastering Low-End Trick',
      description:
        'Simultaneous 60 Hz passive low boost (+4.5 dB) and offset attenuation (-3.0 dB) that tightens sub-bass weight while carving upper-bass muddiness on stereo mixes.',
      config: Object.freeze({
        enabled: true,
        mode: 'mastering-low-trick',
        lfFreqHz: 60,
        lfBoostDb: 4.5,
        lfAttenDb: 3.0,
        hfBoostFreqHz: 10000,
        hfBoostDb: 2.5,
        hfBandwidthQ: 0.7,
        hfAttenFreqHz: 20000,
        hfAttenDb: 1.0,
        transformerIron: 30,
        outputTrimDb: -0.5,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'broadcast-vocal-silk',
      label: 'Broadcast Vocal Silk',
      description:
        'Broad 12 kHz resonant silk boost (+4.0 dB) paired with gentle 20 kHz passive shelf attenuation and 100 Hz low-end cleanup for polished voiceover and dialogue.',
      config: Object.freeze({
        enabled: true,
        mode: 'vocal-silk-air',
        lfFreqHz: 100,
        lfBoostDb: 2.0,
        lfAttenDb: 2.5,
        hfBoostFreqHz: 12000,
        hfBoostDb: 4.0,
        hfBandwidthQ: 0.65,
        hfAttenFreqHz: 20000,
        hfAttenDb: 1.5,
        transformerIron: 24,
        outputTrimDb: -0.5,
        mix: 100,
      }),
    }),
    Object.freeze({
      id: 'warm-transformer-glue',
      label: 'Warm Transformer Glue',
      description:
        'Rich 68% push-pull tube and transformer iron saturation with subtle 30 Hz magnetic hysteresis fullness and smooth 10 kHz passive top-end roll-off.',
      config: Object.freeze({
        enabled: true,
        mode: 'transformer-iron-warmth',
        lfFreqHz: 30,
        lfBoostDb: 3.5,
        lfAttenDb: 1.5,
        hfBoostFreqHz: 8000,
        hfBoostDb: 1.5,
        hfBandwidthQ: 0.8,
        hfAttenFreqHz: 10000,
        hfAttenDb: 2.0,
        transformerIron: 68,
        outputTrimDb: -1.0,
        mix: 90,
      }),
    }),
    Object.freeze({
      id: 'classic-eqp1a-smile',
      label: 'Classic EQP-1A Smile',
      description:
        'Iconic passive EQP-1A program curve combining 60 Hz dual-band punch, 10 kHz open air bell lift, and balanced 36% tube-transformer output coloration.',
      config: Object.freeze({
        enabled: true,
        mode: 'classic-eqp1a',
        lfFreqHz: 60,
        lfBoostDb: 5.0,
        lfAttenDb: 2.5,
        hfBoostFreqHz: 10000,
        hfBoostDb: 3.5,
        hfBandwidthQ: 0.75,
        hfAttenFreqHz: 20000,
        hfAttenDb: 0.5,
        transformerIron: 36,
        outputTrimDb: -1.0,
        mix: 100,
      }),
    }),
  ]);

const PULTEC_PRESET_MAP: ReadonlyMap<string, AudioPultecProgramEqPreset> = new Map(
  AUDIO_PULTEC_PROGRAM_EQ_PRESETS.map((preset) => [preset.id, preset]),
);

export function getAudioPultecProgramEqPresetById(
  id: string,
): AudioPultecProgramEqPreset | undefined {
  if (typeof id !== 'string') return undefined;
  return PULTEC_PRESET_MAP.get(id);
}

export function analyzeAudioPultecProgramEqTelemetry(
  input?: Partial<AudioPultecProgramEqConfig> | null,
): Readonly<AudioPultecProgramEqTelemetry> {
  const cfg = sanitizeAudioPultecProgramEqConfig(input);
  const profile = getModeProfile(cfg.mode);
  const active = !isAudioPultecProgramEqBypassed(cfg);
  const mixScale = active ? cfg.mix / 100 : 0;
  const lowDipFreqHz = Math.round(cfg.lfFreqHz * profile.lfAttenRatio);
  const lowTrickActive = active && cfg.lfBoostDb >= 0.5 && cfg.lfAttenDb >= 0.5;
  const netLowContourDb = roundTo((cfg.lfBoostDb - cfg.lfAttenDb * 0.72) * mixScale, 2);
  const netHighContourDb = roundTo(
    (cfg.hfBoostDb * profile.hfBellScale - cfg.hfAttenDb * 0.65) * mixScale,
    2,
  );
  const transformerHarmonicPct = roundTo(
    Math.min(100, cfg.transformerIron * profile.ironDriveScale * mixScale),
    1,
  );
  const hysteresisWarmthDb = roundTo(
    (cfg.transformerIron / 100) * profile.hysteresisBias * 6.0 * mixScale,
    2,
  );
  const peakBoostDb = Math.max(0, netLowContourDb, netHighContourDb) + cfg.outputTrimDb * mixScale;
  const headroomMarginDb = roundTo(Math.max(0.1, 12 - Math.max(0, peakBoostDb)), 2);

  return Object.freeze({
    active,
    lowTrickActive,
    lowDipFreqHz,
    netLowContourDb,
    netHighContourDb,
    transformerHarmonicPct,
    hysteresisWarmthDb,
    headroomMarginDb,
  });
}

export function summarizeAudioPultecProgramEqConfig(
  input?: Partial<AudioPultecProgramEqConfig> | null,
): string {
  const cfg = sanitizeAudioPultecProgramEqConfig(input);
  if (isAudioPultecProgramEqBypassed(cfg)) {
    return 'Passive Pultec Program EQ: Bypass (bit-identical dry pass-through)';
  }
  const tel = analyzeAudioPultecProgramEqTelemetry(cfg);
  const modeLabel = getAudioPultecProgramEqModeLabel(cfg.mode);
  const hfKHz = (cfg.hfBoostFreqHz / 1000).toFixed(cfg.hfBoostFreqHz % 1000 === 0 ? 0 : 1);
  const attenKHz = (cfg.hfAttenFreqHz / 1000).toFixed(0);
  const trickTag = tel.lowTrickActive ? ` · Low-Trick Dip ${tel.lowDipFreqHz} Hz` : '';
  return `Passive Pultec EQ (${modeLabel}): LF ${cfg.lfFreqHz} Hz (+${cfg.lfBoostDb.toFixed(1)}/-${cfg.lfAttenDb.toFixed(1)} dB)${trickTag} · HF ${hfKHz} kHz +${cfg.hfBoostDb.toFixed(1)} dB (Q ${cfg.hfBandwidthQ.toFixed(2)}) · Atten ${attenKHz} kHz -${cfg.hfAttenDb.toFixed(1)} dB · Iron ${Math.round(cfg.transformerIron)}% · Mix ${Math.round(cfg.mix)}%`;
}

export function buildAudioPultecProgramEqWebAudioParams(
  input?: Partial<AudioPultecProgramEqConfig> | null,
): Readonly<AudioPultecProgramEqWebAudioParams> {
  const cfg = sanitizeAudioPultecProgramEqConfig(input);
  const profile = getModeProfile(cfg.mode);
  const bypassed = isAudioPultecProgramEqBypassed(cfg);

  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      lfBoostShelf: Object.freeze({ type: 'lowshelf', frequencyHz: cfg.lfFreqHz, gainDb: 0, q: 0.7 }),
      lfAttenShelf: Object.freeze({
        type: 'lowshelf',
        frequencyHz: Math.round(cfg.lfFreqHz * profile.lfAttenRatio),
        gainDb: 0,
        q: 0.7,
      }),
      hfBoostBell: Object.freeze({
        type: 'peaking',
        frequencyHz: cfg.hfBoostFreqHz,
        gainDb: 0,
        q: cfg.hfBandwidthQ,
      }),
      hfAttenShelf: Object.freeze({
        type: 'highshelf',
        frequencyHz: cfg.hfAttenFreqHz,
        gainDb: 0,
        q: 0.7,
      }),
      transformerStage: Object.freeze({ drive: 0, hysteresisWeight: 0, ironPct: 0 }),
      gain: Object.freeze({ outputLinear: 1, dryLinear: 1, wetLinear: 0 }),
    });
  }

  const wet = cfg.mix / 100;
  const dry = 1 - wet;
  const drive = roundTo((cfg.transformerIron / 100) * profile.ironDriveScale, 3);

  return Object.freeze({
    bypassed: false,
    lfBoostShelf: Object.freeze({
      type: 'lowshelf',
      frequencyHz: cfg.lfFreqHz,
      gainDb: roundTo(cfg.lfBoostDb, 2),
      q: profile.lfShelfSlope,
    }),
    lfAttenShelf: Object.freeze({
      type: 'lowshelf',
      frequencyHz: Math.round(cfg.lfFreqHz * profile.lfAttenRatio),
      gainDb: roundTo(-cfg.lfAttenDb, 2),
      q: roundTo(profile.lfShelfSlope * 0.95, 2),
    }),
    hfBoostBell: Object.freeze({
      type: 'peaking',
      frequencyHz: cfg.hfBoostFreqHz,
      gainDb: roundTo(cfg.hfBoostDb * profile.hfBellScale, 2),
      q: cfg.hfBandwidthQ,
    }),
    hfAttenShelf: Object.freeze({
      type: 'highshelf',
      frequencyHz: cfg.hfAttenFreqHz,
      gainDb: roundTo(-cfg.hfAttenDb, 2),
      q: 0.65,
    }),
    transformerStage: Object.freeze({
      drive,
      hysteresisWeight: profile.hysteresisBias,
      ironPct: cfg.transformerIron,
    }),
    gain: Object.freeze({
      outputLinear: roundTo(dbToLinear(cfg.outputTrimDb), 4),
      dryLinear: roundTo(dry, 4),
      wetLinear: roundTo(wet, 4),
    }),
  });
}

export function buildAudioPultecProgramEqFiltergraph(
  input?: Partial<AudioPultecProgramEqConfig> | null,
): string {
  const cfg = sanitizeAudioPultecProgramEqConfig(input);
  if (isAudioPultecProgramEqBypassed(cfg)) {
    return 'anull';
  }
  const profile = getModeProfile(cfg.mode);
  const wet = cfg.mix / 100;
  const filters: string[] = [];

  if (cfg.lfBoostDb > 0.05) {
    const g = roundTo(cfg.lfBoostDb * wet, 2);
    filters.push(`lowshelf=f=${cfg.lfFreqHz}:t=q:w=${profile.lfShelfSlope}:g=${g}`);
  }
  if (cfg.lfAttenDb > 0.05) {
    const dipHz = Math.round(cfg.lfFreqHz * profile.lfAttenRatio);
    const g = roundTo(-cfg.lfAttenDb * wet, 2);
    filters.push(`lowshelf=f=${dipHz}:t=q:w=${roundTo(profile.lfShelfSlope * 0.95, 2)}:g=${g}`);
  }
  if (cfg.hfBoostDb > 0.05) {
    const g = roundTo(cfg.hfBoostDb * profile.hfBellScale * wet, 2);
    filters.push(`equalizer=f=${cfg.hfBoostFreqHz}:t=q:w=${cfg.hfBandwidthQ}:g=${g}`);
  }
  if (cfg.hfAttenDb > 0.05) {
    const g = roundTo(-cfg.hfAttenDb * wet, 2);
    filters.push(`highshelf=f=${cfg.hfAttenFreqHz}:t=q:w=0.65:g=${g}`);
  }
  if (cfg.transformerIron > 1) {
    const driveGain = roundTo(1 + (cfg.transformerIron / 100) * 1.4 * profile.ironDriveScale * wet, 3);
    filters.push(`asoftclip=type=tanh:threshold=0.92:output=0.98:param=${driveGain}`);
  }
  if (Math.abs(cfg.outputTrimDb) > 0.05) {
    filters.push(`volume=${roundTo(cfg.outputTrimDb * wet, 2)}dB`);
  }
  filters.push('alimiter=limit=0.99:attack=2:release=40');

  return filters.join(',');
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

function designLowShelf(freqHz: number, gainDb: number, q: number, sampleRate: number): BiquadCoeffs {
  if (Math.abs(gainDb) < 1e-4) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const clampedFreq = Math.min(sampleRate * 0.45, Math.max(10, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / Math.max(0.25, q) - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  const b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
  const b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = -2 * (A - 1 + (A + 1) * cosW0);
  const a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;

  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function designHighShelf(freqHz: number, gainDb: number, q: number, sampleRate: number): BiquadCoeffs {
  if (Math.abs(gainDb) < 1e-4) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const clampedFreq = Math.min(sampleRate * 0.45, Math.max(200, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / Math.max(0.25, q) - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  const b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
  const b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
  const b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
  const a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
  const a1 = 2 * (A - 1 - (A + 1) * cosW0);
  const a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;

  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function designPeakingBell(freqHz: number, gainDb: number, q: number, sampleRate: number): BiquadCoeffs {
  if (Math.abs(gainDb) < 1e-4) {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  }
  const clampedFreq = Math.min(sampleRate * 0.45, Math.max(100, freqHz));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));

  const b0 = 1 + alpha * A;
  const b1 = -2 * cosW0;
  const b2 = 1 - alpha * A;
  const a0 = 1 + alpha / A;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha / A;

  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function stepBiquad(x: number, c: BiquadCoeffs, s: BiquadState): number {
  const y = c.b0 * x + s.z1;
  s.z1 = c.b1 * x - c.a1 * y + s.z2;
  s.z2 = c.b2 * x - c.a2 * y;
  return y;
}

export function processAudioPultecProgramEqStereo(
  leftInput: Float32Array,
  rightInput: Float32Array,
  inputConfig?: Partial<AudioPultecProgramEqConfig> | null,
  sampleRateInput = AUDIO_PULTEC_PROGRAM_EQ_LIMITS.sampleRate.default,
): Readonly<AudioPultecProgramEqStereoResult> {
  const length = Math.min(leftInput.length, rightInput.length);
  const cfg = sanitizeAudioPultecProgramEqConfig(inputConfig);
  const sampleRate = clampFinite(
    sampleRateInput,
    AUDIO_PULTEC_PROGRAM_EQ_LIMITS.sampleRate.min,
    AUDIO_PULTEC_PROGRAM_EQ_LIMITS.sampleRate.max,
    AUDIO_PULTEC_PROGRAM_EQ_LIMITS.sampleRate.default,
  );
  const profile = getModeProfile(cfg.mode);
  const dipFreqHz = Math.round(cfg.lfFreqHz * profile.lfAttenRatio);

  if (isAudioPultecProgramEqBypassed(cfg) || length === 0) {
    const outL = new Float32Array(length);
    const outR = new Float32Array(length);
    let peak = 0;
    for (let i = 0; i < length; i += 1) {
      const l = leftInput[i] ?? 0;
      const r = rightInput[i] ?? 0;
      outL[i] = l;
      outR[i] = r;
      const aL = Math.abs(l);
      const aR = Math.abs(r);
      if (aL > peak) peak = aL;
      if (aR > peak) peak = aR;
    }
    return Object.freeze({
      left: outL,
      right: outR,
      bypassed: true,
      peakAbs: roundTo(peak, 6),
      outputPeakDbtp: roundTo(linearToDb(peak), 2),
      lowTrickDipFreqHz: dipFreqHz,
      transformerDrivePct: 0,
    });
  }

  const lfBoostCoeffs = designLowShelf(cfg.lfFreqHz, cfg.lfBoostDb, profile.lfShelfSlope, sampleRate);
  const lfAttenCoeffs = designLowShelf(
    dipFreqHz,
    -cfg.lfAttenDb,
    profile.lfShelfSlope * 0.95,
    sampleRate,
  );
  const hfBoostCoeffs = designPeakingBell(
    cfg.hfBoostFreqHz,
    cfg.hfBoostDb * profile.hfBellScale,
    cfg.hfBandwidthQ,
    sampleRate,
  );
  const hfAttenCoeffs = designHighShelf(cfg.hfAttenFreqHz, -cfg.hfAttenDb, 0.65, sampleRate);

  const lfBoostStateL: BiquadState = { z1: 0, z2: 0 };
  const lfBoostStateR: BiquadState = { z1: 0, z2: 0 };
  const lfAttenStateL: BiquadState = { z1: 0, z2: 0 };
  const lfAttenStateR: BiquadState = { z1: 0, z2: 0 };
  const hfBoostStateL: BiquadState = { z1: 0, z2: 0 };
  const hfBoostStateR: BiquadState = { z1: 0, z2: 0 };
  const hfAttenStateL: BiquadState = { z1: 0, z2: 0 };
  const hfAttenStateR: BiquadState = { z1: 0, z2: 0 };

  const ironNorm = (cfg.transformerIron / 100) * profile.ironDriveScale;
  const ironDrive = 1 + ironNorm * 1.8;
  const ironInvNorm = ironNorm > 0 ? 1 / Math.tanh(ironDrive) : 1;
  const hysteresisAlpha = 1 - Math.exp((-2 * Math.PI * 160) / sampleRate);
  const outputGain = dbToLinear(cfg.outputTrimDb);
  const wet = cfg.mix / 100;
  const dry = 1 - wet;

  let fluxL = 0;
  let fluxR = 0;
  const outL = new Float32Array(length);
  const outR = new Float32Array(length);
  let peakAbs = 0;

  for (let i = 0; i < length; i += 1) {
    const rawL = leftInput[i] ?? 0;
    const rawR = rightInput[i] ?? 0;
    const inL = Number.isFinite(rawL) ? rawL : 0;
    const inR = Number.isFinite(rawR) ? rawR : 0;

    // 1. Passive Pultec dual-band EQ network
    let wetL = stepBiquad(inL, lfBoostCoeffs, lfBoostStateL);
    wetL = stepBiquad(wetL, lfAttenCoeffs, lfAttenStateL);
    wetL = stepBiquad(wetL, hfBoostCoeffs, hfBoostStateL);
    wetL = stepBiquad(wetL, hfAttenCoeffs, hfAttenStateL);

    let wetR = stepBiquad(inR, lfBoostCoeffs, lfBoostStateR);
    wetR = stepBiquad(wetR, lfAttenCoeffs, lfAttenStateR);
    wetR = stepBiquad(wetR, hfBoostCoeffs, hfBoostStateR);
    wetR = stepBiquad(wetR, hfAttenCoeffs, hfAttenStateR);

    // 2. Push-pull tube make-up & transformer iron magnetic hysteresis saturation
    if (ironNorm > 1e-4) {
      fluxL += hysteresisAlpha * (wetL - fluxL);
      fluxR += hysteresisAlpha * (wetR - fluxR);

      const coreL = wetL + fluxL * profile.hysteresisBias * ironNorm;
      const coreR = wetR + fluxR * profile.hysteresisBias * ironNorm;

      const satL =
        Math.tanh(coreL * ironDrive) * ironInvNorm +
        0.04 * ironNorm * coreL * coreL * (coreL >= 0 ? 1 : -0.5);
      const satR =
        Math.tanh(coreR * ironDrive) * ironInvNorm +
        0.04 * ironNorm * coreR * coreR * (coreR >= 0 ? 1 : -0.5);

      wetL = satL;
      wetR = satR;
    }

    // 3. Output trim, parallel dry/wet blend, and Float32 safety ceiling (<= 0.99)
    const blendedL = softCeilingSample(inL * dry + wetL * outputGain * wet);
    const blendedR = softCeilingSample(inR * dry + wetR * outputGain * wet);

    outL[i] = blendedL;
    outR[i] = blendedR;

    const aL = Math.abs(blendedL);
    const aR = Math.abs(blendedR);
    if (aL > peakAbs) peakAbs = aL;
    if (aR > peakAbs) peakAbs = aR;
  }

  return Object.freeze({
    left: outL,
    right: outR,
    bypassed: false,
    peakAbs: roundTo(peakAbs, 6),
    outputPeakDbtp: roundTo(linearToDb(peakAbs), 2),
    lowTrickDipFreqHz: dipFreqHz,
    transformerDrivePct: roundTo(Math.min(100, cfg.transformerIron * profile.ironDriveScale), 1),
  });
}

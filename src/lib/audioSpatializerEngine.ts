/**
 * Pure, zero-dependency, deeply frozen Audio Spatializer, Stereo Width & Haas Panning Engine.
 *
 * Capabilities:
 * - Mid/Side stereo width shaping (`0..200%`)
 * - Haas psychoacoustic precedence delay (`0..30 ms`)
 * - Binaural headphone crossfeed staging
 * - Mono-compatibility low-end bass folding (`0..300 Hz`) & phase correlation auditing (`[-1, 1]`)
 * - Constant-power stereo panning (`-100..100`) and dry/wet blending (`0..100%`)
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic plain-object `obj[key]` indexing.
 * - Mode validation uses an explicit `switch`; preset lookup uses `ReadonlyMap`
 *   (`AUDIO_SPATIALIZER_PRESET_MAP`) with prototype-safe fallback.
 * - Every numeric input is verified via `Number.isFinite` and clamped to safe bounds.
 * - Never mutates caller `Float32Array` buffers; all exported presets, configs, and result
 *   containers are deeply frozen via `Object.freeze`.
 */

export type AudioSpatializerMode =
  | 'mid-side-widener'
  | 'haas-precedence'
  | 'binaural-stage'
  | 'mono-safe-podcast';

export type AudioSpatializerPresetId =
  | 'wide-cinema-stage'
  | 'haas-vocal-doubler'
  | 'binaural-headphone-depth'
  | 'podcast-mono-safe-focus';

export interface AudioSpatializerConfig {
  readonly enabled: boolean;
  readonly mode: AudioSpatializerMode;
  /** Stereo width percentage (`0` = pure mono, `100` = native stereo, `200` = ultra wide). */
  readonly stereoWidthPct: number;
  /** Haas precedence delay in milliseconds (`0..30`). */
  readonly haasDelayMs: number;
  /** Constant-power stereo pan (`-100` = hard left, `0` = center, `100` = hard right). */
  readonly panPosition: number;
  /** Low-end bass mono-fold crossover frequency in Hz (`0` = off, up to `300`). */
  readonly bassMonoHz: number;
  /** Wet/dry mix percentage (`0..100`). */
  readonly dryWetPct: number;
}

export interface AudioSpatializerPreset {
  readonly id: AudioSpatializerPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: Readonly<AudioSpatializerConfig>;
}

export interface AudioSpatializerProcessResult {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly phaseCorrelation: number;
  readonly monoSafe: boolean;
  readonly peakDb: number;
}

export const AUDIO_SPATIALIZER_MIN_WIDTH_PCT = 0;
export const AUDIO_SPATIALIZER_MAX_WIDTH_PCT = 200;
export const AUDIO_SPATIALIZER_MIN_HAAS_MS = 0;
export const AUDIO_SPATIALIZER_MAX_HAAS_MS = 30;
export const AUDIO_SPATIALIZER_MIN_PAN = -100;
export const AUDIO_SPATIALIZER_MAX_PAN = 100;
export const AUDIO_SPATIALIZER_MIN_BASS_MONO_HZ = 0;
export const AUDIO_SPATIALIZER_MAX_BASS_MONO_HZ = 300;
export const AUDIO_SPATIALIZER_MIN_DRY_WET_PCT = 0;
export const AUDIO_SPATIALIZER_MAX_DRY_WET_PCT = 100;

const MIN_SAMPLE_RATE = 8000;
const MAX_SAMPLE_RATE = 192000;
const ENERGY_EPSILON = 1e-12;
const PEAK_FLOOR_LINEAR = 1e-6;
const PEAK_FLOOR_DB = -120;
const SOFT_LIMIT_THRESHOLD = 0.96;
const SOFT_LIMIT_HEADROOM = 1 - SOFT_LIMIT_THRESHOLD;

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

function normalizeMode(value: unknown): AudioSpatializerMode {
  switch (value) {
    case 'mid-side-widener':
    case 'haas-precedence':
    case 'binaural-stage':
    case 'mono-safe-podcast':
      return value;
    default:
      return 'mid-side-widener';
  }
}

function getModeLabel(mode: AudioSpatializerMode): string {
  switch (mode) {
    case 'mid-side-widener':
      return 'Mid/Side Widener';
    case 'haas-precedence':
      return 'Haas Precedence';
    case 'binaural-stage':
      return 'Binaural Stage';
    case 'mono-safe-podcast':
      return 'Mono-Safe Podcast';
  }
}

function sanitizeSample(sample: number): number {
  return Number.isFinite(sample) ? sample : 0;
}

function softLimitSample(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  let y = sample;
  const absY = Math.abs(y);
  if (absY > SOFT_LIMIT_THRESHOLD) {
    const limited =
      SOFT_LIMIT_THRESHOLD +
      SOFT_LIMIT_HEADROOM * Math.tanh((absY - SOFT_LIMIT_THRESHOLD) / SOFT_LIMIT_HEADROOM);
    y = y < 0 ? -limited : limited;
  }
  if (y > 1) y = 1;
  else if (y < -1) y = -1;
  return Object.is(y, -0) ? 0 : y;
}

function isValidSampleRate(sampleRate: number): boolean {
  return (
    typeof sampleRate === 'number' &&
    Number.isFinite(sampleRate) &&
    sampleRate >= MIN_SAMPLE_RATE &&
    sampleRate <= MAX_SAMPLE_RATE
  );
}

function computeStereoMetrics(
  left: Float32Array,
  right: Float32Array,
): { readonly phaseCorrelation: number; readonly monoSafe: boolean; readonly peakDb: number } {
  const len = Math.min(left.length, right.length);
  if (len <= 0) {
    return Object.freeze({
      phaseCorrelation: 1,
      monoSafe: true,
      peakDb: PEAK_FLOOR_DB,
    });
  }

  let dot = 0;
  let leftEnergy = 0;
  let rightEnergy = 0;
  let peak = 0;

  for (let i = 0; i < len; i += 1) {
    const l = sanitizeSample(left[i]);
    const r = sanitizeSample(right[i]);
    dot += l * r;
    leftEnergy += l * l;
    rightEnergy += r * r;
    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }

  const denom = Math.sqrt(leftEnergy * rightEnergy);
  const rawCorrelation = denom <= ENERGY_EPSILON ? 1 : dot / denom;
  const phaseCorrelation = roundTo(clampFinite(rawCorrelation, -1, 1, 1), 3);
  const peakDb =
    peak <= PEAK_FLOOR_LINEAR
      ? PEAK_FLOOR_DB
      : roundTo(Math.max(PEAK_FLOOR_DB, 20 * Math.log10(peak)), 2);

  return Object.freeze({
    phaseCorrelation,
    monoSafe: phaseCorrelation >= 0,
    peakDb,
  });
}

const BYPASS_CONFIG: Readonly<AudioSpatializerConfig> = Object.freeze({
  enabled: false,
  mode: 'mid-side-widener',
  stereoWidthPct: 100,
  haasDelayMs: 0,
  panPosition: 0,
  bassMonoHz: 0,
  dryWetPct: 0,
});

/**
 * Returns a deeply frozen bypass configuration (native stereo image, zero processing).
 */
export function createBypassAudioSpatializerConfig(): Readonly<AudioSpatializerConfig> {
  return BYPASS_CONFIG;
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `AudioSpatializerConfig`.
 * Safely handles `NaN`, `Infinity`, out-of-range values, and unknown modes.
 */
export function normalizeAudioSpatializerConfig(
  partial?: Partial<AudioSpatializerConfig> | null,
): Readonly<AudioSpatializerConfig> {
  if (!partial || typeof partial !== 'object') {
    return BYPASS_CONFIG;
  }

  const enabled = Boolean(partial.enabled);
  const mode = normalizeMode(partial.mode);
  const stereoWidthPct = roundTo(
    clampFinite(
      partial.stereoWidthPct,
      AUDIO_SPATIALIZER_MIN_WIDTH_PCT,
      AUDIO_SPATIALIZER_MAX_WIDTH_PCT,
      100,
    ),
    0,
  );
  const haasDelayMs = roundTo(
    clampFinite(
      partial.haasDelayMs,
      AUDIO_SPATIALIZER_MIN_HAAS_MS,
      AUDIO_SPATIALIZER_MAX_HAAS_MS,
      0,
    ),
    1,
  );
  const panPosition = roundTo(
    clampFinite(
      partial.panPosition,
      AUDIO_SPATIALIZER_MIN_PAN,
      AUDIO_SPATIALIZER_MAX_PAN,
      0,
    ),
    0,
  );
  const bassMonoHz = roundTo(
    clampFinite(
      partial.bassMonoHz,
      AUDIO_SPATIALIZER_MIN_BASS_MONO_HZ,
      AUDIO_SPATIALIZER_MAX_BASS_MONO_HZ,
      0,
    ),
    0,
  );
  const dryWetPct = roundTo(
    clampFinite(
      partial.dryWetPct,
      AUDIO_SPATIALIZER_MIN_DRY_WET_PCT,
      AUDIO_SPATIALIZER_MAX_DRY_WET_PCT,
      0,
    ),
    0,
  );

  return Object.freeze({
    enabled,
    mode,
    stereoWidthPct,
    haasDelayMs,
    panPosition,
    bassMonoHz,
    dryWetPct,
  });
}

function freezePreset(preset: AudioSpatializerPreset): Readonly<AudioSpatializerPreset> {
  return Object.freeze({
    id: preset.id,
    label: preset.label,
    description: preset.description,
    config: normalizeAudioSpatializerConfig(preset.config),
  });
}

export const AUDIO_SPATIALIZER_PRESETS: readonly Readonly<AudioSpatializerPreset>[] = Object.freeze(
  [
    freezePreset({
      id: 'wide-cinema-stage',
      label: 'Wide Cinema Stage',
      description: 'Expansive Mid/Side stereo width with subtle Haas air and mono-locked sub-bass',
      config: {
        enabled: true,
        mode: 'mid-side-widener',
        stereoWidthPct: 145,
        haasDelayMs: 6,
        panPosition: 0,
        bassMonoHz: 110,
        dryWetPct: 75,
      },
    }),
    freezePreset({
      id: 'haas-vocal-doubler',
      label: 'Haas Vocal Doubler',
      description: 'Psychoacoustic Haas precedence delay on the right channel with safe mono floor',
      config: {
        enabled: true,
        mode: 'haas-precedence',
        stereoWidthPct: 120,
        haasDelayMs: 14,
        panPosition: 0,
        bassMonoHz: 140,
        dryWetPct: 65,
      },
    }),
    freezePreset({
      id: 'binaural-headphone-depth',
      label: 'Binaural Headphone Depth',
      description: 'Natural crossfeed and gentle stereo expansion tailored for headphone mixes',
      config: {
        enabled: true,
        mode: 'binaural-stage',
        stereoWidthPct: 125,
        haasDelayMs: 4,
        panPosition: 0,
        bassMonoHz: 90,
        dryWetPct: 80,
      },
    }),
    freezePreset({
      id: 'podcast-mono-safe-focus',
      label: 'Podcast Mono-Safe Focus',
      description: 'Tight broadcast stereo image with deep bass mono folding for zero phase issues',
      config: {
        enabled: true,
        mode: 'mono-safe-podcast',
        stereoWidthPct: 65,
        haasDelayMs: 0,
        panPosition: 0,
        bassMonoHz: 180,
        dryWetPct: 100,
      },
    }),
  ],
);

export const AUDIO_SPATIALIZER_PRESET_MAP: ReadonlyMap<string, Readonly<AudioSpatializerPreset>> =
  new Map<string, Readonly<AudioSpatializerPreset>>(
    AUDIO_SPATIALIZER_PRESETS.map((preset) => [preset.id, preset]),
  );

/**
 * Prototype-safe preset lookup via `ReadonlyMap`. Falls back to the first studio preset
 * when `id` is unknown or a prototype property (`__proto__`, `constructor`, `toString`).
 */
export function getAudioSpatializerPresetById(id: string): Readonly<AudioSpatializerPreset> {
  if (typeof id === 'string') {
    const found = AUDIO_SPATIALIZER_PRESET_MAP.get(id);
    if (found) {
      return found;
    }
  }
  return AUDIO_SPATIALIZER_PRESETS[0];
}

/**
 * Processes stereo PCM buffers (`Float32Array`) through Mid/Side widening, bass mono folding,
 * Haas precedence delay, binaural crossfeed, and constant-power stereo panning.
 *
 * Guarantees:
 * - Pure & deterministic; never mutates `left` or `right`.
 * - Exact non-mutating copy on bypass (`enabled === false` or `dryWetPct === 0`).
 * - Returns phase correlation clamped to `[-1, 1]`, `monoSafe` boolean, and finite `peakDb`.
 */
export function processStereoBuffersSpatializer(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  config?: Partial<AudioSpatializerConfig> | null,
): Readonly<AudioSpatializerProcessResult> {
  const normalized = normalizeAudioSpatializerConfig(config);
  const len = Math.min(left.length, right.length);

  if (len <= 0) {
    return Object.freeze({
      left: new Float32Array(0),
      right: new Float32Array(0),
      phaseCorrelation: 1,
      monoSafe: true,
      peakDb: PEAK_FLOOR_DB,
    });
  }

  if (!normalized.enabled || normalized.dryWetPct <= 0 || !isValidSampleRate(sampleRate)) {
    const outLeft = new Float32Array(len);
    const outRight = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      outLeft[i] = left[i];
      outRight[i] = right[i];
    }
    const metrics = computeStereoMetrics(outLeft, outRight);
    return Object.freeze({
      left: outLeft,
      right: outRight,
      phaseCorrelation: metrics.phaseCorrelation,
      monoSafe: metrics.monoSafe,
      peakDb: metrics.peakDb,
    });
  }

  const outLeft = new Float32Array(len);
  const outRight = new Float32Array(len);

  // Bass mono-fold 1-pole low-pass coefficient for side channel extraction
  const effectiveBassMonoHz =
    normalized.mode === 'mono-safe-podcast'
      ? Math.max(normalized.bassMonoHz, 120)
      : normalized.bassMonoHz;
  const bassAlpha =
    effectiveBassMonoHz > 0
      ? 1 - Math.exp((-2 * Math.PI * effectiveBassMonoHz) / sampleRate)
      : 0;

  // Width factor
  const rawWidth = normalized.stereoWidthPct / 100;
  const widthFactor =
    normalized.mode === 'mono-safe-podcast' ? Math.min(rawWidth, 1.0) : rawWidth;

  // Haas delay buffer (applied to right channel)
  const haasSamples = Math.max(
    0,
    Math.min(
      Math.ceil((AUDIO_SPATIALIZER_MAX_HAAS_MS / 1000) * sampleRate),
      Math.round((normalized.haasDelayMs / 1000) * sampleRate),
    ),
  );
  const haasBufLen = haasSamples + 1;
  const haasDelayLine = new Float32Array(haasBufLen);
  let haasWriteIdx = 0;

  // Binaural crossfeed delay (~0.35ms) and 1-pole low-pass (~700Hz)
  const isBinaural = normalized.mode === 'binaural-stage';
  const crossfeedSamples = isBinaural ? Math.max(1, Math.round(0.00035 * sampleRate)) : 0;
  const crossfeedBufLen = crossfeedSamples + 1;
  const crossfeedL = isBinaural ? new Float32Array(crossfeedBufLen) : null;
  const crossfeedR = isBinaural ? new Float32Array(crossfeedBufLen) : null;
  const crossfeedAlpha = isBinaural ? 1 - Math.exp((-2 * Math.PI * 700) / sampleRate) : 0;
  let crossfeedWriteIdx = 0;
  let cfLpL = 0;
  let cfLpR = 0;

  // Constant-power stereo panning (unity gain at center panPosition === 0)
  const panNorm = (normalized.panPosition + 100) / 200;
  const panAngle = panNorm * (Math.PI / 2);
  const panGainL = Math.cos(panAngle) * Math.SQRT2;
  const panGainR = Math.sin(panAngle) * Math.SQRT2;

  const wet = normalized.dryWetPct / 100;
  const dry = 1 - wet;

  let sideLowState = 0;

  for (let i = 0; i < len; i += 1) {
    const inL = sanitizeSample(left[i]);
    const inR = sanitizeSample(right[i]);

    const mid = 0.5 * (inL + inR);
    const side = 0.5 * (inL - inR);

    let shapedSide = side;
    if (bassAlpha > 0) {
      sideLowState += bassAlpha * (side - sideLowState);
      shapedSide = side - sideLowState;
    }

    const widenedSide = shapedSide * widthFactor;
    let procL = mid + widenedSide;
    let procR = mid - widenedSide;

    // Apply Haas precedence delay on right channel
    if (haasSamples > 0) {
      haasDelayLine[haasWriteIdx] = procR;
      const readIdx = (haasWriteIdx - haasSamples + haasBufLen) % haasBufLen;
      const delayedR = haasDelayLine[readIdx];
      haasWriteIdx = (haasWriteIdx + 1) % haasBufLen;

      if (normalized.mode === 'haas-precedence') {
        // Stronger precedence effect with 15% dry anchor for mono-compatibility floor
        procR = delayedR * 0.85 + procR * 0.15;
      } else {
        // Subtle Haas air blend for mid-side / binaural modes
        procR = delayedR * 0.45 + procR * 0.55;
      }
    }

    // Apply gentle binaural headphone crossfeed
    if (isBinaural && crossfeedL && crossfeedR) {
      crossfeedL[crossfeedWriteIdx] = procL;
      crossfeedR[crossfeedWriteIdx] = procR;
      const cfReadIdx = (crossfeedWriteIdx - crossfeedSamples + crossfeedBufLen) % crossfeedBufLen;
      const delayedL = crossfeedL[cfReadIdx];
      const delayedR = crossfeedR[cfReadIdx];
      crossfeedWriteIdx = (crossfeedWriteIdx + 1) % crossfeedBufLen;

      cfLpL += crossfeedAlpha * (delayedL - cfLpL);
      cfLpR += crossfeedAlpha * (delayedR - cfLpR);

      const nextL = procL * 0.88 + cfLpR * 0.18;
      const nextR = procR * 0.88 + cfLpL * 0.18;
      procL = nextL;
      procR = nextR;
    }

    // Constant-power panning
    procL *= panGainL;
    procR *= panGainR;

    // Dry/wet blend with soft-clipping ceiling
    outLeft[i] = softLimitSample(inL * dry + procL * wet);
    outRight[i] = softLimitSample(inR * dry + procR * wet);
  }

  const metrics = computeStereoMetrics(outLeft, outRight);

  return Object.freeze({
    left: outLeft,
    right: outRight,
    phaseCorrelation: metrics.phaseCorrelation,
    monoSafe: metrics.monoSafe,
    peakDb: metrics.peakDb,
  });
}

function formatPanLabel(panPosition: number): string {
  if (panPosition === 0) return 'Center';
  return panPosition < 0 ? `L${Math.abs(panPosition)}` : `R${panPosition}`;
}

/**
 * Formats a concise, human-readable status summary for UI live regions and telemetry.
 */
export function summarizeAudioSpatializerConfig(
  config?: Partial<AudioSpatializerConfig> | null,
): string {
  const normalized = normalizeAudioSpatializerConfig(config);
  if (!normalized.enabled || normalized.dryWetPct <= 0) {
    return 'Bypass (native stereo image)';
  }

  const modeLabel = getModeLabel(normalized.mode);
  const haasText =
    normalized.haasDelayMs > 0
      ? `${Number(normalized.haasDelayMs.toFixed(1))}ms`
      : '0ms';
  const bassText = normalized.bassMonoHz > 0 ? `${normalized.bassMonoHz}Hz` : 'Off';

  return `${modeLabel} · Width ${normalized.stereoWidthPct}% · Haas ${haasText} · Pan ${formatPanLabel(normalized.panPosition)} · Bass Mono ${bassText} · Mix ${normalized.dryWetPct}%`;
}

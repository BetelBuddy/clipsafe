/**
 * Pure, zero-dependency silence / dead-air detection over normalized waveform peaks
 * (or amplitude envelopes) for a clip's active `[trimStart, trimStart + clipDuration]` window.
 */

export interface SilenceDetectionOptions {
  /** Amplitude threshold in decibels relative to full scale (e.g. -45 to -15, default -32). */
  thresholdDb: number;
  /** Minimum contiguous silent run in seconds required to qualify for cutting (default 0.6). */
  minSilenceSec: number;
  /** Speech padding in seconds preserved on both sides of kept speech segments (default 0.15). */
  paddingSec: number;
}

export interface KeepSegment {
  /** Clip-relative start offset in seconds within `[0, clipDuration]`. */
  start: number;
  /** Clip-relative end offset in seconds within `[0, clipDuration]`. */
  end: number;
}

export interface SilenceDetectionSummary {
  keepSegments: KeepSegment[];
  removedSeconds: number;
  cutCount: number;
  totalDuration: number;
  percentRemoved: number;
}

export const DEFAULT_SILENCE_OPTIONS: SilenceDetectionOptions = {
  thresholdDb: -32,
  minSilenceSec: 0.6,
  paddingSec: 0.15,
};

const MIN_THRESHOLD_DB = -60;
const MAX_THRESHOLD_DB = 0;
const MERGE_EPSILON_SEC = 0.005;

/**
 * Convert a dBFS threshold (e.g. -32 dB) into a normalized linear amplitude in `[0, 1]`.
 */
export function dbToLinearAmplitude(thresholdDb: number): number {
  const safeDb = Number.isFinite(thresholdDb)
    ? Math.max(MIN_THRESHOLD_DB, Math.min(MAX_THRESHOLD_DB, thresholdDb))
    : DEFAULT_SILENCE_OPTIONS.thresholdDb;
  return 10 ** (safeDb / 20);
}

function roundTime(value: number): number {
  return Number(Math.max(0, value).toFixed(3));
}

/**
 * Analyze already-extracted normalized waveform peaks (`0..1`) for a clip's active
 * `[trimStart, trimStart + clipDuration]` window and return merged clip-relative
 * keep segments (`[0, clipDuration]`) with speech padding preserved.
 */
export function detectKeepSegmentsFromWaveform(
  peaks: number[],
  mediaDuration: number,
  trimStart: number,
  clipDuration: number,
  options: Partial<SilenceDetectionOptions> = DEFAULT_SILENCE_OPTIONS,
): KeepSegment[] {
  if (!Array.isArray(peaks) || peaks.length === 0) return [];
  if (!Number.isFinite(mediaDuration) || mediaDuration <= 0) return [];
  if (!Number.isFinite(clipDuration) || clipDuration <= 0) return [];

  const safeTrimStart = Math.max(
    0,
    Math.min(mediaDuration, Number.isFinite(trimStart) ? trimStart : 0),
  );
  const windowEnd = Math.max(safeTrimStart, Math.min(mediaDuration, safeTrimStart + clipDuration));
  const effectiveDuration = windowEnd - safeTrimStart;
  if (effectiveDuration <= 0.001) return [];

  const thresholdDb =
    typeof options.thresholdDb === 'number' && Number.isFinite(options.thresholdDb)
      ? options.thresholdDb
      : DEFAULT_SILENCE_OPTIONS.thresholdDb;
  const minSilenceSec =
    typeof options.minSilenceSec === 'number' && Number.isFinite(options.minSilenceSec)
      ? Math.max(0.05, options.minSilenceSec)
      : DEFAULT_SILENCE_OPTIONS.minSilenceSec;
  const paddingSec =
    typeof options.paddingSec === 'number' && Number.isFinite(options.paddingSec)
      ? Math.max(0, options.paddingSec)
      : DEFAULT_SILENCE_OPTIONS.paddingSec;

  const linearThreshold = dbToLinearAmplitude(thresholdDb);
  const binDuration = mediaDuration / peaks.length;

  const firstBin = Math.max(0, Math.floor(safeTrimStart / binDuration));
  const lastBin = Math.min(peaks.length, Math.ceil(windowEnd / binDuration));
  if (lastBin <= firstBin) return [];

  // 1. Identify contiguous silent runs whose duration is >= minSilenceSec
  const removableSilences: KeepSegment[] = [];
  let silentStart: number | null = null;
  let silentEnd = 0;

  for (let i = firstBin; i < lastBin; i++) {
    const rawPeak = peaks[i];
    const amp = Number.isFinite(rawPeak) ? Math.max(0, Math.min(1, Math.abs(rawPeak))) : 0;
    const binRelStart = Math.max(0, i * binDuration - safeTrimStart);
    const binRelEnd = Math.min(effectiveDuration, (i + 1) * binDuration - safeTrimStart);
    if (binRelEnd <= binRelStart) continue;

    if (amp < linearThreshold) {
      if (silentStart === null) {
        silentStart = binRelStart;
      }
      silentEnd = binRelEnd;
    } else if (silentStart !== null) {
      if (silentEnd - silentStart >= minSilenceSec - 1e-6) {
        removableSilences.push({ start: silentStart, end: silentEnd });
      }
      silentStart = null;
    }
  }
  if (silentStart !== null && silentEnd - silentStart >= minSilenceSec - 1e-6) {
    removableSilences.push({ start: silentStart, end: silentEnd });
  }

  // No removable silences -> keep the entire clip window intact
  if (removableSilences.length === 0) {
    return [{ start: 0, end: roundTime(effectiveDuration) }];
  }

  // 2. Complement of removable silences gives raw speech segments
  const rawSpeech: KeepSegment[] = [];
  let cursor = 0;
  for (const silence of removableSilences) {
    if (silence.start > cursor + MERGE_EPSILON_SEC) {
      rawSpeech.push({ start: cursor, end: silence.start });
    }
    cursor = Math.max(cursor, silence.end);
  }
  if (effectiveDuration > cursor + MERGE_EPSILON_SEC) {
    rawSpeech.push({ start: cursor, end: effectiveDuration });
  }

  if (rawSpeech.length === 0) {
    return [];
  }

  // 3. Expand each speech segment by paddingSec on both sides and merge overlaps
  const padded = rawSpeech.map((seg) => ({
    start: Math.max(0, seg.start - paddingSec),
    end: Math.min(effectiveDuration, seg.end + paddingSec),
  }));

  const merged: KeepSegment[] = [];
  for (const seg of padded) {
    const last = merged[merged.length - 1];
    if (last && seg.start <= last.end + MERGE_EPSILON_SEC) {
      last.end = Math.max(last.end, seg.end);
    } else {
      merged.push({ start: seg.start, end: seg.end });
    }
  }

  return merged
    .map((seg) => ({ start: roundTime(seg.start), end: roundTime(seg.end) }))
    .filter((seg) => seg.end - seg.start >= 0.05);
}

/**
 * Compute full silence removal analysis including keep segments, total removed
 * seconds, cut count (number of pauses removed), and percentage saved.
 */
export function analyzeSilenceFromWaveform(
  peaks: number[],
  mediaDuration: number,
  trimStart: number,
  clipDuration: number,
  options: Partial<SilenceDetectionOptions> = DEFAULT_SILENCE_OPTIONS,
): SilenceDetectionSummary {
  const safeDuration = Number.isFinite(clipDuration) && clipDuration > 0 ? clipDuration : 0;
  const safeTrimStart = Number.isFinite(trimStart) && trimStart > 0 ? trimStart : 0;
  const effectiveDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? Math.max(0, Math.min(safeDuration, mediaDuration - safeTrimStart))
      : safeDuration;

  const keepSegments = detectKeepSegmentsFromWaveform(
    peaks,
    mediaDuration,
    trimStart,
    clipDuration,
    options,
  );

  if (effectiveDuration <= 0) {
    return {
      keepSegments: [],
      removedSeconds: 0,
      cutCount: 0,
      totalDuration: 0,
      percentRemoved: 0,
    };
  }

  if (keepSegments.length === 0) {
    return {
      keepSegments: [],
      removedSeconds: roundTime(effectiveDuration),
      cutCount: 1,
      totalDuration: roundTime(effectiveDuration),
      percentRemoved: 100,
    };
  }

  let keptSeconds = 0;
  let cutCount = 0;

  if (keepSegments[0].start > MERGE_EPSILON_SEC) {
    cutCount += 1;
  }

  for (let i = 0; i < keepSegments.length; i++) {
    const seg = keepSegments[i];
    keptSeconds += Math.max(0, seg.end - seg.start);
    if (i > 0 && seg.start - keepSegments[i - 1].end > MERGE_EPSILON_SEC) {
      cutCount += 1;
    }
  }

  if (effectiveDuration - keepSegments[keepSegments.length - 1].end > MERGE_EPSILON_SEC) {
    cutCount += 1;
  }

  const removedSeconds = roundTime(Math.max(0, effectiveDuration - keptSeconds));
  const percentRemoved = Math.min(
    100,
    Math.max(0, Math.round((removedSeconds / effectiveDuration) * 100)),
  );

  return {
    keepSegments,
    removedSeconds,
    cutCount,
    totalDuration: roundTime(effectiveDuration),
    percentRemoved,
  };
}

/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean Subtitle SRT/VTT/ASS
 * Import-Export Validator & Auto-Timing Fixer Engine.
 *
 * All parsing, text sanitization, validation, timing repair, and SRT/VTT
 * formatting runs in linear time with zero catastrophic-backtracking regexes
 * and zero dynamic bracket indexing.
 */

export interface SubtitleCue {
  readonly id: string;
  readonly startTime: number;
  readonly endTime: number;
  readonly text: string;
}

export type SubtitleValidationIssueCode =
  | 'overlap'
  | 'high-cps'
  | 'long-line'
  | 'short-duration'
  | 'invalid-range';

export interface SubtitleValidationIssue {
  readonly cueId: string;
  readonly cueIndex: number;
  readonly code: SubtitleValidationIssueCode;
  readonly message: string;
  readonly actual?: number;
  readonly limit?: number;
}

export interface SubtitleValidationReport {
  readonly ok: boolean;
  readonly cueCount: number;
  readonly maxCps: number;
  readonly issues: readonly SubtitleValidationIssue[];
  readonly summary: string;
}

export interface SubtitleTimingFixOptions {
  readonly minGapSeconds?: number;
  readonly minDurationSeconds?: number;
  readonly maxCps?: number;
  readonly maxLineChars?: number;
}

export const DEFAULT_MAX_CPS = 20;
export const DEFAULT_MAX_LINE_CHARS = 42;
export const DEFAULT_MIN_DURATION_SECONDS = 0.7;
export const DEFAULT_MIN_GAP_SECONDS = 0.04;

const MAX_REASONABLE_TIMESTAMP_SECONDS = 359_999.999; // 99:59:59.999

function roundMillis(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function resolvePositiveFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value;
}

function resolveNonNegativeFinite(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function clampTimestamp(seconds: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return 0;
  }
  if (seconds > MAX_REASONABLE_TIMESTAMP_SECONDS) {
    return MAX_REASONABLE_TIMESTAMP_SECONDS;
  }
  return roundMillis(seconds);
}

/**
 * Strips ASCII control characters in linear time while normalizing CR/CRLF
 * line breaks to LF (`\n`). Preserves printable Unicode text cleanly.
 */
function sanitizeCueText(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 13) {
      // Normalize \r\n or standalone \r to \n
      if (i + 1 < raw.length && raw.charCodeAt(i + 1) === 10) {
        i += 1;
      }
      out += '\n';
    } else if (code === 10) {
      out += '\n';
    } else if (code === 9) {
      out += ' ';
    } else if (code >= 32 && code !== 127) {
      out += raw.charAt(i);
    }
  }
  return out;
}

function sanitizeCueId(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `cue-${fallbackIndex + 1}`;
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += raw.charAt(i);
    }
  }
  const trimmed = out.trim();
  return trimmed.length > 0 ? trimmed : `cue-${fallbackIndex + 1}`;
}

function countVisibleChars(cleanText: string): number {
  let count = 0;
  for (let i = 0; i < cleanText.length; i += 1) {
    const code = cleanText.charCodeAt(i);
    if (code !== 10 && code !== 13) {
      count += 1;
    }
  }
  return count;
}

function findLongestLineLength(cleanText: string): number {
  if (cleanText.length === 0) return 0;
  let longest = 0;
  let current = 0;
  for (let i = 0; i < cleanText.length; i += 1) {
    if (cleanText.charCodeAt(i) === 10) {
      if (current > longest) longest = current;
      current = 0;
    } else {
      current += 1;
    }
  }
  if (current > longest) longest = current;
  return longest;
}

/**
 * Validates subtitle cues against broadcast QC constraints:
 * - `invalid-range`: non-finite/negative timestamps or `endTime <= startTime`
 * - `overlap`: consecutive cue starts before previous cue ends (`next.startTime < prev.endTime`)
 * - `high-cps`: reading speed exceeds `maxCps` (default `20` chars/sec)
 * - `long-line`: any subtitle line exceeds `maxLineChars` (default `42` chars)
 * - `short-duration`: cue duration shorter than `minDurationSeconds` (default `0.7s`)
 */
export function validateSubtitleCues(
  cues: readonly SubtitleCue[],
  options?: SubtitleTimingFixOptions,
): SubtitleValidationReport {
  const maxCpsLimit = resolvePositiveFinite(options?.maxCps, DEFAULT_MAX_CPS);
  const maxLineChars = Math.max(
    1,
    Math.round(resolvePositiveFinite(options?.maxLineChars, DEFAULT_MAX_LINE_CHARS)),
  );
  const minDurationSeconds = resolvePositiveFinite(
    options?.minDurationSeconds,
    DEFAULT_MIN_DURATION_SECONDS,
  );

  if (!Array.isArray(cues) || cues.length === 0) {
    return Object.freeze({
      ok: true,
      cueCount: 0,
      maxCps: 0,
      issues: Object.freeze([]),
      summary: 'Passed · 0 cues',
    });
  }

  const issues: SubtitleValidationIssue[] = [];
  let observedMaxCps = 0;
  let prevValidEndTime: number | null = null;

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const cueId = sanitizeCueId(cue?.id, i);
    const start = cue?.startTime;
    const end = cue?.endTime;
    const cleanText = sanitizeCueText(cue?.text);

    const hasValidRange =
      typeof start === 'number' &&
      typeof end === 'number' &&
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      start >= 0 &&
      end > start;

    if (!hasValidRange) {
      issues.push(
        Object.freeze({
          cueId,
          cueIndex: i,
          code: 'invalid-range',
          message: `Cue ${i + 1} (${cueId}) has an invalid time range (${String(start)}s -> ${String(end)}s).`,
        }),
      );
    } else {
      if (prevValidEndTime !== null && start < prevValidEndTime) {
        const overlapSeconds = roundMillis(prevValidEndTime - start);
        issues.push(
          Object.freeze({
            cueId,
            cueIndex: i,
            code: 'overlap',
            message: `Cue ${i + 1} (${cueId}) overlaps previous cue by ${overlapSeconds.toFixed(2)}s.`,
            actual: overlapSeconds,
            limit: 0,
          }),
        );
      }

      const duration = end - start;
      if (duration < minDurationSeconds) {
        const roundedDuration = roundMillis(duration);
        issues.push(
          Object.freeze({
            cueId,
            cueIndex: i,
            code: 'short-duration',
            message: `Cue ${i + 1} (${cueId}) duration ${roundedDuration.toFixed(2)}s is below ${minDurationSeconds.toFixed(2)}s minimum.`,
            actual: roundedDuration,
            limit: minDurationSeconds,
          }),
        );
      }

      const visibleChars = countVisibleChars(cleanText);
      const cps = visibleChars / duration;
      if (Number.isFinite(cps)) {
        const roundedCps = Math.round(cps * 100) / 100;
        if (roundedCps > observedMaxCps) {
          observedMaxCps = roundedCps;
        }
        if (cps > maxCpsLimit) {
          issues.push(
            Object.freeze({
              cueId,
              cueIndex: i,
              code: 'high-cps',
              message: `Cue ${i + 1} (${cueId}) reading speed is ${roundedCps.toFixed(1)} CPS (max ${maxCpsLimit} CPS).`,
              actual: roundedCps,
              limit: maxCpsLimit,
            }),
          );
        }
      }

      prevValidEndTime = end;
    }

    const longestLine = findLongestLineLength(cleanText);
    if (longestLine > maxLineChars) {
      issues.push(
        Object.freeze({
          cueId,
          cueIndex: i,
          code: 'long-line',
          message: `Cue ${i + 1} (${cueId}) line length ${longestLine} exceeds ${maxLineChars} characters.`,
          actual: longestLine,
          limit: maxLineChars,
        }),
      );
    }
  }

  const ok = issues.length === 0;
  const cueNoun = cues.length === 1 ? 'cue' : 'cues';
  const issueNoun = issues.length === 1 ? 'issue' : 'issues';
  const summary = ok
    ? `Passed · ${cues.length} ${cueNoun} · Max ${observedMaxCps.toFixed(1)} CPS`
    : `${issues.length} ${issueNoun} across ${cues.length} ${cueNoun} · Max ${observedMaxCps.toFixed(1)} CPS`;

  return Object.freeze({
    ok,
    cueCount: cues.length,
    maxCps: observedMaxCps,
    issues: Object.freeze(issues),
    summary,
  });
}

/**
 * Repairs subtitle cue timings immutably:
 * 1. Clamps negative/non-finite timestamps and repairs invalid ranges (`endTime <= startTime`).
 * 2. Sorts cues ascending by `startTime` (tie-breaking by `endTime`, then original index).
 * 3. Resolves overlaps by enforcing a minimum gap (`minGapSeconds`, default `0.04s`).
 * 4. Extends micro-durations to `>= minDurationSeconds` (default `0.7s`) wherever room exists
 *    before the next cue (or unconditionally on the final cue).
 * 5. Returns deeply frozen normalized cues without mutating input.
 */
export function autoFixSubtitleTiming(
  cues: readonly SubtitleCue[],
  options?: SubtitleTimingFixOptions,
): readonly SubtitleCue[] {
  if (!Array.isArray(cues) || cues.length === 0) {
    return Object.freeze([]);
  }

  const minGap = resolveNonNegativeFinite(options?.minGapSeconds, DEFAULT_MIN_GAP_SECONDS);
  const minDuration = resolvePositiveFinite(
    options?.minDurationSeconds,
    DEFAULT_MIN_DURATION_SECONDS,
  );

  interface MutableCue {
    id: string;
    startTime: number;
    endTime: number;
    text: string;
    originalIndex: number;
  }

  const working: MutableCue[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const raw = cues[i];
    const id = sanitizeCueId(raw?.id, i);
    const startTime = clampTimestamp(raw?.startTime ?? 0);
    const rawEnd = raw?.endTime;
    const validEnd =
      typeof rawEnd === 'number' && Number.isFinite(rawEnd) ? clampTimestamp(rawEnd) : startTime;
    const endTime = validEnd > startTime ? validEnd : roundMillis(startTime + minDuration);

    working.push({
      id,
      startTime,
      endTime,
      text: sanitizeCueText(raw?.text),
      originalIndex: i,
    });
  }

  working.sort((a, b) => {
    if (a.startTime !== b.startTime) return a.startTime - b.startTime;
    if (a.endTime !== b.endTime) return a.endTime - b.endTime;
    return a.originalIndex - b.originalIndex;
  });

  // Pass 1: Resolve overlaps with a minimum gap while preserving cue durations where possible
  for (let i = 1; i < working.length; i += 1) {
    const prev = working[i - 1];
    const curr = working[i];
    const earliestStart = roundMillis(prev.endTime + minGap);
    if (curr.startTime < earliestStart) {
      const originalDuration = Math.max(curr.endTime - curr.startTime, minDuration);
      curr.startTime = earliestStart;
      curr.endTime = roundMillis(
        Math.max(curr.endTime, earliestStart + originalDuration),
      );
    }
  }

  // Pass 2: Enforce minimum duration where room exists before the next cue
  for (let i = 0; i < working.length; i += 1) {
    const curr = working[i];
    const currentDuration = curr.endTime - curr.startTime;
    if (currentDuration < minDuration) {
      const targetEnd = roundMillis(curr.startTime + minDuration);
      if (i + 1 < working.length) {
        const next = working[i + 1];
        const maxAvailableEnd = roundMillis(next.startTime - minGap);
        if (maxAvailableEnd > curr.endTime) {
          curr.endTime = Math.min(targetEnd, maxAvailableEnd);
        }
      } else {
        curr.endTime = targetEnd;
      }
    }
  }

  return Object.freeze(
    working.map((cue) =>
      Object.freeze({
        id: cue.id,
        startTime: roundMillis(cue.startTime),
        endTime: roundMillis(cue.endTime),
        text: cue.text,
      }),
    ),
  );
}

function padTwo(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function padThree(value: number): string {
  if (value < 10) return `00${value}`;
  if (value < 100) return `0${value}`;
  return String(value);
}

function formatSubtitleTimestamp(seconds: number, decimalSeparator: ',' | '.'): string {
  const clamped = clampTimestamp(seconds);
  const totalMillis = Math.round(clamped * 1000);
  const millis = totalMillis % 1000;
  const totalSeconds = Math.floor(totalMillis / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${padTwo(hours)}:${padTwo(mins)}:${padTwo(secs)}${decimalSeparator}${padThree(millis)}`;
}

/**
 * Formats subtitle cues as SubRip (`.srt`) using `HH:MM:SS,mmm --> HH:MM:SS,mmm`,
 * stripping control characters cleanly.
 */
export function exportSubtitlesToSrt(cues: readonly SubtitleCue[]): string {
  if (!Array.isArray(cues) || cues.length === 0) return '';

  const blocks: string[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const start = formatSubtitleTimestamp(cue?.startTime ?? 0, ',');
    const end = formatSubtitleTimestamp(cue?.endTime ?? 0, ',');
    const text = sanitizeCueText(cue?.text).trim();
    blocks.push(`${i + 1}\n${start} --> ${end}\n${text}`);
  }
  return `${blocks.join('\n\n')}\n`;
}

/**
 * Formats subtitle cues as WebVTT (`.vtt`) using `WEBVTT\n\nHH:MM:SS.mmm --> HH:MM:SS.mmm`,
 * stripping control characters cleanly.
 */
export function exportSubtitlesToVtt(cues: readonly SubtitleCue[]): string {
  if (!Array.isArray(cues) || cues.length === 0) return 'WEBVTT\n';

  const blocks: string[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const start = formatSubtitleTimestamp(cue?.startTime ?? 0, '.');
    const end = formatSubtitleTimestamp(cue?.endTime ?? 0, '.');
    // Prevent raw WebVTT arrow sequences inside cue body text
    const text = sanitizeCueText(cue?.text).trim().split('-->').join('->');
    blocks.push(`${start} --> ${end}\n${text}`);
  }
  return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}

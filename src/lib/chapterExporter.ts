/**
 * Zero-dependency, CodeQL-clean chapter marker & timestamp export utilities.
 *
 * Supports:
 * - YouTube description chapter lists (`MM:SS` / `HH:MM:SS`) with validation warnings
 * - Podcasting 2.0 `application/json+chapters` (`version: "1.2.0"`)
 * - WebVTT (`WEBVTT`) chapter cues (`HH:MM:SS.mmm --> HH:MM:SS.mmm`)
 */

export interface ChapterMarkerInput {
  readonly time: number;
  readonly label?: string;
}

export interface NormalizedChapterMarker {
  readonly time: number;
  readonly title: string;
}

export interface YouTubeChaptersExportResult {
  readonly text: string;
  readonly chapterCount: number;
  readonly valid: boolean;
  readonly warnings: readonly string[];
}

export interface PodcastChapterEntry {
  readonly startTime: number;
  readonly title: string;
}

export interface PodcastChaptersDocument {
  readonly version: '1.2.0';
  readonly chapters: readonly PodcastChapterEntry[];
}

const YOUTUBE_MIN_CHAPTERS = 3;
const YOUTUBE_MIN_SPACING_SECONDS = 10;

/**
 * Strip ASCII control characters (including CR/LF/tabs) and collapse runs of
 * whitespace into single spaces so exported chapter titles are always clean,
 * single-line strings. Uses char-code scanning to stay CodeQL- & lint-clean.
 */
function sanitizeChapterTitle(rawLabel: string | undefined, fallbackIndex: number): string {
  if (typeof rawLabel !== 'string' || rawLabel.length === 0) {
    return `Chapter ${fallbackIndex}`;
  }

  let cleaned = '';
  let lastWasSpace = false;

  for (let i = 0; i < rawLabel.length; i += 1) {
    const code = rawLabel.charCodeAt(i);
    const isControlOrWhitespace = code <= 0x20 || code === 0x7f;
    if (isControlOrWhitespace) {
      if (cleaned.length > 0 && !lastWasSpace) {
        cleaned += ' ';
        lastWasSpace = true;
      }
    } else {
      cleaned += rawLabel.charAt(i);
      lastWasSpace = false;
    }
  }

  const trimmed = cleaned.trim();
  return trimmed.length > 0 ? trimmed : `Chapter ${fallbackIndex}`;
}

function clampFiniteNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

function normalizeMarkers(
  markers: readonly ChapterMarkerInput[],
  totalDuration?: number,
): NormalizedChapterMarker[] {
  if (!Array.isArray(markers) || markers.length === 0) {
    return [];
  }

  const maxDuration =
    typeof totalDuration === 'number' && Number.isFinite(totalDuration) && totalDuration > 0
      ? totalDuration
      : null;

  const indexed = markers.map((marker, idx) => {
    const rawTime = clampFiniteNonNegative(marker.time);
    const clampedTime = maxDuration !== null ? Math.min(rawTime, maxDuration) : rawTime;
    return {
      time: clampedTime,
      rawLabel: marker.label,
      originalIndex: idx,
    };
  });

  indexed.sort((a, b) => a.time - b.time || a.originalIndex - b.originalIndex);

  return indexed.map((entry, idx) => ({
    time: entry.time,
    title: sanitizeChapterTitle(entry.rawLabel, idx + 1),
  }));
}

/**
 * Format finite non-negative seconds as `MM:SS` or `HH:MM:SS`.
 * Negative or non-finite values (`NaN`, `Infinity`, `-Infinity`) clamp to `00:00`
 * (or `00:00:00` when `forceHours` is true).
 */
export function formatChapterTimestamp(seconds: number, forceHours = false): string {
  const safeSeconds = Math.floor(clampFiniteNonNegative(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;

  if (hours > 0 || forceHours) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Format finite non-negative seconds as WebVTT cue timestamp `HH:MM:SS.mmm`.
 */
function formatWebVttTimestamp(seconds: number): string {
  const totalMs = Math.round(clampFiniteNonNegative(seconds) * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Export YouTube-ready chapter description lines with requirement validation:
 * - Sorts markers ascending by timestamp.
 * - Sanitizes single-line titles (strips control characters and newlines).
 * - Auto-prepends `00:00 Intro` when the first marker starts after `0` seconds.
 * - Warns if fewer than 3 chapters or if consecutive chapters are `< 10s` apart.
 */
export function exportYouTubeChapters(
  markers: readonly ChapterMarkerInput[],
  totalDuration?: number,
): YouTubeChaptersExportResult {
  const normalized = normalizeMarkers(markers, totalDuration);

  if (normalized.length === 0) {
    return Object.freeze({
      text: '',
      chapterCount: 0,
      valid: false,
      warnings: Object.freeze([
        'YouTube requires at least 3 chapters starting at 00:00.',
      ]),
    });
  }

  const chapters: NormalizedChapterMarker[] = [];
  if (Math.floor(normalized[0].time) > 0) {
    chapters.push({ time: 0, title: 'Intro' });
  }
  for (const item of normalized) {
    chapters.push(item);
  }

  const lastTime = chapters[chapters.length - 1]?.time ?? 0;
  const safeDuration =
    typeof totalDuration === 'number' && Number.isFinite(totalDuration) && totalDuration > 0
      ? totalDuration
      : 0;
  const forceHours = lastTime >= 3600 || safeDuration >= 3600;

  const warnings: string[] = [];
  if (chapters.length < YOUTUBE_MIN_CHAPTERS) {
    warnings.push(
      `YouTube requires at least ${YOUTUBE_MIN_CHAPTERS} chapters (currently ${chapters.length}).`,
    );
  }

  let shortSpacingCount = 0;
  for (let i = 1; i < chapters.length; i += 1) {
    const gap = chapters[i].time - chapters[i - 1].time;
    if (gap < YOUTUBE_MIN_SPACING_SECONDS) {
      shortSpacingCount += 1;
    }
  }
  if (shortSpacingCount > 0) {
    warnings.push(
      `${shortSpacingCount} chapter ${shortSpacingCount === 1 ? 'interval is' : 'intervals are'} shorter than ${YOUTUBE_MIN_SPACING_SECONDS}s (YouTube minimum chapter length).`,
    );
  }

  const lines = chapters.map(
    (chapter) => `${formatChapterTimestamp(chapter.time, forceHours)} ${chapter.title}`,
  );

  return Object.freeze({
    text: lines.join('\n'),
    chapterCount: chapters.length,
    valid: warnings.length === 0,
    warnings: Object.freeze(warnings),
  });
}

/**
 * Export chapters as Podcasting 2.0 `application/json+chapters` (`version: "1.2.0"`).
 */
export function exportPodcastChaptersJson(markers: readonly ChapterMarkerInput[]): string {
  const normalized = normalizeMarkers(markers);
  const payload: PodcastChaptersDocument = {
    version: '1.2.0',
    chapters: normalized.map((chapter) => ({
      startTime: Math.round(chapter.time * 1000) / 1000,
      title: chapter.title,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Export chapters as a valid `WEBVTT` chapter track (`HH:MM:SS.mmm --> HH:MM:SS.mmm`).
 */
export function exportWebVttChapters(
  markers: readonly ChapterMarkerInput[],
  totalDuration: number,
): string {
  const safeTotalDuration = clampFiniteNonNegative(totalDuration);
  const normalized = normalizeMarkers(markers, safeTotalDuration > 0 ? safeTotalDuration : undefined);

  if (normalized.length === 0) {
    return 'WEBVTT\n';
  }

  const blocks: string[] = ['WEBVTT'];

  for (let i = 0; i < normalized.length; i += 1) {
    const current = normalized[i];
    const next = normalized[i + 1];
    const endTime = next
      ? Math.max(current.time + 0.001, next.time)
      : Math.max(current.time + 1, safeTotalDuration);

    blocks.push(
      `${formatWebVttTimestamp(current.time)} --> ${formatWebVttTimestamp(endTime)}\n${current.title}`,
    );
  }

  return `${blocks.join('\n\n')}\n`;
}

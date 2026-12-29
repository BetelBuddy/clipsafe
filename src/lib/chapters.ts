/**
 * Pure timeline chapter marker types, formatting, and navigation helpers.
 *
 * Zero React/DOM dependencies — safe for unit testing and tree-shaking.
 */

export interface TimelineChapter {
  id: string;
  time: number;
  label: string;
  color?: string;
}

export const DEFAULT_CHAPTER_COLORS = [
  '#f59e0b', // amber
  '#0ea5e9', // sky
  '#10b981', // emerald
  '#a855f7', // purple
  '#f43f5e', // rose
  '#14b8a6', // teal
] as const;

const CHAPTER_JUMP_EPSILON = 0.05;

/**
 * Normalize and sort chapters ascending by `time` (clamped `>= 0`).
 */
export function sortChapters(chapters: readonly TimelineChapter[]): TimelineChapter[] {
  return [...chapters]
    .map((chapter) => ({
      ...chapter,
      time: Number.isFinite(chapter.time) ? Math.max(0, chapter.time) : 0,
    }))
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

/**
 * Format a chapter timestamp in YouTube-compatible `M:SS` (< 1h) or `H:MM:SS` (>= 1h).
 */
export function formatChapterTimestamp(seconds: number): string {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

/**
 * Format timeline chapters as a YouTube description chapter list.
 *
 * - Returns an empty string when no chapters exist.
 * - Sorts chapters ascending by `time`.
 * - Automatically prepends `0:00 Intro` if the first chapter starts after `0` seconds
 *   (YouTube requires chapters to begin at `0:00`).
 */
export function formatYouTubeChapters(chapters: readonly TimelineChapter[]): string {
  if (!chapters || chapters.length === 0) return '';

  const sorted = sortChapters(chapters);
  const lines: string[] = [];

  if (Math.floor(sorted[0].time) > 0) {
    lines.push('0:00 Intro');
  }

  for (const chapter of sorted) {
    const cleanLabel = chapter.label.replace(/[\r\n]+/g, ' ').trim() || 'Chapter';
    lines.push(`${formatChapterTimestamp(chapter.time)} ${cleanLabel}`);
  }

  return lines.join('\n');
}

/**
 * Find the previous or next chapter marker time relative to `currentTime`.
 * Uses a small epsilon (`0.05s`) so jumping backward from a marker lands on the
 * preceding marker rather than getting stuck on the current one.
 */
export function findAdjacentChapterTime(
  chapters: readonly TimelineChapter[],
  currentTime: number,
  direction: 'prev' | 'next',
): number | null {
  if (!chapters || chapters.length === 0) return null;

  const sorted = sortChapters(chapters);
  const safeCurrent = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;

  if (direction === 'next') {
    for (const chapter of sorted) {
      if (chapter.time > safeCurrent + CHAPTER_JUMP_EPSILON) {
        return chapter.time;
      }
    }
    return null;
  }

  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].time < safeCurrent - CHAPTER_JUMP_EPSILON) {
      return sorted[i].time;
    }
  }
  return null;
}

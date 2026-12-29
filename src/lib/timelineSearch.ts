/**
 * Pure timeline clip & chapter search helper.
 *
 * Uses plain case-insensitive `.toLowerCase().includes(...)` matching (no regex
 * compilation on user input) and zero React/DOM dependencies.
 */

import { formatChapterTimestamp, type TimelineChapter } from './chapters';

export type TimelineSearchFilter = 'all' | 'clips' | 'chapters';

export interface SearchableClip {
  id: string;
  trackId: string;
  label: string;
  sourceFileName?: string;
  type?: string;
  colorLabel?: string;
  color?: string;
  startOnTimeline: number;
  duration: number;
  disabled?: boolean;
}

export interface SearchableTrack {
  id: string;
  label: string;
  type?: string;
}

export interface SearchableChapter extends TimelineChapter {
  note?: string;
}

export interface TimelineSearchResult {
  kind: 'clip' | 'chapter';
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  time: number;
  formattedTime: string;
  colorDot?: string;
  colorLabel?: string;
  disabled?: boolean;
}

const COLOR_LABEL_DOTS = new Map<string, string>([
  ['blue', '#3b82f6'],
  ['emerald', '#10b981'],
  ['amber', '#f59e0b'],
  ['rose', '#f43f5e'],
  ['violet', '#8b5cf6'],
]);

function matchesQuery(haystackParts: ReadonlyArray<string | undefined>, needle: string): boolean {
  if (!needle) return true;
  for (const part of haystackParts) {
    if (part && part.toLowerCase().includes(needle)) {
      return true;
    }
  }
  return false;
}

/**
 * Filter timeline clips and chapters case-insensitively without regex injection,
 * returning results sorted chronologically by timestamp.
 */
export function searchTimelineItems(
  clips: readonly SearchableClip[],
  tracks: readonly SearchableTrack[],
  chapters: readonly SearchableChapter[],
  query: string,
  filter: TimelineSearchFilter = 'all',
): TimelineSearchResult[] {
  const needle = query.trim().toLowerCase();
  const trackMap = new Map<string, SearchableTrack>(tracks.map((t) => [t.id, t]));
  const results: TimelineSearchResult[] = [];

  if (filter === 'all' || filter === 'clips') {
    for (const clip of clips) {
      const track = trackMap.get(clip.trackId);
      const trackLabel = track?.label ?? clip.trackId;
      const clipType = clip.type ?? 'video';
      const title = clip.label?.trim() || clip.sourceFileName?.trim() || 'Untitled Clip';
      const colorLabel = clip.colorLabel && clip.colorLabel !== 'default' ? clip.colorLabel : undefined;

      if (
        !matchesQuery(
          [title, clip.sourceFileName, trackLabel, clipType, colorLabel],
          needle,
        )
      ) {
        continue;
      }

      const safeTime = Number.isFinite(clip.startOnTimeline) ? Math.max(0, clip.startOnTimeline) : 0;
      results.push({
        kind: 'clip',
        id: clip.id,
        title,
        subtitle: clip.sourceFileName && clip.sourceFileName !== title ? clip.sourceFileName : trackLabel,
        badge: `${trackLabel} · ${clipType}`,
        time: safeTime,
        formattedTime: formatChapterTimestamp(safeTime),
        colorDot: colorLabel ? COLOR_LABEL_DOTS.get(colorLabel) : undefined,
        colorLabel,
        disabled: clip.disabled,
      });
    }
  }

  if (filter === 'all' || filter === 'chapters') {
    for (const chapter of chapters) {
      const title = chapter.label?.trim() || 'Chapter';
      if (!matchesQuery([title, chapter.note, 'chapter'], needle)) {
        continue;
      }

      const safeTime = Number.isFinite(chapter.time) ? Math.max(0, chapter.time) : 0;
      results.push({
        kind: 'chapter',
        id: chapter.id,
        title,
        subtitle: chapter.note?.trim() || 'Chapter marker',
        badge: 'Chapter',
        time: safeTime,
        formattedTime: formatChapterTimestamp(safeTime),
        colorDot: chapter.color || '#f59e0b',
      });
    }
  }

  results.sort((a, b) => {
    if (a.time !== b.time) return a.time - b.time;
    if (a.kind !== b.kind) return a.kind === 'chapter' ? -1 : 1;
    return a.title.localeCompare(b.title);
  });

  return results;
}

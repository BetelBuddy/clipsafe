/**
 * Leaf-level subtitle & caption utility module.
 * Uses type-only imports from stores so it has zero circular dependencies.
 */
import type { CaptionSegment, CaptionWord } from '@/stores/captionsStore';

export interface ParsedSubtitleBlock {
  index: number;
  start: number;
  end: number;
  rawText: string;
  text: string;
}

export interface GroupCaptionWordsOptions {
  maxGapSeconds?: number;
  maxWordsPerGroup?: number;
}

const HTML_ENTITY_MAP = new Map<string, string>([
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&#39;', "'"],
  ['&apos;', "'"],
  ['&nbsp;', ' '],
]);

/**
 * Decode common HTML entities in a single pass (CodeQL-safe).
 */
export function decodeSubtitleEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (match) => {
    return HTML_ENTITY_MAP.get(match.toLowerCase()) ?? match;
  });
}

/**
 * Strip markup tags and normalize whitespace for a subtitle cue in a CodeQL-safe manner.
 */
export function cleanSubtitleCueText(raw: string): string {
  const withoutTags = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '');
  const decoded = decodeSubtitleEntities(withoutTags);
  return decoded.replace(/\s+/g, ' ').trim();
}

/**
 * Parse a timestamp string into seconds.
 * Supports:
 * - HH:MM:SS,mmm or HH:MM:SS.mmm
 * - MM:SS,mmm or MM:SS.mmm
 * - HH:MM:SS or MM:SS or M:SS
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const match = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const ms = match[4] ? Number(match[4].padEnd(3, '0')) : 0;
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds + ms / 1000;
}

/**
 * Format seconds into SRT timestamp `HH:MM:SS,mmm`.
 * Rounds to total integer milliseconds first so values like `1.9996` carry cleanly
 * to `00:00:02,000` instead of producing `00:00:01,1000`.
 */
export function formatSRTTime(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(clamped * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Format seconds into WebVTT timestamp `HH:MM:SS.mmm` with rollover-safe rounding.
 */
export function formatVTTTime(seconds: number): string {
  return formatSRTTime(seconds).replace(',', '.');
}

const CUE_TIME_RANGE_REGEX =
  /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/;

/**
 * Parse SRT or WebVTT content into raw timed subtitle blocks.
 * Skips WEBVTT/NOTE/STYLE/REGION headers and malformed cues.
 */
export function parseSubtitleBlocks(content: string): ParsedSubtitleBlock[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) return [];

  const rawBlocks = normalized.split(/\n{2,}/);
  const parsed: ParsedSubtitleBlock[] = [];

  for (const block of rawBlocks) {
    const trimmed = block.trim();
    if (
      !trimmed ||
      trimmed.startsWith('WEBVTT') ||
      trimmed.startsWith('NOTE') ||
      trimmed.startsWith('STYLE') ||
      trimmed.startsWith('REGION')
    ) {
      continue;
    }

    const lines = trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    const timeLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeMatch = CUE_TIME_RANGE_REGEX.exec(lines[timeLineIdx]);
    if (!timeMatch) continue;

    const start = parseTimestampToSeconds(timeMatch[1]);
    const end = parseTimestampToSeconds(timeMatch[2]);
    if (start === null || end === null) continue;

    const rawText = lines.slice(timeLineIdx + 1).join(' ');
    const text = cleanSubtitleCueText(rawText);
    if (!text) continue;

    parsed.push({
      index: parsed.length + 1,
      start,
      end: Math.max(end, start + 0.1),
      rawText,
      text,
    });
  }

  return parsed;
}

/**
 * Group non-deleted, non-silence caption words into display chunks separated by
 * pause gaps or maximum words per cue.
 */
export function groupActiveCaptionWords(
  segments: CaptionSegment[],
  options: GroupCaptionWordsOptions = {},
): CaptionWord[][] {
  const maxGapSeconds = options.maxGapSeconds ?? 0.5;
  const maxWordsPerGroup = options.maxWordsPerGroup ?? 12;

  const activeWords = segments.flatMap((seg) =>
    seg.words.filter((w) => !w.deleted && w.type !== 'silence'),
  );
  if (activeWords.length === 0) return [];

  const groups: CaptionWord[][] = [];
  let current: CaptionWord[] = [];

  for (const word of activeWords) {
    if (current.length > 0) {
      const gap = word.start - current[current.length - 1].end;
      if (gap > maxGapSeconds || current.length >= maxWordsPerGroup) {
        groups.push(current);
        current = [];
      }
    }
    current.push(word);
  }

  if (current.length > 0) {
    groups.push(current);
  }

  return groups;
}

/**
 * Serialize active caption segments into standard SubRip (.srt) format.
 */
export function serializeCaptionsToSRT(
  segments: CaptionSegment[],
  options?: GroupCaptionWordsOptions,
): string {
  const groups = groupActiveCaptionWords(segments, options);
  if (groups.length === 0) return '';

  return groups
    .map((group, idx) => {
      const start = formatSRTTime(group[0].start);
      const end = formatSRTTime(group[group.length - 1].end);
      const text = group.map((w) => w.text).join(' ');
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}

/**
 * Serialize active caption segments into standard WebVTT (.vtt) format.
 */
export function serializeCaptionsToVTT(
  segments: CaptionSegment[],
  options?: GroupCaptionWordsOptions,
): string {
  const groups = groupActiveCaptionWords(segments, options);
  if (groups.length === 0) return '';

  const cues: string[] = ['WEBVTT\n'];
  for (const group of groups) {
    const start = formatVTTTime(group[0].start);
    const end = formatVTTTime(group[group.length - 1].end);
    const text = group.map((w) => w.text).join(' ');
    cues.push(`${start} --> ${end}\n${text}\n`);
  }

  return cues.join('\n');
}

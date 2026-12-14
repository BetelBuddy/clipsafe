/**
 * Transcript Parser, Serializer & Downstream Generator
 * Supports SRT, WebVTT, raw YouTube transcripts (timestamped or plain text),
 * XML timedtext, and conversion to/from ClipSafe's CaptionSegment model.
 */

import { classifyWord, type CaptionSegment, type CaptionWord } from '@/stores/captionsStore';
import { sanitizeText } from './urlParser';

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

export interface TranscriptMetadata {
  title?: string;
  author?: string;
  sourceUrl?: string;
  language?: string;
  strategy?: string;
}

export interface ChapterMarker {
  title: string;
  start: number;
  end: number;
  summary: string;
}

export interface QuoteClip {
  text: string;
  start: number;
  end: number;
  reason: string;
}

let idCounter = 0;
function nextSegId(prefix = 'tseg'): string {
  idCounter += 1;
  return `${prefix}-${idCounter}-${Math.random().toString(36).slice(2, 7)}`;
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
  const match = cleaned.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const ms = match[4] ? Number(match[4].padEnd(3, '0')) : 0;
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds + ms / 1000;
}

export function formatSRTTime(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(clamped * 1000);
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVTTTime(seconds: number): string {
  return formatSRTTime(seconds).replace(',', '.');
}

export function formatDisplayTime(seconds: number): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalSec = Math.floor(clamped);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function cleanCueText(raw: string): { text: string; speaker?: string } {
  // Extract optional VTT voice tag <v Speaker Name>
  let speaker: string | undefined;
  const voiceMatch = raw.match(/<v(?:\.[^>\s]+)?\s+([^>]+)>/i);
  if (voiceMatch) {
    speaker = sanitizeText(decodeHtmlEntities(voiceMatch[1]), 60) || undefined;
  }

  // Remove script/style blocks completely before stripping remaining HTML tags
  const withoutScripts = raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const decoded = decodeHtmlEntities(withoutScripts.replace(/<[^>]+>/g, ' '));
  let text = sanitizeText(decoded, 2000);

  // Extract inline "Speaker 1: Hello" prefix if no voice tag
  if (!speaker) {
    const inlineSpeaker = text.match(/^([A-Z][a-zA-Z0-9 _.-]{1,28}):\s+(.+)$/);
    if (inlineSpeaker) {
      speaker = sanitizeText(inlineSpeaker[1], 60);
      text = inlineSpeaker[2].trim();
    }
  }

  return { text, speaker };
}

/**
 * Parse SRT subtitle content into structured TranscriptSegment[].
 */
export function parseSRT(content: string): TranscriptSegment[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    // Find the line with -->
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeMatch = lines[timeLineIdx].match(
      /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/,
    );
    if (!timeMatch) continue;

    const start = parseTimestampToSeconds(timeMatch[1]);
    const end = parseTimestampToSeconds(timeMatch[2]);
    if (start === null || end === null) continue;

    const rawText = lines.slice(timeLineIdx + 1).join(' ');
    const { text, speaker } = cleanCueText(rawText);
    if (!text) continue;

    segments.push({
      id: nextSegId('srt'),
      start,
      end: Math.max(end, start + 0.1),
      text,
      speaker,
    });
  }

  return segments;
}

/**
 * Parse WebVTT (.vtt) content into structured TranscriptSegment[].
 */
export function parseVTT(content: string): TranscriptSegment[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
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

    const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeMatch = lines[timeLineIdx].match(
      /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/,
    );
    if (!timeMatch) continue;

    const start = parseTimestampToSeconds(timeMatch[1]);
    const end = parseTimestampToSeconds(timeMatch[2]);
    if (start === null || end === null) continue;

    const rawText = lines.slice(timeLineIdx + 1).join(' ');
    const { text, speaker } = cleanCueText(rawText);
    if (!text) continue;

    segments.push({
      id: nextSegId('vtt'),
      start,
      end: Math.max(end, start + 0.1),
      text,
      speaker,
    });
  }

  return segments;
}

/**
 * Parse YouTube XML timedtext (<transcript><text start="..." dur="...">...</text></transcript>).
 */
export function parseTimedTextXML(xml: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];
  const regex = /<text\b[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const start = Number(match[1]);
    const dur = match[2] ? Number(match[2]) : 3;
    const { text, speaker } = cleanCueText(match[3]);
    if (!Number.isFinite(start) || !text) continue;
    segments.push({
      id: nextSegId('xml'),
      start,
      end: start + (Number.isFinite(dur) && dur > 0 ? dur : 3),
      text,
      speaker,
    });
  }
  return segments;
}

/**
 * Parse raw pasted YouTube transcripts (with or without timestamps) or auto-detect SRT/VTT/XML.
 */
export function parseTranscriptAuto(content: string): TranscriptSegment[] {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];

  if (/^WEBVTT/i.test(trimmed)) {
    return parseVTT(trimmed);
  }

  if (/<text\b[^>]*start="/i.test(trimmed)) {
    return parseTimedTextXML(trimmed);
  }

  if (/\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[,.]\d{1,3}/.test(trimmed)) {
    return parseSRT(trimmed);
  }

  return parseRawTranscript(trimmed);
}

/**
 * Parse raw pasted transcript text (YouTube sidebar copy-paste, inline timestamps, or plain text).
 */
export function parseRawTranscript(content: string): TranscriptSegment[] {
  const lines = content
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const standaloneTimeRegex = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?$/;
  const inlineTimeRegex = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s*[-–—:]?\s+(.+)$/;

  const entries: Array<{ start: number; text: string; speaker?: string }> = [];
  let pendingTime: number | null = null;

  for (const line of lines) {
    const standalone = line.match(standaloneTimeRegex);
    if (standalone) {
      const sec = parseTimestampToSeconds(standalone[1]);
      if (sec !== null) {
        pendingTime = sec;
        continue;
      }
    }

    const inline = line.match(inlineTimeRegex);
    if (inline) {
      const sec = parseTimestampToSeconds(inline[1]);
      if (sec !== null) {
        const { text, speaker } = cleanCueText(inline[2]);
        if (text) {
          entries.push({ start: sec, text, speaker });
        }
        pendingTime = null;
        continue;
      }
    }

    if (pendingTime !== null) {
      const { text, speaker } = cleanCueText(line);
      if (text) {
        entries.push({ start: pendingTime, text, speaker });
      }
      pendingTime = null;
    } else if (entries.length > 0) {
      // Continuation line of previous timestamped entry
      const { text } = cleanCueText(line);
      if (text) {
        entries[entries.length - 1].text = `${entries[entries.length - 1].text} ${text}`.trim();
      }
    }
  }

  if (entries.length > 0) {
    return entries.map((entry, idx) => {
      const next = entries[idx + 1];
      const estimatedDuration = Math.max(2, Math.min(8, entry.text.split(/\s+/).length * 0.45));
      const end = next && next.start > entry.start ? next.start : entry.start + estimatedDuration;
      return {
        id: nextSegId('raw'),
        start: entry.start,
        end,
        text: entry.text,
        speaker: entry.speaker,
      };
    });
  }

  // Fallback: plain text without timestamps -> chunk by sentence/line with estimated timing (~150 wpm)
  const sanitizedAll = sanitizeText(lines.join(' '), 50000);
  if (!sanitizedAll) return [];

  const sentences = sanitizedAll
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let cursor = 0;
  return sentences.map((sentence) => {
    const wordCount = Math.max(1, sentence.split(/\s+/).length);
    const dur = Number(Math.max(1.5, (wordCount / 2.5)).toFixed(2));
    const seg: TranscriptSegment = {
      id: nextSegId('plain'),
      start: Number(cursor.toFixed(2)),
      end: Number((cursor + dur).toFixed(2)),
      text: sentence,
    };
    cursor += dur;
    return seg;
  });
}

// ==================== Serializers ====================

export function serializeSRT(segments: TranscriptSegment[]): string {
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((seg, idx) => {
      const prefix = seg.speaker ? `${seg.speaker}: ` : '';
      return `${idx + 1}\n${formatSRTTime(seg.start)} --> ${formatSRTTime(seg.end)}\n${prefix}${seg.text.trim()}`;
    })
    .join('\n\n');
}

export function serializeVTT(segments: TranscriptSegment[]): string {
  const cues = segments
    .filter((s) => s.text.trim().length > 0)
    .map((seg) => {
      const text = seg.speaker ? `<v ${seg.speaker}>${seg.text.trim()}` : seg.text.trim();
      return `${formatVTTTime(seg.start)} --> ${formatVTTTime(seg.end)}\n${text}`;
    })
    .join('\n\n');
  return cues ? `WEBVTT\n\n${cues}\n` : 'WEBVTT\n';
}

export function serializeTXT(
  segments: TranscriptSegment[],
  options: { includeTimestamps?: boolean; includeSpeakers?: boolean } = {},
): string {
  const { includeTimestamps = true, includeSpeakers = true } = options;
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((seg) => {
      const parts: string[] = [];
      if (includeTimestamps) parts.push(`[${formatDisplayTime(seg.start)}]`);
      if (includeSpeakers && seg.speaker) parts.push(`${seg.speaker}:`);
      parts.push(seg.text.trim());
      return parts.join(' ');
    })
    .join('\n');
}

export function serializeJSON(
  segments: TranscriptSegment[],
  metadata: TranscriptMetadata = {},
): string {
  return JSON.stringify(
    {
      metadata: {
        ...metadata,
        exportedAt: new Date().toISOString(),
        generator: 'ClipSafe Browser-Side Video Link & Transcript Studio',
      },
      segmentCount: segments.length,
      segments: segments.map((s) => ({
        start: Number(s.start.toFixed(3)),
        end: Number(s.end.toFixed(3)),
        speaker: s.speaker,
        text: s.text,
      })),
    },
    null,
    2,
  );
}

export function serializeMarkdown(
  segments: TranscriptSegment[],
  metadata: TranscriptMetadata = {},
  chapters: ChapterMarker[] = [],
  summary?: string,
): string {
  const lines: string[] = [];
  lines.push(`# ${metadata.title || 'Video Transcript'}`);
  lines.push('');
  if (metadata.author) lines.push(`- **Author / Channel**: ${metadata.author}`);
  if (metadata.sourceUrl) lines.push(`- **Source**: ${metadata.sourceUrl}`);
  if (metadata.strategy) lines.push(`- **Processing**: ${metadata.strategy} (100% Client-Side)`);
  lines.push(`- **Segments**: ${segments.length}`);
  lines.push('');

  if (summary && summary.trim()) {
    lines.push('## Summary & Hooks');
    lines.push('');
    lines.push(summary.trim());
    lines.push('');
  }

  if (chapters.length > 0) {
    lines.push('## Chapters');
    lines.push('');
    for (const ch of chapters) {
      lines.push(`- **${formatDisplayTime(ch.start)}** — ${ch.title}`);
    }
    lines.push('');
  }

  lines.push('## Transcript');
  lines.push('');
  for (const seg of segments) {
    const speaker = seg.speaker ? `**${seg.speaker}:** ` : '';
    lines.push(`- \`${formatDisplayTime(seg.start)}\` ${speaker}${seg.text.trim()}`);
  }
  lines.push('');

  return lines.join('\n');
}

/**
 * Convert TranscriptSegment[] into ClipSafe Editor's CaptionSegment[] format
 * (distributing word-level timestamps smoothly across each segment).
 */
export function toEditorCaptionSegments(segments: TranscriptSegment[]): CaptionSegment[] {
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((seg, si) => {
      const rawWords = seg.text.trim().split(/\s+/).filter(Boolean);
      const duration = Math.max(0.1, seg.end - seg.start);
      const wordDur = duration / Math.max(1, rawWords.length);

      const words: CaptionWord[] = rawWords.map((wordText, wi) => {
        const wStart = seg.start + wi * wordDur;
        const wEnd = seg.start + (wi + 1) * wordDur;
        return {
          id: `vl-w-${si}-${wi}-${Math.random().toString(36).slice(2, 7)}`,
          text: wordText,
          start: Number(wStart.toFixed(3)),
          end: Number(wEnd.toFixed(3)),
          speaker: seg.speaker || 'Speaker 1',
          confidence: 0.95,
          type: classifyWord(wordText),
          deleted: false,
        };
      });

      return {
        id: `vl-seg-${si}-${Math.random().toString(36).slice(2, 7)}`,
        speaker: seg.speaker || 'Speaker 1',
        words,
        start: seg.start,
        end: seg.end,
      };
    });
}

/**
 * Generate offline heuristic chapter markers from transcript segments
 * (works 100% locally without requiring any external AI API key).
 */
export function generateLocalChapters(segments: TranscriptSegment[], targetCount = 5): ChapterMarker[] {
  if (segments.length === 0) return [];
  const totalDur = segments[segments.length - 1].end - segments[0].start;
  const count = Math.min(Math.max(1, targetCount), Math.max(1, Math.ceil(segments.length / 3)));
  const chunkSize = Math.max(1, Math.ceil(segments.length / count));

  const chapters: ChapterMarker[] = [];
  for (let i = 0; i < segments.length; i += chunkSize) {
    const slice = segments.slice(i, i + chunkSize);
    if (slice.length === 0) continue;
    const firstText = slice[0].text.trim();
    const titleWords = firstText.split(/\s+/).slice(0, 7).join(' ');
    const title = titleWords.length < firstText.length ? `${titleWords}...` : titleWords;
    chapters.push({
      title: i === 0 && totalDur > 0 ? `Intro: ${title}` : title,
      start: slice[0].start,
      end: slice[slice.length - 1].end,
      summary: slice.map((s) => s.text).join(' ').slice(0, 180),
    });
  }

  return chapters;
}

/**
 * Extract high-signal quote clips locally (questions, impactful statements, key phrases).
 */
export function extractLocalQuoteClips(segments: TranscriptSegment[], maxQuotes = 5): QuoteClip[] {
  if (segments.length === 0) return [];
  const hookPatterns: Array<{ regex: RegExp; reason: string }> = [
    { regex: /\?$/, reason: 'Engaging question' },
    { regex: /\b(secret|mistake|important|never|always|best|worst|key|tip|hack|truth|actually)\b/i, reason: 'High-impact hook' },
    { regex: /\b(first|second|third|step|number one|finally)\b/i, reason: 'Structured takeaway' },
    { regex: /\b(\d+%|\d+x|\$\d+)\b/i, reason: 'Concrete metric / stat' },
  ];

  const scored: Array<QuoteClip & { score: number }> = [];
  for (const seg of segments) {
    const words = seg.text.trim().split(/\s+/);
    if (words.length < 5 || words.length > 45) continue;

    let score = 0;
    let reason = 'Quotable segment';
    for (const p of hookPatterns) {
      if (p.regex.test(seg.text)) {
        score += 2;
        reason = p.reason;
      }
    }
    if (words.length >= 8 && words.length <= 24) score += 1;
    if (score > 0) {
      scored.push({
        text: seg.text.trim(),
        start: seg.start,
        end: seg.end,
        reason,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxQuotes).map(({ text, start, end, reason }) => ({
    text,
    start,
    end,
    reason,
  }));
}

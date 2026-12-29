import { describe, it, expect } from 'vitest';
import {
  parseTimestampToSeconds,
  formatSRTTime,
  formatVTTTime,
  parseSubtitleBlocks,
  cleanSubtitleCueText,
  groupActiveCaptionWords,
} from '@/lib/subtitleUtils';
import type { CaptionSegment } from '@/stores/captionsStore';

describe('subtitleUtils consolidation', () => {
  describe('parseTimestampToSeconds', () => {
    it('parses HH:MM:SS,mmm, HH:MM:SS.mmm, and MM:SS.mmm timestamps', () => {
      expect(parseTimestampToSeconds('00:00:01,500')).toBeCloseTo(1.5, 4);
      expect(parseTimestampToSeconds('01:02:03.250')).toBeCloseTo(3723.25, 4);
      expect(parseTimestampToSeconds('02:30.500')).toBeCloseTo(150.5, 4);
      expect(parseTimestampToSeconds('invalid')).toBeNull();
    });
  });

  describe('rollover-safe formatSRTTime and formatVTTTime', () => {
    it('handles sub-millisecond rollover without emitting 1000ms or 60s', () => {
      expect(formatSRTTime(1.9996)).toBe('00:00:02,000');
      expect(formatVTTTime(1.9996)).toBe('00:00:02.000');

      expect(formatSRTTime(59.9996)).toBe('00:01:00,000');
      expect(formatVTTTime(59.9996)).toBe('00:01:00.000');

      expect(formatSRTTime(3599.9996)).toBe('01:00:00,000');
      expect(formatVTTTime(3599.9996)).toBe('01:00:00.000');
    });

    it('clamps negative and non-finite inputs to zero', () => {
      expect(formatSRTTime(-5)).toBe('00:00:00,000');
      expect(formatVTTTime(Number.NaN)).toBe('00:00:00.000');
      expect(formatSRTTime(Number.POSITIVE_INFINITY)).toBe('00:00:00,000');
    });
  });

  describe('parseSubtitleBlocks and cue cleanup', () => {
    it('parses SRT and WebVTT cues while stripping formatting tags and decoding entities once', () => {
      const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.500 align:start position:0%
<b>Hello</b> &amp; welcome &lt;everyone&gt;

00:00:04.000 --> 00:00:06.250
It&#39;s &quot;ClipSafe&quot; &nbsp; ready`;

      const blocks = parseSubtitleBlocks(vtt);
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toMatchObject({
        start: 1,
        end: 3.5,
        text: 'Hello & welcome <everyone>',
      });
      expect(blocks[1]).toMatchObject({
        start: 4,
        end: 6.25,
        text: 'It\'s "ClipSafe" ready',
      });
    });

    it('does not double-decode ampersand entities in cleanSubtitleCueText', () => {
      expect(cleanSubtitleCueText('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
    });
  });

  describe('groupActiveCaptionWords', () => {
    it('groups active non-deleted, non-silence words by maxWordsPerLine', () => {
      const segments: CaptionSegment[] = [
        {
          id: 'seg1',
          speaker: 'Speaker 1',
          start: 0,
          end: 2.2,
          words: [
            { id: 'w1', text: 'One', start: 0, end: 0.4, type: 'word', deleted: false, confidence: 0.99 },
            { id: 'w2', text: 'Two', start: 0.4, end: 0.8, type: 'word', deleted: true, confidence: 0.99 },
            { id: 'w3', text: '...', start: 0.8, end: 1.0, type: 'silence', deleted: false, confidence: 0.99 },
            { id: 'w4', text: 'Three', start: 1.0, end: 1.4, type: 'word', deleted: false, confidence: 0.99 },
            { id: 'w5', text: 'Four', start: 1.4, end: 1.8, type: 'word', deleted: false, confidence: 0.99 },
            { id: 'w6', text: 'Five', start: 1.8, end: 2.2, type: 'word', deleted: false, confidence: 0.99 },
          ],
        },
      ];

      const groups = groupActiveCaptionWords(segments, { maxWordsPerGroup: 2, maxGapSeconds: 2 });
      expect(groups).toHaveLength(2);
      expect(groups[0].map((w) => w.text)).toEqual(['One', 'Three']);
      expect(groups[1].map((w) => w.text)).toEqual(['Four', 'Five']);
    });
  });
});

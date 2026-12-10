import { describe, it, expect } from 'vitest';
import {
  parseSRT,
  parseVTT,
  parseRawTranscript,
  parseTranscriptAuto,
  parseTimedTextXML,
  serializeSRT,
  serializeVTT,
  serializeTXT,
  serializeJSON,
  serializeMarkdown,
  toEditorCaptionSegments,
  generateLocalChapters,
  extractLocalQuoteClips,
} from '@/lib/videoLink/transcriptParser';

describe('transcriptParser — SRT, VTT, XML & Raw transcript parsing + serialization', () => {
  const sampleSRT = `1
00:00:01,000 --> 00:00:04,500
Host: Welcome to ClipSafe!

2
00:00:05,000 --> 00:00:09,250
<b>Everything</b> runs 100% in your browser.<script>alert(1)</script>
`;

  const sampleVTT = `WEBVTT

NOTE This is a comment block

00:00.500 --> 00:03.200 align:start
<v Alice>Hello everyone, ready to start?

00:03.500 --> 00:07.000
<c>This is the most important secret tip you will ever learn.</c>
`;

  it('parses SRT and sanitizes embedded HTML/script tags', () => {
    const segs = parseSRT(sampleSRT);
    expect(segs).toHaveLength(2);
    expect(segs[0].start).toBeCloseTo(1.0);
    expect(segs[0].end).toBeCloseTo(4.5);
    expect(segs[0].speaker).toBe('Host');
    expect(segs[0].text).toBe('Welcome to ClipSafe!');
    expect(segs[1].text).toBe('Everything runs 100% in your browser.');
  });

  it('parses WebVTT including voice tags and ignores NOTE blocks', () => {
    const segs = parseVTT(sampleVTT);
    expect(segs).toHaveLength(2);
    expect(segs[0].speaker).toBe('Alice');
    expect(segs[0].text).toBe('Hello everyone, ready to start?');
    expect(segs[0].start).toBeCloseTo(0.5);
    expect(segs[1].text).toContain('most important secret tip');
  });

  it('parses YouTube XML timedtext payloads', () => {
    const xml = `<transcript><text start="1.2" dur="2.5">Hello &amp; welcome</text><text start="4.0" dur="3.0">Second line</text></transcript>`;
    const segs = parseTimedTextXML(xml);
    expect(segs).toHaveLength(2);
    expect(segs[0].text).toBe('Hello & welcome');
    expect(segs[0].start).toBeCloseTo(1.2);
    expect(segs[0].end).toBeCloseTo(3.7);
  });

  it('parses raw YouTube sidebar transcript format (timestamp on own line)', () => {
    const raw = `0:00
First segment text here
0:12
Second segment text here
1:05
Third segment text here`;
    const segs = parseRawTranscript(raw);
    expect(segs).toHaveLength(3);
    expect(segs[0].start).toBe(0);
    expect(segs[0].end).toBe(12);
    expect(segs[1].start).toBe(12);
    expect(segs[2].start).toBe(65);
  });

  it('parses raw transcript with inline timestamps and plain text fallback', () => {
    const inline = `[00:05] Intro to local Whisper\n[00:18] Zero server architecture`;
    const inlineSegs = parseTranscriptAuto(inline);
    expect(inlineSegs).toHaveLength(2);
    expect(inlineSegs[0].start).toBe(5);
    expect(inlineSegs[1].start).toBe(18);

    const plain = 'First sentence without timestamps. Second sentence without timestamps!';
    const plainSegs = parseTranscriptAuto(plain);
    expect(plainSegs).toHaveLength(2);
    expect(plainSegs[0].start).toBe(0);
    expect(plainSegs[1].start).toBeGreaterThan(0);
  });

  it('round-trips SRT and VTT serialization cleanly', () => {
    const original = parseSRT(sampleSRT);
    const srtOut = serializeSRT(original);
    const reparsedSRT = parseSRT(srtOut);
    expect(reparsedSRT).toHaveLength(2);
    expect(reparsedSRT[0].text).toBe('Welcome to ClipSafe!');

    const vttOut = serializeVTT(original);
    expect(vttOut.startsWith('WEBVTT')).toBe(true);
    const reparsedVTT = parseVTT(vttOut);
    expect(reparsedVTT).toHaveLength(2);
    expect(reparsedVTT[0].speaker).toBe('Host');
  });

  it('serializes TXT (with/without timestamps), JSON, and Markdown', () => {
    const segs = parseVTT(sampleVTT);
    const timedTxt = serializeTXT(segs, { includeTimestamps: true });
    expect(timedTxt).toContain('[0:00]');
    expect(timedTxt).toContain('Alice:');

    const plainTxt = serializeTXT(segs, { includeTimestamps: false, includeSpeakers: false });
    expect(plainTxt).not.toContain('[0:00]');

    const jsonStr = serializeJSON(segs, { title: 'Demo Video' });
    const parsedJson = JSON.parse(jsonStr);
    expect(parsedJson.segmentCount).toBe(2);
    expect(parsedJson.metadata.title).toBe('Demo Video');

    const chapters = generateLocalChapters(segs, 2);
    const md = serializeMarkdown(segs, { title: 'Demo Video' }, chapters, 'Great summary');
    expect(md).toContain('# Demo Video');
    expect(md).toContain('## Summary & Hooks');
    expect(md).toContain('## Chapters');
  });

  it('converts TranscriptSegment[] to ClipSafe Editor CaptionSegment[]', () => {
    const segs = parseSRT(sampleSRT);
    const captions = toEditorCaptionSegments(segs);
    expect(captions).toHaveLength(2);
    expect(captions[0].speaker).toBe('Host');
    expect(captions[0].words.length).toBe(3);
    expect(captions[0].words[0].start).toBeCloseTo(1.0);
  });

  it('extracts local chapters and quote clips offline', () => {
    const segs = parseVTT(sampleVTT);
    const quotes = extractLocalQuoteClips(segs);
    expect(quotes.length).toBeGreaterThan(0);
    expect(quotes[0].reason).toBeTruthy();
  });
});

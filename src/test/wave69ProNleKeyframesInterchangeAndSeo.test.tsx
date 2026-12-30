import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  evaluateCubicBezierY,
  evaluateKeyframeTrack,
  sampleKeyframeCurve,
  type KeyframePoint,
} from '@/lib/keyframeCurves';
import { KeyframeGraphPanel } from '@/components/editor/KeyframeGraphPanel';
import {
  escapeXml,
  exportToCmx3600Edl,
  exportToFcpxml,
  exportToOtio,
  parseOtioTimeline,
  toFcpxmlRationalTime,
  toSmpteTimecode,
  type NleInterchangeProject,
} from '@/lib/nleInterchange';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

describe('Wave 69 — Pro Keyframe Bezier Curve Engine, FCPXML/EDL/OTIO Interchange & 444-Route SEO', () => {
  describe('1. Pro Keyframe Cubic-Bezier Curve Engine', () => {
    it('evaluates cubic-bezier curves accurately with clamping and Newton-Raphson + bisection fallback', () => {
      // Boundary clamping
      expect(evaluateCubicBezierY(-0.5, 0.42, 0, 0.58, 1)).toBe(0);
      expect(evaluateCubicBezierY(0, 0.42, 0, 0.58, 1)).toBe(0);
      expect(evaluateCubicBezierY(1, 0.42, 0, 0.58, 1)).toBe(1);
      expect(evaluateCubicBezierY(1.8, 0.42, 0, 0.58, 1)).toBe(1);

      // Linear identity
      expect(evaluateCubicBezierY(0.25, 0, 0, 1, 1)).toBeCloseTo(0.25, 5);
      expect(evaluateCubicBezierY(0.75, 0, 0, 1, 1)).toBeCloseTo(0.75, 5);

      // Ease-in (0.42, 0, 1, 1) lags behind linear at midpoint
      const easeInMid = evaluateCubicBezierY(0.5, 0.42, 0, 1, 1);
      expect(easeInMid).toBeLessThan(0.4);
      expect(easeInMid).toBeGreaterThan(0.25);

      // Ease-out (0, 0, 0.58, 1) leads ahead of linear at midpoint
      const easeOutMid = evaluateCubicBezierY(0.5, 0, 0, 0.58, 1);
      expect(easeOutMid).toBeGreaterThan(0.6);
      expect(easeOutMid).toBeLessThan(0.75);

      // Ease-in-out (0.42, 0, 0.58, 1) is symmetric at 0.5
      expect(evaluateCubicBezierY(0.5, 0.42, 0, 0.58, 1)).toBeCloseTo(0.5, 4);

      // Steep horizontal-tangent curve exercising bisection fallback cleanly
      const steep = evaluateCubicBezierY(0.5, 1, 0, 0, 1);
      expect(Number.isFinite(steep)).toBe(true);
      expect(steep).toBeCloseTo(0.5, 2);
    });

    it('evaluates unsorted keyframe tracks across all easing modes, hold step, custom cubic-bezier, and boundary clamping', () => {
      expect(evaluateKeyframeTrack([], 2.5, 42)).toBe(42);

      const track: KeyframePoint[] = [
        { id: 'k3', timeSec: 4, value: 100, easing: 'hold' },
        { id: 'k1', timeSec: 1, value: 0, easing: 'linear' },
        { id: 'k2', timeSec: 2, value: 50, easing: 'ease-in' },
        { id: 'k4', timeSec: 6, value: 200, easing: 'cubic-bezier', handleOut: [0.2, 0.8], handleIn: [0.8, 0.2] },
        { id: 'k5', timeSec: 8, value: 300, easing: 'ease-out' },
      ];

      // Clamping before first & after last
      expect(evaluateKeyframeTrack(track, 0)).toBe(0);
      expect(evaluateKeyframeTrack(track, 1)).toBe(0);
      expect(evaluateKeyframeTrack(track, 99)).toBe(300);

      // Linear segment [1..2]: 0 -> 50
      expect(evaluateKeyframeTrack(track, 1.5)).toBeCloseTo(25, 4);

      // Ease-in segment [2..4]: 50 -> 100 (midpoint < 75)
      const easeInVal = evaluateKeyframeTrack(track, 3);
      expect(easeInVal).toBeGreaterThan(50);
      expect(easeInVal).toBeLessThan(75);

      // Hold segment [4..6]: stays at 100 until t=6
      expect(evaluateKeyframeTrack(track, 4.01)).toBe(100);
      expect(evaluateKeyframeTrack(track, 5.99)).toBe(100);
      expect(evaluateKeyframeTrack(track, 6)).toBe(200);

      // Custom cubic-bezier segment [6..8]: 200 -> 300
      const customVal = evaluateKeyframeTrack(track, 7);
      expect(customVal).toBeGreaterThan(200);
      expect(customVal).toBeLessThan(300);
    });

    it('samples keyframe curves into polyline points for SVG rendering', () => {
      const kfs: KeyframePoint[] = [
        { id: 'a', timeSec: 0, value: 0, easing: 'ease-in-out' },
        { id: 'b', timeSec: 4, value: 1, easing: 'linear' },
      ];
      const sampled = sampleKeyframeCurve(kfs, 0, 4, 32);
      expect(sampled).toHaveLength(33);
      expect(sampled[0]).toEqual({ t: 0, value: 0 });
      expect(sampled[sampled.length - 1]).toEqual({ t: 4, value: 1 });
      expect(sampled[16].value).toBeCloseTo(0.5, 3);
    });

    it('renders KeyframeGraphPanel with aria-pressed easing presets, add/delete keyframe, and polite role="status" readout', () => {
      render(
        <KeyframeGraphPanel
          initialProperty="opacity"
          playheadSec={1.5}
          durationSec={4}
          initialKeyframes={[
            { id: 'kf-1', timeSec: 0, value: 0, easing: 'linear' },
            { id: 'kf-2', timeSec: 3, value: 1, easing: 'ease-in-out' },
          ]}
        />,
      );

      expect(screen.getByTestId('keyframe-graph-panel')).toBeTruthy();
      expect(screen.getByTestId('keyframe-curve-svg')).toBeTruthy();
      expect(screen.getByTestId('keyframe-curve-polyline').getAttribute('points')).toContain(',');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain('Opacity');
      expect(status.textContent).toContain('2 kfs');
      expect(status.textContent).toContain('ease-in-out');

      // Switch easing preset to Hold
      const holdBtn = screen.getByTestId('kf-easing-hold');
      expect(holdBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(holdBtn);
      expect(holdBtn.getAttribute('aria-pressed')).toBe('true');
      expect(status.textContent).toContain('hold');

      // Add a keyframe at playhead -> count increases to 3
      fireEvent.click(screen.getByTestId('kf-add-button'));
      expect(status.textContent).toContain('3 kfs');

      // Delete selected keyframe -> count returns to 2
      fireEvent.click(screen.getByTestId('kf-delete-button'));
      expect(status.textContent).toContain('2 kfs');

      // Switch animated property to Scale
      const scaleBtn = screen.getByTestId('kf-prop-scale');
      fireEvent.click(scaleBtn);
      expect(scaleBtn.getAttribute('aria-pressed')).toBe('true');
      expect(status.textContent).toContain('Scale');
    });
  });

  describe('2. Industry-Standard Pro NLE Interchange (FCPXML 1.10, CMX 3600 EDL & OTIO)', () => {
    const sampleProject: NleInterchangeProject = {
      projectName: 'Doc <Cut> & "Final" \'v2\'',
      fps: 30,
      width: 1920,
      height: 1080,
      duration: 12,
      tracks: [
        { id: 'v1', type: 'video', label: 'Video 1' },
        { id: 'v2', type: 'overlay', label: 'B-Roll' },
        { id: 'a1', type: 'audio', label: 'Dialogue' },
      ],
      mediaFiles: [
        { id: 'm1', name: 'A-Cam & Interview <01>.mp4', duration: 20, width: 1920, height: 1080 },
        { id: 'm2', name: 'B-Roll "City".mov', duration: 15, width: 1920, height: 1080 },
        { id: 'm3', name: 'VO_Master.wav', duration: 30 },
      ],
      clips: {
        c1: {
          id: 'c1',
          trackId: 'v1',
          type: 'video',
          sourceFileId: 'm1',
          sourceFileName: 'A-Cam & Interview <01>.mp4',
          label: 'Intro & <Hook>',
          startOnTimeline: 0,
          trimStart: 2,
          duration: 5,
        },
        c2: {
          id: 'c2',
          trackId: 'v1',
          type: 'video',
          sourceFileId: 'm2',
          sourceFileName: 'B-Roll "City".mov',
          label: 'City Skyline',
          startOnTimeline: 6,
          trimStart: 0,
          duration: 4,
        },
        c3: {
          id: 'c3',
          trackId: 'a1',
          type: 'audio',
          sourceFileId: 'm3',
          sourceFileName: 'VO_Master.wav',
          label: 'Narration',
          startOnTimeline: 1,
          trimStart: 0.5,
          duration: 8,
        },
        c4: {
          id: 'c4',
          trackId: 'v1',
          type: 'video',
          sourceFileId: 'm1',
          sourceFileName: 'A-Cam & Interview <01>.mp4',
          label: 'Bypassed Take',
          startOnTimeline: 10,
          trimStart: 0,
          duration: 2,
          disabled: true,
        },
      },
      chapters: [
        { id: 'ch1', time: 0, label: 'Opening & <Title>' },
        { id: 'ch2', time: 6, label: 'Act II' },
      ],
    };

    it('exports valid FCPXML 1.10 with strict XML escaping, rational frame timings, lanes, gaps, and markers', () => {
      expect(escapeXml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &apos;');
      expect(toFcpxmlRationalTime(0, 30)).toBe('0s');
      expect(toFcpxmlRationalTime(2.5, 30)).toBe('75/30s');

      const xml = exportToFcpxml(sampleProject, { fps: 30 });
      expect(xml).toContain('<fcpxml version="1.10">');
      expect(xml).toContain('<resources>');
      expect(xml).toContain('frameDuration="1/30s"');
      expect(xml).toContain('<library>');
      expect(xml).toContain('<spine>');
      expect(xml).toContain('name="Doc &lt;Cut&gt; &amp; &quot;Final&quot; &apos;v2&apos;"');
      expect(xml).toContain('name="Intro &amp; &lt;Hook&gt;"');
      expect(xml).toContain('offset="150/30s" duration="30/30s"'); // 1s gap between t=5 and t=6
      expect(xml).toContain('lane="-1"'); // audio lane
      expect(xml).toContain('<marker start="0s" duration="1/30s" value="Opening &amp; &lt;Title&gt;" />');
      expect(xml).not.toContain('Bypassed Take');
    });

    it('exports valid CMX 3600 EDL with SMPTE HH:MM:SS:FF timecodes and clip comments', () => {
      expect(toSmpteTimecode(0, 30)).toBe('00:00:00:00');
      expect(toSmpteTimecode(65.5, 30)).toBe('00:01:05:15');

      const edl = exportToCmx3600Edl(sampleProject, { fps: 30, title: 'My Edit' });
      expect(edl).toContain('TITLE: MY EDIT');
      expect(edl).toContain('FCM: NON-DROP FRAME');
      expect(edl).toContain('001  AX       V     C        00:00:02:00 00:00:07:00 00:00:00:00 00:00:05:00');
      expect(edl).toContain('* FROM CLIP NAME: A-Cam & Interview <01>.mp4');
      expect(edl).toContain('002  AX       A     C        00:00:00:15 00:00:08:15 00:00:01:00 00:00:09:00');
      expect(edl).toContain('* MARKER 00:00:06:00: Act II');
      expect(edl).not.toContain('Bypassed Take');
    });

    it('round-trips OpenTimelineIO (.otio) cleanly and rejects malformed or oversized payloads', () => {
      const otioJson = exportToOtio(sampleProject, { fps: 30 });
      const raw = JSON.parse(otioJson) as Record<string, unknown>;
      expect(raw.OTIO_SCHEMA).toBe('Timeline.1');

      const parsed = parseOtioTimeline(otioJson);
      expect(parsed.name).toBe('Doc <Cut> & "Final" \'v2\'');
      expect(parsed.fps).toBe(30);
      expect(parsed.tracks).toHaveLength(3);
      expect(parsed.clips).toHaveLength(3);

      // Verify gap preservation on track 1 (c2 starts at 6s after 1s gap)
      const c2 = parsed.clips.find((c) => c.name === 'City Skyline');
      expect(c2).toBeDefined();
      expect(c2?.startSec).toBeCloseTo(6, 4);
      expect(c2?.durationSec).toBeCloseTo(4, 4);

      const audioClip = parsed.clips.find((c) => c.name === 'Narration');
      expect(audioClip?.kind).toBe('audio');
      expect(audioClip?.startSec).toBeCloseTo(1, 4);
      expect(audioClip?.sourceStartSec).toBeCloseTo(0.5, 4);

      // Error handling for malformed, wrong schema, empty, and oversized inputs
      expect(() => parseOtioTimeline('')).toThrow(/empty/i);
      expect(() => parseOtioTimeline('{not valid json')).toThrow(/Invalid OTIO JSON/i);
      expect(() => parseOtioTimeline(JSON.stringify({ OTIO_SCHEMA: 'Unknown.1' }))).toThrow(/Timeline\.1/i);
      expect(() =>
        parseOtioTimeline(JSON.stringify({ OTIO_SCHEMA: 'Timeline.1', tracks: {} })),
      ).toThrow(/Stack\.1/i);
      expect(() => parseOtioTimeline(' '.repeat(10 * 1024 * 1024 + 8))).toThrow(/exceeds maximum/i);
    });
  });

  describe('3. 444-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 69 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 444 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave69Slugs = [
        'export-fcpxml-edl-otio-browser-video-editor-fcp-davinci-resolve',
        'hardware-accelerated-webcodecs-video-export-browser-privately',
        'use-4k-proxy-media-and-virtualized-timeline-giant-video-projects',
        'grade-video-with-3d-cube-lut-waveform-vectorscope-lufs-browser',
      ];

      for (const slug of wave69Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(444);
      for (const slug of wave69Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const prerenderedMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const staticMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(prerenderedMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(444);
      expect(Number(staticMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(444);
    });
  });
});

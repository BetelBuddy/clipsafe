import { Suspense, useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  autoFixSubtitleTiming,
  DEFAULT_MAX_CPS,
  DEFAULT_MAX_LINE_CHARS,
  DEFAULT_MIN_DURATION_SECONDS,
  DEFAULT_MIN_GAP_SECONDS,
  exportSubtitlesToSrt,
  exportSubtitlesToVtt,
  validateSubtitleCues,
  type SubtitleCue,
} from '@/lib/subtitleTimingEngine';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import { LazyCaptionPropertiesPanel } from '@/components/editor/lazyPanels';
import { useCaptionsStore } from '@/stores/captionsStore';

const WAVE_85_GUIDE_SLUGS = [
  'compare-color-grade-before-after-split-screen-browser-editor',
  'validate-and-auto-fix-srt-vtt-subtitle-timing-browser-privately',
  'create-broadcast-lower-thirds-and-scrolling-credits-browser',
  'build-youtube-chapter-timestamps-and-podcast-chapters-browser',
] as const;

function CaptionQcPanelHarness({
  initialCues,
}: {
  initialCues?: readonly SubtitleCue[];
}) {
  const [style, setStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [cues, setCues] = useState<readonly SubtitleCue[] | undefined>(initialCues);
  return (
    <Suspense fallback={<div>Loading caption panel…</div>}>
      <LazyCaptionPropertiesPanel
        style={style}
        onChange={setStyle}
        onClose={() => {}}
        cues={cues}
        onCuesChange={setCues}
      />
    </Suspense>
  );
}

describe('Wave 85 — Subtitle SRT/VTT/ASS Validator & Auto-Timing Fixer + 476-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    useCaptionsStore.getState().clear();
  });

  describe('1. Pure Subtitle Timing Validator & Auto-Fix Engine (subtitleTimingEngine.ts)', () => {
    it('passes cleanly on valid cues and handles empty arrays with deeply frozen reports', () => {
      const emptyReport = validateSubtitleCues([]);
      expect(Object.isFrozen(emptyReport)).toBe(true);
      expect(Object.isFrozen(emptyReport.issues)).toBe(true);
      expect(emptyReport.ok).toBe(true);
      expect(emptyReport.cueCount).toBe(0);
      expect(emptyReport.maxCps).toBe(0);
      expect(emptyReport.summary).toMatch(/Passed/i);

      const validCues: SubtitleCue[] = [
        { id: 'c1', startTime: 0, endTime: 2.0, text: 'Hello from ClipSafe.' },
        { id: 'c2', startTime: 2.2, endTime: 4.5, text: 'Private browser video editing.' },
      ];
      const report = validateSubtitleCues(validCues);
      expect(Object.isFrozen(report)).toBe(true);
      expect(report.ok).toBe(true);
      expect(report.cueCount).toBe(2);
      expect(report.issues).toHaveLength(0);
      expect(report.maxCps).toBeGreaterThan(0);
      expect(report.maxCps).toBeLessThanOrEqual(DEFAULT_MAX_CPS);
      expect(report.summary).toMatch(/Passed/i);
    });

    it('detects invalid-range, overlap, high-cps, long-line, and short-duration issues', () => {
      const cues: SubtitleCue[] = [
        // Invalid range (end <= start)
        { id: 'bad-range', startTime: 3.0, endTime: 2.5, text: 'Reversed range' },
        // Valid cue
        { id: 'ok-1', startTime: 4.0, endTime: 6.0, text: 'First normal cue' },
        // Overlaps ok-1 (5.5 < 6.0) + short duration (0.4s < 0.7s) + high CPS (> 20 CPS)
        {
          id: 'overlap-fast',
          startTime: 5.5,
          endTime: 5.9,
          text: 'Way too many characters here',
        },
        // Long line (> 42 chars)
        {
          id: 'long-line',
          startTime: 7.0,
          endTime: 12.0,
          text: 'This single subtitle line definitely exceeds forty-two characters cleanly.',
        },
        // Non-finite timestamp
        { id: 'nan-cue', startTime: Number.NaN, endTime: 14.0, text: 'NaN start' },
      ];

      const report = validateSubtitleCues(cues);
      expect(report.ok).toBe(false);
      expect(report.cueCount).toBe(5);
      const codes = report.issues.map((issue) => issue.code);
      expect(codes).toContain('invalid-range');
      expect(codes).toContain('overlap');
      expect(codes).toContain('short-duration');
      expect(codes).toContain('high-cps');
      expect(codes).toContain('long-line');
      expect(report.maxCps).toBeGreaterThan(DEFAULT_MAX_CPS);
      expect(report.summary).toMatch(/issues across 5 cues/i);

      for (const issue of report.issues) {
        expect(Object.isFrozen(issue)).toBe(true);
      }

      // Custom thresholds are honored
      const relaxed = validateSubtitleCues(
        [
          {
            id: 'custom-1',
            startTime: 0,
            endTime: 0.5,
            text: 'A'.repeat(DEFAULT_MAX_LINE_CHARS + 5),
          },
        ],
        {
          minDurationSeconds: 0.4,
          maxLineChars: DEFAULT_MAX_LINE_CHARS + 10,
          maxCps: 120,
        },
      );
      expect(relaxed.ok).toBe(true);
    });

    it('auto-fixes sorting, negative/NaN timestamps, overlaps (>= 0.04s gap), and short durations (>= 0.7s) immutably', () => {
      const input: SubtitleCue[] = [
        { id: 'late', startTime: 2.0, endTime: 2.3, text: 'Short cue' },
        { id: 'neg', startTime: -1.5, endTime: Number.NaN, text: 'Clamped\u0007' },
        { id: 'overlap', startTime: 0.2, endTime: 1.4, text: 'Overlap cue' },
      ];
      const snapshotBefore = JSON.stringify(input);

      const fixed = autoFixSubtitleTiming(input);

      // Input is never mutated
      expect(JSON.stringify(input)).toBe(snapshotBefore);

      // Output is deeply frozen
      expect(Object.isFrozen(fixed)).toBe(true);
      for (const cue of fixed) {
        expect(Object.isFrozen(cue)).toBe(true);
      }

      // Sorted ascending by startTime with clamped timestamps
      expect(fixed).toHaveLength(3);
      expect(fixed[0].id).toBe('neg');
      expect(fixed[0].startTime).toBe(0);
      expect(fixed[0].endTime).toBeGreaterThanOrEqual(DEFAULT_MIN_DURATION_SECONDS);
      expect(fixed[0].text).toBe('Clamped');

      // Overlap resolved with >= 0.04s minimum gap
      expect(fixed[1].id).toBe('overlap');
      expect(fixed[1].startTime - fixed[0].endTime).toBeGreaterThanOrEqual(
        DEFAULT_MIN_GAP_SECONDS - 0.001,
      );
      expect(fixed[1].endTime - fixed[1].startTime).toBeGreaterThanOrEqual(
        DEFAULT_MIN_DURATION_SECONDS - 0.001,
      );

      // Final cue extended to >= 0.7s minimum duration and non-overlapping
      expect(fixed[2].id).toBe('late');
      expect(fixed[2].startTime - fixed[1].endTime).toBeGreaterThanOrEqual(
        DEFAULT_MIN_GAP_SECONDS - 0.001,
      );
      expect(fixed[2].endTime - fixed[2].startTime).toBeGreaterThanOrEqual(
        DEFAULT_MIN_DURATION_SECONDS - 0.001,
      );

      // Re-validating fixed cues passes with zero timing issues
      const postReport = validateSubtitleCues(fixed);
      expect(postReport.ok).toBe(true);
      expect(postReport.issues).toHaveLength(0);
    });

    it('exports standards-compliant SRT and WebVTT while stripping control characters and handling empty/NaN cues', () => {
      expect(exportSubtitlesToSrt([])).toBe('');
      expect(exportSubtitlesToVtt([])).toBe('WEBVTT\n');

      const cues: SubtitleCue[] = [
        {
          id: 'c1',
          startTime: 1.25,
          endTime: 3.5,
          text: 'Hello\u0000 world\r\nLine two',
        },
        {
          id: 'c2',
          startTime: 3661.005,
          endTime: 3663.9,
          text: 'Arrow --> safe\u001b',
        },
        {
          id: 'c3',
          startTime: Number.NaN,
          endTime: -5,
          text: 'Clamped zero',
        },
      ];

      const srt = exportSubtitlesToSrt(cues);
      expect(srt).toContain('1\n00:00:01,250 --> 00:00:03,500\nHello world\nLine two');
      expect(srt).toContain('2\n01:01:01,005 --> 01:01:03,900\nArrow --> safe');
      expect(srt).toContain('3\n00:00:00,000 --> 00:00:00,000\nClamped zero');
      expect(srt).not.toContain('\u0000');
      expect(srt).not.toContain('\u001b');

      const vtt = exportSubtitlesToVtt(cues);
      expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
      expect(vtt).toContain('00:00:01.250 --> 00:00:03.500\nHello world\nLine two');
      expect(vtt).toContain('01:01:01.005 --> 01:01:03.900\nArrow -> safe');
      expect(vtt).toContain('00:00:00.000 --> 00:00:00.000\nClamped zero');
      expect(vtt).not.toContain('\u0000');
      expect(vtt).not.toContain('\u001b');
    });
  });

  describe('2. Lazy CaptionPropertiesPanel Subtitle QC & Auto-Timing UI', () => {
    it('displays live validation badge, repairs timing in 1 click, and updates polite status on SRT/VTT export', async () => {
      const problematicCues: SubtitleCue[] = [
        { id: 's1', startTime: 0, endTime: 1.5, text: 'First cue' },
        { id: 's2', startTime: 1.0, endTime: 1.4, text: 'Short cue' },
      ];

      render(<CaptionQcPanelHarness initialCues={problematicCues} />);

      await waitFor(() => {
        expect(screen.getByTestId('subtitle-qc-panel')).toBeInTheDocument();
      });

      const badge = screen.getByTestId('subtitle-qc-badge');
      const status = screen.getByTestId('subtitle-qc-status');

      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(badge).toHaveTextContent(/\d+ issues?/i);

      // 1-click Auto-Fix Timing resolves overlap + micro-duration -> Passed
      fireEvent.click(screen.getByTestId('subtitle-qc-autofix'));
      expect(badge).toHaveTextContent('Passed');
      expect(status).toHaveTextContent(/Auto-fixed 2 cues/i);

      // 1-click Export SRT
      fireEvent.click(screen.getByTestId('subtitle-qc-export-srt'));
      expect(status).toHaveTextContent(/Exported SRT \(2 cues/i);

      // 1-click Export VTT
      fireEvent.click(screen.getByTestId('subtitle-qc-export-vtt'));
      expect(status).toHaveTextContent(/Exported VTT \(2 cues/i);
    });
  });

  describe('3. 476-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 85 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to >= 476 routes', () => {
      const indexPath = resolve(process.cwd(), 'src/lib/seo/data/programmaticIndex.json');
      const indexData = JSON.parse(readFileSync(indexPath, 'utf-8')) as Array<{
        slug: string;
        path: string;
      }>;
      const slugs = indexData.map((entry) => entry.slug);

      // Zero duplicate slugs
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_85_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guidePath = resolve(process.cwd(), `src/lib/seo/data/programmatic/${slug}.json`);
        const guide = JSON.parse(readFileSync(guidePath, 'utf-8')) as {
          slug: string;
          path: string;
          directAnswer: string;
          howTo: unknown[];
          faqs: unknown[];
        };
        expect(guide.slug).toBe(slug);
        expect(guide.path).toBe(`/guides/${slug}`);
        expect(guide.directAnswer.length).toBeGreaterThan(40);
        expect(guide.howTo.length).toBeGreaterThanOrEqual(3);
        expect(guide.faqs.length).toBeGreaterThanOrEqual(3);
      }

      const sitemap = readFileSync(resolve(process.cwd(), 'public/sitemap.xml'), 'utf-8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(476);
      for (const slug of WAVE_85_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}`);
      }

      const llms = readFileSync(resolve(process.cwd(), 'public/llms.txt'), 'utf-8');
      const llmsFull = readFileSync(resolve(process.cwd(), 'public/llms-full.txt'), 'utf-8');
      const llmsRouteMatch = llms.match(/\((\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFull.match(/Prerendered Coverage: (\d+) static SEO\/AEO routes/);

      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(476);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(476);
    });
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  runProjectPreflightCheck,
  findRelinkCandidates,
  type PreflightTrackInput,
  type PreflightMediaInput,
} from '@/lib/projectPreflight';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { ExportModal } from '@/components/editor/ExportModal';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeMediaFile(overrides: Partial<MediaFile> = {}): MediaFile {
  const file = new File(['dummy-video-bytes'], overrides.name ?? 'interview-cam-a.mp4', {
    type: 'video/mp4',
  });
  return {
    id: overrides.id ?? 'media-1',
    file,
    url: overrides.url ?? 'blob:http://localhost/media-1',
    name: overrides.name ?? 'interview-cam-a.mp4',
    duration: overrides.duration ?? 30,
    width: overrides.width ?? 1920,
    height: overrides.height ?? 1080,
    size: overrides.size ?? 4_000_000,
    type: overrides.type ?? 'video',
    addedAt: overrides.addedAt ?? Date.now(),
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'clip-1',
    trackId: overrides.trackId ?? 'v1',
    type: overrides.type ?? 'video',
    sourceFileId: overrides.sourceFileId ?? 'media-1',
    sourceFileName: overrides.sourceFileName ?? 'interview-cam-a.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 0,
    trimStart: overrides.trimStart ?? 0,
    trimEnd: overrides.trimEnd ?? 10,
    duration: overrides.duration ?? 10,
    sourceDuration: overrides.sourceDuration ?? 30,
    filters: overrides.filters ?? [],
    color: overrides.color ?? '#3b82f6',
    label: overrides.label ?? 'Interview A',
    opacity: overrides.opacity ?? 1,
    volume: overrides.volume ?? 1,
    speed: overrides.speed ?? 1,
    ...overrides,
  };
}

describe('Wave 79 — Project Health, Missing-Asset Relink, Export Preflight & 464-Route SEO', () => {
  beforeEach(() => {
    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
        { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 48, volume: 1 },
      ],
      mediaFiles: [],
      clips: {},
      duration: 0,
      inPoint: null,
      outPoint: null,
      chapters: [],
    });
  });

  describe('1. runProjectPreflightCheck diagnostics', () => {
    it('passes cleanly on a valid project with no errors or warnings', () => {
      const tracks: PreflightTrackInput[] = [
        {
          id: 'v1',
          type: 'video',
          muted: false,
          visible: true,
          clips: [
            { id: 'c1', type: 'video', mediaId: 'm1', startTime: 0, duration: 10 },
            { id: 'c2', type: 'video', mediaId: 'm1', startTime: 10, duration: 5 },
          ],
        },
      ];
      const mediaLibrary: PreflightMediaInput[] = [
        { id: 'm1', name: 'hero.mp4', url: 'blob:http://localhost/m1' },
      ];

      const report = runProjectPreflightCheck({ tracks, mediaLibrary, totalDuration: 15 });

      expect(report.ready).toBe(true);
      expect(report.errorCount).toBe(0);
      expect(report.warningCount).toBe(0);
      expect(report.infoCount).toBe(0);
      expect(report.issues).toHaveLength(0);
      expect(report.summary).toContain('ready to export');
    });

    it('flags empty-timeline error when no clips exist or totalDuration <= 0', () => {
      const emptyReport = runProjectPreflightCheck({
        tracks: [{ id: 'v1', type: 'video', clips: [] }],
        mediaLibrary: [],
        totalDuration: 0,
      });

      expect(emptyReport.ready).toBe(false);
      expect(emptyReport.errorCount).toBe(1);
      expect(emptyReport.issues[0]?.code).toBe('empty-timeline');
      expect(emptyReport.issues[0]?.severity).toBe('error');

      const zeroDurationReport = runProjectPreflightCheck({
        tracks: [
          {
            id: 'v1',
            type: 'video',
            clips: [{ id: 'c1', type: 'video', mediaId: 'm1', startTime: 0, duration: 5 }],
          },
        ],
        mediaLibrary: [{ id: 'm1', url: 'blob:ok' }],
        totalDuration: Number.NaN,
      });

      expect(zeroDurationReport.ready).toBe(false);
      expect(zeroDurationReport.issues.some((i) => i.code === 'empty-timeline')).toBe(true);
    });

    it('flags missing-media error for unlinked mediaId or media lacking url/file/proxyUrl', () => {
      const report = runProjectPreflightCheck({
        tracks: [
          {
            id: 'v1',
            type: 'video',
            clips: [
              { id: 'c-missing', type: 'video', mediaId: 'm-unknown', startTime: 0, duration: 5 },
              { id: 'c-empty-asset', type: 'video', mediaId: 'm-offline', startTime: 5, duration: 5 },
              { id: 'c-proxy-ok', type: 'video', mediaId: 'm-proxy', startTime: 10, duration: 5 },
              { id: 'c-text', type: 'text', mediaId: '', startTime: 0, duration: 4 },
            ],
          },
        ],
        mediaLibrary: [
          { id: 'm-offline', name: 'offline.mp4', url: '' },
          { id: 'm-proxy', name: 'proxy-backed.mp4', url: '', proxyUrl: 'blob:http://localhost/proxy' },
        ],
        totalDuration: 15,
      });

      expect(report.ready).toBe(false);
      const missingIssue = report.issues.find((i) => i.code === 'missing-media');
      expect(missingIssue).toBeDefined();
      expect(missingIssue?.severity).toBe('error');
      expect(missingIssue?.affectedIds).toEqual(['c-missing', 'c-empty-asset']);
    });

    it('flags muted-track, hidden-track, flash-gap, and invalid-clip-bounds warnings while keeping ready=true', () => {
      const report = runProjectPreflightCheck({
        tracks: [
          {
            id: 'v1',
            type: 'video',
            muted: false,
            visible: false,
            clips: [
              { id: 'v-clip-1', type: 'video', mediaId: 'm1', startTime: 0, duration: 5 },
              // 0.04s flash-frame micro-gap (> 0.001s and < 0.1s)
              { id: 'v-clip-2', type: 'video', mediaId: 'm1', startTime: 5.04, duration: 5 },
              // Deliberate 0.5s gap should NOT be flagged as flash-gap
              { id: 'v-clip-3', type: 'video', mediaId: 'm1', startTime: 10.54, duration: 4 },
            ],
          },
          {
            id: 'a1',
            type: 'audio',
            muted: true,
            visible: true,
            clips: [
              { id: 'a-clip-1', type: 'audio', mediaId: 'm2', startTime: -1, duration: 0 },
            ],
          },
        ],
        mediaLibrary: [
          { id: 'm1', url: 'blob:v1' },
          { id: 'm2', url: 'blob:a1' },
        ],
        totalDuration: 14.54,
      });

      expect(report.ready).toBe(true);
      expect(report.errorCount).toBe(0);
      expect(report.warningCount).toBe(4);

      const codes = report.issues.map((i) => i.code);
      expect(codes).toContain('invalid-clip-bounds');
      expect(codes).toContain('muted-track');
      expect(codes).toContain('hidden-track');
      expect(codes).toContain('flash-gap');

      const flashIssue = report.issues.find((i) => i.code === 'flash-gap');
      expect(flashIssue?.affectedIds).toEqual(['v-clip-1', 'v-clip-2']);

      const mutedIssue = report.issues.find((i) => i.code === 'muted-track');
      expect(mutedIssue?.affectedIds).toEqual(['a1']);

      const hiddenIssue = report.issues.find((i) => i.code === 'hidden-track');
      expect(hiddenIssue?.affectedIds).toEqual(['v1']);

      const boundsIssue = report.issues.find((i) => i.code === 'invalid-clip-bounds');
      expect(boundsIssue?.affectedIds).toEqual(['a-clip-1']);
    });
  });

  describe('2. findRelinkCandidates matching & safety', () => {
    it('ranks exact basename + duration match highest and handles case-insensitive & path-prefixed names', () => {
      const results = findRelinkCandidates('/Volumes/SSD/Shoots/Interview_CamA.MOV', 42.5, [
        { id: 'cand-unrelated', name: 'broll_city_night.mp4', duration: 12.0, type: 'video' },
        { id: 'cand-same-base-diff-dur', name: 'interview_cama.mp4', duration: 95.0, type: 'video' },
        { id: 'cand-exact-best', name: 'INTERVIEW_CAMA.MOV', duration: 42.4, type: 'video' },
        { id: 'cand-close-base-close-dur', name: 'Interview CamA.mp4', duration: 42.8, type: 'video' },
      ]);

      expect(results.length).toBeGreaterThanOrEqual(3);
      expect(results[0]?.id).toBe('cand-exact-best');
      expect(results[0]?.score).toBe(100);
      expect(results[0]?.reason).toContain('exact filename match');
      expect(results[0]?.reason).toContain('duration');

      // Normalized basename + <=0.5s duration bonus (50 + 25 = 75) outranks matching basename with far duration (60)
      expect(results[1]?.id).toBe('cand-close-base-close-dur');
      expect(results[1]?.score).toBeGreaterThan(results[2]!.score);
      expect(results[2]?.id).toBe('cand-same-base-diff-dur');
      expect(results.some((r) => r.id === 'cand-unrelated')).toBe(false);
    });

    it('handles empty inputs, NaN/Infinity durations, and empty candidate lists safely', () => {
      expect(findRelinkCandidates('', Number.NaN, [])).toEqual([]);
      expect(
        findRelinkCandidates('   ', Number.POSITIVE_INFINITY, [
          { id: 'c1', name: 'clip.mp4', duration: 10 },
        ]),
      ).toEqual([]);

      const nameOnly = findRelinkCandidates('clip_01.mp4', Number.NaN, [
        { id: 'c1', name: 'CLIP_01.MP4', duration: Number.NaN },
      ]);
      expect(nameOnly).toHaveLength(1);
      expect(nameOnly[0]?.id).toBe('c1');
      expect(nameOnly[0]?.score).toBe(70);
    });
  });

  describe('3. ExportModal preflight readout integration', () => {
    it('renders Ready badge and polite role="status" readout for a healthy timeline', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
      ];
      const media = makeMediaFile({ id: 'm1', duration: 20 });
      const clip = makeClip({ id: 'c1', trackId: 'v1', sourceFileId: 'm1', duration: 20, trimEnd: 20 });

      useEditorStore.setState({
        tracks,
        mediaFiles: [media],
        clips: { [clip.id]: clip },
        duration: 20,
      });

      render(<ExportModal onClose={vi.fn()} />);

      const badge = screen.getByTestId('export-preflight-badge');
      expect(badge.textContent).toBe('Ready');

      const status = screen.getByTestId('export-preflight-status');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('ready to export');
      expect(screen.queryByTestId('export-preflight-issues')).toBeNull();
    });

    it('renders Blocked/Warning preflight issues and allows toggling details in ExportModal', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'V1', muted: true, locked: false, visible: true, height: 64, volume: 1 },
      ];
      const offlineMedia = makeMediaFile({ id: 'm-off', url: '', file: undefined, isOffline: true });
      const clip = makeClip({ id: 'c-off', trackId: 'v1', sourceFileId: 'm-off', duration: 10 });

      useEditorStore.setState({
        tracks,
        mediaFiles: [offlineMedia],
        clips: { [clip.id]: clip },
        duration: 10,
      });

      render(<ExportModal onClose={vi.fn()} />);

      expect(screen.getByTestId('export-preflight-badge').textContent).toContain('Blocked');
      expect(screen.getByTestId('export-preflight-status').textContent).toContain('Export blocked');
      expect(screen.getByTestId('preflight-issue-missing-media')).toBeTruthy();
      expect(screen.getByTestId('preflight-issue-muted-track')).toBeTruthy();

      const toggleBtn = screen.getByRole('button', { name: /Hide details/i });
      fireEvent.click(toggleBtn);
      expect(screen.queryByTestId('export-preflight-issues')).toBeNull();

      const showBtn = screen.getByRole('button', { name: /Show details/i });
      fireEvent.click(showBtn);
      expect(screen.getByTestId('export-preflight-issues')).toBeTruthy();
    });
  });

  describe('4. 464-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 79 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to >= 464 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave79Slugs = [
        'karaoke-word-highlight-captions-burn-in-browser-privately',
        'check-youtube-ebu-r128-atsc-loudness-compliance-browser',
        'fix-missing-media-relink-and-export-preflight-browser-editor',
        'auto-retime-speed-ramp-and-motion-tracking-browser-privately',
      ];

      for (const slug of wave79Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(464);
      for (const slug of wave79Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(464);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(464);
    });
  });
});

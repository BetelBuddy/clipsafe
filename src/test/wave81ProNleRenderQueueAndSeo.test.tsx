import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createRenderQueueJob,
  addRenderQueueJob,
  removeRenderQueueJob,
  updateRenderQueueJobStatus,
  summarizeRenderQueue,
  sanitizeProjectFilenameSlug,
  type RenderQueueJob,
} from '@/lib/renderQueueEngine';
import { useEditorStore } from '@/stores/editorStore';
import { ExportModal } from '@/components/editor/ExportModal';

const WAVE_81_GUIDE_SLUGS = [
  'export-youtube-chapters-podcast-json-webvtt-browser-privately',
  'premiere-resolve-fcp-keyboard-shortcuts-browser-video-editor',
  'batch-render-queue-multi-format-video-export-browser-privately',
  'add-text-and-timestamp-overlays-to-video-browser-no-upload',
] as const;

describe('Wave 81 — Multi-Format Batch Render Queue & 468-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Launch Keynote 2026!',
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
        { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 48, volume: 1 },
      ],
      mediaFiles: [],
      clips: {
        c1: {
          id: 'c1',
          trackId: 'v1',
          type: 'video',
          label: 'Intro.mp4',
          startOnTimeline: 0,
          duration: 60,
          trimStart: 0,
          trimEnd: 60,
          sourceFileId: 'm1',
          sourceFileName: 'Intro.mp4',
          volume: 1,
          muted: false,
          opacity: 1,
          speed: 1,
          filters: [],
          color: '#3b82f6',
        },
      },
      duration: 60,
      inPoint: null,
      outPoint: null,
      chapters: [],
    });
  });

  describe('1. renderQueueEngine.ts core logic & edge-case safety', () => {
    it('sanitizes project names into safe lowercase ASCII slugs with fallback', () => {
      expect(sanitizeProjectFilenameSlug('My Project 4K!! (Final Cut)')).toBe('my-project-4k-final-cut');
      expect(sanitizeProjectFilenameSlug('   ---   ')).toBe('clipsafe-export');
      expect(sanitizeProjectFilenameSlug('')).toBe('clipsafe-export');
    });

    it('creates frozen render jobs with accurate sizes and faster WebCodecs vs FFmpeg timing', () => {
      const hwJob = createRenderQueueJob({
        id: 'job-yt-hw',
        presetId: 'youtube-4k60',
        projectName: 'My Project',
        durationSeconds: 60,
        hardwareAccelerated: true,
      });
      const swJob = createRenderQueueJob({
        id: 'job-yt-sw',
        presetId: 'youtube-4k60',
        projectName: 'My Project',
        durationSeconds: 60,
        hardwareAccelerated: false,
      });

      expect(Object.isFrozen(hwJob)).toBe(true);
      expect(hwJob.presetId).toBe('youtube-4k60');
      expect(hwJob.outputFilename).toBe('my-project-youtube-4k60.mp4');
      expect(hwJob.status).toBe('queued');
      expect(hwJob.estimatedSizeMb).toBeGreaterThan(300);
      expect(hwJob.estimatedRenderSeconds).toBeGreaterThan(0);
      expect(swJob.estimatedRenderSeconds).toBeGreaterThan(hwJob.estimatedRenderSeconds);

      const webmJob = createRenderQueueJob({
        id: 'job-pod',
        presetId: 'podcast-web-1080p',
        projectName: 'Ep 12: Privacy',
        durationSeconds: 120,
      });
      expect(webmJob.outputFilename).toBe('ep-12-privacy-podcast-web-1080p.webm');

      // Unknown preset falls back safely to first delivery preset
      const fallbackJob = createRenderQueueJob({
        id: 'job-fallback',
        presetId: 'non-existent-preset',
        projectName: 'Demo',
        durationSeconds: 30,
      });
      expect(fallbackJob.presetId).toBe('youtube-4k60');
    });

    it('clamps NaN, Infinity, and negative durations safely to 0', () => {
      const nanJob = createRenderQueueJob({
        id: 'job-nan',
        presetId: 'broadcast-1080p24',
        projectName: 'Bad Duration',
        durationSeconds: Number.NaN,
      });
      expect(nanJob.durationSeconds).toBe(0);
      expect(nanJob.estimatedSizeMb).toBe(0);
      expect(nanJob.estimatedRenderSeconds).toBe(0);

      const negJob = createRenderQueueJob({
        id: 'job-neg',
        presetId: 'tiktok-reels-9-16',
        projectName: 'Negative',
        durationSeconds: -45,
      });
      expect(negJob.durationSeconds).toBe(0);
      expect(negJob.estimatedSizeMb).toBe(0);
      expect(negJob.estimatedRenderSeconds).toBe(0);

      const infJob = createRenderQueueJob({
        id: 'job-inf',
        presetId: 'tiktok-reels-9-16',
        projectName: 'Infinite',
        durationSeconds: Number.POSITIVE_INFINITY,
      });
      expect(infJob.durationSeconds).toBe(0);
      expect(infJob.estimatedSizeMb).toBe(0);
      expect(infJob.estimatedRenderSeconds).toBe(0);
    });

    it('deduplicates by id, enforces maxJobs cap, removes jobs, and transitions statuses immutably', () => {
      const job1 = createRenderQueueJob({ id: 'j1', presetId: 'youtube-4k60', projectName: 'Cut', durationSeconds: 30 });
      const job2 = createRenderQueueJob({ id: 'j2', presetId: 'tiktok-reels-9-16', projectName: 'Cut', durationSeconds: 30 });
      const job3 = createRenderQueueJob({ id: 'j3', presetId: 'broadcast-1080p24', projectName: 'Cut', durationSeconds: 30 });

      let queue: readonly RenderQueueJob[] = [];
      queue = addRenderQueueJob(queue, job1, 2);
      queue = addRenderQueueJob(queue, job1, 2); // duplicate id ignored
      expect(queue).toHaveLength(1);

      queue = addRenderQueueJob(queue, job2, 2);
      expect(queue).toHaveLength(2);

      queue = addRenderQueueJob(queue, job3, 2); // capped at maxJobs = 2
      expect(queue).toHaveLength(2);
      expect(queue.map((j) => j.id)).toEqual(['j1', 'j2']);

      const updated = updateRenderQueueJobStatus(queue, 'j1', 'done');
      expect(queue[0].status).toBe('queued'); // original untouched
      expect(updated[0].status).toBe('done');
      expect(updated[1].status).toBe('queued');

      const summary = summarizeRenderQueue(updated);
      expect(summary.totalJobs).toBe(2);
      expect(summary.queuedCount).toBe(1);
      expect(summary.completedCount).toBe(1);
      expect(summary.totalEstimatedSizeMb).toBeCloseTo(job1.estimatedSizeMb + job2.estimatedSizeMb, 1);
      expect(summary.totalEstimatedRenderSeconds).toBeCloseTo(
        job1.estimatedRenderSeconds + job2.estimatedRenderSeconds,
        1,
      );
      expect(summary.summary).toContain('2 jobs');
      expect(summary.summary).toContain('1 queued');
      expect(summary.summary).toContain('1 done');

      const afterRemove = removeRenderQueueJob(updated, 'j1');
      expect(afterRemove).toHaveLength(1);
      expect(afterRemove[0].id).toBe('j2');

      const emptySummary = summarizeRenderQueue([]);
      expect(emptySummary.totalJobs).toBe(0);
      expect(emptySummary.totalEstimatedSizeMb).toBe(0);
      expect(emptySummary.totalEstimatedRenderSeconds).toBe(0);
      expect(emptySummary.summary).toMatch(/empty/i);
    });
  });

  describe('2. Lazy ExportModal Batch Render Queue UI', () => {
    it('adds presets to the render queue, updates polite role="status" readout, and removes jobs', () => {
      render(<ExportModal onClose={() => {}} />);

      expect(screen.getByTestId('render-queue-section')).toBeInTheDocument();
      const status = screen.getByTestId('render-queue-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveTextContent(/empty/i);

      // Select TikTok 9:16 preset and add to queue
      fireEvent.click(screen.getByTestId('delivery-preset-tiktok-reels-9-16'));
      fireEvent.click(screen.getByTestId('render-queue-add-btn'));

      expect(screen.getByTestId('render-queue-list')).toBeInTheDocument();
      expect(screen.getByText('launch-keynote-2026-tiktok-reels-9-16.mp4')).toBeInTheDocument();
      expect(status).toHaveTextContent(/1 job \(1 queued, 0 done\)/i);

      // Select Podcast WebM preset and add second job
      fireEvent.click(screen.getByTestId('delivery-preset-podcast-web-1080p'));
      fireEvent.click(screen.getByTestId('render-queue-add-btn'));

      expect(screen.getByText('launch-keynote-2026-podcast-web-1080p.webm')).toBeInTheDocument();
      expect(status).toHaveTextContent(/2 jobs \(2 queued, 0 done\)/i);

      // Remove first job
      const removeFirstBtn = screen.getByRole('button', {
        name: /remove launch-keynote-2026-tiktok-reels-9-16\.mp4 from render queue/i,
      });
      fireEvent.click(removeFirstBtn);

      expect(screen.queryByText('launch-keynote-2026-tiktok-reels-9-16.mp4')).not.toBeInTheDocument();
      expect(screen.getByText('launch-keynote-2026-podcast-web-1080p.webm')).toBeInTheDocument();
      expect(status).toHaveTextContent(/1 job \(1 queued, 0 done\)/i);
    });
  });

  describe('3. 468-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 81 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to >= 468 routes', () => {
      const indexPath = resolve(process.cwd(), 'src/lib/seo/data/programmaticIndex.json');
      const indexData = JSON.parse(readFileSync(indexPath, 'utf-8')) as Array<{ slug: string; path: string }>;
      const slugs = indexData.map((entry) => entry.slug);

      // No duplicate slugs
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_81_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(468);
      for (const slug of WAVE_81_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}`);
      }

      const llms = readFileSync(resolve(process.cwd(), 'public/llms.txt'), 'utf-8');
      const llmsFull = readFileSync(resolve(process.cwd(), 'public/llms-full.txt'), 'utf-8');
      const llmsRouteMatch = llms.match(/\((\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFull.match(/Prerendered Coverage: (\d+) static SEO\/AEO routes/);

      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(468);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(468);
    });
  });
});

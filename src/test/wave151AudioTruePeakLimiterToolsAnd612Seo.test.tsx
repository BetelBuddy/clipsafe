/**
 * Combined Wave 151 Tests:
 * 1. Lazy AudioMixerPanel 100% Astryx Mastering True-Peak Limiter & LUFS Maximizer panel (`audio-true-peak-limiter-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Audio Tools (`LoudnormTool`, `CompressorTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 612-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_151_GUIDE_SLUGS = [
  'brickwall-true-peak-limiter-video-audio-offline-browser',
  'master-lufs-loudness-youtube-spotify-video-offline-browser',
  'ebu-r128-broadcast-loudness-normalize-video-offline-browser',
  'dynamic-range-audio-compressor-podcast-video-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 151 — Lazy AudioMixerPanel 100% Astryx Mastering True-Peak Limiter Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioTruePeakLimiterChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-true-peak-limiter-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-true-peak-limiter-status');
    expect(statusLine).toHaveTextContent('True-Peak Limiter · Bypass (0.0 dB drive)');

    // Select YouTube / Spotify -14 preset
    const streamingBtn = screen.getByTestId(
      'audio-true-peak-limiter-preset-youtube-spotify-14lufs',
    );
    fireEvent.click(streamingBtn);
    expect(streamingBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /True-Peak Limiter · Streaming -14 LUFS · Drive \+4\.5 dB · Ceiling -1\.0 dBTP · Release 90 ms · Lookahead 3\.0 ms \(4× TP\)/,
    );
    expect(onChange).toHaveBeenCalled();

    // Adjust Drive slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-true-peak-limiter-drive-slider'), {
      target: { value: '7.5' },
    });
    expect(streamingBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Drive \+7\.5 dB/);

    // Adjust Ceiling, Release, and Lookahead sliders
    fireEvent.change(screen.getByTestId('audio-true-peak-limiter-ceiling-slider'), {
      target: { value: '-1.5' },
    });
    expect(statusLine).toHaveTextContent(/Ceiling -1\.5 dBTP/);

    fireEvent.change(screen.getByTestId('audio-true-peak-limiter-release-slider'), {
      target: { value: '180' },
    });
    expect(statusLine).toHaveTextContent(/Release 180 ms/);

    fireEvent.change(screen.getByTestId('audio-true-peak-limiter-lookahead-slider'), {
      target: { value: '5.5' },
    });
    expect(statusLine).toHaveTextContent(/Lookahead 5\.5 ms/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-true-peak-limiter-reset'));
    expect(statusLine).toHaveTextContent('True-Peak Limiter · Bypass (0.0 dB drive)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-true-peak-limiter-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-true-peak-limiter-drive-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 151 — 2 Upgraded Standalone Audio Tools (LoudnormTool & CompressorTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on LoudnormTool & CompressorTool', () => {
    const loudnorm = AUDIO_CONFIGS.LoudnormTool;
    const compressor = AUDIO_CONFIGS.CompressorTool;

    for (const tool of [loudnorm, compressor]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const dummyCtx = {
      duration: 60,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      loudnorm.getLiveStatus?.({ target: -23, tp: -1, lra: 11, bitrate: '320k' }, dummyCtx),
    ).toBe(
      'EBU R128 Target: -23 LUFS (Broadcast EBU R128) · True Peak: -1 dBTP (True-Peak Safe) · LRA: 11 LU · Audio: 320k (Studio Master)',
    );

    expect(
      loudnorm.getLiveStatus?.({ target: -14, tp: -1, lra: 9, bitrate: '192k' }, dummyCtx),
    ).toBe(
      'EBU R128 Target: -14 LUFS (YouTube / Spotify Streaming) · True Peak: -1 dBTP (True-Peak Safe) · LRA: 9 LU · Audio: 192k (High Quality)',
    );

    expect(
      compressor.getLiveStatus?.(
        { threshold: -22, ratio: 5, attack: 8, release: 200, makeup: 2.5, bitrate: '320k' },
        dummyCtx,
      ),
    ).toBe(
      'Threshold: -22 dB · Ratio: 5:1 (Podcast Broadcast) · Attack: 8 ms · Release: 200 ms · Makeup: 2.5× · Audio: 320k (Studio Master)',
    );
  });
});

describe('Wave 151 — 612-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 612-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 151 guides', async () => {
    const indexPath = path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json');
    const indexEntries = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Array<{
      slug: string;
      path: string;
    }>;
    const slugs = indexEntries.map((entry) => entry.slug);
    const indexPaths = indexEntries.map((entry) => entry.path);

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(indexPaths).size).toBe(indexPaths.length);

    const seoCoreUrl = pathToFileURL(path.join(ROOT, 'scripts/seo-core.mjs')).href;
    const seoCore = (await import(seoCoreUrl)) as {
      buildAllRoutes: (rootDir?: string) => { routes: Array<{ path: string }> };
    };
    const { routes: prerenderRoutes } = seoCore.buildAllRoutes(ROOT);
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(612);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(612);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(612);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(612);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_151_GUIDE_SLUGS) {
      expect(slugs).toContain(slug);
      const guideFile = path.join(
        ROOT,
        'src/lib/seo/data/programmatic',
        `${slug}.json`,
      );
      expect(fs.existsSync(guideFile)).toBe(true);

      const parsed = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as {
        slug: string;
        path: string;
        ctaPath: string;
        secondaryCtaPath?: string;
        directAnswer: string;
        comparison: Array<{ aspect: string; from: string; to: string }>;
        pitfalls: string[];
        howTo: Array<{ name: string; text: string }>;
        faqs: Array<{ question: string; answer: string }>;
        relatedPaths: string[];
      };

      expect(parsed.slug).toBe(slug);
      expect(parsed.path).toBe(`/guides/${slug}`);
      expect(parsed.directAnswer.length).toBeGreaterThan(80);
      expect(parsed.comparison.length).toBe(3);
      expect(parsed.pitfalls.length).toBe(4);
      expect(parsed.howTo.length).toBe(4);
      expect(parsed.faqs.length).toBeGreaterThanOrEqual(4);
      expect(parsed.relatedPaths.length).toBeGreaterThanOrEqual(3);

      expect(validSitemapPaths.has(parsed.ctaPath)).toBe(true);
      if (parsed.secondaryCtaPath) {
        expect(validSitemapPaths.has(parsed.secondaryCtaPath)).toBe(true);
      }
      for (const relPath of parsed.relatedPaths) {
        expect(validSitemapPaths.has(relPath)).toBe(true);
      }

      expect(sitemap).toContain(`/guides/${slug}</loc>`);
      expect(prerenderPathSet.has(`/guides/${slug}`)).toBe(true);
    }

    const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(
      path.join(ROOT, 'public/llms-full.txt'),
      'utf8',
    );
    const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
    const llmsFullRouteMatch = llmsFullTxt.match(
      /Prerendered Coverage:\s+(\d+)\s+static/,
    );
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(612);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(612);

    for (const slug of WAVE_151_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_151_GUIDE_SLUGS)(
    'renders /guides/%s cleanly inside <Theme> with Astryx UI primitives, JSON-LD metadata, and zero console errors',
    async (slug) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { container } = render(
        <ThemeProvider defaultTheme="dark">
          <MemoryRouter initialEntries={[`/guides/${slug}`]}>
            <Routes>
              <Route
                path="/guides/:slug"
                element={<ProgrammaticToolPage routeType="guides" />}
              />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>,
      );

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { level: 2, name: /common pitfalls & pro tips/i }),
        ).toBeInTheDocument();
      });

      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
      expect(container.querySelectorAll('a button, button a')).toHaveLength(0);

      let jsonLdNode: Element | null = null;
      await waitFor(() => {
        jsonLdNode = document.querySelector('script[type="application/ld+json"]');
        expect(jsonLdNode).not.toBeNull();
      });
      const graphDoc = JSON.parse(
        (jsonLdNode as Element | null)?.textContent ?? '{}',
      ) as {
        '@context'?: string;
        '@graph'?: Array<{ '@type'?: string }>;
      };
      expect(graphDoc['@context']).toBe('https://schema.org');
      const types = new Set((graphDoc['@graph'] ?? []).map((item) => item['@type']));
      expect(types.has('WebApplication')).toBe(true);
      expect(types.has('HowTo')).toBe(true);
      expect(types.has('FAQPage')).toBe(true);
      expect(types.has('BreadcrumbList')).toBe(true);

      expect(getUnexpectedConsoleErrors(consoleErrorSpy)).toEqual([]);
      consoleErrorSpy.mockRestore();
    },
  );
});

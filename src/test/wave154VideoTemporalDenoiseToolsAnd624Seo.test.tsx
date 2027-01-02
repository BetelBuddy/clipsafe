/**
 * Combined Wave 154 Tests:
 * 1. Lazy VideoScopesPanel 100% Astryx Video Temporal Denoise & Low-Light Chroma NR panel (`video-temporal-denoise-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Tools (`DenoiseTool`, `SharpenTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 624-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_154_GUIDE_SLUGS = [
  'temporal-frame-blend-video-denoise-low-light-iso-offline-browser',
  'low-light-chroma-color-speckle-noise-reduction-video-offline-browser',
  'hqdn3d-nlmeans-video-denoiser-remove-sensor-grain-offline-browser',
  'edge-preserving-unsharp-mask-video-sharpen-clarity-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 154 — Lazy VideoScopesPanel 100% Astryx Video Temporal Denoise & Chroma NR Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoTemporalDenoiseChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-temporal-denoise-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve VideoScopesPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-temporal-denoise-status');
    expect(statusLine).toHaveTextContent('Temporal Denoise · Bypass (0% NR)');

    // Select Night ISO Cleanup preset
    const nightBtn = screen.getByTestId('video-temporal-denoise-preset-night-iso-cleanup');
    fireEvent.click(nightBtn);
    expect(nightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Temporal Denoise · Night ISO Cleanup · Luma 62% · Chroma 76% · Temporal 58% · Motion Guard 68%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Adjust Luma NR slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('video-temporal-denoise-luma-slider'), {
      target: { value: '45' },
    });
    expect(nightBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Luma 45%/);

    // Adjust Chroma NR, Temporal Blend, and Motion Guard sliders
    fireEvent.change(screen.getByTestId('video-temporal-denoise-chroma-slider'), {
      target: { value: '88' },
    });
    expect(statusLine).toHaveTextContent(/Chroma 88%/);

    fireEvent.change(screen.getByTestId('video-temporal-denoise-temporal-slider'), {
      target: { value: '70' },
    });
    expect(statusLine).toHaveTextContent(/Temporal 70%/);

    fireEvent.change(screen.getByTestId('video-temporal-denoise-motion-slider'), {
      target: { value: '84' },
    });
    expect(statusLine).toHaveTextContent(/Motion Guard 84%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-temporal-denoise-reset'));
    expect(statusLine).toHaveTextContent('Temporal Denoise · Bypass (0% NR)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-temporal-denoise-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-temporal-denoise-luma-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 154 — 2 Upgraded Standalone Tools (DenoiseTool & SharpenTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on DenoiseTool & SharpenTool', () => {
    const denoise = COLOR_FILTERS_CONFIGS.DenoiseTool;
    const sharpen = COLOR_FILTERS_CONFIGS.SharpenTool;

    for (const tool of [denoise, sharpen]) {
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
      duration: 30,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      denoise.getLiveStatus?.(
        { method: 'hqdn3d', lumaSpatial: 9, chromaSpatial: 7, lumaTemporal: 12, crf: 20 },
        dummyCtx,
      ),
    ).toBe(
      '3D Spatial-Temporal (hqdn3d) · Luma: 9 · Chroma: 7 · Temporal: 12 (Heavy Low-Light) · CRF 20',
    );

    expect(
      denoise.getLiveStatus?.(
        { method: 'nlmeans', lumaSpatial: 5, crf: 18 },
        dummyCtx,
      ),
    ).toBe(
      'Non-Local Means (nlmeans) · Strength: 6.0 (Studio NL-Means) · CRF 18',
    );

    expect(
      sharpen.getLiveStatus?.(
        { intensity: 1.8, radius: '5', crf: 20 },
        dummyCtx,
      ),
    ).toBe(
      'Unsharp Mask · Amount: 1.8 · Kernel: 5×5 (Punchy) · CRF 20',
    );

    expect(
      sharpen.getLiveStatus?.(
        { intensity: 2.8, radius: '7', crf: 18 },
        dummyCtx,
      ),
    ).toBe(
      'Unsharp Mask · Amount: 2.8 · Kernel: 7×7 (Ultra Detail) · CRF 18',
    );
  });
});

describe('Wave 154 — 624-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 624-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 154 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(624);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(624);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(624);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(624);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_154_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(624);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(624);

    for (const slug of WAVE_154_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_154_GUIDE_SLUGS)(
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

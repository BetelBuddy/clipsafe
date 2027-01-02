/**
 * Combined Wave 152 Tests:
 * 1. Lazy VideoScopesPanel 100% Astryx Chromatic Keyer, Spill Suppressor & Edge Matte Refiner UI panel (`video-chroma-key-spill-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Tools (`ChromaKeyTool`, `ColorBalanceTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 616-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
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

const WAVE_152_GUIDE_SLUGS = [
  'edge-matte-refiner-green-screen-hair-despill-video-offline-browser',
  'broadcast-blue-screen-chroma-key-spill-suppressor-offline-browser',
  'luma-key-high-contrast-alpha-matte-video-offline-browser',
  'shadow-midtone-rgb-color-balance-compositing-video-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 152 — Lazy VideoScopesPanel 100% Astryx Chromatic Keyer & Spill Suppressor Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/matte/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoChromaKeySpillChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-chroma-key-spill-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve VideoScopesPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-chroma-key-spill-status');
    expect(statusLine).toHaveTextContent('Chroma Keyer · Bypass (0% key)');

    // Select Studio Green Screen preset
    const greenBtn = screen.getByTestId('video-chroma-key-spill-preset-studio-green-screen');
    fireEvent.click(greenBtn);
    expect(greenBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Chroma Keyer · Studio Green Screen · Sim 42% · Smooth 22% · Despill 68% · Choke \+10/,
    );
    expect(onChange).toHaveBeenCalled();

    // Toggle Matte Preview
    const matteBtn = screen.getByTestId('video-chroma-key-spill-matte-toggle');
    expect(matteBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(matteBtn);
    expect(matteBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Matte ON/);
    fireEvent.click(matteBtn);
    expect(matteBtn).toHaveAttribute('aria-pressed', 'false');

    // Adjust Similarity slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('video-chroma-key-spill-similarity-slider'), {
      target: { value: '55' },
    });
    expect(greenBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Sim 55%/);

    // Adjust Smoothness, Spill Suppress, and Edge Choke sliders
    fireEvent.change(screen.getByTestId('video-chroma-key-spill-smoothness-slider'), {
      target: { value: '36' },
    });
    expect(statusLine).toHaveTextContent(/Smooth 36%/);

    fireEvent.change(screen.getByTestId('video-chroma-key-spill-despill-slider'), {
      target: { value: '82' },
    });
    expect(statusLine).toHaveTextContent(/Despill 82%/);

    fireEvent.change(screen.getByTestId('video-chroma-key-spill-choke-slider'), {
      target: { value: '-18' },
    });
    expect(statusLine).toHaveTextContent(/Choke -18/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-chroma-key-spill-reset'));
    expect(statusLine).toHaveTextContent('Chroma Keyer · Bypass (0% key)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-chroma-key-spill-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-chroma-key-spill-similarity-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 152 — 2 Upgraded Standalone Tools (ChromaKeyTool & ColorBalanceTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on ChromaKeyTool & ColorBalanceTool', () => {
    const chromaKey = COLOR_FILTERS_CONFIGS.ChromaKeyTool;
    const colorBalance = COLOR_FILTERS_CONFIGS.ColorBalanceTool;

    for (const tool of [chromaKey, colorBalance]) {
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
      duration: 24,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      chromaKey.getLiveStatus?.(
        {
          keyMode: 'chromakey',
          keyColor: '#00ff00',
          similarity: 0.28,
          blend: 0.14,
          despill: 'green',
          bgColor: '#0f172a',
          crf: 19,
        },
        dummyCtx,
      ),
    ).toBe(
      'YUV Chroma Key · Key #00FF00 → BG #0F172A · Similarity 0.28 · Blend 0.14 (Soft Hair Feather) · Green Despill · CRF 19',
    );

    expect(
      chromaKey.getLiveStatus?.(
        {
          keyMode: 'colorkey',
          keyColor: '#0000ff',
          similarity: 0.18,
          blend: 0.05,
          despill: 'blue',
          bgColor: '#ffffff',
          crf: 20,
        },
        dummyCtx,
      ),
    ).toBe(
      'RGB Color Key · Key #0000FF → BG #FFFFFF · Similarity 0.18 · Blend 0.05 (Crisp Matte) · Blue Despill · CRF 20',
    );

    expect(
      colorBalance.getLiveStatus?.(
        { rs: -0.14, gs: 0.02, bs: 0.16, rm: 0.16, gm: 0.04, bm: -0.12, crf: 18 },
        dummyCtx,
      ),
    ).toBe(
      'Shadows R-0.14/G+0.02/B+0.16 · Midtones R+0.16/G+0.04/B-0.12 (Teal & Orange) · CRF 18',
    );
  });
});

describe('Wave 152 — 616-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 616-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 152 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(616);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(616);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(616);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(616);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_152_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(616);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(616);

    for (const slug of WAVE_152_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_152_GUIDE_SLUGS)(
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

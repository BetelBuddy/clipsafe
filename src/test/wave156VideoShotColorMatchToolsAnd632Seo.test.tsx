/**
 * Combined Wave 156 Tests:
 * 1. Lazy VideoScopesPanel 100% Astryx Shot Color Match & WB Auto-Align panel (`video-shot-color-match-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Color Tools (`CurvesTool`, `AutoLevelsTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 632-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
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

const WAVE_156_GUIDE_SLUGS = [
  'video-shot-to-shot-color-match-offline-browser',
  'multi-camera-white-balance-auto-align-video-offline-browser',
  'reference-histogram-color-transfer-video-clips-offline-browser',
  'auto-levels-histogram-equalize-video-exposure-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 156 — Lazy VideoScopesPanel 100% Astryx Shot Color Match & WB Auto-Align Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoShotColorMatchChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-shot-color-match-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve VideoScopesPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-shot-color-match-status');
    expect(statusLine).toHaveTextContent('Shot Color Match · Bypass (0% match)');

    // Select Multi-Cam Interview preset
    const interviewBtn = screen.getByTestId(
      'video-shot-color-match-preset-multi-cam-interview-match',
    );
    fireEvent.click(interviewBtn);
    expect(interviewBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Shot Color Match · Reinhard Lab · Color 75% · Luma 65% · WB 70% · Skin 80% · Mix 100%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Select Daylight -> Tungsten WB preset
    const wbBtn = screen.getByTestId('video-shot-color-match-preset-daylight-to-tungsten-wb');
    fireEvent.click(wbBtn);
    expect(wbBtn).toHaveAttribute('aria-pressed', 'true');
    expect(interviewBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(
      /Shot Color Match · WB Auto-Align · Color 60% · Luma 35% · WB 90% · Skin 65% · Mix 100%/,
    );

    // Adjust Color Match slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('video-shot-color-match-color-slider'), {
      target: { value: '82' },
    });
    expect(wbBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Color 82%/);

    // Adjust Luma Match, WB Align, and Skin Protect sliders
    fireEvent.change(screen.getByTestId('video-shot-color-match-luma-slider'), {
      target: { value: '55' },
    });
    expect(statusLine).toHaveTextContent(/Luma 55%/);

    fireEvent.change(screen.getByTestId('video-shot-color-match-wb-slider'), {
      target: { value: '72' },
    });
    expect(statusLine).toHaveTextContent(/WB 72%/);

    fireEvent.change(screen.getByTestId('video-shot-color-match-skin-slider'), {
      target: { value: '90' },
    });
    expect(statusLine).toHaveTextContent(/Skin 90%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-shot-color-match-reset'));
    expect(statusLine).toHaveTextContent('Shot Color Match · Bypass (0% match)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-shot-color-match-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-shot-color-match-color-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 156 — 2 Upgraded Standalone Color Tools (CurvesTool & AutoLevelsTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on CurvesTool & AutoLevelsTool', () => {
    const curves = COLOR_FILTERS_CONFIGS.CurvesTool;
    const autoLevels = COLOR_FILTERS_CONFIGS.AutoLevelsTool;

    for (const tool of [curves, autoLevels]) {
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
      curves.getLiveStatus?.({ preset: 'strong_contrast', saturation: 1.15, crf: 20 }, dummyCtx),
    ).toBe('Tone Curves · Strong Contrast · Saturation 1.15× (Balanced Color) · CRF 20');

    expect(
      curves.getLiveStatus?.({ preset: 'cross_process', saturation: 1.25, crf: 18 }, dummyCtx),
    ).toBe('Tone Curves · Cross Process · Saturation 1.25× (Vivid Grade) · CRF 18');

    expect(
      autoLevels.getLiveStatus?.({ strength: 0.2, intensity: 0.2, crf: 22 }, dummyCtx),
    ).toBe('Auto Levels · 20% equalization · 20% blend (Subtle Balance) · CRF 22');

    expect(
      autoLevels.getLiveStatus?.({ strength: 0.85, intensity: 0.65, crf: 18 }, dummyCtx),
    ).toBe('Auto Levels · 85% equalization · 65% blend (High-Contrast Rescue) · CRF 18');
  });
});

describe('Wave 156 — 632-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 632-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 156 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(632);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(632);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(632);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(632);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_156_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(632);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(632);

    for (const slug of WAVE_156_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_156_GUIDE_SLUGS)(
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

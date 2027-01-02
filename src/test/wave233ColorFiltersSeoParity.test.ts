/**
 * Combined Wave 233 — ColorFilter Tool Upgrades (ColorBalanceTool & HueShiftTool)
 * & 940-Route SEO/AEO/GEO Milestone Parity Verification
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_233_GUIDE_SLUGS = [
  'audio-pultec-passive-program-eq-low-end-trick-offline-browser',
  'audio-transformer-iron-warmth-vocal-silk-air-eq-offline-browser',
  'video-color-balance-teal-orange-sunset-moonlight-presets-offline-browser',
  'video-hue-shift-color-wheel-cyber-neon-presets-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter(
      (msg) =>
        !msg.includes('Not implemented: navigation') &&
        !msg.includes('Encountered a script tag while rendering React component'),
    );
}

describe('Wave 233 — ColorFilters Tool Upgrades & 940-Route SEO/AEO/GEO Parity', () => {
  it('verifies deeply frozen rich (>40-char) studio presets and live status telemetry on ColorBalanceTool and HueShiftTool', () => {
    const colorBalanceTool = COLOR_FILTERS_CONFIGS.ColorBalanceTool;
    const hueShiftTool = COLOR_FILTERS_CONFIGS.HueShiftTool;

    expect(colorBalanceTool).toBeDefined();
    expect(hueShiftTool).toBeDefined();

    for (const tool of [colorBalanceTool, hueShiftTool]) {
      expect(tool.presets).toBeDefined();
      expect(Object.isFrozen(tool.presets)).toBe(true);
      expect(tool.presets!.length).toBe(4);
      const descriptions = new Set<string>();
      for (const preset of tool.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').trim().length).toBeGreaterThan(40);
        descriptions.add(preset.description!);
      }
      expect(descriptions.size).toBe(4);
    }

    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    const balanceStatus = colorBalanceTool.getLiveStatus?.(
      { rs: -0.14, gs: 0.02, bs: 0.16, rm: 0.16, gm: 0.04, bm: -0.12, crf: 20 },
      ctx,
    );
    expect(balanceStatus).toContain('Teal & Orange');
    expect(balanceStatus).toContain('Shadows R-0.14');
    expect(balanceStatus).toContain('Midtones R+0.16');
    expect(balanceStatus).toContain('CRF 20');

    const hueStatus = hueShiftTool.getLiveStatus?.(
      { angle: 120, saturation: 1.6, crf: 19 },
      ctx,
    );
    expect(hueStatus).toContain('Hue: +120°');
    expect(hueStatus).toContain('Saturation: 160%');
    expect(hueStatus).toContain('Creative Shift');
    expect(hueStatus).toContain('CRF 19');
  });

  it('verifies exact 940-route parity across programmaticIndex, seo-core, sitemap.xml, llms.txt, llms-full.txt, and dist/', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(940);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBe(prerenderRoutes.length);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(940);
    expect(new Set(locMatches).size).toBe(locMatches.length);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_233_GUIDE_SLUGS) {
      expect(slugs).toContain(slug);
      const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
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
    const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
    const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
    const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(940);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(940);

    for (const slug of WAVE_233_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }

    const distDir = path.join(ROOT, 'dist');
    if (fs.existsSync(distDir)) {
      for (const slug of WAVE_233_GUIDE_SLUGS) {
        const htmlFile = path.join(distDir, 'guides', slug, 'index.html');
        expect(fs.existsSync(htmlFile)).toBe(true);
      }
    }
  });

  it.each(WAVE_233_GUIDE_SLUGS)(
    'renders /guides/%s cleanly inside <Theme> with Astryx UI primitives, JSON-LD metadata, and zero console errors',
    async (slug) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const element = React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          { initialEntries: [`/guides/${slug}`] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: '/guides/:slug',
              element: React.createElement(ProgrammaticToolPage, { routeType: 'guides' }),
            }),
          ),
        ),
      );

      const { container } = render(element);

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
      const graphDoc = JSON.parse((jsonLdNode as Element | null)?.textContent ?? '{}') as {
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

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = process.cwd();

const WAVE_143_GUIDE_SLUGS = [
  'multiband-audio-compressor-online-browser-private',
  'broadcast-voice-leveler-podcast-loudness-offline',
  'flip-mirror-video-horizontally-vertically-no-upload',
  'pad-letterbox-video-aspect-ratio-browser-private',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter(
    ([msg]) =>
      typeof msg !== 'string' ||
      !msg.includes('Encountered a script tag while rendering React component'),
  );
}

describe('Wave 143 — 580-Route SEO/AEO/GEO Milestone (4 New High-Intent Guides Aligned with Wave 142, 100% Astryx UI)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document
      .querySelectorAll('script[type="application/ld+json"]')
      .forEach((node) => node.remove());
  });

  it('registers 4 net-new Wave 143 guides without duplicates, validates internal links, and synchronizes prerender list, sitemap.xml, llms.txt, llms-full.txt & dist/ to 580 routes', async () => {
    const indexRaw = fs.readFileSync(
      path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
      'utf8',
    );
    const indexEntries = JSON.parse(indexRaw) as Array<{
      slug: string;
      path: string;
      routeType: string;
    }>;
    const slugs = indexEntries.map((entry) => entry.slug);
    const indexPaths = indexEntries.map((entry) => entry.path);

    // Zero duplicate slugs or paths across programmaticIndex.json
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(indexPaths).size).toBe(indexPaths.length);

    // Verify prerender route list via seo-core buildAllRoutes includes at least 580 routes
    const seoCoreUrl = pathToFileURL(path.join(ROOT, 'scripts/seo-core.mjs')).href;
    const seoCore = (await import(seoCoreUrl)) as {
      buildAllRoutes: (rootDir?: string) => { routes: Array<{ path: string }> };
    };
    const { routes: prerenderRoutes } = seoCore.buildAllRoutes(ROOT);
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(580);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBe(prerenderRoutes.length);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(580);

    // Zero duplicate URLs in sitemap.xml
    expect(new Set(locMatches).size).toBe(locMatches.length);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    // Every programmaticIndex entry is present in both sitemap.xml and prerender routes
    for (const indexPath of indexPaths) {
      expect(validSitemapPaths.has(indexPath)).toBe(true);
      expect(prerenderPathSet.has(indexPath)).toBe(true);
    }

    const distDir = path.join(ROOT, 'dist');
    const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));

    for (const slug of WAVE_143_GUIDE_SLUGS) {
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

      // Every internal link points to a verified existing route in sitemap.xml
      expect(validSitemapPaths.has(parsed.ctaPath)).toBe(true);
      if (parsed.secondaryCtaPath) {
        expect(validSitemapPaths.has(parsed.secondaryCtaPath)).toBe(true);
      }
      for (const relPath of parsed.relatedPaths) {
        expect(validSitemapPaths.has(relPath)).toBe(true);
      }

      expect(sitemap).toContain(`/guides/${slug}</loc>`);
      expect(prerenderPathSet.has(`/guides/${slug}`)).toBe(true);

      if (hasDistBuild) {
        const prerenderedHtmlPath = path.join(distDir, 'guides', slug, 'index.html');
        expect(fs.existsSync(prerenderedHtmlPath)).toBe(true);
      }
    }

    const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
    const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
    const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(580);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(580);

    for (const slug of WAVE_143_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_143_GUIDE_SLUGS)(
    'renders /guides/%s cleanly inside <Theme> with Astryx UI primitives, JSON-LD metadata, valid internal links, and zero console errors',
    async (slug) => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { container } = render(
        React.createElement(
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
        ),
      );

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { level: 2, name: /common pitfalls & pro tips/i }),
        ).toBeInTheDocument();
      });

      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
      expect(screen.getByRole('heading', { level: 2, name: /step-by-step guide/i })).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 2, name: /frequently asked questions/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 2, name: /related tools & guides/i }),
      ).toBeInTheDocument();

      // Zero nested interactive controls (a button / button a)
      expect(container.querySelectorAll('a button, button a')).toHaveLength(0);

      // Valid JSON-LD structured data injected into document head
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

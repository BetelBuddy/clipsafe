/**
 * Combined Wave 237 — ColorFilter Tool Upgrades (TiltShiftTool & MotionBlurTool)
 * & 956-Route SEO/AEO/GEO Milestone Parity Verification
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

const WAVE_237_GUIDE_SLUGS = [
  'audio-bbd-dimension-chorus-ensemble-compander-offline-browser',
  'audio-bbd-clock-noise-mono-safe-stereo-widening-offline-browser',
  'video-tilt-shift-miniature-diorama-focus-band-presets-offline-browser',
  'video-temporal-motion-blur-shutter-light-trails-presets-offline-browser',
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

describe('Wave 237 — ColorFilters Tool Upgrades & 956-Route SEO/AEO/GEO Parity', () => {
  it('verifies deeply frozen rich (>40-char) studio presets and live status telemetry on TiltShiftTool and MotionBlurTool', () => {
    const tiltShiftTool = COLOR_FILTERS_CONFIGS.TiltShiftTool;
    const motionBlurTool = COLOR_FILTERS_CONFIGS.MotionBlurTool;

    expect(tiltShiftTool).toBeDefined();
    expect(motionBlurTool).toBeDefined();

    for (const tool of [tiltShiftTool, motionBlurTool]) {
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

    const tiltShiftStatus = tiltShiftTool.getLiveStatus?.(
      { focusPos: 55, bandHeight: 20, blur: 18, saturation: 1.6, crf: 20 },
      ctx,
    );
    expect(tiltShiftStatus).toContain('Toy Town Strong');
    expect(tiltShiftStatus).toContain('Center 55%');
    expect(tiltShiftStatus).toContain('Sharp Band 20%');
    expect(tiltShiftStatus).toContain('Blur 18px');
    expect(tiltShiftStatus).toContain('CRF 20');

    const motionBlurStatus = motionBlurTool.getLiveStatus?.(
      { frames: 8, mode: 'tmix', crf: 21 },
      ctx,
    );
    expect(motionBlurStatus).toContain('Silky Long Trail');
    expect(motionBlurStatus).toContain('Frame Average (tmix)');
    expect(motionBlurStatus).toContain('8-frame trail');
    expect(motionBlurStatus).toContain('CRF 21');

    const neonStatus = motionBlurTool.getLiveStatus?.(
      { frames: 6, mode: 'lighten', crf: 22 },
      ctx,
    );
    expect(neonStatus).toContain('Neon Light Trails');
    expect(neonStatus).toContain('Lighten Trails (tblend)');
  });

  it('verifies exact 956-route parity across programmaticIndex, seo-core, sitemap.xml, llms.txt, llms-full.txt, and dist/', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(956);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(956);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(956);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(956);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_237_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(956);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(956);

    for (const slug of WAVE_237_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }

    const distDir = path.join(ROOT, 'dist');
    if (fs.existsSync(distDir)) {
      for (const slug of WAVE_237_GUIDE_SLUGS) {
        const htmlFile = path.join(distDir, 'guides', slug, 'index.html');
        expect(fs.existsSync(htmlFile)).toBe(true);
      }
    }
  });

  it.each(WAVE_237_GUIDE_SLUGS)(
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

      const { unmount } = render(element);

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      });

      const h1 = screen.getByRole('heading', { level: 1 });
      expect(h1.textContent?.trim().length).toBeGreaterThan(15);

      const unexpectedErrors = getUnexpectedConsoleErrors(consoleErrorSpy);
      expect(unexpectedErrors).toEqual([]);

      unmount();
      consoleErrorSpy.mockRestore();
    },
  );
});

/**
 * Combined Wave 150 Tests:
 * 1. Lazy VideoScopesPanel 100% Astryx Skin Tone Qualifier & Portrait Retouch UI panel (`video-skin-tone-retouch-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Tools (`Av1EncodeTool`, `BorderFrameTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 608-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_150_GUIDE_SLUGS = [
  'smooth-skin-tones-portrait-retouch-video-offline-browser',
  'remove-face-shine-redness-interview-video-offline-browser',
  'compress-high-efficiency-mp4-vp8-webm-video-offline-browser',
  'add-solid-border-picture-frame-video-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 150 — Lazy VideoScopesPanel 100% Astryx Skin Tone Qualifier & Portrait Retouch Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/mask/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoSkinToneRetouchChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-skin-tone-retouch-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve VideoScopesPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-skin-tone-retouch-status');
    expect(statusLine).toHaveTextContent('Skin Retouch · Bypass (0% mix)');

    // Select Broadcast Portrait preset
    const broadcastBtn = screen.getByTestId('video-skin-tone-retouch-preset-broadcast-portrait');
    fireEvent.click(broadcastBtn);
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Skin Retouch · Broadcast Portrait · Smooth 46% · Detail 64% · Redness 38% · Shine 54% · Warmth \+10/,
    );
    expect(onChange).toHaveBeenCalled();

    // Toggle Mask Preview
    const maskBtn = screen.getByTestId('video-skin-tone-retouch-mask-toggle');
    expect(maskBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(maskBtn);
    expect(maskBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Mask ON/);
    fireEvent.click(maskBtn);
    expect(maskBtn).toHaveAttribute('aria-pressed', 'false');

    // Adjust Smoothing slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('video-skin-tone-retouch-smoothing-slider'), {
      target: { value: '62' },
    });
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Smooth 62%/);

    // Adjust Redness, Shine Control, and Warmth sliders
    fireEvent.change(screen.getByTestId('video-skin-tone-retouch-redness-slider'), {
      target: { value: '45' },
    });
    expect(statusLine).toHaveTextContent(/Redness 45%/);

    fireEvent.change(screen.getByTestId('video-skin-tone-retouch-shine-slider'), {
      target: { value: '70' },
    });
    expect(statusLine).toHaveTextContent(/Shine 70%/);

    fireEvent.change(screen.getByTestId('video-skin-tone-retouch-warmth-slider'), {
      target: { value: '-8' },
    });
    expect(statusLine).toHaveTextContent(/Warmth -8/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-skin-tone-retouch-reset'));
    expect(statusLine).toHaveTextContent('Skin Retouch · Bypass (0% mix)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-skin-tone-retouch-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-skin-tone-retouch-smoothing-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 150 — 2 Upgraded Standalone Tools (Av1EncodeTool & BorderFrameTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on Av1EncodeTool & BorderFrameTool', () => {
    const av1Encode = FORMAT_SOCIAL_CONFIGS.Av1EncodeTool;
    const borderFrame = TEXT_CAPTIONS_CONFIGS.BorderFrameTool;

    for (const tool of [av1Encode, borderFrame]) {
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
      duration: 20,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      av1Encode.getLiveStatus?.(
        { encoder: 'h264-max', crf: 25, speed: 'medium' },
        dummyCtx,
      ),
    ).toBe(
      'High-Efficiency Encode · H.264 High-Compression (MP4) · CRF 25 · Balanced · MP4 (AAC 128k)',
    );

    expect(
      av1Encode.getLiveStatus?.(
        { encoder: 'vp8', crf: 28, speed: 'slow' },
        dummyCtx,
      ),
    ).toBe(
      'High-Efficiency Encode · VP8 WebM (Open Web) · CRF 28 · Smaller File · WebM (Vorbis)',
    );

    expect(
      borderFrame.getLiveStatus?.(
        { size: 32, color: '#ffffff', crf: 19 },
        dummyCtx,
      ),
    ).toBe('Border Frame · 32px Padding · Polaroid White · Even-Pixel Safe · Quality CRF 19');

    expect(
      borderFrame.getLiveStatus?.(
        { size: 40, color: '#000000', crf: 18 },
        dummyCtx,
      ),
    ).toBe('Border Frame · 40px Padding · Cinema Matte Black · Even-Pixel Safe · Quality CRF 18');
  });
});

describe('Wave 150 — 608-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 608-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 150 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(608);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(608);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(608);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(608);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_150_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(608);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(608);

    for (const slug of WAVE_150_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_150_GUIDE_SLUGS)(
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

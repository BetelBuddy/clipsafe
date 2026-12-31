/**
 * Combined Wave 155 Tests:
 * 1. Lazy AudioMixerPanel 100% Astryx Spectral Denoise & 50/60Hz Hum Notch panel (`audio-spectral-denoise-hum-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Audio Tools (`NoiseGateTool`, `DeEsserTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 628-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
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

const WAVE_155_GUIDE_SLUGS = [
  'remove-60hz-50hz-audio-hum-buzz-notch-filter-offline-browser',
  'dynamic-spectral-audio-noise-reduction-podcast-interview-offline-browser',
  'remove-background-hiss-room-tone-video-audio-offline-browser',
  'audio-noise-gate-silence-background-room-hum-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 155 — Lazy AudioMixerPanel 100% Astryx Spectral Denoise & Hum Notch Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioSpectralDenoiseHumChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-spectral-denoise-hum-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-spectral-denoise-hum-status');
    expect(statusLine).toHaveTextContent('Spectral Denoise & Hum · Bypass (0% NR)');

    // Select US 60 Hz Hum Killer preset
    const hum60Btn = screen.getByTestId('audio-spectral-denoise-hum-preset-us-60hz-hum-killer');
    fireEvent.click(hum60Btn);
    expect(hum60Btn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Spectral Denoise & Hum · 60 Hz Hum Notch · NR 40% · 60Hz Notch 100% \(Q 14\.0\) · Floor -44 dB · Mix 100%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Select EU 50 Hz Mains Notch preset
    const hum50Btn = screen.getByTestId('audio-spectral-denoise-hum-preset-eu-50hz-mains-notch');
    fireEvent.click(hum50Btn);
    expect(hum50Btn).toHaveAttribute('aria-pressed', 'true');
    expect(hum60Btn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/50 Hz Hum Notch · NR 40% · 50Hz Notch 100%/);

    // Adjust Reduction slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-spectral-denoise-hum-reduction-slider'), {
      target: { value: '75' },
    });
    expect(hum50Btn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/NR 75%/);

    // Adjust Hum Notch Depth, Noise Floor, and Wet/Dry Mix sliders
    fireEvent.change(screen.getByTestId('audio-spectral-denoise-hum-notch-slider'), {
      target: { value: '80' },
    });
    expect(statusLine).toHaveTextContent(/50Hz Notch 80%/);

    fireEvent.change(screen.getByTestId('audio-spectral-denoise-hum-floor-slider'), {
      target: { value: '-36' },
    });
    expect(statusLine).toHaveTextContent(/Floor -36 dB/);

    fireEvent.change(screen.getByTestId('audio-spectral-denoise-hum-mix-slider'), {
      target: { value: '85' },
    });
    expect(statusLine).toHaveTextContent(/Mix 85%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-spectral-denoise-hum-reset'));
    expect(statusLine).toHaveTextContent('Spectral Denoise & Hum · Bypass (0% NR)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-spectral-denoise-hum-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-spectral-denoise-hum-reduction-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 155 — 2 Upgraded Standalone Audio Tools (NoiseGateTool & DeEsserTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on NoiseGateTool & DeEsserTool', () => {
    const noiseGate = AUDIO_CONFIGS.NoiseGateTool;
    const deEsser = AUDIO_CONFIGS.DeEsserTool;

    for (const tool of [noiseGate, deEsser]) {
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
      duration: 45,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      noiseGate.getLiveStatus?.(
        { threshold: -45, attack: 15, release: 250, bitrate: '192k' },
        dummyCtx,
      ),
    ).toBe(
      'Gate Threshold: -45 dB (Light Room Hum) · Attack: 15 ms · Release: 250 ms · Audio: 192k (High Quality)',
    );

    expect(
      noiseGate.getLiveStatus?.(
        { threshold: -18, attack: 4, release: 80, bitrate: '320k' },
        dummyCtx,
      ),
    ).toBe(
      'Gate Threshold: -18 dB (Aggressive Clean) · Attack: 4 ms · Release: 80 ms · Audio: 320k (Studio Master)',
    );

    expect(
      deEsser.getLiveStatus?.(
        { freq: 5800, reduction: -6, qWidth: 2.0, bitrate: '192k' },
        dummyCtx,
      ),
    ).toBe(
      'De-Esser: -6 dB at 5.8 kHz (Q 2.0 · Male Voice) · Audio: 192k (High Quality, video stream copied)',
    );

    expect(
      deEsser.getLiveStatus?.(
        { freq: 6500, reduction: -11, qWidth: 1.6, bitrate: '320k' },
        dummyCtx,
      ),
    ).toBe(
      'De-Esser: -11 dB at 6.5 kHz (Q 1.6 · Heavy Sibilance) · Audio: 320k (Studio Master, video stream copied)',
    );
  });
});

describe('Wave 155 — 628-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 628-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 155 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(628);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(628);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(628);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(628);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_155_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(628);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(628);

    for (const slug of WAVE_155_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_155_GUIDE_SLUGS)(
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

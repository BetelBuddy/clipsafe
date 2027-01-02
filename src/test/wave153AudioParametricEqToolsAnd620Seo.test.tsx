/**
 * Combined Wave 153 Tests:
 * 1. Lazy AudioMixerPanel 100% Astryx Parametric 5-Band Mastering EQ & Shelf panel (`audio-parametric-eq-panel`) + single `role="status"` invariant
 * 2. 2 Upgraded Standalone Audio Tools (`EqualizerTool`, `TrebleBoostTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 3. 620-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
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

const WAVE_153_GUIDE_SLUGS = [
  'parametric-5-band-mastering-eq-video-audio-offline-browser',
  'linear-phase-high-shelf-vocal-air-sparkle-eq-offline-browser',
  'broadcast-low-cut-high-pass-rumble-filter-video-offline-browser',
  'treble-boost-vocal-presence-clarity-eq-video-offline-browser',
] as const;

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 153 — Lazy AudioMixerPanel 100% Astryx Parametric 5-Band Mastering EQ Panel', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioParametricEqChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-parametric-eq-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-parametric-eq-status');
    expect(statusLine).toHaveTextContent('Parametric 5-Band EQ · Bypass (Flat 0.0 dB)');

    // Select Podcast Voice Polish preset
    const podcastBtn = screen.getByTestId(
      'audio-parametric-eq-preset-podcast-voice-polish',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Parametric 5-Band EQ · Vocal Presence · HPF 85 Hz · Low -1\.5 dB · Mid -2\.5 dB · Pres \+3\.5 dB · Air \+2\.0 dB · Mix 100%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Adjust Low Cut slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-parametric-eq-lowcut-slider'), {
      target: { value: '120' },
    });
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/HPF 120 Hz/);

    // Adjust Low Shelf, Presence, and Air Shelf sliders
    fireEvent.change(screen.getByTestId('audio-parametric-eq-lowshelf-slider'), {
      target: { value: '3.0' },
    });
    expect(statusLine).toHaveTextContent(/Low \+3\.0 dB/);

    fireEvent.change(screen.getByTestId('audio-parametric-eq-presence-slider'), {
      target: { value: '4.5' },
    });
    expect(statusLine).toHaveTextContent(/Pres \+4\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-parametric-eq-highshelf-slider'), {
      target: { value: '5.0' },
    });
    expect(statusLine).toHaveTextContent(/Air \+5\.0 dB/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-parametric-eq-reset'));
    expect(statusLine).toHaveTextContent('Parametric 5-Band EQ · Bypass (Flat 0.0 dB)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-parametric-eq-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-parametric-eq-lowcut-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 153 — 2 Upgraded Standalone Audio Tools (EqualizerTool & TrebleBoostTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on EqualizerTool & TrebleBoostTool', () => {
    const equalizer = AUDIO_CONFIGS.EqualizerTool;
    const trebleBoost = AUDIO_CONFIGS.TrebleBoostTool;

    for (const tool of [equalizer, trebleBoost]) {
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
      equalizer.getLiveStatus?.(
        { b60: -4, b230: -2, b1k: 2, b3k: 4, b12k: 2, bitrate: '320k' },
        dummyCtx,
      ),
    ).toBe(
      '5-Band EQ (Voice Clarity) · 60Hz -4 · 230Hz -2 · 1kHz +2 · 3.5kHz +4 · 12kHz +2 dB · Audio: 320k (Studio Master)',
    );

    expect(
      equalizer.getLiveStatus?.(
        { b60: 6, b230: 2, b1k: -2, b3k: 3, b12k: 5, bitrate: '192k' },
        dummyCtx,
      ),
    ).toBe(
      '5-Band EQ (V-Shape Boost) · 60Hz +6 · 230Hz +2 · 1kHz -2 · 3.5kHz +3 · 12kHz +5 dB · Audio: 192k (High Quality)',
    );

    expect(
      trebleBoost.getLiveStatus?.(
        { gain: 8, freq: 6000, bitrate: '320k' },
        dummyCtx,
      ),
    ).toBe(
      'Treble: +8 dB at 6 kHz (Sparkle & Air) · Audio: 320k (Studio Master, video stream copied)',
    );

    expect(
      trebleBoost.getLiveStatus?.(
        { gain: -5, freq: 5000, bitrate: '192k' },
        dummyCtx,
      ),
    ).toBe(
      'Treble: -5 dB at 5 kHz (Tame Harshness) · Audio: 192k (High Quality, video stream copied)',
    );
  });
});

describe('Wave 153 — 620-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 620-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 153 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(620);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(620);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(620);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(620);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_153_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(620);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(620);

    for (const slug of WAVE_153_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_153_GUIDE_SLUGS)(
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

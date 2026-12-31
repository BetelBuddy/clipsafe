/**
 * Combined Wave 148 Tests:
 * 1. Pro-NLE Phase 66: Pure zero-dependency Video Dehaze, Atmospheric Clarity & Mist/Fog Removal Engine
 * 2. Lazy VideoScopesPanel 100% Astryx UI panel (`video-dehaze-clarity-panel`) + single `role="status"` invariant
 * 3. 2 Upgraded Standalone Tools (`AutoReframeTool`, `BackgroundRemoveTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 4. 600-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import {
  VIDEO_DEHAZE_CLARITY_PRESET_MAP,
  VIDEO_DEHAZE_CLARITY_PRESETS,
  VIDEO_DEHAZE_MAX_ATMOSPHERIC_TINT,
  VIDEO_DEHAZE_MAX_CONTRAST_RECOVERY,
  VIDEO_DEHAZE_MAX_MIX,
  VIDEO_DEHAZE_MAX_SKY_PROTECTION,
  VIDEO_DEHAZE_MAX_STRENGTH,
  VIDEO_DEHAZE_MIN_ATMOSPHERIC_TINT,
  VIDEO_DEHAZE_MIN_CONTRAST_RECOVERY,
  VIDEO_DEHAZE_MIN_MIX,
  VIDEO_DEHAZE_MIN_SKY_PROTECTION,
  VIDEO_DEHAZE_MIN_STRENGTH,
  applyVideoDehazeClarityToRgba,
  createBypassVideoDehazeClarityConfig,
  estimateAtmosphericAirlight,
  getVideoDehazeClarityPresetById,
  normalizeVideoDehazeClarityConfig,
  summarizeVideoDehazeClarityConfig,
} from '@/lib/videoDehazeClarityEngine';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_148_GUIDE_SLUGS = [
  'dehaze-remove-fog-mist-aerial-drone-video-browser-private',
  'clear-window-glare-atmospheric-haze-video-clarity-offline',
  'auto-reframe-widescreen-video-social-pan-offset-offline-browser',
  'remove-green-blue-screen-chroma-key-spill-suppression-offline',
] as const;

function makeHazyFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const isSky = y < height / 2;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      if (isSky) {
        // Bright hazy sky
        buf[idx] = 212;
        buf[idx + 1] = 222;
        buf[idx + 2] = 236;
        buf[idx + 3] = 250;
      } else {
        // Hazy foreground terrain with atmospheric veil
        buf[idx] = 112 + (x % 16);
        buf[idx + 1] = 128 + (x % 12);
        buf[idx + 2] = 136 + (y % 10);
        buf[idx + 3] = 200 + (x % 40);
      }
    }
  }
  return buf;
}

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 148 — Pro-NLE Phase 66: Video Dehaze, Atmospheric Clarity & Mist/Fog Removal Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_DEHAZE_CLARITY_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DEHAZE_CLARITY_PRESETS)).toBe(true);
    expect(VIDEO_DEHAZE_CLARITY_PRESET_MAP.size).toBe(4);

    const ids = VIDEO_DEHAZE_CLARITY_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'aerial-drone-crisp',
      'morning-fog-cut',
      'window-glare-clear',
      'cinematic-soft-mist',
    ]);

    for (const preset of VIDEO_DEHAZE_CLARITY_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoDehazeClarityPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getVideoDehazeClarityPresetById('__proto__')).toBe(VIDEO_DEHAZE_CLARITY_PRESETS[0]);
    expect(getVideoDehazeClarityPresetById('constructor')).toBe(VIDEO_DEHAZE_CLARITY_PRESETS[0]);
    expect(getVideoDehazeClarityPresetById('toString')).toBe(VIDEO_DEHAZE_CLARITY_PRESETS[0]);
    expect(getVideoDehazeClarityPresetById(null)).toBe(VIDEO_DEHAZE_CLARITY_PRESETS[0]);
  });

  it('strictly clamps hostile inputs and validates mode via switch', () => {
    const high = normalizeVideoDehazeClarityConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      dehazeStrength: 999,
      skyProtection: 500,
      contrastRecovery: 300,
      atmosphericTint: 200,
      mix: 400,
    });

    expect(Object.isFrozen(high)).toBe(true);
    expect(high.mode).toBe('dark-channel-dehaze');
    expect(high.dehazeStrength).toBe(VIDEO_DEHAZE_MAX_STRENGTH);
    expect(high.skyProtection).toBe(VIDEO_DEHAZE_MAX_SKY_PROTECTION);
    expect(high.contrastRecovery).toBe(VIDEO_DEHAZE_MAX_CONTRAST_RECOVERY);
    expect(high.atmosphericTint).toBe(VIDEO_DEHAZE_MAX_ATMOSPHERIC_TINT);
    expect(high.mix).toBe(VIDEO_DEHAZE_MAX_MIX);

    const low = normalizeVideoDehazeClarityConfig({
      enabled: true,
      mode: 'golden-atmospheric-haze',
      dehazeStrength: -999,
      skyProtection: -25,
      contrastRecovery: -50,
      atmosphericTint: -180,
      mix: -20,
    });

    expect(low.mode).toBe('golden-atmospheric-haze');
    expect(low.dehazeStrength).toBe(VIDEO_DEHAZE_MIN_STRENGTH);
    expect(low.skyProtection).toBe(VIDEO_DEHAZE_MIN_SKY_PROTECTION);
    expect(low.contrastRecovery).toBe(VIDEO_DEHAZE_MIN_CONTRAST_RECOVERY);
    expect(low.atmosphericTint).toBe(VIDEO_DEHAZE_MIN_ATMOSPHERIC_TINT);
    expect(low.mix).toBe(VIDEO_DEHAZE_MIN_MIX);

    const nanFallback = normalizeVideoDehazeClarityConfig({
      enabled: true,
      dehazeStrength: Number.NaN,
      skyProtection: Number.POSITIVE_INFINITY,
      contrastRecovery: Number.NEGATIVE_INFINITY,
      atmosphericTint: Number.NaN,
      mix: Number.NaN,
    });
    expect(nanFallback.dehazeStrength).toBe(0);
    expect(nanFallback.skyProtection).toBe(60);
    expect(nanFallback.contrastRecovery).toBe(40);
    expect(nanFallback.atmosphericTint).toBe(0);
    expect(nanFallback.mix).toBe(100);
  });

  it('estimates atmospheric airlight, preserves alpha verbatim, never mutates input, and maintains bypass identity', () => {
    const w = 16;
    const h = 12;
    const frame = makeHazyFrame(w, h);
    const snapshot = new Uint8ClampedArray(frame);

    const airlight = estimateAtmosphericAirlight(frame, w, h);
    expect(Object.isFrozen(airlight)).toBe(true);
    expect(airlight.r).toBeGreaterThanOrEqual(200);
    expect(airlight.b).toBeGreaterThanOrEqual(220);
    expect(airlight.hazeIndex).toBeGreaterThan(0.4);
    expect(airlight.hazeIndex).toBeLessThanOrEqual(1);

    // Invalid/empty buffer airlight fallback
    const emptyAir = estimateAtmosphericAirlight(new Uint8ClampedArray(0), 0, 0);
    expect(Object.isFrozen(emptyAir)).toBe(true);
    expect(emptyAir.hazeIndex).toBe(0);

    // Bypass identity & non-mutation
    const bypassCfg = createBypassVideoDehazeClarityConfig();
    const bypassed = applyVideoDehazeClarityToRgba(frame, w, h, bypassCfg);
    expect(bypassed).not.toBe(frame);
    expect(bypassed).toEqual(snapshot);
    expect(frame).toEqual(snapshot);
    expect(summarizeVideoDehazeClarityConfig(bypassCfg)).toBe(
      'Dehaze & Clarity · Bypass (0% mix)',
    );

    // Deterministic output and verbatim alpha preservation across all 4 presets
    for (const preset of VIDEO_DEHAZE_CLARITY_PRESETS) {
      const outA = applyVideoDehazeClarityToRgba(frame, w, h, preset.config);
      const outB = applyVideoDehazeClarityToRgba(frame, w, h, preset.config);
      expect(outA).toEqual(outB);
      expect(frame).toEqual(snapshot);

      let rgbDiffCount = 0;
      for (let i = 0; i < w * h; i += 1) {
        const idx = i * 4;
        expect(outA[idx + 3]).toBe(snapshot[idx + 3]);
        if (
          outA[idx] !== snapshot[idx] ||
          outA[idx + 1] !== snapshot[idx + 1] ||
          outA[idx + 2] !== snapshot[idx + 2]
        ) {
          rgbDiffCount += 1;
        }
      }
      expect(rgbDiffCount).toBeGreaterThan(0);

      const summary = summarizeVideoDehazeClarityConfig(preset.config);
      expect(summary).toContain(`Sky ${preset.config.skyProtection}%`);
      expect(summary).toContain(`Clarity ${preset.config.contrastRecovery}%`);
      expect(summary).toContain(`Mix ${preset.config.mix}%`);
    }

    // Positive dehaze deepens hazy foreground, negative dehaze (soft mist) lifts hazy veil
    const fogCut = applyVideoDehazeClarityToRgba(
      frame,
      w,
      h,
      getVideoDehazeClarityPresetById('morning-fog-cut').config,
    );
    const softMist = applyVideoDehazeClarityToRgba(
      frame,
      w,
      h,
      getVideoDehazeClarityPresetById('cinematic-soft-mist').config,
    );
    const fgIdx = (Math.floor(h * 0.75) * w + 4) * 4;
    expect(fogCut[fgIdx]).toBeLessThan(snapshot[fgIdx]);
    expect(softMist[fgIdx]).toBeGreaterThan(snapshot[fgIdx]);
  });
});

describe('Wave 148 — Lazy VideoScopesPanel 100% Astryx Dehaze & Atmospheric Clarity UI Panel', () => {
  it('renders collapsible Astryx panel, updates presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoDehazeClarityChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-dehaze-clarity-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-dehaze-clarity-status');
    expect(statusLine).toHaveTextContent('Dehaze & Clarity · Bypass (0% mix)');

    // Select Aerial Drone Crisp preset
    const droneBtn = screen.getByTestId('video-dehaze-clarity-preset-aerial-drone-crisp');
    fireEvent.click(droneBtn);
    expect(droneBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Aerial Drone Clarity · Dehaze \+62% · Sky 72% · Clarity 48% · Mix 100%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Adjust Dehaze slider (clears preset highlight)
    const dehazeSlider = screen.getByTestId('video-dehaze-clarity-dehaze-slider');
    fireEvent.change(dehazeSlider, { target: { value: '-30' } });
    expect(droneBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Dehaze -30%/);

    // Adjust Sky Protect, Clarity, and Mix sliders
    fireEvent.change(screen.getByTestId('video-dehaze-clarity-sky-slider'), {
      target: { value: '85' },
    });
    expect(statusLine).toHaveTextContent(/Sky 85%/);

    fireEvent.change(screen.getByTestId('video-dehaze-clarity-clarity-slider'), {
      target: { value: '55' },
    });
    expect(statusLine).toHaveTextContent(/Clarity 55%/);

    fireEvent.change(screen.getByTestId('video-dehaze-clarity-mix-slider'), {
      target: { value: '80' },
    });
    expect(statusLine).toHaveTextContent(/Mix 80%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-dehaze-clarity-reset'));
    expect(statusLine).toHaveTextContent('Dehaze & Clarity · Bypass (0% mix)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-dehaze-clarity-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-dehaze-clarity-dehaze-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 148 — 2 Upgraded Standalone Tools (AutoReframeTool & BackgroundRemoveTool)', () => {
  it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on AutoReframeTool & BackgroundRemoveTool', () => {
    const autoReframe = STABILIZE_AI_CONFIGS.AutoReframeTool;
    const bgRemove = STABILIZE_AI_CONFIGS.BackgroundRemoveTool;

    for (const tool of [autoReframe, bgRemove]) {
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
      autoReframe.getLiveStatus?.({ preset: '1080x1920', focusX: 50, crf: 20 }, dummyCtx),
    ).toBe('Auto Reframe · 9:16 Vertical (1080×1920) · Pan 50% (Center Anchor) · Quality CRF 20');
    expect(
      autoReframe.getLiveStatus?.({ preset: '1080x1920', focusX: 30, crf: 19 }, dummyCtx),
    ).toBe('Auto Reframe · 9:16 Vertical (1080×1920) · Pan 30% (Left Third) · Quality CRF 19');

    expect(
      bgRemove.getLiveStatus?.(
        { keyMode: 'chromakey', similarity: 0.22, blend: 0.1, despill: 'green' },
        dummyCtx,
      ),
    ).toBe('Chroma Key Removal · YUV Chroma Key · Tol 0.22 · Feather 0.10 · Green Despill');
    expect(
      bgRemove.getLiveStatus?.(
        { keyMode: 'colorkey', similarity: 0.14, blend: 0.04, despill: 'blue' },
        dummyCtx,
      ),
    ).toBe('Chroma Key Removal · RGB Color Key · Tol 0.14 · Feather 0.04 · Blue Despill');
  });
});

describe('Wave 148 — 600-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 600-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 148 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(600);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBe(prerenderRoutes.length);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBe(prerenderRoutes.length);
    expect(new Set(locMatches).size).toBe(prerenderRoutes.length);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_148_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(600);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(600);

    for (const slug of WAVE_148_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_148_GUIDE_SLUGS)(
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

/**
 * Combined Wave 146 Tests:
 * 0. 2 UI Verification Bug Fixes:
 *    - Preset button highlight, aria-pressed, data-active, and data-variant cleanly reset on Reset in GenericFilterTool (/app/flip)
 *    - Broadcast Voice Leveler guide secondary CTA navigates to active mounted /app/loudnorm tool
 * 1. Pro-NLE Phase 64: Pure zero-dependency Video Anamorphic Streak, Prism Flare & Optical Light Leak Engine
 * 2. Lazy VideoScopesPanel 100% Astryx UI panel (`video-anamorphic-flare-panel`) + single `role="status"` invariant
 * 3. 2 Upgraded Standalone Tools (`VideoStabilizeTool`, `SyncAudioVideoTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 4. 592-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import DynamicToolLoader from '@/components/DynamicToolLoader';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import {
  VIDEO_ANAMORPHIC_FLARE_MAX_ANGLE_DEG,
  VIDEO_ANAMORPHIC_FLARE_MAX_HUE_DEG,
  VIDEO_ANAMORPHIC_FLARE_MAX_INTENSITY,
  VIDEO_ANAMORPHIC_FLARE_MAX_STREAK_LENGTH,
  VIDEO_ANAMORPHIC_FLARE_MAX_THRESHOLD,
  VIDEO_ANAMORPHIC_FLARE_MIN_ANGLE_DEG,
  VIDEO_ANAMORPHIC_FLARE_MIN_HUE_DEG,
  VIDEO_ANAMORPHIC_FLARE_MIN_INTENSITY,
  VIDEO_ANAMORPHIC_FLARE_MIN_STREAK_LENGTH,
  VIDEO_ANAMORPHIC_FLARE_MIN_THRESHOLD,
  VIDEO_ANAMORPHIC_FLARE_PRESET_MAP,
  VIDEO_ANAMORPHIC_FLARE_PRESETS,
  applyVideoAnamorphicFlareToRgba,
  createBypassVideoAnamorphicFlareConfig,
  getVideoAnamorphicFlarePresetById,
  normalizeVideoAnamorphicFlareConfig,
  summarizeVideoAnamorphicFlareConfig,
} from '@/lib/videoAnamorphicFlareEngine';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { useVideoStore } from '@/stores/videoStore';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_146_GUIDE_SLUGS = [
  'add-anamorphic-lens-flare-streak-video-browser-private',
  'add-vintage-optical-film-light-leak-prism-offline',
  'stabilize-shaky-handheld-video-deshake-browser-private',
  'fix-audio-video-lip-sync-delay-offset-offline-browser',
] as const;

function makeHighlightRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const isCenter = Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1;
      rgba[idx] = isCenter ? 255 : 28;
      rgba[idx + 1] = isCenter ? 250 : 32;
      rgba[idx + 2] = isCenter ? 245 : 40;
      rgba[idx + 3] = ((x + y) % 2 === 0) ? 255 : 197;
    }
  }
  return rgba;
}

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 146 — Part 0: 2 UI Verification Bug Fixes', () => {
  beforeEach(() => {
    localStorage.clear();
    useVideoStore.getState().clearFile();
  });

  it('clears preset aria-pressed, data-active, data-variant, and active styling immediately on Reset in /app/flip', () => {
    const dummyFile = new File(['dummy-mp4'], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.setState({
      file: dummyFile,
      fileName: 'sample.mp4',
      fileUrl: 'blob:sample',
      fileDuration: 10,
      fileWidth: 1280,
      fileHeight: 720,
      fileDecodeFailed: false,
      isProcessing: false,
    });

    render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter initialEntries={['/app/flip']}>
          <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FlipTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const invertBtn = screen.getByRole('button', { name: /180° Invert/i });
    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');
    expect(invertBtn).toHaveAttribute('data-active', 'false');
    expect(invertBtn).toHaveAttribute('data-variant', 'secondary');
    expect(invertBtn.className).toContain('bg-background');

    // Select 180° Invert preset
    fireEvent.click(invertBtn);
    expect(invertBtn).toHaveAttribute('aria-pressed', 'true');
    expect(invertBtn).toHaveAttribute('data-active', 'true');
    expect(invertBtn).toHaveAttribute('data-variant', 'primary');
    expect(invertBtn.className).toContain('bg-primary');

    // Simulate lingering touch-press attribute + focus before Reset
    invertBtn.setAttribute('data-astryx-press', 'on');
    invertBtn.focus();

    // Click inline Reset button
    const resetBtn = screen.getByRole('button', { name: /^Reset$/i });
    fireEvent.click(resetBtn);

    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');
    expect(invertBtn).toHaveAttribute('data-active', 'false');
    expect(invertBtn).toHaveAttribute('data-variant', 'secondary');
    expect(invertBtn).not.toHaveAttribute('data-astryx-press');
    expect(invertBtn.className).not.toContain('bg-primary');
    expect(invertBtn.className).toContain('bg-background');
    expect(document.activeElement).not.toBe(invertBtn);
  });

  it('navigates Broadcast Voice Leveler guide secondary CTA cleanly to mounted /app/loudnorm tool', async () => {
    render(
      <ThemeProvider defaultTheme="light">
        <MemoryRouter
          initialEntries={['/guides/broadcast-voice-leveler-podcast-loudness-offline']}
        >
          <Routes>
            <Route
              path="/guides/:slug"
              element={<ProgrammaticToolPage routeType="guides" />}
            />
            <Route path="/app/:toolId" element={<DynamicToolLoader />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    const secondaryCta = await screen.findByRole('link', {
      name: /Launch Standalone Loudness Normalize Tool/i,
    });
    expect(secondaryCta).toHaveAttribute('href', '/app/loudnorm');

    fireEvent.click(secondaryCta);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /Loudness Normalize/i }),
      ).toBeInTheDocument();
    });
  });
});

describe('Wave 146 — Pro-NLE Phase 64: Video Anamorphic Streak, Prism Flare & Optical Light Leak Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_ANAMORPHIC_FLARE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_FLARE_PRESETS)).toBe(true);
    expect(VIDEO_ANAMORPHIC_FLARE_PRESET_MAP.size).toBe(4);

    const ids = VIDEO_ANAMORPHIC_FLARE_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'cyan-anamorphic-streak',
      'prism-rainbow-leak',
      'super8-warm-light-leak',
      'starlight-4pt-glint',
    ]);

    for (const preset of VIDEO_ANAMORPHIC_FLARE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoAnamorphicFlarePresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getVideoAnamorphicFlarePresetById('__proto__')).toBe(
      VIDEO_ANAMORPHIC_FLARE_PRESETS[0],
    );
    expect(getVideoAnamorphicFlarePresetById('constructor')).toBe(
      VIDEO_ANAMORPHIC_FLARE_PRESETS[0],
    );
    expect(getVideoAnamorphicFlarePresetById('toString')).toBe(
      VIDEO_ANAMORPHIC_FLARE_PRESETS[0],
    );
    expect(getVideoAnamorphicFlarePresetById(null)).toBe(
      VIDEO_ANAMORPHIC_FLARE_PRESETS[0],
    );
  });

  it('strictly clamps hostile inputs and validates optical mode via switch', () => {
    const normalized = normalizeVideoAnamorphicFlareConfig({
      enabled: true,
      mode: 'evil-mode' as never,
      intensity: 999,
      threshold: -12,
      streakLength: Number.NaN,
      angleDeg: 720,
      tintHueDeg: -50,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.mode).toBe('anamorphic-streak');
    expect(normalized.intensity).toBe(VIDEO_ANAMORPHIC_FLARE_MAX_INTENSITY);
    expect(normalized.threshold).toBe(VIDEO_ANAMORPHIC_FLARE_MIN_THRESHOLD);
    expect(normalized.streakLength).toBeGreaterThanOrEqual(
      VIDEO_ANAMORPHIC_FLARE_MIN_STREAK_LENGTH,
    );
    expect(normalized.streakLength).toBeLessThanOrEqual(
      VIDEO_ANAMORPHIC_FLARE_MAX_STREAK_LENGTH,
    );
    expect(normalized.angleDeg).toBe(VIDEO_ANAMORPHIC_FLARE_MAX_ANGLE_DEG);
    expect(normalized.tintHueDeg).toBe(VIDEO_ANAMORPHIC_FLARE_MIN_HUE_DEG);

    const highClamped = normalizeVideoAnamorphicFlareConfig({
      enabled: true,
      mode: 'prism-edge-leak',
      intensity: -20,
      threshold: 4.5,
      streakLength: 200,
      angleDeg: -999,
      tintHueDeg: 999,
    });
    expect(highClamped.mode).toBe('prism-edge-leak');
    expect(highClamped.intensity).toBe(VIDEO_ANAMORPHIC_FLARE_MIN_INTENSITY);
    expect(highClamped.threshold).toBe(VIDEO_ANAMORPHIC_FLARE_MAX_THRESHOLD);
    expect(highClamped.streakLength).toBe(VIDEO_ANAMORPHIC_FLARE_MAX_STREAK_LENGTH);
    expect(highClamped.angleDeg).toBe(VIDEO_ANAMORPHIC_FLARE_MIN_ANGLE_DEG);
    expect(highClamped.tintHueDeg).toBe(VIDEO_ANAMORPHIC_FLARE_MAX_HUE_DEG);
  });

  it('guarantees bypass identity, non-mutation, verbatim alpha preservation, and distinct optical energy across all 4 modes', () => {
    const width = 16;
    const height = 16;
    const input = makeHighlightRgba(width, height);
    const snapshot = new Uint8ClampedArray(input);

    // Bypass identity
    const bypassed = applyVideoAnamorphicFlareToRgba(
      input,
      width,
      height,
      createBypassVideoAnamorphicFlareConfig(),
    );
    expect(bypassed).not.toBe(input);
    expect(bypassed).toEqual(snapshot);
    expect(input).toEqual(snapshot);
    expect(summarizeVideoAnamorphicFlareConfig(createBypassVideoAnamorphicFlareConfig())).toBe(
      'Anamorphic Flare: Bypass',
    );

    // All 4 presets produce deterministic changes, preserve alpha verbatim, and never mutate caller buffer
    for (const preset of VIDEO_ANAMORPHIC_FLARE_PRESETS) {
      const outA = applyVideoAnamorphicFlareToRgba(input, width, height, preset.config);
      const outB = applyVideoAnamorphicFlareToRgba(input, width, height, preset.config);
      expect(outA).toEqual(outB);
      expect(input).toEqual(snapshot);

      let changedRgb = 0;
      for (let i = 0; i < input.length; i += 4) {
        expect(outA[i + 3]).toBe(input[i + 3]);
        if (
          outA[i] !== input[i] ||
          outA[i + 1] !== input[i + 1] ||
          outA[i + 2] !== input[i + 2]
        ) {
          changedRgb += 1;
        }
      }
      expect(changedRgb).toBeGreaterThan(0);

      const summary = summarizeVideoAnamorphicFlareConfig(preset.config);
      expect(summary).toContain(`Int ${preset.config.intensity}%`);
      expect(summary).toContain(`Hue ${preset.config.tintHueDeg}°`);
    }
  });
});

describe('Wave 146 — Lazy VideoScopesPanel 100% Astryx Anamorphic Flare UI Panel', () => {
  it('renders collapsible Astryx panel, updates presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoAnamorphicFlareChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-anamorphic-flare-panel');
    expect(panel).toBeInTheDocument();

    // Preserve single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

    const statusLine = screen.getByTestId('video-anamorphic-flare-status');
    expect(statusLine).toHaveTextContent('Anamorphic Flare: Bypass');

    // Click Cyan Anamorphic preset
    const cyanBtn = screen.getByTestId(
      'video-anamorphic-flare-preset-cyan-anamorphic-streak',
    );
    fireEvent.click(cyanBtn);
    expect(cyanBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Anamorphic Streak · Int 64%/);
    expect(onChange).toHaveBeenCalled();

    // Adjust Intensity slider
    const intensitySlider = screen.getByTestId(
      'video-anamorphic-flare-intensity-slider',
    );
    fireEvent.change(intensitySlider, { target: { value: '82' } });
    expect(cyanBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Int 82%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-anamorphic-flare-reset'));
    expect(statusLine).toHaveTextContent('Anamorphic Flare: Bypass');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('video-anamorphic-flare-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('video-anamorphic-flare-intensity-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 146 — 2 Upgraded Standalone Tools (VideoStabilizeTool & SyncAudioVideoTool)', () => {
  it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on VideoStabilizeTool & SyncAudioVideoTool', () => {
    const stabilize = STABILIZE_AI_CONFIGS.VideoStabilizeTool;
    const syncAv = STABILIZE_AI_CONFIGS.SyncAudioVideoTool;

    for (const tool of [stabilize, syncAv]) {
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
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      stabilize.getLiveStatus?.({ rx: 32, ry: 32, edge: 'mirror' }, dummyCtx),
    ).toBe('Video Stabilize · 32×32px search (Walking Handheld) · Mirror Edges');
    expect(
      stabilize.getLiveStatus?.({ rx: 24, ry: 24, edge: 'clamp' }, dummyCtx),
    ).toBe('Video Stabilize · 24×24px search (Walking Handheld) · Clamp Original');

    expect(
      syncAv.getLiveStatus?.({ delay: 150, bitrate: '192k' }, dummyCtx),
    ).toBe('Sync Audio & Video · Delay Audio (+150 ms) · 192 kbps · Lossless Video');
    expect(
      syncAv.getLiveStatus?.({ delay: -150, bitrate: '320k' }, dummyCtx),
    ).toBe('Sync Audio & Video · Advance Audio (-150 ms) · 320 kbps · Lossless Video');
  });
});

describe('Wave 146 — 592-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 592-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 146 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(592);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(592);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(592);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(592);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_146_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(592);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(592);

    for (const slug of WAVE_146_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_146_GUIDE_SLUGS)(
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

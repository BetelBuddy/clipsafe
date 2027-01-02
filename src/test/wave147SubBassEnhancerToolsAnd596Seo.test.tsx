/**
 * Combined Wave 147 Tests:
 * 1. Pro-NLE Phase 65: Pure zero-dependency Audio Sub-Bass Harmonics, Bass Enhancer & Low-End Tightener Engine
 * 2. Lazy AudioMixerPanel 100% Astryx UI panel (`audio-sub-bass-enhancer-panel`) + single `role="status"` invariant
 * 3. 2 Upgraded Standalone Tools (`AutoRotateFixTool`, `AutoEnhanceTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 4. 596-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import {
  AUDIO_SUB_BASS_ENHANCER_PRESET_MAP,
  AUDIO_SUB_BASS_ENHANCER_PRESETS,
  AUDIO_SUB_BASS_MAX_CEILING_LINEAR,
  AUDIO_SUB_BASS_MAX_CUTOFF_HZ,
  AUDIO_SUB_BASS_MAX_GAIN_DB,
  AUDIO_SUB_BASS_MAX_HARMONICS,
  AUDIO_SUB_BASS_MAX_MIX,
  AUDIO_SUB_BASS_MAX_MONO_LOW_PCT,
  AUDIO_SUB_BASS_MAX_RUMBLE_HP_HZ,
  AUDIO_SUB_BASS_MIN_CEILING_LINEAR,
  AUDIO_SUB_BASS_MIN_CUTOFF_HZ,
  AUDIO_SUB_BASS_MIN_GAIN_DB,
  AUDIO_SUB_BASS_MIN_HARMONICS,
  AUDIO_SUB_BASS_MIN_MIX,
  AUDIO_SUB_BASS_MIN_MONO_LOW_PCT,
  AUDIO_SUB_BASS_MIN_RUMBLE_HP_HZ,
  createBypassAudioSubBassEnhancerConfig,
  getAudioSubBassEnhancerPresetById,
  normalizeAudioSubBassEnhancerConfig,
  processAudioSubBassEnhancerBuffer,
  processAudioSubBassEnhancerStereo,
  summarizeAudioSubBassEnhancerConfig,
} from '@/lib/audioSubBassEnhancerEngine';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_147_GUIDE_SLUGS = [
  'boost-sub-bass-harmonics-laptop-speakers-audio-browser-private',
  'tighten-muddy-low-end-mono-sub-bass-podcast-mixing-offline',
  'fix-sideways-upside-down-phone-video-orientation-browser-private',
  'auto-enhance-video-clarity-contrast-denoise-offline-browser',
] as const;

function makeSubBassTone(sampleRate: number, length: number, freqHz: number, amp = 0.45): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 147 — Pro-NLE Phase 65: Audio Sub-Bass Harmonics, Bass Enhancer & Low-End Tightener Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_SUB_BASS_ENHANCER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_SUB_BASS_ENHANCER_PRESETS)).toBe(true);
    expect(AUDIO_SUB_BASS_ENHANCER_PRESET_MAP.size).toBe(4);

    const ids = AUDIO_SUB_BASS_ENHANCER_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'laptop-speaker-bass',
      'tight-club-sub',
      'podcast-chest-warmth',
      'cinema-lfe-rumble',
    ]);

    for (const preset of AUDIO_SUB_BASS_ENHANCER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioSubBassEnhancerPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getAudioSubBassEnhancerPresetById('__proto__')).toBe(
      AUDIO_SUB_BASS_ENHANCER_PRESETS[0],
    );
    expect(getAudioSubBassEnhancerPresetById('constructor')).toBe(
      AUDIO_SUB_BASS_ENHANCER_PRESETS[0],
    );
    expect(getAudioSubBassEnhancerPresetById('toString')).toBe(
      AUDIO_SUB_BASS_ENHANCER_PRESETS[0],
    );
    expect(getAudioSubBassEnhancerPresetById(null)).toBe(AUDIO_SUB_BASS_ENHANCER_PRESETS[0]);
  });

  it('strictly clamps hostile inputs and validates mode via switch', () => {
    const high = normalizeAudioSubBassEnhancerConfig({
      enabled: true,
      mode: 'evil-mode' as never,
      cutoffHz: 9999,
      harmonics: 500,
      bassGainDb: 99,
      rumbleHpHz: 500,
      monoLowPercent: 250,
      mix: 400,
      ceilingLinear: 5.0,
    });

    expect(Object.isFrozen(high)).toBe(true);
    expect(high.mode).toBe('psychoacoustic-harmonics');
    expect(high.cutoffHz).toBe(AUDIO_SUB_BASS_MAX_CUTOFF_HZ);
    expect(high.harmonics).toBe(AUDIO_SUB_BASS_MAX_HARMONICS);
    expect(high.bassGainDb).toBe(AUDIO_SUB_BASS_MAX_GAIN_DB);
    expect(high.rumbleHpHz).toBe(AUDIO_SUB_BASS_MAX_RUMBLE_HP_HZ);
    expect(high.monoLowPercent).toBe(AUDIO_SUB_BASS_MAX_MONO_LOW_PCT);
    expect(high.mix).toBe(AUDIO_SUB_BASS_MAX_MIX);
    expect(high.ceilingLinear).toBe(AUDIO_SUB_BASS_MAX_CEILING_LINEAR);

    const low = normalizeAudioSubBassEnhancerConfig({
      enabled: true,
      mode: 'cinema-lfe-warmth',
      cutoffHz: -10,
      harmonics: -20,
      bassGainDb: -50,
      rumbleHpHz: 1,
      monoLowPercent: -15,
      mix: -5,
      ceilingLinear: 0.1,
    });

    expect(low.mode).toBe('cinema-lfe-warmth');
    expect(low.cutoffHz).toBe(AUDIO_SUB_BASS_MIN_CUTOFF_HZ);
    expect(low.harmonics).toBe(AUDIO_SUB_BASS_MIN_HARMONICS);
    expect(low.bassGainDb).toBe(AUDIO_SUB_BASS_MIN_GAIN_DB);
    expect(low.rumbleHpHz).toBe(AUDIO_SUB_BASS_MIN_RUMBLE_HP_HZ);
    expect(low.monoLowPercent).toBe(AUDIO_SUB_BASS_MIN_MONO_LOW_PCT);
    expect(low.mix).toBe(AUDIO_SUB_BASS_MIN_MIX);
    expect(low.ceilingLinear).toBe(AUDIO_SUB_BASS_MIN_CEILING_LINEAR);
  });

  it('handles empty buffers, NaN/Infinity samples, bypass identity, non-mutation, and Float32 ceiling <= 0.99', () => {
    const emptyRes = processAudioSubBassEnhancerBuffer(new Float32Array(0), 48000);
    expect(emptyRes.output.length).toBe(0);
    expect(emptyRes.analysis.statusText).toContain('Empty buffer');

    const emptyStereo = processAudioSubBassEnhancerStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
    );
    expect(emptyStereo.left.length).toBe(0);
    expect(emptyStereo.right.length).toBe(0);

    // Bypass identity & non-mutation
    const input = makeSubBassTone(48000, 1024, 65, 0.4);
    const snapshot = new Float32Array(input);
    const bypassCfg = createBypassAudioSubBassEnhancerConfig();
    const bypassed = processAudioSubBassEnhancerBuffer(input, 48000, bypassCfg);
    expect(bypassed.output).not.toBe(input);
    expect(bypassed.output).toEqual(snapshot);
    expect(input).toEqual(snapshot);
    expect(summarizeAudioSubBassEnhancerConfig(bypassCfg)).toBe(
      'Sub-Bass Enhancer · Bypass (0% mix)',
    );

    // Hostile NaN/Infinity + hot signal clamping <= 0.99
    const hostile = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, -Infinity, 4.5, -4.5, 0.9]);
    const hostileRes = processAudioSubBassEnhancerBuffer(
      hostile,
      48000,
      getAudioSubBassEnhancerPresetById('cinema-lfe-rumble').config,
    );
    for (let i = 0; i < hostileRes.output.length; i += 1) {
      expect(Number.isFinite(hostileRes.output[i])).toBe(true);
      expect(Math.abs(hostileRes.output[i])).toBeLessThanOrEqual(0.99);
    }
    expect(hostileRes.analysis.peakAfter).toBeLessThanOrEqual(0.99);
  });

  it('produces deterministic harmonic energy across all 4 presets and tightens out-of-phase stereo low-end to mono', () => {
    const sr = 48000;
    const len = 4800;
    const monoTone = makeSubBassTone(sr, len, 60, 0.35);

    for (const preset of AUDIO_SUB_BASS_ENHANCER_PRESETS) {
      const resA = processAudioSubBassEnhancerBuffer(monoTone, sr, preset.config);
      const resB = processAudioSubBassEnhancerBuffer(monoTone, sr, preset.config);
      expect(resA.output).toEqual(resB.output);
      expect(resA.analysis).toEqual(resB.analysis);
      expect(resA.analysis.harmonicEnergyAddedPct).toBeGreaterThan(0);
      expect(resA.analysis.peakAfter).toBeLessThanOrEqual(0.99);

      const summary = summarizeAudioSubBassEnhancerConfig(preset.config);
      expect(summary).toContain(`${preset.config.cutoffHz} Hz`);
      expect(summary).toContain(`Harm ${preset.config.harmonics}%`);
    }

    // Stereo out-of-phase low-end folding (monoLowPercent = 100%)
    const left = makeSubBassTone(sr, len, 55, 0.4);
    const right = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      // Opposite-phase sub-bass + correlated mid tone
      right[i] = -0.3 * Math.sin((2 * Math.PI * 55 * i) / sr) + 0.25 * Math.sin((2 * Math.PI * 600 * i) / sr);
      left[i] += 0.25 * Math.sin((2 * Math.PI * 600 * i) / sr);
    }
    const tightRes = processAudioSubBassEnhancerStereo(
      left,
      right,
      sr,
      getAudioSubBassEnhancerPresetById('tight-club-sub').config,
    );
    expect(tightRes.analysis.monoLowPhaseCorrelation).toBeGreaterThan(0.95);
    expect(tightRes.analysis.peakAfter).toBeLessThanOrEqual(0.99);
  });
});

describe('Wave 147 — Lazy AudioMixerPanel 100% Astryx Sub-Bass Enhancer UI Panel', () => {
  it('renders collapsible Astryx panel, updates presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioSubBassEnhancerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-sub-bass-enhancer-panel');
    expect(panel).toBeInTheDocument();

    // Preserve single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-sub-bass-enhancer-status');
    expect(statusLine).toHaveTextContent('Sub-Bass Enhancer · Bypass (0% mix)');

    // Select Laptop Speaker Bass preset
    const laptopBtn = screen.getByTestId(
      'audio-sub-bass-enhancer-preset-laptop-speaker-bass',
    );
    fireEvent.click(laptopBtn);
    expect(laptopBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Psychoacoustic Harmonics · 120 Hz · Harm 68%/);
    expect(onChange).toHaveBeenCalled();

    // Adjust Harmonics slider
    const harmonicsSlider = screen.getByTestId(
      'audio-sub-bass-enhancer-harmonics-slider',
    );
    fireEvent.change(harmonicsSlider, { target: { value: '84' } });
    expect(laptopBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Harm 84%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-sub-bass-enhancer-reset'));
    expect(statusLine).toHaveTextContent('Sub-Bass Enhancer · Bypass (0% mix)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-sub-bass-enhancer-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-sub-bass-enhancer-cutoff-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 147 — 2 Upgraded Standalone Tools (AutoRotateFixTool & AutoEnhanceTool)', () => {
  it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on AutoRotateFixTool & AutoEnhanceTool', () => {
    const autoRotate = STABILIZE_AI_CONFIGS.AutoRotateFixTool;
    const autoEnhance = STABILIZE_AI_CONFIGS.AutoEnhanceTool;

    for (const tool of [autoRotate, autoEnhance]) {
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
      duration: 15,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      autoRotate.getLiveStatus?.({ mode: 'cw90', crf: 20 }, dummyCtx),
    ).toBe('Orientation Fix · 90° Clockwise · Quality CRF 20');
    expect(
      autoRotate.getLiveStatus?.({ mode: '180', crf: 18 }, dummyCtx),
    ).toBe('Orientation Fix · 180° Upright · Quality CRF 18');

    expect(
      autoEnhance.getLiveStatus?.({ strength: 0.6, denoise: true, sharpen: true }, dummyCtx),
    ).toBe('Auto Enhance · 0.6× (Balanced Clarity) · Denoise On · Sharpen On');
    expect(
      autoEnhance.getLiveStatus?.({ strength: 1.3, denoise: false, sharpen: true }, dummyCtx),
    ).toBe('Auto Enhance · 1.3× (High Impact) · Denoise Off · Sharpen On');
  });
});

describe('Wave 147 — 596-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 596-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 147 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(596);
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

    for (const slug of WAVE_147_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(596);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(596);

    for (const slug of WAVE_147_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_147_GUIDE_SLUGS)(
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

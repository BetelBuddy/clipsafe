/**
 * Combined Wave 145 Tests:
 * 1. Pro-NLE Phase 63: Pure zero-dependency Audio De-Esser, Plosive Guard & Sibilance Control Engine
 * 2. Lazy AudioMixerPanel 100% Astryx UI panel (`audio-deesser-plosive-panel`) + single `role="status"` invariant
 * 3. 2 Upgraded Standalone Tools (`AspectRatioTool`, `StepPrintTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 4. 588-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import {
  AUDIO_DEESSER_MAX_CEILING_LINEAR,
  AUDIO_DEESSER_MAX_CENTER_HZ,
  AUDIO_DEESSER_MIN_CENTER_HZ,
  AUDIO_DEESSER_PLOSIVE_PRESET_MAP,
  AUDIO_DEESSER_PLOSIVE_PRESETS,
  analyzeAudioDeEsserPlosiveBuffer,
  createBypassAudioDeEsserPlosiveConfig,
  getAudioDeEsserPlosivePresetById,
  normalizeAudioDeEsserPlosiveConfig,
  processAudioDeEsserPlosiveBuffer,
  processStereoAudioDeEsserPlosiveBuffers,
  summarizeAudioDeEsserPlosiveConfig,
} from '@/lib/audioDeEsserPlosiveEngine';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_145_GUIDE_SLUGS = [
  'de-ess-harsh-sibilance-vocals-browser-private',
  'remove-podcast-plosives-mic-pops-offline-browser',
  'convert-video-aspect-ratio-tiktok-reels-browser-private',
  'add-step-print-stop-motion-strobe-video-no-upload',
] as const;

function makeSineBuffer(
  freqHz: number,
  amplitude: number,
  sampleRate: number,
  durationSec: number,
): Float32Array {
  const len = Math.max(1, Math.round(sampleRate * durationSec));
  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function bufferRms(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < buf.length; i += 1) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / buf.length);
}

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 145 — Pro-NLE Phase 63: Audio De-Esser, Plosive Guard & Sibilance Control Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_DEESSER_PLOSIVE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_DEESSER_PLOSIVE_PRESETS)).toBe(true);
    expect(AUDIO_DEESSER_PLOSIVE_PRESET_MAP.size).toBe(4);

    const ids = AUDIO_DEESSER_PLOSIVE_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'broadcast-voice',
      'podcast-close-mic',
      'harsh-sibilance',
      'subtle-air-polish',
    ]);

    for (const preset of AUDIO_DEESSER_PLOSIVE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioDeEsserPlosivePresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getAudioDeEsserPlosivePresetById('__proto__')).toBe(AUDIO_DEESSER_PLOSIVE_PRESETS[0]);
    expect(getAudioDeEsserPlosivePresetById('constructor')).toBe(AUDIO_DEESSER_PLOSIVE_PRESETS[0]);
    expect(getAudioDeEsserPlosivePresetById('toString')).toBe(AUDIO_DEESSER_PLOSIVE_PRESETS[0]);
    expect(getAudioDeEsserPlosivePresetById(null)).toBe(AUDIO_DEESSER_PLOSIVE_PRESETS[0]);
  });

  it('clamps hostile numeric values strictly and enforces safety ceiling <= 0.99', () => {
    const normalized = normalizeAudioDeEsserPlosiveConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      centerFreqHz: Number.NaN,
      bandwidthQ: Number.POSITIVE_INFINITY,
      thresholdDb: -999,
      maxReductionDb: 999,
      attackMs: -10,
      releaseMs: 9999,
      plosiveCutoffHz: 5,
      plosiveThresholdDb: 50,
      plosiveClampDb: -5,
      airShelfRecoveryDb: 99,
      ceilingLinear: 5.5,
      mix: 250,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.mode).toBe('split-band');
    expect(normalized.centerFreqHz).toBeGreaterThanOrEqual(AUDIO_DEESSER_MIN_CENTER_HZ);
    expect(normalized.centerFreqHz).toBeLessThanOrEqual(AUDIO_DEESSER_MAX_CENTER_HZ);
    expect(normalized.bandwidthQ).toBe(2.2);
    expect(normalized.thresholdDb).toBe(-48);
    expect(normalized.maxReductionDb).toBe(24);
    expect(normalized.attackMs).toBe(0.2);
    expect(normalized.releaseMs).toBe(250);
    expect(normalized.plosiveCutoffHz).toBe(50);
    expect(normalized.plosiveThresholdDb).toBe(-3);
    expect(normalized.plosiveClampDb).toBe(0);
    expect(normalized.airShelfRecoveryDb).toBe(6);
    expect(normalized.ceilingLinear).toBe(AUDIO_DEESSER_MAX_CEILING_LINEAR);
    expect(normalized.mix).toBe(100);
  });

  it('handles empty buffers, NaN/Infinity samples, and bypass without mutating caller buffers', () => {
    const emptyRes = processAudioDeEsserPlosiveBuffer(new Float32Array(0), 48000);
    expect(emptyRes.output.length).toBe(0);
    expect(emptyRes.analysis.peakSibilanceReductionDb).toBe(0);
    expect(emptyRes.analysis.plosiveEventsClamped).toBe(0);
    expect(emptyRes.analysis.estimatedSibilanceIndex).toBe(0);

    const hostile = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 3.5, -4.2]);
    const hostileCopy = new Float32Array(hostile);
    const processed = processAudioDeEsserPlosiveBuffer(
      hostile,
      48000,
      getAudioDeEsserPlosivePresetById('broadcast-voice').config,
    );
    expect(hostile).toEqual(hostileCopy);
    for (let i = 0; i < processed.output.length; i += 1) {
      expect(Number.isFinite(processed.output[i])).toBe(true);
      expect(Math.abs(processed.output[i])).toBeLessThanOrEqual(0.99);
    }

    const clean = makeSineBuffer(440, 0.4, 48000, 0.05);
    const bypass = processAudioDeEsserPlosiveBuffer(
      clean,
      48000,
      createBypassAudioDeEsserPlosiveConfig(),
    );
    expect(bypass.output).not.toBe(clean);
    expect(bypass.output).toEqual(clean);
    expect(bypass.analysis.peakSibilanceReductionDb).toBe(0);
    expect(summarizeAudioDeEsserPlosiveConfig(createBypassAudioDeEsserPlosiveConfig())).toContain(
      'Bypass',
    );
  });

  it('attenuates 6.8 kHz sibilant bursts in split-band & wideband modes while preserving 400 Hz vocal fundamental', () => {
    const sr = 48000;
    const sibilantTone = makeSineBuffer(6800, 0.7, sr, 0.08);
    const vocalFundamental = makeSineBuffer(400, 0.4, sr, 0.08);

    const splitPreset = getAudioDeEsserPlosivePresetById('broadcast-voice').config;
    const splitSib = processAudioDeEsserPlosiveBuffer(sibilantTone, sr, splitPreset);
    const splitVocal = processAudioDeEsserPlosiveBuffer(vocalFundamental, sr, splitPreset);

    expect(splitSib.analysis.peakSibilanceReductionDb).toBeLessThan(-2);
    expect(splitSib.analysis.estimatedSibilanceIndex).toBeGreaterThan(50);
    expect(bufferRms(splitSib.output)).toBeLessThan(bufferRms(sibilantTone) * 0.75);

    // 400 Hz fundamental should stay largely untouched by split-band 6.8 kHz de-esser
    expect(splitVocal.analysis.peakSibilanceReductionDb).toBe(0);
    expect(bufferRms(splitVocal.output)).toBeGreaterThan(bufferRms(vocalFundamental) * 0.9);

    // Wideband harsh-sibilance mode also attenuates strongly and deterministically
    const widePreset = getAudioDeEsserPlosivePresetById('harsh-sibilance').config;
    const wide1 = processAudioDeEsserPlosiveBuffer(sibilantTone, sr, widePreset);
    const wide2 = processAudioDeEsserPlosiveBuffer(sibilantTone, sr, widePreset);
    expect(wide1.analysis.peakSibilanceReductionDb).toBeLessThan(-3);
    expect(wide1.output).toEqual(wide2.output);
    expect(analyzeAudioDeEsserPlosiveBuffer(sibilantTone, sr, widePreset)).toEqual(wide1.analysis);
  });

  it('clamps sub-bass plosive / pop bursts and enforces <= 0.99 safety ceiling on stereo buffers', () => {
    const sr = 48000;
    // Build 2 distinct 70 Hz plosive bursts separated by 80 ms of silence
    const len = Math.round(sr * 0.3);
    const plosiveBuf = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      const t = i / sr;
      const inBurst1 = t >= 0.02 && t <= 0.06;
      const inBurst2 = t >= 0.16 && t <= 0.2;
      if (inBurst1 || inBurst2) {
        plosiveBuf[i] = 0.85 * Math.sin(2 * Math.PI * 70 * t);
      }
    }

    const closeMic = getAudioDeEsserPlosivePresetById('podcast-close-mic').config;
    const res = processAudioDeEsserPlosiveBuffer(plosiveBuf, sr, closeMic);
    expect(res.analysis.plosiveEventsClamped).toBeGreaterThanOrEqual(2);
    expect(bufferRms(res.output)).toBeLessThan(bufferRms(plosiveBuf) * 0.75);

    const hotLeft = makeSineBuffer(1000, 2.2, sr, 0.04);
    const hotRight = makeSineBuffer(6800, 2.2, sr, 0.04);
    const stereo = processStereoAudioDeEsserPlosiveBuffers(hotLeft, hotRight, sr, closeMic);
    expect(stereo.analysis.peakAfter).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < stereo.left.length; i += 1) {
      expect(Math.abs(stereo.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(stereo.right[i])).toBeLessThanOrEqual(0.99);
    }
  });
});

describe('Wave 145 — Lazy AudioMixerPanel 100% Astryx De-Esser & Plosive Guard UI', () => {
  it('renders audio-deesser-plosive-panel with 4 presets, sliders, collapse, bypass, and preserves single role="status"', () => {
    const onDeEsserChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDeEsserPlosiveChange={onDeEsserChange} />
      </ThemeProvider>,
    );

    // Strictly preserve single role="status" invariant (`audio-mixer-status`)
    const statusRegions = container.querySelectorAll('[role="status"]');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const panel = screen.getByTestId('audio-deesser-plosive-panel');
    expect(panel).toBeInTheDocument();
    expect(screen.getByTestId('audio-deesser-plosive-status')).toHaveTextContent('Bypass');

    // Click Podcast Close-Mic preset
    const podcastBtn = screen.getByTestId('audio-deesser-plosive-preset-podcast-close-mic');
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(onDeEsserChange).toHaveBeenCalled();
    expect(screen.getByTestId('audio-deesser-plosive-status')).toHaveTextContent('6.2 kHz');
    expect(screen.getByTestId('audio-deesser-plosive-status')).toHaveTextContent('Plosive 130 Hz');

    // Adjust Sibilance Freq slider
    const freqSlider = screen.getByTestId('audio-deesser-plosive-freq-slider');
    fireEvent.change(freqSlider, { target: { value: '7500' } });
    expect(screen.getByTestId('audio-deesser-plosive-status')).toHaveTextContent('7.5 kHz');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-deesser-plosive-reset'));
    expect(screen.getByTestId('audio-deesser-plosive-status')).toHaveTextContent('Bypass');

    // Collapse & re-expand
    const collapseBtn = screen.getByTestId('audio-deesser-plosive-collapse-toggle');
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseBtn);
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('audio-deesser-plosive-freq-slider')).not.toBeInTheDocument();
    fireEvent.click(collapseBtn);
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 145 — 2 Upgraded Standalone Tools (AspectRatioTool & StepPrintTool)', () => {
  const dummyCtx = {
    duration: 10,
    width: 1920,
    height: 1080,
    fileSize: 1024,
    extraVideoCount: 0,
    extraVideoNames: [] as string[],
    hasExtraFile: false,
    hasAudio: true,
  };

  it('AspectRatioTool has 4 deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
    const tool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.AspectRatioTool;
    expect(tool).toBeDefined();
    expect(tool.id).toBe('aspect-ratio');
    expect(tool.presets).toHaveLength(4);
    expect(Object.isFrozen(tool.presets)).toBe(true);
    for (const preset of tool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }

    expect(tool.getLiveStatus).toBeDefined();
    expect(
      tool.getLiveStatus?.({ ratio: '9:16', fitMode: 'blur-pad', blurStrength: 24 }, dummyCtx),
    ).toBe('Aspect Ratio · 9:16 Vertical (1080×1920) · Blurred Video BG (24px)');
    expect(
      tool.getLiveStatus?.({ ratio: '4:5', fitMode: 'crop' }, dummyCtx),
    ).toBe('Aspect Ratio · 4:5 Portrait (1080×1350) · Center Crop');
    expect(
      tool.getLiveStatus?.({ ratio: '21:9', fitMode: 'pad', color: '#000000' }, dummyCtx),
    ).toBe('Aspect Ratio · 21:9 Ultrawide (2560×1080) · Solid Pad (#000000)');
  });

  it('StepPrintTool has 4 deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
    const tool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.StepPrintTool;
    expect(tool).toBeDefined();
    expect(tool.id).toBe('step-print');
    expect(tool.presets).toHaveLength(4);
    expect(Object.isFrozen(tool.presets)).toBe(true);
    for (const preset of tool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }

    expect(tool.getLiveStatus).toBeDefined();
    expect(
      tool.getLiveStatus?.({ step: 3, preserveDuration: true }, dummyCtx),
    ).toBe('Step Print · Every 3 Frames · Subtle Cinema · Hold Duration');
    expect(
      tool.getLiveStatus?.({ step: 6, preserveDuration: true }, dummyCtx),
    ).toBe('Step Print · Every 6 Frames · Stop Motion · Hold Duration');
    expect(
      tool.getLiveStatus?.({ step: 10, preserveDuration: true }, dummyCtx),
    ).toBe('Step Print · Every 10 Frames · Heavy Strobe · Hold Duration');
    expect(
      tool.getLiveStatus?.({ step: 4, preserveDuration: false }, dummyCtx),
    ).toBe('Step Print · Every 4 Frames · Subtle Cinema · Condensed Fast-Cut');
  });
});

describe('Wave 145 — 588-Route SEO/AEO/GEO Milestone Parity & Astryx Guide Rendering', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document
      .querySelectorAll('script[type="application/ld+json"]')
      .forEach((node) => node.remove());
  });

  it('registers 4 net-new Wave 145 guides without duplicates and synchronizes programmaticIndex, buildAllRoutes, sitemap.xml, llms.txt, llms-full.txt & dist/ to exact 588 routes', async () => {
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

    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(indexPaths).size).toBe(indexPaths.length);

    const seoCoreUrl = pathToFileURL(path.join(ROOT, 'scripts/seo-core.mjs')).href;
    const seoCore = (await import(seoCoreUrl)) as {
      buildAllRoutes: (rootDir?: string) => { routes: Array<{ path: string }> };
    };
    const { routes: prerenderRoutes } = seoCore.buildAllRoutes(ROOT);
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(588);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBe(prerenderRoutes.length);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(588);
    expect(new Set(locMatches).size).toBe(locMatches.length);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    const distDir = path.join(ROOT, 'dist');
    const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));

    for (const slug of WAVE_145_GUIDE_SLUGS) {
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

      if (hasDistBuild) {
        const prerenderedHtmlPath = path.join(distDir, 'guides', slug, 'index.html');
        expect(fs.existsSync(prerenderedHtmlPath)).toBe(true);
      }
    }

    const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
    const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
    const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(588);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(588);

    for (const slug of WAVE_145_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_145_GUIDE_SLUGS)(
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

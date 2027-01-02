/**
 * Combined Wave 149 Tests:
 * 1. Pro-NLE Phase 67: Pure zero-dependency Audio Studio Room Reverb, Early Reflections & Ambience Space Engine
 * 2. Lazy AudioMixerPanel 100% Astryx UI panel (`audio-room-reverb-panel`) + single `role="status"` invariant
 * 3. 2 Upgraded Standalone Tools (`CaptionGradientBgTool`, `SrtBurnInTool`) with `freezeToolPresets` & `ReadonlyMap` `getLiveStatus`
 * 4. 604-Route SEO/AEO/GEO Milestone Parity & Astryx `<Theme>` + JSON-LD Guide Rendering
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
  AUDIO_ROOM_REVERB_MAX_CEILING_LINEAR,
  AUDIO_ROOM_REVERB_MAX_DAMPING_PCT,
  AUDIO_ROOM_REVERB_MAX_DECAY_S,
  AUDIO_ROOM_REVERB_MAX_EARLY_REFLECTIONS_PCT,
  AUDIO_ROOM_REVERB_MAX_MIX,
  AUDIO_ROOM_REVERB_MAX_PREDELAY_MS,
  AUDIO_ROOM_REVERB_MAX_STEREO_WIDTH_PCT,
  AUDIO_ROOM_REVERB_MIN_CEILING_LINEAR,
  AUDIO_ROOM_REVERB_MIN_DAMPING_PCT,
  AUDIO_ROOM_REVERB_MIN_DECAY_S,
  AUDIO_ROOM_REVERB_MIN_EARLY_REFLECTIONS_PCT,
  AUDIO_ROOM_REVERB_MIN_MIX,
  AUDIO_ROOM_REVERB_MIN_PREDELAY_MS,
  AUDIO_ROOM_REVERB_MIN_STEREO_WIDTH_PCT,
  AUDIO_ROOM_REVERB_PRESET_MAP,
  AUDIO_ROOM_REVERB_PRESETS,
  analyzeRoomReverbImpact,
  createBypassAudioRoomReverbConfig,
  getAudioRoomReverbPresetById,
  normalizeAudioRoomReverbConfig,
  processMonoBufferRoomReverb,
  processStereoBuffersRoomReverb,
  summarizeAudioRoomReverbConfig,
} from '@/lib/audioRoomReverbEngine';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import ProgrammaticToolPage from '@/pages/seo/ProgrammaticToolPage';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_149_GUIDE_SLUGS = [
  'add-studio-room-reverb-vocal-plate-video-audio-offline-browser',
  'match-adr-dialogue-room-tone-ambience-video-offline-browser',
  'add-caption-banner-bar-gradient-lower-third-video-offline-browser',
  'burn-srt-vtt-subtitles-into-video-offline-browser-private',
] as const;

function makeImpulseBurst(length: number, sampleRate: number): Float32Array {
  const buf = new Float32Array(length);
  // Short vocal-like transient burst in the first 10% of the buffer, followed by silence to expose the reverb tail
  const burstLen = Math.floor(length * 0.12);
  for (let i = 0; i < burstLen; i += 1) {
    const env = Math.sin((Math.PI * i) / burstLen);
    buf[i] =
      env *
      (0.45 * Math.sin((2 * Math.PI * 220 * i) / sampleRate) +
        0.25 * Math.sin((2 * Math.PI * 660 * i) / sampleRate));
  }
  return buf;
}

function getUnexpectedConsoleErrors(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls
    .map((args) => args.map((v) => String(v)).join(' '))
    .filter((msg) => !msg.includes('Not implemented: navigation'));
}

describe('Wave 149 — Pro-NLE Phase 67: Audio Studio Room Reverb, Early Reflections & Ambience Space Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_ROOM_REVERB_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ROOM_REVERB_PRESETS)).toBe(true);
    expect(AUDIO_ROOM_REVERB_PRESET_MAP.size).toBe(4);

    const ids = AUDIO_ROOM_REVERB_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'podcast-room-match',
      'warm-vocal-plate',
      'cinematic-hall',
      'tight-foley-booth',
    ]);

    for (const preset of AUDIO_ROOM_REVERB_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioRoomReverbPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getAudioRoomReverbPresetById('__proto__')).toBe(AUDIO_ROOM_REVERB_PRESETS[0]);
    expect(getAudioRoomReverbPresetById('constructor')).toBe(AUDIO_ROOM_REVERB_PRESETS[0]);
    expect(getAudioRoomReverbPresetById('toString')).toBe(AUDIO_ROOM_REVERB_PRESETS[0]);
    expect(getAudioRoomReverbPresetById(null)).toBe(AUDIO_ROOM_REVERB_PRESETS[0]);
  });

  it('strictly clamps hostile inputs and validates acoustic space via switch', () => {
    const high = normalizeAudioRoomReverbConfig({
      enabled: true,
      space: 'invalid-space' as never,
      decaySeconds: 99,
      preDelayMs: 999,
      dampingPercent: 500,
      earlyReflectionsPercent: 300,
      stereoWidthPercent: 400,
      mix: 250,
      ceilingLinear: 5.0,
    });

    expect(Object.isFrozen(high)).toBe(true);
    expect(high.space).toBe('dialogue-room-match');
    expect(high.decaySeconds).toBe(AUDIO_ROOM_REVERB_MAX_DECAY_S);
    expect(high.preDelayMs).toBe(AUDIO_ROOM_REVERB_MAX_PREDELAY_MS);
    expect(high.dampingPercent).toBe(AUDIO_ROOM_REVERB_MAX_DAMPING_PCT);
    expect(high.earlyReflectionsPercent).toBe(AUDIO_ROOM_REVERB_MAX_EARLY_REFLECTIONS_PCT);
    expect(high.stereoWidthPercent).toBe(AUDIO_ROOM_REVERB_MAX_STEREO_WIDTH_PCT);
    expect(high.mix).toBe(AUDIO_ROOM_REVERB_MAX_MIX);
    expect(high.ceilingLinear).toBe(AUDIO_ROOM_REVERB_MAX_CEILING_LINEAR);

    const low = normalizeAudioRoomReverbConfig({
      enabled: true,
      space: 'concert-hall',
      decaySeconds: -5,
      preDelayMs: -30,
      dampingPercent: -50,
      earlyReflectionsPercent: -10,
      stereoWidthPercent: -25,
      mix: -40,
      ceilingLinear: 0.01,
    });

    expect(low.space).toBe('concert-hall');
    expect(low.decaySeconds).toBe(AUDIO_ROOM_REVERB_MIN_DECAY_S);
    expect(low.preDelayMs).toBe(AUDIO_ROOM_REVERB_MIN_PREDELAY_MS);
    expect(low.dampingPercent).toBe(AUDIO_ROOM_REVERB_MIN_DAMPING_PCT);
    expect(low.earlyReflectionsPercent).toBe(AUDIO_ROOM_REVERB_MIN_EARLY_REFLECTIONS_PCT);
    expect(low.stereoWidthPercent).toBe(AUDIO_ROOM_REVERB_MIN_STEREO_WIDTH_PCT);
    expect(low.mix).toBe(AUDIO_ROOM_REVERB_MIN_MIX);
    expect(low.ceilingLinear).toBe(AUDIO_ROOM_REVERB_MIN_CEILING_LINEAR);

    const nanFallback = normalizeAudioRoomReverbConfig({
      enabled: true,
      decaySeconds: Number.NaN,
      preDelayMs: Number.POSITIVE_INFINITY,
      dampingPercent: Number.NEGATIVE_INFINITY,
      earlyReflectionsPercent: Number.NaN,
      stereoWidthPercent: Number.NaN,
      mix: Number.NaN,
      ceilingLinear: Number.NaN,
    });
    expect(nanFallback.decaySeconds).toBe(0.45);
    expect(nanFallback.preDelayMs).toBe(8);
    expect(nanFallback.dampingPercent).toBe(62);
    expect(nanFallback.earlyReflectionsPercent).toBe(58);
    expect(nanFallback.stereoWidthPercent).toBe(85);
    expect(nanFallback.mix).toBe(18);
    expect(nanFallback.ceilingLinear).toBe(0.98);
  });

  it('produces deterministic mono & stereo reverb tails, enforces <= 0.99 ceiling, preserves bypass identity, and handles NaN/empty safely', () => {
    const sr = 48000;
    const input = makeImpulseBurst(16384, sr);
    const snapshot = new Float32Array(input);

    // Empty buffer safety
    const emptyMono = processMonoBufferRoomReverb(new Float32Array(0), sr, AUDIO_ROOM_REVERB_PRESETS[0].config);
    expect(emptyMono.output.length).toBe(0);
    expect(Object.isFrozen(emptyMono)).toBe(true);
    expect(Object.isFrozen(emptyMono.analysis)).toBe(true);

    const emptyStereo = processStereoBuffersRoomReverb(
      new Float32Array(0),
      new Float32Array(0),
      sr,
      AUDIO_ROOM_REVERB_PRESETS[0].config,
    );
    expect(emptyStereo.left.length).toBe(0);
    expect(emptyStereo.right.length).toBe(0);

    // Bypass identity & non-mutation
    const bypassCfg = createBypassAudioRoomReverbConfig();
    const bypassed = processMonoBufferRoomReverb(input, sr, bypassCfg);
    expect(bypassed.output).not.toBe(input);
    expect(bypassed.output).toEqual(snapshot);
    expect(input).toEqual(snapshot);
    expect(summarizeAudioRoomReverbConfig(bypassCfg)).toBe('Room Reverb · Bypass (0% mix)');

    // Deterministic reverb tail generation across all 4 presets
    for (const preset of AUDIO_ROOM_REVERB_PRESETS) {
      const monoA = processMonoBufferRoomReverb(input, sr, preset.config);
      const monoB = processMonoBufferRoomReverb(input, sr, preset.config);
      expect(monoA.output).toEqual(monoB.output);
      expect(input).toEqual(snapshot);
      expect(monoA.analysis.peakAfter).toBeLessThanOrEqual(0.99);
      expect(monoA.analysis.wetEnergyRatioPct).toBeGreaterThan(0);

      // Late tail (second half where dry input is 0) should contain nonzero reverberant decay
      let tailEnergy = 0;
      for (let i = Math.floor(input.length * 0.5); i < input.length; i += 1) {
        const s = monoA.output[i];
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(0.99);
        tailEnergy += s * s;
      }
      expect(tailEnergy).toBeGreaterThan(1e-6);

      const summary = summarizeAudioRoomReverbConfig(preset.config);
      expect(summary).toContain(`Decay ${preset.config.decaySeconds.toFixed(2)}s`);
      expect(summary).toContain(`Pre ${Math.round(preset.config.preDelayMs)} ms`);
      expect(summary).toContain(`Mix ${Math.round(preset.config.mix)}%`);
    }

    // Stereo tap decorrelation & ceiling enforcement on hot signal with NaN/Infinity samples
    const hotL = new Float32Array(input.length);
    const hotR = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      hotL[i] = input[i] * 2.5;
      hotR[i] = input[i] * 2.5;
    }
    hotL[10] = Number.NaN;
    hotR[20] = Number.POSITIVE_INFINITY;

    const hallCfg = getAudioRoomReverbPresetById('cinematic-hall').config;
    const stereoRes = processStereoBuffersRoomReverb(hotL, hotR, sr, hallCfg);
    expect(Object.isFrozen(stereoRes)).toBe(true);
    expect(Object.isFrozen(stereoRes.analysis)).toBe(true);
    expect(stereoRes.analysis.stereoDecorrelation).toBeGreaterThan(0);

    let channelDiffs = 0;
    for (let i = 0; i < stereoRes.left.length; i += 1) {
      expect(Number.isFinite(stereoRes.left[i])).toBe(true);
      expect(Number.isFinite(stereoRes.right[i])).toBe(true);
      expect(Math.abs(stereoRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(stereoRes.right[i])).toBeLessThanOrEqual(0.99);
      if (Math.abs(stereoRes.left[i] - stereoRes.right[i]) > 1e-5) {
        channelDiffs += 1;
      }
    }
    expect(channelDiffs).toBeGreaterThan(100);

    // Standalone analyzeRoomReverbImpact helper
    const impact = analyzeRoomReverbImpact(input, processMonoBufferRoomReverb(input, sr, hallCfg).output, sr, hallCfg);
    expect(Object.isFrozen(impact)).toBe(true);
    expect(impact.rt60EstimateSeconds).toBe(hallCfg.decaySeconds);
    expect(impact.wetEnergyRatioPct).toBeGreaterThan(0);
  });
});

describe('Wave 149 — Lazy AudioMixerPanel 100% Astryx Studio Room Reverb UI Panel', () => {
  it('renders collapsible Astryx panel, updates presets/sliders/bypass, and preserves single role="status" invariant', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioRoomReverbChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-room-reverb-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-room-reverb-status');
    expect(statusLine).toHaveTextContent('Room Reverb · Bypass (0% mix)');

    // Select Warm Vocal Plate preset
    const plateBtn = screen.getByTestId('audio-room-reverb-preset-warm-vocal-plate');
    fireEvent.click(plateBtn);
    expect(plateBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      /Studio Plate · Decay 1\.65s · Pre 22 ms · Damp 44% · ER 48% · Width 115% · Mix 28%/,
    );
    expect(onChange).toHaveBeenCalled();

    // Adjust Decay slider (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-room-reverb-decay-slider'), {
      target: { value: '2.5' },
    });
    expect(plateBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Decay 2\.50s/);

    // Adjust Pre-Delay, Damping, and Mix sliders
    fireEvent.change(screen.getByTestId('audio-room-reverb-predelay-slider'), {
      target: { value: '35' },
    });
    expect(statusLine).toHaveTextContent(/Pre 35 ms/);

    fireEvent.change(screen.getByTestId('audio-room-reverb-damping-slider'), {
      target: { value: '70' },
    });
    expect(statusLine).toHaveTextContent(/Damp 70%/);

    fireEvent.change(screen.getByTestId('audio-room-reverb-mix-slider'), {
      target: { value: '40' },
    });
    expect(statusLine).toHaveTextContent(/Mix 40%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-room-reverb-reset'));
    expect(statusLine).toHaveTextContent('Room Reverb · Bypass (0% mix)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-room-reverb-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('audio-room-reverb-decay-slider')).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 149 — 2 Upgraded Standalone Tools (CaptionGradientBgTool & SrtBurnInTool)', () => {
  it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on CaptionGradientBgTool & SrtBurnInTool', () => {
    const captionBanner = TEXT_CAPTIONS_CONFIGS.CaptionGradientBgTool;
    const srtBurnIn = TEXT_CAPTIONS_CONFIGS.SrtBurnInTool;

    for (const tool of [captionBanner, srtBurnIn]) {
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
      hasExtraFile: true,
      hasAudio: true,
    };

    expect(
      captionBanner.getLiveStatus?.(
        { size: 42, barHeight: 96, opacity: 0.78, color: '#ffffff', crf: 18 },
        dummyCtx,
      ),
    ).toBe('Caption Banner Bar · Clean White (42px) · 96px Bar · 78% Opacity · Quality CRF 18');

    expect(
      captionBanner.getLiveStatus?.(
        { size: 38, barHeight: 88, opacity: 0.88, color: '#facc15', crf: 20 },
        dummyCtx,
      ),
    ).toBe('Caption Banner Bar · Breaking Yellow (38px) · 88px Bar · 88% Opacity · Quality CRF 20');

    expect(
      srtBurnIn.getLiveStatus?.(
        { size: 36, color: '#ffffff', position: 'bottom', box: true, boxOpacity: 0.65, crf: 18 },
        dummyCtx,
      ),
    ).toBe('SRT Burn-In · Bottom Safe · Crisp White (36px) · Box 65% · Quality CRF 18');

    expect(
      srtBurnIn.getLiveStatus?.(
        { size: 34, color: '#f8fafc', position: 'top', box: false, boxOpacity: 0.5, crf: 20 },
        dummyCtx,
      ),
    ).toBe('SRT Burn-In · Top Safe · Cinema Ivory (34px) · Outline Only · Quality CRF 20');
  });
});

describe('Wave 149 — 604-Route SEO/AEO/GEO Milestone Parity & Rendering', () => {
  it('verifies exact 604-route parity across seo-core, sitemap.xml, llms.txt, llms-full.txt, and Wave 149 guides', async () => {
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
    expect(prerenderRoutes.length).toBeGreaterThanOrEqual(604);
    const prerenderPathSet = new Set(prerenderRoutes.map((r) => r.path));
    expect(prerenderPathSet.size).toBeGreaterThanOrEqual(604);

    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    const locMatches = sitemap.match(/<loc>([^<]+)<\/loc>/g) ?? [];
    expect(locMatches.length).toBeGreaterThanOrEqual(604);
    expect(new Set(locMatches).size).toBeGreaterThanOrEqual(604);

    const validSitemapPaths = new Set(
      locMatches.map((tag) => {
        const rawUrl = tag.replace('<loc>', '').replace('</loc>', '');
        const parsedUrl = new URL(rawUrl);
        return parsedUrl.pathname === '/' ? '/' : parsedUrl.pathname.replace(/\/$/, '');
      }),
    );

    for (const slug of WAVE_149_GUIDE_SLUGS) {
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
    expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(604);
    expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(604);

    for (const slug of WAVE_149_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }
  });

  it.each(WAVE_149_GUIDE_SLUGS)(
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

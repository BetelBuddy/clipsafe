import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_HARMONIC_WARMTH_PRESET_ID,
  HARMONIC_WARMTH_PRESETS,
  HARMONIC_WARMTH_PRESET_MAP,
  createBypassHarmonicWarmthConfig,
  getHarmonicWarmthPreset,
  normalizeHarmonicWarmthConfig,
  processHarmonicWarmthBuffer,
  summarizeHarmonicWarmthConfig,
  type HarmonicWarmthPresetId,
} from '@/lib/harmonicWarmthDsp';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_103_GUIDE_SLUGS = [
  'add-35mm-film-halation-and-pro-mist-bloom-in-browser-privately',
  'master-audio-with-3-band-multiband-compressor-and-true-peak-limiter-browser',
  'add-analog-tape-saturation-and-vocal-harmonic-exciter-in-browser-editor',
  'fix-action-cam-fisheye-lens-distortion-and-chromatic-aberration-browser',
] as const;

describe('Wave 103 — Pro-NLE Phase 38: Audio Harmonic Exciter, Sub-Bass Enhancer & Tape Saturation Warmth DSP Engine + 512-Route Milestone SEO/AEO/GEO Expansion', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Harmonic Exciter, Sub-Bass & Tape Warmth DSP Engine (src/lib/harmonicWarmthDsp.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-pollution-free fallback', () => {
      expect(HARMONIC_WARMTH_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(HARMONIC_WARMTH_PRESETS)).toBe(true);
      expect(HARMONIC_WARMTH_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly HarmonicWarmthPresetId[] = [
        'analog-tape-master',
        'vocal-air-exciter',
        'cinema-sub-punch',
        'bypass-clean',
      ];

      for (const id of expectedIds) {
        const preset = HARMONIC_WARMTH_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getHarmonicWarmthPreset(id)).toBe(preset);
      }

      expect(getHarmonicWarmthPreset('unknown').id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
      expect(getHarmonicWarmthPreset('').id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
      expect(getHarmonicWarmthPreset(null).id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
      expect(getHarmonicWarmthPreset(undefined).id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
      expect(getHarmonicWarmthPreset('__proto__').id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
      expect(getHarmonicWarmthPreset('constructor').id).toBe(DEFAULT_HARMONIC_WARMTH_PRESET_ID);
    });

    it('normalizes, clamps, and deeply freezes configs safely against NaN, Infinity, and out-of-range inputs', () => {
      const clampedHigh = normalizeHarmonicWarmthConfig({
        enabled: true,
        exciterDrive: 250,
        exciterFreqHz: 25000,
        subBassBoost: 180,
        subBassFreqHz: 500,
        tapeSaturation: 150,
        warmthRollOffHz: 40000,
        outputCeilingDb: 2.0,
      });

      expect(Object.isFrozen(clampedHigh)).toBe(true);
      expect(clampedHigh.enabled).toBe(true);
      expect(clampedHigh.exciterDrive).toBe(100);
      expect(clampedHigh.exciterFreqHz).toBe(8000);
      expect(clampedHigh.subBassBoost).toBe(100);
      expect(clampedHigh.subBassFreqHz).toBe(140);
      expect(clampedHigh.tapeSaturation).toBe(100);
      expect(clampedHigh.warmthRollOffHz).toBe(20000);
      expect(clampedHigh.outputCeilingDb).toBe(-0.1);

      const clampedLow = normalizeHarmonicWarmthConfig({
        enabled: false,
        exciterDrive: -20,
        exciterFreqHz: 200,
        subBassBoost: -10,
        subBassFreqHz: 10,
        tapeSaturation: -5,
        warmthRollOffHz: 1000,
        outputCeilingDb: -12,
      });

      expect(clampedLow.enabled).toBe(false);
      expect(clampedLow.exciterDrive).toBe(0);
      expect(clampedLow.exciterFreqHz).toBe(1500);
      expect(clampedLow.subBassBoost).toBe(0);
      expect(clampedLow.subBassFreqHz).toBe(50);
      expect(clampedLow.tapeSaturation).toBe(0);
      expect(clampedLow.warmthRollOffHz).toBe(6000);
      expect(clampedLow.outputCeilingDb).toBe(-3.0);

      const hostile = normalizeHarmonicWarmthConfig({
        enabled: true,
        exciterDrive: Number.NaN,
        exciterFreqHz: Number.POSITIVE_INFINITY,
        subBassBoost: Number.NEGATIVE_INFINITY,
        subBassFreqHz: Number.NaN,
        tapeSaturation: Number.NaN,
        warmthRollOffHz: Number.POSITIVE_INFINITY,
        outputCeilingDb: Number.NaN,
      });

      expect(hostile.exciterDrive).toBe(0);
      expect(hostile.exciterFreqHz).toBe(3500);
      expect(hostile.subBassBoost).toBe(0);
      expect(hostile.subBassFreqHz).toBe(80);
      expect(hostile.tapeSaturation).toBe(0);
      expect(hostile.warmthRollOffHz).toBe(20000);
      expect(hostile.outputCeilingDb).toBe(-1.0);

      expect(normalizeHarmonicWarmthConfig(null).enabled).toBe(false);
      expect(normalizeHarmonicWarmthConfig(undefined).enabled).toBe(false);
    });

    it('returns non-mutating identity copy on bypass/neutral and enforces finite safety ceiling under active DSP', () => {
      const sampleRate = 48000;
      const len = 4800;
      const input = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        input[i] =
          0.45 * Math.sin((2 * Math.PI * 65 * i) / sampleRate) +
          0.35 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate) +
          0.3 * Math.sin((2 * Math.PI * 5500 * i) / sampleRate);
      }
      const snapshot = new Float32Array(input);

      // 1. Exact identity copy on bypass (does not mutate input)
      const bypassed = processHarmonicWarmthBuffer(
        input,
        sampleRate,
        createBypassHarmonicWarmthConfig(),
      );
      expect(bypassed).not.toBe(input);
      expect(bypassed).toEqual(input);
      expect(input).toEqual(snapshot);

      // 2. Neutral enabled config (all drives zero, max roll-off) also returns exact identity copy
      const neutralEnabled = processHarmonicWarmthBuffer(input, sampleRate, {
        enabled: true,
        exciterDrive: 0,
        subBassBoost: 0,
        tapeSaturation: 0,
        warmthRollOffHz: 20000,
      });
      expect(neutralEnabled).toEqual(input);

      // 3. Active presets transform signal and obey finite [-ceiling, +ceiling] clamp
      for (const presetId of [
        'analog-tape-master',
        'vocal-air-exciter',
        'cinema-sub-punch',
      ] as const) {
        const cfg = getHarmonicWarmthPreset(presetId).config;
        const ceilingLinear = Math.pow(10, cfg.outputCeilingDb / 20);
        const out = processHarmonicWarmthBuffer(input, sampleRate, cfg);

        expect(out.length).toBe(len);
        let diffSum = 0;
        for (let i = 0; i < len; i += 1) {
          expect(Number.isFinite(out[i])).toBe(true);
          expect(Math.abs(out[i])).toBeLessThanOrEqual(ceilingLinear + 1e-6);
          diffSum += Math.abs(out[i] - input[i]);
        }
        expect(diffSum).toBeGreaterThan(10);
      }

      // 4. Empty, zero-amplitude, non-finite samples, and invalid sampleRate safety
      const emptyOut = processHarmonicWarmthBuffer(
        new Float32Array(0),
        sampleRate,
        getHarmonicWarmthPreset('analog-tape-master').config,
      );
      expect(emptyOut.length).toBe(0);

      const zerosOut = processHarmonicWarmthBuffer(
        new Float32Array(64),
        sampleRate,
        getHarmonicWarmthPreset('cinema-sub-punch').config,
      );
      for (let i = 0; i < zerosOut.length; i += 1) {
        expect(zerosOut[i]).toBe(0);
      }

      const hostileSamples = new Float32Array([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        5.0,
        -5.0,
      ]);
      const tapeCfg = getHarmonicWarmthPreset('analog-tape-master').config;
      const tapeCeiling = Math.pow(10, tapeCfg.outputCeilingDb / 20);
      const hostileOut = processHarmonicWarmthBuffer(hostileSamples, 0, tapeCfg);
      expect(hostileOut.length).toBe(5);
      for (let i = 0; i < hostileOut.length; i += 1) {
        expect(Number.isFinite(hostileOut[i])).toBe(true);
        expect(Math.abs(hostileOut[i])).toBeLessThanOrEqual(tapeCeiling + 1e-6);
      }
    });

    it('produces deeply frozen diagnostic summaries for presets, bypass, and custom configs', () => {
      const bypassSummary = summarizeHarmonicWarmthConfig(createBypassHarmonicWarmthConfig());
      expect(Object.isFrozen(bypassSummary)).toBe(true);
      expect(bypassSummary.isNeutral).toBe(true);
      expect(bypassSummary.presetLabel).toBe('Clean / Bypass');
      expect(bypassSummary.exciterLabel).toBe('Off');
      expect(bypassSummary.subBassLabel).toBe('Off');
      expect(bypassSummary.tapeLabel).toBe('Off');
      expect(bypassSummary.summaryLine).toContain('Identity Passthrough');

      const tapeSummary = summarizeHarmonicWarmthConfig(
        getHarmonicWarmthPreset('analog-tape-master').config,
      );
      expect(Object.isFrozen(tapeSummary)).toBe(true);
      expect(tapeSummary.isNeutral).toBe(false);
      expect(tapeSummary.presetLabel).toBe('Analog Tape Warmth');
      expect(tapeSummary.tapeLabel).toContain('38%');
      expect(tapeSummary.summaryLine).toContain('Analog Tape Warmth');

      const vocalSummary = summarizeHarmonicWarmthConfig(
        getHarmonicWarmthPreset('vocal-air-exciter').config,
      );
      expect(vocalSummary.presetLabel).toBe('Vocal Air & Presence');
      expect(vocalSummary.exciterLabel).toContain('48% @ 3.5kHz');

      const customSummary = summarizeHarmonicWarmthConfig({
        enabled: true,
        exciterDrive: 33,
        exciterFreqHz: 4000,
        subBassBoost: 22,
        subBassFreqHz: 75,
        tapeSaturation: 40,
        warmthRollOffHz: 15000,
        outputCeilingDb: -1.5,
      });
      expect(customSummary.presetLabel).toBe('Custom Warmth');
      expect(customSummary.isNeutral).toBe(false);
      expect(customSummary.summaryLine).toContain('Air 33% @ 4.0kHz');
      expect(customSummary.summaryLine).toContain('Sub 22% @ 75Hz');
      expect(customSummary.summaryLine).toContain('Ceiling -1.5 dBTP');
    });
  });

  describe('2. Lazy AudioMixerPanel Harmonic Exciter & Tape Warmth UI', () => {
    it('renders 4 aria-pressed presets, Exciter/Sub-Bass/Tape sliders, Reset, collapse toggle, polite status, and single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('harmonic-warmth-panel'), {
        timeout: 15000,
      });
      expect(panel).toBeInTheDocument();

      // Single role="status" contract in AudioMixerPanel stays intact
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const tapeBtn = screen.getByTestId('harmonic-warmth-preset-analog-tape-master');
      const vocalBtn = screen.getByTestId('harmonic-warmth-preset-vocal-air-exciter');
      const subBtn = screen.getByTestId('harmonic-warmth-preset-cinema-sub-punch');
      const bypassBtn = screen.getByTestId('harmonic-warmth-preset-bypass-clean');

      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(vocalBtn).toHaveAttribute('aria-pressed', 'false');
      expect(subBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('harmonic-warmth-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toContain('Clean / Bypass');

      // Click Analog Tape preset
      fireEvent.click(tapeBtn);
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Analog Tape Warmth');

      // Click Vocal Air preset
      fireEvent.click(vocalBtn);
      expect(vocalBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Vocal Air & Presence');

      // Adjust Exciter, Sub-Bass, and Tape sliders -> transitions to Custom Warmth
      fireEvent.change(screen.getByTestId('harmonic-warmth-exciter'), { target: { value: '62' } });
      fireEvent.change(screen.getByTestId('harmonic-warmth-sub-bass'), { target: { value: '35' } });
      fireEvent.change(screen.getByTestId('harmonic-warmth-tape'), { target: { value: '44' } });
      expect(status.textContent).toContain('Custom Warmth');
      expect(status.textContent).toContain('Air 62%');
      expect(status.textContent).toContain('Sub 35%');
      expect(status.textContent).toContain('Tape 44%');

      // Reset back to Bypass
      fireEvent.click(screen.getByTestId('harmonic-warmth-reset'));
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Clean / Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('harmonic-warmth-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('harmonic-warmth-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('harmonic-warmth-status')).toBeInTheDocument();
    });
  });

  describe('3. 512-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 103 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 512 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_103_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
        const parsed = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as {
          slug: string;
          directAnswer: string;
          howTo: unknown[];
          faqs: unknown[];
          relatedPaths: string[];
        };
        expect(parsed.slug).toBe(slug);
        expect(parsed.directAnswer.length).toBeGreaterThan(80);
        expect(parsed.howTo.length).toBeGreaterThanOrEqual(3);
        expect(parsed.faqs.length).toBeGreaterThanOrEqual(3);
        expect(parsed.relatedPaths).toContain('/editor');
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(512);

      for (const slug of WAVE_103_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(512);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(512);

      for (const slug of WAVE_103_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});

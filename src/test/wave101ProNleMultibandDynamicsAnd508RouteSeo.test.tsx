import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_MULTIBAND_PRESET_ID,
  MULTIBAND_PRESETS,
  MULTIBAND_PRESET_MAP,
  computeBandGainReductionDb,
  createBypassMultibandConfig,
  getMultibandPreset,
  processMultibandDynamics,
  sanitizeMultibandConfig,
  splitAudioIntoThreeBands,
  summarizeMultibandConfig,
  type MultibandPresetId,
} from '@/lib/multibandDynamicsEngine';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_101_GUIDE_SLUGS = [
  'fix-fisheye-lens-distortion-and-chromatic-aberration-browser-privately',
  'master-video-audio-with-multiband-compressor-and-true-peak-limiter-browser',
  'check-exposure-with-false-color-and-zebra-stripes-browser-video-editor',
  'remove-corner-vignette-or-add-anamorphic-vignette-in-browser-no-upload',
] as const;

describe('Wave 101 — Pro-NLE Audio Multiband 3-Band Dynamics Compressor & Brickwall True-Peak Limiter + 508-Route Milestone SEO/AEO/GEO Expansion', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Multiband Dynamics & Brickwall Limiter Engine (src/lib/multibandDynamicsEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-free fallback', () => {
      expect(MULTIBAND_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(MULTIBAND_PRESETS)).toBe(true);
      expect(MULTIBAND_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly MultibandPresetId[] = [
        'broadcast-master',
        'podcast-voice-leveler',
        'cinema-wide-glue',
        'bypass-clean',
      ];

      for (const id of expectedIds) {
        const preset = MULTIBAND_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(Object.isFrozen(preset!.config.lowBand)).toBe(true);
        expect(Object.isFrozen(preset!.config.midBand)).toBe(true);
        expect(Object.isFrozen(preset!.config.highBand)).toBe(true);
        expect(getMultibandPreset(id)).toBe(preset);
      }

      expect(getMultibandPreset('unknown').id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
      expect(getMultibandPreset('').id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
      expect(getMultibandPreset(null).id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
      expect(getMultibandPreset(undefined).id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
      expect(getMultibandPreset('__proto__').id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
      expect(getMultibandPreset('constructor').id).toBe(DEFAULT_MULTIBAND_PRESET_ID);
    });

    it('sanitizes and deeply freezes configs with strict Number.isFinite clamping and crossover ordering', () => {
      const sanitized = sanitizeMultibandConfig({
        lowMidCrossoverHz: 9999,
        midHighCrossoverHz: 100,
        lowBand: { thresholdDb: -100, ratio: 99, makeupGainDb: 50 },
        midBand: { thresholdDb: 20, ratio: 0.2, makeupGainDb: -50 },
        highBand: { thresholdDb: Number.NaN, ratio: Number.POSITIVE_INFINITY, makeupGainDb: Number.NaN },
        limiterCeilingDb: 2.0,
        bypass: false,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(Object.isFrozen(sanitized.lowBand)).toBe(true);
      expect(Object.isFrozen(sanitized.midBand)).toBe(true);
      expect(Object.isFrozen(sanitized.highBand)).toBe(true);

      expect(sanitized.lowMidCrossoverHz).toBe(600);
      expect(sanitized.midHighCrossoverHz).toBe(1200);
      expect(sanitized.midHighCrossoverHz).toBeGreaterThanOrEqual(sanitized.lowMidCrossoverHz + 200);

      expect(sanitized.lowBand.thresholdDb).toBe(-48);
      expect(sanitized.lowBand.ratio).toBe(20);
      expect(sanitized.lowBand.makeupGainDb).toBe(18);

      expect(sanitized.midBand.thresholdDb).toBe(0);
      expect(sanitized.midBand.ratio).toBe(1);
      expect(sanitized.midBand.makeupGainDb).toBe(-12);

      expect(sanitized.highBand.thresholdDb).toBe(0);
      expect(sanitized.highBand.ratio).toBe(1);
      expect(sanitized.highBand.makeupGainDb).toBe(0);

      expect(sanitized.limiterCeilingDb).toBe(-0.1);
      expect(sanitized.bypass).toBe(false);

      // Null/undefined input falls back to bypass config
      expect(sanitizeMultibandConfig(null).bypass).toBe(true);
      expect(sanitizeMultibandConfig(undefined).bypass).toBe(true);
    });

    it('computes static downward compression gain reduction in [-48, 0] dB accurately', () => {
      const band = { thresholdDb: -20, ratio: 4, makeupGainDb: 0 };

      // Below or at threshold -> 0 dB reduction
      expect(computeBandGainReductionDb(-30, band)).toBe(0);
      expect(computeBandGainReductionDb(-20, band)).toBe(0);

      // 12 dB above threshold at 4:1 -> excess 12, output +3, reduction -9 dB
      expect(computeBandGainReductionDb(-8, band)).toBeCloseTo(-9, 3);

      // Ratio <= 1 -> 0 dB reduction
      expect(computeBandGainReductionDb(-4, { thresholdDb: -20, ratio: 1, makeupGainDb: 0 })).toBe(0);

      // Non-finite level -> 0
      expect(computeBandGainReductionDb(Number.NaN, band)).toBe(0);
      expect(computeBandGainReductionDb(Number.POSITIVE_INFINITY, band)).toBe(0);

      // Extreme level clamps to -48 dB
      expect(computeBandGainReductionDb(100, { thresholdDb: -48, ratio: 20, makeupGainDb: 0 })).toBe(-48);
    });

    it('splits audio into 3 complementary bands whose sum reconstructs input and guards invalid inputs', () => {
      const sampleRate = 48000;
      const len = 2048;
      const input = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        input[i] =
          0.3 * Math.sin((2 * Math.PI * 90 * i) / sampleRate) +
          0.3 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate) +
          0.3 * Math.sin((2 * Math.PI * 7000 * i) / sampleRate);
      }

      const bands = splitAudioIntoThreeBands(input, sampleRate, 200, 2500);
      expect(Object.isFrozen(bands)).toBe(true);
      expect(bands.low.length).toBe(len);
      expect(bands.mid.length).toBe(len);
      expect(bands.high.length).toBe(len);

      // Exact complementary reconstruction: low + mid + high ≈ input
      let maxErr = 0;
      for (let i = 0; i < len; i += 1) {
        const reconstructed = bands.low[i] + bands.mid[i] + bands.high[i];
        const err = Math.abs(reconstructed - input[i]);
        if (err > maxErr) maxErr = err;
      }
      expect(maxErr).toBeLessThan(1e-5);

      // Empty array guard
      const empty = splitAudioIntoThreeBands(new Float32Array(0), sampleRate, 200, 2500);
      expect(Object.isFrozen(empty)).toBe(true);
      expect(empty.low.length).toBe(0);
      expect(empty.mid.length).toBe(0);
      expect(empty.high.length).toBe(0);

      // Invalid sampleRate guard still reconstructs sanitized input safely
      const invalidRate = splitAudioIntoThreeBands(new Float32Array([0.5, Number.NaN, -0.25]), 0, 200, 2500);
      expect(invalidRate.mid[0]).toBeCloseTo(0.5, 5);
      expect(invalidRate.mid[1]).toBe(0);
      expect(invalidRate.mid[2]).toBeCloseTo(-0.25, 5);
    });

    it('processes bypass identity, per-band gain reduction, brickwall ceiling, empty/NaN safety, and summaries', () => {
      const sampleRate = 48000;
      const len = 4800; // 0.1s
      const multiTone = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        multiTone[i] =
          0.65 * Math.sin((2 * Math.PI * 80 * i) / sampleRate) +
          0.65 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate) +
          0.65 * Math.sin((2 * Math.PI * 6500 * i) / sampleRate);
      }

      // 1. Exact identity copy on bypass
      const bypassResult = processMultibandDynamics(
        multiTone,
        sampleRate,
        createBypassMultibandConfig(),
      );
      expect(Object.isFrozen(bypassResult)).toBe(true);
      expect(bypassResult.output).toEqual(multiTone);
      expect(bypassResult.lowGrDb).toBe(0);
      expect(bypassResult.midGrDb).toBe(0);
      expect(bypassResult.highGrDb).toBe(0);
      expect(bypassResult.limitedSamples).toBe(0);

      // 2. Broadcast Master compresses all 3 bands on loud signal and enforces brickwall ceiling
      const broadcastCfg = getMultibandPreset('broadcast-master').config;
      const ceilingLinear = Math.pow(10, broadcastCfg.limiterCeilingDb / 20);
      const processed = processMultibandDynamics(multiTone, sampleRate, broadcastCfg);

      expect(Object.isFrozen(processed)).toBe(true);
      expect(processed.output.length).toBe(len);
      expect(processed.lowGrDb).toBeLessThan(0);
      expect(processed.midGrDb).toBeLessThan(0);
      expect(processed.highGrDb).toBeLessThan(0);
      expect(processed.limitedSamples).toBeGreaterThan(0);
      expect(processed.peakOutDb).toBeLessThanOrEqual(broadcastCfg.limiterCeilingDb + 0.05);

      for (let i = 0; i < len; i += 1) {
        expect(Number.isFinite(processed.output[i])).toBe(true);
        expect(Math.abs(processed.output[i])).toBeLessThanOrEqual(ceilingLinear + 1e-6);
      }

      // 3. Empty, NaN, and invalid sampleRate safety
      const emptyRes = processMultibandDynamics(new Float32Array(0), sampleRate, broadcastCfg);
      expect(Object.isFrozen(emptyRes)).toBe(true);
      expect(emptyRes.output.length).toBe(0);
      expect(Number.isFinite(emptyRes.peakOutDb)).toBe(true);
      expect(emptyRes.limitedSamples).toBe(0);

      const hostile = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 3.0, -3.0]);
      const hostileRes = processMultibandDynamics(hostile, 0, broadcastCfg);
      expect(hostileRes.output.length).toBe(5);
      for (let i = 0; i < hostileRes.output.length; i += 1) {
        expect(Number.isFinite(hostileRes.output[i])).toBe(true);
        expect(Math.abs(hostileRes.output[i])).toBeLessThanOrEqual(ceilingLinear + 1e-6);
      }

      // 4. Concise human-readable summaries
      expect(summarizeMultibandConfig(createBypassMultibandConfig())).toBe('Bypass (Dry)');
      expect(summarizeMultibandConfig(broadcastCfg)).toBe(
        '200Hz / 2.5kHz • Low 3.0:1 • Mid 2.5:1 • High 3.0:1 • Ceiling -1.0 dBTP',
      );
      expect(summarizeMultibandConfig(getMultibandPreset('cinema-wide-glue').config)).toContain(
        'Ceiling -1.5 dBTP',
      );
    });
  });

  describe('2. Lazy AudioMixerPanel Multiband Dynamics & True-Peak Limiter UI', () => {
    it('renders 4 aria-pressed presets, ratio sliders, ceiling buttons, Reset, collapse toggle, polite status, and single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('multiband-dynamics-panel'), {
        timeout: 5000,
      });
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in AudioMixerPanel remains intact
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const broadcastBtn = screen.getByTestId('multiband-preset-broadcast-master');
      const podcastBtn = screen.getByTestId('multiband-preset-podcast-voice-leveler');
      const cinemaBtn = screen.getByTestId('multiband-preset-cinema-wide-glue');
      const bypassBtn = screen.getByTestId('multiband-preset-bypass-clean');

      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(cinemaBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('multiband-dynamics-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Bypass (Dry)');

      // Select Broadcast Master preset
      fireEvent.click(broadcastBtn);
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('200Hz / 2.5kHz');
      expect(status.textContent).toContain('Low 3.0:1');
      expect(status.textContent).toContain('Ceiling -1.0 dBTP');

      // Select -2.0 dBTP ceiling and adjust Mid ratio
      const ceiling2Btn = screen.getByTestId('multiband-ceiling-2.0');
      fireEvent.click(ceiling2Btn);
      expect(ceiling2Btn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Ceiling -2.0 dBTP');

      fireEvent.change(screen.getByTestId('multiband-mid-ratio'), { target: { value: '5' } });
      expect(status.textContent).toContain('Mid 5.0:1');

      // Reset back to Bypass
      fireEvent.click(screen.getByTestId('multiband-dynamics-reset'));
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Bypass (Dry)');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('multiband-dynamics-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('multiband-dynamics-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('multiband-dynamics-status')).toBeInTheDocument();
    });
  });

  describe('3. 508-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 101 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 508 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_101_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(508);

      for (const slug of WAVE_101_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(508);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(508);

      for (const slug of WAVE_101_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});

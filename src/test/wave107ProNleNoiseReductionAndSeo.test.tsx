import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  AUDIO_NOISE_REDUCTION_PRESETS,
  AUDIO_NOISE_REDUCTION_PRESET_MAP,
  applyAudioNoiseReduction,
  createBypassAudioNoiseReductionConfig,
  getAudioNoiseReductionPresetById,
  normalizeAudioNoiseReductionConfig,
  summarizeNoiseReductionConfig,
  type AudioNoiseReductionPresetId,
} from '@/lib/audioNoiseReductionDsp';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_107_GUIDE_SLUGS = [
  'grade-video-with-luma-rgb-color-curves-spline-browser',
  'remove-50hz-60hz-mains-hum-broadband-noise-dialogue-browser',
  'create-35mm-film-halation-highlight-bloom-grading-browser',
  'clean-dialogue-with-transient-shaper-and-dereverb-browser',
] as const;

function makeSineBuffer(
  freqHz: number,
  amplitude: number,
  sampleRate: number,
  durationSec: number,
): Float32Array {
  const length = Math.floor(sampleRate * durationSec);
  const buffer = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buffer[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buffer;
}

function computeTailRmsDb(samples: Float32Array, startIndex: number): number {
  let sumSq = 0;
  const start = Math.max(0, startIndex);
  const count = Math.max(1, samples.length - start);
  for (let i = start; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / count);
  return 20 * Math.log10(Math.max(rms, 1e-6));
}

describe('Wave 107 — Pro-NLE Phase 42: Audio Spectral Noise Reduction, Hum/Buzz Notch Filter & Dialogue Clarity DSP Engine + 520-Route Milestone SEO/AEO/GEO Expansion', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Noise Reduction, Hum/Buzz Notch & Dialogue Clarity DSP Engine (src/lib/audioNoiseReductionDsp.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-safe getAudioNoiseReductionPresetById', () => {
      expect(AUDIO_NOISE_REDUCTION_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_NOISE_REDUCTION_PRESETS)).toBe(true);
      expect(AUDIO_NOISE_REDUCTION_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly AudioNoiseReductionPresetId[] = [
        'clean-dialogue-60hz',
        'eu-interview-50hz',
        'hiss-fan-remover',
        'broadcast-rumble-cut',
      ];

      for (const id of expectedIds) {
        const preset = AUDIO_NOISE_REDUCTION_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getAudioNoiseReductionPresetById(id)).toBe(preset);
      }

      expect(getAudioNoiseReductionPresetById('unknown')).toBeUndefined();
      expect(getAudioNoiseReductionPresetById('')).toBeUndefined();
      expect(getAudioNoiseReductionPresetById(null)).toBeUndefined();
      expect(getAudioNoiseReductionPresetById(undefined)).toBeUndefined();
      expect(getAudioNoiseReductionPresetById('__proto__')).toBeUndefined();
      expect(getAudioNoiseReductionPresetById('constructor')).toBeUndefined();
      expect(getAudioNoiseReductionPresetById('toString')).toBeUndefined();
    });

    it('normalizes, clamps, and deeply freezes configs safely against NaN, Infinity, and out-of-range inputs', () => {
      const clampedHigh = normalizeAudioNoiseReductionConfig({
        enabled: true,
        humFrequencyHz: 60,
        humHarmonics: 9,
        humNotchDepthDb: 40,
        broadbandReductionDb: 36,
        noiseFloorDb: -5,
        dialogueClarity: 180,
        highPassHz: 500,
      });

      expect(Object.isFrozen(clampedHigh)).toBe(true);
      expect(clampedHigh.enabled).toBe(true);
      expect(clampedHigh.humFrequencyHz).toBe(60);
      expect(clampedHigh.humHarmonics).toBe(4);
      expect(clampedHigh.humNotchDepthDb).toBe(24);
      expect(clampedHigh.broadbandReductionDb).toBe(24);
      expect(clampedHigh.noiseFloorDb).toBe(-20);
      expect(clampedHigh.dialogueClarity).toBe(100);
      expect(clampedHigh.highPassHz).toBe(160);

      const clampedLow = normalizeAudioNoiseReductionConfig({
        enabled: false,
        humFrequencyHz: 50,
        humHarmonics: 0,
        humNotchDepthDb: -10,
        broadbandReductionDb: -8,
        noiseFloorDb: -120,
        dialogueClarity: -25,
        highPassHz: -40,
      });

      expect(clampedLow.enabled).toBe(false);
      expect(clampedLow.humFrequencyHz).toBe(50);
      expect(clampedLow.humHarmonics).toBe(1);
      expect(clampedLow.humNotchDepthDb).toBe(0);
      expect(clampedLow.broadbandReductionDb).toBe(0);
      expect(clampedLow.noiseFloorDb).toBe(-70);
      expect(clampedLow.dialogueClarity).toBe(0);
      expect(clampedLow.highPassHz).toBe(0);

      const hostile = normalizeAudioNoiseReductionConfig({
        enabled: true,
        humFrequencyHz: 99 as unknown as 0,
        humHarmonics: Number.NaN,
        humNotchDepthDb: Number.POSITIVE_INFINITY,
        broadbandReductionDb: Number.NEGATIVE_INFINITY,
        noiseFloorDb: Number.NaN,
        dialogueClarity: Number.POSITIVE_INFINITY,
        highPassHz: Number.NaN,
      });

      expect(hostile.humFrequencyHz).toBe(0);
      expect(hostile.humHarmonics).toBe(2);
      expect(hostile.humNotchDepthDb).toBe(0);
      expect(hostile.broadbandReductionDb).toBe(0);
      expect(hostile.noiseFloorDb).toBe(-45);
      expect(hostile.dialogueClarity).toBe(0);
      expect(hostile.highPassHz).toBe(0);
    });

    it('is non-mutating, preserves identity on bypass, and significantly attenuates a pure 60 Hz & 50 Hz mains hum sine signal', () => {
      const sampleRate = 48000;
      const hum60 = makeSineBuffer(60, 0.5, sampleRate, 1.0);
      const snapshot = new Float32Array(hum60);

      // 1. Bypass returns non-mutating identity copy
      const bypassResult = applyAudioNoiseReduction(
        hum60,
        sampleRate,
        createBypassAudioNoiseReductionConfig(),
      );
      expect(Object.isFrozen(bypassResult)).toBe(true);
      expect(bypassResult.output).not.toBe(hum60);
      expect(bypassResult.output).toEqual(hum60);
      expect(hum60).toEqual(snapshot);
      expect(bypassResult.humNotchCount).toBe(0);
      expect(bypassResult.estimatedNoiseReductionDb).toBe(0);

      // 2. Pure 60 Hz sine hum notch attenuation (>= 12 dB reduction)
      const notch60Result = applyAudioNoiseReduction(hum60, sampleRate, {
        enabled: true,
        humFrequencyHz: 60,
        humHarmonics: 3,
        humNotchDepthDb: 20,
        broadbandReductionDb: 0,
        noiseFloorDb: -50,
        dialogueClarity: 0,
        highPassHz: 0,
      });
      expect(hum60).toEqual(snapshot);
      expect(notch60Result.humNotchCount).toBe(3);
      expect(notch60Result.estimatedNoiseReductionDb).toBeGreaterThan(12);
      expect(notch60Result.outputRmsDb).toBeLessThan(notch60Result.inputRmsDb - 12);

      // Steady-state tail attenuation is near the full 20 dB notch depth
      const steadyTailAttenDb =
        computeTailRmsDb(hum60, 24000) - computeTailRmsDb(notch60Result.output, 24000);
      expect(steadyTailAttenDb).toBeGreaterThan(17);

      // 3. Pure 50 Hz EU mains hum attenuation
      const hum50 = makeSineBuffer(50, 0.5, sampleRate, 1.0);
      const notch50Result = applyAudioNoiseReduction(hum50, sampleRate, {
        enabled: true,
        humFrequencyHz: 50,
        humHarmonics: 4,
        humNotchDepthDb: 18,
        broadbandReductionDb: 0,
        noiseFloorDb: -50,
        dialogueClarity: 0,
        highPassHz: 0,
      });
      expect(notch50Result.humNotchCount).toBe(4);
      expect(notch50Result.estimatedNoiseReductionDb).toBeGreaterThan(11);
    });

    it('attenuates low-level broadband noise floor while preserving louder speech and filters sub-80 Hz rumble', () => {
      const sampleRate = 48000;

      // 1. Low-level hiss below noiseFloorDb (-48 dBFS vs -35 dBFS threshold) gets attenuated
      const lowHiss = makeSineBuffer(2200, 0.0056, sampleRate, 0.4); // ~ -48 dBFS
      const broadbandResult = applyAudioNoiseReduction(lowHiss, sampleRate, {
        enabled: true,
        humFrequencyHz: 0,
        humHarmonics: 1,
        humNotchDepthDb: 0,
        broadbandReductionDb: 18,
        noiseFloorDb: -35,
        dialogueClarity: 0,
        highPassHz: 0,
      });
      expect(broadbandResult.estimatedNoiseReductionDb).toBeGreaterThan(10);

      // Louder speech tone (-12 dBFS, well above -35 dBFS floor) stays largely transparent
      const loudVoice = makeSineBuffer(800, 0.35, sampleRate, 0.4);
      const voiceResult = applyAudioNoiseReduction(loudVoice, sampleRate, {
        enabled: true,
        humFrequencyHz: 0,
        humHarmonics: 1,
        humNotchDepthDb: 0,
        broadbandReductionDb: 18,
        noiseFloorDb: -35,
        dialogueClarity: 0,
        highPassHz: 0,
      });
      expect(voiceResult.estimatedNoiseReductionDb).toBeLessThan(1.5);

      // 2. High-pass rumble filter at 120 Hz attenuates 25 Hz rumble strongly while leaving 1 kHz intact
      const rumble25 = makeSineBuffer(25, 0.4, sampleRate, 0.5);
      const rumbleResult = applyAudioNoiseReduction(rumble25, sampleRate, {
        enabled: true,
        humFrequencyHz: 0,
        humHarmonics: 1,
        humNotchDepthDb: 0,
        broadbandReductionDb: 0,
        noiseFloorDb: -50,
        dialogueClarity: 0,
        highPassHz: 120,
      });
      expect(rumbleResult.estimatedNoiseReductionDb).toBeGreaterThan(15);

      // 3. Empty buffer, invalid sampleRate, and hostile NaN/Infinity/extreme sample safety
      const emptyResult = applyAudioNoiseReduction(
        new Float32Array(0),
        sampleRate,
        getAudioNoiseReductionPresetById('clean-dialogue-60hz')!.config,
      );
      expect(emptyResult.output.length).toBe(0);
      expect(emptyResult.humNotchCount).toBe(0);

      const hostileSamples = new Float32Array([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        5.0,
        -5.0,
      ]);
      const invalidSr = applyAudioNoiseReduction(
        hostileSamples,
        Number.NaN,
        getAudioNoiseReductionPresetById('hiss-fan-remover')!.config,
      );
      for (let i = 0; i < invalidSr.output.length; i += 1) {
        expect(Number.isFinite(invalidSr.output[i])).toBe(true);
        expect(invalidSr.output[i]).toBeGreaterThanOrEqual(-1);
        expect(invalidSr.output[i]).toBeLessThanOrEqual(1);
      }

      const activeHostile = applyAudioNoiseReduction(
        hostileSamples,
        sampleRate,
        getAudioNoiseReductionPresetById('broadcast-rumble-cut')!.config,
      );
      for (let i = 0; i < activeHostile.output.length; i += 1) {
        expect(Number.isFinite(activeHostile.output[i])).toBe(true);
        expect(activeHostile.output[i]).toBeGreaterThanOrEqual(-1);
        expect(activeHostile.output[i]).toBeLessThanOrEqual(1);
      }
    });

    it('produces accessible live status summaries for bypass, curated presets, and custom configs', () => {
      expect(summarizeNoiseReductionConfig(createBypassAudioNoiseReductionConfig())).toContain(
        'Bypass',
      );

      const usSummary = summarizeNoiseReductionConfig(
        getAudioNoiseReductionPresetById('clean-dialogue-60hz')!.config,
      );
      expect(usSummary).toContain('US 60 Hz Hum + Podcast Voice');
      expect(usSummary).toContain('Hum 60 Hz ×3 (-18 dB)');
      expect(usSummary).toContain('HPF 80 Hz');
      expect(usSummary).toContain('Clarity 45%');

      const customSummary = summarizeNoiseReductionConfig({
        enabled: true,
        humFrequencyHz: 50,
        humHarmonics: 2,
        humNotchDepthDb: 14,
        broadbandReductionDb: 9,
        noiseFloorDb: -40,
        dialogueClarity: 55,
        highPassHz: 90,
      });
      expect(customSummary).toContain('Custom Denoise');
      expect(customSummary).toContain('Hum 50 Hz ×2 (-14 dB)');
      expect(customSummary).toContain('Broadband -9 dB');
      expect(customSummary).toContain('Clarity 55%');
    });
  });

  describe('2. Lazy AudioMixerPanel Noise Reduction & Hum Removal UI', () => {
    it('renders 4 aria-pressed presets, sliders, Bypass reset, collapse toggle, polite status, and preserves single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('audio-noise-reduction-panel'), {
        timeout: 15000,
      });
      expect(panel).toBeInTheDocument();

      // Single role="status" contract in AudioMixerPanel stays intact
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const us60Btn = screen.getByTestId('audio-noise-reduction-preset-clean-dialogue-60hz');
      const eu50Btn = screen.getByTestId('audio-noise-reduction-preset-eu-interview-50hz');
      const hissBtn = screen.getByTestId('audio-noise-reduction-preset-hiss-fan-remover');
      const rumbleBtn = screen.getByTestId('audio-noise-reduction-preset-broadcast-rumble-cut');

      expect(us60Btn).toHaveAttribute('aria-pressed', 'false');
      expect(eu50Btn).toHaveAttribute('aria-pressed', 'false');
      expect(hissBtn).toHaveAttribute('aria-pressed', 'false');
      expect(rumbleBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('audio-noise-reduction-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toContain('Bypass');

      // Select US 60 Hz Hum + Podcast Voice preset
      fireEvent.click(us60Btn);
      expect(us60Btn).toHaveAttribute('aria-pressed', 'true');
      expect(eu50Btn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('US 60 Hz Hum + Podcast Voice');
      expect(status.textContent).toContain('Hum 60 Hz ×3 (-18 dB)');

      // Select EU 50 Hz preset
      fireEvent.click(eu50Btn);
      expect(eu50Btn).toHaveAttribute('aria-pressed', 'true');
      expect(us60Btn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('EU 50 Hz Hum + Studio Clean');

      // Adjust Broadband, Clarity, and High-Pass sliders -> Custom Denoise
      fireEvent.change(screen.getByTestId('audio-noise-reduction-broadband'), {
        target: { value: '15' },
      });
      fireEvent.change(screen.getByTestId('audio-noise-reduction-clarity'), {
        target: { value: '65' },
      });
      fireEvent.change(screen.getByTestId('audio-noise-reduction-highpass'), {
        target: { value: '95' },
      });
      expect(eu50Btn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Custom Denoise');
      expect(status.textContent).toContain('Broadband -15 dB');
      expect(status.textContent).toContain('Clarity 65%');
      expect(status.textContent).toContain('HPF 95 Hz');

      // Reset to Bypass
      fireEvent.click(screen.getByTestId('audio-noise-reduction-reset'));
      expect(status.textContent).toContain('Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('audio-noise-reduction-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('audio-noise-reduction-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-noise-reduction-status')).toBeInTheDocument();
    });
  });

  describe('3. 520-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 107 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 520 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_107_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(520);

      for (const slug of WAVE_107_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(520);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(520);

      for (const slug of WAVE_107_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});

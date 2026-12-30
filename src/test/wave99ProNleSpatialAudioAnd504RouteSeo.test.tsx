import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_SPATIAL_AUDIO_PRESET_ID,
  SPATIAL_AUDIO_PRESETS,
  SPATIAL_AUDIO_PRESET_MAP,
  applyMidSideStereoWidth,
  applyPitchShiftBuffer,
  applyRoomReverb,
  createBypassSpatialAudioConfig,
  getSpatialAudioPreset,
  processSpatialAudioStereo,
  sanitizeSpatialAudioConfig,
  summarizeSpatialAudioConfig,
  type SpatialAudioPresetId,
} from '@/lib/spatialAudioDsp';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_99_GUIDE_SLUGS = [
  'denoise-low-light-video-and-add-35mm-film-grain-browser-privately',
  'add-room-reverb-stereo-width-and-pitch-shift-audio-browser-editor',
  'fix-skin-tones-and-video-exposure-in-browser-no-upload',
  'sharpen-soft-video-footage-with-unsharp-mask-clarity-browser',
] as const;

function countPositiveZeroCrossings(samples: Float32Array): number {
  let count = 0;
  for (let i = 1; i < samples.length; i += 1) {
    if (samples[i - 1] <= 0 && samples[i] > 0) {
      count += 1;
    }
  }
  return count;
}

describe('Wave 99 — Pro-NLE Spatial Audio DSP Engine + 504-Route Milestone SEO/AEO/GEO Expansion', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Spatial Audio DSP Engine (src/lib/spatialAudioDsp.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-free fallback', () => {
      expect(SPATIAL_AUDIO_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(SPATIAL_AUDIO_PRESETS)).toBe(true);
      expect(SPATIAL_AUDIO_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly SpatialAudioPresetId[] = [
        'intimate-studio-booth',
        'cinematic-hall',
        'mono-dialogue-focus',
        'bypass-dry',
      ];

      for (const id of expectedIds) {
        const preset = SPATIAL_AUDIO_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getSpatialAudioPreset(id)).toBe(preset);
      }

      expect(getSpatialAudioPreset('unknown').id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
      expect(getSpatialAudioPreset('').id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
      expect(getSpatialAudioPreset(null).id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
      expect(getSpatialAudioPreset(undefined).id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
      expect(getSpatialAudioPreset('__proto__').id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
      expect(getSpatialAudioPreset('constructor').id).toBe(DEFAULT_SPATIAL_AUDIO_PRESET_ID);
    });

    it('applies Mid-Side stereo width (0 = mono sum, 1 = identity, 2 = wide) and equal-power pan', () => {
      const left = new Float32Array([0.6, -0.4, 0.2, 0.8]);
      const right = new Float32Array([0.2, 0.4, -0.2, 0.0]);

      // width = 0 -> pure mono sum
      const mono = applyMidSideStereoWidth(left, right, 0, 0);
      for (let i = 0; i < left.length; i += 1) {
        const expectedMid = 0.5 * (left[i] + right[i]);
        expect(mono.left[i]).toBeCloseTo(expectedMid, 5);
        expect(mono.right[i]).toBeCloseTo(expectedMid, 5);
      }

      // width = 1, pan = 0 -> exact natural stereo identity
      const natural = applyMidSideStereoWidth(left, right, 1, 0);
      for (let i = 0; i < left.length; i += 1) {
        expect(natural.left[i]).toBeCloseTo(left[i], 6);
        expect(natural.right[i]).toBeCloseTo(right[i], 6);
      }

      // width = 2 -> side difference increases
      const wide = applyMidSideStereoWidth(left, right, 2, 0);
      const naturalDiff = Math.abs(natural.left[0] - natural.right[0]);
      const wideDiff = Math.abs(wide.left[0] - wide.right[0]);
      expect(wideDiff).toBeGreaterThan(naturalDiff);

      // Equal-power pan hard left (-1) mutes right channel; hard right (+1) mutes left channel
      const hardLeft = applyMidSideStereoWidth(left, right, 1, -1);
      const hardRight = applyMidSideStereoWidth(left, right, 1, 1);
      expect(hardLeft.right[0]).toBeCloseTo(0, 5);
      expect(hardLeft.left[0]).toBeGreaterThan(0);
      expect(hardRight.left[0]).toBeCloseTo(0, 5);
      expect(hardRight.right[0]).toBeGreaterThan(0);
    });

    it('synthesizes deterministic damped room reverb tails and safely guards empty/invalid sample rates', () => {
      const sampleRate = 48000;
      const len = 8192;
      const impulseL = new Float32Array(len);
      const impulseR = new Float32Array(len);
      impulseL[0] = 0.8;
      impulseR[0] = 0.8;

      const hallConfig = getSpatialAudioPreset('cinematic-hall').config;
      const wet1 = applyRoomReverb(impulseL, impulseR, sampleRate, hallConfig);
      const wet2 = applyRoomReverb(impulseL, impulseR, sampleRate, hallConfig);

      // Deterministic repeatability
      expect(wet1.left).toEqual(wet2.left);
      expect(wet1.right).toEqual(wet2.right);

      // Tail energy appears after delay taps and stays finite within [-1, 1]
      let tailEnergy = 0;
      for (let i = 1000; i < len; i += 1) {
        expect(Number.isFinite(wet1.left[i])).toBe(true);
        expect(Number.isFinite(wet1.right[i])).toBe(true);
        expect(Math.abs(wet1.left[i])).toBeLessThanOrEqual(1);
        expect(Math.abs(wet1.right[i])).toBeLessThanOrEqual(1);
        tailEnergy += Math.abs(wet1.left[i]) + Math.abs(wet1.right[i]);
      }
      expect(tailEnergy).toBeGreaterThan(0.1);

      // Invalid sampleRate or wet = 0 returns safe dry copy
      const invalidRate = applyRoomReverb(impulseL, impulseR, 0, hallConfig);
      expect(invalidRate.left[0]).toBeCloseTo(0.8, 5);
      expect(invalidRate.left[2000]).toBe(0);

      // Empty buffers return empty buffers
      const empty = applyRoomReverb(new Float32Array(0), new Float32Array(0), sampleRate, hallConfig);
      expect(empty.left.length).toBe(0);
      expect(empty.right.length).toBe(0);
    });

    it('pitch-shifts buffers accurately while preserving length and returning exact identity at 0 st', () => {
      const sampleRate = 48000;
      const len = 4800; // 0.1s
      const freq = 440;
      const sine = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        sine[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      }

      const baseCrossings = countPositiveZeroCrossings(sine);

      // Exact identity at 0 semitones
      const identity = applyPitchShiftBuffer(sine, 0);
      expect(identity.length).toBe(len);
      expect(identity).toEqual(sine);

      // +12 semitones doubles frequency (approx 2x zero crossings)
      const upOctave = applyPitchShiftBuffer(sine, 12);
      expect(upOctave.length).toBe(len);
      const upCrossings = countPositiveZeroCrossings(upOctave);
      expect(upCrossings).toBeGreaterThanOrEqual(baseCrossings * 1.9);
      expect(upCrossings).toBeLessThanOrEqual(baseCrossings * 2.1);

      // -12 semitones halves frequency (approx 0.5x zero crossings)
      const downOctave = applyPitchShiftBuffer(sine, -12);
      expect(downOctave.length).toBe(len);
      const downCrossings = countPositiveZeroCrossings(downOctave);
      expect(downCrossings).toBeGreaterThanOrEqual(baseCrossings * 0.45);
      expect(downCrossings).toBeLessThanOrEqual(baseCrossings * 0.55);

      // Empty buffer returns empty buffer
      expect(applyPitchShiftBuffer(new Float32Array(0), 5).length).toBe(0);
    });

    it('processes full stereo chain with exact bypass identity, soft clipping, NaN/mismatch safety, and summary readout', () => {
      const sampleRate = 48000;
      const left = new Float32Array([0.25, -0.5, 0.75, -0.1, 0.4]);
      const right = new Float32Array([-0.25, 0.5, 0.25, 0.3, -0.4]);

      // Exact identity on bypass-dry
      const bypassOut = processSpatialAudioStereo(
        left,
        right,
        sampleRate,
        createBypassSpatialAudioConfig(),
      );
      expect(bypassOut.left).toEqual(left);
      expect(bypassOut.right).toEqual(right);

      // Hostile NaN/Infinity/mismatched buffers never produce NaN or exceed [-1, 1]
      const hostileL = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, 5.0, -5.0, 0.5, 0.9]);
      const hostileR = new Float32Array([Number.NEGATIVE_INFINITY, 0.4, -3.0, 2.0]);
      const hostileConfig = sanitizeSpatialAudioConfig({
        stereoWidth: 99,
        pan: -50,
        reverbWet: 2,
        reverbDecaySec: 100,
        reverbPreDelayMs: -10,
        reverbDamping: Number.NaN,
        pitchSemitones: 42,
      });
      expect(hostileConfig.stereoWidth).toBe(2);
      expect(hostileConfig.pan).toBe(-1);
      expect(hostileConfig.reverbWet).toBe(1);
      expect(hostileConfig.reverbDecaySec).toBe(4);
      expect(hostileConfig.reverbPreDelayMs).toBe(0);
      expect(hostileConfig.pitchSemitones).toBe(12);

      const safeOut = processSpatialAudioStereo(hostileL, hostileR, sampleRate, hostileConfig);
      expect(safeOut.left.length).toBe(4);
      expect(safeOut.right.length).toBe(4);
      for (let i = 0; i < safeOut.left.length; i += 1) {
        expect(Number.isFinite(safeOut.left[i])).toBe(true);
        expect(Number.isFinite(safeOut.right[i])).toBe(true);
        expect(Math.abs(safeOut.left[i])).toBeLessThanOrEqual(1);
        expect(Math.abs(safeOut.right[i])).toBeLessThanOrEqual(1);
      }

      // Concise human-readable summaries
      expect(summarizeSpatialAudioConfig(createBypassSpatialAudioConfig())).toContain('Dry (Bypass)');
      expect(summarizeSpatialAudioConfig(getSpatialAudioPreset('cinematic-hall').config)).toContain(
        'Width 135%',
      );
      expect(summarizeSpatialAudioConfig(getSpatialAudioPreset('cinematic-hall').config)).toContain(
        'Reverb 35% (1.80s)',
      );
    });
  });

  describe('2. Lazy AudioMixerPanel Spatial Audio, Room Reverb & Pitch UI', () => {
    it('renders 4 presets, sliders, Reset, collapse toggle, polite status, and preserves single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('spatial-audio-panel'), {
        timeout: 5000,
      });
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in AudioMixerPanel remains intact
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const boothBtn = screen.getByTestId('spatial-audio-preset-intimate-studio-booth');
      const hallBtn = screen.getByTestId('spatial-audio-preset-cinematic-hall');
      const monoBtn = screen.getByTestId('spatial-audio-preset-mono-dialogue-focus');
      const dryBtn = screen.getByTestId('spatial-audio-preset-bypass-dry');

      expect(dryBtn).toHaveAttribute('aria-pressed', 'true');
      expect(boothBtn).toHaveAttribute('aria-pressed', 'false');
      expect(hallBtn).toHaveAttribute('aria-pressed', 'false');
      expect(monoBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('spatial-audio-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Dry (Bypass)');

      // Select Cinematic Hall preset
      fireEvent.click(hallBtn);
      expect(hallBtn).toHaveAttribute('aria-pressed', 'true');
      expect(dryBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Width 135%');
      expect(status.textContent).toContain('Reverb 35%');

      // Adjust Stereo Width, Reverb Wet, and Pitch sliders
      fireEvent.change(screen.getByTestId('spatial-audio-width'), { target: { value: '1.6' } });
      expect(status.textContent).toContain('Width 160%');

      fireEvent.change(screen.getByTestId('spatial-audio-reverb-wet'), { target: { value: '0.5' } });
      expect(status.textContent).toContain('Reverb 50%');

      fireEvent.change(screen.getByTestId('spatial-audio-pitch'), { target: { value: '3' } });
      expect(status.textContent).toContain('Pitch +3 st');

      // Reset back to Dry / Bypass
      fireEvent.click(screen.getByTestId('spatial-audio-reset'));
      expect(dryBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Dry (Bypass)');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('spatial-audio-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('spatial-audio-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('spatial-audio-status')).toBeInTheDocument();
    });
  });

  describe('3. 504-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 99 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 504 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_99_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(504);

      for (const slug of WAVE_99_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(504);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(504);

      for (const slug of WAVE_99_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});

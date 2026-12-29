import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  AUDIO_DSP_PRESETS,
  DEFAULT_TRACK_AUDIO_DSP,
  applyAudioDspToBuffer,
  computeAutoDuckingEnvelope,
  computeCompressorGainReductionDb,
  computeNoiseGateGainLinear,
  getAudioDspPresetConfig,
} from '@/lib/audioDspEngine';
import { useEditorStore } from '@/stores/editorStore';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

describe('Wave 71 — Broadcast Audio DSP Engine, Lazy AudioMixerPanel & 448-Route SEO', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('1. Zero-Dep Client-Side Broadcast Audio DSP & Auto-Ducking Engine', () => {
    it('computes smooth soft-knee compressor gain reduction with finite clamping', () => {
      // Below knee -> 0 dB reduction
      expect(computeCompressorGainReductionDb(-40, -18, 3, 6)).toBe(0);
      // Above threshold -> negative gain reduction matching ratio
      const above = computeCompressorGainReductionDb(-6, -18, 3, 6);
      expect(above).toBeCloseTo(-8, 4); // overshoot 12 dB * (1/3 - 1) = -8 dB
      // Inside soft knee -> smooth partial reduction between 0 and hard-knee
      const midKnee = computeCompressorGainReductionDb(-18, -18, 4, 6);
      expect(midKnee).toBeLessThan(0);
      expect(midKnee).toBeGreaterThan(-3);
      // Ratio 1:1 or non-finite inputs -> safe 0
      expect(computeCompressorGainReductionDb(-6, -18, 1, 6)).toBe(0);
      expect(computeCompressorGainReductionDb(Number.NaN, -18, 3, 6)).toBe(0);
    });

    it('computes smooth noise gate linear attenuation in [0, 1]', () => {
      expect(computeNoiseGateGainLinear(-12, -42, -40)).toBe(1);
      const midTransition = computeNoiseGateGainLinear(-45, -42, -40);
      expect(midTransition).toBeGreaterThan(0.01);
      expect(midTransition).toBeLessThan(1);
      const belowGate = computeNoiseGateGainLinear(-65, -42, -40);
      expect(belowGate).toBeCloseTo(0.01, 4); // -40 dB = 0.01 linear
      expect(computeNoiseGateGainLinear(Number.NaN, -42, -40)).toBeGreaterThanOrEqual(0);
      expect(computeNoiseGateGainLinear(Number.NaN, -42, -40)).toBeLessThanOrEqual(1);
    });

    it('computes smooth auto-ducking envelope during dialogue bursts and recovers during silence', () => {
      // Empty buffer safety
      expect(computeAutoDuckingEnvelope(new Float32Array(0), 0.02).length).toBe(0);

      // Silent buffer stays at unity gain (1.0)
      const silent = new Float32Array(25);
      const silentEnv = computeAutoDuckingEnvelope(silent, 0.02);
      for (let i = 0; i < silentEnv.length; i++) {
        expect(silentEnv[i]).toBeCloseTo(1, 5);
      }

      // 20 frames silence -> 40 frames loud dialogue -> 60 frames silence
      const dialogue = new Float32Array(120);
      for (let i = 20; i < 60; i++) {
        dialogue[i] = 0.5; // ~ -6 dBFS, well above -28 dBFS threshold
      }
      const env = computeAutoDuckingEnvelope(dialogue, 0.02, {
        thresholdDb: -28,
        duckDepthDb: -12,
        attackSeconds: 0.05,
        releaseSeconds: 0.25,
      });

      expect(env.length).toBe(120);
      expect(env[10]).toBeCloseTo(1, 5);
      // Should smoothly duck down during dialogue burst (~0.251 for -12 dB)
      expect(env[59]).toBeLessThan(0.35);
      expect(env[59]).toBeGreaterThan(0.2);
      // Should smoothly recover back toward 1.0 during trailing silence
      expect(env[119]).toBeGreaterThan(0.9);
      for (let i = 0; i < env.length; i++) {
        expect(Number.isFinite(env[i])).toBe(true);
        expect(env[i]).toBeGreaterThanOrEqual(0);
        expect(env[i]).toBeLessThanOrEqual(1);
      }
    });

    it('applies deterministic broadcast DSP with -1.0 dBFS brickwall ceiling and finite [-1, 1] bounds', () => {
      expect(AUDIO_DSP_PRESETS.map((p) => p.label)).toEqual([
        'Broadcast Voice',
        'Podcast Warm',
        'Music Bed',
        'Flat / Bypass',
      ]);

      const voicePreset = getAudioDspPresetConfig('broadcast-voice');
      expect(voicePreset.highPassHz).toBe(80);
      expect(voicePreset.midGainDb).toBe(2.5);
      expect(voicePreset.compressorRatio).toBe(3);
      expect(voicePreset.compressorThresholdDb).toBe(-18);
      expect(voicePreset.noiseGateThresholdDb).toBe(-42);

      // Hot signal with spikes and non-finite inputs
      const input = new Float32Array(256);
      for (let i = 0; i < input.length; i++) {
        input[i] = Math.sin((2 * Math.PI * 1000 * i) / 48000) * 3.5;
      }
      input[10] = Number.NaN;
      input[11] = Number.POSITIVE_INFINITY;
      input[12] = Number.NEGATIVE_INFINITY;

      const processed = applyAudioDspToBuffer(input, voicePreset, 48000);
      const ceiling = Math.pow(10, -1 / 20); // ~0.89125
      expect(processed.length).toBe(input.length);
      for (let i = 0; i < processed.length; i++) {
        expect(Number.isFinite(processed[i])).toBe(true);
        expect(Math.abs(processed[i])).toBeLessThanOrEqual(ceiling + 1e-5);
        expect(processed[i]).toBeGreaterThanOrEqual(-1);
        expect(processed[i]).toBeLessThanOrEqual(1);
      }

      // Bypass mode sanitizes & clamps without altering valid in-range samples
      const clean = new Float32Array([0.25, -0.5, 1.8, Number.NaN]);
      const bypassed = applyAudioDspToBuffer(clean, DEFAULT_TRACK_AUDIO_DSP);
      expect(bypassed[0]).toBeCloseTo(0.25, 5);
      expect(bypassed[1]).toBeCloseTo(-0.5, 5);
      expect(bypassed[2]).toBe(1);
      expect(bypassed[3]).toBe(0);
    });
  });

  describe('2. Single-Snapshot Undoable Store Audio DSP & Auto-Ducking Actions', () => {
    it('supports setTrackAudioDsp, applyTrackAudioPreset, and autoDuckMusicUnderDialogue with Undo/Redo & lock safety', () => {
      const store = useEditorStore.getState();
      expect(store.past.length).toBe(0);

      // 1. Apply preset (single snapshot)
      const applied = store.applyTrackAudioPreset('a1', 'broadcast-voice');
      expect(applied).toBe(true);
      expect(useEditorStore.getState().past.length).toBe(1);
      expect(useEditorStore.getState().trackAudioDsp.a1.presetId).toBe('broadcast-voice');
      expect(useEditorStore.getState().trackAudioDsp.a1.midGainDb).toBe(2.5);

      // 2. Patch custom EQ (single snapshot)
      const patched = useEditorStore.getState().setTrackAudioDsp('a1', { lowGainDb: 3.5 });
      expect(patched).toBe(true);
      expect(useEditorStore.getState().past.length).toBe(2);
      expect(useEditorStore.getState().trackAudioDsp.a1.lowGainDb).toBe(3.5);
      expect(useEditorStore.getState().trackAudioDsp.a1.presetId).toBe('custom');

      // 3. Auto-duck music track a1 under dialogue track v1 (single snapshot)
      const ducked = useEditorStore.getState().autoDuckMusicUnderDialogue('v1', 'a1', -14);
      expect(ducked).toBe(true);
      expect(useEditorStore.getState().past.length).toBe(3);
      expect(useEditorStore.getState().trackAudioDsp.a1.autoDuckEnabled).toBe(true);
      expect(useEditorStore.getState().trackAudioDsp.a1.autoDuckDepthDb).toBe(-14);
      expect(useEditorStore.getState().trackAudioDsp.a1.duckSourceTrackId).toBe('v1');
      expect(useEditorStore.getState().liveAnnouncement).toMatch(/Auto-ducked A1/i);

      // Undo all 3 steps and Redo back
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().trackAudioDsp.a1.autoDuckEnabled).toBe(false);
      expect(useEditorStore.getState().trackAudioDsp.a1.lowGainDb).toBe(3.5);

      useEditorStore.getState().undo();
      expect(useEditorStore.getState().trackAudioDsp.a1.presetId).toBe('broadcast-voice');

      useEditorStore.getState().undo();
      expect(useEditorStore.getState().trackAudioDsp.a1).toBeUndefined();

      useEditorStore.getState().redo();
      useEditorStore.getState().redo();
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().trackAudioDsp.a1.autoDuckEnabled).toBe(true);
      expect(useEditorStore.getState().trackAudioDsp.a1.autoDuckDepthDb).toBe(-14);

      // Locked track protection
      useEditorStore.getState().toggleTrackLock('a1');
      expect(useEditorStore.getState().applyTrackAudioPreset('a1', 'podcast-warm')).toBe(false);
      expect(useEditorStore.getState().setTrackAudioDsp('a1', { highGainDb: 4 })).toBe(false);
      expect(useEditorStore.getState().autoDuckMusicUnderDialogue('v1', 'a1', -10)).toBe(false);
    });
  });

  describe('3. Lazy AudioMixerPanel UI & Accessibility', () => {
    it('renders 4 aria-pressed presets, EQ/dynamics sliders, Auto-Duck button, and polite role="status" readout', async () => {
      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('audio-mixer-panel')).toBeInTheDocument();
      });
      // Flush React 18 passive effects (useSyncExternalStore / Zustand subscription)
      // that may still be queued on a macrotask right after Suspense commits.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const voiceBtn = screen.getByTestId('audio-dsp-preset-broadcast-voice');
      const podcastBtn = screen.getByTestId('audio-dsp-preset-podcast-warm');
      const musicBtn = screen.getByTestId('audio-dsp-preset-music-bed');
      const flatBtn = screen.getByTestId('audio-dsp-preset-flat');

      expect(flatBtn).toHaveAttribute('aria-pressed', 'true');
      expect(voiceBtn).toHaveAttribute('aria-pressed', 'false');
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(musicBtn).toHaveAttribute('aria-pressed', 'false');

      // Apply Podcast Warm preset
      fireEvent.click(podcastBtn);
      await waitFor(() => {
        expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
      });
      expect(screen.getByTestId('audio-mixer-status')).toHaveTextContent(/Podcast Warm/);

      // Adjust Low EQ slider
      const lowSlider = screen.getByTestId('mixer-eq-low') as HTMLInputElement;
      fireEvent.change(lowSlider, { target: { value: '4' } });
      expect(screen.getByTestId('audio-mixer-status')).toHaveTextContent(/\+4\.0 dB/);

      // Trigger 1-click Auto-Duck Music
      const autoDuckBtn = screen.getByTestId('mixer-auto-duck-button');
      fireEvent.click(autoDuckBtn);
      const statusEl = screen.getByRole('status');
      expect(statusEl).toHaveAttribute('aria-live', 'polite');
      expect(statusEl).toHaveTextContent(/Duck -12 dB/);
    });
  });

  describe('4. 448-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 71 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 448 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave71Slugs = [
        'sync-multicam-video-audio-waveform-browser-privately',
        'three-point-editing-in-out-lift-extract-browser-video-editor',
        'auto-duck-music-under-dialogue-parametric-eq-browser-privately',
        'animate-cubic-bezier-keyframes-browser-video-editor-no-upload',
      ];

      for (const slug of wave71Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(448);
      for (const slug of wave71Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(448);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(448);
    });
  });
});

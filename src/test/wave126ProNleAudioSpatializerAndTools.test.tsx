import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  AUDIO_SPATIALIZER_PRESETS,
  AUDIO_SPATIALIZER_PRESET_MAP,
  createBypassAudioSpatializerConfig,
  getAudioSpatializerPresetById,
  normalizeAudioSpatializerConfig,
  processStereoBuffersSpatializer,
  summarizeAudioSpatializerConfig,
  type AudioSpatializerMode,
} from '@/lib/audioSpatializerEngine';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 24,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasAudio: true,
  hasExtraFile: false,
};

function buildToolParams(
  config: FilterToolConfig,
  overrides?: Partial<ParamRecord>,
): ParamRecord {
  const entries: Array<[string, string | number | boolean]> = config.params.map((param) => [
    param.id,
    param.defaultValue,
  ]);
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) {
        entries.push([k, v]);
      }
    }
  }
  return Object.fromEntries(entries);
}

/**
 * Generates deterministic stereo test buffers with distinct left/right harmonic content.
 */
function createStereoTonePair(length = 2048, sampleRate = 48000): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const monoBass = 0.25 * Math.sin(2 * Math.PI * 80 * t);
    const leftLead = 0.3 * Math.sin(2 * Math.PI * 440 * t);
    const rightLead = 0.3 * Math.sin(2 * Math.PI * 660 * t + 0.4);
    left[i] = monoBass + leftLead;
    right[i] = monoBass + rightLead;
  }
  return { left, right };
}

describe('Wave 126 — Pro-NLE Phase 53: Audio Spatializer, Stereo Width & Haas Panning Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Spatializer Engine (src/lib/audioSpatializerEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(AUDIO_SPATIALIZER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_SPATIALIZER_PRESETS)).toBe(true);
      expect(AUDIO_SPATIALIZER_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'wide-cinema-stage',
        'haas-vocal-doubler',
        'binaural-headphone-depth',
        'podcast-mono-safe-focus',
      ] as const;

      for (const id of expectedIds) {
        const preset = AUDIO_SPATIALIZER_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getAudioSpatializerPresetById(id)).toBe(preset);
      }

      const firstPreset = AUDIO_SPATIALIZER_PRESETS[0];
      expect(firstPreset.id).toBe('wide-cinema-stage');
      expect(firstPreset.config.mode).toBe('mid-side-widener');

      expect(getAudioSpatializerPresetById('__proto__')).toBe(firstPreset);
      expect(getAudioSpatializerPresetById('constructor')).toBe(firstPreset);
      expect(getAudioSpatializerPresetById('toString')).toBe(firstPreset);
      expect(getAudioSpatializerPresetById('nonexistent-preset')).toBe(firstPreset);
      expect(getAudioSpatializerPresetById('')).toBe(firstPreset);

      const bypass = createBypassAudioSpatializerConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.dryWetPct).toBe(0);
      expect(bypass.stereoWidthPct).toBe(100);
      expect(bypass.haasDelayMs).toBe(0);
      expect(bypass.panPosition).toBe(0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeAudioSpatializerConfig({
        enabled: true,
        mode: 'invalid-mode' as unknown as AudioSpatializerMode,
        stereoWidthPct: Number.NaN,
        haasDelayMs: Number.POSITIVE_INFINITY,
        panPosition: Number.NEGATIVE_INFINITY,
        bassMonoHz: 999,
        dryWetPct: -50,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('mid-side-widener');
      expect(sanitized.stereoWidthPct).toBe(100);
      expect(sanitized.haasDelayMs).toBe(0);
      expect(sanitized.panPosition).toBe(0);
      expect(sanitized.bassMonoHz).toBe(300);
      expect(sanitized.dryWetPct).toBe(0);

      const clampedHigh = normalizeAudioSpatializerConfig({
        enabled: true,
        mode: 'haas-precedence',
        stereoWidthPct: 500,
        haasDelayMs: 120,
        panPosition: 250,
        bassMonoHz: 450,
        dryWetPct: 180,
      });
      expect(clampedHigh.mode).toBe('haas-precedence');
      expect(clampedHigh.stereoWidthPct).toBe(200);
      expect(clampedHigh.haasDelayMs).toBe(30);
      expect(clampedHigh.panPosition).toBe(100);
      expect(clampedHigh.bassMonoHz).toBe(300);
      expect(clampedHigh.dryWetPct).toBe(100);

      const clampedLow = normalizeAudioSpatializerConfig({
        enabled: true,
        mode: 'binaural-stage',
        stereoWidthPct: -40,
        haasDelayMs: -10,
        panPosition: -250,
        bassMonoHz: -15,
        dryWetPct: -5,
      });
      expect(clampedLow.mode).toBe('binaural-stage');
      expect(clampedLow.stereoWidthPct).toBe(0);
      expect(clampedLow.haasDelayMs).toBe(0);
      expect(clampedLow.panPosition).toBe(-100);
      expect(clampedLow.bassMonoHz).toBe(0);
      expect(clampedLow.dryWetPct).toBe(0);

      expect(normalizeAudioSpatializerConfig(null)).toEqual(createBypassAudioSpatializerConfig());
      expect(normalizeAudioSpatializerConfig(undefined)).toEqual(
        createBypassAudioSpatializerConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, empty buffers, or invalid sample rate', () => {
      const { left, right } = createStereoTonePair(512, 48000);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypassRes = processStereoBuffersSpatializer(
        left,
        right,
        48000,
        createBypassAudioSpatializerConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(bypassRes.left).not.toBe(left);
      expect(bypassRes.right).not.toBe(right);
      expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));
      expect(bypassRes.phaseCorrelation).toBeGreaterThanOrEqual(-1);
      expect(bypassRes.phaseCorrelation).toBeLessThanOrEqual(1);
      expect(Number.isFinite(bypassRes.peakDb)).toBe(true);

      const emptyRes = processStereoBuffersSpatializer(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        getAudioSpatializerPresetById('wide-cinema-stage').config,
      );
      expect(emptyRes.left).toHaveLength(0);
      expect(emptyRes.right).toHaveLength(0);
      expect(emptyRes.phaseCorrelation).toBe(1);
      expect(emptyRes.monoSafe).toBe(true);

      const badRateRes = processStereoBuffersSpatializer(
        left,
        right,
        Number.NaN,
        getAudioSpatializerPresetById('wide-cinema-stage').config,
      );
      expect(Array.from(badRateRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(badRateRes.right)).toEqual(Array.from(rightSnapshot));
    });

    it('processes all 4 presets deterministically without mutating inputs and bounds phaseCorrelation in [-1, 1]', () => {
      const { left, right } = createStereoTonePair(2048, 48000);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      for (const preset of AUDIO_SPATIALIZER_PRESETS) {
        const resA = processStereoBuffersSpatializer(left, right, 48000, preset.config);
        const resB = processStereoBuffersSpatializer(left, right, 48000, preset.config);

        expect(Object.isFrozen(resA)).toBe(true);
        expect(resA.left).not.toBe(left);
        expect(resA.right).not.toBe(right);
        expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
        expect(Array.from(right)).toEqual(Array.from(rightSnapshot));

        // Deterministic output
        expect(Array.from(resA.left)).toEqual(Array.from(resB.left));
        expect(Array.from(resA.right)).toEqual(Array.from(resB.right));
        expect(resA.phaseCorrelation).toBe(resB.phaseCorrelation);
        expect(resA.monoSafe).toBe(resB.monoSafe);
        expect(resA.peakDb).toBe(resB.peakDb);

        // Metrics within valid bounds
        expect(resA.phaseCorrelation).toBeGreaterThanOrEqual(-1);
        expect(resA.phaseCorrelation).toBeLessThanOrEqual(1);
        expect(typeof resA.monoSafe).toBe('boolean');
        expect(Number.isFinite(resA.peakDb)).toBe(true);
        expect(resA.peakDb).toBeLessThanOrEqual(0.01);

        // Actually transformed the signal relative to bypass
        let diffSum = 0;
        for (let i = 0; i < resA.left.length; i += 1) {
          diffSum += Math.abs(resA.left[i] - left[i]) + Math.abs(resA.right[i] - right[i]);
        }
        expect(diffSum).toBeGreaterThan(1);
      }

      // Hard-left constant-power panning puts energy in left channel and silences right
      const hardLeft = processStereoBuffersSpatializer(left, right, 48000, {
        enabled: true,
        mode: 'mid-side-widener',
        stereoWidthPct: 100,
        haasDelayMs: 0,
        panPosition: -100,
        bassMonoHz: 0,
        dryWetPct: 100,
      });
      let maxRight = 0;
      let maxLeft = 0;
      for (let i = 0; i < hardLeft.left.length; i += 1) {
        maxLeft = Math.max(maxLeft, Math.abs(hardLeft.left[i]));
        maxRight = Math.max(maxRight, Math.abs(hardLeft.right[i]));
      }
      expect(maxLeft).toBeGreaterThan(0.2);
      expect(maxRight).toBeLessThan(1e-5);

      // Podcast mono-safe preset preserves strong positive phase correlation
      const podcastRes = processStereoBuffersSpatializer(
        left,
        right,
        48000,
        getAudioSpatializerPresetById('podcast-mono-safe-focus').config,
      );
      expect(podcastRes.monoSafe).toBe(true);
      expect(podcastRes.phaseCorrelation).toBeGreaterThan(0.4);
    });

    it('formats concise deterministic summaries for bypass and all 4 studio presets', () => {
      expect(summarizeAudioSpatializerConfig(createBypassAudioSpatializerConfig())).toBe(
        'Bypass (native stereo image)',
      );
      expect(
        summarizeAudioSpatializerConfig(getAudioSpatializerPresetById('wide-cinema-stage').config),
      ).toBe('Mid/Side Widener · Width 145% · Haas 6ms · Pan Center · Bass Mono 110Hz · Mix 75%');
      expect(
        summarizeAudioSpatializerConfig(getAudioSpatializerPresetById('haas-vocal-doubler').config),
      ).toBe('Haas Precedence · Width 120% · Haas 14ms · Pan Center · Bass Mono 140Hz · Mix 65%');
      expect(
        summarizeAudioSpatializerConfig(
          getAudioSpatializerPresetById('binaural-headphone-depth').config,
        ),
      ).toBe('Binaural Stage · Width 125% · Haas 4ms · Pan Center · Bass Mono 90Hz · Mix 80%');
      expect(
        summarizeAudioSpatializerConfig(
          getAudioSpatializerPresetById('podcast-mono-safe-focus').config,
        ),
      ).toBe('Mono-Safe Podcast · Width 65% · Haas 0ms · Pan Center · Bass Mono 180Hz · Mix 100%');
    });
  });

  describe('2. Lazy AudioMixerPanel 100% Astryx Audio Spatializer & Haas Panning UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onAudioSpatializerChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading mixer...</div>}>
            <LazyAudioMixerPanel onAudioSpatializerChange={onAudioSpatializerChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId('audio-spatializer-panel', {}, { timeout: 5000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: AudioMixerPanel must expose exactly 1 role="status" (audio-mixer-status)
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

      const status = screen.getByTestId('audio-spatializer-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (native stereo image)');

      // Select Wide Cinema Stage preset
      const wideBtn = screen.getByTestId('audio-spatializer-preset-wide-cinema-stage');
      expect(wideBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(wideBtn);

      await waitFor(() => {
        expect(wideBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe(
          'Mid/Side Widener · Width 145% · Haas 6ms · Pan Center · Bass Mono 110Hz · Mix 75%',
        );
      });
      expect(onAudioSpatializerChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('audio-spatializer-width-slider'), {
        target: { value: '160' },
      });
      expect(wideBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Width 160%');

      fireEvent.change(screen.getByTestId('audio-spatializer-haas-slider'), {
        target: { value: '12.5' },
      });
      expect(status.textContent).toContain('Haas 12.5ms');

      fireEvent.change(screen.getByTestId('audio-spatializer-pan-slider'), {
        target: { value: '-25' },
      });
      expect(status.textContent).toContain('Pan L25');

      fireEvent.change(screen.getByTestId('audio-spatializer-mix-slider'), {
        target: { value: '85' },
      });
      expect(status.textContent).toContain('Mix 85%');

      expect(onAudioSpatializerChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          stereoWidthPct: 160,
          haasDelayMs: 12.5,
          panPosition: -25,
          dryWetPct: 85,
        }),
        'Mid/Side Widener · Width 160% · Haas 12.5ms · Pan L25 · Bass Mono 110Hz · Mix 85%',
      );

      // Switch to Podcast Mono-Safe Focus preset
      const podcastBtn = screen.getByTestId('audio-spatializer-preset-podcast-mono-safe-focus');
      fireEvent.click(podcastBtn);
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe(
        'Mono-Safe Podcast · Width 65% · Haas 0ms · Pan Center · Bass Mono 180Hz · Mix 100%',
      );

      // Bypass reset
      fireEvent.click(screen.getByTestId('audio-spatializer-reset'));
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (native stereo image)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('audio-spatializer-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('audio-spatializer-width-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-spatializer-width-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (StackVerticalTool & Grid2x2Tool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'studio-mix.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-studio-mix',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'studio-mix.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on StackVerticalTool and Grid2x2Tool', () => {
      const stackVertical = COMBINE_EXTRACT_CONFIGS.StackVerticalTool;
      const grid2x2 = COMBINE_EXTRACT_CONFIGS.Grid2x2Tool;

      for (const tool of [stackVertical, grid2x2]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const stackStatus = stackVertical.getLiveStatus!(
        buildToolParams(stackVertical, { width: '1080', crf: 18 }),
        { ...MOCK_CTX, extraVideoCount: 1 },
      );
      expect(stackStatus).toBe('Stack Vertical · 1080px Full HD Vertical · 2-Clip Stack · CRF 18');

      const stackFallback = stackVertical.getLiveStatus!(
        buildToolParams(stackVertical, { width: '__proto__', crf: 20 }),
        MOCK_CTX,
      );
      expect(stackFallback).toBe('Stack Vertical · 720px Fast Vertical · Self-Stack · CRF 20');

      const gridStatus = grid2x2.getLiveStatus!(
        buildToolParams(grid2x2, { cellWidth: 960, cellHeight: 540, crf: 18 }),
        { ...MOCK_CTX, extraVideoCount: 3 },
      );
      expect(gridStatus).toBe('2×2 Grid · Full HD 16:9 Quad (1920×1080) · 4/4 Clips · CRF 18');

      const gridCustom = grid2x2.getLiveStatus!(
        buildToolParams(grid2x2, { cellWidth: 400, cellHeight: 300, crf: 22 }),
        MOCK_CTX,
      );
      expect(gridCustom).toBe('2×2 Grid · Custom Mosaic (800×600) · 1/4 Clips · CRF 22');
    });

    it('renders StackVerticalTool and Grid2x2Tool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.StackVerticalTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const fhdStackBtn = screen.getByRole('button', { name: 'Full HD Vertical (1080px)' });
      fireEvent.click(fhdStackBtn);
      expect(fhdStackBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Stack Vertical · 1080px Full HD Vertical · Self-Stack · CRF 18/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.Grid2x2Tool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const squareBtn = screen.getByRole('button', { name: 'Square Social 2×2 (540×540)' });
      fireEvent.click(squareBtn);
      expect(squareBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/2×2 Grid · Square Social 2×2 \(1080×1080\) · 1\/4 Clips · CRF 20/),
      ).toBeInTheDocument();
    });
  });
});

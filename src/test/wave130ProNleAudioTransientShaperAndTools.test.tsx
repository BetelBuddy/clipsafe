import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  AUDIO_TRANSIENT_SHAPER_PRESETS,
  AUDIO_TRANSIENT_SHAPER_PRESET_MAP,
  createBypassAudioTransientShaperConfig,
  getAudioTransientShaperPresetById,
  normalizeAudioTransientShaperConfig,
  processStereoBuffersTransientShaper,
  summarizeAudioTransientShaperConfig,
  type TransientShaperMode,
} from '@/lib/audioTransientShaperEngine';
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
 * Generates a deterministic synthetic drum-like stereo buffer:
 * - Silence lead-in (0..479)
 * - Sharp transient attack burst (480..960, ~10ms at 48 kHz)
 * - Decaying room-reverb sustain tail (960..8191, ~150ms at 48 kHz)
 */
function createImpulseAndTailPair(
  length = 8192,
  sampleRate = 48000,
  amplitude = 0.35,
): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const onset = 480;
  for (let i = onset; i < length; i += 1) {
    const dt = (i - onset) / sampleRate;
    const attackEnv = i < onset + 480 ? 1.0 : Math.exp(-dt * 12);
    const carrierL = Math.sin(2 * Math.PI * 220 * dt) * 0.7 + Math.sin(2 * Math.PI * 1400 * dt) * 0.3;
    const carrierR =
      Math.sin(2 * Math.PI * 220 * dt + 0.25) * 0.7 + Math.sin(2 * Math.PI * 1450 * dt) * 0.3;
    left[i] = amplitude * attackEnv * carrierL;
    right[i] = amplitude * attackEnv * carrierR;
  }
  return { left, right };
}

function computeWindowRms(buf: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / count);
}

describe('Wave 130 — Pro-NLE Phase 55: Audio Transient Shaper, Punch & Sustain Dynamics Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Transient Shaper Engine (src/lib/audioTransientShaperEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(AUDIO_TRANSIENT_SHAPER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_TRANSIENT_SHAPER_PRESETS)).toBe(true);
      expect(AUDIO_TRANSIENT_SHAPER_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'snappy-drum-punch',
        'tight-room-dereverb',
        'crisp-vocal-consonants',
        'cinematic-foley-impact',
      ] as const;

      for (const id of expectedIds) {
        const preset = AUDIO_TRANSIENT_SHAPER_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getAudioTransientShaperPresetById(id)).toBe(preset);
      }

      const firstPreset = AUDIO_TRANSIENT_SHAPER_PRESETS[0];
      expect(firstPreset.id).toBe('snappy-drum-punch');
      expect(firstPreset.config).toEqual({
        enabled: true,
        mode: 'punch-attack',
        attackDb: 6,
        sustainDb: -1.5,
        sensitivity: 0.65,
        outputCeilingDb: -0.5,
        mix: 0.9,
      });

      expect(getAudioTransientShaperPresetById('__proto__')).toBe(firstPreset);
      expect(getAudioTransientShaperPresetById('constructor')).toBe(firstPreset);
      expect(getAudioTransientShaperPresetById('toString')).toBe(firstPreset);
      expect(getAudioTransientShaperPresetById('unknown-preset')).toBe(firstPreset);
      expect(getAudioTransientShaperPresetById('')).toBe(firstPreset);

      const bypass = createBypassAudioTransientShaperConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.attackDb).toBe(0);
      expect(bypass.sustainDb).toBe(0);
      expect(bypass.mix).toBe(0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeAudioTransientShaperConfig({
        enabled: true,
        mode: 'invalid-mode' as unknown as TransientShaperMode,
        attackDb: Number.NaN,
        sustainDb: Number.POSITIVE_INFINITY,
        sensitivity: Number.NEGATIVE_INFINITY,
        outputCeilingDb: 12,
        mix: -0.5,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('punch-attack');
      expect(sanitized.attackDb).toBe(0);
      expect(sanitized.sustainDb).toBe(0);
      expect(sanitized.sensitivity).toBe(0.5);
      expect(sanitized.outputCeilingDb).toBe(0);
      expect(sanitized.mix).toBe(0);

      const clampedHigh = normalizeAudioTransientShaperConfig({
        enabled: true,
        mode: 'percussion-snap',
        attackDb: 40,
        sustainDb: 25,
        sensitivity: 3,
        outputCeilingDb: 5,
        mix: 4,
      });
      expect(clampedHigh.mode).toBe('percussion-snap');
      expect(clampedHigh.attackDb).toBe(12);
      expect(clampedHigh.sustainDb).toBe(12);
      expect(clampedHigh.sensitivity).toBe(1);
      expect(clampedHigh.outputCeilingDb).toBe(0);
      expect(clampedHigh.mix).toBe(1);

      const clampedLow = normalizeAudioTransientShaperConfig({
        enabled: true,
        mode: 'de-reverb-tighten',
        attackDb: -40,
        sustainDb: -30,
        sensitivity: -2,
        outputCeilingDb: -24,
        mix: -1,
      });
      expect(clampedLow.mode).toBe('de-reverb-tighten');
      expect(clampedLow.attackDb).toBe(-12);
      expect(clampedLow.sustainDb).toBe(-12);
      expect(clampedLow.sensitivity).toBe(0);
      expect(clampedLow.outputCeilingDb).toBe(-6);
      expect(clampedLow.mix).toBe(0);

      expect(normalizeAudioTransientShaperConfig(null)).toEqual(
        createBypassAudioTransientShaperConfig(),
      );
      expect(normalizeAudioTransientShaperConfig(undefined)).toEqual(
        createBypassAudioTransientShaperConfig(),
      );
    });

    it('returns exact non-mutating copies on bypass, zero shaping, empty buffers, or invalid sample rate', () => {
      const { left, right } = createImpulseAndTailPair(1024, 48000);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypassRes = processStereoBuffersTransientShaper(
        left,
        right,
        48000,
        createBypassAudioTransientShaperConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(bypassRes.left).not.toBe(left);
      expect(bypassRes.right).not.toBe(right);
      expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));
      expect(bypassRes.peakOutDb).toBe(bypassRes.peakInDb);
      expect(bypassRes.transientActivityPct).toBe(0);

      const zeroShapingRes = processStereoBuffersTransientShaper(left, right, 48000, {
        enabled: true,
        mode: 'punch-attack',
        attackDb: 0,
        sustainDb: 0,
        sensitivity: 0.7,
        outputCeilingDb: -0.5,
        mix: 1,
      });
      expect(Array.from(zeroShapingRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(zeroShapingRes.right)).toEqual(Array.from(rightSnapshot));
      expect(zeroShapingRes.transientActivityPct).toBe(0);

      const emptyRes = processStereoBuffersTransientShaper(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        getAudioTransientShaperPresetById('snappy-drum-punch').config,
      );
      expect(emptyRes.left).toHaveLength(0);
      expect(emptyRes.right).toHaveLength(0);
      expect(emptyRes.peakInDb).toBe(-120);
      expect(emptyRes.peakOutDb).toBe(-120);
      expect(emptyRes.transientActivityPct).toBe(0);

      const badRateRes = processStereoBuffersTransientShaper(
        left,
        right,
        Number.NaN,
        getAudioTransientShaperPresetById('snappy-drum-punch').config,
      );
      expect(Array.from(badRateRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(badRateRes.right)).toEqual(Array.from(rightSnapshot));
    });

    it('boosts transient attack energy, tightens sustain tail, enforces outputCeilingDb, and stays deterministic', () => {
      const { left, right } = createImpulseAndTailPair(8192, 48000, 0.3);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const dryAttackRms = computeWindowRms(left, 480, 960);
      const drySustainRms = computeWindowRms(left, 2400, 6400);

      // Positive attack boost increases initial transient burst RMS
      const punchResA = processStereoBuffersTransientShaper(
        left,
        right,
        48000,
        getAudioTransientShaperPresetById('snappy-drum-punch').config,
      );
      const punchResB = processStereoBuffersTransientShaper(
        left,
        right,
        48000,
        getAudioTransientShaperPresetById('snappy-drum-punch').config,
      );

      expect(Object.isFrozen(punchResA)).toBe(true);
      expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
      expect(Array.from(punchResA.left)).toEqual(Array.from(punchResB.left));
      expect(Array.from(punchResA.right)).toEqual(Array.from(punchResB.right));
      expect(punchResA.transientActivityPct).toBeGreaterThan(0);
      expect(punchResA.transientActivityPct).toBeLessThanOrEqual(100);

      const punchAttackRms = computeWindowRms(punchResA.left, 480, 960);
      expect(punchAttackRms).toBeGreaterThan(dryAttackRms * 1.15);

      // Negative sustain reduction significantly attenuates decaying room tail
      const dereverbRes = processStereoBuffersTransientShaper(
        left,
        right,
        48000,
        getAudioTransientShaperPresetById('tight-room-dereverb').config,
      );
      const dereverbSustainRms = computeWindowRms(dereverbRes.left, 2400, 6400);
      expect(dereverbSustainRms).toBeLessThan(drySustainRms * 0.78);

      // Ceiling safety: loud transient driven with +12 dB attack must never exceed outputCeilingDb
      const loud = createImpulseAndTailPair(4096, 48000, 0.92);
      const limitedRes = processStereoBuffersTransientShaper(loud.left, loud.right, 48000, {
        enabled: true,
        mode: 'percussion-snap',
        attackDb: 12,
        sustainDb: 6,
        sensitivity: 1,
        outputCeilingDb: -3,
        mix: 1,
      });
      expect(limitedRes.peakOutDb).toBeLessThanOrEqual(-2.99);
      const ceilingLinear = Math.pow(10, -3 / 20);
      for (let i = 0; i < limitedRes.left.length; i += 1) {
        expect(Math.abs(limitedRes.left[i])).toBeLessThanOrEqual(ceilingLinear + 1e-6);
        expect(Math.abs(limitedRes.right[i])).toBeLessThanOrEqual(ceilingLinear + 1e-6);
      }
    });

    it('formats concise deterministic summaries for bypass and all 4 studio presets', () => {
      expect(summarizeAudioTransientShaperConfig(createBypassAudioTransientShaperConfig())).toBe(
        'Bypass (unshaped dynamics)',
      );
      expect(
        summarizeAudioTransientShaperConfig(
          getAudioTransientShaperPresetById('snappy-drum-punch').config,
        ),
      ).toBe('Punch Attack · Atk +6.0 dB · Sus -1.5 dB · 90% mix');
      expect(
        summarizeAudioTransientShaperConfig(
          getAudioTransientShaperPresetById('tight-room-dereverb').config,
        ),
      ).toBe('De-Reverb Tighten · Atk +1.0 dB · Sus -8.0 dB · 85% mix');
      expect(
        summarizeAudioTransientShaperConfig(
          getAudioTransientShaperPresetById('crisp-vocal-consonants').config,
        ),
      ).toBe('Dialogue Crisp · Atk +3.5 dB · Sus -2.5 dB · 80% mix');
      expect(
        summarizeAudioTransientShaperConfig(
          getAudioTransientShaperPresetById('cinematic-foley-impact').config,
        ),
      ).toBe('Percussion Snap · Atk +8.0 dB · Sus +2.0 dB · 95% mix');
    });
  });

  describe('2. Lazy AudioMixerPanel 100% Astryx Transient Shaper & Punch UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onAudioTransientShaperChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading mixer...</div>}>
            <LazyAudioMixerPanel onAudioTransientShaperChange={onAudioTransientShaperChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'audio-transient-shaper-panel',
        {},
        { timeout: 5000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: AudioMixerPanel must expose exactly 1 role="status" (audio-mixer-status)
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

      const status = screen.getByTestId('audio-transient-shaper-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (unshaped dynamics)');

      // Select Snappy Drum Punch preset
      const drumBtn = screen.getByTestId('audio-transient-shaper-preset-snappy-drum-punch');
      expect(drumBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(drumBtn);

      await waitFor(() => {
        expect(drumBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Punch Attack · Atk +6.0 dB · Sus -1.5 dB · 90% mix');
      });
      expect(onAudioTransientShaperChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('audio-transient-shaper-attack-slider'), {
        target: { value: '7.5' },
      });
      expect(drumBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Atk +7.5 dB');

      fireEvent.change(screen.getByTestId('audio-transient-shaper-sustain-slider'), {
        target: { value: '-4' },
      });
      expect(status.textContent).toContain('Sus -4.0 dB');

      fireEvent.change(screen.getByTestId('audio-transient-shaper-sensitivity-slider'), {
        target: { value: '82' },
      });

      fireEvent.change(screen.getByTestId('audio-transient-shaper-mix-slider'), {
        target: { value: '75' },
      });
      expect(status.textContent).toContain('75% mix');

      expect(onAudioTransientShaperChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          attackDb: 7.5,
          sustainDb: -4,
          sensitivity: 0.82,
          mix: 0.75,
        }),
        'Punch Attack · Atk +7.5 dB · Sus -4.0 dB · 75% mix',
      );

      // Switch to Tight Room De-Reverb preset
      const dereverbBtn = screen.getByTestId('audio-transient-shaper-preset-tight-room-dereverb');
      fireEvent.click(dereverbBtn);
      expect(dereverbBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('De-Reverb Tighten · Atk +1.0 dB · Sus -8.0 dB · 85% mix');

      // Bypass reset
      fireEvent.click(screen.getByTestId('audio-transient-shaper-reset'));
      expect(dereverbBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (unshaped dynamics)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('audio-transient-shaper-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('audio-transient-shaper-attack-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-transient-shaper-attack-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (ThumbnailGridTool & FrameCountTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'transient-test.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-transient-test',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'transient-test.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on ThumbnailGridTool and FrameCountTool', () => {
      const thumbGrid = COMBINE_EXTRACT_CONFIGS.ThumbnailGridTool;
      const frameCount = COMBINE_EXTRACT_CONFIGS.FrameCountTool;

      for (const tool of [thumbGrid, frameCount]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const thumbStatus = thumbGrid.getLiveStatus!(
        buildToolParams(thumbGrid, { cols: 5, rows: 4, tileWidth: 256, padding: 4 }),
        MOCK_CTX,
      );
      expect(thumbStatus).toBe(
        'Contact Sheet · Detailed 5×4 Overview (5×4, 20 frames) · 256px tiles · 4px gap',
      );

      const thumbCustom = thumbGrid.getLiveStatus!(
        buildToolParams(thumbGrid, { cols: 7, rows: 2, tileWidth: 320, padding: 8 }),
        MOCK_CTX,
      );
      expect(thumbCustom).toBe('Contact Sheet · Custom Grid (7×2, 14 frames) · 320px tiles · 8px gap');

      const analyzeStatus = frameCount.getLiveStatus!(
        buildToolParams(frameCount, { mode: 'analyze' }),
        MOCK_CTX,
      );
      expect(analyzeStatus).toBe('Frame Counter · Analyze Frame Count & FPS · 1920×1080');

      const burnStatus = frameCount.getLiveStatus!(
        buildToolParams(frameCount, { mode: 'burn', position: 'bottom-right', fontSize: 40 }),
        MOCK_CTX,
      );
      expect(burnStatus).toBe('Frame Counter · Burn Frame Counter · Bottom Right · 40px');

      const fallbackStatus = frameCount.getLiveStatus!(
        buildToolParams(frameCount, { mode: '__proto__', position: 'constructor' }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toBe('Frame Counter · Analyze Frame Count & FPS · 1920×1080');
    });

    it('renders ThumbnailGridTool and FrameCountTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.ThumbnailGridTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const overviewBtn = screen.getByRole('button', { name: 'Detailed 5×4 Overview (20 Frames)' });
      fireEvent.click(overviewBtn);
      expect(overviewBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Contact Sheet · Detailed 5×4 Overview \(5×4, 20 frames\) · 256px tiles · 4px gap/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.FrameCountTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const vfxBtn = screen.getByRole('button', { name: 'VFX Review Bottom-Right (40px)' });
      fireEvent.click(vfxBtn);
      expect(vfxBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Frame Counter · Burn Frame Counter · Bottom Right · 40px/),
      ).toBeInTheDocument();
    });
  });
});

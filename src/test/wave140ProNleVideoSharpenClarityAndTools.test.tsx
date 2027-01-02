import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  VIDEO_SHARPEN_CLARITY_PRESETS,
  VIDEO_SHARPEN_CLARITY_PRESET_MAP,
  applyVideoSharpenClarityToRgba,
  createBypassVideoSharpenClarityConfig,
  getVideoSharpenClarityPresetById,
  normalizeVideoSharpenClarityConfig,
  summarizeVideoSharpenClarityConfig,
  type VideoSharpenClarityMode,
} from '@/lib/videoSharpenClarityEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 90,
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
 * Builds a vertical step-edge frame: left half dark grey (70), right half light grey (185),
 * with distinct non-255 alpha per pixel so edge acutance and verbatim alpha preservation are measurable.
 */
function createStepEdgeFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const midX = Math.floor(width / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const v = x < midX ? 70 : 185;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 180 + ((x + y) % 50);
    }
  }
  return buf;
}

/**
 * Builds a smooth low-delta gradient frame where neighboring pixels differ by at most 1 luma unit.
 */
function createSmoothGradientFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const v = 100 + x;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 213;
    }
  }
  return buf;
}

/**
 * Builds a midtone local-contrast test frame: a neutral midtone background (128)
 * with a slightly brighter midtone patch (148) in the center.
 */
function createMidtonePatchFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const inCenter =
        x >= Math.floor(width / 3) &&
        x < Math.floor((2 * width) / 3) &&
        y >= Math.floor(height / 3) &&
        y < Math.floor((2 * height) / 3);
      const v = inCenter ? 148 : 112;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 197;
    }
  }
  return buf;
}

describe('Wave 140 — Pro-NLE Phase 60: Video Sharpen, Unsharp Mask & Local Micro-Contrast Clarity Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Video Sharpen, Unsharp Mask & Clarity Engine (src/lib/videoSharpenClarityEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(VIDEO_SHARPEN_CLARITY_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(VIDEO_SHARPEN_CLARITY_PRESETS)).toBe(true);
      expect(VIDEO_SHARPEN_CLARITY_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'unsharp-crisp',
        'local-clarity-punch',
        'broadcast-detail',
        'soft-portrait-crisp',
      ] as const;

      for (const id of expectedIds) {
        const preset = VIDEO_SHARPEN_CLARITY_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getVideoSharpenClarityPresetById(id)).toBe(preset);
      }

      const firstPreset = VIDEO_SHARPEN_CLARITY_PRESETS[0];
      expect(firstPreset.id).toBe('unsharp-crisp');
      expect(firstPreset.config).toEqual({
        enabled: true,
        mode: 'unsharp-mask',
        amount: 85,
        radiusPx: 2,
        threshold: 6,
        clarity: 15,
        mix: 90,
      });

      // Prototype-safe fallback
      expect(getVideoSharpenClarityPresetById('__proto__')).toBe(firstPreset);
      expect(getVideoSharpenClarityPresetById('constructor')).toBe(firstPreset);
      expect(getVideoSharpenClarityPresetById('toString')).toBe(firstPreset);
      expect(getVideoSharpenClarityPresetById('non-existent-preset')).toBe(firstPreset);
      expect(getVideoSharpenClarityPresetById('')).toBe(firstPreset);

      const bypass = createBypassVideoSharpenClarityConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass).toEqual({
        enabled: false,
        mode: 'unsharp-mask',
        amount: 0,
        radiusPx: 2,
        threshold: 6,
        clarity: 0,
        mix: 0,
      });
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid mode inputs safely', () => {
      const sanitized = normalizeVideoSharpenClarityConfig({
        enabled: true,
        mode: 'prototype-pollution' as unknown as VideoSharpenClarityMode,
        amount: Number.NaN,
        radiusPx: Number.POSITIVE_INFINITY,
        threshold: Number.NEGATIVE_INFINITY,
        clarity: Number.NaN,
        mix: Number.POSITIVE_INFINITY,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized).toEqual({
        enabled: true,
        mode: 'unsharp-mask',
        amount: 0,
        radiusPx: 2,
        threshold: 6,
        clarity: 0,
        mix: 0,
      });

      const lowBounds = normalizeVideoSharpenClarityConfig({
        enabled: true,
        mode: 'local-clarity',
        amount: -50,
        radiusPx: -4,
        threshold: -10,
        clarity: -250,
        mix: -20,
      });
      expect(lowBounds).toEqual({
        enabled: true,
        mode: 'local-clarity',
        amount: 0,
        radiusPx: 1,
        threshold: 0,
        clarity: -50,
        mix: 0,
      });

      const highBounds = normalizeVideoSharpenClarityConfig({
        enabled: true,
        mode: 'broadcast-detail',
        amount: 999,
        radiusPx: 64,
        threshold: 255,
        clarity: 500,
        mix: 300,
      });
      expect(highBounds).toEqual({
        enabled: true,
        mode: 'broadcast-detail',
        amount: 200,
        radiusPx: 8,
        threshold: 50,
        clarity: 100,
        mix: 100,
      });

      expect(normalizeVideoSharpenClarityConfig(null)).toEqual(
        createBypassVideoSharpenClarityConfig(),
      );
      expect(normalizeVideoSharpenClarityConfig(undefined)).toEqual(
        createBypassVideoSharpenClarityConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, zero-mix, empty, or mismatched buffers', () => {
      const input = createStepEdgeFrame(12, 8);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyVideoSharpenClarityToRgba(
        input,
        12,
        8,
        createBypassVideoSharpenClarityConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const zeroMixOut = applyVideoSharpenClarityToRgba(input, 12, 8, {
        ...getVideoSharpenClarityPresetById('unsharp-crisp').config,
        mix: 0,
      });
      expect(zeroMixOut).not.toBe(input);
      expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));

      const zeroEffectOut = applyVideoSharpenClarityToRgba(input, 12, 8, {
        enabled: true,
        mode: 'unsharp-mask',
        amount: 0,
        radiusPx: 2,
        threshold: 0,
        clarity: 0,
        mix: 100,
      });
      expect(Array.from(zeroEffectOut)).toEqual(Array.from(snapshot));

      const preset = getVideoSharpenClarityPresetById('broadcast-detail');
      expect(
        applyVideoSharpenClarityToRgba(new Uint8ClampedArray(0), 0, 0, preset.config),
      ).toHaveLength(0);

      const mismatchedOut = applyVideoSharpenClarityToRgba(input, 99, 99, preset.config);
      expect(mismatchedOut).not.toBe(input);
      expect(Array.from(mismatchedOut)).toEqual(Array.from(snapshot));

      // Verify input was never mutated
      expect(Array.from(input)).toEqual(Array.from(snapshot));
    });

    it('increases edge contrast on sharp boundaries while protecting smooth low-delta gradients via threshold gating', () => {
      const width = 16;
      const height = 8;
      const edgeFrame = createStepEdgeFrame(width, height);
      const edgeSnapshot = new Uint8ClampedArray(edgeFrame);

      const sharpened = applyVideoSharpenClarityToRgba(edgeFrame, width, height, {
        enabled: true,
        mode: 'unsharp-mask',
        amount: 120,
        radiusPx: 2,
        threshold: 4,
        clarity: 0,
        mix: 100,
      });

      // Input buffer never mutated
      expect(Array.from(edgeFrame)).toEqual(Array.from(edgeSnapshot));

      // Measure contrast directly across the vertical step edge (x = 7 vs x = 8 on row y = 4)
      const leftIdx = (4 * width + 7) * 4;
      const rightIdx = (4 * width + 8) * 4;
      const origContrast = edgeFrame[rightIdx] - edgeFrame[leftIdx];
      const sharpContrast = sharpened[rightIdx] - sharpened[leftIdx];

      expect(sharpened[leftIdx]).toBeLessThan(edgeFrame[leftIdx]);
      expect(sharpened[rightIdx]).toBeGreaterThan(edgeFrame[rightIdx]);
      expect(sharpContrast).toBeGreaterThan(origContrast + 20);

      // Smooth low-delta gradient: neighboring luma difference <= 1, threshold = 8 -> 100% protected
      const smoothFrame = createSmoothGradientFrame(width, height);
      const protectedOut = applyVideoSharpenClarityToRgba(smoothFrame, width, height, {
        enabled: true,
        mode: 'unsharp-mask',
        amount: 160,
        radiusPx: 2,
        threshold: 8,
        clarity: 0,
        mix: 100,
      });
      expect(Array.from(protectedOut)).toEqual(Array.from(smoothFrame));
    });

    it('applies midtone local clarity punch (positive boost and negative soften), preserves alpha verbatim, and is deterministic', () => {
      const width = 15;
      const height = 15;
      const patchFrame = createMidtonePatchFrame(width, height);
      const centerIdx = (7 * width + 7) * 4;
      const outerIdx = (1 * width + 1) * 4;
      const origDelta = patchFrame[centerIdx] - patchFrame[outerIdx];

      const boosted = applyVideoSharpenClarityToRgba(patchFrame, width, height, {
        enabled: true,
        mode: 'local-clarity',
        amount: 0,
        radiusPx: 2,
        threshold: 0,
        clarity: 80,
        mix: 100,
      });
      const boostedDelta = boosted[centerIdx] - boosted[outerIdx];
      expect(boostedDelta).toBeGreaterThan(origDelta);

      const softened = applyVideoSharpenClarityToRgba(patchFrame, width, height, {
        enabled: true,
        mode: 'soft-portrait-crisp',
        amount: 0,
        radiusPx: 2,
        threshold: 0,
        clarity: -50,
        mix: 100,
      });
      const softenedDelta = softened[centerIdx] - softened[outerIdx];
      expect(softenedDelta).toBeLessThan(origDelta);

      // Alpha preserved verbatim across every pixel for all presets
      const edgeFrame = createStepEdgeFrame(12, 8);
      for (const preset of VIDEO_SHARPEN_CLARITY_PRESETS) {
        const runA = applyVideoSharpenClarityToRgba(edgeFrame, 12, 8, preset.config);
        const runB = applyVideoSharpenClarityToRgba(edgeFrame, 12, 8, preset.config);
        expect(Array.from(runA)).toEqual(Array.from(runB));
        for (let i = 3; i < edgeFrame.length; i += 4) {
          expect(runA[i]).toBe(edgeFrame[i]);
        }
      }
    });

    it('summarizes bypass and active configurations cleanly', () => {
      expect(summarizeVideoSharpenClarityConfig(createBypassVideoSharpenClarityConfig())).toBe(
        'Bypass · Sharpen & Clarity Off',
      );
      expect(
        summarizeVideoSharpenClarityConfig(
          getVideoSharpenClarityPresetById('unsharp-crisp').config,
        ),
      ).toBe('Unsharp Mask · Amt 85% · Rad 2px · Thr 6 · Clarity +15% · Mix 90%');
      expect(
        summarizeVideoSharpenClarityConfig(
          getVideoSharpenClarityPresetById('soft-portrait-crisp').config,
        ),
      ).toBe('Soft Portrait · Amt 55% · Rad 2px · Thr 18 · Clarity -15% · Mix 80%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx UI Wiring & Single role="status" Invariant', () => {
    it('renders the Astryx Sharpen, Unsharp Mask & Clarity controls lazily with 4 presets, 4 sliders, collapse toggle, Bypass reset, single role="status", and 0 playhead subscriptions', async () => {
      const subscribeSpy = vi.spyOn(useVideoStore, 'subscribe');
      const onVideoSharpenClarityChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel onVideoSharpenClarityChange={onVideoSharpenClarityChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await waitFor(() => screen.getByTestId('video-sharpen-clarity-panel'));
      expect(panel).toBeInTheDocument();

      // Strict invariant: single role="status" in VideoScopesPanel
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'video-scopes-status');

      // 0 playhead subscriptions added
      expect(subscribeSpy).not.toHaveBeenCalled();
      subscribeSpy.mockRestore();

      const statusText = screen.getByTestId('video-sharpen-clarity-status');
      expect(statusText).toHaveAttribute('aria-live', 'polite');
      expect(statusText).not.toHaveAttribute('role', 'status');
      expect(statusText.textContent).toBe('Bypass · Sharpen & Clarity Off');

      // Verify all 4 aria-pressed studio presets
      for (const preset of VIDEO_SHARPEN_CLARITY_PRESETS) {
        const btn = screen.getByTestId(`video-sharpen-clarity-preset-${preset.id}`);
        expect(btn).toHaveAttribute('aria-pressed', 'false');
      }

      // Select Broadcast Detail preset
      const broadcastBtn = screen.getByTestId('video-sharpen-clarity-preset-broadcast-detail');
      fireEvent.click(broadcastBtn);
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(statusText.textContent).toContain('Broadcast Detail · Amt 115% · Rad 1px · Thr 8');
      expect(onVideoSharpenClarityChange).toHaveBeenLastCalledWith(
        getVideoSharpenClarityPresetById('broadcast-detail').config,
        expect.stringContaining('Broadcast Detail'),
      );

      // Adjust sliders -> clears active preset pressed state and updates summary
      fireEvent.change(screen.getByTestId('video-sharpen-clarity-amount-slider'), {
        target: { value: '140' },
      });
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(statusText.textContent).toContain('Amt 140%');

      fireEvent.change(screen.getByTestId('video-sharpen-clarity-radius-slider'), {
        target: { value: '4' },
      });
      expect(statusText.textContent).toContain('Rad 4px');

      fireEvent.change(screen.getByTestId('video-sharpen-clarity-threshold-slider'), {
        target: { value: '12' },
      });
      expect(statusText.textContent).toContain('Thr 12');

      fireEvent.change(screen.getByTestId('video-sharpen-clarity-clarity-slider'), {
        target: { value: '40' },
      });
      expect(statusText.textContent).toContain('Clarity +40%');

      // Reset to Bypass
      fireEvent.click(screen.getByTestId('video-sharpen-clarity-reset'));
      expect(statusText.textContent).toBe('Bypass · Sharpen & Clarity Off');

      // Collapse & expand toggle
      const collapseToggle = screen.getByTestId('video-sharpen-clarity-collapse-toggle');
      expect(collapseToggle).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseToggle);
      expect(collapseToggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('video-sharpen-clarity-amount-slider')).not.toBeInTheDocument();
      fireEvent.click(collapseToggle);
      expect(collapseToggle).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('video-sharpen-clarity-amount-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (FadeToBlackTool & ExtractSegmentTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'sample-clip.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-sample-clip',
        duration: 90,
        width: 1920,
        height: 1080,
        size: 16384,
        name: 'sample-clip.mp4',
      });
    });

    it('upgrades FadeToBlackTool with 4 deeply frozen presets, ReadonlyMap live status, and valid FFmpeg args', () => {
      const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FadeToBlackTool;
      expect(config.id).toBe('fade-to-black');
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe('Fade to Black · Cinema Black · Start 5.0s · 2.0s · Audio Fade');

      const whiteStatus = config.getLiveStatus!(
        buildToolParams(config, config.presets![2].values),
        MOCK_CTX,
      );
      expect(whiteStatus).toContain('Dreamy White');

      const silentSlowStatus = config.getLiveStatus!(
        buildToolParams(config, config.presets![3].values),
        MOCK_CTX,
      );
      expect(silentSlowStatus).toContain('Slow Fade');
      expect(silentSlowStatus).toContain('Audio Intact');

      const args = config.buildArgs(buildToolParams(config, config.presets![1].values), 'mp4', MOCK_CTX);
      expect(args.args.join(' ')).toContain('fade=t=out:st=5:d=2.5:color=0x000000');
      expect(args.args.join(' ')).toContain('afade=t=out:st=5:d=2.5');

      // Render inside GenericFilterTool with Astryx ThemeProvider
      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={config} />
          </MemoryRouter>
        </ThemeProvider>,
      );
      const quickBtn = screen.getByRole('button', { name: 'Quick 1s Black' });
      expect(quickBtn).toBeInTheDocument();
      fireEvent.click(quickBtn);
      expect(quickBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Fade to Black · Quick Black · Start 5\.0s · 1\.0s · Audio Fade/),
      ).toBeInTheDocument();
    });

    it('upgrades ExtractSegmentTool with 4 deeply frozen presets, ReadonlyMap live status, and valid FFmpeg args', () => {
      const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.ExtractSegmentTool;
      expect(config.id).toBe('extract-segment');
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }

      const copyStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(copyStatus).toBe('Extract Segment · 0.0s → 10.0s (10.0s) · Lossless Stream Copy');

      const reencodeStatus = config.getLiveStatus!(
        buildToolParams(config, config.presets![3].values),
        MOCK_CTX,
      );
      expect(reencodeStatus).toBe(
        'Extract Segment · 0.0s → 15.0s (15.0s) · Frame-Accurate Re-encode',
      );

      // Unknown mode falls back safely via ReadonlyMap
      const fallbackStatus = config.getLiveStatus!(
        buildToolParams(config, { mode: '__proto__' }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('Lossless Stream Copy');

      const copyArgs = config.buildArgs(
        buildToolParams(config, config.presets![1].values),
        'mp4',
        MOCK_CTX,
      );
      expect(copyArgs.args).toContain('-c');
      expect(copyArgs.args).toContain('copy');
      expect(copyArgs.outputFileName).toBe('segment.mp4');

      // Render inside GenericFilterTool with Astryx ThemeProvider
      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={config} />
          </MemoryRouter>
        </ThemeProvider>,
      );
      const reencodeBtn = screen.getByRole('button', {
        name: 'Frame-Accurate 15s (Re-encode)',
      });
      expect(reencodeBtn).toBeInTheDocument();
      fireEvent.click(reencodeBtn);
      expect(reencodeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Extract Segment · 0\.0s → 15\.0s \(15\.0s\) · Frame-Accurate Re-encode/),
      ).toBeInTheDocument();
    });
  });
});

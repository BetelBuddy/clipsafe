import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  GLITCH_VHS_PRESETS,
  GLITCH_VHS_PRESET_MAP,
  applyGlitchVhsFxToRgba,
  createBypassGlitchVhsConfig,
  getGlitchVhsPresetById,
  normalizeGlitchVhsConfig,
  summarizeGlitchVhsConfig,
} from '@/lib/glitchVhsFxEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 18,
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

function createGradientFrame(width: number, height: number, alpha = 221): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 255);
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      buf[idx + 2] = Math.round(((width - 1 - x) / Math.max(1, width - 1)) * 255);
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 112 — Pro-NLE Video Glitch, RGB Channel-Split & Digital VHS Tracking Error FX Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Glitch, RGB Split & VHS Tracking FX Engine (src/lib/glitchVhsFxEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback to the first preset', () => {
      expect(GLITCH_VHS_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(GLITCH_VHS_PRESETS)).toBe(true);
      expect(GLITCH_VHS_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'cyber-rgb-glitch',
        'vhs-tracking-warp',
        'datamosh-slice-tear',
        'subtle-tape-drift',
      ];

      for (const id of expectedIds) {
        const preset = GLITCH_VHS_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getGlitchVhsPresetById(id)).toBe(preset);
      }

      // Prototype-safe lookups must fall back cleanly to the first preset
      const firstPreset = GLITCH_VHS_PRESETS[0];
      expect(firstPreset.id).toBe('cyber-rgb-glitch');
      expect(getGlitchVhsPresetById('__proto__')).toBe(firstPreset);
      expect(getGlitchVhsPresetById('constructor')).toBe(firstPreset);
      expect(getGlitchVhsPresetById('toString')).toBe(firstPreset);
      expect(getGlitchVhsPresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getGlitchVhsPresetById('')).toBe(firstPreset);

      // Bypass config immutability & neutral zeros
      const bypass = createBypassGlitchVhsConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.rgbSplitPx).toBe(0);
      expect(bypass.blockSliceAmount).toBe(0);
      expect(bypass.sliceDisplacementPx).toBe(0);
      expect(bypass.vhsTrackingError).toBe(0);
      expect(bypass.vhsNoiseAmount).toBe(0);
      expect(bypass.jitterPx).toBe(0);
    });

    it('clamps hostile NaN, Infinity, negative, and out-of-range numeric fields safely', () => {
      const sanitized = normalizeGlitchVhsConfig({
        enabled: true,
        presetId: '   ',
        rgbSplitPx: 999,
        blockSliceAmount: Number.POSITIVE_INFINITY,
        sliceDisplacementPx: 250,
        vhsTrackingError: -5,
        vhsNoiseAmount: 3.5,
        jitterPx: Number.NEGATIVE_INFINITY,
        frameIndex: -42,
        seed: Number.NaN,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.presetId).toBe('custom');
      expect(sanitized.rgbSplitPx).toBe(32);
      expect(sanitized.blockSliceAmount).toBe(0);
      expect(sanitized.sliceDisplacementPx).toBe(64);
      expect(sanitized.vhsTrackingError).toBe(0);
      expect(sanitized.vhsNoiseAmount).toBe(1);
      expect(sanitized.jitterPx).toBe(0);
      expect(sanitized.frameIndex).toBe(0);
      expect(Number.isInteger(sanitized.seed)).toBe(true);
      expect(sanitized.seed).toBeGreaterThanOrEqual(0);

      const upperJitter = normalizeGlitchVhsConfig({
        enabled: true,
        jitterPx: 100,
        frameIndex: 12.9,
        seed: 77.8,
      });
      expect(upperJitter.jitterPx).toBe(24);
      expect(upperJitter.frameIndex).toBe(12);
      expect(upperJitter.seed).toBe(77);

      expect(normalizeGlitchVhsConfig(null)).toEqual(createBypassGlitchVhsConfig());
      expect(normalizeGlitchVhsConfig(undefined)).toEqual(createBypassGlitchVhsConfig());
    });

    it('returns an exact non-mutating copy on bypass, all-zero amounts, empty buffer, or invalid dimensions', () => {
      const width = 16;
      const height = 16;
      const input = createGradientFrame(width, height, 188);
      const snapshot = new Uint8ClampedArray(input);

      // Bypass config
      const bypassOut = applyGlitchVhsFxToRgba(input, width, height, createBypassGlitchVhsConfig());
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      // Enabled but all amounts 0
      const zeroOut = applyGlitchVhsFxToRgba(input, width, height, {
        enabled: true,
        rgbSplitPx: 0,
        blockSliceAmount: 0,
        sliceDisplacementPx: 0,
        vhsTrackingError: 0,
        vhsNoiseAmount: 0,
        jitterPx: 0,
      });
      expect(zeroOut).not.toBe(input);
      expect(Array.from(zeroOut)).toEqual(Array.from(snapshot));

      // Active preset does not mutate caller buffer and preserves alpha verbatim
      const preset = getGlitchVhsPresetById('vhs-tracking-warp');
      const activeOut = applyGlitchVhsFxToRgba(input, width, height, preset.config);
      expect(activeOut).not.toBe(input);
      expect(Array.from(input)).toEqual(Array.from(snapshot));
      for (let i = 3; i < activeOut.length; i += 4) {
        expect(activeOut[i]).toBe(188);
      }

      // Empty, zero-dim, and undersized buffers
      expect(applyGlitchVhsFxToRgba(new Uint8ClampedArray(0), 0, 0, preset.config)).toHaveLength(0);
      expect(Array.from(applyGlitchVhsFxToRgba(input, 0, height, preset.config))).toEqual(
        Array.from(snapshot),
      );
      expect(Array.from(applyGlitchVhsFxToRgba(input, 100, 100, preset.config))).toEqual(
        Array.from(snapshot),
      );
    });

    it('is deterministic for identical (frameIndex, seed) and evolves across distinct frameIndex values', () => {
      const width = 32;
      const height = 24;
      const input = createGradientFrame(width, height, 255);
      const base = getGlitchVhsPresetById('datamosh-slice-tear').config;

      const f1a = applyGlitchVhsFxToRgba(input, width, height, { ...base, frameIndex: 5, seed: 42 });
      const f1b = applyGlitchVhsFxToRgba(input, width, height, { ...base, frameIndex: 5, seed: 42 });
      const f2 = applyGlitchVhsFxToRgba(input, width, height, { ...base, frameIndex: 6, seed: 42 });

      expect(Array.from(f1a)).toEqual(Array.from(f1b));
      expect(Array.from(f1a)).not.toEqual(Array.from(f2));
    });

    it('isolates RGB channel-split offsets (R at x-shift, G centered, B at x+shift) with edge clamping', () => {
      const width = 10;
      const height = 2;
      const input = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const idx = (y * width + x) * 4;
          input[idx] = x * 20; // R
          input[idx + 1] = 100 + x * 5; // G
          input[idx + 2] = 200 - x * 15; // B
          input[idx + 3] = 240; // A
        }
      }

      const out = applyGlitchVhsFxToRgba(input, width, height, {
        enabled: true,
        rgbSplitPx: 3,
        blockSliceAmount: 0,
        sliceDisplacementPx: 0,
        vhsTrackingError: 0,
        vhsNoiseAmount: 0,
        jitterPx: 0,
      });

      // Center pixel x = 5: R from x=2 (40), G from x=5 (125), B from x=8 (80), A preserved (240)
      const centerIdx = 5 * 4;
      expect(out[centerIdx]).toBe(2 * 20);
      expect(out[centerIdx + 1]).toBe(100 + 5 * 5);
      expect(out[centerIdx + 2]).toBe(200 - 8 * 15);
      expect(out[centerIdx + 3]).toBe(240);

      // Left edge x = 1: R clamped to x=0 (0), G from x=1 (105), B from x=4 (140)
      const leftIdx = 1 * 4;
      expect(out[leftIdx]).toBe(0);
      expect(out[leftIdx + 1]).toBe(100 + 1 * 5);
      expect(out[leftIdx + 2]).toBe(200 - 4 * 15);

      // Right edge x = 8: R from x=5 (100), G from x=8 (140), B clamped to x=9 (65)
      const rightIdx = 8 * 4;
      expect(out[rightIdx]).toBe(5 * 20);
      expect(out[rightIdx + 1]).toBe(100 + 8 * 5);
      expect(out[rightIdx + 2]).toBe(200 - 9 * 15);
    });

    it('applies VHS head-switching tracking distortion and tape snow within valid byte bounds while preserving alpha', () => {
      const width = 32;
      const height = 32;
      const input = createGradientFrame(width, height, 204);

      const out = applyGlitchVhsFxToRgba(input, width, height, {
        enabled: true,
        rgbSplitPx: 0,
        blockSliceAmount: 0,
        sliceDisplacementPx: 0,
        vhsTrackingError: 0.9,
        vhsNoiseAmount: 0.85,
        jitterPx: 0,
        frameIndex: 2,
        seed: 1986,
      });

      let diffCount = 0;
      for (let i = 0; i < out.length; i += 4) {
        expect(out[i]).toBeGreaterThanOrEqual(0);
        expect(out[i]).toBeLessThanOrEqual(255);
        expect(out[i + 1]).toBeGreaterThanOrEqual(0);
        expect(out[i + 1]).toBeLessThanOrEqual(255);
        expect(out[i + 2]).toBeGreaterThanOrEqual(0);
        expect(out[i + 2]).toBeLessThanOrEqual(255);
        expect(out[i + 3]).toBe(204);
        if (out[i] !== input[i] || out[i + 1] !== input[i + 1] || out[i + 2] !== input[i + 2]) {
          diffCount += 1;
        }
      }
      expect(diffCount).toBeGreaterThan(20);
    });

    it('summarizes bypass, preset, and custom configurations cleanly', () => {
      expect(summarizeGlitchVhsConfig(createBypassGlitchVhsConfig())).toBe('Bypass (off)');

      const cyber = getGlitchVhsPresetById('cyber-rgb-glitch');
      expect(summarizeGlitchVhsConfig(cyber.config)).toBe(
        'Cyber RGB Glitch · RGB ±6px · Slice 45% · VHS 0%',
      );

      const customSummary = summarizeGlitchVhsConfig({
        enabled: true,
        presetId: 'custom',
        rgbSplitPx: 12,
        blockSliceAmount: 0.3,
        sliceDisplacementPx: 14,
        vhsTrackingError: 0.5,
      });
      expect(customSummary).toBe('Custom Glitch · RGB ±12px · Slice 30% · VHS 50%');
    });
  });

  describe('2. Lazy VideoScopesPanel Glitch, RGB Split & VHS Tracking FX UI', () => {
    it('renders preset buttons, sliders, Bypass reset, collapse toggle, and preserves single role="status" contract', async () => {
      const onGlitchVhsFxChange = vi.fn();

      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onGlitchVhsFxChange={onGlitchVhsFxChange} />
        </Suspense>,
      );

      const panel = await screen.findByTestId('glitch-vhs-fx-panel');
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('glitch-vhs-fx-status');
      expect(status.textContent).toBe('Bypass (off)');

      // Select Cyber RGB Glitch preset
      const cyberBtn = screen.getByTestId('glitch-vhs-fx-preset-cyber-rgb-glitch');
      expect(cyberBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(cyberBtn);

      await waitFor(() => {
        expect(cyberBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Cyber RGB Glitch · RGB ±6px · Slice 45% · VHS 0%');
      });
      expect(onGlitchVhsFxChange).toHaveBeenCalled();

      // Adjust RGB Split, Block Slice, VHS Tracking, and Tape Noise sliders
      const rgbSlider = screen.getByTestId('glitch-rgb-split-slider');
      fireEvent.change(rgbSlider, { target: { value: '14' } });
      expect(cyberBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('RGB ±14px');

      const sliceSlider = screen.getByTestId('glitch-block-slice-slider');
      fireEvent.change(sliceSlider, { target: { value: '60' } });
      expect(status.textContent).toContain('Slice 60%');

      const trackingSlider = screen.getByTestId('glitch-vhs-tracking-slider');
      fireEvent.change(trackingSlider, { target: { value: '75' } });
      expect(status.textContent).toContain('VHS 75%');

      const noiseSlider = screen.getByTestId('glitch-vhs-noise-slider');
      fireEvent.change(noiseSlider, { target: { value: '40' } });
      expect(onGlitchVhsFxChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ vhsNoiseAmount: 0.4 }),
        expect.stringContaining('VHS 75%'),
      );

      // Bypass reset
      const resetBtn = screen.getByTestId('glitch-vhs-fx-reset');
      fireEvent.click(resetBtn);
      expect(status.textContent).toBe('Bypass (off)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('glitch-vhs-fx-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('glitch-rgb-split-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('glitch-rgb-split-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (PosterizeTool & PixelateTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'stylize-clip.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-stylize-clip',
        duration: 18,
        width: 1920,
        height: 1080,
        size: 4096,
        name: 'stylize-clip.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on PosterizeTool and PixelateTool', () => {
      const posterize = COLOR_FILTERS_CONFIGS.PosterizeTool;
      const pixelate = COLOR_FILTERS_CONFIGS.PixelateTool;

      for (const tool of [posterize, pixelate]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const silkscreenStatus = posterize.getLiveStatus!(
        buildToolParams(posterize, { levels: 2, saturation: 1.75 }),
        MOCK_CTX,
      );
      expect(silkscreenStatus).toContain('Posterize');
      expect(silkscreenStatus).toContain('Bold Silkscreen');
      expect(silkscreenStatus).toContain('2 levels/ch');

      const popArtStatus = posterize.getLiveStatus!(
        buildToolParams(posterize, { levels: 3, saturation: 1.5 }),
        MOCK_CTX,
      );
      expect(popArtStatus).toContain('Pop Art');

      const arcadeStatus = pixelate.getLiveStatus!(
        buildToolParams(pixelate, { size: 12, retroPalette: true }),
        MOCK_CTX,
      );
      expect(arcadeStatus).toContain('Pixelate / Mosaic');
      expect(arcadeStatus).toContain('16-Bit Arcade');
      expect(arcadeStatus).toContain('8-Bit Palette On');

      const censorStatus = pixelate.getLiveStatus!(
        buildToolParams(pixelate, { size: 32, retroPalette: false }),
        MOCK_CTX,
      );
      expect(censorStatus).toContain('Heavy Censor');
      expect(censorStatus).toContain('Full Color');
    });

    it('renders PosterizeTool and PixelateTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.PosterizeTool} />
        </MemoryRouter>,
      );

      const silkscreenBtn = screen.getByRole('button', { name: 'Bold Silkscreen (2 Levels)' });
      fireEvent.click(silkscreenBtn);
      expect(silkscreenBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(/Posterize · Bold Silkscreen · 2 levels\/ch/)).toBeInTheDocument();
      unmount();

      render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.PixelateTool} />
        </MemoryRouter>,
      );

      const arcadeBtn = screen.getByRole('button', { name: '16-Bit Arcade' });
      fireEvent.click(arcadeBtn);
      expect(arcadeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Pixelate \/ Mosaic · 16-Bit Arcade · 12px blocks · 8-Bit Palette On/),
      ).toBeInTheDocument();
    });
  });
});

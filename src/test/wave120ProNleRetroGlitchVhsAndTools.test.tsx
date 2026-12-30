import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  RETRO_GLITCH_VHS_PRESETS,
  RETRO_GLITCH_VHS_PRESET_MAP,
  applyRetroGlitchVhsToRgba,
  createBypassRetroGlitchVhsConfig,
  getRetroGlitchVhsPresetById,
  normalizeRetroGlitchVhsConfig,
  summarizeRetroGlitchVhsConfig,
  type RetroGlitchVhsMode,
} from '@/lib/retroGlitchVhsEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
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

function createColorBarFrame(width: number, height: number, alpha = 213): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const band = Math.floor((x / width) * 4);
      if (band === 0) {
        buf[idx] = 230;
        buf[idx + 1] = 40;
        buf[idx + 2] = 40;
      } else if (band === 1) {
        buf[idx] = 40;
        buf[idx + 1] = 220;
        buf[idx + 2] = 60;
      } else if (band === 2) {
        buf[idx] = 40;
        buf[idx + 1] = 80;
        buf[idx + 2] = 235;
      } else {
        buf[idx] = 220;
        buf[idx + 1] = 210;
        buf[idx + 2] = 190;
      }
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 120 — Pro-NLE Phase 50: Retro Glitch, Chromatic Aberration & VHS/CRT Signal Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Retro Glitch & VHS/CRT Signal Engine (src/lib/retroGlitchVhsEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback to the first preset', () => {
      expect(RETRO_GLITCH_VHS_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(RETRO_GLITCH_VHS_PRESETS)).toBe(true);
      expect(RETRO_GLITCH_VHS_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'vhs-tape-drift',
        'rgb-chromatic-split',
        'crt-scanline-phosphor',
        'digital-datamosh-glitch',
      ] as const;

      for (const id of expectedIds) {
        const preset = RETRO_GLITCH_VHS_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getRetroGlitchVhsPresetById(id)).toBe(preset);
      }

      const firstPreset = RETRO_GLITCH_VHS_PRESETS[0];
      expect(firstPreset.id).toBe('vhs-tape-drift');
      expect(getRetroGlitchVhsPresetById('__proto__')).toBe(firstPreset);
      expect(getRetroGlitchVhsPresetById('constructor')).toBe(firstPreset);
      expect(getRetroGlitchVhsPresetById('toString')).toBe(firstPreset);
      expect(getRetroGlitchVhsPresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getRetroGlitchVhsPresetById('')).toBe(firstPreset);

      const bypass = createBypassRetroGlitchVhsConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.intensity).toBe(0);
    });

    it('clamps hostile NaN, Infinity, negative, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeRetroGlitchVhsConfig({
        enabled: true,
        mode: 'invalid-mode' as unknown as RetroGlitchVhsMode,
        intensity: Number.POSITIVE_INFINITY,
        rgbShiftPx: 999,
        scanlines: Number.NaN,
        jitter: -4,
        seed: Number.NEGATIVE_INFINITY,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('vhs-tape');
      expect(sanitized.intensity).toBe(0);
      expect(sanitized.rgbShiftPx).toBe(24);
      expect(sanitized.scanlines).toBe(0);
      expect(sanitized.jitter).toBe(0);
      expect(sanitized.seed).toBe(1984);

      const upper = normalizeRetroGlitchVhsConfig({
        enabled: true,
        mode: 'datamosh-glitch',
        intensity: 3.5,
        rgbShiftPx: -10,
        scanlines: 5,
        jitter: 2,
        seed: 999999999999,
      });
      expect(upper.mode).toBe('datamosh-glitch');
      expect(upper.intensity).toBe(1);
      expect(upper.rgbShiftPx).toBe(0);
      expect(upper.scanlines).toBe(1);
      expect(upper.jitter).toBe(1);
      expect(upper.seed).toBe(2147483647);

      expect(normalizeRetroGlitchVhsConfig(null)).toEqual(createBypassRetroGlitchVhsConfig());
      expect(normalizeRetroGlitchVhsConfig(undefined)).toEqual(createBypassRetroGlitchVhsConfig());
    });

    it('returns an exact non-mutating copy on bypass, zero intensity, empty, or invalid dimensions', () => {
      const width = 24;
      const height = 16;
      const input = createColorBarFrame(width, height, 189);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyRetroGlitchVhsToRgba(
        input,
        width,
        height,
        createBypassRetroGlitchVhsConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const zeroIntensityOut = applyRetroGlitchVhsToRgba(input, width, height, {
        enabled: true,
        mode: 'vhs-tape',
        intensity: 0,
        rgbShiftPx: 8,
      });
      expect(zeroIntensityOut).not.toBe(input);
      expect(Array.from(zeroIntensityOut)).toEqual(Array.from(snapshot));

      const preset = getRetroGlitchVhsPresetById('vhs-tape-drift');
      expect(applyRetroGlitchVhsToRgba(new Uint8ClampedArray(0), 0, 0, preset.config)).toHaveLength(
        0,
      );
      expect(Array.from(applyRetroGlitchVhsToRgba(input, 0, height, preset.config))).toEqual(
        Array.from(snapshot),
      );
      expect(Array.from(applyRetroGlitchVhsToRgba(input, 100, 100, preset.config))).toEqual(
        Array.from(snapshot),
      );
    });

    it('produces deterministic RGBA pixel effects across all 4 presets while preserving alpha verbatim and never mutating input', () => {
      const width = 32;
      const height = 24;
      const input = createColorBarFrame(width, height, 207);
      const snapshot = new Uint8ClampedArray(input);

      for (const preset of RETRO_GLITCH_VHS_PRESETS) {
        const outA = applyRetroGlitchVhsToRgba(input, width, height, preset.config);
        const outB = applyRetroGlitchVhsToRgba(input, width, height, preset.config);

        // Deterministic & non-mutating
        expect(outA).not.toBe(input);
        expect(Array.from(input)).toEqual(Array.from(snapshot));
        expect(Array.from(outA)).toEqual(Array.from(outB));

        // Visibly transforms RGB pixels
        let changedPixels = 0;
        for (let i = 0; i < outA.length; i += 4) {
          if (
            outA[i] !== input[i] ||
            outA[i + 1] !== input[i + 1] ||
            outA[i + 2] !== input[i + 2]
          ) {
            changedPixels += 1;
          }
          // Alpha preserved verbatim
          expect(outA[i + 3]).toBe(207);
        }
        expect(changedPixels).toBeGreaterThan(20);
      }

      // CRT Scanline Phosphor darkens odd scanline rows relative to even rows on uniform gray
      const uniform = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < uniform.length; i += 4) {
        uniform[i] = 180;
        uniform[i + 1] = 180;
        uniform[i + 2] = 180;
        uniform[i + 3] = 241;
      }
      const crtOut = applyRetroGlitchVhsToRgba(
        uniform,
        width,
        height,
        getRetroGlitchVhsPresetById('crt-scanline-phosphor').config,
      );
      const evenRowCenterIdx = (10 * width + 16) * 4;
      const oddRowCenterIdx = (11 * width + 16) * 4;
      expect(crtOut[oddRowCenterIdx]).toBeLessThan(crtOut[evenRowCenterIdx]);
      expect(crtOut[oddRowCenterIdx + 3]).toBe(241);
    });

    it('summarizes bypass and all 4 retro glitch modes cleanly', () => {
      expect(summarizeRetroGlitchVhsConfig(createBypassRetroGlitchVhsConfig())).toBe(
        'Bypass (clean signal)',
      );
      expect(
        summarizeRetroGlitchVhsConfig(getRetroGlitchVhsPresetById('vhs-tape-drift').config),
      ).toBe('VHS Tape · 65% · RGB 4px · Scan 35% · Jitter 40%');
      expect(
        summarizeRetroGlitchVhsConfig(getRetroGlitchVhsPresetById('rgb-chromatic-split').config),
      ).toBe('Chromatic Split · 70% · RGB 8px · Scan 0% · Jitter 0%');
      expect(
        summarizeRetroGlitchVhsConfig(getRetroGlitchVhsPresetById('crt-scanline-phosphor').config),
      ).toBe('CRT Phosphor · 60% · RGB 2px · Scan 75% · Jitter 10%');
      expect(
        summarizeRetroGlitchVhsConfig(getRetroGlitchVhsPresetById('digital-datamosh-glitch').config),
      ).toBe('Datamosh Glitch · 80% · RGB 6px · Scan 15% · Jitter 75%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Retro Glitch & VHS/CRT Signal UI', () => {
    it('renders 4 aria-pressed presets, sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onRetroGlitchVhsChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel onRetroGlitchVhsChange={onRetroGlitchVhsChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId('retro-glitch-vhs-panel', {}, { timeout: 5000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('retro-glitch-vhs-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Select VHS Tape Drift preset
      const vhsBtn = screen.getByTestId('retro-glitch-vhs-preset-vhs-tape-drift');
      expect(vhsBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(vhsBtn);

      await waitFor(() => {
        expect(vhsBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('VHS Tape · 65% · RGB 4px · Scan 35% · Jitter 40%');
      });
      expect(onRetroGlitchVhsChange).toHaveBeenCalled();

      // Adjust Intensity, RGB Shift, Scanlines, and Jitter sliders
      const intensitySlider = screen.getByTestId('retro-glitch-vhs-intensity-slider');
      fireEvent.change(intensitySlider, { target: { value: '90' } });
      expect(vhsBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('90%');

      const rgbSlider = screen.getByTestId('retro-glitch-vhs-rgb-shift-slider');
      fireEvent.change(rgbSlider, { target: { value: '12' } });
      expect(status.textContent).toContain('RGB 12px');

      const scanlinesSlider = screen.getByTestId('retro-glitch-vhs-scanlines-slider');
      fireEvent.change(scanlinesSlider, { target: { value: '50' } });
      expect(status.textContent).toContain('Scan 50%');

      const jitterSlider = screen.getByTestId('retro-glitch-vhs-jitter-slider');
      fireEvent.change(jitterSlider, { target: { value: '60' } });
      expect(status.textContent).toContain('Jitter 60%');

      expect(onRetroGlitchVhsChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          intensity: 0.9,
          rgbShiftPx: 12,
          scanlines: 0.5,
          jitter: 0.6,
        }),
        expect.stringContaining('VHS Tape · 90% · RGB 12px · Scan 50% · Jitter 60%'),
      );

      // Select CRT Scanline Phosphor preset
      const crtBtn = screen.getByTestId('retro-glitch-vhs-preset-crt-scanline-phosphor');
      fireEvent.click(crtBtn);
      expect(crtBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('CRT Phosphor · 60% · RGB 2px · Scan 75% · Jitter 10%');

      // Bypass reset
      const resetBtn = screen.getByTestId('retro-glitch-vhs-reset');
      fireEvent.click(resetBtn);
      expect(crtBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('retro-glitch-vhs-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('retro-glitch-vhs-intensity-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('retro-glitch-vhs-intensity-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (SplitScreenTool & OverlayBlendTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'retro-signal-clip.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-retro-signal-clip',
        duration: 18,
        width: 1920,
        height: 1080,
        size: 4096,
        name: 'retro-signal-clip.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on SplitScreenTool and OverlayBlendTool', () => {
      const splitScreen = COMBINE_EXTRACT_CONFIGS.SplitScreenTool;
      const overlayBlend = COMBINE_EXTRACT_CONFIGS.OverlayBlendTool;

      for (const tool of [splitScreen, overlayBlend]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const splitStatus = splitScreen.getLiveStatus!(
        buildToolParams(splitScreen, {
          filter: 'colorbalance=rs=-0.1:bs=0.14:rh=0.18:bh=-0.12',
          divider: true,
          crf: 20,
        }),
        MOCK_CTX,
      );
      expect(splitStatus).toBe('Split Screen · Cinema Warm Grade · White Divider On · CRF 20');

      const splitFallback = splitScreen.getLiveStatus!(
        buildToolParams(splitScreen, { filter: '__proto__', divider: false }),
        MOCK_CTX,
      );
      expect(splitFallback).toContain('Black & White');
      expect(splitFallback).toContain('No Divider');

      const blendStatus = overlayBlend.getLiveStatus!(
        buildToolParams(overlayBlend, { mode: 'difference', opacity: 0.85 }),
        { ...MOCK_CTX, extraVideoCount: 1, extraVideoNames: ['layer2.mp4'] },
      );
      expect(blendStatus).toBe(
        'Overlay Blend · Difference (Abstract) · 85% Opacity · 2-Layer Composite',
      );

      const blendFallback = overlayBlend.getLiveStatus!(
        buildToolParams(overlayBlend, { mode: 'constructor', opacity: 0.65 }),
        MOCK_CTX,
      );
      expect(blendFallback).toContain('Screen (Light Leaks / Glow)');
      expect(blendFallback).toContain('Self-Blend Pass');
    });

    it('renders SplitScreenTool and OverlayBlendTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.SplitScreenTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const warmBtn = screen.getByRole('button', { name: 'Cinema Warm Grade' });
      fireEvent.click(warmBtn);
      expect(warmBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Split Screen · Cinema Warm Grade · White Divider On/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.OverlayBlendTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const glitchBlendBtn = screen.getByRole('button', {
        name: 'Psychedelic Glitch (Difference)',
      });
      fireEvent.click(glitchBlendBtn);
      expect(glitchBlendBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Overlay Blend · Difference \(Abstract\) · 85% Opacity · Self-Blend Pass/),
      ).toBeInTheDocument();
    });
  });
});

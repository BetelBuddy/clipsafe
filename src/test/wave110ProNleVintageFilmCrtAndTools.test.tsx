import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  VINTAGE_STYLIZER_PRESETS,
  VINTAGE_STYLIZER_PRESET_MAP,
  applyVintageStylizerToRgba,
  createBypassVintageStylizerConfig,
  getVintageStylizerPresetById,
  normalizeVintageStylizerConfig,
  summarizeVintageStylizerConfig,
  type VintageStylizerPresetId,
} from '@/lib/vintageFilmCrtEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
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

function createUniformFrame(
  width: number,
  height: number,
  r = 160,
  g = 160,
  b = 160,
  a = 213,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

describe('Wave 110 — Pro-NLE Video Film Scratches, Dust & Vintage CRT Scanline/Phosphor Stylizer Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Vintage Film & CRT Stylizer Engine (src/lib/vintageFilmCrtEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe undefined lookup', () => {
      expect(VINTAGE_STYLIZER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(VINTAGE_STYLIZER_PRESETS)).toBe(true);
      expect(VINTAGE_STYLIZER_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly VintageStylizerPresetId[] = [
        '16mm-archival-scratches',
        'vhs-crt-scanlines',
        'arcade-phosphor-grille',
        'super8-dust-home-movie',
      ];

      for (const id of expectedIds) {
        const preset = VINTAGE_STYLIZER_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getVintageStylizerPresetById(id)).toBe(preset);
      }

      const bypass = createBypassVintageStylizerConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.scratchDensity).toBe(0);
      expect(bypass.dustAmount).toBe(0);
      expect(bypass.scanlineIntensity).toBe(0);
      expect(bypass.phosphorMaskStrength).toBe(0);
      expect(bypass.crtCurvatureVignette).toBe(0);

      // Prototype-safe lookups must return undefined
      expect(getVintageStylizerPresetById('__proto__')).toBeUndefined();
      expect(getVintageStylizerPresetById('constructor')).toBeUndefined();
      expect(getVintageStylizerPresetById('toString')).toBeUndefined();
      expect(getVintageStylizerPresetById('non-existent')).toBeUndefined();
      expect(getVintageStylizerPresetById('')).toBeUndefined();
    });

    it('clamps hostile NaN, Infinity, and out-of-range numeric fields safely', () => {
      const sanitized = normalizeVintageStylizerConfig({
        enabled: true,
        scratchDensity: Number.NaN,
        dustAmount: Number.POSITIVE_INFINITY,
        scanlineIntensity: 4.5,
        scanlinePitchPx: 99,
        phosphorMaskStrength: -2,
        crtCurvatureVignette: Number.NEGATIVE_INFINITY,
        seed: Number.NaN,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.scratchDensity).toBe(0);
      expect(sanitized.dustAmount).toBe(0);
      expect(sanitized.scanlineIntensity).toBe(1);
      expect(sanitized.scanlinePitchPx).toBe(8);
      expect(sanitized.phosphorMaskStrength).toBe(0);
      expect(sanitized.crtCurvatureVignette).toBe(0);
      expect(Number.isInteger(sanitized.seed)).toBe(true);

      const lowPitch = normalizeVintageStylizerConfig({
        enabled: true,
        scanlinePitchPx: 0.2,
      });
      expect(lowPitch.scanlinePitchPx).toBe(2);

      expect(normalizeVintageStylizerConfig(null)).toEqual(createBypassVintageStylizerConfig());
      expect(normalizeVintageStylizerConfig(undefined)).toEqual(
        createBypassVintageStylizerConfig(),
      );
    });

    it('is non-mutating, preserves alpha verbatim, returns identity on bypass, and handles empty/mismatched buffers', () => {
      const width = 12;
      const height = 12;
      const input = createUniformFrame(width, height, 150, 140, 130, 197);
      const snapshot = new Uint8ClampedArray(input);

      // Bypass identity copy (still a new buffer)
      const bypassOut = applyVintageStylizerToRgba(
        input,
        width,
        height,
        createBypassVintageStylizerConfig(),
        0,
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      // Active preset: non-mutating & alpha preserved
      const preset = getVintageStylizerPresetById('vhs-crt-scanlines')!;
      const styled = applyVintageStylizerToRgba(input, width, height, preset.config, 3);
      expect(styled).not.toBe(input);
      expect(Array.from(input)).toEqual(Array.from(snapshot));
      for (let i = 3; i < styled.length; i += 4) {
        expect(styled[i]).toBe(197);
      }

      // Empty, zero-dimension, and mismatched buffer safety
      expect(applyVintageStylizerToRgba(new Uint8ClampedArray(0), 0, 0, preset.config)).toHaveLength(
        0,
      );
      const zeroDimOut = applyVintageStylizerToRgba(input, 0, height, preset.config);
      expect(Array.from(zeroDimOut)).toEqual(Array.from(snapshot));
      const mismatchedOut = applyVintageStylizerToRgba(input, 100, 100, preset.config);
      expect(Array.from(mismatchedOut)).toEqual(Array.from(snapshot));
    });

    it('is deterministic for identical (frameIndex, config) and animates across different frameIndex values', () => {
      const width = 24;
      const height = 24;
      const input = createUniformFrame(width, height, 128, 128, 128, 255);
      const cfg = getVintageStylizerPresetById('16mm-archival-scratches')!.config;

      const frameA1 = applyVintageStylizerToRgba(input, width, height, cfg, 7);
      const frameA2 = applyVintageStylizerToRgba(input, width, height, cfg, 7);
      const frameB = applyVintageStylizerToRgba(input, width, height, cfg, 8);

      expect(Array.from(frameA1)).toEqual(Array.from(frameA2));
      expect(Array.from(frameA1)).not.toEqual(Array.from(frameB));
    });

    it('darkens horizontal CRT scanline rows, modulates RGB phosphor grille triads, and darkens CRT corners', () => {
      const width = 18;
      const height = 18;
      const input = createUniformFrame(width, height, 160, 160, 160, 255);

      // 1. Scanlines only (pitch = 3)
      const scanlineCfg = normalizeVintageStylizerConfig({
        enabled: true,
        scanlineIntensity: 0.8,
        scanlinePitchPx: 3,
      });
      const scanOut = applyVintageStylizerToRgba(input, width, height, scanlineCfg, 0);
      const row0Idx = 0; // y = 0 -> y % 3 === 0 (darkened)
      const row1Idx = width * 4; // y = 1 -> y % 3 !== 0 (unchanged)
      const row3Idx = 3 * width * 4; // y = 3 -> y % 3 === 0 (darkened)
      expect(scanOut[row0Idx]).toBeLessThan(scanOut[row1Idx]);
      expect(scanOut[row3Idx]).toBe(scanOut[row0Idx]);
      expect(scanOut[row1Idx]).toBe(160);

      // 2. Phosphor grille only (x % 3 triad emphasis)
      const phosphorCfg = normalizeVintageStylizerConfig({
        enabled: true,
        phosphorMaskStrength: 0.8,
      });
      const phosOut = applyVintageStylizerToRgba(input, width, height, phosphorCfg, 0);
      // x = 0 -> R emphasized, G/B attenuated
      expect(phosOut[0]).toBeGreaterThan(phosOut[1]);
      expect(phosOut[0]).toBeGreaterThan(phosOut[2]);
      // x = 1 -> G emphasized, R/B attenuated
      expect(phosOut[5]).toBeGreaterThan(phosOut[4]);
      expect(phosOut[5]).toBeGreaterThan(phosOut[6]);
      // x = 2 -> B emphasized, R/G attenuated
      expect(phosOut[10]).toBeGreaterThan(phosOut[8]);
      expect(phosOut[10]).toBeGreaterThan(phosOut[9]);

      // 3. CRT corner vignette only
      const vignetteCfg = normalizeVintageStylizerConfig({
        enabled: true,
        crtCurvatureVignette: 0.9,
      });
      const vigOut = applyVintageStylizerToRgba(input, width, height, vignetteCfg, 0);
      const cornerIdx = 0; // (0, 0)
      const centerIdx = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
      expect(vigOut[cornerIdx]).toBeLessThan(vigOut[centerIdx]);
      expect(vigOut[centerIdx]).toBe(160);
    });

    it('summarizes bypass and active configurations cleanly', () => {
      expect(summarizeVintageStylizerConfig(createBypassVintageStylizerConfig())).toBe(
        'Bypass (clean digital)',
      );
      const vhs = getVintageStylizerPresetById('vhs-crt-scanlines')!;
      const summary = summarizeVintageStylizerConfig(vhs.config);
      expect(summary).toContain('Scratches 15%');
      expect(summary).toContain('Dust 18%');
      expect(summary).toContain('Scanlines 62% (3px)');
      expect(summary).toContain('Phosphor 38%');
    });
  });

  describe('2. Lazy VideoScopesPanel Film Scratches, Dust & CRT Stylizer UI', () => {
    it('renders preset buttons, sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onVintageStylizerChange = vi.fn();

      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onVintageStylizerChange={onVintageStylizerChange} />
        </Suspense>,
      );

      const panel = await screen.findByTestId('vintage-film-crt-panel');
      expect(panel).toBeInTheDocument();

      // Single role="status" invariant across the entire VideoScopesPanel
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('vintage-film-crt-status');
      expect(status.textContent).toBe('Bypass (clean digital)');

      // Select Arcade CRT preset
      const arcadeBtn = screen.getByTestId('vintage-film-crt-preset-arcade-phosphor-grille');
      expect(arcadeBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(arcadeBtn);

      await waitFor(() => {
        expect(arcadeBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toContain('Scanlines 72% (2px)');
        expect(status.textContent).toContain('Phosphor 78%');
      });
      expect(onVintageStylizerChange).toHaveBeenCalled();

      // Adjust Scratches & Dust sliders
      const scratchesSlider = screen.getByTestId('vintage-scratches-slider');
      fireEvent.change(scratchesSlider, { target: { value: '45' } });
      expect(arcadeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Scratches 45%');

      const dustSlider = screen.getByTestId('vintage-dust-slider');
      fireEvent.change(dustSlider, { target: { value: '30' } });
      expect(status.textContent).toContain('Dust 30%');

      const scanlinesSlider = screen.getByTestId('vintage-scanlines-slider');
      fireEvent.change(scanlinesSlider, { target: { value: '60' } });
      expect(status.textContent).toContain('Scanlines 60%');

      const phosphorSlider = screen.getByTestId('vintage-phosphor-slider');
      fireEvent.change(phosphorSlider, { target: { value: '40' } });
      expect(status.textContent).toContain('Phosphor 40%');

      // Bypass reset
      const resetBtn = screen.getByTestId('vintage-film-crt-reset');
      fireEvent.click(resetBtn);
      expect(status.textContent).toBe('Bypass (clean digital)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('vintage-film-crt-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('vintage-scratches-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('vintage-scratches-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (VintageTool & ChromaticAberrationTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'retro-clip.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-retro-clip',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 4096,
        name: 'retro-clip.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on VintageTool and ChromaticAberrationTool', () => {
      const vintage = COLOR_FILTERS_CONFIGS.VintageTool;
      const chromatic = COLOR_FILTERS_CONFIGS.ChromaticAberrationTool;

      for (const tool of [vintage, chromatic]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const vhsStatus = vintage.getLiveStatus!(
        buildToolParams(vintage, { intensity: 0.75, grain: 26, vignette: 0.55, vhsScanlines: true }),
        MOCK_CTX,
      );
      expect(vhsStatus).toContain('Vintage Film / VHS');
      expect(vhsStatus).toContain('80s VHS Tape');
      expect(vhsStatus).toContain('VHS Scanlines On');

      const super8Status = vintage.getLiveStatus!(
        buildToolParams(vintage, { intensity: 0.85, grain: 22, vignette: 0.65, vhsScanlines: false }),
        MOCK_CTX,
      );
      expect(super8Status).toContain('70s Super 8');
      expect(super8Status).toContain('Film Clean');

      const crtFringeStatus = chromatic.getLiveStatus!(
        buildToolParams(chromatic, { rh: 6, bh: -6, rv: 1 }),
        MOCK_CTX,
      );
      expect(crtFringeStatus).toContain('Chromatic Aberration');
      expect(crtFringeStatus).toContain('CRT Phosphor Fringe');
      expect(crtFringeStatus).toContain('R 6px, B -6px, V 1px');

      const extremeStatus = chromatic.getLiveStatus!(
        buildToolParams(chromatic, { rh: 22, bh: -22, rv: 6 }),
        MOCK_CTX,
      );
      expect(extremeStatus).toContain('Extreme 3D');
    });

    it('renders VintageTool and ChromaticAberrationTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.VintageTool} />
        </MemoryRouter>,
      );

      const vhsBtn = screen.getByRole('button', { name: '80s VHS Tape' });
      fireEvent.click(vhsBtn);
      expect(vhsBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(/80s VHS Tape · Warmth 75%/)).toBeInTheDocument();
      unmount();

      render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.ChromaticAberrationTool} />
        </MemoryRouter>,
      );

      const crtBtn = screen.getByRole('button', { name: 'CRT Phosphor Fringe' });
      fireEvent.click(crtBtn);
      expect(crtBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(/CRT Phosphor Fringe \(R 6px, B -6px, V 1px\)/)).toBeInTheDocument();
    });
  });
});

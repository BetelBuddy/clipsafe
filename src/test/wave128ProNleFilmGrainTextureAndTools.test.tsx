import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  FILM_GRAIN_TEXTURE_PRESETS,
  FILM_GRAIN_TEXTURE_PRESET_MAP,
  applyFilmGrainTextureToRgba,
  createBypassFilmGrainTextureConfig,
  getFilmGrainTexturePresetById,
  normalizeFilmGrainTextureConfig,
  summarizeFilmGrainTextureConfig,
  type FilmGrainStock,
} from '@/lib/filmGrainTextureEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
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
 * Creates a midtone gradient RGBA frame with a distinct non-255 alpha value
 * so grain modulation and exact alpha preservation are both verifiable.
 */
function createMidtoneGradientFrame(
  width: number,
  height: number,
  alpha = 211,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const base = 96 + Math.round(((x + y) / Math.max(1, width + height - 2)) * 40);
      buf[idx] = base;
      buf[idx + 1] = base;
      buf[idx + 2] = base;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 128 — Pro-NLE Phase 54: Film Grain, 35mm Dust/Gate Weave & Organic Texture Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Film Grain & 35mm Texture Engine (src/lib/filmGrainTextureEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(FILM_GRAIN_TEXTURE_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(FILM_GRAIN_TEXTURE_PRESETS)).toBe(true);
      expect(FILM_GRAIN_TEXTURE_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'kodak-vision3-35mm',
        'tri-x-16mm-doc',
        'super8-home-reel',
        'imax-65mm-clean',
      ] as const;

      for (const id of expectedIds) {
        const preset = FILM_GRAIN_TEXTURE_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getFilmGrainTexturePresetById(id)).toBe(preset);
      }

      const firstPreset = FILM_GRAIN_TEXTURE_PRESETS[0];
      expect(firstPreset.id).toBe('kodak-vision3-35mm');
      expect(firstPreset.config.stock).toBe('35mm-kodak-250d');
      expect(firstPreset.config.intensityPct).toBe(45);
      expect(firstPreset.config.grainSizePx).toBe(1.4);

      expect(getFilmGrainTexturePresetById('__proto__')).toBe(firstPreset);
      expect(getFilmGrainTexturePresetById('constructor')).toBe(firstPreset);
      expect(getFilmGrainTexturePresetById('toString')).toBe(firstPreset);
      expect(getFilmGrainTexturePresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getFilmGrainTexturePresetById('')).toBe(firstPreset);

      const bypass = createBypassFilmGrainTextureConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.intensityPct).toBe(0);
      expect(bypass.dustAmountPct).toBe(0);
      expect(bypass.gateWeavePx).toBe(0);
    });

    it('clamps hostile NaN, Infinity, negative, overflow, and invalid-stock inputs safely', () => {
      const sanitized = normalizeFilmGrainTextureConfig({
        enabled: true,
        stock: 'invalid-stock' as unknown as FilmGrainStock,
        intensityPct: Number.NaN,
        grainSizePx: Number.POSITIVE_INFINITY,
        chromaGrainPct: Number.NEGATIVE_INFINITY,
        dustAmountPct: 250,
        gateWeavePx: -5,
        frameSeed: 9_999_999,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.stock).toBe('35mm-kodak-250d');
      expect(sanitized.intensityPct).toBe(0);
      expect(sanitized.grainSizePx).toBe(1.4);
      expect(sanitized.chromaGrainPct).toBe(0);
      expect(sanitized.dustAmountPct).toBe(100);
      expect(sanitized.gateWeavePx).toBe(0);
      expect(sanitized.frameSeed).toBe(999999);

      const lowBounds = normalizeFilmGrainTextureConfig({
        enabled: true,
        stock: '16mm-tri-x-mono',
        intensityPct: -10,
        grainSizePx: 0.1,
        chromaGrainPct: -5,
        dustAmountPct: -1,
        gateWeavePx: -0.5,
        frameSeed: -42,
      });
      expect(lowBounds.stock).toBe('16mm-tri-x-mono');
      expect(lowBounds.intensityPct).toBe(0);
      expect(lowBounds.grainSizePx).toBe(0.5);
      expect(lowBounds.chromaGrainPct).toBe(0);
      expect(lowBounds.dustAmountPct).toBe(0);
      expect(lowBounds.gateWeavePx).toBe(0);
      expect(lowBounds.frameSeed).toBe(0);

      const highBounds = normalizeFilmGrainTextureConfig({
        enabled: true,
        stock: 'super8-vintage',
        intensityPct: 999,
        grainSizePx: 12.5,
        chromaGrainPct: 140,
        dustAmountPct: 120,
        gateWeavePx: 9.2,
        frameSeed: 123.7,
      });
      expect(highBounds.stock).toBe('super8-vintage');
      expect(highBounds.intensityPct).toBe(100);
      expect(highBounds.grainSizePx).toBe(4);
      expect(highBounds.chromaGrainPct).toBe(100);
      expect(highBounds.dustAmountPct).toBe(100);
      expect(highBounds.gateWeavePx).toBe(4);
      expect(highBounds.frameSeed).toBe(124);

      expect(normalizeFilmGrainTextureConfig(null)).toEqual(createBypassFilmGrainTextureConfig());
      expect(normalizeFilmGrainTextureConfig(undefined)).toEqual(
        createBypassFilmGrainTextureConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, empty, or invalid dimensions', () => {
      const width = 16;
      const height = 16;
      const input = createMidtoneGradientFrame(width, height, 197);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyFilmGrainTextureToRgba(
        input,
        width,
        height,
        createBypassFilmGrainTextureConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const preset = getFilmGrainTexturePresetById('kodak-vision3-35mm');
      const emptyOut = applyFilmGrainTextureToRgba(new Uint8ClampedArray(0), 0, 0, preset.config);
      expect(emptyOut).toHaveLength(0);

      const badDimOut = applyFilmGrainTextureToRgba(input, 100, 100, preset.config);
      expect(badDimOut).not.toBe(input);
      expect(Array.from(badDimOut)).toEqual(Array.from(snapshot));
    });

    it('applies deterministic grain across all 4 stocks (same seed identical, different seed distinct), preserves alpha verbatim, and never mutates input', () => {
      const width = 20;
      const height = 20;
      const input = createMidtoneGradientFrame(width, height, 219);
      const snapshot = new Uint8ClampedArray(input);

      for (const preset of FILM_GRAIN_TEXTURE_PRESETS) {
        const outA = applyFilmGrainTextureToRgba(input, width, height, preset.config);
        const outB = applyFilmGrainTextureToRgba(input, width, height, preset.config);
        const outDifferentSeed = applyFilmGrainTextureToRgba(input, width, height, {
          ...preset.config,
          frameSeed: preset.config.frameSeed + 17,
        });

        // Non-mutating & deterministic for same seed
        expect(outA).not.toBe(input);
        expect(Array.from(input)).toEqual(Array.from(snapshot));
        expect(Array.from(outA)).toEqual(Array.from(outB));

        // Different seed produces distinct grain
        expect(Array.from(outA)).not.toEqual(Array.from(outDifferentSeed));

        // Actually modifies RGB pixels compared to input
        let rgbDiffCount = 0;
        for (let i = 0; i < outA.length; i += 4) {
          if (
            outA[i] !== snapshot[i] ||
            outA[i + 1] !== snapshot[i + 1] ||
            outA[i + 2] !== snapshot[i + 2]
          ) {
            rgbDiffCount += 1;
          }
          // Alpha preserved verbatim across every single pixel
          expect(outA[i + 3]).toBe(219);
          expect(outDifferentSeed[i + 3]).toBe(219);
        }
        expect(rgbDiffCount).toBeGreaterThan(0);
      }

      // 16mm Tri-X Mono keeps neutral greyscale pixels monochromatic when dust=0
      const monoOut = applyFilmGrainTextureToRgba(input, width, height, {
        enabled: true,
        stock: '16mm-tri-x-mono',
        intensityPct: 75,
        grainSizePx: 2,
        chromaGrainPct: 100, // ignored for 16mm-tri-x-mono
        dustAmountPct: 0,
        gateWeavePx: 0,
        frameSeed: 400,
      });
      for (let i = 0; i < monoOut.length; i += 4) {
        expect(monoOut[i]).toBe(monoOut[i + 1]);
        expect(monoOut[i + 1]).toBe(monoOut[i + 2]);
      }
    });

    it('formats concise summaries for bypass and all 4 film grain presets', () => {
      expect(summarizeFilmGrainTextureConfig(createBypassFilmGrainTextureConfig())).toBe(
        'Bypass (clean digital)',
      );
      expect(
        summarizeFilmGrainTextureConfig(getFilmGrainTexturePresetById('kodak-vision3-35mm').config),
      ).toBe('35mm Kodak 250D · 45% · 1.4px · Dust 12% · Weave 0.4px');
      expect(
        summarizeFilmGrainTextureConfig(getFilmGrainTexturePresetById('tri-x-16mm-doc').config),
      ).toBe('16mm Tri-X Mono · 68% · 2.2px · Dust 26% · Weave 0.9px');
      expect(
        summarizeFilmGrainTextureConfig(getFilmGrainTexturePresetById('super8-home-reel').config),
      ).toBe('Super8 Vintage · 82% · 3.1px · Dust 48% · Weave 1.8px');
      expect(
        summarizeFilmGrainTextureConfig(getFilmGrainTexturePresetById('imax-65mm-clean').config),
      ).toBe('IMAX 65mm Fine · 22% · 0.8px · Dust 0% · Weave 0.0px');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Film Grain & 35mm Texture UI', () => {
    it('renders 4 aria-pressed presets, sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onFilmGrainTextureChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel onFilmGrainTextureChange={onFilmGrainTextureChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId('film-grain-texture-panel', {}, { timeout: 5000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('film-grain-texture-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (clean digital)');

      // Select Kodak Vision3 35mm preset
      const kodakBtn = screen.getByTestId('film-grain-texture-preset-kodak-vision3-35mm');
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(kodakBtn);

      await waitFor(() => {
        expect(kodakBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe(
          '35mm Kodak 250D · 45% · 1.4px · Dust 12% · Weave 0.4px',
        );
      });
      expect(onFilmGrainTextureChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('film-grain-texture-intensity-slider'), {
        target: { value: '72' },
      });
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('72%');

      fireEvent.change(screen.getByTestId('film-grain-texture-size-slider'), {
        target: { value: '2.6' },
      });
      expect(status.textContent).toContain('2.6px');

      fireEvent.change(screen.getByTestId('film-grain-texture-dust-slider'), {
        target: { value: '35' },
      });
      expect(status.textContent).toContain('Dust 35%');

      fireEvent.change(screen.getByTestId('film-grain-texture-weave-slider'), {
        target: { value: '1.5' },
      });
      expect(status.textContent).toContain('Weave 1.5px');

      expect(onFilmGrainTextureChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          intensityPct: 72,
          grainSizePx: 2.6,
          dustAmountPct: 35,
          gateWeavePx: 1.5,
        }),
        '35mm Kodak 250D · 72% · 2.6px · Dust 35% · Weave 1.5px',
      );

      // Select Super8 Home Reel preset
      const super8Btn = screen.getByTestId('film-grain-texture-preset-super8-home-reel');
      fireEvent.click(super8Btn);
      expect(super8Btn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe(
        'Super8 Vintage · 82% · 3.1px · Dust 48% · Weave 1.8px',
      );

      // Bypass reset
      fireEvent.click(screen.getByTestId('film-grain-texture-reset'));
      expect(super8Btn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (clean digital)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('film-grain-texture-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('film-grain-texture-intensity-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('film-grain-texture-intensity-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (Grid3x3Tool & CrossDissolveTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'film-reel.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-film-reel',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'film-reel.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on Grid3x3Tool and CrossDissolveTool', () => {
      const grid3x3Tool = COMBINE_EXTRACT_CONFIGS.Grid3x3Tool;
      const crossDissolveTool = COMBINE_EXTRACT_CONFIGS.CrossDissolveTool;

      for (const tool of [grid3x3Tool, crossDissolveTool]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const gridHdStatus = grid3x3Tool.getLiveStatus!(
        buildToolParams(grid3x3Tool, { cellWidth: 640, cellHeight: 360, crf: 18 }),
        { ...MOCK_CTX, extraVideoCount: 8 },
      );
      expect(gridHdStatus).toBe('3×3 Grid · 1080p Full HD Wall · 1920×1080 · 9-Clip Mosaic · CRF 18');

      const gridCustomFallback = grid3x3Tool.getLiveStatus!(
        buildToolParams(grid3x3Tool, { cellWidth: 300, cellHeight: 200, crf: 22 }),
        MOCK_CTX,
      );
      expect(gridCustomFallback).toBe(
        '3×3 Grid · Custom 3×3 Wall · 900×600 · 1-Clip Tiled Wall · CRF 22',
      );

      const dissolve2ClipStatus = crossDissolveTool.getLiveStatus!(
        buildToolParams(crossDissolveTool, { duration: 2.8, offset: 4, crf: 18 }),
        { ...MOCK_CTX, extraVideoCount: 1 },
      );
      expect(dissolve2ClipStatus).toBe(
        'Cross Dissolve · Dreamy Slow Blend · 2.8s · 2-Clip xfade @ 4.0s · CRF 18',
      );

      const dissolve1ClipStatus = crossDissolveTool.getLiveStatus!(
        buildToolParams(crossDissolveTool, { duration: 0.6, offset: 2.5, crf: 20 }),
        MOCK_CTX,
      );
      expect(dissolve1ClipStatus).toBe(
        'Cross Dissolve · Quick Cut Dissolve · 0.6s · 1-Clip Fade-In Intro · CRF 20',
      );
    });

    it('renders Grid3x3Tool and CrossDissolveTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.Grid3x3Tool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const fullHdBtn = screen.getByRole('button', { name: '1080p Full HD Wall (1920×1080)' });
      fireEvent.click(fullHdBtn);
      expect(fullHdBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/3×3 Grid · 1080p Full HD Wall · 1920×1080 · 1-Clip Tiled Wall · CRF 18/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.CrossDissolveTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const dreamyBtn = screen.getByRole('button', { name: 'Dreamy Slow Blend (2.8s)' });
      fireEvent.click(dreamyBtn);
      expect(dreamyBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Cross Dissolve · Dreamy Slow Blend · 2\.8s · 1-Clip Fade-In Intro · CRF 18/),
      ).toBeInTheDocument();
    });
  });
});

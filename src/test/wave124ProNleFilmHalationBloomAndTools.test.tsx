import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  FILM_HALATION_BLOOM_PRESETS,
  FILM_HALATION_BLOOM_PRESET_MAP,
  applyFilmHalationBloomToRgba,
  createBypassFilmHalationBloomConfig,
  getFilmHalationBloomPresetById,
  normalizeFilmHalationBloomConfig,
  summarizeFilmHalationBloomConfig,
  type FilmHalationBloomMode,
} from '@/lib/filmHalationBloomEngine';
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
 * Creates a dark frame with a bright specular white highlight square at the center.
 */
function createSpecularHighlightFrame(
  width: number,
  height: number,
  alpha = 213,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const isHighlight = Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1;
      const v = isHighlight ? 255 : 10;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

/**
 * Creates a uniformly dark frame (well below any optical bloom threshold).
 */
function createDarkFrame(width: number, height: number, alpha = 240): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 18;
    buf[i + 1] = 20;
    buf[i + 2] = 24;
    buf[i + 3] = alpha;
  }
  return buf;
}

describe('Wave 124 — Pro-NLE Phase 52: Film Halation, Bloom & Optical Glow Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Film Halation, Bloom & Optical Glow Engine (src/lib/filmHalationBloomEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(FILM_HALATION_BLOOM_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(FILM_HALATION_BLOOM_PRESETS)).toBe(true);
      expect(FILM_HALATION_BLOOM_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'kodak-5219-halation',
        'black-promist-14',
        'anamorphic-streak-bloom',
        'dreamy-pastel-glow',
      ] as const;

      for (const id of expectedIds) {
        const preset = FILM_HALATION_BLOOM_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getFilmHalationBloomPresetById(id)).toBe(preset);
      }

      const firstPreset = FILM_HALATION_BLOOM_PRESETS[0];
      expect(firstPreset.id).toBe('kodak-5219-halation');
      expect(firstPreset.config.threshold).toBe(0.72);
      expect(firstPreset.config.radiusPx).toBe(6);
      expect(firstPreset.config.intensity).toBe(0.55);

      expect(getFilmHalationBloomPresetById('__proto__')).toBe(firstPreset);
      expect(getFilmHalationBloomPresetById('constructor')).toBe(firstPreset);
      expect(getFilmHalationBloomPresetById('toString')).toBe(firstPreset);
      expect(getFilmHalationBloomPresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getFilmHalationBloomPresetById('')).toBe(firstPreset);

      const bypass = createBypassFilmHalationBloomConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.intensity).toBe(0);
    });

    it('clamps hostile NaN, Infinity, negative, overflow, and invalid-mode inputs safely', () => {
      const sanitized = normalizeFilmHalationBloomConfig({
        enabled: true,
        mode: 'invalid-mode' as unknown as FilmHalationBloomMode,
        threshold: Number.NaN,
        radiusPx: Number.POSITIVE_INFINITY,
        intensity: Number.NEGATIVE_INFINITY,
        halationRedShift: 42,
        warmth: -99,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('film-halation');
      expect(sanitized.threshold).toBe(0.72);
      expect(sanitized.radiusPx).toBe(6);
      expect(sanitized.intensity).toBe(0);
      expect(sanitized.halationRedShift).toBe(1);
      expect(sanitized.warmth).toBe(-1);

      const bounds = normalizeFilmHalationBloomConfig({
        enabled: true,
        mode: 'anamorphic-bloom',
        threshold: 0.05,
        radiusPx: 0,
        intensity: 5,
        halationRedShift: -0.4,
        warmth: 3.5,
      });
      expect(bounds.mode).toBe('anamorphic-bloom');
      expect(bounds.threshold).toBe(0.3);
      expect(bounds.radiusPx).toBe(1);
      expect(bounds.intensity).toBe(1);
      expect(bounds.halationRedShift).toBe(0);
      expect(bounds.warmth).toBe(1);

      const highBounds = normalizeFilmHalationBloomConfig({
        enabled: true,
        mode: 'pro-mist-diffusion',
        threshold: 1.5,
        radiusPx: 99,
        intensity: -2,
      });
      expect(highBounds.threshold).toBe(1);
      expect(highBounds.radiusPx).toBe(16);
      expect(highBounds.intensity).toBe(0);

      expect(normalizeFilmHalationBloomConfig(null)).toEqual(createBypassFilmHalationBloomConfig());
      expect(normalizeFilmHalationBloomConfig(undefined)).toEqual(
        createBypassFilmHalationBloomConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, empty, or invalid dimensions', () => {
      const width = 16;
      const height = 16;
      const input = createSpecularHighlightFrame(width, height, 199);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyFilmHalationBloomToRgba(
        input,
        width,
        height,
        createBypassFilmHalationBloomConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const preset = getFilmHalationBloomPresetById('kodak-5219-halation');
      const emptyOut = applyFilmHalationBloomToRgba(new Uint8ClampedArray(0), 0, 0, preset.config);
      expect(emptyOut).toHaveLength(0);

      const badDimOut = applyFilmHalationBloomToRgba(input, 100, 100, preset.config);
      expect(badDimOut).not.toBe(input);
      expect(Array.from(badDimOut)).toEqual(Array.from(snapshot));
    });

    it('blooms bright highlights into dark neighbors with warm R > B halation, leaves dark frames clean, preserves alpha, and is deterministic', () => {
      const width = 17;
      const height = 17;
      const highlightFrame = createSpecularHighlightFrame(width, height, 217);
      const highlightSnapshot = new Uint8ClampedArray(highlightFrame);
      const darkFrame = createDarkFrame(width, height, 233);
      const darkSnapshot = new Uint8ClampedArray(darkFrame);

      // Neighbor pixel just outside the 3x3 center specular highlight: (cx + 2, cy) = (10, 8)
      const neighborIdx = (8 * width + 10) * 4;
      expect(highlightFrame[neighborIdx]).toBe(10);

      for (const preset of FILM_HALATION_BLOOM_PRESETS) {
        const outA = applyFilmHalationBloomToRgba(highlightFrame, width, height, preset.config);
        const outB = applyFilmHalationBloomToRgba(highlightFrame, width, height, preset.config);

        // Non-mutating & deterministic
        expect(outA).not.toBe(highlightFrame);
        expect(Array.from(highlightFrame)).toEqual(Array.from(highlightSnapshot));
        expect(Array.from(outA)).toEqual(Array.from(outB));

        // Bright highlight blooms into dark neighbor
        expect(outA[neighborIdx]).toBeGreaterThan(highlightFrame[neighborIdx]);

        // Alpha preserved verbatim across every pixel
        for (let i = 0; i < outA.length; i += 4) {
          expect(outA[i + 3]).toBe(217);
        }

        // Dark frame below threshold stays completely clean
        const darkOut = applyFilmHalationBloomToRgba(darkFrame, width, height, preset.config);
        expect(darkOut).not.toBe(darkFrame);
        expect(Array.from(darkOut)).toEqual(Array.from(darkSnapshot));
      }

      // Film halation warm red-orange scatter specifically boosts R > B on bloomed halo pixels
      const kodakConfig = getFilmHalationBloomPresetById('kodak-5219-halation').config;
      const kodakOut = applyFilmHalationBloomToRgba(highlightFrame, width, height, kodakConfig);
      expect(kodakOut[neighborIdx]).toBeGreaterThan(kodakOut[neighborIdx + 2]);
      expect(kodakOut[neighborIdx]).toBeGreaterThan(kodakOut[neighborIdx + 1]);
    });

    it('formats concise summaries for bypass and all 4 optical glow presets', () => {
      expect(summarizeFilmHalationBloomConfig(createBypassFilmHalationBloomConfig())).toBe(
        'Bypass (no optical bloom)',
      );
      expect(
        summarizeFilmHalationBloomConfig(
          getFilmHalationBloomPresetById('kodak-5219-halation').config,
        ),
      ).toBe('Film Halation · 55% · Thresh 72% · R6px · Red 80%');
      expect(
        summarizeFilmHalationBloomConfig(
          getFilmHalationBloomPresetById('black-promist-14').config,
        ),
      ).toBe('Pro-Mist Diffusion · 42% · Thresh 65% · R8px · Red 20%');
      expect(
        summarizeFilmHalationBloomConfig(
          getFilmHalationBloomPresetById('anamorphic-streak-bloom').config,
        ),
      ).toBe('Anamorphic Bloom · 60% · Thresh 78% · R10px · Red 25%');
      expect(
        summarizeFilmHalationBloomConfig(
          getFilmHalationBloomPresetById('dreamy-pastel-glow').config,
        ),
      ).toBe('Neon Specular Glow · 48% · Thresh 55% · R9px · Red 30%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Film Halation & Optical Bloom UI', () => {
    it('renders 4 aria-pressed presets, sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onFilmHalationBloomChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel onFilmHalationBloomChange={onFilmHalationBloomChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId('film-halation-bloom-panel', {}, { timeout: 15000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('film-halation-bloom-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (no optical bloom)');

      // Select Kodak 5219 Halation preset
      const kodakBtn = screen.getByTestId('film-halation-bloom-preset-kodak-5219-halation');
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(kodakBtn);

      await waitFor(() => {
        expect(kodakBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Film Halation · 55% · Thresh 72% · R6px · Red 80%');
      });
      expect(onFilmHalationBloomChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('film-halation-bloom-intensity-slider'), {
        target: { value: '70' },
      });
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('70%');

      fireEvent.change(screen.getByTestId('film-halation-bloom-threshold-slider'), {
        target: { value: '62' },
      });
      expect(status.textContent).toContain('Thresh 62%');

      fireEvent.change(screen.getByTestId('film-halation-bloom-radius-slider'), {
        target: { value: '12' },
      });
      expect(status.textContent).toContain('R12px');

      fireEvent.change(screen.getByTestId('film-halation-bloom-red-shift-slider'), {
        target: { value: '90' },
      });
      expect(status.textContent).toContain('Red 90%');

      expect(onFilmHalationBloomChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          intensity: 0.7,
          threshold: 0.62,
          radiusPx: 12,
          halationRedShift: 0.9,
        }),
        'Film Halation · 70% · Thresh 62% · R12px · Red 90%',
      );

      // Select Anamorphic Streak Bloom preset
      const anamorphicBtn = screen.getByTestId(
        'film-halation-bloom-preset-anamorphic-streak-bloom',
      );
      fireEvent.click(anamorphicBtn);
      expect(anamorphicBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('Anamorphic Bloom · 60% · Thresh 78% · R10px · Red 25%');

      // Bypass reset
      fireEvent.click(screen.getByTestId('film-halation-bloom-reset'));
      expect(anamorphicBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (no optical bloom)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('film-halation-bloom-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('film-halation-bloom-intensity-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('film-halation-bloom-intensity-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (PipTool & SideBySideTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'cinema-reel.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-cinema-reel',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'cinema-reel.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on PipTool and SideBySideTool', () => {
      const pipTool = COMBINE_EXTRACT_CONFIGS.PipTool;
      const sideBySideTool = COMBINE_EXTRACT_CONFIGS.SideBySideTool;

      for (const tool of [pipTool, sideBySideTool]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const pipStatus = pipTool.getLiveStatus!(
        buildToolParams(pipTool, { position: 'top-left', scale: 25, margin: 16 }),
        { ...MOCK_CTX, extraVideoCount: 1 },
      );
      expect(pipStatus).toBe('PiP · Top Left · 25% Width · 16px Margin · 2 Clips Ready');

      const pipFallback = pipTool.getLiveStatus!(
        buildToolParams(pipTool, { position: '__proto__', scale: 30, margin: 24 }),
        MOCK_CTX,
      );
      expect(pipFallback).toBe(
        'PiP · Bottom Right · 30% Width · 24px Margin · Waiting for Inset Clip',
      );

      const sbsStatus = sideBySideTool.getLiveStatus!(
        buildToolParams(sideBySideTool, { height: '1080', mirrorRight: true, crf: 18 }),
        { ...MOCK_CTX, extraVideoCount: 1 },
      );
      expect(sbsStatus).toBe(
        'Side by Side · 1080p Full HD · Right Mirrored · 2-Clip Pair · CRF 18',
      );

      const sbsFallback = sideBySideTool.getLiveStatus!(
        buildToolParams(sideBySideTool, { height: 'constructor', mirrorRight: false, crf: 20 }),
        MOCK_CTX,
      );
      expect(sbsFallback).toBe(
        'Side by Side · 720p HD · Standard Orientation · Self-Compare · CRF 20',
      );
    });

    it('renders PipTool and SideBySideTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.PipTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const facecamBtn = screen.getByRole('button', { name: 'Gaming Facecam (TL 25%)' });
      fireEvent.click(facecamBtn);
      expect(facecamBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/PiP · Top Left · 25% Width · 16px Margin · Waiting for Inset Clip/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.SideBySideTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const mirrorBtn = screen.getByRole('button', { name: 'Mirrored Symmetry (720p)' });
      fireEvent.click(mirrorBtn);
      expect(mirrorBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Side by Side · 720p HD · Right Mirrored · Self-Compare · CRF 20/),
      ).toBeInTheDocument();
    });
  });
});

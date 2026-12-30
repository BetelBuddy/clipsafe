import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  LENS_DISTORTION_VIGNETTE_PRESETS,
  LENS_DISTORTION_VIGNETTE_PRESET_MAP,
  applyLensDistortionVignetteToRgba,
  createBypassLensDistortionVignetteConfig,
  getLensDistortionVignettePresetById,
  normalizeLensDistortionVignetteConfig,
  summarizeLensDistortionVignetteConfig,
  type LensDistortionMode,
} from '@/lib/lensDistortionVignetteEngine';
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
 * Creates a uniform mid-gray RGBA frame with a distinct non-255 alpha value
 * so vignette falloff and verbatim alpha preservation are directly measurable.
 */
function createUniformFrame(
  width: number,
  height: number,
  value = 200,
  alpha = 213,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = value;
    buf[i + 1] = value;
    buf[i + 2] = value;
    buf[i + 3] = alpha;
  }
  return buf;
}

/**
 * Creates a high-contrast radial gradient + vertical edge test pattern
 * so barrel/pincushion geometric shift and radial R/B chromatic dispersion are unambiguous.
 */
function createHighContrastPatternFrame(
  width: number,
  height: number,
  alpha = 189,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const maxR = Math.hypot(cx, cy) || 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const distNorm = Math.hypot(x - cx, y - cy) / maxR;
      // Smooth monotonic radial ramp from 240 at center down to 20 at corners
      const val = Math.round(240 - distNorm * 220);
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 132 — Pro-NLE Phase 56: Video Chromatic Dispersion, Lens Distortion & Anamorphic Vignette Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Lens Distortion & Anamorphic Vignette Engine (src/lib/lensDistortionVignetteEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(LENS_DISTORTION_VIGNETTE_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(LENS_DISTORTION_VIGNETTE_PRESETS)).toBe(true);
      expect(LENS_DISTORTION_VIGNETTE_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'action-cam-dewarp',
        'anamorphic-2x-edge',
        'vintage-35mm-prime',
        'subtle-portrait-vignette',
      ] as const;

      for (const id of expectedIds) {
        const preset = LENS_DISTORTION_VIGNETTE_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getLensDistortionVignettePresetById(id)).toBe(preset);
      }

      const firstPreset = LENS_DISTORTION_VIGNETTE_PRESETS[0];
      expect(firstPreset.id).toBe('action-cam-dewarp');
      expect(firstPreset.config).toEqual({
        enabled: true,
        mode: 'pincushion-dewarp',
        distortionK1: -0.28,
        chromaticFringe: 0.08,
        vignetteStrength: 0.1,
        vignetteRoundness: 0.85,
        edgeScale: 1.08,
      });

      expect(getLensDistortionVignettePresetById('__proto__')).toBe(firstPreset);
      expect(getLensDistortionVignettePresetById('constructor')).toBe(firstPreset);
      expect(getLensDistortionVignettePresetById('toString')).toBe(firstPreset);
      expect(getLensDistortionVignettePresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getLensDistortionVignettePresetById('')).toBe(firstPreset);

      const bypass = createBypassLensDistortionVignetteConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.distortionK1).toBe(0);
      expect(bypass.chromaticFringe).toBe(0);
      expect(bypass.vignetteStrength).toBe(0);
      expect(bypass.edgeScale).toBe(1.0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'invalid-optics' as unknown as LensDistortionMode,
        distortionK1: Number.NaN,
        chromaticFringe: Number.POSITIVE_INFINITY,
        vignetteStrength: Number.NEGATIVE_INFINITY,
        vignetteRoundness: Number.NaN,
        edgeScale: Number.POSITIVE_INFINITY,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('vintage-prime');
      expect(sanitized.distortionK1).toBe(0);
      expect(sanitized.chromaticFringe).toBe(0);
      expect(sanitized.vignetteStrength).toBe(0);
      expect(sanitized.vignetteRoundness).toBe(0.8);
      expect(sanitized.edgeScale).toBe(1.0);

      const lowBounds = normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'pincushion-dewarp',
        distortionK1: -9.5,
        chromaticFringe: -0.5,
        vignetteStrength: -2,
        vignetteRoundness: -1,
        edgeScale: 0.1,
      });
      expect(lowBounds.mode).toBe('pincushion-dewarp');
      expect(lowBounds.distortionK1).toBe(-0.6);
      expect(lowBounds.chromaticFringe).toBe(0);
      expect(lowBounds.vignetteStrength).toBe(0);
      expect(lowBounds.vignetteRoundness).toBe(0.2);
      expect(lowBounds.edgeScale).toBe(0.8);

      const highBounds = normalizeLensDistortionVignetteConfig({
        enabled: true,
        mode: 'barrel-fisheye',
        distortionK1: 4.2,
        chromaticFringe: 5,
        vignetteStrength: 3.1,
        vignetteRoundness: 2.5,
        edgeScale: 4.0,
      });
      expect(highBounds.mode).toBe('barrel-fisheye');
      expect(highBounds.distortionK1).toBe(0.6);
      expect(highBounds.chromaticFringe).toBe(1);
      expect(highBounds.vignetteStrength).toBe(1);
      expect(highBounds.vignetteRoundness).toBe(1);
      expect(highBounds.edgeScale).toBe(1.3);

      expect(normalizeLensDistortionVignetteConfig(null)).toEqual(
        createBypassLensDistortionVignetteConfig(),
      );
      expect(normalizeLensDistortionVignetteConfig(undefined)).toEqual(
        createBypassLensDistortionVignetteConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, zero-effect config, empty, or mismatched buffers', () => {
      const width = 16;
      const height = 16;
      const input = createHighContrastPatternFrame(width, height, 203);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyLensDistortionVignetteToRgba(
        input,
        width,
        height,
        createBypassLensDistortionVignetteConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const zeroEffectOut = applyLensDistortionVignetteToRgba(input, width, height, {
        enabled: true,
        mode: 'vintage-prime',
        distortionK1: 0,
        chromaticFringe: 0,
        vignetteStrength: 0,
        vignetteRoundness: 0.8,
        edgeScale: 1.0,
      });
      expect(zeroEffectOut).not.toBe(input);
      expect(Array.from(zeroEffectOut)).toEqual(Array.from(snapshot));

      const preset = getLensDistortionVignettePresetById('anamorphic-2x-edge');
      expect(
        applyLensDistortionVignetteToRgba(new Uint8ClampedArray(0), 0, 0, preset.config),
      ).toHaveLength(0);

      const mismatchedOut = applyLensDistortionVignetteToRgba(input, 99, 99, preset.config);
      expect(mismatchedOut).not.toBe(input);
      expect(Array.from(mismatchedOut)).toEqual(Array.from(snapshot));
    });

    it('produces opposing barrel vs. pincushion geometric shifts and preserves alpha verbatim', () => {
      const width = 25;
      const height = 25;
      const input = createHighContrastPatternFrame(width, height, 177);
      const snapshot = new Uint8ClampedArray(input);

      const barrelOut = applyLensDistortionVignetteToRgba(input, width, height, {
        enabled: true,
        mode: 'barrel-fisheye',
        distortionK1: 0.45,
        chromaticFringe: 0,
        vignetteStrength: 0,
        vignetteRoundness: 1,
        edgeScale: 1,
      });

      const pincushionOut = applyLensDistortionVignetteToRgba(input, width, height, {
        enabled: true,
        mode: 'pincushion-dewarp',
        distortionK1: -0.45,
        chromaticFringe: 0,
        vignetteStrength: 0,
        vignetteRoundness: 1,
        edgeScale: 1,
      });

      // Never mutates caller buffer
      expect(Array.from(input)).toEqual(Array.from(snapshot));

      // Center pixel (12, 12) stays unchanged in both distortion modes
      const centerIdx = (12 * width + 12) * 4;
      expect(barrelOut[centerIdx]).toBe(snapshot[centerIdx]);
      expect(pincushionOut[centerIdx]).toBe(snapshot[centerIdx]);

      // Mid-outer pixel (3, 12): radial ramp decreases outward, so
      // barrel (k1 > 0) samples further outward -> darker than original,
      // pincushion (k1 < 0) samples closer to center -> brighter than original.
      const edgeIdx = (12 * width + 3) * 4;
      expect(barrelOut[edgeIdx]).toBeLessThan(snapshot[edgeIdx]);
      expect(pincushionOut[edgeIdx]).toBeGreaterThan(snapshot[edgeIdx]);
      expect(pincushionOut[edgeIdx]).toBeGreaterThan(barrelOut[edgeIdx]);

      // Alpha preserved verbatim across every single pixel
      for (let i = 0; i < input.length; i += 4) {
        expect(barrelOut[i + 3]).toBe(177);
        expect(pincushionOut[i + 3]).toBe(177);
      }
    });

    it('separates R and B channels radially at frame edges under chromatic dispersion while keeping center neutral', () => {
      const width = 25;
      const height = 25;
      const input = createHighContrastPatternFrame(width, height, 222);

      const out = applyLensDistortionVignetteToRgba(input, width, height, {
        enabled: true,
        mode: 'anamorphic-edge',
        distortionK1: 0,
        chromaticFringe: 0.85,
        vignetteStrength: 0,
        vignetteRoundness: 0.5,
        edgeScale: 1,
      });

      // Center pixel has zero radial dispersion -> R === G === B
      const centerIdx = (12 * width + 12) * 4;
      expect(out[centerIdx]).toBe(out[centerIdx + 1]);
      expect(out[centerIdx + 1]).toBe(out[centerIdx + 2]);

      // Outer edge pixel (2, 12) shows clear R vs. B chromatic separation
      const outerIdx = (12 * width + 2) * 4;
      expect(Math.abs(out[outerIdx] - out[outerIdx + 2])).toBeGreaterThan(4);
      expect(out[outerIdx + 2]).toBeGreaterThan(out[outerIdx]);
      expect(out[outerIdx + 3]).toBe(222);
    });

    it('darkens corners while preserving center luminance for vignette and respects elliptical anamorphic roundness', () => {
      const width = 25;
      const height = 25;
      const input = createUniformFrame(width, height, 200, 165);

      const out = applyLensDistortionVignetteToRgba(input, width, height, {
        enabled: true,
        mode: 'anamorphic-edge',
        distortionK1: 0,
        chromaticFringe: 0,
        vignetteStrength: 0.6,
        vignetteRoundness: 0.4,
        edgeScale: 1,
      });

      const centerIdx = (12 * width + 12) * 4;
      const cornerIdx = 0; // (0, 0)
      const leftEdgeIdx = (12 * width + 0) * 4; // (0, 12)
      const topEdgeIdx = (0 * width + 12) * 4; // (12, 0)

      // Center brightness is preserved
      expect(out[centerIdx]).toBe(200);
      expect(out[centerIdx + 1]).toBe(200);
      expect(out[centerIdx + 2]).toBe(200);

      // Corner is substantially darker than center
      expect(out[cornerIdx]).toBeLessThan(150);

      // Anamorphic oval (roundness = 0.4 < 1) preserves horizontal edges brighter than vertical edges
      expect(out[leftEdgeIdx]).toBeGreaterThan(out[topEdgeIdx]);

      // Alpha preserved verbatim
      for (let i = 0; i < input.length; i += 4) {
        expect(out[i + 3]).toBe(165);
      }
    });

    it('formats concise summaries for bypass and all 4 presets', () => {
      expect(
        summarizeLensDistortionVignetteConfig(createBypassLensDistortionVignetteConfig()),
      ).toBe('Bypass (rectilinear optics)');
      expect(
        summarizeLensDistortionVignetteConfig(
          getLensDistortionVignettePresetById('action-cam-dewarp').config,
        ),
      ).toBe('Pincushion De-Warp · K1 -0.28 · Fringe 8% · Vig 10%');
      expect(
        summarizeLensDistortionVignetteConfig(
          getLensDistortionVignettePresetById('anamorphic-2x-edge').config,
        ),
      ).toBe('Anamorphic Edge · K1 +0.14 · Fringe 35% · Vig 42%');
      expect(
        summarizeLensDistortionVignetteConfig(
          getLensDistortionVignettePresetById('vintage-35mm-prime').config,
        ),
      ).toBe('Vintage Prime · K1 +0.10 · Fringe 28% · Vig 36%');
      expect(
        summarizeLensDistortionVignetteConfig(
          getLensDistortionVignettePresetById('subtle-portrait-vignette').config,
        ),
      ).toBe('Vintage Prime · K1 0.00 · Fringe 0% · Vig 28%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Lens Distortion & Vignette UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onLensDistortionVignetteChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel
              onLensDistortionVignetteChange={onLensDistortionVignetteChange}
            />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'lens-distortion-vignette-panel',
        {},
        { timeout: 5000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have strictly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('lens-distortion-vignette-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (rectilinear optics)');

      // Select Action Cam De-Warp preset
      const dewarpBtn = screen.getByTestId('lens-distortion-vignette-preset-action-cam-dewarp');
      expect(dewarpBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(dewarpBtn);

      await waitFor(() => {
        expect(dewarpBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Pincushion De-Warp · K1 -0.28 · Fringe 8% · Vig 10%');
      });
      expect(onLensDistortionVignetteChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('lens-distortion-vignette-k1-slider'), {
        target: { value: '0.32' },
      });
      expect(dewarpBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('K1 +0.32');

      fireEvent.change(screen.getByTestId('lens-distortion-vignette-fringe-slider'), {
        target: { value: '45' },
      });
      expect(status.textContent).toContain('Fringe 45%');

      fireEvent.change(screen.getByTestId('lens-distortion-vignette-vignette-slider'), {
        target: { value: '50' },
      });
      expect(status.textContent).toContain('Vig 50%');

      fireEvent.change(screen.getByTestId('lens-distortion-vignette-scale-slider'), {
        target: { value: '112' },
      });

      expect(onLensDistortionVignetteChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          mode: 'barrel-fisheye',
          distortionK1: 0.32,
          chromaticFringe: 0.45,
          vignetteStrength: 0.5,
          edgeScale: 1.12,
        }),
        'Barrel Fisheye · K1 +0.32 · Fringe 45% · Vig 50%',
      );

      // Select Anamorphic 2x Edge preset
      const anamorphicBtn = screen.getByTestId(
        'lens-distortion-vignette-preset-anamorphic-2x-edge',
      );
      fireEvent.click(anamorphicBtn);
      expect(anamorphicBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('Anamorphic Edge · K1 +0.14 · Fringe 35% · Vig 42%');

      // Bypass reset
      fireEvent.click(screen.getByTestId('lens-distortion-vignette-reset'));
      expect(anamorphicBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (rectilinear optics)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('lens-distortion-vignette-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('lens-distortion-vignette-k1-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('lens-distortion-vignette-k1-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (FirstFrameTool & LastFrameTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'anamorphic-shot.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-anamorphic-shot',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'anamorphic-shot.mp4',
      });
    });

    it('freezes 4 presets, exposes ReadonlyMap-backed getLiveStatus, and preserves buildArgs on FirstFrameTool and LastFrameTool', () => {
      const firstFrameTool = COMBINE_EXTRACT_CONFIGS.FirstFrameTool;
      const lastFrameTool = COMBINE_EXTRACT_CONFIGS.LastFrameTool;

      for (const tool of [firstFrameTool, lastFrameTool]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      expect(
        firstFrameTool.getLiveStatus!(
          buildToolParams(firstFrameTool, { format: 'png', width: 0 }),
          MOCK_CTX,
        ),
      ).toBe('First Frame · PNG (Lossless) · Original Resolution (1920×1080)');

      expect(
        firstFrameTool.getLiveStatus!(
          buildToolParams(firstFrameTool, { format: 'jpg', width: 1280 }),
          MOCK_CTX,
        ),
      ).toBe('First Frame · JPEG (Compact) · HD Thumbnail 1280px');

      expect(
        firstFrameTool.getLiveStatus!(
          buildToolParams(firstFrameTool, { format: '__proto__', width: 900 }),
          MOCK_CTX,
        ),
      ).toBe('First Frame · PNG (Lossless) · Resize 900px');

      const firstArgs = firstFrameTool.buildArgs(
        buildToolParams(firstFrameTool, { format: 'jpg', width: 1280 }),
        'mp4',
        MOCK_CTX,
      );
      expect(firstArgs.outputFileName).toBe('first_frame.jpg');
      expect(firstArgs.args).toContain('-vframes');
      expect(firstArgs.args).toContain('scale=1280:-2');

      expect(
        lastFrameTool.getLiveStatus!(
          buildToolParams(lastFrameTool, { format: 'png', offset: 0.05 }),
          MOCK_CTX,
        ),
      ).toBe('Last Frame · PNG (Lossless) · Final Frame (-0.05s EOF)');

      expect(
        lastFrameTool.getLiveStatus!(
          buildToolParams(lastFrameTool, { format: 'jpg', offset: 1.5 }),
          MOCK_CTX,
        ),
      ).toBe('Last Frame · JPEG (Compact) · End-Card Capture (-1.50s EOF)');

      const lastArgs = lastFrameTool.buildArgs(
        buildToolParams(lastFrameTool, { format: 'jpg', offset: 0.75 }),
        'mp4',
        MOCK_CTX,
      );
      expect(lastArgs.outputFileName).toBe('last_frame.jpg');
      expect(lastArgs.args).toContain('-sseof');
      expect(lastArgs.args).toContain('-0.75');
    });

    it('renders FirstFrameTool and LastFrameTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.FirstFrameTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const ytThumbBtn = screen.getByRole('button', { name: 'YouTube Thumbnail (1280px JPG)' });
      fireEvent.click(ytThumbBtn);
      expect(ytThumbBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/First Frame · JPEG \(Compact\) · HD Thumbnail 1280px/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.LastFrameTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const endCardBtn = screen.getByRole('button', { name: 'End-Card Still (1.50s JPG)' });
      fireEvent.click(endCardBtn);
      expect(endCardBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Last Frame · JPEG \(Compact\) · End-Card Capture \(-1\.50s EOF\)/),
      ).toBeInTheDocument();
    });
  });
});

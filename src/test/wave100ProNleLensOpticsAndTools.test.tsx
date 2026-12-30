import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  LENS_OPTICS_PRESETS,
  LENS_OPTICS_PRESET_MAP,
  DEFAULT_LENS_OPTICS_PRESET_ID,
  applyLensOpticsCpu,
  computeUndistortionAutoScale,
  createNeutralLensOpticsConfig,
  evaluateRadialDistortion,
  getLensOpticsPreset,
  sanitizeLensOpticsConfig,
  summarizeLensOpticsConfig,
  type LensOpticsPresetId,
} from '@/lib/lensOpticsEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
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

function makeUniformFrame(
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = a;
  }
  return buf;
}

describe('Wave 100 — Pro-NLE Video Lens Distortion, Chromatic Aberration & Vignette Optical Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Lens Optics Engine (src/lib/lensOpticsEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and safe prototype-pollution-free fallback', () => {
      expect(LENS_OPTICS_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(LENS_OPTICS_PRESETS)).toBe(true);
      expect(LENS_OPTICS_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly LensOpticsPresetId[] = [
        'action-cam-fisheye-fix',
        'wide-angle-rectilinear',
        'vintage-anamorphic-vignette',
        'neutral-bypass',
      ];

      for (const id of expectedIds) {
        const preset = LENS_OPTICS_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getLensOpticsPreset(id)).toBe(preset);
      }

      const actionCam = getLensOpticsPreset('action-cam-fisheye-fix').config;
      expect(actionCam).toEqual({
        distortionK1: -0.34,
        distortionK2: 0.08,
        chromaticAberration: -0.004,
        vignetteAmount: -0.15,
        vignetteMidpoint: 0.65,
        autoScale: true,
      });

      expect(getLensOpticsPreset('unknown').id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
      expect(getLensOpticsPreset('').id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
      expect(getLensOpticsPreset(null).id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
      expect(getLensOpticsPreset(undefined).id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
      expect(getLensOpticsPreset('__proto__').id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
      expect(getLensOpticsPreset('constructor').id).toBe(DEFAULT_LENS_OPTICS_PRESET_ID);
    });

    it('sanitizes and clamps NaN, Infinity, and out-of-range values into deeply frozen config', () => {
      const hostile = sanitizeLensOpticsConfig({
        distortionK1: Number.NaN,
        distortionK2: Number.POSITIVE_INFINITY,
        chromaticAberration: 0.5,
        vignetteAmount: -99,
        vignetteMidpoint: 0.01,
        autoScale: true,
      });

      expect(Object.isFrozen(hostile)).toBe(true);
      expect(hostile.distortionK1).toBe(0);
      expect(hostile.distortionK2).toBe(0);
      expect(hostile.chromaticAberration).toBe(0.03);
      expect(hostile.vignetteAmount).toBe(-1);
      expect(hostile.vignetteMidpoint).toBe(0.1);
      expect(hostile.autoScale).toBe(true);

      const upper = sanitizeLensOpticsConfig({
        distortionK1: 5,
        distortionK2: -5,
        chromaticAberration: -1,
        vignetteAmount: 5,
        vignetteMidpoint: 2,
      });
      expect(upper.distortionK1).toBe(0.8);
      expect(upper.distortionK2).toBe(-0.4);
      expect(upper.chromaticAberration).toBe(-0.03);
      expect(upper.vignetteAmount).toBe(1);
      expect(upper.vignetteMidpoint).toBe(0.95);
    });

    it('evaluates Brown-Conrady radial distortion and minimum corner-safe auto-scale accurately', () => {
      expect(evaluateRadialDistortion(0, -0.34, 0.08)).toBe(0);
      expect(evaluateRadialDistortion(0.5, 0, 0)).toBeCloseTo(0.5, 6);
      expect(evaluateRadialDistortion(1, -0.34, 0.08)).toBeCloseTo(0.74, 6);
      expect(evaluateRadialDistortion(1, 0.2, 0.05)).toBeCloseTo(1.25, 6);
      expect(evaluateRadialDistortion(Number.NaN, -0.2, 0)).toBe(0);
      expect(evaluateRadialDistortion(-0.5, -0.2, 0)).toBe(0);

      expect(computeUndistortionAutoScale(0, 0)).toBe(1.0);
      expect(computeUndistortionAutoScale(Number.NaN, Number.POSITIVE_INFINITY)).toBe(1.0);

      const actionScale = computeUndistortionAutoScale(-0.34, 0.08);
      expect(actionScale).toBeGreaterThan(1.0);
      expect(actionScale).toBeLessThanOrEqual(2.0);
      expect(actionScale.toFixed(2)).toBe('1.18');

      const pincushionScale = computeUndistortionAutoScale(0.35, 0.05);
      expect(pincushionScale).toBeGreaterThanOrEqual(1.4);
      expect(pincushionScale).toBeLessThanOrEqual(2.0);

      const extremeScale = computeUndistortionAutoScale(0.8, 0.4);
      expect(extremeScale).toBe(2.0);
    });

    it('applies exact identity bypass, barrel undistortion, R/B chromatic aberration shift, vignette darken/lift, and alpha preservation', () => {
      const w = 17;
      const h = 17;

      // 1. Exact identity copy on bypass
      const uniform = makeUniformFrame(w, h, 120, 140, 160, 215);
      const bypassed = applyLensOpticsCpu(uniform, w, h, createNeutralLensOpticsConfig());
      expect(bypassed).not.toBe(uniform);
      expect(bypassed).toEqual(uniform);

      // 2. Barrel undistortion warps a vertical stripe grid and autoScale keeps corners non-black
      const stripeFrame = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4;
          const v = Math.round((x / (w - 1)) * 200) + 30;
          stripeFrame[idx] = v;
          stripeFrame[idx + 1] = v;
          stripeFrame[idx + 2] = v;
          stripeFrame[idx + 3] = 200;
        }
      }

      const undistorted = applyLensOpticsCpu(stripeFrame, w, h, {
        distortionK1: -0.34,
        distortionK2: 0.08,
        chromaticAberration: 0,
        vignetteAmount: 0,
        autoScale: true,
      });
      expect(undistorted).not.toEqual(stripeFrame);
      // Corner pixel stays non-black with autoScale=true
      expect(undistorted[0]).toBeGreaterThan(20);
      // Alpha preserved identically in [0, 255]
      for (let i = 3; i < undistorted.length; i += 4) {
        expect(undistorted[i]).toBe(200);
      }

      // 3. Chromatic aberration shifts R and B in opposite radial directions on a horizontal gradient
      const caOut = applyLensOpticsCpu(stripeFrame, w, h, {
        distortionK1: 0,
        distortionK2: 0,
        chromaticAberration: 0.025,
        vignetteAmount: 0,
        autoScale: false,
      });
      const sampleIdx = (8 * w + 14) * 4;
      expect(caOut[sampleIdx]).toBeGreaterThan(caOut[sampleIdx + 1]); // R shifted outward into brighter region
      expect(caOut[sampleIdx + 2]).toBeLessThan(caOut[sampleIdx + 1]); // B shifted inward into darker region

      // 4. Positive vignette darkens corners while leaving center untouched
      const vigDark = applyLensOpticsCpu(uniform, w, h, {
        distortionK1: 0,
        distortionK2: 0,
        chromaticAberration: 0,
        vignetteAmount: 0.6,
        vignetteMidpoint: 0.55,
        autoScale: false,
      });
      const centerIdx = (8 * w + 8) * 4;
      expect(vigDark[centerIdx]).toBe(120);
      expect(vigDark[0]).toBeLessThan(80);
      expect(vigDark[3]).toBe(215);

      // 5. Negative vignette lifts corners while leaving center untouched
      const vigLift = applyLensOpticsCpu(uniform, w, h, {
        distortionK1: 0,
        distortionK2: 0,
        chromaticAberration: 0,
        vignetteAmount: -0.5,
        vignetteMidpoint: 0.55,
        autoScale: false,
      });
      expect(vigLift[centerIdx]).toBe(120);
      expect(vigLift[0]).toBeGreaterThan(145);
      expect(vigLift[3]).toBe(215);
    });

    it('handles empty, 0-dim, NaN-dim, and mismatched buffers safely and formats concise summaries', () => {
      const uniform = makeUniformFrame(8, 8, 100, 120, 140, 255);

      expect(applyLensOpticsCpu(new Uint8ClampedArray(0), 0, 0, createNeutralLensOpticsConfig())).toEqual(
        new Uint8ClampedArray(0),
      );
      expect(
        applyLensOpticsCpu(uniform, 0, 8, getLensOpticsPreset('action-cam-fisheye-fix').config),
      ).toEqual(uniform);
      expect(
        applyLensOpticsCpu(uniform, Number.NaN, 8, getLensOpticsPreset('wide-angle-rectilinear').config),
      ).toEqual(uniform);
      expect(
        applyLensOpticsCpu(uniform, 64, 64, getLensOpticsPreset('vintage-anamorphic-vignette').config),
      ).toEqual(uniform);

      expect(summarizeLensOpticsConfig(createNeutralLensOpticsConfig())).toContain('Bypass');
      expect(
        summarizeLensOpticsConfig(getLensOpticsPreset('action-cam-fisheye-fix').config),
      ).toBe('K1 -0.34 • CA -0.4% • Vignette -15% • Auto-Scale 1.18x');
    });
  });

  describe('2. Lazy VideoScopesPanel Lens Optics, Chromatic Aberration & Vignette UI', () => {
    it('renders 4 aria-pressed presets, sliders, Auto-Scale, Reset, collapse toggle, and polite status while preserving single role="status"', async () => {
      const onLensOpticsChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onLensOpticsChange={onLensOpticsChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('lens-optics-panel'));
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const actionBtn = screen.getByTestId('lens-optics-preset-action-cam-fisheye-fix');
      const wideBtn = screen.getByTestId('lens-optics-preset-wide-angle-rectilinear');
      const vintageBtn = screen.getByTestId('lens-optics-preset-vintage-anamorphic-vignette');
      const bypassBtn = screen.getByTestId('lens-optics-preset-neutral-bypass');

      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(actionBtn).toHaveAttribute('aria-pressed', 'false');
      expect(wideBtn).toHaveAttribute('aria-pressed', 'false');
      expect(vintageBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('lens-optics-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Bypass');

      // Select Action Cam Fix preset
      fireEvent.click(actionBtn);
      expect(actionBtn).toHaveAttribute('aria-pressed', 'true');
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('K1 -0.34 • CA -0.4% • Vignette -15% • Auto-Scale 1.18x');
      expect(onLensOpticsChange).toHaveBeenLastCalledWith(
        getLensOpticsPreset('action-cam-fisheye-fix').config,
      );

      // Toggle Auto-Scale off
      const autoScaleBtn = screen.getByTestId('lens-optics-autoscale-toggle');
      expect(autoScaleBtn).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(autoScaleBtn);
      expect(autoScaleBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Scale 1.00x');

      // Adjust K1, Chromatic Aberration, and Vignette sliders
      fireEvent.change(screen.getByTestId('lens-distortion-k1-slider'), { target: { value: '0.2' } });
      expect(status.textContent).toContain('K1 +0.20');

      fireEvent.change(screen.getByTestId('lens-chromatic-aberration-slider'), {
        target: { value: '0.012' },
      });
      expect(status.textContent).toContain('CA +1.2%');

      fireEvent.change(screen.getByTestId('lens-vignette-amount-slider'), {
        target: { value: '0.4' },
      });
      expect(status.textContent).toContain('Vignette +40%');

      // Reset back to Bypass
      fireEvent.click(screen.getByTestId('lens-optics-reset'));
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('lens-optics-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('lens-optics-status')).toBeNull();
    });
  });

  describe('3. Standalone Tool Upgrades — FalseColorTool & ZebraStripesTool', () => {
    beforeEach(() => {
      const mockFile = new File([new Uint8Array(64)], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(mockFile, {
        url: 'blob:https://clipsafe.local/sample.mp4',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 64,
        name: 'sample.mp4',
      });
    });

    it('FalseColorTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.FalseColorTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Viridis (Exposure Zones)');
      expect(defaultStatus).toContain('Neutral Gain (1.00×)');

      const built = config.buildArgs(
        buildToolParams(config, { preset: 'turbo', contrast: 1.35 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('pseudocolor=preset=turbo');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'High-Gain Clip Check' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'False Color Exposure · Turbo (High Precision) · High-Gain Clip Check (1.35×) · Quality CRF 18',
      );
    });

    it('ZebraStripesTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.ZebraStripesTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('90% IRE (Broadcast Safe)');
      expect(defaultStatus).toContain('Bright Red Alert');

      const built = config.buildArgs(
        buildToolParams(config, { ire: 100, highlightMode: 'white' }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain("lut=y='if(gte(val\\,255)\\,255\\,val)'");

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Pure White Blowout (100% IRE)' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'Zebra Clipping Monitor · 100% IRE (Peak Clipping Alert) · Pure White Blowout · Quality CRF 18',
      );
    });
  });
});

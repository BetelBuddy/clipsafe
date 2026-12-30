import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DENOISE_GRAIN_PRESETS,
  DENOISE_GRAIN_PRESET_MAP,
  DEFAULT_DENOISE_GRAIN_PRESET_ID,
  applyDenoiseAndGrainCpu,
  createBypassDenoiseGrainConfig,
  estimateNoiseLevel,
  getDenoiseGrainPreset,
  sanitizeDenoiseGrainConfig,
  summarizeDenoiseGrainConfig,
  type DenoiseGrainPresetId,
} from '@/lib/denoiseGrainEngine';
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

function makeUniformFrame(w: number, h: number, r: number, g: number, b: number, a = 255): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = a;
  }
  return buf;
}

function computeLumaVariance(rgba: Uint8ClampedArray, w: number, h: number, x0: number, x1: number): number {
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const idx = (y * w + x) * 4;
      const luma = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
      sum += luma;
      sumSq += luma * luma;
      count += 1;
    }
  }
  const mean = sum / Math.max(1, count);
  return sumSq / Math.max(1, count) - mean * mean;
}

describe('Wave 98 — Pro-NLE Video Noise Reduction, Organic Film Grain & Unsharp-Mask Clarity + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Denoise, Clarity & Film Grain Engine (src/lib/denoiseGrainEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and safe prototype-pollution-free fallback', () => {
      expect(DENOISE_GRAIN_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(DENOISE_GRAIN_PRESETS)).toBe(true);
      expect(DENOISE_GRAIN_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly DenoiseGrainPresetId[] = [
        'clean-lowlight-denoise',
        'organic-35mm-grain',
        'documentary-crisp',
        'bypass-off',
      ];

      for (const id of expectedIds) {
        const preset = DENOISE_GRAIN_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getDenoiseGrainPreset(id)).toBe(preset);
      }

      expect(getDenoiseGrainPreset('unknown').id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
      expect(getDenoiseGrainPreset('').id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
      expect(getDenoiseGrainPreset(null).id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
      expect(getDenoiseGrainPreset(undefined).id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
      expect(getDenoiseGrainPreset('__proto__').id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
      expect(getDenoiseGrainPreset('constructor').id).toBe(DEFAULT_DENOISE_GRAIN_PRESET_ID);
    });

    it('bilateral spatial denoise reduces variance on noisy regions while preserving hard edges and alpha', () => {
      const w = 16;
      const h = 16;
      const frame = new Uint8ClampedArray(w * h * 4);

      // Left half: noisy dark region around 40 ± 14; Right half: noisy bright region around 215 ± 14
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4;
          const base = x < w / 2 ? 40 : 215;
          const jitter = ((x * 13 + y * 29) % 3 - 1) * 14;
          const v = Math.max(0, Math.min(255, base + jitter));
          frame[idx] = v;
          frame[idx + 1] = v;
          frame[idx + 2] = v;
          frame[idx + 3] = 200;
        }
      }

      const rawVarLeft = computeLumaVariance(frame, w, h, 1, w / 2 - 1);
      const rawNoise = estimateNoiseLevel(frame, w, h);

      const denoised = applyDenoiseAndGrainCpu(frame, w, h, {
        ...createBypassDenoiseGrainConfig(),
        denoiseStrength: 0.9,
        denoiseEdgePreserve: 0.85,
      });

      const cleanVarLeft = computeLumaVariance(denoised, w, h, 1, w / 2 - 1);
      const cleanNoise = estimateNoiseLevel(denoised, w, h);

      // Variance & estimated noise drop substantially
      expect(cleanVarLeft).toBeLessThan(rawVarLeft * 0.55);
      expect(cleanNoise).toBeLessThan(rawNoise);

      // Hard step edge between x=7 (dark ~40) and x=8 (bright ~215) stays crisp (> 140 delta)
      const leftEdgeIdx = (8 * w + 7) * 4;
      const rightEdgeIdx = (8 * w + 8) * 4;
      expect(denoised[rightEdgeIdx] - denoised[leftEdgeIdx]).toBeGreaterThan(140);

      // Alpha channel preserved identically
      for (let i = 3; i < denoised.length; i += 4) {
        expect(denoised[i]).toBe(200);
      }
    });

    it('unsharp-mask clarity boosts local edge contrast while respecting clarityThreshold on flat/subtle noise', () => {
      const w = 12;
      const h = 12;
      const edgeFrame = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4;
          const v = x < 6 ? 90 : 160;
          edgeFrame[idx] = v;
          edgeFrame[idx + 1] = v;
          edgeFrame[idx + 2] = v;
          edgeFrame[idx + 3] = 255;
        }
      }

      const sharpened = applyDenoiseAndGrainCpu(edgeFrame, w, h, {
        ...createBypassDenoiseGrainConfig(),
        clarityAmount: 0.8,
        clarityThreshold: 4,
      });

      // Contrast across the x=5 -> x=6 step edge increases
      const origDiff = edgeFrame[(6 * w + 6) * 4] - edgeFrame[(6 * w + 5) * 4];
      const sharpDiff = sharpened[(6 * w + 6) * 4] - sharpened[(6 * w + 5) * 4];
      expect(sharpDiff).toBeGreaterThan(origDiff);

      // Subtle ±3 ripple below clarityThreshold=10 is NOT amplified
      const subtleFrame = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4;
          const v = 128 + ((x + y) % 2 === 0 ? 2 : -2);
          subtleFrame[idx] = v;
          subtleFrame[idx + 1] = v;
          subtleFrame[idx + 2] = v;
          subtleFrame[idx + 3] = 255;
        }
      }
      const thresholded = applyDenoiseAndGrainCpu(subtleFrame, w, h, {
        ...createBypassDenoiseGrainConfig(),
        clarityAmount: 1,
        clarityThreshold: 10,
      });
      expect(thresholded).toEqual(subtleFrame);
    });

    it('synthesizes deterministic seeded film grain with monochrome/color modes and shadow weighting', () => {
      const w = 16;
      const h = 16;
      const midFrame = makeUniformFrame(w, h, 128, 128, 128, 180);

      const grainCfg = sanitizeDenoiseGrainConfig({
        grainAmount: 0.5,
        grainSize: 2,
        grainMonochrome: true,
        grainShadowWeight: 0.65,
        seed: 4242,
      });

      const runA = applyDenoiseAndGrainCpu(midFrame, w, h, grainCfg);
      const runB = applyDenoiseAndGrainCpu(midFrame, w, h, grainCfg);
      const runDiffSeed = applyDenoiseAndGrainCpu(midFrame, w, h, { ...grainCfg, seed: 9999 });

      // Same seed -> byte-identical output
      expect(runA).toEqual(runB);
      // Different seed -> distinct output
      expect(runA).not.toEqual(runDiffSeed);
      // Monochrome grain keeps R === G === B on neutral gray input, and preserves alpha
      for (let i = 0; i < w * h; i += 1) {
        expect(runA[i * 4]).toBe(runA[i * 4 + 1]);
        expect(runA[i * 4 + 1]).toBe(runA[i * 4 + 2]);
        expect(runA[i * 4 + 3]).toBe(180);
      }

      // Color grain introduces per-channel RGB variation
      const colorGrain = applyDenoiseAndGrainCpu(midFrame, w, h, {
        ...grainCfg,
        grainMonochrome: false,
      });
      let hasChromaDiff = false;
      for (let i = 0; i < w * h; i += 1) {
        if (colorGrain[i * 4] !== colorGrain[i * 4 + 1] || colorGrain[i * 4 + 1] !== colorGrain[i * 4 + 2]) {
          hasChromaDiff = true;
          break;
        }
      }
      expect(hasChromaDiff).toBe(true);
    });

    it('guarantees bypass identity, NaN/empty/mismatched safety, noise estimator bounds, and concise summaries', () => {
      const w = 8;
      const h = 8;
      const uniform = makeUniformFrame(w, h, 100, 140, 180, 210);

      // Bypass returns exact byte-identical copy (distinct buffer)
      const bypassed = applyDenoiseAndGrainCpu(uniform, w, h, createBypassDenoiseGrainConfig());
      expect(bypassed).not.toBe(uniform);
      expect(bypassed).toEqual(uniform);

      // Uniform frame has 0 noise
      expect(estimateNoiseLevel(uniform, w, h)).toBe(0);

      // Empty / 0-dim / NaN / mismatched buffers never throw
      expect(applyDenoiseAndGrainCpu(new Uint8ClampedArray(0), 0, 0, createBypassDenoiseGrainConfig())).toEqual(
        new Uint8ClampedArray(0),
      );
      expect(applyDenoiseAndGrainCpu(uniform, 0, 8, getDenoiseGrainPreset('clean-lowlight-denoise').config)).toEqual(
        uniform,
      );
      expect(applyDenoiseAndGrainCpu(uniform, Number.NaN, 8, getDenoiseGrainPreset('organic-35mm-grain').config)).toEqual(
        uniform,
      );
      expect(applyDenoiseAndGrainCpu(uniform, 100, 100, getDenoiseGrainPreset('documentary-crisp').config)).toEqual(
        uniform,
      );

      expect(estimateNoiseLevel(new Uint8ClampedArray(0), 0, 0)).toBe(0);
      expect(estimateNoiseLevel(uniform, Number.NaN, 8)).toBe(0);
      expect(estimateNoiseLevel(uniform, 2, 2)).toBe(0);
      expect(estimateNoiseLevel(uniform, 100, 100)).toBe(0);

      // Hostile config values clamp cleanly
      const hostile = sanitizeDenoiseGrainConfig({
        denoiseStrength: Number.NaN,
        denoiseEdgePreserve: -5,
        clarityAmount: Number.POSITIVE_INFINITY,
        clarityThreshold: 999,
        grainAmount: 42,
        grainSize: 0,
        grainShadowWeight: -1,
        seed: Number.NaN,
      });
      expect(hostile.denoiseStrength).toBe(0);
      expect(hostile.denoiseEdgePreserve).toBe(0.05);
      expect(hostile.clarityAmount).toBe(0);
      expect(hostile.clarityThreshold).toBe(32);
      expect(hostile.grainAmount).toBe(1);
      expect(hostile.grainSize).toBe(1);
      expect(hostile.grainShadowWeight).toBe(0);
      expect(hostile.seed).toBe(1337);

      expect(summarizeDenoiseGrainConfig(createBypassDenoiseGrainConfig())).toContain('Bypass (Off)');
      expect(summarizeDenoiseGrainConfig(getDenoiseGrainPreset('organic-35mm-grain').config)).toContain(
        'Grain 34% (Mono 1.5px)',
      );
    });
  });

  describe('2. Lazy VideoScopesPanel Denoise, Clarity & Film Grain UI', () => {
    it('renders 4 aria-pressed presets, sliders, Reset, collapse toggle, and polite status while preserving single role="status"', async () => {
      const onDenoiseGrainChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onDenoiseGrainChange={onDenoiseGrainChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('denoise-grain-panel'));
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const lowlightBtn = screen.getByTestId('denoise-grain-preset-clean-lowlight-denoise');
      const grain35Btn = screen.getByTestId('denoise-grain-preset-organic-35mm-grain');
      const docBtn = screen.getByTestId('denoise-grain-preset-documentary-crisp');
      const offBtn = screen.getByTestId('denoise-grain-preset-bypass-off');

      expect(offBtn).toHaveAttribute('aria-pressed', 'true');
      expect(lowlightBtn).toHaveAttribute('aria-pressed', 'false');
      expect(grain35Btn).toHaveAttribute('aria-pressed', 'false');
      expect(docBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('denoise-grain-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Bypass (Off)');

      // Select 35mm Film Grain preset
      fireEvent.click(grain35Btn);
      expect(grain35Btn).toHaveAttribute('aria-pressed', 'true');
      expect(offBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Grain 34% (Mono 1.5px)');
      expect(onDenoiseGrainChange).toHaveBeenLastCalledWith(
        getDenoiseGrainPreset('organic-35mm-grain').config,
      );

      // Adjust Denoise slider
      fireEvent.change(screen.getByTestId('denoise-strength-slider'), { target: { value: '0.64' } });
      expect(status.textContent).toContain('Denoise 64%');

      // Adjust Clarity slider
      fireEvent.change(screen.getByTestId('clarity-amount-slider'), { target: { value: '0.5' } });
      expect(status.textContent).toContain('Clarity 50%');

      // Reset back to Bypass
      fireEvent.click(screen.getByTestId('denoise-grain-reset'));
      expect(offBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Bypass (Off)');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('denoise-grain-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('denoise-grain-status')).toBeNull();
    });
  });

  describe('3. Standalone Tool Upgrades — SkinToneFixTool & ExposureFixTool', () => {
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

    it('SkinToneFixTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.SkinToneFixTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Natural Portrait');
      expect(defaultStatus).toContain('Subtle Smoothing');

      const built = config.buildArgs(
        buildToolParams(config, { warmth: 0.16, saturation: 1.14, soften: 2.0 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('colorbalance=');
      expect(built.args.join(' ')).toContain('hqdn3d=2:2:2:2');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Golden Hour Glow' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/Skin Tone Fix · Golden Warmth \(Warmth \+0\.16, Sat 1\.14\) · Subtle Smoothing \(2\) · Quality CRF 19/i),
      ).toBeTruthy();
    });

    it('ExposureFixTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.ExposureFixTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Balanced Exposure');
      expect(defaultStatus).toContain('+0.5 EV');

      const built = config.buildArgs(
        buildToolParams(config, { ev: 1.5, gamma: 1.35, contrast: 1.08 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('eq=brightness=0.120:gamma=1.35:contrast=1.08');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Low-Light Rescue (+1.5 EV)' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/Exposure Fix · Low-Light Rescue \(\+1\.5 EV\) · Shadow Lift \(Gamma 1\.35, Contrast 1\.08\) · Quality CRF 19/i),
      ).toBeTruthy();
    });
  });
});

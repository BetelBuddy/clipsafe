import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  MOTION_BLUR_DOF_PRESETS,
  MOTION_BLUR_DOF_PRESET_MAP,
  applyMotionBlurDofToRgba,
  createBypassMotionBlurDofConfig,
  getMotionBlurDofPresetById,
  normalizeMotionBlurDofConfig,
  summarizeMotionBlurDofConfig,
  type MotionBlurDofMode,
} from '@/lib/motionBlurDofEngine';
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

function createCheckerboardFrame(width: number, height: number, alpha = 217): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const on = ((x >> 1) + (y >> 1)) % 2 === 0;
      buf[idx] = on ? 240 : 16;
      buf[idx + 1] = on ? 210 : 32;
      buf[idx + 2] = on ? 180 : 48;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

function createVerticalEdgeFrame(width: number, height: number, alpha = 230): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const midX = Math.floor(width / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const val = x < midX ? 20 : 240;
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 114 — Pro-NLE Video Motion Blur, Radial Zoom & Tilt-Shift DoF Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Motion Blur & Tilt-Shift DoF Engine (src/lib/motionBlurDofEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback to the first preset', () => {
      expect(MOTION_BLUR_DOF_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(MOTION_BLUR_DOF_PRESETS)).toBe(true);
      expect(MOTION_BLUR_DOF_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'action-whip-pan',
        'dramatic-radial-zoom',
        'miniature-tilt-shift',
        'cinematic-portrait-dof',
      ] as const;

      for (const id of expectedIds) {
        const preset = MOTION_BLUR_DOF_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getMotionBlurDofPresetById(id)).toBe(preset);
      }

      // Prototype-safe lookups must fall back cleanly to the first preset
      const firstPreset = MOTION_BLUR_DOF_PRESETS[0];
      expect(firstPreset.id).toBe('action-whip-pan');
      expect(getMotionBlurDofPresetById('__proto__')).toBe(firstPreset);
      expect(getMotionBlurDofPresetById('constructor')).toBe(firstPreset);
      expect(getMotionBlurDofPresetById('toString')).toBe(firstPreset);
      expect(getMotionBlurDofPresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getMotionBlurDofPresetById('')).toBe(firstPreset);

      // Bypass config immutability & neutral defaults
      const bypass = createBypassMotionBlurDofConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.strength).toBe(0);
    });

    it('clamps hostile NaN, Infinity, negative, even-sample, and invalid-mode inputs safely', () => {
      const sanitized = normalizeMotionBlurDofConfig({
        enabled: true,
        mode: 'invalid-mode' as unknown as MotionBlurDofMode,
        strength: Number.POSITIVE_INFINITY,
        angleDeg: 720,
        samples: 8, // even -> clamped to odd 9
        focusCenterX: -2,
        focusCenterY: Number.NaN,
        focusBandWidth: 5,
        bokehFeather: Number.NEGATIVE_INFINITY,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('directional');
      expect(sanitized.strength).toBe(0);
      expect(sanitized.angleDeg).toBe(180);
      expect(sanitized.samples).toBe(9);
      expect(sanitized.samples % 2).toBe(1);
      expect(sanitized.focusCenterX).toBe(0);
      expect(sanitized.focusCenterY).toBe(0.5);
      expect(sanitized.focusBandWidth).toBe(0.8);
      expect(sanitized.bokehFeather).toBe(0.2);

      const lowerBounds = normalizeMotionBlurDofConfig({
        enabled: true,
        mode: 'tilt-shift',
        strength: -0.5,
        angleDeg: -999,
        samples: 1,
        focusCenterX: 3,
        focusCenterY: -1,
        focusBandWidth: 0.001,
        bokehFeather: 0.001,
      });
      expect(lowerBounds.mode).toBe('tilt-shift');
      expect(lowerBounds.strength).toBe(0);
      expect(lowerBounds.angleDeg).toBe(-180);
      expect(lowerBounds.samples).toBe(3);
      expect(lowerBounds.focusCenterX).toBe(1);
      expect(lowerBounds.focusCenterY).toBe(0);
      expect(lowerBounds.focusBandWidth).toBe(0.05);
      expect(lowerBounds.bokehFeather).toBe(0.05);

      const upperSamples = normalizeMotionBlurDofConfig({
        enabled: true,
        mode: 'radial-zoom',
        strength: 2.5,
        samples: 100,
        bokehFeather: 9,
      });
      expect(upperSamples.mode).toBe('radial-zoom');
      expect(upperSamples.strength).toBe(1);
      expect(upperSamples.samples).toBe(15);
      expect(upperSamples.bokehFeather).toBe(0.6);

      expect(normalizeMotionBlurDofConfig(null)).toEqual(createBypassMotionBlurDofConfig());
      expect(normalizeMotionBlurDofConfig(undefined)).toEqual(createBypassMotionBlurDofConfig());
    });

    it('returns an exact non-mutating copy on bypass, zero strength, empty, or invalid dimensions', () => {
      const width = 20;
      const height = 20;
      const input = createCheckerboardFrame(width, height, 193);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyMotionBlurDofToRgba(
        input,
        width,
        height,
        createBypassMotionBlurDofConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const zeroStrengthOut = applyMotionBlurDofToRgba(input, width, height, {
        enabled: true,
        mode: 'directional',
        strength: 0,
      });
      expect(zeroStrengthOut).not.toBe(input);
      expect(Array.from(zeroStrengthOut)).toEqual(Array.from(snapshot));

      const preset = getMotionBlurDofPresetById('action-whip-pan');
      const activeOut = applyMotionBlurDofToRgba(input, width, height, preset.config);
      expect(activeOut).not.toBe(input);
      expect(Array.from(input)).toEqual(Array.from(snapshot));
      for (let i = 3; i < activeOut.length; i += 4) {
        expect(activeOut[i]).toBe(193);
      }

      expect(applyMotionBlurDofToRgba(new Uint8ClampedArray(0), 0, 0, preset.config)).toHaveLength(
        0,
      );
      expect(Array.from(applyMotionBlurDofToRgba(input, 0, height, preset.config))).toEqual(
        Array.from(snapshot),
      );
      expect(Array.from(applyMotionBlurDofToRgba(input, 100, 100, preset.config))).toEqual(
        Array.from(snapshot),
      );
    });

    it('applies directional motion blur along the configured angle and preserves alpha verbatim', () => {
      const width = 32;
      const height = 16;
      const input = createVerticalEdgeFrame(width, height, 211);
      const config = getMotionBlurDofPresetById('action-whip-pan').config;

      const outA = applyMotionBlurDofToRgba(input, width, height, config);
      const outB = applyMotionBlurDofToRgba(input, width, height, config);
      expect(Array.from(outA)).toEqual(Array.from(outB));

      // Near the vertical step edge (x = 15..16), horizontal blur creates intermediate gray values
      const midRow = 8;
      const edgeLeftIdx = (midRow * width + 15) * 4;
      const edgeRightIdx = (midRow * width + 16) * 4;
      expect(outA[edgeLeftIdx]).toBeGreaterThan(20);
      expect(outA[edgeLeftIdx]).toBeLessThan(240);
      expect(outA[edgeRightIdx]).toBeGreaterThan(20);
      expect(outA[edgeRightIdx]).toBeLessThan(240);

      // Alpha preserved verbatim
      for (let i = 3; i < outA.length; i += 4) {
        expect(outA[i]).toBe(211);
      }
    });

    it('applies radial zoom blur from focus center while keeping the exact center pixel sharp and preserving alpha', () => {
      const width = 33;
      const height = 33;
      const input = createCheckerboardFrame(width, height, 177);
      const config = getMotionBlurDofPresetById('dramatic-radial-zoom').config;

      const out = applyMotionBlurDofToRgba(input, width, height, config);

      // Exact center pixel (16, 16) stays completely sharp
      const centerIdx = (16 * width + 16) * 4;
      expect(out[centerIdx]).toBe(input[centerIdx]);
      expect(out[centerIdx + 1]).toBe(input[centerIdx + 1]);
      expect(out[centerIdx + 2]).toBe(input[centerIdx + 2]);
      expect(out[centerIdx + 3]).toBe(177);

      // Outer pixels visibly blur along radial rays
      let outerDiffCount = 0;
      for (let y = 0; y < 6; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const idx = (y * width + x) * 4;
          if (
            out[idx] !== input[idx] ||
            out[idx + 1] !== input[idx + 1] ||
            out[idx + 2] !== input[idx + 2]
          ) {
            outerDiffCount += 1;
          }
        }
      }
      expect(outerDiffCount).toBeGreaterThan(20);

      for (let i = 3; i < out.length; i += 4) {
        expect(out[i]).toBe(177);
      }
    });

    it('preserves sharp focal band verbatim in tilt-shift mode while blurring top/bottom outer zones and preserving alpha', () => {
      const width = 32;
      const height = 40;
      const input = createCheckerboardFrame(width, height, 205);
      const config = getMotionBlurDofPresetById('miniature-tilt-shift').config;

      const out = applyMotionBlurDofToRgba(input, width, height, config);

      // Center row (y = 20, ny ~ 0.5125, perpDist ~ 0.0125 <= 0.12 halfBand) must be untouched
      const sharpRow = 20;
      for (let x = 0; x < width; x += 1) {
        const idx = (sharpRow * width + x) * 4;
        expect(out[idx]).toBe(input[idx]);
        expect(out[idx + 1]).toBe(input[idx + 1]);
        expect(out[idx + 2]).toBe(input[idx + 2]);
        expect(out[idx + 3]).toBe(205);
      }

      // Top and bottom rows (y = 1 and y = 38) are far outside the focal band and must be blurred
      let blurredOuterCount = 0;
      for (const y of [1, 2, 37, 38]) {
        for (let x = 0; x < width; x += 1) {
          const idx = (y * width + x) * 4;
          if (Math.abs(out[idx] - input[idx]) >= 10) {
            blurredOuterCount += 1;
          }
        }
      }
      expect(blurredOuterCount).toBeGreaterThan(40);

      // Alpha preserved verbatim everywhere
      for (let i = 3; i < out.length; i += 4) {
        expect(out[i]).toBe(205);
      }
    });

    it('summarizes bypass, directional, radial-zoom, and tilt-shift configs cleanly', () => {
      expect(summarizeMotionBlurDofConfig(createBypassMotionBlurDofConfig())).toBe(
        'Bypass (sharp focus)',
      );
      expect(
        summarizeMotionBlurDofConfig(getMotionBlurDofPresetById('action-whip-pan').config),
      ).toBe('Directional · 65% · 0° · 9 taps');
      expect(
        summarizeMotionBlurDofConfig(getMotionBlurDofPresetById('dramatic-radial-zoom').config),
      ).toBe('Radial Zoom · 60% · Center (50%, 50%)');
      expect(
        summarizeMotionBlurDofConfig(getMotionBlurDofPresetById('miniature-tilt-shift').config),
      ).toBe('Tilt-Shift · 72% · Band 24% · 9 taps');
      expect(
        summarizeMotionBlurDofConfig(getMotionBlurDofPresetById('cinematic-portrait-dof').config),
      ).toBe('Tilt-Shift · 48% · Band 36% · 7 taps');
    });
  });

  describe('2. Lazy VideoScopesPanel Motion Blur & Tilt-Shift DoF UI', () => {
    it('renders preset buttons, sliders, Bypass reset, collapse toggle, and preserves single role="status" contract', async () => {
      const onMotionBlurDofChange = vi.fn();

      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onMotionBlurDofChange={onMotionBlurDofChange} />
        </Suspense>,
      );

      const panel = await screen.findByTestId('motion-blur-dof-panel', {}, { timeout: 5000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('motion-blur-dof-status');
      expect(status.textContent).toBe('Bypass (sharp focus)');

      // Select Miniature Tilt-Shift preset
      const tiltBtn = screen.getByTestId('motion-blur-dof-preset-miniature-tilt-shift');
      expect(tiltBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(tiltBtn);

      await waitFor(() => {
        expect(tiltBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Tilt-Shift · 72% · Band 24% · 9 taps');
      });
      expect(onMotionBlurDofChange).toHaveBeenCalled();

      // Adjust Strength, Angle, Focal Band, and Samples sliders
      const strengthSlider = screen.getByTestId('motion-blur-dof-strength-slider');
      fireEvent.change(strengthSlider, { target: { value: '85' } });
      expect(tiltBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('85%');

      const bandSlider = screen.getByTestId('motion-blur-dof-band-slider');
      fireEvent.change(bandSlider, { target: { value: '30' } });
      expect(status.textContent).toContain('Band 30%');

      const samplesSlider = screen.getByTestId('motion-blur-dof-samples-slider');
      fireEvent.change(samplesSlider, { target: { value: '11' } });
      expect(status.textContent).toContain('11 taps');

      const angleSlider = screen.getByTestId('motion-blur-dof-angle-slider');
      fireEvent.change(angleSlider, { target: { value: '25' } });
      expect(onMotionBlurDofChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ angleDeg: 25, samples: 11, focusBandWidth: 0.3 }),
        expect.stringContaining('Tilt-Shift · 85%'),
      );

      // Select Action Whip Pan preset
      const whipBtn = screen.getByTestId('motion-blur-dof-preset-action-whip-pan');
      fireEvent.click(whipBtn);
      expect(whipBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('Directional · 65% · 0° · 9 taps');

      // Bypass reset
      const resetBtn = screen.getByTestId('motion-blur-dof-reset');
      fireEvent.click(resetBtn);
      expect(whipBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (sharp focus)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('motion-blur-dof-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('motion-blur-dof-strength-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('motion-blur-dof-strength-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (TiltShiftTool & MotionBlurTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'motion-dof-clip.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-motion-dof-clip',
        duration: 18,
        width: 1920,
        height: 1080,
        size: 4096,
        name: 'motion-dof-clip.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on TiltShiftTool and MotionBlurTool', () => {
      const tiltShift = COLOR_FILTERS_CONFIGS.TiltShiftTool;
      const motionBlur = COLOR_FILTERS_CONFIGS.MotionBlurTool;

      for (const tool of [tiltShift, motionBlur]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const toyTownStatus = tiltShift.getLiveStatus!(
        buildToolParams(tiltShift, { focusPos: 55, bandHeight: 20, blur: 18, saturation: 1.6 }),
        MOCK_CTX,
      );
      expect(toyTownStatus).toContain('Tilt Shift');
      expect(toyTownStatus).toContain('Toy Town Strong');
      expect(toyTownStatus).toContain('Center 55%');
      expect(toyTownStatus).toContain('Sharp Band 20%');
      expect(toyTownStatus).toContain('Blur 18px');

      const shallowStatus = tiltShift.getLiveStatus!(
        buildToolParams(tiltShift, { focusPos: 50, bandHeight: 45, blur: 6, saturation: 1.1 }),
        MOCK_CTX,
      );
      expect(shallowStatus).toContain('Subtle Shallow DOF');

      const longTrailStatus = motionBlur.getLiveStatus!(
        buildToolParams(motionBlur, { frames: 8, mode: 'tmix' }),
        MOCK_CTX,
      );
      expect(longTrailStatus).toContain('Motion Blur');
      expect(longTrailStatus).toContain('Silky Long Trail');
      expect(longTrailStatus).toContain('Frame Average (tmix)');
      expect(longTrailStatus).toContain('8-frame trail');

      const neonStatus = motionBlur.getLiveStatus!(
        buildToolParams(motionBlur, { frames: 6, mode: 'lighten' }),
        MOCK_CTX,
      );
      expect(neonStatus).toContain('Neon Light Trails');
      expect(neonStatus).toContain('Lighten Trails (tblend)');
    });

    it('renders TiltShiftTool and MotionBlurTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.TiltShiftTool} />
        </MemoryRouter>,
      );

      const toyTownBtn = screen.getByRole('button', { name: 'Toy Town Strong' });
      fireEvent.click(toyTownBtn);
      expect(toyTownBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Tilt Shift · Toy Town Strong · Center 55% · Sharp Band 20% · Blur 18px/),
      ).toBeInTheDocument();
      unmount();

      render(
        <MemoryRouter>
          <GenericFilterTool config={COLOR_FILTERS_CONFIGS.MotionBlurTool} />
        </MemoryRouter>,
      );

      const neonBtn = screen.getByRole('button', { name: 'Neon Light Trails' });
      fireEvent.click(neonBtn);
      expect(neonBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Motion Blur · Neon Light Trails · Lighten Trails \(tblend\)/),
      ).toBeInTheDocument();
    });
  });
});

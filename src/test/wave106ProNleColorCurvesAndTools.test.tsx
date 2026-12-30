import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  COLOR_CURVES_PRESETS,
  COLOR_CURVES_PRESET_MAP,
  DEFAULT_COLOR_CURVES_PRESET_ID,
  applyColorCurvesToRgbaFrame,
  buildColorCurveSvgPath,
  buildCurveLut256,
  createLinearBypassColorCurvesConfig,
  evaluateMonotoneCurve,
  getColorCurvesPreset,
  normalizeColorCurvesConfig,
  normalizeCurvePoints,
  summarizeColorCurvesConfig,
  type ColorCurvesPresetId,
} from '@/lib/colorCurvesEngine';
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

describe('Wave 106 — Pro-NLE Video Color Curves (Luma/RGB/Hue-vs-Sat) Spline Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Color Curves Monotone Spline Engine (src/lib/colorCurvesEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-safe fallback', () => {
      expect(COLOR_CURVES_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(COLOR_CURVES_PRESETS)).toBe(true);
      expect(COLOR_CURVES_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly ColorCurvesPresetId[] = [
        'film-s-curve',
        'faded-matte-log',
        'teal-shadow-warm-hi',
        'linear-bypass',
      ];

      for (const id of expectedIds) {
        const preset = COLOR_CURVES_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(Object.isFrozen(preset!.config.luma)).toBe(true);
        expect(Object.isFrozen(preset!.config.luma[0])).toBe(true);
        expect(getColorCurvesPreset(id)).toBe(preset);
      }

      const bypass = getColorCurvesPreset('linear-bypass').config;
      expect(bypass.enabled).toBe(false);
      expect(bypass.hueSatBoost).toBe(0);
      expect(bypass.luma).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);

      expect(getColorCurvesPreset('unknown').id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
      expect(getColorCurvesPreset('').id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
      expect(getColorCurvesPreset(null).id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
      expect(getColorCurvesPreset(undefined).id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
      expect(getColorCurvesPreset('__proto__').id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
      expect(getColorCurvesPreset('constructor').id).toBe(DEFAULT_COLOR_CURVES_PRESET_ID);
    });

    it('sanitizes hostile NaN/Infinity/unsorted/duplicate curve points and clamps config fields', () => {
      expect(normalizeCurvePoints(null)).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);
      expect(normalizeCurvePoints([])).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);
      expect(
        normalizeCurvePoints([
          { x: Number.NaN, y: 0.5 },
          { x: 0.5, y: Number.POSITIVE_INFINITY },
        ]),
      ).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);

      const cleaned = normalizeCurvePoints([
        { x: 0.75, y: 1.8 },
        { x: 0.25, y: -0.4 },
        { x: 0.25, y: 0.22 },
        { x: Number.NaN, y: 0.5 },
      ]);

      expect(Object.isFrozen(cleaned)).toBe(true);
      expect(cleaned[0].x).toBe(0);
      expect(cleaned[cleaned.length - 1].x).toBe(1);
      for (let i = 1; i < cleaned.length; i += 1) {
        expect(cleaned[i].x).toBeGreaterThan(cleaned[i - 1].x);
        expect(cleaned[i].y).toBeGreaterThanOrEqual(0);
        expect(cleaned[i].y).toBeLessThanOrEqual(1);
      }

      const hostileCfg = normalizeColorCurvesConfig({
        enabled: true,
        activeChannel: '__proto__' as never,
        luma: [{ x: 0.5, y: 0.65 }],
        hueSatBoost: 99,
      });
      expect(Object.isFrozen(hostileCfg)).toBe(true);
      expect(hostileCfg.activeChannel).toBe('luma');
      expect(hostileCfg.hueSatBoost).toBe(1);
      expect(hostileCfg.luma).toEqual([
        { x: 0, y: 0 },
        { x: 0.5, y: 0.65 },
        { x: 1, y: 1 },
      ]);

      const negHostile = normalizeColorCurvesConfig({
        hueSatBoost: -42,
      });
      expect(negHostile.hueSatBoost).toBe(-1);
      expect(normalizeColorCurvesConfig({ hueSatBoost: Number.NaN }).hueSatBoost).toBe(0);
    });

    it('evaluates Fritsch-Carlson monotone cubic spline without overshoot and builds bounded 256-entry LUTs', () => {
      // Flat plateau step curve where naive cubic splines overshoot > 0.5 or < 0
      const stepCurve = [
        { x: 0, y: 0 },
        { x: 0.25, y: 0 },
        { x: 0.5, y: 0.5 },
        { x: 0.75, y: 0.5 },
        { x: 1, y: 1 },
      ];

      // Exact at control points
      expect(evaluateMonotoneCurve(stepCurve, 0)).toBeCloseTo(0, 5);
      expect(evaluateMonotoneCurve(stepCurve, 0.25)).toBeCloseTo(0, 5);
      expect(evaluateMonotoneCurve(stepCurve, 0.5)).toBeCloseTo(0.5, 5);
      expect(evaluateMonotoneCurve(stepCurve, 0.75)).toBeCloseTo(0.5, 5);
      expect(evaluateMonotoneCurve(stepCurve, 1)).toBeCloseTo(1, 5);

      // Guaranteed monotonic and overshoot-free across dense sweep
      let prevY = -1;
      for (let i = 0; i <= 100; i += 1) {
        const y = evaluateMonotoneCurve(stepCurve, i / 100);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(prevY - 1e-9);
        prevY = y;
      }

      // Non-finite x clamps safely
      expect(evaluateMonotoneCurve(stepCurve, Number.NaN)).toBe(0);

      // 256-entry LUT for linear identity
      const linearLut = buildCurveLut256([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]);
      expect(linearLut).toBeInstanceOf(Uint8Array);
      expect(linearLut.length).toBe(256);
      for (let i = 0; i < 256; i += 1) {
        expect(linearLut[i]).toBe(i);
      }

      // 256-entry LUT for Film S-Curve deepens shadows & boosts highlights
      const filmPreset = getColorCurvesPreset('film-s-curve');
      const filmLut = buildCurveLut256(filmPreset.config.luma);
      expect(filmLut[0]).toBe(0);
      expect(filmLut[64]).toBeLessThan(64);
      expect(filmLut[191]).toBeGreaterThan(191);
      expect(filmLut[255]).toBe(255);
    });

    it('applies non-mutating RGBA frame transforms with bypass identity, S-curve shaping, alpha preservation, and empty-buffer safety', () => {
      // Empty buffer safety
      const emptyOut = applyColorCurvesToRgbaFrame(
        new Uint8ClampedArray(0),
        getColorCurvesPreset('film-s-curve').config,
      );
      expect(emptyOut).toBeInstanceOf(Uint8ClampedArray);
      expect(emptyOut.length).toBe(0);

      // 3 pixels: shadow neutral, highlight neutral, saturated red with custom alpha
      const src = new Uint8ClampedArray([
        64, 64, 64, 255,
        192, 192, 192, 128,
        180, 70, 50, 42,
      ]);
      const snapshot = new Uint8ClampedArray(src);

      // Bypass returns fresh identity copy without mutating source
      const bypassOut = applyColorCurvesToRgbaFrame(src, createLinearBypassColorCurvesConfig());
      expect(bypassOut).not.toBe(src);
      expect(Array.from(bypassOut)).toEqual(Array.from(src));
      expect(Array.from(src)).toEqual(Array.from(snapshot));

      // Film S-Curve deepens shadow pixel (64 -> <64), lifts highlight pixel (192 -> >192), preserves alpha
      const sCurveOut = applyColorCurvesToRgbaFrame(
        src,
        getColorCurvesPreset('film-s-curve').config,
      );
      expect(Array.from(src)).toEqual(Array.from(snapshot));
      expect(sCurveOut[0]).toBeLessThan(64);
      expect(sCurveOut[3]).toBe(255);
      expect(sCurveOut[4]).toBeGreaterThan(192);
      expect(sCurveOut[7]).toBe(128);
      expect(sCurveOut[11]).toBe(42);

      // Full monochrome desaturation (hueSatBoost = -1) equalizes R=G=B
      const monoOut = applyColorCurvesToRgbaFrame(src, {
        enabled: true,
        hueSatBoost: -1,
      });
      expect(monoOut[8]).toBe(monoOut[9]);
      expect(monoOut[9]).toBe(monoOut[10]);
      expect(monoOut[11]).toBe(42);
    });

    it('generates deterministic finite SVG paths and deeply frozen config summaries', () => {
      const filmCfg = getColorCurvesPreset('film-s-curve').config;
      const pathA = buildColorCurveSvgPath(filmCfg.luma, 160, 80, 24);
      const pathB = buildColorCurveSvgPath(filmCfg.luma, 160, 80, 24);
      expect(pathA).toBe(pathB);
      expect(pathA.startsWith('M 0.00 80.00')).toBe(true);
      expect(pathA.endsWith('L 160.00 0.00')).toBe(true);
      expect(pathA).not.toContain('NaN');
      expect(pathA).not.toContain('Infinity');

      const hostilePath = buildColorCurveSvgPath(filmCfg.luma, Number.NaN, Number.POSITIVE_INFINITY, -5);
      expect(hostilePath.startsWith('M 0.00')).toBe(true);
      expect(hostilePath).not.toContain('NaN');

      const bypassSummary = summarizeColorCurvesConfig(createLinearBypassColorCurvesConfig());
      expect(Object.isFrozen(bypassSummary)).toBe(true);
      expect(bypassSummary.active).toBe(false);
      expect(bypassSummary.activeChannel).toBe('luma');
      expect(bypassSummary.contrastDelta).toBe(0);
      expect(bypassSummary.summaryLabel).toContain('Linear / Bypass');

      const filmSummary = summarizeColorCurvesConfig(filmCfg);
      expect(Object.isFrozen(filmSummary)).toBe(true);
      expect(filmSummary.active).toBe(true);
      expect(filmSummary.contrastDelta).toBeGreaterThan(0);
      expect(filmSummary.summaryLabel).toContain('Film S-Curve');
      expect(filmSummary.summaryLabel).toContain('+8%');
    });
  });

  describe('2. Lazy VideoScopesPanel Color Curves (Luma / RGB) UI', () => {
    it('renders 4 presets, 4 channel pills, SVG spline graph, sliders, Reset, collapse toggle, and preserves single role="status"', async () => {
      const onColorCurvesChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onColorCurvesChange={onColorCurvesChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('color-curves-panel'));
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const filmBtn = screen.getByTestId('color-curves-preset-film-s-curve');
      const fadedBtn = screen.getByTestId('color-curves-preset-faded-matte-log');
      const tealBtn = screen.getByTestId('color-curves-preset-teal-shadow-warm-hi');
      const linearBtn = screen.getByTestId('color-curves-preset-linear-bypass');

      expect(linearBtn).toHaveAttribute('aria-pressed', 'true');
      expect(filmBtn).toHaveAttribute('aria-pressed', 'false');
      expect(fadedBtn).toHaveAttribute('aria-pressed', 'false');
      expect(tealBtn).toHaveAttribute('aria-pressed', 'false');

      const lumaChBtn = screen.getByTestId('color-curves-channel-luma');
      const redChBtn = screen.getByTestId('color-curves-channel-red');
      const greenChBtn = screen.getByTestId('color-curves-channel-green');
      const blueChBtn = screen.getByTestId('color-curves-channel-blue');
      expect(lumaChBtn).toHaveAttribute('aria-pressed', 'true');
      expect(redChBtn).toHaveAttribute('aria-pressed', 'false');
      expect(greenChBtn).toHaveAttribute('aria-pressed', 'false');
      expect(blueChBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('color-curves-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Linear / Bypass');

      const svgPath = screen.getByTestId('color-curves-svg-path');
      const initialPathD = svgPath.getAttribute('d');
      expect(initialPathD).toBeTruthy();

      // Select Film S-Curve preset
      fireEvent.click(filmBtn);
      expect(filmBtn).toHaveAttribute('aria-pressed', 'true');
      expect(linearBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Film S-Curve');
      expect(svgPath.getAttribute('d')).not.toBe(initialPathD);
      expect(onColorCurvesChange).toHaveBeenCalled();

      // Switch to Teal / Warm and inspect Red channel pill
      fireEvent.click(tealBtn);
      expect(tealBtn).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(redChBtn);
      expect(redChBtn).toHaveAttribute('aria-pressed', 'true');
      expect(lumaChBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Red');

      // Adjust Midtone Lift and Hue-vs-Sat Boost sliders
      fireEvent.change(screen.getByTestId('color-curves-midtone-slider'), {
        target: { value: '0.18' },
      });
      expect(status.textContent).toContain('Custom Curves');

      fireEvent.change(screen.getByTestId('color-curves-huesat-slider'), {
        target: { value: '0.4' },
      });
      expect(status.textContent).toContain('+40%');

      // Reset back to Linear / Bypass
      fireEvent.click(screen.getByTestId('color-curves-reset'));
      expect(linearBtn).toHaveAttribute('aria-pressed', 'true');
      expect(lumaChBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Linear / Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('color-curves-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('color-curves-status')).toBeNull();
    });
  });

  describe('3. Standalone Tool Upgrades — CinematicOrangeTealTool & WhiteBalanceAutoTool', () => {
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

    it('CinematicOrangeTealTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.CinematicOrangeTealTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'Orange & Teal · Balanced Blockbuster (Teal 0.16, Orange 0.18) · Contrast 1.12 · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { tealShadows: 0.28, orangeHighlights: 0.16, contrast: 1.15 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('colorbalance=rs=-0.28:gs=0.07:bs=0.28:rh=0.16');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Golden Desert Teal' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'Orange & Teal · Bold Orange & Teal (Teal 0.16, Orange 0.28) · Contrast 1.16 · Quality CRF 18',
      );
    });

    it('WhiteBalanceAutoTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.WhiteBalanceAutoTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'White Balance · Neutral Temp (Temp +0.00, Tint +0.00) · Auto Gray-World On · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { warmth: -0.18, tint: 0, autoBalance: false }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('colorbalance=rm=-0.18:gm=0.00:bm=0.18');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Fix Tungsten (Cool Down)' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'White Balance · Cool Tungsten Fix (Temp -0.18, Tint +0.00) · Manual Cast Fix · Quality CRF 20',
      );
    });
  });
});

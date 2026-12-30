import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  FILM_GATE_WEAVE_PRESETS,
  FILM_GATE_WEAVE_PRESET_MAP,
  DEFAULT_FILM_GATE_WEAVE_PRESET_ID,
  computeAspectMatteGeometry,
  createCleanBypassFilmGateWeaveConfig,
  evaluateFrameGateWeave,
  getFilmGateWeavePreset,
  normalizeFilmGateWeaveConfig,
  summarizeFilmGateWeaveConfig,
  type FilmGateWeavePresetId,
} from '@/lib/filmGateWeaveEngine';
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

describe('Wave 104 — Pro-NLE Video Film-Gate Weave, Cinema Flicker & Anamorphic Aspect Matte Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Film Gate Weave & Anamorphic Matte Engine (src/lib/filmGateWeaveEngine.ts)', () => {
    it('exports 4 deeply frozen cinema presets, ReadonlyMap lookup, and safe prototype-pollution-free fallback', () => {
      expect(FILM_GATE_WEAVE_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(FILM_GATE_WEAVE_PRESETS)).toBe(true);
      expect(FILM_GATE_WEAVE_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly FilmGateWeavePresetId[] = [
        'anamorphic-scope-35mm',
        'super16-documentary',
        'academy-4-3-archival',
        'clean-bypass',
      ];

      for (const id of expectedIds) {
        const preset = FILM_GATE_WEAVE_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getFilmGateWeavePreset(id)).toBe(preset);
      }

      const bypass = getFilmGateWeavePreset('clean-bypass').config;
      expect(bypass.enabled).toBe(false);
      expect(bypass.weaveAmplitudePx).toBe(0);
      expect(bypass.weaveRotationDeg).toBe(0);
      expect(bypass.flickerIntensity).toBe(0);
      expect(bypass.aspectMatteRatio).toBe('none');
      expect(bypass.gateCornerRadiusPx).toBe(0);
      expect(bypass.matteOpacity).toBe(100);

      expect(getFilmGateWeavePreset('unknown').id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
      expect(getFilmGateWeavePreset('').id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
      expect(getFilmGateWeavePreset(null).id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
      expect(getFilmGateWeavePreset(undefined).id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
      expect(getFilmGateWeavePreset('__proto__').id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
      expect(getFilmGateWeavePreset('constructor').id).toBe(DEFAULT_FILM_GATE_WEAVE_PRESET_ID);
    });

    it('normalizes and clamps NaN, Infinity, invalid ratio, and out-of-range values into deeply frozen config', () => {
      const hostile = normalizeFilmGateWeaveConfig({
        enabled: true,
        weaveAmplitudePx: Number.NaN,
        weaveRotationDeg: Number.POSITIVE_INFINITY,
        flickerIntensity: 99,
        aspectMatteRatio: '99:1' as never,
        gateCornerRadiusPx: 200,
        matteOpacity: -20,
        seed: Number.NaN,
      });

      expect(Object.isFrozen(hostile)).toBe(true);
      expect(hostile.enabled).toBe(true);
      expect(hostile.weaveAmplitudePx).toBe(0);
      expect(hostile.weaveRotationDeg).toBe(0);
      expect(hostile.flickerIntensity).toBe(25);
      expect(hostile.aspectMatteRatio).toBe('none');
      expect(hostile.gateCornerRadiusPx).toBe(48);
      expect(hostile.matteOpacity).toBe(0);
      expect(hostile.seed).toBe(1935);

      const bounds = normalizeFilmGateWeaveConfig({
        enabled: true,
        weaveAmplitudePx: 50,
        weaveRotationDeg: 5,
        flickerIntensity: -10,
        aspectMatteRatio: '2.39:1',
        gateCornerRadiusPx: -12,
        matteOpacity: 150,
        seed: -42.9,
      });

      expect(bounds.weaveAmplitudePx).toBe(12);
      expect(bounds.weaveRotationDeg).toBe(1.5);
      expect(bounds.flickerIntensity).toBe(0);
      expect(bounds.aspectMatteRatio).toBe('2.39:1');
      expect(bounds.gateCornerRadiusPx).toBe(0);
      expect(bounds.matteOpacity).toBe(100);
      expect(bounds.seed).toBe(42);
    });

    it('deterministically evaluates per-frame gate weave, rotation, and flicker with exact neutral bypass', () => {
      const neutral = evaluateFrameGateWeave(42, createCleanBypassFilmGateWeaveConfig());
      expect(Object.isFrozen(neutral)).toBe(true);
      expect(neutral).toEqual({
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        brightnessMultiplier: 1,
      });

      const super16 = getFilmGateWeavePreset('super16-documentary').config;
      const sampleA = evaluateFrameGateWeave(120, super16);
      const sampleB = evaluateFrameGateWeave(120, super16);
      const sampleNext = evaluateFrameGateWeave(121, super16);

      expect(Object.isFrozen(sampleA)).toBe(true);
      expect(sampleA).toEqual(sampleB);
      expect(sampleA).not.toEqual(sampleNext);

      // Verify strict amplitude bounds across 60 frames
      for (let f = 0; f < 60; f += 1) {
        const s = evaluateFrameGateWeave(f, super16);
        expect(Math.abs(s.offsetX)).toBeLessThanOrEqual(super16.weaveAmplitudePx);
        expect(Math.abs(s.offsetY)).toBeLessThanOrEqual(super16.weaveAmplitudePx);
        expect(Math.abs(s.rotationDeg)).toBeLessThanOrEqual(super16.weaveRotationDeg);
        expect(s.brightnessMultiplier).toBeGreaterThanOrEqual(1 - super16.flickerIntensity / 100);
        expect(s.brightnessMultiplier).toBeLessThanOrEqual(1 + super16.flickerIntensity / 100);
      }

      // Non-finite frameIndex falls back safely to frame 0
      expect(evaluateFrameGateWeave(Number.NaN, super16)).toEqual(
        evaluateFrameGateWeave(0, super16),
      );
    });

    it('computes exact letterbox and pillarbox aspect matte geometry and safely clamps invalid dimensions', () => {
      // 1920x1080 (16:9) -> 2.39:1 CinemaScope letterbox
      const scope = computeAspectMatteGeometry(1920, 1080, '2.39:1');
      expect(Object.isFrozen(scope)).toBe(true);
      expect(scope.leftBarPx).toBe(0);
      expect(scope.rightBarPx).toBe(0);
      expect(scope.activeWidth).toBe(1920);
      expect(scope.topBarPx).toBeGreaterThan(100);
      expect(scope.bottomBarPx).toBeGreaterThan(100);
      expect(scope.topBarPx + scope.bottomBarPx + scope.activeHeight).toBe(1080);

      // 1920x1080 (16:9) -> 4:3 Academy pillarbox
      const academy = computeAspectMatteGeometry(1920, 1080, '4:3');
      expect(academy.topBarPx).toBe(0);
      expect(academy.bottomBarPx).toBe(0);
      expect(academy.activeHeight).toBe(1080);
      expect(academy.activeWidth).toBe(1440);
      expect(academy.leftBarPx).toBe(240);
      expect(academy.rightBarPx).toBe(240);

      // 1920x1080 -> 'none'
      const noneGeo = computeAspectMatteGeometry(1920, 1080, 'none');
      expect(noneGeo).toEqual({
        topBarPx: 0,
        bottomBarPx: 0,
        leftBarPx: 0,
        rightBarPx: 0,
        activeWidth: 1920,
        activeHeight: 1080,
      });

      // Zero, negative, and NaN dimensions return zero geometry safely
      const zero = {
        topBarPx: 0,
        bottomBarPx: 0,
        leftBarPx: 0,
        rightBarPx: 0,
        activeWidth: 0,
        activeHeight: 0,
      };
      expect(computeAspectMatteGeometry(0, 1080, '2.39:1')).toEqual(zero);
      expect(computeAspectMatteGeometry(-1920, 1080, '2.39:1')).toEqual(zero);
      expect(computeAspectMatteGeometry(Number.NaN, 1080, '2.39:1')).toEqual(zero);
      expect(computeAspectMatteGeometry(1920, Number.POSITIVE_INFINITY, '4:3')).toEqual(zero);
    });

    it('builds crisp deeply frozen diagnostic summaries for neutral, preset, and custom configs', () => {
      const neutralSummary = summarizeFilmGateWeaveConfig(createCleanBypassFilmGateWeaveConfig());
      expect(Object.isFrozen(neutralSummary)).toBe(true);
      expect(neutralSummary.isNeutral).toBe(true);
      expect(neutralSummary.presetLabel).toBe('Clean / Bypass');
      expect(neutralSummary.weaveLabel).toBe('Off');
      expect(neutralSummary.flickerLabel).toBe('Off');
      expect(neutralSummary.matteLabel).toBe('None');
      expect(neutralSummary.summaryLine).toContain('Clean / Bypass');

      const scopeSummary = summarizeFilmGateWeaveConfig(
        getFilmGateWeavePreset('anamorphic-scope-35mm').config,
      );
      expect(scopeSummary.isNeutral).toBe(false);
      expect(scopeSummary.presetLabel).toBe('35mm CinemaScope 2.39:1');
      expect(scopeSummary.weaveLabel).toBe('1.8px / 0.15°');
      expect(scopeSummary.flickerLabel).toBe('4%');
      expect(scopeSummary.matteLabel).toBe('2.39:1 · 6px corners');

      const customSummary = summarizeFilmGateWeaveConfig({
        enabled: true,
        weaveAmplitudePx: 5.4,
        weaveRotationDeg: 0.3,
        flickerIntensity: 9,
        aspectMatteRatio: '1.85:1',
        gateCornerRadiusPx: 0,
      });
      expect(customSummary.presetLabel).toBe('Custom Film Gate');
      expect(customSummary.matteLabel).toBe('1.85:1');
    });
  });

  describe('2. Lazy VideoScopesPanel Film Gate Weave & Anamorphic Matte UI', () => {
    it('renders 4 aria-pressed presets, sliders, Reset, collapse toggle, and polite status while preserving single role="status"', async () => {
      const onFilmGateWeaveChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onFilmGateWeaveChange={onFilmGateWeaveChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('film-gate-weave-panel'));
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const scopeBtn = screen.getByTestId('film-gate-weave-preset-anamorphic-scope-35mm');
      const super16Btn = screen.getByTestId('film-gate-weave-preset-super16-documentary');
      const academyBtn = screen.getByTestId('film-gate-weave-preset-academy-4-3-archival');
      const cleanBtn = screen.getByTestId('film-gate-weave-preset-clean-bypass');

      expect(cleanBtn).toHaveAttribute('aria-pressed', 'true');
      expect(scopeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(super16Btn).toHaveAttribute('aria-pressed', 'false');
      expect(academyBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('film-gate-weave-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Clean / Bypass');

      // Select 35mm CinemaScope 2.39:1 preset
      fireEvent.click(scopeBtn);
      expect(scopeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(cleanBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('35mm CinemaScope 2.39:1');
      expect(status.textContent).toContain('2.39:1');
      const scopePresetCfg = getFilmGateWeavePreset('anamorphic-scope-35mm').config;
      expect(onFilmGateWeaveChange).toHaveBeenLastCalledWith(
        scopePresetCfg,
        summarizeFilmGateWeaveConfig(scopePresetCfg),
      );

      // Adjust Gate Weave, Cinema Flicker, and Gate Corner Radius sliders
      fireEvent.change(screen.getByTestId('film-gate-weave-amplitude-slider'), {
        target: { value: '6.4' },
      });
      expect(status.textContent).toContain('6.4px');

      fireEvent.change(screen.getByTestId('film-gate-flicker-intensity-slider'), {
        target: { value: '15' },
      });
      expect(status.textContent).toContain('Flicker 15%');

      fireEvent.change(screen.getByTestId('film-gate-corner-radius-slider'), {
        target: { value: '24' },
      });
      expect(status.textContent).toContain('24px corners');

      // Reset back to Clean / Bypass
      fireEvent.click(screen.getByTestId('film-gate-weave-reset'));
      expect(cleanBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Clean / Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('film-gate-weave-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('film-gate-weave-status')).toBeNull();
    });
  });

  describe('3. Standalone Tool Upgrades — WaveformMonitorTool & SplitToneTool', () => {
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

    it('WaveformMonitorTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.WaveformMonitorTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'Waveform Monitor · Column (Standard Luma) · Corner Overlay (360×200) · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { mode: 'row', layout: 'fullscreen', crf: 19 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('waveform=m=row:c=1');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Full-Screen Column Scope' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'Waveform Monitor · Column (Standard Luma) · Full-Screen Waveform · Quality CRF 18',
      );
    });

    it('SplitToneTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.SplitToneTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'Split Toning · Warm Highlights (+0.18) · Cool Shadows (+0.16) · Sat 1.05 · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { highlightWarmth: -0.18, shadowCool: -0.15, saturation: 1.0 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('colorbalance=rh=-0.18:bh=0.18:rs=0.15:bs=-0.15');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Reverse Cool/Warm' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'Split Toning · Cool Highlights (-0.18) · Warm Shadows (-0.15) · Sat 1 · Quality CRF 19',
      );
    });
  });
});

import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_FILM_PRINT_PRESET_ID,
  FILM_PRINT_PRESETS,
  FILM_PRINT_PRESET_MAP,
  applyFilmPrintEmulationToRgba,
  createBypassFilmPrintConfig,
  evaluatePrintToneCurve,
  getFilmPrintPresetById,
  normalizeFilmPrintConfig,
  summarizeFilmPrintConfig,
  type FilmPrintPresetId,
} from '@/lib/filmPrintEmulationEngine';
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

describe('Wave 108 — Pro-NLE Film Print Emulation 2383 LUT Curve & Highlight Roll-Off Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Film Print Emulation & Split-Tone Engine (src/lib/filmPrintEmulationEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-safe fallback', () => {
      expect(FILM_PRINT_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(FILM_PRINT_PRESETS)).toBe(true);
      expect(FILM_PRINT_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly FilmPrintPresetId[] = [
        'kodak-2383-teal-amber',
        'fuji-3513-emerald-warm',
        'bleach-bypass-silver',
        'clean-rec709-rolloff',
      ];

      for (const id of expectedIds) {
        const preset = FILM_PRINT_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getFilmPrintPresetById(id)).toBe(preset);
      }

      const bypass = createBypassFilmPrintConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.printStock).toBe('clean-rec709');
      expect(bypass.contrastS).toBe(0);
      expect(bypass.highlightRollOff).toBe(0);

      expect(getFilmPrintPresetById('unknown').id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
      expect(getFilmPrintPresetById('').id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
      expect(getFilmPrintPresetById(null).id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
      expect(getFilmPrintPresetById(undefined).id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
      expect(getFilmPrintPresetById('__proto__').id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
      expect(getFilmPrintPresetById('constructor').id).toBe(DEFAULT_FILM_PRINT_PRESET_ID);
    });

    it('clamps hostile NaN, Infinity, out-of-range numeric fields and invalid print stocks', () => {
      const sanitized = normalizeFilmPrintConfig({
        enabled: true,
        printStock: '__proto__' as unknown as 'clean-rec709',
        contrastS: Number.NaN,
        highlightRollOff: Number.POSITIVE_INFINITY,
        shadowTintHue: -50,
        shadowTintAmount: 999,
        highlightTintHue: 720,
        highlightTintAmount: -12,
        splitBalance: -500,
        subtractiveDensity: Number.NEGATIVE_INFINITY,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.printStock).toBe('clean-rec709');
      expect(sanitized.contrastS).toBe(0);
      expect(sanitized.highlightRollOff).toBe(0);
      expect(sanitized.shadowTintHue).toBe(0);
      expect(sanitized.shadowTintAmount).toBe(100);
      expect(sanitized.highlightTintHue).toBe(360);
      expect(sanitized.highlightTintAmount).toBe(0);
      expect(sanitized.splitBalance).toBe(-100);
      expect(sanitized.subtractiveDensity).toBe(0);

      expect(normalizeFilmPrintConfig(null)).toEqual(createBypassFilmPrintConfig());
      expect(normalizeFilmPrintConfig(undefined)).toEqual(createBypassFilmPrintConfig());
    });

    it('evaluates a monotonic tone curve bounded in [0, 1], compresses highlights on roll-off, and acts as identity when disabled', () => {
      const bypass = createBypassFilmPrintConfig();
      for (let i = 0; i <= 100; i += 1) {
        const x = i / 100;
        expect(evaluatePrintToneCurve(x, bypass)).toBeCloseTo(x, 6);
      }

      // Hostile luma inputs clamp safely to [0, 1]
      expect(evaluatePrintToneCurve(Number.NaN, bypass)).toBe(0);
      expect(evaluatePrintToneCurve(-0.5, bypass)).toBe(0);
      expect(evaluatePrintToneCurve(1.8, bypass)).toBe(1);

      // Every curated preset produces a monotonic curve strictly within [0, 1]
      for (const preset of FILM_PRINT_PRESETS) {
        let prev = -1;
        for (let i = 0; i <= 255; i += 1) {
          const y = evaluatePrintToneCurve(i / 255, preset.config);
          expect(Number.isFinite(y)).toBe(true);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(1);
          expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
          prev = y;
        }
      }

      // Highlight soft-knee roll-off compresses bright values below linear identity
      const noRollOff = normalizeFilmPrintConfig({
        enabled: true,
        printStock: 'clean-rec709',
        contrastS: 0,
        highlightRollOff: 0,
      });
      const strongRollOff = normalizeFilmPrintConfig({
        enabled: true,
        printStock: 'clean-rec709',
        contrastS: 0,
        highlightRollOff: 80,
      });

      expect(evaluatePrintToneCurve(0.25, strongRollOff)).toBeCloseTo(0.25, 6);
      expect(evaluatePrintToneCurve(0.95, strongRollOff)).toBeLessThan(
        evaluatePrintToneCurve(0.95, noRollOff),
      );
      expect(evaluatePrintToneCurve(1.0, strongRollOff)).toBeLessThan(1.0);
    });

    it('applies non-mutating RGBA film print emulation, preserves alpha, and returns exact copy on bypass', () => {
      const source = new Uint8ClampedArray([
        // Dark shadow neutral pixel (alpha 128)
        36, 36, 36, 128,
        // Midtone warm skin pixel (alpha 200)
        175, 130, 105, 200,
        // Bright highlight pixel (alpha 255)
        242, 240, 236, 255,
        // Saturated cyan pixel (alpha 64)
        20, 190, 210, 64,
      ]);
      const snapshot = new Uint8ClampedArray(source);

      // Bypass returns a fresh identical copy without mutating source
      const bypassOut = applyFilmPrintEmulationToRgba(source, createBypassFilmPrintConfig());
      expect(bypassOut).not.toBe(source);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));
      expect(Array.from(source)).toEqual(Array.from(snapshot));

      // Active Kodak 2383 Teal & Amber preset transforms RGB while preserving alpha and caller buffer
      const kodakConfig = getFilmPrintPresetById('kodak-2383-teal-amber').config;
      const graded = applyFilmPrintEmulationToRgba(source, kodakConfig);
      expect(graded).not.toBe(source);
      expect(Array.from(source)).toEqual(Array.from(snapshot));

      // Alpha channel preserved byte-for-byte on every pixel
      expect(graded[3]).toBe(128);
      expect(graded[7]).toBe(200);
      expect(graded[11]).toBe(255);
      expect(graded[15]).toBe(64);

      // Cool teal shadow split-tone shifts dark neutral pixel blue/green above red
      expect(graded[2]).toBeGreaterThan(graded[0]);
      // Warm amber highlight split-tone shifts bright pixel red above blue
      expect(graded[8]).toBeGreaterThan(graded[10]);

      // Summary readout reflects bypass vs active state
      expect(summarizeFilmPrintConfig(createBypassFilmPrintConfig())).toContain('Bypass');
      const activeSummary = summarizeFilmPrintConfig(kodakConfig);
      expect(activeSummary).toContain('Kodak 2383 (D65)');
      expect(activeSummary).toContain('S-Curve 62%');
      expect(activeSummary).toContain('Roll-Off 58%');
      expect(activeSummary).toContain('Density 42%');
    });
  });

  describe('2. Lazy VideoScopesPanel Film Print 2383 & Split-Tone UI + Single role="status" Contract', () => {
    it('renders Film Print presets, toggles sliders/collapse/bypass, fires callback, and preserves single role="status"', async () => {
      const onFilmPrintChange = vi.fn();

      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onFilmPrintChange={onFilmPrintChange} />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('film-print-emulation-panel')).toBeTruthy();
      });

      // Preserve the panel's single role="status" element
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const statusEl = screen.getByTestId('film-print-emulation-status');
      expect(statusEl.getAttribute('aria-live')).toBe('polite');
      expect(statusEl.textContent).toContain('Bypass');

      // Select Kodak 2383 Teal & Amber preset
      const kodakBtn = screen.getByTestId('film-print-preset-kodak-2383-teal-amber');
      expect(kodakBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(kodakBtn);

      expect(kodakBtn.getAttribute('aria-pressed')).toBe('true');
      expect(statusEl.textContent).toContain('Kodak 2383 (D65)');
      expect(onFilmPrintChange).toHaveBeenCalled();
      const [lastCfg, lastSummary] = onFilmPrintChange.mock.calls.at(-1)!;
      expect(lastCfg.enabled).toBe(true);
      expect(lastCfg.printStock).toBe('kodak-2383-d65');
      expect(lastSummary).toContain('Kodak 2383 (D65)');

      // Adjust Highlight Roll-Off slider
      const rollOffSlider = screen.getByTestId('film-print-rolloff-slider');
      fireEvent.change(rollOffSlider, { target: { value: '76' } });
      expect(statusEl.textContent).toContain('Roll-Off 76%');
      expect(kodakBtn.getAttribute('aria-pressed')).toBe('false');

      // Bypass resets cleanly
      fireEvent.click(screen.getByTestId('film-print-emulation-reset'));
      expect(statusEl.textContent).toContain('Bypass');

      // Collapse & re-expand
      const collapseBtn = screen.getByTestId('film-print-emulation-collapse-toggle');
      expect(collapseBtn.getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByTestId('film-print-emulation-status')).toBeNull();
    });
  });

  describe('3. Upgraded Standalone Pro Color Tools (LutImportTool & LogToRec709Tool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'sample.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:sample-wave108',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 4,
        name: 'sample.mp4',
      });
    });

    it('upgrades LutImportTool with deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.LutImportTool;
      expect(config).toBeDefined();
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('LUT Import (.cube)');
      expect(defaultStatus).toContain('Cinema Teal & Gold');
      expect(defaultStatus).toContain('Tetrahedral');

      const nordicStatus = config.getLiveStatus!(
        buildToolParams(config, config.presets![1].values),
        MOCK_CTX,
      );
      expect(nordicStatus).toContain('Moody Nordic');
      expect(nordicStatus).toContain('Quality CRF 19');

      // Hostile fallback option falls back safely via ReadonlyMap
      const hostileStatus = config.getLiveStatus!(
        buildToolParams(config, { interp: '__proto__', fallbackPreset: 'constructor' }),
        MOCK_CTX,
      );
      expect(hostileStatus).toContain('Cinema Teal & Gold');
      expect(hostileStatus).toContain('Tetrahedral');

      const args = config.buildArgs(buildToolParams(config), 'mp4', MOCK_CTX);
      expect(args.args.join(' ')).toContain('colorbalance=');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Moody Nordic' }));
      expect(screen.getByText(/LUT Import \(\.cube\) · Moody Nordic/)).toBeTruthy();
    });

    it('upgrades LogToRec709Tool with deeply frozen presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.LogToRec709Tool;
      expect(config).toBeDefined();
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Log to Rec.709');
      expect(defaultStatus).toContain('Sony S-Log3');

      const vlogStatus = config.getLiveStatus!(
        buildToolParams(config, config.presets![2].values),
        MOCK_CTX,
      );
      expect(vlogStatus).toContain('Panasonic V-Log');
      expect(vlogStatus).toContain('Quality CRF 18');

      // Hostile profile option falls back safely via ReadonlyMap
      const hostileStatus = config.getLiveStatus!(
        buildToolParams(config, { profile: '__proto__', contrast: Number.NaN }),
        MOCK_CTX,
      );
      expect(hostileStatus).toContain('Sony S-Log3');

      const args = config.buildArgs(buildToolParams(config), 'mp4', MOCK_CTX);
      expect(args.args.join(' ')).toContain('curves=m=');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'V-Log Cinema' }));
      expect(screen.getByText(/Log to Rec\.709 · Panasonic V-Log/)).toBeTruthy();
    });
  });
});

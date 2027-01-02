import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  COLOR_TEMP_SPLIT_TONE_PRESETS,
  COLOR_TEMP_SPLIT_TONE_PRESET_MAP,
  applyColorTempSplitToneToRgba,
  createBypassColorTempSplitToneConfig,
  getColorTempSplitTonePresetById,
  normalizeColorTempSplitToneConfig,
  summarizeColorTempSplitToneConfig,
  type FilmPrintProfile,
} from '@/lib/colorTempSplitToneEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 42.5,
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
 * Creates a uniform RGB frame with a distinct non-255 alpha value
 * so white balance, matrix transforms, and verbatim alpha preservation are directly measurable.
 */
function createSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  alpha = 211,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = alpha;
  }
  return buf;
}

/**
 * Creates a 2-pixel tonal test frame: pixel 0 is a neutral dark shadow (40, 40, 40),
 * pixel 1 is a neutral bright highlight (215, 215, 215), with distinct alpha values.
 */
function createShadowHighlightFrame(): Uint8ClampedArray {
  return new Uint8ClampedArray([
    40, 40, 40, 145, // shadow pixel
    215, 215, 215, 229, // highlight pixel
  ]);
}

describe('Wave 136 — Pro-NLE Phase 58: Video Color Temperature, Split-Tone & Film Print LUT Matrix Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Color Temp, Split-Tone & Film Print Engine (src/lib/colorTempSplitToneEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(COLOR_TEMP_SPLIT_TONE_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(COLOR_TEMP_SPLIT_TONE_PRESETS)).toBe(true);
      expect(COLOR_TEMP_SPLIT_TONE_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'kodak-2383-cinema',
        'fuji-3513-cool-mint',
        'golden-hour-warmth',
        'noir-bleach-bypass',
      ] as const;

      for (const id of expectedIds) {
        const preset = COLOR_TEMP_SPLIT_TONE_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getColorTempSplitTonePresetById(id)).toBe(preset);
      }

      const firstPreset = COLOR_TEMP_SPLIT_TONE_PRESETS[0];
      expect(firstPreset.id).toBe('kodak-2383-cinema');
      expect(firstPreset.config).toEqual({
        enabled: true,
        temperature: 14,
        tint: -4,
        shadowHue: 205,
        shadowSat: 28,
        highlightHue: 38,
        highlightSat: 26,
        balance: 5,
        printProfile: 'kodak-2383-teal-orange',
        mix: 85,
      });

      // Prototype-safe fallback
      expect(getColorTempSplitTonePresetById('__proto__')).toBe(firstPreset);
      expect(getColorTempSplitTonePresetById('constructor')).toBe(firstPreset);
      expect(getColorTempSplitTonePresetById('toString')).toBe(firstPreset);
      expect(getColorTempSplitTonePresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getColorTempSplitTonePresetById('')).toBe(firstPreset);

      const bypass = createBypassColorTempSplitToneConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.temperature).toBe(0);
      expect(bypass.tint).toBe(0);
      expect(bypass.shadowSat).toBe(0);
      expect(bypass.highlightSat).toBe(0);
      expect(bypass.balance).toBe(0);
      expect(bypass.printProfile).toBe('neutral-rec709');
      expect(bypass.mix).toBe(0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid printProfile inputs safely', () => {
      const sanitized = normalizeColorTempSplitToneConfig({
        enabled: true,
        temperature: Number.NaN,
        tint: Number.POSITIVE_INFINITY,
        shadowHue: Number.NEGATIVE_INFINITY,
        shadowSat: Number.NaN,
        highlightHue: Number.POSITIVE_INFINITY,
        highlightSat: Number.NEGATIVE_INFINITY,
        balance: Number.NaN,
        printProfile: 'invalid-lut-stock' as unknown as FilmPrintProfile,
        mix: Number.NaN,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.temperature).toBe(0);
      expect(sanitized.tint).toBe(0);
      expect(sanitized.shadowHue).toBe(210);
      expect(sanitized.shadowSat).toBe(0);
      expect(sanitized.highlightHue).toBe(40);
      expect(sanitized.highlightSat).toBe(0);
      expect(sanitized.balance).toBe(0);
      expect(sanitized.printProfile).toBe('neutral-rec709');
      expect(sanitized.mix).toBe(0);

      const lowBounds = normalizeColorTempSplitToneConfig({
        enabled: true,
        temperature: -999,
        tint: -500,
        shadowHue: -45,
        shadowSat: -20,
        highlightHue: -12,
        highlightSat: -80,
        balance: -400,
        printProfile: 'fuji-3513-emerald',
        mix: -10,
      });
      expect(lowBounds.temperature).toBe(-100);
      expect(lowBounds.tint).toBe(-100);
      expect(lowBounds.shadowHue).toBe(0);
      expect(lowBounds.shadowSat).toBe(0);
      expect(lowBounds.highlightHue).toBe(0);
      expect(lowBounds.highlightSat).toBe(0);
      expect(lowBounds.balance).toBe(-100);
      expect(lowBounds.printProfile).toBe('fuji-3513-emerald');
      expect(lowBounds.mix).toBe(0);

      const highBounds = normalizeColorTempSplitToneConfig({
        enabled: true,
        temperature: 999,
        tint: 500,
        shadowHue: 720,
        shadowSat: 250,
        highlightHue: 540,
        highlightSat: 180,
        balance: 300,
        printProfile: 'bleach-bypass-silver',
        mix: 150,
      });
      expect(highBounds.temperature).toBe(100);
      expect(highBounds.tint).toBe(100);
      expect(highBounds.shadowHue).toBe(360);
      expect(highBounds.shadowSat).toBe(100);
      expect(highBounds.highlightHue).toBe(360);
      expect(highBounds.highlightSat).toBe(100);
      expect(highBounds.balance).toBe(100);
      expect(highBounds.printProfile).toBe('bleach-bypass-silver');
      expect(highBounds.mix).toBe(100);

      expect(normalizeColorTempSplitToneConfig(null)).toEqual(
        createBypassColorTempSplitToneConfig(),
      );
      expect(normalizeColorTempSplitToneConfig(undefined)).toEqual(
        createBypassColorTempSplitToneConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, zero-mix, empty, or mismatched buffers', () => {
      const input = createSolidFrame(4, 4, 128, 134, 140, 199);
      const snapshot = new Uint8ClampedArray(input);

      const bypassOut = applyColorTempSplitToneToRgba(
        input,
        4,
        4,
        createBypassColorTempSplitToneConfig(),
      );
      expect(bypassOut).not.toBe(input);
      expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));

      const zeroMixOut = applyColorTempSplitToneToRgba(input, 4, 4, {
        ...getColorTempSplitTonePresetById('kodak-2383-cinema').config,
        mix: 0,
      });
      expect(zeroMixOut).not.toBe(input);
      expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));

      const preset = getColorTempSplitTonePresetById('kodak-2383-cinema');
      expect(
        applyColorTempSplitToneToRgba(new Uint8ClampedArray(0), 0, 0, preset.config),
      ).toHaveLength(0);

      const mismatchedOut = applyColorTempSplitToneToRgba(input, 99, 99, preset.config);
      expect(mismatchedOut).not.toBe(input);
      expect(Array.from(mismatchedOut)).toEqual(Array.from(snapshot));
    });

    it('produces opposing warm vs. cool Kelvin RGB shifts and green vs. magenta tint shifts while preserving alpha', () => {
      const input = createSolidFrame(2, 2, 128, 128, 128, 173);
      const snapshot = new Uint8ClampedArray(input);

      const warmOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 60,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'neutral-rec709',
        mix: 100,
      });

      const coolOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: -60,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'neutral-rec709',
        mix: 100,
      });

      const greenTintOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: -60,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'neutral-rec709',
        mix: 100,
      });

      const magentaTintOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: 60,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'neutral-rec709',
        mix: 100,
      });

      // Never mutates caller buffer
      expect(Array.from(input)).toEqual(Array.from(snapshot));

      // Warm raises R above 128 and lowers B below 128
      expect(warmOut[0]).toBeGreaterThan(128);
      expect(warmOut[2]).toBeLessThan(128);
      expect(warmOut[0]).toBeGreaterThan(warmOut[2]);

      // Cool lowers R below 128 and raises B above 128
      expect(coolOut[0]).toBeLessThan(128);
      expect(coolOut[2]).toBeGreaterThan(128);
      expect(coolOut[2]).toBeGreaterThan(coolOut[0]);

      // Green tint boosts G; Magenta tint lowers G relative to R/B
      expect(greenTintOut[1]).toBeGreaterThan(128);
      expect(magentaTintOut[1]).toBeLessThan(128);
      expect(greenTintOut[1]).toBeGreaterThan(magentaTintOut[1]);

      // Alpha preserved verbatim across every pixel
      for (let i = 0; i < input.length; i += 4) {
        expect(warmOut[i + 3]).toBe(173);
        expect(coolOut[i + 3]).toBe(173);
        expect(greenTintOut[i + 3]).toBe(173);
        expect(magentaTintOut[i + 3]).toBe(173);
      }
    });

    it('separates shadow and highlight hues by Rec.709 luma and preserves alpha verbatim', () => {
      const input = createShadowHighlightFrame();

      const out = applyColorTempSplitToneToRgba(input, 2, 1, {
        enabled: true,
        temperature: 0,
        tint: 0,
        shadowHue: 220, // cool blue shadows
        shadowSat: 75,
        highlightHue: 35, // warm amber highlights
        highlightSat: 75,
        balance: 0,
        printProfile: 'neutral-rec709',
        mix: 100,
      });

      // Pixel 0 (shadow): blue channel > red channel
      expect(out[2]).toBeGreaterThan(out[0]);
      // Pixel 1 (highlight): red channel > blue channel
      expect(out[4]).toBeGreaterThan(out[6]);
      // Alpha verbatim for both pixels
      expect(out[3]).toBe(145);
      expect(out[7]).toBe(229);
    });

    it('applies distinct 3x3 film print color matrix profiles and respects dry/wet mix', () => {
      // Richly colored sample pixel so all 3 matrix profiles diverge clearly
      const input = createSolidFrame(2, 2, 180, 120, 90, 204);

      const kodakOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'kodak-2383-teal-orange',
        mix: 100,
      });

      const fujiOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'fuji-3513-emerald',
        mix: 100,
      });

      const bleachOut = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'bleach-bypass-silver',
        mix: 100,
      });

      const halfMixBleach = applyColorTempSplitToneToRgba(input, 2, 2, {
        enabled: true,
        temperature: 0,
        tint: 0,
        shadowSat: 0,
        highlightSat: 0,
        printProfile: 'bleach-bypass-silver',
        mix: 50,
      });

      // Kodak 2383 emphasizes warm red separation vs Fuji 3513 emphasizing emerald green
      expect(kodakOut[0]).toBeGreaterThan(fujiOut[0]);
      expect(fujiOut[1]).toBeGreaterThan(kodakOut[1]);

      // Bleach bypass strongly desaturates chroma spread (R - B shrinks significantly)
      const origSpread = Math.abs(input[0] - input[2]);
      const bleachSpread = Math.abs(bleachOut[0] - bleachOut[2]);
      expect(bleachSpread).toBeLessThan(origSpread * 0.6);

      // 50% dry/wet mix sits strictly between original and 100% wet bleach bypass
      expect(halfMixBleach[0]).toBeGreaterThan(bleachOut[0]);
      expect(halfMixBleach[0]).toBeLessThan(input[0]);

      // Alpha preserved verbatim
      expect(kodakOut[3]).toBe(204);
      expect(fujiOut[3]).toBe(204);
      expect(bleachOut[3]).toBe(204);
      expect(halfMixBleach[3]).toBe(204);
    });

    it('formats concise summaries for bypass and all 4 presets', () => {
      expect(
        summarizeColorTempSplitToneConfig(createBypassColorTempSplitToneConfig()),
      ).toBe('Bypass (neutral Rec.709)');
      expect(
        summarizeColorTempSplitToneConfig(
          getColorTempSplitTonePresetById('kodak-2383-cinema').config,
        ),
      ).toBe('Kodak 2383 · Temp +14 · Tint -4 · Bal +5% · Mix 85%');
      expect(
        summarizeColorTempSplitToneConfig(
          getColorTempSplitTonePresetById('fuji-3513-cool-mint').config,
        ),
      ).toBe('Fuji 3513 · Temp -18 · Tint -12 · Bal -10% · Mix 80%');
      expect(
        summarizeColorTempSplitToneConfig(
          getColorTempSplitTonePresetById('golden-hour-warmth').config,
        ),
      ).toBe('Rec.709 · Temp +38 · Tint +8 · Bal +18% · Mix 90%');
      expect(
        summarizeColorTempSplitToneConfig(
          getColorTempSplitTonePresetById('noir-bleach-bypass').config,
        ),
      ).toBe('Bleach Bypass · Temp -10 · Tint +2 · Bal -15% · Mix 95%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Color Temp, Split-Tone & Film Print UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onColorTempSplitToneChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel
              onColorTempSplitToneChange={onColorTempSplitToneChange}
            />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'color-temp-split-tone-panel',
        {},
        { timeout: 5000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have strictly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('color-temp-split-tone-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (neutral Rec.709)');

      // Select Kodak 2383 Cinema preset
      const kodakBtn = screen.getByTestId('color-temp-split-tone-preset-kodak-2383-cinema');
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(kodakBtn);

      await waitFor(() => {
        expect(kodakBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe(
          'Kodak 2383 · Temp +14 · Tint -4 · Bal +5% · Mix 85%',
        );
      });
      expect(onColorTempSplitToneChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('color-temp-split-tone-temp-slider'), {
        target: { value: '28' },
      });
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Temp +28');

      fireEvent.change(screen.getByTestId('color-temp-split-tone-tint-slider'), {
        target: { value: '-10' },
      });
      expect(status.textContent).toContain('Tint -10');

      fireEvent.change(screen.getByTestId('color-temp-split-tone-balance-slider'), {
        target: { value: '20' },
      });
      expect(status.textContent).toContain('Bal +20%');

      fireEvent.change(screen.getByTestId('color-temp-split-tone-mix-slider'), {
        target: { value: '75' },
      });

      expect(onColorTempSplitToneChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          temperature: 28,
          tint: -10,
          balance: 20,
          mix: 75,
          printProfile: 'kodak-2383-teal-orange',
        }),
        'Kodak 2383 · Temp +28 · Tint -10 · Bal +20% · Mix 75%',
      );

      // Select Noir Bleach Bypass preset
      const noirBtn = screen.getByTestId('color-temp-split-tone-preset-noir-bleach-bypass');
      fireEvent.click(noirBtn);
      expect(noirBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe(
        'Bleach Bypass · Temp -10 · Tint +2 · Bal -15% · Mix 95%',
      );

      // Bypass reset
      fireEvent.click(screen.getByTestId('color-temp-split-tone-reset'));
      expect(noirBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (neutral Rec.709)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('color-temp-split-tone-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('color-temp-split-tone-temp-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('color-temp-split-tone-temp-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (DurationInfoTool & SilenceDetectTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'cinema-dailies.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-cinema-dailies',
        duration: 42.5,
        width: 1920,
        height: 1080,
        size: 16384,
        name: 'cinema-dailies.mp4',
      });
    });

    it('freezes 4 presets, exposes ReadonlyMap-backed getLiveStatus, and preserves buildArgs on DurationInfoTool and SilenceDetectTool', () => {
      const durationTool = COMBINE_EXTRACT_CONFIGS.DurationInfoTool;
      const silenceTool = COMBINE_EXTRACT_CONFIGS.SilenceDetectTool;

      for (const tool of [durationTool, silenceTool]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      expect(
        durationTool.getLiveStatus!(
          buildToolParams(durationTool, { mode: 'analyze' }),
          MOCK_CTX,
        ),
      ).toBe('Duration & Stream Info · Structured Stream Report · 1920×1080 · 42.5s');

      expect(
        durationTool.getLiveStatus!(
          buildToolParams(durationTool, {
            mode: 'burn',
            position: 'bottom-center',
            fontSize: 32,
          }),
          MOCK_CTX,
        ),
      ).toBe('Duration & Stream Info · Timecode Burn-In · Bottom Center · 32px');

      // Prototype-safe fallback on DurationInfoTool
      expect(
        durationTool.getLiveStatus!(
          buildToolParams(durationTool, { mode: '__proto__', position: 'constructor' }),
          MOCK_CTX,
        ),
      ).toBe('Duration & Stream Info · Structured Stream Report · 1920×1080 · 42.5s');

      const durationAnalyzeArgs = durationTool.buildArgs(
        buildToolParams(durationTool, { mode: 'analyze' }),
        'mp4',
        MOCK_CTX,
      );
      expect(durationAnalyzeArgs.outputFileName).toBe('duration_info.json');
      expect(durationAnalyzeArgs.analyzeOnly).toBe(true);

      const durationBurnArgs = durationTool.buildArgs(
        buildToolParams(durationTool, { mode: 'burn', position: 'bottom-center', fontSize: 32 }),
        'mp4',
        MOCK_CTX,
      );
      expect(durationBurnArgs.outputFileName).toContain('duration_overlay');
      expect(durationBurnArgs.args.join(' ')).toContain('drawtext');

      expect(
        silenceTool.getLiveStatus!(
          buildToolParams(silenceTool, { threshold: -30, duration: 0.5 }),
          MOCK_CTX,
        ),
      ).toBe('Silence Detector · Strict Podcast · -30 dB · ≥0.5s');

      expect(
        silenceTool.getLiveStatus!(
          buildToolParams(silenceTool, { threshold: -28, duration: 0.3 }),
          MOCK_CTX,
        ),
      ).toBe('Silence Detector · Fast Jump-Cut · -28 dB · ≥0.3s');

      expect(
        silenceTool.getLiveStatus!(
          buildToolParams(silenceTool, { threshold: -48, duration: 2.0 }),
          MOCK_CTX,
        ),
      ).toBe('Silence Detector · Dead Air Only · -48 dB · ≥2.0s');

      const silenceArgs = silenceTool.buildArgs(
        buildToolParams(silenceTool, { threshold: -30, duration: 0.5 }),
        'mp4',
        MOCK_CTX,
      );
      expect(silenceArgs.outputFileName).toBe('silence_report.json');
      expect(silenceArgs.analyzeOnly).toBe(true);
      expect(silenceArgs.args).toContain('silencedetect=noise=-30dB:d=0.5');
    });

    it('renders DurationInfoTool and SilenceDetectTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.DurationInfoTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const dailiesBtn = screen.getByRole('button', { name: 'Bottom-Center Dailies Burn' });
      fireEvent.click(dailiesBtn);
      expect(dailiesBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Duration & Stream Info · Timecode Burn-In · Bottom Center · 32px/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.SilenceDetectTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const jumpCutBtn = screen.getByRole('button', { name: 'Fast Jump-Cut (-28 dB, 0.3s)' });
      fireEvent.click(jumpCutBtn);
      expect(jumpCutBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Silence Detector · Fast Jump-Cut · -28 dB · ≥0\.3s/),
      ).toBeInTheDocument();
    });
  });
});

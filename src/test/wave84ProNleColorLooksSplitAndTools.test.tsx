import { Suspense } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  COLOR_LOOK_PRESETS,
  COLOR_LOOK_PRESET_MAP,
  buildCssFilterFromLook,
  computeSplitScreenClipPaths,
  getColorLookPreset,
  interpolateColorLook,
  type ColorLookPresetId,
} from '@/lib/colorLookPresets';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import type { FilterToolConfig, ParamRecord } from '@/components/tools/GenericFilterTool';

const MOCK_CTX = {
  width: 1920,
  height: 1080,
  duration: 30,
  fileSize: 10_000_000,
  fileName: 'sample.mp4',
  extraVideoCount: 0,
  extraVideoNames: [] as string[],
  hasExtraFile: false,
  hasAudio: true,
};

function buildToolParams(
  tool: FilterToolConfig,
  overrides: Partial<ParamRecord> = {},
): ParamRecord {
  const base: ParamRecord = {};
  for (const param of tool.params) {
    base[param.id] = param.defaultValue;
  }
  return { ...base, ...overrides } as ParamRecord;
}

describe('Wave 84 — Color Grade LUT/Look Preset Library, Split-Screen Engine & Standalone Tool Upgrades', () => {
  describe('1. Pure Color Look Presets & Split-Screen Engine (colorLookPresets.ts)', () => {
    it('exports deeply frozen presets and ReadonlyMap lookup with safe fallback to neutral-rec709', () => {
      expect(Object.isFrozen(COLOR_LOOK_PRESETS)).toBe(true);
      expect(COLOR_LOOK_PRESETS.map((p) => p.id)).toEqual([
        'neutral-rec709',
        'cinema-teal-orange',
        'documentary-natural',
        'noir-monochrome',
      ]);
      expect(COLOR_LOOK_PRESET_MAP.size).toBe(4);

      for (const preset of COLOR_LOOK_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(COLOR_LOOK_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getColorLookPreset(preset.id)).toBe(preset);
      }

      const neutral = getColorLookPreset('neutral-rec709');
      expect(getColorLookPreset('unknown-look')).toBe(neutral);
      expect(getColorLookPreset('')).toBe(neutral);
      expect(getColorLookPreset(null)).toBe(neutral);
      expect(getColorLookPreset(undefined)).toBe(neutral);
    });

    it('interpolates color looks linearly with [0, 1] clamping and NaN/Infinity safety', () => {
      const noir = getColorLookPreset('noir-monochrome');

      const atZero = interpolateColorLook(noir, 0);
      expect(Object.isFrozen(atZero)).toBe(true);
      expect(atZero.brightness).toBe(1);
      expect(atZero.contrast).toBe(1);
      expect(atZero.saturate).toBe(1);
      expect(atZero.sepia).toBe(0);
      expect(atZero.hueRotateDeg).toBe(0);

      const atHalf = interpolateColorLook(noir, 0.5);
      expect(atHalf.brightness).toBe(0.98);
      expect(atHalf.contrast).toBe(1.14);
      expect(atHalf.saturate).toBe(0.5);
      expect(atHalf.sepia).toBe(0.04);
      expect(atHalf.hueRotateDeg).toBe(0);

      const atFull = interpolateColorLook(noir, 1);
      expect(atFull.brightness).toBe(noir.brightness);
      expect(atFull.contrast).toBe(noir.contrast);
      expect(atFull.saturate).toBe(noir.saturate);
      expect(atFull.sepia).toBe(noir.sepia);

      // Out-of-bounds clamping
      const clampedHigh = interpolateColorLook(noir, 5);
      expect(clampedHigh.contrast).toBe(noir.contrast);
      expect(clampedHigh.saturate).toBe(noir.saturate);

      const clampedLow = interpolateColorLook(noir, -2);
      expect(clampedLow.contrast).toBe(1);
      expect(clampedLow.saturate).toBe(1);

      // Non-finite inputs fall back safely to neutral (intensity 0)
      const nanSafe = interpolateColorLook(noir, Number.NaN);
      expect(nanSafe.contrast).toBe(1);
      expect(nanSafe.saturate).toBe(1);

      const infSafe = interpolateColorLook(noir, Number.POSITIVE_INFINITY);
      expect(infSafe.contrast).toBe(1);
      expect(infSafe.saturate).toBe(1);
    });

    it('builds deterministic CSS filter strings across presets and intensities', () => {
      const neutral = getColorLookPreset('neutral-rec709');
      expect(buildCssFilterFromLook(neutral, 1)).toBe(
        'brightness(1.00) contrast(1.00) saturate(1.00) sepia(0.00) hue-rotate(0.0deg)',
      );

      const tealOrange = getColorLookPreset('cinema-teal-orange');
      expect(buildCssFilterFromLook(tealOrange, 1)).toBe(
        'brightness(1.02) contrast(1.14) saturate(1.18) sepia(0.12) hue-rotate(-6.0deg)',
      );
      expect(buildCssFilterFromLook(tealOrange, 0.5)).toBe(
        'brightness(1.01) contrast(1.07) saturate(1.09) sepia(0.06) hue-rotate(-3.0deg)',
      );
      expect(buildCssFilterFromLook(tealOrange, Number.NaN)).toBe(
        'brightness(1.00) contrast(1.00) saturate(1.00) sepia(0.00) hue-rotate(0.0deg)',
      );
    });

    it('computes vertical and horizontal split-screen CSS inset clip paths with clamping and NaN safety', () => {
      const verticalMid = computeSplitScreenClipPaths(0.5, 'vertical');
      expect(Object.isFrozen(verticalMid)).toBe(true);
      expect(verticalMid).toEqual({
        beforeClipPath: 'inset(0% 50% 0% 0%)',
        afterClipPath: 'inset(0% 0% 0% 50%)',
        dividerPercent: 50,
        orientation: 'vertical',
      });

      const verticalQuarter = computeSplitScreenClipPaths(0.25);
      expect(verticalQuarter).toEqual({
        beforeClipPath: 'inset(0% 75% 0% 0%)',
        afterClipPath: 'inset(0% 0% 0% 25%)',
        dividerPercent: 25,
        orientation: 'vertical',
      });

      const horizontalSixty = computeSplitScreenClipPaths(0.6, 'horizontal');
      expect(horizontalSixty).toEqual({
        beforeClipPath: 'inset(0% 0% 40% 0%)',
        afterClipPath: 'inset(60% 0% 0% 0%)',
        dividerPercent: 60,
        orientation: 'horizontal',
      });

      // Clamping & NaN/Infinity fallback to 50%
      expect(computeSplitScreenClipPaths(-0.5, 'vertical').dividerPercent).toBe(0);
      expect(computeSplitScreenClipPaths(1.8, 'vertical').dividerPercent).toBe(100);
      expect(computeSplitScreenClipPaths(Number.NaN, 'vertical').dividerPercent).toBe(50);
      expect(computeSplitScreenClipPaths(Number.NEGATIVE_INFINITY, 'horizontal')).toEqual({
        beforeClipPath: 'inset(0% 0% 50% 0%)',
        afterClipPath: 'inset(50% 0% 0% 0%)',
        dividerPercent: 50,
        orientation: 'horizontal',
      });
    });
  });

  describe('2. Lazy VideoScopesPanel Look Presets & Before/After Split UI', () => {
    it('switches curated look presets, toggles Before/After split, and updates polite role="status" readout', async () => {
      const onLookChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onLookChange={onLookChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('color-look-presets-panel'));
      expect(panel).toBeInTheDocument();

      const presetIds: ColorLookPresetId[] = [
        'neutral-rec709',
        'cinema-teal-orange',
        'documentary-natural',
        'noir-monochrome',
      ];
      for (const id of presetIds) {
        expect(screen.getByTestId(`color-look-preset-${id}`)).toBeInTheDocument();
      }

      const neutralBtn = screen.getByTestId('color-look-preset-neutral-rec709');
      const tealBtn = screen.getByTestId('color-look-preset-cinema-teal-orange');
      const noirBtn = screen.getByTestId('color-look-preset-noir-monochrome');
      const splitBtn = screen.getByTestId('color-look-split-toggle');

      expect(neutralBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tealBtn).toHaveAttribute('aria-pressed', 'false');
      expect(splitBtn).toHaveAttribute('aria-pressed', 'false');

      // Single polite role="status" element preserves existing VideoScopesPanel contract
      const status = screen.getByRole('status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Look: Rec.709 Neutral');
      expect(status.textContent).toContain('Split: Off');

      // Select Cinema Teal & Orange
      fireEvent.click(tealBtn);
      expect(tealBtn).toHaveAttribute('aria-pressed', 'true');
      expect(neutralBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Look: Cinema Teal & Orange');
      expect(status.textContent).toContain('hue-rotate(-6.0deg)');
      expect(onLookChange).toHaveBeenLastCalledWith(
        getColorLookPreset('cinema-teal-orange'),
        buildCssFilterFromLook(getColorLookPreset('cinema-teal-orange'), 1),
        false,
      );

      // Toggle Before / After Split ON
      fireEvent.click(splitBtn);
      expect(splitBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Split: 50%');
      expect(onLookChange).toHaveBeenLastCalledWith(
        getColorLookPreset('cinema-teal-orange'),
        buildCssFilterFromLook(getColorLookPreset('cinema-teal-orange'), 1),
        true,
      );

      // Switch to Noir Monochrome while split remains active
      fireEvent.click(noirBtn);
      expect(noirBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tealBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Look: Noir Monochrome');
      expect(status.textContent).toContain('saturate(0.00)');
      expect(status.textContent).toContain('Split: 50%');
    });
  });

  describe('3. Upgraded Standalone Tools (ScrollingTextTool & LowerThirdTool)', () => {
    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on ScrollingTextTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.ScrollingTextTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const tickerStatus = tool.getLiveStatus?.(
        buildToolParams(tool, tool.presets![1].values),
        MOCK_CTX,
      );
      expect(tickerStatus).toContain('Horizontal Ticker');
      expect(tickerStatus).toContain('140 px/s');
      expect(tickerStatus).toContain('36px');
      expect(tickerStatus).toContain('Pill Box');
      expect(tickerStatus).toContain('CRF 20');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { direction: 'diagonal', speed: 90, fontSize: 42, box: false }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('Vertical Credits');
      expect(fallbackStatus).toContain('90 px/s');
      expect(fallbackStatus).toContain('No Box');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![0].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawtext');
    });

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on LowerThirdTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.LowerThirdTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const broadcastStatus = tool.getLiveStatus?.(
        buildToolParams(tool, tool.presets![0].values),
        MOCK_CTX,
      );
      expect(broadcastStatus).toContain('Broadcast Blue');
      expect(broadcastStatus).toContain('30px');
      expect(broadcastStatus).toContain('90% opacity');
      expect(broadcastStatus).toContain('0s for 6s');
      expect(broadcastStatus).toContain('CRF 18');

      const persistentStatus = tool.getLiveStatus?.(
        buildToolParams(tool, tool.presets![3].values),
        MOCK_CTX,
      );
      expect(persistentStatus).toContain('Interview Teal');
      expect(persistentStatus).toContain('Always on');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { accentColor: '#123456', fontSize: 32, duration: 4 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('Custom Banner');
      expect(fallbackStatus).toContain('32px');

      const built = tool.buildArgs(buildToolParams(tool, tool.presets![1].values), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawbox');
      expect(built.args.join(' ')).toContain('drawtext');
    });
  });
});

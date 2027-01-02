import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  BROADCAST_LEGALIZER_PRESETS,
  BROADCAST_LEGALIZER_PRESET_MAP,
  analyzeAndLegalizeRgba,
  computeSafeAreaRects,
  createBypassBroadcastLegalizerConfig,
  getBroadcastLegalizerPresetById,
  normalizeBroadcastLegalizerConfig,
  summarizeBroadcastLegalizerConfig,
  type BroadcastStandard,
} from '@/lib/broadcastLegalizerEngine';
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
 * Generates an RGBA frame containing:
 * - Band 0: Super-blacks (0, 2, 4) -> out of limited luma
 * - Band 1: Super-whites (252, 254, 255) -> out of limited luma
 * - Band 2: Hyper-saturated pure red (255, 0, 0) -> out of luma & chroma gamut
 * - Band 3: Legal neutral mid-gray (128, 128, 128) -> in gamut
 */
function createOutOfGamutTestFrame(width: number, height: number, alpha = 221): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const band = Math.floor((x / width) * 4);
      if (band === 0) {
        buf[idx] = 0;
        buf[idx + 1] = 2;
        buf[idx + 2] = 4;
      } else if (band === 1) {
        buf[idx] = 252;
        buf[idx + 1] = 254;
        buf[idx + 2] = 255;
      } else if (band === 2) {
        buf[idx] = 255;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
      } else {
        buf[idx] = 128;
        buf[idx + 1] = 128;
        buf[idx + 2] = 128;
      }
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 122 — Pro-NLE Phase 51: Broadcast Legalizer, Safe Area Guides & Gamut Limiter Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Broadcast Legalizer & Safe Area Guides Engine (src/lib/broadcastLegalizerEngine.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-safe fallback to the first preset', () => {
      expect(BROADCAST_LEGALIZER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(BROADCAST_LEGALIZER_PRESETS)).toBe(true);
      expect(BROADCAST_LEGALIZER_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'rec709-broadcast-16-235',
        'ebu-r103-strict',
        'web-srgb-soft-knee',
        'hdr-bt2020-sdr-guard',
      ] as const;

      for (const id of expectedIds) {
        const preset = BROADCAST_LEGALIZER_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getBroadcastLegalizerPresetById(id)).toBe(preset);
      }

      const firstPreset = BROADCAST_LEGALIZER_PRESETS[0];
      expect(firstPreset.id).toBe('rec709-broadcast-16-235');
      expect(getBroadcastLegalizerPresetById('__proto__')).toBe(firstPreset);
      expect(getBroadcastLegalizerPresetById('constructor')).toBe(firstPreset);
      expect(getBroadcastLegalizerPresetById('toString')).toBe(firstPreset);
      expect(getBroadcastLegalizerPresetById('unknown-preset-id')).toBe(firstPreset);
      expect(getBroadcastLegalizerPresetById('')).toBe(firstPreset);

      const bypass = createBypassBroadcastLegalizerConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
    });

    it('clamps hostile NaN, Infinity, negative, overflow, and invalid-standard inputs safely', () => {
      const sanitized = normalizeBroadcastLegalizerConfig({
        enabled: true,
        standard: 'invalid-std' as unknown as BroadcastStandard,
        kneeSoftness: Number.NaN,
        chromaLimit: Number.POSITIVE_INFINITY,
        actionSafePct: Number.NEGATIVE_INFINITY,
        titleSafePct: 999,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.standard).toBe('rec709-limited');
      expect(sanitized.kneeSoftness).toBe(0);
      expect(sanitized.chromaLimit).toBe(1);
      expect(sanitized.actionSafePct).toBe(90);
      expect(sanitized.titleSafePct).toBe(90); // clamped <= actionSafePct

      const bounds = normalizeBroadcastLegalizerConfig({
        enabled: true,
        standard: 'bt2020-sdr',
        kneeSoftness: 4.2,
        chromaLimit: -0.5,
        actionSafePct: 50,
        titleSafePct: 10,
      });
      expect(bounds.standard).toBe('bt2020-sdr');
      expect(bounds.kneeSoftness).toBe(1);
      expect(bounds.chromaLimit).toBe(0);
      expect(bounds.actionSafePct).toBe(75);
      expect(bounds.titleSafePct).toBe(60);

      expect(normalizeBroadcastLegalizerConfig(null)).toEqual(
        createBypassBroadcastLegalizerConfig(),
      );
      expect(normalizeBroadcastLegalizerConfig(undefined)).toEqual(
        createBypassBroadcastLegalizerConfig(),
      );
    });

    it('returns an exact non-mutating copy on bypass, empty, or invalid dimensions', () => {
      const width = 16;
      const height = 12;
      const input = createOutOfGamutTestFrame(width, height, 197);
      const snapshot = new Uint8ClampedArray(input);

      const bypassRes = analyzeAndLegalizeRgba(
        input,
        width,
        height,
        createBypassBroadcastLegalizerConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(Object.isFrozen(bypassRes.stats)).toBe(true);
      expect(bypassRes.rgba).not.toBe(input);
      expect(Array.from(bypassRes.rgba)).toEqual(Array.from(snapshot));
      expect(bypassRes.stats.totalPixels).toBe(width * height);
      expect(bypassRes.stats.outOfGamutPixels).toBe(0);

      const preset = getBroadcastLegalizerPresetById('rec709-broadcast-16-235');
      const emptyRes = analyzeAndLegalizeRgba(new Uint8ClampedArray(0), 0, 0, preset.config);
      expect(emptyRes.rgba).toHaveLength(0);
      expect(emptyRes.stats.totalPixels).toBe(0);

      const badDimRes = analyzeAndLegalizeRgba(input, 100, 100, preset.config);
      expect(Array.from(badDimRes.rgba)).toEqual(Array.from(snapshot));
      expect(badDimRes.stats.totalPixels).toBe(0);
    });

    it('legalizes RGBA gamut across all 4 presets deterministically with accurate audit stats, alpha preservation, and non-mutation', () => {
      const width = 16;
      const height = 12;
      const input = createOutOfGamutTestFrame(width, height, 219);
      const snapshot = new Uint8ClampedArray(input);

      for (const preset of BROADCAST_LEGALIZER_PRESETS) {
        const resA = analyzeAndLegalizeRgba(input, width, height, preset.config);
        const resB = analyzeAndLegalizeRgba(input, width, height, preset.config);

        expect(resA.rgba).not.toBe(input);
        expect(Array.from(input)).toEqual(Array.from(snapshot));
        expect(Array.from(resA.rgba)).toEqual(Array.from(resB.rgba));
        expect(resA.stats).toEqual(resB.stats);
        expect(resA.stats.totalPixels).toBe(width * height);
        expect(resA.stats.outOfGamutPixels).toBeGreaterThan(0);
        expect(resA.stats.outOfGamutPct).toBeGreaterThan(0);

        for (let i = 0; i < resA.rgba.length; i += 4) {
          // Alpha preserved verbatim
          expect(resA.rgba[i + 3]).toBe(219);
          // Limited broadcast standards strictly clamp RGB into [16, 235]
          if (preset.config.standard !== 'rec709-full') {
            expect(resA.rgba[i]).toBeGreaterThanOrEqual(16);
            expect(resA.rgba[i]).toBeLessThanOrEqual(235);
            expect(resA.rgba[i + 1]).toBeGreaterThanOrEqual(16);
            expect(resA.rgba[i + 1]).toBeLessThanOrEqual(235);
            expect(resA.rgba[i + 2]).toBeGreaterThanOrEqual(16);
            expect(resA.rgba[i + 2]).toBeLessThanOrEqual(235);
          }
        }
      }

      // On the 4-band test frame (3/4 bands violate Rec.709 16-235 luma, 1/4 band violates chroma)
      const rec709Res = analyzeAndLegalizeRgba(
        input,
        width,
        height,
        getBroadcastLegalizerPresetById('rec709-broadcast-16-235').config,
      );
      expect(rec709Res.stats.clippedLumaPct).toBe(75);
      expect(rec709Res.stats.clippedChromaPct).toBe(25);
      expect(rec709Res.stats.outOfGamutPct).toBe(75);
    });

    it('computes deeply frozen Action-Safe and Title-Safe geometry rects accurately and summarizes all standards', () => {
      const rects = computeSafeAreaRects(1920, 1080, {
        enabled: true,
        actionSafePct: 90,
        titleSafePct: 80,
      });

      expect(Object.isFrozen(rects)).toBe(true);
      expect(Object.isFrozen(rects.actionSafe)).toBe(true);
      expect(Object.isFrozen(rects.titleSafe)).toBe(true);

      expect(rects.frameWidth).toBe(1920);
      expect(rects.frameHeight).toBe(1080);
      expect(rects.actionSafe).toEqual({
        x: 96,
        y: 54,
        width: 1728,
        height: 972,
        insetX: 96,
        insetY: 54,
        pct: 90,
      });
      expect(rects.titleSafe).toEqual({
        x: 192,
        y: 108,
        width: 1536,
        height: 864,
        insetX: 192,
        insetY: 108,
        pct: 80,
      });

      // Invalid dimensions return safe zeroed rects
      const invalidRects = computeSafeAreaRects(Number.NaN, -100, undefined);
      expect(invalidRects.frameWidth).toBe(0);
      expect(invalidRects.frameHeight).toBe(0);
      expect(invalidRects.actionSafe.width).toBe(0);
      expect(invalidRects.titleSafe.height).toBe(0);

      // Summary formatting
      expect(summarizeBroadcastLegalizerConfig(createBypassBroadcastLegalizerConfig())).toBe(
        'Bypass (unclamped full range)',
      );
      expect(
        summarizeBroadcastLegalizerConfig(
          getBroadcastLegalizerPresetById('rec709-broadcast-16-235').config,
        ),
      ).toBe('Rec.709 16–235 · Knee 25% · Chroma 90% · Safe 90%/80%');
      expect(
        summarizeBroadcastLegalizerConfig(
          getBroadcastLegalizerPresetById('ebu-r103-strict').config,
        ),
      ).toBe('EBU R103 · Knee 15% · Chroma 85% · Safe 93%/86%');
      expect(
        summarizeBroadcastLegalizerConfig(
          getBroadcastLegalizerPresetById('web-srgb-soft-knee').config,
        ),
      ).toBe('Rec.709 Full · Knee 45% · Chroma 95% · Safe 92%/84%');
      expect(
        summarizeBroadcastLegalizerConfig(
          getBroadcastLegalizerPresetById('hdr-bt2020-sdr-guard').config,
        ),
      ).toBe('BT.2020 SDR · Knee 35% · Chroma 80% · Safe 90%/80%');
    });
  });

  describe('2. Lazy VideoScopesPanel Astryx Broadcast Legalizer & Safe Area Guides UI', () => {
    it('renders 4 aria-pressed presets, sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onBroadcastLegalizerChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading scopes...</div>}>
            <LazyVideoScopesPanel onBroadcastLegalizerChange={onBroadcastLegalizerChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId('broadcast-legalizer-panel', {}, { timeout: 15000 });
      expect(panel).toBeInTheDocument();

      // Critical invariant: VideoScopesPanel must have exactly 1 role="status"
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('broadcast-legalizer-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (unclamped full range)');

      // Select Rec.709 Broadcast 16-235 preset
      const rec709Btn = screen.getByTestId('broadcast-legalizer-preset-rec709-broadcast-16-235');
      expect(rec709Btn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(rec709Btn);

      await waitFor(() => {
        expect(rec709Btn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Rec.709 16–235 · Knee 25% · Chroma 90% · Safe 90%/80%');
      });
      expect(onBroadcastLegalizerChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('broadcast-legalizer-knee-slider'), {
        target: { value: '40' },
      });
      expect(rec709Btn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Knee 40%');

      fireEvent.change(screen.getByTestId('broadcast-legalizer-chroma-slider'), {
        target: { value: '82' },
      });
      expect(status.textContent).toContain('Chroma 82%');

      fireEvent.change(screen.getByTestId('broadcast-legalizer-action-safe-slider'), {
        target: { value: '94' },
      });
      expect(status.textContent).toContain('Safe 94%/');

      fireEvent.change(screen.getByTestId('broadcast-legalizer-title-safe-slider'), {
        target: { value: '84' },
      });
      expect(status.textContent).toContain('Safe 94%/84%');

      expect(onBroadcastLegalizerChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          kneeSoftness: 0.4,
          chromaLimit: 0.82,
          actionSafePct: 94,
          titleSafePct: 84,
        }),
        'Rec.709 16–235 · Knee 40% · Chroma 82% · Safe 94%/84%',
      );

      // Select EBU R103 Strict preset
      const ebuBtn = screen.getByTestId('broadcast-legalizer-preset-ebu-r103-strict');
      fireEvent.click(ebuBtn);
      expect(ebuBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('EBU R103 · Knee 15% · Chroma 85% · Safe 93%/86%');

      // Bypass reset
      fireEvent.click(screen.getByTestId('broadcast-legalizer-reset'));
      expect(ebuBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (unclamped full range)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('broadcast-legalizer-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('broadcast-legalizer-knee-slider')).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('broadcast-legalizer-knee-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (BitrateGraphTool & ColorHistogramTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'broadcast-master.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-broadcast-master',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'broadcast-master.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on BitrateGraphTool and ColorHistogramTool', () => {
      const bitrateGraph = COMBINE_EXTRACT_CONFIGS.BitrateGraphTool;
      const colorHistogram = COMBINE_EXTRACT_CONFIGS.ColorHistogramTool;

      for (const tool of [bitrateGraph, colorHistogram]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      const bitrateStatus = bitrateGraph.getLiveStatus!(
        buildToolParams(bitrateGraph, { targetPlatform: 'tiktok', unit: 'mbps' }),
        MOCK_CTX,
      );
      expect(bitrateStatus).toBe(
        'Bitrate Analyzer · TikTok / Reels (5,000 kbps) · Unit Mbps · 1920×1080',
      );

      const bitrateFallback = bitrateGraph.getLiveStatus!(
        buildToolParams(bitrateGraph, { targetPlatform: '__proto__', unit: 'constructor' }),
        MOCK_CTX,
      );
      expect(bitrateFallback).toBe(
        'Bitrate Analyzer · YouTube 1080p (8,000 kbps) · Unit kbps · 1920×1080',
      );

      const histStatus = colorHistogram.getLiveStatus!(
        buildToolParams(colorHistogram, { mode: 'parade', layout: 'fullscreen', crf: 18 }),
        MOCK_CTX,
      );
      expect(histStatus).toBe(
        'Color Histogram · Parade Side-by-Side · Full-Screen Scope · CRF 18',
      );

      const histFallback = colorHistogram.getLiveStatus!(
        buildToolParams(colorHistogram, { mode: 'toString', layout: '__proto__', crf: 20 }),
        MOCK_CTX,
      );
      expect(histFallback).toBe(
        'Color Histogram · Stacked RGB Channels · Corner Overlay · CRF 20',
      );
    });

    it('renders BitrateGraphTool and ColorHistogramTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.BitrateGraphTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const tiktokBtn = screen.getByRole('button', { name: 'TikTok / Reels (5 Mbps)' });
      fireEvent.click(tiktokBtn);
      expect(tiktokBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Bitrate Analyzer · TikTok \/ Reels \(5,000 kbps\) · Unit Mbps/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.ColorHistogramTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const paradeBtn = screen.getByRole('button', { name: 'Full-Screen RGB Parade' });
      fireEvent.click(paradeBtn);
      expect(paradeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Color Histogram · Parade Side-by-Side · Full-Screen Scope · CRF 18/),
      ).toBeInTheDocument();
    });
  });
});

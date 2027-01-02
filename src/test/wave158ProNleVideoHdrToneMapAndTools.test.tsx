/**
 * Combined Wave 158 — Pro-NLE Phase 76: Video HDR Tone-Mapping, Highlight Roll-Off
 * & Log-to-Rec.709 Camera LUT Engine + Lazy 100% Astryx VideoScopesPanel UI
 * + 2 Upgraded Standalone Video/Color Tools (VignetteTool & HueShiftTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';
import {
  VIDEO_HDR_TONE_MAP_PRESETS,
  VIDEO_HDR_TONE_MAP_PRESET_MAP,
  analyzeVideoHdrHeadroom,
  applyVideoHdrToneMapToRgba,
  createBypassVideoHdrToneMapConfig,
  evaluateToneMapCurve,
  getVideoHdrToneMapPresetById,
  normalizeVideoHdrToneMapConfig,
  summarizeVideoHdrToneMapConfig,
  type VideoHdrToneMapConfig,
} from '@/lib/videoHdrToneMapLutEngine';

function buildTestFrame(): { rgba: Uint8ClampedArray; width: number; height: number } {
  const width = 4;
  const height = 2;
  const rgba = new Uint8ClampedArray([
    // Dark shadow, midtone, bright highlight, near-clip white
    24, 28, 32, 255,
    118, 124, 130, 200,
    210, 195, 175, 150,
    252, 250, 248, 77,
    // Flat S-Log3-like mid-gray pixels + saturated color
    96, 98, 102, 255,
    148, 146, 142, 128,
    220, 90, 70, 64,
    8, 6, 10, 0,
  ]);
  return { rgba, width, height };
}

describe('Wave 158 — Pro-NLE Phase 76: Video HDR Tone-Mapping & Log-to-Rec.709 Camera LUT Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_HDR_TONE_MAP_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_HDR_TONE_MAP_PRESETS)).toBe(true);
    expect(VIDEO_HDR_TONE_MAP_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_HDR_TONE_MAP_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoHdrToneMapPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback for hostile / unknown keys
    expect(getVideoHdrToneMapPresetById('__proto__').id).toBe('aces-filmic-rolloff');
    expect(getVideoHdrToneMapPresetById('constructor').id).toBe('aces-filmic-rolloff');
    expect(getVideoHdrToneMapPresetById('toString').id).toBe('aces-filmic-rolloff');
    expect(getVideoHdrToneMapPresetById('unknown-lut').id).toBe('aces-filmic-rolloff');
    expect(getVideoHdrToneMapPresetById(null).id).toBe('aces-filmic-rolloff');
    expect(getVideoHdrToneMapPresetById(undefined).id).toBe('aces-filmic-rolloff');
  });

  it('sanitizes hostile numeric inputs (NaN, Infinity, out-of-range) and deeply freezes normalized configs', () => {
    const bypass = createBypassVideoHdrToneMapConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.mix).toBe(0);
    expect(summarizeVideoHdrToneMapConfig(bypass)).toBe('Bypass (no tone map)');

    const hostile = normalizeVideoHdrToneMapConfig({
      enabled: true,
      mode: 'evil-mode' as VideoHdrToneMapConfig['mode'],
      exposureEv: Number.NaN,
      highlightRolloff: Number.POSITIVE_INFINITY,
      shadowLift: -9999,
      saturation: 9999,
      peakWhiteNit: -500,
      mix: Number.NEGATIVE_INFINITY,
    });

    expect(Object.isFrozen(hostile)).toBe(true);
    expect(hostile.mode).toBe('aces-filmic-rolloff');
    expect(hostile.exposureEv).toBe(0);
    expect(hostile.highlightRolloff).toBe(0);
    expect(hostile.shadowLift).toBe(-50);
    expect(hostile.saturation).toBe(200);
    expect(hostile.peakWhiteNit).toBe(100);
    expect(hostile.mix).toBe(0);

    const clampedHigh = normalizeVideoHdrToneMapConfig({
      enabled: true,
      mode: 'reinhard-broadcast-hdr',
      exposureEv: 99,
      highlightRolloff: 500,
      shadowLift: 500,
      saturation: -10,
      peakWhiteNit: 99999,
      mix: 150,
    });
    expect(clampedHigh.exposureEv).toBe(3);
    expect(clampedHigh.highlightRolloff).toBe(100);
    expect(clampedHigh.shadowLift).toBe(50);
    expect(clampedHigh.saturation).toBe(0);
    expect(clampedHigh.peakWhiteNit).toBe(4000);
    expect(clampedHigh.mix).toBe(100);
  });

  it('guarantees exact bit-identical bypass identity, non-mutation, and verbatim alpha preservation', () => {
    const { rgba, width, height } = buildTestFrame();
    const snapshot = new Uint8ClampedArray(rgba);
    const bypass = createBypassVideoHdrToneMapConfig();

    const bypassedOut = applyVideoHdrToneMapToRgba(rgba, width, height, bypass);
    expect(bypassedOut).not.toBe(rgba);
    expect(Array.from(bypassedOut)).toEqual(Array.from(snapshot));
    expect(Array.from(rgba)).toEqual(Array.from(snapshot));

    // Mix 0 with enabled: true also produces bit-identical bypass
    const zeroMixOut = applyVideoHdrToneMapToRgba(rgba, width, height, {
      ...VIDEO_HDR_TONE_MAP_PRESETS[0].config,
      mix: 0,
    });
    expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));

    // Mismatched / zero dimensions return exact copy safely
    const mismatchOut = applyVideoHdrToneMapToRgba(rgba, 99, 99, VIDEO_HDR_TONE_MAP_PRESETS[0].config);
    expect(Array.from(mismatchOut)).toEqual(Array.from(snapshot));

    // Active presets preserve alpha verbatim and never mutate source
    for (const preset of VIDEO_HDR_TONE_MAP_PRESETS) {
      const processed = applyVideoHdrToneMapToRgba(rgba, width, height, preset.config);
      expect(processed).not.toBe(rgba);
      expect(Array.from(rgba)).toEqual(Array.from(snapshot));
      for (let i = 3; i < rgba.length; i += 4) {
        expect(processed[i]).toBe(rgba[i]);
      }
    }
  });

  it('demonstrates ACES/Reinhard highlight roll-off compression vs. S-Log3/Apple Log contrast expansion', () => {
    const acesCfg = getVideoHdrToneMapPresetById('aces-filmic-rolloff').config;
    const reinhardCfg = getVideoHdrToneMapPresetById('reinhard-broadcast-hdr').config;
    const slog3Cfg = getVideoHdrToneMapPresetById('sony-slog3-to-rec709').config;
    const appleLogCfg = getVideoHdrToneMapPresetById('apple-log-to-rec709').config;

    // Bright HDR linear signal (> 1.0) rolls off smoothly below 1.0 without hard clipping
    const acesBright = evaluateToneMapCurve(1.5, acesCfg);
    const reinhardBright = evaluateToneMapCurve(1.5, reinhardCfg);
    expect(acesBright).toBeGreaterThan(0.6);
    expect(acesBright).toBeLessThan(1.0);
    expect(reinhardBright).toBeGreaterThan(0.5);
    expect(reinhardBright).toBeLessThan(1.0);
    expect(evaluateToneMapCurve(Number.NaN, acesCfg)).toBe(0);

    // Log-to-Rec.709 expands contrast between a flat low-mid (0.28) and high-mid (0.68)
    const rawSpan = 0.68 - 0.28;
    const slogSpan = evaluateToneMapCurve(0.68, slog3Cfg) - evaluateToneMapCurve(0.28, slog3Cfg);
    const appleSpan =
      evaluateToneMapCurve(0.68, appleLogCfg) - evaluateToneMapCurve(0.28, appleLogCfg);
    expect(slogSpan).toBeGreaterThan(rawSpan);
    expect(appleSpan).toBeGreaterThan(rawSpan);

    // Headroom analysis returns deeply frozen deterministic metrics
    const { rgba } = buildTestFrame();
    const headroom = analyzeVideoHdrHeadroom(rgba);
    expect(Object.isFrozen(headroom)).toBe(true);
    expect(headroom.clippedHighlightPct).toBeGreaterThan(0);
    expect(headroom.crushedShadowPct).toBeGreaterThan(0);
    expect(headroom.meanLuma).toBeGreaterThan(0.2);
    expect(headroom.meanLuma).toBeLessThan(0.8);
    expect(headroom.peakLuma).toBeGreaterThan(0.95);

    const emptyHeadroom = analyzeVideoHdrHeadroom(new Uint8ClampedArray(0));
    expect(emptyHeadroom.meanLuma).toBe(0);
    expect(emptyHeadroom.peakLuma).toBe(0);

    // Summary formatting
    expect(summarizeVideoHdrToneMapConfig(acesCfg)).toBe(
      'ACES Filmic Roll-Off · +0.0 EV · Roll-off 75% · Sat 108% · 100% mix',
    );
    expect(summarizeVideoHdrToneMapConfig(slog3Cfg)).toContain('Sony S-Log3 → Rec.709');
  });

  it('renders 100% Astryx HDR Tone-Map & Log LUT panel in VideoScopesPanel preserving single role="status"', () => {
    const onHdrChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoHdrToneMapChange={onHdrChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-hdr-tone-map-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const hdrStatus = screen.getByTestId('video-hdr-tone-map-status');
    expect(hdrStatus.getAttribute('aria-live')).toBe('polite');
    expect(hdrStatus.textContent).toBe('Bypass (no tone map)');

    // Click preset button
    const slogBtn = screen.getByTestId('video-hdr-tone-map-preset-sony-slog3-to-rec709');
    fireEvent.click(slogBtn);
    expect(slogBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hdrStatus.textContent).toContain('Sony S-Log3 → Rec.709');
    expect(onHdrChange).toHaveBeenCalled();

    // Adjust slider
    const evSlider = screen.getByTestId('video-hdr-tone-map-exposure-slider');
    fireEvent.change(evSlider, { target: { value: '1.2' } });
    expect(hdrStatus.textContent).toContain('+1.2 EV');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-hdr-tone-map-reset'));
    expect(hdrStatus.textContent).toBe('Bypass (no tone map)');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-hdr-tone-map-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-hdr-tone-map-status')).toBeNull();
  });

  it('verifies upgraded VignetteTool & HueShiftTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const vignette = COLOR_FILTERS_CONFIGS.VignetteTool;
    const hueShift = COLOR_FILTERS_CONFIGS.HueShiftTool;

    expect(vignette.presets).toHaveLength(4);
    expect(Object.isFrozen(vignette.presets)).toBe(true);
    for (const preset of vignette.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    const ctx = {
      duration: 10,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };
    expect(vignette.getLiveStatus?.({ angle: 0.6, mode: 'forward', crf: 20 }, ctx)).toBe(
      'Darken Edges · Strength: 0.60 rad (Cinema Focus) · CRF 20',
    );
    expect(vignette.getLiveStatus?.({ angle: 0.5, mode: 'backward', crf: 22 }, ctx)).toBe(
      'Brighten Edges · Strength: 0.50 rad (Bright Halo) · CRF 22',
    );

    expect(hueShift.presets).toHaveLength(4);
    expect(Object.isFrozen(hueShift.presets)).toBe(true);
    for (const preset of hueShift.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(hueShift.getLiveStatus?.({ angle: -35, saturation: 1.1, crf: 19 }, ctx)).toBe(
      'Hue: -35° · Saturation: 110% (Cool Teal) · CRF 19',
    );
    expect(hueShift.getLiveStatus?.({ angle: 180, saturation: 1.0, crf: 22 }, ctx)).toBe(
      'Hue: +180° · Saturation: 100% (Color Invert) · CRF 22',
    );

    // Render standalone HueShiftTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave158',
      duration: 10,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={hueShift} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const cyberBtn = screen.getByRole('button', { name: 'Cyber Neon' });
    expect(cyberBtn).toBeInTheDocument();
    fireEvent.click(cyberBtn);
    expect(cyberBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'Hue: +120° · Saturation: 160% (Creative Shift)',
    );
  });
});

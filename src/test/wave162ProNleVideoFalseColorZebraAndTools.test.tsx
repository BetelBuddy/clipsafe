/**
 * Combined Wave 162 — Pro-NLE Phase 80: Lazy 100% Astryx VideoScopesPanel False-Color IRE,
 * Focus Peaking & Zebra Clipping Overlay UI + 2 Upgraded Standalone Video/Color Tools
 * (ThermalTool & EdgeDetectTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 162 — Pro-NLE Phase 80 False-Color/Zebra/Focus Peaking UI & Standalone Tool Upgrades', () => {
  it('renders 100% Astryx False-Color IRE & Focus Peaking panel in VideoScopesPanel preserving single role="status"', () => {
    const onFalseColorChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoFalseColorZebraChange={onFalseColorChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-false-color-zebra-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const overlayStatus = screen.getByTestId('video-false-color-zebra-status');
    expect(overlayStatus.getAttribute('aria-live')).toBe('polite');
    expect(overlayStatus.textContent).toBe('Bypass (no exposure overlay)');

    // Click Atomos IRE False-Color preset
    const atomosBtn = screen.getByTestId('video-false-color-zebra-preset-atomos-ire-false-color');
    fireEvent.click(atomosBtn);
    expect(atomosBtn.getAttribute('aria-pressed')).toBe('true');
    expect(overlayStatus.textContent).toContain('IRE False-Color');
    expect(overlayStatus.textContent).toContain('10-Zone Rec.709');
    expect(onFalseColorChange).toHaveBeenCalled();

    // Click Broadcast Zebra 95% preset
    const zebraBtn = screen.getByTestId('video-false-color-zebra-preset-broadcast-zebra-95');
    fireEvent.click(zebraBtn);
    expect(zebraBtn.getAttribute('aria-pressed')).toBe('true');
    expect(atomosBtn.getAttribute('aria-pressed')).toBe('false');
    expect(overlayStatus.textContent).toContain('Zebra Clipping');
    expect(overlayStatus.textContent).toContain('Zebra 95 IRE');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-false-color-zebra-ire-slider'), {
      target: { value: '88' },
    });
    expect(overlayStatus.textContent).toContain('Zebra 88 IRE');

    fireEvent.change(screen.getByTestId('video-false-color-shadow-clip-slider'), {
      target: { value: '10' },
    });
    expect(overlayStatus.textContent).toContain('Crush 10 IRE');

    fireEvent.change(screen.getByTestId('video-false-color-peaking-threshold-slider'), {
      target: { value: '42' },
    });
    expect(overlayStatus.textContent).toContain('Focus Peaking');
    expect(overlayStatus.textContent).toContain('Threshold 42%');

    fireEvent.change(screen.getByTestId('video-false-color-overlay-opacity-slider'), {
      target: { value: '65' },
    });
    expect(overlayStatus.textContent).toContain('Opacity 65%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-false-color-zebra-reset'));
    expect(overlayStatus.textContent).toBe('Bypass (no exposure overlay)');
    expect(zebraBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-false-color-zebra-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-false-color-zebra-status')).toBeNull();
  });

  it('verifies upgraded ThermalTool & EdgeDetectTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const thermal = COLOR_FILTERS_CONFIGS.ThermalTool;
    const edgeDetect = COLOR_FILTERS_CONFIGS.EdgeDetectTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(thermal.presets).toHaveLength(4);
    expect(Object.isFrozen(thermal.presets)).toBe(true);
    for (const preset of thermal.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(thermal.getLiveStatus?.({ preset: 'plasma', contrast: 1.55, crf: 20 }, ctx)).toBe(
      'Thermal · Plasma palette · 1.55× contrast (High Contrast) · CRF 20',
    );
    expect(thermal.getLiveStatus?.({ preset: 'viridis', contrast: 1.05, crf: 22 }, ctx)).toBe(
      'Thermal · Viridis palette · 1.05× contrast (Balanced Heat) · CRF 22',
    );

    expect(edgeDetect.presets).toHaveLength(4);
    expect(Object.isFrozen(edgeDetect.presets)).toBe(true);
    for (const preset of edgeDetect.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      edgeDetect.getLiveStatus?.({ mode: 'colormix', low: 0.08, high: 0.25, crf: 20 }, ctx),
    ).toBe('Edge Detect · Color Mix (Neon Glow) · Thresholds 0.08–0.25 (Balanced Outline) · CRF 20');
    expect(edgeDetect.getLiveStatus?.({ mode: 'canny', low: 0.06, high: 0.2, crf: 22 }, ctx)).toBe(
      'Edge Detect · Canny Clean · Thresholds 0.06–0.20 (Fine Detail) · CRF 22',
    );

    // Render standalone ThermalTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave162',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={thermal} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const magmaBtn = screen.getByRole('button', { name: 'Infrared Magma' });
    expect(magmaBtn).toBeInTheDocument();
    fireEvent.click(magmaBtn);
    expect(magmaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'Thermal · Magma palette · 1.35× contrast (Balanced Heat)',
    );
  });
});

/**
 * Combined Wave 164 — Pro-NLE Phase 82: Lazy 100% Astryx VideoScopesPanel 3-Way Color Wheels
 * & Contrast Pivot UI + 2 Upgraded Standalone Video/Color Tools (BlackWhiteTool & InvertTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 164 — Pro-NLE Phase 82 3-Way Color Wheels & Contrast Pivot UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx 3-Way Color Wheels & Contrast Pivot panel in VideoScopesPanel preserving single role="status"', () => {
    const onColorWheelsPivotChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoColorWheelsPivotChange={onColorWheelsPivotChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-color-wheels-pivot-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const gradeStatus = screen.getByTestId('video-color-wheels-pivot-status');
    expect(gradeStatus.getAttribute('aria-live')).toBe('polite');
    expect(gradeStatus.textContent).toBe('Bypass (no 3-way color wheels grade)');

    // Click Hollywood Teal & Orange preset
    const hollywoodBtn = screen.getByTestId(
      'video-color-wheels-pivot-preset-hollywood-teal-orange-wheels',
    );
    fireEvent.click(hollywoodBtn);
    expect(hollywoodBtn.getAttribute('aria-pressed')).toBe('true');
    expect(gradeStatus.textContent).toContain('Cinematic Pivot S-Curve');
    expect(gradeStatus.textContent).toContain('Contrast 1.18×');
    expect(gradeStatus.textContent).toContain('Pivot 0.44');
    expect(onColorWheelsPivotChange).toHaveBeenCalled();

    // Click Moody Cool Shadows preset
    const moodyBtn = screen.getByTestId(
      'video-color-wheels-pivot-preset-moody-cool-shadows',
    );
    fireEvent.click(moodyBtn);
    expect(moodyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hollywoodBtn.getAttribute('aria-pressed')).toBe('false');
    expect(gradeStatus.textContent).toContain('Log Tonal Wheels');
    expect(gradeStatus.textContent).toContain('Pivot 0.36');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-color-wheels-pivot-contrast-slider'), {
      target: { value: '1.36' },
    });
    expect(gradeStatus.textContent).toContain('Contrast 1.36×');

    fireEvent.change(screen.getByTestId('video-color-wheels-pivot-point-slider'), {
      target: { value: '0.52' },
    });
    expect(gradeStatus.textContent).toContain('Pivot 0.52');

    fireEvent.change(screen.getByTestId('video-color-wheels-pivot-saturation-slider'), {
      target: { value: '1.24' },
    });
    expect(gradeStatus.textContent).toContain('Sat 124%');

    fireEvent.change(screen.getByTestId('video-color-wheels-pivot-mix-slider'), {
      target: { value: '65' },
    });
    expect(gradeStatus.textContent).toContain('Mix 65%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-color-wheels-pivot-reset'));
    expect(gradeStatus.textContent).toBe('Bypass (no 3-way color wheels grade)');
    expect(moodyBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-color-wheels-pivot-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-color-wheels-pivot-status')).toBeNull();
  });

  it('verifies upgraded BlackWhiteTool & InvertTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const bw = COLOR_FILTERS_CONFIGS.BlackWhiteTool;
    const invert = COLOR_FILTERS_CONFIGS.InvertTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(bw.presets).toHaveLength(4);
    expect(Object.isFrozen(bw.presets)).toBe(true);
    for (const preset of bw.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      bw.getLiveStatus?.({ contrast: 1.55, brightness: -0.04, grain: 12, crf: 20 }, ctx),
    ).toBe('Monochrome (Noir High Contrast) · Contrast: 1.55× · Brightness: -0.04 · Grain: 12 · CRF 20');
    expect(
      bw.getLiveStatus?.({ contrast: 1.3, brightness: 0.02, grain: 18, crf: 22 }, ctx),
    ).toBe('Monochrome (Silver Halide) · Contrast: 1.30× · Brightness: +0.02 · Grain: 18 · CRF 22');

    expect(invert.presets).toHaveLength(4);
    expect(Object.isFrozen(invert.presets)).toBe(true);
    for (const preset of invert.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(invert.getLiveStatus?.({ mode: 'gray', contrast: 1.25, crf: 20 }, ctx)).toBe(
      'Grayscale Negative (X-Ray Monochrome) · Contrast: 1.25× · CRF 20',
    );
    expect(invert.getLiveStatus?.({ mode: 'all', contrast: 1.4, crf: 22 }, ctx)).toBe(
      'Full Color Negative (High-Contrast Negative) · Contrast: 1.40× · CRF 22',
    );

    // Render standalone BlackWhiteTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave164',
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
          <GenericFilterTool config={bw} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const silverBtn = screen.getByRole('button', { name: 'Silver Halide' });
    expect(silverBtn).toBeInTheDocument();
    fireEvent.click(silverBtn);
    expect(silverBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'Monochrome (Silver Halide) · Contrast: 1.30× · Brightness: +0.02 · Grain: 18',
    );
  });
});

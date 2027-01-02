/**
 * Combined Wave 184 — Pro-NLE Phase 102
 * Lazy 100% Astryx VideoScopesPanel Prism Dispersion & Anamorphic Lens Flare UI
 * + 2 Upgraded Standalone Tools (NightVisionTool & HalftoneTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 184 — Pro-NLE Phase 102 Prism Dispersion & Flare UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Prism Dispersion & Flare panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onPrismChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoPrismDispersionFlareChange: onPrismChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-prism-dispersion-flare-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Prism Dispersion & Flare panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-prism-dispersion-flare-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no prism dispersion or lens flare)');

    // Click Cinema Anamorphic Cyan preset
    const cyanBtn = screen.getByTestId(
      'video-prism-dispersion-flare-preset-cinema-anamorphic-cyan',
    );
    fireEvent.click(cyanBtn);
    expect(cyanBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Anamorphic Cyan Streak');
    expect(status.textContent).toContain('Streak 78%');
    expect(onPrismChange).toHaveBeenCalled();

    // Switch mode to Golden Caustic Bloom
    const goldenModeBtn = screen.getByTestId(
      'video-prism-dispersion-flare-mode-golden-caustic-bloom',
    );
    fireEvent.click(goldenModeBtn);
    expect(goldenModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Golden Caustic Bloom');

    // Click Dream Spectral Halo preset
    const haloBtn = screen.getByTestId('video-prism-dispersion-flare-preset-dream-spectral-halo');
    fireEvent.click(haloBtn);
    expect(haloBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cyanBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Rainbow Halo Ghost');
    expect(status.textContent).toContain('Caustic 84%');

    // Verify all 6 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-prism-dispersion-flare-dispersion-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-prism-dispersion-flare-threshold-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-prism-dispersion-flare-streak-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-prism-dispersion-flare-caustic-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-prism-dispersion-flare-angle-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-prism-dispersion-flare-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-prism-dispersion-flare-reset'));
    expect(status.textContent).toBe('Bypass (no prism dispersion or lens flare)');
    expect(haloBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-prism-dispersion-flare-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-prism-dispersion-flare-status')).toBeNull();
  });

  it('verifies upgraded NightVisionTool & HalftoneTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const nightVisionTool = COLOR_FILTERS_CONFIGS.NightVisionTool;
    const halftoneTool = COLOR_FILTERS_CONFIGS.HalftoneTool;
    const ctx = {
      duration: 24,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // NightVisionTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(nightVisionTool.presets).toHaveLength(4);
    expect(Object.isFrozen(nightVisionTool.presets)).toBe(true);
    for (const preset of nightVisionTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      nightVisionTool.getLiveStatus?.({ gain: 1.55, noise: 38, vignette: 0.95 }, ctx),
    ).toBe('Night Vision · 1.55× gain · 38 grain · 0.95 rad vignette (Heavy Grain NVG)');
    expect(
      nightVisionTool.getLiveStatus?.({ gain: 1.75, noise: 14, vignette: 0 }, ctx),
    ).toBe('Night Vision · 1.75× gain · 14 grain · No vignette (Full-Frame Bright)');

    // HalftoneTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(halftoneTool.presets).toHaveLength(4);
    expect(Object.isFrozen(halftoneTool.presets)).toBe(true);
    for (const preset of halftoneTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      halftoneTool.getLiveStatus?.({ dotSize: 4, contrast: 1.4, monochrome: true, crf: 20 }, ctx),
    ).toBe(
      'Halftone Print · 4px dots (Fine Print) · Contrast 1.4× · B&W Newspaper · Quality CRF 20',
    );
    expect(
      halftoneTool.getLiveStatus?.({ dotSize: 14, contrast: 2.3, monochrome: false, crf: 18 }, ctx),
    ).toBe(
      'Halftone Print · 14px dots (Bold Poster) · Contrast 2.3× · Color CMYK Screen · Quality CRF 18',
    );

    // Render standalone NightVisionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'night_recon.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave184',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'night_recon.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: nightVisionTool }),
        ),
      ),
    );
    const reconBtn = screen.getByRole('button', { name: 'Clean Recon' });
    expect(reconBtn).toBeInTheDocument();
    fireEvent.click(reconBtn);
    expect(reconBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Clean Recon');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('1.00× gain');
  });
});

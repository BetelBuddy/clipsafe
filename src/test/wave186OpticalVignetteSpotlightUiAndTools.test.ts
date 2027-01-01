/**
 * Combined Wave 186 — Pro-NLE Phase 104
 * Lazy 100% Astryx VideoScopesPanel Optical Vignette, Anamorphic Edge Softness & Center Spotlight UI
 * + 2 Upgraded Standalone Tools (CartoonTool & DitherTool).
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

describe('Wave 186 — Pro-NLE Phase 104 Optical Vignette & Spotlight UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Optical Vignette & Spotlight panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onOpticalChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoOpticalVignetteSpotlightChange: onOpticalChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-optical-vignette-spotlight-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Optical Vignette & Spotlight panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-optical-vignette-spotlight-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no optical vignette or spotlight)');

    // Click Anamorphic Cinema Frame preset
    const anamorphicBtn = screen.getByTestId(
      'video-optical-vignette-spotlight-preset-anamorphic-cinema-frame',
    );
    fireEvent.click(anamorphicBtn);
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Anamorphic Oval Falloff');
    expect(status.textContent).toContain('Vignette +58%');
    expect(onOpticalChange).toHaveBeenCalled();

    // Switch mode to Center Key Spotlight
    const spotlightModeBtn = screen.getByTestId(
      'video-optical-vignette-spotlight-mode-center-key-spotlight',
    );
    fireEvent.click(spotlightModeBtn);
    expect(spotlightModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Center Key Spotlight');

    // Click Soft Dream Edge preset
    const dreamBtn = screen.getByTestId('video-optical-vignette-spotlight-preset-soft-dream-edge');
    fireEvent.click(dreamBtn);
    expect(dreamBtn.getAttribute('aria-pressed')).toBe('true');
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Edge Soft Feather');
    expect(status.textContent).toContain('Soft 74%');

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-strength-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-midpoint-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-roundness-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-feather-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-softness-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-center-x-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-vignette-spotlight-center-y-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-vignette-spotlight-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-optical-vignette-spotlight-reset'));
    expect(status.textContent).toBe('Bypass (no optical vignette or spotlight)');
    expect(dreamBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-optical-vignette-spotlight-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-optical-vignette-spotlight-status')).toBeNull();
  });

  it('verifies upgraded CartoonTool & DitherTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const cartoonTool = COLOR_FILTERS_CONFIGS.CartoonTool;
    const ditherTool = COLOR_FILTERS_CONFIGS.DitherTool;
    const ctx = {
      duration: 24,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // CartoonTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(cartoonTool.presets).toHaveLength(4);
    expect(Object.isFrozen(cartoonTool.presets)).toBe(true);
    for (const preset of cartoonTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(cartoonTool.getLiveStatus?.({ levels: 3, smooth: 4, saturation: 1.9 }, ctx)).toBe(
      'Cartoon · 3 color levels · smooth 4 · 1.90× vibrance (Bold Cel)',
    );
    expect(cartoonTool.getLiveStatus?.({ levels: 9, smooth: 2, saturation: 1.05 }, ctx)).toBe(
      'Cartoon · 9 color levels · smooth 2 · 1.05× vibrance (Subtle Stylized)',
    );

    // DitherTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(ditherTool.presets).toHaveLength(4);
    expect(Object.isFrozen(ditherTool.presets)).toBe(true);
    for (const preset of ditherTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      ditherTool.getLiveStatus?.({ levels: 2, grain: 36, pixelScale: 3, crf: 18 }, ctx),
    ).toBe('Retro Dither · 2 levels (1-Bit Lo-Fi) · Grain 36 · 3× pixel scale · Quality CRF 18');
    expect(
      ditherTool.getLiveStatus?.({ levels: 8, grain: 10, pixelScale: 1, crf: 20 }, ctx),
    ).toBe(
      'Retro Dither · 8 levels (Fine Ordered Dither) · Grain 10 · 1× pixel scale · Quality CRF 20',
    );

    // Render standalone CartoonTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'cel_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave186',
      duration: 24,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'cel_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: cartoonTool }),
        ),
      ),
    );
    const popArtBtn = screen.getByRole('button', { name: 'Bold Pop Art' });
    expect(popArtBtn).toBeInTheDocument();
    fireEvent.click(popArtBtn);
    expect(popArtBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Bold Cel');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('1.90× vibrance');
  });
});

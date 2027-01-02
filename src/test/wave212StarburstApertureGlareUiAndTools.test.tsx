/**
 * Combined Wave 212 — Pro-NLE Phase 130
 * Lazy 100% Astryx VideoScopesPanel Cinema Starburst Diffraction & Specular Aperture Glare UI
 * + 2 Upgraded Standalone Scope Tools (RgbParadeTool & VectorscopeTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 212 — Pro-NLE Phase 130 Starburst Aperture Glare UI + Standalone Scope Tool Upgrades', () => {
  it('renders 100% Astryx Cinema Starburst & Aperture Glare panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onStarburstChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoStarburstApertureGlareChange: onStarburstChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-starburst-aperture-glare-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-starburst-aperture-glare-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (starburst glare off)');

    // Click Cinema 6-Point Gold preset
    const goldBtn = screen.getByTestId(
      'video-starburst-aperture-glare-preset-cinema-6-point-gold',
    );
    fireEvent.click(goldBtn);
    expect(goldBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Cinema 6-Point Star · 6-Blade · Int 68% · Ray 26px · Mix 86%',
    );
    expect(onStarburstChange).toHaveBeenCalled();

    // Switch operating mode to Anamorphic Cross 4
    const anamorphicModeBtn = screen.getByTestId(
      'video-starburst-aperture-glare-mode-anamorphic-cross-4',
    );
    fireEvent.click(anamorphicModeBtn);
    expect(anamorphicModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(goldBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Anamorphic Cross 4');

    // Switch blade count to 8-Blade
    const blades8Btn = screen.getByTestId('video-starburst-aperture-glare-blades-8');
    fireEvent.click(blades8Btn);
    expect(blades8Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('8-Blade');

    // Click Prism Rainbow Sparkle preset
    const prismBtn = screen.getByTestId(
      'video-starburst-aperture-glare-preset-prism-rainbow-sparkle',
    );
    fireEvent.click(prismBtn);
    expect(prismBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Prism Rainbow Diffraction · 6-Blade · Int 84% · Ray 34px · Mix 92%',
    );

    // Verify all 7 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-starburst-aperture-glare-threshold-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-intensity-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-raylength-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-rotation-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-chromatic-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-warmth-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-starburst-aperture-glare-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-starburst-aperture-glare-reset'));
    expect(status.textContent).toBe('Bypass (starburst glare off)');
    expect(prismBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-starburst-aperture-glare-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-starburst-aperture-glare-status')).toBeNull();
  });

  it('verifies upgraded RgbParadeTool & VectorscopeTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const rgbParadeTool = PRO_COLOR_CONFIGS.RgbParadeTool;
    const vectorscopeTool = PRO_COLOR_CONFIGS.VectorscopeTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // RgbParadeTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(rgbParadeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(rgbParadeTool.presets)).toBe(true);
    for (const preset of rgbParadeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
    }
    expect(
      rgbParadeTool.getLiveStatus?.({ layout: 'overlay', opacity: '540x300', crf: 19 }, ctx),
    ).toBe('RGB Parade Scope · PiP Overlay · Large (540×300) · Quality CRF 19');
    expect(
      rgbParadeTool.getLiveStatus?.({ layout: 'fullscreen', opacity: '540x300', crf: 18 }, ctx),
    ).toBe('RGB Parade Scope · Full-Screen RGB Parade · Full Frame · Quality CRF 18');

    // VectorscopeTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(vectorscopeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(vectorscopeTool.presets)).toBe(true);
    for (const preset of vectorscopeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
    }
    expect(
      vectorscopeTool.getLiveStatus?.({ mode: 'color3', layout: 'overlay', crf: 22 }, ctx),
    ).toBe('Vectorscope · Color 3 (Vivid) · Corner Overlay (260×260) · Quality CRF 22');
    expect(
      vectorscopeTool.getLiveStatus?.({ mode: 'gray', layout: 'fullscreen', crf: 19 }, ctx),
    ).toBe('Vectorscope · Grayscale Trace · Full-Screen (512×512) · Quality CRF 19');

    // Render standalone RgbParadeTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'rgb_parade_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave212',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'rgb_parade_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: rgbParadeTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'PiP Large (540×300)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'RGB Parade Scope · PiP Overlay · Large (540×300) · Quality CRF 19',
    );
  });
});

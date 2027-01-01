/**
 * Combined Wave 200 — Pro-NLE Phase 118
 * Lazy 100% Astryx VideoScopesPanel Anamorphic Streak Flare, Edge Chromatic Dispersion & Oval Bokeh UI
 * + 2 Upgraded Standalone Tools (UppercaseCaptionsTool & MultiLineCaptionsTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 200 — Pro-NLE Phase 118 Anamorphic Optics UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Anamorphic Optics panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onAnamorphicChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoAnamorphicOpticsChange: onAnamorphicChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-anamorphic-optics-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-anamorphic-optics-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (spherical lens)');

    // Click Panavision Blue Streak preset
    const panavisionBtn = screen.getByTestId(
      'video-anamorphic-optics-preset-panavision-blue-streak',
    );
    fireEvent.click(panavisionBtn);
    expect(panavisionBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Blue Streak Flare');
    expect(status.textContent).toContain('Streak 74%');
    expect(status.textContent).toContain('2.00x');
    expect(status.textContent).toContain('Mix 100%');
    expect(onAnamorphicChange).toHaveBeenCalled();

    // Switch mode to Amber Vintage Flare
    const amberModeBtn = screen.getByTestId('video-anamorphic-optics-mode-amber-vintage-flare');
    fireEvent.click(amberModeBtn);
    expect(amberModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(panavisionBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Amber Vintage Flare');

    // Click Cinema Edge Prism preset
    const prismBtn = screen.getByTestId('video-anamorphic-optics-preset-cinema-edge-prism');
    fireEvent.click(prismBtn);
    expect(prismBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Edge Chromatic Fringe');
    expect(status.textContent).toContain('Shift 7.5px');
    expect(status.textContent).toContain('Mix 90%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-anamorphic-optics-streak-intensity-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-streak-threshold-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-streak-length-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-oval-bokeh-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-chromatic-shift-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-squeeze-ratio-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anamorphic-optics-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-anamorphic-optics-reset'));
    expect(status.textContent).toBe('Bypass (spherical lens)');
    expect(prismBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-anamorphic-optics-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-anamorphic-optics-status')).toBeNull();
  });

  it('verifies upgraded UppercaseCaptionsTool & MultiLineCaptionsTool have 4 deeply frozen presets with descriptions and module-level ReadonlyMap telemetry', () => {
    const uppercaseTool = TEXT_CAPTIONS_CONFIGS.UppercaseCaptionsTool;
    const multiLineTool = TEXT_CAPTIONS_CONFIGS.MultiLineCaptionsTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // UppercaseCaptionsTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(uppercaseTool.presets).toHaveLength(4);
    expect(Object.isFrozen(uppercaseTool.presets)).toBe(true);
    for (const preset of uppercaseTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      uppercaseTool.getLiveStatus?.(
        { size: 64, position: 'center', color: '#facc15', borderw: 5, crf: 18 },
        ctx,
      ),
    ).toBe('ALL-CAPS (Impact) · 64px · Center · #facc15 · 5px outline · CRF 18');

    // MultiLineCaptionsTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(multiLineTool.presets).toHaveLength(4);
    expect(Object.isFrozen(multiLineTool.presets)).toBe(true);
    for (const preset of multiLineTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      multiLineTool.getLiveStatus?.(
        {
          line1: 'First line',
          line2: 'Second line',
          line3: 'Third line',
          size: 44,
          spacing: 26,
          color: '#e2e8f0',
          crf: 19,
        },
        ctx,
      ),
    ).toBe('3 lines · 44px · 26px spacing (Airy) · CRF 19');

    // Render standalone UppercaseCaptionsTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'uppercase_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave200',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'uppercase_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: uppercaseTool }),
        ),
      ),
    );
    const hookBtn = screen.getByRole('button', { name: 'Hormozi Yellow Hook' });
    expect(hookBtn).toBeInTheDocument();
    fireEvent.click(hookBtn);
    expect(hookBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'ALL-CAPS (Impact) · 64px · Center · #facc15 · 5px outline · CRF 18',
    );
  });
});

/**
 * Combined Wave 190 — Pro-NLE Phase 108
 * Lazy 100% Astryx VideoScopesPanel Anamorphic Lens Breathing, Focus Rack Blur & Iris Bokeh UI
 * + 2 Upgraded Standalone Tools (BoomerangTool & KenBurnsTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 190 — Pro-NLE Phase 108 Anamorphic Lens Breathing & Iris Bokeh UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Anamorphic Lens Breathing & Iris Bokeh panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onLensBreathingChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoLensBreathingBokehChange: onLensBreathingChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-lens-breathing-bokeh-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-lens-breathing-bokeh-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (locked prime lens)');

    // Click Cinema Focus Rack preset
    const focusRackBtn = screen.getByTestId(
      'video-lens-breathing-bokeh-preset-cinema-focus-rack',
    );
    fireEvent.click(focusRackBtn);
    expect(focusRackBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Focus Rack Pull');
    expect(status.textContent).toContain('Pull 68%');
    expect(onLensBreathingChange).toHaveBeenCalled();

    // Switch mode to Portrait Iris Falloff
    const portraitModeBtn = screen.getByTestId(
      'video-lens-breathing-bokeh-mode-portrait-iris-falloff',
    );
    fireEvent.click(portraitModeBtn);
    expect(portraitModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Portrait Iris Falloff');

    // Click Anamorphic Oval Iris preset
    const anamorphicBtn = screen.getByTestId(
      'video-lens-breathing-bokeh-preset-anamorphic-oval-iris',
    );
    fireEvent.click(anamorphicBtn);
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(focusRackBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Anamorphic Oval Bokeh');
    expect(status.textContent).toContain('1.85× Oval');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-focus-pull-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-blur-radius-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-breathing-zoom-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-anamorphic-ratio-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-highlight-boost-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-lens-breathing-bokeh-focus-center-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-lens-breathing-bokeh-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-lens-breathing-bokeh-reset'));
    expect(status.textContent).toBe('Bypass (locked prime lens)');
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-lens-breathing-bokeh-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-lens-breathing-bokeh-status')).toBeNull();
  });

  it('verifies upgraded BoomerangTool & KenBurnsTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const boomerangTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.BoomerangTool;
    const kenBurnsTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.KenBurnsTool;
    const ctx = {
      duration: 3.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // BoomerangTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(boomerangTool.presets).toHaveLength(4);
    expect(Object.isFrozen(boomerangTool.presets)).toBe(true);
    for (const preset of boomerangTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(boomerangTool.getLiveStatus?.({ loops: 2, speed: 0.75 }, ctx)).toBe(
      'Boomerang: 2 cycles (4 passes) · 0.75× speed (Dreamy Slow-Mo) · Est. 16.0s output',
    );
    expect(boomerangTool.getLiveStatus?.({ loops: 1, speed: 1 }, ctx)).toBe(
      'Boomerang: 1 cycle (2 passes) · 1.00× speed (Natural Flow) · Est. 6.0s output',
    );

    // KenBurnsTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(kenBurnsTool.presets).toHaveLength(4);
    expect(Object.isFrozen(kenBurnsTool.presets)).toBe(true);
    for (const preset of kenBurnsTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      kenBurnsTool.getLiveStatus?.(
        { direction: 'pan-right', zoomAmount: 1.2, resolution: '1080x1920' },
        ctx,
      ),
    ).toBe('Ken Burns: Pan Left → Right · Zoom 1.20× · Output 1080×1920 Vertical 9:16 @ 30fps');
    expect(
      kenBurnsTool.getLiveStatus?.(
        { direction: 'zoom-out', zoomAmount: 1.35, resolution: '1920x1080' },
        ctx,
      ),
    ).toBe('Ken Burns: Slow Zoom Out · Zoom 1.35× · Output 1920×1080 Full HD @ 30fps');

    // Render standalone KenBurnsTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'kenburns_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave190',
      duration: 6.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'kenburns_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: kenBurnsTool }),
        ),
      ),
    );
    const zoomOutBtn = screen.getByRole('button', { name: 'Cinematic Zoom Out' });
    expect(zoomOutBtn).toBeInTheDocument();
    fireEvent.click(zoomOutBtn);
    expect(zoomOutBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Slow Zoom Out');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('1920×1080 Full HD');
  });
});

/**
 * Combined Wave 192 — Pro-NLE Phase 110
 * Lazy 100% Astryx VideoScopesPanel Film Halation, Infrared Wood Effect & Emulsion Glow UI
 * + 2 Upgraded Standalone Tools (ImageOverlayTool & CountdownTimerTool).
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

describe('Wave 192 — Pro-NLE Phase 110 Infrared Wood & Emulsion Halation UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Infrared Wood & Emulsion Halation panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onInfraredChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoInfraredEmulsionGlowChange: onInfraredChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-infrared-emulsion-glow-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-infrared-emulsion-glow-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (natural emulsion)');

    // Click Kodak Aerochrome IR preset
    const aerochromeBtn = screen.getByTestId(
      'video-infrared-emulsion-glow-preset-kodak-aerochrome-ir',
    );
    fireEvent.click(aerochromeBtn);
    expect(aerochromeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Aerochrome IR');
    expect(status.textContent).toContain('Foliage IR 82%');
    expect(onInfraredChange).toHaveBeenCalled();

    // Switch mode to 720nm B&W Wood
    const woodModeBtn = screen.getByTestId(
      'video-infrared-emulsion-glow-mode-bw-ir-720nm-wood',
    );
    fireEvent.click(woodModeBtn);
    expect(woodModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('720nm B&W Wood');

    // Click Cinema Red Halation preset
    const halationBtn = screen.getByTestId(
      'video-infrared-emulsion-glow-preset-cinema-red-halation',
    );
    fireEvent.click(halationBtn);
    expect(halationBtn.getAttribute('aria-pressed')).toBe('true');
    expect(aerochromeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Red Emulsion Halation');
    expect(status.textContent).toContain('Halo 78%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-foliage-ir-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-sky-darken-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-halation-intensity-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-halation-radius-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-highlight-threshold-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-emulsion-glow-warmth-shift-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-infrared-emulsion-glow-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-infrared-emulsion-glow-reset'));
    expect(status.textContent).toBe('Bypass (natural emulsion)');
    expect(halationBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-infrared-emulsion-glow-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-infrared-emulsion-glow-status')).toBeNull();
  });

  it('verifies upgraded ImageOverlayTool & CountdownTimerTool have 4 deeply frozen presets with descriptions and module-level ReadonlyMap telemetry', () => {
    const imageOverlayTool = TEXT_CAPTIONS_CONFIGS.ImageOverlayTool;
    const countdownTimerTool = TEXT_CAPTIONS_CONFIGS.CountdownTimerTool;
    const ctx = {
      duration: 15.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // ImageOverlayTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(imageOverlayTool.presets).toHaveLength(4);
    expect(Object.isFrozen(imageOverlayTool.presets)).toBe(true);
    for (const preset of imageOverlayTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      imageOverlayTool.getLiveStatus?.(
        { position: 'center', width: 420, opacity: 0.35, margin: 0, crf: 22 },
        ctx,
      ),
    ).toBe('Center · 420px wide · 35% opacity · 0px margin · CRF 22');

    // CountdownTimerTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(countdownTimerTool.presets).toHaveLength(4);
    expect(Object.isFrozen(countdownTimerTool.presets)).toBe(true);
    for (const preset of countdownTimerTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      countdownTimerTool.getLiveStatus?.(
        { start: 30, fontSize: 72, position: 'top-right', boxOpacity: 0.65, crf: 20 },
        ctx,
      ),
    ).toBe('30s countdown · Top-Right · 72px · Box 65% · CRF 20');

    // Render standalone CountdownTimerTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'countdown_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave192',
      duration: 15.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'countdown_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: countdownTimerTool }),
        ),
      ),
    );
    const workoutBtn = screen.getByRole('button', { name: '30s Workout Interval' });
    expect(workoutBtn).toBeInTheDocument();
    fireEvent.click(workoutBtn);
    expect(workoutBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('30s countdown');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Top-Right');
  });
});

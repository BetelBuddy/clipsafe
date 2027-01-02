/**
 * Combined Wave 214 — Pro-NLE Phase 132
 * Lazy 100% Astryx VideoScopesPanel Optical Heat-Haze Shimmer & Mirage Refraction UI
 * + 2 Upgraded Standalone Color Tools (LogToRec709Tool & WhiteBalanceAutoTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 214 — Pro-NLE Phase 132 Optical Heat-Haze Refraction UI + Standalone Color Tool Upgrades', () => {
  it('renders lazy 100% Astryx Optical Heat-Haze & Mirage Refraction panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onHeatHazeChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoHeatHazeRefractionChange: onHeatHazeChange,
        }),
      ),
    );

    const panel = await waitFor(() => screen.getByTestId('video-heat-haze-refraction-panel'));
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-heat-haze-refraction-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-heat-haze-refraction-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (heat-haze refraction off)');

    // Click Sahara Horizon Mirage preset
    const saharaBtn = screen.getByTestId(
      'video-heat-haze-refraction-preset-sahara-horizon-mirage',
    );
    fireEvent.click(saharaBtn);
    expect(saharaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Desert Horizon Mirage · Disp 8.5px · Freq 3.4 · Turb 48% · Mix 86%',
    );
    expect(onHeatHazeChange).toHaveBeenCalled();

    // Switch operating mode to Jet Exhaust Plume
    const jetModeBtn = screen.getByTestId(
      'video-heat-haze-refraction-mode-jet-exhaust-plume',
    );
    fireEvent.click(jetModeBtn);
    expect(jetModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(saharaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Jet Exhaust Plume');

    // Click Lava Convection Wave preset
    const lavaBtn = screen.getByTestId(
      'video-heat-haze-refraction-preset-lava-convection-wave',
    );
    fireEvent.click(lavaBtn);
    expect(lavaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Volcanic Thermal Ripple · Disp 17.5px · Freq 5.6 · Turb 90% · Mix 94%',
    );

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-heat-haze-refraction-displacement-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-frequency-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-turbulence-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-horizon-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-chromatic-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-blur-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-phase-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-heat-haze-refraction-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-heat-haze-refraction-reset'));
    expect(status.textContent).toBe('Bypass (heat-haze refraction off)');
    expect(lavaBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-heat-haze-refraction-status')).toBeNull();
  });

  it('verifies upgraded LogToRec709Tool & WhiteBalanceAutoTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const logTool = PRO_COLOR_CONFIGS.LogToRec709Tool;
    const wbTool = PRO_COLOR_CONFIGS.WhiteBalanceAutoTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // LogToRec709Tool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(logTool.presets).toHaveLength(4);
    expect(Object.isFrozen(logTool.presets)).toBe(true);
    for (const preset of logTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
    }
    expect(
      logTool.getLiveStatus?.(
        { profile: 'slog3', contrast: 1.38, saturation: 1.4, gamma: 0.88, crf: 19 },
        ctx,
      ),
    ).toBe('Log to Rec.709 · Sony S-Log3 · Contrast 1.38 · Sat 1.4 · Gamma 0.88 · Quality CRF 19');
    expect(
      logTool.getLiveStatus?.(
        { profile: 'dlog', contrast: 1.35, saturation: 1.45, gamma: 0.9, crf: 19 },
        ctx,
      ),
    ).toBe('Log to Rec.709 · DJI D-Log · Contrast 1.35 · Sat 1.45 · Gamma 0.9 · Quality CRF 19');

    // WhiteBalanceAutoTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(wbTool.presets).toHaveLength(4);
    expect(Object.isFrozen(wbTool.presets)).toBe(true);
    for (const preset of wbTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
    }
    expect(
      wbTool.getLiveStatus?.({ warmth: -0.18, tint: 0, autoBalance: false, crf: 20 }, ctx),
    ).toBe(
      'White Balance · Cool Tungsten Fix (Temp -0.18, Tint +0.00) · Manual Cast Fix · Quality CRF 20',
    );
    expect(
      wbTool.getLiveStatus?.({ warmth: 0, tint: 0, autoBalance: true, crf: 18 }, ctx),
    ).toBe(
      'White Balance · Neutral Temp (Temp +0.00, Tint +0.00) · Auto Gray-World On · Quality CRF 18',
    );

    // Render standalone LogToRec709Tool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'slog3_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave214',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'slog3_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: logTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'V-Log Cinema' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Log to Rec.709 · Panasonic V-Log · Contrast 1.32 · Sat 1.36 · Gamma 0.9 · Quality CRF 18',
    );
  });
});

/**
 * Combined Wave 208 — Pro-NLE Phase 126
 * Lazy 100% Astryx VideoScopesPanel Day-for-Night Moonlight & Practical Highlight UI
 * + 2 Upgraded Standalone Transition Tools (ClockWipeTransitionTool & IrisInTransitionTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 208 — Pro-NLE Phase 126 Day-for-Night Moonlight UI + Standalone Transition Tool Upgrades', () => {
  it('renders 100% Astryx Day-for-Night Moonlight panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onDayForNightChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoDayForNightChange: onDayForNightChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-day-for-night-moonlight-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-day-for-night-moonlight-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (daylight untouched)');

    // Click Moonlight Cinema preset
    const moonlightBtn = screen.getByTestId(
      'video-day-for-night-moonlight-preset-moonlight-cinema',
    );
    fireEvent.click(moonlightBtn);
    expect(moonlightBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Moonlight Cinema');
    expect(status.textContent).toContain('-2.1 EV');
    expect(status.textContent).toContain('Tint 68%');
    expect(status.textContent).toContain('Mix 94%');
    expect(onDayForNightChange).toHaveBeenCalled();

    // Switch mode to Arctic Twilight Blue
    const arcticModeBtn = screen.getByTestId(
      'video-day-for-night-moonlight-mode-arctic-twilight-blue',
    );
    fireEvent.click(arcticModeBtn);
    expect(arcticModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(moonlightBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Arctic Twilight Blue');

    // Click Noir Sodium Street preset
    const noirBtn = screen.getByTestId(
      'video-day-for-night-moonlight-preset-noir-sodium-street',
    );
    fireEvent.click(noirBtn);
    expect(noirBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Noir Sodium Street');
    expect(status.textContent).toContain('-2.5 EV');
    expect(status.textContent).toContain('Practical 86%');
    expect(status.textContent).toContain('Mix 96%');

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-day-for-night-moonlight-exposure-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-day-for-night-moonlight-tint-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-day-for-night-moonlight-sky-darken-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-day-for-night-moonlight-shadow-crush-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-day-for-night-moonlight-practical-warmth-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-day-for-night-moonlight-desaturation-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-day-for-night-moonlight-contrast-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-day-for-night-moonlight-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-day-for-night-moonlight-reset'));
    expect(status.textContent).toBe('Bypass (daylight untouched)');
    expect(noirBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-day-for-night-moonlight-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-day-for-night-moonlight-status')).toBeNull();
  });

  it('verifies upgraded ClockWipeTransitionTool & IrisInTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const clockWipeTool = TRANSITIONS_CONFIGS.ClockWipeTransitionTool;
    const irisInTool = TRANSITIONS_CONFIGS.IrisInTransitionTool;
    const singleCtx = {
      duration: 18.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };
    const twoClipCtx = {
      ...singleCtx,
      extraVideoCount: 1,
      extraVideoNames: ['extra_0.mp4'],
    };

    // ClockWipeTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(clockWipeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(clockWipeTool.presets)).toBe(true);
    for (const preset of clockWipeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      clockWipeTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe(
      'Clock Wipe · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
    expect(
      clockWipeTool.getLiveStatus?.(
        { duration: 2.0, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe(
      'Clock Wipe · 2-Clip xfade · 2.0s (Cinematic) · 1080p Full HD (1920×1080) · #09090b · CRF 18',
    );

    // IrisInTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(irisInTool.presets).toHaveLength(4);
    expect(Object.isFrozen(irisInTool.presets)).toBe(true);
    for (const preset of irisInTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      irisInTool.getLiveStatus?.(
        { duration: 1.0, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe(
      'Iris In · 2-Clip xfade · 1.0s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19',
    );
    expect(
      irisInTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe(
      'Iris In · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20',
    );

    // Render standalone ClockWipeTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'clock_wipe_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave208',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'clock_wipe_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: clockWipeTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Chrono Sweep (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Clock Wipe · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

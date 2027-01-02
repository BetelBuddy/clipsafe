/**
 * Combined Wave 204 — Pro-NLE Phase 122
 * Lazy 100% Astryx VideoScopesPanel 3-Strip Technicolor Dye-Transfer, Print Halation & Cineon Shoulder UI
 * + 2 Upgraded Standalone Tools (SlideLeftTransitionTool & SlideRightTransitionTool).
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

describe('Wave 204 — Pro-NLE Phase 122 Technicolor/Halation UI + Standalone Transition Tool Upgrades', () => {
  it('renders 100% Astryx Technicolor & Print Halation panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onTechnicolorChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoTechnicolorDyeTransferChange: onTechnicolorChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-technicolor-dye-transfer-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-technicolor-dye-transfer-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (linear print)');

    // Click 2383 Print Halation preset
    const printBtn = screen.getByTestId(
      'video-technicolor-dye-transfer-preset-2383-print-halation',
    );
    fireEvent.click(printBtn);
    expect(printBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('2383 Print Halation');
    expect(status.textContent).toContain('Dye C32/M24/Y28');
    expect(status.textContent).toContain('Gamma 1.12');
    expect(status.textContent).toContain('Halation 46% (6px)');
    expect(status.textContent).toContain('Mix 94%');
    expect(onTechnicolorChange).toHaveBeenCalled();

    // Switch mode to 3-Strip Technicolor IB
    const techModeBtn = screen.getByTestId(
      'video-technicolor-dye-transfer-mode-3-strip-technicolor-ib',
    );
    fireEvent.click(techModeBtn);
    expect(techModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(printBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('3-Strip Technicolor IB');

    // Click Bleach Bypass Noir preset
    const noirBtn = screen.getByTestId('video-technicolor-dye-transfer-preset-bleach-bypass-noir');
    fireEvent.click(noirBtn);
    expect(noirBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Bleach Bypass Noir');
    expect(status.textContent).toContain('Gamma 1.32');
    expect(status.textContent).toContain('Mix 96%');

    // Verify all 9 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-technicolor-dye-transfer-cyan-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-technicolor-dye-transfer-magenta-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-technicolor-dye-transfer-yellow-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-technicolor-dye-transfer-silver-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-technicolor-dye-transfer-gamma-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-technicolor-dye-transfer-shoulder-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-technicolor-dye-transfer-halation-intensity-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-technicolor-dye-transfer-halation-radius-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-technicolor-dye-transfer-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-technicolor-dye-transfer-reset'));
    expect(status.textContent).toBe('Bypass (linear print)');
    expect(noirBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-technicolor-dye-transfer-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-technicolor-dye-transfer-status')).toBeNull();
  });

  it('verifies upgraded SlideLeftTransitionTool & SlideRightTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const slideLeftTool = TRANSITIONS_CONFIGS.SlideLeftTransitionTool;
    const slideRightTool = TRANSITIONS_CONFIGS.SlideRightTransitionTool;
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

    // SlideLeftTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(slideLeftTool.presets).toHaveLength(4);
    expect(Object.isFrozen(slideLeftTool.presets)).toBe(true);
    for (const preset of slideLeftTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      slideLeftTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe(
      'Slide Left · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
    expect(
      slideLeftTool.getLiveStatus?.(
        { duration: 1.8, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe(
      'Slide Left · 2-Clip xfade · 1.8s (Cinematic) · 1080p Full HD (1920×1080) · #09090b · CRF 18',
    );

    // SlideRightTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(slideRightTool.presets).toHaveLength(4);
    expect(Object.isFrozen(slideRightTool.presets)).toBe(true);
    for (const preset of slideRightTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      slideRightTool.getLiveStatus?.(
        { duration: 0.9, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe(
      'Slide Right · 2-Clip xfade · 0.9s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19',
    );
    expect(
      slideRightTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe(
      'Slide Right · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20',
    );

    // Render standalone SlideLeftTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'slide_left_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave204',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'slide_left_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: slideLeftTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy News Slide (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Slide Left · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

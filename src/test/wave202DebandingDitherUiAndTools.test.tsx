/**
 * Combined Wave 202 — Pro-NLE Phase 120
 * Lazy 100% Astryx VideoScopesPanel 10-Bit Gradient Debanding, Blue-Noise Dither & 4:2:0 Chroma Edge Repair UI
 * + 2 Upgraded Standalone Tools (FadeBlackTransitionTool & FadeWhiteTransitionTool).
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

describe('Wave 202 — Pro-NLE Phase 120 Debanding/Dither UI + Standalone Transition Tool Upgrades', () => {
  it('renders 100% Astryx Debanding & Dither panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onDebandChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoDebandingDitherChange: onDebandChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-debanding-dither-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-debanding-dither-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (native 8-bit)');

    // Click Sky Gradient Smooth preset
    const skyBtn = screen.getByTestId('video-debanding-dither-preset-sky-gradient-smooth');
    fireEvent.click(skyBtn);
    expect(skyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Sky Gradient Deband');
    expect(status.textContent).toContain('Thr 22');
    expect(status.textContent).toContain('Rad 18px');
    expect(status.textContent).toContain('Dither 32%');
    expect(status.textContent).toContain('Mix 100%');
    expect(onDebandChange).toHaveBeenCalled();

    // Switch mode to 4:2:0 Chroma Upsample
    const chromaModeBtn = screen.getByTestId('video-debanding-dither-mode-chroma-420-upsample');
    fireEvent.click(chromaModeBtn);
    expect(chromaModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(skyBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('4:2:0 Chroma Upsample');

    // Click Cinema 10-Bit Master Dither preset
    const cinemaBtn = screen.getByTestId('video-debanding-dither-preset-cinema-10bit-dither');
    fireEvent.click(cinemaBtn);
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Master 10-Bit Dither');
    expect(status.textContent).toContain('Dither 58%');
    expect(status.textContent).toContain('Mix 96%');

    // Verify all 6 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-debanding-dither-threshold-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-debanding-dither-radius-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-debanding-dither-detail-protect-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-debanding-dither-dither-strength-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-debanding-dither-chroma-repair-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-debanding-dither-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-debanding-dither-reset'));
    expect(status.textContent).toBe('Bypass (native 8-bit)');
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-debanding-dither-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-debanding-dither-status')).toBeNull();
  });

  it('verifies upgraded FadeBlackTransitionTool & FadeWhiteTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const fadeBlackTool = TRANSITIONS_CONFIGS.FadeBlackTransitionTool;
    const fadeWhiteTool = TRANSITIONS_CONFIGS.FadeWhiteTransitionTool;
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

    // FadeBlackTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(fadeBlackTool.presets).toHaveLength(4);
    expect(Object.isFrozen(fadeBlackTool.presets)).toBe(true);
    for (const preset of fadeBlackTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      fadeBlackTool.getLiveStatus?.(
        { duration: 0.5, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        singleCtx,
      ),
    ).toBe('Fade Black · Single-Clip Intro · 0.5s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 19');
    expect(
      fadeBlackTool.getLiveStatus?.(
        { duration: 2.2, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Fade Black · 2-Clip xfade · 2.2s (Cinematic) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    // FadeWhiteTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(fadeWhiteTool.presets).toHaveLength(4);
    expect(Object.isFrozen(fadeWhiteTool.presets)).toBe(true);
    for (const preset of fadeWhiteTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      fadeWhiteTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#ffffff', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Fade White · 2-Clip xfade · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #ffffff · CRF 18');
    expect(
      fadeWhiteTool.getLiveStatus?.(
        { duration: 1.2, resolution: '720x1280', bgColor: '#ffffff', crf: 20 },
        singleCtx,
      ),
    ).toBe('Fade White · Single-Clip Intro · 1.2s (Balanced) · Vertical 9:16 (720×1280) · #ffffff · CRF 20');

    // Render standalone FadeBlackTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'fade_black_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave202',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'fade_black_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: fadeBlackTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Scene Cut (0.5s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Fade Black · Single-Clip Intro · 0.5s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 19',
    );
  });
});

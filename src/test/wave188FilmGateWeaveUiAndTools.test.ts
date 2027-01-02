/**
 * Combined Wave 188 — Pro-NLE Phase 106
 * Lazy 100% Astryx VideoScopesPanel Film Gate Weave, Frame Jitter & Organic Projector Flicker UI
 * + 2 Upgraded Standalone Tools (FadeTool & ThumbnailGeneratorTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 188 — Pro-NLE Phase 106 Film Gate Weave & Projector Flicker UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Film Gate Weave & Projector Flicker panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onFilmGateChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoFilmGateWeaveFlickerChange: onFilmGateChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-film-gate-weave-flicker-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Film Gate Weave panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-film-gate-weave-flicker-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (locked film gate)');

    // Click Super 8 Home Projector preset
    const super8Btn = screen.getByTestId(
      'video-film-gate-weave-flicker-preset-super8-home-projector',
    );
    fireEvent.click(super8Btn);
    expect(super8Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Super 8 Gate Weave');
    expect(status.textContent).toContain('Weave 4.5px');
    expect(onFilmGateChange).toHaveBeenCalled();

    // Switch mode to 35mm Subtle Breathe
    const mode35mmBtn = screen.getByTestId(
      'video-film-gate-weave-flicker-mode-35mm-subtle-breathe',
    );
    fireEvent.click(mode35mmBtn);
    expect(mode35mmBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('35mm Subtle Breathe');

    // Click Damaged Archival Reel preset
    const archivalBtn = screen.getByTestId(
      'video-film-gate-weave-flicker-preset-damaged-archival-reel',
    );
    fireEvent.click(archivalBtn);
    expect(archivalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(super8Btn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Archival Reel Jitter');
    expect(status.textContent).toContain('Flicker 28%');

    // Verify all 6 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-weave-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-rotation-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-depth-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-overscan-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-frame-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-film-gate-weave-flicker-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-film-gate-weave-flicker-reset'));
    expect(status.textContent).toBe('Bypass (locked film gate)');
    expect(archivalBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-film-gate-weave-flicker-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-film-gate-weave-flicker-status')).toBeNull();
  });

  it('verifies upgraded FadeTool & ThumbnailGeneratorTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const fadeTool = COLOR_FILTERS_CONFIGS.FadeTool;
    const thumbnailTool = FORMAT_SOCIAL_CONFIGS.ThumbnailGeneratorTool;
    const ctx = {
      duration: 18.5,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // FadeTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(fadeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(fadeTool.presets)).toBe(true);
    for (const preset of fadeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      fadeTool.getLiveStatus?.(
        { type: 'both', duration: 1.5, color: '#000000', fadeAudio: true },
        ctx,
      ),
    ).toBe('Fade In & Out · 1.5s · Color: Black · Audio Synced · Clip: 18.5s');
    expect(
      fadeTool.getLiveStatus?.(
        { type: 'out', duration: 2.0, color: '#ffffff', fadeAudio: false },
        ctx,
      ),
    ).toBe('Fade Out Only · 2.0s · Color: White · Video Only · Clip: 18.5s');

    // ThumbnailGeneratorTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(thumbnailTool.presets).toHaveLength(4);
    expect(Object.isFrozen(thumbnailTool.presets)).toBe(true);
    for (const preset of thumbnailTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      thumbnailTool.getLiveStatus?.(
        { resolution: '1920x1080', format: 'png', time: 4.2, enhance: true },
        ctx,
      ),
    ).toBe('Social Thumbnail · 1920×1080 Full HD · Lossless PNG @ 4.2s · Pop Enhance On');
    expect(
      thumbnailTool.getLiveStatus?.(
        { resolution: '1080x1080', format: 'jpg', time: 1.0, enhance: false },
        ctx,
      ),
    ).toBe('Social Thumbnail · 1080×1080 Square · JPEG @ 1.0s · Natural Frame');

    // Render standalone FadeTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'fade_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave188',
      duration: 18.5,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'fade_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: fadeTool }),
        ),
      ),
    );
    const whiteFlashBtn = screen.getByRole('button', { name: 'White Flash (1.0s)' });
    expect(whiteFlashBtn).toBeInTheDocument();
    fireEvent.click(whiteFlashBtn);
    expect(whiteFlashBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Color: White');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Audio Synced');
  });
});

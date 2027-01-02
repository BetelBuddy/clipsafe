/**
 * Combined Wave 210 — Pro-NLE Phase 128
 * Lazy 100% Astryx VideoScopesPanel Optical Prism Kaleidoscope & Caustics UI
 * + 2 Upgraded Standalone Transition Tools (GlitchTransitionTool & WhipPanTransitionTool).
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

describe('Wave 210 — Pro-NLE Phase 128 Optical Prism Kaleidoscope UI + Standalone Transition Tool Upgrades', () => {
  it('renders 100% Astryx Optical Prism Kaleidoscope & Caustics panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onPrismChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoOpticalPrismCausticsChange: onPrismChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-optical-prism-caustics-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-optical-prism-caustics-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (optical prism off)');

    // Click Crystal 6-Facet Prism preset
    const crystalBtn = screen.getByTestId(
      'video-optical-prism-caustics-preset-crystal-6-facet-prism',
    );
    fireEvent.click(crystalBtn);
    expect(crystalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Radial Kaleidoscope');
    expect(status.textContent).toContain('6 Facets');
    expect(status.textContent).toContain('Refract 62%');
    expect(status.textContent).toContain('Mix 92%');
    expect(onPrismChange).toHaveBeenCalled();

    // Switch topology mode to Split-Mirror Diopter
    const splitModeBtn = screen.getByTestId(
      'video-optical-prism-caustics-mode-split-mirror-diopter',
    );
    fireEvent.click(splitModeBtn);
    expect(splitModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(crystalBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Split-Mirror Diopter');

    // Click Rainbow Caustic Halo preset
    const rainbowBtn = screen.getByTestId(
      'video-optical-prism-caustics-preset-rainbow-caustic-halo',
    );
    fireEvent.click(rainbowBtn);
    expect(rainbowBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Chromatic Caustics Refract');
    expect(status.textContent).toContain('8 Facets');
    expect(status.textContent).toContain('Dispersion 86%');
    expect(status.textContent).toContain('Mix 94%');

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-optical-prism-caustics-facets-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-rotation-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-refraction-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-dispersion-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-glow-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-center-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-feather-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-optical-prism-caustics-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-optical-prism-caustics-reset'));
    expect(status.textContent).toBe('Bypass (optical prism off)');
    expect(rainbowBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-optical-prism-caustics-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-optical-prism-caustics-status')).toBeNull();
  });

  it('verifies upgraded GlitchTransitionTool & WhipPanTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const glitchTool = TRANSITIONS_CONFIGS.GlitchTransitionTool;
    const whipPanTool = TRANSITIONS_CONFIGS.WhipPanTransitionTool;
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

    // GlitchTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(glitchTool.presets).toHaveLength(4);
    expect(Object.isFrozen(glitchTool.presets)).toBe(true);
    for (const preset of glitchTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      glitchTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
        singleCtx,
      ),
    ).toBe(
      'Glitch · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #09090b · CRF 18',
    );
    expect(
      glitchTool.getLiveStatus?.(
        { duration: 1.8, resolution: '1920x1080', bgColor: '#111827', crf: 18 },
        twoClipCtx,
      ),
    ).toBe(
      'Glitch · 2-Clip xfade · 1.8s (Cinematic) · 1080p Full HD (1920×1080) · #111827 · CRF 18',
    );

    // WhipPanTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(whipPanTool.presets).toHaveLength(4);
    expect(Object.isFrozen(whipPanTool.presets)).toBe(true);
    for (const preset of whipPanTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      whipPanTool.getLiveStatus?.(
        { duration: 0.8, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe(
      'Whip Pan · 2-Clip xfade · 0.8s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19',
    );
    expect(
      whipPanTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe(
      'Whip Pan · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20',
    );

    // Render standalone GlitchTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'glitch_transition_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave210',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'glitch_transition_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: glitchTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Cyber Stutter Cut (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Glitch · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #09090b · CRF 18',
    );
  });
});

/**
 * Combined Wave 206 — Pro-NLE Phase 124
 * Lazy 100% Astryx VideoScopesPanel Split-Field Diopter, Tilt-Plane Focus Blur & Anamorphic Edge Bokeh UI
 * + 2 Upgraded Standalone Transition Tools (PushTransitionTool & WipeLeftTransitionTool).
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

describe('Wave 206 — Pro-NLE Phase 124 Split-Diopter/Bokeh UI + Standalone Transition Tool Upgrades', () => {
  it('renders 100% Astryx Split-Field Diopter & Tilt-Plane Bokeh panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onSplitDiopterChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoSplitDiopterFocusChange: onSplitDiopterChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-split-diopter-focus-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-split-diopter-focus-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (planar focus)');

    // Click DePalma Split-Diopter Thriller preset
    const depalmaBtn = screen.getByTestId(
      'video-split-diopter-focus-preset-depalma-split-diopter-thriller',
    );
    fireEvent.click(depalmaBtn);
    expect(depalmaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Split-Field Diopter');
    expect(status.textContent).toContain('+2.5D');
    expect(status.textContent).toContain('Split 48% (12% seam)');
    expect(status.textContent).toContain('1.35x bokeh');
    expect(status.textContent).toContain('Mix 94%');
    expect(onSplitDiopterChange).toHaveBeenCalled();

    // Switch mode to Tilt-Plane Scheimpflug
    const tiltModeBtn = screen.getByTestId(
      'video-split-diopter-focus-mode-tilt-plane-scheimpflug',
    );
    fireEvent.click(tiltModeBtn);
    expect(tiltModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(depalmaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Tilt-Plane Scheimpflug');

    // Click Anamorphic 2x Edge Bokeh preset
    const anamorphicBtn = screen.getByTestId(
      'video-split-diopter-focus-preset-anamorphic-2x-edge-bokeh',
    );
    fireEvent.click(anamorphicBtn);
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Anamorphic Edge Bokeh');
    expect(status.textContent).toContain('2.00x bokeh');
    expect(status.textContent).toContain("Cat's-Eye 58%");
    expect(status.textContent).toContain('Mix 92%');

    // Verify all 9 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-split-diopter-focus-split-position-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-split-diopter-focus-seam-feather-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-split-diopter-focus-diopter-power-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-split-diopter-focus-far-retention-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-split-diopter-focus-falloff-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-split-diopter-focus-aspect-ratio-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-split-diopter-focus-cats-eye-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-split-diopter-focus-highlight-bloom-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-split-diopter-focus-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-split-diopter-focus-reset'));
    expect(status.textContent).toBe('Bypass (planar focus)');
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-split-diopter-focus-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-split-diopter-focus-status')).toBeNull();
  });

  it('verifies upgraded PushTransitionTool & WipeLeftTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const pushTool = TRANSITIONS_CONFIGS.PushTransitionTool;
    const wipeLeftTool = TRANSITIONS_CONFIGS.WipeLeftTransitionTool;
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

    // PushTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(pushTool.presets).toHaveLength(4);
    expect(Object.isFrozen(pushTool.presets)).toBe(true);
    for (const preset of pushTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      pushTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe(
      'Push · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
    expect(
      pushTool.getLiveStatus?.(
        { duration: 1.8, resolution: '1920x1080', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe(
      'Push · 2-Clip xfade · 1.8s (Cinematic) · 1080p Full HD (1920×1080) · #09090b · CRF 18',
    );

    // WipeLeftTransitionTool deeply frozen presets + ReadonlyMap live status
    expect(wipeLeftTool.presets).toHaveLength(4);
    expect(Object.isFrozen(wipeLeftTool.presets)).toBe(true);
    for (const preset of wipeLeftTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      wipeLeftTool.getLiveStatus?.(
        { duration: 0.9, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe(
      'Wipe Left · 2-Clip xfade · 0.9s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19',
    );
    expect(
      wipeLeftTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe(
      'Wipe Left · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20',
    );

    // Render standalone PushTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'push_transition_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave206',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'push_transition_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: pushTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Momentum Push (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Push · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

/**
 * Combined Wave 182 — Pro-NLE Phase 100 (Centennial Milestone)
 * Lazy 100% Astryx VideoScopesPanel 3D Color Spider Warp UI + 2 Upgraded Standalone Tools
 * (ColorMatchTool & SkinToneFixTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 182 — Pro-NLE Phase 100 3D Color Spider Warp UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx 3D Color Spider Warp panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onSpiderWarpChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoColorSpiderWarpChange: onSpiderWarpChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-color-spider-warp-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx 3D Color Spider Warp panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-color-spider-warp-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no 3D color spider warp)');

    // Click Hollywood Teal-Orange Warp preset
    const hollywoodBtn = screen.getByTestId(
      'video-color-spider-warp-preset-hollywood-teal-orange-warp',
    );
    fireEvent.click(hollywoodBtn);
    expect(hollywoodBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Teal-Orange Cinema');
    expect(status.textContent).toContain('Skin 72%');
    expect(onSpiderWarpChange).toHaveBeenCalled();

    // Switch mode to Skin-Safe Pastel Warp
    const pastelModeBtn = screen.getByTestId('video-color-spider-warp-mode-skin-safe-pastel-warp');
    fireEvent.click(pastelModeBtn);
    expect(pastelModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Skin-Safe Pastel Warp');

    // Click Gamut-Safe Vivid Cinema preset
    const vividBtn = screen.getByTestId('video-color-spider-warp-preset-gamut-safe-vivid-cinema');
    fireEvent.click(vividBtn);
    expect(vividBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hollywoodBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Gamut-Compressed Vivid');
    expect(status.textContent).toContain('Gamut 78%');

    // Verify all 8 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-color-spider-warp-red-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-green-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-blue-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-cyan-sat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-warm-sat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-skin-protect-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-gamut-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-color-spider-warp-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-color-spider-warp-reset'));
    expect(status.textContent).toBe('Bypass (no 3D color spider warp)');
    expect(vividBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-color-spider-warp-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-color-spider-warp-status')).toBeNull();
  });

  it('verifies upgraded ColorMatchTool & SkinToneFixTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const colorMatchTool = PRO_COLOR_CONFIGS.ColorMatchTool;
    const skinToneTool = PRO_COLOR_CONFIGS.SkinToneFixTool;
    const ctx = {
      duration: 20,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // ColorMatchTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(colorMatchTool.presets).toHaveLength(4);
    expect(Object.isFrozen(colorMatchTool.presets)).toBe(true);
    for (const preset of colorMatchTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      colorMatchTool.getLiveStatus?.({ targetLook: 'neutral', strength: 0.5, crf: 20 }, ctx),
    ).toBe('Color Match · Neutral Broadcast · Balanced Match (50%) · Quality CRF 20');
    expect(
      colorMatchTool.getLiveStatus?.({ targetLook: 'bright', strength: 0.75, crf: 18 }, ctx),
    ).toBe('Color Match · High-Key Bright · Strong Match (75%) · Quality CRF 18');

    // SkinToneFixTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(skinToneTool.presets).toHaveLength(4);
    expect(Object.isFrozen(skinToneTool.presets)).toBe(true);
    for (const preset of skinToneTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      skinToneTool.getLiveStatus?.({ warmth: 0.08, saturation: 1.06, soften: 1.5, crf: 20 }, ctx),
    ).toBe(
      'Skin Tone Fix · Natural Portrait (Warmth +0.08, Sat 1.06) · Subtle Smoothing (1.5) · Quality CRF 20',
    );
    expect(
      skinToneTool.getLiveStatus?.({ warmth: -0.08, saturation: 0.96, soften: 0.5, crf: 19 }, ctx),
    ).toBe(
      'Skin Tone Fix · Redness Reduce (Warmth -0.08, Sat 0.96) · Crisp Texture (0.5) · Quality CRF 19',
    );

    // Render standalone ColorMatchTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'multicam_broll.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave182',
      duration: 20,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'multicam_broll.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: colorMatchTool }),
        ),
      ),
    );
    const warmBtn = screen.getByRole('button', { name: 'Warm Daylight Grade' });
    expect(warmBtn).toBeInTheDocument();
    fireEvent.click(warmBtn);
    expect(warmBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Warm Daylight');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('65%');
  });
});

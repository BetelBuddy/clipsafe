/**
 * Combined Wave 198 — Pro-NLE Phase 116
 * Lazy 100% Astryx VideoScopesPanel Optical Diffusion Glow, Black Pro-Mist Halation & Highlight Bloom Softener UI
 * + 2 Upgraded Standalone Tools (CaptionBoxTool & CaptionPositionTool).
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

describe('Wave 198 — Pro-NLE Phase 116 Optical Diffusion Glow UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Optical Diffusion Glow panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onDiffusionChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoOpticalDiffusionGlowChange: onDiffusionChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-optical-diffusion-glow-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-optical-diffusion-glow-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (clean lens)');

    // Click Black Pro-Mist 1/4 preset
    const proMistBtn = screen.getByTestId(
      'video-optical-diffusion-glow-preset-black-pro-mist-14',
    );
    fireEvent.click(proMistBtn);
    expect(proMistBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Black Pro-Mist');
    expect(status.textContent).toContain('Strength 52%');
    expect(status.textContent).toContain('Mix 100%');
    expect(onDiffusionChange).toHaveBeenCalled();

    // Switch mode to Halation Fringe
    const halationModeBtn = screen.getByTestId(
      'video-optical-diffusion-glow-mode-halation-red-fringe',
    );
    fireEvent.click(halationModeBtn);
    expect(halationModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(proMistBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Halation Fringe');

    // Click Ethereal Bloom Haze preset
    const etherealBtn = screen.getByTestId(
      'video-optical-diffusion-glow-preset-ethereal-bloom-haze',
    );
    fireEvent.click(etherealBtn);
    expect(etherealBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Dreamy Bloom');
    expect(status.textContent).toContain('Radius 16px');
    expect(status.textContent).toContain('Mix 90%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-optical-diffusion-glow-strength-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-threshold-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-radius-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-warmth-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-contrast-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-shadow-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-optical-diffusion-glow-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-optical-diffusion-glow-reset'));
    expect(status.textContent).toBe('Bypass (clean lens)');
    expect(etherealBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-optical-diffusion-glow-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-optical-diffusion-glow-status')).toBeNull();
  });

  it('verifies upgraded CaptionBoxTool & CaptionPositionTool have 4 deeply frozen presets with descriptions and module-level ReadonlyMap telemetry', () => {
    const boxTool = TEXT_CAPTIONS_CONFIGS.CaptionBoxTool;
    const posTool = TEXT_CAPTIONS_CONFIGS.CaptionPositionTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // CaptionBoxTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(boxTool.presets).toHaveLength(4);
    expect(Object.isFrozen(boxTool.presets)).toBe(true);
    for (const preset of boxTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      boxTool.getLiveStatus?.(
        { size: 56, position: 'center', boxOpacity: 0.95, boxborderw: 18, crf: 18 },
        ctx,
      ),
    ).toBe('Center · 56px · 95% box (18px pad) · CRF 18');

    // CaptionPositionTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(posTool.presets).toHaveLength(4);
    expect(Object.isFrozen(posTool.presets)).toBe(true);
    for (const preset of posTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      posTool.getLiveStatus?.(
        { position: 'center', margin: 40, size: 64, borderW: 4, crf: 18 },
        ctx,
      ),
    ).toBe('Center · 40px margin · 64px · 4px outline · CRF 18');

    // Render standalone CaptionBoxTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'caption_box_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave198',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'caption_box_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: boxTool }),
        ),
      ),
    );
    const shortsBtn = screen.getByRole('button', { name: 'Shorts Neon Highlight' });
    expect(shortsBtn).toBeInTheDocument();
    fireEvent.click(shortsBtn);
    expect(shortsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Center · 56px · 95% box (18px pad) · CRF 18',
    );
  });
});

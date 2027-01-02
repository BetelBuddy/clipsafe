/**
 * Combined Wave 172 — Pro-NLE Phase 90: Lazy 100% Astryx VideoScopesPanel Graduated ND Filter &
 * Radial Spot-Exposure UI + 2 Upgraded Standalone Video/Image Tools (WebpMakerTool & ApngMakerTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 172 — Pro-NLE Phase 90 Graduated ND Filter UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Graduated ND panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onNdChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoGraduatedNdChange={onNdChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-graduated-nd-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Graduated ND panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const ndStatus = screen.getByTestId('video-graduated-nd-status');
    expect(ndStatus.getAttribute('aria-live')).toBe('polite');
    expect(ndStatus.textContent).toBe('Bypass (no graduated ND filter)');

    // Click Soft Sky ND (-2 EV) preset
    const skyBtn = screen.getByTestId('video-graduated-nd-preset-soft-sky-nd-2stop');
    fireEvent.click(skyBtn);
    expect(skyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ndStatus.textContent).toContain('Linear Horizon ND');
    expect(ndStatus.textContent).toContain('-2.0 EV');
    expect(onNdChange).toHaveBeenCalled();

    // Click Portrait Radial Key preset
    const radialBtn = screen.getByTestId('video-graduated-nd-preset-portrait-radial-key');
    fireEvent.click(radialBtn);
    expect(radialBtn.getAttribute('aria-pressed')).toBe('true');
    expect(skyBtn.getAttribute('aria-pressed')).toBe('false');
    expect(ndStatus.textContent).toContain('Radial Spot Exposure');
    expect(ndStatus.textContent).toContain('+0.9 EV');

    // Toggle Invert Mask & Mask Preview
    const invertBtn = screen.getByTestId('video-graduated-nd-invert-toggle');
    fireEvent.click(invertBtn);
    expect(invertBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ndStatus.textContent).toContain('Inverted');

    const previewBtn = screen.getByTestId('video-graduated-nd-mask-preview-toggle');
    fireEvent.click(previewBtn);
    expect(previewBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ndStatus.textContent).toContain('Mask Preview');

    // Verify all 4 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-graduated-nd-exposure-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-graduated-nd-feather-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-graduated-nd-angle-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-graduated-nd-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-graduated-nd-reset'));
    expect(ndStatus.textContent).toBe('Bypass (no graduated ND filter)');
    expect(radialBtn.getAttribute('aria-pressed')).toBe('false');
    expect(invertBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-graduated-nd-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-graduated-nd-status')).toBeNull();
  });

  it('verifies upgraded WebpMakerTool & ApngMakerTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const webpTool = FORMAT_SOCIAL_CONFIGS.WebpMakerTool;
    const apngTool = FORMAT_SOCIAL_CONFIGS.ApngMakerTool;
    const ctx = {
      duration: 8,
      width: 1280,
      height: 720,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // WebpMakerTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(webpTool.presets).toHaveLength(4);
    expect(Object.isFrozen(webpTool.presets)).toBe(true);
    for (const preset of webpTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      webpTool.getLiveStatus?.({ width: 720, fps: 24, quality: 85, loop: true }, ctx),
    ).toBe('Animated WebP: 720px wide · 24 fps · 85% quality (High Fidelity) · Infinite loop');
    expect(
      webpTool.getLiveStatus?.({ width: 480, fps: 10, quality: 75, loop: false }, ctx),
    ).toBe('Animated WebP: 480px wide · 10 fps · 75% quality (Balanced Web) · Play once');

    // ApngMakerTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(apngTool.presets).toHaveLength(4);
    expect(Object.isFrozen(apngTool.presets)).toBe(true);
    for (const preset of apngTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(apngTool.getLiveStatus?.({ fps: 24, width: 720, loop: true }, ctx)).toBe(
      'APNG · 24 fps (Smooth Motion) · 720px wide · Infinite Loop · Lossless 24-bit',
    );
    expect(apngTool.getLiveStatus?.({ fps: 15, width: 480, loop: false }, ctx)).toBe(
      'APNG · 15 fps (Standard Web) · 480px wide · Play Once · Lossless 24-bit',
    );

    // Render standalone WebpMakerTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'demo_loop.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave172',
      duration: 8,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'demo_loop.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={webpTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const smoothSocialBtn = screen.getByRole('button', { name: 'Smooth Social (720px, 24fps)' });
    expect(smoothSocialBtn).toBeInTheDocument();
    fireEvent.click(smoothSocialBtn);
    expect(smoothSocialBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('High Fidelity');
  });
});

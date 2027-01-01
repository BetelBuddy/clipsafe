/**
 * Combined Wave 178 — Pro-NLE Phase 96: Lazy 100% Astryx VideoScopesPanel Temporal Frame-Trail,
 * Optical Echo & Shutter-Angle Ghosting UI + 2 Upgraded Standalone Video/Image Tools
 * (DeadPixelFixTool & ObjectBlurTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 178 — Pro-NLE Phase 96 Temporal Trail & Echo UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Temporal Trail & Echo panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onTemporalTrailChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoTemporalTrailEchoChange={onTemporalTrailChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-temporal-trail-echo-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Temporal Trail & Echo panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-temporal-trail-echo-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no temporal trail / echo)');

    // Click 360° Step-Print preset
    const wkwBtn = screen.getByTestId('video-temporal-trail-echo-preset-wong-kar-wai-360-shutter');
    fireEvent.click(wkwBtn);
    expect(wkwBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Shutter Ghosting');
    expect(status.textContent).toContain('6f trail');
    expect(onTemporalTrailChange).toHaveBeenCalled();

    // Switch mode to Chromatic RGB Lag
    const chromaModeBtn = screen.getByTestId('video-temporal-trail-echo-mode-chromatic-rgb-lag');
    fireEvent.click(chromaModeBtn);
    expect(chromaModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Chromatic RGB Lag');

    // Click Neon Light Trails preset
    const neonBtn = screen.getByTestId('video-temporal-trail-echo-preset-neon-light-trails');
    fireEvent.click(neonBtn);
    expect(neonBtn.getAttribute('aria-pressed')).toBe('true');
    expect(wkwBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Light Trail Max');
    expect(status.textContent).toContain('9f trail');

    // Verify all 5 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-temporal-trail-echo-frames-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-temporal-trail-echo-decay-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-temporal-trail-echo-luma-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-temporal-trail-echo-chroma-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-temporal-trail-echo-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-temporal-trail-echo-reset'));
    expect(status.textContent).toBe('Bypass (no temporal trail / echo)');
    expect(neonBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-temporal-trail-echo-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-temporal-trail-echo-status')).toBeNull();
  });

  it('verifies upgraded DeadPixelFixTool & ObjectBlurTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const deadPixelTool = STABILIZE_AI_CONFIGS.DeadPixelFixTool;
    const objectBlurTool = STABILIZE_AI_CONFIGS.ObjectBlurTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // DeadPixelFixTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(deadPixelTool.presets).toHaveLength(4);
    expect(Object.isFrozen(deadPixelTool.presets)).toBe(true);
    for (const preset of deadPixelTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(deadPixelTool.getLiveStatus?.({ radius: 1, denoise: 0 }, ctx)).toBe(
      'Hot / Dead Pixel Fix: 1px median radius (Pinpoint Hot Pixel) · median only (no spatial denoise)',
    );
    expect(deadPixelTool.getLiveStatus?.({ radius: 3, denoise: 8 }, ctx)).toBe(
      'Hot / Dead Pixel Fix: 3px median radius (Heavy Sensor Cluster) · hqdn3d polish 8/10 (Aggressive Night Polish)',
    );

    // ObjectBlurTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(objectBlurTool.presets).toHaveLength(4);
    expect(Object.isFrozen(objectBlurTool.presets)).toBe(true);
    for (const preset of objectBlurTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      objectBlurTool.getLiveStatus?.(
        { style: 'pixelate', xPct: 30, yPct: 65, wPct: 40, hPct: 20, blur: 14 },
        ctx,
      ),
    ).toBe(
      'Region Privacy Blur · Mosaic Pixelate · Box 30%, 65% (40%×20%) · 14px intensity (Privacy Safe)',
    );
    expect(
      objectBlurTool.getLiveStatus?.(
        { style: 'blur', xPct: 35, yPct: 20, wPct: 30, hPct: 35, blur: 28 },
        ctx,
      ),
    ).toBe(
      'Region Privacy Blur · Smooth Gaussian Blur · Box 35%, 20% (30%×35%) · 28px intensity (Maximum Redaction)',
    );

    // Render standalone DeadPixelFixTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'night_sensor.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave178',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'night_sensor.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={deadPixelTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const heavyBtn = screen.getByRole('button', { name: 'Heavy Speckle (2px, 5)' });
    expect(heavyBtn).toBeInTheDocument();
    fireEvent.click(heavyBtn);
    expect(heavyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Medium Speckle');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Balanced Sensor Polish');
  });
});

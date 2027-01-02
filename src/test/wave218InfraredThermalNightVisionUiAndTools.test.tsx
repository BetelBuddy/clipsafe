/**
 * Combined Wave 218 — Pro-NLE Phase 136
 * Lazy 100% Astryx VideoScopesPanel Infrared Thermal, P43 Night-Vision & Dual-Band Matte UI
 * + 2 Upgraded Standalone Color Tools (HdrToSdrTool & ExposureFixTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 218 — Pro-NLE Phase 136 Infrared Thermal & Night-Vision UI + Standalone Color Tool Upgrades', () => {
  it('renders lazy 100% Astryx Infrared Thermal & Night-Vision panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onThermalChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoInfraredThermalNightVisionChange: onThermalChange,
        }),
      ),
    );

    const panel = await waitFor(() =>
      screen.getByTestId('video-infrared-thermal-night-vision-panel'),
    );
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-infrared-thermal-night-vision-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-infrared-thermal-night-vision-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (infrared thermal & NVG off)');

    // Click FLIR Ironbow preset
    const ironbowBtn = screen.getByTestId(
      'video-infrared-thermal-night-vision-preset-flir-ironbow-inspection',
    );
    fireEvent.click(ironbowBtn);
    expect(ironbowBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Ironbow Thermal · Gain 1.35x · Offset +4% · Matte 68% · Mix 92%',
    );
    expect(onThermalChange).toHaveBeenCalled();

    // Switch operating mode to P43 Green Phosphor NVG
    const nvgModeBtn = screen.getByTestId(
      'video-infrared-thermal-night-vision-mode-p43-green-phosphor-nvg',
    );
    fireEvent.click(nvgModeBtn);
    expect(nvgModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(ironbowBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('P43 Green Phosphor NVG');

    // Click Dual-Band Matte preset
    const matteBtn = screen.getByTestId(
      'video-infrared-thermal-night-vision-preset-dual-band-thermal-matte',
    );
    fireEvent.click(matteBtn);
    expect(matteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Dual-Band Spectral Matte · Gain 1.40x · Offset +2% · Matte 58% · Mix 90%',
    );

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-gain-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-offset-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-bloom-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-vignette-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-noise-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-threshold-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-contrast-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-infrared-thermal-night-vision-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-infrared-thermal-night-vision-reset'));
    expect(status.textContent).toBe('Bypass (infrared thermal & NVG off)');
    expect(matteBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-infrared-thermal-night-vision-status')).toBeNull();
  });

  it('verifies upgraded HdrToSdrTool & ExposureFixTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const hdrToSdrTool = PRO_COLOR_CONFIGS.HdrToSdrTool;
    const exposureFixTool = PRO_COLOR_CONFIGS.ExposureFixTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // HdrToSdrTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(hdrToSdrTool.presets).toHaveLength(4);
    expect(Object.isFrozen(hdrToSdrTool.presets)).toBe(true);
    const hdrDescriptions = new Set<string>();
    for (const preset of hdrToSdrTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      hdrDescriptions.add(preset.description ?? '');
    }
    expect(hdrDescriptions.size).toBe(4);
    expect(
      hdrToSdrTool.getLiveStatus?.(
        { highlightCompress: 0.88, contrast: 1.22, saturation: 1.28, crf: 20 },
        ctx,
      ),
    ).toBe(
      'HDR to SDR Tone Map · Broadcast Rec.709 Knee (Knee 0.88) · Balanced Recovery (Contrast 1.22, Sat 1.28) · Quality CRF 20',
    );
    expect(
      hdrToSdrTool.getLiveStatus?.(
        { highlightCompress: 0.74, contrast: 1.1, saturation: 1.15, crf: 19 },
        ctx,
      ),
    ).toBe(
      'HDR to SDR Tone Map · Strong Highlight Recovery (Knee 0.74) · Natural Color (Contrast 1.1, Sat 1.15) · Quality CRF 19',
    );

    // ExposureFixTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(exposureFixTool.presets).toHaveLength(4);
    expect(Object.isFrozen(exposureFixTool.presets)).toBe(true);
    const expDescriptions = new Set<string>();
    for (const preset of exposureFixTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      expDescriptions.add(preset.description ?? '');
    }
    expect(expDescriptions.size).toBe(4);
    expect(
      exposureFixTool.getLiveStatus?.({ ev: 1.5, gamma: 1.35, contrast: 1.08, crf: 19 }, ctx),
    ).toBe(
      'Exposure Fix · Low-Light Rescue (+1.5 EV) · Shadow Lift (Gamma 1.35, Contrast 1.08) · Quality CRF 19',
    );
    expect(
      exposureFixTool.getLiveStatus?.({ ev: -0.8, gamma: 0.92, contrast: 1.05, crf: 19 }, ctx),
    ).toBe(
      'Exposure Fix · Highlight Tame (-0.8 EV) · Deep Shadows (Gamma 0.92, Contrast 1.05) · Quality CRF 19',
    );

    // Render standalone HdrToSdrTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'hdr_hlg_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave218',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'hdr_hlg_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: hdrToSdrTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Soft Highlight Recovery' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'HDR to SDR Tone Map · Strong Highlight Recovery (Knee 0.74) · Natural Color (Contrast 1.1, Sat 1.15) · Quality CRF 19',
    );
  });
});

/**
 * Combined Wave 228 — Pro-NLE Phase 146
 * Lazy 100% Astryx VideoScopesPanel Optical Catadioptric Donut Bokeh & Mirror Lens UI
 * + 2 Upgraded Standalone ColorFilter Tools (DenoiseTool & VignetteTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 228 — Pro-NLE Phase 146 Catadioptric Mirror Lens UI + Standalone ColorFilter Tool Upgrades', () => {
  it('renders lazy 100% Astryx Optical Catadioptric Donut Bokeh & Mirror Lens panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onCatadioptricChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoCatadioptricMirrorLensChange: onCatadioptricChange,
        }),
      ),
    );

    const panel = await waitFor(() =>
      screen.getByTestId('video-catadioptric-mirror-lens-panel'),
    );
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-catadioptric-mirror-lens-toggle');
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
    const status = screen.getByTestId('video-catadioptric-mirror-lens-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (catadioptric mirror lens off)');

    // Click Reflex 500mm f/8 preset
    const reflexBtn = screen.getByTestId('video-catadioptric-mirror-lens-preset-reflex-500mm-f8');
    fireEvent.click(reflexBtn);
    expect(reflexBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Reflex 500mm Donut · Ring 6.5px · Obst 52% · Vig 46% · Mix 92%',
    );
    expect(onCatadioptricChange).toHaveBeenCalled();

    // Switch optical mode to Vintage Russian MTO
    const mtoModeBtn = screen.getByTestId(
      'video-catadioptric-mirror-lens-mode-vintage-russian-mto',
    );
    fireEvent.click(mtoModeBtn);
    expect(mtoModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(reflexBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Vintage Russian MTO');

    // Toggle diagnostic Ring Kernel view
    const kernelBtn = screen.getByTestId('video-catadioptric-mirror-lens-kernel-toggle');
    expect(kernelBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(kernelBtn);
    expect(kernelBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('· Ring Kernel');

    // Click Cinema Tele Mirror preset
    const cinemaBtn = screen.getByTestId(
      'video-catadioptric-mirror-lens-preset-cinema-tele-mirror',
    );
    fireEvent.click(cinemaBtn);
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(kernelBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toBe(
      'Cinema Telephoto Glow · Ring 7.5px · Obst 42% · Vig 40% · Mix 85%',
    );

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-catadioptric-mirror-lens-radius-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-catadioptric-mirror-lens-obstruction-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-catadioptric-mirror-lens-threshold-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-catadioptric-mirror-lens-vignette-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-catadioptric-mirror-lens-compression-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-catadioptric-mirror-lens-flare-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-catadioptric-mirror-lens-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-catadioptric-mirror-lens-reset'));
    expect(status.textContent).toBe('Bypass (catadioptric mirror lens off)');
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-catadioptric-mirror-lens-status')).toBeNull();
  });

  it('verifies upgraded DenoiseTool & VignetteTool have 4 deeply frozen presets with rich descriptions (>40 chars) and module-level ReadonlyMap telemetry', () => {
    const denoiseTool = COLOR_FILTERS_CONFIGS.DenoiseTool;
    const vignetteTool = COLOR_FILTERS_CONFIGS.VignetteTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // DenoiseTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(denoiseTool.presets).toHaveLength(4);
    expect(Object.isFrozen(denoiseTool.presets)).toBe(true);
    const denoiseDescriptions = new Set<string>();
    for (const preset of denoiseTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      denoiseDescriptions.add(preset.description ?? '');
    }
    expect(denoiseDescriptions.size).toBe(4);
    expect(
      denoiseTool.getLiveStatus?.(
        { method: 'hqdn3d', lumaSpatial: 9, chromaSpatial: 7, lumaTemporal: 12, crf: 20 },
        ctx,
      ),
    ).toBe(
      '3D Spatial-Temporal (hqdn3d) · Luma: 9 · Chroma: 7 · Temporal: 12 (Heavy Low-Light) · CRF 20',
    );
    expect(
      denoiseTool.getLiveStatus?.({ method: 'nlmeans', lumaSpatial: 5, crf: 22 }, ctx),
    ).toBe('Non-Local Means (nlmeans) · Strength: 6.0 (Studio NL-Means) · CRF 22');

    // VignetteTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(vignetteTool.presets).toHaveLength(4);
    expect(Object.isFrozen(vignetteTool.presets)).toBe(true);
    const vignetteDescriptions = new Set<string>();
    for (const preset of vignetteTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      vignetteDescriptions.add(preset.description ?? '');
    }
    expect(vignetteDescriptions.size).toBe(4);
    expect(
      vignetteTool.getLiveStatus?.({ angle: 0.6, mode: 'forward', crf: 22 }, ctx),
    ).toBe('Darken Edges · Strength: 0.60 rad (Cinema Focus) · CRF 22');
    expect(
      vignetteTool.getLiveStatus?.({ angle: 0.5, mode: 'backward', crf: 18 }, ctx),
    ).toBe('Brighten Edges · Strength: 0.50 rad (Bright Halo) · CRF 18');

    // Render standalone DenoiseTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'night_clip_wave228.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave228',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'night_clip_wave228.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: denoiseTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Studio NL-Means' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Non-Local Means (nlmeans) · Strength: 6.0 (Studio NL-Means) · CRF 22',
    );
  });
});

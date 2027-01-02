/**
 * Combined Wave 216 — Pro-NLE Phase 134
 * Lazy 100% Astryx VideoScopesPanel Cinema Halation Streak, Anamorphic Bokeh Cat-Eye
 * & Edge Swirl Vignette UI + 2 Upgraded Standalone Color Tools (FilmPrintTool & KodakPortraTool).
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

describe('Wave 216 — Pro-NLE Phase 134 Cinema Halation & Swirl Bokeh UI + Standalone Color Tool Upgrades', () => {
  it('renders lazy 100% Astryx Cinema Halation, Cat-Eye Bokeh & Swirl Vignette panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onHalationChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoHalationBokehSwirlChange: onHalationChange,
        }),
      ),
    );

    const panel = await waitFor(() => screen.getByTestId('video-halation-bokeh-swirl-panel'));
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-halation-bokeh-swirl-toggle');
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
    const status = screen.getByTestId('video-halation-bokeh-swirl-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (halation & swirl bokeh off)');

    // Click Petzval 85mm Swirl preset
    const petzvalBtn = screen.getByTestId(
      'video-halation-bokeh-swirl-preset-petzval-85mm-swirl',
    );
    fireEvent.click(petzvalBtn);
    expect(petzvalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Petzval Swirl Bokeh · Halation 34% · Swirl 78% · Cat-Eye 52% · Mix 88%',
    );
    expect(onHalationChange).toHaveBeenCalled();

    // Switch operating mode to Anamorphic Cat-Eye
    const catEyeModeBtn = screen.getByTestId(
      'video-halation-bokeh-swirl-mode-anamorphic-cat-eye',
    );
    fireEvent.click(catEyeModeBtn);
    expect(catEyeModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(petzvalBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Anamorphic Cat-Eye');

    // Click Vision3 Red Halation preset
    const vision3Btn = screen.getByTestId(
      'video-halation-bokeh-swirl-preset-vision3-red-halation',
    );
    fireEvent.click(vision3Btn);
    expect(vision3Btn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Cinema Red Halation · Halation 82% · Swirl 18% · Cat-Eye 22% · Mix 90%',
    );

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-halation-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-threshold-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-radius-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-cateye-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-swirl-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-vignette-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-warmth-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-halation-bokeh-swirl-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-halation-bokeh-swirl-reset'));
    expect(status.textContent).toBe('Bypass (halation & swirl bokeh off)');
    expect(vision3Btn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-halation-bokeh-swirl-status')).toBeNull();
  });

  it('verifies upgraded FilmPrintTool & KodakPortraTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const filmPrintTool = PRO_COLOR_CONFIGS.FilmPrintTool;
    const portraTool = PRO_COLOR_CONFIGS.KodakPortraTool;
    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // FilmPrintTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(filmPrintTool.presets).toHaveLength(4);
    expect(Object.isFrozen(filmPrintTool.presets)).toBe(true);
    const filmDescriptions = new Set<string>();
    for (const preset of filmPrintTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      filmDescriptions.add(preset.description ?? '');
    }
    expect(filmDescriptions.size).toBe(4);
    expect(
      filmPrintTool.getLiveStatus?.(
        { contrast: 1.12, saturation: 1.1, grain: 10, crf: 20 },
        ctx,
      ),
    ).toBe(
      '35mm Film Print · 2383 Balanced (Contrast 1.12, Sat 1.1) · Grain 10 (35mm Classic) · Quality CRF 20',
    );
    expect(
      filmPrintTool.getLiveStatus?.(
        { contrast: 1.24, saturation: 1.15, grain: 22, crf: 20 },
        ctx,
      ),
    ).toBe(
      '35mm Film Print · High-Contrast Print (Contrast 1.24, Sat 1.15) · Grain 22 (Heavy Indie Grain) · Quality CRF 20',
    );

    // KodakPortraTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(portraTool.presets).toHaveLength(4);
    expect(Object.isFrozen(portraTool.presets)).toBe(true);
    const portraDescriptions = new Set<string>();
    for (const preset of portraTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      portraDescriptions.add(preset.description ?? '');
    }
    expect(portraDescriptions.size).toBe(4);
    expect(
      portraTool.getLiveStatus?.({ warmth: 0.12, saturation: 1.06, grain: 8, crf: 20 }, ctx),
    ).toBe(
      'Kodak Portra 400 · Editorial Warmth (Warmth 0.12, Sat 1.06) · Grain 8 (Portra 400 Fine) · Quality CRF 20',
    );
    expect(
      portraTool.getLiveStatus?.({ warmth: 0.26, saturation: 1.18, grain: 12, crf: 20 }, ctx),
    ).toBe(
      'Kodak Portra 400 · Golden Sunset (Warmth 0.26, Sat 1.18) · Grain 12 (Textured Analog) · Quality CRF 20',
    );

    // Render standalone FilmPrintTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'print2383_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave216',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'print2383_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: filmPrintTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Clean Kodak Stock' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      '35mm Film Print · 2383 Balanced (Contrast 1.08, Sat 1.05) · Grain 4 (Fine Grain) · Quality CRF 18',
    );
  });
});

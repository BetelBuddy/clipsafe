/**
 * Combined Wave 176 — Pro-NLE Phase 94: Lazy 100% Astryx VideoScopesPanel 3D LUT Cube
 * Transform UI + 2 Upgraded Standalone Video/Image Tools (FujiVelviaTool & KodachromeTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 176 — Pro-NLE Phase 94 3D LUT Cube UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx 3D LUT Cube Transform panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onCubeLutChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoCubeLutTransformChange={onCubeLutChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-cube-lut-transform-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx 3D LUT Cube Transform panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-cube-lut-transform-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no 3D LUT transform)');

    // Click Cinema 2383 Print preset
    const cinemaBtn = screen.getByTestId('video-cube-lut-transform-preset-cinema-2383-print');
    fireEvent.click(cinemaBtn);
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Kodak 2383 D65');
    expect(status.textContent).toContain('Tetrahedral');
    expect(onCubeLutChange).toHaveBeenCalled();

    // Switch interpolation to Trilinear
    const trilinearBtn = screen.getByTestId('video-cube-lut-transform-interp-trilinear');
    fireEvent.click(trilinearBtn);
    expect(trilinearBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Trilinear');

    // Click LogC Neutral Rec.709 preset
    const logcBtn = screen.getByTestId('video-cube-lut-transform-preset-logc-neutral-rec709');
    fireEvent.click(logcBtn);
    expect(logcBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Alexa LogC → Rec.709');
    expect(status.textContent).toContain('Tetrahedral');

    // Verify all 5 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-cube-lut-transform-intensity-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cube-lut-transform-rolloff-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cube-lut-transform-lift-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cube-lut-transform-saturation-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cube-lut-transform-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-cube-lut-transform-reset'));
    expect(status.textContent).toBe('Bypass (no 3D LUT transform)');
    expect(logcBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-cube-lut-transform-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-cube-lut-transform-status')).toBeNull();
  });

  it('verifies upgraded FujiVelviaTool & KodachromeTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const velviaTool = PRO_COLOR_CONFIGS.FujiVelviaTool;
    const kodachromeTool = PRO_COLOR_CONFIGS.KodachromeTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // FujiVelviaTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(velviaTool.presets).toHaveLength(4);
    expect(Object.isFrozen(velviaTool.presets)).toBe(true);
    for (const preset of velviaTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      velviaTool.getLiveStatus?.({ saturation: 1.46, contrast: 1.18, greenBoost: 0.18, crf: 19 }, ctx),
    ).toBe(
      'Fuji Velvia 50 · Velvia 50 Vivid (Sat 1.46, Contrast 1.18) · Foliage +0.18 (Deep Emerald) · Quality CRF 19',
    );
    expect(
      velviaTool.getLiveStatus?.({ saturation: 1.64, contrast: 1.28, greenBoost: 0.14, crf: 20 }, ctx),
    ).toBe(
      'Fuji Velvia 50 · Ultra-Punchy Slide (Sat 1.64, Contrast 1.28) · Foliage +0.14 (Deep Emerald) · Quality CRF 20',
    );

    // KodachromeTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(kodachromeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(kodachromeTool.presets)).toBe(true);
    for (const preset of kodachromeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      kodachromeTool.getLiveStatus?.({ contrast: 1.1, redRichness: 0.24, grain: 8, crf: 19 }, ctx),
    ).toBe(
      'Kodachrome 64 · Deep Kodachrome Reds (Contrast 1.1, Red +0.24) · Grain 8 (Slide Fine Grain) · Quality CRF 19',
    );
    expect(
      kodachromeTool.getLiveStatus?.({ contrast: 1.14, redRichness: 0.1, grain: 2, crf: 18 }, ctx),
    ).toBe(
      'Kodachrome 64 · Clean Archival (Contrast 1.14, Red +0.1) · Grain 2 (Museum Clean) · Quality CRF 18',
    );

    // Render standalone FujiVelviaTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'alpine_slide.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave176',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'alpine_slide.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={velviaTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const emeraldBtn = screen.getByRole('button', { name: 'Emerald Forest' });
    expect(emeraldBtn).toBeInTheDocument();
    fireEvent.click(emeraldBtn);
    expect(emeraldBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Deep Emerald');
  });
});

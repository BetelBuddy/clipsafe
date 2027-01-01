/**
 * Combined Wave 180 — Pro-NLE Phase 98: Lazy 100% Astryx VideoScopesPanel Hue-vs-Sat,
 * Hue-vs-Luma & Luma-vs-Sat Secondary Color Curves UI + 2 Upgraded Standalone Video/Image Tools
 * (FaceTrackZoomTool & UpscaleAiTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 180 — Pro-NLE Phase 98 Hue & Luma Secondary Curves UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Hue & Luma Secondary Curves panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onHueLumaCurvesChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoHueLumaCurvesChange={onHueLumaCurvesChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-hue-luma-curves-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Secondary Color Curves panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-hue-luma-curves-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no secondary color curves)');

    // Click Rich Sky Deep Blues preset
    const skyBtn = screen.getByTestId('video-hue-luma-curves-preset-rich-sky-deep-blues');
    fireEvent.click(skyBtn);
    expect(skyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Full Secondary Curves');
    expect(status.textContent).toContain('215°');
    expect(onHueLumaCurvesChange).toHaveBeenCalled();

    // Switch mode to Hue vs Luma
    const hueLumaModeBtn = screen.getByTestId('video-hue-luma-curves-mode-hue-vs-luma');
    fireEvent.click(hueLumaModeBtn);
    expect(hueLumaModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Hue vs Luma');

    // Click Filmic Rolloff Neutrals preset
    const filmicBtn = screen.getByTestId('video-hue-luma-curves-preset-filmic-rolloff-neutrals');
    fireEvent.click(filmicBtn);
    expect(filmicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(skyBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Luma vs Sat');
    expect(status.textContent).toContain('Shadow Desat 68%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-hue-luma-curves-hue-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-bandwidth-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-sat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-luma-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-shadow-desat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-highlight-desat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-hue-luma-curves-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-hue-luma-curves-reset'));
    expect(status.textContent).toBe('Bypass (no secondary color curves)');
    expect(filmicBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-hue-luma-curves-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-hue-luma-curves-status')).toBeNull();
  });

  it('verifies upgraded FaceTrackZoomTool & UpscaleAiTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const faceZoomTool = STABILIZE_AI_CONFIGS.FaceTrackZoomTool;
    const upscaleTool = STABILIZE_AI_CONFIGS.UpscaleAiTool;
    const ctx = {
      duration: 15,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // FaceTrackZoomTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(faceZoomTool.presets).toHaveLength(4);
    expect(Object.isFrozen(faceZoomTool.presets)).toBe(true);
    for (const preset of faceZoomTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      faceZoomTool.getLiveStatus?.({ zoom: 1.15, focusX: 50, focusY: 40, crf: 20 }, ctx),
    ).toBe(
      'Dynamic Subject Zoom · 1.15× (Subtle Punch-In) · Anchor 50%, 40% (Center Anchor) · Quality CRF 20',
    );
    expect(
      faceZoomTool.getLiveStatus?.({ zoom: 1.65, focusX: 35, focusY: 35, crf: 19 }, ctx),
    ).toBe(
      'Dynamic Subject Zoom · 1.65× (Tight Close-Up) · Anchor 35%, 35% (Left Third) · Quality CRF 19',
    );

    // UpscaleAiTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(upscaleTool.presets).toHaveLength(4);
    expect(Object.isFrozen(upscaleTool.presets)).toBe(true);
    for (const preset of upscaleTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      upscaleTool.getLiveStatus?.({ scale: '1.5', sharpen: 0.6, denoise: 1.5, crf: 20 }, ctx),
    ).toBe('Sharpened Upscale · 1.5× Lanczos · Detail 0.6 · Denoise 1.5 · Quality CRF 20');
    expect(
      upscaleTool.getLiveStatus?.({ scale: '2', sharpen: 1.5, denoise: 2.0, crf: 18 }, ctx),
    ).toBe('Sharpened Upscale · 2× Lanczos · Detail 1.5 · Denoise 2.0 · Quality CRF 18');

    // Render standalone UpscaleAiTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'archival_720p.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave180',
      duration: 15,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'archival_720p.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={upscaleTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const crispBtn = screen.getByRole('button', { name: 'Crisp 2× Detail' });
    expect(crispBtn).toBeInTheDocument();
    fireEvent.click(crispBtn);
    expect(crispBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('2× Lanczos');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Detail 1.5');
  });
});

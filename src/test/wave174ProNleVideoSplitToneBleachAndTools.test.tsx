/**
 * Combined Wave 174 — Pro-NLE Phase 92: Lazy 100% Astryx VideoScopesPanel Split-Tone &
 * Film Bleach-Bypass UI + 2 Upgraded Standalone Video/Image Tools (FilmPrintTool & KodakPortraTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 174 — Pro-NLE Phase 92 Split-Tone & Bleach-Bypass UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Split-Tone & Bleach-Bypass panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onSplitToneChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoSplitToneBleachChange={onSplitToneChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-split-tone-bleach-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx Split-Tone & Bleach-Bypass panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-split-tone-bleach-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (no split-tone or bleach-bypass)');

    // Click Teal & Amber Cinema preset
    const cinemaBtn = screen.getByTestId('video-split-tone-bleach-preset-teal-amber-cinema');
    fireEvent.click(cinemaBtn);
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Cinema Split-Tone');
    expect(status.textContent).toContain('Shadows 202°/42%');
    expect(onSplitToneChange).toHaveBeenCalled();

    // Click Saving Silver Bleach preset
    const bleachBtn = screen.getByTestId('video-split-tone-bleach-preset-saving-silver-bleach');
    fireEvent.click(bleachBtn);
    expect(bleachBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cinemaBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Silver Bleach-Bypass');
    expect(status.textContent).toContain('Bleach 72%');

    // Verify all 6 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-split-tone-bleach-shadow-sat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-split-tone-bleach-highlight-sat-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-split-tone-bleach-amount-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-split-tone-bleach-contrast-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-split-tone-bleach-balance-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-split-tone-bleach-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-split-tone-bleach-reset'));
    expect(status.textContent).toBe('Bypass (no split-tone or bleach-bypass)');
    expect(bleachBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-split-tone-bleach-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-split-tone-bleach-status')).toBeNull();
  });

  it('verifies upgraded FilmPrintTool & KodakPortraTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const filmPrintTool = PRO_COLOR_CONFIGS.FilmPrintTool;
    const portraTool = PRO_COLOR_CONFIGS.KodakPortraTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // FilmPrintTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(filmPrintTool.presets).toHaveLength(4);
    expect(Object.isFrozen(filmPrintTool.presets)).toBe(true);
    for (const preset of filmPrintTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      filmPrintTool.getLiveStatus?.({ contrast: 1.24, saturation: 1.15, grain: 22, crf: 20 }, ctx),
    ).toBe(
      '35mm Film Print · High-Contrast Print (Contrast 1.24, Sat 1.15) · Grain 22 (Heavy Indie Grain) · Quality CRF 20',
    );
    expect(
      filmPrintTool.getLiveStatus?.({ contrast: 0.96, saturation: 0.85, grain: 0, crf: 21 }, ctx),
    ).toBe(
      '35mm Film Print · Soft Archival (Contrast 0.96, Sat 0.85) · Grain 0 (Grain-Free) · Quality CRF 21',
    );

    // KodakPortraTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(portraTool.presets).toHaveLength(4);
    expect(Object.isFrozen(portraTool.presets)).toBe(true);
    for (const preset of portraTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      portraTool.getLiveStatus?.({ warmth: 0.08, saturation: 0.98, grain: 6, crf: 19 }, ctx),
    ).toBe(
      'Kodak Portra 400 · Soft Pastel (Warmth 0.08, Sat 0.98) · Grain 6 (Portra 400 Fine) · Quality CRF 19',
    );
    expect(
      portraTool.getLiveStatus?.({ warmth: 0.26, saturation: 1.18, grain: 12, crf: 20 }, ctx),
    ).toBe(
      'Kodak Portra 400 · Golden Sunset (Warmth 0.26, Sat 1.18) · Grain 12 (Textured Analog) · Quality CRF 20',
    );

    // Render standalone FilmPrintTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'cinema_reel.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave174',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'cinema_reel.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={filmPrintTool} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const grittyBtn = screen.getByRole('button', { name: 'Gritty Indie 35mm' });
    expect(grittyBtn).toBeInTheDocument();
    fireEvent.click(grittyBtn);
    expect(grittyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('High-Contrast Print');
  });
});

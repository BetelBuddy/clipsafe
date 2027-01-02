/**
 * Combined Wave 168 — Pro-NLE Phase 86: Lazy 100% Astryx VideoScopesPanel Chromatic Aberration,
 * RGB Channel Shift & Lens Dispersion UI + 2 Upgraded Standalone Video Tools (GlitchTool & SolarizeTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 168 — Pro-NLE Phase 86 Chromatic Aberration UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Chromatic Aberration & Lens Dispersion panel in VideoScopesPanel preserving single role="status"', () => {
    const onChromaticChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoChromaticAberrationChange={onChromaticChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-chromatic-aberration-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const chromaStatus = screen.getByTestId('video-chromatic-aberration-status');
    expect(chromaStatus.getAttribute('aria-live')).toBe('polite');
    expect(chromaStatus.textContent).toBe('Bypass (no chromatic aberration)');

    // Click Subtle Vintage Lens preset
    const vintageBtn = screen.getByTestId(
      'video-chromatic-aberration-preset-subtle-vintage-lens',
    );
    fireEvent.click(vintageBtn);
    expect(vintageBtn.getAttribute('aria-pressed')).toBe('true');
    expect(chromaStatus.textContent).toContain('Radial Lens Dispersion');
    expect(chromaStatus.textContent).toContain('R +3.5px / B -3.5px');
    expect(chromaStatus.textContent).toContain('Falloff 75%');
    expect(onChromaticChange).toHaveBeenCalled();

    // Click Anamorphic Cinema Fringe preset
    const anamorphicBtn = screen.getByTestId(
      'video-chromatic-aberration-preset-anamorphic-cinema-fringe',
    );
    fireEvent.click(anamorphicBtn);
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(vintageBtn.getAttribute('aria-pressed')).toBe('false');
    expect(chromaStatus.textContent).toContain('Anamorphic Cyan/Red');
    expect(chromaStatus.textContent).toContain('R +6px / B -6.5px');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-chromatic-aberration-red-shift-slider'), {
      target: { value: '11.5' },
    });
    expect(chromaStatus.textContent).toContain('R +11.5px');

    fireEvent.change(screen.getByTestId('video-chromatic-aberration-blue-shift-slider'), {
      target: { value: '-10' },
    });
    expect(chromaStatus.textContent).toContain('B -10px');

    fireEvent.change(screen.getByTestId('video-chromatic-aberration-falloff-slider'), {
      target: { value: '42' },
    });
    expect(chromaStatus.textContent).toContain('Falloff 42%');

    fireEvent.change(screen.getByTestId('video-chromatic-aberration-mix-slider'), {
      target: { value: '68' },
    });
    expect(chromaStatus.textContent).toContain('Mix 68%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-chromatic-aberration-reset'));
    expect(chromaStatus.textContent).toBe('Bypass (no chromatic aberration)');
    expect(anamorphicBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-chromatic-aberration-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-chromatic-aberration-status')).toBeNull();
  });

  it('verifies upgraded GlitchTool & SolarizeTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const glitch = COLOR_FILTERS_CONFIGS.GlitchTool;
    const solarize = COLOR_FILTERS_CONFIGS.SolarizeTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(glitch.presets).toHaveLength(4);
    expect(Object.isFrozen(glitch.presets)).toBe(true);
    for (const preset of glitch.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      glitch.getLiveStatus?.(
        { offset: 14, noise: 18, contrast: 1.25, scanlines: true, crf: 20 },
        ctx,
      ),
    ).toBe(
      'RGB Glitch (Cyberpunk) · Shift: 14px · Static: 18 · Contrast: 1.25× · CRT Scanlines: On · CRF 20',
    );
    expect(
      glitch.getLiveStatus?.(
        { offset: 28, noise: 35, contrast: 1.4, scanlines: false, crf: 19 },
        ctx,
      ),
    ).toBe(
      'RGB Glitch (Corrupted Signal) · Shift: 28px · Static: 35 · Contrast: 1.40× · CRT Scanlines: Off · CRF 19',
    );

    expect(solarize.presets).toHaveLength(4);
    expect(Object.isFrozen(solarize.presets)).toBe(true);
    for (const preset of solarize.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(solarize.getLiveStatus?.({ threshold: 176, saturation: 1.0, crf: 20 }, ctx)).toBe(
      'Solarize · Threshold 176 (Highlight Accent) · Saturation 1.0× · Quality CRF 20',
    );
    expect(solarize.getLiveStatus?.({ threshold: 64, saturation: 1.5, crf: 18 }, ctx)).toBe(
      'Solarize · Threshold 64 (Deep Inversion) · Saturation 1.5× · Quality CRF 18',
    );

    // Render standalone GlitchTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave168',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={glitch} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const cyberBtn = screen.getByRole('button', { name: 'Cyberpunk' });
    expect(cyberBtn).toBeInTheDocument();
    fireEvent.click(cyberBtn);
    expect(cyberBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'RGB Glitch (Cyberpunk) · Shift: 14px',
    );
  });
});

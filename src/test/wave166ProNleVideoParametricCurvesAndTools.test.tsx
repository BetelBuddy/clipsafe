/**
 * Combined Wave 166 — Pro-NLE Phase 84: Lazy 100% Astryx VideoScopesPanel Parametric RGB & Luma
 * Spline Curves UI + 2 Upgraded Standalone Video Tools (BlurTool & FilmGrainTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 166 — Pro-NLE Phase 84 Parametric RGB & Luma Spline Curves UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Parametric RGB & Luma Spline Curves panel in VideoScopesPanel preserving single role="status"', () => {
    const onCurvesChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoParametricCurvesChange={onCurvesChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-parametric-curves-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const curvesStatus = screen.getByTestId('video-parametric-curves-status');
    expect(curvesStatus.getAttribute('aria-live')).toBe('polite');
    expect(curvesStatus.textContent).toBe('Bypass (no parametric curves grade)');

    // Click Cinematic Film Toe/Shoulder preset
    const cinematicBtn = screen.getByTestId(
      'video-parametric-curves-preset-cinematic-film-toe-shoulder',
    );
    fireEvent.click(cinematicBtn);
    expect(cinematicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(curvesStatus.textContent).toContain('Master Luma S-Curve');
    expect(curvesStatus.textContent).toContain('Shadows -16');
    expect(curvesStatus.textContent).toContain('BP 0.03 / WP 0.96');
    expect(onCurvesChange).toHaveBeenCalled();

    // Click Faded Matte Editorial preset
    const matteBtn = screen.getByTestId(
      'video-parametric-curves-preset-faded-matte-editorial',
    );
    fireEvent.click(matteBtn);
    expect(matteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cinematicBtn.getAttribute('aria-pressed')).toBe('false');
    expect(curvesStatus.textContent).toContain('Faded Matte Film Toe');
    expect(curvesStatus.textContent).toContain('BP 0.11 / WP 0.91');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-parametric-curves-shadows-slider'), {
      target: { value: '-22' },
    });
    expect(curvesStatus.textContent).toContain('Shadows -22');

    fireEvent.change(screen.getByTestId('video-parametric-curves-highlights-slider'), {
      target: { value: '24' },
    });
    expect(curvesStatus.textContent).toContain('Highlights +24');

    fireEvent.change(screen.getByTestId('video-parametric-curves-black-point-slider'), {
      target: { value: '0.14' },
    });
    expect(curvesStatus.textContent).toContain('BP 0.14');

    fireEvent.change(screen.getByTestId('video-parametric-curves-mix-slider'), {
      target: { value: '70' },
    });
    expect(curvesStatus.textContent).toContain('Mix 70%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-parametric-curves-reset'));
    expect(curvesStatus.textContent).toBe('Bypass (no parametric curves grade)');
    expect(matteBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-parametric-curves-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-parametric-curves-status')).toBeNull();
  });

  it('verifies upgraded BlurTool & FilmGrainTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const blur = COLOR_FILTERS_CONFIGS.BlurTool;
    const grain = COLOR_FILTERS_CONFIGS.FilmGrainTool;
    const ctx = {
      duration: 14,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(blur.presets).toHaveLength(4);
    expect(Object.isFrozen(blur.presets)).toBe(true);
    for (const preset of blur.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(blur.getLiveStatus?.({ type: 'gblur', intensity: 12, crf: 20 }, ctx)).toBe(
      'Gaussian Blur · Strength: 12px (Privacy Blur) · CRF 20',
    );
    expect(blur.getLiveStatus?.({ type: 'boxblur', intensity: 24, crf: 22 }, ctx)).toBe(
      'Box Blur · Strength: 24px (Heavy Censorship) · CRF 22',
    );

    expect(grain.presets).toHaveLength(4);
    expect(Object.isFrozen(grain.presets)).toBe(true);
    for (const preset of grain.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(grain.getLiveStatus?.({ strength: 14, flags: 't+a', crf: 20 }, ctx)).toBe(
      'Grain Strength: 14 · Averaged Soft (Soft Documentary) · CRF 20',
    );
    expect(grain.getLiveStatus?.({ strength: 22, flags: 't', crf: 19 }, ctx)).toBe(
      'Grain Strength: 22 · Gritty Fine (16mm) (Classic 16mm) · CRF 19',
    );

    // Render standalone FilmGrainTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave166',
      duration: 14,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={grain} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const fineBtn = screen.getByRole('button', { name: 'Fine 35mm' });
    expect(fineBtn).toBeInTheDocument();
    fireEvent.click(fineBtn);
    expect(fineBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'Grain Strength: 10 · Organic Uniform (35mm) (Fine 35mm)',
    );
  });
});

/**
 * Combined Wave 160 — Pro-NLE Phase 78: Lazy 100% Astryx VideoScopesPanel Selective HSL
 * Color Qualifier UI + 2 Upgraded Standalone Video/Color Tools (SepiaTool & DuotoneTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 160 — Pro-NLE Phase 78 Selective HSL UI & Standalone Video/Color Tool Upgrades', () => {
  it('renders 100% Astryx Selective HSL Qualifier panel in VideoScopesPanel preserving single role="status"', () => {
    const onHslChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoSelectiveHslChange={onHslChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-selective-hsl-qualifier-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const hslStatus = screen.getByTestId('video-selective-hsl-qualifier-status');
    expect(hslStatus.getAttribute('aria-live')).toBe('polite');
    expect(hslStatus.textContent).toBe('Bypass (no selective HSL)');

    // Click preset button
    const skyBtn = screen.getByTestId('video-selective-hsl-preset-cinematic-sky-teal');
    fireEvent.click(skyBtn);
    expect(skyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hslStatus.textContent).toContain('Teal Sky Enhance');
    expect(hslStatus.textContent).toContain('Target 210°');
    expect(onHslChange).toHaveBeenCalled();

    // Toggle Matte preview
    const matteBtn = screen.getByTestId('video-selective-hsl-matte-toggle');
    expect(matteBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(matteBtn);
    expect(matteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(hslStatus.textContent).toContain('Matte Preview');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-selective-hsl-target-hue-slider'), {
      target: { value: '120' },
    });
    expect(hslStatus.textContent).toContain('Target 120°');

    fireEvent.change(screen.getByTestId('video-selective-hsl-hue-shift-slider'), {
      target: { value: '45' },
    });
    expect(hslStatus.textContent).toContain('Hue +45°');

    fireEvent.change(screen.getByTestId('video-selective-hsl-sat-shift-slider'), {
      target: { value: '30' },
    });
    expect(hslStatus.textContent).toContain('Sat +30%');

    fireEvent.change(screen.getByTestId('video-selective-hsl-feather-slider'), {
      target: { value: '50' },
    });
    expect(hslStatus.textContent).toContain('Feather 50%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-selective-hsl-reset'));
    expect(hslStatus.textContent).toBe('Bypass (no selective HSL)');
    expect(matteBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-selective-hsl-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-selective-hsl-qualifier-status')).toBeNull();
  });

  it('verifies upgraded SepiaTool & DuotoneTool have 4 deeply frozen presets and ReadonlyMap telemetry', () => {
    const sepia = COLOR_FILTERS_CONFIGS.SepiaTool;
    const duotone = COLOR_FILTERS_CONFIGS.DuotoneTool;
    const ctx = {
      duration: 12,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(sepia.presets).toHaveLength(4);
    expect(Object.isFrozen(sepia.presets)).toBe(true);
    for (const preset of sepia.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(sepia.getLiveStatus?.({ intensity: 1.0, contrast: 1.3, crf: 20 }, ctx)).toBe(
      'Sepia Tone (Deep Daguerreotype) · Intensity: 100% · Contrast: 1.30× · CRF 20',
    );
    expect(sepia.getLiveStatus?.({ intensity: 0.45, contrast: 1.0, crf: 22 }, ctx)).toBe(
      'Sepia Tone (Warm Nostalgia) · Intensity: 45% · Contrast: 1.00× · CRF 22',
    );

    expect(duotone.presets).toHaveLength(4);
    expect(Object.isFrozen(duotone.presets)).toBe(true);
    for (const preset of duotone.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(duotone.getLiveStatus?.({ preset: 'sunset', contrast: 1.3, crf: 19 }, ctx)).toBe(
      'Duotone: Sunset Navy & Orange · 1.30× contrast (Balanced Poster) · CRF 19',
    );
    expect(duotone.getLiveStatus?.({ preset: 'crimson', contrast: 1.45, crf: 22 }, ctx)).toBe(
      'Duotone: Crimson & Cream · 1.45× contrast (High-Contrast Print) · CRF 22',
    );

    // Render standalone DuotoneTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave160',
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
          <GenericFilterTool config={duotone} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const emeraldBtn = screen.getByRole('button', { name: 'Emerald Gold' });
    expect(emeraldBtn).toBeInTheDocument();
    fireEvent.click(emeraldBtn);
    expect(emeraldBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'Duotone: Emerald & Gold · 1.25× contrast (Balanced Poster)',
    );
  });
});

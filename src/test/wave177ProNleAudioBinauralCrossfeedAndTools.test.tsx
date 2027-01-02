/**
 * Combined Wave 177 — Pro-NLE Phase 95 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (HorizonLevelTool & FlickerRemoveTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

describe('Wave 177 — Lazy AudioMixerPanel 100% Astryx Binaural Headphone Crossfeed UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioBinauralCrossfeedChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-binaural-crossfeed-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Phase 95 panel + 4 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(4);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-binaural-crossfeed-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry headphone monitor)');

    // Select Mastering Reference BS2B preset
    const bs2bBtn = screen.getByTestId(
      'audio-binaural-crossfeed-preset-mastering-reference-bs2b',
    );
    fireEvent.click(bs2bBtn);
    expect(bs2bBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Bauer BS2B 700 Hz/);
    expect(statusLine).toHaveTextContent(/700 Hz/);
    expect(statusLine).toHaveTextContent(/Feed 4\.5 dB/);
    expect(statusLine).toHaveTextContent(/Mix 85%/);
    expect(onChange).toHaveBeenCalled();

    // Select Nearfield 30° Speakers preset
    const nearfieldBtn = screen.getByTestId(
      'audio-binaural-crossfeed-preset-nearfield-30deg-speakers',
    );
    fireEvent.click(nearfieldBtn);
    expect(nearfieldBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bs2bBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Nearfield Speaker Sim/);
    expect(statusLine).toHaveTextContent(/850 Hz/);
    expect(statusLine).toHaveTextContent(/30°/);

    // Adjust Astryx Speaker Angle Slider via keyboard ArrowRight (clears active preset & updates angle)
    const angleSliderRoot = screen.getByTestId('audio-binaural-crossfeed-angle-slider');
    const angleThumb = within(angleSliderRoot).getByRole('slider');
    fireEvent.keyDown(angleThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/31°/);
    expect(nearfieldBtn).toHaveAttribute('aria-pressed', 'false');

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-binaural-crossfeed-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry headphone monitor)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-binaural-crossfeed-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-binaural-crossfeed-cutoff-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 177 — 2 Upgraded Standalone Media Tools (HorizonLevelTool & FlickerRemoveTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on HorizonLevelTool & FlickerRemoveTool', () => {
    const horizonLevel = STABILIZE_AI_CONFIGS.HorizonLevelTool;
    const flickerRemove = STABILIZE_AI_CONFIGS.FlickerRemoveTool;

    for (const tool of [horizonLevel, flickerRemove]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(20);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const dummyCtx = {
      duration: 30,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(horizonLevel.getLiveStatus?.({ angle: 1.5, autoZoom: true }, dummyCtx)).toBe(
      'Horizon Level · +1.5° (Subtle Tilt) · Auto-zoom 103%',
    );
    expect(horizonLevel.getLiveStatus?.({ angle: 8, autoZoom: false }, dummyCtx)).toBe(
      'Horizon Level · +8.0° (Dutch Angle) · No auto-crop (black corners)',
    );

    expect(flickerRemove.getLiveStatus?.({ size: 5, mode: 'am' }, dummyCtx)).toBe(
      'Deflicker · 5-frame window (LED / Indoor) · Arithmetic Mean',
    );
    expect(flickerRemove.getLiveStatus?.({ size: 15, mode: 'gm' }, dummyCtx)).toBe(
      'Deflicker · 15-frame window (Timelapse Smooth) · Geometric Mean (Smooth)',
    );
    expect(flickerRemove.getLiveStatus?.({ size: 11, mode: 'median' }, dummyCtx)).toBe(
      'Deflicker · 11-frame window (Fluorescent 60Hz) · Median (Spike Resistant)',
    );
  });
});

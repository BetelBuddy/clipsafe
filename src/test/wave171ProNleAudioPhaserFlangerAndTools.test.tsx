/**
 * Combined Wave 171 — Pro-NLE Phase 89 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (ExtractFramesTool & DeinterlaceTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

describe('Wave 171 — Lazy AudioMixerPanel 100% Astryx Stereo Phaser, Flanger & Comb UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioPhaserFlangerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-phaser-flanger-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Phase 89 panel + 4 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(4);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-phaser-flanger-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry phaser/flanger)');

    // Select Classic Analog Phaser preset
    const phaserBtn = screen.getByTestId('audio-phaser-flanger-preset-classic-analog-phaser');
    fireEvent.click(phaserBtn);
    expect(phaserBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Vintage 4-Stage Phaser/);
    expect(statusLine).toHaveTextContent(/0\.65 Hz/);
    expect(statusLine).toHaveTextContent(/Depth 68%/);
    expect(statusLine).toHaveTextContent(/FB \+45%/);
    expect(statusLine).toHaveTextContent(/Mix 50%/);
    expect(onChange).toHaveBeenCalled();

    // Select Jet Sweep Flanger preset
    const flangerBtn = screen.getByTestId('audio-phaser-flanger-preset-jet-sweep-flanger');
    fireEvent.click(flangerBtn);
    expect(flangerBtn).toHaveAttribute('aria-pressed', 'true');
    expect(phaserBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Jet Through-Zero Flanger/);
    expect(statusLine).toHaveTextContent(/FB -58%/);

    // Adjust Astryx Slider via keyboard ArrowRight (clears active preset & updates value)
    const depthSliderRoot = screen.getByTestId('audio-phaser-flanger-depth-slider');
    const depthThumb = within(depthSliderRoot).getByRole('slider');
    fireEvent.keyDown(depthThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Depth 83%/);
    expect(flangerBtn).toHaveAttribute('aria-pressed', 'false');

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-phaser-flanger-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry phaser/flanger)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-phaser-flanger-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-phaser-flanger-rate-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 171 — 2 Upgraded Standalone Media Tools (ExtractFramesTool & DeinterlaceTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on ExtractFramesTool & DeinterlaceTool', () => {
    const extractFrames = FORMAT_SOCIAL_CONFIGS.ExtractFramesTool;
    const deinterlace = FORMAT_SOCIAL_CONFIGS.DeinterlaceTool;

    for (const tool of [extractFrames, deinterlace]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const dummyCtx = {
      duration: 60,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      extractFrames.getLiveStatus?.({ fps: 4, format: 'png', width: 1920 }, dummyCtx),
    ).toBe('Frame Export · 4.0 fps · Lossless PNG · 1920px max width · ZIP archive');
    expect(
      extractFrames.getLiveStatus?.({ fps: 0.5, format: 'jpg', width: 0 }, dummyCtx),
    ).toBe('Frame Export · 0.5 fps · JPEG · Original resolution · ZIP archive');

    expect(
      deinterlace.getLiveStatus?.({ mode: '1', parity: '-1', deint: 'all' }, dummyCtx),
    ).toBe('YADIF · Send Field (2× Bob) · Auto Field Order · All Frames');
    expect(
      deinterlace.getLiveStatus?.({ mode: '1', parity: '1', deint: 'interlaced' }, dummyCtx),
    ).toBe('YADIF · Send Field (2× Bob) · Bottom Field First (BFF) · Interlaced Only');
  });
});

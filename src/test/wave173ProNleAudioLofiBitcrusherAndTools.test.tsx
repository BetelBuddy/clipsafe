/**
 * Combined Wave 173 — Pro-NLE Phase 91 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio/Media Tools (SlowMotionTool & TimelapseTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

describe('Wave 173 — Lazy AudioMixerPanel 100% Astryx Bitcrusher & Lo-Fi Vinyl UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioLofiBitcrusherChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-lofi-bitcrusher-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Phase 91 panel + 4 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(4);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-lofi-bitcrusher-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry bitcrusher/lo-fi)');

    // Select Classic 12-Bit Sampler preset
    const samplerBtn = screen.getByTestId('audio-lofi-bitcrusher-preset-classic-12bit-sampler');
    fireEvent.click(samplerBtn);
    expect(samplerBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Retro 8-Bit Crush/);
    expect(statusLine).toHaveTextContent(/12-bit/);
    expect(statusLine).toHaveTextContent(/3× SR/);
    expect(statusLine).toHaveTextContent(/Mix 70%/);
    expect(onChange).toHaveBeenCalled();

    // Select Vinyl Dust & Crackle preset
    const vinylBtn = screen.getByTestId('audio-lofi-bitcrusher-preset-vinyl-dust-crackle');
    fireEvent.click(vinylBtn);
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'true');
    expect(samplerBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Lo-Fi Vinyl Warmth/);
    expect(statusLine).toHaveTextContent(/Crackle 48%/);

    // Adjust Astryx Slider via keyboard ArrowRight (clears active preset & updates value)
    const crackleSliderRoot = screen.getByTestId('audio-lofi-bitcrusher-crackle-slider');
    const crackleThumb = within(crackleSliderRoot).getByRole('slider');
    fireEvent.keyDown(crackleThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Crackle 49%/);
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'false');

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-lofi-bitcrusher-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry bitcrusher/lo-fi)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-lofi-bitcrusher-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-lofi-bitcrusher-bitdepth-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 173 — 2 Upgraded Standalone Audio/Media Tools (SlowMotionTool & TimelapseTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on SlowMotionTool & TimelapseTool', () => {
    const slowMotion = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SlowMotionTool;
    const timelapse = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.TimelapseTool;

    for (const tool of [slowMotion, timelapse]) {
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
      slowMotion.getLiveStatus?.(
        { speed: '0.5', smoothBlend: true, outFps: '60', keepAudio: true },
        dummyCtx,
      ),
    ).toBe(
      'Slow Motion: 0.5× speed (Cinematic 2× Slow) · 60 fps frame blend · pitch-preserved audio · Est. 120.0s output',
    );
    expect(
      slowMotion.getLiveStatus?.(
        { speed: '0.25', smoothBlend: false, outFps: '30', keepAudio: false },
        dummyCtx,
      ),
    ).toBe(
      'Slow Motion: 0.25× speed (Dramatic 4× Slow) · native frames · muted · Est. 240.0s output',
    );

    expect(
      timelapse.getLiveStatus?.({ speed: '16', fps: '60', keepAudio: false }, dummyCtx),
    ).toBe('Timelapse: 16× speedup (Hyperlapse) · 60 fps · muted · Est. 3.8s output');
    expect(
      timelapse.getLiveStatus?.({ speed: '4', fps: '30', keepAudio: true }, dummyCtx),
    ).toBe('Timelapse: 4× speedup (Smooth Fast) · 30 fps · sped-up audio · Est. 15.0s output');
  });
});

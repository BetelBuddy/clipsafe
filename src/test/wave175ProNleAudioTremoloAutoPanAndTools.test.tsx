/**
 * Combined Wave 175 — Pro-NLE Phase 93 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (ShakeReduceTool & RollingShutterFixTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

describe('Wave 175 — Lazy AudioMixerPanel 100% Astryx Tremolo & Auto-Pan Gate UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioTremoloAutoPanChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-tremolo-auto-pan-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Phase 93 panel + 4 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(4);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-tremolo-auto-pan-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry tremolo/auto-pan)');

    // Select Vintage Amp Tremolo preset
    const vintageBtn = screen.getByTestId('audio-tremolo-auto-pan-preset-vintage-amp-tremolo');
    fireEvent.click(vintageBtn);
    expect(vintageBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Sine Tremolo/);
    expect(statusLine).toHaveTextContent(/4\.5 Hz/);
    expect(statusLine).toHaveTextContent(/Depth 62%/);
    expect(statusLine).toHaveTextContent(/Mix 80%/);
    expect(onChange).toHaveBeenCalled();

    // Select Synced 16th Chopper preset
    const chopperBtn = screen.getByTestId('audio-tremolo-auto-pan-preset-synced-16th-chopper');
    fireEvent.click(chopperBtn);
    expect(chopperBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vintageBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Trance Rhythmic Gate/);
    expect(statusLine).toHaveTextContent(/Depth 95%/);

    // Adjust Astryx Depth Slider via keyboard ArrowRight (clears active preset & updates value)
    const depthSliderRoot = screen.getByTestId('audio-tremolo-auto-pan-depth-slider');
    const depthThumb = within(depthSliderRoot).getByRole('slider');
    fireEvent.keyDown(depthThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Depth 96%/);
    expect(chopperBtn).toHaveAttribute('aria-pressed', 'false');

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-tremolo-auto-pan-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry tremolo/auto-pan)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-tremolo-auto-pan-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-tremolo-auto-pan-rate-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 175 — 2 Upgraded Standalone Media Tools (ShakeReduceTool & RollingShutterFixTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on ShakeReduceTool & RollingShutterFixTool', () => {
    const shakeReduce = STABILIZE_AI_CONFIGS.ShakeReduceTool;
    const rollingShutter = STABILIZE_AI_CONFIGS.RollingShutterFixTool;

    for (const tool of [shakeReduce, rollingShutter]) {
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

    expect(shakeReduce.getLiveStatus?.({ strength: 8, cropZoom: 1.02 }, dummyCtx)).toBe(
      'Micro-Shake Reduce · 8px damping (Light Tripod) · 1.02× edge crop',
    );
    expect(shakeReduce.getLiveStatus?.({ strength: 28, cropZoom: 1.08 }, dummyCtx)).toBe(
      'Micro-Shake Reduce · 28px damping (Drone Vibration) · 1.08× edge crop',
    );

    expect(rollingShutter.getLiveStatus?.({ warp: 0.08, deshake: 12 }, dummyCtx)).toBe(
      'Rolling Shutter Fix: 0.08 edge warp correction (Phone Panning) · 12px wobble damping',
    );
    expect(rollingShutter.getLiveStatus?.({ warp: 0.22, deshake: 24 }, dummyCtx)).toBe(
      'Rolling Shutter Fix: 0.22 edge warp correction (Drone Prop Wobble) · 24px wobble damping',
    );
  });
});

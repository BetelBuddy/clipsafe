/**
 * Combined Wave 183 — Pro-NLE Phase 101 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (FalseColorTool & ZebraStripesTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

describe('Wave 183 — Lazy AudioMixerPanel 100% Astryx Sub-Octave Synth & Octave Shimmer UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioSubOctaveShimmerChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-sub-octave-shimmer-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 101 panel + 6 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(6);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-sub-octave-shimmer-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo bus)');

    // Select Cinematic Sub Drop preset
    const subDropBtn = screen.getByTestId('audio-sub-octave-shimmer-preset-cinematic-sub-drop');
    fireEvent.click(subDropBtn);
    expect(subDropBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Cinema LFE Boom/);
    expect(statusLine).toHaveTextContent(/Sub 76%/);
    expect(statusLine).toHaveTextContent(/Xover 110 Hz/);
    expect(statusLine).toHaveTextContent(/Mix 68%/);
    expect(onChange).toHaveBeenCalled();

    // Select Ambient Octave Shimmer preset
    const shimmerBtn = screen.getByTestId(
      'audio-sub-octave-shimmer-preset-ambient-octave-shimmer',
    );
    fireEvent.click(shimmerBtn);
    expect(shimmerBtn).toHaveAttribute('aria-pressed', 'true');
    expect(subDropBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Octave-Up Shimmer/);
    expect(statusLine).toHaveTextContent(/Shimmer 78%/);
    expect(statusLine).toHaveTextContent(/Mix 64%/);

    // Switch mode directly via mode button
    const dualModeBtn = screen.getByTestId('audio-sub-octave-shimmer-mode-dual-octave-synth');
    fireEvent.click(dualModeBtn);
    expect(dualModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(shimmerBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Dual-Octave Synth/);

    // Adjust Wet Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-sub-octave-shimmer-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 65%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-sub-octave-shimmer-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo bus)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-sub-octave-shimmer-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-sub-octave-shimmer-sub-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 183 — 2 Upgraded Standalone Media Tools (FalseColorTool & ZebraStripesTool)', () => {
  it('freezes 4 studio presets with descriptions and exposes ReadonlyMap-backed getLiveStatus on FalseColorTool & ZebraStripesTool', () => {
    const falseColorTool = PRO_COLOR_CONFIGS.FalseColorTool;
    const zebraTool = PRO_COLOR_CONFIGS.ZebraStripesTool;

    for (const tool of [falseColorTool, zebraTool]) {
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

    expect(
      falseColorTool.getLiveStatus?.({ preset: 'viridis', contrast: 1.0, crf: 20 }, dummyCtx),
    ).toBe('False Color Exposure · Viridis (Exposure Zones) · Neutral Gain (1.00×) · Quality CRF 20');
    expect(
      falseColorTool.getLiveStatus?.({ preset: 'turbo', contrast: 1.35, crf: 18 }, dummyCtx),
    ).toBe(
      'False Color Exposure · Turbo (High Precision) · High-Gain Clip Check (1.35×) · Quality CRF 18',
    );

    expect(
      zebraTool.getLiveStatus?.({ ire: 90, highlightMode: 'red', crf: 20 }, dummyCtx),
    ).toBe('Zebra Clipping Monitor · 90% IRE (Broadcast Safe) · Bright Red Alert · Quality CRF 20');
    expect(
      zebraTool.getLiveStatus?.({ ire: 100, highlightMode: 'white', crf: 18 }, dummyCtx),
    ).toBe(
      'Zebra Clipping Monitor · 100% IRE (Peak Clipping Alert) · Pure White Blowout · Quality CRF 18',
    );
  });
});

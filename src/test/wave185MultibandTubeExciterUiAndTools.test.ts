/**
 * Combined Wave 185 — Pro-NLE Phase 103 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (MirrorTool & EmbossTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

describe('Wave 185 — Lazy AudioMixerPanel 100% Astryx Multiband Stereo Exciter & Air Sculptor UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioMultibandTubeExciterChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-multiband-tube-exciter-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 103 panel + 6 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(6);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-multiband-tube-exciter-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (flat response)');

    // Select Broadcast Vocal Sheen preset
    const vocalBtn = screen.getByTestId(
      'audio-multiband-tube-exciter-preset-broadcast-vocal-sheen',
    );
    fireEvent.click(vocalBtn);
    expect(vocalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Triode Vocal Air/);
    expect(statusLine).toHaveTextContent(/Xover 3400 Hz/);
    expect(statusLine).toHaveTextContent(/Even 64%/);
    expect(statusLine).toHaveTextContent(/Air \+4\.5 dB/);
    expect(statusLine).toHaveTextContent(/Mix 58%/);
    expect(onChange).toHaveBeenCalled();

    // Select Crispy Podcast Air preset
    const podcastBtn = screen.getByTestId(
      'audio-multiband-tube-exciter-preset-crispy-podcast-air',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vocalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Master Sparkle Sheen/);
    expect(statusLine).toHaveTextContent(/Xover 4800 Hz/);
    expect(statusLine).toHaveTextContent(/Mix 64%/);

    // Switch mode directly via mode button
    const tapeModeBtn = screen.getByTestId(
      'audio-multiband-tube-exciter-mode-tape-mid-presence',
    );
    fireEvent.click(tapeModeBtn);
    expect(tapeModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Tape Mid Presence/);

    // Adjust Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-multiband-tube-exciter-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 65%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-multiband-tube-exciter-reset'));
    expect(statusLine).toHaveTextContent('Bypass (flat response)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-multiband-tube-exciter-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-multiband-tube-exciter-crossover-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 185 — 2 Upgraded Standalone Media Tools (MirrorTool & EmbossTool)', () => {
  it('freezes 4 studio presets with descriptions and exposes ReadonlyMap-backed getLiveStatus on MirrorTool & EmbossTool', () => {
    const mirrorTool = COLOR_FILTERS_CONFIGS.MirrorTool;
    const embossTool = COLOR_FILTERS_CONFIGS.EmbossTool;

    for (const tool of [mirrorTool, embossTool]) {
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
      mirrorTool.getLiveStatus?.({ direction: 'left-right', crf: 22 }, dummyCtx),
    ).toBe('Mirror Symmetry · Left → Right Mirror · Quality CRF 22');
    expect(
      mirrorTool.getLiveStatus?.({ direction: 'quad', crf: 18 }, dummyCtx),
    ).toBe('Mirror Symmetry · 4-Way Kaleidoscope Quad · Quality CRF 18');

    expect(
      embossTool.getLiveStatus?.({ strength: 'medium', grayscale: false, crf: 20 }, dummyCtx),
    ).toBe('Emboss Relief · Standard 3D · Color Relief · Quality CRF 20');
    expect(
      embossTool.getLiveStatus?.({ strength: 'strong', grayscale: true, crf: 18 }, dummyCtx),
    ).toBe('Emboss Relief · Deep Sculpted · Grayscale Stone · Quality CRF 18');
  });
});

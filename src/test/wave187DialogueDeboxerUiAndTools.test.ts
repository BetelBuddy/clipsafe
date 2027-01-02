/**
 * Combined Wave 187 — Pro-NLE Phase 105 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (OilPaintTool & PencilSketchTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

describe('Wave 187 — Lazy AudioMixerPanel 100% Astryx Dialogue De-Boxer & Vocal Clarity UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioDialogueDeboxerClarityChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-dialogue-deboxer-clarity-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 105 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-dialogue-deboxer-clarity-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (flat response)');

    // Select Podcast De-Box Clean preset
    const podcastBtn = screen.getByTestId(
      'audio-dialogue-deboxer-clarity-preset-podcast-debox-clean',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Room De-Box 250 Hz/);
    expect(statusLine).toHaveTextContent(/HPF 80 Hz/);
    expect(statusLine).toHaveTextContent(/Box 250 Hz \(-5\.5 dB\)/);
    expect(statusLine).toHaveTextContent(/Clarity \+3\.0 dB/);
    expect(statusLine).toHaveTextContent(/Mix 82%/);
    expect(onChange).toHaveBeenCalled();

    // Select Lavalier Mic Rescue preset
    const lavBtn = screen.getByTestId('audio-dialogue-deboxer-clarity-preset-lavalier-mic-rescue');
    fireEvent.click(lavBtn);
    expect(lavBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Lavalier Chest Rescue/);
    expect(statusLine).toHaveTextContent(/HPF 100 Hz/);
    expect(statusLine).toHaveTextContent(/Mix 88%/);

    // Switch mode directly via mode button
    const nasalModeBtn = screen.getByTestId('audio-dialogue-deboxer-clarity-mode-nasal-honk-1khz');
    fireEvent.click(nasalModeBtn);
    expect(nasalModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lavBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Nasal Honk 1 kHz/);

    // Adjust Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-dialogue-deboxer-clarity-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 89%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-dialogue-deboxer-clarity-reset'));
    expect(statusLine).toHaveTextContent('Bypass (flat response)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-dialogue-deboxer-clarity-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-dialogue-deboxer-clarity-hpf-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 187 — 2 Upgraded Standalone Media Tools (OilPaintTool & PencilSketchTool)', () => {
  it('freezes 4 studio presets with descriptions and exposes ReadonlyMap-backed getLiveStatus on OilPaintTool & PencilSketchTool', () => {
    const oilPaintTool = COLOR_FILTERS_CONFIGS.OilPaintTool;
    const pencilSketchTool = COLOR_FILTERS_CONFIGS.PencilSketchTool;

    for (const tool of [oilPaintTool, pencilSketchTool]) {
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
      oilPaintTool.getLiveStatus?.({ radius: 2, saturation: 1.15, edgeBoost: 1.1 }, dummyCtx),
    ).toBe('Oil Paint · Subtle Wash (Radius 2) · Pigment 1.15× · Brush Detail 1.1');
    expect(
      oilPaintTool.getLiveStatus?.({ radius: 10, saturation: 1.9, edgeBoost: 2.6 }, dummyCtx),
    ).toBe('Oil Paint · Heavy Impasto (Radius 10) · Pigment 1.90× · Brush Detail 2.6');

    expect(
      pencilSketchTool.getLiveStatus?.({ detail: 0.08, darkness: 1.3 }, dummyCtx),
    ).toBe('Pencil Sketch · 0.08 line detail · 1.30× darkness (Balanced Sketch)');
    expect(
      pencilSketchTool.getLiveStatus?.({ detail: 0.12, darkness: 1.9 }, dummyCtx),
    ).toBe('Pencil Sketch · 0.12 line detail · 1.90× darkness (Bold Charcoal)');
  });
});

/**
 * Combined Wave 229 — Pro-NLE Phase 147
 * Lazy 100% Astryx AudioFletcherMunsonContourPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in colorFilters.ts (VintageTool & BlackWhiteTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 229 — Lazy AudioMixerPanel 100% Astryx Fletcher-Munson Contour & Monitor Cal UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioFletcherMunsonContourChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-fletcher-munson-contour-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle
    const toggleBtn = screen.getByTestId('audio-fletcher-munson-contour-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside Phase 147 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-fletcher-munson-contour-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (Fletcher-Munson contour off)');

    // Select Late-Night 60 dB Contour preset
    const lateNightBtn = screen.getByTestId(
      'audio-fletcher-munson-contour-preset-late-night-60db-contour',
    );
    fireEvent.click(lateNightBtn);
    expect(lateNightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Late-Night Low SPL/);
    expect(statusLine).toHaveTextContent(/85→60 dB/);
    expect(statusLine).toHaveTextContent(/Mix 90%/);
    expect(onChange).toHaveBeenCalled();

    // Select Studio 79 dB Nearfield preset
    const nearfieldBtn = screen.getByTestId(
      'audio-fletcher-munson-contour-preset-studio-79db-nearfield',
    );
    fireEvent.click(nearfieldBtn);
    expect(nearfieldBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lateNightBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Nearfield Monitor Cal/);
    expect(statusLine).toHaveTextContent(/85→79 dB/);

    // Switch mode directly via aria-pressed mode button
    const broadcastModeBtn = screen.getByTestId(
      'audio-fletcher-munson-contour-mode-broadcast-85db-reference',
    );
    fireEvent.click(broadcastModeBtn);
    expect(broadcastModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Broadcast 85 dB Ref/);

    // Adjust Listening SPL slider via keyboard ArrowRight (79 -> 80)
    const listenSliderRoot = screen.getByTestId(
      'audio-fletcher-munson-contour-listen-spl-slider',
    );
    const listenThumb = within(listenSliderRoot).getByRole('slider');
    fireEvent.keyDown(listenThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/85→80 dB/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-fletcher-munson-contour-reset'));
    expect(statusLine).toHaveTextContent('Bypass (Fletcher-Munson contour off)');
    expect(broadcastModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-fletcher-munson-contour-listen-spl-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 229 — 2 Upgraded Standalone Tools in colorFilters.ts (VintageTool & BlackWhiteTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const vintageTool = COLOR_FILTERS_CONFIGS.VintageTool;
    const bwTool = COLOR_FILTERS_CONFIGS.BlackWhiteTool;

    for (const tool of [vintageTool, bwTool]) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      expect(typeof tool.getLiveStatus).toBe('function');

      const descriptions = new Set<string>();
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(40);
        descriptions.add(preset.description ?? '');
      }
      expect(descriptions.size).toBe(4);
    }

    const ctx = {
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      vintageTool.getLiveStatus?.(
        { intensity: 0.75, grain: 26, vignette: 0.55, vhsScanlines: true, crf: 22 },
        ctx,
      ),
    ).toBe(
      'Vintage Film / VHS · 80s VHS Tape · Warmth 75% · Grain 26 · Vignette 0.55 · VHS Scanlines On · Quality CRF 22',
    );

    expect(
      bwTool.getLiveStatus?.({ contrast: 1.55, brightness: -0.04, grain: 12, crf: 22 }, ctx),
    ).toBe(
      'Monochrome (Noir High Contrast) · Contrast: 1.55× · Brightness: -0.04 · Grain: 12 · CRF 22',
    );

    // Render standalone BlackWhiteTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'monochrome_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave229',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'monochrome_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: bwTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Silver Halide' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Monochrome (Silver Halide) · Contrast: 1.30× · Brightness: +0.02 · Grain: 18 · CRF 22',
    );
  });
});

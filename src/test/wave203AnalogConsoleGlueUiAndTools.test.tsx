/**
 * Combined Wave 203 — Pro-NLE Phase 121
 * Lazy 100% Astryx AudioMixerPanel Analog Console Transformer & Bus Tape Glue UI
 * + 2 Upgraded Standalone Transition Tools (CrossZoomTransitionTool & Spin360TransitionTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 203 — Lazy AudioMixerPanel 100% Astryx Analog Console Transformer & Bus Tape Glue UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioAnalogConsoleGlueChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-analog-console-glue-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 121 panel + 8 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(8);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-analog-console-glue-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Select British SSL Bus Glue preset
    const sslBtn = screen.getByTestId('audio-analog-console-glue-preset-british-ssl-bus-glue');
    fireEvent.click(sslBtn);
    expect(sslBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/British Console Bus/);
    expect(statusLine).toHaveTextContent(/Drive 4\.5dB/);
    expect(statusLine).toHaveTextContent(/Even 28% \/ Odd 22%/);
    expect(statusLine).toHaveTextContent(/Glue 52%/);
    expect(statusLine).toHaveTextContent(/Air \+1\.5dB/);
    expect(statusLine).toHaveTextContent(/Xtalk 6%/);
    expect(statusLine).toHaveTextContent(/Mix 85%/);
    expect(onChange).toHaveBeenCalled();

    // Select Master 15 IPS Tape Glue preset
    const tapeBtn = screen.getByTestId('audio-analog-console-glue-preset-master-15ips-tape-glue');
    fireEvent.click(tapeBtn);
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(sslBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Master Tape Glue/);
    expect(statusLine).toHaveTextContent(/Odd 58%/);

    // Switch operating mode directly to Harmonic Air Exciter
    const airModeBtn = screen.getByTestId('audio-analog-console-glue-mode-harmonic-air-exciter');
    fireEvent.click(airModeBtn);
    expect(airModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Harmonic Air Exciter/);

    // Adjust Parallel Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-analog-console-glue-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 99%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-analog-console-glue-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');
    expect(airModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-analog-console-glue-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('audio-analog-console-glue-drive-slider')).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 203 — 2 Upgraded Standalone Transition Tools (CrossZoomTransitionTool & Spin360TransitionTool)', () => {
  it('verifies upgraded CrossZoomTransitionTool & Spin360TransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const crossZoomTool = TRANSITIONS_CONFIGS.CrossZoomTransitionTool;
    const spin360Tool = TRANSITIONS_CONFIGS.Spin360TransitionTool;
    const singleCtx = {
      duration: 18.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };
    const twoClipCtx = {
      ...singleCtx,
      extraVideoCount: 1,
      extraVideoNames: ['extra_0.mp4'],
    };

    for (const tool of [crossZoomTool, spin360Tool]) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(25);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    expect(
      crossZoomTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe('Cross Zoom · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    expect(
      crossZoomTool.getLiveStatus?.(
        { duration: 1.8, resolution: '__proto__', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Cross Zoom · 2-Clip xfade · 1.8s (Cinematic) · 720p HD (1280×720) · #09090b · CRF 18');

    expect(
      spin360Tool.getLiveStatus?.(
        { duration: 1.0, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe('Spin 360 · 2-Clip xfade · 1.0s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19');

    expect(
      spin360Tool.getLiveStatus?.(
        { duration: 0.6, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe('Spin 360 · Single-Clip Intro · 0.6s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20');

    // Render standalone CrossZoomTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'cross_zoom_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave203',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'cross_zoom_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: crossZoomTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Hyper Zoom Punch (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Cross Zoom · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

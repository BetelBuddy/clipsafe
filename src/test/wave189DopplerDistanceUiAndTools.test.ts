/**
 * Combined Wave 189 — Pro-NLE Phase 107 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (Scale2xTool & FreezeFrameTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

describe('Wave 189 — Lazy AudioMixerPanel 100% Astryx Doppler Shift & Distance Air-Absorption UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioDopplerDistanceChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-doppler-distance-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 107 panel + 6 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(6);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-doppler-distance-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (stationary source)');

    // Select Highway Car Pass-By preset
    const carBtn = screen.getByTestId('audio-doppler-distance-preset-highway-car-passby');
    fireEvent.click(carBtn);
    expect(carBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Vehicle Pass-By/);
    expect(statusLine).toHaveTextContent(/Speed 36\.0 m\/s/);
    expect(statusLine).toHaveTextContent(/Closest 3\.5 m/);
    expect(statusLine).toHaveTextContent(/Air 48%/);
    expect(statusLine).toHaveTextContent(/Pan 88%/);
    expect(statusLine).toHaveTextContent(/Mix 92%/);
    expect(onChange).toHaveBeenCalled();

    // Select Jet Flyover Overhead preset
    const jetBtn = screen.getByTestId('audio-doppler-distance-preset-jet-flyover-overhead');
    fireEvent.click(jetBtn);
    expect(jetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(carBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Flyover Arc/);
    expect(statusLine).toHaveTextContent(/Speed 96\.0 m\/s/);
    expect(statusLine).toHaveTextContent(/Mix 95%/);

    // Switch mode directly via mode button
    const orbitModeBtn = screen.getByTestId('audio-doppler-distance-mode-pendulum-orbit');
    fireEvent.click(orbitModeBtn);
    expect(orbitModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(jetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Pendulum Orbit/);

    // Adjust Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-doppler-distance-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 96%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-doppler-distance-reset'));
    expect(statusLine).toHaveTextContent('Bypass (stationary source)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-doppler-distance-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-doppler-distance-speed-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 189 — 2 Upgraded Standalone Media Tools (Scale2xTool & FreezeFrameTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on Scale2xTool & FreezeFrameTool', () => {
    const scale2xTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.Scale2xTool;
    const freezeFrameTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FreezeFrameTool;

    for (const tool of [scale2xTool, freezeFrameTool]) {
      expect(tool.presets).toBeDefined();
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

    const dummyCtx = {
      duration: 30,
      width: 1280,
      height: 720,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      scale2xTool.getLiveStatus?.({ factor: '2', algorithm: 'lanczos', sharpen: 0.4 }, dummyCtx),
    ).toBe('Upscale 2× · 2560×1440 · Lanczos · 0.4 sharpen');
    expect(
      scale2xTool.getLiveStatus?.({ factor: '1.5', algorithm: 'bicubic', sharpen: 0.2 }, dummyCtx),
    ).toBe('Upscale 1.5× · 1920×1080 · Bicubic · 0.2 sharpen');
    expect(
      scale2xTool.getLiveStatus?.({ factor: 'invalid', algorithm: '__proto__', sharpen: 0 }, dummyCtx),
    ).toBe('Upscale 2× · 2560×1440 · Lanczos · No sharpen');

    expect(
      freezeFrameTool.getLiveStatus?.({ time: 2.5, duration: 3, fps: '24' }, dummyCtx),
    ).toBe('Freeze @ 2.5s · Hold 3.0s · 24 fps (72 frames · muted)');
    expect(
      freezeFrameTool.getLiveStatus?.({ time: 1, duration: 4, fps: '60' }, dummyCtx),
    ).toBe('Freeze @ 1.0s · Hold 4.0s · 60 fps (240 frames · muted)');
    expect(
      freezeFrameTool.getLiveStatus?.({ time: 0, duration: 5, fps: '__proto__' }, dummyCtx),
    ).toBe('Freeze @ 0.0s · Hold 5.0s · 30 fps (150 frames · muted)');
  });
});

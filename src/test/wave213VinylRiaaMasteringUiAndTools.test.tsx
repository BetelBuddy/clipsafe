/**
 * Combined Wave 213 — Pro-NLE Phase 131
 * Lazy 100% Astryx AudioVinylRiaaMasteringPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in proColor.ts (WaveformMonitorTool & SplitToneTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 213 — Lazy AudioMixerPanel 100% Astryx Vinyl Mastering RIAA & Groove Limiter UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/RPM/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioVinylRiaaMasteringChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-vinyl-riaa-mastering-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-vinyl-riaa-mastering-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 131 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-vinyl-riaa-mastering-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (vinyl RIAA mastering off)');

    // Select Standard 1955 RIAA preset
    const riaaBtn = screen.getByTestId('audio-vinyl-riaa-mastering-preset-standard-1955-riaa');
    fireEvent.click(riaaBtn);
    expect(riaaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/RIAA Pre-Emphasis/);
    expect(statusLine).toHaveTextContent(/33 RPM/);
    expect(statusLine).toHaveTextContent(/Mono <140Hz/);
    expect(onChange).toHaveBeenCalled();

    // Select Club 12" 45 RPM preset
    const clubBtn = screen.getByTestId(
      'audio-vinyl-riaa-mastering-preset-modern-club-12in-45rpm',
    );
    fireEvent.click(clubBtn);
    expect(clubBtn).toHaveAttribute('aria-pressed', 'true');
    expect(riaaBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Club 12" 45 RPM/);
    expect(statusLine).toHaveTextContent(/45 RPM/);
    expect(statusLine).toHaveTextContent(/Mono <120Hz/);

    // Switch mode directly to Neumann HF Comp
    const neumannModeBtn = screen.getByTestId('audio-vinyl-riaa-mastering-mode-neumann-hf-comp');
    fireEvent.click(neumannModeBtn);
    expect(neumannModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clubBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Neumann HF Comp/);

    // Toggle RPM back to 33
    const rpm33Btn = screen.getByTestId('audio-vinyl-riaa-mastering-rpm-33');
    fireEvent.click(rpm33Btn);
    expect(rpm33Btn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/33 RPM/);

    // Adjust Elliptical Mono Cutoff slider via keyboard ArrowRight
    const monoSliderRoot = screen.getByTestId('audio-vinyl-riaa-mastering-mono-slider');
    const monoThumb = within(monoSliderRoot).getByRole('slider');
    fireEvent.keyDown(monoThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mono <125Hz/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-vinyl-riaa-mastering-reset'));
    expect(statusLine).toHaveTextContent('Bypass (vinyl RIAA mastering off)');
    expect(neumannModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-vinyl-riaa-mastering-mono-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 213 — 2 Upgraded Standalone Tools in proColor.ts (WaveformMonitorTool & SplitToneTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const waveformTool = PRO_COLOR_CONFIGS.WaveformMonitorTool;
    const splitToneTool = PRO_COLOR_CONFIGS.SplitToneTool;

    for (const tool of [waveformTool, splitToneTool]) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      expect(typeof tool.getLiveStatus).toBe('function');

      const descriptions = new Set<string>();
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(30);
        descriptions.add(preset.description ?? '');
      }
      expect(descriptions.size).toBe(4);
    }

    const ctx = {
      duration: 14.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      waveformTool.getLiveStatus?.({ mode: 'column', layout: 'overlay', crf: 22 }, ctx),
    ).toBe('Waveform Monitor · Column (Standard Luma) · Corner Overlay (360×200) · Quality CRF 22');

    expect(
      waveformTool.getLiveStatus?.({ mode: '__proto__', layout: 'fullscreen', crf: 18 }, ctx),
    ).toBe('Waveform Monitor · Column (Standard Luma) · Full-Screen Waveform · Quality CRF 18');

    expect(
      splitToneTool.getLiveStatus?.(
        {
          highlightWarmth: 0.22,
          shadowCool: 0.2,
          saturation: 1.08,
          crf: 20,
        },
        ctx,
      ),
    ).toBe('Split Toning · Warm Highlights (+0.22) · Cool Shadows (+0.20) · Sat 1.08 · Quality CRF 20');

    expect(
      splitToneTool.getLiveStatus?.(
        {
          highlightWarmth: -0.18,
          shadowCool: -0.15,
          saturation: 1.0,
          crf: 19,
        },
        ctx,
      ),
    ).toBe('Split Toning · Cool Highlights (-0.18) · Warm Shadows (-0.15) · Sat 1 · Quality CRF 19');

    // Render standalone SplitToneTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'split_tone_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave213',
      duration: 14.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'split_tone_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: splitToneTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Gold & Indigo' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Split Toning · Warm Highlights (+0.22) · Cool Shadows (+0.20) · Sat 1.08 · Quality CRF 20',
    );
  });
});

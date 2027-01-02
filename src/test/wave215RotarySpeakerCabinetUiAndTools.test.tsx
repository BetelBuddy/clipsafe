/**
 * Combined Wave 215 — Pro-NLE Phase 133
 * Lazy 100% Astryx AudioRotarySpeakerCabinetPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in proColor.ts (LutImportTool & CinematicOrangeTealTool).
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

describe('Wave 215 — Lazy AudioMixerPanel 100% Astryx Rotary Speaker Cabinet & Tube Preamp UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioRotarySpeakerCabinetChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-rotary-speaker-cabinet-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-rotary-speaker-cabinet-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 133 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-rotary-speaker-cabinet-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (rotary speaker cabinet off)');

    // Select Hammond 122 Chorale preset
    const choraleBtn = screen.getByTestId(
      'audio-rotary-speaker-cabinet-preset-hammond-122-chorale',
    );
    fireEvent.click(choraleBtn);
    expect(choraleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Chorale Warm/);
    expect(statusLine).toHaveTextContent(/Horn 0\.80Hz \/ Drum 0\.65Hz/);
    expect(statusLine).toHaveTextContent(/Xover 800Hz/);
    expect(onChange).toHaveBeenCalled();

    // Select Gospel Fast Tremolo preset
    const gospelBtn = screen.getByTestId(
      'audio-rotary-speaker-cabinet-preset-gospel-fast-tremolo',
    );
    fireEvent.click(gospelBtn);
    expect(gospelBtn).toHaveAttribute('aria-pressed', 'true');
    expect(choraleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Tremolo Fast/);
    expect(statusLine).toHaveTextContent(/Horn 6\.40Hz \/ Drum 5\.10Hz/);

    // Switch operating mode directly to Studio Tube Cab
    const tubeModeBtn = screen.getByTestId(
      'audio-rotary-speaker-cabinet-mode-studio-tube-cabinet',
    );
    fireEvent.click(tubeModeBtn);
    expect(tubeModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(gospelBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Studio Tube Cab/);

    // Adjust Crossover slider via keyboard ArrowRight (820 -> 840 Hz)
    const xoverSliderRoot = screen.getByTestId('audio-rotary-speaker-cabinet-crossover-slider');
    const xoverThumb = within(xoverSliderRoot).getByRole('slider');
    fireEvent.keyDown(xoverThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Xover 840Hz/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-rotary-speaker-cabinet-reset'));
    expect(statusLine).toHaveTextContent('Bypass (rotary speaker cabinet off)');
    expect(tubeModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-rotary-speaker-cabinet-crossover-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 215 — 2 Upgraded Standalone Tools in proColor.ts (LutImportTool & CinematicOrangeTealTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const lutImportTool = PRO_COLOR_CONFIGS.LutImportTool;
    const orangeTealTool = PRO_COLOR_CONFIGS.CinematicOrangeTealTool;

    for (const tool of [lutImportTool, orangeTealTool]) {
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
      duration: 12.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      lutImportTool.getLiveStatus?.(
        {
          interp: 'tetrahedral',
          fallbackPreset: 'nordic',
          contrast: 1.12,
          saturation: 0.92,
          crf: 19,
        },
        ctx,
      ),
    ).toBe('LUT Import (.cube) · Moody Nordic · Tetrahedral · Contrast 1.12 · Sat 0.92 · Quality CRF 19');

    expect(
      lutImportTool.getLiveStatus?.(
        {
          interp: '__proto__',
          fallbackPreset: 'constructor',
          contrast: 1.05,
          saturation: 1.05,
          crf: 22,
        },
        ctx,
      ),
    ).toBe(
      'LUT Import (.cube) · Cinema Teal & Gold · Tetrahedral · Contrast 1.05 · Sat 1.05 · Quality CRF 22',
    );

    expect(
      orangeTealTool.getLiveStatus?.(
        {
          tealShadows: 0.28,
          orangeHighlights: 0.16,
          contrast: 1.15,
          crf: 19,
        },
        ctx,
      ),
    ).toBe(
      'Orange & Teal · Deep Teal Shadows (Teal 0.28, Orange 0.16) · Contrast 1.15 · Quality CRF 19',
    );

    expect(
      orangeTealTool.getLiveStatus?.(
        {
          tealShadows: 0.1,
          orangeHighlights: 0.12,
          contrast: 1.06,
          crf: 20,
        },
        ctx,
      ),
    ).toBe(
      'Orange & Teal · Subtle Cinema (Teal 0.10, Orange 0.12) · Contrast 1.06 · Quality CRF 20',
    );

    // Render standalone CinematicOrangeTealTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'orange_teal_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave215',
      duration: 12.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'orange_teal_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: orangeTealTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Neon Night' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Orange & Teal · Deep Teal Shadows (Teal 0.28, Orange 0.16) · Contrast 1.15 · Quality CRF 19',
    );
  });
});

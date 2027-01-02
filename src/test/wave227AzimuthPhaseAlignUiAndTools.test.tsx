/**
 * Combined Wave 227 — Pro-NLE Phase 145
 * Lazy 100% Astryx AudioAzimuthPhaseAlignPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in colorFilters.ts (BlurTool & SharpenTool).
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

describe('Wave 227 — Lazy AudioMixerPanel 100% Astryx Spectral Phase Linearizer & Azimuth Align UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/mono-sum/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioAzimuthPhaseAlignChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-azimuth-phase-align-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle
    const toggleBtn = screen.getByTestId('audio-azimuth-phase-align-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 145 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-azimuth-phase-align-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (azimuth phase aligner off)');

    // Select Reel-to-Reel 15 IPS preset
    const reelBtn = screen.getByTestId(
      'audio-azimuth-phase-align-preset-reel-to-reel-azimuth',
    );
    fireEvent.click(reelBtn);
    expect(reelBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Tape Azimuth Align/);
    expect(statusLine).toHaveTextContent(/Skew \+28°/);
    expect(statusLine).toHaveTextContent(/Delay -45 µs/);
    expect(statusLine).toHaveTextContent(/HF \+3\.5 dB/);
    expect(onChange).toHaveBeenCalled();

    // Select Boom + Lav Mic Align preset
    const micBtn = screen.getByTestId(
      'audio-azimuth-phase-align-preset-dual-mic-boom-lav-align',
    );
    fireEvent.click(micBtn);
    expect(micBtn).toHaveAttribute('aria-pressed', 'true');
    expect(reelBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Dual-Mic Time Align/);
    expect(statusLine).toHaveTextContent(/Delay \+240 µs/);

    // Toggle Audition Mono Sum
    const monoBtn = screen.getByTestId('audio-azimuth-phase-align-mono-toggle');
    expect(monoBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(monoBtn);
    expect(monoBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Mono Sum/);

    // Adjust Azimuth Phase Skew slider via keyboard ArrowRight (-18 -> -16)
    const skewSliderRoot = screen.getByTestId('audio-azimuth-phase-align-skew-slider');
    const skewThumb = within(skewSliderRoot).getByRole('slider');
    fireEvent.keyDown(skewThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Skew -16°/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-azimuth-phase-align-reset'));
    expect(statusLine).toHaveTextContent('Bypass (azimuth phase aligner off)');
    expect(monoBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-azimuth-phase-align-skew-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 227 — 2 Upgraded Standalone Tools in colorFilters.ts (BlurTool & SharpenTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const blurTool = COLOR_FILTERS_CONFIGS.BlurTool;
    const sharpenTool = COLOR_FILTERS_CONFIGS.SharpenTool;

    for (const tool of [blurTool, sharpenTool]) {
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
      duration: 18.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      blurTool.getLiveStatus?.({ type: 'gblur', intensity: 12, crf: 22 }, ctx),
    ).toBe('Gaussian Blur · Strength: 12px (Privacy Blur) · CRF 22');

    expect(
      sharpenTool.getLiveStatus?.({ intensity: 1.8, radius: '5', crf: 22 }, ctx),
    ).toBe('Unsharp Mask · Amount: 1.8 · Kernel: 5×5 (Punchy) · CRF 22');

    // Render standalone SharpenTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'clarity_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave227',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'clarity_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: sharpenTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Ultra Detail' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Unsharp Mask · Amount: 2.8 · Kernel: 7×7 (Ultra Detail) · CRF 22',
    );
  });
});

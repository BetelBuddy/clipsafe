/**
 * Combined Wave 167 — Pro-NLE Phase 85 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (AudioHumRemoveTool & AudioClickRemoveTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

describe('Wave 167 — Lazy AudioMixerPanel 100% Astryx Baxandall Tilt EQ & Stereo Air UI', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioBaxandallTiltEqChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-baxandall-tilt-eq-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-baxandall-tilt-eq-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (flat tilt & shelves)');

    // Select Warm Podcast Tilt preset
    const warmBtn = screen.getByTestId('audio-baxandall-tilt-eq-preset-warm-podcast-tilt');
    fireEvent.click(warmBtn);
    expect(warmBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Warm Analog Shelf/);
    expect(statusLine).toHaveTextContent(/Tilt -2\.5 dB @ 900 Hz/);
    expect(statusLine).toHaveTextContent(/Bass \+2\.0 dB/);
    expect(statusLine).toHaveTextContent(/Air \+1\.0 dB/);
    expect(statusLine).toHaveTextContent(/Mix 100%/);
    expect(onChange).toHaveBeenCalled();

    // Select Bright Vocal Air preset
    const airBtn = screen.getByTestId('audio-baxandall-tilt-eq-preset-bright-vocal-air');
    fireEvent.click(airBtn);
    expect(airBtn).toHaveAttribute('aria-pressed', 'true');
    expect(warmBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Air Sparkle/);
    expect(statusLine).toHaveTextContent(/Air \+4\.5 dB/);

    // Adjust sliders
    fireEvent.change(screen.getByTestId('audio-baxandall-tilt-eq-tilt-slider'), {
      target: { value: '3.5' },
    });
    expect(statusLine).toHaveTextContent(/Tilt \+3\.5 dB/);
    expect(airBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByTestId('audio-baxandall-tilt-eq-bass-slider'), {
      target: { value: '2.5' },
    });
    expect(statusLine).toHaveTextContent(/Bass \+2\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-baxandall-tilt-eq-air-slider'), {
      target: { value: '6' },
    });
    expect(statusLine).toHaveTextContent(/Air \+6\.0 dB/);

    fireEvent.change(screen.getByTestId('audio-baxandall-tilt-eq-mix-slider'), {
      target: { value: '75' },
    });
    expect(statusLine).toHaveTextContent(/Mix 75%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-baxandall-tilt-eq-reset'));
    expect(statusLine).toHaveTextContent('Bypass (flat tilt & shelves)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-baxandall-tilt-eq-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-baxandall-tilt-eq-tilt-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 167 — 2 Upgraded Standalone Audio Tools (AudioHumRemoveTool & AudioClickRemoveTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on AudioHumRemoveTool & AudioClickRemoveTool', () => {
    const humRemove = STABILIZE_AI_CONFIGS.AudioHumRemoveTool;
    const clickRemove = STABILIZE_AI_CONFIGS.AudioClickRemoveTool;

    for (const tool of [humRemove, clickRemove]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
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
      humRemove.getLiveStatus?.({ freq: '60', harmonics: true, bitrate: '192k' }, dummyCtx),
    ).toBe('Audio Hum Remover · 60 Hz (Americas) · Notch + 2nd & 3rd Harmonics · 192 kbps');
    expect(
      humRemove.getLiveStatus?.({ freq: '50', harmonics: false, bitrate: '320k' }, dummyCtx),
    ).toBe('Audio Hum Remover · 50 Hz (EU/Asia) · Fundamental Only · 320 kbps');

    expect(
      clickRemove.getLiveStatus?.({ threshold: 1.5, window: 70, bitrate: '192k' }, dummyCtx),
    ).toBe('Audio Click & Pop Remover · Threshold 1.5 (Aggressive) · 70 ms window · 192 kbps');
    expect(
      clickRemove.getLiveStatus?.({ threshold: 3.5, window: 45, bitrate: '320k' }, dummyCtx),
    ).toBe('Audio Click & Pop Remover · Threshold 3.5 (Gentle) · 45 ms window · 320 kbps');
  });
});

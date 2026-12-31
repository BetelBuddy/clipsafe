/**
 * Combined Wave 161 — Pro-NLE Phase 79 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (EchoTool & PitchShiftTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

describe('Wave 161 — Lazy AudioMixerPanel 100% Astryx Stereo Mid/Side Matrix UI', () => {
  it('renders collapsible Astryx panel, toggles presets/phase/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioMidSideMatrixChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-mid-side-matrix-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-mid-side-matrix-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (neutral stereo M/S matrix)');

    // Select Club Mono Sub Tight preset
    const clubBtn = screen.getByTestId('audio-mid-side-matrix-preset-club-mono-sub-tight');
    fireEvent.click(clubBtn);
    expect(clubBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Mono Bass Tightener/);
    expect(statusLine).toHaveTextContent(/Mid \+1\.0 dB/);
    expect(statusLine).toHaveTextContent(/Side \+1\.5 dB/);
    expect(statusLine).toHaveTextContent(/Width 115%/);
    expect(statusLine).toHaveTextContent(/Mono Bass <120 Hz/);
    expect(onChange).toHaveBeenCalled();

    // Select Podcast Center Focus preset
    const podcastBtn = screen.getByTestId('audio-mid-side-matrix-preset-podcast-center-focus');
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clubBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Broadcast Mono-Safe/);
    expect(statusLine).toHaveTextContent(/Width 55%/);

    // Toggle Invert R-Phase
    const invertBtn = screen.getByTestId('audio-mid-side-matrix-invert-phase');
    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(invertBtn);
    expect(invertBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/R-Phase Inv/);

    // Adjust sliders
    fireEvent.change(screen.getByTestId('audio-mid-side-matrix-mid-slider'), {
      target: { value: '3.5' },
    });
    expect(statusLine).toHaveTextContent(/Mid \+3\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-mid-side-matrix-side-slider'), {
      target: { value: '-4.5' },
    });
    expect(statusLine).toHaveTextContent(/Side -4\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-mid-side-matrix-width-slider'), {
      target: { value: '130' },
    });
    expect(statusLine).toHaveTextContent(/Width 130%/);

    fireEvent.change(screen.getByTestId('audio-mid-side-matrix-monobass-slider'), {
      target: { value: '150' },
    });
    expect(statusLine).toHaveTextContent(/Mono Bass <150 Hz/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-mid-side-matrix-reset'));
    expect(statusLine).toHaveTextContent('Bypass (neutral stereo M/S matrix)');
    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-mid-side-matrix-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('audio-mid-side-matrix-mid-slider')).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 161 — 2 Upgraded Standalone Audio Tools (EchoTool & PitchShiftTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on EchoTool & PitchShiftTool', () => {
    const echo = AUDIO_CONFIGS.EchoTool;
    const pitchShift = AUDIO_CONFIGS.PitchShiftTool;

    for (const tool of [echo, pitchShift]) {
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
      echo.getLiveStatus?.({ delay: 120, decay: 0.35, outGain: 0.85, bitrate: '192k' }, dummyCtx),
    ).toBe('Echo: 120 ms (Slapback Studio) · Decay: 35% · Output Mix: 85% · Audio: 192k (High Quality)');
    expect(
      echo.getLiveStatus?.({ delay: 900, decay: 0.7, outGain: 0.9, bitrate: '320k' }, dummyCtx),
    ).toBe('Echo: 900 ms (Canyon Repeat) · Decay: 70% · Output Mix: 90% · Audio: 320k (Studio Master)');

    expect(
      pitchShift.getLiveStatus?.({ semitones: -5, sampleRate: '48000', bitrate: '320k' }, dummyCtx),
    ).toBe(
      'Pitch: -5 semitones (Deep Voice) · Sample Rate: 48 kHz · Audio: 320k (Studio Master, duration preserved)',
    );
    expect(
      pitchShift.getLiveStatus?.({ semitones: 2, sampleRate: '44100', bitrate: '128k' }, dummyCtx),
    ).toBe(
      'Pitch: +2 semitones (Subtle Bright) · Sample Rate: 44.1 kHz · Audio: 128k (Standard, duration preserved)',
    );
  });
});

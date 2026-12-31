/**
 * Combined Wave 159 — Pro-NLE Phase 77 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (BassBoostTool & StereoWidenTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

describe('Wave 159 — Lazy AudioMixerPanel 100% Astryx Voice Clarity & Broadcast Exciter UI', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioVoiceClarityExciterChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-voice-clarity-exciter-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-voice-clarity-exciter-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (no voice clarity exciter)');

    // Select Podcast Broadcast Presence preset
    const podcastBtn = screen.getByTestId(
      'audio-voice-clarity-exciter-preset-podcast-broadcast-presence',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Podcast Broadcast Presence/);
    expect(statusLine).toHaveTextContent(/Pres \+3\.5 dB/);
    expect(statusLine).toHaveTextContent(/Mud -3\.5 dB/);
    expect(statusLine).toHaveTextContent(/Air 32%/);
    expect(onChange).toHaveBeenCalled();

    // Select Interview Room De-Mud preset
    const deMudBtn = screen.getByTestId(
      'audio-voice-clarity-exciter-preset-interview-room-de-mud',
    );
    fireEvent.click(deMudBtn);
    expect(deMudBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Interview Room De-Mud/);
    expect(statusLine).toHaveTextContent(/Mud -5\.5 dB/);

    // Adjust sliders (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-voice-clarity-exciter-presence-slider'), {
      target: { value: '5.5' },
    });
    expect(deMudBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Pres \+5\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-voice-clarity-exciter-mud-slider'), {
      target: { value: '-6.5' },
    });
    expect(statusLine).toHaveTextContent(/Mud -6\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-voice-clarity-exciter-air-slider'), {
      target: { value: '64' },
    });
    expect(statusLine).toHaveTextContent(/Air 64%/);

    fireEvent.change(screen.getByTestId('audio-voice-clarity-exciter-mix-slider'), {
      target: { value: '80' },
    });
    expect(statusLine).toHaveTextContent(/80% mix/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-voice-clarity-exciter-reset'));
    expect(statusLine).toHaveTextContent('Bypass (no voice clarity exciter)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-voice-clarity-exciter-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-voice-clarity-exciter-presence-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 159 — 2 Upgraded Standalone Audio Tools (BassBoostTool & StereoWidenTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on BassBoostTool & StereoWidenTool', () => {
    const bassBoost = AUDIO_CONFIGS.BassBoostTool;
    const stereoWiden = AUDIO_CONFIGS.StereoWidenTool;

    for (const tool of [bassBoost, stereoWiden]) {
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
      bassBoost.getLiveStatus?.({ gain: 4, freq: 110, bitrate: '192k' }, dummyCtx),
    ).toBe('Bass: +4 dB at 110 Hz (Warm Podcast) · Audio: 192k (High Quality, video stream copied)');
    expect(
      bassBoost.getLiveStatus?.({ gain: 14, freq: 65, bitrate: '320k' }, dummyCtx),
    ).toBe('Bass: +14 dB at 65 Hz (Heavy Sub Bass) · Audio: 320k (Studio Master, video stream copied)');
    expect(
      bassBoost.getLiveStatus?.({ gain: -4, freq: 100, bitrate: '128k' }, dummyCtx),
    ).toBe('Bass: -4 dB at 100 Hz (Low-End Cut) · Audio: 128k (Standard, video stream copied)');

    expect(
      stereoWiden.getLiveStatus?.({ width: 1.8, balance: 0, bitrate: '192k' }, dummyCtx),
    ).toBe(
      'Stereo Width: 1.8× (Wide Cinema) · Balance: Center · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      stereoWiden.getLiveStatus?.({ width: 0.5, balance: -0.2, bitrate: '320k' }, dummyCtx),
    ).toBe(
      'Stereo Width: 0.5× (Focused Narrow) · Balance: Left 20% · Audio: 320k (Studio Master, video stream copied)',
    );
  });
});

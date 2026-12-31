/**
 * Combined Wave 163 — Pro-NLE Phase 81 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (AudioSpeedTool & AudioDelayTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

describe('Wave 163 — Lazy AudioMixerPanel 100% Astryx Dynamic Chorus, Doubler & Haas UI', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioChorusDoublerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-chorus-doubler-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-chorus-doubler-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry unmodulated stereo)');

    // Select Subtle Vocal Doubler preset
    const vocalBtn = screen.getByTestId('audio-chorus-doubler-preset-subtle-vocal-doubler');
    fireEvent.click(vocalBtn);
    expect(vocalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Vocal Doubler \(2v\)/);
    expect(statusLine).toHaveTextContent(/Rate 0\.45 Hz/);
    expect(statusLine).toHaveTextContent(/Depth 1\.8 ms/);
    expect(statusLine).toHaveTextContent(/Delay 14 ms/);
    expect(statusLine).toHaveTextContent(/32% wet/);
    expect(onChange).toHaveBeenCalled();

    // Select Tight Haas Widen preset
    const haasBtn = screen.getByTestId('audio-chorus-doubler-preset-tight-haas-widen');
    fireEvent.click(haasBtn);
    expect(haasBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vocalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Haas Micro-Delay \(1v\)/);
    expect(statusLine).toHaveTextContent(/Delay 11 ms/);

    // Adjust sliders
    fireEvent.change(screen.getByTestId('audio-chorus-doubler-rate-slider'), {
      target: { value: '1.25' },
    });
    expect(statusLine).toHaveTextContent(/Rate 1\.25 Hz/);
    expect(haasBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByTestId('audio-chorus-doubler-depth-slider'), {
      target: { value: '3.6' },
    });
    expect(statusLine).toHaveTextContent(/Depth 3\.6 ms/);

    fireEvent.change(screen.getByTestId('audio-chorus-doubler-delay-slider'), {
      target: { value: '22' },
    });
    expect(statusLine).toHaveTextContent(/Delay 22 ms/);

    fireEvent.change(screen.getByTestId('audio-chorus-doubler-wet-slider'), {
      target: { value: '60' },
    });
    expect(statusLine).toHaveTextContent(/60% wet/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-chorus-doubler-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry unmodulated stereo)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-chorus-doubler-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('audio-chorus-doubler-rate-slider')).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 163 — 2 Upgraded Standalone Audio Tools (AudioSpeedTool & AudioDelayTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on AudioSpeedTool & AudioDelayTool', () => {
    const audioSpeed = AUDIO_CONFIGS.AudioSpeedTool;
    const audioDelay = AUDIO_CONFIGS.AudioDelayTool;

    for (const tool of [audioSpeed, audioDelay]) {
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
      audioSpeed.getLiveStatus?.({ tempo: 1.5, bitrate: '192k' }, dummyCtx),
    ).toBe(
      'Tempo: 1.5× (Study / Lecture) · Pitch Preserved · Output: ~20.0s (from 30.0s) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      audioSpeed.getLiveStatus?.({ tempo: 0.5, bitrate: '320k' }, dummyCtx),
    ).toBe(
      'Tempo: 0.5× (Half Speed / Slow) · Pitch Preserved · Output: ~60.0s (from 30.0s) · Audio: 320k (Studio Master, video stream copied)',
    );

    expect(
      audioDelay.getLiveStatus?.({ delayMs: -200, bitrate: '192k' }, dummyCtx),
    ).toBe(
      'Audio Offset: -200 ms (Advance Audio · Bluetooth / Wireless Sync) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      audioDelay.getLiveStatus?.({ delayMs: 300, bitrate: '320k' }, dummyCtx),
    ).toBe(
      'Audio Offset: +300 ms (Delay Audio · Heavy Drift Correction) · Audio: 320k (Studio Master, video stream copied)',
    );
  });
});

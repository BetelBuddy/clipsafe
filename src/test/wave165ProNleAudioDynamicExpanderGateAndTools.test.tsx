/**
 * Combined Wave 165 — Pro-NLE Phase 83 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (AudioVisualizerTool & AudioReverseTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

describe('Wave 165 — Lazy AudioMixerPanel 100% Astryx Dynamic Gate, Expander & De-Click UI', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDynamicExpanderGateChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-dynamic-expander-gate-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-dynamic-expander-gate-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (unprocessed dynamics)');

    // Select Podcast Breath Control preset
    const breathBtn = screen.getByTestId(
      'audio-dynamic-expander-gate-preset-podcast-breath-control',
    );
    fireEvent.click(breathBtn);
    expect(breathBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Vocal Breath Gate/);
    expect(statusLine).toHaveTextContent(/Thresh -34 dB/);
    expect(statusLine).toHaveTextContent(/Ratio 3\.5:1/);
    expect(statusLine).toHaveTextContent(/Range -22 dB/);
    expect(statusLine).toHaveTextContent(/De-Click 35%/);
    expect(onChange).toHaveBeenCalled();

    // Select Mouth Click & De-Crackle preset
    const deClickBtn = screen.getByTestId(
      'audio-dynamic-expander-gate-preset-mouth-click-de-crackle',
    );
    fireEvent.click(deClickBtn);
    expect(deClickBtn).toHaveAttribute('aria-pressed', 'true');
    expect(breathBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/De-Click Guard/);
    expect(statusLine).toHaveTextContent(/De-Click 85%/);

    // Adjust sliders
    fireEvent.change(screen.getByTestId('audio-dynamic-expander-gate-threshold-slider'), {
      target: { value: '-28' },
    });
    expect(statusLine).toHaveTextContent(/Thresh -28 dB/);
    expect(deClickBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByTestId('audio-dynamic-expander-gate-ratio-slider'), {
      target: { value: '5.5' },
    });
    expect(statusLine).toHaveTextContent(/Ratio 5\.5:1/);

    fireEvent.change(screen.getByTestId('audio-dynamic-expander-gate-range-slider'), {
      target: { value: '-36' },
    });
    expect(statusLine).toHaveTextContent(/Range -36 dB/);

    fireEvent.change(screen.getByTestId('audio-dynamic-expander-gate-declick-slider'), {
      target: { value: '60' },
    });
    expect(statusLine).toHaveTextContent(/De-Click 60%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-dynamic-expander-gate-reset'));
    expect(statusLine).toHaveTextContent('Bypass (unprocessed dynamics)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-dynamic-expander-gate-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-dynamic-expander-gate-threshold-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 165 — 2 Upgraded Standalone Audio Tools (AudioVisualizerTool & AudioReverseTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on AudioVisualizerTool & AudioReverseTool', () => {
    const audioVisualizer = AUDIO_CONFIGS.AudioVisualizerTool;
    const audioReverse = AUDIO_CONFIGS.AudioReverseTool;

    for (const tool of [audioVisualizer, audioReverse]) {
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
      audioVisualizer.getLiveStatus?.(
        { mode: 'showfreqs', width: 1920, height: 600, color: '#ec4899' },
        dummyCtx,
      ),
    ).toBe('Style: Frequency Spectrum (MP4) · 1920×600px (Widescreen Bar) · Color: #ec4899');
    expect(
      audioVisualizer.getLiveStatus?.(
        { mode: 'showwaves', width: 1080, height: 1080, color: '#10b981' },
        dummyCtx,
      ),
    ).toBe('Style: Animated Waveform (MP4) · 1080×1080px (Square 1:1) · Color: #10b981');
    expect(
      audioVisualizer.getLiveStatus?.(
        { mode: 'showwavespic', width: 1600, height: 320, color: '#f59e0b' },
        dummyCtx,
      ),
    ).toBe('Style: Static Waveform (PNG) · 1600×320px (Ultra-Wide Banner) · Color: #f59e0b');

    expect(
      audioReverse.getLiveStatus?.({ exportAudioOnly: false, bitrate: '192k' }, dummyCtx),
    ).toBe('Output: Video + Reversed Audio · Filter: areverse · Audio: 192k (High Quality)');
    expect(
      audioReverse.getLiveStatus?.({ exportAudioOnly: true, bitrate: '320k' }, dummyCtx),
    ).toBe('Output: Audio Only (MP3) · Filter: areverse · Audio: 320k (Studio Master)');
  });
});

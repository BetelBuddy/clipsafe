/**
 * Combined Wave 221 — Pro-NLE Phase 139
 * Lazy 100% Astryx AudioMasteringSoftClipperPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in audio.ts (CompressorTool & EqualizerTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 221 — Lazy AudioMixerPanel 100% Astryx Mastering Soft-Clipper & Crest Sculptor UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/oversample/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioMasteringSoftClipperChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-mastering-soft-clipper-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-mastering-soft-clipper-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 139 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-mastering-soft-clipper-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (mastering soft-clipper off)');

    // Select Broadcast Polish preset
    const broadcastBtn = screen.getByTestId(
      'audio-mastering-soft-clipper-preset-broadcast-loudness-polish',
    );
    fireEvent.click(broadcastBtn);
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Cubic Soft-Knee/);
    expect(statusLine).toHaveTextContent(/Drive \+3\.5 dB/);
    expect(statusLine).toHaveTextContent(/Ceiling -1\.0 dBTP/);
    expect(onChange).toHaveBeenCalled();

    // Select Warm Tube Maximizer preset
    const tubeBtn = screen.getByTestId(
      'audio-mastering-soft-clipper-preset-warm-tube-maximizer',
    );
    fireEvent.click(tubeBtn);
    expect(tubeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Tube Asymmetric/);
    expect(statusLine).toHaveTextContent(/4× OS/);
    expect(statusLine).toHaveTextContent(/Trim -0\.5 dB/);

    // Switch oversample factor to 2x
    const os2Btn = screen.getByTestId('audio-mastering-soft-clipper-oversample-2x');
    fireEvent.click(os2Btn);
    expect(os2Btn).toHaveAttribute('aria-pressed', 'true');
    expect(tubeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/2× OS/);

    // Switch transfer mode directly to Hard Brickwall
    const hardModeBtn = screen.getByTestId(
      'audio-mastering-soft-clipper-mode-hard-brickwall',
    );
    fireEvent.click(hardModeBtn);
    expect(hardModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Hard Brickwall/);

    // Adjust Input Drive slider via keyboard ArrowRight (+4.5 dB -> +5.0 dB)
    const driveSliderRoot = screen.getByTestId('audio-mastering-soft-clipper-drive-slider');
    const driveThumb = within(driveSliderRoot).getByRole('slider');
    fireEvent.keyDown(driveThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Drive \+5\.0 dB/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-mastering-soft-clipper-reset'));
    expect(statusLine).toHaveTextContent('Bypass (mastering soft-clipper off)');
    expect(hardModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-mastering-soft-clipper-drive-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 221 — 2 Upgraded Standalone Tools in audio.ts (CompressorTool & EqualizerTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const compressorTool = AUDIO_CONFIGS.CompressorTool;
    const equalizerTool = AUDIO_CONFIGS.EqualizerTool;

    for (const tool of [compressorTool, equalizerTool]) {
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
      duration: 24.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      compressorTool.getLiveStatus?.(
        { threshold: -22, ratio: 5, attack: 8, release: 200, makeup: 2.5, bitrate: '192k' },
        ctx,
      ),
    ).toBe(
      'Threshold: -22 dB · Ratio: 5:1 (Podcast Broadcast) · Attack: 8 ms · Release: 200 ms · Makeup: 2.5× · Audio: 192k (High Quality)',
    );

    expect(
      equalizerTool.getLiveStatus?.(
        { b60: -4, b230: -2, b1k: 2, b3k: 4, b12k: 2, bitrate: '320k' },
        ctx,
      ),
    ).toBe(
      '5-Band EQ (Voice Clarity) · 60Hz -4 · 230Hz -2 · 1kHz +2 · 3.5kHz +4 · 12kHz +2 dB · Audio: 320k (Studio Master)',
    );

    // Render standalone CompressorTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'comp_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave221',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'comp_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: compressorTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Podcast Broadcast' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Threshold: -22 dB · Ratio: 5:1 (Podcast Broadcast) · Attack: 8 ms · Release: 200 ms · Makeup: 2.5× · Audio: 192k (High Quality)',
    );
  });
});

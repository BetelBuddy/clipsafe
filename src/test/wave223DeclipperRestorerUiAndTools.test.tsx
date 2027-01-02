/**
 * Combined Wave 223 — Pro-NLE Phase 141
 * Lazy 100% Astryx AudioDeclipperRestorerPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in audio.ts (AudioVisualizerTool & AudioSpeedTool).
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

describe('Wave 223 — Lazy AudioMixerPanel 100% Astryx De-Clipper & Peak Restorer UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDeclipperRestorerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-declipper-restorer-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-declipper-restorer-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 141 panel + 6 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(6);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-declipper-restorer-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (audio de-clipper off)');

    // Select Lavalier Field Rescue preset
    const lavalierBtn = screen.getByTestId(
      'audio-declipper-restorer-preset-lavalier-field-rescue',
    );
    fireEvent.click(lavalierBtn);
    expect(lavalierBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Cubic Spline Repair/);
    expect(statusLine).toHaveTextContent(/Thr -1\.0 dB/);
    expect(statusLine).toHaveTextContent(/Interp 88%/);
    expect(statusLine).toHaveTextContent(/Headroom -4\.0 dB/);
    expect(onChange).toHaveBeenCalled();

    // Select Concert Transient Rebuild preset
    const concertBtn = screen.getByTestId(
      'audio-declipper-restorer-preset-concert-transient-rebuild',
    );
    fireEvent.click(concertBtn);
    expect(concertBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lavalierBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Music Transient Rebuild/);
    expect(statusLine).toHaveTextContent(/Interp 92%/);
    expect(statusLine).toHaveTextContent(/Headroom -5\.0 dB/);

    // Switch mode directly to Broadcast Dialogue
    const dialogueModeBtn = screen.getByTestId(
      'audio-declipper-restorer-mode-broadcast-dialogue-declip',
    );
    fireEvent.click(dialogueModeBtn);
    expect(dialogueModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(concertBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Broadcast Dialogue/);

    // Adjust Peak Interpolation Strength slider via keyboard ArrowRight (92% -> 94%)
    const interpSliderRoot = screen.getByTestId('audio-declipper-restorer-interp-slider');
    const interpThumb = within(interpSliderRoot).getByRole('slider');
    fireEvent.keyDown(interpThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Interp 94%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-declipper-restorer-reset'));
    expect(statusLine).toHaveTextContent('Bypass (audio de-clipper off)');
    expect(dialogueModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-declipper-restorer-interp-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 223 — 2 Upgraded Standalone Tools in audio.ts (AudioVisualizerTool & AudioSpeedTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const visualizerTool = AUDIO_CONFIGS.AudioVisualizerTool;
    const speedTool = AUDIO_CONFIGS.AudioSpeedTool;

    for (const tool of [visualizerTool, speedTool]) {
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
      duration: 30.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      visualizerTool.getLiveStatus?.(
        { mode: 'showfreqs', width: 1920, height: 600, color: '#ec4899' },
        ctx,
      ),
    ).toBe('Style: Frequency Spectrum (MP4) · 1920×600px (Widescreen Bar) · Color: #ec4899');

    expect(
      speedTool.getLiveStatus?.({ tempo: 1.5, bitrate: '192k' }, ctx),
    ).toBe(
      'Tempo: 1.5× (Study / Lecture) · Pitch Preserved · Output: ~20.0s (from 30.0s) · Audio: 192k (High Quality, video stream copied)',
    );

    // Render standalone AudioSpeedTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'speed_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave223',
      duration: 30.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'speed_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: speedTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: '1.5× Study / Lecture' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Tempo: 1.5× (Study / Lecture) · Pitch Preserved · Output: ~20.0s (from 30.0s) · Audio: 192k (High Quality, video stream copied)',
    );
  });
});

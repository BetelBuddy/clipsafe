/**
 * Combined Wave 225 — Pro-NLE Phase 143
 * Lazy 100% Astryx AudioImpulseDeclickRestorerPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in audio.ts (AudioReverseTool & NoiseGateTool).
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

describe('Wave 225 — Lazy AudioMixerPanel 100% Astryx Vinyl Crackle, Impulse De-Click & Tape Splice Restorer UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/delta/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioImpulseDeclickRestorerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-impulse-declick-restorer-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle
    const toggleBtn = screen.getByTestId('audio-impulse-declick-restorer-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 143 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-impulse-declick-restorer-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (impulse de-clicker off)');

    // Select Vinyl LP Archival preset
    const vinylBtn = screen.getByTestId(
      'audio-impulse-declick-restorer-preset-vinyl-lp-archival',
    );
    fireEvent.click(vinylBtn);
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Vinyl Crackle De-Click/);
    expect(statusLine).toHaveTextContent(/Sens 68%/);
    expect(statusLine).toHaveTextContent(/Width 2\.4 ms/);
    expect(statusLine).toHaveTextContent(/Crackle 58%/);
    expect(onChange).toHaveBeenCalled();

    // Select Analog Tape Splice Heal preset
    const spliceBtn = screen.getByTestId(
      'audio-impulse-declick-restorer-preset-analog-tape-splice-heal',
    );
    fireEvent.click(spliceBtn);
    expect(spliceBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Tape Splice Repair/);
    expect(statusLine).toHaveTextContent(/Order 4/);

    // Toggle Audition Delta Clicks
    const deltaBtn = screen.getByTestId('audio-impulse-declick-restorer-delta-toggle');
    expect(deltaBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(deltaBtn);
    expect(deltaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Delta Audition/);

    // Adjust Impulse Sensitivity slider via keyboard ArrowRight (72% -> 74%)
    const sensSliderRoot = screen.getByTestId(
      'audio-impulse-declick-restorer-sensitivity-slider',
    );
    const sensThumb = within(sensSliderRoot).getByRole('slider');
    fireEvent.keyDown(sensThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Sens 74%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-impulse-declick-restorer-reset'));
    expect(statusLine).toHaveTextContent('Bypass (impulse de-clicker off)');
    expect(deltaBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-impulse-declick-restorer-sensitivity-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 225 — 2 Upgraded Standalone Tools in audio.ts (AudioReverseTool & NoiseGateTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const reverseTool = AUDIO_CONFIGS.AudioReverseTool;
    const noiseGateTool = AUDIO_CONFIGS.NoiseGateTool;

    for (const tool of [reverseTool, noiseGateTool]) {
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
      reverseTool.getLiveStatus?.({ exportAudioOnly: true, bitrate: '320k' }, ctx),
    ).toBe('Output: Audio Only (MP3) · Filter: areverse · Audio: 320k (Studio Master)');

    expect(
      noiseGateTool.getLiveStatus?.(
        { threshold: -35, attack: 10, release: 150, bitrate: '192k' },
        ctx,
      ),
    ).toBe(
      'Gate Threshold: -35 dB (Podcast Voice) · Attack: 10 ms · Release: 150 ms · Audio: 192k (High Quality)',
    );

    // Render standalone NoiseGateTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'podcast_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave225',
      duration: 24.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'podcast_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: noiseGateTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Heavy Background Noise' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Gate Threshold: -26 dB (Heavy Background Noise) · Attack: 6 ms · Release: 110 ms · Audio: 192k (High Quality)',
    );
  });
});

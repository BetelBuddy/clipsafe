/**
 * Combined Wave 219 — Pro-NLE Phase 137
 * Lazy 100% Astryx AudioTapeDelaySpringMatrixPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in audio.ts (LoudnormTool & EchoTool).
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

describe('Wave 219 — Lazy AudioMixerPanel 100% Astryx Tape Delay Matrix, Spring Tank & M/S Ducking UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sync/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioTapeDelaySpringMatrixChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-tape-delay-spring-matrix-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-tape-delay-spring-matrix-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 137 panel + 10 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(10);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-tape-delay-spring-matrix-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (tape delay & spring matrix off)');

    // Select Space Echo Dotted-1/8 preset
    const spaceEchoBtn = screen.getByTestId(
      'audio-tape-delay-spring-matrix-preset-space-echo-dotted-eighth',
    );
    fireEvent.click(spaceEchoBtn);
    expect(spaceEchoBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Multi-Head Tape/);
    expect(statusLine).toHaveTextContent(/Dotted 1\/8 \(375\.0ms\)/);
    expect(onChange).toHaveBeenCalled();

    // Select Broadcast M/S Duck preset
    const broadcastBtn = screen.getByTestId(
      'audio-tape-delay-spring-matrix-preset-broadcast-ms-ducked-echo',
    );
    fireEvent.click(broadcastBtn);
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(spaceEchoBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/M\/S Ping-Pong Duck/);
    expect(statusLine).toHaveTextContent(/1\/4 Note \(500\.0ms\)/);

    // Switch sync division directly to 1/8 Triplet
    const tripletBtn = screen.getByTestId('audio-tape-delay-spring-matrix-sync-triplet');
    fireEvent.click(tripletBtn);
    expect(tripletBtn).toHaveAttribute('aria-pressed', 'true');
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/1\/8 Triplet \(166\.7ms\)/);

    // Switch operating mode directly to Broadcast Dub
    const dubModeBtn = screen.getByTestId(
      'audio-tape-delay-spring-matrix-mode-broadcast-dub-master',
    );
    fireEvent.click(dubModeBtn);
    expect(dubModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Broadcast Dub/);

    // Adjust Tape Feedback slider via keyboard ArrowRight (42% -> 44%)
    const fbSliderRoot = screen.getByTestId('audio-tape-delay-spring-matrix-feedback-slider');
    const fbThumb = within(fbSliderRoot).getByRole('slider');
    fireEvent.keyDown(fbThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/FB 44%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-tape-delay-spring-matrix-reset'));
    expect(statusLine).toHaveTextContent('Bypass (tape delay & spring matrix off)');
    expect(dubModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-tape-delay-spring-matrix-feedback-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 219 — 2 Upgraded Standalone Tools in audio.ts (LoudnormTool & EchoTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const loudnormTool = AUDIO_CONFIGS.LoudnormTool;
    const echoTool = AUDIO_CONFIGS.EchoTool;

    for (const tool of [loudnormTool, echoTool]) {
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
      loudnormTool.getLiveStatus?.(
        { target: -23, tp: -1, lra: 11, bitrate: '320k' },
        ctx,
      ),
    ).toBe(
      'EBU R128 Target: -23 LUFS (Broadcast EBU R128) · True Peak: -1 dBTP (True-Peak Safe) · LRA: 11 LU · Audio: 320k (Studio Master)',
    );

    expect(
      echoTool.getLiveStatus?.(
        { delay: 120, decay: 0.35, outGain: 0.85, bitrate: '192k' },
        ctx,
      ),
    ).toBe(
      'Echo: 120 ms (Slapback Studio) · Decay: 35% · Output Mix: 85% · Audio: 192k (High Quality)',
    );

    // Render standalone EchoTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'echo_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave219',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'echo_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: echoTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Large Hall' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Echo: 450 ms (Large Hall) · Decay: 55% · Output Mix: 85% · Audio: 192k (High Quality)',
    );
  });
});

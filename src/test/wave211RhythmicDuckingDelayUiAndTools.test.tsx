/**
 * Combined Wave 211 — Pro-NLE Phase 129
 * Lazy 100% Astryx AudioMixerPanel Rhythmic Stereo Ping-Pong Delay, Ducking Echo & Tape Feedback UI
 * + Final 2 Upgraded Standalone Transition Tools (ZoomInTransitionTool & ZoomOutTransitionTool — 20/20!).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 211 — Lazy AudioMixerPanel 100% Astryx Rhythmic Ping-Pong Delay & Ducking Echo UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioRhythmicDuckingDelayChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-rhythmic-ducking-delay-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-rhythmic-ducking-delay-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 129 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-rhythmic-ducking-delay-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (rhythmic delay off)');

    // Select Podcast Ducked Echo preset
    const podcastBtn = screen.getByTestId(
      'audio-rhythmic-ducking-delay-preset-podcast-ducked-echo',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Ducked Vocal Echo/);
    expect(statusLine).toHaveTextContent(/FB 44%/);
    expect(statusLine).toHaveTextContent(/Duck 78%/);
    expect(statusLine).toHaveTextContent(/Mix 34%/);
    expect(onChange).toHaveBeenCalled();

    // Select Vintage Dotted-8th Tape preset
    const tapeBtn = screen.getByTestId(
      'audio-rhythmic-ducking-delay-preset-vintage-dotted-tape',
    );
    fireEvent.click(tapeBtn);
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Dotted-8th Tape/);
    expect(statusLine).toHaveTextContent(/126 BPM/);
    expect(statusLine).toHaveTextContent(/LPF 3\.4kHz/);

    // Switch mode directly to Stereo Ping-Pong
    const pingPongBtn = screen.getByTestId(
      'audio-rhythmic-ducking-delay-mode-stereo-ping-pong',
    );
    fireEvent.click(pingPongBtn);
    expect(pingPongBtn).toHaveAttribute('aria-pressed', 'true');
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Stereo Ping-Pong/);

    // Adjust Parallel Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-rhythmic-ducking-delay-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 45%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-rhythmic-ducking-delay-reset'));
    expect(statusLine).toHaveTextContent('Bypass (rhythmic delay off)');
    expect(pingPongBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-rhythmic-ducking-delay-tempo-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 211 — Final 2 Upgraded Standalone Transition Tools (ZoomInTransitionTool & ZoomOutTransitionTool — 20/20)', () => {
  it('verifies all 20/20 transition tools have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry, including ZoomIn & ZoomOut', () => {
    const allTools = Object.values(TRANSITIONS_CONFIGS);
    expect(allTools).toHaveLength(20);
    for (const tool of allTools) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const zoomInTool = TRANSITIONS_CONFIGS.ZoomInTransitionTool;
    const zoomOutTool = TRANSITIONS_CONFIGS.ZoomOutTransitionTool;
    const singleCtx = {
      duration: 18.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };
    const twoClipCtx = {
      ...singleCtx,
      extraVideoCount: 1,
      extraVideoNames: ['extra_0.mp4'],
    };

    for (const tool of [zoomInTool, zoomOutTool]) {
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(25);
      }
    }

    expect(
      zoomInTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe('Zoom In · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    expect(
      zoomInTool.getLiveStatus?.(
        { duration: 1.8, resolution: '__proto__', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Zoom In · 2-Clip xfade · 1.8s (Cinematic) · 720p HD (1280×720) · #09090b · CRF 18');

    expect(
      zoomOutTool.getLiveStatus?.(
        { duration: 0.9, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe('Zoom Out · 2-Clip xfade · 0.9s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19');

    expect(
      zoomOutTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe('Zoom Out · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20');

    // Render standalone ZoomOutTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'zoom_out_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave211',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'zoom_out_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: zoomOutTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Pull-Back Cut (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Zoom Out · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

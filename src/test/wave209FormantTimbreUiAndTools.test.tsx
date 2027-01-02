/**
 * Combined Wave 209 — Pro-NLE Phase 127
 * Lazy 100% Astryx AudioMixerPanel Vocal Formant Shifter, Timbre Morpher & Harmony Doubler UI
 * + 2 Upgraded Standalone Transition Tools (IrisOutTransitionTool & FilmBurnTransitionTool).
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

describe('Wave 209 — Lazy AudioMixerPanel 100% Astryx Vocal Formant, Timbre & Harmony Doubler UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/voicings/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioFormantTimbreMorpherChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-formant-timbre-morpher-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 127 panel + 12 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(12);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-formant-timbre-morpher-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry vocal)');

    // Select Broadcast Baritone preset
    const baritoneBtn = screen.getByTestId('audio-formant-timbre-morpher-preset-broadcast-baritone');
    fireEvent.click(baritoneBtn);
    expect(baritoneBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Unison Double/);
    expect(statusLine).toHaveTextContent(/Formant -2\.5st/);
    expect(statusLine).toHaveTextContent(/Gender -35%/);
    expect(statusLine).toHaveTextContent(/Mix 78%/);
    expect(onChange).toHaveBeenCalled();

    // Select Ethereal Choir Quartet preset
    const choirBtn = screen.getByTestId('audio-formant-timbre-morpher-preset-ethereal-choir-quartet');
    fireEvent.click(choirBtn);
    expect(choirBtn).toHaveAttribute('aria-pressed', 'true');
    expect(baritoneBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Choir Quartet/);
    expect(statusLine).toHaveTextContent(/4v Haas 24ms/);
    expect(statusLine).toHaveTextContent(/Width 140%/);

    // Switch harmony voicing directly to Fifth Above
    const fifthBtn = screen.getByTestId('audio-formant-timbre-morpher-voicing-fifth-above');
    fireEvent.click(fifthBtn);
    expect(fifthBtn).toHaveAttribute('aria-pressed', 'true');
    expect(choirBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Fifth Above/);

    // Adjust Parallel Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-formant-timbre-morpher-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 71%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-formant-timbre-morpher-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry vocal)');
    expect(fifthBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-formant-timbre-morpher-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-formant-timbre-morpher-formant-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 209 — 2 Upgraded Standalone Transition Tools (IrisOutTransitionTool & FilmBurnTransitionTool)', () => {
  it('verifies upgraded IrisOutTransitionTool & FilmBurnTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const irisOutTool = TRANSITIONS_CONFIGS.IrisOutTransitionTool;
    const filmBurnTool = TRANSITIONS_CONFIGS.FilmBurnTransitionTool;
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

    for (const tool of [irisOutTool, filmBurnTool]) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(25);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    expect(
      irisOutTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe('Iris Out · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    expect(
      irisOutTool.getLiveStatus?.(
        { duration: 2.0, resolution: '__proto__', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Iris Out · 2-Clip xfade · 2.0s (Cinematic) · 720p HD (1280×720) · #09090b · CRF 18');

    expect(
      filmBurnTool.getLiveStatus?.(
        { duration: 1.0, resolution: '1920x1080', bgColor: '#f59e0b', crf: 19 },
        twoClipCtx,
      ),
    ).toBe('Film Burn · 2-Clip xfade · 1.0s (Balanced) · 1080p Full HD (1920×1080) · #f59e0b · CRF 19');

    expect(
      filmBurnTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#ff7a1a', crf: 20 },
        singleCtx,
      ),
    ).toBe('Film Burn · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #ff7a1a · CRF 20');

    // Render standalone FilmBurnTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'film_burn_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave209',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'film_burn_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: filmBurnTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy 16mm Flash Burn (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Film Burn · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #ff7a1a · CRF 18',
    );
  });
});

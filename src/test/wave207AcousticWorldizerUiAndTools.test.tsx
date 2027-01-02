/**
 * Combined Wave 207 — Pro-NLE Phase 125
 * Lazy 100% Astryx AudioMixerPanel Acoustic Worldizer, Speaker Impulse & Environmental Distance UI
 * + 2 Upgraded Standalone Transition Tools (WipeRightTransitionTool & CircleWipeTransitionTool).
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

describe('Wave 207 — Lazy AudioMixerPanel 100% Astryx Acoustic Worldizer & Speaker Distance UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioAcousticWorldizerChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-acoustic-worldizer-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 125 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-acoustic-worldizer-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Select Stadium PA Horn preset
    const stadiumBtn = screen.getByTestId('audio-acoustic-worldizer-preset-stadium-pa-horn');
    fireEvent.click(stadiumBtn);
    expect(stadiumBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Stadium PA Horn/);
    expect(statusLine).toHaveTextContent(/Band 340–4600Hz/);
    expect(statusLine).toHaveTextContent(/Res \+8\.5dB/);
    expect(statusLine).toHaveTextContent(/Dist 45\.0m/);
    expect(statusLine).toHaveTextContent(/Refl 64% \(96ms\)/);
    expect(statusLine).toHaveTextContent(/Cone 58%/);
    expect(statusLine).toHaveTextContent(/Mix 95%/);
    expect(onChange).toHaveBeenCalled();

    // Select Next-Room Muffled preset
    const nextRoomBtn = screen.getByTestId('audio-acoustic-worldizer-preset-next-room-muffled');
    fireEvent.click(nextRoomBtn);
    expect(nextRoomBtn).toHaveAttribute('aria-pressed', 'true');
    expect(stadiumBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Next-Room Muffled/);
    expect(statusLine).toHaveTextContent(/Wall 82%/);

    // Switch operating mode directly to Vintage TV Speaker
    const vintageModeBtn = screen.getByTestId('audio-acoustic-worldizer-mode-vintage-tv-speaker');
    fireEvent.click(vintageModeBtn);
    expect(vintageModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nextRoomBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Vintage TV Speaker/);

    // Adjust Parallel Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-acoustic-worldizer-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 95%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-acoustic-worldizer-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');
    expect(vintageModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-acoustic-worldizer-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-acoustic-worldizer-low-cutoff-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 207 — 2 Upgraded Standalone Transition Tools (WipeRightTransitionTool & CircleWipeTransitionTool)', () => {
  it('verifies upgraded WipeRightTransitionTool & CircleWipeTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const wipeRightTool = TRANSITIONS_CONFIGS.WipeRightTransitionTool;
    const circleWipeTool = TRANSITIONS_CONFIGS.CircleWipeTransitionTool;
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

    for (const tool of [wipeRightTool, circleWipeTool]) {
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
      wipeRightTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe('Wipe Right · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    expect(
      wipeRightTool.getLiveStatus?.(
        { duration: 1.8, resolution: '__proto__', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Wipe Right · 2-Clip xfade · 1.8s (Cinematic) · 720p HD (1280×720) · #09090b · CRF 18');

    expect(
      circleWipeTool.getLiveStatus?.(
        { duration: 1.0, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe('Circle Wipe · 2-Clip xfade · 1.0s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19');

    expect(
      circleWipeTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe('Circle Wipe · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20');

    // Render standalone WipeRightTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'wipe_right_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave207',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'wipe_right_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: wipeRightTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Rewind Wipe (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Wipe Right · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

/**
 * Combined Wave 205 — Pro-NLE Phase 123
 * Lazy 100% Astryx AudioMixerPanel Multiband Transient Envelope Shaper, Sub-Harmonic Punch & Room Decay UI
 * + 2 Upgraded Standalone Transition Tools (SlideUpTransitionTool & SlideDownTransitionTool).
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

describe('Wave 205 — Lazy AudioMixerPanel 100% Astryx Multiband Transient Envelope Shaper & Room Decay UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioTransientEnvelopeShaperChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-transient-envelope-shaper-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 123 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-transient-envelope-shaper-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Select Drum Bus Punch preset
    const drumBtn = screen.getByTestId('audio-transient-envelope-shaper-preset-drum-bus-punch');
    fireEvent.click(drumBtn);
    expect(drumBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Drum Bus Punch/);
    expect(statusLine).toHaveTextContent(/Xover 140\/3400Hz/);
    expect(statusLine).toHaveTextContent(/Atk \+5\.5dB\/\+4\.0dB\/\+3\.0dB/);
    expect(statusLine).toHaveTextContent(/Decay -3\.5dB/);
    expect(statusLine).toHaveTextContent(/Sub 58%/);
    expect(statusLine).toHaveTextContent(/Mix 90%/);
    expect(onChange).toHaveBeenCalled();

    // Select Dialogue Room Tight preset
    const dialogueBtn = screen.getByTestId(
      'audio-transient-envelope-shaper-preset-dialogue-room-tight',
    );
    fireEvent.click(dialogueBtn);
    expect(dialogueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(drumBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Dialogue Room Tight/);
    expect(statusLine).toHaveTextContent(/Decay -8\.5dB/);

    // Switch operating mode directly to Master Transient Glue
    const masterModeBtn = screen.getByTestId(
      'audio-transient-envelope-shaper-mode-master-transient-glue',
    );
    fireEvent.click(masterModeBtn);
    expect(masterModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(dialogueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Master Transient Glue/);

    // Adjust Parallel Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-transient-envelope-shaper-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 99%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-transient-envelope-shaper-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');
    expect(masterModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-transient-envelope-shaper-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-transient-envelope-shaper-low-xover-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 205 — 2 Upgraded Standalone Transition Tools (SlideUpTransitionTool & SlideDownTransitionTool)', () => {
  it('verifies upgraded SlideUpTransitionTool & SlideDownTransitionTool have 4 deeply frozen presets with descriptions and ReadonlyMap telemetry', () => {
    const slideUpTool = TRANSITIONS_CONFIGS.SlideUpTransitionTool;
    const slideDownTool = TRANSITIONS_CONFIGS.SlideDownTransitionTool;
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

    for (const tool of [slideUpTool, slideDownTool]) {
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
      slideUpTool.getLiveStatus?.(
        { duration: 0.4, resolution: '1920x1080', bgColor: '#000000', crf: 18 },
        singleCtx,
      ),
    ).toBe('Slide Up · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18');

    expect(
      slideUpTool.getLiveStatus?.(
        { duration: 1.8, resolution: '__proto__', bgColor: '#09090b', crf: 18 },
        twoClipCtx,
      ),
    ).toBe('Slide Up · 2-Clip xfade · 1.8s (Cinematic) · 720p HD (1280×720) · #09090b · CRF 18');

    expect(
      slideDownTool.getLiveStatus?.(
        { duration: 0.9, resolution: '1920x1080', bgColor: '#000000', crf: 19 },
        twoClipCtx,
      ),
    ).toBe('Slide Down · 2-Clip xfade · 0.9s (Balanced) · 1080p Full HD (1920×1080) · #000000 · CRF 19');

    expect(
      slideDownTool.getLiveStatus?.(
        { duration: 0.5, resolution: '720x1280', bgColor: '#000000', crf: 20 },
        singleCtx,
      ),
    ).toBe('Slide Down · Single-Clip Intro · 0.5s (Snappy) · Vertical 9:16 (720×1280) · #000000 · CRF 20');

    // Render standalone SlideUpTransitionTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'slide_up_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave205',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'slide_up_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: slideUpTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Snappy Feed Scroll Up (0.4s)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Slide Up · Single-Clip Intro · 0.4s (Snappy) · 1080p Full HD (1920×1080) · #000000 · CRF 18',
    );
  });
});

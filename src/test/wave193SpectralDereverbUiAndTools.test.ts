/**
 * Combined Wave 193 — Pro-NLE Phase 111 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (TextOverlayTool & TimestampOverlayTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 193 — Lazy AudioMixerPanel 100% Astryx Spectral De-Reverb & Dialogue Dryness UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioSpectralDereverbChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-spectral-dereverb-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 111 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-spectral-dereverb-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (natural room acoustics)');

    // Select Podcast Dry Booth preset
    const boothBtn = screen.getByTestId('audio-spectral-dereverb-preset-podcast-dry-booth');
    fireEvent.click(boothBtn);
    expect(boothBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Podcast Echo Tight/);
    expect(statusLine).toHaveTextContent(/Depth 68%/);
    expect(statusLine).toHaveTextContent(/Tail 220 ms/);
    expect(statusLine).toHaveTextContent(/Low-Cut 85 Hz/);
    expect(statusLine).toHaveTextContent(/Presence 42%/);
    expect(statusLine).toHaveTextContent(/Mix 88%/);
    expect(statusLine).toHaveTextContent(/Trim \+0\.5 dB/);
    expect(onChange).toHaveBeenCalled();

    // Select Conference Room Rescue preset
    const rescueBtn = screen.getByTestId('audio-spectral-dereverb-preset-conference-room-rescue');
    fireEvent.click(rescueBtn);
    expect(rescueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(boothBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Hall Tail Clamp/);
    expect(statusLine).toHaveTextContent(/Depth 84%/);
    expect(statusLine).toHaveTextContent(/Tail 580 ms/);
    expect(statusLine).toHaveTextContent(/Mix 94%/);

    // Switch mode directly via mode button
    const proximityBtn = screen.getByTestId(
      'audio-spectral-dereverb-mode-broadcast-proximity-focus',
    );
    fireEvent.click(proximityBtn);
    expect(proximityBtn).toHaveAttribute('aria-pressed', 'true');
    expect(rescueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Broadcast Proximity Focus/);

    // Adjust Dry/Wet Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-spectral-dereverb-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 95%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-spectral-dereverb-reset'));
    expect(statusLine).toHaveTextContent('Bypass (natural room acoustics)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-spectral-dereverb-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-spectral-dereverb-reduction-depth-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 193 — 2 Upgraded Standalone Media Tools (TextOverlayTool & TimestampOverlayTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on TextOverlayTool & TimestampOverlayTool', () => {
    const textOverlayTool = TEXT_CAPTIONS_CONFIGS.TextOverlayTool;
    const timestampTool = TEXT_CAPTIONS_CONFIGS.TimestampOverlayTool;

    for (const tool of [textOverlayTool, timestampTool]) {
      expect(tool.presets).toBeDefined();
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

    const dummyCtx = {
      duration: 24,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      textOverlayTool.getLiveStatus?.(
        { position: 'bottom-left', size: 44, borderW: 2, box: true, boxOpacity: 0.65, crf: 20 },
        dummyCtx,
      ),
    ).toBe('Bottom-Left · 44px · 2px outline · Pill Box 65% · CRF 20');
    expect(
      textOverlayTool.getLiveStatus?.(
        { position: 'center', size: 76, borderW: 4, box: false, boxOpacity: 0.6, crf: 18 },
        dummyCtx,
      ),
    ).toBe('Center · 76px · 4px outline · No Box · CRF 18');
    expect(
      textOverlayTool.getLiveStatus?.(
        { position: '__proto__', size: 48, borderW: 2, box: false, crf: 20 },
        dummyCtx,
      ),
    ).toBe('Bottom-Center · 48px · 2px outline · No Box · CRF 20');

    expect(
      timestampTool.getLiveStatus?.(
        { position: 'top-left', size: 32, box: true, boxOpacity: 0.65, crf: 18 },
        dummyCtx,
      ),
    ).toBe('HH:MM:SS · Top-Left · 32px · Backing Box 65% · CRF 18');
    expect(
      timestampTool.getLiveStatus?.(
        { position: 'bottom-right', size: 24, box: false, boxOpacity: 0.4, crf: 20 },
        dummyCtx,
      ),
    ).toBe('HH:MM:SS · Bottom-Right · 24px · Transparent · CRF 20');
    expect(
      timestampTool.getLiveStatus?.(
        { position: '__proto__', size: 32, box: true, boxOpacity: 0.55, crf: 20 },
        dummyCtx,
      ),
    ).toBe('HH:MM:SS · Top-Left · 32px · Backing Box 55% · CRF 20');
  });
});

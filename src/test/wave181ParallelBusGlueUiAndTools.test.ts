/**
 * Combined Wave 181 — Pro-NLE Phase 99 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (AcesConvertTool & SdrToHdrTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

describe('Wave 181 — Lazy AudioMixerPanel 100% Astryx Parallel NY Compression & Bus Glue UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioParallelBusGlueChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-parallel-bus-glue-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 99 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-parallel-bus-glue-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo bus)');

    // Select NY Punch Parallel preset
    const nyBtn = screen.getByTestId('audio-parallel-bus-glue-preset-ny-punch-parallel');
    fireEvent.click(nyBtn);
    expect(nyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/NY Drum Smash/);
    expect(statusLine).toHaveTextContent(/-24 dB/);
    expect(statusLine).toHaveTextContent(/10:1/);
    expect(statusLine).toHaveTextContent(/Mix 35%/);
    expect(onChange).toHaveBeenCalled();

    // Select SSL-Style Bus Glue preset
    const sslBtn = screen.getByTestId('audio-parallel-bus-glue-preset-ssl-style-bus-glue');
    fireEvent.click(sslBtn);
    expect(sslBtn).toHaveAttribute('aria-pressed', 'true');
    expect(nyBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Master Bus Glue/);
    expect(statusLine).toHaveTextContent(/Mix 65%/);

    // Switch mode directly via mode button
    const crushModeBtn = screen.getByTestId(
      'audio-parallel-bus-glue-mode-warm-transformer-crush',
    );
    fireEvent.click(crushModeBtn);
    expect(crushModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(sslBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Warm Transformer Crush/);

    // Adjust Parallel Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-parallel-bus-glue-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 66%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-parallel-bus-glue-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo bus)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-parallel-bus-glue-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-parallel-bus-glue-threshold-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 181 — 2 Upgraded Standalone Media Tools (AcesConvertTool & SdrToHdrTool)', () => {
  it('freezes 4 studio presets with descriptions and exposes ReadonlyMap-backed getLiveStatus on AcesConvertTool & SdrToHdrTool', () => {
    const acesTool = PRO_COLOR_CONFIGS.AcesConvertTool;
    const sdrToHdrTool = PRO_COLOR_CONFIGS.SdrToHdrTool;

    for (const tool of [acesTool, sdrToHdrTool]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(20);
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
      acesTool.getLiveStatus?.(
        { highlightRolloff: 0.85, contrast: 1.12, saturation: 1.08, crf: 20 },
        dummyCtx,
      ),
    ).toBe(
      'ACES Filmic Tone Map · ACES Filmic Roll-Off (Roll-Off 0.85) · Rec.709 Balanced (Contrast 1.12, Sat 1.08) · Quality CRF 20',
    );
    expect(
      acesTool.getLiveStatus?.(
        { highlightRolloff: 0.7, contrast: 1.04, saturation: 1.0, crf: 19 },
        dummyCtx,
      ),
    ).toBe(
      'ACES Filmic Tone Map · Soft Highlight Compression (Roll-Off 0.7) · Gentle S-Curve (Contrast 1.04, Sat 1) · Quality CRF 19',
    );

    expect(
      sdrToHdrTool.getLiveStatus?.(
        { contrast: 1.24, brightness: 0.04, saturation: 1.26, crf: 20 },
        dummyCtx,
      ),
    ).toBe(
      'SDR to HDR Look · Cinema Specular Boost (+4% Peak) · Expanded Gamut (Contrast 1.24, Sat 1.26) · Quality CRF 20',
    );
    expect(
      sdrToHdrTool.getLiveStatus?.(
        { contrast: 1.4, brightness: 0.08, saturation: 1.46, crf: 20 },
        dummyCtx,
      ),
    ).toBe(
      'SDR to HDR Look · High-Peak OLED Pop (+8% Peak) · Vivid Wide Gamut (Contrast 1.4, Sat 1.46) · Quality CRF 20',
    );
  });
});

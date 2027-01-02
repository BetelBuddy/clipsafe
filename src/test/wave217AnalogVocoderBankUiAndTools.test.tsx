/**
 * Combined Wave 217 — Pro-NLE Phase 135
 * Lazy 100% Astryx AudioAnalogVocoderBankPanel wired inside AudioMixerPanel
 * + 2 Upgraded Standalone Tools in proColor.ts (FujiVelviaTool & KodachromeTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 217 — Lazy AudioMixerPanel 100% Astryx 16-Band Analog Vocoder & Formant Bank UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', async () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioAnalogVocoderBankChange={onChange} />
      </ThemeProvider>,
    );

    const panel = await screen.findByTestId('audio-analog-vocoder-bank-panel');
    expect(panel).toBeInTheDocument();

    // Expand panel via collapse toggle (starts collapsed to keep AudioMixerPanel mount fast)
    const toggleBtn = screen.getByTestId('audio-analog-vocoder-bank-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // 0 raw HTML form controls inside the Phase 135 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-analog-vocoder-bank-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (16-band analog vocoder off)');

    // Select Vintage 16-Band preset
    const vintageBtn = screen.getByTestId('audio-analog-vocoder-bank-preset-vintage-16-band-talkbox');
    fireEvent.click(vintageBtn);
    expect(vintageBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Classic 16-Band/);
    expect(statusLine).toHaveTextContent(/Carrier 110\.0Hz/);
    expect(statusLine).toHaveTextContent(/Sib 45%/);
    expect(onChange).toHaveBeenCalled();

    // Select Lush Choir Pad preset
    const choirBtn = screen.getByTestId('audio-analog-vocoder-bank-preset-lush-choir-pad');
    fireEvent.click(choirBtn);
    expect(choirBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vintageBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Choir Formant/);
    expect(statusLine).toHaveTextContent(/Formant \+3\.0st/);

    // Switch operating mode directly to Broadcast Blend
    const broadcastModeBtn = screen.getByTestId(
      'audio-analog-vocoder-bank-mode-broadcast-sibilance-blend',
    );
    fireEvent.click(broadcastModeBtn);
    expect(broadcastModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(choirBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Broadcast Blend/);

    // Adjust Formant Shift slider via keyboard ArrowRight (+3.0 -> +3.5 st)
    const formantSliderRoot = screen.getByTestId('audio-analog-vocoder-bank-formant-slider');
    const formantThumb = within(formantSliderRoot).getByRole('slider');
    fireEvent.keyDown(formantThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Formant \+3\.5st/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-analog-vocoder-bank-reset'));
    expect(statusLine).toHaveTextContent('Bypass (16-band analog vocoder off)');
    expect(broadcastModeBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse back & verify sliders unmount
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-analog-vocoder-bank-formant-slider'),
    ).not.toBeInTheDocument();
  });
});

describe('Wave 217 — 2 Upgraded Standalone Tools in proColor.ts (FujiVelviaTool & KodachromeTool)', () => {
  it('verifies deeply frozen studio presets with rich distinct descriptions and hoisted ReadonlyMap telemetry', () => {
    const velviaTool = PRO_COLOR_CONFIGS.FujiVelviaTool;
    const kodachromeTool = PRO_COLOR_CONFIGS.KodachromeTool;

    for (const tool of [velviaTool, kodachromeTool]) {
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      expect(typeof tool.getLiveStatus).toBe('function');

      const descriptions = new Set<string>();
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
        expect(typeof preset.description).toBe('string');
        expect((preset.description ?? '').length).toBeGreaterThan(30);
        descriptions.add(preset.description ?? '');
      }
      expect(descriptions.size).toBe(4);
    }

    const ctx = {
      duration: 12.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      velviaTool.getLiveStatus?.(
        {
          saturation: 1.46,
          contrast: 1.18,
          greenBoost: 0.18,
          crf: 19,
        },
        ctx,
      ),
    ).toBe(
      'Fuji Velvia 50 · Velvia 50 Vivid (Sat 1.46, Contrast 1.18) · Foliage +0.18 (Deep Emerald) · Quality CRF 19',
    );

    expect(
      velviaTool.getLiveStatus?.(
        {
          saturation: 1.64,
          contrast: 1.28,
          greenBoost: 0.14,
          crf: 20,
        },
        ctx,
      ),
    ).toBe(
      'Fuji Velvia 50 · Ultra-Punchy Slide (Sat 1.64, Contrast 1.28) · Foliage +0.14 (Deep Emerald) · Quality CRF 20',
    );

    expect(
      kodachromeTool.getLiveStatus?.(
        {
          contrast: 1.26,
          redRichness: 0.18,
          grain: 10,
          crf: 20,
        },
        ctx,
      ),
    ).toBe(
      'Kodachrome 64 · Classic K64 Reds (Contrast 1.26, Red +0.18) · Grain 10 (Documentary Grain) · Quality CRF 20',
    );

    expect(
      kodachromeTool.getLiveStatus?.(
        {
          contrast: 1.14,
          redRichness: 0.1,
          grain: 2,
          crf: 18,
        },
        ctx,
      ),
    ).toBe(
      'Kodachrome 64 · Clean Archival (Contrast 1.14, Red +0.1) · Grain 2 (Museum Clean) · Quality CRF 18',
    );

    // Render standalone FujiVelviaTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'velvia_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave217',
      duration: 12.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'velvia_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: velviaTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Emerald Forest' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Fuji Velvia 50 · Velvia 50 Vivid (Sat 1.46, Contrast 1.18) · Foliage +0.18 (Deep Emerald) · Quality CRF 19',
    );
  });
});

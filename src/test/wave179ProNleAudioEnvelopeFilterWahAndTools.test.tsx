/**
 * Combined Wave 179 — Pro-NLE Phase 97 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (SmartCropAiTool & AutoColorCorrectAiTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

describe('Wave 179 — Lazy AudioMixerPanel 100% Astryx Auto-Wah & Envelope Filter UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioEnvelopeFilterWahChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-envelope-filter-wah-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Phase 97 panel + 6 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(6);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-envelope-filter-wah-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo signal)');

    // Select Classic Funk Envelope preset
    const funkBtn = screen.getByTestId(
      'audio-envelope-filter-wah-preset-classic-funk-envelope',
    );
    fireEvent.click(funkBtn);
    expect(funkBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Funk Auto-Wah/);
    expect(statusLine).toHaveTextContent(/380 Hz/);
    expect(statusLine).toHaveTextContent(/Q 5\.5/);
    expect(statusLine).toHaveTextContent(/Mix 85%/);
    expect(onChange).toHaveBeenCalled();

    // Select Slow Ambient Sweep preset
    const lfoBtn = screen.getByTestId('audio-envelope-filter-wah-preset-slow-ambient-sweep');
    fireEvent.click(lfoBtn);
    expect(lfoBtn).toHaveAttribute('aria-pressed', 'true');
    expect(funkBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/LFO Resonant Morph/);
    expect(statusLine).toHaveTextContent(/520 Hz/);

    // Switch mode directly via mode button
    const vocalModeBtn = screen.getByTestId(
      'audio-envelope-filter-wah-mode-vocal-bandpass-sweep',
    );
    fireEvent.click(vocalModeBtn);
    expect(vocalModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lfoBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Vocal Bandpass Sweep/);

    // Adjust Base Cutoff Slider via keyboard ArrowRight
    const baseFreqRoot = screen.getByTestId('audio-envelope-filter-wah-basefreq-slider');
    const baseFreqThumb = within(baseFreqRoot).getByRole('slider');
    fireEvent.keyDown(baseFreqThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/530 Hz/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-envelope-filter-wah-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo signal)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-envelope-filter-wah-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-envelope-filter-wah-sensitivity-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 179 — 2 Upgraded Standalone Media Tools (SmartCropAiTool & AutoColorCorrectAiTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on SmartCropAiTool & AutoColorCorrectAiTool', () => {
    const smartCrop = STABILIZE_AI_CONFIGS.SmartCropAiTool;
    const autoColor = STABILIZE_AI_CONFIGS.AutoColorCorrectAiTool;

    for (const tool of [smartCrop, autoColor]) {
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

    expect(smartCrop.getLiveStatus?.({ ratio: '9:16', focusX: 50, crf: 20 }, dummyCtx)).toBe(
      'Center Aspect Crop · 9:16 Vertical (TikTok / Reels) · Focus 50% (Center Anchor) · Quality CRF 20',
    );
    expect(smartCrop.getLiveStatus?.({ ratio: '4:5', focusX: 30, crf: 19 }, dummyCtx)).toBe(
      'Center Aspect Crop · 4:5 Instagram Portrait · Focus 30% (Left Third) · Quality CRF 19',
    );

    expect(autoColor.getLiveStatus?.({ strength: 0.3, saturation: 1.12 }, dummyCtx)).toBe(
      'Auto Color Correct · Natural Balance (30% equalization) · Vibrance 1.12×',
    );
    expect(autoColor.getLiveStatus?.({ strength: 0.55, saturation: 1.28 }, dummyCtx)).toBe(
      'Auto Color Correct · Vivid Boost (55% equalization) · Vibrance 1.28×',
    );
    expect(autoColor.getLiveStatus?.({ strength: 0.75, saturation: 1.36 }, dummyCtx)).toBe(
      'Auto Color Correct · Strong Rescue (75% equalization) · Vibrance 1.36×',
    );
  });
});

/**
 * Combined Wave 195 — Pro-NLE Phase 113 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (ProgressBarTool & CaptionFadeInTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 195 — Lazy AudioMixerPanel 100% Astryx Phase-Aligned Sub-Bass & Club Mono-Sub UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioPhaseAlignedSubSculptorChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-phase-aligned-sub-sculptor-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 113 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-phase-aligned-sub-sculptor-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (flat low-end)');

    // Select Club PA Mono Sub preset
    const clubBtn = screen.getByTestId('audio-phase-aligned-sub-sculptor-preset-club-pa-mono-sub');
    fireEvent.click(clubBtn);
    expect(clubBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Club Mono Sub/);
    expect(statusLine).toHaveTextContent(/Xover 115 Hz/);
    expect(statusLine).toHaveTextContent(/HPF 30 Hz/);
    expect(statusLine).toHaveTextContent(/Width 0%/);
    expect(statusLine).toHaveTextContent(/Gain \+3\.0 dB/);
    expect(statusLine).toHaveTextContent(/Warmth 35%/);
    expect(statusLine).toHaveTextContent(/Mix 100%/);
    expect(onChange).toHaveBeenCalled();

    // Select Tight Kick Phase Lock preset
    const kickBtn = screen.getByTestId(
      'audio-phase-aligned-sub-sculptor-preset-tight-kick-phase-lock',
    );
    fireEvent.click(kickBtn);
    expect(kickBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clubBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Tight Kick Punch/);
    expect(statusLine).toHaveTextContent(/Xover 95 Hz/);
    expect(statusLine).toHaveTextContent(/Phase -30°/);
    expect(statusLine).toHaveTextContent(/Mix 95%/);

    // Switch mode directly via mode button
    const vinylModeBtn = screen.getByTestId(
      'audio-phase-aligned-sub-sculptor-mode-vinyl-sub-filter',
    );
    fireEvent.click(vinylModeBtn);
    expect(vinylModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(kickBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Vinyl Sub Filter/);

    // Adjust Dry/Wet Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-phase-aligned-sub-sculptor-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 96%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-phase-aligned-sub-sculptor-reset'));
    expect(statusLine).toHaveTextContent('Bypass (flat low-end)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-phase-aligned-sub-sculptor-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-phase-aligned-sub-sculptor-crossover-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 195 — 2 Upgraded Standalone Media Tools (ProgressBarTool & CaptionFadeInTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on ProgressBarTool & CaptionFadeInTool', () => {
    const progressBarTool = TEXT_CAPTIONS_CONFIGS.ProgressBarTool;
    const captionFadeInTool = TEXT_CAPTIONS_CONFIGS.CaptionFadeInTool;

    for (const tool of [progressBarTool, captionFadeInTool]) {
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
      progressBarTool.getLiveStatus?.(
        { color: '#ef4444', height: 10, position: 'bottom', crf: 20 },
        dummyCtx,
      ),
    ).toBe('YouTube Red · 10px · Bottom Edge · CRF 20');
    expect(
      progressBarTool.getLiveStatus?.(
        { color: '#22d3ee', height: 8, position: 'top', crf: 20 },
        dummyCtx,
      ),
    ).toBe('Neon Cyan · 8px · Top Edge · CRF 20');
    expect(
      progressBarTool.getLiveStatus?.(
        { color: '__proto__', height: 12, position: 'constructor', crf: 22 },
        dummyCtx,
      ),
    ).toBe('Custom Color · 12px · Bottom Edge · CRF 22');

    expect(
      captionFadeInTool.getLiveStatus?.(
        { position: 'center', size: 64, startTime: 0.2, fadeDur: 0.4, crf: 18 },
        dummyCtx,
      ),
    ).toBe('Center · 64px · Starts 0.2s · Fade 0.4s · CRF 18');
    expect(
      captionFadeInTool.getLiveStatus?.(
        { position: 'top-center', size: 40, startTime: 0.5, fadeDur: 0.8, crf: 20 },
        dummyCtx,
      ),
    ).toBe('Top-Center · 40px · Starts 0.5s · Fade 0.8s · CRF 20');
    expect(
      captionFadeInTool.getLiveStatus?.(
        { position: '__proto__', size: 48, startTime: 0.5, fadeDur: 1.0, crf: 20 },
        dummyCtx,
      ),
    ).toBe('Bottom-Center · 48px · Starts 0.5s · Fade 1s · CRF 20');
  });
});

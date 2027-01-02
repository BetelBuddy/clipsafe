/**
 * Combined Wave 201 — Pro-NLE Phase 119 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (CaptionStrokeTool & AnimatedCaptionSlideTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 201 — Lazy AudioMixerPanel 100% Astryx Dynamic De-Harsher & Resonance Suppressor UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/delta/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDynamicResonanceChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-dynamic-resonance-suppressor-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 119 panel + 9 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(9);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-dynamic-resonance-suppressor-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Select Harsh Dialogue Tamer preset
    const dialogueBtn = screen.getByTestId(
      'audio-dynamic-resonance-preset-harsh-dialogue-tamer',
    );
    fireEvent.click(dialogueBtn);
    expect(dialogueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Soft · Linked 85%/);
    expect(statusLine).toHaveTextContent(/Box -4\.5dB/);
    expect(statusLine).toHaveTextContent(/Harsh -9\.5dB/);
    expect(statusLine).toHaveTextContent(/Air -6\.0dB/);
    expect(statusLine).toHaveTextContent(/Depth 10\.0dB/);
    expect(statusLine).toHaveTextContent(/Q 4\.5/);
    expect(statusLine).toHaveTextContent(/Mix 100%/);
    expect(onChange).toHaveBeenCalled();

    // Select Bright Cymbal & Acoustic Smoothness preset
    const cymbalBtn = screen.getByTestId(
      'audio-dynamic-resonance-preset-bright-cymbal-acoustic-smoothness',
    );
    fireEvent.click(cymbalBtn);
    expect(cymbalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(dialogueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Hard · M\/S Delta 65%/);
    expect(statusLine).toHaveTextContent(/Air -11\.5dB/);

    // Switch processing mode directly to Soft
    const softBtn = screen.getByTestId('audio-dynamic-resonance-mode-soft');
    fireEvent.click(softBtn);
    expect(softBtn).toHaveAttribute('aria-pressed', 'true');
    expect(cymbalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Soft · M\/S Delta 65%/);

    // Switch stereo link mode to Linked
    const linkedBtn = screen.getByTestId('audio-dynamic-resonance-link-linked');
    fireEvent.click(linkedBtn);
    expect(linkedBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Soft · Linked 65%/);

    // Toggle Delta Audition mode
    const deltaBtn = screen.getByTestId('audio-dynamic-resonance-delta-toggle');
    fireEvent.click(deltaBtn);
    expect(deltaBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/DELTA/);

    // Adjust Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-dynamic-resonance-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 89%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-dynamic-resonance-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');
    expect(deltaBtn).toHaveAttribute('aria-pressed', 'false');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-dynamic-resonance-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-dynamic-resonance-harshness-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 201 — 2 Upgraded Standalone Media Tools (CaptionStrokeTool & AnimatedCaptionSlideTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on CaptionStrokeTool & AnimatedCaptionSlideTool', () => {
    const captionStrokeTool = TEXT_CAPTIONS_CONFIGS.CaptionStrokeTool;
    const animatedCaptionSlideTool = TEXT_CAPTIONS_CONFIGS.AnimatedCaptionSlideTool;

    for (const tool of [captionStrokeTool, animatedCaptionSlideTool]) {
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
      captionStrokeTool.getLiveStatus?.(
        { position: 'center', size: 62, borderw: 10, bordercolor: '#111827', crf: 19 },
        dummyCtx,
      ),
    ).toBe('Center · 62px · 10px Bold stroke (#111827) · CRF 19');

    expect(
      captionStrokeTool.getLiveStatus?.(
        { position: '__proto__', size: 84, borderw: 14, bordercolor: '#09090b', crf: 18 },
        dummyCtx,
      ),
    ).toBe('Bottom-Center · 84px · 14px Heavy stroke (#09090b) · CRF 18');

    expect(
      animatedCaptionSlideTool.getLiveStatus?.(
        { direction: 'right', speed: 1200, size: 56, borderW: 4, crf: 18 },
        dummyCtx,
      ),
    ).toBe('Slide In From Right · 1200 px/s (Snappy) · 56px · 4px outline · CRF 18');

    expect(
      animatedCaptionSlideTool.getLiveStatus?.(
        { direction: 'constructor', speed: 250, size: 52, borderW: 3, crf: 18 },
        dummyCtx,
      ),
    ).toBe('Slide In From Left · 250 px/s (Slow Glide) · 52px · 3px outline · CRF 18');
  });
});

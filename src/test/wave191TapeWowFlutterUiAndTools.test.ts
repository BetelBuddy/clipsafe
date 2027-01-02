/**
 * Combined Wave 191 — Pro-NLE Phase 109 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (RotateTool & BlurBackgroundTool)
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 191 — Lazy AudioMixerPanel 100% Astryx Tape Wow, Flutter & Lo-Fi Character UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioMixerPanel, { onAudioTapeWowFlutterChange: onChange }),
      ),
    );

    const panel = screen.getByTestId('audio-tape-wow-flutter-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 109 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-tape-wow-flutter-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (crystal-locked digital)');

    // Select Lo-Fi Cassette Deck preset
    const cassetteBtn = screen.getByTestId('audio-tape-wow-flutter-preset-lo-fi-cassette-deck');
    fireEvent.click(cassetteBtn);
    expect(cassetteBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Cassette Wow & Flutter/);
    expect(statusLine).toHaveTextContent(/Wow 42% @ 0\.65 Hz/);
    expect(statusLine).toHaveTextContent(/Flutter 32% @ 7\.2 Hz/);
    expect(statusLine).toHaveTextContent(/Warmth 58%/);
    expect(statusLine).toHaveTextContent(/Hiss 26%/);
    expect(statusLine).toHaveTextContent(/Mix 88%/);
    expect(onChange).toHaveBeenCalled();

    // Select Warped Vinyl 33 RPM preset
    const vinylBtn = screen.getByTestId('audio-tape-wow-flutter-preset-warped-vinyl-33rpm');
    fireEvent.click(vinylBtn);
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'true');
    expect(cassetteBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Vinyl Warp Drift/);
    expect(statusLine).toHaveTextContent(/Wow 62% @ 0\.55 Hz/);
    expect(statusLine).toHaveTextContent(/Mix 92%/);

    // Switch mode directly via mode button
    const brokenModeBtn = screen.getByTestId('audio-tape-wow-flutter-mode-broken-tape-wobble');
    fireEvent.click(brokenModeBtn);
    expect(brokenModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vinylBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Broken Tape Wobble/);

    // Adjust Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-tape-wow-flutter-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 93%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-tape-wow-flutter-reset'));
    expect(statusLine).toHaveTextContent('Bypass (crystal-locked digital)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-tape-wow-flutter-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-tape-wow-flutter-wow-depth-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 191 — 2 Upgraded Standalone Media Tools (RotateTool & BlurBackgroundTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on RotateTool & BlurBackgroundTool', () => {
    const rotateTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RotateTool;
    const blurBgTool = TEXT_CAPTIONS_CONFIGS.BlurBackgroundTool;

    for (const tool of [rotateTool, blurBgTool]) {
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

    expect(rotateTool.getLiveStatus?.({ angle: '90' }, dummyCtx)).toBe(
      'Rotate 90° Clockwise · Output: 1080×1920',
    );
    expect(rotateTool.getLiveStatus?.({ angle: '270' }, dummyCtx)).toBe(
      'Rotate 90° Counter-Clockwise · Output: 1080×1920',
    );
    expect(rotateTool.getLiveStatus?.({ angle: '180' }, dummyCtx)).toBe(
      'Rotate 180° Upside Down · Output: 1920×1080',
    );
    expect(rotateTool.getLiveStatus?.({ angle: 'hflip' }, dummyCtx)).toBe(
      'Flip Horizontal (Mirror) · Output: 1920×1080',
    );
    expect(rotateTool.getLiveStatus?.({ angle: '__proto__' }, dummyCtx)).toBe(
      'Rotate 90° Clockwise · Output: 1080×1920',
    );

    expect(
      blurBgTool.getLiveStatus?.({ preset: '1920x1080', blur: 36, darken: -0.25, crf: 19 }, dummyCtx),
    ).toBe(
      'Blurred Background Fill · 1920×1080 (Landscape 16:9) · 36px (Heavy Bokeh) · Dim -25% · Quality CRF 19',
    );
    expect(
      blurBgTool.getLiveStatus?.({ preset: '1080x1920', blur: 24, darken: -0.15, crf: 20 }, dummyCtx),
    ).toBe(
      'Blurred Background Fill · 1080×1920 (Vertical 9:16) · 24px (Soft Blur) · Dim -15% · Quality CRF 20',
    );
    expect(
      blurBgTool.getLiveStatus?.({ preset: '__proto__', blur: 10, darken: -0.1, crf: 20 }, dummyCtx),
    ).toBe(
      'Blurred Background Fill · 1920×1080 (Landscape 16:9) · 10px (Light Blur) · Dim -10% · Quality CRF 20',
    );
  });
});

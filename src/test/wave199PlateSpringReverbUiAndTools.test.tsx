/**
 * Combined Wave 199 — Pro-NLE Phase 117 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (CaptionColorTool & CaptionSizeTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 199 — Lazy AudioMixerPanel 100% Astryx Vintage Plate & Spring Reverb UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/topologies/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioPlateSpringReverbChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-plate-spring-reverb-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 117 panel + 8 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(8);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-plate-spring-reverb-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Select Vocal EMT-140 Plate preset
    const emtBtn = screen.getByTestId('audio-plate-spring-reverb-preset-vocal-emt140-plate');
    fireEvent.click(emtBtn);
    expect(emtBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/EMT-140 Steel Plate/);
    expect(statusLine).toHaveTextContent(/Pre 28ms/);
    expect(statusLine).toHaveTextContent(/Decay 1\.8s/);
    expect(statusLine).toHaveTextContent(/Damp 6\.5kHz/);
    expect(statusLine).toHaveTextContent(/HPF 180Hz/);
    expect(statusLine).toHaveTextContent(/Width 125%/);
    expect(statusLine).toHaveTextContent(/Duck -8\.0dB\/220ms/);
    expect(statusLine).toHaveTextContent(/Mix 26%/);
    expect(onChange).toHaveBeenCalled();

    // Select Ducked Twin-Spring preset
    const twinSpringBtn = screen.getByTestId(
      'audio-plate-spring-reverb-preset-dialogue-ducked-twin-spring',
    );
    fireEvent.click(twinSpringBtn);
    expect(twinSpringBtn).toHaveAttribute('aria-pressed', 'true');
    expect(emtBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Twin-Spring Stereo/);
    expect(statusLine).toHaveTextContent(/Duck -14\.0dB\/180ms/);

    // Switch topology directly via topology button
    const goldFoilBtn = screen.getByTestId('audio-plate-spring-reverb-topology-gold-foil');
    fireEvent.click(goldFoilBtn);
    expect(goldFoilBtn).toHaveAttribute('aria-pressed', 'true');
    expect(twinSpringBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Gold Foil Plate/);

    // Adjust Wet/Dry Mix slider via keyboard ArrowRight
    const mixSliderRoot = screen.getByTestId('audio-plate-spring-reverb-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowRight' });
    expect(statusLine).toHaveTextContent(/Mix 31%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-plate-spring-reverb-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-plate-spring-reverb-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-plate-spring-reverb-predelay-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 199 — 2 Upgraded Standalone Media Tools (CaptionColorTool & CaptionSizeTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on CaptionColorTool & CaptionSizeTool', () => {
    const captionColorTool = TEXT_CAPTIONS_CONFIGS.CaptionColorTool;
    const captionSizeTool = TEXT_CAPTIONS_CONFIGS.CaptionSizeTool;

    for (const tool of [captionColorTool, captionSizeTool]) {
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
      captionColorTool.getLiveStatus?.(
        { color: 'cyan', position: 'center', size: 60, borderw: 3, crf: 20 },
        dummyCtx,
      ),
    ).toBe('Cyan · Center · 60px · 3px outline · CRF 20');

    expect(
      captionColorTool.getLiveStatus?.(
        { color: '__proto__', position: 'constructor', size: 54, borderw: 4, crf: 18 },
        dummyCtx,
      ),
    ).toBe('Yellow · Bottom-Center · 54px · 4px outline · CRF 18');

    expect(
      captionSizeTool.getLiveStatus?.(
        { size: 96, position: 'center', color: '#fde047', borderw: 5, crf: 18 },
        dummyCtx,
      ),
    ).toBe('96px (Headline) · Center · 5px outline · CRF 18');

    expect(
      captionSizeTool.getLiveStatus?.(
        { size: 136, position: '__proto__', color: '#ffffff', borderw: 6, crf: 18 },
        dummyCtx,
      ),
    ).toBe('136px (Poster) · Bottom-Center · 6px outline · CRF 18');
  });
});

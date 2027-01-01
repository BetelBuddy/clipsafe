/**
 * Combined Wave 197 — Pro-NLE Phase 115 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Media Tools (KaraokeCaptionsTool & AutoCaptionStyleTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';

describe('Wave 197 — Lazy AudioMixerPanel 100% Astryx Broadcast Dialogue Intelligibility UI', () => {
  it('renders collapsible 100% Astryx panel with 0 raw HTML form controls, toggles presets/modes/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDialogueIntelligibilityChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-dialogue-intelligibility-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the Phase 115 panel + 7 accessible role="slider" controls
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(within(panel).getAllByRole('slider')).toHaveLength(7);

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-dialogue-intelligibility-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (unprocessed dialogue)');

    // Select Broadcast Anchor Clarity preset
    const broadcastBtn = screen.getByTestId(
      'audio-dialogue-intelligibility-preset-broadcast-anchor-clarity',
    );
    fireEvent.click(broadcastBtn);
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Broadcast Speech Focus/);
    expect(statusLine).toHaveTextContent(/HPF 85 Hz/);
    expect(statusLine).toHaveTextContent(/Mud -3\.0 dB/);
    expect(statusLine).toHaveTextContent(/Formant \+3\.5 dB/);
    expect(statusLine).toHaveTextContent(/Clarity 45%/);
    expect(statusLine).toHaveTextContent(/SibGuard 40%/);
    expect(statusLine).toHaveTextContent(/Mix 100%/);
    expect(onChange).toHaveBeenCalled();

    // Select Noisy Room Speech Rescue preset
    const rescueBtn = screen.getByTestId(
      'audio-dialogue-intelligibility-preset-noisy-room-speech-rescue',
    );
    fireEvent.click(rescueBtn);
    expect(rescueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Noisy Room Clarity/);
    expect(statusLine).toHaveTextContent(/HPF 120 Hz/);
    expect(statusLine).toHaveTextContent(/Mud -5\.5 dB/);

    // Switch mode directly via mode button
    const consonantModeBtn = screen.getByTestId(
      'audio-dialogue-intelligibility-mode-consonant-articulation',
    );
    fireEvent.click(consonantModeBtn);
    expect(consonantModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(rescueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Consonant Articulation/);

    // Adjust Dry/Wet Mix slider via keyboard ArrowLeft
    const mixSliderRoot = screen.getByTestId('audio-dialogue-intelligibility-mix-slider');
    const mixThumb = within(mixSliderRoot).getByRole('slider');
    fireEvent.keyDown(mixThumb, { key: 'ArrowLeft' });
    expect(statusLine).toHaveTextContent(/Mix 99%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-dialogue-intelligibility-reset'));
    expect(statusLine).toHaveTextContent('Bypass (unprocessed dialogue)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-dialogue-intelligibility-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-dialogue-intelligibility-lowcut-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 197 — 2 Upgraded Standalone Media Tools (KaraokeCaptionsTool & AutoCaptionStyleTool)', () => {
  it('freezes 4 studio presets with rich descriptions and exposes module-level ReadonlyMap-backed getLiveStatus on KaraokeCaptionsTool & AutoCaptionStyleTool', () => {
    const karaokeTool = TEXT_CAPTIONS_CONFIGS.KaraokeCaptionsTool;
    const autoStyleTool = TEXT_CAPTIONS_CONFIGS.AutoCaptionStyleTool;

    for (const tool of [karaokeTool, autoStyleTool]) {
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
      karaokeTool.getLiveStatus?.(
        {
          text: 'Privacy first browser video editing',
          wordDur: 0.4,
          size: 64,
          position: 'center',
          activeColor: '#facc15',
        },
        dummyCtx,
      ),
    ).toBe('5 words · 0.4s/word (2.0s) · 64px · Center · Highlight #facc15');
    expect(
      karaokeTool.getLiveStatus?.(
        {
          text: 'Prototype safe check',
          wordDur: 0.5,
          size: 58,
          position: '__proto__',
          activeColor: '#22d3ee',
        },
        dummyCtx,
      ),
    ).toBe('3 words · 0.5s/word (1.5s) · 58px · Bottom Center · Highlight #22d3ee');

    // Prototype-safe buildArgs alignment fallback on KaraokeCaptionsTool
    const builtKaraoke = karaokeTool.buildArgs(
      {
        text: 'Hello world',
        wordDur: 0.5,
        size: 56,
        position: 'constructor',
        activeColor: '#facc15',
        crf: 20,
        format: 'mp4',
      },
      'mp4',
    );
    expect(builtKaraoke.extraInputs).toHaveLength(1);

    expect(
      autoStyleTool.getLiveStatus?.({ style: 'youtube', size: 46, crf: 18 }, dummyCtx),
    ).toBe('YouTube Clean White (#ffffff) · 46px · CRF 18');
    expect(
      autoStyleTool.getLiveStatus?.({ style: 'news', size: 40, crf: 18 }, dummyCtx),
    ).toBe('Broadcast News Bar (Navy Box) · 40px · CRF 18');
    expect(
      autoStyleTool.getLiveStatus?.({ style: '__proto__', size: 58, crf: 20 }, dummyCtx),
    ).toBe('TikTok Bold Yellow (#facc15, UPPERCASE) · 58px · CRF 20');
  });
});

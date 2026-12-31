/**
 * Combined Wave 169 — Pro-NLE Phase 87 Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio/Media Tools (AudioOnlyExportTool & ProResExportTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';

describe('Wave 169 — Lazy AudioMixerPanel 100% Astryx Stereo Delay & Tape Echo UI', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioStereoTapeDelayChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-stereo-tape-delay-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-stereo-tape-delay-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (dry stereo delay)');

    // Select Wide Ping-Pong Echo preset
    const pingPongBtn = screen.getByTestId('audio-stereo-tape-delay-preset-wide-ping-pong-echo');
    fireEvent.click(pingPongBtn);
    expect(pingPongBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(/Ping-Pong Echo/);
    expect(statusLine).toHaveTextContent(/L 280 ms \/ R 420 ms/);
    expect(statusLine).toHaveTextContent(/FB 42%/);
    expect(statusLine).toHaveTextContent(/Mix 38%/);
    expect(onChange).toHaveBeenCalled();

    // Select Warm Tape Space Echo preset
    const tapeBtn = screen.getByTestId('audio-stereo-tape-delay-preset-warm-tape-space-echo');
    fireEvent.click(tapeBtn);
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(pingPongBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/Vintage Tape Echo/);
    expect(statusLine).toHaveTextContent(/Flutter 62%/);

    // Adjust sliders
    fireEvent.change(screen.getByTestId('audio-stereo-tape-delay-left-slider'), {
      target: { value: '180' },
    });
    expect(statusLine).toHaveTextContent(/L 180 ms/);
    expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.change(screen.getByTestId('audio-stereo-tape-delay-right-slider'), {
      target: { value: '360' },
    });
    expect(statusLine).toHaveTextContent(/R 360 ms/);

    fireEvent.change(screen.getByTestId('audio-stereo-tape-delay-feedback-slider'), {
      target: { value: '60' },
    });
    expect(statusLine).toHaveTextContent(/FB 60%/);

    fireEvent.change(screen.getByTestId('audio-stereo-tape-delay-mix-slider'), {
      target: { value: '50' },
    });
    expect(statusLine).toHaveTextContent(/Mix 50%/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-stereo-tape-delay-reset'));
    expect(statusLine).toHaveTextContent('Bypass (dry stereo delay)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-stereo-tape-delay-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-stereo-tape-delay-left-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 169 — 2 Upgraded Standalone Audio/Media Tools (AudioOnlyExportTool & ProResExportTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on AudioOnlyExportTool & ProResExportTool', () => {
    const audioOnly = FORMAT_SOCIAL_CONFIGS.AudioOnlyExportTool;
    const proresExport = FORMAT_SOCIAL_CONFIGS.ProResExportTool;

    for (const tool of [audioOnly, proresExport]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const dummyCtx = {
      duration: 60,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    const mp3Status = audioOnly.getLiveStatus?.(
      { format: 'mp3', bitrate: '320k', sampleRate: '48000' },
      dummyCtx,
    );
    expect(mp3Status).toContain('Audio Only Export · MP3 · 320 kbps · 48 kHz');

    const wavStatus = audioOnly.getLiveStatus?.(
      { format: 'wav', bitrate: '192k', sampleRate: '44100' },
      dummyCtx,
    );
    expect(wavStatus).toContain('Audio Only Export · WAV (Lossless PCM) · Lossless · 44.1 kHz');

    expect(
      proresExport.getLiveStatus?.({ profile: 'all-intra-hq', audioCodec: 'pcm' }, dummyCtx),
    ).toBe('Editing Master Export: All-Intra HQ (CRF 15 MOV) · PCM 16-bit WAV');
    expect(
      proresExport.getLiveStatus?.({ profile: 'near-lossless', audioCodec: 'aac' }, dummyCtx),
    ).toBe('Editing Master Export: Near-Lossless Master (CRF 12 MOV) · AAC 320 kbps');
  });
});

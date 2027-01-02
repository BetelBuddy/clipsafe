/**
 * Combined Wave 222 — Pro-NLE Phase 140
 * Lazy 100% Astryx VideoScopesPanel Optical Dichroic Polarizer, Glare Cut & Sky-Foliage Contrast UI
 * + 2 Upgraded Standalone Audio Tools (BassBoostTool & TrebleBoostTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 222 — Pro-NLE Phase 140 Optical Dichroic Polarizer UI + Standalone Audio Tool Upgrades', () => {
  it('renders lazy 100% Astryx Optical Dichroic Polarizer panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onPolarizerChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoDichroicPolarizerChange: onPolarizerChange,
        }),
      ),
    );

    const panel = await waitFor(() => screen.getByTestId('video-dichroic-polarizer-panel'));
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-dichroic-polarizer-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea, label')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-dichroic-polarizer-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (dichroic polarizer off)');

    // Click Coastal Glare Cut preset
    const coastalBtn = screen.getByTestId('video-dichroic-polarizer-preset-coastal-water-glare-cut');
    fireEvent.click(coastalBtn);
    expect(coastalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe('Linear Brewster · 90° · Glare 84% · Sky 58% · Mix 92%');
    expect(onPolarizerChange).toHaveBeenCalled();

    // Switch polarizer filter mode to Warm Gold-N-Blue
    const warmModeBtn = screen.getByTestId('video-dichroic-polarizer-mode-warm-gold-n-blue');
    fireEvent.click(warmModeBtn);
    expect(warmModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(coastalBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Warm Gold-N-Blue');

    // Click Alpine Rayleigh Sky preset
    const alpineBtn = screen.getByTestId('video-dichroic-polarizer-preset-alpine-rayleigh-sky');
    fireEvent.click(alpineBtn);
    expect(alpineBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe('Circular CPL · 78° · Glare 52% · Sky 82% · Mix 90%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-dichroic-polarizer-rotation-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-glare-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-sky-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-foliage-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-exposure-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-rolloff-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-dichroic-polarizer-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-dichroic-polarizer-reset'));
    expect(status.textContent).toBe('Bypass (dichroic polarizer off)');
    expect(alpineBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-dichroic-polarizer-status')).toBeNull();
  });

  it('verifies upgraded BassBoostTool & TrebleBoostTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const bassBoostTool = AUDIO_CONFIGS.BassBoostTool;
    const trebleBoostTool = AUDIO_CONFIGS.TrebleBoostTool;
    const ctx = {
      duration: 28.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // BassBoostTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(bassBoostTool.presets).toHaveLength(4);
    expect(Object.isFrozen(bassBoostTool.presets)).toBe(true);
    const bassDescriptions = new Set<string>();
    for (const preset of bassBoostTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      bassDescriptions.add(preset.description ?? '');
    }
    expect(bassDescriptions.size).toBe(4);
    expect(bassBoostTool.getLiveStatus?.({ gain: 4, freq: 110, bitrate: '192k' }, ctx)).toBe(
      'Bass: +4 dB at 110 Hz (Warm Podcast) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(bassBoostTool.getLiveStatus?.({ gain: 14, freq: 65, bitrate: '320k' }, ctx)).toBe(
      'Bass: +14 dB at 65 Hz (Heavy Sub Bass) · Audio: 320k (Studio Master, video stream copied)',
    );

    // TrebleBoostTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(trebleBoostTool.presets).toHaveLength(4);
    expect(Object.isFrozen(trebleBoostTool.presets)).toBe(true);
    const trebleDescriptions = new Set<string>();
    for (const preset of trebleBoostTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      trebleDescriptions.add(preset.description ?? '');
    }
    expect(trebleDescriptions.size).toBe(4);
    expect(trebleBoostTool.getLiveStatus?.({ gain: 5, freq: 3500, bitrate: '192k' }, ctx)).toBe(
      'Treble: +5 dB at 3.50 kHz (Vocal Presence) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(trebleBoostTool.getLiveStatus?.({ gain: -5, freq: 5000, bitrate: '320k' }, ctx)).toBe(
      'Treble: -5 dB at 5 kHz (Tame Harshness) · Audio: 320k (Studio Master, video stream copied)',
    );

    // Render standalone BassBoostTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'podcast_bass_wave222.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave222',
      duration: 28.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'podcast_bass_wave222.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: bassBoostTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Sub Bass (+14 dB)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Bass: +14 dB at 65 Hz (Heavy Sub Bass) · Audio: 192k (High Quality, video stream copied)',
    );
  });
});

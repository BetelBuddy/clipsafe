/**
 * Combined Wave 220 — Pro-NLE Phase 138
 * Lazy 100% Astryx VideoScopesPanel Wet-Plate Collodion, Cyanotype & Silver-Gelatin Toning UI
 * + 2 Upgraded Standalone Audio Tools (VolumeNormalizeTool & AudioFadeTool).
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

describe('Wave 220 — Pro-NLE Phase 138 Darkroom Collodion Toning UI + Standalone Audio Tool Upgrades', () => {
  it('renders lazy 100% Astryx Darkroom Collodion Toning panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onDarkroomChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoDarkroomCollodionToningChange: onDarkroomChange,
        }),
      ),
    );

    const panel = await waitFor(() =>
      screen.getByTestId('video-darkroom-collodion-toning-panel'),
    );
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-darkroom-collodion-toning-toggle');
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
    const status = screen.getByTestId('video-darkroom-collodion-toning-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (darkroom collodion & toning off)');

    // Click Tintype Wet-Plate preset
    const tintypeBtn = screen.getByTestId(
      'video-darkroom-collodion-toning-preset-tintype-wet-plate-portrait',
    );
    fireEvent.click(tintypeBtn);
    expect(tintypeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Wet-Plate Collodion · EV +0.15 · Tone 78% · Pour 52% · Mix 94%',
    );
    expect(onDarkroomChange).toHaveBeenCalled();

    // Switch darkroom chemical process to Cyanotype Prussian-Blue
    const cyanoProcBtn = screen.getByTestId(
      'video-darkroom-collodion-toning-process-cyanotype-prussian',
    );
    fireEvent.click(cyanoProcBtn);
    expect(cyanoProcBtn.getAttribute('aria-pressed')).toBe('true');
    expect(tintypeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Cyanotype Prussian-Blue');

    // Click Archival Platinum-Palladium preset
    const platBtn = screen.getByTestId(
      'video-darkroom-collodion-toning-preset-archival-platinum-palladium',
    );
    fireEvent.click(platBtn);
    expect(platBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Platinum-Palladium · EV +0.10 · Tone 68% · Pour 18% · Mix 90%',
    );

    // Verify all 8 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-exposure-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-contrast-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-shoulder-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-density-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-warmth-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-vignette-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-grain-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-darkroom-collodion-toning-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-darkroom-collodion-toning-reset'));
    expect(status.textContent).toBe('Bypass (darkroom collodion & toning off)');
    expect(platBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-darkroom-collodion-toning-status')).toBeNull();
  });

  it('verifies upgraded VolumeNormalizeTool & AudioFadeTool have 4 deeply frozen presets with rich descriptions and module-level ReadonlyMap telemetry', () => {
    const volumeNormalizeTool = AUDIO_CONFIGS.VolumeNormalizeTool;
    const audioFadeTool = AUDIO_CONFIGS.AudioFadeTool;
    const ctx = {
      duration: 32.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // VolumeNormalizeTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(volumeNormalizeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(volumeNormalizeTool.presets)).toBe(true);
    const volDescriptions = new Set<string>();
    for (const preset of volumeNormalizeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      volDescriptions.add(preset.description ?? '');
    }
    expect(volDescriptions.size).toBe(4);
    expect(
      volumeNormalizeTool.getLiveStatus?.({ target: -14, truePeak: -1.5, bitrate: '192k' }, ctx),
    ).toBe(
      'Target: -14 LUFS (YouTube / Streaming) · True Peak: -1.5 dBTP · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      volumeNormalizeTool.getLiveStatus?.({ target: -23, truePeak: -2, bitrate: '320k' }, ctx),
    ).toBe(
      'Target: -23 LUFS (Broadcast EBU R128) · True Peak: -2 dBTP · Audio: 320k (Studio Master, video stream copied)',
    );

    // AudioFadeTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(audioFadeTool.presets).toHaveLength(4);
    expect(Object.isFrozen(audioFadeTool.presets)).toBe(true);
    const fadeDescriptions = new Set<string>();
    for (const preset of audioFadeTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(30);
      fadeDescriptions.add(preset.description ?? '');
    }
    expect(fadeDescriptions.size).toBe(4);
    expect(
      audioFadeTool.getLiveStatus?.({ type: 'both', duration: 1.5, curve: 'exp', bitrate: '192k' }, ctx),
    ).toBe('Fade In & Out · 1.5s (Exponential curve) · Clip: 32.0s · Audio: 192k (High Quality)');
    expect(
      audioFadeTool.getLiveStatus?.({ type: 'out', duration: 2, curve: 'log', bitrate: '320k' }, ctx),
    ).toBe('Fade Out Only · 2s (Logarithmic curve) · Clip: 32.0s · Audio: 320k (Studio Master)');

    // Render standalone AudioFadeTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'podcast_intro_wave220.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave220',
      duration: 32.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'podcast_intro_wave220.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: audioFadeTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Cinematic 3s' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Fade In & Out · 3s (Exponential curve) · Clip: 32.0s · Audio: 192k (High Quality)',
    );
  });
});

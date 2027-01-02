/**
 * Combined Wave 226 — Pro-NLE Phase 144
 * Lazy 100% Astryx VideoScopesPanel Optical Stereo Anaglyph 3D Depth & Lenticular Parallax UI
 * + 2 Upgraded Standalone Audio Tools (DeEsserTool & AudioDelayTool).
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

describe('Wave 226 — Pro-NLE Phase 144 Anaglyph 3D Depth UI + Standalone Audio Tool Upgrades', () => {
  it('renders lazy 100% Astryx Optical Stereo Anaglyph 3D Depth panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onAnaglyphChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoAnaglyphDepthParallaxChange: onAnaglyphChange,
        }),
      ),
    );

    const panel = await waitFor(() => screen.getByTestId('video-anaglyph-depth-parallax-panel'));
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-anaglyph-depth-parallax-toggle');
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
    const status = screen.getByTestId('video-anaglyph-depth-parallax-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (anaglyph 3D depth off)');

    // Click Cinema Dubois 3D preset
    const duboisBtn = screen.getByTestId('video-anaglyph-depth-parallax-preset-cinema-dubois-3d');
    fireEvent.click(duboisBtn);
    expect(duboisBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe('Dubois Red-Cyan · 8px · Plane 50% · Ghost 78% · Mix 100%');
    expect(onAnaglyphChange).toHaveBeenCalled();

    // Switch projection mode to ColorCode Amber-Blue
    const amberModeBtn = screen.getByTestId(
      'video-anaglyph-depth-parallax-mode-colorcode-amber-blue',
    );
    fireEvent.click(amberModeBtn);
    expect(amberModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(duboisBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('ColorCode Amber-Blue');

    // Toggle diagnostic Depth Map view
    const depthMapBtn = screen.getByTestId('video-anaglyph-depth-parallax-depth-map-toggle');
    expect(depthMapBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(depthMapBtn);
    expect(depthMapBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('· Depth Map');

    // Click Subtle Lenticular Depth preset
    const lenticularBtn = screen.getByTestId(
      'video-anaglyph-depth-parallax-preset-subtle-lenticular-depth',
    );
    fireEvent.click(lenticularBtn);
    expect(lenticularBtn.getAttribute('aria-pressed')).toBe('true');
    expect(depthMapBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toBe('Lenticular Relief · 5px · Plane 48% · Ghost 82% · Mix 88%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-anaglyph-depth-parallax-px-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anaglyph-depth-parallax-convergence-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-anaglyph-depth-parallax-contrast-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anaglyph-depth-parallax-ghost-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anaglyph-depth-parallax-chroma-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anaglyph-depth-parallax-edge-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-anaglyph-depth-parallax-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-anaglyph-depth-parallax-reset'));
    expect(status.textContent).toBe('Bypass (anaglyph 3D depth off)');
    expect(lenticularBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-anaglyph-depth-parallax-status')).toBeNull();
  });

  it('verifies upgraded DeEsserTool & AudioDelayTool have 4 deeply frozen presets with rich descriptions (>40 chars) and module-level ReadonlyMap telemetry', () => {
    const deEsserTool = AUDIO_CONFIGS.DeEsserTool;
    const audioDelayTool = AUDIO_CONFIGS.AudioDelayTool;
    const ctx = {
      duration: 28.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // DeEsserTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(deEsserTool.presets).toHaveLength(4);
    expect(Object.isFrozen(deEsserTool.presets)).toBe(true);
    const deEsserDescriptions = new Set<string>();
    for (const preset of deEsserTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      deEsserDescriptions.add(preset.description ?? '');
    }
    expect(deEsserDescriptions.size).toBe(4);
    expect(
      deEsserTool.getLiveStatus?.({ freq: 5800, reduction: -6, qWidth: 2.0, bitrate: '192k' }, ctx),
    ).toBe(
      'De-Esser: -6 dB at 5.8 kHz (Q 2.0 · Male Voice) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      deEsserTool.getLiveStatus?.({ freq: 6500, reduction: -11, qWidth: 1.6, bitrate: '320k' }, ctx),
    ).toBe(
      'De-Esser: -11 dB at 6.5 kHz (Q 1.6 · Heavy Sibilance) · Audio: 320k (Studio Master, video stream copied)',
    );

    // AudioDelayTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(audioDelayTool.presets).toHaveLength(4);
    expect(Object.isFrozen(audioDelayTool.presets)).toBe(true);
    const delayDescriptions = new Set<string>();
    for (const preset of audioDelayTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      delayDescriptions.add(preset.description ?? '');
    }
    expect(delayDescriptions.size).toBe(4);
    expect(audioDelayTool.getLiveStatus?.({ delayMs: -200, bitrate: '192k' }, ctx)).toBe(
      'Audio Offset: -200 ms (Advance Audio · Bluetooth / Wireless Sync) · Audio: 192k (High Quality, video stream copied)',
    );
    expect(audioDelayTool.getLiveStatus?.({ delayMs: 300, bitrate: '320k' }, ctx)).toBe(
      'Audio Offset: +300 ms (Delay Audio · Heavy Drift Correction) · Audio: 320k (Studio Master, video stream copied)',
    );

    // Render standalone DeEsserTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'podcast_wave226.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave226',
      duration: 28.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'podcast_wave226.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: deEsserTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Female Voice (7.2 kHz)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'De-Esser: -6 dB at 7.2 kHz (Q 2.2 · Female Voice) · Audio: 192k (High Quality, video stream copied)',
    );
  });
});

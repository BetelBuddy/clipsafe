/**
 * Combined Wave 224 — Pro-NLE Phase 142
 * Lazy 100% Astryx VideoScopesPanel Optical Bi-Color Gel, Split-Key Cinema Lighting & Contrast UI
 * + 2 Upgraded Standalone Audio Tools (PitchShiftTool & StereoWidenTool).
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

describe('Wave 224 — Pro-NLE Phase 142 Bi-Color Gel Lighting UI + Standalone Audio Tool Upgrades', () => {
  it('renders lazy 100% Astryx Optical Bi-Color Gel Lighting panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', async () => {
    const onGelChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoBiColorGelLightingChange: onGelChange,
        }),
      ),
    );

    const panel = await waitFor(() => screen.getByTestId('video-bicolor-gel-lighting-panel'));
    expect(panel).toBeInTheDocument();

    // Expand collapsible panel
    const toggleBtn = screen.getByTestId('video-bicolor-gel-lighting-toggle');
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
    const status = screen.getByTestId('video-bicolor-gel-lighting-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (bi-color gel lighting off)');

    // Click Blade Teal & Amber Key preset
    const bladeBtn = screen.getByTestId('video-bicolor-gel-lighting-preset-blade-teal-amber-key');
    fireEvent.click(bladeBtn);
    expect(bladeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe('Split-Key Rim · 35° · Key 32°/76% · Fill 192°/68% · Mix 92%');
    expect(onGelChange).toHaveBeenCalled();

    // Switch lighting mode to Neon Cyber Duotone
    const neonModeBtn = screen.getByTestId('video-bicolor-gel-lighting-mode-neon-cyber-duotone');
    fireEvent.click(neonModeBtn);
    expect(neonModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(bladeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('Neon Cyber Duotone');

    // Click Neon Magenta & Cyan Rim preset
    const neonPresetBtn = screen.getByTestId(
      'video-bicolor-gel-lighting-preset-neon-magenta-cyan-rim',
    );
    fireEvent.click(neonPresetBtn);
    expect(neonPresetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toBe(
      'Neon Cyber Duotone · 145° · Key 318°/82% · Fill 186°/78% · Mix 90%',
    );

    // Verify all 8 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-bicolor-gel-lighting-angle-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-bicolor-gel-lighting-feather-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-bicolor-gel-lighting-key-hue-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-bicolor-gel-lighting-key-intensity-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-bicolor-gel-lighting-fill-hue-slider')).toBeInTheDocument();
    expect(
      screen.getByTestId('video-bicolor-gel-lighting-fill-intensity-slider'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('video-bicolor-gel-lighting-protection-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-bicolor-gel-lighting-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-bicolor-gel-lighting-reset'));
    expect(status.textContent).toBe('Bypass (bi-color gel lighting off)');
    expect(neonPresetBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse toggle
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-bicolor-gel-lighting-status')).toBeNull();
  });

  it('verifies upgraded PitchShiftTool & StereoWidenTool have 4 deeply frozen presets with rich descriptions (>40 chars) and module-level ReadonlyMap telemetry', () => {
    const pitchShiftTool = AUDIO_CONFIGS.PitchShiftTool;
    const stereoWidenTool = AUDIO_CONFIGS.StereoWidenTool;
    const ctx = {
      duration: 32.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // PitchShiftTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(pitchShiftTool.presets).toHaveLength(4);
    expect(Object.isFrozen(pitchShiftTool.presets)).toBe(true);
    const pitchDescriptions = new Set<string>();
    for (const preset of pitchShiftTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      pitchDescriptions.add(preset.description ?? '');
    }
    expect(pitchDescriptions.size).toBe(4);
    expect(
      pitchShiftTool.getLiveStatus?.({ semitones: -5, sampleRate: '48000', bitrate: '192k' }, ctx),
    ).toBe(
      'Pitch: -5 semitones (Deep Voice) · Sample Rate: 48 kHz · Audio: 192k (High Quality, duration preserved)',
    );
    expect(
      pitchShiftTool.getLiveStatus?.({ semitones: 2, sampleRate: '44100', bitrate: '320k' }, ctx),
    ).toBe(
      'Pitch: +2 semitones (Subtle Bright) · Sample Rate: 44.1 kHz · Audio: 320k (Studio Master, duration preserved)',
    );

    // StereoWidenTool deeply frozen presets with rich descriptions + ReadonlyMap live status
    expect(stereoWidenTool.presets).toHaveLength(4);
    expect(Object.isFrozen(stereoWidenTool.presets)).toBe(true);
    const widenDescriptions = new Set<string>();
    for (const preset of stereoWidenTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description && preset.description.length).toBeGreaterThan(40);
      widenDescriptions.add(preset.description ?? '');
    }
    expect(widenDescriptions.size).toBe(4);
    expect(
      stereoWidenTool.getLiveStatus?.({ width: 1.8, balance: 0, bitrate: '192k' }, ctx),
    ).toBe(
      'Stereo Width: 1.8× (Wide Cinema) · Balance: Center · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      stereoWidenTool.getLiveStatus?.({ width: 0.5, balance: -0.2, bitrate: '320k' }, ctx),
    ).toBe(
      'Stereo Width: 0.5× (Focused Narrow) · Balance: Left 20% · Audio: 320k (Studio Master, video stream copied)',
    );

    // Render standalone PitchShiftTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'voiceover_wave224.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave224',
      duration: 32.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'voiceover_wave224.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: pitchShiftTool }),
        ),
      ),
    );
    const presetBtn = screen.getByRole('button', { name: 'Warm Baritone (-2 st)' });
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(presetBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Pitch: -2 semitones (Warm Baritone) · Sample Rate: 44.1 kHz · Audio: 192k (High Quality, duration preserved)',
    );
  });
});

/**
 * Combined Wave 194 — Pro-NLE Phase 112
 * Lazy 100% Astryx VideoScopesPanel Anamorphic De-Squeeze, Cinema Aspect Framing
 * & Letterbox Matte UI + 2 Upgraded Standalone Tools (ScrollingTextTool & LowerThirdTool).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 194 — Pro-NLE Phase 112 Anamorphic De-Squeeze & Cinema Matte UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Anamorphic De-Squeeze & Cinema Matte panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onAnamorphicChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoAnamorphicDesqueezeMatteChange: onAnamorphicChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-anamorphic-desqueeze-matte-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-anamorphic-desqueeze-matte-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (native frame aspect)');

    // Click Atlas 2x CinemaScope preset
    const atlasBtn = screen.getByTestId(
      'video-anamorphic-desqueeze-matte-preset-atlas-2x-cinemascope',
    );
    fireEvent.click(atlasBtn);
    expect(atlasBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('2.0x Scope');
    expect(status.textContent).toContain('2.00x → 2.39:1');
    expect(onAnamorphicChange).toHaveBeenCalled();

    // Switch mode to Cinema Matte Crop
    const matteCropBtn = screen.getByTestId(
      'video-anamorphic-desqueeze-matte-mode-cinema-matte-crop',
    );
    fireEvent.click(matteCropBtn);
    expect(matteCropBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Cinema Matte Crop');
    expect(status.textContent).toContain('1.00x → 2.39:1');

    // Toggle Safe Guides on
    const safeGuidesBtn = screen.getByTestId(
      'video-anamorphic-desqueeze-matte-safe-guides-toggle',
    );
    expect(safeGuidesBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(safeGuidesBtn);
    expect(safeGuidesBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Guides On');

    // Click IMAX 1.90 Framing Guide preset
    const imaxBtn = screen.getByTestId(
      'video-anamorphic-desqueeze-matte-preset-imax-190-framing-guide',
    );
    fireEvent.click(imaxBtn);
    expect(imaxBtn.getAttribute('aria-pressed')).toBe('true');
    expect(atlasBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('1.5x Anamorphic');
    expect(status.textContent).toContain('1.50x → 1.90:1');
    expect(status.textContent).toContain('Guides On');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-squeeze-ratio-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-target-aspect-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-pan-x-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-pan-y-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-opacity-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-softness-slider'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('video-anamorphic-desqueeze-matte-mix-slider'),
    ).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-anamorphic-desqueeze-matte-reset'));
    expect(status.textContent).toBe('Bypass (native frame aspect)');
    expect(imaxBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-anamorphic-desqueeze-matte-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-anamorphic-desqueeze-matte-status')).toBeNull();
  });

  it('verifies upgraded ScrollingTextTool & LowerThirdTool have 4 deeply frozen presets with descriptions and module-level ReadonlyMap telemetry', () => {
    const scrollingTool = TEXT_CAPTIONS_CONFIGS.ScrollingTextTool;
    const lowerThirdTool = TEXT_CAPTIONS_CONFIGS.LowerThirdTool;
    const ctx = {
      duration: 20.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // ScrollingTextTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(scrollingTool.presets).toHaveLength(4);
    expect(Object.isFrozen(scrollingTool.presets)).toBe(true);
    for (const preset of scrollingTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      scrollingTool.getLiveStatus?.(
        { direction: 'left', speed: 140, fontSize: 36, borderW: 1, box: true, crf: 20 },
        ctx,
      ),
    ).toBe('Horizontal Ticker · 140 px/s · 36px · 1px outline · Pill Box · CRF 20');

    // LowerThirdTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(lowerThirdTool.presets).toHaveLength(4);
    expect(Object.isFrozen(lowerThirdTool.presets)).toBe(true);
    for (const preset of lowerThirdTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      lowerThirdTool.getLiveStatus?.(
        { accentColor: '#2563eb', boxOpacity: 0.9, fontSize: 30, startTime: 0, duration: 6, crf: 18 },
        ctx,
      ),
    ).toBe('Broadcast Blue · 30px · 90% opacity · 0s for 6s · CRF 18');

    // Render standalone LowerThirdTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'interview_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave194',
      duration: 20.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'interview_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: lowerThirdTool }),
        ),
      ),
    );
    const coralBtn = screen.getByRole('button', { name: 'Creator Coral Pop' });
    expect(coralBtn).toBeInTheDocument();
    fireEvent.click(coralBtn);
    expect(coralBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('Creator Coral');
    expect(screen.getByTestId('tool-live-status').textContent).toContain('34px');
  });
});

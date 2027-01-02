/**
 * Combined Wave 196 — Pro-NLE Phase 114
 * Lazy 100% Astryx VideoScopesPanel Film Bleach-Bypass, Cross-Process Color Shift
 * & Vintage Slide Emulsion UI + 2 Upgraded Standalone Tools (CaptionOutlineTool & CaptionShadowTool).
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

describe('Wave 196 — Pro-NLE Phase 114 Cross-Process & Slide Emulsion UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Cross-Process & Slide Emulsion panel in VideoScopesPanel with 0 raw HTML form controls and single role="status"', () => {
    const onCrossProcessChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoScopesPanel, {
          onVideoCrossProcessSlideChange: onCrossProcessChange,
        }),
      ),
    );

    const panel = screen.getByTestId('video-cross-process-slide-panel');
    expect(panel).toBeInTheDocument();

    // 0 raw HTML form controls inside the new Astryx panel
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const status = screen.getByTestId('video-cross-process-slide-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Bypass (original film stock)');

    // Click Bleach Bypass Noir preset
    const noirBtn = screen.getByTestId(
      'video-cross-process-slide-preset-bleach-bypass-noir',
    );
    fireEvent.click(noirBtn);
    expect(noirBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Bleach Bypass');
    expect(status.textContent).toContain('Bleach 78%');
    expect(status.textContent).toContain('Mix 100%');
    expect(onCrossProcessChange).toHaveBeenCalled();

    // Switch mode to E-6 -> C-41 Slide
    const e6ModeBtn = screen.getByTestId('video-cross-process-slide-mode-e6-to-c41');
    fireEvent.click(e6ModeBtn);
    expect(e6ModeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(noirBtn.getAttribute('aria-pressed')).toBe('false');
    expect(status.textContent).toContain('E-6 → C-41 Slide');

    // Click Vintage Kodachrome Punch preset
    const kodaBtn = screen.getByTestId(
      'video-cross-process-slide-preset-vintage-kodachrome-punch',
    );
    fireEvent.click(kodaBtn);
    expect(kodaBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Vintage Slide');
    expect(status.textContent).toContain('Sat 138%');
    expect(status.textContent).toContain('Mix 90%');

    // Verify all 7 accessible Sliders exist inside the panel
    expect(screen.getByTestId('video-cross-process-slide-bleach-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-silver-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-shift-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-saturation-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-split-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-rolloff-slider')).toBeInTheDocument();
    expect(screen.getByTestId('video-cross-process-slide-mix-slider')).toBeInTheDocument();

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-cross-process-slide-reset'));
    expect(status.textContent).toBe('Bypass (original film stock)');
    expect(kodaBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-cross-process-slide-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-cross-process-slide-status')).toBeNull();
  });

  it('verifies upgraded CaptionOutlineTool & CaptionShadowTool have 4 deeply frozen presets with descriptions and module-level ReadonlyMap telemetry', () => {
    const outlineTool = TEXT_CAPTIONS_CONFIGS.CaptionOutlineTool;
    const shadowTool = TEXT_CAPTIONS_CONFIGS.CaptionShadowTool;
    const ctx = {
      duration: 18.0,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // CaptionOutlineTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(outlineTool.presets).toHaveLength(4);
    expect(Object.isFrozen(outlineTool.presets)).toBe(true);
    for (const preset of outlineTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      outlineTool.getLiveStatus?.(
        { size: 68, position: 'center', borderw: 7, crf: 18 },
        ctx,
      ),
    ).toBe('Center · 68px · 7px outline · CRF 18');

    // CaptionShadowTool deeply frozen presets + ReadonlyMap live status telemetry
    expect(shadowTool.presets).toHaveLength(4);
    expect(Object.isFrozen(shadowTool.presets)).toBe(true);
    for (const preset of shadowTool.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
      expect(preset.description).toBeTruthy();
    }
    expect(
      shadowTool.getLiveStatus?.(
        { size: 52, position: 'top-center', shadowx: -6, shadowy: 6, crf: 20 },
        ctx,
      ),
    ).toBe('Top-Center · 52px · shadow (-6px, +6px) · CRF 20');

    // Render standalone CaptionOutlineTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'caption_sample.mp4', {
      type: 'video/mp4',
    });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave196',
      duration: 18.0,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'caption_sample.mp4',
      decodeFailed: false,
    });
    render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(GenericFilterTool, { config: outlineTool }),
        ),
      ),
    );
    const shortsBtn = screen.getByRole('button', { name: 'Shorts Impact' });
    expect(shortsBtn).toBeInTheDocument();
    fireEvent.click(shortsBtn);
    expect(shortsBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toBe(
      'Center · 68px · 7px outline · CRF 18',
    );
  });
});

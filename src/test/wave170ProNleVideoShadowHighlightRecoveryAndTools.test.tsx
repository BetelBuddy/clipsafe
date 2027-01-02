/**
 * Combined Wave 170 — Pro-NLE Phase 88: Lazy 100% Astryx VideoScopesPanel Shadow/Highlight Recovery,
 * Local Tone Compression & Midtone Contrast UI + 2 Upgraded Standalone Video Tools
 * (HdrToSdrTool & ExposureFixTool).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

describe('Wave 170 — Pro-NLE Phase 88 Shadow/Highlight Recovery UI + Standalone Tool Upgrades', () => {
  it('renders 100% Astryx Shadow/Highlight Recovery panel in VideoScopesPanel preserving single role="status"', () => {
    const onRecoveryChange = vi.fn();
    const { container } = render(
      <ThemeProvider defaultTheme="dark">
        <VideoScopesPanel onVideoShadowHighlightRecoveryChange={onRecoveryChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('video-shadow-highlight-recovery-panel');
    expect(panel).toBeInTheDocument();

    // Preserve VideoScopesPanel's single role="status" invariant
    const statusNodes = container.querySelectorAll('[role="status"]');
    expect(statusNodes).toHaveLength(1);
    expect(statusNodes[0].getAttribute('data-testid')).toBe('video-scopes-status');

    // Status readout uses aria-live="polite" without adding a second role="status"
    const recoveryStatus = screen.getByTestId('video-shadow-highlight-recovery-status');
    expect(recoveryStatus.getAttribute('aria-live')).toBe('polite');
    expect(recoveryStatus.textContent).toBe('Bypass (no shadow/highlight recovery)');

    // Click Backlit Interview Rescue preset
    const backlitBtn = screen.getByTestId(
      'video-shadow-highlight-recovery-preset-backlit-interview-rescue',
    );
    fireEvent.click(backlitBtn);
    expect(backlitBtn.getAttribute('aria-pressed')).toBe('true');
    expect(recoveryStatus.textContent).toContain('Backlit Subject Balance');
    expect(recoveryStatus.textContent).toContain('Shadows +58');
    expect(recoveryStatus.textContent).toContain('Highlights -42');
    expect(onRecoveryChange).toHaveBeenCalled();

    // Click Bright Sky Highlight Save preset
    const skyBtn = screen.getByTestId(
      'video-shadow-highlight-recovery-preset-bright-sky-highlight-save',
    );
    fireEvent.click(skyBtn);
    expect(skyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(backlitBtn.getAttribute('aria-pressed')).toBe('false');
    expect(recoveryStatus.textContent).toContain('Highlight Rolloff Protect');
    expect(recoveryStatus.textContent).toContain('Highlights -68');

    // Adjust all 4 accessible sliders
    fireEvent.change(screen.getByTestId('video-shadow-highlight-recovery-shadows-slider'), {
      target: { value: '64' },
    });
    expect(recoveryStatus.textContent).toContain('Shadows +64');

    fireEvent.change(screen.getByTestId('video-shadow-highlight-recovery-highlights-slider'), {
      target: { value: '-55' },
    });
    expect(recoveryStatus.textContent).toContain('Highlights -55');

    fireEvent.change(screen.getByTestId('video-shadow-highlight-recovery-midtone-slider'), {
      target: { value: '18' },
    });
    expect(recoveryStatus.textContent).toContain('Midtone +18');

    fireEvent.change(screen.getByTestId('video-shadow-highlight-recovery-mix-slider'), {
      target: { value: '75' },
    });
    expect(recoveryStatus.textContent).toContain('Mix 75%');

    // Bypass reset
    fireEvent.click(screen.getByTestId('video-shadow-highlight-recovery-reset'));
    expect(recoveryStatus.textContent).toBe('Bypass (no shadow/highlight recovery)');
    expect(skyBtn.getAttribute('aria-pressed')).toBe('false');

    // Collapse & expand toggle
    const toggleBtn = screen.getByTestId('video-shadow-highlight-recovery-toggle');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('video-shadow-highlight-recovery-status')).toBeNull();
  });

  it('verifies upgraded HdrToSdrTool & ExposureFixTool have 4 deeply frozen presets and module-level ReadonlyMap telemetry', () => {
    const hdrToSdr = PRO_COLOR_CONFIGS.HdrToSdrTool;
    const exposureFix = PRO_COLOR_CONFIGS.ExposureFixTool;
    const ctx = {
      duration: 18,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    // HdrToSdrTool deeply frozen presets + live status telemetry
    expect(hdrToSdr.presets).toHaveLength(4);
    expect(Object.isFrozen(hdrToSdr.presets)).toBe(true);
    for (const preset of hdrToSdr.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      hdrToSdr.getLiveStatus?.(
        { highlightCompress: 0.74, contrast: 1.1, saturation: 1.15, crf: 19 },
        ctx,
      ),
    ).toBe(
      'HDR to SDR Tone Map · Strong Highlight Recovery (Knee 0.74) · Natural Color (Contrast 1.1, Sat 1.15) · Quality CRF 19',
    );
    expect(
      hdrToSdr.getLiveStatus?.(
        { highlightCompress: 0.94, contrast: 1.38, saturation: 1.5, crf: 20 },
        ctx,
      ),
    ).toBe(
      'HDR to SDR Tone Map · Open SDR Highlights (Knee 0.94) · Vivid Gamut (Contrast 1.38, Sat 1.5) · Quality CRF 20',
    );

    // ExposureFixTool deeply frozen presets + live status telemetry
    expect(exposureFix.presets).toHaveLength(4);
    expect(Object.isFrozen(exposureFix.presets)).toBe(true);
    for (const preset of exposureFix.presets ?? []) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.values)).toBe(true);
    }
    expect(
      exposureFix.getLiveStatus?.({ ev: 1.5, gamma: 1.35, contrast: 1.08, crf: 19 }, ctx),
    ).toBe(
      'Exposure Fix · Low-Light Rescue (+1.5 EV) · Shadow Lift (Gamma 1.35, Contrast 1.08) · Quality CRF 19',
    );
    expect(
      exposureFix.getLiveStatus?.({ ev: -0.8, gamma: 0.92, contrast: 1.05, crf: 19 }, ctx),
    ).toBe(
      'Exposure Fix · Highlight Tame (-0.8 EV) · Deep Shadows (Gamma 0.92, Contrast 1.05) · Quality CRF 19',
    );

    // Render standalone HdrToSdrTool inside ThemeProvider + MemoryRouter with loaded video
    const sampleFile = new File([new Uint8Array(1024)], 'hdr_clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(sampleFile, {
      url: 'blob:http://localhost/sample-wave170',
      duration: 18,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'hdr_clip.mp4',
      decodeFailed: false,
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <MemoryRouter>
          <GenericFilterTool config={hdrToSdr} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const softBtn = screen.getByRole('button', { name: 'Soft Highlight Recovery' });
    expect(softBtn).toBeInTheDocument();
    fireEvent.click(softBtn);
    expect(softBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('tool-live-status').textContent).toContain(
      'HDR to SDR Tone Map · Strong Highlight Recovery',
    );
  });
});

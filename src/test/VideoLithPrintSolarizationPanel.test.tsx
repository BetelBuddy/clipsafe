import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoLithPrintSolarizationPanel } from '@/components/editor/VideoLithPrintSolarizationPanel';

describe('Wave 230 — VideoLithPrintSolarizationPanel (100% Astryx UI)', () => {
  it('renders Astryx controls with zero raw HTML form controls and handles preset, mode, tone-map, and reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoLithPrintSolarizationPanel, {
          onVideoLithPrintSolarizationChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('video-lith-print-solarization-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // No duplicate role="status" inside sub-panel; zero raw HTML input/select/textarea
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('video-lith-print-solarization-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Warm Infectious Lith preset
    const warmPresetBtn = screen.getByTestId('video-lith-print-solarization-preset-warm_infectious_lith');
    fireEvent.click(warmPresetBtn);
    expect(warmPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Infectious Lith/i);
    expect(status).toHaveTextContent(/Bloom 72%/i);
    expect(onChange).toHaveBeenCalled();

    // Select Sabattier Silver Reversal preset
    const sabPresetBtn = screen.getByTestId('video-lith-print-solarization-preset-sabattier_silver_reversal');
    fireEvent.click(sabPresetBtn);
    expect(sabPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(warmPresetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Sabattier Reversal/i);
    expect(status).toHaveTextContent(/Sabattier 78% @ 52%/i);

    // Toggle Tone Map diagnostic
    const toneMapBtn = screen.getByTestId('video-lith-print-solarization-tonemap-toggle');
    fireEvent.click(toneMapBtn);
    expect(toneMapBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Tone Map/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('video-lith-print-solarization-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(sabPresetBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

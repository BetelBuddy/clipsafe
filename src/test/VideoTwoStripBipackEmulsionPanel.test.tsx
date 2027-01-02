import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoTwoStripBipackEmulsionPanel } from '@/components/editor/VideoTwoStripBipackEmulsionPanel';

describe('Wave 232 — VideoTwoStripBipackEmulsionPanel (100% Astryx UI)', () => {
  it('renders Astryx controls with zero raw HTML form controls and handles preset, mode, record-split, and reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoTwoStripBipackEmulsionPanel, {
          onVideoTwoStripBipackChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('video-two-strip-bipack-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // No duplicate role="status" inside sub-panel; zero raw HTML input/select/textarea
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('video-two-strip-bipack-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Two-Strip Vermilion & Teal preset
    const vermilionPresetBtn = screen.getByTestId(
      'video-two-strip-bipack-preset-two_strip_vermilion_teal',
    );
    fireEvent.click(vermilionPresetBtn);
    expect(vermilionPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Technicolor 2-Strip/i);
    expect(status).toHaveTextContent(/Dye 82%/i);
    expect(onChange).toHaveBeenCalled();

    // Select Cinecolor 1930s Bi-Pack preset
    const cinecolorPresetBtn = screen.getByTestId(
      'video-two-strip-bipack-preset-cinecolor_1930s_bipack',
    );
    fireEvent.click(cinecolorPresetBtn);
    expect(cinecolorPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vermilionPresetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Cinecolor Bi-Pack/i);
    expect(status).toHaveTextContent(/Silver 66%/i);

    // Toggle Record Split diagnostic
    const splitBtn = screen.getByTestId('video-two-strip-bipack-split-toggle');
    fireEvent.click(splitBtn);
    expect(splitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Record Split/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('video-two-strip-bipack-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(cinecolorPresetBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

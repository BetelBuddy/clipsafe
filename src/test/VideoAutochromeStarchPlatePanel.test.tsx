import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoAutochromeStarchPlatePanel } from '@/components/editor/VideoAutochromeStarchPlatePanel';

describe('Wave 234 — VideoAutochromeStarchPlatePanel (100% Astryx UI)', () => {
  it('renders Astryx controls with zero raw HTML form controls and handles preset, mode, mosaic-split, and reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoAutochromeStarchPlatePanel, {
          onVideoAutochromeStarchPlateChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('video-autochrome-starch-plate-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // No duplicate role="status" inside sub-panel; zero raw HTML input/select/textarea
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('video-autochrome-starch-plate-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select 1907 Lumière Autochrome Glass Plate preset
    const lumiereBtn = screen.getByTestId(
      'video-autochrome-starch-plate-preset-lumiere_1907_glass_plate',
    );
    fireEvent.click(lumiereBtn);
    expect(lumiereBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/1907 Lumière Plate/i);
    expect(status).toHaveTextContent(/Starch 72%/i);
    expect(onChange).toHaveBeenCalled();

    // Select Orthochromatic Silver-Gelatin Tint preset
    const orthoBtn = screen.getByTestId(
      'video-autochrome-starch-plate-preset-orthochromatic_silver_gelatin_tint',
    );
    fireEvent.click(orthoBtn);
    expect(orthoBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lumiereBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Orthochromatic Silver/i);
    expect(status).toHaveTextContent(/Ortho 76%/i);

    // Toggle Mosaic Split diagnostic
    const splitBtn = screen.getByTestId('video-autochrome-starch-plate-split-toggle');
    fireEvent.click(splitBtn);
    expect(splitBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Mosaic Split/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('video-autochrome-starch-plate-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(orthoBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { VideoDaguerreotypeSilverPlatePanel } from '@/components/editor/VideoDaguerreotypeSilverPlatePanel';

describe('Wave 238 — VideoDaguerreotypeSilverPlatePanel (100% Astryx UI)', () => {
  it('renders Astryx controls with zero raw HTML form controls and handles preset, mode, specular map, and reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(VideoDaguerreotypeSilverPlatePanel, {
          onVideoDaguerreotypeSilverPlateChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('video-daguerreotype-silver-plate-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // No duplicate role="status" inside sub-panel; zero raw HTML input/select/textarea
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('video-daguerreotype-silver-plate-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select 1839 Mercury Mirror preset
    const mercuryBtn = screen.getByTestId(
      'video-daguerreotype-silver-plate-preset-paris_1839_mercury_mirror',
    );
    fireEvent.click(mercuryBtn);
    expect(mercuryBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Mercury-Vapor Mirror/i);
    expect(status).toHaveTextContent(/Silver 78%/i);
    expect(onChange).toHaveBeenCalled();

    // Select Tarnished Copper Archive preset
    const copperBtn = screen.getByTestId(
      'video-daguerreotype-silver-plate-preset-tarnished_copper_archive',
    );
    fireEvent.click(copperBtn);
    expect(copperBtn).toHaveAttribute('aria-pressed', 'true');
    expect(mercuryBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Tarnished Copper Edge/i);
    expect(status).toHaveTextContent(/Tarnish 76%/i);

    // Toggle Specular Map diagnostic
    const mapBtn = screen.getByTestId('video-daguerreotype-silver-plate-map-toggle');
    fireEvent.click(mapBtn);
    expect(mapBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Specular Map/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('video-daguerreotype-silver-plate-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(copperBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

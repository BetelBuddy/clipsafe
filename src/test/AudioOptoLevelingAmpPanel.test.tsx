import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioOptoLevelingAmpPanel } from '@/components/editor/AudioOptoLevelingAmpPanel';

describe('Wave 231 — AudioOptoLevelingAmpPanel (100% Astryx UI)', () => {
  it('renders 100% Astryx controls with zero raw HTML form controls, zero duplicate role="status", and handles preset/mode/reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioOptoLevelingAmpPanel, {
          onAudioOptoLevelingAmpChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('audio-opto-leveling-amp-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Strictly preserve audio-mixer-status as sole role="status" and enforce zero raw HTML form controls
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('audio-opto-leveling-amp-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Broadcast Vocal Leveler preset
    const vocalPresetBtn = screen.getByTestId(
      'audio-opto-leveling-amp-preset-broadcast-vocal-leveler',
    );
    fireEvent.click(vocalPresetBtn);
    expect(vocalPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Broadcast Vocal/i);
    expect(status).toHaveTextContent(/Tail 1\.4s/i);
    expect(onChange).toHaveBeenCalled();

    // Select LA-2A Warm Bus Glue preset
    const busGlueBtn = screen.getByTestId(
      'audio-opto-leveling-amp-preset-la2a-warm-bus-glue',
    );
    fireEvent.click(busGlueBtn);
    expect(busGlueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vocalPresetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Mastering Glue/i);
    expect(status).toHaveTextContent(/Tail 2\.2s/i);

    // Switch directly to Limit (10:1 Opto) mode
    const limitModeBtn = screen.getByTestId('audio-opto-leveling-amp-mode-limit');
    fireEvent.click(limitModeBtn);
    expect(limitModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(busGlueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Limit \(10:1 Opto\)/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('audio-opto-leveling-amp-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(limitModeBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

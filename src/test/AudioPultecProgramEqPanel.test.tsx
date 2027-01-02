import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioPultecProgramEqPanel } from '@/components/editor/AudioPultecProgramEqPanel';

describe('Wave 233 — AudioPultecProgramEqPanel (100% Astryx UI)', () => {
  it('renders 100% Astryx controls with zero raw HTML form controls, zero duplicate role="status", and handles preset/mode/freq/reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioPultecProgramEqPanel, {
          onAudioPultecProgramEqChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('audio-pultec-program-eq-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Strictly preserve audio-mixer-status as sole role="status" and enforce zero raw HTML form controls
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('audio-pultec-program-eq-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Mastering Low-End Trick preset
    const lowTrickPresetBtn = screen.getByTestId(
      'audio-pultec-program-eq-preset-mastering-low-end-trick',
    );
    fireEvent.click(lowTrickPresetBtn);
    expect(lowTrickPresetBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Mastering Low-End Trick/i);
    expect(status).toHaveTextContent(/Low-Trick Dip/i);
    expect(onChange).toHaveBeenCalled();

    // Select Broadcast Vocal Silk preset
    const vocalSilkBtn = screen.getByTestId(
      'audio-pultec-program-eq-preset-broadcast-vocal-silk',
    );
    fireEvent.click(vocalSilkBtn);
    expect(vocalSilkBtn).toHaveAttribute('aria-pressed', 'true');
    expect(lowTrickPresetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Vocal Silk & Air/i);
    expect(status).toHaveTextContent(/12 kHz/i);

    // Switch directly to Transformer Iron Warmth mode and 30 Hz LF corner
    const ironModeBtn = screen.getByTestId(
      'audio-pultec-program-eq-mode-transformer-iron-warmth',
    );
    fireEvent.click(ironModeBtn);
    expect(ironModeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(vocalSilkBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Transformer Iron Warmth/i);

    const lf30Btn = screen.getByTestId('audio-pultec-lf-freq-30');
    fireEvent.click(lf30Btn);
    expect(lf30Btn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/LF 30 Hz/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('audio-pultec-program-eq-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(ironModeBtn).toHaveAttribute('aria-pressed', 'false');
  });
});

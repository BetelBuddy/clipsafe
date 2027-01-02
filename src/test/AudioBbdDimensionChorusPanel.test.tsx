import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioBbdDimensionChorusPanel } from '@/components/editor/AudioBbdDimensionChorusPanel';

describe('Wave 237 — AudioBbdDimensionChorusPanel (100% Astryx UI)', () => {
  it('renders 100% Astryx controls with zero raw HTML form controls, zero duplicate role="status", and handles preset/mode/stage/reset interactions', () => {
    const onChange = vi.fn();
    const { container } = render(
      React.createElement(
        ThemeProvider,
        { defaultTheme: 'dark' },
        React.createElement(AudioBbdDimensionChorusPanel, {
          onAudioBbdDimensionChorusChange: onChange,
        }),
      ),
    );

    const toggle = screen.getByTestId('audio-bbd-dimension-chorus-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Strictly preserve audio-mixer-status as sole role="status" and enforce zero raw HTML form controls
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(container.querySelectorAll('input, select, textarea')).toHaveLength(0);

    const status = screen.getByTestId('audio-bbd-dimension-chorus-status');
    expect(status).toHaveTextContent(/Bypass/i);

    // Select Dimension Mode 4 Ensemble preset
    const ensembleBtn = screen.getByTestId('audio-bbd-preset-dimension-mode-4-ensemble');
    fireEvent.click(ensembleBtn);
    expect(ensembleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Ensemble Tri-Chorus/i);
    expect(status).toHaveTextContent(/2048-stage/i);
    expect(onChange).toHaveBeenCalled();

    // Select Broadcast Mono-Safe preset
    const monoSafeBtn = screen.getByTestId('audio-bbd-preset-broadcast-mono-safe');
    fireEvent.click(monoSafeBtn);
    expect(monoSafeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(ensembleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(status).toHaveTextContent(/Broadcast Mono-Safe/i);
    expect(status).toHaveTextContent(/low comb/i);

    // Switch mode directly to Vintage CE-1 Chorus and 4096 BBD stages
    const ce1Btn = screen.getByTestId('audio-bbd-mode-vintage-ce1-vibrato');
    fireEvent.click(ce1Btn);
    expect(ce1Btn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/Vintage CE-1 Chorus/i);

    const stages4096Btn = screen.getByTestId('audio-bbd-stages-4096');
    fireEvent.click(stages4096Btn);
    expect(stages4096Btn).toHaveAttribute('aria-pressed', 'true');
    expect(status).toHaveTextContent(/4096-stage/i);

    // Reset to Bypass
    const resetBtn = screen.getByTestId('audio-bbd-dimension-chorus-reset');
    fireEvent.click(resetBtn);
    expect(status).toHaveTextContent(/Bypass/i);
    expect(ce1Btn).toHaveAttribute('aria-pressed', 'false');
  });
});
